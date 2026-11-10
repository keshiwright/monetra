import { type NextRequest, NextResponse } from "next/server";
import { createRequestAuthClient, readServerAuthConfig } from "@/server/auth/config";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { pathname } = request.nextUrl;
  const needsSession = pathname === "/app" || pathname.startsWith("/app/") ||
    pathname === "/update-password";
  const config = needsSession && readServerAuthConfig();

  if (config) {
    const supabase = createRequestAuthClient(config, {
      getAll: () => request.cookies.getAll(),
      setAll(values, headers) {
        for (const { name, value } of values) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of values) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
      },
    });

    // Refresh the session before Server Components run. The protected page
    // independently authorizes the request using the current Auth user.
    await supabase.auth.getClaims();
  }

  if (pathname !== "/" || request.nextUrl.search) {
    response.headers.set("Cache-Control", "private, no-store");
  }
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export const config = {
  matcher: ["/", "/app/:path*", "/login", "/forgot-password", "/update-password", "/auth/:path*"],
};
