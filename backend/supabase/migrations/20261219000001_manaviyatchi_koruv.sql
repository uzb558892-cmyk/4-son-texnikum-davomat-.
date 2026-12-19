-- Manaviyatchi: o'z texnikumi guruhlari va ogohlantirishlarini ko'rish (faqat o'qish)
alter policy groups_select on public.groups using ((public.is_admin() and public.can_see_org(organization_id)) or (id = public.current_group_id()) or (public.is_davomatchi() and public.can_see_org(organization_id)) or ((select public.is_duty_today()) and (organization_id = (select public.current_org_id()))) or (public.is_manaviyatchi() and public.can_see_org(organization_id)));

alter policy warning_letters_select on public.warning_letters using ((public.is_admin() and public.can_see_org(organization_id)) or (student_id in (select s.id from public.students s where s.group_id = public.current_group_id())) or (public.is_manaviyatchi() and public.can_see_org(organization_id)));

do $$ declare d text; begin
  if (select prosrc from pg_proc where proname='get_unexcused_warnings' and pronamespace='public'::regnamespace) not like '%is_manaviyatchi%' then
    d := pg_get_functiondef('public.get_unexcused_warnings(uuid,uuid)'::regprocedure);
    d := replace(d, 'public.is_admin() or public.is_davomatchi()', 'public.is_admin() or public.is_davomatchi() or public.is_manaviyatchi()');
    execute d;
  end if;
end $$;
