import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseEnvStatus {
  configured: boolean;
  url: string | null;
  hasAnonKey: boolean;
}

/**
 * Inspects public Vite environment variables without ever referencing or
 * allowing a service-role secret in client bundles.
 */
export function getSupabaseEnvStatus(): SupabaseEnvStatus {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || "";
  const anonKey =
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || "";

  const validUrl =
    url.startsWith("https://") || url.startsWith("http://localhost") || url.startsWith("http://127.0.0.1");

  return {
    configured: Boolean(validUrl && anonKey.length > 20),
    url: validUrl ? url : null,
    hasAnonKey: anonKey.length > 20,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnvStatus().configured;
}

let cachedClient: SupabaseClient | null = null;

/**
 * Lazily creates the browser Supabase client when VITE_SUPABASE_URL and
 * VITE_SUPABASE_ANON_KEY are configured. Returns null in local-only mode.
 */
export function getSupabaseClient(): SupabaseClient | null {
  const status = getSupabaseEnvStatus();
  if (!status.configured || !status.url) {
    return null;
  }

  if (!cachedClient) {
    const anonKey = (
      import.meta.env.VITE_SUPABASE_ANON_KEY as string
    ).trim();
    cachedClient = createClient(status.url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: "amalgamator.supabase.auth.v1",
      },
    });
  }

  return cachedClient;
}
