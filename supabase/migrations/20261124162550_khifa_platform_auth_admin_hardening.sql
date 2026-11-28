-- Additive Khifa marketplace, moderation, admin, storage, and audit improvements.
-- This migration is scoped to the Khifa project and does not remove or rewrite user rows.

begin;

alter table public.projects
  add column if not exists monthly_profit numeric check (monthly_profit is null or monthly_profit >= 0),
  add column if not exists monthly_visits bigint check (monthly_visits is null or monthly_visits >= 0),
  add column if not exists project_age text check (project_age is null or char_length(project_age) <= 80),
  add column if not exists income_source text check (income_source is null or char_length(income_source) <= 120),
  add column if not exists sale_reason text check (sale_reason is null or char_length(sale_reason) <= 500);

alter table public.admin_role_permissions
  add column if not exists is_enabled boolean not null default true;

create table if not exists public.project_verification_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete restrict,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  document_type text not null check (document_type in ('ownership', 'financial')),
  storage_path text not null unique check (char_length(storage_path) between 1 and 500),
  original_name text not null check (char_length(original_name) between 1 and 255),
  created_at timestamptz not null default now()
);

create or replace function khifa_private.is_current_user_suspended()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.user_suspensions us
    where us.user_id = (select auth.uid())
      and us.revoked_at is null
      and us.starts_at <= pg_catalog.now()
      and (us.ends_at is null or us.ends_at > pg_catalog.now())
  );
$function$;

revoke all on function khifa_private.is_current_user_suspended() from public, anon;
grant execute on function khifa_private.is_current_user_suspended() to authenticated;

alter table public.project_verification_files enable row level security;
revoke all on table public.project_verification_files from anon, authenticated;
grant select, insert on table public.project_verification_files to authenticated;

create policy "Khifa sellers add verification files to own projects"
  on public.project_verification_files for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and not khifa_private.is_current_user_suspended()
    and exists (
      select 1 from public.projects p
      join public.profiles pr on pr.id = p.seller_id
      where p.id = project_verification_files.project_id
        and p.seller_id = (select auth.uid())
        and pr.account_type = 'seller'::public.khifa_account_type
    )
  );

create policy "Khifa owners and moderators read verification files"
  on public.project_verification_files for select to authenticated
  using (
    uploaded_by = (select auth.uid())
    or khifa_private.has_admin_permission('projects.moderate')
  );

-- Keep the existing project rows, but prevent client-side hard deletion and
-- prevent sellers from changing ownership or publishing status through REST.
revoke insert, update, delete on table public.projects from anon, authenticated;
grant select on table public.projects to anon, authenticated;
grant insert (
  seller_id, category_id, title, description, project_type, price_amount,
  currency, project_url, demo_url, monthly_profit, monthly_visits,
  project_age, income_source, sale_reason
) on public.projects to authenticated;
grant update (
  category_id, title, description, project_type, price_amount, currency,
  project_url, demo_url, monthly_profit, monthly_visits, project_age,
  income_source, sale_reason
) on public.projects to authenticated;

-- Public clients never need TRUNCATE, REFERENCES, or TRIGGER privileges.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke delete on table public.projects, public.project_images, public.project_categories from anon, authenticated;
revoke insert, update, delete on table public.admin_roles, public.admin_role_permissions,
  public.admin_audit_logs from anon, authenticated;

-- Sellers may add image metadata, but this release preserves uploaded records.
revoke update, delete on table public.project_images from anon, authenticated;
grant select on table public.project_images to anon, authenticated;
grant insert on table public.project_images to authenticated;

create policy "Khifa moderators read project images"
  on public.project_images for select to authenticated
  using (khifa_private.has_admin_permission('projects.moderate'));

create policy "Khifa administrators read all projects"
  on public.projects for select to authenticated
  using (khifa_private.has_admin_permission('projects.view'));

create policy "Khifa administrators read and manage categories"
  on public.project_categories for select to authenticated
  using (khifa_private.has_admin_permission('categories.view'));

create policy "Khifa administrators add categories"
  on public.project_categories for insert to authenticated
  with check (khifa_private.has_admin_permission('categories.manage'));

