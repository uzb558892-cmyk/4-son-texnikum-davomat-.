begin;

create or replace function public.create_second_admin_profile(
  p_user_id uuid,
  p_full_name text,
  p_phone text,
  p_job_title text,
  p_organization_id uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('davomat_admin_limit'));

  if not exists (select 1 from public.profiles where is_primary) then
    raise exception 'Asosiy administrator topilmadi' using errcode = 'P0001';
  end if;

  if (select count(*) from public.profiles where role = 'admin') >= 10 then
    raise exception 'Administratorlar soni chegarasiga yetildi (maksimum 10 ta)' using errcode = 'P0001';
  end if;

  v_org_id := p_organization_id;
  if v_org_id is null then
    select id into v_org_id from public.organizations where code = 4 limit 1;
  elsif not exists (select 1 from public.organizations where id = v_org_id and is_active = true) then
    raise exception 'Tanlangan texnikum topilmadi yoki faol emas' using errcode = 'P0001';
  end if;

  perform set_config('app.bootstrapping', 'on', true);
  insert into public.profiles (id, role, full_name, phone, job_title, organization_id)
  values (
    p_user_id,
    'admin',
    btrim(p_full_name),
    nullif(btrim(p_phone), ''),
    nullif(btrim(p_job_title), ''),
    v_org_id
  );
end $$;

revoke all on function public.create_second_admin_profile(uuid, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_second_admin_profile(uuid, text, text, text, uuid) to service_role;

commit;
