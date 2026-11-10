"use client";

import { createClient } from "@supabase/supabase-js";
import { parsePublicSupabaseConfig } from "./public-config";

export function createBrowserSupabaseClient(projectUrl: string, publishableKey: string) {
  const config = parsePublicSupabaseConfig(projectUrl, publishableKey);
  if (!config) return null;

  // Browser requests are anonymous. The app session lives in HTTP-only cookies.
  return createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
