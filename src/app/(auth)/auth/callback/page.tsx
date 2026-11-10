import { AuthShell } from "../../auth-ui";
import { EmailLink } from "../../email-link";

export default function AuthCallbackPage() {
  return (
    <AuthShell title="Continue from your email" description="Complete your invitation or password reset.">
      <EmailLink standalone />
    </AuthShell>
  );
}
