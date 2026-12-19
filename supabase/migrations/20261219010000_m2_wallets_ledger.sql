-- M2: wallets, financial_transactions, ledger_entries.
-- Clients may only SELECT their own rows. All writes go through the public
-- RPC functions below. Money is whole rupiah in bigint; IDR only.
--
-- Error codes raised by the functions:
--   42501 not a verified, provisioned user    UB001 not found
--   UB002 invalid input                       UB003 idempotency key reused
--   UB004 wallet archived                     UB005 cannot reverse
--   UB006 append-only table                   UB007 unbalanced transaction

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.users (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  currency char(3) not null default 'IDR' check (currency = 'IDR'),
  archived_at timestamptz,
  -- Held here because a zero opening balance creates no transaction.
  idempotency_key uuid not null,
  request_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id, idempotency_key),
  unique (id, owner_user_id)
);

-- No status column: "reversed" is derived from the existence of a reversal row,
-- so posted rows never change.
create table public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.users (id) on delete restrict,
  kind text not null check (kind in ('OPENING', 'INCOME', 'EXPENSE', 'TRANSFER', 'REVERSAL')),
  currency char(3) not null default 'IDR' check (currency = 'IDR'),
  -- The upper bound keeps values exact in JavaScript numbers.
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000000),
  effective_at timestamptz not null,
  description_private text check (char_length(description_private) <= 500),
  created_by uuid not null references public.users (id) on delete restrict,
  idempotency_key uuid not null,
  request_hash text not null,
  reversal_of_id uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'REVERSAL') = (reversal_of_id is not null)),
  unique (owner_user_id, idempotency_key),
  unique (id, owner_user_id),
  unique (reversal_of_id),
  foreign key (reversal_of_id, owner_user_id)
    references public.financial_transactions (id, owner_user_id)
);

create index financial_transactions_owner_effective
  on public.financial_transactions (owner_user_id, effective_at);

-- owner_user_id is repeated so the composite keys forbid cross-owner entries.
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null,
  wallet_id uuid not null,
  owner_user_id uuid not null,
  signed_amount_minor bigint not null check (
    signed_amount_minor <> 0 and
    signed_amount_minor between -1000000000000000 and 1000000000000000
  ),
  posted_at timestamptz not null default now(),
  unique (transaction_id, wallet_id),
  foreign key (transaction_id, owner_user_id)
    references public.financial_transactions (id, owner_user_id),
  foreign key (wallet_id, owner_user_id)
    references public.wallets (id, owner_user_id)
);

create index ledger_entries_wallet_posted on public.ledger_entries (wallet_id, posted_at);

create trigger wallets_set_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();

-- Append-only.
create function private.reject_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'UB006';
end;
$$;

create trigger financial_transactions_append_only
  before update or delete on public.financial_transactions
  for each row execute function private.reject_mutation();
create trigger financial_transactions_no_truncate
  before truncate on public.financial_transactions
  for each statement execute function private.reject_mutation();
create trigger ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row execute function private.reject_mutation();
create trigger ledger_entries_no_truncate
  before truncate on public.ledger_entries
  for each statement execute function private.reject_mutation();

-- Checked at commit. SECURITY DEFINER so RLS cannot hide rows from the check.
create function private.check_transaction_balance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_tx public.financial_transactions;
  v_original public.financial_transactions;
  v_count bigint;
  v_sum numeric;
  v_max bigint;
  v_ok boolean;
begin
  if tg_table_name = 'ledger_entries' then
    v_id := new.transaction_id;
  else
    v_id := new.id;
  end if;

  select * into strict v_tx from public.financial_transactions t where t.id = v_id;
  select count(*), coalesce(sum(e.signed_amount_minor), 0), max(e.signed_amount_minor)
    into v_count, v_sum, v_max
    from public.ledger_entries e where e.transaction_id = v_id;

  if v_tx.kind in ('OPENING', 'INCOME') then
    v_ok := v_count = 1 and v_sum = v_tx.amount_minor;
  elsif v_tx.kind = 'EXPENSE' then
    v_ok := v_count = 1 and v_sum = -v_tx.amount_minor;
  elsif v_tx.kind = 'TRANSFER' then
    v_ok := v_count = 2 and v_sum = 0 and v_max = v_tx.amount_minor;
  else
    select * into strict v_original from public.financial_transactions t
      where t.id = v_tx.reversal_of_id;
    v_ok := v_original.kind <> 'REVERSAL'
      and v_original.amount_minor = v_tx.amount_minor
      and v_count > 0
      -- Entries must be the exact negation of the original's entries.
      and not exists (
        select 1
        from (select e.wallet_id, e.signed_amount_minor as amount
              from public.ledger_entries e where e.transaction_id = v_id) r
        full join (select e.wallet_id, -e.signed_amount_minor as amount
              from public.ledger_entries e where e.transaction_id = v_original.id) o
          on o.wallet_id = r.wallet_id and o.amount = r.amount
        where r.wallet_id is null or o.wallet_id is null
      );
  end if;

  if not coalesce(v_ok, false) then
    raise exception 'unbalanced % transaction', v_tx.kind using errcode = 'UB007';
  end if;
  return null;
