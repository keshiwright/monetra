import { updatePassword } from "@/server/auth/actions";
import { requireVerifiedUser } from "@/server/auth/session";
import { AuthButton, AuthField, AuthNotice, AuthShell, type AuthSearchParams } from "../auth-ui";

const messages = new Map([
  ["mismatch", "Enter the same new password in both fields."],
  ["policy", "Choose a different password that meets the project’s password rules."],
  ["failed", "The password could not be saved. If your session expired, request a new reset link."],
]);

export default async function UpdatePasswordPage({ searchParams }: { searchParams: AuthSearchParams }) {
  await requireVerifiedUser("/forgot-password");
  const { status } = await searchParams;

  return (
    <AuthShell title="Set a password" description="Choose the password you’ll use to sign in.">
      <AuthNotice message={typeof status === "string" ? messages.get(status) : undefined} />
      <form action={updatePassword} className="space-y-4">
        <AuthField label="New password" name="password" type="password" autoComplete="new-password" maxLength={1024} />
        <AuthField label="Confirm new password" name="confirmation" type="password" autoComplete="new-password" maxLength={1024} />
        <AuthButton>Save password</AuthButton>
      </form>
    </AuthShell>
  );
}