create policy "Khifa administrators update categories"
  on public.project_categories for update to authenticated
  using (khifa_private.has_admin_permission('categories.manage'))
  with check (khifa_private.has_admin_permission('categories.manage'));

create policy "Khifa administrators read offers"
  on public.offers for select to authenticated
  using (khifa_private.has_admin_permission('offers.view'));

create policy "Khifa administrators update offers"
  on public.offers for update to authenticated
  using (khifa_private.has_admin_permission('offers.manage'))
  with check (khifa_private.has_admin_permission('offers.manage'));

create policy "Khifa suspended users cannot update profiles"
  on public.profiles as restrictive for update to authenticated
  using (not khifa_private.is_current_user_suspended())
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot submit projects"
  on public.projects as restrictive for insert to authenticated
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot edit projects"
  on public.projects as restrictive for update to authenticated
  using (not khifa_private.is_current_user_suspended())
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot manage favorites"
  on public.favorites as restrictive for all to authenticated
  using (not khifa_private.is_current_user_suspended())
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot manage offers"
  on public.offers as restrictive for all to authenticated
  using (not khifa_private.is_current_user_suspended())
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot add project images"
  on public.project_images as restrictive for insert to authenticated
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot add verification files"
  on public.project_verification_files as restrictive for insert to authenticated
  with check (not khifa_private.is_current_user_suspended());

create policy "Khifa suspended users cannot submit reports"
  on public.reports as restrictive for insert to authenticated
  with check (not khifa_private.is_current_user_suspended());

-- Create only Khifa-specific buckets; preserve any existing bucket configuration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('khifa-project-images', 'khifa-project-images', true, 5242880, array['image/jpeg','image/png']),
  ('khifa-project-verification', 'khifa-project-verification', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "Khifa public project images can be read"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'khifa-project-images');

create policy "Khifa sellers upload project images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'khifa-project-images'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.seller_id = (select auth.uid())
    )
  );

create policy "Khifa sellers upload private verification files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'khifa-project-verification'
    and not khifa_private.is_current_user_suspended()
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.projects p
      where p.id::text = (storage.foldername(name))[2]
        and p.seller_id = (select auth.uid())
    )
  );

create policy "Khifa owners and moderators read private verification files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'khifa-project-verification'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or khifa_private.has_admin_permission('projects.moderate')
    )
  );

create or replace function khifa_private.is_current_user_suspended()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.user_suspensions us
    where us.user_id = (select auth.uid())
      and us.revoked_at is null
      and us.starts_at <= pg_catalog.now()
      and (us.ends_at is null or us.ends_at > pg_catalog.now())
  );
$function$;

revoke all on function khifa_private.is_current_user_suspended() from public, anon;
grant execute on function khifa_private.is_current_user_suspended() to authenticated;

create or replace function khifa_private.has_admin_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select not khifa_private.is_current_user_suspended() and exists (
    select 1
    from public.admin_roles ar
    join public.admin_role_permissions rp on rp.role = ar.role
    where ar.user_id = (select auth.uid())
      and ar.is_active
      and (ar.expires_at is null or ar.expires_at > pg_catalog.now())
      and rp.permission_key = p_permission
      and rp.is_enabled
  );
$function$;

revoke all on function khifa_private.has_admin_permission(text) from public, anon;
grant execute on function khifa_private.has_admin_permission(text) to authenticated;

create or replace function khifa_private.write_admin_audit_log()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_old jsonb := '{}'::jsonb;
  v_new jsonb := '{}'::jsonb;
  v_fields jsonb := '[]'::jsonb;
  v_entity_id text;
