(function (global) {
  'use strict';

  var ST = {
    bookId: null, rec: null, data: null, meta: null, pdfBlob: null, pdfDoc: null,
    mode: 'read', page: 1, zoom: 1.15, lessonIdx: 0, wsMode: 'focus', wsIdx: 0,
    toc: [], flatLessons: [], xray: null, askHist: [], sheetOpen: false, selText: ''
  };

  var SYM_BAR = ['∑', '∫', '√', 'π', '∞', '±', '≠', '≤', '≥', '→', '⇌', 'Δ', '°', '⁻', '⁺', '₂', '₃', '₄'];

  function escHtml(s) {
    return typeof esc === 'function' ? esc(s) : String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function flattenToc(toc) {
    var out = [];
    (toc || []).forEach(function (u) {
      (u.lessons || []).forEach(function (l) {
        out.push({ unit: u.unit || '', id: l.id, title: l.title, startPage: l.startPage, endPage: l.endPage });
      });
    });
    return out;
  }

  function detectChemistry(pages, title, subject) {
    var sample = ((title || '') + ' ' + (subject || '') + ' ' + (pages || []).slice(0, 8).map(function (p) { return p.text || ''; }).join(' '));
    return /(الكيمياء|كيميائ|تفاعل|مولار|الذري|الأكسدة|الاختزال|حمض|قاعدة|الجدول الدوري|H2O|CO2|NaCl|pH|mol)/i.test(sample);
  }

  async function renderFirstPageCover(pdfBlob) {
    try {
      if (!pdfBlob || typeof ensurePdfJs !== 'function') return '';
      await ensurePdfJs();
      var buf = await pdfBlob.arrayBuffer();
      var doc = await pdfjsLib.getDocument({ data: buf }).promise;
      var pg = await doc.getPage(1);
      var vp = pg.getViewport({ scale: 0.55 });
      var c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height;
      await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      var url = c.toDataURL('image/jpeg', 0.72);
      try { doc.destroy(); } catch (e) {}
      return url;
    } catch (e) { return ''; }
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
    if (typeof MathRender !== 'undefined' && MathRender.renderIn) MathRender.renderIn(root || document.body);
  }

  function updateRefRecord(bookId, patch) {
    if (typeof rfsList !== 'function' || typeof rfsSaveList !== 'function') return;
    var list = rfsList();
    list.forEach(function (r) { if (r.id === bookId) Object.assign(r, patch); });
    rfsSaveList(list);
  }

  var _origImport = global.importFullBook;
  if (typeof _origImport === 'function') {
    global.importFullBook = async function (file, meta, onProgress) {
      var rec = await _origImport(file, meta, onProgress);
      try {
        var cover = await renderFirstPageCover(file);
        var dom = (meta && meta.domain) || rec.domain || '';
        if (!dom && rec.bookDataKey && typeof IDB !== 'undefined') {
          var bd = await IDB.get(rec.bookDataKey);
          if (bd && detectChemistry(bd.pages, rec.title, rec.subject)) dom = 'chemistry';
        }
        updateRefRecord(rec.id, { coverDataUrl: cover || rec.coverDataUrl || '', domain: dom || rec.domain || 'stem_math', totalPages: rec.totalPages || 0 });
        rec.coverDataUrl = cover; rec.domain = dom || rec.domain;
      } catch (e) {}
      return rec;
    };
  }

  function buildInitialToc(data, totalPages) {
    if (data && Array.isArray(data.sections) && data.sections.length) {
      var raw = [{ unit: 'فهرس الكتاب', lessons: data.sections.map(function (s, i) {
        return { id: s.id || ('sec_' + i), title: s.title || ('القسم ' + (i + 1)), startPage: s.startPage || 1, endPage: s.endPage || s.startPage || 1 };
      }) }];
      return (typeof BookStore !== 'undefined') ? BookStore.normalizeToc(raw, totalPages) : raw;
    }
    return (typeof BookStore !== 'undefined') ? BookStore.normalizeToc([], totalPages) : [{ unit: 'الكتاب', lessons: [{ id: 'l0', title: 'الكتاب الكامل', startPage: 1, endPage: totalPages }] }];
  }

  async function saveResume() {
    if (!ST.bookId) return;
    var total = (ST.meta && ST.meta.totalPages) || (ST.pdfDoc && ST.pdfDoc.numPages) || 1;
    var pct = Math.min(100, Math.round((ST.page / Math.max(1, total)) * 100));
    updateRefRecord(ST.bookId, { lastPage: ST.page, progressPct: pct, sectionCount: ST.flatLessons.length, totalPages: total });
    if (typeof BookStore !== 'undefined') {
      await BookStore.saveResumeState(ST.bookId, { mode: ST.mode, page: ST.page, lessonIdx: ST.lessonIdx, wsMode: ST.wsMode, wsIdx: ST.wsIdx });
    }
  }

  async function openBookStudioV71(bookId, initMode) {
    var rec = (typeof rfsList === 'function') ? rfsList().find(function (x) { return x.id === bookId; }) : null;
    if (!rec) return toast('الكتاب غير موجود');
    ST.bookId = bookId; ST.rec = rec; ST.pdfDoc = null; ST.pdfBlob = null; ST.askHist = []; ST.sheetOpen = false; ST.selText = '';

    var data = (rec.bookDataKey && typeof IDB !== 'undefined') ? await IDB.get(rec.bookDataKey).catch(function () { return null; }) : null;
    var blob = (rec.fk && typeof IDB !== 'undefined') ? await IDB.get(rec.fk, 'files').catch(function () { return null; }) : null;
    var meta = (typeof BookStore !== 'undefined') ? ((await BookStore.getMeta(bookId)) || {}) : {};
    var totalPages = meta.totalPages || rec.totalPages || (data && data.pages && data.pages.length) || 1;

    ST.data = data || { pages: [] };
    ST.pdfBlob = blob ? ((blob instanceof Blob) ? blob : new Blob([blob], { type: 'application/pdf' })) : null;
    ST.meta = Object.assign({ id: bookId, title: rec.title, domain: rec.domain || 'stem_math', totalPages: totalPages }, meta);
    ST.toc = (ST.meta.toc && ST.meta.toc.length) ? ST.meta.toc : buildInitialToc(ST.data, totalPages);
    ST.flatLessons = flattenToc(ST.toc);
    ST.xray = ST.meta.xray || null;

    var rs = ST.meta.resumeState || {};
    ST.mode = initMode || rs.mode || 'read';
    ST.page = Math.max(1, Math.min(totalPages, Number(rs.page || rec.lastPage || 1)));
    ST.lessonIdx = Math.max(0, Math.min(Math.max(0, ST.flatLessons.length - 1), Number(rs.lessonIdx || 0)));
    ST.wsMode = rs.wsMode || 'focus';
    ST.wsIdx = Number(rs.wsIdx || 0);

    openOv('<div id="bst-root" class="bst-wrap"></div>');
    renderShell();
  }

  function renderShell() {
    var root = document.getElementById('bst-root');
    if (!root) return;
    var modes = [
      ['read', 'القارئ'], ['toc', 'الفهرس (' + ST.flatLessons.length + ')'],
      ['study', 'الشرح والتلخيص'], ['worksheet', 'الأسئلة والوظيفة'],
      ['xray', 'X-Ray والبحث']
    ];
    root.innerHTML =
      '<div class="bst-topbar">' +
        '<button type="button" class="x-btn danger" onclick="BstClose()">✕ المكتبة</button>' +
        '<div style="flex:1;min-width:0;text-align:center"><b style="display:block;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + escHtml(ST.meta.title) + '</b>' +
        '<small class="m">ص ' + ST.page + ' / ' + (ST.meta.totalPages || '?') + '</small></div>' +
        '<button type="button" class="btn sm ghost" onclick="BstReindexXRay()">فهرسة ذكية</button>' +
      '</div>' +
      '<div class="bst-modes">' + modes.map(function (m) {
        return '<button type="button" class="' + (ST.mode === m[0] ? 'on' : '') + '" onclick="BstSetMode(\'' + m[0] + '\')">' + m[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="bst-stage" class="bst-stage"></div>' +
      '<div id="bst-float" class="bst-float" style="display:none">' +
        '<button type="button" class="btn sm" onclick="BstActSelection(\'explain\')">اشرح</button>' +
        '<button type="button" class="btn sm ghost" onclick="BstActSelection(\'summary\')">لخّص</button>' +
        '<button type="button" class="btn sm ghost" onclick="BstActSelection(\'ask\')">اسأل</button>' +
      '</div>' +
      '<div id="bst-sheet" class="bst-sheet" style="display:none">' +
        '<div class="bst-sheet-hd"><b id="bst-sheet-t">مساعد الصفحة</b><button type="button" class="ic-btn" onclick="BstCloseSheet()">✕</button></div>' +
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
    st.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;flex-wrap:wrap">' +
        '<div style="display:flex;gap:5px"><button type="button" class="btn sm ghost" onclick="BstStepPage(-1)">السابقة</button>' +
        '<input type="number" class="in" style="width:68px;padding:4px 6px;text-align:center" value="' + ST.page + '" min="1" max="' + ST.meta.totalPages + '" onchange="BstJumpPage(this.value)">' +
        '<button type="button" class="btn sm ghost" onclick="BstStepPage(1)">التالية</button></div>' +
        '<div style="display:flex;gap:5px"><button type="button" class="btn sm ghost" onclick="BstZoom(-0.15)">−</button>' +
        '<button type="button" class="btn sm ghost" onclick="BstZoom(0.15)">+</button>' +
        '<button type="button" class="btn sm" onclick="BstPageAction(\'explain\')">اشرح الصفحة</button></div>' +
      '</div>' +
      '<div id="bst-pdf-box" class="bst-pdf-box"><canvas id="bst-cv"></canvas><div id="bst-tl" class="bst-textlayer"></div></div>';

    if (!ST.pdfBlob) {
      var pg = (ST.data.pages || []).find(function (p) { return Number(p.n) === ST.page; });
      document.getElementById('bst-pdf-box').innerHTML = '<div class="bst-prose" style="padding:14px">' + escHtml((pg && pg.text) || 'ملف PDF غير متوفر محلياً لهذه الصفحة.') + '</div>';
      return;
    }
    try {
      if (typeof ensurePdfJs === 'function') await ensurePdfJs();
      if (!ST.pdfDoc) ST.pdfDoc = await pdfjsLib.getDocument({ data: await ST.pdfBlob.arrayBuffer() }).promise;
      if (ST.pdfDoc.numPages !== ST.meta.totalPages) { ST.meta.totalPages = ST.pdfDoc.numPages; }
      var pageObj = await ST.pdfDoc.getPage(ST.page);
      var baseVp = pageObj.getViewport({ scale: 1 });
      var fitScale = (Math.max(300, st.clientWidth - 28) / baseVp.width) * ST.zoom;
      var vp = pageObj.getViewport({ scale: fitScale });
      var cv = document.getElementById('bst-cv'), tl = document.getElementById('bst-tl');
      if (!cv || !tl) return;
      cv.width = vp.width; cv.height = vp.height;
      await pageObj.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;

      var tc = await pageObj.getTextContent();
      tl.innerHTML = '';
      if (pdfjsLib.renderTextLayer) {
        pdfjsLib.renderTextLayer({ textContentSource: tc, container: tl, viewport: vp, textDivs: [] });
      }
      tl.onmouseup = tl.ontouchend = function () {
        setTimeout(function () {
          var sel = String(window.getSelection ? window.getSelection() : '').trim();
          var fl = document.getElementById('bst-float');
          if (!fl) return;
          ST.selText = sel;
          fl.style.display = sel.length > 2 ? 'flex' : 'none';
        }, 60);
      };
      saveResume();
    } catch (e) { toast('تعذّر عرض الصفحة: ' + e.message); }
  }

  function currentLesson() {
    if (!ST.flatLessons.length) return { id: 'l0', unit: 'الكتاب', title: ST.meta.title, startPage: 1, endPage: ST.meta.totalPages || 1 };
    ST.lessonIdx = Math.max(0, Math.min(ST.flatLessons.length - 1, ST.lessonIdx));
    return ST.flatLessons[ST.lessonIdx];
  }

  function renderTocView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var flatIdx = 0;
    var html = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap">' +
      '<b>فهرس الوحدات والدروس (ص 1–' + (ST.meta.totalPages || 1) + ')</b>' +
      '<button type="button" class="btn sm" onclick="BstReindexXRay()">إعادة تفكيك الفهرس وX-Ray</button></div>';

    html += (ST.toc || []).map(function (u) {
      var rows = (u.lessons || []).map(function (l) {
        var idx = flatIdx++;
        var active = idx === ST.lessonIdx ? ' on' : '';
        return '<div class="bst-toc-l' + active + '">' +
          '<div style="flex:1" onclick="BstPickLesson(' + idx + ',\'study\')"><b>' + escHtml(l.title) + '</b>' +
          '<div class="m" style="font-size:11px">ص ' + l.startPage + ' – ' + l.endPage + '</div></div>' +
          '<div style="display:flex;gap:5px">' +
            '<button type="button" class="btn sm ghost" onclick="BstJumpPage(' + l.startPage + ')">اقرأ</button>' +
            '<button type="button" class="btn sm ghost" onclick="BstPickLesson(' + idx + ',\'study\')">اشرح</button>' +
            '<button type="button" class="btn sm" onclick="BstPickLesson(' + idx + ',\'worksheet\')">أسئلة</button>' +
          '</div></div>';
      }).join('');
      return '<div class="bst-toc-u"><div class="bst-toc-uh">' + escHtml(u.unit || 'وحدة') + '</div>' + rows + '</div>';
    }).join('');
    st.innerHTML = html;
  }

  async function renderStudyView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var les = currentLesson();
    var saved = (typeof BookStore !== 'undefined') ? await BookStore.getLessonExp(ST.bookId, les.id) : null;
    var domLbl = (typeof BookAI !== 'undefined' && BookAI.DOMAINS && BookAI.DOMAINS[ST.meta.domain]) ? BookAI.DOMAINS[ST.meta.domain].label : ST.meta.domain;

    st.innerHTML =
      '<div class="box" style="margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<div><b>' + escHtml(les.title) + '</b><div class="m" style="font-size:12px">' + escHtml(les.unit) + ' · ص ' + les.startPage + '–' + les.endPage + ' · ' + escHtml(domLbl) + '</div></div>' +
          '<div style="display:flex;gap:5px">' +
            '<button type="button" class="btn sm ghost" onclick="BstPickLesson(' + Math.max(0, ST.lessonIdx - 1) + ',\'study\')">السابق</button>' +
            '<button type="button" class="btn sm ghost" onclick="BstPickLesson(' + Math.min(ST.flatLessons.length - 1, ST.lessonIdx + 1) + ',\'study\')">التالي</button>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">' +
          '<button type="button" class="btn sm" onclick="BstGenExplain(false)">' + (saved && saved.explain ? 'تحديث الشرح' : 'توليد شرح الدرس') + '</button>' +
          '<button type="button" class="btn sm ghost" onclick="BstGenSummary(\'lesson\')">تلخيص الدرس</button>' +
          '<button type="button" class="btn sm ghost" onclick="BstGenSummary(\'unit\')">تلخيص الوحدة</button>' +
          '<button type="button" class="btn sm ghost" onclick="BstGenSummary(\'book\')">تلخيص الكتاب كاملاً</button>' +
          '<button type="button" class="btn sm ghost" onclick="BstJumpPage(' + les.startPage + ')">افتح PDF</button>' +
        '</div>' +
      '</div>' +
      '<div id="bst-study-out">' +
        (saved && saved.explain ? '<div class="box" style="margin-bottom:10px"><h3>الشرح الأكاديمي</h3>' + formatAcademicHtml(saved.explain) + '</div>' : '<div class="box m" style="text-align:center;padding:20px">اضغط «توليد شرح الدرس» لبناء شرح جامعي موثّق وحفظه محلياً في جهازك.</div>') +
        (saved && saved.summary ? '<div class="box"><h3>التلخيص المكثّف</h3>' + formatAcademicHtml(saved.summary) + '</div>' : '') +
      '</div>';

    applyMathNow(st);
    saveResume();
  }

  function renderXRayView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var xr = ST.xray || {};
    function secList(title, arr, fmt) {
      if (!Array.isArray(arr) || !arr.length) return '';
      return '<div class="bst-toc-u"><div class="bst-toc-uh">' + title + ' (' + arr.length + ')</div>' +
        arr.map(function (it) {
          return '<div class="bst-toc-l" onclick="BstJumpPage(' + (Number(it.page) || 1) + ')"><div style="flex:1">' + fmt(it) + '</div><span class="bst-cite">ص ' + (it.page || 1) + '</span></div>';
        }).join('') + '</div>';
    }

    var xrayHtml =
      secList('التفاعلات الكيميائية', xr.reactions, function (r) { return '<b>' + escHtml(r.name || '') + '</b><div>' + escHtml(r.equation || '') + '</div><small class="m">' + escHtml(r.conditions || '') + '</small>'; }) +
      secList('المعادلات والقوانين', xr.equations, function (e) { return '<b>' + escHtml(e.name || '') + '</b><div>' + escHtml(e.latex || '') + '</div>'; }) +
      secList('القصائد والشواهد', xr.poems, function (p) { return '<b>' + escHtml(p.title || '') + '</b> <small class="m">' + escHtml(p.poet || '') + '</small>'; }) +
      secList('المواد والقواعد', xr.laws, function (l) { return '<b>' + escHtml(l.title || '') + '</b><div class="m" style="font-size:12px">' + escHtml(l.summary || '') + '</div>'; }) +
      secList('المصطلحات والتعاريف', xr.definitions, function (d) { return '<b>' + escHtml(d.term || '') + '</b>'; });

    var histHtml = ST.askHist.map(function (h) {
      return '<div class="box" style="margin-bottom:8px;border-right:3px solid ' + (h.role === 'user' ? '#5B8DEF' : '#E7BE6B') + '">' +
        '<small class="m">' + (h.role === 'user' ? 'سؤال عن الكتاب' : 'إجابة موثّقة') + '</small>' +
        (h.role === 'user' ? '<div>' + escHtml(h.text) + '</div>' : formatAcademicHtml(h.text)) + '</div>';
    }).join('');

    st.innerHTML =
      '<div class="box" style="margin-bottom:10px">' +
        '<b>سؤال شامل على الكتاب كاملاً (Gemini Native PDF)</b>' +
        '<div style="display:flex;gap:6px;margin-top:8px">' +
          '<input class="in" id="bst-ask-in" placeholder="اطرح سؤالاً يربط أي صفحات أو فصول في الكتاب...">' +
          '<button type="button" class="btn sm" onclick="BstAskBook()">اسأل</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;margin-top:8px">' +
          '<input class="in" id="bst-bm25-in" placeholder="بحث نصي سريع أوفلاين (BM25)...">' +
          '<button type="button" class="btn sm ghost" onclick="BstSearchLocal()">بحث أوفلاين</button>' +
        '</div>' +
      '</div>' +
      '<div id="bst-bm25-out"></div>' +
      '<div id="bst-ask-out">' + histHtml + '</div>' +
      (xrayHtml || '<div class="box m" style="text-align:center;padding:18px">اضغط «فهرسة ذكية» بالأعلى لاستخراج X-Ray الكامل للكتاب (معادلات، تفاعلات، قصائد، قوانين، تعاريف).</div>');

    applyMathNow(st);
  }

  function renderQuestionCard(q, idx, ansMap, resMap) {
    var val = ansMap[q.id] || '';
    var res = resMap[q.id] || null;
    var rubHtml = Array.isArray(q.rubric) && q.rubric.length
      ? '<div class="bst-rubric">' + q.rubric.map(function (r) { return '<span>' + escHtml(r.criterion) + ' (' + (r.points || 1) + ')</span>'; }).join('') + '</div>'
      : '';
    var excerptHtml = q.excerpt
      ? '<div class="bst-excerpt"><small class="m">شاهد من الكتاب [ص ' + (q.page || 1) + ']:</small><div>' + escHtml(q.excerpt) + '</div></div>'
      : '';
    var inputHtml = '';
    if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length) {
      inputHtml = q.options.map(function (opt) {
        var on = val === opt ? ' on' : '';
        return '<button type="button" class="pill' + on + '" style="display:block;width:100%;text-align:right;margin:5px 0" data-qid="' + escHtml(q.id) + '" data-opt="' + escHtml(opt) + '" onclick="BstWsPickOpt(this)">' + escHtml(opt) + '</button>';
      }).join('');
    } else {
      var placeholder = q.type === 'error_spot' ? 'حدّد الخطأ العلمي واكتب التصحيح مع التعليل...'
        : q.type === 'matrix' ? 'قارن بدقة حسب أوجه المقارنة المطلوبة...'
        : q.type === 'multistep' ? 'اكتب خطوات الحل أو البرهان متسلسلة...'
        : 'اكتب إجابتك الأكاديمية بدقة...';
      var symHtml = '<div class="bst-symbar">' + SYM_BAR.map(function (ch) {
        return '<button type="button" onclick="BstInsertSym(\'ws-in-' + escHtml(q.id) + '\',\'' + ch + '\')">' + ch + '</button>';
      }).join('') + '</div>';
      var extraInfo = '';
      if (q.type === 'matrix' && Array.isArray(q.matrixColumns) && q.matrixColumns.length) {
        extraInfo = '<div class="m" style="font-size:12px;margin-bottom:6px">أوجه المقارنة: ' + escHtml(q.matrixColumns.join(' | ')) + '</div>';
      } else if (q.type === 'multistep' && Array.isArray(q.steps) && q.steps.length) {
        extraInfo = '<ol class="m" style="font-size:12px;margin:0 0 6px;padding-right:18px">' + q.steps.map(function (s) { return '<li>' + escHtml(s) + '</li>'; }).join('') + '</ol>';
      }
      inputHtml = extraInfo + symHtml + '<textarea class="in" id="ws-in-' + escHtml(q.id) + '" rows="4" placeholder="' + placeholder + '" oninput="BstWsAnswer(\'' + escHtml(q.id) + '\',this.value)">' + escHtml(val) + '</textarea>';
    }

    var gradeHtml = '';
    if (res) {
      gradeHtml = '<div class="box" style="margin-top:10px;border-right:3px solid ' + (res.earned >= res.max * 0.7 ? '#34D399' : '#F59E0B') + '">' +
        '<b>العلامة: ' + res.earned + ' / ' + res.max + '</b>' +
        (Array.isArray(res.achieved) && res.achieved.length ? '<div style="color:#6EE7B7;font-size:12px;margin-top:4px">✓ المحقّق: ' + escHtml(res.achieved.join(' · ')) + '</div>' : '') +
        (Array.isArray(res.missing) && res.missing.length ? '<div style="color:#FBBF24;font-size:12px;margin-top:4px">✗ الناقص: ' + escHtml(res.missing.join(' · ')) + '</div>' : '') +
        '<div style="font-size:13px;margin-top:6px"><b>الإجابة النموذجية:</b> ' + escHtml(res.modelAnswer || q.modelAnswer || '') + ' <button type="button" class="bst-cite" onclick="BstJumpPage(' + (res.page || q.page || 1) + ')">ص ' + (res.page || q.page || 1) + '</button></div></div>';
    }

    return '<div class="box" style="margin-bottom:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
        '<b>سؤال ' + (idx + 1) + ' · (' + (q.points || 2) + ' درجات)</b>' +
        '<button type="button" class="bst-cite" onclick="BstJumpPage(' + (q.page || 1) + ')">ص ' + (q.page || 1) + '</button>' +
      '</div>' + excerptHtml + '<div class="bst-prose" style="margin-bottom:8px">' + escHtml(q.prompt || '') + '</div>' + rubHtml + inputHtml + gradeHtml + '</div>';
  }

  async function renderWorksheetView() {
    var st = document.getElementById('bst-stage');
    if (!st) return;
    var les = currentLesson();
    var wsData = (typeof BookStore !== 'undefined') ? await BookStore.getLessonWs(ST.bookId, les.id) : null;
    var ws = wsData && wsData.worksheet;
    var ansMap = (wsData && wsData.answers) || {};
    var resMap = {};
    if (wsData && wsData.grade && Array.isArray(wsData.grade.results)) {
      wsData.grade.results.forEach(function (r) { resMap[r.id] = r; });
    }

    var head = '<div class="box" style="margin-bottom:10px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
        '<div><b>وظيفة: ' + escHtml(les.title) + '</b><div class="m" style="font-size:12px">ص ' + les.startPage + '–' + les.endPage + (wsData && wsData.grade ? (' · النتيجة: ' + wsData.grade.earnedPoints + '/' + wsData.grade.totalPoints + ' (' + wsData.grade.percent + '%)') : '') + '</div></div>' +
        '<div style="display:flex;gap:5px">' +
          '<button type="button" class="btn sm" onclick="BstGenWorksheet()">' + (ws ? 'ورقة جديدة' : 'توليد الأسئلة') + '</button>' +
          (ws ? '<button type="button" class="btn sm ghost" onclick="BstSetWsMode(\'' + (ST.wsMode === 'focus' ? 'sheet' : 'focus') + '\')">' + (ST.wsMode === 'focus' ? 'عرض الورقة كاملة' : 'وضع التركيز') + '</button>' : '') +
        '</div>' +
      '</div></div>';

    if (!ws || !Array.isArray(ws.questions) || !ws.questions.length) {
      st.innerHTML = head + '<div class="box m" style="text-align:center;padding:22px">اضغط «توليد الأسئلة» لإنشاء وظيفة امتحانية متقدمة (5 أنماط عليا + سلم تقييم rubric) محفوظة لهذا الدرس.</div>';
      return;
    }

    var qs = ws.questions;
    var body = '';
    if (ST.wsMode === 'focus') {
      ST.wsIdx = Math.max(0, Math.min(qs.length - 1, ST.wsIdx));
      body = renderQuestionCard(qs[ST.wsIdx], ST.wsIdx, ansMap, resMap) +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px">' +
          '<button type="button" class="btn sm ghost" onclick="BstStepWs(-1)">السؤال السابق</button>' +
          '<span class="m">' + (ST.wsIdx + 1) + ' / ' + qs.length + '</span>' +
          '<button type="button" class="btn sm ghost" onclick="BstStepWs(1)">السؤال التالي</button>' +
        '</div>';
    } else {
      body = qs.map(function (q, i) { return renderQuestionCard(q, i, ansMap, resMap); }).join('');
    }

    st.innerHTML = head + body + '<div style="margin-top:12px;text-align:center"><button type="button" class="btn" onclick="BstGradeWorksheet()">تصحيح الورقة بالسلم (Rubric)</button></div>';
    applyMathNow(st);
    saveResume();
  }

  function showSheet(title, html) {
    var sh = document.getElementById('bst-sheet'), t = document.getElementById('bst-sheet-t'), bd = document.getElementById('bst-sheet-bd');
    if (!sh || !t || !bd) return;
    t.textContent = title || 'مساعد الصفحة';
    bd.innerHTML = html;
    sh.style.display = 'flex';
    ST.sheetOpen = true;
    applyMathNow(bd);
  }

  function aiErrMsg(e) {
    var m = (e && e.message) || '';
    if (m === 'NO_GEMINI_KEY') return 'أضف مفتاح Gemini API من الإعدادات أولاً';
    if (m === 'EMPTY_PDF_BLOB') return 'ملف PDF غير متوفر محلياً';
    if (m === 'PDF_TOO_LARGE') return 'حجم الملف يتجاوز 50 ميغابايت';
    return 'تعذّر التنفيذ: ' + m;
  }

  function ensureAiReady() {
    if (typeof BookAI === 'undefined') { toast('محرك BookAI غير محمّل'); return false; }
    if (!ST.pdfBlob) { toast('ملف PDF الأصلي غير محفوظ محلياً'); return false; }
    return true;
  }

  global.BstClose = function () { saveResume(); if (ST.pdfDoc) { try { ST.pdfDoc.destroy(); } catch (e) {} ST.pdfDoc = null; } forceCloseOv(); if (typeof cRefs === 'function') cRefs(); };
  global.BstCloseSheet = function () { var sh = document.getElementById('bst-sheet'); if (sh) sh.style.display = 'none'; ST.sheetOpen = false; };
  global.BstSetMode = function (m) { ST.mode = m; renderShell(); saveResume(); };
  global.BstJumpPage = function (p) { ST.page = Math.max(1, Math.min(ST.meta.totalPages || 1, parseInt(p, 10) || 1)); ST.mode = 'read'; renderShell(); };
  global.BstStepPage = function (d) { global.BstJumpPage(ST.page + d); };
  global.BstZoom = function (d) { ST.zoom = Math.max(0.7, Math.min(2.4, +(ST.zoom + d).toFixed(2))); renderReadView(); };
  global.BstPickLesson = function (idx, mode) { ST.lessonIdx = idx; ST.wsIdx = 0; ST.mode = mode || 'study'; renderShell(); };
  global.BstSetWsMode = function (m) { ST.wsMode = m; renderWorksheetView(); };
  global.BstStepWs = function (d) { ST.wsIdx += d; renderWorksheetView(); };

  global.BstPageAction = async function (kind) {
    if (!ensureAiReady()) return;
    showSheet('ص ' + ST.page + ' — جاري التحليل...', '<p class="m">جاري قراءة الصفحة عبر Gemini Native PDF...</p>');
    try {
      var q = kind === 'summary' ? ('لخّص الصفحة ' + ST.page + ' بدقة في نقاط مركزة.') : ('اشرح محتوى الصفحة ' + ST.page + ' شرحاً أكاديمياً منظماً مع المعادلات إن وجدت.');
      var txt = await BookAI.askWholeBook(ST.bookId, ST.pdfBlob, ST.meta, q, []);
      showSheet('تحليل الصفحة ' + ST.page, formatAcademicHtml(txt));
    } catch (e) { showSheet('تنبيه', '<p class="m">' + escHtml(aiErrMsg(e)) + '</p>'); }
  };

  global.BstActSelection = async function (kind) {
    var fl = document.getElementById('bst-float'); if (fl) fl.style.display = 'none';
    if (!ST.selText || !ensureAiReady()) return;
    var prompt = kind === 'summary' ? ('لخّص النص التالي من ص ' + ST.page + ':\n' + ST.selText)
      : kind === 'ask' ? ('ما الفكرة الامتحانية الأهم في هذا المقطع من ص ' + ST.page + '؟\n' + ST.selText)
      : ('اشرح بالتفصيل المقطع التالي من ص ' + ST.page + ':\n' + ST.selText);
    showSheet('تحليل النص المحدّد (ص ' + ST.page + ')', '<p class="m">جاري التحليل...</p>');
    try {
      var txt = await BookAI.askWholeBook(ST.bookId, ST.pdfBlob, ST.meta, prompt, []);
      showSheet('تحليل المقطع (ص ' + ST.page + ')', formatAcademicHtml(txt));
    } catch (e) { showSheet('تنبيه', '<p class="m">' + escHtml(aiErrMsg(e)) + '</p>'); }
  };

  global.BstReindexXRay = async function () {
    if (!ensureAiReady()) return;
    ldShow('تحليل الفهرس وX-Ray للكتاب كاملاً');
    try {
      var xr = await BookAI.extractBookXRay(ST.bookId, ST.pdfBlob, ST.meta);
      if (!xr) throw new Error('EMPTY_XRAY');
      var total = Number(xr.totalPages) || ST.meta.totalPages || 1;
      ST.meta.totalPages = total;
      if (xr.domain && BookAI.DOMAINS[xr.domain]) ST.meta.domain = xr.domain;
      ST.toc = (typeof BookStore !== 'undefined') ? BookStore.normalizeToc(xr.toc, total) : (xr.toc || ST.toc);
      ST.flatLessons = flattenToc(ST.toc);
      ST.xray = xr;
      ST.meta.toc = ST.toc; ST.meta.xray = xr;
      if (typeof BookStore !== 'undefined') await BookStore.setMeta(ST.bookId, ST.meta);
      updateRefRecord(ST.bookId, { domain: ST.meta.domain, sectionCount: ST.flatLessons.length, totalPages: total });
      ldHide(); renderShell(); toast('تم بناء الفهرس وX-Ray (' + ST.flatLessons.length + ' درس) ✓');
    } catch (e) { ldHide(); toast(aiErrMsg(e)); }
  };

  global.BstGenExplain = async function () {
    if (!ensureAiReady()) return;
    var les = currentLesson();
    ldShow('توليد شرح: ' + les.title);
    try {
      var txt = await BookAI.explainLesson(ST.bookId, ST.pdfBlob, ST.meta, les);
      var prev = (typeof BookStore !== 'undefined' && await BookStore.getLessonExp(ST.bookId, les.id)) || {};
      prev.explain = txt;
      if (typeof BookStore !== 'undefined') await BookStore.setLessonExp(ST.bookId, les.id, prev);
      ldHide(); renderStudyView(); toast('تم حفظ الشرح محلياً ✓');
    } catch (e) { ldHide(); toast(aiErrMsg(e)); }
  };

  global.BstGenSummary = async function (scope) {
    if (!ensureAiReady()) return;
    var les = currentLesson(), title = les.title, s = les.startPage, e = les.endPage;
    if (scope === 'unit') {
      var uObj = (ST.toc || []).find(function (u) { return u.unit === les.unit; });
      if (uObj && uObj.lessons && uObj.lessons.length) { title = uObj.unit; s = uObj.lessons[0].startPage; e = uObj.lessons[uObj.lessons.length - 1].endPage; }
    } else if (scope === 'book') { title = ST.meta.title; s = 1; e = ST.meta.totalPages || 1; }
    ldShow('تلخيص: ' + title);
    try {
      var txt = await BookAI.summarizeScope(ST.bookId, ST.pdfBlob, ST.meta, title, s, e);
      var prev = (typeof BookStore !== 'undefined' && await BookStore.getLessonExp(ST.bookId, les.id)) || {};
      prev.summary = txt;
      if (typeof BookStore !== 'undefined') await BookStore.setLessonExp(ST.bookId, les.id, prev);
      ldHide(); renderStudyView(); toast('تم حفظ التلخيص ✓');
    } catch (err) { ldHide(); toast(aiErrMsg(err)); }
  };

  global.BstAskBook = async function () {
    var inp = document.getElementById('bst-ask-in'), q = inp ? inp.value.trim() : '';
    if (!q || !ensureAiReady()) return;
    inp.value = '';
    ST.askHist.push({ role: 'user', text: q });
    renderXRayView();
    ldShow('البحث في الكتاب كاملاً');
    try {
      var ans = await BookAI.askWholeBook(ST.bookId, ST.pdfBlob, ST.meta, q, ST.askHist.slice(0, -1));
      ST.askHist.push({ role: 'model', text: ans });
      ldHide(); renderXRayView();
    } catch (e) { ldHide(); toast(aiErrMsg(e)); }
  };

  global.BstSearchLocal = function () {
    var inp = document.getElementById('bst-bm25-in'), out = document.getElementById('bst-bm25-out');
    if (!inp || !out || typeof BookStore === 'undefined') return;
    var q = inp.value.trim(); if (!q) return;
    var map = {};
    (ST.data.pages || []).forEach(function (p) { map[p.n] = p.text || ''; });
    var hits = BookStore.searchBM25(map, q, 12);
    out.innerHTML = hits.length
      ? '<div class="bst-toc-u"><div class="bst-toc-uh">نتائج البحث الأوفلاين (' + hits.length + ')</div>' +
        hits.map(function (h) { return '<div class="bst-toc-l" onclick="BstJumpPage(' + h.page + ')"><div style="flex:1;font-size:12px">' + escHtml(h.snippet) + '...</div><span class="bst-cite">ص ' + h.page + '</span></div>'; }).join('') + '</div>'
      : '<div class="box m" style="margin-bottom:8px">لا توجد نتائج مطابقة في النص المستخرج.</div>';
  };

  global.BstGenWorksheet = async function () {
    if (!ensureAiReady()) return;
    var les = currentLesson();
    ldShow('بناء ورقة أسئلة: ' + les.title);
    try {
      var ws = await BookAI.generateLessonWorksheet(ST.bookId, ST.pdfBlob, ST.meta, les);
      if (!ws || !Array.isArray(ws.questions)) throw new Error('INVALID_WORKSHEET');
      ST.wsIdx = 0;
      if (typeof BookStore !== 'undefined') await BookStore.setLessonWs(ST.bookId, les.id, { worksheet: ws, answers: {}, grade: null, status: 'in_progress' });
      ldHide(); renderWorksheetView(); toast('تم إنشاء ورقة الأسئلة (' + ws.questions.length + ' سؤال) ✓');
    } catch (e) { ldHide(); toast(aiErrMsg(e)); }
  };

  var _ansTimer = null;
  global.BstWsAnswer = function (qid, val) {
    clearTimeout(_ansTimer);
    _ansTimer = setTimeout(async function () {
      if (typeof BookStore === 'undefined') return;
      var les = currentLesson();
      var wsData = (await BookStore.getLessonWs(ST.bookId, les.id)) || { answers: {} };
      wsData.answers = wsData.answers || {};
      wsData.answers[qid] = val;
      wsData.status = 'in_progress';
      await BookStore.setLessonWs(ST.bookId, les.id, wsData);
    }, 250);
  };

  global.BstWsPickOpt = async function (btn) {
    var qid = btn.dataset.qid, opt = btn.dataset.opt;
    if (typeof BookStore === 'undefined') return;
    var les = currentLesson();
    var wsData = (await BookStore.getLessonWs(ST.bookId, les.id)) || { answers: {} };
    wsData.answers = wsData.answers || {};
    wsData.answers[qid] = opt;
    await BookStore.setLessonWs(ST.bookId, les.id, wsData);
    renderWorksheetView();
  };

  global.BstInsertSym = function (elId, ch) {
    var el = document.getElementById(elId);
    if (!el) return;
    var s = el.selectionStart || el.value.length, e = el.selectionEnd || el.value.length;
    el.value = el.value.slice(0, s) + ch + el.value.slice(e);
    el.focus(); el.setSelectionRange(s + ch.length, s + ch.length);
    el.dispatchEvent(new Event('input'));
  };

  global.BstGradeWorksheet = async function () {
    if (!ensureAiReady() || typeof BookStore === 'undefined') return;
    var les = currentLesson();
    var wsData = await BookStore.getLessonWs(ST.bookId, les.id);
    if (!wsData || !wsData.worksheet) return toast('أنشئ ورقة الأسئلة أولاً');
    ldShow('تصحيح الورقة وفق سلم التقييم (Rubric)');
    try {
      var grade = await BookAI.gradeLessonWorksheet(ST.bookId, ST.pdfBlob, ST.meta, les, wsData.worksheet, wsData.answers || {});
      wsData.grade = grade; wsData.status = 'graded';
      await BookStore.setLessonWs(ST.bookId, les.id, wsData);
      ldHide(); renderWorksheetView(); toast('النتيجة: ' + grade.earnedPoints + '/' + grade.totalPoints + ' (' + grade.percent + '%)');
    } catch (e) { ldHide(); toast(aiErrMsg(e)); }
  };

  global.openBookStudio = openBookStudioV71;
  global.BookReaderV71 = { open: openBookStudioV71, formatAcademicHtml: formatAcademicHtml };
})(typeof window !== 'undefined' ? window : globalThis);
