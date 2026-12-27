-- Multi-tenant Face ID namunalari jadvali (A, B va barcha bazalar uchun xavfsiz/idempotent)

create table if not exists public.student_face_descriptors (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  descriptor jsonb not null,
  sample_index integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_face_descriptors_student_id
  on public.student_face_descriptors(student_id);

create index if not exists idx_student_face_descriptors_org_id
  on public.student_face_descriptors(organization_id);

-- Insert yoki update vaqtida student.organization_id ni avtomatik to'ldirish
create or replace function public.sync_face_descriptor_org_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_org uuid;
begin
  select organization_id into v_student_org
  from public.students
  where id = new.student_id;

  if new.organization_id is null then
    new.organization_id := v_student_org;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_face_descriptor_org_id on public.student_face_descriptors;
create trigger trg_sync_face_descriptor_org_id
  before insert or update on public.student_face_descriptors
  for each row
  execute function public.sync_face_descriptor_org_id();

alter table public.student_face_descriptors enable row level security;

drop policy if exists "face_descriptors_select_same_org" on public.student_face_descriptors;
create policy "face_descriptors_select_same_org"
  on public.student_face_descriptors
  for select
  to authenticated
  using (
    organization_id is not distinct from public.current_org_id()
    or public.current_org_id() is null
  );

drop policy if exists "face_descriptors_insert_same_org" on public.student_face_descriptors;
create policy "face_descriptors_insert_same_org"
  on public.student_face_descriptors
  for insert
  to authenticated
  with check (
    organization_id is not distinct from public.current_org_id()
    or public.current_org_id() is null
  );

drop policy if exists "face_descriptors_delete_same_org" on public.student_face_descriptors;
create policy "face_descriptors_delete_same_org"
  on public.student_face_descriptors
  for delete
  to authenticated
  using (
    organization_id is not distinct from public.current_org_id()
    or public.current_org_id() is null
  );