begin
  if tg_op <> 'INSERT' then v_old := pg_catalog.to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := pg_catalog.to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select coalesce(pg_catalog.jsonb_agg(e.key order by e.key), '[]'::jsonb)
      into v_fields
    from pg_catalog.jsonb_each(v_new) as e(key, value)
    where v_old -> e.key is distinct from e.value;
  elsif tg_op = 'INSERT' then
    v_fields := '["created"]'::jsonb;
  else
    v_fields := '["deleted"]'::jsonb;
  end if;

  if tg_table_name = 'admin_role_permissions' then
    v_entity_id := coalesce(v_new ->> 'role', v_old ->> 'role') || ':'
      || coalesce(v_new ->> 'permission_key', v_old ->> 'permission_key');
  else
    v_entity_id := coalesce(
      v_new ->> 'id', v_new ->> 'project_id', v_new ->> 'user_id',
      v_new ->> 'setting_key', v_new ->> 'permission_key', v_new ->> 'slug',
      v_old ->> 'id', v_old ->> 'project_id', v_old ->> 'user_id',
      v_old ->> 'setting_key', v_old ->> 'permission_key', v_old ->> 'slug'
    );
  end if;

  insert into public.admin_audit_logs(actor_id, action, entity_type, entity_id, details)
  values (
    (select auth.uid()),
    pg_catalog.lower(tg_op),
    tg_table_name,
    v_entity_id,
    pg_catalog.jsonb_build_object('changed_fields', v_fields)
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

-- Keep an audit trail for moderation outcomes, offers, category edits, and permission changes.
create trigger audit_project_status_changes
  after update of status on public.projects
  for each row when (old.status is distinct from new.status)
  execute function khifa_private.write_admin_audit_log();

create trigger audit_offer_status_changes
  after update of status on public.offers
  for each row when (old.status is distinct from new.status)
  execute function khifa_private.write_admin_audit_log();

create trigger audit_project_categories
  after insert or update on public.project_categories
  for each row execute function khifa_private.write_admin_audit_log();

create trigger audit_admin_role_permissions
  after insert or update on public.admin_role_permissions
  for each row execute function khifa_private.write_admin_audit_log();

create or replace function khifa_private.admin_my_permissions()
returns table(permission_key text)
language sql
stable
security definer
set search_path to ''
as $function$
  select rp.permission_key
  from public.admin_roles ar
  join public.admin_role_permissions rp on rp.role = ar.role
  where ar.user_id = (select auth.uid())
    and ar.is_active
    and (ar.expires_at is null or ar.expires_at > pg_catalog.now())
    and rp.is_enabled
    and not khifa_private.is_current_user_suspended()
  order by rp.permission_key;
$function$;

create or replace function khifa_private.admin_list_users(
  p_search text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table(
  id uuid,
  email text,
  display_name text,
  account_type text,
  created_at timestamptz,
  admin_role text,
  admin_active boolean,
  is_suspended boolean
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('users.view') then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select u.id, u.email::text, pr.display_name, pr.account_type::text, u.created_at,
         ar.role::text, ar.is_active,
         exists (
           select 1 from public.user_suspensions us
           where us.user_id = u.id and us.revoked_at is null
             and us.starts_at <= pg_catalog.now()
             and (us.ends_at is null or us.ends_at > pg_catalog.now())
         )
  from auth.users u
  left join public.profiles pr on pr.id = u.id
  left join public.admin_roles ar on ar.user_id = u.id
  where coalesce(p_search, '') = ''
     or u.email ilike ('%' || left(trim(p_search), 80) || '%')
     or pr.display_name ilike ('%' || left(trim(p_search), 80) || '%')
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 100)
  offset least(greatest(coalesce(p_offset, 0), 0), 50000);
end;
$function$;

create or replace function khifa_private.admin_list_roles()
returns table(
  id uuid,
  email text,
  display_name text,
  role text,
  is_active boolean,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('admins.view') then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select ar.user_id, u.email::text, pr.display_name, ar.role::text,
         ar.is_active and (ar.expires_at is null or ar.expires_at > pg_catalog.now()),
         ar.expires_at, ar.created_at
  from public.admin_roles ar
  join auth.users u on u.id = ar.user_id
  left join public.profiles pr on pr.id = ar.user_id
  order by ar.created_at desc;
end;
$function$;

create or replace function khifa_private.admin_list_permissions()
returns table(role text, permission_key text, is_enabled boolean)
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('admins.manage') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select rp.role::text, rp.permission_key, rp.is_enabled
  from public.admin_role_permissions rp
  order by rp.role, rp.permission_key;
end;
$function$;

create or replace function khifa_private.admin_set_role(
  p_user_id uuid,
  p_role public.khifa_admin_role,
  p_active boolean,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_old_role public.khifa_admin_role;
  v_old_active boolean;
  v_other_superadmins integer;
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('admins.manage') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'admins cannot change their own role' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if p_active and p_role is null then
    raise exception 'an active role is required' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= pg_catalog.now() then
    raise exception 'expiry must be in the future' using errcode = '22023';
  end if;

  select ar.role, ar.is_active into v_old_role, v_old_active
  from public.admin_roles ar where ar.user_id = p_user_id for update;

  if v_old_role = 'super_admin'::public.khifa_admin_role
     and coalesce(v_old_active, false)
     and (not p_active or p_role is distinct from 'super_admin'::public.khifa_admin_role) then
    select count(*)::integer into v_other_superadmins
    from public.admin_roles ar
    where ar.user_id <> p_user_id
      and ar.role = 'super_admin'::public.khifa_admin_role
      and ar.is_active
      and (ar.expires_at is null or ar.expires_at > pg_catalog.now());
    if v_other_superadmins = 0 then
      raise exception 'at least one active super admin must remain' using errcode = '23514';
    end if;
  end if;

  insert into public.admin_roles(user_id, role, is_active, granted_by, expires_at)
  values (p_user_id, coalesce(p_role, v_old_role), coalesce(p_active, false),
          (select auth.uid()), p_expires_at)
  on conflict (user_id) do update
  set role = coalesce(p_role, public.admin_roles.role),
      is_active = coalesce(p_active, false),
      granted_by = case when coalesce(p_active, false) then (select auth.uid()) else public.admin_roles.granted_by end,
      expires_at = case when coalesce(p_active, false) then p_expires_at else public.admin_roles.expires_at end,
      updated_at = pg_catalog.now();
end;
$function$;

create or replace function khifa_private.admin_set_permission(
  p_role public.khifa_admin_role,
  p_permission_key text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('admins.manage') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_role is null or p_permission_key is null or p_enabled is null then
    raise exception 'role, permission, and enabled state are required' using errcode = '22023';
  end if;
  if p_role = 'super_admin'::public.khifa_admin_role
     and p_permission_key in ('admins.manage', 'audit.view', 'dashboard.view')
     and not p_enabled then
    raise exception 'core super admin permissions cannot be disabled' using errcode = '23514';
  end if;
  if not exists (select 1 from public.admin_role_permissions rp where rp.permission_key = p_permission_key) then
    raise exception 'permission key not found' using errcode = 'P0002';
  end if;

  insert into public.admin_role_permissions(role, permission_key, is_enabled)
  values (p_role, p_permission_key, p_enabled)
  on conflict (role, permission_key) do update
  set is_enabled = excluded.is_enabled;
end;
$function$;

create or replace function khifa_private.admin_set_suspension(
  p_user_id uuid,
  p_reason text,
  p_active boolean,
  p_ends_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('users.suspend') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'admins cannot suspend themselves' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if p_active and (p_reason is null or char_length(trim(p_reason)) < 5) then
    raise exception 'a suspension reason of at least 5 characters is required' using errcode = '22023';
  end if;
  if p_ends_at is not null and p_ends_at <= pg_catalog.now() then
    raise exception 'end time must be in the future' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.admin_roles ar
    where ar.user_id = p_user_id and ar.is_active
      and (ar.expires_at is null or ar.expires_at > pg_catalog.now())
  ) and not khifa_private.has_admin_permission('admins.manage') then
    raise exception 'only a super admin can suspend an admin' using errcode = '42501';
  end if;

  if p_active then
    insert into public.user_suspensions(user_id, reason, starts_at, ends_at, created_by)
    values (p_user_id, trim(p_reason), pg_catalog.now(), p_ends_at, (select auth.uid()));
  else
    update public.user_suspensions us
    set revoked_at = pg_catalog.now(), revoked_by = (select auth.uid())
    where us.user_id = p_user_id and us.revoked_at is null
      and us.starts_at <= pg_catalog.now()
      and (us.ends_at is null or us.ends_at > pg_catalog.now());
  end if;
end;
$function$;

create or replace function khifa_private.submit_project_for_review(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_status public.khifa_project_status;
begin
  if (select auth.uid()) is null or khifa_private.is_current_user_suspended() then
    raise exception 'sign in with an active account first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles pr
    where pr.id = (select auth.uid()) and pr.account_type = 'seller'::public.khifa_account_type
  ) then
    raise exception 'seller account required' using errcode = '42501';
  end if;

  select p.status into v_status from public.projects p
  where p.id = p_project_id and p.seller_id = (select auth.uid()) for update;
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if v_status in ('sold'::public.khifa_project_status, 'archived'::public.khifa_project_status) then
    raise exception 'sold or archived projects cannot be submitted' using errcode = '23514';
  end if;

  update public.projects set status = 'draft'::public.khifa_project_status where id = p_project_id;
  insert into public.project_moderation(project_id, status, moderator_id, moderation_note, reviewed_at)
  values (p_project_id, 'pending'::public.khifa_moderation_status, null, null, null)
  on conflict (project_id) do update
  set status = 'pending'::public.khifa_moderation_status,
      moderator_id = null, moderation_note = null, reviewed_at = null,
      updated_at = pg_catalog.now();
end;
$function$;

create or replace function khifa_private.admin_moderate_project(
  p_project_id uuid,
  p_status public.khifa_moderation_status,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_project_status public.khifa_project_status;
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('projects.moderate') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_status not in ('approved'::public.khifa_moderation_status,
                      'rejected'::public.khifa_moderation_status,
                      'changes_requested'::public.khifa_moderation_status) then
    raise exception 'invalid moderation decision' using errcode = '22023';
  end if;
  if p_note is not null and char_length(p_note) > 2000 then
    raise exception 'moderation note is too long' using errcode = '22023';
  end if;
  select p.status into v_project_status from public.projects p
  where p.id = p_project_id for update;
  if not found then raise exception 'project not found' using errcode = 'P0002'; end if;
  if v_project_status in ('sold'::public.khifa_project_status, 'archived'::public.khifa_project_status) then
    raise exception 'sold or archived projects cannot be moderated' using errcode = '23514';
  end if;

  insert into public.project_moderation(project_id, status, moderator_id, moderation_note, reviewed_at)
  values (p_project_id, p_status, (select auth.uid()), p_note, pg_catalog.now())
  on conflict (project_id) do update
  set status = excluded.status, moderator_id = excluded.moderator_id,
      moderation_note = excluded.moderation_note, reviewed_at = excluded.reviewed_at,
      updated_at = pg_catalog.now();

  update public.projects
  set status = case when p_status = 'approved'::public.khifa_moderation_status
                    then 'published'::public.khifa_project_status
                    else 'draft'::public.khifa_project_status end
  where id = p_project_id;
end;
$function$;

create or replace function khifa_private.admin_set_setting(
  p_setting_key text,
  p_setting_value jsonb,
  p_description text default null,
  p_is_public boolean default false
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if (select auth.uid()) is null or not khifa_private.has_admin_permission('settings.manage') then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_setting_key is null or p_setting_key !~ '^[a-z][a-z0-9_.-]{1,79}$' then
    raise exception 'invalid setting key' using errcode = '22023';
  end if;
  if p_description is not null and char_length(p_description) > 500 then
    raise exception 'description is too long' using errcode = '22023';
  end if;

  insert into public.platform_settings(setting_key, setting_value, description, is_public, updated_by)
  values (p_setting_key, coalesce(p_setting_value, 'null'::jsonb), p_description,
          coalesce(p_is_public, false), (select auth.uid()))
  on conflict (setting_key) do update
  set setting_value = excluded.setting_value, description = excluded.description,
      is_public = excluded.is_public, updated_by = excluded.updated_by,
      updated_at = pg_catalog.now();
end;
$function$;

-- Public RPC entry points are callable by authenticated users only. Each private
-- implementation checks the caller's DB-backed role and permission.
create or replace function public.khifa_admin_my_permissions()
returns table(permission_key text)
language sql stable security definer set search_path to ''
as $function$ select * from khifa_private.admin_my_permissions(); $function$;

create or replace function public.khifa_admin_list_users(p_search text default null, p_limit integer default 100, p_offset integer default 0)
returns table(id uuid,email text,display_name text,account_type text,created_at timestamptz,admin_role text,admin_active boolean,is_suspended boolean)
language sql stable security definer set search_path to ''
as $function$ select * from khifa_private.admin_list_users(p_search,p_limit,p_offset); $function$;

create or replace function public.khifa_admin_list_roles()
returns table(id uuid,email text,display_name text,role text,is_active boolean,expires_at timestamptz,created_at timestamptz)
language sql stable security definer set search_path to ''
as $function$ select * from khifa_private.admin_list_roles(); $function$;

create or replace function public.khifa_admin_list_permissions()
returns table(role text,permission_key text,is_enabled boolean)
language sql stable security definer set search_path to ''
as $function$ select * from khifa_private.admin_list_permissions(); $function$;

create or replace function public.khifa_admin_set_role(p_user_id uuid,p_role public.khifa_admin_role,p_active boolean,p_expires_at timestamptz default null)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.admin_set_role(p_user_id,p_role,p_active,p_expires_at); $function$;

create or replace function public.khifa_admin_set_permission(p_role public.khifa_admin_role,p_permission_key text,p_enabled boolean)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.admin_set_permission(p_role,p_permission_key,p_enabled); $function$;

create or replace function public.khifa_admin_set_suspension(p_user_id uuid,p_reason text,p_active boolean,p_ends_at timestamptz default null)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.admin_set_suspension(p_user_id,p_reason,p_active,p_ends_at); $function$;

create or replace function public.khifa_submit_project_for_review(p_project_id uuid)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.submit_project_for_review(p_project_id); $function$;

create or replace function public.khifa_admin_moderate_project(p_project_id uuid,p_status public.khifa_moderation_status,p_note text default null)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.admin_moderate_project(p_project_id,p_status,p_note); $function$;

create or replace function public.khifa_admin_set_setting(p_setting_key text,p_setting_value jsonb,p_description text default null,p_is_public boolean default false)
returns void language sql security definer set search_path to ''
as $function$ select khifa_private.admin_set_setting(p_setting_key,p_setting_value,p_description,p_is_public); $function$;

revoke all on function public.khifa_admin_my_permissions() from public, anon;
revoke all on function public.khifa_admin_list_users(text,integer,integer) from public, anon;
revoke all on function public.khifa_admin_list_roles() from public, anon;
revoke all on function public.khifa_admin_list_permissions() from public, anon;
revoke all on function public.khifa_admin_set_role(uuid,public.khifa_admin_role,boolean,timestamptz) from public, anon;
revoke all on function public.khifa_admin_set_permission(public.khifa_admin_role,text,boolean) from public, anon;
revoke all on function public.khifa_admin_set_suspension(uuid,text,boolean,timestamptz) from public, anon;
revoke all on function public.khifa_submit_project_for_review(uuid) from public, anon;
revoke all on function public.khifa_admin_moderate_project(uuid,public.khifa_moderation_status,text) from public, anon;
revoke all on function public.khifa_admin_set_setting(text,jsonb,text,boolean) from public, anon;

grant execute on function public.khifa_admin_my_permissions() to authenticated;
grant execute on function public.khifa_admin_list_users(text,integer,integer) to authenticated;
grant execute on function public.khifa_admin_list_roles() to authenticated;
grant execute on function public.khifa_admin_list_permissions() to authenticated;
grant execute on function public.khifa_admin_set_role(uuid,public.khifa_admin_role,boolean,timestamptz) to authenticated;
grant execute on function public.khifa_admin_set_permission(public.khifa_admin_role,text,boolean) to authenticated;
grant execute on function public.khifa_admin_set_suspension(uuid,text,boolean,timestamptz) to authenticated;
grant execute on function public.khifa_submit_project_for_review(uuid) to authenticated;
grant execute on function public.khifa_admin_moderate_project(uuid,public.khifa_moderation_status,text) to authenticated;
grant execute on function public.khifa_admin_set_setting(text,jsonb,text,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
