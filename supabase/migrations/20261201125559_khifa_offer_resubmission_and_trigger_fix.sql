-- Keep project-only publish timestamps out of offer updates, and let buyers
-- revise the single pending offer required by the partial unique index.
begin;

create or replace function khifa_private.set_updated_at()
returns trigger
language plpgsql
set search_path to 'pg_catalog'
as $function$
begin
  new.updated_at := pg_catalog.now();
  if tg_table_name = 'projects' then
    if new.status = 'published'::public.khifa_project_status
       and old.status is distinct from new.status
       and new.published_at is null then
      new.published_at := pg_catalog.now();
    end if;
  end if;
  return new;
end;
$function$;

create or replace function khifa_private.submit_offer(
  p_project_id uuid,
  p_price_amount numeric,
  p_message text default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_buyer_id uuid := auth.uid();
  v_currency text;
  v_message text := nullif(pg_catalog.btrim(p_message), '');
  v_offer_id uuid;
begin
  if v_buyer_id is null then
    raise exception 'sign in with an active buyer account first' using errcode = '42501';
  end if;

  if khifa_private.is_current_user_suspended() then
    raise exception 'suspended accounts cannot submit offers' using errcode = '42501';
  end if;

  if p_price_amount is null or p_price_amount <= 0 then
    raise exception 'offer amount must be greater than zero' using errcode = '22023';
  end if;

  if v_message is not null and pg_catalog.char_length(v_message) > 2000 then
    raise exception 'offer message must be 2000 characters or fewer' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles pr
    where pr.id = v_buyer_id
      and pr.account_type = 'buyer'::public.khifa_account_type
  ) then
    raise exception 'only buyer accounts can submit offers' using errcode = '42501';
  end if;

  select p.currency into v_currency
  from public.projects p
  where p.id = p_project_id
    and p.status = 'published'::public.khifa_project_status
    and p.seller_id <> v_buyer_id;

  if not found then
    raise exception 'published project is unavailable for offers' using errcode = '42501';
  end if;

  insert into public.offers (project_id, buyer_id, price_amount, currency, message, status)
  values (p_project_id, v_buyer_id, p_price_amount, v_currency, v_message, 'pending'::public.khifa_offer_status)
  on conflict (project_id, buyer_id) where status = 'pending'::public.khifa_offer_status
  do update set
    price_amount = excluded.price_amount,
    currency = excluded.currency,
    message = excluded.message
  returning id into v_offer_id;

  return v_offer_id;
end;
$function$;

revoke all on function khifa_private.submit_offer(uuid, numeric, text) from public, anon;
grant execute on function khifa_private.submit_offer(uuid, numeric, text) to authenticated;

create or replace function public.khifa_submit_offer(
  p_project_id uuid,
  p_price_amount numeric,
  p_message text default null
)
returns uuid
language sql
security invoker
set search_path to ''
as $function$
  select khifa_private.submit_offer(p_project_id, p_price_amount, p_message);
$function$;

revoke all on function public.khifa_submit_offer(uuid, numeric, text) from public, anon;
grant execute on function public.khifa_submit_offer(uuid, numeric, text) to authenticated;

notify pgrst, 'reload schema';
commit;