end;
$$;

create constraint trigger financial_transactions_balanced
  after insert on public.financial_transactions
  deferrable initially deferred
  for each row execute function private.check_transaction_balance();
create constraint trigger ledger_entries_balanced
  after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function private.check_transaction_balance();

revoke all on table public.wallets, public.financial_transactions, public.ledger_entries
  from public, anon, authenticated;
grant select on table public.wallets, public.financial_transactions, public.ledger_entries
  to authenticated;

alter table public.wallets enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.ledger_entries enable row level security;

create policy wallets_select_own on public.wallets
  for select to authenticated
  using (owner_user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid())));
create policy financial_transactions_select_own on public.financial_transactions
  for select to authenticated
  using (owner_user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid())));
create policy ledger_entries_select_own on public.ledger_entries
  for select to authenticated
  using (owner_user_id in (select u.id from public.users u where u.auth_user_id = (select auth.uid())));

-- security_invoker keeps the caller's RLS in force through the views.
create view public.wallet_balances with (security_invoker = true) as
  select w.id as wallet_id, w.name, w.currency, w.archived_at,
    coalesce(sum(e.signed_amount_minor), 0)::bigint as balance_minor
  from public.wallets w
  left join public.ledger_entries e on e.wallet_id = w.id
  group by w.id;

-- counts_in_reports is false for a reversed transaction and for its reversal.
create view public.transaction_history with (security_invoker = true) as
  select t.id, t.kind, t.currency, t.amount_minor, t.effective_at, t.description_private,
    t.reversal_of_id, r.id as reversed_by_id, r.id is not null as is_reversed,
    r.id is null and t.kind <> 'REVERSAL' as counts_in_reports, t.created_at
  from public.financial_transactions t
  left join public.financial_transactions r on r.reversal_of_id = t.id;

revoke all on table public.wallet_balances, public.transaction_history
  from public, anon, authenticated;
grant select on table public.wallet_balances, public.transaction_history to authenticated;

-- Helpers. Not callable by clients.

create function private.require_user_id() returns uuid
language plpgsql set search_path = '' as $$
declare
  v_user_id uuid;
begin
  select u.id into v_user_id
    from public.users u
    join auth.users a on a.id = u.auth_user_id
    where u.auth_user_id = auth.uid()
      and a.email is not null
      and a.email_confirmed_at is not null
      and a.is_anonymous is not true
      and a.deleted_at is null;
  if v_user_id is null then
    raise exception 'verified user required' using errcode = '42501';
  end if;
  return v_user_id;
end;
$$;

create function private.request_hash(p_request jsonb) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
$$;

create function private.check_posting_input(
  p_key uuid, p_amount bigint, p_effective_at timestamptz, p_description text
) returns void
language plpgsql set search_path = '' as $$
begin
  if p_key is null
    or p_amount is null or p_amount < 1 or p_amount > 1000000000000000
    or p_effective_at is null or not isfinite(p_effective_at)
    or p_effective_at > now() + interval '5 minutes'
    or char_length(p_description) > 500
  then
    raise exception 'invalid input' using errcode = 'UB002';
  end if;
end;
$$;

-- Returns the earlier transaction for this key, or null if the key is unused.
create function private.find_replay(p_user uuid, p_key uuid, p_hash text) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_hash text;
begin
  select t.id, t.request_hash into v_id, v_hash
    from public.financial_transactions t
    where t.owner_user_id = p_user and t.idempotency_key = p_key;
  if v_id is not null and v_hash <> p_hash then
    raise exception 'idempotency key reused' using errcode = 'UB003';
  end if;
  return v_id;
end;
$$;

-- Inserts the transaction header. is_replay means the caller must not post
-- entries. ON CONFLICT waits for a concurrent request using the same key.
create function private.claim_transaction(
  p_user uuid, p_key uuid, p_hash text, p_kind text, p_amount bigint,
  p_effective_at timestamptz, p_description text, p_reversal_of uuid,
  out transaction_id uuid, out is_replay boolean
)
language plpgsql set search_path = '' as $$
begin
  is_replay := false;
  insert into public.financial_transactions as t (
    owner_user_id, kind, amount_minor, effective_at, description_private,
    created_by, idempotency_key, request_hash, reversal_of_id
  ) values (
    p_user, p_kind, p_amount, p_effective_at, p_description,
    p_user, p_key, p_hash, p_reversal_of
  )
  on conflict (owner_user_id, idempotency_key) do nothing
  returning t.id into transaction_id;

  if transaction_id is null then
    transaction_id := private.find_replay(p_user, p_key, p_hash);
    is_replay := true;
  end if;
