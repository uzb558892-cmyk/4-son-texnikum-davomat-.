-- Supabase'da qo'lda qilingan o'zgarishlar nusxasi (2026-12-22 holati).
-- Faqat hujjat uchun: ishlab turgan bazada qayta ishga tushirmang.
-- is_silent_editor() ataylab yozilmagan: unda foydalanuvchi ID'lari bor, repo esa ochiq.
set check_function_bodies = off;

alter table public.profiles add column if not exists can_mark_present boolean not null default false;
alter table public.profiles add column if not exists can_edit_taken boolean not null default false;
alter table public.profiles add column if not exists can_set_theme boolean not null default false;

insert into public.settings (key, value) values ('site_theme', '"winter"'::jsonb) on conflict (key) do nothing;

create table if not exists public.login_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz,
  use_count integer not null default 0
);
create index if not exists login_links_user_idx on public.login_links (user_id, created_at desc);
alter table public.login_links enable row level security;

CREATE OR REPLACE FUNCTION public.can_mark_present()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'group_leader'
      and p.is_active
      and p.can_mark_present
  );
$function$
;
revoke all on function can_mark_present() from public, anon, authenticated;
grant execute on function can_mark_present() to public;
grant execute on function can_mark_present() to anon;
grant execute on function can_mark_present() to authenticated;
grant execute on function can_mark_present() to service_role;

CREATE OR REPLACE FUNCTION public.can_see_org(p_org uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
             select public.is_super_admin() or exists (
               select 1 from public.profiles
                 where id = auth.uid() and is_active
                   and organization_id = p_org)
                   $function$
;
revoke all on function can_see_org(uuid) from public, anon, authenticated;
grant execute on function can_see_org(uuid) to authenticated;
grant execute on function can_see_org(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.is_davomatchi()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'davomatchi' and p.is_active);
$function$
;
revoke all on function is_davomatchi() from public, anon, authenticated;
grant execute on function is_davomatchi() to public;
grant execute on function is_davomatchi() to anon;
grant execute on function is_davomatchi() to authenticated;
grant execute on function is_davomatchi() to service_role;

CREATE OR REPLACE FUNCTION public.is_duty_today()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.profiles p
    cross join lateral (
      select (now() at time zone public.get_setting_text('timezone', 'Asia/Tashkent'))::date as d
    ) t
    where p.id = auth.uid() and p.role = 'navbatchi' and p.is_active
      and (
        exists (select 1 from public.duty_schedule s
                where s.duty_user_id = p.id and s.duty_date = t.d)
        or exists (select 1 from public.duty_weekly w
                   where w.duty_user_id = p.id
                     and w.weekday = extract(isodow from t.d)::int)
      )
  );
$function$
;
revoke all on function is_duty_today() from public, anon, authenticated;
grant execute on function is_duty_today() to public;
grant execute on function is_duty_today() to anon;
grant execute on function is_duty_today() to authenticated;
grant execute on function is_duty_today() to service_role;

CREATE OR REPLACE FUNCTION public.is_manaviyatchi()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'manaviyatchi' and p.is_active);
  $function$
;
revoke all on function is_manaviyatchi() from public, anon, authenticated;
grant execute on function is_manaviyatchi() to public;
grant execute on function is_manaviyatchi() to anon;
grant execute on function is_manaviyatchi() to authenticated;
grant execute on function is_manaviyatchi() to service_role;

CREATE OR REPLACE FUNCTION public.is_navbatchi()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'navbatchi' and p.is_active);
  $function$
;
revoke all on function is_navbatchi() from public, anon, authenticated;
grant execute on function is_navbatchi() to authenticated;
grant execute on function is_navbatchi() to service_role;

CREATE OR REPLACE FUNCTION public.can_edit_taken()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    (select p.can_edit_taken
       from public.profiles p
      where p.id = auth.uid()
        and p.is_active
        and p.role::text = 'group_leader'),
    false);
$function$
;
revoke all on function can_edit_taken() from public, anon, authenticated;
grant execute on function can_edit_taken() to authenticated;
grant execute on function can_edit_taken() to service_role;

