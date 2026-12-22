/* ============================================================================
   الإعدادات المركزية (خالية تماماً من المفاتيح السرية لضمان أمان Git)
============================================================================ */
window.APP_VERSION = 'v65.1';

window.APP_CONFIG = {
  SUPABASE_URL: 'https://kbzdfiptjwdiqtskwxat.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtiemRmaXB0andkaXF0c2t3eGF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4MDkyODksImV4cCI6MjExMzM4NTI4OX0.KCJQZJ4eXiNGXDeFlUnvDH6j95ndiqYatXt3vqEDiLo',
  GROQ_API_KEY: '',
  GROQ_MODEL: 'qwen/qwen3.8-27b'
};

window.JMT_KEYS = {
  groqKey: 'GROQ_API_KEY',
  groqModel: 'GROQ_MODEL',
  voiceReply: 'JAMI3ATI_VOICE_REPLY',
  ttsEngine: 'JAMI3ATI_TTS_ENGINE',
  ttsModel: 'JAMI3ATI_TTS_MODEL',
  ttsVoice: 'JAMI3ATI_TTS_VOICE',
  ttsVoice2: 'JAMI3ATI_TTS_VOICE2',
  ttsStyle: 'JAMI3ATI_TTS_STYLE',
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
