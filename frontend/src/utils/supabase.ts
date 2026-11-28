import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-project.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

let supabaseInstance: SupabaseClient | null = null;

/**
 * Returns a singleton instance of the Supabase browser client.
 */
export function getSupabase(): SupabaseClient {
  if (!supabaseInstance) {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return supabaseInstance;
}

export const supabase = getSupabase();

/**
 * Automatically creates or recovers an anonymous guest identity without visible login.
 */
export async function ensureAnonymousGuestSession(): Promise<{ userId: string; token: string; isAnonymous: boolean } | null> {
  try {
    const client = getSupabase();
    const { data: { session } } = await client.auth.getSession();

    if (session && session.user) {
      return {
        userId: session.user.id,
        token: session.access_token,
        isAnonymous: session.user.is_anonymous ?? true,
      };
    }

    // No active session — establish anonymous user
    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.session) {
      console.warn('[DocxCheck] Supabase anonymous auth skipped or unconfigured:', error?.message);
      return null;
    }

    return {
      userId: data.session.user.id,
      token: data.session.access_token,
      isAnonymous: true,
    };
  } catch (err: unknown) {
    console.warn('[DocxCheck] Anonymous auth fallback:', err);
    return null;
  }
}
