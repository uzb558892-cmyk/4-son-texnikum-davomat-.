create table if not exists public.ai_actions_log (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid(),
  organization_id uuid references public.organizations(id),
  command text not null,
  actions jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.ai_actions_log enable row level security;
drop policy if exists ai_log_select on public.ai_actions_log;
create policy ai_log_select on public.ai_actions_log for select to authenticated
  using (public.is_super_admin());
drop policy if exists ai_log_insert on public.ai_actions_log;
create policy ai_log_insert on public.ai_actions_log for insert to authenticated
  with check (public.is_super_admin() and user_id = auth.uid());
