import Link from "next/link";
import { requestPasswordReset } from "@/server/auth/actions";
import { AuthButton, AuthField, AuthNotice, AuthShell, authLink, type AuthSearchParams } from "../auth-ui";

const messages = new Map([
  ["requested", "If this address is eligible, you’ll receive an email with a reset link."],
  ["invalid", "Enter a valid email address."],
  ["unavailable", "Password recovery is temporarily unavailable."],
]);

export default async function ForgotPasswordPage({ searchParams }: { searchParams: AuthSearchParams }) {
  const { status } = await searchParams;

  return (
    <AuthShell title="Forgot password" description="Request a password reset link for your beta account.">
      <AuthNotice message={typeof status === "string" ? messages.get(status) : undefined} />
      <form action={requestPasswordReset} className="space-y-4">
        <AuthField label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
        <AuthButton>Send reset link</AuthButton>
      </form>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        <Link href="/auth/confirm?mode=recovery" className={authLink}>Enter a reset code</Link>
        <Link href="/login" className={authLink}>Back to sign in</Link>
      </div>
    </AuthShell>
  );
}
