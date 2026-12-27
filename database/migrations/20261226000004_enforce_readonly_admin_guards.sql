begin;

create or replace function public.assert_not_readonly_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_ro boolean := false;
begin
  if to_regprocedure('public.is_readonly_admin()') is not null then
    execute 'select coalesce(public.is_readonly_admin(), false)' into v_is_ro;
  end if;

  if v_is_ro then
    raise exception 'Read-only administrator ma’lumotlarni o‘zgartira olmaydi' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.assert_not_readonly_admin() from public, anon;
grant execute on function public.assert_not_readonly_admin() to authenticated, service_role;

create or replace function public.update_setting(p_key text, p_value jsonb)
returns public.settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.settings;
  v_int int;
begin
  perform public.assert_not_readonly_admin();

  if not public.is_admin() then
    raise exception 'Faqat administrator' using errcode = '42501';
  end if;

  case p_key
    when 'academic_hours_per_para' then
      v_int := (p_value #>> '{}')::int;
      if v_int not between 1 and 6 then raise exception 'academic_hours_per_para 1..6 bo‘lishi kerak' using errcode = '22023'; end if;
    when 'paras_per_day' then
      v_int := (p_value #>> '{}')::int;
      if v_int not between 1 and 8 then raise exception 'paras_per_day 1..8 bo‘lishi kerak' using errcode = '22023'; end if;
    when 'warning_threshold_hours' then
      v_int := (p_value #>> '{}')::int;
      if v_int not between 1 and 1000 then raise exception 'warning_threshold_hours 1..1000 bo‘lishi kerak' using errcode = '22023'; end if;
    when 'college_name' then
      if jsonb_typeof(p_value) <> 'string' or length(btrim(p_value #>> '{}')) = 0 then
        raise exception 'college_name bo‘sh bo‘lmagan matn bo‘lishi kerak' using errcode = '22023';
      end if;
    when 'timezone' then
      if jsonb_typeof(p_value) <> 'string' or length(btrim(p_value #>> '{}')) = 0 then
        raise exception 'timezone bo‘sh bo‘lmagan matn bo‘lishi kerak' using errcode = '22023';
      end if;
    else
      raise exception 'Noma’lum sozlama kaliti: %', p_key using errcode = '22023';
  end case;

  update public.settings
     set value = p_value,
         updated_at = now()
   where key = p_key
  returning * into v_row;

  return v_row;
end;
$$;

commit;

create or replace function public.mark_attendance_bulk(
  p_group_id    uuid,
  p_lesson_date date,
  p_para        smallint,
  p_records     jsonb
) returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_grp_org uuid;
  n integer := 0;
begin
  perform public.assert_not_readonly_admin();

  if jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'p_records massiv bo‘lishi kerak' using errcode = '22023';
  end if;

  select g.organization_id into v_grp_org
  from public.groups g
  where g.id = p_group_id;

  if v_grp_org is null or not public.can_see_org(v_grp_org) then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  for r in
    select (e ->> 'student_id')::uuid as student_id,
           (e ->> 'status')::public.attendance_status as status,
           e ->> 'note' as note
    from jsonb_array_elements(p_records) as e
  loop
    if not exists (
      select 1 from public.students s
      where s.id = r.student_id
        and s.group_id = p_group_id
        and s.organization_id = v_grp_org
    ) then
      raise exception 'O‘quvchi ko‘rsatilgan guruhga tegishli emas: %', r.student_id using errcode = '22023';
    end if;
    perform public.mark_attendance(r.student_id, p_lesson_date, p_para, r.status, r.note);
    n := n + 1;
  end loop;
  return n;
end;
$$;
