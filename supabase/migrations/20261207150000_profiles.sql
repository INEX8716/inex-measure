-- public.profiles: login id, role, active flag for IN-EX accounts.
-- Auth email is always `{login_id}@inex.local` and is created by the manage-users function.
--
-- Bootstrap the first super admin after creating the auth user in the dashboard
-- (email admin@inex.local, email confirmed):
--   insert into public.profiles (id, login_id, name, role, active)
--   values ('<auth.users.id>', 'admin', '관리자', 'SUPER_ADMIN', true);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login_id text not null unique,
  name text not null,
  role text not null check (role in ('SUPER_ADMIN', 'OFFICE', 'FIELD')),
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid()
    and active = true
$$;

revoke all on function public.current_user_role() from public;
grant execute on function public.current_user_role() to authenticated;

alter table public.profiles enable row level security;

grant select on public.profiles to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_select_super_admin" on public.profiles;
create policy "profiles_select_super_admin"
  on public.profiles
  for select
  to authenticated
  using (public.current_user_role() = 'SUPER_ADMIN');
