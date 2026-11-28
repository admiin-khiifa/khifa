-- Run once in the Supabase SQL Editor after this address has signed up and
-- confirmed its email. This does not create or change an Auth user.
do $khifa_bootstrap$
declare
  v_user_id uuid;
  v_active_super_admins integer;
begin
  select u.id into v_user_id
  from auth.users u
  where lower(u.email) = lower('admiin.khiifa@gmail.com')
    and u.email_confirmed_at is not null;

  if v_user_id is null then
    raise exception 'Sign up and confirm admiin.khiifa@gmail.com before running this bootstrap.';
  end if;

  select count(*)::integer into v_active_super_admins
  from public.admin_roles ar
  where ar.role = 'super_admin'::public.khifa_admin_role
    and ar.is_active
    and (ar.expires_at is null or ar.expires_at > now());

  if v_active_super_admins > 0 then
    raise exception 'An active Super Admin already exists; use the admin panel to grant additional roles.';
  end if;

  insert into public.admin_roles(user_id, role, is_active, granted_by, expires_at)
  values (v_user_id, 'super_admin'::public.khifa_admin_role, true, null, null)
  on conflict (user_id) do update
    set role = 'super_admin'::public.khifa_admin_role,
        is_active = true,
        granted_by = null,
        expires_at = null,
        updated_at = now();
end;
$khifa_bootstrap$;