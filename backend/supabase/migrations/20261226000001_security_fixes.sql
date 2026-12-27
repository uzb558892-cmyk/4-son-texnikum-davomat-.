begin;

create or replace function public.fill_org_from_group()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if new.group_id is null then
    raise exception 'group_id bo‘sh bo‘lishi mumkin emas' using errcode = '22023';
  end if;

  select g.organization_id into v_org
  from public.groups g
  where g.id = new.group_id;

  if v_org is null then
    raise exception 'Guruh topilmadi yoki organization_id belgilanmagan' using errcode = '22023';
  end if;

  if tg_op = 'INSERT' and new.organization_id is not null and new.organization_id is distinct from v_org then
    raise exception 'organization_id guruh tashkilotiga mos emas' using errcode = '42501';
  end if;

  new.organization_id := v_org;
  return new;
end;
$$;

create or replace function public.get_attendance_report(
  p_period text,
  p_date date,
  p_group_by text,
  p_group_id uuid default null::uuid,
  p_organization_id uuid default null::uuid
)
returns table(
  key text,
  label text,
  sub text,
  present integer,
  excused integer,
  unexcused integer,
  skipped integer,
  excused_hours integer,
  unexcused_hours integer
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_group uuid := public.current_group_id();
  v_caller_org uuid := public.current_org_id();
  v_org uuid;
  v_all boolean := public.is_admin() or public.is_davomatchi() or public.is_manaviyatchi();
  d_start date;
  d_end date;
begin
  if not public.is_active_member() then
    raise exception 'Faol hisob talab qilinadi' using errcode = '42501';
  end if;

  v_org := coalesce(v_caller_org, p_organization_id);
  if p_organization_id is not null and v_caller_org is not null and p_organization_id is distinct from v_caller_org then
    raise exception 'Boshqa tashkilot ma’lumotlariga ruxsat yo‘q' using errcode = '42501';
  end if;
  if v_org is null then
    return;
  end if;

  if not v_all and p_group_id is not null and p_group_id is distinct from v_group then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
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
      left join public.students s on s.group_id = g.id and s.organization_id = g.organization_id
      left join public.attendance a on a.student_id = s.id and a.lesson_date between d_start and d_end and a.organization_id = g.organization_id
     where g.organization_id = v_org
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
      join public.groups g on g.id = s.group_id and g.organization_id = s.organization_id
      left join public.attendance a on a.student_id = s.id and a.lesson_date between d_start and d_end and a.organization_id = g.organization_id
     where g.organization_id = v_org
       and (v_all or s.group_id = v_group)
       and (p_group_id is null or s.group_id = p_group_id)
     group by s.id, s.full_name, g.name
     order by s.full_name;
  end if;
end
$function$;

revoke all on function public.get_attendance_report(text, date, text, uuid, uuid) from public, anon;
grant execute on function public.get_attendance_report(text, date, text, uuid, uuid) to authenticated, service_role;

create or replace function public.get_group_stats(p_group_id uuid, p_from date, p_to date)
returns table(
  student_id uuid,
  student_name text,
  present_cnt integer,
  excused_cnt integer,
  unexcused_cnt integer,
  escaped_cnt integer,
  total_cnt integer
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not (public.is_manaviyatchi() or public.is_admin()) then
    raise exception 'Ruxsat yo‘q' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.groups g
    where g.id = p_group_id and public.can_see_org(g.organization_id)
  ) then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  return query
  select s.id, s.full_name,
    (count(a.id) filter (where a.status = 'present'))::integer,
    (count(a.id) filter (where a.status = 'excused_absent'))::integer,
    (count(a.id) filter (where a.status = 'unexcused_absent'))::integer,
    (count(a.id) filter (where a.status = 'escaped'))::integer,
    (count(a.id))::integer
  from public.students s
  left join public.attendance a
    on a.student_id = s.id
   and a.organization_id = s.organization_id
   and a.lesson_date between p_from and p_to
  where s.group_id = p_group_id and s.is_active
  group by s.id, s.full_name
  order by s.full_name;
end
$fn$;

revoke all on function public.get_group_stats(uuid, date, date) from public, anon;
grant execute on function public.get_group_stats(uuid, date, date) to authenticated;

commit;
