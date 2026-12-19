# Universal Budgeting — Architecture Decision Record
Version: 1.0 | Baseline for implementation planning

## Decisions
- Private beta -> public SaaS; managed deployment: Vercel + Supabase.
- Modular monolith in one Next.js App Router / TypeScript strict repository.
- UI: Tailwind CSS + shadcn/ui; forms validated with Zod; Recharts for analytics.
- Database: Supabase PostgreSQL; SQL migrations in `supabase/migrations` (Supabase CLI); server-only data access through `supabase-js` with the signed-in user's token (see ADR change below).
- Identity: Supabase Auth (password + Google OAuth, verification, reset).
- Files: private Supabase Storage buckets; receipt access mediated by authorized server endpoint.
- Tests: Vitest (unit/integration) and Playwright (E2E). PWA manifest/service worker with conservative caching.
- Scheduled jobs: authenticated, idempotent scheduled endpoint/worker; exact provider/schedule selected during M5.

## ADR change: SQL migrations replace Prisma (approved 2026-12-19, M1)
- RLS applies to app queries because they run with the user's JWT. A Prisma connection as a privileged database role would bypass it.
- No database password, `DATABASE_URL` or connection pooler is needed in Vercel.
- Grants, RLS policies and functions must be written in SQL anyway, so they live with the schema.
- Cost: less expressive queries, and multi-statement writes (including the M2 money engine) become Postgres functions. Review this before M2.
- The publishable key lets a signed-in user call the Data API directly, so grants and RLS are the primary security boundary. Every new table must revoke default privileges, enable RLS and get database tests.

## Trust boundaries
Browser -> Next.js server (validated session) -> authorization policy -> domain services -> Supabase Data API/RPC (user JWT, RLS) -> PostgreSQL. Browser may use Supabase Auth SDK for sign-in; browser must not directly read/write private finance tables. Service-role credentials and database URLs remain server-only. Database roles/privileges and RLS must be verified against actual access paths; app-layer authorization does not replace RLS. Any privileged path (service role or `security definer` function) must enforce authorization itself.

## Modules and responsibilities
- `auth`: session resolution and account lifecycle.
- `spaces`: space lifecycle, membership, invitations, RBAC.
- `wallets`: ownership, wallet metadata, reconciliation.
- `ledger`: atomic posting, movements, transfer, reversal and idempotency.
- `transactions`: category splits, tags, receipts and transaction queries.
- `budgets`: periods, hierarchy, allocations and threshold evaluation.
- `sharing`: space financial records and safe projections; field visibility.
- `analytics`: scoped aggregate queries, deterministic forecasts and exports.
- `automation`: recurring occurrences, notifications and scheduled delivery.
- `data`: CSV import/export, retention, backup/restore runbook.

## Data access rules
- Every server mutation resolves authenticated user independently of client-supplied IDs.
- Resource authorization checks both owner and membership/role; all query filters are scoped.
- Shared projection is constructed from allowlisted fields, never by serializing a private transaction and hiding fields in UI.
- No caching of personalized finance API responses in shared caches; avoid service-worker caching of authenticated financial payloads.
- All receipt download URLs require per-request access validation and short expiry.
- No direct client mutation of ledger, space memberships, or visibility policy.

## Financial consistency
Money uses bigint integer minor units and explicit currency. DB transactions enforce atomic wallet movement posting, transfer and correction. `ledger_entries` is append-only for posted movements; opening balances are auditable opening events. Wallet balance is derived from movements or maintained as a transactional cache with reconciliation; never freely edited. Idempotency keys scoped to actor/action. Unique recurrence occurrence key.

M2 implements this with Postgres functions (`create_wallet`, `post_transaction`, `post_transfer`, `reverse_transaction`, `archive_wallet`). Balances are derived from the ledger, triggers keep it append-only and balanced, and reconciliation is deferred.

## Privacy and retention
Configurable visibility is an explicit allowlist on a shared record. Shared amount/date are mandatory for budget accounting. Optional fields hidden unless enabled. Revoking visibility removes access to optional personal details; previously posted shared allocations persist as space records and can only be corrected via audited adjustments. Retention/account deletion policy needs separate approval and legal review before public launch.

## Operational plan
- Separate local, preview and production environment configurations; secrets only in provider env management.
- Database migrations run through reviewed deployment procedure; avoid automatic destructive migrations at startup.
- Backups: daily encrypted backups with retention and restoration drill. Do not assume the selected Supabase plan includes desired backup frequency/retention; verify plan and provision supplemental process if needed.
- Monitoring: server errors, job failures, database availability and suspicious auth activity; avoid logging private financial payloads.
- Deploy: Vercel application + Supabase project with documented env variables and redirect URLs.

## Decisions intentionally not frozen
Exact package versions; cron provider; mail provider; rate-limit provider; operational budget; final privacy retention policy. Codex must report these as proposals, not quietly select production-critical behavior.
