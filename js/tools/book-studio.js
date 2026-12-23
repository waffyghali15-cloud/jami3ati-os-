/* ============================================================================
   استوديو دراسة الكتب العميقة — جامعتي OS v69
   - تحميل الكتاب PDF كاملاً محلياً مع حفظه في IndexedDB
   - تقسيم تلقائي حسب الفهرس (3 طبقات صفر-توكن):
     1) فهرس PDF الأصلي (Outline)   2) كشف صفحة الفهرس/المحتويات مع معايرة إزاحة الصفحات
     3) كاشف عناوين الفصول والوحدات  + محرر يدوي كامل للفهرس
   - ضغط محلي ذكي + طلب AI واحد مُجمَّع لكل قسم (ملخص «مهم» و«الأهم» + أسئلة موثّقة + واجبات)
   - كاش دائم في IndexedDB (صفر توكن عند العودة) + مراجعة ذكية + تصدير PDF + بطاقات FSRS
============================================================================ */
var BS_STATE = {
  bookId: null,
  bookData: null,
  bookTab: 'toc',
  secId: null,
  secTab: 'read',
  pageFilter: '',
  budget: 'eco'
};

var BS_BUDGETS = {
  eco: { id: 'eco', label: 'اقتصادي', chars: 3600, maxOut: 1750, qCount: 4, desc: '≈ 1,000 توكن إدخال (الأكثر توفيراً)' },
  bal: { id: 'bal', label: 'متوازن', chars: 6500, maxOut: 2250, qCount: 5, desc: '≈ 1,800 توكن إدخال' },
  full: { id: 'full', label: 'شامل', chars: 11000, maxOut: 2950, qCount: 6, desc: '≈ 3,000 توكن إدخال' }
};

var _BS_SW = /^(هذا|هذه|ذلك|تلك|التي|الذي|الذين|عندما|حيث|وذلك|كذلك|أيضاً|ايضا|عليها|منها|فيها|بينما|يمكن|يكون|تكون|بعض|جميع|خلال|لذلك|لأن|حتى|فقط|على|إلى|عن|مع|من|في|أو|أن|إن|كما|قد|لم|لن|لا|ما|هو|هي|هم|نحن|ليس|غير|بعد|قبل|بين|عند|حول|وفق|ضمن|مثل|أكثر|أقل|كل|أي|إلا|بل|ثم)$/;

function _bsIcon(name, sz) {
  return typeof uiIcon === 'function' ? uiIcon(name, sz || 15) : '';
}

function _bsDigits(s) {
  return String(s || '').replace(/[\u0660-\u0669]/g, function (ch) {
    return String(ch.charCodeAt(0) - 0x0660);
  }).replace(/[\u06F0-\u06F9]/g, function (ch) {
    return String(ch.charCodeAt(0) - 0x06F0);
  });
}

