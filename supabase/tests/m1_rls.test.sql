begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(22);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test', now()),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test', now()),
  ('00000000-0000-0000-0000-00000000000c', 'pending@example.test', null);

-- User A logs in twice.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select lives_ok('select public.ensure_personal_space()', 'first login provisions');
select lives_ok('select public.ensure_personal_space()', 'second login is accepted');
select is((select count(*) from public.users), 1::bigint, 'A has one users row');
select is((select count(*) from public.spaces where kind = 'PERSONAL'), 1::bigint, 'A has one personal space');
select is((select role from public.space_members), 'OWNER', 'A owns it');
select is((select timezone from public.users), 'Asia/Jakarta', 'timezone defaults to Asia/Jakarta');

-- User B cannot see A.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
select is((select count(*) from public.users), 0::bigint, 'B cannot read A users row');
select is((select count(*) from public.spaces), 0::bigint, 'B cannot read A space');
select is((select count(*) from public.space_members), 0::bigint, 'B cannot read A membership');
select lives_ok('select public.ensure_personal_space()', 'B provisions');
select is((select count(*) from public.spaces), 1::bigint, 'B sees only its own space');

-- Direct writes are denied even for own rows.
select throws_ok($$insert into public.spaces (kind, owner_user_id, name)
  select 'SHARED', id, 'x' from public.users$$, '42501', null, 'no direct insert');
select throws_ok($$update public.space_members set role = 'VIEWER'$$, '42501', null, 'no direct update');
select throws_ok('delete from public.spaces', '42501', null, 'no direct delete');
select throws_ok('delete from public.users', '42501', null, 'no direct user delete');

-- Unverified and anonymous callers.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select throws_ok('select public.ensure_personal_space()', '42501', null, 'unconfirmed user is rejected');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select public.ensure_personal_space()', '42501', null, 'anon cannot provision');
select throws_ok('select * from public.users', '42501', null, 'anon cannot read users');

-- Constraints hold even for a privileged writer.
reset role;
select is((select count(*) from public.users), 2::bigint, 'rejected callers left no rows');
select throws_ok($$insert into public.spaces (kind, owner_user_id, name)
  select 'PERSONAL', id, 'second' from public.users limit 1$$, '23505', null, 'one personal space per owner');
insert into public.users (auth_user_id) values ('00000000-0000-0000-0000-00000000000c');
select throws_ok($$insert into public.space_members (space_id, user_id, role)
  select s.id, u.id, 'OWNER' from public.spaces s, public.users u
  where u.auth_user_id = '00000000-0000-0000-0000-00000000000c' limit 1$$,
  '23505', null, 'one owner per space');
-- Match the constraint name: the RESTRICT error code differs between Postgres versions.
select throws_like($$delete from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$,
  '%users_auth_user_id_fkey%', 'auth user with app data cannot be deleted');

select * from finish();
rollback;
