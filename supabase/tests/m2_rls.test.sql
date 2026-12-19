-- Cross-user denial, anon denial, and no direct writes.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(18);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000002b0', 'owner@example.test', now()),
  ('00000000-0000-0000-0000-0000000002c0', 'other@example.test', now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000002b0","role":"authenticated"}', true);
select set_config('t.space', public.ensure_personal_space()::text, true);
select set_config('t.wallet', public.create_wallet(gen_random_uuid(), 'Mine', 1000)::text, true);
select set_config('t.tx', (select id::text from public.financial_transactions), true);

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000002c0","role":"authenticated"}', true);

-- Before provisioning there is no users row.
select throws_ok($$select public.create_wallet(gen_random_uuid(), 'x')$$,
  '42501', null, 'unprovisioned user cannot create a wallet');
select set_config('t.space', public.ensure_personal_space()::text, true);
select set_config('t.other', public.create_wallet(gen_random_uuid(), 'Theirs')::text, true);

select is((select count(*) from public.wallets), 1::bigint, 'sees only own wallet');
select is((select count(*) from public.financial_transactions), 0::bigint, 'no foreign transactions');
select is((select count(*) from public.ledger_entries), 0::bigint, 'no foreign entries');
select is((select count(*) from public.wallet_balances), 1::bigint, 'balance view applies RLS');
select is((select count(*) from public.transaction_history), 0::bigint, 'history view applies RLS');

select throws_ok($$select public.post_transaction(gen_random_uuid(), 'EXPENSE',
  current_setting('t.wallet')::uuid, 1, now())$$, 'UB001', null, 'cannot post to a foreign wallet');
select throws_ok($$select public.post_transfer(gen_random_uuid(),
  current_setting('t.other')::uuid, current_setting('t.wallet')::uuid, 1, now())$$,
  'UB001', null, 'cannot transfer into a foreign wallet');
select throws_ok($$select public.post_transfer(gen_random_uuid(),
  current_setting('t.wallet')::uuid, current_setting('t.other')::uuid, 1, now())$$,
  'UB001', null, 'cannot transfer out of a foreign wallet');
select throws_ok($$select public.reverse_transaction(gen_random_uuid(),
  current_setting('t.tx')::uuid, 'x')$$, 'UB001', null, 'cannot reverse a foreign transaction');
select throws_ok($$select public.archive_wallet(current_setting('t.wallet')::uuid)$$,
  'UB001', null, 'cannot archive a foreign wallet');

select throws_ok($$insert into public.wallets (owner_user_id, name, idempotency_key, request_hash)
  select id, 'x', gen_random_uuid(), 'x' from public.users$$, '42501', null, 'no direct wallet insert');
select throws_ok($$insert into public.ledger_entries
  (transaction_id, wallet_id, owner_user_id, signed_amount_minor)
  values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 1)$$,
  '42501', null, 'no direct ledger insert');
select throws_ok('delete from public.financial_transactions', '42501', null, 'no direct delete');
select throws_ok($$select private.require_user_id()$$, '42501', null, 'helpers are not callable');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select * from public.wallets', '42501', null, 'anon cannot read wallets');
select throws_ok('select * from public.wallet_balances', '42501', null, 'anon cannot read balances');
select throws_ok($$select public.create_wallet(gen_random_uuid(), 'x')$$,
  '42501', null, 'anon cannot call RPC');

select * from finish();
rollback;
