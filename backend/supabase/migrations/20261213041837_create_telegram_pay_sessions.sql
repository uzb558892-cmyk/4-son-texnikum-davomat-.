create table if not exists public.telegram_pay_sessions (
  chat_id bigint primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.telegram_pay_sessions enable row level security;
revoke all on public.telegram_pay_sessions from anon, authenticated;
grant select, insert, update on public.telegram_pay_sessions to service_role;