function _bsNorm(s) {
  return _bsDigits(s)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function estimateTokens(str) {
  var len = String(str || '').length;
  return len ? Math.ceil(len / 3.6) : 0;
}

function _bsCleanLine(s) {
  return String(s || '')
    .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
    .replace(/[.\u06D4·•…_\-]{3,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function _bsNewSection(title, startPage, endPage, level, idx) {
  return {
    id: 'sec_' + (idx != null ? idx + '_' : '') + Math.random().toString(36).slice(2, 7),
    title: String(title || 'قسم بدون عنوان').replace(/\s+/g, ' ').trim().slice(0, 120),
    startPage: Math.max(1, parseInt(startPage, 10) || 1),
    endPage: Math.max(1, parseInt(endPage, 10) || parseInt(startPage, 10) || 1),
    level: level || 1,
    status: 'new',
    tasks: [],
    study: null,
    review: { due: 0, reps: 0, lastScore: null }
  };
}

function _bsFinalizeSections(rawList, totalPages) {
  var maxP = Math.max(1, parseInt(totalPages, 10) || 1);
  var seen = {};
  var cleaned = (rawList || []).map(function (it) {
    var sp = Math.max(1, Math.min(maxP, parseInt(it.startPage, 10) || 1));
    var t = String(it.title || '').replace(/\s+/g, ' ').trim();
    return { title: t, startPage: sp, level: it.level || 1, status: it.status, tasks: it.tasks, study: it.study, review: it.review, id: it.id };
  }).filter(function (it) {
    if (!it.title || it.title.length < 2) return false;
    var k = it.startPage + '|' + _bsNorm(it.title).slice(0, 30);
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  }).sort(function (a, b) {
    return a.startPage - b.startPage || a.level - b.level;
  });

  /* إزالة التكرار على نفس الصفحة إذا تطابق العنوان */
  var out = [];
  cleaned.forEach(function (cur, idx) {
    var next = cleaned[idx + 1];
    var ep = next ? Math.max(cur.startPage, next.startPage - 1) : maxP;
    if (next && next.startPage === cur.startPage) ep = cur.startPage;
    var sec = _bsNewSection(cur.title, cur.startPage, Math.min(maxP, ep), cur.level, idx);
    if (cur.id) sec.id = cur.id;
    if (cur.status) sec.status = cur.status;
    if (Array.isArray(cur.tasks)) sec.tasks = cur.tasks;
    if (cur.study) sec.study = cur.study;
    if (cur.review) sec.review = cur.review;
    out.push(sec);
  });
  return out;
}

/* الطبقة 2: كشف صفحة الفهرس المطبوعة ومعايرة إزاحة الصفحات تلقائياً (صفر توكن) */
function parseTocFromText(pages) {
  var pList = Array.isArray(pages) ? pages : [];
  var total = pList.length;
  if (total < 3) return [];

  var tocHeaderRe = /(^|\s)(الفهرس|فهرس\s+المحتويات|المحتويات|قائمة\s+المحتويات|جدول\s+المحتويات|table\s+of\s+contents|contents)(\s|:|$)/i;
  var scanLimit = Math.min(25, total);
  var tocStart = -1;

  for (var i = 0; i < scanLimit; i++) {
    var tNorm = _bsNorm(pList[i].text);
    if (tNorm.length < 15) continue;
    var headSlice = tNorm.slice(0, 140);
    if (tocHeaderRe.test(headSlice)) { tocStart = i; break; }
  }
  if (tocStart < 0) return [];

  var entries = [];
  var lastTocIdx = tocStart;
  var lineEndNumRe = /^(.{4,95}?)\s*(?:[.·•…_\-\s]{2,}|\t|\s{2,}|\s+)(\d{1,4})\s*$/;
  var lineStartNumRe = /^(\d{1,4})\s*(?:[.·•…_\-\s]{2,}|\t|\s+)([\u0600-\u06FFa-zA-Z].{3,95})$/;

  for (var p = tocStart; p < Math.min(tocStart + 6, total); p++) {
    var lines = String(pList[p].text || '').split(/\r?\n/);
    var pageHits = 0;
    lines.forEach(function (rawLn) {
      var ln = _bsDigits(rawLn).trim();
      if (!ln || ln.length < 5 || ln.length > 130) return;
      if (tocHeaderRe.test(_bsNorm(ln)) && ln.length < 30) return;
      var m = lineEndNumRe.exec(ln);
      var title = '', pNum = 0;
      if (m) {
        title = m[1];
        pNum = parseInt(m[2], 10);
      } else {
        var m2 = lineStartNumRe.exec(ln);
        if (m2 && /[\u0600-\u06FF]/.test(m2[2])) {
          pNum = parseInt(m2[1], 10);
          title = m2[2];
        }
      }
      title = title.replace(/[.·•…_\-]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
      if (!title || title.length < 3 || /^\d+$/.test(title)) return;
      if (pNum < 1 || pNum > total + 40 || pNum >= 1900) return;
      entries.push({ title: title, printedPage: pNum });
      pageHits++;
    });
    if (pageHits >= 2) lastTocIdx = p;
    else if (p > tocStart && pageHits === 0) break;
  }

  if (entries.length < 2) return [];

  /* معايرة فرق الترقيم بين الصفحة المطبوعة ورقم صفحة PDF */
  var deltas = [];
  var sample = entries.slice(0, 10);
  sample.forEach(function (en) {
    var keyToks = _bsNorm(en.title).split(' ').filter(function (w) { return w.length >= 3 && !_BS_SW.test(w); }).slice(0, 3);
    if (!keyToks.length) return;
    for (var j = lastTocIdx + 1; j < total; j++) {
      var pgHead = _bsNorm(String(pList[j].text || '').slice(0, 420));
      var matches = keyToks.filter(function (w) { return pgHead.indexOf(w) > -1; }).length;
      if (matches >= Math.min(2, keyToks.length)) {
        var delta = (j + 1) - en.printedPage;
        if (delta >= -2 && delta <= 60) { deltas.push(delta); break; }
      }
    }
  });

  var offset = 0;
  if (deltas.length >= 2) {
    var freq = {}, bestD = deltas[0], bestC = 0;
    deltas.forEach(function (d) {
      freq[d] = (freq[d] || 0) + 1;
      if (freq[d] > bestC) { bestC = freq[d]; bestD = d; }
    });
    offset = bestC >= 2 ? bestD : deltas.sort(function (a, b) { return a - b; })[Math.floor(deltas.length / 2)];
  } else if (deltas.length === 1 && deltas[0] >= 0) {
    offset = deltas[0];
  }

  var mapped = entries.map(function (en) {
    var sp = Math.max(1, Math.min(total, en.printedPage + offset));
    return { title: en.title, startPage: sp, level: /^(الفصل|الباب|الوحدة|chapter|part|unit)/i.test(en.title) ? 1 : 2 };
  });

  /* إبقاء الأقسام الرئيسية فقط إذا كان الفهرس ضخماً جداً (>45 سطراً) */
  if (mapped.length > 45) {
    var majors = mapped.filter(function (m) { return m.level === 1; });
    if (majors.length >= 3) mapped = majors;
  }

  return _bsFinalizeSections(mapped, total);
}

/* الطبقة 3: كاشف عناوين الفصول والوحدات أو تقسيم منطقي متوازن (صفر توكن) */
function buildHeuristicToc(pages) {
  var pList = Array.isArray(pages) ? pages : [];
  var total = pList.length;
  if (!total) return [];

  var headingRe = /^((الفصل|الوحده|الباب|المبحث|المحاضره|الدرس|القسم)\s+(ال(?:اول|اولي|ثاني|ثانيه|ثالث|ثالثه|رابع|رابعه|خامس|خامسه|سادس|سادسه|سابع|سابعه|ثامن|ثامنه|تاسع|تاسعه|عاشر|عاشره|حادي|حاديه)(?:\s+عشر[هة]?)?|\d+)|(chapter|unit|part|section|lecture)\s+(\d+|[ivx]+))(?:\s*[:\-–—]|\s+|$).{0,70}$/i;
  var found = [];

  for (var i = 0; i < total; i++) {
    var lines = String(pList[i].text || '').split(/\r?\n/).slice(0, 12);
    for (var j = 0; j < lines.length; j++) {
      var ln = _bsDigits(lines[j]).replace(/\s+/g, ' ').trim();
      if (ln.length < 5 || ln.length > 90) continue;
      if (/[.؟!،]$/.test(ln) && ln.length > 45) continue;
      var lnCheck = ln.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
      if (headingRe.test(lnCheck)) {
        found.push({ title: ln, startPage: pList[i].n || (i + 1), level: 1 });
        break;
      }
    }
  }

  if (found.length >= 2) return _bsFinalizeSections(found, total);

  /* تقسيم متوازن إذا لم يتوفر فهرس أو عناوين فصول واضحة */
  var chunkSize = total <= 12 ? total : (total <= 60 ? 10 : Math.max(15, Math.ceil(total / 20)));
  var chunks = [];
  for (var sp = 1; sp <= total; sp += chunkSize) {
    var ep = Math.min(total, sp + chunkSize - 1);
    var firstPage = pList[sp - 1];
    var hint = '';
    if (firstPage && firstPage.text) {
      var firstLn = String(firstPage.text).split(/\r?\n/).map(function (z) { return _bsCleanLine(z); }).find(function (z) { return z.length >= 8 && z.length <= 52; });
      if (firstLn) hint = ' — ' + firstLn;
    }
    chunks.push({ title: 'القسم ' + (chunks.length + 1) + ' (ص ' + sp + '–' + ep + ')' + hint, startPage: sp, level: 1 });
  }
  return _bsFinalizeSections(chunks, total);
}

/* ضغط محلي ذكي للنص قبل الإرسال للذكاء: يحفظ الأفكار المحورية ضمن سقف توكن صارم */
function compressSectionForAI(pagesSlice, budgetChars) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var budget = Math.max(800, parseInt(budgetChars, 10) || 3600);

  /* كشف الترويسات والتذييلات المكررة لحذفها تماماً */
  var edgeFreq = {};
  pList.forEach(function (p) {
    var lns = String(p.text || '').split(/\r?\n/).map(function (z) { return z.trim(); }).filter(Boolean);
    if (lns.length >= 3) {
      [lns[0], lns[lns.length - 1]].forEach(function (e) {
        var ne = _bsNorm(e);
        if (ne.length >= 5 && ne.length <= 80) edgeFreq[ne] = (edgeFreq[ne] || 0) + 1;
      });
    }
  });
  var repeatCut = Math.max(3, Math.ceil(pList.length * 0.4));

  var origChars = 0;
  var candidates = [];
  var order = 0;

  pList.forEach(function (p) {
    var rawPage = String(p.text || '');
    origChars += rawPage.length;
    var pgNum = p.n || 1;
    var lines = rawPage.split(/\r?\n/).map(function (z) { return _bsCleanLine(z); }).filter(function (z) {
      if (!z || z.length < 14) return false;
      var nz = _bsNorm(z);
      if (pList.length >= 3 && edgeFreq[nz] >= repeatCut) return false;
      return true;
    });

    lines.forEach(function (ln, li) {
      var parts = ln.split(/(?<=[.؟!؛])\s+/);
      parts.forEach(function (pt) {
        var s = pt.trim();
        if (s.length < 18) return;
        if (s.length > 360) s = s.slice(0, 357) + '…';
        var sc = 0;
        if (/(هو|هي|يعرف بأنه|تعرف بأنها|يُعرَّف|تُعرَّف|عبارة عن|يسمى|يُقصد ب|defined as|refers to|means)/i.test(s)) sc += 5;
        if (/(لأن|بسبب|يؤدي إلى|تؤدي إلى|ينتج عن|باستثناء|إلا في حال|شرط|لا يمكن|قانون|قاعدة|مبدأ|الفرق بين|مقارنة|أهمية|وظيفة|آلية|therefore|however|exception|rule|cause)/i.test(s)) sc += 4;
        if (/\d+/.test(s) && /(%|٪|مم|سم|متر|ثانية|دقيقة|ساعة|درجة|كغ|ملي|بار|فولت|أمبير|عام|سنة|=|±)/.test(s)) sc += 3;
        if (s.length <= 72 && (li === 0 || /:$/.test(s) || /^(الفصل|أولاً|ثانياً|ثالثاً|\d+[.)\-])/.test(s))) sc += 3;
        if (li === 0) sc += 1;
        candidates.push({ pg: pgNum, text: s, sc: sc, ord: order++ });
      });
    });
  });

  if (!candidates.length) {
    return { text: '', origChars: origChars, compChars: 0, savedPct: 0, estTokensIn: 0, estTokensOrig: estimateTokens('a'.repeat(origChars)) };
  }

  /* ترتيب تنازلي حسب الأهمية العلمية، ثم إعادة ترتيب المختار حسب تسلسل الصفحات */
  var ranked = candidates.slice().sort(function (a, b) {
    return b.sc - a.sc || a.ord - b.ord;
  });
  var seenS = {}, picked = [], used = 0;
  for (var i = 0; i < ranked.length; i++) {
    var c = ranked[i];
    var ns = _bsNorm(c.text).slice(0, 48);
    if (seenS[ns]) continue;
    var cost = c.text.length + 10;
    if (used + cost > budget && picked.length >= 2) continue;
    if (used + cost > budget) continue;
    seenS[ns] = 1;
    picked.push(c);
    used += cost;
  }
  picked.sort(function (a, b) { return a.ord - b.ord; });

  var outLines = [], lastPg = -1;
  picked.forEach(function (c) {
    if (c.pg !== lastPg) {
      outLines.push('[ص ' + c.pg + ']');
      lastPg = c.pg;
    }
    outLines.push(c.text);
  });

  var outText = outLines.join('\n').slice(0, budget);
  var compChars = outText.length;
  var savedPct = origChars > 0 ? Math.max(0, Math.round((1 - compChars / origChars) * 100)) : 0;
  return {
    text: outText,
    origChars: origChars,
    compChars: compChars,
    savedPct: savedPct,
    estTokensIn: estimateTokens(outText),
    estTokensOrig: Math.ceil(origChars / 3.6)
  };
}

/* ملخص استخلاصي محلي فوري يعمل دون إنترنت وبصفر توكن */
function localSectionDigest(pagesSlice) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var wordCount = 0;
  var terms = [], numbers = [], scored = [], seen = {};

  pList.forEach(function (p) {
    var txt = String(p.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
    if (!txt) return;
    wordCount += txt.split(/\s+/).filter(Boolean).length;
    txt.split(/[.؟!؛\n]+/).forEach(function (raw) {
      var s = raw.replace(/\s+/g, ' ').trim();
      if (s.length < 28 || s.length > 260) return;
      var ns = _bsNorm(s).slice(0, 48);
      if (seen[ns]) return;
      seen[ns] = 1;

      var dm = /^([\u0600-\u06FFa-zA-Z0-9\s]{3,42}?)\s+(هو|هي|يعرف بأنه|تعرف بأنها|يُعرَّف بأنه|تُعرَّف بأنها|عبارة عن|يُقصد به|يسمى)\s+(.{14,180})$/.exec(s);
      if (dm && terms.length < 8 && dm[1].split(' ').length <= 5) {
        terms.push({ term: dm[1].trim(), def: dm[3].trim(), pg: p.n || 1 });
      }
      if (numbers.length < 6 && /\d+/.test(s) && /(%|٪|مم|سم|متر|ثانية|دقيقة|ساعة|درجة|غرام|كغ|ملي|بار|فولت|أمبير|عام|سنة|=)/.test(s)) {
        numbers.push({ pt: s, pg: p.n || 1 });
      }

      var sc = 0;
      if (dm) sc += 5;
      if (/(لأن|بسبب|يؤدي إلى|ينتج عن|باستثناء|إلا|شرط|قانون|قاعدة|مبدأ|أهمية|وظيفة|الفرق بين|آلية)/.test(s)) sc += 3;
      if (/\d+/.test(s)) sc += 2;
      scored.push({ pt: s, pg: p.n || 1, sc: sc });
    });
  });

  scored.sort(function (a, b) { return b.sc - a.sc; });
  return {
    wordCount: wordCount,
    pageCount: pList.length,
    core: scored.slice(0, 2).map(function (x) { return x.pt; }).join(' — '),
    must: scored.slice(0, 5).map(function (x) { return { pt: x.pt, pg: x.pg }; }),
    important: scored.slice(5, 10).map(function (x) { return { pt: x.pt, pg: x.pg }; }),
    terms: terms,
    numbers: numbers
  };
}

function _bsParseStudyJson(raw) {
  var s = String(raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  var st = s.indexOf('{');
  var en = s.lastIndexOf('}');
  if (st === -1 || en <= st) return null;
  var slice = s.slice(st, en + 1);
  try { return JSON.parse(slice); } catch (e) {
    /* محاولة إصلاح الفواصل الزائدة */
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { return null; }
  }
}

function bsBuildCombinedPrompt(bookTitle, secTitle, rangeStr, budgetId, qCount) {
  var cnt = qCount || (BS_BUDGETS[budgetId] ? BS_BUDGETS[budgetId].qCount : 4);
  return 'أستاذ جامعي دقيق يدرّس «' + secTitle + '» (' + rangeStr + ') من كتاب «' + bookTitle + '».\n' +
    'أخرج JSON مضغوطاً واحداً فقط (بلا مقدمات أو شرح خارجي) مبنياً حصراً على النص المعطى:\n' +
    '1) "core": خلاصة مركّزة للقسم (جملتين فقط).\n' +
    '2) "must": 4-6 نقاط «الأهم للامتحان» (تعريفات حاسمة/قوانين/استثناءات/أرقام حرجة).\n' +
    '3) "important": 4-6 نقاط «مهم» (آليات، أسباب، فروق).\n' +
    '4) "tasks": 2-3 واجبات عملية قصيرة للطالب (تطبيق/تلخيص/حفظ/مسألة).\n' +
    '5) "questions": ' + cnt + ' أسئلة امتحانية حقيقية صعبة بمموّهات متقاربة؛ كل سؤال يحوي اقتباساً حرفياً "quote" (8-22 كلمة) ورقم الصفحة "pg". يُمنع "كل ما سبق" أو الاختلاق.\n' +
    'الصيغة:\n{"core":"","must":[{"pt":"","pg":1}],"important":[{"pt":"","pg":1}],"tasks":[{"t":"","kind":"تطبيق"}],"questions":[{"q":"","o":["","","",""],"a":0,"e":"","quote":"","pg":1,"bloom":"تحليل|تطبيق|استثناء|تعريف دقيق","imp":3}]}';
}

/* ============================================================================
   استيراد الكتاب PDF كاملاً وحفظه في IndexedDB
============================================================================ */
async function importFullBook(file, meta, onProgress) {
  meta = meta || {};
  var pdfjs = await loadPdfJs();
  if (onProgress) onProgress(8, 'قراءة وحفظ ملف الكتاب كاملاً…');
  var buf = await file.arrayBuffer();
  var blob = new Blob([buf], { type: 'application/pdf' });
  var id = uid();
  var bookFileName = String(meta.fname || file.name || 'book.pdf');
  var pdfId = 'pdf_book_' + id;
  var bookDataKey = 'book_data_' + id;
  await IDB.set(pdfId, { blob: blob, name: bookFileName, size: file.size || blob.size }, 'pdfs');

  var pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  var N = pdf.numPages;
  var pages = [];
  var thumb = null;
  var garbledCount = 0;

  try {
    var p1 = await pdf.getPage(1);
    var vp1 = p1.getViewport({ scale: 1 });
    var sc = Math.min(0.65, 220 / Math.max(200, vp1.width));
    var vp = p1.getViewport({ scale: sc });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width);
    cv.height = Math.floor(vp.height);
    var c2 = cv.getContext('2d');
    c2.fillStyle = '#ffffff';
    c2.fillRect(0, 0, cv.width, cv.height);
    await p1.render({ canvasContext: c2, viewport: vp }).promise;
    thumb = cv.toDataURL('image/jpeg', 0.6);
  } catch (e) {}

  /* 1) استخراج كامل صفحات الكتاب */
  for (var i = 1; i <= N; i++) {
    if (onProgress && (i === 1 || i % 10 === 0 || i === N)) {
      onProgress(15 + Math.round((i / N) * 68), 'استخراج نص الصفحة ' + i + ' من ' + N);
    }
    var txt = '';
    var ocrNeeded = false;
    try {
      var pg = await pdf.getPage(i);
      var tc = await pg.getTextContent();
      var raw = cleanExtractedText(extractVisualPageText(tc.items));
      if (raw && !isGarbledText(raw)) txt = raw;
      else if (raw) ocrNeeded = true;
    } catch (e) {}
    if (ocrNeeded) garbledCount++;
    pages.push({ n: i, text: txt, src: 'pdf', ocrNeeded: ocrNeeded });
  }

  /* 2) كشف الفهرس بثلاث طبقات (Outline -> Printed TOC -> Heuristic) */
  if (onProgress) onProgress(88, 'تقسيم الكتاب حسب الفهرس…');
  var sections = [];
  var tocSource = 'heuristic';

  try {
    var outline = await pdf.getOutline();
    if (Array.isArray(outline) && outline.length) {
      var rawOut = [];
      async function walkOutline(items, level) {
        for (var k = 0; k < items.length; k++) {
          var item = items[k];
          if (!item || !item.title) continue;
          var dest = item.dest;
          var pageIdx = -1;
          try {
            if (typeof dest === 'string') dest = await pdf.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) pageIdx = await pdf.getPageIndex(dest[0]);
          } catch (e) {}
          if (pageIdx >= 0 && pageIdx < N) {
            rawOut.push({ title: item.title, startPage: pageIdx + 1, level: level });
          }
          if (level < 2 && Array.isArray(item.items) && item.items.length && rawOut.length < 60) {
            await walkOutline(item.items, level + 1);
          }
        }
      }
      await walkOutline(outline, 1);
      if (rawOut.length >= 2) {
        sections = _bsFinalizeSections(rawOut, N);
        tocSource = 'outline';
      }
    }
  } catch (e) {}

  try { pdf.destroy(); } catch (e) {}

  if (sections.length < 2) {
    var printed = parseTocFromText(pages);
    if (printed.length >= 2) {
      sections = printed;
      tocSource = 'toc_page';
    }
  }
  if (sections.length < 2) {
    sections = buildHeuristicToc(pages);
    tocSource = 'heuristic';
  }

  if (onProgress) onProgress(95, 'حفظ الفهرس والبيانات محلياً…');
  var bookData = {
    id: id,
    pages: pages,
    sections: sections,
    tocSource: tocSource,
    garbledCount: garbledCount,
    tokenUsed: 0,
    tokenSaved: 0,
    defaultBudget: 'eco',
    thumb: thumb || '',
    updatedAt: Date.now()
  };
  await IDB.set(bookDataKey, bookData, 'kv');

  var title = String(meta.title || bookFileName.replace(/\.pdf$/i, '')).trim() || 'كتاب جديد';
  var rec = {
    id: id,
    title: title,
    author: String(meta.author || '').trim(),
    subject: String(meta.subject || '').trim(),
    type: 'كتاب',
    note: String(meta.note || '').trim(),
    fname: bookFileName,
    pdfId: pdfId,
    bookDataKey: bookDataKey,
    numPages: N,
    sectionCount: sections.length,
    doneSections: 0,
    aiSections: 0,
    tocSource: tocSource,
    fav: 0,
    ts: Date.now()
  };
  var list = rfsList();
  list.unshift(rec);
  rfsSaveList(list);
  if (onProgress) onProgress(100, 'اكتملت فهرسة الكتاب');
  return rec;
}

async function upgradeLegacyRefToBook(refId) {
  var list = rfsList();
  var r = list.find(function (x) { return x.id === refId; });
  if (!r || !r.fk) return toast('لا يوجد ملف PDF مرفق للترقية');
  var blob = await IDB.get(r.fk, 'files');
  if (!blob) return toast('تعذّر العثور على ملف PDF');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File)
    ? blob
    : new Blob([blob], { type: 'application/pdf' });
  ldShow('فهرسة الكتاب كاملاً');
  try {
    var rec = await importFullBook(fileObj, { title: r.title, author: r.author, subject: r.subject, note: r.note, fname: r.fname || (r.title + '.pdf') }, function (pct, msg) {
      ldSet(pct, msg);
    });
    /* إزالة النسخة القديمة فقط بعد نجاح الاستيراد */
    await IDB.del(r.fk, 'files');
    var nextList = rfsList().filter(function (x) { return x.id !== refId; });
    rfsSaveList(nextList);
    ldHide();
    toast('تم تقسيم الكتاب إلى ' + rec.sectionCount + ' قسم ✓');
    openBookStudio(rec.id);
  } catch (e) {
    ldHide();
    toast('تعذّرت الفهرسة: ' + e.message);
  }
}

/* ============================================================================
   عمليات الحفظ والوصول للكتاب
============================================================================ */
function _bsGetMeta(bookId) {
  return rfsList().find(function (x) { return x.id === bookId; }) || null;
}

async function _bsLoadBook(bookId) {
  var meta = _bsGetMeta(bookId);
  if (!meta || !meta.bookDataKey) return null;
  var data = await IDB.get(meta.bookDataKey, 'kv');
  return data ? { meta: meta, data: data } : null;
}

async function _bsSaveBookData(bookId, data) {
  var list = rfsList();
  var meta = list.find(function (x) { return x.id === bookId; });
  if (!meta) return;
  data.updatedAt = Date.now();
  await IDB.set(meta.bookDataKey, data, 'kv');
  meta.sectionCount = (data.sections || []).length;
  meta.doneSections = (data.sections || []).filter(function (s) { return s.status === 'done'; }).length;
  meta.aiSections = (data.sections || []).filter(function (s) { return s.study && s.study.src === 'ai'; }).length;
  meta.tocSource = data.tocSource || meta.tocSource;
  rfsSaveList(list);
}

function _bsSlicePages(data, sec) {
  var sp = Math.max(1, parseInt(sec.startPage, 10) || 1);
  var ep = Math.max(sp, parseInt(sec.endPage, 10) || sp);
  return (data.pages || []).filter(function (p) { return p.n >= sp && p.n <= ep; });
}

async function openBookPdfAt(bookId, pageNum) {
  var meta = _bsGetMeta(bookId);
  if (!meta) return toast('الكتاب غير موجود');
  var rec = meta.pdfId ? await IDB.get(meta.pdfId, 'pdfs') : null;
  var blob = (rec && rec.blob) || (meta.fk ? await IDB.get(meta.fk, 'files') : null);
  if (!blob) return toast('ملف PDF الأصلي غير محفوظ على هذا الجهاز');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File)
    ? blob
    : new Blob([blob], { type: 'application/pdf' });
  fileObj.name = (rec && rec.name) || meta.fname || (meta.title + '.pdf');
  openStandalonePdfReader(fileObj, parseInt(pageNum, 10) || 1);
}

