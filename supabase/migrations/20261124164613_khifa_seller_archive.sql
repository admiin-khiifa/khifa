begin;

create or replace function khifa_private.seller_set_project_archived(
  p_project_id uuid,
  p_archived boolean
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_status public.khifa_project_status;
begin
  if (select auth.uid()) is null or khifa_private.is_current_user_suspended() then
    raise exception 'sign in with an active seller account first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid()) and pr.account_type = 'seller'::public.khifa_account_type
  ) then
    raise exception 'seller account required' using errcode = '42501';
  end if;

  select p.status into v_status
  from public.projects p
  where p.id = p_project_id and p.seller_id = (select auth.uid())
  for update;
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if v_status = 'sold'::public.khifa_project_status then
    raise exception 'sold projects cannot be archived or restored' using errcode = '23514';
  end if;

  if p_archived then
    update public.projects set status = 'archived'::public.khifa_project_status where id = p_project_id;
  elsif v_status = 'archived'::public.khifa_project_status then
    update public.projects set status = 'draft'::public.khifa_project_status where id = p_project_id;
  end if;
end;
$function$;

create or replace function public.khifa_seller_set_project_archived(p_project_id uuid,p_archived boolean)
returns void
language sql
security definer
set search_path to ''
as $function$
  select khifa_private.seller_set_project_archived(p_project_id,p_archived);
$function$;

revoke all on function public.khifa_seller_set_project_archived(uuid,boolean) from public, anon;
grant execute on function public.khifa_seller_set_project_archived(uuid,boolean) to authenticated;

commit;
