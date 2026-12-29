begin;

create or replace function public.mark_attendance(
  p_student_id  uuid,
  p_lesson_date date,
  p_para        smallint,
  p_status      public.attendance_status,
  p_note        text default null
) returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_student  public.students%rowtype;
  v_existing public.attendance%rowtype;
  v_prev_esc public.attendance%rowtype;
  v_row      public.attendance%rowtype;
  v_hours    int  := public.get_setting_int('academic_hours_per_para', 2);
  v_today    date := (now() at time zone public.get_setting_text('timezone', 'Asia/Tashkent'))::date;
  v_ppd      int;
begin
  if v_uid is null then
    raise exception 'Autentifikatsiya talab qilinadi' using errcode = '28000';
  end if;

  select * into v_student from public.students where id = p_student_id;
  if not found then
    raise exception 'O‘quvchi topilmadi' using errcode = 'P0002';
  end if;
  if not v_student.is_active then
    raise exception 'O‘quvchi faol emas' using errcode = '22023';
  end if;

  if v_student.organization_id is null or not public.can_see_org(v_student.organization_id) then
    raise exception 'Boshqa tashkilot o‘quvchisi uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  if not (
    (public.is_admin() and v_student.organization_id = public.current_org_id())
    or (public.current_group_id() is not null and public.current_group_id() = v_student.group_id)
  ) then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  if p_lesson_date > v_today then
    raise exception 'Kelajak sanasiga davomat belgilab bo‘lmaydi' using errcode = '22023';
  end if;

  v_ppd := public.paras_per_day_for(v_student.group_id);
  if p_para < 1 or p_para > v_ppd then
    raise exception 'Para raqami 1..% oralig‘ida bo‘lishi kerak', v_ppd using errcode = '22023';
  end if;

  if p_status = 'escaped' then
    if p_para > 3 then
      raise exception 'Darsdan qochdi faqat 1, 2 yoki 3-paradan keyin belgilanadi' using errcode = '22023';
    end if;
    if p_para >= v_ppd then
      raise exception 'Bu paradan keyin rejalashtirilgan para yo‘q' using errcode = '22023';
    end if;
  end if;

  select * into v_existing from public.attendance
   where student_id = p_student_id and lesson_date = p_lesson_date and para = p_para;

  if found then
    if p_status = 'escaped' and v_existing.status <> 'escaped' then
      select * into v_prev_esc from public.attendance
       where student_id = p_student_id and lesson_date = p_lesson_date and status = 'escaped' and id <> v_existing.id
       limit 1;
      if found then
        raise exception 'Bu o‘quvchiga bugun allaqachon «Darsdan qochdi» belgilangan (%-para)', v_prev_esc.para
          using errcode = '23505';
      end if;
    end if;

    update public.attendance
       set status         = p_status,
           academic_hours = case when p_status = 'present' then 0 else v_hours end,
           note           = coalesce(p_note, note),
           organization_id = v_student.organization_id,
           marked_by      = v_uid,
           updated_at      = now()
     where id = v_existing.id
    returning * into v_row;
    return v_row;
  end if;

  if p_status = 'escaped' then
    select * into v_prev_esc from public.attendance
     where student_id = p_student_id and lesson_date = p_lesson_date and status = 'escaped'
     limit 1;
    if found then
      raise exception 'Bu o‘quvchiga bugun allaqachon «Darsdan qochdi» belgilangan (%-para)', v_prev_esc.para
        using errcode = '23505';
    end if;
  end if;

  insert into public.attendance (
    student_id, group_id, organization_id, lesson_date, para, status, academic_hours, note, marked_by
  ) values (
    v_student.id, v_student.group_id, v_student.organization_id, p_lesson_date, p_para, p_status,
    case when p_status = 'present' then 0 else v_hours end,
    p_note, v_uid
  )
  returning * into v_row;

  return v_row;
end;
$$;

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

commit;