/* ============================================================================
   واجهة استوديو الكتاب (Book Studio)
============================================================================ */
async function openBookStudio(bookId, tab) {
  ldShow('فتح استوديو الكتاب');
  var loaded = await _bsLoadBook(bookId);
  ldHide();
  if (!loaded) return toast('بيانات الفهرس غير متوفرة — أعد استيراد الكتاب');
  BS_STATE.bookId = bookId;
  BS_STATE.bookData = loaded.data;
  BS_STATE.bookTab = tab || BS_STATE.bookTab || 'toc';
  BS_STATE.budget = loaded.data.defaultBudget || 'eco';
  BS_STATE.secId = null;
  _bsRenderStudio();
}

function _bsTocBadge(src) {
  if (src === 'outline') return 'فهرس PDF الأصلي';
  if (src === 'toc_page') return 'فهرس الكتاب المطبوع';
  return 'تقسيم ذكي تلقائي';
}

function _bsRenderStudio() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  if (!meta || !data) return forceCloseOv();
  var secs = data.sections || [];
  var doneN = secs.filter(function (s) { return s.status === 'done'; }).length;
  var pct = secs.length ? Math.round((doneN / secs.length) * 100) : 0;
  var allTasks = [];
  secs.forEach(function (s) {
    (s.tasks || []).forEach(function (tk) { allTasks.push({ secId: s.id, secTitle: s.title, task: tk }); });
  });
  var openTasks = allTasks.filter(function (x) { return !x.task.done; }).length;

  var body = '';
  if (BS_STATE.bookTab === 'toc') {
    body = secs.map(function (s, idx) {
      var pgCount = Math.max(1, (s.endPage - s.startPage) + 1);
      var stCls = s.status === 'done' ? 'ok' : (s.status === 'doing' ? 'info' : '');
      var stLbl = s.status === 'done' ? 'متقَن ✓' : (s.status === 'doing' ? 'قيد الدراسة' : 'لم يبدأ');
      var tDone = (s.tasks || []).filter(function (x) { return x.done; }).length;
      var tAll = (s.tasks || []).length;
      var hasAi = s.study && s.study.src === 'ai';
      var qCount = (s.study && Array.isArray(s.study.questions)) ? s.study.questions.length : 0;
      return '<div class="bk-sec-card" onclick="openBookSection(\'' + esc(meta.id) + '\',\'' + esc(s.id) + '\')">' +
        '<div class="bk-sec-num">' + (idx + 1) + '</div>' +
        '<div class="grow">' +
          '<b>' + esc(s.title) + '</b>' +
          '<small>ص ' + s.startPage + '–' + s.endPage + ' (' + pgCount + ' ص)</small>' +
          '<div class="bk-chips">' +
            (stLbl ? '<span class="chip ' + stCls + '" style="font-size:10px;padding:2px 7px">' + stLbl + '</span>' : '') +
            (hasAi ? '<span class="chip ok" style="font-size:10px;padding:2px 7px">مهم / أهم</span>' : '') +
            (qCount ? '<span class="chip info" style="font-size:10px;padding:2px 7px">' + qCount + ' سؤال</span>' : '') +
            (tAll ? '<span class="chip warn" style="font-size:10px;padding:2px 7px">واجبات ' + tDone + '/' + tAll + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<span class="bk-sec-chev">' + (typeof uiChevronSvg === 'function' ? uiChevronSvg() : '‹') + '</span>' +
      '</div>';
    }).join('') || '<div class="empty">لا توجد أقسام — استخدم «تعديل الفهرس» لإضافة أقسام.</div>';
  } else if (BS_STATE.bookTab === 'tasks') {
    body = allTasks.length ? allTasks.map(function (x) {
      var tk = x.task;
      return '<div class="bk-task-row' + (tk.done ? ' done' : '') + '">' +
        '<input type="checkbox" ' + (tk.done ? 'checked' : '') + ' onchange="bsToggleTask(\'' + esc(x.secId) + '\',\'' + esc(tk.id) + '\')">' +
        '<div class="grow"><b>' + esc(tk.t) + '</b><small>' + esc(x.secTitle) + (tk.kind ? ' · ' + esc(tk.kind) : '') + '</small></div>' +
        '<button type="button" class="pill" style="font-size:10.5px;padding:4px 8px" onclick="bsSendTaskToHw(\'' + esc(x.secId) + '\',\'' + esc(tk.id) + '\')">للواجبات</button>' +
      '</div>';
    }).join('') : '<div class="empty">لا توجد واجبات بعد. افتح أي قسم واضغط «دراسة عميقة ذكية» أو أضف واجباً يدوياً.</div>';
  } else if (BS_STATE.bookTab === 'review') {
    var allQs = [];
    var mustPts = [];
    secs.forEach(function (s) {
      if (s.study && Array.isArray(s.study.questions)) {
        s.study.questions.forEach(function (q) {
          allQs.push(Object.assign({}, q, { bookId: meta.id, lec: meta.title + ' — ' + s.title, subject: meta.subject || meta.title, t: s.title }));
        });
      }
      if (s.study && Array.isArray(s.study.must)) {
        s.study.must.forEach(function (m) { mustPts.push({ sec: s.title, secId: s.id, pt: m.pt, pg: m.pg || s.startPage }); });
      }
    });
    var prioritySecs = secs.slice().sort(function (a, b) {
      var sa = (a.status === 'doing' ? 3 : (a.study ? 2 : 0)) - (a.status === 'done' ? 1 : 0);
      var sb = (b.status === 'doing' ? 3 : (b.study ? 2 : 0)) - (b.status === 'done' ? 1 : 0);
      return sb - sa;
    }).slice(0, 4);

    body =
      '<div class="card">' +
        '<b>مراجعة الكتاب الذكية (0 توكن)</b>' +
        '<small style="display:block;margin:4px 0 10px">تجمع كل أسئلتك الموثّقة ونقاط «الأهم» المحفوظة عبر الأقسام دون أي استهلاك جديد للتوكنز.</small>' +
        '<div class="row">' +
          '<button type="button" class="btn sm" onclick="bsLaunchBookQuiz()" ' + (allQs.length ? '' : 'disabled') + '>اختبار شامل (' + allQs.length + ')</button>' +
          '<button type="button" class="btn g sm" onclick="bsAllQsToCards()" ' + (allQs.length ? '' : 'disabled') + '>حوّل لبطاقات FSRS</button>' +
        '</div>' +
      '</div>' +
      '<h3>أولوية المراجعة الآن</h3>' +
      prioritySecs.map(function (s) {
        return '<div class="bk-sec-card" onclick="openBookSection(\'' + esc(meta.id) + '\',\'' + esc(s.id) + '\')">' +
          '<div class="grow"><b>' + esc(s.title) + '</b><small>ص ' + s.startPage + '–' + s.endPage + (s.status === 'done' ? ' · متقَن' : (s.status === 'doing' ? ' · قيد المراجعة' : ' · لم يُدرس')) + '</small></div>' +
          '<span class="chip ' + (s.status === 'doing' ? 'warn' : (s.study ? 'info' : '')) + '">' + (s.study ? 'مفهرس ذكياً' : 'افتح') + '</span>' +
        '</div>';
      }).join('') +
      (mustPts.length ? '<h3>أهم النقاط الامتحانية (' + mustPts.length + ')</h3>' + mustPts.slice(0, 12).map(function (m) {
        return '<div class="bk-tier-must"><small>' + esc(m.sec) + ' · ص ' + m.pg + '</small><div>' + esc(m.pt) + '</div></div>';
      }).join('') : '');
  } else if (BS_STATE.bookTab === 'tokens') {
    var used = data.tokenUsed || 0;
    var saved = data.tokenSaved || 0;
    var totTok = used + saved || 1;
    var savePct = saved ? Math.round((saved / totTok) * 100) : 0;
    body =
      '<div class="card">' +
        '<b>ميزانية التوكنز والكاش المحلي</b>' +
        '<div class="stat3" style="margin:10px 0">' +
          '<div><b>' + used.toLocaleString() + '</b>مُستهلك</div>' +
          '<div><b>' + saved.toLocaleString() + '</b>مُوفَّر</div>' +
          '<div><b>' + savePct + '%</b>نسبة التوفير</div>' +
        '</div>' +
        '<div class="bk-tok-bar"><i style="width:' + Math.min(100, savePct) + '%"></i></div>' +
        '<small style="display:block;margin-top:8px">كل قسم يُحلَّل بطلب JSON واحد مضغوط فقط ثم يُحفظ للأبد في جهازك (صفر توكن عند إعادة الفتح أو المراجعة).</small>' +
      '</div>' +
      '<div class="card"><b>الوضع الافتراضي للضغط الذكي</b>' +
        '<div class="seg" style="margin-top:8px">' + ['eco', 'bal', 'full'].map(function (k) {
          var b = BS_BUDGETS[k];
          return '<button type="button" class="' + (BS_STATE.budget === k ? 'on' : '') + '" onclick="bsSetDefaultBudget(\'' + k + '\')">' + b.label + '</button>';
        }).join('') + '</div>' +
        '<small>' + BS_BUDGETS[BS_STATE.budget].desc + '</small>' +
      '</div>';
  }

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="forceCloseOv();cRefs()">← المكتبة</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(meta.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',1)">PDF</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="bk-hero">' +
        '<h2>' + esc(meta.title) + '</h2>' +
        '<small>' + esc([meta.author, meta.subject, meta.numPages + ' صفحة', secs.length + ' قسم'].filter(Boolean).join(' · ')) + '</small>' +
        '<div class="bk-hero-meta">' +
          '<span class="bk-hero-chip">' + _bsTocBadge(data.tocSource) + '</span>' +
          '<span class="bk-hero-chip">الإنجاز ' + doneN + '/' + secs.length + ' (' + pct + '%)</span>' +
        '</div>' +
        '<div class="bk-prog"><i style="width:' + pct + '%"></i></div>' +
        '<div class="row" style="margin-top:10px">' +
          '<button type="button" class="btn sm" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',1)">افتح الكتاب PDF</button>' +
          '<button type="button" class="btn g sm" style="background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.26)" onclick="openTocEditor(\'' + esc(meta.id) + '\')">تعديل الفهرس</button>' +
        '</div>' +
      '</div>' +
      (data.garbledCount > 0 ? '<div class="box" style="border-inline-start:3px solid var(--warn)"><small>ملاحظة: يحتوي الكتاب على <b>' + data.garbledCount + '</b> صفحة بترميز/مسح ضوئي غير مقروء نصياً، ويمكنك تصفّحها كـ PDF أصلي داخل القارئ.</small></div>' : '') +
      '<div class="seg">' +
        '<button type="button" class="' + (BS_STATE.bookTab === 'toc' ? 'on' : '') + '" onclick="BS_STATE.bookTab=\'toc\';_bsRenderStudio()">الفهرس (' + secs.length + ')</button>' +
        '<button type="button" class="' + (BS_STATE.bookTab === 'tasks' ? 'on' : '') + '" onclick="BS_STATE.bookTab=\'tasks\';_bsRenderStudio()">مهام (' + openTasks + ')</button>' +
        '<button type="button" class="' + (BS_STATE.bookTab === 'review' ? 'on' : '') + '" onclick="BS_STATE.bookTab=\'review\';_bsRenderStudio()">مراجعة</button>' +
        '<button type="button" class="' + (BS_STATE.bookTab === 'tokens' ? 'on' : '') + '" onclick="BS_STATE.bookTab=\'tokens\';_bsRenderStudio()">التوكنز</button>' +
      '</div>' +
      body +
    '</div>'
  );
}

