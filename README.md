# Universal Budgeting

The public landing page links to the invite-only beta. Authentication is managed by Supabase.

## Local setup

Install Node.js 24.22.1 and pnpm 11.25.0. From the project root, run:

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). The landing page works without configuration. For sign-in, set the Supabase project origin and its `sb_publishable_…` key in your local environment using [`.env.example`](.env.example). Keep Supabase secret and service-role keys out of the app environment. Hosted app origins must use HTTPS.

## Configure the private beta in Supabase

Apply these settings manually to the intended beta project before inviting anyone.

1. In Authentication settings, turn off **Allow new users to sign up** and **Allow anonymous sign-ins**. Enable Email and **Confirm email**. Keep Google and other unused sign-in providers disabled. Review existing Auth users for beta eligibility, since disabling sign-ups does not revoke previously created accounts.
2. Set **Site URL** to `https://monetra-rose.vercel.app` in the production project. Add the exact recovery URL `https://monetra-rose.vercel.app/auth/callback` to **Redirect URLs**. Set the optional server environment variable `AUTH_APP_ORIGIN=https://monetra-rose.vercel.app` to explicitly select that callback. If the variable is unset in a production build, Supabase uses the configured Site URL and the landing page can complete the link.
3. Add `http://localhost:3000/auth/callback` to **Redirect URLs** in the project used for development. For dashboard invites that need to land on localhost, use a development project with Site URL `http://localhost:3000`. A dashboard invitation without an explicit redirect uses the project’s Site URL.
4. Keep the default **Invite user** and **Reset password** templates. Supabase’s built-in sender can deliver only to project team addresses and has a low shared sending limit. Testing with those addresses needs no custom SMTP. Sending to external beta users requires configuring SMTP or another supported Auth email delivery method.

### How email links work

- A dashboard invite first goes to Supabase for verification. Supabase redirects to the Site URL with an access token and refresh token in the browser fragment. The page removes the fragment and asks for the recipient’s email. The server verifies the recipient and token pair before setting HTTP-only cookies and opening the password form.
- Recovery started in the app uses PKCE. Open the default email link in the browser and on the origin that requested it, so the server can exchange the code with that browser’s verifier cookie. The callback and the Site URL landing page both support the exchange. Previously configured manual email-code forms are still available.
- The original Supabase verification links are single-use. A forwarded email link is a bearer credential, and mail scanners can consume it before the recipient opens it. If an invite is invalid, expired, or used, ask the administrator for a fresh link. For recovery, request a fresh link.

### Invite and verify a beta user

1. In **Authentication → Users**, use the dashboard’s **Invite user** action for an approved email address. Keep public sign-ups disabled. The app has no admin invitation endpoint.
2. In a separate browser session, open the invitation email link, enter the invited address, set a password, sign out, and sign back in. Reopen the original link and confirm it shows an error.
3. On each origin being verified, request recovery and open the email in the browser that requested it. Set a new password and confirm the previous one fails. Verify that a recovery callback opened without its verifier fails and that `/app` and `/update-password` require a valid session.
4. Using a controlled, uninvited test address, verify directly against the project’s public Supabase Auth API that `signUp` cannot create an account. Confirm that Google is disabled and review Authentication → Users for unexpected accounts. Complete this check before inviting real users.

Invitations are administrator-issued Supabase accounts. Existing users use password recovery, and administrators handle expired or undelivered invitations in Supabase. If the project cannot issue and redeem an admin invitation with sign-ups disabled, pause onboarding until the configuration is corrected. Supabase controls the password policy and secure password change requirements. The app’s password-update route requires a verified session. Recovery requests show the same response for all valid addresses, so that message does not confirm delivery.

The browser client accepts only public configuration validated on the server and is configured for anonymous access. Signed-in operations use HTTP-only cookies and the server client. Protected pages and authenticated actions verify the current Auth user server-side. Apply the same check at each new protected server entry point.

[Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

## Database

Schema changes are SQL files in `supabase/migrations`. Signing in and opening `/app` calls `ensure_personal_space()`, so **apply the migrations to a Supabase project before deploying code that depends on them**.

Database tests need Docker Desktop. They run only against the local stack. The concurrency scripts in `tests/db` briefly disable the append-only triggers to remove their own test data:

```powershell
pnpm exec supabase start
pnpm exec supabase db reset
pnpm run test:db
```

Applying to a hosted project is a separate, deliberate step. Review the SQL first, then:

```powershell
pnpm exec supabase login
# db push targets the LOCAL database unless --remote is given.
pnpm exec supabase db push --dry-run --skip-vault --remote=<ref>
pnpm exec supabase db push --skip-vault --remote=<ref>
```

## Verification

Run these commands in order after installing dependencies. Playwright starts the production build on port 3100 and a test-only Auth fixture on port 3101. The suite uses synthetic accounts. `NEXT_PUBLIC_*` values are fixed at build time, so build for e2e with the fixture values (below); otherwise a build that picked up `.env.local` talks to the configured Supabase project.

```powershell
pnpm exec playwright install chromium
pnpm run lint
pnpm run typecheck
pnpm run test
$env:NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:3101"
$env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_playwright_fixture"
pnpm run build
pnpm run test:e2e
```

On Windows, use `pnpm.cmd` if PowerShell blocks the pnpm script shim.
