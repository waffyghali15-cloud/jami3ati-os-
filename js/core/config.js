/* ============================================================================
   الإعدادات المركزية (خالية تماماً من المفاتيح السرية لضمان أمان Git)
============================================================================ */
window.APP_VERSION = 'v31';

window.APP_CONFIG = {
  SUPABASE_URL: 'https://pkgolwkbfryxrhkpczye.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_uALjn1J_50RhSrFd9dyB7w_ZYf8yEEt',
  GROQ_API_KEY: '',
  GROQ_MODEL: 'qwen/qwen3.8-27b'
};

window.JMT_KEYS = {
  groqKey: 'GROQ_API_KEY',
  groqModel: 'GROQ_MODEL',
  voiceReply: 'JAMI3ATI_VOICE_REPLY',
  bg: 'JAMI3ATI_BG',
  theme: 'jmt_theme',
  sbUrl: 'SUPABASE_URL_OVERRIDE',
  sbKey: 'SUPABASE_ANON_KEY_OVERRIDE'
};

window.sb = (function () {
  try {
    if (!window.supabase) return null;
    var url = localStorage.getItem(JMT_KEYS.sbUrl) || APP_CONFIG.SUPABASE_URL;
    var key = localStorage.getItem(JMT_KEYS.sbKey) || APP_CONFIG.SUPABASE_ANON_KEY;
    if (!url || url.indexOf('YOUR_PROJECT_ID') > -1) return null;
    return window.supabase.createClient(url, key);
  } catch (e) {
    return null;
  }
})();
