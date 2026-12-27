/* ============================================================================
   محرك الذكاء الاصطناعي المرن (Groq + Cerebras + Gemini + OpenRouter) — V10 Batch 4
   - RequestScheduler لمنع 429 (أولويات 1..3 + idempotencyKey + ميزانية يومية/دقيقية)
   - PromptBudgeter الواعي باللغة والمزوّد (هامش أمان 20% + ضغط RAG وملخّص الدورات <= 150 توكن)
   - Safe JSON Mode + extractBalancedJson مع تراجع آمن مرة واحدة عند خطأ HTTP 400
   - حراسة موحّدة لانقطاع الإنترنت ومنع رسائل Failed to fetch الخام
   - متوافق مع المتصفح (<script>) وNode.js (module.exports)
   ============================================================================ */
var OFFLINE_MESSAGE = 'لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.';

function _safeLsGet(k, fb) {
  try {
    if (typeof lsGet === 'function') return lsGet(k, fb);
    if (typeof localStorage !== 'undefined') {
      var v = localStorage.getItem(k);
      return v == null ? fb : JSON.parse(v);
    }
  } catch (e) {}
  return fb;
}
function _safeLsSet(k, v) {
  try {
    if (typeof lsSet === 'function') { lsSet(k, v); return; }
    if (typeof localStorage !== 'undefined') localStorage.setItem(k, JSON.stringify(v));
  } catch (e) {}
}
function _safeLsRaw(k) {
  try { return (typeof localStorage !== 'undefined') ? (localStorage.getItem(k) || '') : ''; } catch (e) { return ''; }
}

function isNetworkOnline() {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  } catch (e) {}
  return true;
}

function createOfflineError() {
  var err = new Error(OFFLINE_MESSAGE);
  err.code = 'OFFLINE';
  err.status = 0;
  err.isOffline = true;
  err.isNetwork = true;
  return err;
}

function normalizeNetworkError(err) {
  if (err && err.isOffline) return err;
  if (!isNetworkOnline()) return createOfflineError();
  var msg = String((err && err.message) || err || '');
  if (/failed to fetch|networkerror|load failed|err_internet_disconnected|network request failed/i.test(msg)) {
    return createOfflineError();
  }
  return err;
}

/* ---------- PromptBudgeter: تقدير التوكنز الواعي باللغة والمزوّد ---------- */
var PromptBudgeter = (function () {
  var SAFETY_MARGIN = 0.20;
  var DEFAULT_LIMITS = {
    gemini: 32768,
    groq: 8192,
    cerebras: 8192,
    openrouter: 8192
  };

  function estimateTokens(text, provider) {
    var s = String(text || '');
    if (!s) return 0;
    var p = String(provider || 'groq').toLowerCase();
    var ar = 0, lat = 0, sym = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0x0750 && c <= 0x077F) || (c >= 0xFB50 && c <= 0xFEFF)) {
        ar++;
      } else if ((c >= 0x0041 && c <= 0x005A) || (c >= 0x0061 && c <= 0x007A) || (c >= 0x00C0 && c <= 0x00FF)) {
        lat++;
      } else if (c > 32) {
        sym++;
      }
    }
    var arFactor = (p === 'gemini') ? 0.75 : 1.65;
    return Math.ceil(ar * arFactor + lat * 0.28 + sym * 0.5);
  }

  function truncateToTokens(text, maxTokens, provider) {
    var s = String(text || '');
    if (!s || maxTokens <= 0) return '';
    if (estimateTokens(s, provider) <= maxTokens) return s;
    var lo = 0, hi = s.length, best = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (estimateTokens(s.slice(0, mid), provider) <= maxTokens) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return s.slice(0, best).trim();
  }

  function budgetContext(opts) {
    opts = opts || {};
    var provider = String(opts.provider || 'groq').toLowerCase();
    var limit = Number(opts.modelLimit) || DEFAULT_LIMITS[provider] || 8192;
    var safeCap = Math.floor(limit * (1 - SAFETY_MARGIN));
    var outReserve = Math.min(Number(opts.maxOutputTokens) || 1200, Math.floor(safeCap * 0.5));
    var inputBudget = Math.max(256, safeCap - outReserve);

    var sysTokens = estimateTokens(opts.systemText || '', provider);
    var userTokens = estimateTokens(opts.userText || '', provider);
    var pastRaw = String(opts.pastExamsSummary || '');
    var pastTrimmed = pastRaw ? truncateToTokens(pastRaw, Math.min(150, Math.max(0, inputBudget - sysTokens - userTokens)), provider) : '';
    var pastTokens = estimateTokens(pastTrimmed, provider);

    var ragBudget = Math.max(0, inputBudget - sysTokens - userTokens - pastTokens);
    var ragTrimmed = opts.ragContext ? truncateToTokens(opts.ragContext, ragBudget, provider) : '';
    var ragTokens = estimateTokens(ragTrimmed, provider);

    return {
      provider: provider,
      modelLimit: limit,
      safeCap: safeCap,
      safetyMargin: SAFETY_MARGIN,
      inputBudget: inputBudget,
      outputReserve: outReserve,
      pastExamsSummary: pastTrimmed,
      pastExamsTokens: pastTokens,
      ragContext: ragTrimmed,
      ragTokens: ragTokens,
      totalEstimated: sysTokens + userTokens + pastTokens + ragTokens + outReserve
    };
  }

  return {
    SAFETY_MARGIN: SAFETY_MARGIN,
    DEFAULT_LIMITS: DEFAULT_LIMITS,
    estimateTokens: estimateTokens,
    truncateToTokens: truncateToTokens,
    budgetContext: budgetContext
  };
})();

