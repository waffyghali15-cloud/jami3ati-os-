/* ============================================================================
   BookReader v73 — Academic PDF Reader, Study Studio, Rubric Worksheets & BM25
   Reads from IDB ('pdfs' / 'files' / 'kv'), heals stale caches, dual AI engine
============================================================================ */
(function (global) {
  'use strict';

  var ST = {
    bookId: null, rec: null, data: null, meta: null, pdfDoc: null, pdfBlob: null,
    mode: 'read', page: 1, zoom: 1.0, lessonIdx: 0, toc: [], flatLessons: [],
    pagesCache: null, wsData: null, wsAnswers: {}, wsGrades: {}, xray: null,
    selText: '', renderToken: 0, studyPage: 0, studyTheme: 'dark', studyFs: 15, studyNotes: [], podPlaying: false, podPaused: false, podRate: 1.0, podScript: '', podChunks: [], podChunkIdx: 0, podToken: 0
  };

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function getLs(k) {
    try {
      if (typeof jmtGet === 'function') return String(jmtGet(k) || '').trim();
      return String(localStorage.getItem(k) || '').trim();
    } catch (e) { return ''; }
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
        var uName = String(s.unit || s.unitTitle || s.parentTitle || 'فهرس الكتاب').trim() || 'فهرس الكتاب';
        if (!map[uName]) { map[uName] = { unit: uName, lessons: [] }; groups.push(map[uName]); }
        var sp = Math.max(1, Math.min(N, parseInt(s.startPage || s.start || s.page || 1, 10) || 1));
        var ep = Math.max(sp, Math.min(N, parseInt(s.endPage || s.end || sp, 10) || sp));
        map[uName].lessons.push({
          id: s.id || ('l_' + (idx + 1)),
          title: String(s.title || ('درس ' + (idx + 1))).trim(),
          startPage: sp,
          endPage: ep
        });
      });
      return groups;
    }
    var step = Math.max(8, Math.min(15, Math.ceil(N / Math.max(1, Math.ceil(N / 12)))));
    var lessons = [];
    for (var p = 1, k = 1; p <= N; p += step, k++) {
      lessons.push({ id: 'l_' + k, title: 'القسم ' + k, startPage: p, endPage: Math.min(N, p + step - 1) });
    }
    return [{ unit: 'فهرس الكتاب', lessons: lessons }];
  }

  function flattenToc(toc) {
    var out = [];
    (toc || []).forEach(function (u) {
      (u.lessons || []).forEach(function (l) {
        out.push(Object.assign({ unit: u.unit || 'فهرس الكتاب' }, l));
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
      txt = await BookStore.getPageText(ST.bookId, p).catch(function () { return ''; });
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
    var cap = maxChars || 14000;
    var parts = [], used = 0;
    for (var p = s; p <= e; p++) {
      var t = await getPageText(p);
      if (!t) continue;
      var block = '[ص ' + p + ']\n' + t;
      if (used + block.length > cap) {
        parts.push(block.slice(0, Math.max(200, cap - used)));
        break;
      }
      parts.push(block);
      used += block.length;
    }
    return parts.join('\n\n');
  }

  async function callTextFallbackAI(sys, userPrompt, jsonMode) {
    var gemKey = getLs('JMT_K_gemini');
    var groqKey = getLs('GROQ_API_KEY');
    var cerKey = getLs('JMT_K_cerebras');
    var orKey = getLs('JMT_K_openrouter');
    var errs = [];

    if (gemKey) {
      var gModels = [getLs('JMT_M_gemini') || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].filter(function (m, i, a) { return m && a.indexOf(m) === i; });
      for (var i = 0; i < gModels.length; i++) {
        try {
          var payload = {
            system_instruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: jsonMode ? 0.15 : 0.3 }
          };
          if (jsonMode) payload.generationConfig.responseMimeType = 'application/json';
          var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gModels[i]) + ':generateContent?key=' + encodeURIComponent(gemKey), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
          });
          var j = await r.json();
          if (r.ok && j.candidates && j.candidates[0] && j.candidates[0].content) {
            return j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('\n').trim();
          }
          errs.push('Gemini: ' + ((j.error && j.error.message) || r.status));
        } catch (e) { errs.push('Gemini: ' + e.message); }
      }
    }

    var oaiProviders = [];
    if (groqKey) oaiProviders.push({ name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: groqKey, model: getLs('GROQ_MODEL') || 'llama-3.3-70b-versatile' });
    if (cerKey) oaiProviders.push({ name: 'Cerebras', url: 'https://api.cerebras.ai/v1/chat/completions', key: cerKey, model: getLs('JMT_M_cerebras') || 'llama-3.3-70b' });
    if (orKey) oaiProviders.push({ name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', key: orKey, model: getLs('JMT_M_openrouter') || 'google/gemini-2.0-flash-001' });

    for (var k = 0; k < oaiProviders.length; k++) {
      var pr = oaiProviders[k];
      try {
        var body = {
          model: pr.model,
          temperature: jsonMode ? 0.15 : 0.3,
          messages: [{ role: 'system', content: sys }, { role: 'user', content: userPrompt }]
        };
        if (jsonMode) body.response_format = { type: 'json_object' };
        var res = await fetch(pr.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + pr.key },
          body: JSON.stringify(body)
        });
        var dj = await res.json();
        if (res.ok && dj.choices && dj.choices[0] && dj.choices[0].message) {
          return String(dj.choices[0].message.content || '').trim();
        }
        errs.push(pr.name + ': ' + ((dj.error && dj.error.message) || res.status));
      } catch (e) { errs.push(pr.name + ': ' + e.message); }
    }

    if (!gemKey && !groqKey && !cerKey && !orKey) {
      throw new Error('أضف مفتاح Gemini أو Groq في تبويب «حسابي ← الإعدادات» أولاً');
    }
    throw new Error(errs.join(' | ') || 'فشل الاتصال بمحرك الذكاء الاصطناعي');
  }

  function parseJsonLoose(txt) {
    var s = String(txt || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try { return JSON.parse(s); } catch (e) {
      var a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
      throw e;
    }
  }

  async function ensureGeminiFileReady() {
    if (!ST.pdfBlob || typeof BookAI === 'undefined' || !BookAI.getGeminiKey || !BookAI.getGeminiKey()) return '';
    try {
      var f = await BookAI.ensureUploaded(ST.pdfBlob, ST.meta.title, ST.meta.geminiFile);
      if (f && f.uri) {
        ST.meta.geminiFile = f;
        if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta);
        return f.uri;
      }
    } catch (e) {}
    return '';
  }

  function formatAcademicHtml(mdText) {
    var s = escHtml(mdText || '');
    s = s.replace(/```mermaid\s*\n([\s\S]*?)```/gi, function (_, code) {
      return '<div class="jmt-mermaid">' + code.trim() + '</div>';
    });
    s = s.replace(/^### (.+)$/gm, '<h3>$1</h3>').replace(/^## (.+)$/gm, '<h2>$1</h2>').replace(/^# (.+)$/gm, '<h2>$1</h2>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>').replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>').replace(/<\/ul>\s*<ul>/g, '');
    s = s.replace(/\[ص\.?\s*(\d+)\]/g, '<button type="button" class="bst-cite" onclick="BstJumpPage($1)">ص $1</button>');
    s = s.replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
    return '<div class="bst-prose"><p>' + s + '</p></div>';
  }

  function applyMathNow(root) {
    if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
      try { MathRender.renderIn(root || document.body); } catch (e) {}
    }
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
    stopPodcastNow(); ST.studyPage = 0; ST.pagesCache = {}; ST.wsData = null; ST.wsAnswers = {}; ST.wsGrades = {}; ST.selText = '';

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

    ST.toc = (!staleCache && meta.toc && meta.toc.length) ? meta.toc : buildInitialToc(ST.data, totalPages);
    ST.meta.toc = ST.toc;
    if (staleCache && typeof BookStore !== 'undefined') {
      BookStore.setMeta(bookId, ST.meta);
    }

    ST.flatLessons = flattenToc(ST.toc);
    ST.xray = ST.meta.xray || null;

    var rs = ST.meta.resumeState || {};
    ST.mode = initMode || rs.mode || 'read';
    ST.page = Math.max(1, Math.min(totalPages, Number(rs.page || rec.curPage || 1)));
    ST.lessonIdx = Math.max(0, Math.min(Math.max(0, ST.flatLessons.length - 1), Number(rs.lessonIdx || 0)));

    openOv('<div id="bst-root" class="bst-wrap"></div>');
    renderShell();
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
        '<button type="button" class="bst-back" onclick="BstClose()" aria-label="رجوع">→</button>' +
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
      return '<option value="' + idx + '"' + (idx === ST.lessonIdx ? ' selected' : '') + '>' + escHtml((idx + 1) + '. ' + l.title + ' (ص ' + l.startPage + '–' + l.endPage + ')') + '</option>';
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
      return '<div class="bst-toc-u"><div class="bst-toc-uh">' + escHtml(u.unit || 'فهرس الكتاب') + ' (' + (u.lessons ? u.lessons.length : 0) + ')</div>' +
        (u.lessons || []).map(function (l) {
          var idx = flatIdx++;
          var isCur = idx === ST.lessonIdx;
          return '<div class="bst-toc-l' + (isCur ? ' cur' : '') + '" onclick="BstOpenLesson(' + idx + ',\'study\')">' +
            '<div style="flex:1;min-width:0"><b style="display:block;font-size:13px;color:#f8fafc">' + escHtml(l.title) + '</b>' +
            '<small style="color:#94a3b8;font-size:11px">ص ' + l.startPage + ' – ' + l.endPage + '</small></div>' +
            '<button type="button" class="bst-cite" onclick="event.stopPropagation();BstJumpPage(' + l.startPage + ')">اقرأ</button>' +
            '<button type="button" class="bst-cite" onclick="event.stopPropagation();BstOpenLesson(' + idx + ',\'worksheet\')">أسئلة</button>' +
          '</div>';
        }).join('') + '</div>';
    }).join('');
  }

  function splitStudyIntoPages(rawText) {
    var txt = String(rawText || '').trim();
    if (!txt) return { pages: [], podcast: '' };
    var pod = '';
    var pm = /\[PODCAST\]([\s\S]*?)\[\/PODCAST\]/i.exec(txt);
    if (pm) {
      pod = pm[1].trim();
      txt = txt.replace(pm[0], '').trim();
    }
    var rawPages = txt.split(/\n\s*-{3,}\s*PAGE[^\n]*-{0,3}\s*\n/i).map(function (x) { return x.trim(); }).filter(Boolean);
    if (rawPages.length <= 1) {
      var byH2 = txt.split(/(?=^##\s+)/m).map(function (x) { return x.trim(); }).filter(Boolean);
      if (byH2.length >= 2) {
        rawPages = [];
        var buf = '';
        byH2.forEach(function (sec) {
          if (buf && (buf.length + sec.length) > 1350) { rawPages.push(buf.trim()); buf = sec; }
          else buf = buf ? (buf + '\n\n' + sec) : sec;
        });
        if (buf.trim()) rawPages.push(buf.trim());
      } else {
        rawPages = [txt];
      }
    }
    return { pages: rawPages, podcast: pod };
  }

  function formatStudyPageHtml(mdText) {
    ST.studyNotes = [];
    var src = String(mdText || '').trim();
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
      var e = escHtml(t);
      e = e.replace(/==([^\n=]{2,160})==/g, '<mark class="bsp-hl-y">$1</mark>');
      e = e.replace(/!!([^\n!]{2,200})!!/g, '<mark class="bsp-hl-r">$1</mark>');
      e = e.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
      e = e.replace(/\[ص\.?\s*(\d+)\]/g, '<button type="button" class="bst-cite" onclick="BstJumpPage($1)">ص $1</button>');
      e = e.replace(/@@BSPMATH_(\d+)@@/g, function (_, k) { return escHtml(maths[parseInt(k, 10)] || ''); });
      return e;
    }

    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (!ln) { closeUl(); continue; }
      var mm = /^@@BSPMATH_(\d+)@@$/.exec(ln);
      if (mm) { closeUl(); out.push('<div class="bp-math-box">' + escHtml(maths[parseInt(mm[1], 10)]) + '</div>'); continue; }
      var bm = /^@@BSPBOX_(\d+)@@$/.exec(ln);
      if (bm) {
        closeUl();
        var b = blocks[parseInt(bm[1], 10)];
        if (b) {
          var cls = 'bsp-box-tip', title = '💡 ملاحظة — انتبه هنا';
          if (b.tag === 'امتحاني') { cls = 'bsp-box-exam'; title = '🔴 فقرة امتحانية حرجة (مهم جداً)'; }
          else if (b.tag === 'احفظ') { cls = 'bsp-box-mem'; title = '🟡 للحفظ والتركيز (تعريف / قاعدة)'; }
          else if (b.tag === 'سجل_سؤال') { cls = 'bsp-box-q'; title = '🟢 سجّل عندك في الدفتر (أسئلة مهمة)'; }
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

  function cleanTextForPodcast(t) {
    return String(t || '')
      .replace(/\$\$[\s\S]*?\$\$/g, ' معادلة ')
      .replace(/\\\[[\s\S]*?\\\]/g, ' معادلة ')
      .replace(/\$[^$\n]{1,200}\$/g, ' معادلة ')
      .replace(/\\[a-zA-Z]+/g, ' ')
      .replace(/-{3,}\s*PAGE[^\n]*-{0,3}/gi, ' . ننتقل الآن إلى الصفحة التالية . ')
      .replace(/\[\/?(انتبه|امتحاني|احفظ|سجل_سؤال|PODCAST)\]/gi, ' ')
      .replace(/\[ص\.?\s*(\d+)\]/g, ' في صفحة $1 ')
      .replace(/[#*_`=~!>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function updatePodUi() {
    var bar = document.getElementById('bsp-pod-bar');
    var btn = document.getElementById('bsp-pod-play');
    var st = document.getElementById('bsp-pod-st');
    if (bar) bar.classList.toggle('playing', !!(ST.podPlaying && !ST.podPaused));
    if (btn) btn.textContent = (ST.podPlaying && !ST.podPaused) ? '⏸' : '▶';
    if (st) {
      if (ST.podPlaying && !ST.podPaused) {
        st.textContent = 'جارٍ الشرح الصوتي (' + Math.min(ST.podChunkIdx + 1, Math.max(1, ST.podChunks.length)) + ' / ' + Math.max(1, ST.podChunks.length) + ')…';
      } else if (ST.podPaused) {
        st.textContent = 'متوقف مؤقتاً عند المقطع ' + (ST.podChunkIdx + 1) + ' من ' + Math.max(1, ST.podChunks.length);
      } else {
        st.textContent = 'استمع للشرح والملاحظات أثناء التصفح';
      }
    }
  }

  function stopPodcastNow() {
    ST.podToken++;
    ST.podPlaying = false;
    ST.podPaused = false;
    ST.podChunkIdx = 0;
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) {}
    updatePodUi();
  }

  async function callGeminiNativeStudy(fileUri, sysPrompt, userPrompt) {
    var gemKey = getLs('JMT_K_gemini');
    if (!gemKey || !fileUri) return '';
    var gModels = [getLs('JMT_M_gemini') || 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].filter(function (m, i, a) { return m && a.indexOf(m) === i; });
    for (var i = 0; i < gModels.length; i++) {
      try {
        var payload = {
          system_instruction: { parts: [{ text: sysPrompt }] },
          contents: [{ role: 'user', parts: [
            { file_data: { mime_type: 'application/pdf', file_uri: fileUri } },
            { text: userPrompt }
          ]}],
          generationConfig: { temperature: 0.3 }
        };
        var r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(gModels[i]) + ':generateContent?key=' + encodeURIComponent(gemKey), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        });
        var j = await r.json();
        if (r.ok && j.candidates && j.candidates[0] && j.candidates[0].content) {
          return j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('\n').trim();
        }
      } catch (e) {}
    }
    return '';
  }

  async function renderStudyView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var saved = (typeof BookStore !== 'undefined') ? await BookStore.getLessonExp(ST.bookId, les.id).catch(function () { return null; }) : null;
    var parsed = (saved && saved.content) ? splitStudyIntoPages(saved.content) : { pages: [], podcast: '' };
    var pages = parsed.pages;
    if (ST.studyPage >= pages.length) ST.studyPage = Math.max(0, pages.length - 1);
    ST.podScript = parsed.podcast || (saved && saved.content ? saved.content : '');

    var topBar =
      '<div class="bsp-toolbar">' +
        '<div><b style="font-size:13.5px;color:#f8fafc">' + escHtml(les.title) + '</b>' +
        '<div style="font-size:11px;color:#94a3b8;margin-top:2px">النطاق: ص ' + les.startPage + ' – ' + les.endPage + (pages.length ? (' · ' + pages.length + ' صفحات شرح') : '') + '</div></div>' +
        '<div class="bsp-toolbar-acts">' +
          '<button type="button" class="bsp-chip" onclick="BstStudyFont(-1)" aria-label="تصغير الخط">A−</button>' +
          '<button type="button" class="bsp-chip" onclick="BstStudyFont(1)" aria-label="تكبير الخط">A+</button>' +
          '<button type="button" class="bsp-chip' + (ST.studyTheme === 'paper' ? ' on' : '') + '" onclick="BstToggleStudyTheme()">' + (ST.studyTheme === 'paper' ? '🌙 ليلي' : '📄 ورقي') + '</button>' +
          '<button type="button" class="bsp-chip" onclick="BstJumpPage(' + les.startPage + ')">الأصل</button>' +
          '<button type="button" class="bsp-chip prim" onclick="BstGenStudy()">' + (saved ? 'تحديث الشرح' : 'توليد صفحات الشرح') + '</button>' +
        '</div>' +
      '</div>';

    if (!pages.length) {
      st.innerHTML = renderLessonBarHtml() + topBar +
        '<div class="bsp-sheet' + (ST.studyTheme === 'paper' ? ' paper' : '') + '">' +
          '<div class="bsp-sh-hd"><b>دفتر الشرح الأكاديمي</b><span>جاهز للتوليد</span></div>' +
          '<div id="bst-study-bd" class="bsp-sh-bd" style="display:flex;flex-direction:column;justify-content:center;gap:10px;color:#94a3b8;font-size:13.5px;line-height:1.85">' +
            '<p>اضغط <b>«توليد صفحات الشرح»</b> ليقوم الذكاء الاصطناعي بإعداد مذكرة مصمّمة على شكل <b>صفحات كتاب (PDF)</b> مريحة للعين تشمل:</p>' +
            '<ul>' +
              '<li>تحديد الفقرات الامتحانية والمهمة <b>بألوان مميزة</b> لنقلها كتابياً.</li>' +
              '<li><b>ملاحظات ذكية</b> (انتبه هنا / ماذا تفعل في الامتحان).</li>' +
              '<li>بطاقة <b>«سجّل عندك كأسئلة»</b> جاهزة للنسخ والكتابة في الدفتر.</li>' +
              '<li><b>بودكاست صوتي تفاعلي</b> يشرح لك الدرس شفهياً أثناء الاستماع.</li>' +
            '</ul>' +
          '</div>' +
        '</div>';
      return;
    }

    var curPgIdx = ST.studyPage;
    var podBar =
      '<div id="bsp-pod-bar" class="bsp-pod' + (ST.podPlaying && !ST.podPaused ? ' playing' : '') + '">' +
        '<button id="bsp-pod-play" type="button" class="bsp-pod-btn" onclick="BstTogglePodcast()" aria-label="تشغيل البودكاست">' + (ST.podPlaying && !ST.podPaused ? '⏸' : '▶') + '</button>' +
        '<div class="bsp-pod-info">' +
          '<b>🎙️ بودكاست الدرس الصوتي</b>' +
          '<small id="bsp-pod-st">استمع للشرح والملاحظات أثناء التصفح</small>' +
        '</div>' +
        '<div class="bsp-pod-ctrls">' +
          '<button type="button" onclick="BstPodSpeed()">' + ST.podRate + 'x</button>' +
          '<button type="button" onclick="BstStopPodcast()">إيقاف</button>' +
        '</div>' +
      '</div>';

    var legend =
      '<div class="bsp-legend">' +
        '<span><i style="background:#ef4444"></i>امتحاني مهم جداً</span>' +
        '<span><i style="background:#eab308"></i>تعريف / للحفظ</span>' +
        '<span><i style="background:#3b82f6"></i>نصيحة وانتبه هنا</span>' +
        '<span><i style="background:#22c55e"></i>سجّل سؤال بالدفتر</span>' +
      '</div>';

    var sheetHtml =
      '<article class="bsp-sheet' + (ST.studyTheme === 'paper' ? ' paper' : '') + '">' +
        '<div class="bsp-sh-hd">' +
          '<b>' + escHtml(les.title) + '</b>' +
          '<span>صفحة ' + (curPgIdx + 1) + ' من ' + pages.length + '</span>' +
        '</div>' +
        '<div id="bst-study-bd" class="bsp-sh-bd">' + formatStudyPageHtml(pages[curPgIdx]) + '</div>' +
        '<div class="bsp-sh-ft">' +
          '<span>جامعتي OS · مذكرة ذكية</span>' +
          '<span>مرجع الكتاب: ص ' + les.startPage + '–' + les.endPage + '</span>' +
        '</div>' +
      '</article>';

    var pageNav =
      '<div class="bsp-pnav">' +
        '<button type="button" onclick="BstStudyPageStep(-1)"' + (curPgIdx <= 0 ? ' disabled' : '') + '>‹ السابقة</button>' +
        '<div class="bsp-dots">' + pages.map(function (_, i) {
          return '<button type="button" class="bsp-dot' + (i === curPgIdx ? ' on' : '') + '" onclick="BstStudyPageGo(' + i + ')">' + (i + 1) + '</button>';
        }).join('') + '</div>' +
        '<button type="button" onclick="BstStudyPageStep(1)"' + (curPgIdx >= pages.length - 1 ? ' disabled' : '') + '>التالية ›</button>' +
      '</div>';

    st.innerHTML = renderLessonBarHtml() + topBar + podBar + legend + sheetHtml + pageNav;
    updatePodUi();
    applyMathNow(st);
  }

  async function renderWorksheetView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var saved = (typeof BookStore !== 'undefined') ? await BookStore.getLessonWs(ST.bookId, les.id).catch(function () { return null; }) : null;
    ST.wsData = saved;

    var bodyHtml = '<div style="color:#94a3b8;font-size:13px;line-height:1.7">اضغط «توليد الأسئلة» لإنشاء ورقة أسئلة امتحانية متنوعة (اختيار من متعدد + مقالي/تحليلي مع سلم تقييم) من صفحات هذا الدرس حصراً.</div>';
    if (saved && Array.isArray(saved.questions) && saved.questions.length) {
      var syms = ['±', '×', '÷', '√', 'π', '≤', '≥', '≠', '→', '⇌', 'Δ', '°', '²', '³'];
      bodyHtml = saved.questions.map(function (q, i) {
        var isMcq = Array.isArray(q.options) && q.options.length >= 2;
        var chosen = ST.wsAnswers[i];
        var gr = ST.wsGrades[i];
        return '<div class="bst-card" style="background:#0b1220">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px">' +
            '<span style="font-size:11px;font-weight:700;color:#93c5fd">سؤال ' + (i + 1) + (q.type ? (' · ' + escHtml(q.type)) : '') + '</span>' +
            (q.page ? '<button type="button" class="bst-cite" onclick="BstJumpPage(' + parseInt(q.page, 10) + ')">ص ' + parseInt(q.page, 10) + '</button>' : '') +
          '</div>' +
          '<div class="bst-prose" style="margin-bottom:10px"><strong>' + escHtml(q.prompt || q.q || '') + '</strong></div>' +
          (isMcq
            ? q.options.map(function (opt, oi) {
                var on = chosen === oi;
                return '<button type="button" class="bst-opt' + (on ? ' on' : '') + '" onclick="BstPickOpt(' + i + ',' + oi + ')">' + escHtml(opt) + '</button>';
              }).join('')
            : '<div class="bst-symbar">' + syms.map(function (sy) {
                return '<button type="button" onclick="BstInsSym(' + i + ',\'' + sy + '\')">' + sy + '</button>';
              }).join('') + '</div>' +
              '<textarea id="bst-ans-' + i + '" class="in" rows="3" placeholder="اكتب إجابتك الأكاديمية هنا…" oninput="BstSetAns(' + i + ',this.value)">' + escHtml(chosen || '') + '</textarea>') +
          '<div style="display:flex;justify-content:flex-end;margin-top:8px">' +
            '<button type="button" class="bst-ai-pill" onclick="BstCheckQ(' + i + ')">تحقق وتصحيح</button>' +
          '</div>' +
          (gr ? '<div style="margin-top:10px;padding:10px;border-radius:12px;background:rgba(37,99,235,.12);border:1px solid rgba(96,165,250,.28);font-size:12.5px;line-height:1.7">' + gr + '</div>' : '') +
        '</div>';
      }).join('');
    }

    st.innerHTML = renderLessonBarHtml() +
      '<div class="bst-card">' +
        '<div class="bst-card-hd">' +
          '<div><b style="font-size:14.5px;color:#f8fafc">أسئلة: ' + escHtml(les.title) + '</b>' +
          '<div style="font-size:11.5px;color:#94a3b8;margin-top:2px">ص ' + les.startPage + ' – ' + les.endPage + '</div></div>' +
          '<button type="button" class="btn sm" onclick="BstGenWorksheet()">' + (saved ? 'توليد مجموعة جديدة' : 'توليد الأسئلة') + '</button>' +
        '</div>' +
        bodyHtml +
      '</div>';
    applyMathNow(st);
  }

  function renderXRayView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var xrayList = ST.xray && (ST.xray.terms || ST.xray.concepts);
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

  global.BstClose = function () { stopPodcastNow(); persistResume(); forceCloseOv(); };
  global.BstCloseSheet = function () { var sh = document.getElementById('bst-sheet'); if (sh) sh.style.display = 'none'; };
  global.BstSetMode = function (m) { if (m !== 'study') stopPodcastNow(); ST.mode = m; persistResume(); renderShell(); };
  global.BstJumpPage = function (p) {
    stopPodcastNow();
    ST.page = Math.max(1, Math.min(ST.meta.totalPages || 1, parseInt(p, 10) || 1));
    ST.mode = 'read';
    persistResume();
    renderShell();
  };
  global.BstStepPage = function (d) {
    var next = Math.max(1, Math.min(ST.meta.totalPages || 1, ST.page + d));
    if (next === ST.page) return;
    ST.page = next;
    updateHeaderPage();
    persistResume();
    renderReadView();
  };
  global.BstZoom = function (d) {
    ST.zoom = Math.max(0.7, Math.min(2.4, Math.round((ST.zoom + d) * 100) / 100));
    renderReadView();
  };
  global.BstOpenLesson = function (idx, mode) {
    stopPodcastNow(); ST.studyPage = 0;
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

  global.BstPageAction = async function (act, customSel) {
    var label = act === 'summary' ? 'تلخيص' : (act === 'ask' ? 'إجابة' : 'شرح');
    openSheet(label + ' ص ' + ST.page, '<div style="color:#94a3b8">جارٍ التحليل الأكاديمي…</div>');
    try {
      var pgTxt = customSel || await getPageText(ST.page);
      var out = '';
      var uri = await ensureGeminiFileReady();
      if (uri && typeof BookAI !== 'undefined' && BookAI.askSelection) {
        try {
          out = await BookAI.askSelection(uri, ST.meta.domain, ST.page, customSel || ('اشرح الصفحة ' + ST.page + ' بالتفصيل'), act);
        } catch (e) { out = ''; }
      }
      if (!out) {
        if (!pgTxt) throw new Error('لم يُستخرج نص من الصفحة ' + ST.page + ' ولم يتوفر مفتاح Gemini لقراءتها كصورة.');
        out = await callTextFallbackAI(
          'أنت أستاذ جامعي أكاديمي دقيق. أجب بالعربية الفصحى المباشرة دون مقدمات، والتزم حرفياً بنص الصفحة مع توثيق [ص ' + ST.page + '].',
          (act === 'summary' ? 'لخّص النص التالي بنقاط مركزة:\n\n' : 'اشرح النص التالي شرحاً أكاديمياً واضحاً ومفصلاً مع توضيح المفاهيم والأمثلة:\n\n') + pgTxt,
          false
        );
      }
      openSheet(label + ' ص ' + ST.page, formatAcademicHtml(out));
    } catch (e) {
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
    ST.studyFs = Math.max(12, Math.min(21, (ST.studyFs || 15) + d));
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

  function runPodcastFromCurrentChunk() {
    if (typeof speechSynthesis === 'undefined') return;
    var tok = ++ST.podToken;
    var voices = speechSynthesis.getVoices ? speechSynthesis.getVoices() : [];
    var arVoice = voices.find(function (v) { return /^ar/i.test(v.lang || ''); }) || null;
    ST.podPlaying = true;
    ST.podPaused = false;
    updatePodUi();

    function speakNext() {
      if (tok !== ST.podToken || !ST.podPlaying) return;
      if (ST.podChunkIdx >= ST.podChunks.length) { stopPodcastNow(); return; }
      updatePodUi();
      var u = new SpeechSynthesisUtterance(ST.podChunks[ST.podChunkIdx].trim());
      u.lang = (arVoice && arVoice.lang) || 'ar-SA';
      if (arVoice) u.voice = arVoice;
      u.rate = ST.podRate || 1.0;
      u.onend = function () {
        if (tok !== ST.podToken) return;
        ST.podChunkIdx++;
        speakNext();
      };
      u.onerror = function () {
        if (tok !== ST.podToken) return;
        stopPodcastNow();
      };
      speechSynthesis.speak(u);
    }
    speakNext();
  }

  global.BstStopPodcast = function () { stopPodcastNow(); };
  global.BstPodSpeed = function () {
    var rates = [0.9, 1.0, 1.15, 1.3];
    var i = rates.indexOf(ST.podRate);
    ST.podRate = rates[(i + 1) % rates.length];
    if (ST.podPlaying && !ST.podPaused) {
      try { speechSynthesis.cancel(); } catch (e) {}
      runPodcastFromCurrentChunk();
    } else {
      renderStudyView();
    }
  };
  global.BstTogglePodcast = function () {
    if (typeof speechSynthesis === 'undefined') return toast('المتصفح لا يدعم القراءة الصوتية');
    if (ST.podPlaying && !ST.podPaused) {
      ST.podToken++;
      ST.podPaused = true;
      try { speechSynthesis.cancel(); } catch (e) {}
      updatePodUi();
      return;
    }
    if (ST.podPlaying && ST.podPaused && ST.podChunks.length) {
      runPodcastFromCurrentChunk();
      return;
    }
    var script = cleanTextForPodcast(ST.podScript);
    if (!script) return toast('ولّد صفحات الشرح أولاً لتشغيل البودكاست');
    try { speechSynthesis.cancel(); } catch (e) {}
    ST.podChunks = (script.match(/[^.،؛!?\n]{1,200}[.،؛!?\n]?/g) || [script]).map(function (c) { return c.trim(); }).filter(Boolean);
    ST.podChunkIdx = 0;
    runPodcastFromCurrentChunk();
  };

  global.BstGenStudy = async function () {
    stopPodcastNow();
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    var bd = document.getElementById('bst-study-bd');
    if (bd) bd.innerHTML = '<div style="color:#93c5fd;padding:12px 0">جارٍ تصميم صفحات الشرح الأكاديمي + التنبيهات الملونة + البودكاست للدرس (ص ' + les.startPage + '–' + les.endPage + ')…</div>';
    try {
      var sysPrompt =
        'أنت أستاذ جامعي ومصمم مذكرات أكاديمية فاخرة. لا تكتب أبداً بأسلوب دردشة أو مقدمات ترحيبية.\n' +
        'قواعد التنسيق الإلزامية:\n' +
        '1. قسّم الشرح إلى 3 إلى 4 صفحات مستقلة ومنظمة كأنها صفحات كتاب PDF، وضع بين كل صفحة والتي تليها سطراً يحتوي فقط على: ---PAGE---\n' +
        '2. ابدأ كل صفحة بعنوان رئيسي بـ ## واشرح بأسلوب أكاديمي منسّق وواضح مع توثيق كل فكرة بـ [ص X].\n' +
        '3. استنتج الفقرات المهمة وحددها بالألوان باستخدام الوسوم التالية حرفياً:\n' +
        '   - داخل السطر: ضع الكلمات المفتاحية المهمة للحفظ بين ==هكذا== والفقرات الامتحانية الخطيرة بين !!هكذا!!\n' +
        '   - صندوق ملاحظة (انتبه هنا وماذا تفعل): [انتبه]...نصيحة عملية دقيقة للطالب...[/انتبه]\n' +
        '   - صندوق فقرة امتحانية حرجة: [امتحاني]...الفكرة التي تأتي في الامتحان...[/امتحاني]\n' +
        '   - صندوق تعريف/قاعدة للحفظ: [احفظ]...التعريف أو القانون...[/احفظ]\n' +
        '4. خصّص الصفحة الأخيرة بعنوان ## سجّل عندك في الدفتر (أهم الأسئلة والفقرات)، وضع فيها صندوق [سجل_سؤال]...[/سجل_سؤال] يوجّه الطالب مباشرة (بصيغة مباشرة ومحايدة بلا مناداة أو مجاملة) مع قائمة أسئلة جاهزة للنقل الكتابي وإجاباتها المختصرة.\n' +
        '5. في نهاية الرد بالكامل، أضف نص بودكاست صوتي مشوّق (150-220 كلمة) يشرح الدرس شفهياً للطالب وينصحه ماذا يكتب ويسجّل في دفتره، محصوراً بين [PODCAST] و [/PODCAST].';

      var ctxTxt = await getRangeContextText(les.startPage, les.endPage, 16000);
      var content = '';

      if (!ctxTxt || ctxTxt.length < 120) {
        var uri = await ensureGeminiFileReady();
        if (uri) {
          content = await callGeminiNativeStudy(
            uri,
            sysPrompt,
            'الكتاب: ' + ST.meta.title + '\nالدرس المطلوب فقط: ' + les.title + ' (من الصفحة ' + les.startPage + ' إلى الصفحة ' + les.endPage + ' في ملف PDF المرفق). التزم حرفياً بمحتوى هذه الصفحات فقط.'
          );
        }
      }
      if (!content) {
        if (!ctxTxt) throw new Error('لم يُعثر على نص مستخرج لصفحات هذا الدرس ولم يتوفر مفتاح Gemini لقراءة الصفحات المصوّرة.');
        var userPrompt = 'الكتاب: ' + ST.meta.title + '\nالدرس: ' + les.title + ' (ص ' + les.startPage + '–' + les.endPage + ')\n\nالنص المستخرج من الكتاب:\n' + ctxTxt;
        content = await callTextFallbackAI(sysPrompt, userPrompt, false);
      }
      ST.studyPage = 0;
      if (typeof BookStore !== 'undefined') await BookStore.setLessonExp(ST.bookId, les.id, { content: content, updatedAt: Date.now() });
      renderStudyView();
    } catch (e) {
      if (bd) bd.innerHTML = '<div style="color:#fca5a5;line-height:1.7">تعذّر التوليد: ' + escHtml(e.message) + '</div>';
    }
  };

  global.BstGenWorksheet = async function () {
    var les = ST.flatLessons[ST.lessonIdx] || { id: 'l_1', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages };
    if (typeof ldShow === 'function') ldShow('توليد أسئلة الدرس');
    try {
      var ws = null;
      var uri = await ensureGeminiFileReady();
      if (uri && typeof BookAI !== 'undefined' && BookAI.generateWorksheet) {
        try {
          ws = await BookAI.generateWorksheet(uri, ST.meta.domain, les);
        } catch (e) { ws = null; }
      }
      if (!ws || !Array.isArray(ws.questions) || !ws.questions.length) {
        var ctxTxt = await getRangeContextText(les.startPage, les.endPage, 14000);
        if (!ctxTxt) throw new Error('لم يُعثر على نص لهذا الدرس. أضف مفتاح Gemini أو Groq في الإعدادات.');
        var raw = await callTextFallbackAI(
          'أنت أستاذ جامعي تضع أسئلة امتحانية دقيقة من نص الدرس فقط. أرجع JSON صالحاً فقط بالشكل: {"questions":[{"type":"اختيار من متعدد","prompt":"...","options":["...","...","...","..."],"answerIndex":0,"modelAnswer":"...","rubric":["..."],"page":1}]} (3 اختيار من متعدد + 2 مقالي/تحليلي بدون options). ممنوع أي سؤال عن الغلاف أو الطباعة.',
          'الدرس: ' + les.title + ' (ص ' + les.startPage + '–' + les.endPage + ')\n\nالنص:\n' + ctxTxt,
          true
        );
        ws = parseJsonLoose(raw);
      }
      if (!ws || !Array.isArray(ws.questions) || !ws.questions.length) throw new Error('الاستجابة لم تحتوِ على أسئلة صالحة');
      ST.wsAnswers = {}; ST.wsGrades = {};
      if (typeof BookStore !== 'undefined') await BookStore.setLessonWs(ST.bookId, les.id, ws);
      if (typeof ldHide === 'function') ldHide();
      renderWorksheetView();
    } catch (e) {
      if (typeof ldHide === 'function') ldHide();
      toast('تعذّر توليد الأسئلة: ' + e.message);
    }
  };

  global.BstPickOpt = function (qi, oi) { ST.wsAnswers[qi] = oi; renderWorksheetView(); };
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
    var q = ST.wsData.questions[qi];
    var ans = ST.wsAnswers[qi];
    if (Array.isArray(q.options) && q.options.length) {
      var okIdx = Number(q.answerIndex !== undefined ? q.answerIndex : (q.correct !== undefined ? q.correct : 0));
      var isOk = Number(ans) === okIdx;
      ST.wsGrades[qi] = (isOk ? '<b style="color:#4ade80">✓ إجابة صحيحة</b>' : '<b style="color:#f87171">✕ غير دقيقة</b> — الإجابة الصحيحة: <b>' + escHtml(q.options[okIdx] || '') + '</b>') +
        (q.modelAnswer ? '<div style="margin-top:4px;color:#cbd5e1">' + escHtml(q.modelAnswer) + '</div>' : '');
    } else {
      var rub = Array.isArray(q.rubric) && q.rubric.length ? ('<div><b>سلم التقييم:</b> ' + q.rubric.map(escHtml).join(' · ') + '</div>') : '';
      ST.wsGrades[qi] = '<b style="color:#93c5fd">الإجابة النموذجية:</b><div>' + escHtml(q.modelAnswer || 'راجع الصفحة الموثّقة.') + '</div>' + rub;
    }
    renderWorksheetView();
  };

  global.BstSearchBM25 = async function () {
    var inp = document.getElementById('bst-bm-q'), resEl = document.getElementById('bst-bm-res');
    if (!inp || !resEl) return;
    var q = inp.value.trim();
    if (!q) return;
    resEl.innerHTML = '<div style="color:#94a3b8;font-size:12px">جارٍ البحث في صفحات الكتاب…</div>';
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

  global.BstReindexXRay = async function () {
    if (typeof ldShow === 'function') ldShow('فهرسة ذكية واستخراج المفاهيم');
    try {
      var res = null;
      var uri = await ensureGeminiFileReady();
      if (uri && typeof BookAI !== 'undefined' && BookAI.buildSmartTocAndXRay) {
        try { res = await BookAI.buildSmartTocAndXRay(uri, ST.meta.title, ST.meta.totalPages); } catch (e) { res = null; }
      }
      if (!res) {
        var sample = await getRangeContextText(1, Math.min(12, ST.meta.totalPages), 12000);
        if (!sample) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات لتشغيل الفهرسة الذكية.');
        var raw = await callTextFallbackAI(
          'أرجع JSON فقط بالشكل: {"xray":{"terms":[{"term":"...","def":"...","page":1}]}} يستخرج أهم 12 مصطلحاً ومفهوماً علمياً من الكتاب.',
          'الكتاب: ' + ST.meta.title + ' (' + ST.meta.totalPages + ' صفحة)\nالعينة:\n' + sample,
          true
        );
        res = parseJsonLoose(raw);
      }
      if (res && Array.isArray(res.toc) && res.toc.length && typeof BookStore !== 'undefined') {
        ST.toc = BookStore.normalizeToc(res.toc, ST.meta.totalPages);
        ST.flatLessons = flattenToc(ST.toc);
        ST.meta.toc = ST.toc;
      }
      if (res && res.xray) {
        ST.xray = res.xray;
        ST.meta.xray = res.xray;
      }
      if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta);
      if (typeof ldHide === 'function') ldHide();
      toast('تم تحديث الفهرسة والمفاهيم ✓');
      renderShell();
    } catch (e) {
      if (typeof ldHide === 'function') ldHide();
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
    renderFirstPageCover: renderFirstPageCover
  };
  global.openBookStudio = openBookStudioV71;
})(typeof window !== 'undefined' ? window : globalThis);
