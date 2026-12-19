# Universal Budgeting — Product Requirements Document
Version: 1.0 | Status: Product scope approved; technical assumptions marked

## Vision and audience
Private beta for invited users, designed to evolve into public SaaS. Responsive installable PWA for personal, independent-project and collaborative budgeting. User can track income/expenses, wallet balances, transfers, budgets and shared costs without exposing unrelated private finances.

## Confirmed scope
- Hybrid personal and independent/shared spaces; collaboration from first release.
- Wallet management: income, expense, transfer, opening balance, reconciliation.
- One-time and recurring parent budgets with one sub-budget level.
- Smart transactions: quick add, categories, split allocations, notes, tags, receipt attachments, search/filter, scheduled recurrence.
- Advanced analytics: budget vs actual, trends, category breakdown, deterministic forecasts, spending predictions, savings rate, custom filtered reports, PDF/XLSX export.
- Standard RBAC: Owner/Admin/Editor/Viewer, email/password, Google OAuth, email verification/reset, email invites.
- Responsive PWA (installable); no offline write/sync commitment.
- Smart automation: in-app/email alerts, custom thresholds, recurring schedules, due reminders, monthly summary.
- Standard data management: CSV import preview/mapping/validation, CSV/JSON export, daily backups, documented tested restore, account deletion.
- Configurable visibility for private transactions shared into spaces, enforced server-side across API, exports, reports, attachments, notifications.

## Product workflows
1. User signs up, verifies email, creates personal space and wallet, enters opening balance.
2. User records an expense/income or transfers between authorized wallets; posted movements are atomic.
3. User creates a one-time or recurring budget, optional children, allocates posted expenses, sees remaining balance and alerts.
4. User creates shared space, invites member by verified email, assigns role, shares selected expense allocation with explicit field visibility.
5. User reviews personal or shared dashboard, exports authorized report, imports CSV with preview and deduplication.
6. Scheduled recurring item creates a pending occurrence; user confirms posting (default assumption); reminders and summaries are delivered without duplicates.

## Nonnegotiable invariants
- Amounts: integer minor units (IDR rupiah); no JS float arithmetic for money. Currency code persisted; no FX conversion in v1.
- A financial event is recorded once. Wallet movements only originate from server-side posting/correction. Budget allocation and sharing do not move wallet balances.
- Posted transactions are not hard-deleted or silently overwritten; corrections use reversal and replacement or explicit compensating movements, atomically.
- Transfer posts exactly two opposing wallet movements in one DB transaction and is excluded from income/expense totals.
- Each transaction's category splits sum to its posted amount. Allocations to budget contexts are separately bounded and must never inflate unique expense totals.
- Parent budgets aggregate child allocations and direct parent allocations once; no double-counting.
- Recurrence occurrence key is unique; retries are idempotent.
- Personal wallet identifiers, balances, history and unshared transaction fields remain private; a space role never grants private wallet access.
- A posted shared allocation is a space financial record. Revoking optional detail visibility hides personal details, but does not silently erase the posted shared amount; correction is audited.
- Every access (including download, report, search, email payload) is checked against identity, ownership, role and visibility.

## Roles
Owner: full space administration and ownership transfer; Admin: members/invites and budgets; Editor: add and edit own space submissions (not others' private source); Viewer: read only space-visible records. Only authorized wallet owner can post a movement to their wallet. Shared allocations may be viewed according to space role and field visibility.

## Visibility policy
Mandatory shared fields: shared allocation amount and posting date. Optional: payer display name, shared category, description, notes, receipt, wallet display label. Never share wallet ID/account identifiers, balance, or other wallet history. Defaults: optional fields hidden except payer/category (proposed, configurable). Receipt links short-lived and authorized per request. Shared records must not contain raw private source payloads.

## Out of scope for v1 (proposed simplifications)
Bank sync, OCR, split-bill debt settlement, pooled shared-fund wallet, offline transaction synchronization, arbitrary nested budgets, FX/multi-currency conversion, machine-learning forecasts, configurable custom roles, arbitrary automation rule builder.

## Defaults requiring confirmation before feature implementation
- IDR only in v1; timezone user-configurable (default Asia/Jakarta).
- Budget overspend allowed with warning; recurring budgets reset, no rollover.
- Recurring transactions created pending; not auto-posted until confirmed.
- Shared expense amount may be a subset of a personal expense; one personal expense may be shared to one space only (locked 2026-12-19).
- Space-owned wallets deferred; personal wallet can fund shared allocations.
- Forecast uses deterministic rolling averages and scheduled obligations; clearly labeled estimate with insufficient-data fallback.
- CSV duplicate detection combines import fingerprint, user review and idempotency key; no silent destructive merge.
- Account deletion and shared-record retention require privacy/legal review before public release.

## Locked decisions (2026-12-19)
These override the matching proposed defaults above.
- V1 is IDR only; `currency` columns stay, constrained to IDR. Default timezone is Asia/Jakarta.
- One expense can be shared to one space only.
- Sharing snapshots are retained when visibility is revoked, but are not shown.
- Transfers are only between the user's own wallets; archived wallets accept no new transfers.
- Reversed transactions stay visible in reports, marked, and their value is not counted.
- M1 is reduced to `users`, `spaces` and `space_members`; invitations are deferred.

## M2 decisions (locked 2026-12-19)
- Money rules run in Postgres functions. `amount_minor` for IDR is whole rupiah (Rp50.000 = 50000).
- Opening balance is zero or positive; zero creates no OPENING transaction.
- Corrections are reversals. In-place editing is deferred to M3.
- Balances may go negative. Future-dated transactions are rejected (5 minute tolerance).
- Archived wallets accept no new posting, including outgoing transfers. Reversal stays allowed.
- OPENING can be reversed. There is no way to post a replacement opening balance yet.
- **Deferred:** wallet reconciliation and all wallet/transaction UI. M2 delivers database and server functions only.

## Release gates
M0 foundation: reproducible build/lint/typecheck/tests and local env docs.
M1 identity/spaces: auth and cross-space access denial tests.
M2 money engine: opening balance, expense/income/transfer, reversal, reconciliation and concurrency/idempotency tests.
M3 budgeting/smart transactions: splits, budgets, sharing projection, tags, receipts, filters; allocation integrity tests.
M4 analytics: scoped totals, reports, forecasts and exports match underlying data.
M5 automation/data: scheduler, notifications, import/export, daily backup and successful restore drill.
M6 PWA/security/deploy: mobile and desktop flows, E2E security, production deployment checklist.
Each milestone is a separate Codex task with a reviewed diff and evidence of executed tests.
