export const SUPABASE_CONFIG = {
  URL: 'https://pkgolwkbfryxrhkpczye.supabase.co',
  ANON_KEY: 'sb_publishable_uALjn1J_50RhSrFd9dyB7w_ZYf8yEEt',
};

let client = null;

export function getSupabase() {
  if (client) return client;
  if (window.supabase && SUPABASE_CONFIG.URL && SUPABASE_CONFIG.ANON_KEY) {
    client = window.supabase.createClient(SUPABASE_CONFIG.URL, SUPABASE_CONFIG.ANON_KEY);
  }
  return client;
}
