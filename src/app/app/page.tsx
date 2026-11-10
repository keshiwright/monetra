import { AuthButton, AuthNotice, AuthShell, type AuthSearchParams } from "../(auth)/auth-ui";
import { signOut } from "@/server/auth/actions";
import { requireVerifiedUser } from "@/server/auth/session";

const messages = new Map([
  ["password-updated", "Your password was saved."],
  ["logout-failed", "Sign-out could not be completed. Try again."],
]);

export default async function AppPage({ searchParams }: { searchParams: AuthSearchParams }) {
  await requireVerifiedUser();
  const { status } = await searchParams;

  return (
    <AuthShell title="Private beta" description="You’re signed in to Universal Budgeting.">
      <AuthNotice message={typeof status === "string" ? messages.get(status) : undefined} />
      <form action={signOut}>
        <AuthButton>Sign out</AuthButton>
      </form>
    </AuthShell>
  );
}
