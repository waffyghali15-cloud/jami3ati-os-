/* ============================================================================
   محرك أصوات Gemini الحديثة (Gemini 3.8 TTS)
   - يدعم gemini-3.8-flash-lite-tts (سريع للمحادثة والشفهي)
   - يدعم gemini-3.8-flash-tts (جودة استوديو للبودكاست والحوار الثنائي)
   - يحوّل PCM الخام تلقائياً إلى WAV عند الحاجة، ويمرّر WAV الجاهز مباشرةً
   - يخزّن المقاطع المولّدة مؤقتاً في IndexedDB لتوفير الباقة (مفيد جداً أوفلاين)
   - يعمل عبر بوابة السيرفر (ai-gateway) أو بمفتاح Gemini المحلي مع ارتداد تلقائي
     لصوت المتصفح (Web Speech API) عند عدم التوفر أو انقطاع الشبكة
============================================================================ */
var GEMINI_TTS_MODELS = [
  { id: 'gemini-3.8-flash-lite-tts', label: '⚡ Flash-Lite TTS (سريع واقتصادي للمحادثة والشفهي)' },
  { id: 'gemini-3.8-flash-tts', label: '🎙️ Flash TTS (جودة استوديو للبودكاست والقراءة)' }
];

var GEMINI_VOICES = [
  { id: 'Charon', name: 'Charon — أستاذ معلوماتي', role: 'عميق وواضح للشرح الأكاديمي', gender: 'رجالي' },
  { id: 'Kore', name: 'Kore — جيمناي الكلاسيكي', role: 'متزن وواثق ومألوف', gender: 'نسائي' },
  { id: 'Zephyr', name: 'Zephyr — جيمناي المشرق', role: 'حيوي ومشرق للبودكاست', gender: 'نسائي' },
  { id: 'Puck', name: 'Puck — مضيف بودكاست ودود', role: 'نشيط ومشوّق للحوارات', gender: 'رجالي' },
  { id: 'Aoede', name: 'Aoede — سلس وطبيعي', role: 'مريح للاستماع الطويل', gender: 'نسائي' },
  { id: 'Sadaltager', name: 'Sadaltager — خبير متمكّن', role: 'رزين ومقنع للمحاضرات', gender: 'رجالي' },
  { id: 'Iapetus', name: 'Iapetus — واضح ونقيّ', role: 'دقيق للمصطلحات العلمية', gender: 'رجالي' },
  { id: 'Erinome', name: 'Erinome — هادئ واضح', role: 'مثالي للملخصات والمراجعة', gender: 'نسائي' },
  { id: 'Sulafat', name: 'Sulafat — دافئ وهادئ', role: 'مريح للمذاكرة المسائية', gender: 'نسائي' },
  { id: 'Gacrux', name: 'Gacrux — ناضج ورصين', role: 'مناسب للجنة الشفهية', gender: 'نسائي' },
  { id: 'Leda', name: 'Leda — شبابي وحيوي', role: 'مناسب للمحادثة السريعة', gender: 'نسائي' },
  { id: 'Orus', name: 'Orus — حازم ومنظّم', role: 'واضح للقراءة المنهجية', gender: 'رجالي' },
  { id: 'Achernar', name: 'Achernar — ناعم ولطيف', role: 'هادئ ومريح للأذن', gender: 'نسائي' },
  { id: 'Achird', name: 'Achird — ودود وقريب', role: 'بأسلوب زميل دراسة', gender: 'رجالي' },
  { id: 'Alnilam', name: 'Alnilam — متين ورسمي', role: 'للأبحاث والعروض العلمية', gender: 'رجالي' },
  { id: 'Fenrir', name: 'Fenrir — حماسي وطاقي', role: 'للتشجيع والبودكاست الحماسي', gender: 'رجالي' }
];

var GEMINI_TTS_STYLES = {
  professor: {
    label: '🎓 أستاذ جامعي واضح',
    prompt: 'Speak in clear, articulate Modern Standard Arabic like a calm, encouraging university professor explaining to a student.'
  },
  podcast: {
    label: '🎧 بودكاست شيّق ودود',
    prompt: 'Speak in natural, warm, engaging Modern Standard Arabic like a lively educational podcast host.'
  },
  calm: {
    label: '🌙 هادئ للمراجعة',
    prompt: 'Speak gently, warmly, and at a measured pace in clear Arabic, ideal for calm revision.'
  },
  exam: {
    label: '🏛️ لجنة امتحان رسمية',
    prompt: 'Speak clearly, neutrally, and authoritatively in formal Arabic like an academic oral examiner.'
  },
  neutral: {
    label: '⚖️ تلقائي (بدون توجيه)',
    prompt: ''
  }
};