/* ---------- RequestScheduler: منع 429 + أولويات + idempotencyKey ---------- */
function createRequestScheduler(opts) {
  opts = opts || {};
  var PRIORITY_MAP = {
    user_interactive: 1,
    homework_grading: 2,
    background_analysis: 3
  };
  var dailyLimit = Number(opts.dailyLimit) || 400;
  var minuteLimit = Number(opts.minuteLimit) || 24;
  var minGapMs = Number(opts.minGapMs) || 0;
  var nowFn = (typeof opts.nowMsFn === 'function') ? opts.nowMsFn : Date.now;
  var queue = [];
  var active = false;
  var inflightByKey = {};
  var minuteHits = [];
  var dayKey = '';
  var dayCount = 0;

  function _checkDay() {
    var dk = new Date(nowFn()).toISOString().slice(0, 10);
    if (dk !== dayKey) { dayKey = dk; dayCount = 0; }
  }

  function _pruneMinute() {
    var cut = nowFn() - 60000;
    while (minuteHits.length && minuteHits[0] < cut) minuteHits.shift();
  }

  function enqueue(fn, cfg) {
    cfg = cfg || {};
    var key = cfg.idempotencyKey ? String(cfg.idempotencyKey) : '';
    if (key && inflightByKey[key]) return inflightByKey[key];

    var prioName = cfg.priority || (cfg.background ? 'background_analysis' : 'user_interactive');
    var prio = PRIORITY_MAP[prioName] || (typeof prioName === 'number' ? prioName : 1);

    var p = new Promise(function (resolve, reject) {
      queue.push({
        fn: fn,
        priority: prio,
        priorityName: prioName,
        key: key,
        enqueuedAt: nowFn(),
        resolve: resolve,
        reject: reject
      });
      queue.sort(function (a, b) {
        return (a.priority - b.priority) || (a.enqueuedAt - b.enqueuedAt);
      });
      _drain();
    });

    if (key) {
      inflightByKey[key] = p;
      var clearKey = function () { if (inflightByKey[key] === p) delete inflightByKey[key]; };
      p.then(clearKey, clearKey);
    }
    return p;
  }

  function _drain() {
    if (active || !queue.length) return;
    _checkDay();
    _pruneMinute();
    var job = queue.shift();
    if (dayCount >= dailyLimit) {
      var dErr = new Error('تم الوصول إلى الحد اليومي المؤقت لطلبات الذكاء لحماية مفتاحك.');
      dErr.status = 429;
      job.reject(dErr);
      _drain();
      return;
    }
    if (minuteHits.length >= minuteLimit) {
      queue.unshift(job);
      var waitMs = Math.max(100, (minuteHits[0] + 60000) - nowFn());
      setTimeout(_drain, Math.min(waitMs, 5000));
      return;
    }
    active = true;
    dayCount++;
    minuteHits.push(nowFn());

    var run = function () {
      Promise.resolve().then(job.fn).then(
        function (val) { active = false; job.resolve(val); _drain(); },
        function (err) { active = false; job.reject(err); _drain(); }
      );
    };
    if (minGapMs > 0) setTimeout(run, minGapMs);
    else run();
  }

  function stats() {
    _checkDay();
    _pruneMinute();
    return {
      queued: queue.length,
      active: active,
      dayCount: dayCount,
      dailyLimit: dailyLimit,
      minuteCount: minuteHits.length,
      minuteLimit: minuteLimit,
      inflightKeys: Object.keys(inflightByKey).length
    };
  }

  return {
    PRIORITY_MAP: PRIORITY_MAP,
    enqueue: enqueue,
    stats: stats
  };
}