async function bsSetDefaultBudget(k) {
  BS_STATE.budget = k;
  if (BS_STATE.bookData) {
    BS_STATE.bookData.defaultBudget = k;
    await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  }
  _bsRenderStudio();
}

/* ============================================================================
   محرر الفهرس اليدوي (إضافة / تعديل / حذف / إعادة تقسيم تلقائي)
============================================================================ */
function openTocEditor(bookId) {
  var data = BS_STATE.bookData;
  if (!data || BS_STATE.bookId !== bookId) return;
  var rows = (data.sections || []).map(function (s, i) {
    return '<div class="bk-toc-edit-row">' +
      '<input class="in" data-idx="' + i + '" data-f="title" value="' + esc(s.title) + '" placeholder="عنوان القسم">' +
      '<input class="in" data-idx="' + i + '" data-f="start" type="number" min="1" max="' + data.pages.length + '" value="' + s.startPage + '" style="width:74px;flex:none;text-align:center" dir="ltr">' +
      '<button type="button" class="del" onclick="bsTocRemove(' + i + ')" title="حذف">✕</button>' +
    '</div>';
  }).join('');

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bsRenderStudio()">← الفهرس</button>' +
      '<b>تعديل فهرس الكتاب</b>' +
      '<button type="button" class="x-btn" onclick="bsTocSave()">حفظ</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<small style="display:block;margin-bottom:10px">عدّل عنوان كل قسم أو صفحة البداية (من 1 إلى ' + data.pages.length + ')، وسيُحسب نطاق النهاية تلقائياً.</small>' +
      '<div id="bs-toc-rows">' + rows + '</div>' +
      '<div class="row" style="margin-top:10px">' +
        '<button type="button" class="btn g sm" onclick="bsTocAdd()">+ قسم جديد</button>' +
        '<button type="button" class="btn g sm" onclick="bsTocAutoRedetect()">إعادة فهرسة تلقائية</button>' +
      '</div>' +
      '<button type="button" class="btn" style="margin-top:10px" onclick="bsTocSave()">حفظ الفهرس</button>' +
    '</div>'
  );
}