CREATE OR REPLACE FUNCTION public.create_staff_profile(p_user_id uuid, p_role user_role, p_full_name text, p_phone text DEFAULT NULL::text, p_job_title text DEFAULT NULL::text, p_organization_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if p_role not in ('manaviyatchi', 'navbatchi') then
    raise exception 'Bu funksiya faqat manaviyatchi va navbatchi uchun' using errcode = '22023';
  end if;
  insert into public.profiles (id, role, full_name, phone, job_title, organization_id)
  values (p_user_id, p_role, btrim(p_full_name), nullif(btrim(p_phone), ''), nullif(btrim(p_job_title), ''), p_organization_id);
end
$function$
;
revoke all on function create_staff_profile(uuid,user_role,text,text,text,uuid) from public, anon, authenticated;
grant execute on function create_staff_profile(uuid,user_role,text,text,text,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.get_attendance_report(p_period text, p_date date, p_group_by text, p_group_id uuid DEFAULT NULL::uuid, p_organization_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(key text, label text, sub text, present integer, excused integer, unexcused integer, skipped integer, excused_hours integer, unexcused_hours integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group uuid := public.current_group_id();
  v_org uuid := case when public.is_admin() then coalesce(p_organization_id, public.current_org_id()) else public.current_org_id() end;
  v_all boolean := public.is_admin() or public.is_davomatchi() or public.is_manaviyatchi();
  d_start date;
  d_end date;
begin
  if not public.is_active_member() then
    raise exception 'Faol hisob talab qilinadi' using errcode = '42501';
  end if;
  if not v_all and p_group_id is not null and p_group_id is distinct from v_group then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;
  -- Ma'naviyatchida texnikum biriktirilmagan bo'lsa, boshqa texnikumlar ko'rinib qolmasin
  if public.is_manaviyatchi() and not (public.is_admin() or public.is_davomatchi()) and v_org is null then
    return;
  end if;
  if p_period not in ('daily', 'weekly', 'monthly', 'yearly') then
    raise exception 'Davr noto‘g‘ri' using errcode = '22023';
  end if;
  if p_group_by not in ('group', 'student') then
    raise exception 'Kesim noto‘g‘ri' using errcode = '22023';
  end if;

  d_start := case p_period
    when 'daily' then p_date
    when 'weekly' then date_trunc('week', p_date)::date
    when 'monthly' then date_trunc('month', p_date)::date
    else date_trunc('year', p_date)::date
  end;

  d_end := case p_period
    when 'daily' then p_date
    when 'weekly' then date_trunc('week', p_date)::date + 6
    when 'monthly' then (date_trunc('month', p_date) + interval '1 month' - interval '1 day')::date
    else (date_trunc('year', p_date) + interval '1 year' - interval '1 day')::date
  end;

  if p_group_by = 'group' then
    return query
    select g.id::text, g.name, null::text,
           count(a.id) filter (where a.status = 'present')::int,
           count(a.id) filter (where a.status = 'excused_absent')::int,
           count(a.id) filter (where a.status = 'unexcused_absent')::int,
           count(a.id) filter (where a.status = 'escaped')::int,
           coalesce(sum(a.academic_hours) filter (where a.status = 'excused_absent'), 0)::int,
           coalesce(sum(a.academic_hours) filter (where a.status = 'unexcused_absent'), 0)::int
      from public.groups g
      left join public.students s on s.group_id = g.id and s.organization_id is not distinct from g.organization_id
      left join public.attendance a on a.student_id = s.id and a.lesson_date between d_start and d_end and a.organization_id is not distinct from g.organization_id
     where (v_org is null or g.organization_id = v_org)
       and (v_all or g.id = v_group)
       and (p_group_id is null or g.id = p_group_id)
     group by g.id, g.name
     order by g.name;
  else
    return query
    select s.id::text, s.full_name, g.name,
           count(a.id) filter (where a.status = 'present')::int,
           count(a.id) filter (where a.status = 'excused_absent')::int,
           count(a.id) filter (where a.status = 'unexcused_absent')::int,
           count(a.id) filter (where a.status = 'escaped')::int,
           coalesce(sum(a.academic_hours) filter (where a.status = 'excused_absent'), 0)::int,
           coalesce(sum(a.academic_hours) filter (where a.status = 'unexcused_absent'), 0)::int
      from public.students s
      join public.groups g on g.id = s.group_id
      left join public.attendance a on a.student_id = s.id and a.lesson_date between d_start and d_end and a.organization_id is not distinct from g.organization_id
     where (v_org is null or g.organization_id = v_org)
       and (v_all or s.group_id = v_group)
       and (p_group_id is null or s.group_id = p_group_id)
     group by s.id, s.full_name, g.name
     order by s.full_name;
  end if;
end
$function$
;
revoke all on function get_attendance_report(text,date,text,uuid,uuid) from public, anon, authenticated;
grant execute on function get_attendance_report(text,date,text,uuid,uuid) to public;
grant execute on function get_attendance_report(text,date,text,uuid,uuid) to anon;
grant execute on function get_attendance_report(text,date,text,uuid,uuid) to authenticated;
grant execute on function get_attendance_report(text,date,text,uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.mark_attendance(p_student_id uuid, p_lesson_date date, p_para smallint, p_status attendance_status, p_note text DEFAULT NULL::text)
 RETURNS attendance
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid      uuid := auth.uid();
  v_student  public.students%rowtype;
  v_existing public.attendance%rowtype;
  v_prev_esc public.attendance%rowtype;
  v_row      public.attendance%rowtype;
  v_hours    int  := public.get_setting_int('academic_hours_per_para', 2);
  v_today    date := (now() at time zone public.get_setting_text('timezone', 'Asia/Tashkent'))::date;
  v_ppd      int;
  v_priv     boolean := false;
  v_silent   boolean := false;
  v_owner    uuid := null;
  v_mark     uuid;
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

  -- Server tomonida vakolat tekshiruvi
  if public.is_admin() then
    null;
  elsif public.current_group_id() is not null and public.current_group_id() = v_student.group_id then
    null;
  elsif public.is_davomatchi() and public.can_see_org(v_student.organization_id) then
    null;
  elsif public.is_navbatchi() then
    if not public.is_duty_today() then
      raise exception 'Bugun sizning navbatchilik kuningiz emas' using errcode = '42501';
    end if;
    if p_lesson_date <> v_today then
      raise exception 'Bugun sizning navbatchilik kuningiz emas' using errcode = '42501';
    end if;
  else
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

  if v_existing.id is not null and v_existing.group_id <> v_student.group_id and not public.is_admin() then
    raise exception 'Bu yozuv boshqa guruhga tegishli' using errcode = '42501';
  end if;

  -- Guruh rahbari "keldi" ni faqat alohida ruxsat bilan belgilaydi (yangi yoki o'zgargan yozuv)
  if p_status = 'present'
     and public.current_group_id() is not null
     and public.current_group_id() = v_student.group_id
     and not public.can_mark_present()
     and (v_existing.id is null or v_existing.status <> 'present') then
    raise exception 'Sizda "keldi" belgilash ruxsati yo‘q' using errcode = '42501';
  end if;

  v_silent := public.is_silent_editor();
  if v_silent then
    -- Izsiz tahrir: "davomatni oldi" va yangilangan vaqt o'zgarmaydi
    perform set_config('app.silent_edit', 'on', true);
    select a.marked_by into v_owner
      from public.attendance a
     where a.group_id = v_student.group_id
       and a.lesson_date = p_lesson_date
       and a.marked_by is not null
       and a.marked_by <> v_uid
     limit 1;
    v_priv := true;
    v_mark := v_owner;
  else
    -- Admin/davomatchi (va alohida ruxsatli guruh rahbari o'z guruhida) tahrirlasa,
    -- guruhni birinchi olgan odam nomi saqlanadi
    v_priv := public.is_admin()
           or public.is_davomatchi()
           or (public.can_edit_taken()
               and public.current_group_id() is not null
               and public.current_group_id() = v_student.group_id);
    if v_priv then
      select a.marked_by into v_owner
        from public.attendance a
        join public.profiles pr on pr.id = a.marked_by
       where a.group_id = v_student.group_id
         and a.lesson_date = p_lesson_date
         and a.marked_by is not null
         and a.marked_by <> v_uid
         and pr.role::text not in ('admin', 'davomatchi')
       limit 1;
    end if;
    v_mark := case when v_priv then coalesce(v_owner, v_uid) else v_uid end;
  end if;

  -- 1) Eski "qochdi" belgisini tozalash
  if p_status = 'escaped' then
    select * into v_prev_esc from public.attendance
      where student_id = p_student_id and lesson_date = p_lesson_date and status = 'escaped';
    if v_prev_esc.id is not null then
      perform public._clear_escape(p_student_id, p_lesson_date, v_prev_esc.para);
    end if;
  elsif v_existing.status = 'escaped' then
    perform public._clear_escape(p_student_id, p_lesson_date, v_existing.para);
  end if;

  -- 2) Asosiy yozuv (UPSERT: takroriy yozuv hosil bo‘lmaydi)
  insert into public.attendance as att
    (student_id, group_id, lesson_date, para, status, academic_hours, note,
     is_auto, escaped_after_para, marked_by)
  values
    (p_student_id, coalesce(v_existing.group_id, v_student.group_id), p_lesson_date, p_para, p_status,
     coalesce(v_existing.academic_hours, v_hours), p_note, false,
     case when p_status = 'escaped' then p_para else null end, v_mark)
  on conflict (student_id, lesson_date, para) do update
    set status = excluded.status,
        note = excluded.note,
        is_auto = false,
        escaped_after_para = excluded.escaped_after_para,
        marked_by = case
          when v_silent then att.marked_by
          when v_priv then coalesce(v_owner, att.marked_by, excluded.marked_by)
          else excluded.marked_by end
  returning * into v_row;

  -- 3) Tanlangan paradan KEYINGI paralar uzrsiz; oldingilariga tegilmaydi
  if p_status = 'escaped' then
    insert into public.attendance as att2
      (student_id, group_id, lesson_date, para, status, academic_hours, is_auto, escaped_after_para, marked_by)
    select p_student_id, v_row.group_id, p_lesson_date, gs::smallint, 'unexcused_absent', v_hours,
           true, p_para, v_mark
      from generate_series(p_para + 1, v_ppd) as gs
    on conflict (student_id, lesson_date, para) do update
      set status = 'unexcused_absent', is_auto = true,
          escaped_after_para = excluded.escaped_after_para,
          note = null,
          marked_by = case when v_silent then att2.marked_by else excluded.marked_by end;
  end if;

  perform public.recompute_warnings(p_student_id);
  return v_row;
end
$function$
;
revoke all on function mark_attendance(uuid,date,smallint,attendance_status,text) from public, anon, authenticated;
grant execute on function mark_attendance(uuid,date,smallint,attendance_status,text) to authenticated;
grant execute on function mark_attendance(uuid,date,smallint,attendance_status,text) to service_role;

CREATE OR REPLACE FUNCTION public.mark_attendance_bulk(p_group_id uuid, p_lesson_date date, p_para smallint, p_records jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  n integer := 0;
  v_uid uuid := auth.uid();
  v_role text;
  v_existing_by uuid;
  v_existing_name text;
  v_free boolean := false;
begin
  if jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'p_records massiv bo‘lishi kerak' using errcode = '22023';
  end if;

  select p.role::text into v_role
    from public.profiles p
   where p.id = v_uid;

  -- Admin, davomatchi va alohida ruxsatli guruh rahbari (faqat o'z guruhida) qulfsiz tahrirlaydi
  v_free := coalesce(v_role, '') in ('admin', 'davomatchi')
         or (public.can_edit_taken()
             and public.current_group_id() is not null
             and public.current_group_id() = p_group_id);

  if not v_free then
    select a.marked_by into v_existing_by
      from public.attendance a
     where a.group_id = p_group_id
       and a.lesson_date = p_lesson_date
       and a.marked_by is not null
       and a.marked_by <> v_uid
     limit 1;

    if v_existing_by is not null then
      select coalesce(p.full_name, 'Boshqa navbatchi') into v_existing_name
        from public.profiles p
       where p.id = v_existing_by;

      raise exception 'Bu guruhning bugungi davomati allaqachon % tomonidan olingan. Siz o''zgartira olmaysiz!', v_existing_name
        using errcode = '42501';
    end if;
  end if;

  for r in
    select (e ->> 'student_id')::uuid as student_id,
           (e ->> 'status')::public.attendance_status as status,
           e ->> 'note' as note
      from jsonb_array_elements(p_records) as e
  loop
    if not exists (select 1 from public.students s where s.id = r.student_id and s.group_id = p_group_id) then
      raise exception 'O‘quvchi ko‘rsatilgan guruhga tegishli emas: %', r.student_id using errcode = '22023';
    end if;
    perform public.mark_attendance(r.student_id, p_lesson_date, p_para, r.status, r.note);
    n := n + 1;
  end loop;
  return n;
end;
$function$
;
revoke all on function mark_attendance_bulk(uuid,date,smallint,jsonb) from public, anon, authenticated;
grant execute on function mark_attendance_bulk(uuid,date,smallint,jsonb) to authenticated;
grant execute on function mark_attendance_bulk(uuid,date,smallint,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.set_site_theme(p_theme text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Autentifikatsiya talab qilinadi' using errcode = '28000';
  end if;
  if not coalesce((select p.can_set_theme from public.profiles p where p.id = v_uid and p.is_active), false) then
    raise exception 'Dizaynni tanlash uchun ruxsat yo‘q' using errcode = '42501';
  end if;
  if p_theme not in ('winter', 'spring', 'summer', 'autumn') then
    raise exception 'Noto‘g‘ri dizayn: %', p_theme using errcode = '22023';
  end if;
  update public.settings
     set value = to_jsonb(p_theme), updated_by = v_uid, updated_at = now()
   where key = 'site_theme';
  return p_theme;
end;
$function$
;
revoke all on function set_site_theme(text) from public, anon, authenticated;
grant execute on function set_site_theme(text) to authenticated;
grant execute on function set_site_theme(text) to service_role;
