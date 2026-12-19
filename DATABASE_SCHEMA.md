# Universal Budgeting — Logical Database Schema
Version: 1.0 | Design contract, NOT executable SQL. Executable schema lives in `supabase/migrations` (M1: `users`, `spaces`, `space_members`; M2: `wallets`, `financial_transactions`, `ledger_entries`). Prisma is not used; see `ARCHITECTURE.md`.

## Conventions
UUID primary keys; `created_at`/`updated_at` UTC timestamptz; `amount_minor BIGINT` for IDR; `currency CHAR(3)`; explicit unique constraints and foreign keys. Use DB check constraints/triggers or transactional domain services for cross-row invariants. All tenant-scoped tables have ownership or `space_id` paths that can be authorized. Indexes are proposed, benchmark later.

## Locked decisions (2026-12-19)
- One expense can be shared to one space only.
- Sharing snapshots are retained when visibility is revoked, but are not shown.
- Transfers are only between wallets of the same user; archived wallets accept no new transfers.
- Reversed transactions stay visible in reports, marked, and their value is not counted.
- V1 is IDR only; `currency` columns stay, constrained to IDR.

## Identity and collaboration
- `users(id PK, auth_user_id UNIQUE NOT NULL, display_name, timezone DEFAULT 'Asia/Jakarta', created_at, updated_at)`; auth identity belongs to Supabase Auth.
- `spaces(id PK, kind [PERSONAL|SHARED|INDEPENDENT], owner_user_id FK users, name, created_at)`; independent space may be private or collaborative through membership.
- `space_members(space_id FK, user_id FK, role [OWNER|ADMIN|EDITOR|VIEWER], joined_at, PRIMARY KEY(space_id,user_id))`; enforce exactly one active owner per space via transactional ownership transfer and appropriate constraint/trigger.
- `space_invitations(id PK, space_id FK, email_normalized, role, token_hash UNIQUE, expires_at, accepted_at, revoked_at, invited_by FK)`; token never stored in plaintext; acceptance validates recipient email and membership.

## Wallets and movements
- `wallets(id PK, owner_user_id FK NULL, owner_space_id FK NULL, name, currency, archived_at)`; CHECK exactly one owner; MVP wallet creation limited to user-owned. Do not expose wallet identifiers via shared projections.
- `financial_transactions(id PK, owner_user_id FK, kind [OPENING|INCOME|EXPENSE|TRANSFER|REVERSAL], status [DRAFT|POSTED|REVERSED], currency, amount_minor, effective_at, description_private, created_by FK, idempotency_key, reversal_of_id FK NULL)`; amount > 0; uniqueness on `(owner_user_id,idempotency_key)` where key present. For transfers record both wallet endpoints in authorized transaction service or dedicated transfer record.
- `ledger_entries(id PK, transaction_id FK, wallet_id FK, signed_amount_minor BIGINT, posted_at)`; append-only; nonzero amount; currency matches transaction and wallet. Transfer sum = 0 across two distinct wallets; expense one negative movement, income one positive; reversal creates opposite movements rather than modifying originals.
- Optional `wallet_balance_snapshots(wallet_id PK, balance_minor, last_entry_id, updated_at)` only as atomic cache; ledger remains source of truth.

### As implemented in M2
Where this differs from the list above, the migration wins.
- `wallets` has no `owner_space_id` (space wallets deferred) and carries `idempotency_key` and `request_hash`.
- `financial_transactions` has no `status` and no DRAFT. A transaction is reversed when a REVERSAL row points to it, so posted rows never change.
- `ledger_entries` also stores `owner_user_id` for composite ownership keys.
- No `wallet_balance_snapshots`; the `wallet_balances` view derives balances. `transaction_history` exposes `is_reversed` and `counts_in_reports`.
- Deferred: reconciliation.