function _bsCollectTocInputs() {
  var rows = document.querySelectorAll('#bs-toc-rows .bk-toc-edit-row');
  var data = BS_STATE.bookData;
  var out = [];
  rows.forEach(function (row, idx) {
    var tEl = row.querySelector('[data-f="title"]');
    var sEl = row.querySelector('[data-f="start"]');
    var orig = data.sections[idx] || {};
    var t = tEl ? tEl.value.trim() : orig.title;
    var sp = sEl ? parseInt(sEl.value, 10) : orig.startPage;
    if (t) out.push(Object.assign({}, orig, { title: t, startPage: sp || 1 }));
  });
  return out;
}

function bsTocAdd() {
  var cur = _bsCollectTocInputs();
  var lastPg = cur.length ? cur[cur.length - 1].startPage : 1;
  var maxP = BS_STATE.bookData.pages.length;
  cur.push(_bsNewSection('قسم جديد ' + (cur.length + 1), Math.min(maxP, lastPg + 5), maxP, 1, cur.length));
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, maxP);
  openTocEditor(BS_STATE.bookId);
}

function bsTocRemove(idx) {
  var cur = _bsCollectTocInputs();
  cur.splice(idx, 1);
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.pages.length);
  openTocEditor(BS_STATE.bookId);
}

