-- =====================================================================
-- 1, 2, 3, 4, 5-SON TEXNIKUMLAR UCHUN MULTI-TENANT TAYYORGARLIK
-- Hozirgi 4-son texnikum ma'lumotlarini saqlagan holda, kelajakda
-- boshqa texnikumlarning o'qituvchi va o'quvchilarini bazaga
-- to'qnashuvsiz sig'dirish uchun zamin yaratadi.
-- =====================================================================
begin;

-- 1) Tashkilotlar (texnikumlar) jadvali
create table if not exists public.organizations (
  id         uuid primary key default gen_random_uuid(),
  code       smallint not null unique check (code between 1 and 99),
  slug       text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name       text not null check (length(btrim(name)) between 2 and 120),
  short_name text not null check (length(btrim(short_name)) between 2 and 60),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists organizations_set_updated_at on public.organizations;
create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

insert into public.organizations (code, slug, name, short_name) values
  (1, '1-texnikum', '1-son Texnikum', '1-SON TEXNIKUM'),
  (2, '2-texnikum', '2-son Texnikum', '2-SON TEXNIKUM'),
  (3, '3-texnikum', '3-son Texnikum', '3-SON TEXNIKUM'),
  (4, '4-texnikum', '4-son Texnikum', '4-SON TEXNIKUM'),
  (5, '5-texnikum', '5-son Texnikum', '5-SON TEXNIKUM')
on conflict (code) do nothing;

-- 2) Asosiy jadvallarga organization_id qo'shish
alter table public.profiles         add column if not exists organization_id uuid references public.organizations (id) on delete restrict;
alter table public.groups           add column if not exists organization_id uuid references public.organizations (id) on delete restrict;
alter table public.students         add column if not exists organization_id uuid references public.organizations (id) on delete restrict;
alter table public.attendance       add column if not exists organization_id uuid references public.organizations (id) on delete restrict;
alter table public.attendance_audit add column if not exists organization_id uuid references public.organizations (id) on delete restrict;
alter table public.warning_letters  add column if not exists organization_id uuid references public.organizations (id) on delete restrict;

-- 3) Mavjud yozuvlarni 4-son texnikumga biriktirish
do $$
declare
  v_org4 uuid;
begin
  select id into v_org4 from public.organizations where code = 4;
  if v_org4 is null then
    raise exception '4-son texnikum topilmadi';
  end if;

  update public.profiles         set organization_id = v_org4 where organization_id is null;
  update public.groups           set organization_id = v_org4 where organization_id is null;
  update public.students         set organization_id = v_org4 where organization_id is null;
  update public.attendance       set organization_id = v_org4 where organization_id is null;
  update public.attendance_audit set organization_id = v_org4 where organization_id is null;
  update public.warning_letters  set organization_id = v_org4 where organization_id is null;
end $$;

-- 4) Guruh nomi global unique emas, (organization_id, name) bo'yicha unique bo'lsin
alter table public.groups drop constraint if exists groups_name_key;
drop index if exists public.groups_org_name_unique;
create unique index groups_org_name_unique
  on public.groups (organization_id, lower(btrim(name)));

-- 5) O'qituvchi / o'quvchi importida qulaylik: organization_id avtomatik to'ldirish
create or replace function public.fill_org_from_group() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_org4 uuid;
begin
  if new.group_id is not null then
    select g.organization_id into v_org from public.groups g where g.id = new.group_id;
  end if;
  if v_org is null then
    select id into v_org4 from public.organizations where code = 4;
    v_org := v_org4;
  end if;
  new.organization_id := coalesce(new.organization_id, v_org);
  return new;
end $$;

drop trigger if exists students_fill_org_trg on public.students;
create trigger students_fill_org_trg before insert or update of group_id on public.students
  for each row execute function public.fill_org_from_group();

drop trigger if exists attendance_fill_org_trg on public.attendance;
create trigger attendance_fill_org_trg before insert or update of group_id on public.attendance
  for each row execute function public.fill_org_from_group();

-- 6) Ko'p o'quvchi va davomat yozuvlari uchun indekslar
create index if not exists profiles_org_idx         on public.profiles (organization_id, role);
create index if not exists groups_org_idx           on public.groups (organization_id, is_active);
create index if not exists students_org_group_idx   on public.students (organization_id, group_id, is_active);
create index if not exists attendance_org_date_idx  on public.attendance (organization_id, lesson_date, group_id);
create index if not exists warning_letters_org_idx  on public.warning_letters (organization_id, status);

-- 7) organizations jadvali uchun RLS
alter table public.organizations enable row level security;
revoke all on public.organizations from anon, authenticated;
grant select on public.organizations to authenticated;

drop policy if exists organizations_select_auth on public.organizations;
create policy organizations_select_auth on public.organizations
  for select to authenticated using (is_active = true);

commit;
