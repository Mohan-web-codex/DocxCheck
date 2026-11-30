/**
 * DocxCheck - Supabase Client Provider
 * Configures Supabase SDK with robust credential handling.
 */

const { createClient } = require('@supabase/supabase-js');

let supabaseClient = null;

function isSupabaseConfigured() {
  const isTest = process.env.NODE_ENV === 'test' && process.env.RUN_LIVE_DB_TESTS !== 'true';
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const hasValidConfig = Boolean(url && key && !url.includes('PASTE_YOUR'));
  return hasValidConfig && !isTest;
}

function getSupabase() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (!supabaseClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    supabaseClient = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return supabaseClient;
}

module.exports = {
  isSupabaseConfigured,
  getSupabase,
};
