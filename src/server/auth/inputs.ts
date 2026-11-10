import { z } from "zod";

const email = z.string().trim().pipe(z.email().max(254));
const password = z.string().min(1).max(1024);

export const emailInput = z.object({ email });
export const loginInput = emailInput.extend({ password });
export const updatePasswordInput = z.object({ password, confirmation: password })
  .refine((input) => input.password === input.confirmation);
export const emailCodeMode = z.enum(["invite", "recovery"]);
export const emailCodeInput = emailInput.extend({
  mode: emailCodeMode,
  token: z.string().trim().regex(/^\d{6,10}$/),
});

export function safePostAuthPath(value: unknown): "/" | "/app" {
  return value === "/" ? "/" : "/app";
}
