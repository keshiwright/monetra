# Codex Working Rules — Universal Budgeting

## Read first
Before changing code, read `PRD.md`, `ARCHITECTURE.md`, and `DATABASE_SCHEMA.md`. Treat confirmed requirements as binding and proposed defaults/open decisions as NOT approved. State any blocking question before implementation.

## Workflow
1. Inspect existing files and git status. Never assume empty repository.
2. Work on exactly one approved milestone/task. Propose short plan before large edits.
3. Make minimal changes in relevant modules; no unrelated refactors, new services, or package churn.
4. Add focused tests for each new financial/security invariant.
5. Run available lint, typecheck, tests and build when feasible; report exact commands, pass/fail and skipped tests.
6. End with changed files, acceptance checklist, limitations, manual verification and STOP. Never proceed to next milestone without approval.

## Hard prohibitions
- Do not fabricate successful test results or assume a tool command succeeded.
- Do not silently choose open business/privacy/accounting requirements.
- Do not use floats for currency or update wallet balances directly outside posting service.
- Do not delete or mutate posted ledger entries; use auditable corrections.
- Do not expose personal wallet IDs/balances/history through shared views, exports, logs or notifications.
- Do not trust client-supplied owner IDs, roles or visibility flags as authorization.
- Do not place secrets in code, commits, browser bundles, test snapshots or logs.
- Do not run destructive database migrations, drop tables, or production deployments without explicit approval.
- Do not introduce bank sync, OCR, FX, offline sync, split-bill settlements or microservices.

## Security expectations
Enforce session, ownership, space membership and role in server services for every read and mutation. Use allowlisted shared projections and server-authorized short-lived receipt URLs. Validate input with Zod and use database constraints for integrity. Test cross-user/cross-space denial and duplicate posting.

## Financial expectations
Store integer minor units, explicit currency, UTC event timestamps and user timezone for schedules. Use atomic database transactions, idempotency keys, reconciliation, reversal events and unique recurrence occurrence keys. Do not count transfers as income/expense or count parent and child budgets twice.

## Milestone command contract
When asked to implement a milestone, respond with: (a) plan, (b) edits, (c) tests/results, (d) risk/open decisions, (e) STOP. If environment or credentials unavailable, document precise blocker and provide local verification steps rather than inventing results.
