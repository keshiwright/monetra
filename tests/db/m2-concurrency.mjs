// Two real connections race each other. Session one does its work and keeps the
// transaction open; session two starts only then. Needs `supabase start`.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { psql } from "./psql.mjs";

const authId = randomUUID();
const HOLD_SECONDS = 2;

const asUser = (call, hold) => `
\\set VERBOSITY verbose
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"${authId}","role":"authenticated"}', true) \\gset
${call};
${hold ? `\\warn held\nselect pg_sleep(${HOLD_SECONDS}) \\gset` : ""}
commit;
`;
const run = (call) => psql(asUser(call, false));
const settle = (promise) => promise.then(
  (value) => ({ value }),
  (error) => ({ code: /ERROR:\s+([0-9A-Z]{5}):/.exec(error.message)?.[1] ?? error.message }),
);

async function race(firstCall, secondCall) {
  let held;
  const holding = new Promise((resolve) => { held = resolve; });
  const first = settle(psql(asUser(firstCall, true), (err) => { if (err.includes("held")) held(); }));
  await Promise.race([holding, first]);
  const started = Date.now();
  const second = await settle(run(secondCall));
  return { first: await first, second, waited: Date.now() - started >= 1000 };
}

const createWallet = (key, opening) => `select public.create_wallet('${key}', 'W', ${opening})`;
const expense = (key, wallet) =>
  `select public.post_transaction('${key}', 'EXPENSE', '${wallet}', 100, '2026-01-01Z')`;
const transfer = (from, to) =>
  `select public.post_transfer('${randomUUID()}', '${from}', '${to}', 100, '2026-01-01Z')`;
const reverse = (key, id) => `select public.reverse_transaction('${key}', '${id}', 'race')`;
const archive = (wallet) => `select public.archive_wallet('${wallet}')`;
const balance = (wallet) =>
  run(`select balance_minor from public.wallet_balances where wallet_id = '${wallet}'`);
const owned = `owner_user_id in (select id from public.users where auth_user_id = '${authId}')`;
const count = (table, where = "true") =>
  psql(`select count(*) from public.${table} where ${owned} and ${where};`);

await psql(`insert into auth.users (id, email, email_confirmed_at)
values ('${authId}', '${authId}@example.test', now());`);

try {
  await run("select public.ensure_personal_space()");

  const walletKey = randomUUID();
  let result = await race(createWallet(walletKey, 1000), createWallet(walletKey, 1000));
  assert.deepEqual(result.first, result.second);
  assert.ok(result.waited);
  assert.equal(await count("wallets"), "1");
  assert.equal(await count("financial_transactions"), "1");
  const a = result.first.value;
  const b = await run(createWallet(randomUUID(), 1000));

  const key = randomUUID();
  result = await race(expense(key, a), expense(key, a));
  assert.deepEqual(result.first, result.second);
  assert.ok(result.waited);
  assert.equal(await balance(a), "900");
  const posted = result.first.value;

  result = await race(reverse(randomUUID(), posted), reverse(randomUUID(), posted));
  assert.ok(result.first.value);
  assert.equal(result.second.code, "UB005");
  assert.ok(result.waited);
  assert.equal(await balance(a), "1000");

  const other = await run(expense(randomUUID(), a));
  const reversalKey = randomUUID();
  result = await race(reverse(reversalKey, other), reverse(reversalKey, other));
  assert.deepEqual(result.first, result.second);
  assert.equal(await balance(a), "1000");

  result = await race(transfer(a, b), transfer(b, a));
  assert.ok(result.first.value && result.second.value, "opposite transfers both succeed");
  assert.equal(await balance(a), "1000");
  assert.equal(await balance(b), "1000");

  // Transfer first: archive waits for it.
  result = await race(transfer(a, b), archive(b));
  assert.ok(result.first.value && result.second.value);
  assert.ok(result.waited);
  assert.equal(await balance(b), "1100");

  // Archive first: the transfer waits, then is refused and leaves nothing.
  const c = await run(createWallet(randomUUID(), 0));
  const before = await count("financial_transactions");
  result = await race(archive(c), transfer(a, c));
  assert.equal(result.second.code, "UB004");
  assert.ok(result.waited);
  assert.equal(await balance(c), "0");
  assert.equal(await count("financial_transactions"), before);

  console.log("ledger concurrency: ok");
} finally {
  // Local test data only. The table owner lifts the append-only guard to clean up.
  await psql(`
begin;
alter table public.ledger_entries disable trigger user;
alter table public.financial_transactions disable trigger user;
delete from public.ledger_entries where ${owned};
delete from public.financial_transactions where ${owned} and reversal_of_id is not null;
delete from public.financial_transactions where ${owned};
delete from public.wallets where ${owned};
alter table public.ledger_entries enable trigger user;
alter table public.financial_transactions enable trigger user;
delete from public.space_members where user_id in (select id from public.users where auth_user_id = '${authId}');
delete from public.spaces where ${owned};
delete from public.users where auth_user_id = '${authId}';
delete from auth.users where id = '${authId}';
commit;`);
}
