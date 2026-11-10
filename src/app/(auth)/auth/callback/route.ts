import { redirect } from "next/navigation";
import { safePostAuthPath } from "@/server/auth/inputs";
import { createServerAuthClient, isVerifiedEmailUser } from "@/server/auth/session";

// Keep disabled until the Google provider's invite-only policy is verified.
const googleOAuthEnabled = false;

export async function GET(request: Request) {
  if (!googleOAuthEnabled) redirect("/login?status=oauth-disabled");

  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (!code || code.length > 1024 || params.has("error")) redirect("/login?status=callback-failed");

  const client = await createServerAuthClient({ writeCookies: true });
  if (!client) redirect("/login?status=unavailable");

  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !isVerifiedEmailUser(data.user)) redirect("/login?status=callback-failed");

  redirect(safePostAuthPath(params.get("next")));
}
