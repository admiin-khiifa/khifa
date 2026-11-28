begin;
create index if not exists project_verification_files_project_id_idx
  on public.project_verification_files(project_id);
create index if not exists project_verification_files_uploaded_by_idx
  on public.project_verification_files(uploaded_by);
commit;