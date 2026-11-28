-- Capture privileged changes without logging user-entered document contents.
begin;

drop trigger if exists khifa_audit_admin_roles on public.admin_roles;
create trigger khifa_audit_admin_roles
  after insert or update on public.admin_roles
  for each row execute function khifa_private.write_admin_audit_log();

drop trigger if exists khifa_audit_user_suspensions on public.user_suspensions;
create trigger khifa_audit_user_suspensions
  after insert or update on public.user_suspensions
  for each row execute function khifa_private.write_admin_audit_log();

drop trigger if exists khifa_audit_reports on public.reports;
create trigger khifa_audit_reports
  after update on public.reports
  for each row when (
    old.status is distinct from new.status
    or old.assigned_to is distinct from new.assigned_to
    or old.resolution_note is distinct from new.resolution_note
  ) execute function khifa_private.write_admin_audit_log();

drop trigger if exists khifa_audit_platform_settings on public.platform_settings;
create trigger khifa_audit_platform_settings
  after insert or update on public.platform_settings
  for each row execute function khifa_private.write_admin_audit_log();

drop trigger if exists khifa_audit_admin_user_notes on public.admin_user_notes;
create trigger khifa_audit_admin_user_notes
  after insert on public.admin_user_notes
  for each row execute function khifa_private.write_admin_audit_log();

commit;