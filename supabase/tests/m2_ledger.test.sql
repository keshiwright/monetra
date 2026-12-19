-- Balances, validation, invariants, and idempotency through the RPC functions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(43);

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000002a0', 'ledger@example.test', now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000002a0","role":"authenticated"}', true);
select set_config('t.space', public.ensure_personal_space()::text, true);

create function pg_temp.balance(p_wallet text) returns bigint language sql as
$$ select balance_minor from public.wallet_balances
   where wallet_id = current_setting(p_wallet)::uuid $$;

-- Opening balances.
select set_config('t.a', public.create_wallet(
  '10000000-0000-0000-0000-000000000001', 'Cash', 50000)::text, true);
select set_config('t.b', public.create_wallet(
  '10000000-0000-0000-0000-000000000002', 'Bank')::text, true);
select is(pg_temp.balance('t.a'), 50000::bigint, 'Rp50.000 is stored as 50000');
select is(pg_temp.balance('t.b'), 0::bigint, 'zero opening balance');
select is((select count(*) from public.financial_transactions where kind = 'OPENING'),
  1::bigint, 'zero opening creates no OPENING transaction');

-- Income, expense, transfer.
select set_config('t.income', public.post_transaction(
  '20000000-0000-0000-0000-000000000001', 'INCOME',
  current_setting('t.a')::uuid, 20000, '2026-01-02T00:00:00Z', 'salary')::text, true);
select set_config('t.expense', public.post_transaction(
  '20000000-0000-0000-0000-000000000002', 'EXPENSE',
  current_setting('t.a')::uuid, 5000, '2026-01-03T00:00:00Z')::text, true);
select set_config('t.transfer', public.post_transfer(
  '20000000-0000-0000-0000-000000000003',
  current_setting('t.a')::uuid, current_setting('t.b')::uuid, 30000, '2026-01-04T00:00:00Z')::text, true);
select is(pg_temp.balance('t.a'), 35000::bigint, 'source after income, expense, transfer');
select is(pg_temp.balance('t.b'), 30000::bigint, 'destination after transfer');
select is((select sum(signed_amount_minor) from public.ledger_entries
  where transaction_id = current_setting('t.transfer')::uuid), 0::numeric, 'transfer sums to zero');
select is((select coalesce(sum(amount_minor), 0) from public.transaction_history
  where kind in ('INCOME', 'EXPENSE') and counts_in_reports), 25000::numeric,
  'transfer and opening are not income or expense');
select lives_ok('set constraints all immediate', 'posted rows satisfy the balance check');
set constraints all deferred;

-- Negative balances are allowed.
select lives_ok($$select public.post_transaction(
  '20000000-0000-0000-0000-000000000004', 'EXPENSE',
  current_setting('t.b')::uuid, 40000, now())$$, 'expense may overdraw');
select is(pg_temp.balance('t.b'), -10000::bigint, 'balance goes negative');

-- Idempotency.
select is(public.post_transaction(
  '20000000-0000-0000-0000-000000000001', 'INCOME',
  current_setting('t.a')::uuid, 20000, '2026-01-02T00:00:00Z', 'salary'),
  current_setting('t.income')::uuid, 'replay returns the first result');
select is(pg_temp.balance('t.a'), 35000::bigint, 'replay posts nothing');
select throws_ok($$select public.post_transaction(
  '20000000-0000-0000-0000-000000000001', 'INCOME',
  current_setting('t.a')::uuid, 20001, '2026-01-02T00:00:00Z', 'salary')$$,
  'UB003', null, 'same key with different content is rejected');
select is(public.create_wallet('10000000-0000-0000-0000-000000000001', 'Cash', 50000),
  current_setting('t.a')::uuid, 'wallet replay returns the same wallet');
select throws_ok($$select public.create_wallet('10000000-0000-0000-0000-000000000001', 'Other', 50000)$$,
  'UB003', null, 'wallet key with different content is rejected');

-- Validation.
select throws_ok($$select public.create_wallet(gen_random_uuid(), 'x', -1)$$,
  'UB002', null, 'negative opening balance');
select throws_ok($$select public.create_wallet(gen_random_uuid(), '  ')$$,
  'UB002', null, 'blank name');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, 0, now())$$, 'UB002', null, 'zero amount');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, -5, now())$$, 'UB002', null, 'negative amount');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, '1.5', now())$$, '22P02', null, 'fractional amount');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, 1000000000000001, now())$$, 'UB002', null, 'oversized amount');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'OPENING',
  current_setting('t.a')::uuid, 1, now())$$, 'UB002', null, 'OPENING cannot be posted directly');