## Categorization and budgeting
- `categories(id PK, owner_user_id FK NULL, space_id FK NULL, name, kind)`; ownership must be explicit, not accidentally global.
- `transaction_splits(id PK, transaction_id FK, category_id FK, amount_minor)`; sum of split amounts equals transaction amount for income/expense; no splits for transfer unless separately specified.
- `budgets(id PK, space_id FK, parent_id FK NULL, name, type [ONE_TIME|RECURRING], recurrence_unit NULL, period_start, period_end, limit_minor, currency, archived_at)`; parent must belong to same space, max one child level, no cycles; period boundaries deterministic.
- `budget_allocations(id PK, budget_id FK, source_split_id FK NULL, shared_record_id FK NULL, amount_minor, effective_at)`; exactly one source; enforce no accidental over-allocation in a *single budget context* and prevent duplicate assignment. Aggregation deduplicates allocations within context, never sums parent plus children twice.

## Sharing / configurable visibility
- `shared_records(id PK, target_space_id FK, source_transaction_id FK NULL, source_owner_user_id FK, shared_amount_minor, effective_at, payer_display_snapshot NULL, shared_category_snapshot NULL, description_snapshot NULL, notes_snapshot NULL, receipt_ref_id NULL, wallet_label_snapshot NULL, status [ACTIVE|ADJUSTED], created_at)`; shared record is space-owned accounting projection, not a grant to query private source transaction.
- `share_visibility(shared_record_id FK, field [PAYER|CATEGORY|DESCRIPTION|NOTES|RECEIPT|WALLET_LABEL], visible BOOLEAN, PRIMARY KEY(shared_record_id,field))`; amount/date always visible and not configurable. Use explicit allowlist response mapping and recheck permissions for each access. Snapshots are retained and masked on revocation; never include private wallet IDs or balances.
- `shared_record_adjustments(id PK, shared_record_id FK, delta_minor, reason, actor_user_id FK, created_at)`; corrections auditable, rather than deleting historical shared spending.

## Automation, files and audit
- `recurring_rules(id PK, owner_user_id FK, wallet_id FK, schedule, timezone, next_due_at, active)`.
- `recurring_occurrences(id PK, rule_id FK, occurrence_key, due_at, status [PENDING|POSTED|SKIPPED], transaction_id FK NULL, UNIQUE(rule_id,occurrence_key))`; posting guarded by DB transaction and unique idempotency key.
- `attachments(id PK, owner_user_id FK, transaction_id FK, storage_key UNIQUE, mime_type, byte_size, created_at)`; private bucket, authorization before signed URL.
- `notifications(id PK, recipient_user_id FK, kind, dedupe_key, payload_safe, read_at, created_at, UNIQUE(recipient_user_id,dedupe_key))`.
- `notification_preferences(user_id FK, kind, channel, enabled, threshold_percent NULL)`.
- `audit_events(id PK, actor_user_id FK NULL, space_id FK NULL, action, resource_type, resource_id, metadata_redacted, created_at)`; append-only and minimized.
- `import_batches(id PK, owner_user_id FK, source_hash, status, created_at)` and `import_rows(id PK, batch_id FK, row_hash, status, error_code)`; previews do not post movements.

## Index proposals
`space_members(user_id,space_id)`; `wallets(owner_user_id)`; `ledger_entries(wallet_id,posted_at)`; `financial_transactions(owner_user_id,effective_at)`; `budgets(space_id,period_start,period_end)`; `shared_records(target_space_id,effective_at)`; `notifications(recipient_user_id,created_at)`; `recurring_occurrences(rule_id,due_at)`; unique idempotency and invite indexes.

## Critical tests before migrations are accepted
- Concurrent duplicate request posts once; transfers all-or-nothing.
- Expense correction/reversal reconciles original and derived wallet balance.
- Cross-tenant ID guessing fails on read, update, export, file and notification paths.
- Private wallet balance and identifiers never appear in shared payloads.
- Splits sum to transaction amount; shared allocation is subset, not implicit full amount.
- Shared history remains coherent after visibility revocation and audited adjustment.
- Duplicate scheduler delivery does not duplicate ledger movements.
- Budget rollups never double count direct and child allocations.

## Schema questions that must be resolved before M2/M3
1. Exact definition of shared amount vs source split.
2. Privacy retention period for retained snapshots.
3. Transaction correction UX.
These are not license for Codex to improvise.
