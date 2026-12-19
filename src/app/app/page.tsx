import { AuthButton, AuthNotice, AuthShell, type AuthSearchParams } from "../(auth)/auth-ui";
import { signOut } from "@/server/auth/actions";
import { createServerAuthClient, requireVerifiedUser } from "@/server/auth/session";
import { ensurePersonalSpace } from "@/server/spaces/provision";

const messages = new Map([
  ["password-updated", "Your password was saved."],
  ["logout-failed", "Sign-out could not be completed. Try again."],
]);

export default async function AppPage({ searchParams }: { searchParams: AuthSearchParams }) {
  await requireVerifiedUser();
  const client = await createServerAuthClient({ writeCookies: false });
  const ready = client !== null && await ensurePersonalSpace(client);
  const { status } = await searchParams;

  return (
    <AuthShell title="Private beta" description="You’re signed in to Universal Budgeting.">
      <AuthNotice message={typeof status === "string" ? messages.get(status) : undefined} />
      {!ready && (
        <p role="alert" className="rounded-md bg-muted px-3 py-2 text-sm">
          Your personal space could not be set up. Reload the page to try again.
        </p>
      )}
      <form action={signOut}>
        <AuthButton>Sign out</AuthButton>
      </form>
    </AuthShell>
  );
}