end;
$$;

-- Share locks block a concurrent archive but not other postings, so opposite
-- transfers cannot deadlock.
create function private.lock_active_wallets(p_user uuid, p_wallet_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_wallet record;
  v_found integer := 0;
  v_archived boolean := false;
begin
  for v_wallet in
    select w.archived_at from public.wallets w
    where w.id = any (p_wallet_ids) and w.owner_user_id = p_user
    order by w.id
    for share
  loop
    v_found := v_found + 1;
    v_archived := v_archived or v_wallet.archived_at is not null;
  end loop;

  -- A missing wallet and someone else's wallet look the same.
  if v_found <> cardinality(p_wallet_ids) then
    raise exception 'wallet not found' using errcode = 'UB001';
  end if;
  if v_archived then
    raise exception 'wallet archived' using errcode = 'UB004';
  end if;
end;
$$;

revoke all on all functions in schema private from public, anon, authenticated;

-- Public RPC.

create function public.create_wallet(
  p_key uuid,
  p_name text,
  p_opening_minor bigint default 0,
  p_opening_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user_id();
  v_name text := btrim(p_name);
  v_hash text;
  v_wallet_id uuid;
  v_existing_hash text;
  v_transaction_id uuid;
begin
  if p_key is null
    or v_name is null or char_length(v_name) not between 1 and 100
    or p_opening_minor is null or p_opening_minor < 0 or p_opening_minor > 1000000000000000
    or not isfinite(p_opening_at) or p_opening_at > now() + interval '5 minutes'
  then
    raise exception 'invalid input' using errcode = 'UB002';
  end if;

  v_hash := private.request_hash(jsonb_build_object(
    'name', v_name, 'opening', p_opening_minor, 'at', extract(epoch from p_opening_at)));

  insert into public.wallets as w (owner_user_id, name, idempotency_key, request_hash)
    values (v_user, v_name, p_key, v_hash)
    on conflict (owner_user_id, idempotency_key) do nothing
    returning w.id into v_wallet_id;

  if v_wallet_id is null then
    select w.id, w.request_hash into strict v_wallet_id, v_existing_hash
      from public.wallets w where w.owner_user_id = v_user and w.idempotency_key = p_key;
    if v_existing_hash <> v_hash then
      raise exception 'idempotency key reused' using errcode = 'UB003';
    end if;
    return v_wallet_id;
  end if;

  if p_opening_minor > 0 then
    -- The wallet key already guards this insert, so the transaction gets its own.
    select c.transaction_id into v_transaction_id from private.claim_transaction(
      v_user, gen_random_uuid(), v_hash, 'OPENING', p_opening_minor,
      coalesce(p_opening_at, now()), null, null) c;
    insert into public.ledger_entries (transaction_id, wallet_id, owner_user_id, signed_amount_minor)
      values (v_transaction_id, v_wallet_id, v_user, p_opening_minor);
  end if;

  return v_wallet_id;
end;
$$;

create function public.post_transaction(
  p_key uuid,
  p_kind text,
  p_wallet_id uuid,
  p_amount_minor bigint,
  p_effective_at timestamptz,
  p_description text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user_id();
  v_description text := nullif(btrim(p_description), '');
  v_claim record;
begin
  perform private.check_posting_input(p_key, p_amount_minor, p_effective_at, v_description);
  if p_kind is null or p_kind not in ('INCOME', 'EXPENSE') or p_wallet_id is null then
    raise exception 'invalid input' using errcode = 'UB002';
  end if;

  -- A replay returns before the wallet checks, so it still succeeds after archiving.
  select * into v_claim from private.claim_transaction(
    v_user, p_key,
    private.request_hash(jsonb_build_object(
      'kind', p_kind, 'wallet', p_wallet_id, 'amount', p_amount_minor,
      'at', extract(epoch from p_effective_at), 'description', v_description)),
    p_kind, p_amount_minor, p_effective_at, v_description, null);
  if v_claim.is_replay then
    return v_claim.transaction_id;
  end if;

  perform private.lock_active_wallets(v_user, array[p_wallet_id]);
  insert into public.ledger_entries (transaction_id, wallet_id, owner_user_id, signed_amount_minor)
    values (v_claim.transaction_id, p_wallet_id, v_user,
      case p_kind when 'INCOME' then p_amount_minor else -p_amount_minor end);
  return v_claim.transaction_id;
end;
$$;

create function public.post_transfer(
  p_key uuid,
  p_from_wallet_id uuid,
  p_to_wallet_id uuid,
  p_amount_minor bigint,
  p_effective_at timestamptz,
  p_description text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user_id();
  v_description text := nullif(btrim(p_description), '');
  v_claim record;
begin
  perform private.check_posting_input(p_key, p_amount_minor, p_effective_at, v_description);
  if p_from_wallet_id is null or p_to_wallet_id is null or p_from_wallet_id = p_to_wallet_id then
    raise exception 'invalid input' using errcode = 'UB002';
  end if;

  select * into v_claim from private.claim_transaction(
    v_user, p_key,
    private.request_hash(jsonb_build_object(
      'kind', 'TRANSFER', 'from', p_from_wallet_id, 'to', p_to_wallet_id,
      'amount', p_amount_minor, 'at', extract(epoch from p_effective_at),
      'description', v_description)),
    'TRANSFER', p_amount_minor, p_effective_at, v_description, null);
  if v_claim.is_replay then
    return v_claim.transaction_id;
  end if;

  perform private.lock_active_wallets(v_user, array[p_from_wallet_id, p_to_wallet_id]);
  insert into public.ledger_entries (transaction_id, wallet_id, owner_user_id, signed_amount_minor)
    values
      (v_claim.transaction_id, p_from_wallet_id, v_user, -p_amount_minor),
      (v_claim.transaction_id, p_to_wallet_id, v_user, p_amount_minor);
  return v_claim.transaction_id;
end;
$$;

-- Allowed on archived wallets: it corrects history rather than adding to it.
create function public.reverse_transaction(
  p_key uuid,
  p_transaction_id uuid,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user_id();
  v_reason text := nullif(btrim(p_reason), '');
  v_original public.financial_transactions;
  v_hash text;
  v_replay uuid;
  v_claim record;
begin
  if p_key is null or p_transaction_id is null
    or v_reason is null or char_length(v_reason) > 500
  then
    raise exception 'invalid input' using errcode = 'UB002';
  end if;

  -- The row lock serializes concurrent reversals of the same transaction.
  select * into v_original from public.financial_transactions t
    where t.id = p_transaction_id and t.owner_user_id = v_user
    for update;
  if not found then
    raise exception 'transaction not found' using errcode = 'UB001';
  end if;

  v_hash := private.request_hash(jsonb_build_object(
    'kind', 'REVERSAL', 'transaction', p_transaction_id, 'reason', v_reason));
  v_replay := private.find_replay(v_user, p_key, v_hash);
  if v_replay is not null then
    return v_replay;
  end if;

  if v_original.kind = 'REVERSAL' or exists (
    select 1 from public.financial_transactions t where t.reversal_of_id = v_original.id
  ) then
    raise exception 'cannot reverse' using errcode = 'UB005';
  end if;

  select * into v_claim from private.claim_transaction(
    v_user, p_key, v_hash, 'REVERSAL', v_original.amount_minor, now(), v_reason, v_original.id);
  if v_claim.is_replay then
    return v_claim.transaction_id;
  end if;

  insert into public.ledger_entries (transaction_id, wallet_id, owner_user_id, signed_amount_minor)
    select v_claim.transaction_id, e.wallet_id, e.owner_user_id, -e.signed_amount_minor
    from public.ledger_entries e where e.transaction_id = v_original.id;
  return v_claim.transaction_id;
end;
$$;

create function public.archive_wallet(p_wallet_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user_id();
  v_archived_at timestamptz;
begin
  select w.archived_at into v_archived_at from public.wallets w
    where w.id = p_wallet_id and w.owner_user_id = v_user
    for update;
  if not found then
    raise exception 'wallet not found' using errcode = 'UB001';
  end if;
  if v_archived_at is null then
    update public.wallets set archived_at = now() where id = p_wallet_id;
  end if;
  return p_wallet_id;
end;
$$;

revoke all on function
  public.create_wallet(uuid, text, bigint, timestamptz),
  public.post_transaction(uuid, text, uuid, bigint, timestamptz, text),
  public.post_transfer(uuid, uuid, uuid, bigint, timestamptz, text),
  public.reverse_transaction(uuid, uuid, text),
  public.archive_wallet(uuid)
  from public, anon, authenticated;
grant execute on function
  public.create_wallet(uuid, text, bigint, timestamptz),
  public.post_transaction(uuid, text, uuid, bigint, timestamptz, text),
  public.post_transfer(uuid, uuid, uuid, bigint, timestamptz, text),
  public.reverse_transaction(uuid, uuid, text),
  public.archive_wallet(uuid)
  to authenticated;