async function bsTocSave() {
  var cur = _bsCollectTocInputs();
  if (!cur.length) return toast('يجب أن يحتوي الكتاب على قسم واحد على الأقل');
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.pages.length);
  BS_STATE.bookData.tocSource = 'manual';
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('تم حفظ الفهرس ✓');
  _bsRenderStudio();
}

function bsTocAutoRedetect() {
  openConfirmModal({
    title: 'إعادة تقسيم الفهرس تلقائياً',
    message: 'سيُعاد بناء الأقسام من نص الكتاب (صفر توكن). هل تتابع؟',
    confirmText: 'إعادة فهرسة',
    cancelText: 'إلغاء',
    onConfirm: async function () {
      var pages = BS_STATE.bookData.pages || [];
      var sec = parseTocFromText(pages);
      var src = 'toc_page';
      if (sec.length < 2) { sec = buildHeuristicToc(pages); src = 'heuristic'; }
      BS_STATE.bookData.sections = sec;
      BS_STATE.bookData.tocSource = src;
      await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
      toast('أُعيد تقسيم الكتاب إلى ' + sec.length + ' قسم ✓');
      _bsRenderStudio();
    }
  });
}

/* ============================================================================
   شاشة الدراسة العميقة لكل قسم (Section Deep Study View)
============================================================================ */
function openBookSection(bookId, secId, tab) {
  BS_STATE.bookId = bookId;
  BS_STATE.secId = secId;
  BS_STATE.secTab = tab || BS_STATE.secTab || 'read';
  BS_STATE.pageFilter = '';
  _bsRenderSection();
}

function _bsCurSec() {
  if (!BS_STATE.bookData || !BS_STATE.secId) return null;
  return (BS_STATE.bookData.sections || []).find(function (s) { return s.id === BS_STATE.secId; }) || null;
}