select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, 1, now() + interval '1 hour')$$, 'UB002', null, 'future date');
select throws_ok($$select public.post_transfer(gen_random_uuid(),
  current_setting('t.a')::uuid, current_setting('t.a')::uuid, 1, now())$$,
  'UB002', null, 'transfer to the same wallet');

select throws_ok($$select public.post_transaction(gen_random_uuid(), 'INCOME',
  current_setting('t.a')::uuid, 1, '-infinity')$$, 'UB002', null, 'infinite date');
select throws_ok($$select public.create_wallet(gen_random_uuid(), 'x', 1, '-infinity')$$,
  'UB002', null, 'infinite opening date');

-- Reversal.
select set_config('t.reversal', public.reverse_transaction(
  '30000000-0000-0000-0000-000000000001', current_setting('t.transfer')::uuid, 'wrong wallet')::text, true);
select is(pg_temp.balance('t.a'), 65000::bigint, 'reversal restores the source');
select is(pg_temp.balance('t.b'), -40000::bigint, 'reversal restores the destination');
select is((select is_reversed and not counts_in_reports from public.transaction_history
  where id = current_setting('t.transfer')::uuid), true, 'original stays visible and is marked');
select is((select counts_in_reports from public.transaction_history
  where id = current_setting('t.reversal')::uuid), false, 'reversal is not counted');
select is(public.reverse_transaction(
  '30000000-0000-0000-0000-000000000001', current_setting('t.transfer')::uuid, 'wrong wallet'),
  current_setting('t.reversal')::uuid, 'reversal replay returns the first result');
select throws_ok($$select public.reverse_transaction(gen_random_uuid(),
  current_setting('t.transfer')::uuid, 'again')$$, 'UB005', null, 'double reversal');
select throws_ok($$select public.reverse_transaction(gen_random_uuid(),
  current_setting('t.reversal')::uuid, 'undo')$$, 'UB005', null, 'reversal of a reversal');
select throws_ok($$select public.reverse_transaction(gen_random_uuid(),
  current_setting('t.income')::uuid, '')$$, 'UB002', null, 'reason is required');

-- Archived wallets.
select lives_ok($$select public.archive_wallet(current_setting('t.b')::uuid)$$, 'archive');
select lives_ok($$select public.archive_wallet(current_setting('t.b')::uuid)$$, 'archive twice');
select throws_ok($$select public.post_transfer(gen_random_uuid(),
  current_setting('t.a')::uuid, current_setting('t.b')::uuid, 1, now())$$,
  'UB004', null, 'archived wallet cannot receive');
select throws_ok($$select public.post_transfer(gen_random_uuid(),
  current_setting('t.b')::uuid, current_setting('t.a')::uuid, 1, now())$$,
  'UB004', null, 'archived wallet cannot send');
select lives_ok($$select public.reverse_transaction(gen_random_uuid(),
  (select t.id from public.financial_transactions t
   join public.ledger_entries e on e.transaction_id = t.id
   where t.kind = 'EXPENSE' and e.wallet_id = current_setting('t.b')::uuid),
  'fix')$$, 'reversal still works on an archived wallet');

-- Invariants hold even for a privileged writer.
reset role;
-- Run the pending deferred checks; TRUNCATE refuses to run while any are queued.
set constraints all immediate;
set constraints all deferred;
select throws_ok('update public.ledger_entries set signed_amount_minor = 1',
  'UB006', null, 'ledger cannot be updated');
select throws_ok('delete from public.financial_transactions',
  'UB006', null, 'transactions cannot be deleted');
select throws_ok('truncate public.ledger_entries', 'UB006', null, 'ledger cannot be truncated');
select throws_ok($$
  do $do$
  begin
    insert into public.financial_transactions (owner_user_id, kind, amount_minor, effective_at,
      created_by, idempotency_key, request_hash)
    select owner_user_id, 'INCOME', 10, now(), owner_user_id, gen_random_uuid(), 'x'
    from public.wallets where id = current_setting('t.a')::uuid;
    set constraints all immediate;
  end
  $do$ $$, 'UB007', null, 'a transaction without entries is rejected');

select * from finish();
rollback;
