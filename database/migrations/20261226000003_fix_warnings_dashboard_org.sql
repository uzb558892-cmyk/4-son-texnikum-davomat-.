begin;

create or replace function public.get_unexcused_warnings(
  p_group_id uuid default null::uuid,
  p_organization_id uuid default null::uuid
)
returns table(
  student_id uuid,
  full_name text,
  group_id uuid,
  group_name text,
  unexcused_hours integer,
  threshold_hours integer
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
  v_threshold int := public.get_setting_int('warning_threshold_hours', 18);
begin
  if not public.is_active_member() then
    raise exception 'Faol hisob talab qilinadi' using errcode = '42501';
  end if;

  if p_organization_id is not null and not public.can_see_org(p_organization_id) then
    raise exception 'Boshqa tashkilot ma’lumotlariga ruxsat yo‘q' using errcode = '42501';
  end if;

  v_org := coalesce(p_organization_id, v_caller_org);
  if v_org is null then
    return;
  end if;

  if not v_all and p_group_id is not null and p_group_id is distinct from v_group then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  return query
  select
    s.id as student_id,
    s.full_name,
    s.group_id,
    g.name as group_name,
    coalesce(sum(a.academic_hours) filter (where a.status = 'unexcused_absent'), 0)::int as unexcused_hours,
    v_threshold as threshold_hours
  from public.students s
  join public.groups g on g.id = s.group_id and g.organization_id = s.organization_id
  left join public.attendance a on a.student_id = s.id and a.organization_id = s.organization_id
  where s.is_active
    and g.organization_id = v_org
    and (v_all or s.group_id = v_group)
    and (p_group_id is null or s.group_id = p_group_id)
  group by s.id, s.full_name, s.group_id, g.name
  having coalesce(sum(a.academic_hours) filter (where a.status = 'unexcused_absent'), 0) >= v_threshold
  order by unexcused_hours desc, s.full_name;
end
$function$;

revoke all on function public.get_unexcused_warnings(uuid, uuid) from public, anon;
grant execute on function public.get_unexcused_warnings(uuid, uuid) to authenticated, service_role;

create or replace function public.get_dashboard_stats(
  p_date date default current_date,
  p_group_id uuid default null::uuid,
  p_organization_id uuid default null::uuid
)
returns table(
  total_students integer,
  present_count integer,
  excused_count integer,
  unexcused_count integer,
  escaped_count integer,
  warnings_count integer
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
begin
  if not public.is_active_member() then
    raise exception 'Faol hisob talab qilinadi' using errcode = '42501';
  end if;

  if p_organization_id is not null and not public.can_see_org(p_organization_id) then
    raise exception 'Boshqa tashkilot ma’lumotlariga ruxsat yo‘q' using errcode = '42501';
  end if;

  v_org := coalesce(p_organization_id, v_caller_org);
  if v_org is null then
    return;
  end if;

  if not v_all and p_group_id is not null and p_group_id is distinct from v_group then
    raise exception 'Bu guruh uchun ruxsat yo‘q' using errcode = '42501';
  end if;

  return query
  with scoped_students as (
    select s.id, s.group_id, s.organization_id
    from public.students s
    join public.groups g on g.id = s.group_id and g.organization_id = s.organization_id
    where s.is_active
      and g.organization_id = v_org
      and (v_all or s.group_id = v_group)
      and (p_group_id is null or s.group_id = p_group_id)
  ),
  today_att as (
    select a.student_id, a.status
    from public.attendance a
    join scoped_students ss on ss.id = a.student_id and ss.organization_id = a.organization_id
    where a.lesson_date = p_date
  ),
  warn_cnt as (
    select count(*)::int as cnt
    from public.get_unexcused_warnings(p_group_id, v_org)
  )
  select
    (select count(*)::int from scoped_students) as total_students,
    (select count(*)::int from today_att where status = 'present') as present_count,
    (select count(*)::int from today_att where status = 'excused_absent') as excused_count,
    (select count(*)::int from today_att where status = 'unexcused_absent') as unexcused_count,
    (select count(*)::int from today_att where status = 'escaped') as escaped_count,
    (select cnt from warn_cnt) as warnings_count;
end
$function$;

revoke all on function public.get_dashboard_stats(date, uuid, uuid) from public, anon;
grant execute on function public.get_dashboard_stats(date, uuid, uuid) to authenticated, service_role;

commit;