function _bsRenderSection() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  var sec = _bsCurSec();
  if (!meta || !data || !sec) return _bsRenderStudio();

  var slice = _bsSlicePages(data, sec);
  var digest = localSectionDigest(slice);
  var compPreview = compressSectionForAI(slice, (BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco).chars);
  var body = '';

  if (BS_STATE.secTab === 'read') {
    var pf = _bsNorm(BS_STATE.pageFilter);
    var shownPages = pf ? slice.filter(function (p) { return _bsNorm(p.text).indexOf(pf) > -1; }) : slice;
    body =
      '<div class="card">' +
        '<div class="row-wrap" style="justify-content:space-between;align-items:center">' +
          '<b>الملخص المحلي الفوري</b>' +
          '<span class="chip ok" style="font-size:10px">0 توكن · بدون إنترنت</span>' +
        '</div>' +
        '<small style="display:block;margin:4px 0 8px">' + digest.pageCount + ' صفحة · ' + digest.wordCount.toLocaleString() + ' كلمة</small>' +
        (digest.core ? '<p style="font-size:13px;line-height:1.65;margin:0 0 8px">' + esc(digest.core) + '</p>' : '<small>لا يوجد نص رقمي كافٍ في هذا القسم — افتحه كـ PDF.</small>') +
        (digest.terms.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--b)">مصطلحات وتعريفات مكتشفة (' + digest.terms.length + ')</summary>' +
          digest.terms.map(function (t) {
            return '<div style="margin-top:6px;padding:7px 9px;border-radius:10px;background:var(--c2);font-size:12.5px"><b>' + esc(t.term) + ':</b> ' + esc(t.def) + ' <small>(ص ' + t.pg + ')</small></div>';
          }).join('') + '</details>' : '') +
        (digest.numbers.length ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--b)">أرقام وشروط حرجة (' + digest.numbers.length + ')</summary>' +
          digest.numbers.map(function (n) {
            return '<div style="margin-top:5px;font-size:12px">• ' + esc(n.pt) + ' <small>(ص ' + n.pg + ')</small></div>';
          }).join('') + '</details>' : '') +
      '</div>' +
      '<input class="in" placeholder="ابحث داخل صفحات هذا القسم…" value="' + esc(BS_STATE.pageFilter) + '" oninput="BS_STATE.pageFilter=this.value;_bsRenderSection()" style="margin-bottom:10px">' +
      shownPages.slice(0, 25).map(function (p) {
        return '<div class="card" style="padding:12px">' +
          '<div class="row-wrap" style="justify-content:space-between;align-items:center;margin-bottom:6px">' +
            '<b style="font-size:12.5px;color:var(--b)">صفحة ' + p.n + '</b>' +
            '<button type="button" class="pill" style="font-size:10.5px;padding:2px 9px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + p.n + ')">افتح في PDF</button>' +
          '</div>' +
          (p.text ? '<div style="font-size:13px;line-height:1.75;white-space:pre-wrap">' + esc(p.text) + '</div>' : '<small>صفحة مصوّرة أو فارغة — افتحها داخل قارئ PDF.</small>') +
        '</div>';
      }).join('') +
      (shownPages.length > 25 ? '<small style="display:block;text-align:center">يُعرض أول 25 صفحة لتسريع التصفّح — استخدم البحث أعلاه أو افتح PDF.</small>' : '');
  } else if (BS_STATE.secTab === 'summary') {
    var st = sec.study;
    var tokDesc = compPreview.savedPct > 0
      ? ('يُضغط النص محلياً من <b>' + compPreview.estTokensOrig.toLocaleString() + '</b> إلى ≈ <b>' + compPreview.estTokensIn.toLocaleString() + '</b> توكن (توفير ' + compPreview.savedPct + '%) ويُخرج «الأهم» + «مهم» + «أسئلة موثّقة» + «واجبات» في طلب واحد.')
      : ('حجم النص خفيف (≈ <b>' + compPreview.estTokensIn.toLocaleString() + '</b> توكن) — يُحلَّل بطلب واحد مُجمَّع يُخرج «الأهم» + «مهم» + «أسئلة موثّقة» + «واجبات».');
    body =
      '<div class="card">' +
        '<b>الدراسة العميقة الذكية (طلب واحد فقط)</b>' +
        '<small style="display:block;margin:4px 0 8px">' + tokDesc + '</small>' +
        '<div class="seg">' + ['eco', 'bal', 'full'].map(function (k) {
          var b = BS_BUDGETS[k];
          return '<button type="button" class="' + (BS_STATE.budget === k ? 'on' : '') + '" onclick="BS_STATE.budget=\'' + k + '\';_bsRenderSection()">' + b.label + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="btn" onclick="bsRunDeepStudy()">' + (st && st.src === 'ai' ? 'إعادة التحليل العميق' : 'دراسة عميقة ذكية (طلب واحد)') + '</button>' +
        (st && st.src === 'ai' ? '<small style="display:block;margin-top:6px;color:var(--ok);font-weight:700">✓ محفوظ محلياً — إعادة فتحه تستهلك 0 توكن</small>' : '') +
      '</div>' +
      (st ?
        (st.core ? '<div class="card"><b>الخلاصة التنفيذية</b><p style="margin:6px 0 0;font-size:13.5px;line-height:1.7">' + esc(st.core) + '</p></div>' : '') +
        '<h3>الأهم للامتحان (' + (st.must || []).length + ')</h3>' +
        (st.must || []).map(function (m, i) {
          return '<div class="bk-tier-must">' +
            '<div class="row-wrap" style="justify-content:space-between;align-items:center;margin-bottom:3px">' +
              '<small>الأهم #' + (i + 1) + (m.pg ? ' · ص ' + m.pg : '') + '</small>' +
              (m.pg ? '<button type="button" class="pill" style="font-size:10px;padding:1px 7px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + (parseInt(m.pg, 10) || sec.startPage) + ')">ص ' + m.pg + '</button>' : '') +
            '</div>' +
            '<div>' + esc(m.pt) + '</div>' +
          '</div>';
        }).join('') +
        '<h3>مهم للفهم والربط (' + (st.important || []).length + ')</h3>' +
        (st.important || []).map(function (m, i) {
          return '<div class="bk-tier-imp">' +
            '<div class="row-wrap" style="justify-content:space-between;align-items:center;margin-bottom:3px">' +
              '<small>مهم #' + (i + 1) + (m.pg ? ' · ص ' + m.pg : '') + '</small>' +
              (m.pg ? '<button type="button" class="pill" style="font-size:10px;padding:1px 7px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + (parseInt(m.pg, 10) || sec.startPage) + ')">ص ' + m.pg + '</button>' : '') +
            '</div>' +
            '<div>' + esc(m.pt) + '</div>' +
          '</div>';
        }).join('') +
        '<div class="row" style="margin-top:8px"><button type="button" class="btn g sm" onclick="bsExportSectionPdf()">تصدير ملخص PDF</button></div>'
      : '<div class="box"><small>لم يُولَّد ملخص عميق لهذا القسم بعد. اضغط الزر أعلاه للحصول على تحليل «مهم / أهم» موثّق بالصفحات، أو أضف ملاحظاتك يدوياً أدناه.</small></div>') +
      '<div class="card" style="margin-top:10px"><b>إضافة نقطة يدوية للملخص</b>' +
        '<div class="row" style="margin-top:8px">' +
          '<input class="in" id="bs-note-in" placeholder="اكتب فكرة أو قاعدة…">' +
          '<select class="in" id="bs-note-tier" style="width:94px;flex:none"><option value="must">الأهم</option><option value="important">مهم</option></select>' +
        '</div>' +
        '<button type="button" class="btn g sm" style="margin-top:8px" onclick="bsAddSummaryPoint()">حفظ في الملخص</button>' +
      '</div>';
  } else if (BS_STATE.secTab === 'tasks') {
    var tks = sec.tasks || [];
    body =
      '<div class="card">' +
        '<div class="row">' +
          '<input class="in" id="bs-tk-in" placeholder="أضف واجباً أو تمريناً لهذا القسم…">' +
          '<button type="button" class="btn sm" style="flex:none" onclick="bsAddTask()">إضافة</button>' +
        '</div>' +
      '</div>' +
      (tks.length ? tks.map(function (tk) {
        return '<div class="bk-task-row' + (tk.done ? ' done' : '') + '">' +
          '<input type="checkbox" ' + (tk.done ? 'checked' : '') + ' onchange="bsToggleTask(\'' + esc(sec.id) + '\',\'' + esc(tk.id) + '\')">' +
          '<div class="grow"><b>' + esc(tk.t) + '</b><small>' + esc(tk.kind || 'مهمة') + '</small></div>' +
          '<button type="button" class="pill" style="font-size:10.5px;padding:4px 8px" onclick="bsSendTaskToHw(\'' + esc(sec.id) + '\',\'' + esc(tk.id) + '\')">للواجبات</button>' +
          '<button type="button" class="del" onclick="bsDelTask(\'' + esc(tk.id) + '\')">✕</button>' +
        '</div>';
      }).join('') : '<div class="empty">لا واجبات بعد لهذا القسم. أضفها يدوياً أو شغّل «الدراسة العميقة».</div>');
  } else if (BS_STATE.secTab === 'quiz') {
    var qs = (sec.study && Array.isArray(sec.study.questions)) ? sec.study.questions : [];
    body =
      '<div class="card">' +
        '<div class="row">' +
          '<button type="button" class="btn sm" onclick="bsLaunchSectionQuiz()" ' + (qs.length ? '' : 'disabled') + '>اختبرني (' + qs.length + ')</button>' +
          '<button type="button" class="btn g sm" onclick="bsSectionQsToCards()" ' + (qs.length ? '' : 'disabled') + '>بطاقات FSRS</button>' +
        '</div>' +
        '<button type="button" class="btn g sm" style="margin-top:8px;width:100%" onclick="bsGenOfflineSectionQs()">توليد أسئلة محلية (0 توكن)</button>' +
      '</div>' +
      (qs.length ? qs.map(function (q, i) {
        return '<div class="card">' +
          '<div class="row-wrap" style="align-items:center;margin-bottom:5px">' +
            '<span class="chip info" style="font-size:10px;padding:2px 7px">س ' + (i + 1) + '</span>' +
            (q.bloom ? '<span class="chip" style="font-size:10px;padding:2px 7px">' + esc(q.bloom) + '</span>' : '') +
            (q.verified ? '<span class="chip ok" style="font-size:10px;padding:2px 7px">' + (q.exactQuote ? 'اقتباس حرفي ✓' : 'موثّق ' + (q.matchPct || 100) + '%') + '</span>' : '') +
          '</div>' +
          '<b style="font-size:13.5px;line-height:1.55">' + esc(q.q) + '</b>' +
          '<small style="display:block;margin-top:6px;color:var(--ok)"><b>الجواب:</b> ' + esc((q.o || [])[q.a] || '') + '</small>' +
          (q.e ? '<small style="display:block;margin-top:3px">' + esc(q.e) + '</small>' : '') +
          (q.quote ? '<div class="bk-quote">«' + esc(q.quote) + '»' + (q.pg ? ' <button type="button" class="pill" style="font-size:9.5px;padding:1px 6px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + (parseInt(q.pg, 10) || sec.startPage) + ')">ص ' + q.pg + '</button>' : '') + '</div>' : '') +
        '</div>';
      }).join('') : '<div class="empty">لا توجد أسئلة متوقعة بعد — شغّل «دراسة عميقة ذكية» أو «توليد أسئلة محلية».</div>');
  }

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bsRenderStudio()">← الفهرس</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(sec.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + sec.startPage + ')">ص ' + sec.startPage + '</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="card" style="padding:10px 12px">' +
        '<div class="row-wrap" style="justify-content:space-between;align-items:center">' +
          '<small>نطاق القسم: <b>ص ' + sec.startPage + '–' + sec.endPage + '</b></small>' +
          '<div class="row" style="flex:none;gap:4px">' +
            [['new', 'جديد'], ['doing', 'أدرسه'], ['done', 'متقَن ✓']].map(function (st) {
              return '<button type="button" class="pill ' + (sec.status === st[0] ? 'on' : '') + '" style="font-size:10.5px;padding:3px 8px" onclick="bsSetSecStatus(\'' + st[0] + '\')">' + st[1] + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="seg">' +
        '<button type="button" class="' + (BS_STATE.secTab === 'read' ? 'on' : '') + '" onclick="BS_STATE.secTab=\'read\';_bsRenderSection()">الدراسة</button>' +
        '<button type="button" class="' + (BS_STATE.secTab === 'summary' ? 'on' : '') + '" onclick="BS_STATE.secTab=\'summary\';_bsRenderSection()">مهم / أهم</button>' +
        '<button type="button" class="' + (BS_STATE.secTab === 'tasks' ? 'on' : '') + '" onclick="BS_STATE.secTab=\'tasks\';_bsRenderSection()">واجبات</button>' +
        '<button type="button" class="' + (BS_STATE.secTab === 'quiz' ? 'on' : '') + '" onclick="BS_STATE.secTab=\'quiz\';_bsRenderSection()">الأسئلة</button>' +
      '</div>' +
      body +
    '</div>'
  );
}

async function bsSetSecStatus(st) {
  var sec = _bsCurSec();
  if (!sec) return;
  var prev = sec.status;
  sec.status = st;
  if (st === 'done' && prev !== 'done' && typeof bump === 'function') bump(15);
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  _bsRenderSection();
}

async function bsRunDeepStudy() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = _bsCurSec();
  if (!meta || !sec) return;
  var slice = _bsSlicePages(BS_STATE.bookData, sec);
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco;
  var comp = compressSectionForAI(slice, bCfg.chars);
  if (!comp.text || comp.text.length < 40) return toast('لا يوجد نص مستخرج كافٍ في هذا القسم — افتحه كـ PDF');

  ldShow('دراسة عميقة موفّرة للتوكنز');
  ldSet(35, 'ضغط النص محلياً (' + comp.savedPct + '% توفير)…');
  try {
    var sysPrompt = bsBuildCombinedPrompt(meta.title, sec.title, 'ص ' + sec.startPage + '–' + sec.endPage, bCfg.id, bCfg.qCount);
    var raw = await callGroqMessages([
      { role: 'system', content: sysPrompt },
      { role: 'user', content: comp.text }
    ], 0.28, bCfg.maxOut, { cache: 1 });

    ldSet(78, 'تدقيق الأسئلة والمقتبسات نصياً…');
    var parsed = _bsParseStudyJson(raw);
    if (!parsed) throw new Error('تعذّر تحليل رد الذكاء — أعد المحاولة');

    var audited = (typeof auditAndFilterQuestions === 'function')
      ? auditAndFilterQuestions(parsed.questions || [], slice, [], { minOverlap: 38, rejectTrivial: true })
      : { questions: parsed.questions || [], dropped: 0 };

    sec.study = {
      src: 'ai',
      budget: bCfg.id,
      at: Date.now(),
      core: String(parsed.core || '').trim(),
      must: (parsed.must || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || sec.startPage }; }).filter(function (m) { return m.pt; }),
      important: (parsed.important || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || sec.startPage }; }).filter(function (m) { return m.pt; }),
      questions: audited.questions
    };

    /* دمج الواجبات الجديدة دون مسح واجبات الطالب اليدوية */
    var existingT = {};
    (sec.tasks || []).forEach(function (t) { existingT[_bsNorm(t.t)] = 1; });
    (parsed.tasks || []).forEach(function (tk) {
      var txt = String((tk && tk.t) || tk || '').trim();
      if (txt && !existingT[_bsNorm(txt)]) {
        existingT[_bsNorm(txt)] = 1;
        sec.tasks.push({ id: uid(), t: txt, kind: (tk && tk.kind) || 'مهمة', done: false });
      }
    });

    if (sec.status === 'new') sec.status = 'doing';
    var estUsed = estimateTokens(sysPrompt) + comp.estTokensIn + estimateTokens(raw);
    var estSaved = Math.max(0, comp.estTokensOrig - comp.estTokensIn) + Math.round(estUsed * 1.6);
    BS_STATE.bookData.tokenUsed = (BS_STATE.bookData.tokenUsed || 0) + estUsed;
    BS_STATE.bookData.tokenSaved = (BS_STATE.bookData.tokenSaved || 0) + estSaved;

    await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
    ldHide();
    var msg = 'تم التحليل العميق (≈' + estUsed + ' توكن · حُذف ' + audited.dropped + ' سؤال غير مطابق)';
    if (!audited.dropped) msg = 'تم التحليل العميق وحُفظ للأبد (≈' + estUsed + ' توكن) ✓';
    toast(msg, 4000);
    _bsRenderSection();
  } catch (e) {
    ldHide();
    toast(e.message);
  }
}

