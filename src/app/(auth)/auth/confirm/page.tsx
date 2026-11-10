import Link from "next/link";
import { verifyEmailCode } from "@/server/auth/actions";
import { AuthButton, AuthField, AuthNotice, AuthShell, authLink, type AuthSearchParams } from "../../auth-ui";

const messages = new Map([
  ["invalid", "The email address or code is invalid, or the code has expired."],
  ["unavailable", "Email verification is temporarily unavailable."],
]);

export default async function ConfirmEmailPage({ searchParams }: { searchParams: AuthSearchParams }) {
  const { mode: requestedMode, status } = await searchParams;
  const mode = requestedMode === "invite" ? "invite" : "recovery";

  return (
    <AuthShell
      title={mode === "invite" ? "Accept an invitation" : "Verify your reset code"}
      description="Enter the email address that received the code and the code from your message."
    >
      <AuthNotice message={typeof status === "string" ? messages.get(status) : undefined} />
      <form action={verifyEmailCode} className="space-y-4">
        <input type="hidden" name="mode" value={mode} />
        <AuthField label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
        <AuthField label="Email code" name="token" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={10} />
        <AuthButton>Verify code</AuthButton>
      </form>
      <Link href={mode === "invite" ? "/login" : "/forgot-password"} className={authLink}>
        {mode === "invite" ? "Back to sign in" : "Request another reset code"}
      </Link>
    </AuthShell>
  );
}
