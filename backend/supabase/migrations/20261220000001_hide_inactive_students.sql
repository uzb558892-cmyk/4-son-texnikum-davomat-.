create or replace view public.students_overview
with (security_invoker = true) as
select
    s.id,
    g.organization_id,
    s.full_name,
    s.group_id,
    g.name as group_name,
    s.phone,
    s.parent_phone,
    s.is_active
from public.students s
join public.groups g on g.id = s.group_id
where s.is_active is true;
