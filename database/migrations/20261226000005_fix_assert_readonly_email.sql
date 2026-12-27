begin;

create or replace function public.assert_not_readonly_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if v_email = '2-administrator@gmail.com' then
    raise exception '2-administrator@gmail.com faqat ko‘rish (read-only) rejimida ishlaydi' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.assert_not_readonly_admin() from public, anon;
grant execute on function public.assert_not_readonly_admin() to authenticated, service_role;

commit;
