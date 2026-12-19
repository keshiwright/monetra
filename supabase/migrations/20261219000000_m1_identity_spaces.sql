-- M1: users, spaces, space_members, and first-login provisioning.
-- Clients may only SELECT their own rows. All M1 writes go through
-- public.ensure_personal_space().

create table public.users (
  id uuid primary key default gen_random_uuid(),
  -- "restrict" is deliberate until the account deletion policy is decided.
  auth_user_id uuid not null unique references auth.users (id) on delete restrict,
  display_name text check (char_length(display_name) between 1 and 100),
  timezone text not null default 'Asia/Jakarta' check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('PERSONAL', 'SHARED', 'INDEPENDENT')),
  owner_user_id uuid not null references public.users (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index spaces_one_personal_per_owner
  on public.spaces (owner_user_id) where kind = 'PERSONAL';

create table public.space_members (
  space_id uuid not null references public.spaces (id) on delete restrict,
  user_id uuid not null references public.users (id) on delete restrict,
  role text not null check (role in ('OWNER', 'ADMIN', 'EDITOR', 'VIEWER')),
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (space_id, user_id)
);

create unique index space_members_one_owner
  on public.space_members (space_id) where role = 'OWNER';
create index space_members_user_space on public.space_members (user_id, space_id);

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

create trigger users_set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger spaces_set_updated_at before update on public.spaces
  for each row execute function public.set_updated_at();
create trigger space_members_set_updated_at before update on public.space_members
  for each row execute function public.set_updated_at();

-- Supabase grants broad privileges on new public objects by default.
revoke all on table public.users, public.spaces, public.space_members
  from public, anon, authenticated;
grant select on table public.users, public.spaces, public.space_members to authenticated;

alter table public.users enable row level security;
alter table public.spaces enable row level security;
alter table public.space_members enable row level security;

create policy users_select_self on public.users
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

-- Own memberships only. A policy that reads space_members from itself would
-- recurse; listing co-members is a later milestone.
create policy space_members_select_own on public.space_members
  for select to authenticated
  using (user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid())));

create policy spaces_select_member on public.spaces
  for select to authenticated
  using (id in (select m.space_id from public.space_members m));

create function public.ensure_personal_space() returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_auth_id uuid := auth.uid();
  v_user_id uuid;
  v_space_id uuid;
begin
  if not exists (
    select 1 from auth.users a
    where a.id = v_auth_id
      and a.email is not null
      and a.email_confirmed_at is not null
      and a.is_anonymous is not true
      and a.deleted_at is null
  ) then
    raise exception 'verified user required' using errcode = '42501';
  end if;

  -- ON CONFLICT waits for a concurrent first login, so the SELECT that
  -- follows sees the winning row.
  insert into public.users (auth_user_id) values (v_auth_id)
    on conflict (auth_user_id) do nothing;
  select u.id into strict v_user_id from public.users u where u.auth_user_id = v_auth_id;

  insert into public.spaces (kind, owner_user_id, name)
    values ('PERSONAL', v_user_id, 'Personal')
    on conflict (owner_user_id) where kind = 'PERSONAL' do nothing;
  select s.id into strict v_space_id from public.spaces s
    where s.owner_user_id = v_user_id and s.kind = 'PERSONAL';

  insert into public.space_members (space_id, user_id, role)
    values (v_space_id, v_user_id, 'OWNER')
    on conflict (space_id, user_id) do nothing;

  return v_space_id;
end;
$$;

revoke all on function public.ensure_personal_space() from public, anon, authenticated;
grant execute on function public.ensure_personal_space() to authenticated;
