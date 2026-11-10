# Codex Prompt Pack

## Prompt 0 — Planning only (first run)
Read `AGENTS.md`, `PRD.md`, `ARCHITECTURE.md`, and `DATABASE_SCHEMA.md`. Inspect the repository. Do not modify files or install dependencies. Review consistency, list only blocking decisions for M0, propose a concise M0 implementation plan with exact file changes and acceptance tests, and identify any architecture/schema contradictions. Do not silently resolve product/security decisions. Stop for approval.

## Prompt M0 — Scaffold after approving plan
Implement ONLY M0: Next.js App Router TypeScript strict scaffold, Tailwind/shadcn setup, Vitest and Playwright harness, lint/typecheck/build scripts, `.env.example` with placeholder keys, README local setup, and empty module boundaries. Read all four specification files first. Do not implement auth, database tables, migrations, wallets or business features. Do not deploy. Run lint, typecheck, unit tests and build; report actual results and changed files. Stop.

## Prompt for any later milestone
Read `AGENTS.md` and the three specifications. Implement ONLY milestone [M#] with scope [explicit tasks]. Out of scope: [items]. First inspect relevant existing code. Preserve financial/security invariants, write focused tests, run available checks, and report exact changed files, test evidence, blockers and manual verification steps. Stop after this milestone.

## Review prompt
Review ONLY the current git diff against approved milestone acceptance criteria. Prioritize unauthorized data access, financial misposting, duplicate posting, schema integrity and privacy leaks. Cite exact file/line evidence; do not invent issues. Do not edit code. Stop with minimal fix suggestions.

## Fix prompt
Fix ONLY [verified bug, expected vs actual, reproduction, failing output]. Modify the smallest set of files, add regression test, run relevant checks, report results and stop.

## Credit discipline
Keep PRD/specs in repository and refer to file paths rather than pasting all requirements. Run planning separately from implementation. Give one bounded task per run. Paste precise failing command output for fixes. Never ask Codex to 'build everything' or 'fix all issues'. Token/credit savings cannot be guaranteed.
