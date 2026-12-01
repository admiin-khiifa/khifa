-- Restore seller/buyer access to offers and project images, and add private
-- conversations that become available after an offer is accepted.
begin;

grant usage on schema khifa_private to authenticated;
alter table public.project_images enable row level security;
alter table public.project_moderation enable row level security;
alter table public.offers enable row level security;

-- These guards were originally created as permissive policies. That made
-- their single "not suspended" condition OR with the participant policies,
-- allowing any active authenticated user to read or alter unrelated offers
-- and attach images to another seller's project. Make them restrictive so
-- the specific participant/ownership policies below still control access.
drop policy if exists "Khifa suspended users cannot manage offers" on public.offers;
create policy "Khifa suspended users cannot manage offers"
  on public.offers as restrictive for all to authenticated
  using (not khifa_private.is_current_user_suspended())
  with check (not khifa_private.is_current_user_suspended());

drop policy if exists "Khifa suspended users cannot add project images" on public.project_images;
create policy "Khifa suspended users cannot add project images"
  on public.project_images as restrictive for insert to authenticated
  with check (not khifa_private.is_current_user_suspended());

-- Public cards and project details need to read image metadata for published
-- projects. Sellers can read their own images while editing drafts.
create policy "Khifa published project images are readable"
  on public.project_images for select to anon, authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_images.project_id
        and p.status = 'published'
    )
  );

create policy "Khifa sellers read own project images"
  on public.project_images for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_images.project_id
        and p.seller_id = (select auth.uid())
    )
  );

create policy "Khifa sellers add images to own projects"
  on public.project_images for insert to authenticated
  with check (
    not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.projects p
      where p.id = project_images.project_id
        and p.seller_id = (select auth.uid())
    )
  );

grant select on public.project_moderation to authenticated;
create policy "Khifa sellers and moderators read moderation status"
  on public.project_moderation for select to authenticated
  using (
    khifa_private.has_admin_permission('projects.view')
    or exists (
      select 1 from public.projects p
      where p.id = project_moderation.project_id
        and p.seller_id = (select auth.uid())
    )
  );

-- The app only changes an offer's status after the seller or administrator
-- responds. Keep other offer fields immutable from client sessions.
grant select, insert on public.offers to authenticated;
revoke update on public.offers from anon, authenticated;
grant update (status) on public.offers to authenticated;

create policy "Khifa buyers read their offers"
  on public.offers for select to authenticated
  using (buyer_id = (select auth.uid()));

create policy "Khifa sellers read offers on their projects"
  on public.offers for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = offers.project_id
        and p.seller_id = (select auth.uid())
    )
  );

create policy "Khifa buyers submit offers on published projects"
  on public.offers for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.profiles pr
      where pr.id = (select auth.uid())
        and pr.account_type = 'buyer'::public.khifa_account_type
    )
    and exists (
      select 1 from public.projects p
      where p.id = offers.project_id
        and p.status = 'published'
        and p.seller_id <> (select auth.uid())
    )
  );

create policy "Khifa sellers respond to pending offers"
  on public.offers for update to authenticated
  using (
    status = 'pending'
    and exists (
      select 1 from public.projects p
      where p.id = offers.project_id
        and p.seller_id = (select auth.uid())
    )
  )
  with check (
    status in ('accepted', 'rejected')
    and exists (
      select 1 from public.projects p
      where p.id = offers.project_id
        and p.seller_id = (select auth.uid())
    )
  );

create table public.offer_conversations (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null unique references public.offers(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.offer_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.offer_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index offer_messages_conversation_created_idx
  on public.offer_messages (conversation_id, created_at, id);

alter table public.offer_conversations enable row level security;
alter table public.offer_messages enable row level security;
revoke all on public.offer_conversations, public.offer_messages from anon, authenticated;
grant select on public.offer_conversations, public.offer_messages to authenticated;
grant insert on public.offer_messages to authenticated;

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
        and o.status = 'accepted'
        and (
          o.buyer_id = (select auth.uid())
          or p.seller_id = (select auth.uid())
        )
    );
$function$;

revoke all on function khifa_private.can_access_offer_conversation(uuid) from public, anon;
grant execute on function khifa_private.can_access_offer_conversation(uuid) to authenticated;

create policy "Khifa accepted offer participants read conversations"
  on public.offer_conversations for select to authenticated
  using (khifa_private.can_access_offer_conversation(id));

create policy "Khifa accepted offer participants read messages"
  on public.offer_messages for select to authenticated
  using (khifa_private.can_access_offer_conversation(conversation_id));

create policy "Khifa accepted offer participants send messages"
  on public.offer_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and khifa_private.can_access_offer_conversation(conversation_id)
  );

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
      and o.status = 'accepted'
      and (o.buyer_id = (select auth.uid()) or p.seller_id = (select auth.uid()))
  ) then
    raise exception 'conversation is available to participants after offer acceptance' using errcode = '42501';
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

revoke all on function public.khifa_open_offer_conversation(uuid) from public, anon;
grant execute on function public.khifa_open_offer_conversation(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
