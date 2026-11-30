begin;

create or replace function public.block_readonly_second_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if v_email = '2-administrator@gmail.com' then
    raise exception '2-administrator@gmail.com faqat ko‘rish (read-only) rejimida ishlaydi'
      using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

do $$
declare
  t text;
  trg_name text;
begin
  foreach t in array array[
    'profiles',
    'groups',
    'students',
    'attendance',
    'duty_schedule',
    'announcements',
    'settings',
    'organizations'
  ]
  loop
    if to_regclass(format('public.%I', t)) is not null then
      trg_name := format('trg_block_readonly_2nd_admin_%s', t);
      execute format('drop trigger if exists %I on public.%I', trg_name, t);
      execute format(
        'create trigger %I before insert or update or delete on public.%I for each row execute function public.block_readonly_second_admin()',
        trg_name,
        t
      );
    end if;
  end loop;
end $$;

commit;
