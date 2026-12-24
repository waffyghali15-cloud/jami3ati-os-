/* ============================================================================
   محرك الذكاء الاصطناعي المرن (Groq + Cerebras + Gemini + OpenRouter)
   - إصلاح سقف التوكنات لتنقيح المحاضرات والمحادثات الطويلة
   - فصل الطابور الخلفي عن التفاعل الفوري لمنع تجمّد المحادثة الصوتية
   - دعم المسح الشامل لكافة المفاتيح في الإعدادات
============================================================================ */
var LLM_NAMES = { groq: 'Groq', cerebras: 'Cerebras', gemini: 'Gemini', openrouter: 'OpenRouter' };
var LLM_HINTS = {
  cerebras: 'مجاني: cloud.cerebras.ai',
  gemini: 'مجاني: aistudio.google.com/apikey',
  openrouter: 'مجاني (نماذج :free): openrouter.ai/keys'
};

var LLM_PROVIDERS = {
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    key: function () { return (localStorage.getItem('GROQ_API_KEY') || APP_CONFIG.GROQ_API_KEY || '').trim(); },
    models: function () {
      var u = localStorage.getItem('GROQ_MODEL') || APP_CONFIG.GROQ_MODEL;
      return [u, 'openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'].filter(function (m, i, a) {
        return m && a.indexOf(m) === i;
      });
    }
  },
  cerebras: {
    url: 'https://api.cerebras.ai/v1/chat/completions',
    key: function () { return (localStorage.getItem('JMT_K_cerebras') || '').trim(); },
    models: function () { return [localStorage.getItem('JMT_M_cerebras') || 'qwen-3.8-27b', 'gpt-oss-120b'].filter(function (m, i, a) { return m && a.indexOf(m) === i; }); }
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    key: function () { return (localStorage.getItem('JMT_K_gemini') || '').trim(); },
    models: function () { return [localStorage.getItem('JMT_M_gemini') || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'].filter(function (m, i, a) { return m && a.indexOf(m) === i; }); }
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    key: function () { return (localStorage.getItem('JMT_K_openrouter') || '').trim(); },
    models: function () { return [localStorage.getItem('JMT_M_openrouter') || 'meta-llama/llama-3.3-70b-instruct:free']; }
  }
};

var LLM_CD = lsGet('JMT_CD', {});
var LLM_US = lsGet('JMT_US', { d: '', n: {}, t: {} });
var LLM_NOEX = {};
var _llmLastTs = 0;
var _bgQueue = Promise.resolve();

function _llmSaveState() {
  lsSet('JMT_CD', LLM_CD);
  lsSet('JMT_US', LLM_US);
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

async function _llmCallOne(s, msgs, temp, maxTok) {
  var body = {
    model: s.m,
    messages: msgs,
    temperature: temp == null ? 0.3 : temp,
    max_tokens: maxTok
  };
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
    var te = new Error(fe && fe.name === 'AbortError' ? 'انتهت مهلة الاتصال (35ث)' : (fe.message || 'خطأ شبكة'));
    te.status = fe && fe.name === 'AbortError' ? 504 : 0;
    throw te;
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
  _llmTrackUsage(s.p + '|' + s.m, j.usage);
  window._llmLastFinish = (ch0 && ch0.finish_reason) || '';
  return tx.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

async function _llmRun(msgs, temp, maxTok, opt) {
  opt = opt || {};
  var ck = opt.cache ? ('JMT_C_' + currentUserKey() + '_' + _llmHash(JSON.stringify(msgs) + temp)) : null;
  if (ck) {
    var cached = lsGet(ck, null);
    if (cached && cached.t) return cached.t;
  }

  var useGw = false;
  try { useGw = localStorage.getItem('JMT_USE_GATEWAY') === '1'; } catch (e) {}
  var mx = Math.min(Math.max(maxTok || 1500, 64), 4096);
  if (useGw && typeof sb !== 'undefined' && sb && STATE && STATE.user && !STATE.user.localOnly) {
    try {
      var gwRes = await sb.functions.invoke('ai-gateway', {
        body: { task: opt.task || 'chat', messages: msgs, temperature: temp == null ? 0.3 : temp, max_tokens: mx }
      });
      if (!gwRes.error && gwRes.data && gwRes.data.content) {
        window.JMT_LAST = { p: 'gateway', m: gwRes.data.model_used || 'ai-gateway', ms: 0, finishReason: gwRes.data.finish_reason || '' };
        return String(gwRes.data.content).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      }
    } catch (ge) { /* fallback إلى المزودات المحلية إن فشل */ }
  }

  var ch = _llmChain();
  if (!ch.length) throw new Error('الخدمة الذكية غير مفعّلة. أضف مفتاح Groq أو فعّل بوابة السيرفر من الإعدادات.');

  /* احترام maxTok المطلوب فعلياً (حتى 4096) بدون قصّ صامت */
  var errs = [], t0 = Date.now(), soon = 0;

  for (var i = 0; i < ch.length; i++) {
    var s = ch[i], id = s.p + '|' + s.m;
    if ((LLM_CD[id] || 0) > Date.now()) {
      var rem = LLM_CD[id] - Date.now();
      soon = soon ? Math.min(soon, rem) : rem;
      continue;
    }
    for (var tr = 0; tr < 3; tr++) {
      var gap = _llmLastTs + 450 - Date.now();
      if (gap > 0) await _llmSleep(gap);
      _llmLastTs = Date.now();
      try {
        window._llmLastFinish = '';
        var out = await _llmCallOne(s, msgs, temp, mx);
        var fin = window._llmLastFinish || '';
        /* إكمال تلقائي لمرة واحدة إذا انقطع الرد عند سقف التوكنات */
        if (opt.autoContinue && fin === 'length' && out.length > 40) {
          try {
            var contMsgs = msgs.concat([
              { role: 'assistant', content: out },
              { role: 'user', content: 'أكمل مباشرة من آخر حرف توقفت عنده دون إعادة أي جزء سابق أو مقدمات.' }
            ]);
            var tail = await _llmCallOne(s, contMsgs, temp, Math.min(mx, 2048));
            if (tail) { out = out + (/\s$/.test(out) ? '' : '\n') + tail; fin = window._llmLastFinish || fin; }
          } catch (ce) {}
        }
        window.JMT_LAST = { p: s.p, m: s.m, ms: Date.now() - t0, finishReason: fin };
        if (ck) {
          var cs = lsGet('JMT_CK', []);
          cs.push(ck);
          while (cs.length > 40) localStorage.removeItem(cs.shift());
          lsSet('JMT_CK', cs);
          lsSet(ck, { t: out });
        }
        return out;
      } catch (e) {
        var st = e.status || 0, msg = e.message || '';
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
  /* الطلبات الخلفية فقط تدخل الطابور، أما المحادثة الفورية فتُنفّذ مباشرة */
  if (opt.background) {
    return new Promise(function (res, rej) {
      _bgQueue = _bgQueue.then(function () { return _llmRun(msgs, temp, maxTokens, opt); }).then(res, rej);
    });
  }
  return _llmRun(msgs, temp, maxTokens, opt);
}

function resetLlmCooldowns() {
  LLM_CD = {};
  _llmSaveState();
}

function clearAllAiLocalStorage() {
  ['GROQ_API_KEY', 'GROQ_MODEL', 'JMT_K_cerebras', 'JMT_K_gemini', 'JMT_K_openrouter',
   'JMT_M_cerebras', 'JMT_M_gemini', 'JMT_M_openrouter', 'JMT_CD', 'JMT_US'].forEach(function (k) {
    localStorage.removeItem(k);
  });
  var ck = lsGet('JMT_CK', []);
  ck.forEach(function (k) { localStorage.removeItem(k); });
  localStorage.removeItem('JMT_CK');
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
  var u = STATE.user || {}, d = getData();
  var upcoming = d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); }).slice(0, 3);
  var weak = d.results.filter(function (r) { return r.pct < 65; }).map(function (r) { return r.subject + ' (' + r.pct + '%)'; });
  var lines = [
    'بيانات الطالب: ' + (u.name || 'طالب') + ' | السنة: ' + (u.year || '') + ' | الكلية: ' + (u.fac || '') + ' | التخصص: ' + (u.maj || '') + ' | المعدل المستهدف: ' + (u.goal || 85) + '%.',
    'عدد المحاضرات المخزنة: ' + d.lectures.length + ' | بطاقات المراجعة المستحقة: ' + dueCards().length + '.'
  ];
  if (upcoming.length) lines.push('الامتحانات القادمة: ' + upcoming.map(function (e) { return e.subject + ' بتاريخ ' + e.date; }).join('، ') + '.');
  if (weak.length) lines.push('مواد تحتاج تقوية: ' + weak.slice(-4).join('، ') + '.');
  return lines.join('\n');
}

function buildRagContext(query, specificLectureId) {
  var d = getData(), chunks = [];
  d.lectures.forEach(function (l) {
    if (specificLectureId && l.id !== specificLectureId) return;
    var raw = lecText(l);
    if (!raw.trim()) return;
    var parts = raw.split(/\n{2,}|(?<=[.!؟])\s+/).filter(function (p) { return p.trim().length > 15; });
    if (!parts.length) parts = [raw.trim()];
    for (var i = 0; i < parts.length; i += 3) {
      chunks.push({ lecId: l.id, title: l.title, subject: l.subject, text: parts.slice(i, i + 3).join(' ').slice(0, 750) });
    }
  });
  if (!chunks.length) return { context: '', sources: [] };
  var ragSw = /^(في|من|على|الي|عن|مع|ما|هو|هي|هم|هن|ان|او|ثم|بل|لا|لم|لن|قد|كل|هذا|هذه|ذلك|تلك|التي|الذي|الذين|كان|كانت|يكون|تكون|الي|بين|حتي|عند|قبل|بعد|غير)$/;
  var qWords = norm(query).replace(/[؟?،,.!]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 2 && !ragSw.test(w); });
  chunks.forEach(function (c) {
    var titleNorm = norm(c.subject + ' ' + c.title);
    var hay = titleNorm + ' ' + norm(c.text), score = 0;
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
