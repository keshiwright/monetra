import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export type AuthSearchParams = Promise<Record<string, string | string[] | undefined>>;

export const authLink = "font-medium text-primary underline underline-offset-4";

export function AuthShell({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center px-5 py-10 sm:px-8">
      <section className="rounded-xl border bg-card p-6 text-card-foreground sm:p-8">
        <Link href="/" className={authLink}>Universal Budgeting</Link>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
        <div className="mt-6 space-y-5">{children}</div>
      </section>
    </main>
  );
}

export function AuthField({ label, ...props }: {
  label: string;
} & Pick<ComponentProps<"input">, "name" | "type" | "autoComplete" | "inputMode" | "maxLength">) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      <input
        {...props}
        required
        className="min-w-0 rounded-md border bg-background px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-offset-2"
      />
    </label>
  );
}

export function AuthButton({ children }: { children: ReactNode }) {
  return (
    <button type="submit" className="w-full rounded-md bg-primary px-4 py-2.5 font-medium text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
      {children}
    </button>
  );
}

export function AuthNotice({ message }: { message?: string }) {
  return message ? (
    <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
      {message}
    </p>
  ) : null;
}