var RequestScheduler = createRequestScheduler({ dailyLimit: 500, minuteLimit: 30, minGapMs: 0 });

/* ---------- مستخرج JSON متوازن الأقواس (لا ينهار على نص معطوب) ---------- */
function extractBalancedJson(raw) {
  if (raw == null) return null;
  var s = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch (e0) {}

  var i = 0;
  while (i < s.length) {
    var ch = s[i];
    if (ch !== '{' && ch !== '[') { i++; continue; }
    var open = ch;
    var close = ch === '{' ? '}' : ']';
    var depth = 0, inStr = false, escCh = false;
    for (var j = i; j < s.length; j++) {
      var c = s[j];
      if (inStr) {
        if (escCh) escCh = false;
        else if (c === '\\') escCh = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; continue; }
      if (c === open) depth++;
      else if (c === close) {
        depth--;
        if (depth === 0) {
          var cand = s.slice(i, j + 1).replace(/,\s*([}\]])/g, '$1');
          try { return JSON.parse(cand); } catch (e1) { break; }
        }
      }
    }
    i++;
  }
  return null;
}

/* ---------- إعداد المزوّدين ---------- */
var LLM_NAMES = { groq: 'Groq', cerebras: 'Cerebras', gemini: 'Gemini', openrouter: 'OpenRouter' };
var LLM_HINTS = {
  cerebras: 'مجاني: cloud.cerebras.ai',
  gemini: 'مجاني: aistudio.google.com/apikey',
  openrouter: 'مجاني (نماذج :free): openrouter.ai/keys'
};

var LLM_PROVIDERS = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    key: function () { return (_safeLsRaw('GROQ_API_KEY') || (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.GROQ_API_KEY) || '').trim(); },
    models: function () {
      var u = _safeLsRaw('GROQ_MODEL') || (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.GROQ_MODEL) || '';
      return [u, 'openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'].filter(function (m, i, a) {
        return m && a.indexOf(m) === i;
      });
    }
  },
  cerebras: {
    url: 'https://api.cerebras.ai/v1/chat/completions',
    key: function () { return _safeLsRaw('JMT_K_cerebras').trim(); },
    models: function () { return [_safeLsRaw('JMT_M_cerebras') || 'qwen-3.8-27b', 'gpt-oss-120b'].filter(function (m, i, a) { return m && a.indexOf(m) === i; }); }
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    key: function () { return _safeLsRaw('JMT_K_gemini').trim(); },
    models: function () { var u = _safeLsRaw('JMT_M_gemini'); if (/gemini-2\.0-|gemini-3\.5-flash-lite|gemini-1\.5-/i.test(u)) u = ''; return [u, 'gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'].filter(function (m, i, a) { return m && a.indexOf(m) === i; }); }
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    key: function () { return _safeLsRaw('JMT_K_openrouter').trim(); },
    models: function () { return [_safeLsRaw('JMT_M_openrouter') || 'meta-llama/llama-3.3-70b-instruct:free']; }
  }
};

var LLM_CD = _safeLsGet('JMT_CD', {});
var LLM_US = _safeLsGet('JMT_US', { d: '', n: {}, t: {} });
var LLM_NOEX = {};
var LLM_NOJSONFMT = {};
var _llmLastTs = 0;

