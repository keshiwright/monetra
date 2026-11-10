# Universal Budgeting

M0 provides the project scaffold and a static landing page. Server domain directories under `src/server/` are reserved for later milestones.

## Local setup

Install Node.js 24.22.1 and pnpm 11.25.0. From the project root, run:

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000) and check the landing page at narrow and wide viewport sizes. The scaffold runs without an environment file. [`.env.example`](.env.example) lists placeholders for later milestones.

## Verification

Run these commands in order after installing dependencies. Playwright starts the production build on port 3100.

```powershell
pnpm exec playwright install chromium
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run test:e2e
```

On Windows, use `pnpm.cmd` if PowerShell blocks the pnpm script shim.
