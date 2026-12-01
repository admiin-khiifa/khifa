begin;

-- Extend existing Khifa profiles and project media without replacing any application tables.
alter table public.profiles
  add column if not exists is_service_provider boolean not null default false;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_seller_bio_max_30'
  ) then
    alter table public.profiles
      add constraint profiles_seller_bio_max_30
      check (
        account_type <> 'seller'::public.khifa_account_type
        or bio is null
        or char_length(bio) <= 30
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_service_provider_seller_only'
  ) then
    alter table public.profiles
      add constraint profiles_service_provider_seller_only
      check (
        not is_service_provider
        or account_type = 'seller'::public.khifa_account_type
      );
  end if;
end;
$migration$;

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  created_at timestamptz not null default now(),
  constraint service_requests_different_parties check (buyer_id <> seller_id)
);

create index if not exists service_requests_seller_created_idx
  on public.service_requests (seller_id, created_at desc);
create index if not exists service_requests_buyer_created_idx
  on public.service_requests (buyer_id, created_at desc);

alter table public.service_requests enable row level security;
revoke all on public.service_requests from anon, authenticated;
grant select, insert on public.service_requests to authenticated;

drop policy if exists "Khifa buyers send service requests" on public.service_requests;
create policy "Khifa buyers send service requests"
  on public.service_requests for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.profiles buyer
      where buyer.id = (select auth.uid())
        and buyer.account_type = 'buyer'::public.khifa_account_type
    )
    and exists (
      select 1 from public.profiles seller
      where seller.id = service_requests.seller_id
        and seller.account_type = 'seller'::public.khifa_account_type
        and seller.is_service_provider
    )
  );

drop policy if exists "Khifa service request participants read requests" on public.service_requests;
create policy "Khifa service request participants read requests"
  on public.service_requests for select to authenticated
  using (
    not khifa_private.is_current_user_suspended()
    and (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()))
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'khifa-avatars',
  'khifa-avatars',
  true,
  3145728,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Khifa profile avatars are readable" on storage.objects;
create policy "Khifa profile avatars are readable"
  on storage.objects for select to public
  using (bucket_id = 'khifa-avatars');

drop policy if exists "Khifa users upload own profile avatars" on storage.objects;
create policy "Khifa users upload own profile avatars"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'khifa-avatars'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Khifa users update own profile avatars" on storage.objects;
create policy "Khifa users update own profile avatars"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'khifa-avatars'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'khifa-avatars'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Khifa users delete own profile avatars" on storage.objects;
create policy "Khifa users delete own profile avatars"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'khifa-avatars'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

grant update (sort_order) on public.project_images to authenticated;
drop policy if exists "Khifa sellers reorder own project images" on public.project_images;
create policy "Khifa sellers reorder own project images"
  on public.project_images for update to authenticated
  using (
    not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.projects p
      where p.id = project_images.project_id
        and p.seller_id = (select auth.uid())
    )
  )
  with check (
    not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.projects p
      where p.id = project_images.project_id
        and p.seller_id = (select auth.uid())
    )
  );

create or replace function khifa_private.can_access_offer_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select not khifa_private.is_current_user_suspended()
    and exists (
      select 1
      from public.offer_conversations c
      join public.offers o on o.id = c.offer_id
      join public.projects p on p.id = o.project_id
      where c.id = p_conversation_id
        and o.status in ('pending', 'accepted')
        and (
          o.buyer_id = (select auth.uid())
          or p.seller_id = (select auth.uid())
        )
    );
$function$;

create or replace function public.khifa_open_offer_conversation(p_offer_id uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_conversation_id uuid;
begin
  if (select auth.uid()) is null or khifa_private.is_current_user_suspended() then
    raise exception 'sign in with an active account first' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.offers o
    join public.projects p on p.id = o.project_id
    where o.id = p_offer_id
      and o.status in ('pending', 'accepted')
      and (o.buyer_id = (select auth.uid()) or p.seller_id = (select auth.uid()))
  ) then
    raise exception 'conversation is available to offer participants while the offer is active' using errcode = '42501';
  end if;

  insert into public.offer_conversations (offer_id)
  values (p_offer_id)
  on conflict (offer_id) do nothing;

  select c.id into v_conversation_id
  from public.offer_conversations c
  where c.offer_id = p_offer_id;

  return v_conversation_id;
end;
$function$;

notify pgrst, 'reload schema';
commit;
