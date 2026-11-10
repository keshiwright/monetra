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
2. In URL Configuration, set **Site URL** to the trusted app origin for that project, such as `http://localhost:3000` for a dedicated development project. Keep any redirect allowlist entries exact. The email flows below link to the configured Site URL. Google remains disabled in the app, including its PKCE callback exchange.
3. Configure Auth email delivery for external beta recipients. Supabase’s default sender is limited to project team addresses. Use custom SMTP for the beta and test delivery, expiration, and Auth rate limits in the intended project.
4. In Authentication email templates, set **Invite user** and **Reset password** to include the code and a link to the relevant form. Use the examples below in place of the default verification links. The code goes in the message body and is entered alongside the recipient’s email address.

**Invite user**

```html
<p>Your Universal Budgeting invitation code is {{ .Token }}.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?mode=invite">Accept your invitation</a></p>
```

**Reset password**

```html
<p>Your Universal Budgeting password reset code is {{ .Token }}.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?mode=recovery">Verify your reset code</a></p>
```

### Invite and verify a beta user

1. In **Authentication → Users**, use the dashboard’s **Invite user** action for an approved email address. Keep public sign-ups disabled. The app has no admin invitation endpoint.
2. In a separate browser session, open the invite page, enter the invited address and code, set a password, sign out, and sign back in with the new password. The code verifies possession of that mailbox and creates the session needed to set a password. Codes expire and can only be used once.
3. Request recovery for that test account. Verify that a new code works, that a reused or wrong code fails, and that the previous password fails after the change. Test access to `/app` and `/update-password` while signed out.
4. Using a controlled, uninvited test address, verify directly against the project’s public Supabase Auth API that `signUp` cannot create an account. Confirm that Google is disabled and review Authentication → Users for unexpected accounts. Complete this check before inviting real users.

Invitations are administrator-issued Supabase accounts. Existing users use password recovery, and administrators handle expired or undelivered invitations in Supabase. If the project cannot issue and redeem an admin invitation with sign-ups disabled, pause onboarding until the configuration is corrected. Supabase controls the password policy and secure password change requirements. The app’s password-update route requires a verified session. Recovery requests show the same response for all valid addresses, so that message does not confirm delivery.

The browser client accepts only public configuration validated on the server and is configured for anonymous access. Signed-in operations use HTTP-only cookies and the server client. Protected pages and authenticated actions verify the current Auth user server-side. Apply the same check at each new protected server entry point.

[Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration) · [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

## Verification

Run these commands in order after installing dependencies. Playwright starts the production build on port 3100 and a test-only Auth fixture on port 3101. The suite uses synthetic accounts and does not contact the configured Supabase project.

```powershell
pnpm exec playwright install chromium
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
pnpm run test:e2e
```

On Windows, use `pnpm.cmd` if PowerShell blocks the pnpm script shim.