var GeminiTTS = (function () {
  var CACHE_INDEX_KEY = 'JMT_TTS_CACHE_KEYS';
  var PROGRESS_KEY = 'JMT_POD_PROGRESS';
  var MAX_CACHE_ITEMS = 60;
  var MAX_CACHE_BYTES = 6 * 1024 * 1024;
  var DEFAULT_MODEL = 'gemini-3.8-flash-lite-tts';
  var STUDIO_MODEL = 'gemini-3.8-flash-tts';
  var DEFAULT_VOICE = 'Charon';
  var DEFAULT_VOICE2 = 'Zephyr';
  var DEFAULT_STYLE = 'professor';

  var _audio = null;
  var _objUrl = null;
  var _playToken = 0;
  var _paused = false;

  function _lsGet(k) {
    try { return (typeof localStorage !== 'undefined' && localStorage.getItem(k)) || ''; }
    catch (e) { return ''; }
  }
  function _lsSet(k, v) {
    try {
      if (typeof localStorage === 'undefined') return;
      if (!v) localStorage.removeItem(k);
      else localStorage.setItem(k, String(v));
    } catch (e) {}
  }
  function _keys() {
    return (typeof JMT_KEYS !== 'undefined' && JMT_KEYS) ? JMT_KEYS : {};
  }
  function _hash(s) {
    var h = 5381;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + '_' + s.length.toString(36);
  }

  function validVoice(id, fallback) {
    var s = String(id || '').trim();
    for (var i = 0; i < GEMINI_VOICES.length; i++) {
      if (GEMINI_VOICES[i].id === s) return s;
    }
    return fallback || DEFAULT_VOICE;
  }

  function validModel(id, fallback) {
    var s = String(id || '').trim();
    for (var i = 0; i < GEMINI_TTS_MODELS.length; i++) {
      if (GEMINI_TTS_MODELS[i].id === s) return s;
    }
    return fallback || DEFAULT_MODEL;
  }

  function getConfig() {
    var K = _keys();
    var engine = _lsGet(K.ttsEngine || 'JAMI3ATI_TTS_ENGINE') || 'gemini';
    var model = validModel(_lsGet(K.ttsModel || 'JAMI3ATI_TTS_MODEL'), DEFAULT_MODEL);
    var voice = validVoice(_lsGet(K.ttsVoice || 'JAMI3ATI_TTS_VOICE'), DEFAULT_VOICE);
    var voice2 = validVoice(_lsGet(K.ttsVoice2 || 'JAMI3ATI_TTS_VOICE2'), DEFAULT_VOICE2);
    var styleKey = _lsGet(K.ttsStyle || 'JAMI3ATI_TTS_STYLE') || DEFAULT_STYLE;
    if (!GEMINI_TTS_STYLES[styleKey]) styleKey = DEFAULT_STYLE;
    return { engine: engine, model: model, voice: voice, voice2: voice2, styleKey: styleKey };
  }

  function getGeminiKey() {
    try {
      if (typeof LLM_PROVIDERS !== 'undefined' && LLM_PROVIDERS.gemini && typeof LLM_PROVIDERS.gemini.key === 'function') {
        return String(LLM_PROVIDERS.gemini.key() || '').trim();
      }
    } catch (e) {}
    return _lsGet('JMT_K_gemini').trim();
  }

  function isGatewayReady() {
    return _lsGet('JMT_USE_GATEWAY') === '1' &&
      typeof sb !== 'undefined' && sb && sb.functions &&
      typeof STATE !== 'undefined' && STATE.user && !STATE.user.localOnly;
  }

  function statusInfo() {
    var cfg = getConfig();
    if (cfg.engine === 'browser') return { mode: 'browser', ready: true, label: 'صوت المتصفح (أوفلاين)' };
    if (isGatewayReady()) return { mode: 'gateway', ready: true, label: 'جاهز عبر بوابة السيرفر (ai-gateway)' };
    if (getGeminiKey()) return { mode: 'direct', ready: true, label: 'جاهز عبر مفتاح Gemini المحلي' };
    return { mode: 'fallback', ready: false, label: 'أضف مفتاح Gemini أو فعّل ai-gateway — يعمل مؤقتاً بصوت المتصفح' };
  }

  function isActive() {
    var cfg = getConfig();
    if (cfg.engine === 'browser') return false;
    return isGatewayReady() || !!getGeminiKey();
  }

  function cleanForSpeech(text, maxLen) {
    var lim = maxLen || 2200;
    var s = String(text || '')
      .replace(/```[\s\S]*?```/g, ' مثال برمجي. ')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\$\$([\s\S]*?)\$\$/g, ' معادلة رياضية. ')
      .replace(/\\\[([\s\S]*?)\\\]/g, ' معادلة رياضية. ')
      .replace(/\\ce\{([^}]+)\}/g, ' صيغة كيميائية $1 ')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1 على $2')
      .replace(/\\sqrt\{([^{}]+)\}/g, ' جذر $1 ')
      .replace(/\$([^$\n]+)\$/g, ' $1 ')
      .replace(/\\\(([\s\S]*?)\\\)/g, ' $1 ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/[{}^_\\]/g, ' ')
      .replace(/[#*_~>]+/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    return s.length > lim ? s.slice(0, lim) : s;
  }

  /* تحويل نصوص الحوار إلى أدوار ثنائية متوافقة مع multiSpeakerVoiceConfig */
  function parseDialogueTurns(script, maxChars) {
    var lim = maxChars || 4800;
    var raw = String(script || '').replace(/[#*_`]/g, '').trim();
    if (!raw) return null;
    var lines = raw.split(/\r?\n+/);
    var labelMap = {};
    var labelOrder = [];
    var turns = [];
    var totalLen = 0;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var m = /^([^\n:：]{2,26})\s*[:：]\s*(.+)$/.exec(line);
      if (m) {
        var spLabel = m[1].replace(/^(?:-\s*|•\s*)/, '').trim();
        var spoken = m[2].trim();
        if (!spoken) continue;
        if (!labelMap[spLabel]) {
          if (labelOrder.length < 2) {
            labelMap[spLabel] = labelOrder.length === 0 ? 'Host' : 'Professor';
            labelOrder.push(spLabel);
          } else {
            /* إسناد أي اسم ثالث إلى الدور الأقرب للحفاظ على حد المتحدثين الاثنين */
            labelMap[spLabel] = (turns.length % 2 === 0) ? 'Host' : 'Professor';
          }
        }
        if (totalLen + spoken.length > lim) break;
        turns.push({ speaker: labelMap[spLabel], text: spoken });
        totalLen += spoken.length;
      } else if (turns.length) {
        if (totalLen + line.length + 1 > lim) break;
        turns[turns.length - 1].text += ' ' + line;
        totalLen += line.length + 1;
      }
    }
    var seen = {};
    turns.forEach(function (t) { seen[t.speaker] = 1; });
    if (Object.keys(seen).length < 2 || turns.length < 2) return null;
    return turns;
  }

  /* بناء حمولة REST الرسمية لنماذج Gemini 3.8 TTS (متحدث واحد أو متحدثان) */
  function buildSingleRequest(text, voiceName, stylePrompt) {
    var part = { text: String(text || '') };
    if (stylePrompt) part.speechMetadata = { style: stylePrompt };
    return {
      contents: [{ parts: [part] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: validVoice(voiceName, DEFAULT_VOICE) }
          }
        }
      }
    };
  }

  function buildMultiRequest(turns, voiceA, voiceB, stylePrompt) {
    var parts = turns.map(function (t) {
      var sp = t.speaker === 'Professor' ? 'Professor' : 'Host';
      var meta = { speaker: sp };
      if (stylePrompt) meta.style = stylePrompt;
      return { text: String(t.text || ''), speechMetadata: meta };
    });
    return {
      contents: [{ parts: parts }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              { speaker: 'Host', voiceConfig: { prebuiltVoiceConfig: { voiceName: validVoice(voiceA, DEFAULT_VOICE2) } } },
              { speaker: 'Professor', voiceConfig: { prebuiltVoiceConfig: { voiceName: validVoice(voiceB, DEFAULT_VOICE) } } }
            ]
          }
        }
      }
    };
  }

  function parseSampleRate(mimeType) {
    var m = /rate=(\d+)/i.exec(String(mimeType || ''));
    var r = m ? parseInt(m[1], 10) : 24000;
    return (r >= 8000 && r <= 96000) ? r : 24000;
  }

  function base64ToUint8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (typeof atob === 'function') {
      var bin = atob(clean);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(clean, 'base64'));
    }
    throw new Error('لا يمكن فك تشفير الصوت في هذه البيئة');
  }

  function hasWavHeader(bytes) {
    if (!bytes || bytes.length < 12) return false;
    return bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45;
  }

  /* تغليف PCM الخام بترويسة RIFF/WAVE قياسية (44 بايت) مع تجنّب التغليف المزدوج */
  function buildWavBytes(bytes, sampleRate, channels) {
    if (hasWavHeader(bytes)) return bytes;
    var sr = sampleRate || 24000;
    var ch = channels || 1;
    var bps = 16;
    var byteRate = sr * ch * (bps / 8);
    var blockAlign = ch * (bps / 8);
    var dataLen = bytes.length;
    var wav = new Uint8Array(44 + dataLen);
    var dv = new DataView(wav.buffer);
    function wr(off, str) { for (var i = 0; i < str.length; i++) wav[off + i] = str.charCodeAt(i); }
    wr(0, 'RIFF');
    dv.setUint32(4, 36 + dataLen, true);
    wr(8, 'WAVE');
    wr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); /* PCM */
    dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true);
    dv.setUint32(28, byteRate, true);
    dv.setUint16(32, blockAlign, true);
    dv.setUint16(34, bps, true);
    wr(36, 'data');
    dv.setUint32(40, dataLen, true);
    wav.set(bytes, 44);
    return wav;
  }

  function audioDataToBlob(b64, mimeType) {
    var raw = base64ToUint8(b64);
    var mt = String(mimeType || 'audio/wav');
    if (hasWavHeader(raw)) return new Blob([raw], { type: 'audio/wav' });
    if (/mp3|mpeg|ogg|webm|mp4/i.test(mt)) return new Blob([raw], { type: mt.split(';')[0] });
    var wav = buildWavBytes(raw, parseSampleRate(mt), 1);
    return new Blob([wav], { type: 'audio/wav' });
  }

  /* --- ذاكرة التخزين المؤقت في IndexedDB (موفّرة للباقة) --- */
  function _getCacheIndex() {
    try {
      var arr = JSON.parse(_lsGet(CACHE_INDEX_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function _setCacheIndex(arr) { _lsSet(CACHE_INDEX_KEY, JSON.stringify(arr || [])); }

  function cacheCount() { return _getCacheIndex().length; }

  async function _cacheGet(key) {
    try {
      if (typeof IDB === 'undefined' || !IDB.get) return null;
      return await IDB.get(key, 'files');
    } catch (e) { return null; }
  }

  async function _cacheSet(key, blob) {
    try {
      if (!blob || blob.size > MAX_CACHE_BYTES || typeof IDB === 'undefined' || !IDB.set) return;
      await IDB.set(key, blob, 'files');
      var idx = _getCacheIndex().filter(function (k) { return k !== key; });
      idx.push(key);
      while (idx.length > MAX_CACHE_ITEMS) {
        var old = idx.shift();
        if (IDB.del) await IDB.del(old, 'files');
      }
      _setCacheIndex(idx);
    } catch (e) {}
  }

  async function clearCache() {
    var idx = _getCacheIndex();
    if (typeof IDB !== 'undefined' && IDB.del) {
      for (var i = 0; i < idx.length; i++) {
        try { await IDB.del(idx[i], 'files'); } catch (e) {}
      }
    }
    _setCacheIndex([]);
    return idx.length;
  }

  /* --- استدعاء بوابة Supabase أو واجهة Gemini مباشرةً --- */
  async function _callGateway(params) {
    if (!isGatewayReady()) return null;
    var res = await sb.functions.invoke('ai-gateway', {
      body: {
        task: 'tts',
        model: params.model,
        text: params.turns ? undefined : params.text,
        turns: params.turns || undefined,
        voice: params.voice,
        voice2: params.voice2,
        style: params.stylePrompt
      }
    });
    if (res && res.error) throw new Error(res.error.message || 'خطأ في بوابة الصوت');
    var data = res && res.data;
    if (!data || !data.audioBase64) throw new Error((data && data.error) || 'استجابة صوت فارغة');
    return { audioBase64: data.audioBase64, mimeType: data.mimeType || 'audio/wav', model: data.model_used || params.model };
  }

  async function _callDirect(params, timeoutMs) {
    if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
      throw (typeof createOfflineError === 'function' ? createOfflineError() : new Error('لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.'));
    }
    var apiKey = getGeminiKey();
    if (!apiKey) throw new Error('لا يوجد مفتاح Gemini');
    var payload = params.turns
      ? buildMultiRequest(params.turns, params.voice, params.voice2, params.stylePrompt)
      : buildSingleRequest(params.text, params.voice, params.stylePrompt);

    var candidates = [params.model, params.model === STUDIO_MODEL ? DEFAULT_MODEL : STUDIO_MODEL];
    var lastErr = 'تعذّر توليد الصوت من Gemini';

    for (var i = 0; i < candidates.length; i++) {
      var m = candidates[i];
      var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var tm = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs || 35000) : null;
      try {
        var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent', {
          method: 'POST',
          signal: ctl ? ctl.signal : undefined,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(payload)
        });
        if (tm) clearTimeout(tm);
        var j = await r.json().catch(function () { return {}; });
        if (r.ok) {
          var parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
          var audioPart = parts.find(function (p) { return p && p.inlineData && p.inlineData.data; });
          if (audioPart) {
            return {
              audioBase64: audioPart.inlineData.data,
              mimeType: audioPart.inlineData.mimeType || 'audio/wav',
              model: m
            };
          }
          throw new Error('لم تُرجع Gemini بيانات صوتية');
        }
        lastErr = (j.error && j.error.message) || ('HTTP ' + r.status);
        var isModelErr = r.status === 404 || (r.status === 400 && /model|not found|retired|deprecat/i.test(lastErr));
        if (!isModelErr && r.status < 500) break;
      } catch (e) {
        if (tm) clearTimeout(tm);
        lastErr = (e && e.name === 'AbortError') ? 'انتهت مهلة توليد الصوت' : (e.message || lastErr);
        if (i === candidates.length - 1) throw new Error(lastErr);
      }
    }
    throw new Error(lastErr);
  }

  async function synthesizeToBlob(text, opt) {
    opt = opt || {};
    var cfg = getConfig();
    var model = validModel(opt.model || cfg.model, DEFAULT_MODEL);
    var voice = validVoice(opt.voice || cfg.voice, DEFAULT_VOICE);
    var voice2 = validVoice(opt.voice2 || cfg.voice2, DEFAULT_VOICE2);
    var styleKey = (opt.styleKey && GEMINI_TTS_STYLES[opt.styleKey]) ? opt.styleKey : cfg.styleKey;
    var stylePrompt = opt.stylePrompt != null ? String(opt.stylePrompt) : GEMINI_TTS_STYLES[styleKey].prompt;
    var turns = opt.multiSpeaker ? parseDialogueTurns(text, opt.maxLen || 4800) : null;
    var cleanText = turns ? '' : cleanForSpeech(text, opt.maxLen || 2200);
    if (!turns && !cleanText) throw new Error('النص فارغ');

    var cacheId = 'jmt_tts_' + _hash(model + '|' + voice + '|' + (turns ? voice2 : '') + '|' + styleKey + '|' + (turns ? JSON.stringify(turns) : cleanText));
    if (!opt.noCache) {
      var cached = await _cacheGet(cacheId);
      if (cached && cached.size > 44) return { blob: cached, cached: true, model: model, multiSpeaker: !!turns };
    }

    var params = { model: model, voice: turns ? voice2 : voice, voice2: voice, stylePrompt: stylePrompt, text: cleanText, turns: turns };
    var out = null;
    var gwErr = null;
    if (isGatewayReady()) {
      try { out = await _callGateway(params); }
      catch (e) { gwErr = e; }
    }
    if (!out) {
      if (getGeminiKey()) out = await _callDirect(params, opt.timeoutMs || (turns ? 60000 : 35000));
      else throw (gwErr || new Error('لا يوجد مفتاح Gemini أو بوابة سحابية مفعّلة'));
    }

    var blob = audioDataToBlob(out.audioBase64, out.mimeType);
    if (!opt.noCache) await _cacheSet(cacheId, blob);
    return { blob: blob, cached: false, model: out.model, multiSpeaker: !!turns };
  }

  /* --- تقسيم النص الحرفي الكامل إلى أجزاء متوازنة بدون حذف أي كلمة --- */
  function splitTextIntoChunks(text, maxChars) {
    var lim = Math.max(300, maxChars || 1600);
    var cleaned = String(text || '')
      .replace(/```[\s\S]*?```/g, function (m) { return ' ' + m.replace(/```[a-zA-Z]*\n?/g, '') + ' '; })
      .replace(/`([^`]*)`/g, '$1')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[#*_~>]+/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\r/g, '')
      .trim();
    if (!cleaned) return [];

    var paras = cleaned.split(/\n{2,}/).map(function (p) { return p.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    var chunks = [];
    var cur = '';

    function pushCur() {
      if (cur && cur.trim()) chunks.push(cur.trim());
      cur = '';
    }

    function splitLongUnit(unit) {
      var sents = unit.match(/[^.!?؟۔]+[.!?؟۔]?\s*/g) || [unit];
      for (var s = 0; s < sents.length; s++) {
        var st = sents[s].trim();
        if (!st) continue;
        if (st.length <= lim) {
          if (cur && cur.length + 1 + st.length > lim) pushCur();
          cur = cur ? (cur + ' ' + st) : st;
        } else {
          /* تقسيم الجملة الطويلة جداً على حدود الكلمات فقط */
          var words = st.split(/\s+/);
          for (var w = 0; w < words.length; w++) {
            var wd = words[w];
            if (cur && cur.length + 1 + wd.length > lim) pushCur();
            cur = cur ? (cur + ' ' + wd) : wd;
          }
        }
      }
    }

    for (var i = 0; i < paras.length; i++) {
      var pr = paras[i];
      if (pr.length <= lim) {
        if (cur && cur.length + 1 + pr.length > lim) pushCur();
        cur = cur ? (cur + ' ' + pr) : pr;
      } else {
        splitLongUnit(pr);
      }
    }
    pushCur();
    return chunks;
  }

  /* --- استخراج بيانات PCM الخام من WAV (مع تخطي أي ترويسات إضافية) ودمج الأجزاء --- */
  function extractPcmFromWavOrRaw(bytes, mimeType) {
    if (!bytes || !bytes.length) {
      return { pcm: new Uint8Array(0), sampleRate: 24000, channels: 1, bitsPerSample: 16 };
    }
    if (!hasWavHeader(bytes)) {
      return { pcm: bytes, sampleRate: parseSampleRate(mimeType), channels: 1, bitsPerSample: 16 };
    }
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var sr = 24000, ch = 1, bps = 16;
    var off = 12;
    var dataOff = -1, dataLen = 0;
    while (off + 8 <= bytes.length) {
      var cid = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      var csize = dv.getUint32(off + 4, true);
      if (cid === 'fmt ' && off + 8 + 16 <= bytes.length) {
        ch = dv.getUint16(off + 10, true) || 1;
        sr = dv.getUint32(off + 12, true) || 24000;
        bps = dv.getUint16(off + 22, true) || 16;
      } else if (cid === 'data') {
        dataOff = off + 8;
        dataLen = Math.min(csize, bytes.length - dataOff);
        break;
      }
      off += 8 + csize + (csize % 2);
    }
    if (dataOff < 0) {
      dataOff = 44;
      dataLen = Math.max(0, bytes.length - 44);
    }
    return {
      pcm: bytes.subarray(dataOff, dataOff + dataLen),
      sampleRate: sr,
      channels: ch,
      bitsPerSample: bps
    };
  }

  function concatAudioBuffersToWav(byteArrays, mimeType) {
    var parts = [];
    var totalLen = 0;
    var sr = 24000, ch = 1;
    for (var i = 0; i < (byteArrays || []).length; i++) {
      var ext = extractPcmFromWavOrRaw(byteArrays[i], mimeType || 'audio/wav');
      if (i === 0) { sr = ext.sampleRate || 24000; ch = ext.channels || 1; }
      parts.push(ext.pcm);
      totalLen += ext.pcm.length;
    }
    var merged = new Uint8Array(totalLen);
    var pos = 0;
    for (var j = 0; j < parts.length; j++) {
      merged.set(parts[j], pos);
      pos += parts[j].length;
    }
    return buildWavBytes(merged, sr, ch);
  }

  async function concatAudioChunksToWavBlob(blobs) {
    var arrays = [];
    for (var i = 0; i < (blobs || []).length; i++) {
      var buf = await blobs[i].arrayBuffer();
      arrays.push(new Uint8Array(buf));
    }
    var wav = concatAudioBuffersToWav(arrays, 'audio/wav');
    return new Blob([wav], { type: 'audio/wav' });
  }

  /* --- حفظ واستعادة موضع الاستماع بدقة (الجزء + الثانية) لكل محاضرة --- */
  function _readProgressMap() {
    try {
      var m = JSON.parse(_lsGet(PROGRESS_KEY) || '{}');
      return (m && typeof m === 'object') ? m : {};
    } catch (e) { return {}; }
  }
  function _writeProgressMap(m) {
    _lsSet(PROGRESS_KEY, JSON.stringify(m || {}));
  }
  function saveProgress(lecId, mode, st) {
    if (!lecId) return;
    var m = _readProgressMap();
    var k = String(lecId) + '|' + String(mode || 'verbatim');
    m[k] = {
      lecId: String(lecId),
      mode: String(mode || 'verbatim'),
      chunkIndex: Math.max(0, parseInt(st.chunkIndex, 10) || 0),
      chunkCount: Math.max(1, parseInt(st.chunkCount, 10) || 1),
      timeSec: Math.max(0, Number(st.timeSec) || 0),
      durationSec: Math.max(0, Number(st.durationSec) || 0),
      pct: Math.max(0, Math.min(100, Math.round(Number(st.pct) || 0))),
      updatedAt: Date.now()
    };
    _writeProgressMap(m);
  }
  function getProgress(lecId, mode) {
    if (!lecId) return null;
    var m = _readProgressMap();
    return m[String(lecId) + '|' + String(mode || 'verbatim')] || null;
  }
  function clearProgress(lecId, mode) {
    if (!lecId) return;
    var m = _readProgressMap();
    if (mode) {
      delete m[String(lecId) + '|' + String(mode)];
    } else {
      Object.keys(m).forEach(function (k) {
        if (k.indexOf(String(lecId) + '|') === 0) delete m[k];
      });
    }
    _writeProgressMap(m);
  }
  function getBestProgressForLecture(lecId) {
    var m = _readProgressMap();
    var best = null;
    Object.keys(m).forEach(function (k) {
      if (k.indexOf(String(lecId) + '|') === 0) {
        var it = m[k];
        if (it && (!best || (it.updatedAt || 0) > (best.updatedAt || 0))) best = it;
      }
    });
    return best;
  }

  /* --- توليد ودمج جميع أجزاء المحاضرة في ملف WAV واحد كامل أوفلاين --- */
  async function synthesizeAllToWavBlob(chunks, opt, onProg) {
    opt = opt || {};
    var list = Array.isArray(chunks) ? chunks.filter(Boolean) : [];
    if (!list.length) throw new Error('لا يوجد نص لتوليد الصوت');
    var blobs = [];
    for (var i = 0; i < list.length; i++) {
      if (opt.shouldCancel && opt.shouldCancel()) throw new Error('تم الإلغاء');
      if (onProg) onProg(Math.round((i / list.length) * 90), 'تجهيز الصوت — الجزء ' + (i + 1) + ' من ' + list.length + '…', i + 1, list.length);
      var chunkOpt = Object.assign({}, opt, { maxLen: Math.max(2200, list[i].length + 20) });
      var res = await synthesizeToBlob(list[i], chunkOpt);
      blobs.push(res.blob);
    }
    if (onProg) onProg(95, 'دمج جميع الأجزاء في ملف WAV واحد…', list.length, list.length);
    var merged = await concatAudioChunksToWavBlob(blobs);
    if (onProg) onProg(100, 'اكتمل تجهيز الملف الصوتي الكامل!', list.length, list.length);
    return merged;
  }

  function stop() {
    _playToken++;
    _paused = false;
    if (_audio) {
      try { _audio.pause(); _audio.src = ''; } catch (e) {}
      _audio = null;
    }
    if (_objUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(_objUrl); } catch (e) {}
      _objUrl = null;
    }
  }

  /* إيقاف مؤقت يحفظ الملف والموضع الدقيق للمتابعة من نفس اللحظة */
  function pause() {
    if (_audio && !_audio.paused) {
      try { _audio.pause(); } catch (e) {}
      _paused = true;
      return { paused: true, currentTime: Number(_audio.currentTime) || 0, duration: Number(_audio.duration) || 0 };
    }
    return { paused: _paused, currentTime: _audio ? (Number(_audio.currentTime) || 0) : 0, duration: _audio ? (Number(_audio.duration) || 0) : 0 };
  }

  function resume() {
    if (_audio && _paused) {
      _paused = false;
      try {
        var p = _audio.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
        return true;
      } catch (e) { return false; }
    }
    return false;
  }

  function skipBy(deltaSec) {
    if (!_audio) return null;
    var dur = Number(_audio.duration) || 0;
    var next = Math.max(0, (Number(_audio.currentTime) || 0) + (Number(deltaSec) || 0));
    if (dur > 0) next = Math.min(dur - 0.1, next);
    try { _audio.currentTime = Math.max(0, next); } catch (e) {}
    return Number(_audio.currentTime) || 0;
  }

  function getPlaybackState() {
    return {
      hasAudio: !!_audio,
      paused: !!_paused,
      playing: !!(_audio && !_audio.paused && !_paused),
      currentTime: _audio ? (Number(_audio.currentTime) || 0) : 0,
      duration: _audio ? (Number(_audio.duration) || 0) : 0
    };
  }

  function setPlaybackRate(rate) {
    var r = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
    if (_audio) {
      try { _audio.playbackRate = r; } catch (e) {}
    }
  }

  function _playBlob(blob, rate, tk, onDone, opts) {
    opts = opts || {};
    if (tk !== _playToken) return;
    if (typeof Audio === 'undefined' || typeof URL === 'undefined') {
      if (onDone) onDone(false);
      return;
    }
    try {
      if (_audio) {
        try { _audio.pause(); _audio.src = ''; } catch (e) {}
        _audio = null;
      }
      if (_objUrl && URL.revokeObjectURL) URL.revokeObjectURL(_objUrl);
      _objUrl = URL.createObjectURL(blob);
      var a = new Audio(_objUrl);
      _audio = a;
      _paused = false;
      a.playbackRate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
      var startAt = Number(opts.startAt) || 0;
      if (startAt > 0.2) {
        a.addEventListener('loadedmetadata', function () {
          if (tk !== _playToken) return;
          try {
            if (!isNaN(a.duration) && startAt < a.duration - 0.3) a.currentTime = startAt;
          } catch (e) {}
        }, { once: true });
      }
      if (typeof opts.onTimeUpdate === 'function') {
        a.addEventListener('timeupdate', function () {
          if (tk === _playToken) opts.onTimeUpdate(Number(a.currentTime) || 0, Number(a.duration) || 0);
        });
      }
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        if (tk === _playToken) {
          _audio = null;
          _paused = false;
          if (_objUrl && URL.revokeObjectURL) {
            try { URL.revokeObjectURL(_objUrl); } catch (e) {}
            _objUrl = null;
          }
          if (onDone) onDone(ok);
        }
      }
      a.onended = function () { finish(true); };
      a.onerror = function () { finish(false); };
      var p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { finish(false); });
      }
    } catch (e) {
      if (onDone) onDone(false);
    }
  }

  function playBlobAtTime(blob, opt, onDone) {
    opt = opt || {};
    stop();
    var tk = _playToken;
    _playBlob(blob, opt.rate || 1.0, tk, onDone, opt);
    return tk;
  }

  function speak(text, opt, onDone, onFallback) {
    opt = opt || {};
    stop();
    var tk = _playToken;
    if (!isActive() && !opt.force) {
      if (onFallback) onFallback('not-configured');
      return false;
    }
    synthesizeToBlob(text, opt).then(function (res) {
      if (tk !== _playToken) return;
      _playBlob(res.blob, opt.rate || 1.0, tk, function (ok) {
        if (ok) { if (onDone) onDone(); }
        else if (onFallback) onFallback('play-error');
        else if (onDone) onDone();
      }, opt);
    }).catch(function (err) {
      if (tk !== _playToken) return;
      if (onFallback) onFallback((err && err.message) || 'network-error');
      else if (onDone) onDone();
    });
    return true;
  }

  return {
    DEFAULT_MODEL: DEFAULT_MODEL,
    STUDIO_MODEL: STUDIO_MODEL,
    getConfig: getConfig,
    getGeminiKey: getGeminiKey,
    isGatewayReady: isGatewayReady,
    isActive: isActive,
    statusInfo: statusInfo,
    validVoice: validVoice,
    validModel: validModel,
    cleanForSpeech: cleanForSpeech,
    splitTextIntoChunks: splitTextIntoChunks,
    parseDialogueTurns: parseDialogueTurns,
    buildSingleRequest: buildSingleRequest,
    buildMultiRequest: buildMultiRequest,
    parseSampleRate: parseSampleRate,
    base64ToUint8: base64ToUint8,
    hasWavHeader: hasWavHeader,
    buildWavBytes: buildWavBytes,
    extractPcmFromWavOrRaw: extractPcmFromWavOrRaw,
    concatAudioBuffersToWav: concatAudioBuffersToWav,
    concatAudioChunksToWavBlob: concatAudioChunksToWavBlob,
    audioDataToBlob: audioDataToBlob,
    saveProgress: saveProgress,
    getProgress: getProgress,
    clearProgress: clearProgress,
    getBestProgressForLecture: getBestProgressForLecture,
    cacheCount: cacheCount,
    clearCache: clearCache,
    synthesizeToBlob: synthesizeToBlob,
    synthesizeAllToWavBlob: synthesizeAllToWavBlob,
    playBlobAtTime: playBlobAtTime,
    setPlaybackRate: setPlaybackRate,
    pause: pause,
    resume: resume,
    skipBy: skipBy,
    getPlaybackState: getPlaybackState,
    speak: speak,
    stop: stop
  };
})();

if (typeof window !== 'undefined') {
  window.GeminiTTS = GeminiTTS;
  window.GEMINI_VOICES = GEMINI_VOICES;
  window.GEMINI_TTS_MODELS = GEMINI_TTS_MODELS;
  window.GEMINI_TTS_STYLES = GEMINI_TTS_STYLES;
}
