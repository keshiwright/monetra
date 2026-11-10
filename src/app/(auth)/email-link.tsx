"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { readEmailLink } from "@/lib/supabase/email-link";
import { completeImplicitEmailLink, completeRecoveryLink } from "@/server/auth/email-links";
import { AuthButton, AuthField, authLink } from "./auth-ui";

type LinkState = "checking" | "invalid" | Extract<ReturnType<typeof readEmailLink>, { kind: "tokens" }>;

export function EmailLink({ standalone = false }: { standalone?: boolean }) {
  const [link, setLink] = useState<LinkState | null>(null);

  useEffect(() => {
    const result = readEmailLink(window.location.search, window.location.hash);
    if (result.kind === "none") return;

    // Clear the callback URL before making the completion request.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    void (async () => {
      await Promise.resolve();
      if (result.kind === "code") {
        setLink("checking");
        await finish(() => completeRecoveryLink(result.code, result.flowId));
      } else {
        setLink(result.kind === "tokens" ? result : "invalid");
      }
    })();
  }, []);

  async function finish(complete: () => Promise<boolean>) {
    try {
      if (await complete()) {
        window.location.replace("/update-password");
        return;
      }
    } catch {
      // Show a fixed message without exposing provider errors or credentials.
    }
    setLink("invalid");
  }

  if (link === null) return standalone ? (
    <p>Open the original invitation or password reset link in a browser with JavaScript enabled.</p>
  ) : null;

  return (
    <div className="mb-6 space-y-3 rounded-md border bg-background p-4 text-sm">
      {link === "checking" ? (
        <p role="status">Checking your email link. If nothing happens, reopen the original email link with JavaScript enabled.</p>
      ) : link === "invalid" ? (
        <>
          <p role="alert">This email link is invalid, expired, or already used. Open recovery links in the browser that requested them.</p>
          <p>Ask the beta administrator for a new invitation or <Link href="/forgot-password" className={authLink}>request a new password reset link</Link>.</p>
        </>
      ) : (
        <form action={async (form) => {
          setLink("checking");
          await finish(() => completeImplicitEmailLink(link.accessToken, link.refreshToken, form.get("email"), link.type));
        }} className="space-y-3">
          <p>Enter the email address that received this link to continue.</p>
          <AuthField label="Email" name="email" type="email" autoComplete="email" maxLength={254} />
          <AuthButton>Continue to password setup</AuthButton>
        </form>
      )}
    </div>
  );
}
