-- Manaviyatchi/admin: bitta guruh bo'yicha davomat statistikasi (faqat ism va hisoblar)
create or replace function public.get_group_stats(p_group_id uuid, p_from date, p_to date)
returns table(student_id uuid, student_name text, present_cnt integer, excused_cnt integer, unexcused_cnt integer, escaped_cnt integer, total_cnt integer)
language plpgsql stable security definer set search_path = ''
as $fn$
begin
  if not (public.is_manaviyatchi() or public.is_admin()) then
    raise exception 'Ruxsat yo‘q' using errcode = '42501';
  end if;
  if not exists (select 1 from public.groups g where g.id = p_group_id and public.can_see_org(g.organization_id)) then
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
  left join public.attendance a on a.student_id = s.id and a.lesson_date between p_from and p_to
  where s.group_id = p_group_id and s.is_active
  group by s.id, s.full_name
  order by s.full_name;
end
$fn$;
revoke all on function public.get_group_stats(uuid, date, date) from public, anon;
grant execute on function public.get_group_stats(uuid, date, date) to authenticated;