function _llmSaveState() {
  _safeLsSet('JMT_CD', LLM_CD);
  _safeLsSet('JMT_US', LLM_US);
}
function _llmDay() { return new Date().toISOString().slice(0, 10); }
function _llmSleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function _llmHash(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
function _llmTrackUsage(id, u) {
  if (LLM_US.d !== _llmDay()) LLM_US = { d: _llmDay(), n: {}, t: {} };
  LLM_US.n[id] = (LLM_US.n[id] || 0) + 1;
  LLM_US.t[id] = (LLM_US.t[id] || 0) + ((u && u.total_tokens) || 0);
  _llmSaveState();
}
function _llmChain() {
  var c = [];
  ['groq', 'cerebras', 'gemini', 'openrouter'].forEach(function (p) {
    if (LLM_PROVIDERS[p].key()) {
      LLM_PROVIDERS[p].models().forEach(function (m) { c.push({ p: p, m: m }); });
    }
  });
  return c;
}
function _llmExtras(s) {
  if (LLM_NOEX[s.p + '|' + s.m] || s.p !== 'groq') return null;
  if (/qwen/i.test(s.m)) return { reasoning_effort: 'none' };
  if (/gpt-oss/i.test(s.m)) return { reasoning_effort: 'low' };
  return null;
}
function _llmWaitSec(m) {
  var r = /try again in\s*(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i.exec(m || '');
  return r ? ((+r[1] || 0) * 3600 + (+r[2] || 0) * 60 + (+r[3] || 0)) : 0;
}

function _ensureJsonWord(msgs) {
  var hasWord = msgs.some(function (m) { return /json/i.test(String(m && m.content || '')); });
  if (hasWord) return msgs;
  var copy = msgs.map(function (m) { return Object.assign({}, m); });
  if (copy.length && copy[0].role === 'system') copy[0].content = String(copy[0].content || '') + '\nأعد الإجابة بصيغة JSON صالحة فقط.';
  else copy.unshift({ role: 'system', content: 'أعد الإجابة بصيغة JSON صالحة فقط.' });
  return copy;
}

async function _llmCallOne(s, msgs, temp, maxTok, callOpt) {
  callOpt = callOpt || {};
  if (!isNetworkOnline()) throw createOfflineError();

  var useMsgs = callOpt.jsonMode ? _ensureJsonWord(msgs) : msgs;
  var body = {
    model: s.m,
    messages: useMsgs,
    temperature: temp == null ? 0.3 : temp,
    max_tokens: maxTok
  };
  var id = s.p + '|' + s.m;
  var sentJsonFmt = false;
  if (callOpt.jsonMode && !callOpt.skipJsonFormat && !LLM_NOJSONFMT[id]) {
    body.response_format = { type: 'json_object' };
    sentJsonFmt = true;
  }
  var ex = _llmExtras(s);
  if (ex) Object.assign(body, ex);

  var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  var tm = ctl ? setTimeout(function () { ctl.abort(); }, 35000) : null;
  var r;
  try {
    r = await fetch(LLM_PROVIDERS[s.p].url, {
      method: 'POST',
      signal: ctl ? ctl.signal : undefined,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + LLM_PROVIDERS[s.p].key()
      },
      body: JSON.stringify(body)
    });
  } catch (fe) {
    if (tm) clearTimeout(tm);
    if (fe && fe.name === 'AbortError') {
      var te = new Error('انتهت مهلة الاتصال (35ث)');
      te.status = 504;
      throw te;
    }
    throw normalizeNetworkError(fe);
  }
  if (tm) clearTimeout(tm);

  var j = {};
  try { j = await r.json(); } catch (e) {}
  if (!r.ok) {
    var er = j.error || (j[0] && j[0].error) || {};
    var err = new Error(er.message || ('HTTP ' + r.status));
    err.status = r.status;
    err.ra = parseFloat(r.headers.get('retry-after')) || 0;
    err.ex = !!ex;
    err.sentJsonFmt = sentJsonFmt;
    throw err;
  }
  var ch0 = j.choices && j.choices[0];
  var m = ch0 && ch0.message;
  var tx = m && m.content;
  if (!tx) {
    var e2 = new Error('استجابة فارغة من الخادم');
    e2.status = 502;
    throw e2;
  }
  _llmTrackUsage(id, j.usage);
  if (typeof window !== 'undefined') window._llmLastFinish = (ch0 && ch0.finish_reason) || '';
  return tx.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function _llmRun(msgs, temp, maxTok, opt) {
  opt = opt || {};
  var ck = opt.cache ? ('JMT_C_' + (typeof currentUserKey === 'function' ? currentUserKey() : 'local') + '_' + _llmHash(JSON.stringify(msgs) + temp)) : null;
  if (ck) {
    var cached = _safeLsGet(ck, null);
    if (cached && cached.t) return cached.t;
  }
  if (!isNetworkOnline()) throw createOfflineError();

  var useGw = false;
  try { useGw = _safeLsRaw('JMT_USE_GATEWAY') === '1'; } catch (e) {}
  var mxBase = opt.jsonMode ? Math.max(maxTok || 2000, 1800) : (maxTok || 1500);
  var mx = Math.min(Math.max(mxBase, 64), 4096);
  var sendMsgs = opt.jsonMode ? _ensureJsonWord(msgs) : msgs;

  if (useGw && typeof sb !== 'undefined' && sb && typeof STATE !== 'undefined' && STATE && STATE.user && !STATE.user.localOnly) {
    try {
      var gwRes = await sb.functions.invoke('ai-gateway', {
        body: { task: opt.task || 'chat', messages: sendMsgs, temperature: temp == null ? 0.3 : temp, max_tokens: mx }
      });
      if (!gwRes.error && gwRes.data && gwRes.data.content) {
        if (typeof window !== 'undefined') {
          window.JMT_LAST = { p: 'gateway', m: gwRes.data.model_used || 'ai-gateway', ms: 0, finishReason: gwRes.data.finish_reason || '' };
        }
        return String(gwRes.data.content).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      }
    } catch (ge) {
      if (!isNetworkOnline()) throw createOfflineError();
    }
  }

  var ch = _llmChain();
  if (!ch.length) throw new Error('الخدمة الذكية غير مفعّلة. أضف مفتاح مزوّد الذكاء أو فعّل بوابة السيرفر من الإعدادات.');

  var errs = [], t0 = Date.now(), soon = 0;

  for (var i = 0; i < ch.length; i++) {
    var s = ch[i], id = s.p + '|' + s.m;
    if ((LLM_CD[id] || 0) > Date.now()) {
      var rem = LLM_CD[id] - Date.now();
      soon = soon ? Math.min(soon, rem) : rem;
      continue;
    }
    var retriedNoJsonFmt = false;
    for (var tr = 0; tr < 3; tr++) {
      var gap = _llmLastTs + 450 - Date.now();
      if (gap > 0) await _llmSleep(gap);
      _llmLastTs = Date.now();
      try {
        if (typeof window !== 'undefined') window._llmLastFinish = '';
        var out = await _llmCallOne(s, sendMsgs, temp, mx, { jsonMode: !!opt.jsonMode, skipJsonFormat: retriedNoJsonFmt });
        var fin = (typeof window !== 'undefined' && window._llmLastFinish) || '';
        if (opt.autoContinue && fin === 'length' && out.length > 40) {
          try {
            var contMsgs = sendMsgs.concat([
              { role: 'assistant', content: out },
              { role: 'user', content: 'أكمل مباشرة من آخر حرف توقفت عنده دون إعادة أي جزء سابق أو مقدمات.' }
            ]);
            var tail = await _llmCallOne(s, contMsgs, temp, Math.min(mx, 2048), {});
            if (tail) { out = out + (/\s$/.test(out) ? '' : '\n') + tail; fin = (typeof window !== 'undefined' && window._llmLastFinish) || fin; }
          } catch (ce) {}
        }
        if (typeof window !== 'undefined') window.JMT_LAST = { p: s.p, m: s.m, ms: Date.now() - t0, finishReason: fin };
        if (ck) {
          var cs = _safeLsGet('JMT_CK', []);
          cs.push(ck);
          while (cs.length > 40 && typeof localStorage !== 'undefined') localStorage.removeItem(cs.shift());
          _safeLsSet('JMT_CK', cs);
          _safeLsSet(ck, { t: out });
        }
        return out;
      } catch (e) {
        if (e && e.isOffline) throw e;
        var st = e.status || 0, msg = e.message || '';
        /* تراجع تلقائي فوري لمحاولة واحدة بدون response_format عند رفض JSON Mode (HTTP 400) */
        if (st === 400 && e.sentJsonFmt && !retriedNoJsonFmt && /json|response_format|schema|unsupported|invalid/i.test(msg)) {
          LLM_NOJSONFMT[id] = 1;
          retriedNoJsonFmt = true;
          continue;
        }
        if (st === 400 && e.ex && !LLM_NOEX[id]) { LLM_NOEX[id] = 1; continue; }
        if (st === 404 || (st === 400 && /model|not found|decommission/i.test(msg))) {
          LLM_CD[id] = Date.now() + 216e5; _llmSaveState(); errs.push(s.m + ': غير متاح'); break;
        }
        if (st === 401 || st === 403) {
          LLM_CD[id] = Date.now() + 432e5; _llmSaveState(); errs.push(LLM_NAMES[s.p] + ': المفتاح غير صالح'); break;
        }
        if (st === 429 || st === 502 || st === 503) {
          var dy = /per day|daily|TPD|RPD|quota/i.test(msg), w = e.ra || _llmWaitSec(msg) || 18;
          if (!dy && w <= 15 && tr < 2 && Date.now() - t0 < 28000) { await _llmSleep(w * 1000 + 300); continue; }
          LLM_CD[id] = Date.now() + (dy ? 3 * 36e5 : Math.max(w, 30) * 1000);
          _llmSaveState();
          errs.push(s.m + ': ' + (dy ? 'نفدت الحصة اليومية' : 'ضغط مؤقت'));
          break;
        }
        errs.push(msg.slice(0, 60));
        break;
      }
    }
  }
  var mins = soon ? Math.ceil(soon / 6e4) : 0;
  throw new Error('تعذّر الوصول للذكاء الآن (' + errs.slice(0, 3).join('، ') + (mins ? ' — أقرب محاولة بعد ' + mins + ' د' : '') + ').');
}

function callGroqMessages(msgs, temp, maxTokens, opt) {
  opt = opt || {};
  var priority = opt.priority || (opt.background ? 'background_analysis' : 'user_interactive');
  return RequestScheduler.enqueue(function () {
    return _llmRun(msgs, temp, maxTokens, opt);
  }, {
    priority: priority,
    idempotencyKey: opt.idempotencyKey || ''
  });
}

function resetLlmCooldowns() {
  LLM_CD = {};
  _llmSaveState();
}

function clearAllAiLocalStorage() {
  if (typeof localStorage !== 'undefined') {
    ['GROQ_API_KEY', 'GROQ_MODEL', 'JMT_K_cerebras', 'JMT_K_gemini', 'JMT_K_openrouter',
     'JMT_M_cerebras', 'JMT_M_gemini', 'JMT_M_openrouter', 'JMT_CD', 'JMT_US'].forEach(function (k) {
      localStorage.removeItem(k);
    });
    var ck = _safeLsGet('JMT_CK', []);
    ck.forEach(function (k) { localStorage.removeItem(k); });
    localStorage.removeItem('JMT_CK');
  }
  LLM_CD = {};
  LLM_US = { d: _llmDay(), n: {}, t: {} };
}

/* استخراج JSON آمن حتى عند وجود نص مشوّه */
function salvageJsonObjects(raw) {
  var s = String(raw || '').replace(/```json/gi, '').replace(/```/g, '');
  var out = [], d = 0, st = -1, inS = 0, es = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s[i];
    if (inS) {
      if (es) es = 0;
      else if (c === '\\') es = 1;
      else if (c === '"') inS = 0;
      continue;
    }
    if (c === '"') { inS = 1; continue; }
    if (c === '{') { if (!d) st = i; d++; }
    else if (c === '}') {
      d--;
      if (!d && st > -1) {
        try {
          var o = JSON.parse(s.slice(st, i + 1));
          if (o.questions && o.questions.length) out = out.concat(o.questions);
          else out.push(o);
        } catch (e) {}
        st = -1;
      }
    }
  }
  return out;
}

/* --- الذاكرة الأكاديمية وRAG --- */
function buildStudentMemoryPrompt() {
  var u = (typeof STATE !== 'undefined' && STATE.user) || {};
  var d = (typeof getData === 'function') ? getData() : { lectures: [], exams: [], results: [] };
  var upcoming = (d.exams || []).filter(function (e) { return typeof isUpcoming === 'function' ? isUpcoming(e) : true; }).sort(function (a, b) { return (typeof examTs === 'function' ? examTs(a) - examTs(b) : 0); }).slice(0, 3);
  var weak = (d.results || []).filter(function (r) { return r.pct < 65; }).map(function (r) { return r.subject + ' (' + r.pct + '%)'; });
  var lines = [
    'بيانات الطالب: ' + (u.name || 'طالب') + ' | السنة: ' + (u.year || '') + ' | الكلية: ' + (u.fac || '') + ' | التخصص: ' + (u.maj || '') + ' | المعدل المستهدف: ' + (u.goal || 85) + '%.',
    'عدد المحاضرات المخزنة: ' + (d.lectures || []).length + ' | بطاقات المراجعة المستحقة: ' + (typeof dueCards === 'function' ? dueCards().length : 0) + '.'
  ];
  if (upcoming.length) lines.push('الامتحانات القادمة: ' + upcoming.map(function (e) { return e.subject + ' بتاريخ ' + e.date; }).join('، ') + '.');
  if (weak.length) lines.push('مواد تحتاج تقوية: ' + weak.slice(-4).join('، ') + '.');
  return lines.join('\n');
}

function buildRagContext(query, specificLectureId) {
  var d = (typeof getData === 'function') ? getData() : { lectures: [] };
  var chunks = [];
  (d.lectures || []).forEach(function (l) {
    if (specificLectureId && l.id !== specificLectureId) return;
    var raw = (typeof lecText === 'function') ? lecText(l) : '';
    if (!raw.trim()) return;
    var parts = raw.split(/\n{2,}|(?<=[.!؟])\s+/).filter(function (p) { return p.trim().length > 15; });
    if (!parts.length) parts = [raw.trim()];
    for (var i = 0; i < parts.length; i += 3) {
      chunks.push({ lecId: l.id, title: l.title, subject: l.subject, text: parts.slice(i, i + 3).join(' ').slice(0, 750) });
    }
  });
  if (!chunks.length) return { context: '', sources: [] };
  var ragSw = /^(في|من|على|الي|عن|مع|ما|هو|هي|هم|هن|ان|او|ثم|بل|لا|لم|لن|قد|كل|هذا|هذه|ذلك|تلك|التي|الذي|الذين|كان|كانت|يكون|تكون|الي|بين|حتي|عند|قبل|بعد|غير)$/;
  var nrm = (typeof norm === 'function') ? norm : function (x) { return String(x || '').toLowerCase(); };
  var qWords = nrm(query).replace(/[؟?،,.!]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 2 && !ragSw.test(w); });
  chunks.forEach(function (c) {
    var titleNorm = nrm(c.subject + ' ' + c.title);
    var hay = titleNorm + ' ' + nrm(c.text), score = 0;
    qWords.forEach(function (w) {
      if (hay.indexOf(w) > -1) {
        score += 2;
        if (titleNorm.indexOf(w) > -1) score += 3;
      }
    });
    c.score = score;
  });
  if (specificLectureId) {
    var matched = chunks.slice().sort(function (a, b) { return b.score - a.score; }).filter(function (c) { return c.score > 0; }).slice(0, 8);
    var top = matched.length ? matched : chunks.slice(0, 8);
    return {
      context: top.map(function (c, i) { return '[' + (i + 1) + '] (' + c.subject + ' - ' + c.title + '): ' + c.text; }).join('\n\n'),
      sources: [top[0].title]
    };
  }
  chunks.sort(function (a, b) { return b.score - a.score; });
  var picked = chunks.filter(function (c) { return c.score > 0; }).slice(0, 5);
  if (!picked.length) picked = chunks.slice(0, 2);
  var srcMap = {};
  picked.forEach(function (c) { srcMap[c.title] = 1; });
  return {
    context: picked.map(function (c, i) { return '[' + (i + 1) + '] (' + c.subject + ' - ' + c.title + '): ' + c.text; }).join('\n\n'),
    sources: Object.keys(srcMap)
  };
}

var _llmExport = {
  OFFLINE_MESSAGE: OFFLINE_MESSAGE,
  isNetworkOnline: isNetworkOnline,
  createOfflineError: createOfflineError,
  normalizeNetworkError: normalizeNetworkError,
  PromptBudgeter: PromptBudgeter,
  RequestScheduler: RequestScheduler,
  createRequestScheduler: createRequestScheduler,
  extractBalancedJson: extractBalancedJson,
  callGroqMessages: callGroqMessages,
  salvageJsonObjects: salvageJsonObjects
};
(function (root) {
  root.JMT = root.JMT || {};
  root.JMT.LLM = _llmExport;
  if (typeof module !== 'undefined' && module.exports) module.exports = _llmExport;
})(typeof globalThis !== 'undefined' ? globalThis : this);
