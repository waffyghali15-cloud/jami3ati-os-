/* ============================================================================
   BookReader v80 — Academic PDF Reader, Dynamic Study Studio, GeminiTTS Podcast,
   LaTeX-Safe Worksheets, Hybrid Foreign/Language Teaching, Clean TOC,
   Text-First Fast Path, AbortController Timeouts & ai-gateway Fallback
   Replaces openBookStudio (loaded after book-studio.js in index.html)
============================================================================ */
(function (global) {
  'use strict';

  var ST = {
    bookId: null, rec: null, data: null, meta: null, pdfDoc: null, pdfBlob: null,
    mode: 'read', page: 1, zoom: 1.0, lessonIdx: 0, toc: [], flatLessons: [],
    pagesCache: null, wsData: null, wsAnswers: {}, wsGrades: {}, xray: null,
    selText: '', renderToken: 0, studyPage: 0, studyTheme: 'dark', studyFs: 15, studyNotes: [],
    langMode: 'ar', langInfo: null, showLangOpts: false, opCancelled: false,
    /* GeminiTTS Podcast Player State (No silent fallback to speechSynthesis) */
    podPlaying: false, podPaused: false, podGenerating: false, podUsingBrowser: false,
    podRate: 1.0, podScript: '', podChunks: [], podChunkIdx: 0, podToken: 0,
    podError: '', podErrorDetail: '', podStatusMsg: '', podProgPct: 0,
    podCurSec: 0, podDurSec: 0, podModel: '', podVoice: ''
  };

  var _activeCtls = [];

  function resetOpCancel() {
    ST.opCancelled = false;
  }

  function cancelActiveOp() {
    ST.opCancelled = true;
    while (_activeCtls.length) {
      try { _activeCtls.pop().abort(); } catch (e) {}
    }
    hideReaderLoader();
    if (typeof toast === 'function') toast('تم إلغاء العملية');
  }

  function checkCancelled() {
    if (ST.opCancelled) {
      var ce = new Error('USER_CANCELLED');
      ce.isCancel = true;
      throw ce;
    }
  }

  function isReaderNetErr(err) {
    if (!err) return false;
    if (err.isNetwork || err.isTimeout) return true;
    return /failed to fetch|networkerror|load failed|cors|err_connection|err_name|timeout_/i.test(String(err.message || err));
  }

  function formatReaderNetErr(err) {
    if (err && err.isTimeout) {
      return 'انتهت مهلة الاتصال بالخادم (شبكة/VPN بطيء). جرّب تفعيل بوابة السيرفر (ai-gateway) من الإعدادات أو أضف مفتاح Groq/Cerebras كبديل.';
    }
    if (isReaderNetErr(err)) {
      return 'تعذّر الوصول إلى خادم Gemini (شبكة/VPN بطيء أو محجوب أو مشكلة CORS). جرّب تفعيل بوابة السيرفر (ai-gateway) من الإعدادات أو أضف مفتاح Groq/Cerebras كبديل.';
    }
    return String((err && err.message) || err || 'خطأ غير معروف');
  }

  async function readerFetch(url, options, timeoutMs) {
    checkCancelled();
    var ms = timeoutMs || 40000;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timedOut = false;
    if (ctl) _activeCtls.push(ctl);
    var tm = ctl ? setTimeout(function () { timedOut = true; ctl.abort(); }, ms) : null;
    try {
      var opts = Object.assign({}, options || {});
      if (ctl) opts.signal = ctl.signal;
      return await fetch(url, opts);
    } catch (e) {
      if (ST.opCancelled) {
        var ce = new Error('USER_CANCELLED');
        ce.isCancel = true;
        throw ce;
      }
      if (timedOut || (e && e.name === 'AbortError')) {
        var te = new Error('TIMEOUT_' + Math.round(ms / 1000) + 'S');
        te.isNetwork = true;
        te.isTimeout = true;
        throw te;
      }
      if (e) e.isNetwork = true;
      throw e;
    } finally {
      if (tm) clearTimeout(tm);
      if (ctl) {
        var idx = _activeCtls.indexOf(ctl);
        if (idx >= 0) _activeCtls.splice(idx, 1);
      }
    }
  }

  async function withAbortRace(promise, timeoutMs) {
    checkCancelled();
    var ms = timeoutMs || 40000;
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    if (ctl) _activeCtls.push(ctl);
    var tm = null;
    var onAbort = null;
    try {
      var raceP = new Promise(function (_, reject) {
        tm = setTimeout(function () {
          var te = new Error('TIMEOUT_' + Math.round(ms / 1000) + 'S');
          te.isNetwork = true;
          te.isTimeout = true;
          reject(te);
        }, ms);
        if (ctl) {
          onAbort = function () {
            var ce = new Error('USER_CANCELLED');
            ce.isCancel = true;
            reject(ce);
          };
          ctl.signal.addEventListener('abort', onAbort, { once: true });
        }
      });
      return await Promise.race([promise, raceP]);
    } finally {
      if (tm) clearTimeout(tm);
      if (ctl) {
        if (onAbort && ctl.signal && ctl.signal.removeEventListener) {
          try { ctl.signal.removeEventListener('abort', onAbort); } catch (e) {}
        }
        var idx = _activeCtls.indexOf(ctl);
        if (idx >= 0) _activeCtls.splice(idx, 1);
      }
    }
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getLs(k) {
    try {
      if (typeof jmtGet === 'function') return String(jmtGet(k) || '').trim();
      return String(localStorage.getItem(k) || '').trim();
    } catch (e) { return ''; }
  }

  /* --- مؤشر التحميل الدائري الحي الموحّد مع نص المرحلة الحالية وزر إلغاء --- */
  function setReaderLoader(title, stageMsg, pct) {
    var existing = document.getElementById('ld');
    if (!existing && typeof ldShow === 'function') {
      ldShow(title || 'جارٍ المعالجة…', stageMsg || 'يرجى الانتظار…');
    } else if (existing) {
      var tEl = document.getElementById('ld-t');
      var mEl = document.getElementById('ld-m');
      if (tEl && title) tEl.textContent = title;
      if (mEl && stageMsg) mEl.textContent = stageMsg;
    }
    var xBtn = document.getElementById('ld-x');
    if (xBtn) {
      xBtn.style.display = 'inline-flex';
      xBtn.textContent = 'إلغاء / تخطّي';
      xBtn.onclick = function () { cancelActiveOp(); };
    }
    if (pct != null && typeof ldSet === 'function') ldSet(pct, stageMsg);
  }
  function hideReaderLoader() {
    if (typeof ldHide === 'function') ldHide();
  }

  /* --- تنظيف عناوين الفهرس لمنع رؤوس الجداول --- */
  function cleanDisplayTitle(raw, startPage, endPage, fallback) {
    if (typeof BookStore !== 'undefined' && BookStore.cleanTocTitle) {
      return BookStore.cleanTocTitle(raw, fallback, startPage, endPage);
    }
    var s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s || /[|¦│]/.test(s)) {
      var pre = s.split(/\s*[–—\-:]?\s*[|¦│]/)[0].trim();
      if (pre && pre.length >= 3 && !/^(الجزء|قسم|القسم)\s*\d+$/.test(pre)) return pre;
      var rng = (startPage && endPage && startPage !== endPage) ? (' (ص ' + startPage + '–' + endPage + ')') : (startPage ? (' (ص ' + startPage + ')') : '');
      return (pre ? pre.replace(/^الجزء/, 'القسم') : (fallback || 'القسم')) + rng;
    }
    return s;
  }

  function cleanTocStructure(toc, totalPages) {
    if (typeof BookStore !== 'undefined' && BookStore.normalizeToc) {
      return BookStore.normalizeToc(toc, totalPages);
    }
    return (Array.isArray(toc) ? toc : []).map(function (u, ui) {
      return {
        unit: cleanDisplayTitle(u && u.unit, null, null, 'الوحدة ' + (ui + 1)),
        lessons: (Array.isArray(u && u.lessons) ? u.lessons : []).map(function (l, li) {
          return {
            id: (l && l.id) || ('l_' + ui + '_' + li),
            title: cleanDisplayTitle(l && l.title, l && l.startPage, l && l.endPage, 'القسم ' + (li + 1)),
            startPage: Math.max(1, Number(l && l.startPage) || 1),
            endPage: Math.max(1, Number(l && l.endPage) || Number(l && l.startPage) || 1)
          };
        })
      };
    });
  }

  /* --- اللغة ومنهجية التدريس (عربي / تدريس هجين / ترجمة مقابلة / ترجمة كاملة) --- */
  function getLangModeInfo(modeId) {
    if (typeof BookAI !== 'undefined' && BookAI.getLangModeInfo) return BookAI.getLangModeInfo(modeId);
    var map = {
      ar: { id: 'ar', label: 'عربي أصلي', short: 'عربي', promptRule: 'اشرح بالعربية الفصحى الأكاديمية الواضحة.' },
      hybrid_academic: { id: 'hybrid_academic', label: 'تدريس هجين (أكاديمي)', short: 'هجين', promptRule: 'أبقِ المصطلحات العلمية والتعاريف والمعادلات والأمثلة باللغة الأصلية للكتاب، واشرح بالعربية.' },
      hybrid_language: { id: 'hybrid_language', label: 'تدريس هجين (تعلّم لغة)', short: 'هجين لغة', promptRule: 'أبقِ المفردات والقواعد والجمل والحوارات باللغة المستهدفة كاملة، واشرح القواعد والتوضيح بالعربية فقط.' },
      bilingual: { id: 'bilingual', label: 'ترجمة مقابلة (الأصل + العربي)', short: 'مقابل', promptRule: 'اعرض النص الأصلي أولاً ثم الترجمة العربية الدقيقة والشرح.' },
      translate: { id: 'translate', label: 'ترجمة عربية كاملة', short: 'ترجمة', promptRule: 'ترجم المحتوى كاملاً للعربية الأمينة مع حفظ المعادلات والرموز.' }
    };
    return map[modeId] || map.ar;
  }

  function detectLangFromLocalData(data, rec) {
    var parts = [];
    if (data && Array.isArray(data.pages)) {
      for (var i = 0; i < Math.min(12, data.pages.length); i++) {
        if (data.pages[i] && data.pages[i].text) parts.push(String(data.pages[i].text).slice(0, 700));
      }
    }
    var sample = parts.join('\n');
    var title = (rec && rec.title) || (ST.meta && ST.meta.title) || '';
    var dom = (rec && rec.domain) || (data && data.domain) || (ST.meta && ST.meta.domain) || '';
    if (typeof BookAI !== 'undefined' && BookAI.detectBookLanguageInfo) {
      return BookAI.detectBookLanguageInfo(sample, title, dom);
    }
    var txt = title + '\n' + sample;
    var ar = (txt.match(/[\u0600-\u06FF]/g) || []).length;
    var lat = (txt.match(/[A-Za-zÄÖÜäöüßÀ-ÿ]/g) || []).length;
    var isForeign = (ar + lat) >= 20 && (ar / Math.max(1, ar + lat)) < 0.32;
    return { isForeign: isForeign, isLanguageLearning: dom === 'language', arabicRatio: ar / Math.max(1, ar + lat), defaultMode: isForeign ? (dom === 'language' ? 'hybrid_language' : 'hybrid_academic') : 'ar' };
  }

  function expCacheKey(lessonId, mode) {
    var m = mode || ST.langMode || 'ar';
    return String(lessonId || 'l_1') + '__' + m;
  }
  function wsCacheKey(lessonId, mode) {
    var m = mode || ST.langMode || 'ar';
    return String(lessonId || 'l_1') + '__' + m;
  }

  /* --- أدوات معالجة LaTeX وعزل الاتجاه LTR داخل HTML --- */
  function repairLatex(str) {
    if (typeof MathRender !== 'undefined' && MathRender.repairLatexString) {
      return MathRender.repairLatexString(str);
    }
    return String(str == null ? '' : str);
  }

  function formatInlineWithMath(rawText, allowCites, extraFmt) {
    var text = repairLatex(rawText);
    function postText(escaped) {
      var e = escaped;
      if (typeof extraFmt === 'function') e = extraFmt(e);
      if (allowCites) {
        e = e.replace(/\[ص\.?\s*(\d+)\]/g, '<button type="button" class="bst-cite" onclick="BstJumpPage($1)">ص $1</button>');
      }
      return e;
    }
    if (typeof MathRender !== 'undefined' && MathRender.wrapMathHtml) {
      return MathRender.wrapMathHtml(text, escHtml, { formatText: postText });
    }
    return postText(escHtml(text));
  }

  function applyMathNow(root) {
    if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
      try { MathRender.renderIn(root || document.body); } catch (e) {}
    }
  }

  async function getPdfJsLib() {
    if (typeof loadPdfJs === 'function') return await loadPdfJs();
    if (typeof ensurePdfJs === 'function') { await ensurePdfJs(); return global.pdfjsLib; }
    if (global.pdfjsLib) return global.pdfjsLib;
    throw new Error('مكتبة PDF.js غير متوفرة');
  }

  async function resolvePdfBlob(rec) {
    if (!rec || typeof IDB === 'undefined') return null;
    var raw = null;
    if (rec.pdfId) {
      var pRec = await IDB.get(rec.pdfId, 'pdfs').catch(function () { return null; });
      raw = (pRec && pRec.blob) ? pRec.blob : pRec;
    }
    if (!raw && rec.fk) {
      raw = await IDB.get(rec.fk, 'files').catch(function () { return null; });
    }
    if (!raw) return null;
    return (typeof Blob !== 'undefined' && raw instanceof Blob) ? raw : new Blob([raw], { type: 'application/pdf' });
  }

  function buildInitialToc(data, totalPages) {
    var N = Math.max(1, Number(totalPages) || 1);
    var secs = (data && Array.isArray(data.sections) && data.sections.length) ? data.sections : [];
    if (secs.length) {
      var groups = [], map = {};
      secs.forEach(function (s, idx) {
        var uName = cleanDisplayTitle(s.unit || s.unitTitle || s.parentTitle, null, null, 'فهرس الكتاب');
        if (!map[uName]) { map[uName] = { unit: uName, lessons: [] }; groups.push(map[uName]); }
        var sp = Math.max(1, Math.min(N, parseInt(s.startPage || s.start || s.page || 1, 10) || 1));
        var ep = Math.max(sp, Math.min(N, parseInt(s.endPage || s.end || sp, 10) || sp));
        var cleanT = cleanDisplayTitle(s.title, sp, ep, 'القسم ' + (idx + 1) + ' (ص ' + sp + '–' + ep + ')');
        map[uName].lessons.push({
          id: s.id || ('l_' + (idx + 1)),
          title: cleanT,
          startPage: sp,
          endPage: ep
        });
      });
      return groups;
    }
    var step = Math.max(8, Math.min(15, Math.ceil(N / Math.max(1, Math.ceil(N / 12)))));
    var lessons = [];
    for (var p = 1, k = 1; p <= N; p += step, k++) {
      var ep2 = Math.min(N, p + step - 1);
      lessons.push({ id: 'l_' + k, title: 'القسم ' + k + ' (ص ' + p + '–' + ep2 + ')', startPage: p, endPage: ep2 });
    }
    return [{ unit: 'فهرس الكتاب', lessons: lessons }];
  }

  function flattenToc(toc) {
    var out = [];
    (toc || []).forEach(function (u) {
      var uTitle = cleanDisplayTitle(u.unit, null, null, 'فهرس الكتاب');
      (u.lessons || []).forEach(function (l) {
        out.push(Object.assign({}, l, {
          unit: uTitle,
          title: cleanDisplayTitle(l.title, l.startPage, l.endPage, 'قسم دراسي')
        }));
      });
    });
    return out;
  }

  async function renderFirstPageCover(pdfBlob) {
    try {
      if (!pdfBlob) return '';
      var pdfjs = await getPdfJsLib();
      var buf = await pdfBlob.arrayBuffer();
      var doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
      var pg = await doc.getPage(1);
      var vp = pg.getViewport({ scale: 0.55 });
      var c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      var url = c.toDataURL('image/jpeg', 0.72);
      try { doc.destroy(); } catch (e) {}
      return url;
    } catch (e) { return ''; }
  }

  async function getPageText(pageNum) {
    var p = Math.max(1, parseInt(pageNum, 10) || 1);
    if (ST.pagesCache && ST.pagesCache[p]) return ST.pagesCache[p];
    ST.pagesCache = ST.pagesCache || {};
    var txt = '';
    if (ST.data && Array.isArray(ST.data.pages)) {
      var found = ST.data.pages.find(function (x) { return Number(x.n) === p; });
      if (found && found.text) txt = String(found.text);
    }
    if (!txt && typeof IDB !== 'undefined' && ST.bookId) {
      var key = (typeof _pgKey === 'function') ? _pgKey(ST.bookId, p) : ('book_pg_' + ST.bookId + '_' + p);
      var rec = await IDB.get(key, 'kv').catch(function () { return null; });
      if (rec && rec.text) txt = String(rec.text);
    }
    if (!txt && typeof BookStore !== 'undefined') {
      var bRec = await BookStore.getPageText(ST.bookId, p).catch(function () { return ''; });
      if (typeof bRec === 'string') txt = bRec;
      else if (bRec && bRec.text) txt = String(bRec.text);
    }
    if (!txt && ST.pdfBlob) {
      try {
        if (!ST.pdfDoc) {
          var pdfjs = await getPdfJsLib();
          ST.pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(await ST.pdfBlob.arrayBuffer()) }).promise;
        }
        var pgObj = await ST.pdfDoc.getPage(p);
        var tc = await pgObj.getTextContent();
        txt = (tc.items || []).map(function (it) { return it.str || ''; }).join(' ').replace(/\s+/g, ' ').trim();
      } catch (e) {}
    }
    if (txt) ST.pagesCache[p] = txt;
    return txt;
  }

  async function getRangeContextText(startP, endP, maxChars) {
    var s = Math.max(1, parseInt(startP, 10) || 1);
    var e = Math.min(ST.meta.totalPages || s, Math.max(s, parseInt(endP, 10) || s));
    var cap = maxChars || 28000;
    var parts = [], used = 0;
    for (var p = s; p <= e; p++) {
      var t = await getPageText(p);
      if (!t) continue;
      var block = '[ص ' + p + ']\n' + t;
      if (used + block.length > cap) {
        parts.push(block.slice(0, Math.max(400, cap - used)));
        break;
      }
      parts.push(block);
      used += block.length;
    }
    return parts.join('\n\n');
  }

  /* --- استدعاء نصي مرن مع بوابة السيرفر + مهلة AbortController + منع التكرار --- */
  function pushUniqueErr(arr, msg) {
    var m = String(msg || '').trim();
    if (m && arr.indexOf(m) === -1) arr.push(m);
  }

  async function callTextFallbackAI(sys, userPrompt, jsonMode, opts) {
    opts = opts || {};
    checkCancelled();
    var useGw = getLs('JMT_USE_GATEWAY') === '1';
    var canGw = useGw && typeof sb !== 'undefined' && sb && typeof STATE !== 'undefined' && STATE && STATE.user && !STATE.user.localOnly;
    var gemKey = getLs('JMT_K_gemini');
    var groqKey = getLs('GROQ_API_KEY');
    var cerKey = getLs('JMT_K_cerebras');
    var orKey = getLs('JMT_K_openrouter');
    var maxTok = Number(opts.maxOutputTokens) || (jsonMode ? 12288 : 16384);
    var errs = [];
    var sawNetworkErr = false;

    /* 1) بوابة السيرفر ai-gateway أولاً عند تفعيلها (تتجاوز حجب/بطء VPN وCORS) */
    if (canGw && !opts.skipGateway) {
      try {
        var gwRes = await withAbortRace(sb.functions.invoke('ai-gateway', {
          body: {
            task: jsonMode ? 'quiz' : 'chat',
            messages: [{ role: 'system', content: sys }, { role: 'user', content: userPrompt }],
            temperature: jsonMode ? 0.15 : 0.3,
            max_tokens: Math.min(maxTok, 4096)
          }
        }), 40000);
        if (gwRes && !gwRes.error && gwRes.data && gwRes.data.content) {
          var gwOut = String(gwRes.data.content).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          if (!jsonMode && gwRes.data.finish_reason === 'length' && !opts._isCont && !ST.opCancelled) {
            var gwCont = await callTextFallbackAI(sys, 'أكمل مباشرة من حيث توقف النص التالي دون تكرار:\n\n' + gwOut.slice(-900), false, { maxOutputTokens: 4096, _isCont: true }).catch(function () { return ''; });
            if (gwCont) gwOut += '\n' + gwCont;
          }
          return gwOut;
        }
        var gwErr = gwRes && gwRes.error && (gwRes.error.message || gwRes.error);
        pushUniqueErr(errs, 'ai-gateway: ' + (gwErr || 'استجابة فارغة'));
      } catch (ge) {
        if (ge && ge.isCancel) throw ge;
        if (isReaderNetErr(ge)) sawNetworkErr = true;
        pushUniqueErr(errs, 'ai-gateway: ' + (ge && ge.isTimeout ? 'انتهت المهلة' : (ge && ge.message || 'خطأ اتصال')));
      }
    }

    /* 2) Gemini مباشرة (ترويسة x-goog-api-key + قطع فوري عند خطأ شبكة/CORS/صلاحية) */
    if (gemKey && !opts.skipGeminiDirect) {
      var gModels = [getLs('JMT_M_gemini') || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']
        .filter(function (m, i, a) { return m && a.indexOf(m) === i; });
      for (var i = 0; i < gModels.length; i++) {
        checkCancelled();
        try {
          var payload = {
            system_instruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: jsonMode ? 0.15 : 0.3, maxOutputTokens: maxTok }
          };
          if (jsonMode) payload.generationConfig.responseMimeType = 'application/json';
          var r = await readerFetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gModels[i]) + ':generateContent', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
            body: JSON.stringify(payload)
          }, 40000);
          var j = await r.json().catch(function () { return {}; });
          if (r.ok && j.candidates && j.candidates[0] && j.candidates[0].content) {
            var cand = j.candidates[0];
            var txt = cand.content.parts.map(function (p) { return p.text || ''; }).join('\n').trim();
            if (!jsonMode && cand.finishReason === 'MAX_TOKENS' && !opts._isCont && !ST.opCancelled) {
              var cont = await callTextFallbackAI(sys, 'أكمل مباشرة من حيث توقف النص التالي دون تكرار:\n\n' + txt.slice(-900), false, { maxOutputTokens: 8192, _isCont: true, skipGateway: true }).catch(function () { return ''; });
              if (cont) txt += '\n' + cont;
            }
            return txt;
          }
          pushUniqueErr(errs, 'Gemini: ' + ((j.error && j.error.message) || r.status));
          if (r.status === 401 || r.status === 403) break;
        } catch (e) {
          if (e && e.isCancel) throw e;
          if (isReaderNetErr(e)) {
            sawNetworkErr = true;
            pushUniqueErr(errs, formatReaderNetErr(e));
            break;
          }
          pushUniqueErr(errs, 'Gemini: ' + (e && e.message || 'خطأ غير معروف'));
        }
      }
    }

    /* 3) المزودات المتوافقة مع OpenAI كبديل سريع */
    var oaiProviders = [];
    if (groqKey) oaiProviders.push({ name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: groqKey, model: getLs('GROQ_MODEL') || 'llama-3.3-70b-versatile' });
    if (cerKey) oaiProviders.push({ name: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', key: cerKey, model: getLs('JMT_M_cerebras') || 'llama-3.3-70b' });
    if (orKey) oaiProviders.push({ name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', key: orKey, model: getLs('JMT_M_openrouter') || 'google/gemini-2.0-flash-001' });

    for (var k = 0; k < oaiProviders.length; k++) {
      var pr = oaiProviders[k];
      checkCancelled();
      try {
        var body = {
          model: pr.model,
          temperature: jsonMode ? 0.15 : 0.3,
          max_tokens: Math.min(maxTok, 8192),
          messages: [{ role: 'system', content: sys }, { role: 'user', content: userPrompt }]
        };
        if (jsonMode) body.response_format = { type: 'json_object' };
        var res = await readerFetch(pr.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + pr.key },
          body: JSON.stringify(body)
        }, 35000);
        var dj = await res.json().catch(function () { return {}; });
        if (res.ok && dj.choices && dj.choices[0] && dj.choices[0].message) {
          var out = String(dj.choices[0].message.content || '').trim();
          if (!jsonMode && dj.choices[0].finish_reason === 'length' && !opts._isCont && !ST.opCancelled) {
            var cont2 = await callTextFallbackAI(sys, 'أكمل مباشرة من حيث توقف النص التالي دون تكرار:\n\n' + out.slice(-900), false, { maxOutputTokens: 4096, _isCont: true, skipGeminiDirect: sawNetworkErr }).catch(function () { return ''; });
            if (cont2) out += '\n' + cont2;
          }
          return out;
        }
        pushUniqueErr(errs, pr.name + ': ' + ((dj.error && dj.error.message) || res.status));
      } catch (e) {
        if (e && e.isCancel) throw e;
        if (isReaderNetErr(e)) sawNetworkErr = true;
        pushUniqueErr(errs, pr.name + ': ' + (e && e.isTimeout ? 'انتهت المهلة' : (e && e.message || 'خطأ شبكة')));
      }
    }

    if (!canGw && !gemKey && !groqKey && !cerKey && !orKey) {
      throw new Error('أضف مفتاح Gemini أو Groq في تبويب «حسابي ← الإعدادات» أو فعّل بوابة السيرفر (ai-gateway) أولاً.');
    }
    throw new Error(errs.join(' | ') || (sawNetworkErr ? formatReaderNetErr({ isNetwork: true }) : 'فشل الاتصال بمحرك الذكاء الاصطناعي'));
  }

  /* محلل JSON محمي ضد تلف الشرطات المائلة وأوامر LaTeX */
  function parseJsonLoose(txt) {
    if (typeof BookAI !== 'undefined' && BookAI.safeParseJson) {
      return BookAI.safeParseJson(txt);
    }
    var raw = String(txt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    var cleaned = (typeof MathRender !== 'undefined' && MathRender.sanitizeLatexJsonText) ? MathRender.sanitizeLatexJsonText(raw) : raw;
    try { return JSON.parse(cleaned); } catch (e) {
      try { return JSON.parse(raw); } catch (e2) {
        var a = cleaned.indexOf('{'), b = cleaned.lastIndexOf('}');
        if (a >= 0 && b > a) return JSON.parse(cleaned.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1'));
        throw e;
      }
    }
  }

  function hasValidCachedGeminiFile() {
    return !!(ST.meta && ST.meta.geminiFile && ST.meta.geminiFile.uri &&
      typeof BookAI !== 'undefined' && BookAI.needsReupload && !BookAI.needsReupload(ST.meta.geminiFile));
  }

  async function ensureGeminiFileReady(allowUpload) {
    ST.lastUploadNetErr = false;
    if (ST.opCancelled) return '';
    if (hasValidCachedGeminiFile()) return ST.meta.geminiFile.uri;
    if (allowUpload === false) return '';
    if (getLs('JMT_USE_GATEWAY') === '1') return '';
    if (!ST.pdfBlob || typeof BookAI === 'undefined' || !BookAI.getGeminiKey || !BookAI.getGeminiKey()) return '';
    try {
      if (BookAI.ensureUploaded) {
        var f = await BookAI.ensureUploaded(ST.pdfBlob, ST.meta.title, ST.meta.geminiFile);
        if (ST.opCancelled) return '';
        if (f && f.uri) {
          ST.meta.geminiFile = f;
          if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta).catch(function () {});
          return f.uri;
        }
      } else if (BookAI.ensureFileUri) {
        var uri = await BookAI.ensureFileUri(ST.bookId, ST.pdfBlob, ST.meta, false);
        return ST.opCancelled ? '' : (uri || '');
      }
    } catch (e) {
      if (isReaderNetErr(e)) {
        ST.lastUploadNetErr = true;
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[BookReader] PDF upload skipped:', e.message);
        }
      }
    }
    return '';
  }

  function formatAcademicHtml(mdText) {
    var src = repairLatex(mdText || '');
    var s = formatInlineWithMath(src, true, function (t) {
      var e = t;
      e = e.replace(/```mermaid\s*\n([\s\S]*?)```/gi, function (_, code) {
        return '<div class="jmt-mermaid">' + code.trim() + '</div>';
      });
      e = e.replace(/^### (.+)$/gm, '<h3>$1</h3>').replace(/^## (.+)$/gm, '<h2>$1</h2>').replace(/^# (.+)$/gm, '<h2>$1</h2>');
      e = e.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      e = e.replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>').replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>').replace(/<\/ul>\s*<ul>/g, '');
      e = e.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
      return e;
    });
    return '<div class="bst-prose"><p>' + s + '</p></div>';
  }

  function persistResume() {
    if (!ST.bookId) return;
    if (typeof BookStore !== 'undefined') {
      BookStore.saveResumeState(ST.bookId, { mode: ST.mode, page: ST.page, lessonIdx: ST.lessonIdx });
    }
    if (typeof rfsList === 'function' && typeof rfsSaveList === 'function') {
      var list = rfsList();
      var item = list.find(function (x) { return x.id === ST.bookId; });
      if (item) {
        item.curPage = ST.page;
        if (ST.meta && ST.meta.totalPages > 1) item.numPages = ST.meta.totalPages;
        rfsSaveList(list);
      }
    }
  }

  function updateHeaderPage() {
    var el = document.getElementById('bst-hdr-pg');
    if (el) el.textContent = 'ص ' + ST.page + ' / ' + (ST.meta.totalPages || 1);
    var inp = document.getElementById('bst-pg-in');
    if (inp) inp.value = String(ST.page);
    var tot = document.getElementById('bst-pg-tot');
    if (tot) tot.textContent = '/ ' + (ST.meta.totalPages || 1);
  }

  async function openBookStudioV71(bookId, initMode) {
    var rec = (typeof rfsList === 'function') ? rfsList().find(function (x) { return x.id === bookId; }) : null;
    if (!rec) return toast('الكتاب غير موجود');
    ST.bookId = bookId; ST.rec = rec; ST.pdfDoc = null; ST.pdfBlob = null;
    stopPodcastNow(); ST.studyPage = 0; ST.pagesCache = {}; ST.wsData = null; ST.wsAnswers = {}; ST.wsGrades = {}; ST.selText = ''; ST.showLangOpts = false;

    var data = (rec.bookDataKey && typeof IDB !== 'undefined')
      ? await IDB.get(rec.bookDataKey, 'kv').catch(function () { return null; })
      : null;
    ST.pdfBlob = await resolvePdfBlob(rec);
    var meta = (typeof BookStore !== 'undefined') ? ((await BookStore.getMeta(bookId)) || {}) : {};

    var realPages = Number(rec.numPages || (data && data.numPages) || (data && data.pages && data.pages.length) || 0);
    var cachedPages = Number(meta.totalPages || 0);
    var totalPages = Math.max(realPages, cachedPages, 1);

    ST.data = data || { pages: [], sections: [] };
    var staleCache = !meta.toc || !meta.toc.length || (realPages > 1 && cachedPages <= 1);
    ST.meta = Object.assign({
      id: bookId, title: rec.title, domain: rec.domain || (data && data.domain) || 'stem_math', totalPages: totalPages
    }, meta, { totalPages: totalPages });

    /* تنظيف فوري لعناوين الفهرس حتى للكتب المفهرسة سابقاً */
    var rawToc = (!staleCache && meta.toc && meta.toc.length) ? meta.toc : buildInitialToc(ST.data, totalPages);
    ST.toc = cleanTocStructure(rawToc, totalPages);
    ST.meta.toc = ST.toc;
    if (staleCache && typeof BookStore !== 'undefined') {
      BookStore.setMeta(bookId, ST.meta);
    }

    /* كشف تلقائي للغة ومنهجية التدريس (هجين للكتب الأجنبية وكتب تعلّم اللغات) */
    var detected = detectLangFromLocalData(ST.data, rec);
    ST.langInfo = meta.langInfo || detected;
    if (!ST.meta.langInfo) ST.meta.langInfo = detected;
    ST.langMode = ST.meta.studyLangMode || detected.defaultMode || 'ar';

    ST.flatLessons = flattenToc(ST.toc);
    ST.xray = ST.meta.xray || null;

    var rs = ST.meta.resumeState || {};
    ST.mode = initMode || rs.mode || 'read';
    ST.page = Math.max(1, Math.min(totalPages, Number(rs.page || rec.curPage || 1)));
    ST.lessonIdx = Math.max(0, Math.min(Math.max(0, ST.flatLessons.length - 1), Number(rs.lessonIdx || 0)));

    openOv('<div id="bst-root" class="bst-wrap"></div>');
    startBookDwell(bookId, ST.page, rec.subject || ST.meta.title || '');
    renderShell();
  }

  var _dwell = null;
  var _dwellTimer = null;
  var _dwellCleanupFn = null;
  var _dwellUnregHook = null;

  function stopBookDwell() {
    if (_dwellTimer) { clearInterval(_dwellTimer); _dwellTimer = null; }
    if (_dwellCleanupFn) { try { _dwellCleanupFn(); } catch (e) {} _dwellCleanupFn = null; }
    if (_dwellUnregHook) { try { _dwellUnregHook(); } catch (e) {} _dwellUnregHook = null; }
    if (_dwell) {
      try { _dwell.stop(typeof getData === 'function' ? getData() : null); } catch (e) {}
      _dwell = null;
    }
  }

  function startBookDwell(bookId, pageNum, subject) {
    stopBookDwell();
    if (typeof CognitiveEngine === 'undefined' || !CognitiveEngine.createActiveDwellTracker) return;
    _dwell = CognitiveEngine.createActiveDwellTracker();
    _dwell.start(bookId, pageNum, subject);
    var onAct = function () { if (_dwell) _dwell.onInteraction(); };
    var onVis = function () { if (_dwell) _dwell.setHidden(!!document.hidden); };
    var onBlur = function () { if (_dwell) _dwell.setBlurred(true); };
    var onFocus = function () { if (_dwell) _dwell.setBlurred(false); };
    ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (evName) {
      document.addEventListener(evName, onAct, { passive: true });
    });
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    _dwellCleanupFn = function () {
      ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (evName) {
        document.removeEventListener(evName, onAct);
      });
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
    _dwellTimer = setInterval(function () { if (_dwell) _dwell.tick(); }, 1000);
    if (typeof registerUnmountHook === 'function') {
      _dwellUnregHook = registerUnmountHook(stopBookDwell);
    }
  }

  function setBookDwellPage(pageNum) {
    if (_dwell) { try { _dwell.setPage(pageNum); } catch (e) {} }
  }

  function renderLangModeBar() {
    var info = ST.langInfo || { isForeign: false, isLanguageLearning: false };
    var cur = ST.langMode || 'ar';
    var isForeign = !!info.isForeign || cur !== 'ar';

    if (!isForeign && !ST.showLangOpts) {
      return '<div class="bsp-langbar">' +
        '<span class="bsp-lang-badge">اللغة: عربي أصلي</span>' +
        '<button type="button" class="bsp-chip" onclick="BstToggleLangOpts()">خيارات كتاب أجنبي / ترجمة</button>' +
      '</div>';
    }

    var hybridId = info.isLanguageLearning ? 'hybrid_language' : 'hybrid_academic';
    var hybridActive = cur === 'hybrid_academic' || cur === 'hybrid_language';
    return '<div class="bsp-langbar">' +
      '<span class="bsp-lang-badge">' + (info.isLanguageLearning ? 'كتاب تعلّم لغة' : (info.isForeign ? 'كتاب علمي أجنبي' : 'منهجية العرض')) + '</span>' +
      '<select id="bsp-lang-select" class="bsp-lang-select" aria-label="وضع لغة التدريس" onchange="BstSetLangMode(this.value)">' +
        '<option value="' + hybridId + '"' + (hybridActive ? ' selected' : '') + '>تدريس هجين (افتراضي)</option>' +
        '<option value="bilingual"' + (cur === 'bilingual' ? ' selected' : '') + '>ترجمة مقابلة (الأصل + العربي)</option>' +
        '<option value="translate"' + (cur === 'translate' ? ' selected' : '') + '>ترجمة عربية كاملة</option>' +
        (!info.isForeign ? '<option value="ar"' + (cur === 'ar' ? ' selected' : '') + '>عربي أصلي</option>' : '') +
      '</select>' +
      '<div class="bsp-lang-pills">' +
        (hybridActive ? '<button type="button" class="bsp-chip" onclick="BstSetLangMode(\'' + (cur === 'hybrid_language' ? 'hybrid_academic' : 'hybrid_language') + '\')" title="تبديل نوع الهجين">' + (cur === 'hybrid_language' ? 'النمط: تعلّم لغة' : 'النمط: علمي هجين') + '</button>' : '') +
      '</div>' +
    '</div>';
  }

  function renderShell() {
    var root = document.getElementById('bst-root');
    if (!root) return;
    var tabs = [
      ['read', 'القارئ'],
      ['toc', 'الفهرس'],
      ['study', 'الشرح'],
      ['worksheet', 'الأسئلة'],
      ['xray', 'البحث']
    ];
    root.innerHTML =
      '<div class="bst-hdr">' +
        '<button type="button" class="jmt-back-btn bst-back" onclick="BstClose()" aria-label="إغلاق الغرفة الأكاديمية">' +
          (typeof uiBackArrowSvg === 'function' ? uiBackArrowSvg(16) : '<span class="bst-back-arr" aria-hidden="true">→</span>') +
          '<span class="bst-back-lbl bst-back-lbl-long">إغلاق الغرفة الأكاديمية</span>' +
          '<span class="bst-back-lbl bst-back-lbl-short">إغلاق</span>' +
        '</button>' +
        '<div class="bst-ttl">' +
          '<b>' + escHtml(ST.meta.title) + '</b>' +
          '<small id="bst-hdr-pg">ص ' + ST.page + ' / ' + (ST.meta.totalPages || 1) + '</small>' +
        '</div>' +
        '<button type="button" class="bst-ai-pill" onclick="BstReindexXRay()">فهرسة AI</button>' +
      '</div>' +
      '<div class="bst-tabs">' + tabs.map(function (t) {
        return '<button type="button" class="' + (ST.mode === t[0] ? 'on' : '') + '" onclick="BstSetMode(\'' + t[0] + '\')">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="bst-stage" class="bst-stage"></div>' +
      (ST.mode === 'read'
        ? '<div class="bst-dock">' +
            '<button type="button" onclick="BstStepPage(-1)" aria-label="السابقة">‹</button>' +
            '<input id="bst-pg-in" type="number" value="' + ST.page + '" min="1" max="' + ST.meta.totalPages + '" onchange="BstJumpPage(this.value)">' +
            '<span id="bst-pg-tot" class="bst-tot">/ ' + ST.meta.totalPages + '</span>' +
            '<button type="button" onclick="BstStepPage(1)" aria-label="التالية">›</button>' +
            '<button type="button" onclick="BstZoom(-0.15)" aria-label="تصغير">−</button>' +
            '<button type="button" onclick="BstZoom(0.15)" aria-label="تكبير">+</button>' +
            '<button type="button" class="prim" onclick="BstPageAction(\'explain\')">اشرح</button>' +
          '</div>'
        : '') +
      '<div id="bst-float" class="bst-float">' +
        '<button type="button" class="btn sm" onclick="BstActSelection(\'explain\')">اشرح</button>' +
        '<button type="button" class="btn sm ghost" onclick="BstActSelection(\'summary\')">لخّص</button>' +
        '<button type="button" class="btn sm ghost" onclick="BstActSelection(\'ask\')">اسأل</button>' +
      '</div>' +
      '<div id="bst-sheet" class="bst-sheet">' +
        '<div class="bst-sheet-hd"><b id="bst-sheet-t">مساعد الصفحة</b><button type="button" class="bst-back" style="width:30px;height:30px;font-size:13px" onclick="BstCloseSheet()">✕</button></div>' +
        '<div id="bst-sheet-bd" class="bst-sheet-bd"></div>' +
      '</div>';

    if (ST.mode === 'read') renderReadView();
    else if (ST.mode === 'toc') renderTocView();
    else if (ST.mode === 'study') renderStudyView();
    else if (ST.mode === 'worksheet') renderWorksheetView();
    else if (ST.mode === 'xray') renderXRayView();
  }

  async function renderReadView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var tok = ++ST.renderToken;
    st.innerHTML = '<div class="bst-pdf-stage"><div id="bst-pdf-box" class="bst-pdf-box"><canvas id="bst-cv"></canvas><div id="bst-tl" class="bst-textlayer"></div></div></div>';

    if (!ST.pdfBlob) {
      var fallbackTxt = await getPageText(ST.page);
      var box = document.getElementById('bst-pdf-box');
      if (box) {
        box.style.background = '#0f172a';
        box.style.width = '100%';
        box.innerHTML = '<div class="bst-prose" style="padding:16px">' + (fallbackTxt ? escHtml(fallbackTxt).replace(/\n/g, '<br>') : 'ملف PDF الأصلي غير محفوظ على هذا الجهاز.') + '</div>';
      }
      return;
    }

    try {
      var pdfjs = await getPdfJsLib();
      if (!ST.pdfDoc) {
        var ab = await ST.pdfBlob.arrayBuffer();
        ST.pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(ab) }).promise;
      }
      if (tok !== ST.renderToken) return;
      if (ST.pdfDoc.numPages && ST.pdfDoc.numPages !== ST.meta.totalPages) {
        ST.meta.totalPages = ST.pdfDoc.numPages;
        updateHeaderPage();
      }
      var pageObj = await ST.pdfDoc.getPage(Math.min(ST.page, ST.pdfDoc.numPages));
      if (tok !== ST.renderToken) return;

      var baseVp = pageObj.getViewport({ scale: 1 });
      var availW = Math.max(280, (st.clientWidth || window.innerWidth || 360) - 24);
      var fitScale = (availW / baseVp.width) * ST.zoom;
      var vp = pageObj.getViewport({ scale: fitScale });
      var dpr = Math.min(window.devicePixelRatio || 1, 2);

      var cv = document.getElementById('bst-cv'), tl = document.getElementById('bst-tl');
      if (!cv || !tl) return;
      cv.width = Math.floor(vp.width * dpr);
      cv.height = Math.floor(vp.height * dpr);
      cv.style.width = Math.floor(vp.width) + 'px';
      cv.style.height = Math.floor(vp.height) + 'px';

      var c2 = cv.getContext('2d');
      c2.setTransform(dpr, 0, 0, dpr, 0, 0);
      await pageObj.render({ canvasContext: c2, viewport: vp }).promise;
      if (tok !== ST.renderToken) return;

      tl.style.width = Math.floor(vp.width) + 'px';
      tl.style.height = Math.floor(vp.height) + 'px';
      tl.innerHTML = '';
      var tc = await pageObj.getTextContent();
      var pageStrings = [];
      (tc.items || []).forEach(function (it) {
        if (!it.str) return;
        pageStrings.push(it.str);
        var sp = document.createElement('span');
        sp.textContent = it.str;
        var tx = (pdfjs.Util && pdfjs.Util.transform) ? pdfjs.Util.transform(vp.transform, it.transform) : null;
        if (tx) {
          var fh = Math.max(8, Math.hypot(tx[2], tx[3]));
          sp.style.left = tx[4] + 'px';
          sp.style.top = (tx[5] - fh) + 'px';
          sp.style.fontSize = fh + 'px';
        }
        tl.appendChild(sp);
      });
      if (pageStrings.length) {
        var joined = pageStrings.join(' ').replace(/\s+/g, ' ').trim();
        ST.pagesCache[ST.page] = joined;
        if (typeof BookStore !== 'undefined') BookStore.setPageText(ST.bookId, ST.page, joined);
        /* إعادة تقييم لغة الكتاب تلقائياً إذا كانت النصوص غير مستخرجة مسبقاً */
        if (!ST.meta.studyLangMode && !ST.meta.langAutoChecked) {
          ST.meta.langAutoChecked = true;
          var info = detectLangFromLocalData({ pages: [{ text: joined }] }, ST.rec);
          if (info.isForeign) {
            ST.langInfo = info;
            ST.meta.langInfo = info;
            ST.langMode = info.defaultMode;
          }
        }
      }
    } catch (e) {
      var errTxt = await getPageText(ST.page);
      var b = document.getElementById('bst-pdf-box');
      if (b) {
        b.style.background = '#0f172a';
        b.style.width = '100%';
        b.innerHTML = '<div class="bst-prose" style="padding:16px">' + (errTxt ? escHtml(errTxt).replace(/\n/g, '<br>') : ('تعذّر عرض الصفحة: ' + escHtml(e.message))) + '</div>';
      }
    }
  }

  function renderLessonBarHtml() {
    var opts = ST.flatLessons.map(function (l, idx) {
      var t = cleanDisplayTitle(l.title, l.startPage, l.endPage, 'القسم ' + (idx + 1));
      var rngSuffix = /\(ص\s*\d+/.test(t) ? '' : (' (ص ' + l.startPage + '–' + l.endPage + ')');
      return '<option value="' + idx + '"' + (idx === ST.lessonIdx ? ' selected' : '') + '>' + escHtml((idx + 1) + '. ' + t + rngSuffix) + '</option>';
    }).join('');
    return '<div class="bst-lbar">' +
      '<button type="button" onclick="BstStepLesson(-1)" aria-label="الدرس السابق">‹</button>' +
      '<select onchange="BstPickLesson(this.value)">' + opts + '</select>' +
      '<button type="button" onclick="BstStepLesson(1)" aria-label="الدرس التالي">›</button>' +
    '</div>';
  }

  function renderTocView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var flatIdx = 0;
    st.innerHTML = (ST.toc || []).map(function (u) {
      var uTitle = cleanDisplayTitle(u.unit, null, null, 'فهرس الكتاب');
      return '<div class="bst-toc-u"><div class="bst-toc-uh">' + escHtml(uTitle) + ' (' + (u.lessons ? u.lessons.length : 0) + ')</div>' +
        (u.lessons || []).map(function (l) {
          var idx = flatIdx++;
          var isCur = idx === ST.lessonIdx;
          var lTitle = cleanDisplayTitle(l.title, l.startPage, l.endPage, 'القسم ' + (idx + 1));
          return '<div class="bst-toc-l' + (isCur ? ' cur' : '') + '" onclick="BstOpenLesson(' + idx + ',\'study\')">' +
            '<div style="flex:1;min-width:0"><b style="display:block;font-size:13px;color:#f8fafc;white-space:normal;line-height:1.5">' + escHtml(lTitle) + '</b>' +
            '<small style="color:#94a3b8;font-size:11px">ص ' + l.startPage + ' – ' + l.endPage + '</small></div>' +
            '<button type="button" class="bst-cite" onclick="event.stopPropagation();BstJumpPage(' + l.startPage + ')">اقرأ</button>' +
            '<button type="button" class="bst-cite" onclick="event.stopPropagation();BstOpenLesson(' + idx + ',\'worksheet\')">أسئلة</button>' +
          '</div>';
        }).join('') + '</div>';
    }).join('');
  }

  /* --- تقسيم صفحات الشرح بشكل ديناميكي دون فرض سقف 4 صفحات --- */
  function splitStudyIntoPages(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) return { pages: [], podcast: '' };
    var podParts = [];
    txt = txt.replace(/\[PODCAST\]([\s\S]*?)\[\/PODCAST\]/gi, function (_, inner) {
      if (inner && inner.trim()) podParts.push(inner.trim());
      return '';
    }).trim();

    var rawPages = txt.split(/\n\s*-{3,}\s*PAGE[^\n]*-{0,3}\s*\n/i).map(function (x) { return x.trim(); }).filter(Boolean);
    var outPages = [];
    if (rawPages.length >= 2) {
      rawPages.forEach(function (pg) {
        if (pg.length > 3600) {
          var sub = pg.split(/(?=^##\s+)/m).map(function (x) { return x.trim(); }).filter(Boolean);
          if (sub.length >= 2) {
            var buf = '';
            sub.forEach(function (sec) {
              if (buf && (buf.length + sec.length) > 2200) { outPages.push(buf.trim()); buf = sec; }
              else buf = buf ? (buf + '\n\n' + sec) : sec;
            });
            if (buf.trim()) outPages.push(buf.trim());
            return;
          }
        }
        outPages.push(pg);
      });
    } else {
      var byH2 = txt.split(/(?=^##\s+)/m).map(function (x) { return x.trim(); }).filter(Boolean);
      if (byH2.length >= 2) {
        var b = '';
        byH2.forEach(function (sec) {
          if (b && (b.length + sec.length) > 1900) { outPages.push(b.trim()); b = sec; }
          else b = b ? (b + '\n\n' + sec) : sec;
        });
        if (b.trim()) outPages.push(b.trim());
      } else {
        outPages = [txt];
      }
    }
    return { pages: outPages, podcast: podParts.join('\n\n') };
  }

  function formatStudyPageHtml(mdText) {
    ST.studyNotes = [];
    var src = repairLatex(String(mdText || '').trim());
    var maths = [];
    src = src.replace(/\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]/g, function (m) {
      var id = maths.length;
      maths.push(m);
      return '\n@@BSPMATH_' + id + '@@\n';
    });
    var blocks = [];
    src = src.replace(/\[(انتبه|امتحاني|احفظ|سجل_سؤال)\]([\s\S]*?)\[\/\1\]/g, function (_, tag, inner) {
      var id = blocks.length;
      blocks.push({ tag: tag, text: inner.trim() });
      return '\n@@BSPBOX_' + id + '@@\n';
    });

    var lines = src.split(/\r?\n/);
    var out = [], inUl = false;
    function closeUl() { if (inUl) { out.push('</ul>'); inUl = false; } }

    function inlineFmt(t) {
      var restored = String(t || '').replace(/@@BSPMATH_(\d+)@@/g, function (_, k) { return maths[parseInt(k, 10)] || ''; });
      return formatInlineWithMath(restored, true, function (e) {
        return e
          .replace(/==([^\n=]{2,200})==/g, '<mark class="bsp-hl-y">$1</mark>')
          .replace(/!!([^\n!]{2,220})!!/g, '<mark class="bsp-hl-r">$1</mark>')
          .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      });
    }

    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (!ln) { closeUl(); continue; }
      var mm = /^@@BSPMATH_(\d+)@@$/.exec(ln);
      if (mm) { closeUl(); out.push('<div class="bp-math-box" dir="ltr">' + escHtml(maths[parseInt(mm[1], 10)]) + '</div>'); continue; }
      var bm = /^@@BSPBOX_(\d+)@@$/.exec(ln);
      if (bm) {
        closeUl();
        var b = blocks[parseInt(bm[1], 10)];
        if (b) {
          var cls = 'bsp-box-tip', title = 'ملاحظة — انتبه هنا';
          if (b.tag === 'امتحاني') { cls = 'bsp-box-exam'; title = 'فقرة امتحانية حرجة (مهم جداً)'; }
          else if (b.tag === 'احفظ') { cls = 'bsp-box-mem'; title = 'للحفظ والتركيز (تعريف / قاعدة)'; }
          else if (b.tag === 'سجل_سؤال') { cls = 'bsp-box-q'; title = 'سجّل عندك في الدفتر (أسئلة مهمة)'; }
          var noteIdx = ST.studyNotes.length;
          ST.studyNotes.push(b.text.replace(/@@BSPMATH_(\d+)@@/g, function (_, k) { return maths[parseInt(k, 10)] || ''; }));
          out.push(
            '<div class="bsp-box ' + cls + '">' +
              '<div class="bsp-box-lbl"><span>' + title + '</span>' +
              '<button type="button" class="bsp-copy-mini" onclick="BstCopyNote(' + noteIdx + ')">نسخ</button></div>' +
              '<div>' + inlineFmt(b.text).replace(/\n/g, '<br>') + '</div>' +
            '</div>'
          );
        }
        continue;
      }
      if (/^###\s+/.test(ln)) { closeUl(); out.push('<h3>' + inlineFmt(ln.replace(/^###\s+/, '')) + '</h3>'); continue; }
      if (/^##?\s+/.test(ln)) { closeUl(); out.push('<h2>' + inlineFmt(ln.replace(/^##?\s+/, '')) + '</h2>'); continue; }
      if (/^[-*•]\s+/.test(ln)) {
        if (!inUl) { out.push('<ul>'); inUl = true; }
        out.push('<li>' + inlineFmt(ln.replace(/^[-*•]\s+/, '')) + '</li>');
        continue;
      }
      closeUl();
      out.push('<p>' + inlineFmt(ln) + '</p>');
    }
    closeUl();
    return '<div class="bsp-prose" style="--bsp-fs:' + (ST.studyFs || 15) + 'px">' + out.join('') + '</div>';
  }

  /* ============================================================================
     البودكاست الصوتي الحقيقي عبر GeminiTTS — منع التراجع الصامت لصوت المتصفح
  ============================================================================ */
  function cleanTextForPodcast(t) {
    var base = (typeof MathRender !== 'undefined' && MathRender.stripLatexForSpeech)
      ? MathRender.stripLatexForSpeech(t)
      : String(t || '');
    return base
      .replace(/-{3,}\s*PAGE[^\n]*-{0,3}/gi, ' . ننتقل الآن إلى الصفحة التالية . ')
      .replace(/\[\/?(انتبه|امتحاني|احفظ|سجل_سؤال|PODCAST)\]/gi, ' ')
      .replace(/\[ص\.?\s*(\d+)\]/g, ' في صفحة $1 ')
      .replace(/[#*_`=~!>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fmtPodSec(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(s / 60);
    return m + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  function getPodcastStatusHtml() {
    var cfg = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getConfig) ? GeminiTTS.getConfig() : { model: 'gemini-3.8-flash-lite-tts', voice: 'Charon' };
    var info = (typeof GeminiTTS !== 'undefined' && GeminiTTS.statusInfo) ? GeminiTTS.statusInfo() : { ready: false, mode: 'fallback' };
    var speeds = [0.8, 1.0, 1.25, 1.5];
    var errHtml = ST.podError
      ? '<div id="bsp-pod-err" class="bsp-pod-err">' +
          '<div class="bsp-pod-err-txt"><b>تعذّر تشغيل GeminiTTS:</b> ' + escHtml(ST.podError) +
          (ST.podErrorDetail ? '<div class="bsp-pod-err-det">' + escHtml(ST.podErrorDetail) + '</div>' : '') + '</div>' +
          '<div class="bsp-pod-err-acts">' +
            '<button type="button" class="bsp-chip prim" onclick="BstOpenVoiceSettings()">إعدادات الصوت والمفتاح</button>' +
            '<button type="button" class="bsp-chip" onclick="BstTogglePodcast()">إعادة المحاولة</button>' +
            '<button type="button" class="bsp-chip" onclick="BstPlayPodcastBrowserManual()">تشغيل بصوت المتصفح (أوفلاين)</button>' +
          '</div>' +
        '</div>'
      : '';

    var spinHtml = ST.podGenerating
      ? '<span class="bsp-pod-spin" aria-hidden="true"></span>'
      : ((ST.podPlaying && !ST.podPaused) ? (typeof uiIcon === 'function' ? uiIcon('stop', 16) : '⏸') : (typeof uiIcon === 'function' ? uiIcon('play', 16) : '▶'));

    var subLine = ST.podStatusMsg || (
      ST.podGenerating ? ('جارٍ توليد الصوت عبر GeminiTTS (' + cfg.voice + ')…')
      : (ST.podPlaying && !ST.podPaused ? ((ST.podUsingBrowser ? 'صوت المتصفح (اختيار يدوي) · ' : 'GeminiTTS (' + (ST.podVoice || cfg.voice) + ') · ') + 'مقطع ' + Math.min(ST.podChunkIdx + 1, Math.max(1, ST.podChunks.length)) + '/' + Math.max(1, ST.podChunks.length))
      : (ST.podPaused ? ('متوقف مؤقتاً عند ' + fmtPodSec(ST.podCurSec) + ' · مقطع ' + (ST.podChunkIdx + 1) + '/' + Math.max(1, ST.podChunks.length))
      : (info.ready ? ('جاهز · GeminiTTS · ' + cfg.voice + ' (' + cfg.model.replace('gemini-', '') + ')') : 'GeminiTTS غير مُعدّ — أضف المفتاح من الإعدادات')))
    );

    return '<div id="bsp-pod-bar" class="bsp-pod' + (ST.podPlaying && !ST.podPaused ? ' playing' : '') + (ST.podGenerating ? ' loading' : '') + '">' +
      '<div class="bsp-pod-top">' +
        '<button id="bsp-pod-play" type="button" class="bsp-pod-btn" onclick="BstTogglePodcast()" aria-label="تشغيل البودكاست">' + spinHtml + '</button>' +
        '<div class="bsp-pod-info">' +
          '<b style="display:flex;align-items:center;gap:6px">' + (typeof renderOsIcon === 'function' ? renderOsIcon('lib-audio', { size: 22 }) : '') + 'بودكاست الدرس الصوتي <span class="bsp-pod-eng">' + (ST.podUsingBrowser ? 'متصفح' : 'GeminiTTS') + '</span></b>' +
          '<small id="bsp-pod-st">' + escHtml(subLine) + '</small>' +
        '</div>' +
        '<button type="button" class="bsp-chip" onclick="BstStopPodcast()">إيقاف</button>' +
      '</div>' +
      '<div class="bsp-pod-wave-wrap" aria-hidden="true"><canvas id="bsp-pod-wave" width="360" height="46"></canvas></div>' +
      '<div class="bsp-pod-prog-row">' +
        '<div class="bsp-pod-prog"><i id="bsp-pod-fill" style="width:' + Math.max(0, Math.min(100, ST.podProgPct || 0)) + '%"></i></div>' +
        '<span id="bsp-pod-time" class="bsp-pod-time">' + fmtPodSec(ST.podCurSec) + (ST.podDurSec > 0 ? (' / ' + fmtPodSec(ST.podDurSec)) : '') + '</span>' +
      '</div>' +
      '<div class="bsp-pod-speeds">' +
        speeds.map(function (sp) {
          return '<button type="button" class="bsp-spd' + (Math.abs(ST.podRate - sp) < 0.01 ? ' on' : '') + '" onclick="BstSetPodRate(' + sp + ')">' + sp + 'x</button>';
        }).join('') +
        '<button type="button" class="bsp-spd bsp-spd-set" onclick="BstOpenVoiceSettings()">' + (typeof uiIcon === 'function' ? uiIcon('headphones', 13) : '') + ' الصوت</button>' +
      '</div>' +
      errHtml +
    '</div>';
  }

  var _podWaveRaf = null;
  var _podWavePhase = 0;

  function stopPodWave() {
    if (_podWaveRaf && typeof window !== 'undefined' && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(_podWaveRaf);
    }
    _podWaveRaf = null;
  }

  function startPodWave() {
    stopPodWave();
    var cv = document.getElementById('bsp-pod-wave');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    var rectW = (cv.clientWidth || 320);
    var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    cv.width = Math.floor(rectW * dpr);
    cv.height = Math.floor(46 * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    function drawFrame() {
      var liveCv = document.getElementById('bsp-pod-wave');
      if (!liveCv || liveCv !== cv) { _podWaveRaf = null; return; }
      var w = rectW, h = 46, mid = h / 2;
      ctx.clearRect(0, 0, w, h);
      var active = !!(ST.podPlaying && !ST.podPaused);
      var busy = !!ST.podGenerating;
      _podWavePhase += active ? 0.14 : (busy ? 0.09 : 0.025);

      var bars = Math.max(24, Math.min(54, Math.floor(w / 7)));
      var gap = w / bars;
      for (var i = 0; i < bars; i++) {
        var norm = i / bars;
        var env = Math.sin(norm * Math.PI);
        var amp = active
          ? (4 + env * 14 * Math.abs(Math.sin(_podWavePhase + i * 0.42)) + 3 * Math.sin(_podWavePhase * 1.7 - i * 0.25))
          : (busy
            ? (3 + env * 8 * (0.5 + 0.5 * Math.sin(_podWavePhase + i * 0.5)))
            : (2.5 + env * 3.5 * (0.6 + 0.4 * Math.sin(_podWavePhase + i * 0.35))));
        amp = Math.max(2, Math.min(mid - 3, amp));
        var x = i * gap + gap * 0.28;
        var bw = Math.max(2.2, gap * 0.46);
        var g = ctx.createLinearGradient(0, mid - amp, 0, mid + amp);
        if (active) {
          g.addColorStop(0, '#fff2c2');
          g.addColorStop(0.5, '#e7be6b');
          g.addColorStop(1, '#6da8e4');
        } else {
          g.addColorStop(0, 'rgba(231,190,107,0.72)');
          g.addColorStop(1, 'rgba(109,168,228,0.48)');
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, mid - amp, bw, amp * 2);
      }
      if (typeof window !== 'undefined' && window.requestAnimationFrame && (active || busy || ST.mode === 'study')) {
        _podWaveRaf = window.requestAnimationFrame(drawFrame);
      } else {
        _podWaveRaf = null;
      }
    }
    drawFrame();
  }

  function getMiniPodcastHtml() {
    var cfg = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getConfig) ? GeminiTTS.getConfig() : { model: 'gemini-3.8-flash-lite-tts', voice: 'Charon' };
    var info = (typeof GeminiTTS !== 'undefined' && GeminiTTS.statusInfo) ? GeminiTTS.statusInfo() : { ready: false };
    var isPlay = !!(ST.podPlaying && !ST.podPaused);
    var icon = ST.podGenerating
      ? '<span class="bsp-pod-spin" aria-hidden="true"></span>'
      : (isPlay ? '⏸' : '▶');
    var label = ST.podError
      ? 'تنبيه GeminiTTS — اضغط للتفاصيل'
      : (ST.podGenerating
        ? ('جارٍ التوليد (' + cfg.voice + ')…')
        : (isPlay
          ? ((ST.podUsingBrowser ? 'المتصفح' : (ST.podVoice || cfg.voice)) + ' · ' + fmtPodSec(ST.podCurSec))
          : (ST.podPaused
            ? ('متوقف مؤقتاً · ' + fmtPodSec(ST.podCurSec))
            : (info.ready ? ('بودكاست الدرس · ' + cfg.voice) : 'بودكاست GeminiTTS · أضف المفتاح'))));
    return '<div id="bsp-pod-mini" class="bsp-pod-mini' + (isPlay ? ' playing' : '') + (ST.podError ? ' has-err' : '') + '">' +
      '<button type="button" id="bsp-pod-mini-play" class="bsp-mini-play" onclick="BstTogglePodcast()" aria-label="تشغيل أو إيقاف البودكاست">' + icon + '</button>' +
      '<button type="button" class="bsp-mini-body" onclick="BstOpenPodcastSheet()" aria-label="توسيع مشغل البودكاست">' +
        '<span class="bsp-mini-row">' +
          '<b id="bsp-pod-mini-st">' + escHtml(label) + '</b>' +
          '<span class="bsp-mini-spd">' + (ST.podRate || 1) + 'x</span>' +
        '</span>' +
        '<span class="bsp-mini-track"><i id="bsp-pod-mini-fill" style="width:' + Math.max(0, Math.min(100, ST.podProgPct || 0)) + '%"></i></span>' +
      '</button>' +
      '<button type="button" class="bsp-mini-exp" onclick="BstOpenPodcastSheet()" title="توسيع المشغّل الكامل" aria-label="توسيع المشغّل الكامل">⤢</button>' +
    '</div>';
  }

  function updatePodUi() {
    var miniSlot = document.getElementById('bsp-pod-mini-slot');
    if (miniSlot) miniSlot.innerHTML = getMiniPodcastHtml();
    var wrap = document.getElementById('bsp-pod-slot');
    if (wrap) {
      wrap.innerHTML = getPodcastStatusHtml();
      startPodWave();
      return;
    }
    var bar = document.getElementById('bsp-pod-bar');
    var btn = document.getElementById('bsp-pod-play');
    var st = document.getElementById('bsp-pod-st');
    var fill = document.getElementById('bsp-pod-fill');
    var tm = document.getElementById('bsp-pod-time');
    if (bar) {
      bar.classList.toggle('playing', !!(ST.podPlaying && !ST.podPaused));
      bar.classList.toggle('loading', !!ST.podGenerating);
    }
    if (btn) btn.innerHTML = ST.podGenerating ? '<span class="bsp-pod-spin"></span>' : ((ST.podPlaying && !ST.podPaused) ? '⏸' : '▶');
    if (st && ST.podStatusMsg) st.textContent = ST.podStatusMsg;
    if (fill) fill.style.width = Math.max(0, Math.min(100, ST.podProgPct || 0)) + '%';
    if (tm) tm.textContent = fmtPodSec(ST.podCurSec) + (ST.podDurSec > 0 ? (' / ' + fmtPodSec(ST.podDurSec)) : '');
    if (document.getElementById('bsp-pod-wave')) startPodWave();
  }

  global.BstOpenPodcastSheet = function () {
    openSheet('بودكاست الدرس الصوتي · GeminiTTS', '<div id="bsp-pod-slot">' + getPodcastStatusHtml() + '</div>');
    startPodWave();
  };

  function stopPodcastNow(keepError) {
    stopPodWave();
    ST.podToken++;
    ST.podPlaying = false;
    ST.podPaused = false;
    ST.podGenerating = false;
    ST.podUsingBrowser = false;
    ST.podChunkIdx = 0;
    ST.podProgPct = 0;
    ST.podCurSec = 0;
    ST.podDurSec = 0;
    ST.podStatusMsg = '';
    if (!keepError) { ST.podError = ''; ST.podErrorDetail = ''; }
    try { if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop(); } catch (e) {}
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
    updatePodUi();
  }

  function describeTtsError(err) {
    var msg = String((err && err.message) || err || '').trim();
    if (/NO_GEMINI_KEY|لا يوجد مفتاح|not-configured/i.test(msg)) {
      return { title: 'مفتاح Gemini غير مضاف أو البوابة السحابية غير مفعّلة', detail: 'أضف مفتاح Gemini (Google AI Studio) في إعدادات الصوت أو فعّل ai-gateway.' };
    }
    if (/401|403|API_KEY_INVALID|permission/i.test(msg)) {
      return { title: 'مفتاح Gemini مرفوض أو لا يملك صلاحية TTS', detail: msg };
    }
    if (/429|quota|rate/i.test(msg)) {
      return { title: 'تجاوزت حصة الاستخدام المؤقتة في Gemini (429)', detail: 'انتظر دقيقة ثم أعد المحاولة أو جرّب نموذج Flash-Lite.' };
    }
    if (/abort|timeout|مهلة/i.test(msg)) {
      return { title: 'انتهت مهلة توليد الصوت عبر GeminiTTS', detail: 'تحقق من استقرار الإنترنت أو VPN ثم أعد المحاولة.' };
    }
    if (/Failed to fetch|NetworkError|network/i.test(msg)) {
      return { title: 'تعذّر الوصول إلى خادم Gemini', detail: 'تحقق من اتصال الإنترنت أو VPN أو فعّل بوابة ai-gateway.' };
    }
    return { title: msg || 'فشل توليد الصوت عبر GeminiTTS', detail: 'لم يتم التحويل تلقائياً لصوت المتصفح.' };
  }

  async function runGeminiPodcastFromChunk(startIdx) {
    if (typeof GeminiTTS === 'undefined') {
      ST.podError = 'محرك GeminiTTS غير محمّل في التطبيق';
      ST.podErrorDetail = 'أعد تحميل التطبيق أو حدّث الكاش من الإعدادات.';
      updatePodUi();
      return;
    }
    var cfg = GeminiTTS.getConfig();
    var tok = ++ST.podToken;
    var hasLatin = /[A-Za-z]{3,}/.test(ST.podScript);
    var stylePrompt = (typeof GEMINI_TTS_STYLES !== 'undefined' && GEMINI_TTS_STYLES[cfg.styleKey])
      ? GEMINI_TTS_STYLES[cfg.styleKey].prompt
      : 'Speak in clear, articulate Modern Standard Arabic like a calm university professor.';
    if (hasLatin && stylePrompt) {
      stylePrompt += ' Pronounce embedded foreign terms and sentences accurately in their original language.';
    }

    ST.podError = ''; ST.podErrorDetail = '';
    ST.podUsingBrowser = false;
    ST.podVoice = cfg.voice;
    ST.podModel = cfg.model;
    ST.podChunkIdx = Math.max(0, startIdx || 0);

    async function playIdx(idx) {
      if (tok !== ST.podToken) return;
      if (idx >= ST.podChunks.length) {
        stopPodcastNow();
        ST.podStatusMsg = 'اكتمل تشغيل بودكاست الدرس ✓';
        updatePodUi();
        return;
      }
      ST.podChunkIdx = idx;
      ST.podGenerating = true;
      ST.podPlaying = true;
      ST.podPaused = false;
      ST.podStatusMsg = 'جارٍ توليد الصوت عبر GeminiTTS (مقطع ' + (idx + 1) + ' من ' + ST.podChunks.length + ' · صوت ' + cfg.voice + ')…';
      ST.podProgPct = Math.round((idx / Math.max(1, ST.podChunks.length)) * 100);
      updatePodUi();

      try {
        var res = await GeminiTTS.synthesizeToBlob(ST.podChunks[idx], {
          model: cfg.model,
          voice: cfg.voice,
          voice2: cfg.voice2,
          styleKey: cfg.styleKey,
          stylePrompt: stylePrompt,
          maxLen: Math.max(2200, ST.podChunks[idx].length + 40),
          timeoutMs: 45000
        });
        if (tok !== ST.podToken) return;
        ST.podGenerating = false;
        ST.podModel = res.model || cfg.model;
        ST.podStatusMsg = 'GeminiTTS · ' + cfg.voice + ' · مقطع ' + (idx + 1) + ' من ' + ST.podChunks.length + (res.cached ? ' (محفوظ)' : '');
        updatePodUi();

        GeminiTTS.playBlobAtTime(res.blob, {
          rate: ST.podRate || 1.0,
          onTimeUpdate: function (cur, dur) {
            if (tok !== ST.podToken) return;
            ST.podCurSec = cur;
            ST.podDurSec = dur;
            var frac = dur > 0 ? Math.min(1, cur / dur) : 0;
            ST.podProgPct = Math.round(((idx + frac) / Math.max(1, ST.podChunks.length)) * 100);
            var fill = document.getElementById('bsp-pod-fill');
            var tm = document.getElementById('bsp-pod-time');
            var mFill = document.getElementById('bsp-pod-mini-fill');
            var mSt = document.getElementById('bsp-pod-mini-st');
            if (fill) fill.style.width = ST.podProgPct + '%';
            if (tm) tm.textContent = fmtPodSec(cur) + (dur > 0 ? (' / ' + fmtPodSec(dur)) : '');
            if (mFill) mFill.style.width = ST.podProgPct + '%';
            if (mSt) mSt.textContent = (ST.podVoice || cfg.voice) + ' · ' + fmtPodSec(cur) + (dur > 0 ? (' / ' + fmtPodSec(dur)) : '');
          }
        }, function (ok) {
          if (tok !== ST.podToken) return;
          if (!ok) {
            stopPodcastNow(true);
            ST.podError = 'تعذّر تشغيل المقطع الصوتي في هذا المتصفح';
            ST.podErrorDetail = 'تأكد من عدم كتم الصوت ومن إذن التشغيل التلقائي ثم أعد المحاولة.';
            updatePodUi();
            return;
          }
          playIdx(idx + 1);
        });
      } catch (err) {
        if (tok !== ST.podToken) return;
        var desc = describeTtsError(err);
        stopPodcastNow(true);
        ST.podError = desc.title;
        ST.podErrorDetail = desc.detail;
        updatePodUi();
      }
    }

    await playIdx(ST.podChunkIdx);
  }

  /* تشغيل يدوي بصوت المتصفح فقط عند نقر المستخدم الصريح */
  function runManualBrowserPodcast() {
    if (typeof speechSynthesis === 'undefined') return toast('المتصفح لا يدعم القراءة الصوتية');
    var script = cleanTextForPodcast(ST.podScript);
    if (!script) return toast('ولّد صفحات الشرح أولاً لتشغيل البودكاست');
    stopPodcastNow();
    ST.podChunks = (script.match(/[^.،؛!?\n]{1,200}[.،؛!?\n]?/g) || [script]).map(function (c) { return c.trim(); }).filter(Boolean);
    ST.podChunkIdx = 0;
    ST.podUsingBrowser = true;
    ST.podPlaying = true;
    ST.podPaused = false;
    var tok = ++ST.podToken;
    var voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : [];
    var arVoice = voices.find(function (v) { return /^ar/i.test(v.lang || ''); }) || null;
    updatePodUi();

    function speakNext() {
      if (tok !== ST.podToken || !ST.podPlaying || !ST.podUsingBrowser) return;
      if (ST.podChunkIdx >= ST.podChunks.length) { stopPodcastNow(); return; }
      ST.podProgPct = Math.round((ST.podChunkIdx / Math.max(1, ST.podChunks.length)) * 100);
      ST.podStatusMsg = 'صوت المتصفح (يدوي) · مقطع ' + (ST.podChunkIdx + 1) + ' من ' + ST.podChunks.length;
      updatePodUi();
      var u = new SpeechSynthesisUtterance(ST.podChunks[ST.podChunkIdx].trim());
      u.lang = (arVoice && arVoice.lang) || 'ar-SA';
      if (arVoice) u.voice = arVoice;
      u.rate = ST.podRate || 1.0;
      u.onend = function () { if (tok === ST.podToken) { ST.podChunkIdx++; speakNext(); } };
      u.onerror = function () { if (tok === ST.podToken) stopPodcastNow(); };
      speechSynthesis.speak(u);
    }
    speakNext();
  }

  global.BstPlayPodcastBrowserManual = function () {
    runManualBrowserPodcast();
  };

  global.BstOpenVoiceSettings = function () {
    stopPodcastNow();
    persistResume();
    forceCloseOv();
    if (typeof global.JMT_SET_TAB !== 'undefined') global.JMT_SET_TAB = 'ai';
    if (typeof go === 'function') go('set');
    setTimeout(function () {
      var el = document.getElementById('jm-gem-card') || document.getElementById('jm-tts-st');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 180);
  };

  global.BstStopPodcast = function () { stopPodcastNow(); };

  global.BstSetPodRate = function (rate) {
    ST.podRate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
    if (ST.podUsingBrowser && ST.podPlaying && !ST.podPaused) {
      try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
      var idx = ST.podChunkIdx;
      ST.podToken++;
      var tok = ST.podToken;
      ST.podChunkIdx = idx;
      var voices = (typeof speechSynthesis !== 'undefined' && speechSynthesis.getVoices) ? speechSynthesis.getVoices() : [];
      var arVoice = voices.find(function (v) { return /^ar/i.test(v.lang || ''); }) || null;
      (function next() {
        if (tok !== ST.podToken || !ST.podPlaying) return;
        if (ST.podChunkIdx >= ST.podChunks.length) { stopPodcastNow(); return; }
        var u = new SpeechSynthesisUtterance(ST.podChunks[ST.podChunkIdx].trim());
        u.lang = (arVoice && arVoice.lang) || 'ar-SA';
        if (arVoice) u.voice = arVoice;
        u.rate = ST.podRate;
        u.onend = function () { if (tok === ST.podToken) { ST.podChunkIdx++; next(); } };
        u.onerror = function () { if (tok === ST.podToken) stopPodcastNow(); };
        speechSynthesis.speak(u);
      })();
    } else if (typeof GeminiTTS !== 'undefined' && GeminiTTS.setPlaybackRate) {
      GeminiTTS.setPlaybackRate(ST.podRate);
    }
    updatePodUi();
  };

  global.BstPodSpeed = function () {
    var rates = [0.8, 1.0, 1.25, 1.5];
    var i = rates.indexOf(ST.podRate);
    global.BstSetPodRate(rates[(i + 1) % rates.length]);
  };

  global.BstTogglePodcast = function () {
    if (ST.podGenerating) {
      stopPodcastNow();
      return;
    }
    /* إيقاف مؤقت / استئناف حقيقي دون إعادة من البداية */
    if (ST.podPlaying && !ST.podPaused) {
      if (ST.podUsingBrowser) {
        ST.podToken++;
        ST.podPaused = true;
        try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
      } else if (typeof GeminiTTS !== 'undefined' && GeminiTTS.pause) {
        var ps = GeminiTTS.pause();
        ST.podCurSec = ps.currentTime || ST.podCurSec;
        ST.podDurSec = ps.duration || ST.podDurSec;
        ST.podPaused = true;
      }
      ST.podStatusMsg = 'متوقف مؤقتاً عند ' + fmtPodSec(ST.podCurSec);
      updatePodUi();
      return;
    }
    if (ST.podPlaying && ST.podPaused) {
      if (ST.podUsingBrowser) {
        ST.podPaused = false;
        global.BstSetPodRate(ST.podRate);
        return;
      }
      if (typeof GeminiTTS !== 'undefined' && GeminiTTS.resume && GeminiTTS.resume()) {
        ST.podPaused = false;
        ST.podStatusMsg = 'GeminiTTS · ' + (ST.podVoice || 'Charon') + ' · مقطع ' + (ST.podChunkIdx + 1) + ' من ' + Math.max(1, ST.podChunks.length);
        updatePodUi();
        return;
      }
      runGeminiPodcastFromChunk(ST.podChunkIdx);
      return;
    }

    var script = cleanTextForPodcast(ST.podScript);
    if (!script) return toast('ولّد صفحات الشرح أولاً لتشغيل البودكاست');

    /* التحقق الصريح من GeminiTTS — منع التراجع الصامت لصوت المتصفح */
    if (typeof GeminiTTS === 'undefined' || !GeminiTTS.isActive || !GeminiTTS.isActive()) {
      var cfg = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getConfig) ? GeminiTTS.getConfig() : { engine: 'gemini' };
      ST.podError = cfg.engine === 'browser'
        ? 'محرك الصوت مضبوط حالياً على «صوت المتصفح» في الإعدادات'
        : 'مفتاح Gemini غير مضاف والبوابة السحابية (ai-gateway) غير مفعّلة';
      ST.podErrorDetail = cfg.engine === 'browser'
        ? 'اختر «أصوات Gemini الحديثة» في الإعدادات لتشغيل البودكاست بأصوات Gemini، أو اضغط الزر أدناه لتشغيل صوت المتصفح يدوياً.'
        : 'أضف مفتاح Gemini (Google AI Studio) من زر الإعدادات أدناه، أو اضغط يدوياً للتشغيل بصوت المتصفح أوفلاين.';
      updatePodUi();
      return;
    }

    ST.podChunks = GeminiTTS.splitTextIntoChunks ? GeminiTTS.splitTextIntoChunks(script, 1400) : [script];
    runGeminiPodcastFromChunk(0);
  };

  /* --- الشرح الأكاديمي الديناميكي متعدد الدفعات (بدون سقف 4 صفحات!) --- */
  async function callGeminiNativeStudy(fileUri, sysPrompt, userPrompt, maxOut) {
    var gemKey = getLs('JMT_K_gemini');
    if (!gemKey || !fileUri) return '';
    var gModels = [getLs('JMT_M_gemini') || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']
      .filter(function (m, i, a) { return m && a.indexOf(m) === i; });
    for (var i = 0; i < gModels.length; i++) {
      checkCancelled();
      try {
        var payload = {
          system_instruction: { parts: [{ text: sysPrompt }] },
          contents: [{ role: 'user', parts: [
            { file_data: { mime_type: 'application/pdf', file_uri: fileUri } },
            { text: userPrompt }
          ]}],
          generationConfig: { temperature: 0.28, maxOutputTokens: Number(maxOut) || 16384 }
        };
        var baseEndpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gModels[i]) + ':generateContent';
        var r = await readerFetch(baseEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
          body: JSON.stringify(payload)
        }, 45000);
        var j = await r.json().catch(function () { return {}; });
        if (r.ok && j.candidates && j.candidates[0] && j.candidates[0].content) {
          var cand = j.candidates[0];
          var txt = cand.content.parts.map(function (p) { return p.text || ''; }).join('\n').trim();
          if (cand.finishReason === 'MAX_TOKENS' && !ST.opCancelled) {
            var contPayload = {
              system_instruction: { parts: [{ text: sysPrompt }] },
              contents: [
                { role: 'user', parts: [{ file_data: { mime_type: 'application/pdf', file_uri: fileUri } }, { text: userPrompt }] },
                { role: 'model', parts: [{ text: txt }] },
                { role: 'user', parts: [{ text: 'أكمل الشرح مباشرة من حيث توقف دون إعادة ما سبق ودون اختصار.' }] }
              ],
              generationConfig: { temperature: 0.25, maxOutputTokens: 12288 }
            };
            var cr = await readerFetch(baseEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gemKey },
              body: JSON.stringify(contPayload)
            }, 45000);
            var cj = await cr.json().catch(function () { return {}; });
            if (cr.ok && cj.candidates && cj.candidates[0] && cj.candidates[0].content) {
              txt += '\n' + cj.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('\n').trim();
            }
          }
          return txt;
        }
        if (r.status === 401 || r.status === 403) break;
      } catch (e) {
        if (e && (e.isCancel || isReaderNetErr(e))) throw e;
      }
    }
    return '';
  }

  function buildStudySysPrompt(langMode, chunkStart, chunkEnd, isLastChunk, totalChunks) {
    var lm = getLangModeInfo(langMode);
    var span = Math.max(1, chunkEnd - chunkStart + 1);
    var minPages = Math.max(2, span);
    return 'أنت محاضر جامعي ومصمم مذكرات أكاديمية شاملة. التزم بالصياغة العلمية المباشرة دون مقدمات ترحيبية أو تمثيل.\n' +
      lm.promptRule + '\n' +
      'قواعد التغطية والتنسيق الإلزامية:\n' +
      '1. لا يوجد أي سقف ثابت من 4 صفحات! اشرح محتوى الصفحات ص ' + chunkStart + ' إلى ص ' + chunkEnd + ' شرحاً وافياً وعميقاً يتناسب طردياً مع كثافة المادة (على الأقل ' + minPages + ' صفحات شرح منظمة لهذه الدفعة إن كانت المادة غنية). غطِّ كل فقرة، تعريف، قانون، جدول، معادلة، مثال، وتصنيف دون إسقاط أي تفصيل علمي مهم.\n' +
      '2. افصل بين كل صفحة شرح والتي تليها بسطر يحتوي فقط على: ---PAGE---\n' +
      '3. ابدأ كل صفحة بعنوان رئيسي ## واشرح بتسلسل منطقي مع توثيق كل فكرة بـ [ص X].\n' +
      '4. اكتب جميع المعادلات الرياضية داخل $...$ أو $$...$$ والتفاعلات والصيغ الكيميائية داخل $\\ce{...}$ أو $\\text{...}$.\n' +
      '5. استخدم الوسوم الملونة بدقة:\n' +
      '   - داخل السطر: المصطلحات الجوهرية للحفظ بين ==هكذا== والنقاط الامتحانية الحرجة بين !!هكذا!!\n' +
      '   - صندوق ملاحظة عملية: [انتبه]...[/انتبه]\n' +
      '   - صندوق فكرة امتحانية حرجة: [امتحاني]...[/امتحاني]\n' +
      '   - صندوق تعريف/قانون للحفظ: [احفظ]...[/احفظ]\n' +
      (isLastChunk
        ? ('6. في آخر صفحة فقط ضع عنوان ## سجّل عندك في الدفتر (أهم الأسئلة والفقرات) ومعه صندوق [سجل_سؤال]...[/سجل_سؤال] يحتوي أسئلة امتحانية مركّزة وإجاباتها المختصرة للنقل الكتابي.\n' +
           '7. في نهاية الرد بالكامل أضف نص بودكاست صوتي وافٍ (220–360 كلمة) يشرح خلاصة ' + (totalChunks > 1 ? 'الدرس كاملاً' : 'هذا النطاق') + ' شفهياً بوضوح محصوراً بين [PODCAST] و [/PODCAST].')
        : '6. هذه دفعة وسطية من الشرح؛ لا تُدرج نص البودكاست الصوتي ولا قسم «سجّل عندك في الدفتر» هنا — أكمل تغطية الصفحات المطلوبة فقط بدقة وتفصيل.');
  }

  function makeLessonChunks(startP, endP, chunkSize) {
    var sz = Math.max(2, chunkSize || 4);
    var out = [];
    for (var s = startP; s <= endP; s += sz) {
      out.push({ start: s, end: Math.min(endP, s + sz - 1) });
    }
    return out;
  }

  global.BstOpenStudySettings = function () {
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var hasSaved = false;
    var bd = document.getElementById('bst-study-bd');
    if (bd && bd.querySelector('.bsp-prose')) hasSaved = true;
    var lessonOpts = ST.flatLessons.map(function (l, idx) {
      var t = cleanDisplayTitle(l.title, l.startPage, l.endPage, 'القسم ' + (idx + 1));
      var rng = /\(ص\s*\d+/.test(t) ? '' : (' (ص ' + l.startPage + '–' + l.endPage + ')');
      return '<option value="' + idx + '"' + (idx === ST.lessonIdx ? ' selected' : '') + '>' + escHtml((idx + 1) + '. ' + t + rng) + '</option>';
    }).join('');
    var html =
      '<div class="bsp-set-sheet">' +
        '<div class="bsp-set-sec">' +
          '<label class="bsp-set-lbl">اختيار القسم / الدرس</label>' +
          '<select class="bsp-lang-select" style="width:100%" onchange="BstPickLesson(this.value);BstCloseSheet()">' + lessonOpts + '</select>' +
        '</div>' +
        '<div class="bsp-set-sec">' +
          '<label class="bsp-set-lbl">منهجية اللغة والترجمة</label>' +
          renderLangModeBar() +
        '</div>' +
        '<div class="bsp-set-sec">' +
          '<label class="bsp-set-lbl">القراءة والعرض</label>' +
          '<div class="bsp-set-grid">' +
            '<button type="button" class="bsp-chip" onclick="BstStudyFont(-1);BstOpenStudySettings()">A− تصغير الخط</button>' +
            '<button type="button" class="bsp-chip" onclick="BstStudyFont(1);BstOpenStudySettings()">A+ تكبير الخط</button>' +
            '<button type="button" class="bsp-chip' + (ST.studyTheme === 'paper' ? ' on' : '') + '" onclick="BstToggleStudyTheme();BstOpenStudySettings()">' + (typeof uiIcon === 'function' ? uiIcon(ST.studyTheme === 'paper' ? 'moon' : 'refs', 14) : '') + (ST.studyTheme === 'paper' ? 'وضع ليلي' : 'وضع ورقي') + '</button>' +
            '<button type="button" class="bsp-chip" onclick="BstCloseSheet();BstJumpPage(' + les.startPage + ')">عرض الأصل (PDF)</button>' +
          '</div>' +
        '</div>' +
        '<div class="bsp-set-sec">' +
          '<label class="bsp-set-lbl">دليل الألوان والرموز</label>' +
          '<div class="bsp-legend bsp-legend-sheet">' +
            '<span><i style="background:#ef4444"></i>امتحاني مهم جداً</span>' +
            '<span><i style="background:#eab308"></i>تعريف / للحفظ</span>' +
            '<span><i style="background:#3b82f6"></i>نصيحة وانتبه</span>' +
            '<span><i style="background:#22c55e"></i>سجّل سؤال بالدفتر</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn bsp-set-cta" onclick="BstCloseSheet();BstGenStudy()">' + (hasSaved ? 'تحديث الشرح الأكاديمي' : 'توليد صفحات الشرح') + '</button>' +
      '</div>';
    openSheet('إعدادات الدرس والقراءة', html);
  };

  async function renderStudyView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var tok = ++ST.renderToken;
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var cKey = expCacheKey(les.id, ST.langMode);
    var saved = null;
    if (typeof BookStore !== 'undefined') {
      saved = await BookStore.getLessonExp(ST.bookId, cKey).catch(function () { return null; });
      /* توافق خلفي مع الكتب العربية المخزّنة بالمفتاح القديم */
      if (!saved && ST.langMode === 'ar') {
        saved = await BookStore.getLessonExp(ST.bookId, les.id).catch(function () { return null; });
      }
    }
    if (tok !== ST.renderToken) return;
    var parsed = (saved && saved.content) ? splitStudyIntoPages(saved.content) : { pages: [], podcast: '' };
    var pages = parsed.pages;
    if (ST.studyPage >= pages.length) ST.studyPage = Math.max(0, pages.length - 1);
    ST.podScript = parsed.podcast || (saved && saved.content ? saved.content : '');

    var cleanTitle = cleanDisplayTitle(les.title, les.startPage, les.endPage, ST.meta.title);
    var span = Math.max(1, (les.endPage || 1) - (les.startPage || 1) + 1);
    var shortTitle = cleanTitle.length > 34 ? (cleanTitle.slice(0, 32) + '…') : cleanTitle;
    var compactBar =
      '<div class="bsp-compact-bar">' +
        '<button type="button" class="bsp-cb-nav" onclick="BstStepLesson(-1)" aria-label="القسم السابق"' + (ST.lessonIdx <= 0 ? ' disabled' : '') + '>‹</button>' +
        '<div class="bsp-cb-meta" onclick="BstOpenStudySettings()">' +
          '<b>' + escHtml(shortTitle) + '</b>' +
          '<small>ص ' + les.startPage + '–' + les.endPage + (pages.length ? (' · صفحة ' + (ST.studyPage + 1) + '/' + pages.length) : (' · ' + escHtml(getLangModeInfo(ST.langMode).short))) + '</small>' +
        '</div>' +
        '<button type="button" class="bsp-cb-nav" onclick="BstStepLesson(1)" aria-label="القسم التالي"' + (ST.lessonIdx >= ST.flatLessons.length - 1 ? ' disabled' : '') + '>›</button>' +
        '<button type="button" class="bsp-cb-set" onclick="BstOpenStudySettings()" aria-label="إعدادات الدرس">' + (typeof uiIcon === 'function' ? uiIcon('tools', 14) : '') + 'إعدادات</button>' +
      '</div>';

    if (!pages.length) {
      st.innerHTML = compactBar +
        '<article class="bsp-sheet bsp-sanctuary' + (ST.studyTheme === 'paper' ? ' paper' : '') + '">' +
          '<div class="bsp-sh-hd"><b>دفتر الشرح الأكاديمي</b><span>' + escHtml(getLangModeInfo(ST.langMode).label) + '</span></div>' +
          '<div id="bst-study-bd" class="bsp-sh-bd" style="display:flex;flex-direction:column;justify-content:center;gap:12px;color:#94a3b8;font-size:14px;line-height:1.9">' +
            '<p>اضغط <b>«توليد صفحات الشرح»</b> لإعداد شرح أكاديمي شامل يتناسب ديناميكياً مع حجم الدرس (' + span + ' ص أصلية) مع البودكاست الصوتي <b>GeminiTTS</b> ووضع <b>' + escHtml(getLangModeInfo(ST.langMode).label) + '</b>.</p>' +
            '<button type="button" class="btn" style="margin-top:6px" onclick="BstGenStudy()">توليد صفحات الشرح</button>' +
          '</div>' +
        '</article>';
      return;
    }

    var curPgIdx = ST.studyPage;
    var sheetHtml =
      '<article class="bsp-sheet bsp-sanctuary' + (ST.studyTheme === 'paper' ? ' paper' : '') + '">' +
        '<div class="bsp-sh-hd">' +
          '<b>' + escHtml(cleanTitle) + '</b>' +
          '<span class="bsp-pg-meta">ص ' + (curPgIdx + 1) + ' / ' + pages.length + ' · ' + escHtml(getLangModeInfo(ST.langMode).short) + '</span>' +
        '</div>' +
        '<div id="bst-study-bd" class="bsp-sh-bd">' + formatStudyPageHtml(pages[curPgIdx]) + '</div>' +
        '<div class="bsp-sh-ft">' +
          '<span>جامعتي OS · قراءة أكاديمية</span>' +
          '<span>المرجع: ص ' + les.startPage + '–' + les.endPage + '</span>' +
        '</div>' +
      '</article>';

    var pageNav = pages.length > 1
      ? '<div class="bsp-pnav">' +
          '<button type="button" onclick="BstStudyPageStep(-1)"' + (curPgIdx <= 0 ? ' disabled' : '') + '>‹ السابقة</button>' +
          '<div class="bsp-dots">' + pages.map(function (_, i) {
            return '<button type="button" class="bsp-dot' + (i === curPgIdx ? ' on' : '') + '" onclick="BstStudyPageGo(' + i + ')">' + (i + 1) + '</button>';
          }).join('') + '</div>' +
          '<button type="button" onclick="BstStudyPageStep(1)"' + (curPgIdx >= pages.length - 1 ? ' disabled' : '') + '>التالية ›</button>' +
        '</div>'
      : '';

    var gateBar = '';
    if (typeof AutopilotOS !== 'undefined' && AutopilotOS.evaluateRetrievalGate && pages.length) {
      var gRes = AutopilotOS.evaluateRetrievalGate(typeof getData === 'function' ? getData() : {}, {
        conceptId: ST.bookId + ':' + les.id,
        isOnline: (typeof navigator === 'undefined') ? true : navigator.onLine !== false,
        hasCachedQuestions: !!(ST.wsData && Array.isArray(ST.wsData.questions) && ST.wsData.questions.length)
      });
      if (gRes && gRes.required) {
        gateBar = '<div id="bst-ret-gate" class="ap-ret-gate">' +
          '<span>تهيئة سريعة قبل القراءة المتعمّقة</span>' +
          '<button type="button" class="bsp-chip" onclick="BstSkipRetrievalGate()">' + escHtml(gRes.skipLabel || 'أول مرة أقرأ هذا الدرس — ابدأ الشرح') + '</button>' +
        '</div>';
      }
    }

    st.innerHTML = compactBar + gateBar + '<div id="bsp-pod-mini-slot">' + getMiniPodcastHtml() + '</div>' + sheetHtml + pageNav;
    applyMathNow(st);
  }

  global.BstSkipRetrievalGate = function () {
    var les = ST.flatLessons[ST.lessonIdx];
    if (les && typeof AutopilotOS !== 'undefined' && AutopilotOS.recordFirstTimeSkip) {
      AutopilotOS.recordFirstTimeSkip(typeof getData === 'function' ? getData() : {}, (ST.rec && ST.rec.subject) || ST.meta.title || '', ST.bookId + ':' + les.id);
      if (typeof persistData === 'function') persistData();
    }
    var el = document.getElementById('bst-ret-gate');
    if (el) el.remove();
  };

  /* ============================================================================
     تدقيق الأسئلة + إعادة تصميم بطاقات الأسئلة الفاخرة (KaTeX + أ/ب/ج/د + تعليل)
  ============================================================================ */
  var TRIVIAL_META_RE = /(دار\s+النشر|سنة\s+الطباعة|رقم\s+الإيداع|ISBN|من\s+(الذي\s+)?طبع\s+الكتاب|غلاف\s+الكتاب|الوزارة\s+المنتجة|اسم\s+المطبعة|الطبعة\s+الأولى)/i;
  var TRIVIAL_OPT_RE = /^(كل ما سبق|جميع ما سبق|لا شيء مما سبق|أ و ب معاً|أ وب معاً|كلاهما صحيح|all of the above|none of the above)$/i;
  var AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

  function auditWorksheetQuestions(rawList, startPage, endPage) {
    var sp = Math.max(1, parseInt(startPage, 10) || 1);
    var ep = Math.max(sp, parseInt(endPage, 10) || sp);
    var out = [];
    (Array.isArray(rawList) ? rawList : []).forEach(function (q, idx) {
      if (!q || typeof q !== 'object') return;
      var prompt = repairLatex(q.prompt || q.q || '').trim();
      if (!prompt || prompt.length < 10) return;
      if (TRIVIAL_META_RE.test(prompt)) return;

      var opts = Array.isArray(q.options) ? q.options.map(function (o) { return repairLatex(o).trim(); }).filter(Boolean) : [];
      var ansIdx = (q.answerIndex !== undefined && q.answerIndex !== null && q.answerIndex !== '')
        ? parseInt(q.answerIndex, 10)
        : (q.correct !== undefined && q.correct !== null ? parseInt(q.correct, 10) : NaN);

      var corrTxt = q.correctAnswer ? repairLatex(q.correctAnswer).trim() : '';
      if (opts.length >= 2) {
        /* إزالة الخيارات المكررة أو التافهة إن كان هناك بدائل كافية */
        var uniq = [];
        opts.forEach(function (o) {
          if (uniq.indexOf(o) < 0) uniq.push(o);
        });
        if (uniq.length < 2) return;
        opts = uniq;

        /* مطابقة الإجابة الصحيحة بالنص إذا كان الفهرس غائباً أو غير متطابق */
        if (corrTxt) {
          var matchIdx = opts.findIndex(function (o) { return o === corrTxt; });
          if (matchIdx === -1) {
            var cLow = corrTxt.toLowerCase().replace(/\s+/g, '');
            matchIdx = opts.findIndex(function (o) { return o.toLowerCase().replace(/\s+/g, '') === cLow; });
          }
          if (matchIdx >= 0) ansIdx = matchIdx;
        }
        if (isNaN(ansIdx) || ansIdx < 0 || ansIdx >= opts.length) return;
        if (TRIVIAL_OPT_RE.test(opts[ansIdx])) return;
      } else {
        opts = [];
        ansIdx = NaN;
      }

      var pg = parseInt(q.page || q.pg, 10);
      if (isNaN(pg) || pg < sp) pg = sp;
      else if (pg > ep) pg = ep;
      var rub = Array.isArray(q.rubric)
        ? q.rubric.map(function (r) { return repairLatex(typeof r === 'string' ? r : ((r && r.criterion) ? (r.criterion + (r.points ? ' (' + r.points + ')' : '')) : '')); }).filter(Boolean)
        : [];

      out.push({
        id: q.id || ('q_' + (idx + 1)),
        type: String(q.type || (opts.length ? 'اختيار من متعدد' : 'مقالي تحليلي')).trim(),
        points: parseInt(q.points, 10) || (opts.length ? 2 : 5),
        page: pg,
        excerpt: repairLatex(q.excerpt || '').trim(),
        prompt: prompt,
        options: opts,
        answerIndex: isNaN(ansIdx) ? undefined : ansIdx,
        correctAnswer: corrTxt || (opts.length && !isNaN(ansIdx) ? opts[ansIdx] : ''),
        modelAnswer: repairLatex(q.modelAnswer || q.e || '').trim(),
        quote: repairLatex(q.quote || '').trim(),
        rubric: rub
      });
    });
    return out;
  }

  function buildGradeCardHtml(q, qi) {
    var ans = ST.wsAnswers[qi];
    var isMcq = Array.isArray(q.options) && q.options.length >= 2;
    var pgBtn = q.page ? '<button type="button" class="bst-cite" onclick="BstJumpPage(' + parseInt(q.page, 10) + ')">ص ' + parseInt(q.page, 10) + ' ↗</button>' : '';
    var quoteHtml = q.quote
      ? '<div class="bsw-quote"><small>الاقتباس المرجعي من الكتاب:</small><div>«' + formatInlineWithMath(q.quote, true) + '»</div></div>'
      : '';

    if (isMcq) {
      var okIdx = Number(q.answerIndex !== undefined ? q.answerIndex : (q.correct !== undefined ? q.correct : 0));
      var answered = ans !== undefined && ans !== null && ans !== '';
      var isOk = answered && Number(ans) === okIdx;
      var statusCls = isOk ? 'ok' : 'bad';
      var statusLbl = isOk ? '✓ إجابة نموذجية' : (answered ? '✕ إجابة غير دقيقة' : 'لم تُحدّد إجابة');
      return '<div class="bsw-feedback ' + statusCls + '">' +
        '<div class="bsw-fb-hd"><b>' + statusLbl + '</b>' + pgBtn + '</div>' +
        (!isOk ? '<div class="bsw-fb-row"><span class="bsw-fb-lbl">الإجابة الصحيحة (' + (AR_LETTERS[okIdx] || (okIdx + 1)) + '):</span> <span>' + formatInlineWithMath(q.options[okIdx] || '', true) + '</span></div>' : '') +
        (q.modelAnswer ? '<div class="bsw-fb-rat"><span class="bsw-fb-lbl">التعليل الأكاديمي والتوثيق:</span> ' + formatInlineWithMath(q.modelAnswer, true) + '</div>' : '') +
        quoteHtml +
      '</div>';
    }
    var rubHtml = (Array.isArray(q.rubric) && q.rubric.length)
      ? '<div class="bsw-rubric"><span class="bsw-fb-lbl">سلم التقييم:</span><ul>' + q.rubric.map(function (r) { return '<li>' + formatInlineWithMath(r, true) + '</li>'; }).join('') + '</ul></div>'
      : '';
    return '<div class="bsw-feedback info">' +
      '<div class="bsw-fb-hd"><b>الإجابة النموذجية والمعيارية</b>' + pgBtn + '</div>' +
      '<div class="bsw-fb-rat">' + formatInlineWithMath(q.modelAnswer || 'راجع الصفحة الموثّقة في الكتاب الأصلي.', true) + '</div>' +
      rubHtml + quoteHtml +
    '</div>';
  }

  async function renderWorksheetView(preserveScroll) {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var tok = ++ST.renderToken;
    var prevScroll = preserveScroll ? st.scrollTop : 0;
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var wKey = wsCacheKey(les.id, ST.langMode);
    var saved = null;
    if (typeof BookStore !== 'undefined') {
      saved = await BookStore.getLessonWs(ST.bookId, wKey).catch(function () { return null; });
      if (!saved && ST.langMode === 'ar') {
        saved = await BookStore.getLessonWs(ST.bookId, les.id).catch(function () { return null; });
      }
    }
    if (tok !== ST.renderToken) return;
    ST.wsData = saved;

    var cleanTitle = cleanDisplayTitle(les.title, les.startPage, les.endPage, ST.meta.title);
    var bodyHtml = '<div class="bsw-empty">اضغط <b>«توليد الأسئلة»</b> لإنشاء ورقة أسئلة جامعية متنوعة وموثّقة حرفياً من صفحات هذا الدرس (فهم وتحليل، مقارنة، تعليل علمي، تمييز صيغ ومعادلات، صح/خطأ مع التصويب، وتطبيق/مقالي).</div>';
    var summaryBar = '';

    if (saved && Array.isArray(saved.questions) && saved.questions.length) {
      var qs = saved.questions;
      var syms = ['±', '×', '÷', '√', 'π', '≤', '≥', '≠', '→', '⇌', 'Δ', '°', '²', '³'];
      var gradedCount = 0, correctMcq = 0, totalMcq = 0;
      qs.forEach(function (q, idx) {
        var isMcq = Array.isArray(q.options) && q.options.length >= 2;
        if (isMcq) totalMcq++;
        if (ST.wsGrades[idx]) {
          gradedCount++;
          if (isMcq) {
            var okI = Number(q.answerIndex !== undefined ? q.answerIndex : (q.correct !== undefined ? q.correct : 0));
            if (Number(ST.wsAnswers[idx]) === okI) correctMcq++;
          }
        }
      });

      summaryBar = '<div class="bsw-summary">' +
        '<div><b>' + qs.length + '</b><span>أسئلة</span></div>' +
        '<div><b>' + gradedCount + ' / ' + qs.length + '</b><span>مُصحَّح</span></div>' +
        (totalMcq ? '<div><b>' + correctMcq + ' / ' + totalMcq + '</b><span>صحيح (اختيار)</span></div>' : '') +
        '<button type="button" class="bsp-chip prim" onclick="BstCheckAllQ()">تصحيح الكل</button>' +
      '</div>';

      bodyHtml = qs.map(function (q, i) {
        var isMcq = Array.isArray(q.options) && q.options.length >= 2;
        var chosen = ST.wsAnswers[i];
        var checked = !!ST.wsGrades[i];
        var okIdx = isMcq ? Number(q.answerIndex !== undefined ? q.answerIndex : (q.correct !== undefined ? q.correct : 0)) : -1;

        var optsHtml = isMcq
          ? '<div class="bsw-opts">' + q.options.map(function (opt, oi) {
              var cls = 'bsw-opt';
              var badge = '';
              if (checked) {
                if (oi === okIdx) {
                  cls += ' is-correct';
                  badge = '<span class="bsw-opt-badge ok">✓ إجابة نموذجية</span>';
                } else if (chosen === oi && oi !== okIdx) {
                  cls += ' is-wrong';
                  badge = '<span class="bsw-opt-badge bad">✕ خاطئة</span>';
                }
              } else if (chosen === oi) {
                cls += ' is-selected';
              }
              return '<button type="button" class="' + cls + '" onclick="BstPickOpt(' + i + ',' + oi + ')">' +
                '<span class="bsw-let">' + (AR_LETTERS[oi] || (oi + 1)) + '</span>' +
                '<span class="bsw-opt-txt">' + formatInlineWithMath(opt, false) + '</span>' +
                badge +
              '</button>';
            }).join('') + '</div>'
          : '<div class="bst-symbar">' + syms.map(function (sy) {
              return '<button type="button" onclick="BstInsSym(' + i + ',\'' + sy + '\')">' + sy + '</button>';
            }).join('') + '</div>' +
            '<textarea id="bst-ans-' + i + '" class="in bsw-textarea" rows="3" placeholder="اكتب إجابتك الأكاديمية هنا…" oninput="BstSetAns(' + i + ',this.value)">' + escHtml(chosen || '') + '</textarea>';

        var excerptHtml = q.excerpt
          ? '<div class="bsw-excerpt"><small>سياق من الكتاب:</small> ' + formatInlineWithMath(q.excerpt, true) + '</div>'
          : '';

        return '<article class="bsw-card" id="bsw-q-' + i + '">' +
          '<div class="bsw-card-hd">' +
            '<div class="bsw-badges">' +
              '<span class="bsw-num">سؤال ' + (i + 1) + '</span>' +
              (q.type ? '<span class="bsw-type">' + escHtml(q.type) + '</span>' : '') +
              (q.points ? '<span class="bsw-pts">' + parseInt(q.points, 10) + ' درجات</span>' : '') +
            '</div>' +
            (q.page ? '<button type="button" class="bst-cite" onclick="BstJumpPage(' + parseInt(q.page, 10) + ')">ص ' + parseInt(q.page, 10) + ' ↗</button>' : '') +
          '</div>' +
          excerptHtml +
          '<div class="bsw-prompt">' + formatInlineWithMath(q.prompt || q.q || '', true) + '</div>' +
          optsHtml +
          '<div class="bsw-card-ft">' +
            '<button type="button" class="bsw-check-btn" onclick="BstCheckQ(' + i + ')">' + (checked ? 'إعادة التحقق' : 'تحقق وتصحيح') + '</button>' +
          '</div>' +
          (checked ? buildGradeCardHtml(q, i) : '') +
        '</article>';
      }).join('');
    }

    st.innerHTML = renderLessonBarHtml() + renderLangModeBar() +
      '<div class="bsw-hdr-card">' +
        '<div style="min-width:0;flex:1">' +
          '<b style="font-size:15px;color:#f8fafc;display:block;white-space:normal;line-height:1.45">أسئلة: ' + escHtml(cleanTitle) + '</b>' +
          '<div style="font-size:11.5px;color:#94a3b8;margin-top:3px">ص ' + les.startPage + ' – ' + les.endPage + ' · ' + escHtml(getLangModeInfo(ST.langMode).label) + '</div>' +
        '</div>' +
        '<button type="button" class="bsp-chip prim" onclick="BstGenWorksheet()">' + (saved ? 'توليد مجموعة جديدة' : 'توليد الأسئلة') + '</button>' +
      '</div>' +
      summaryBar +
      '<div class="bsw-list">' + bodyHtml + '</div>';

    if (preserveScroll) st.scrollTop = prevScroll;
    applyMathNow(st);
  }

  function renderXRayView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var xrayList = ST.xray && (ST.xray.terms || ST.xray.concepts || ST.xray.definitions);
    var xrayHtml = (Array.isArray(xrayList) && xrayList.length)
      ? formatAcademicHtml(xrayList.map(function (t) {
          var lbl = typeof t === 'string' ? t : ('**' + (t.term || t.name || '') + '**' + (t.def ? ': ' + t.def : ''));
          var pg = t && t.page ? ' [ص ' + t.page + ']' : '';
          return '- ' + lbl + pg;
        }).join('\n'))
      : '<div style="color:#94a3b8;font-size:12.5px">اضغط «تحديث AI» لاستخراج المصطلحات والقوانين والشخصيات مع أرقام صفحاتها.</div>';

    st.innerHTML =
      '<div class="bst-card">' +
        '<b style="display:block;margin-bottom:8px;font-size:14px">بحث فوري داخل كامل الكتاب (أوفلاين)</b>' +
        '<div style="display:flex;gap:6px">' +
          '<input id="bst-bm-q" class="in" placeholder="ابحث عن مصطلح، قانون، بيت شعر، فكرة…" onkeydown="if(event.key===\'Enter\')BstSearchBM25()">' +
          '<button type="button" class="btn sm" style="flex:none" onclick="BstSearchBM25()">بحث</button>' +
        '</div>' +
        '<div id="bst-bm-res" style="margin-top:10px"></div>' +
      '</div>' +
      '<div class="bst-card">' +
        '<div class="bst-card-hd"><b style="font-size:14px">خريطة المفاهيم والمصطلحات (X-Ray)</b><button type="button" class="bst-ai-pill" onclick="BstReindexXRay()">تحديث AI</button></div>' +
        xrayHtml +
      '</div>';
    applyMathNow(st);
  }

  function openSheet(title, html) {
    var sh = document.getElementById('bst-sheet'), t = document.getElementById('bst-sheet-t'), bd = document.getElementById('bst-sheet-bd');
    if (!sh || !t || !bd) return;
    t.textContent = title;
    bd.innerHTML = html;
    sh.style.display = 'flex';
    applyMathNow(bd);
  }

  /* --- الواجهة العامة (Bst*) --- */
  global.BstClose = function () { stopBookDwell(); stopPodcastNow(); persistResume(); forceCloseOv(); };
  global.BstCloseSheet = function () { var sh = document.getElementById('bst-sheet'); if (sh) sh.style.display = 'none'; };
  global.BstSetMode = function (m) { if (m !== 'study') stopPodcastNow(); ST.mode = m; persistResume(); renderShell(); };
  global.BstJumpPage = function (p) {
    stopPodcastNow();
    ST.page = Math.max(1, Math.min(ST.meta.totalPages || 1, parseInt(p, 10) || 1));
    setBookDwellPage(ST.page);
    ST.mode = 'read';
    persistResume();
    renderShell();
  };
  global.BstStepPage = function (d) {
    var next = Math.max(1, Math.min(ST.meta.totalPages || 1, ST.page + d));
    if (next === ST.page) return;
    ST.page = next;
    setBookDwellPage(ST.page);
    updateHeaderPage();
    persistResume();
    renderReadView();
  };
  global.BstZoom = function (d) {
    ST.zoom = Math.max(0.7, Math.min(2.4, Math.round((ST.zoom + d) * 100) / 100));
    renderReadView();
  };
  global.BstOpenLesson = function (idx, mode) {
    stopPodcastNow(); ST.studyPage = 0; ST.wsAnswers = {}; ST.wsGrades = {};
    ST.lessonIdx = Math.max(0, Math.min(Math.max(0, ST.flatLessons.length - 1), parseInt(idx, 10) || 0));
    ST.mode = mode || 'study';
    persistResume();
    renderShell();
  };
  global.BstPickLesson = function (idx) {
    stopPodcastNow(); ST.studyPage = 0;
    ST.lessonIdx = Math.max(0, Math.min(Math.max(0, ST.flatLessons.length - 1), parseInt(idx, 10) || 0));
    ST.wsAnswers = {}; ST.wsGrades = {};
    persistResume();
    if (ST.mode === 'worksheet') renderWorksheetView();
    else renderStudyView();
  };
  global.BstStepLesson = function (d) { global.BstPickLesson(ST.lessonIdx + d); };

  global.BstToggleLangOpts = function () {
    ST.showLangOpts = !ST.showLangOpts;
    if (ST.mode === 'worksheet') renderWorksheetView();
    else renderStudyView();
  };

  global.BstSetLangMode = async function (mode) {
    stopPodcastNow();
    ST.langMode = mode || 'ar';
    ST.showLangOpts = (ST.langMode !== 'ar');
    ST.studyPage = 0;
    ST.wsAnswers = {}; ST.wsGrades = {};
    if (ST.meta) {
      ST.meta.studyLangMode = ST.langMode;
      if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta).catch(function () {});
    }
    toast('منهجية العرض: ' + getLangModeInfo(ST.langMode).label);
    if (ST.mode === 'worksheet') renderWorksheetView();
    else renderStudyView();
  };

  global.BstPageAction = async function (act, customSel) {
    resetOpCancel();
    var label = act === 'summary' ? 'تلخيص' : (act === 'ask' ? 'إجابة' : 'شرح');
    openSheet(label + ' ص ' + ST.page, '<div class="bsp-inline-loader"><span class="bsp-pod-spin"></span><span>جارٍ التحليل الأكاديمي للصفحة ' + ST.page + '…</span></div>');
    try {
      var pgTxt = customSel || await getPageText(ST.page);
      var out = '';
      var gemNetFailed = false;
      var lm = getLangModeInfo(ST.langMode);
      var needsPdfVision = (!pgTxt || pgTxt.trim().length < 20);
      var uri = await ensureGeminiFileReady(needsPdfVision);
      if (ST.lastUploadNetErr) gemNetFailed = true;
      if (uri && typeof BookAI !== 'undefined' && BookAI.askSelection) {
        try {
          out = await BookAI.askSelection(uri, ST.meta.domain, ST.page, customSel || ('اشرح الصفحة ' + ST.page + ' بالتفصيل'), act, ST.langMode);
        } catch (e) {
          if (isReaderNetErr(e)) gemNetFailed = true;
          out = '';
        }
      }
      if (!out) {
        checkCancelled();
        if (!pgTxt) {
          throw new Error(gemNetFailed ? formatReaderNetErr({ isNetwork: true }) : ('لم يُستخرج نص من الصفحة ' + ST.page + ' ولم يتوفر مفتاح Gemini لقراءتها كصورة.'));
        }
        out = await callTextFallbackAI(
          'أنت أستاذ جامعي أكاديمي دقيق. ' + lm.promptRule + ' التزم حرفياً بنص الصفحة مع توثيق [ص ' + ST.page + '].',
          (act === 'summary' ? 'لخّص النص التالي بنقاط مركزة:\n\n' : 'اشرح النص التالي شرحاً أكاديمياً واضحاً ومفصلاً مع توضيح المفاهيم والأمثلة:\n\n') + pgTxt,
          false,
          { maxOutputTokens: 8192, skipGeminiDirect: gemNetFailed }
        );
      }
      openSheet(label + ' ص ' + ST.page, formatAcademicHtml(out));
    } catch (e) {
      if (e && e.isCancel) { global.BstCloseSheet(); return; }
      openSheet('تنبيه', '<div style="color:#fca5a5;line-height:1.7">' + escHtml(e.message) + '</div>');
    }
  };

  global.BstActSelection = function (act) {
    var fl = document.getElementById('bst-float'); if (fl) fl.style.display = 'none';
    var sel = ST.selText;
    if (!sel) return;
    if (act === 'ask') {
      var q = prompt('اكتب سؤالك حول النص المحدد:');
      if (!q) return;
      global.BstPageAction('ask', 'النص المحدد:\n' + sel + '\n\nالسؤال: ' + q);
    } else {
      global.BstPageAction(act, sel);
    }
  };

  global.BstToggleStudyTheme = function () {
    ST.studyTheme = ST.studyTheme === 'paper' ? 'dark' : 'paper';
    renderStudyView();
  };
  global.BstStudyFont = function (d) {
    ST.studyFs = Math.max(12, Math.min(22, (ST.studyFs || 15) + d));
    renderStudyView();
  };
  global.BstStudyPageGo = function (idx) {
    ST.studyPage = Math.max(0, parseInt(idx, 10) || 0);
    renderStudyView().then(function () { var st = document.getElementById('bst-stage'); if (st) st.scrollTop = 0; });
  };
  global.BstStudyPageStep = function (d) { global.BstStudyPageGo(ST.studyPage + d); };
  global.BstCopyNote = function (idx) {
    var txt = (ST.studyNotes && ST.studyNotes[idx]) ? ST.studyNotes[idx] : '';
    if (!txt) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { toast('تم النسخ للدفتر ✓'); });
        return;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('تم النسخ للدفتر ✓');
    } catch (e2) { toast('حدّد النص لنسخه'); }
  };

  /* --- توليد الشرح الشامل الديناميكي بدفعات متتالية (نص أولاً دون تعليق رفع PDF!) --- */
  global.BstGenStudy = async function () {
    stopPodcastNow();
    resetOpCancel();
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var startP = Math.max(1, parseInt(les.startPage, 10) || 1);
    var endP = Math.max(startP, parseInt(les.endPage, 10) || startP);
    var span = endP - startP + 1;
    var chunks = span > 4 ? makeLessonChunks(startP, endP, span >= 9 ? 3 : 4) : [{ start: startP, end: endP }];
    var cleanTitle = cleanDisplayTitle(les.title, startP, endP, ST.meta.title);

    setReaderLoader('إعداد الشرح الأكاديمي الشامل', 'جارٍ تحليل صفحات الدرس (ص ' + startP + '–' + endP + ')…', 8);
    try {
      var hasGem = !!(typeof BookAI !== 'undefined' && BookAI.getGeminiKey && BookAI.getGeminiKey() && ST.pdfBlob);
      var useGw = getLs('JMT_USE_GATEWAY') === '1';
      var uri = hasValidCachedGeminiFile() && !useGw ? ST.meta.geminiFile.uri : '';
      var gemNetFailed = false;

      var mergedBodies = [];
      var podcastCollected = '';
      for (var ci = 0; ci < chunks.length; ci++) {
        checkCancelled();
        var ch = chunks[ci];
        var isLast = ci === chunks.length - 1;
        var basePct = 15 + Math.round((ci / chunks.length) * 75);
        var ctxTxt = await getRangeContextText(ch.start, ch.end, 28000);
        var needsPdfUpload = (!ctxTxt || ctxTxt.length < 120) && hasGem && !useGw && !gemNetFailed;

        if (!uri && needsPdfUpload) {
          setReaderLoader('إعداد الشرح الأكاديمي الشامل', 'صفحات مصوّرة: جارٍ رفع ملف الكتاب عبر Gemini…', Math.max(10, basePct - 3));
          uri = await ensureGeminiFileReady(true);
          if (ST.lastUploadNetErr) gemNetFailed = true;
          checkCancelled();
        }

        setReaderLoader(
          'صياغة الشرح الأكاديمي',
          'جارٍ شرح ص ' + ch.start + '–' + ch.end + (chunks.length > 1 ? (' (دفعة ' + (ci + 1) + ' من ' + chunks.length + ')') : '') + ' — ' + getLangModeInfo(ST.langMode).label + '…',
          basePct
        );

        var sysPrompt = buildStudySysPrompt(ST.langMode, ch.start, ch.end, isLast, chunks.length);
        var chunkOut = '';

        /* نستخدم ملف Gemini فقط إذا كان جاهزاً مسبقاً (كاش صالح) أو عند غياب النص المستخرج */
        if (uri && !gemNetFailed && !useGw) {
          try {
            chunkOut = await callGeminiNativeStudy(
              uri,
              sysPrompt,
              'الكتاب: ' + ST.meta.title + '\nالدرس: ' + cleanTitle + '\nاشرح الصفحات ص ' + ch.start + ' إلى ص ' + ch.end + ' من ملف PDF المرفق شرحاً وافياً كاملاً دون اختصار.' + (ci > 0 ? '\n(تكملة مباشرة للشرح السابق — لا تُعد المقدمات.)' : ''),
              16384
            );
          } catch (ne) {
            if (ne && ne.isCancel) throw ne;
            if (isReaderNetErr(ne)) gemNetFailed = true;
            chunkOut = '';
          }
        }

        if (!chunkOut) {
          checkCancelled();
          if (!ctxTxt) {
            throw new Error(gemNetFailed ? formatReaderNetErr({ isNetwork: true }) : ('لم يُعثر على نص مستخرج للصفحات ص ' + ch.start + '–' + ch.end + ' ولم يتوفر مفتاح Gemini لقراءتها كصور.'));
          }
          var userPrompt = 'الكتاب: ' + ST.meta.title + '\nالدرس: ' + cleanTitle + ' (ص ' + ch.start + '–' + ch.end + ')\n' + (ci > 0 ? 'ملاحظة: هذه تكملة مباشرة للشرح السابق.\n' : '') + '\nالنص المستخرج من الكتاب:\n' + ctxTxt;
          chunkOut = await callTextFallbackAI(sysPrompt, userPrompt, false, { maxOutputTokens: 16384, skipGeminiDirect: gemNetFailed });
        }

        /* استخلاص مقطع البودكاست من الدفعة الأخيرة فقط ودمج الصفحات بانسجام */
        var pm = /\[PODCAST\]([\s\S]*?)\[\/PODCAST\]/i.exec(chunkOut);
        if (pm) {
          podcastCollected = pm[1].trim();
          chunkOut = chunkOut.replace(pm[0], '').trim();
        }
        if (chunkOut.trim()) mergedBodies.push(chunkOut.trim());
      }

      setReaderLoader('إعداد الشرح الأكاديمي الشامل', 'جارٍ تنسيق المعادلات والوسوم الملونة وحفظ الصفحات…', 94);
      var finalContent = mergedBodies.join('\n\n---PAGE---\n\n');
      if (podcastCollected) finalContent += '\n\n[PODCAST]\n' + podcastCollected + '\n[/PODCAST]';

      ST.studyPage = 0;
      var cKey = expCacheKey(les.id, ST.langMode);
      if (typeof BookStore !== 'undefined') {
        await BookStore.setLessonExp(ST.bookId, cKey, {
          content: finalContent,
          langMode: ST.langMode,
          range: [startP, endP],
          chunks: chunks.length,
          updatedAt: Date.now()
        });
      }
      hideReaderLoader();
      renderStudyView();
      toast('تم إعداد الشرح الشامل ✓');
    } catch (e) {
      hideReaderLoader();
      if (e && e.isCancel) return;
      var bd = document.getElementById('bst-study-bd');
      if (bd) {
        bd.innerHTML =
          '<div class="bsp-pod-err" style="margin:6px 0">' +
            '<b>تعذّر التوليد</b>' +
            '<p style="margin:6px 0 10px;line-height:1.75">' + escHtml(e.message) + '</p>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
              '<button type="button" class="btn sm" onclick="BstOpenVoiceSettings()">إعدادات المفتاح وبوابة ai-gateway</button>' +
              '<button type="button" class="btn g sm" onclick="BstGenStudy()">إعادة المحاولة</button>' +
            '</div>' +
          '</div>';
      }
      toast('تعذّر توليد الشرح: ' + e.message);
    }
  };

  /* --- توليد الأسئلة الجامعية الموثّقة وتنظيف LaTeX (نص أولاً دون تعليق!) --- */
  global.BstGenWorksheet = async function () {
    resetOpCancel();
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var startP = Math.max(1, parseInt(les.startPage, 10) || 1);
    var endP = Math.max(startP, parseInt(les.endPage, 10) || startP);
    var cleanTitle = cleanDisplayTitle(les.title, startP, endP, ST.meta.title);

    setReaderLoader('توليد أسئلة الدرس', 'جارٍ تحليل صفحات الدرس (ص ' + startP + '–' + endP + ')…', 15);
    try {
      var ws = null;
      var gemNetFailed = false;
      var useGw = getLs('JMT_USE_GATEWAY') === '1';
      var ctxTxt = await getRangeContextText(startP, endP, 24000);
      var needsPdfUpload = (!ctxTxt || ctxTxt.length < 120) && !useGw;
      var uri = await ensureGeminiFileReady(needsPdfUpload);
      if (ST.lastUploadNetErr) gemNetFailed = true;
      checkCancelled();

      if (uri && !useGw && typeof BookAI !== 'undefined' && (BookAI.generateWorksheet || BookAI.generateLessonWorksheet)) {
        setReaderLoader('توليد أسئلة الدرس', 'جارٍ صياغة أسئلة جامعية موثّقة عبر Gemini…', 45);
        try {
          ws = BookAI.generateWorksheet
            ? await BookAI.generateWorksheet(uri, ST.meta.domain, Object.assign({}, les, { title: cleanTitle }), ST.langMode)
            : await BookAI.generateLessonWorksheet(ST.bookId, ST.pdfBlob, ST.meta, Object.assign({}, les, { title: cleanTitle }), ST.langMode);
        } catch (e) {
          if (e && e.isCancel) throw e;
          if (isReaderNetErr(e)) gemNetFailed = true;
          ws = null;
        }
      }
      if (!ws || !Array.isArray(ws.questions) || !ws.questions.length) {
        checkCancelled();
        setReaderLoader('توليد أسئلة الدرس', 'جارٍ صياغة الأسئلة من النص المستخرج…', 55);
        if (!ctxTxt) {
          throw new Error(gemNetFailed ? formatReaderNetErr({ isNetwork: true }) : 'لم يُعثر على نص لهذا الدرس. أضف مفتاح Gemini أو Groq في الإعدادات أو فعّل بوابة السيرفر (ai-gateway).');
        }
        var wsPrompt = (typeof BookAI !== 'undefined' && BookAI.buildWorksheetPrompt)
          ? BookAI.buildWorksheetPrompt(ST.meta.domain, Object.assign({}, les, { title: cleanTitle }), ST.langMode)
          : ('أنشئ 8 أسئلة جامعية متنوعة وموثّقة حرفياً من النص فقط بصيغة JSON. ضع كل صيغة/معادلة داخل $...$ وبـ double-escaped backslashes.');
        var raw = await callTextFallbackAI(
          wsPrompt,
          'الدرس: ' + cleanTitle + ' (ص ' + startP + '–' + endP + ')\n\nالنص المرجعي:\n' + ctxTxt,
          true,
          { maxOutputTokens: 12288, skipGeminiDirect: gemNetFailed }
        );
        ws = parseJsonLoose(raw);
      }

      setReaderLoader('توليد أسئلة الدرس', 'جارٍ تنسيق المعادلات وتدقيق الإجابات…', 88);
      var audited = auditWorksheetQuestions(ws && ws.questions, startP, endP);
      if (!audited.length) throw new Error('لم تُعتمد أسئلة صالحة بعد التدقيق العلمي — أعد المحاولة.');
      ws = { lessonTitle: cleanTitle, langMode: ST.langMode, totalPoints: audited.reduce(function (s, q) { return s + (q.points || 2); }, 0), questions: audited };

      ST.wsAnswers = {}; ST.wsGrades = {};
      var wKey = wsCacheKey(les.id, ST.langMode);
      if (typeof BookStore !== 'undefined') await BookStore.setLessonWs(ST.bookId, wKey, ws);
      hideReaderLoader();
      renderWorksheetView();
      toast('تم إعداد ' + audited.length + ' سؤالاً مدقّقاً ✓');
    } catch (e) {
      hideReaderLoader();
      if (e && e.isCancel) return;
      toast('تعذّر توليد الأسئلة: ' + e.message);
    }
  };

  global.BstPickOpt = function (qi, oi) {
    ST.wsAnswers[qi] = oi;
    ST.wsGrades[qi] = true;
    renderWorksheetView(true);
  };
  global.BstSetAns = function (qi, val) { ST.wsAnswers[qi] = val; };
  global.BstInsSym = function (qi, sy) {
    var el = document.getElementById('bst-ans-' + qi);
    if (!el) return;
    var p = el.selectionStart || el.value.length;
    el.value = el.value.slice(0, p) + sy + el.value.slice(p);
    ST.wsAnswers[qi] = el.value;
    el.focus();
  };
  global.BstCheckQ = function (qi) {
    if (!ST.wsData || !ST.wsData.questions || !ST.wsData.questions[qi]) return;
    ST.wsGrades[qi] = true;
    renderWorksheetView(true);
  };
  global.BstCheckAllQ = function () {
    if (!ST.wsData || !Array.isArray(ST.wsData.questions)) return;
    ST.wsData.questions.forEach(function (_, i) { ST.wsGrades[i] = true; });
    renderWorksheetView(true);
  };

  /* --- البحث الأوفلاين BM25 --- */
  global.BstSearchBM25 = async function () {
    var inp = document.getElementById('bst-bm-q'), resEl = document.getElementById('bst-bm-res');
    if (!inp || !resEl) return;
    var q = inp.value.trim();
    if (!q) return;
    resEl.innerHTML = '<div class="bsp-inline-loader"><span class="bsp-pod-spin"></span><span>جارٍ البحث في صفحات الكتاب…</span></div>';
    var map = {};
    var N = Math.min(ST.meta.totalPages || 1, 600);
    for (var p = 1; p <= N; p++) {
      var key = (typeof _pgKey === 'function') ? _pgKey(ST.bookId, p) : ('book_pg_' + ST.bookId + '_' + p);
      if (ST.pagesCache[p]) { map[p] = ST.pagesCache[p]; continue; }
      if (typeof IDB !== 'undefined') {
        var r = await IDB.get(key, 'kv').catch(function () { return null; });
        if (r && r.text) { map[p] = r.text; ST.pagesCache[p] = r.text; }
      }
    }
    var hits = (typeof BookStore !== 'undefined') ? BookStore.searchBM25(map, q, 15) : [];
    if (!hits.length) {
      resEl.innerHTML = '<div style="color:#94a3b8;font-size:12.5px">لا توجد نتائج مطابقة داخل النص المستخرج.</div>';
      return;
    }
    resEl.innerHTML = hits.map(function (h) {
      return '<div class="bst-toc-l" style="border-radius:10px;background:rgba(255,255,255,.03);margin-bottom:6px" onclick="BstJumpPage(' + h.page + ')">' +
        '<span class="bst-cite">ص ' + h.page + '</span>' +
        '<div style="font-size:12px;color:#cbd5e1;line-height:1.5">' + escHtml(h.snippet) + '…</div>' +
      '</div>';
    }).join('');
  };

  /* --- فهرسة AI وتنظيف عناوين الجداول (نص أولاً دون تعليق!) --- */
  global.BstReindexXRay = async function () {
    resetOpCancel();
    setReaderLoader('فهرسة ذكية واستخراج المفاهيم', 'جارٍ تحليل بنية الكتاب (ص 1–' + (ST.meta.totalPages || 1) + ')…', 18);
    try {
      var res = null;
      var gemNetFailed = false;
      var useGw = getLs('JMT_USE_GATEWAY') === '1';
      var sample = await getRangeContextText(1, Math.min(12, ST.meta.totalPages), 14000);
      var needsPdfUpload = (!sample || sample.length < 120) && !useGw;
      var uri = await ensureGeminiFileReady(needsPdfUpload);
      if (ST.lastUploadNetErr) gemNetFailed = true;
      checkCancelled();

      if (uri && !useGw && typeof BookAI !== 'undefined' && (BookAI.buildSmartTocAndXRay || BookAI.extractBookXRay)) {
        setReaderLoader('فهرسة ذكية واستخراج المفاهيم', 'جارٍ بناء الفهرس النظيف وخريطة X-Ray عبر Gemini…', 50);
        try {
          res = BookAI.buildSmartTocAndXRay
            ? await BookAI.buildSmartTocAndXRay(uri, ST.meta.title, ST.meta.totalPages)
            : await BookAI.extractBookXRay(ST.bookId, ST.pdfBlob, ST.meta);
        } catch (e) {
          if (e && e.isCancel) throw e;
          if (isReaderNetErr(e)) gemNetFailed = true;
          res = null;
        }
      }
      if (!res) {
        checkCancelled();
        setReaderLoader('فهرسة ذكية واستخراج المفاهيم', 'جارٍ استخراج المفاهيم من النص المستخرج…', 60);
        if (!sample) {
          throw new Error(gemNetFailed ? formatReaderNetErr({ isNetwork: true }) : 'أضف مفتاح Gemini أو Groq في الإعدادات أو فعّل بوابة السيرفر (ai-gateway) لتشغيل الفهرسة الذكية.');
        }
        var raw = await callTextFallbackAI(
          'أعد JSON فقط بالشكل: {"xray":{"terms":[{"term":"...","def":"...","page":1}]}} يستخرج أهم 14 مصطلحاً ومفهوماً علمياً من الكتاب. يمنع استخدام رؤوس جداول تحتوي | كعناوين.',
          'الكتاب: ' + ST.meta.title + ' (' + ST.meta.totalPages + ' صفحة)\nالعينة:\n' + sample,
          true,
          { maxOutputTokens: 8192, skipGeminiDirect: gemNetFailed }
        );
        res = parseJsonLoose(raw);
      }
      setReaderLoader('فهرسة ذكية واستخراج المفاهيم', 'جارٍ تنظيف عناوين الفهرس وحفظ البيانات…', 90);
      if (res && Array.isArray(res.toc) && res.toc.length) {
        ST.toc = cleanTocStructure(res.toc, ST.meta.totalPages);
        ST.flatLessons = flattenToc(ST.toc);
        ST.meta.toc = ST.toc;
      }
      if (res && (res.xray || res.terms || res.definitions)) {
        ST.xray = res.xray || { terms: res.terms || res.definitions || [] };
        ST.meta.xray = ST.xray;
      }
      if (res && res.domain && typeof BookAI !== 'undefined' && BookAI.DOMAINS && BookAI.DOMAINS[res.domain]) {
        ST.meta.domain = res.domain;
      }
      if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta);
      hideReaderLoader();
      toast('تم تحديث الفهرسة النظيفة والمفاهيم ✓');
      renderShell();
    } catch (e) {
      hideReaderLoader();
      if (e && e.isCancel) return;
      toast('تعذّرت الفهرسة الذكية: ' + e.message);
    }
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('selectionchange', function () {
      if (ST.mode !== 'read') return;
      var fl = document.getElementById('bst-float');
      if (!fl) return;
      var s = (window.getSelection ? String(window.getSelection()) : '').trim();
      ST.selText = s;
      fl.style.display = s.length >= 3 ? 'flex' : 'none';
    });
  }

  global.BookReaderV71 = {
    open: openBookStudioV71,
    formatAcademicHtml: formatAcademicHtml,
    formatStudyPageHtml: formatStudyPageHtml,
    splitStudyIntoPages: splitStudyIntoPages,
    makeLessonChunks: makeLessonChunks,
    buildStudySysPrompt: buildStudySysPrompt,
    auditWorksheetQuestions: auditWorksheetQuestions,
    cleanDisplayTitle: cleanDisplayTitle,
    cleanTocStructure: cleanTocStructure,
    renderFirstPageCover: renderFirstPageCover,
    expCacheKey: expCacheKey,
    wsCacheKey: wsCacheKey,
    describeTtsError: describeTtsError
  };
  global.openBookStudio = openBookStudioV71;
})(typeof window !== 'undefined' ? window : globalThis);