async function bsAddSummaryPoint() {
  var inp = $('bs-note-in');
  var tier = ($('bs-note-tier') && $('bs-note-tier').value) || 'must';
  var txt = inp ? inp.value.trim() : '';
  if (!txt) return;
  var sec = _bsCurSec();
  if (!sec.study) sec.study = { src: 'manual', core: '', must: [], important: [], questions: [] };
  sec.study[tier] = sec.study[tier] || [];
  sec.study[tier].push({ pt: txt, pg: sec.startPage });
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('حُفظت النقطة ✓');
  _bsRenderSection();
}

async function bsAddTask() {
  var inp = $('bs-tk-in');
  var txt = inp ? inp.value.trim() : '';
  if (!txt) return;
  var sec = _bsCurSec();
  sec.tasks = sec.tasks || [];
  sec.tasks.unshift({ id: uid(), t: txt, kind: 'يدوي', done: false });
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  _bsRenderSection();
}

async function bsToggleTask(secId, taskId) {
  var sec = (BS_STATE.bookData.sections || []).find(function (s) { return s.id === secId; });
  if (!sec) return;
  var tk = (sec.tasks || []).find(function (x) { return x.id === taskId; });
  if (!tk) return;
  tk.done = !tk.done;
  if (tk.done && typeof bump === 'function') bump(5);
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  if (BS_STATE.secId) _bsRenderSection(); else _bsRenderStudio();
}

async function bsDelTask(taskId) {
  var sec = _bsCurSec();
  if (!sec) return;
  sec.tasks = (sec.tasks || []).filter(function (x) { return x.id !== taskId; });
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  _bsRenderSection();
}

function bsSendTaskToHw(secId, taskId) {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = (BS_STATE.bookData.sections || []).find(function (s) { return s.id === secId; });
  var tk = sec && (sec.tasks || []).find(function (x) { return x.id === taskId; });
  if (!tk) return;
  var hw = getData().hw;
  var title = tk.t + ' (' + sec.title + ')';
  if (hw.some(function (h) { return _bsNorm(h.t) === _bsNorm(title); })) return toast('موجود مسبقاً في الواجبات');
  hw.unshift({ id: uid(), t: title, sub: (meta && meta.subject) || (meta && meta.title) || 'كتاب', due: '', done: false });
  if (typeof persistData === 'function') persistData();
  toast('أُرسل إلى قائمة الواجبات ✓');
}

async function bsGenOfflineSectionQs() {
  var sec = _bsCurSec();
  if (!sec || typeof localQs !== 'function') return toast('المولّد المحلي غير متاح');
  var slice = _bsSlicePages(BS_STATE.bookData, sec);
  var qs = localQs({ title: sec.title }, slice, 6);
  if (!qs.length) return toast('النص قصير أو غير رقمي لتوليد أسئلة محلية');
  if (!sec.study) sec.study = { src: 'local', core: '', must: [], important: [], questions: [] };
  sec.study.questions = qs;
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('وُلّد ' + qs.length + ' سؤال محلي (0 توكن) ✓');
  _bsRenderSection();
}

function bsLaunchSectionQuiz() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = _bsCurSec();
  var qs = (sec && sec.study && sec.study.questions) || [];
  if (!qs.length || typeof launchQuiz !== 'function') return toast('لا توجد أسئلة بعد');
  var enriched = qs.map(function (q) {
    return Object.assign({}, q, { bookId: meta.id, lec: sec.title, subject: meta.subject || meta.title, t: sec.title });
  });
  launchQuiz(sec.title, enriched, meta.subject || meta.title);
}

function bsLaunchBookQuiz() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var all = [];
  (BS_STATE.bookData.sections || []).forEach(function (s) {
    ((s.study && s.study.questions) || []).forEach(function (q) {
      all.push(Object.assign({}, q, { bookId: meta.id, lec: s.title, subject: meta.subject || meta.title, t: s.title }));
    });
  });
  if (!all.length || typeof launchQuiz !== 'function') return toast('ادرس قسماً واحداً على الأقل لتجميع الأسئلة');
  launchQuiz('مراجعة: ' + meta.title, all.slice(0, 20), meta.subject || meta.title);
}

function _bsPushQuestionsToCards(qs, subject, lecLabel) {
  var d = getData();
  d.cards = d.cards || [];
  var existing = {};
  d.cards.forEach(function (c) { existing[_bsNorm(c.q)] = 1; });
  var added = 0;
  qs.forEach(function (q) {
    if (!q || !q.q || existing[_bsNorm(q.q)]) return;
    existing[_bsNorm(q.q)] = 1;
    var ans = (q.o && q.o[q.a] != null) ? q.o[q.a] : '';
    var aTxt = ans + (q.e ? '\n' + q.e : '') + (q.pg ? ' (ص ' + q.pg + ')' : '');
    d.cards.push({ id: uid(), subject: subject, lecId: '', q: q.q, a: aTxt, s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: Date.now() });
    added++;
  });
  if (added && typeof persistData === 'function') persistData();
  toast(added ? ('أُضيفت ' + added + ' بطاقة إلى FSRS ✓') : 'كل الأسئلة موجودة مسبقاً كبطاقات');
}

function bsSectionQsToCards() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = _bsCurSec();
  var qs = (sec && sec.study && sec.study.questions) || [];
  _bsPushQuestionsToCards(qs, (meta && meta.subject) || (meta && meta.title) || 'كتاب', sec ? sec.title : '');
}

function bsAllQsToCards() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var all = [];
  (BS_STATE.bookData.sections || []).forEach(function (s) {
    ((s.study && s.study.questions) || []).forEach(function (q) { all.push(q); });
  });
  _bsPushQuestionsToCards(all, (meta && meta.subject) || (meta && meta.title) || 'كتاب', meta ? meta.title : '');
}

function bsExportSectionPdf() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = _bsCurSec();
  if (!sec || !sec.study || typeof exportArabicDocumentToPdf !== 'function') return toast('لا يوجد ملخص للتصدير');
  var sections = [];
  if (sec.study.core) sections.push({ heading: 'الخلاصة التنفيذية', paras: [{ text: sec.study.core }] });
  if ((sec.study.must || []).length) sections.push({ heading: 'الأهم للامتحان', paras: sec.study.must.map(function (m) { return { text: '• ' + m.pt + (m.pg ? ' (ص ' + m.pg + ')' : ''), hl: true }; }) });
  if ((sec.study.important || []).length) sections.push({ heading: 'مهم للفهم والربط', paras: sec.study.important.map(function (m) { return { text: '• ' + m.pt + (m.pg ? ' (ص ' + m.pg + ')' : '') }; }) });
  if ((sec.tasks || []).length) sections.push({ heading: 'واجبات القسم', paras: sec.tasks.map(function (t) { return { text: (t.done ? '☑ ' : '☐ ') + t.t }; }) });
  exportArabicDocumentToPdf({
    title: sec.title,
    subtitle: meta.title + ' · ص ' + sec.startPage + '–' + sec.endPage,
    filename: meta.title + ' - ' + sec.title,
    sections: sections
  });
}
