"use server";

import { redirect } from "next/navigation";
import { emailCodeInput, emailInput, loginInput, safePostAuthPath, updatePasswordInput } from "./inputs";
import { recoveryRedirectTo } from "./config";
import { createServerAuthClient, getVerifiedUser, isVerifiedEmailUser } from "./session";

export async function signIn(form: FormData) {
  const parsed = loginInput.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) redirect("/login?status=invalid");

  const client = await createServerAuthClient({ writeCookies: true });
  if (!client) redirect("/login?status=unavailable");

  const { data, error } = await client.auth.signInWithPassword(parsed.data);
  if (error || !data.session || !isVerifiedEmailUser(data.user)) redirect("/login?status=invalid");

  redirect(safePostAuthPath(form.get("next")));
}

export async function requestPasswordReset(form: FormData) {
  const parsed = emailInput.safeParse({ email: form.get("email") });
  if (!parsed.success) redirect("/forgot-password?status=invalid");

  const client = await createServerAuthClient({ writeCookies: true });
  if (!client) redirect("/forgot-password?status=unavailable");

  await client.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: recoveryRedirectTo() });
  // The same result is shown for every address, including provider failures.
  redirect("/forgot-password?status=requested");
}

export async function verifyEmailCode(form: FormData) {
  const mode = form.get("mode") === "invite" ? "invite" : "recovery";
  const retry = `/auth/confirm?mode=${mode}&status=invalid`;
  const parsed = emailCodeInput.safeParse({
    mode: form.get("mode"),
    email: form.get("email"),
    token: form.get("token"),
  });
  if (!parsed.success) redirect(retry);

  const client = await createServerAuthClient({ writeCookies: true });
  if (!client) redirect(`/auth/confirm?mode=${mode}&status=unavailable`);

  const { data, error } = await client.auth.verifyOtp({
    type: parsed.data.mode,
    email: parsed.data.email,
    token: parsed.data.token,
  });
  if (error || !data.session || !isVerifiedEmailUser(data.user)) redirect(retry);

  redirect("/update-password");
}

export async function updatePassword(form: FormData) {
  const client = await createServerAuthClient({ writeCookies: true });
  if (!client || !await getVerifiedUser(client)) redirect("/forgot-password");

  const parsed = updatePasswordInput.safeParse({
    password: form.get("password"),
    confirmation: form.get("confirmation"),
  });
  if (!parsed.success) redirect("/update-password?status=mismatch");

  const { error } = await client.auth.updateUser({ password: parsed.data.password });
  if (error?.code === "weak_password" || error?.code === "same_password") {
    redirect("/update-password?status=policy");
  }
  if (error) redirect("/update-password?status=failed");

  redirect("/app?status=password-updated");
}

export async function signOut() {
  const client = await createServerAuthClient({ writeCookies: true });
  const result = await client?.auth.signOut({ scope: "local" });
  if (result?.error) redirect("/app?status=logout-failed");
  redirect("/login?status=signed-out");
}
