import Link from "next/link";
import { signIn } from "@/server/auth/actions";
import { safePostAuthPath } from "@/server/auth/inputs";
import { readServerAuthConfig } from "@/server/auth/config";
import { AuthButton, AuthField, AuthNotice, AuthShell, authLink, type AuthSearchParams } from "../auth-ui";

const messages = new Map([
  ["invalid", "Sign-in failed. Check your email and password and make sure your email is verified."],
  ["unavailable", "Sign-in is temporarily unavailable."],
  ["signed-out", "You have signed out."],
  ["oauth-disabled", "Google sign-in is unavailable during the private beta."],
  ["callback-failed", "The sign-in link is invalid or has expired."],
]);

export default async function LoginPage({ searchParams }: { searchParams: AuthSearchParams }) {
  const { status, next } = await searchParams;
  const message = !readServerAuthConfig()
    ? messages.get("unavailable")
    : typeof status === "string" ? messages.get(status) : undefined;

  return (
    <AuthShell title="Sign in" description="Use the email address invited to the private beta.">
      <AuthNotice message={message} />
      <form action={signIn} className="space-y-4">
        <input type="hidden" name="next" value={safePostAuthPath(next)} />
        <AuthField label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
        <AuthField label="Password" name="password" type="password" autoComplete="current-password" maxLength={1024} />
        <AuthButton>Sign in</AuthButton>
      </form>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/forgot-password" className={authLink}>Forgot password?</Link>
        <Link href="/auth/confirm?mode=invite" className={authLink}>Accept an invitation</Link>
      </div>
    </AuthShell>
  );
}
