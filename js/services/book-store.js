(function (global) {
  'use strict';

  function hasIDB() { return typeof IDB !== 'undefined' && IDB.get && IDB.set; }

  async function getMeta(bookId) { return hasIDB() ? (await IDB.get('book_meta_' + bookId).catch(function () { return null; })) : null; }
  async function setMeta(bookId, meta) { if (hasIDB()) await IDB.set('book_meta_' + bookId, meta); return meta; }

  async function saveResumeState(bookId, state) {
    var meta = (await getMeta(bookId)) || { id: bookId };
    meta.resumeState = Object.assign({}, meta.resumeState || {}, state, { updatedAt: Date.now() });
    await setMeta(bookId, meta);
    return meta.resumeState;
  }

  async function getPageText(bookId, pageNum) { return hasIDB() ? (await IDB.get('book_pg_' + bookId + '_' + pageNum).catch(function () { return ''; })) : ''; }
  async function setPageText(bookId, pageNum, text) { if (hasIDB()) await IDB.set('book_pg_' + bookId + '_' + pageNum, String(text || '')); }

  async function getLessonExp(bookId, lessonId) { return hasIDB() ? (await IDB.get('book_exp_' + bookId + '_' + lessonId).catch(function () { return null; })) : null; }
  async function setLessonExp(bookId, lessonId, data) {
    var payload = Object.assign({ updatedAt: Date.now() }, data || {});
    if (hasIDB()) await IDB.set('book_exp_' + bookId + '_' + lessonId, payload);
    return payload;
  }

  async function getLessonWs(bookId, lessonId) { return hasIDB() ? (await IDB.get('book_ws_' + bookId + '_' + lessonId).catch(function () { return null; })) : null; }
  async function setLessonWs(bookId, lessonId, data) {
    var payload = Object.assign({ status: 'unstarted', answers: {}, grade: null, updatedAt: Date.now() }, data || {});
    if (hasIDB()) await IDB.set('book_ws_' + bookId + '_' + lessonId, payload);
    return payload;
  }

  function isBadTocTitle(raw) {
    var s = String(raw || '').trim();
    if (!s || s.length < 2) return true;
    /* رفض أسطر الجداول والفواصل وأرقام الصفحات المجردة */
    if (/[|¦│]/.test(s)) return true;
    if (/^[\s\-–—_=.*•·…:;،,]+$/.test(s)) return true;
    if (/^(?:---+|===+|___+)$/.test(s)) return true;
    if (/^(?:ص|صفحة|page|pg\.?|p\.?)?\s*[\d\u0660-\u0669]+$/i.test(s)) return true;
    if (/الممسوحة\s*ضوئي/i.test(s)) return true;
    var pipesOrSlashes = (s.match(/[|¦│\/]/g) || []).length;
    if (pipesOrSlashes >= 2 && s.split(/[|¦│\/]/).length >= 3) return true;
    if (/^(اسم\s+(الفلز|المادة|العنصر|المركب)|الصيغ[ةه]\s+الكيميائي|المنش[أا]|الجدول\s*\d*$)/i.test(s.replace(/[\u064B-\u065F]/g, ''))) return true;
    return false;
  }

  function cleanTocTitle(raw, fallback, startPage, endPage) {
    var s = String(raw || '')
      .replace(/[\u200B-\u200F\u202A-\u202E]/g, '')
      .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    var fb = fallback || (startPage && endPage && startPage !== endPage ? ('القسم (ص ' + startPage + '–' + endPage + ')') : (startPage ? ('القسم (ص ' + startPage + ')') : 'قسم دراسي'));

    if (!s) return fb;

    /* إذا كان العنوان يحتوي على بادئة نظيفة متبوعة برأس جدول مثل: "الجزء 4 – | اسم الفلز | الصيغة | المنشأ |" */
    if (/[|¦│]/.test(s)) {
      var parts = s.split(/\s*[–—\-:]?\s*[|¦│]/);
      var prefix = String(parts[0] || '').replace(/[–—\-:]+$/g, '').trim();
      if (prefix && !isBadTocTitle(prefix) && prefix.length >= 3 && !/^(الجزء|قسم|القسم)\s*\d+$/.test(prefix)) {
        return prefix.slice(0, 90);
      }
      if (prefix && /^(الجزء|القسم|قسم)\s*\d+$/.test(prefix)) {
        var pgNote = (startPage && endPage && startPage !== endPage) ? (' (ص ' + startPage + '–' + endPage + ')') : (startPage ? (' (ص ' + startPage + ')') : '');
        return prefix.replace(/^الجزء/, 'القسم') + pgNote;
      }
      return fb;
    }

    s = s.replace(/[\-–—_=.*•·…]{3,}/g, ' ').replace(/\s+/g, ' ').replace(/^[–—\-:,،؛\s]+|[–—\-:,،؛\s]+$/g, '').trim();
    if (isBadTocTitle(s)) return fb;
    /* إزالة أجزاء لاحقة فاسدة بعد شرطة */
    var segs = s.split(/\s+[–—\-]\s+/);
    if (segs.length >= 2) {
      var cleanSegs = segs.filter(function (sg) { return sg.trim() && !isBadTocTitle(sg.trim()); });
      s = cleanSegs.join(' — ').trim();
    }
    if (!s || isBadTocTitle(s)) return fb;
    return s.slice(0, 96);
  }

  // Ensure contiguous 1..N page coverage & split oversized lessons (>18p)
  function normalizeToc(toc, totalPages) {
    totalPages = Math.max(1, Number(totalPages) || 1);
    var flat = [];
    if (Array.isArray(toc)) {
      toc.forEach(function (u, ui) {
        var unitName = cleanTocTitle(u && u.unit, 'الوحدة ' + (ui + 1));
        var lessons = Array.isArray(u && u.lessons) ? u.lessons : [];
        lessons.forEach(function (l, li) {
          var s = Math.max(1, Math.min(totalPages, Number(l.startPage) || 1));
          var e = Math.max(s, Math.min(totalPages, Number(l.endPage) || s));
          var lTitle = cleanTocTitle(l && l.title, 'القسم ' + (li + 1) + ' (ص ' + s + '–' + e + ')', s, e);
          flat.push({ unit: unitName, id: l.id || ('u' + ui + '_l' + li), title: lTitle, startPage: s, endPage: e });
        });
      });
    }
    flat.sort(function (a, b) { return a.startPage - b.startPage; });
    if (!flat.length) flat.push({ unit: 'محتوى الكتاب', id: 'u0_l0', title: 'الكتاب الكامل', startPage: 1, endPage: totalPages });
    if (flat[0].startPage > 1) flat.unshift({ unit: 'التمهيد والمدخل', id: 'intro_0', title: 'المقدمة والصفحات الأولى', startPage: 1, endPage: flat[0].startPage - 1 });
    if (flat[flat.length - 1].endPage < totalPages) flat[flat.length - 1].endPage = totalPages;

    var split = [];
    flat.forEach(function (item) {
      var len = item.endPage - item.startPage + 1;
      if (len <= 18) { split.push(item); return; }
      var parts = Math.ceil(len / 14);
      var step = Math.ceil(len / parts);
      for (var i = 0; i < parts; i++) {
        var ps = item.startPage + i * step;
        var pe = Math.min(item.endPage, ps + step - 1);
        if (ps <= pe) split.push({ unit: item.unit, id: item.id + '_p' + (i + 1), title: item.title + ' (الجزء ' + (i + 1) + ')', startPage: ps, endPage: pe });
      }
    });

    var map = {}, out = [];
    split.forEach(function (l) {
      if (!map[l.unit]) { map[l.unit] = { unit: l.unit, lessons: [] }; out.push(map[l.unit]); }
      map[l.unit].lessons.push({ id: l.id, title: l.title, startPage: l.startPage, endPage: l.endPage });
    });
    return out;
  }

  // Arabic normalization + Offline BM25 Search Engine
  function normAr(s) {
    return String(s || '')
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ').toLowerCase().trim();
  }

  function stemAr(w) {
    var r = w.replace(/^(?:وال|بال|كال|فال|لل|ال)/, "");
    if (r.length >= 3) w = r;
    if (w.length >= 5 && w[0] === "و") w = w.slice(1);
    return w;
  }
  function tokenize(s) { return normAr(s).split(/\s+/).filter(function (w) { return w.length > 1; }).map(stemAr); }

  function searchBM25(pagesMap, query, limit) {
    var qTerms = tokenize(query);
    if (!qTerms.length) return [];
    var docs = Object.keys(pagesMap || {}).map(function (p) {
      var raw = String(pagesMap[p] || '');
      var toks = tokenize(raw);
      return { page: Number(p), raw: raw, toks: toks, len: toks.length };
    }).filter(function (d) { return d.len > 0; });
    if (!docs.length) return [];

    var N = docs.length;
    var avgdl = docs.reduce(function (a, d) { return a + d.len; }, 0) / N;
    var df = {};
    qTerms.forEach(function (t) {
      df[t] = docs.reduce(function (c, d) { return c + (d.toks.indexOf(t) !== -1 ? 1 : 0); }, 0);
    });

    var k1 = 1.5, b = 0.75;
    var scored = docs.map(function (d) {
      var score = 0;
      qTerms.forEach(function (t) {
        if (!df[t]) return;
        var tf = 0;
        for (var i = 0; i < d.toks.length; i++) if (d.toks[i] === t) tf++;
        if (!tf) return;
        var idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (d.len / avgdl))));
      });
      return { page: d.page, score: score, snippet: d.raw.slice(0, 180) };
    }).filter(function (x) { return x.score > 0; });

    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, limit || 12);
  }

  global.BookStore = {
    getMeta: getMeta, setMeta: setMeta, saveResumeState: saveResumeState,
    getPageText: getPageText, setPageText: setPageText,
    getLessonExp: getLessonExp, setLessonExp: setLessonExp,
    getLessonWs: getLessonWs, setLessonWs: setLessonWs,
    normalizeToc: normalizeToc, isBadTocTitle: isBadTocTitle, cleanTocTitle: cleanTocTitle,
    normAr: normAr, searchBM25: searchBM25
  };
})(typeof window !== 'undefined' ? window : globalThis);
