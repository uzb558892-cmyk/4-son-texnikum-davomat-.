BEGIN;

ALTER TABLE public.profiles DISABLE TRIGGER profiles_guard_trg;

WITH target_user AS (
  SELECT id
  FROM auth.users
  WHERE lower(email) = lower('ulugbeka912@gmail.com')
  LIMIT 1
)
UPDATE public.profiles p
SET role = 'group_leader',
    updated_at = now()
WHERE p.role = 'admin'
  AND p.id IS DISTINCT FROM (SELECT id FROM target_user);

WITH target_user AS (
  SELECT id
  FROM auth.users
  WHERE lower(email) = lower('ulugbeka912@gmail.com')
  LIMIT 1
)
UPDATE public.profiles p
SET role = 'admin',
    is_active = true,
    updated_at = now()
FROM target_user t
WHERE p.id = t.id;

ALTER TABLE public.profiles ENABLE TRIGGER profiles_guard_trg;

SELECT p.id, u.email, p.full_name, p.role, p.is_active
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
WHERE lower(u.email) = lower('ulugbeka912@gmail.com') OR p.role = 'admin';

COMMIT;
