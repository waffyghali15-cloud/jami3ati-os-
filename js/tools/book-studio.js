/* ============================================================================
   المكتبة الأكاديمية — جامعتي OS v71
   5 محركات أساسية متكاملة (بلا أي لغة مسرحية أو حشو):
   1) محرك الاستيراد والتدقيق صفحةً بصفحة + حفظ مستقل (book_pg_<id>_<n>) + إنقاذ VisionOcr
   2) محرك الفهرسة الهيكلية الحقيقية (4 طبقات + فهرس آخر الكتاب + فرض البدء من ص 1 وتفكيك الوحدات الضخمة)
   3) محرك الوعي الشامل بالكتاب (bookIndex + Local RAG + موجه أسئلة book_wide / lesson_local)
   4) محرك الشرح متعدد التخصصات (حفظ التشكيل والشعر دون تداخل الروابط + معادلات KaTeX متعددة الأسطر + تنظيف LaTeX للصوت + إكمال تلقائي)
   5) محرك استخلاص الأسئلة والنقاط المهمة (بوابة تحقق مزدوجة تمنع قلب النفي والاقتباس المبعثر والأرقام والمفاهيم غير المدعومة)
============================================================================ */
var BS_STATE = {
  bookId: null,
  bookData: null,
  pagesCache: null,
  tab: 'toc',       /* toc | study | qa */
  lessonIdx: 0,
  partIdx: 0,
  showRaw: false,
  speaking: false,
  searchQ: '',
  chatHistory: [],  /* ذاكرة الحوار النشطة للكتاب (آخر 6 رسائل تُرسل للنموذج) */
  budget: 'bal'
};

var BS_BUDGETS = {
  eco:  { id: 'eco',  label: 'مختصر',  chars: 3200, maxOut: 2200, qCount: 3 },
  bal:  { id: 'bal',  label: 'قياسي',  chars: 4800, maxOut: 2800, qCount: 4 },
  full: { id: 'full', label: 'مفصّل',  chars: 7200, maxOut: 3600, qCount: 5 }
};

var BP_DOMAINS = {
  arabic_lit: {
    id: 'arabic_lit',
    label: 'اللغة العربية والأدب والشعر',
    short: 'أدب ولغة عربية',
    rules: 'حافظ على التشكيل العربي الأصلي حرفياً. انقل الأبيات الشعرية كما وردت في سطر مستقل بصيغة «الشطر الأول *** الشطر الثاني». التزم بمصطلحات النحو والبلاغة والعروض والأدب (إعراب، بحر، قافية، استعارة، تشبيه، كناية).'
  },
  stem_math: {
    id: 'stem_math',
    label: 'الرياضيات والفيزياء والهندسة',
    short: 'رياضيات وعلوم دقيقة',
    rules: 'انقل جميع المعادلات والرموز سليمة تماماً بصيغة LaTeX ($...$ للمضمنة و$$\\n...\\n$$ للمستقلة). اشرح كل خطوة اشتقاق أو برهان بالترتيب المنطقي مع دلالة الرموز ووحدات القياس.'
  },
  life_sci: {
    id: 'life_sci',
    label: 'العلوم والطب وعلم الحياة',
    short: 'علوم وطب',
    rules: 'حافظ على المصطلحات العربية واللاتينية/الإنجليزية والنسب والأرقام كما وردت. اشرح الآليات السببية والاستثناءات والفروق العلمية بدقة.'
  },
  law_social: {
    id: 'law_social',
    label: 'القانون والاقتصاد والعلوم الإنسانية',
    short: 'قانون وإنسانيات',
    rules: 'افصل صراحة بين النص/المادة القانونية الحرفية وبين الشرح والتطبيق. احفظ أرقام المواد والشروط والأركان والاستثناءات والتواريخ كما وردت.'
  },
  language: {
    id: 'language',
    label: 'اللغات الأجنبية والترجمة',
    short: 'لغات وترجمة',
    rules: 'اشرح القاعدة بالعربية الواضحة، وأبقِ الأمثلة والمفردات الأجنبية سليمة كما وردت مع ترجمتها الدقيقة.'
  },
  general: {
    id: 'general',
    label: 'منهج أكاديمي عام',
    short: 'منهج أكاديمي',
    rules: 'التزم حرفياً بمصطلحات الكتاب نفسه. انقل المعادلات بصيغة LaTeX سليمة، والأبيات الشعرية بتشكيلها الكامل بصيغة «الشطر الأول *** الشطر الثاني».'
  }
};

var _BS_SW = /^(هذا|هذه|ذلك|تلك|التي|الذي|الذين|عندما|حيث|وذلك|كذلك|أيضاً|ايضا|عليها|منها|فيها|بينما|يمكن|يكون|تكون|بعض|جميع|خلال|لذلك|لأن|حتى|فقط|على|إلى|عن|مع|من|في|أو|أن|إن|كما|قد|لم|لن|لا|ما|هو|هي|هم|نحن|ليس|ليست|غير|بعد|قبل|بين|عند|حول|وفق|ضمن|مثل|أكثر|أقل|كل|أي|إلا|بل|ثم|ولو|دون|بدون)$/;
var _NEG_WORDS = ['لا', 'لم', 'لن', 'ليس', 'ليست', 'غير', 'دون', 'بدون', 'الا'];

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

function _bsRawWords(s) {
  return _bsNorm(s).split(' ').filter(Boolean);
}

function _bsTokens(s) {
  return _bsRawWords(s).filter(function (w) {
    return w.length >= 2 && !_BS_SW.test(w);
  }).map(function (w) {
    return (w.length > 4 && w.indexOf('ال') === 0) ? w.slice(2) : w;
  });
}

function estimateTokens(str) {
  var len = String(str || '').length;
  return len ? Math.ceil(len / 3.6) : 0;
}

function _bsCleanLine(s) {
  return String(s || '')
    .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
    .replace(/[.\u06D4·•…_]{4,}/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/* ============================================================================
   تخصّص الكتاب (Domain Detection)
============================================================================ */
function detectBookDomain(pages, title, subject) {
  var sample = [title || '', subject || ''].concat(
    (Array.isArray(pages) ? pages : []).slice(0, 20).map(function (p) { return String((p && p.text) || '').slice(0, 1200); })
  ).join('\n');
  var n = _bsNorm(sample);
  var raw = sample;

  var rules = {
    arabic_lit: [
      { re: /(الشعر|قصيد|ديوان|الادب|البلاغ|النحو|الصرف|العروض|القافي|بحر\s+ال|استعار|تشبيه|كنايه|اعراب|مبتدا|فاعل|مفعول|الشطر|شاعر|الجاهلي|العباسي|الاندلسي|المتنبي|امرؤ\s+القيس|لغه\s+عربي)/g, w: 3 },
      { re: /[\u064E\u064F\u0650\u0651\u0652]/g, w: 0.15 }
    ],
    stem_math: [
      { re: /(معادل|تكامل|تفاضل|مشتق|مصفوف|متجه|برهان|نظريه|داله|خوارزمي|رياضيات|فيزياء|هندس|كيمياء|جبر|احتمالات|احصاء|ميكانيك|كهرباء|برمجه|طاقه\s+حركي|تسارع|مقاومه)/g, w: 3 },
      { re: /[∫∑√±≈≠≤≥∞]|\\frac|\\int|\\sum|\b(sin|cos|tan|log|lim|dx|dy)\b/gi, w: 2.5 }
    ],
    life_sci: [
      { re: /(خليه|الخلايا|تشريح|نسيج|انسجه|شريان|شرايين|وريد|صمام|قلب|عصب|اعصاب|هرمون|انزيم|جين|مورث|بكتيريا|فيروس|مناع|دواء|صيدل|سريري|عضيه|ميتوكندريا|بروتين|غشاء\s+بلازمي|استقلاب|تنفس\s+خلوي|جهاز\s+الدوران|احياء|علم\s+الحياه|طب)/g, w: 3 },
      { re: /\b(atp|dna|rna|pcr|ph|mg|mmhg)\b/gi, w: 2 }
    ],
    law_social: [
      { re: /(الماده\s+\d|قانون|قضاء|محكم|عقد|عقوب|دستور|تشريع|التزام|حقوق|فقه|شريع|اصول\s+الفقه|تاريخ|دوله|معرك|خلافه|اقتصاد|تضخم|ميزاني|سوق|اداره|محاسب|فلسف|سياسه)/g, w: 3 }
    ],
    language: [
      { re: /\b(grammar|vocabulary|tense|verb|adjective|pronunciation|dialogue|listening|reading|writing|lesson)\b/gi, w: 2.5 },
      { re: /(قواعد\s+اللغه\s+الانجليزي|قواعد\s+الفرنسي|مفردات\s+انجليزي|ترجم|محادثه)/g, w: 3 }
    ]
  };

  var scores = {};
  Object.keys(rules).forEach(function (k) {
    var sc = 0;
    rules[k].forEach(function (r) {
      var target = (k === 'arabic_lit' && r.w < 1) || (k !== 'arabic_lit' && /[a-z∫∑]/i.test(r.re.source)) ? raw : n;
      var m = target.match(r.re);
      if (m) sc += Math.min(40, m.length * r.w);
    });
    scores[k] = sc;
  });

  var best = 'general', bestSc = 5;
  Object.keys(scores).forEach(function (k) {
    if (scores[k] > bestSc) { bestSc = scores[k]; best = k; }
  });
  return best;
}

function getDomainInfo(domainId) {
  return BP_DOMAINS[domainId] || BP_DOMAINS.general;
}

/* ============================================================================
   المحرك 1: تدقيق جودة كل صفحة + مفاتيح IndexedDB مستقلة (book_pg_<id>_<n>)
============================================================================ */
function _pgKey(bookId, pageNum) {
  return 'book_pg_' + bookId + '_' + pageNum;
}

function auditPageQuality(rawText) {
  var t = String(rawText || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
  if (t.length < 30) {
    return { ok: false, len: t.length, reason: 'empty_or_scanned', hasMath: false, hasDiacritics: false };
  }
  var bad = (t.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
  if (bad / t.length > 0.025) {
    return { ok: false, len: t.length, reason: 'corrupt_encoding', hasMath: false, hasDiacritics: false };
  }
  if (typeof isGarbledText === 'function' && isGarbledText(t)) {
    return { ok: false, len: t.length, reason: 'garbled', hasMath: false, hasDiacritics: false };
  }
  var hasMath = /(\$\$[\s\S]+?\$\$|\\frac|\\int|\\sum|[∫∑√±≈≠≤≥])/.test(t);
  var hasDiacritics = /[\u064E\u064F\u0650\u0651\u0652]/.test(t);
  return { ok: true, len: t.length, reason: 'ok', hasMath: hasMath, hasDiacritics: hasDiacritics };
}

function checkStopReadability(textOrPages) {
  var txt = Array.isArray(textOrPages)
    ? textOrPages.map(function (p) { return String((p && p.text) || ''); }).join('\n')
    : String(textOrPages || '');
  var clean = txt.replace(/\[صفحة[^\]]*\]|\(صفحة بدون نص رقمي\)|الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').replace(/\s+/g, ' ').trim();
  if (clean.length < 70) return { ok: false, chars: clean.length, reason: 'الصفحات مصوّرة أو نصها قصير جداً؛ شغّل معالجة الرؤية (OCR) أو تصفّح الأصل.' };
  var bad = (clean.match(/[\uFFFD\uE000-\uF8FF]/g) || []).length;
  if (bad / clean.length > 0.03) return { ok: false, chars: clean.length, reason: 'ترميز النص في هذه الصفحات تالف؛ شغّل معالجة الرؤية (OCR) لاستخراج نص سليم.' };
  var words = clean.split(' ').filter(function (w) { return w.length >= 2; });
  if (words.length < 12) return { ok: false, chars: clean.length, reason: 'النص المستخرج غير كافٍ للشرح الدقيق.' };
  return { ok: true, chars: clean.length, words: words.length, reason: '' };
}

async function _saveBookPagesPerKey(bookId, pages) {
  if (typeof IDB === 'undefined') return;
  for (var i = 0; i < pages.length; i++) {
    var p = pages[i];
    await IDB.set(_pgKey(bookId, p.n), { n: p.n, text: p.text || '', src: p.src || 'pdf', ok: !!p.ok, ocrNeeded: !!p.ocrNeeded }, 'kv');
  }
}

async function _loadBookPages(bookId, data) {
  if (!data) return [];
  var N = parseInt(data.numPages, 10) || (Array.isArray(data.pages) ? data.pages.length : 0);
  if (data.perPageStorage && N > 0 && typeof IDB !== 'undefined') {
    var out = [];
    for (var i = 1; i <= N; i++) {
      var rec = await IDB.get(_pgKey(bookId, i), 'kv');
      out.push(rec || { n: i, text: '', src: 'pdf', ok: false, ocrNeeded: true });
    }
    return out;
  }
  return Array.isArray(data.pages) ? data.pages : [];
}

async function _deleteBookPageKeys(bookId, numPages) {
  if (typeof IDB === 'undefined' || !numPages) return;
  for (var i = 1; i <= numPages; i++) {
    try { await IDB.del(_pgKey(bookId, i), 'kv'); } catch (e) {}
  }
}

/* ============================================================================
   المحرك 2: الفهرسة الهيكلية الحقيقية (4 طبقات + فهرس آخر الكتاب + تغطية ص 1..N بلا فجوات)
============================================================================ */
function _bsNewSection(title, startPage, endPage, level, idx, parentTitle) {
  return {
    id: 'sec_' + (idx != null ? idx + '_' : '') + Math.random().toString(36).slice(2, 7),
    title: String(title || 'درس بدون عنوان').replace(/\s+/g, ' ').trim().slice(0, 120),
    startPage: Math.max(1, parseInt(startPage, 10) || 1),
    endPage: Math.max(1, parseInt(endPage, 10) || parseInt(startPage, 10) || 1),
    level: level || 1,
    parentTitle: parentTitle ? String(parentTitle).trim().slice(0, 90) : '',
    status: 'new',
    tasks: [],
    study: null,
    stops: {},
    review: { due: 0, reps: 0, lastScore: null }
  };
}

function _bsFinalizeSections(rawList, totalPages) {
  var maxP = Math.max(1, parseInt(totalPages, 10) || 1);
  var seen = {};
  var cleaned = (rawList || []).map(function (it) {
    return {
      id: it.id,
      title: String(it.title || '').replace(/\s+/g, ' ').trim(),
      startPage: Math.max(1, Math.min(maxP, parseInt(it.startPage, 10) || 1)),
      level: it.level || 1,
      parentTitle: it.parentTitle || '',
      status: it.status,
      tasks: it.tasks,
      study: it.study,
      stops: it.stops,
      review: it.review
    };
  }).filter(function (it) {
    if (!it.title || it.title.length < 2) return false;
    var k = it.startPage + '|' + _bsNorm(it.title).slice(0, 32);
    if (seen[k]) return false;
    seen[k] = 1;
    return true;
  }).sort(function (a, b) {
    return a.startPage - b.startPage || a.level - b.level;
  });

  var out = [];
  cleaned.forEach(function (cur, idx) {
    var next = cleaned[idx + 1];
    var ep = next ? Math.max(cur.startPage, next.startPage - 1) : maxP;
    if (next && next.startPage === cur.startPage) ep = cur.startPage;
    var rawT = cur.title;
    if (typeof BookStore !== 'undefined' && BookStore.cleanTocTitle) {
      rawT = BookStore.cleanTocTitle(rawT, 'القسم ' + (idx + 1) + ' (ص ' + cur.startPage + '–' + Math.min(maxP, ep) + ')', cur.startPage, Math.min(maxP, ep));
    }
    var sec = _bsNewSection(rawT, cur.startPage, Math.min(maxP, ep), cur.level, idx, cur.parentTitle);
    if (cur.id) sec.id = cur.id;
    if (cur.status) sec.status = cur.status;
    if (Array.isArray(cur.tasks)) sec.tasks = cur.tasks;
    if (cur.study) sec.study = cur.study;
    if (cur.stops && typeof cur.stops === 'object') sec.stops = cur.stops;
    if (cur.review) sec.review = cur.review;
    out.push(sec);
  });
  return out;
}

/* تفكيك أي وحدة ضخمة (> 16 صفحة) إلى دروسها الفرعية أو أجزاء متوازنة بلا وحدات يتيمة */
function splitHugeSection(sec, pages, maxPagesPerLesson) {
  var cap = Math.max(6, parseInt(maxPagesPerLesson, 10) || 15);
  var span = (sec.endPage - sec.startPage) + 1;
  if (span <= cap + 2) return [sec];

  var slice = (Array.isArray(pages) ? pages : []).filter(function (p) {
    return p.n >= sec.startPage && p.n <= sec.endPage;
  });
  var subRe = /^((الدرس|المبحث|النص|قصيدة|القصيدة|قواعد|الباب|الفصل|الموضوع|أولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|\d+[.)\-])\s*.{3,65}|(lesson|section|topic|poem|theorem)\s+\d.{0,60})$/i;
  var subHits = [];
  slice.forEach(function (p) {
    if (p.n === sec.startPage) return;
    var lns = String(p.text || '').split(/\r?\n/).slice(0, 8);
    for (var i = 0; i < lns.length; i++) {
      var ln = _bsDigits(lns[i]).replace(/\s+/g, ' ').trim();
      if (ln.length < 5 || ln.length > 78 || /[.؟،]$/.test(ln)) continue;
      if (subRe.test(ln)) {
        subHits.push({ title: ln, startPage: p.n });
        break;
      }
    }
  });

  if (subHits.length >= 2) {
    var rebuilt = [{ title: sec.title + ' (بداية)', startPage: sec.startPage, level: 2, parentTitle: sec.title }].concat(
      subHits.map(function (h) { return { title: h.title, startPage: h.startPage, level: 2, parentTitle: sec.title }; })
    );
    var fin = _bsFinalizeSections(rebuilt, sec.endPage);
    /* إذا بقي جزء فرعي ضخم جداً نقسمه رقمياً */
    var finalOut = [];
    fin.forEach(function (sub) {
      if ((sub.endPage - sub.startPage + 1) > cap + 3) {
        finalOut = finalOut.concat(_splitNumericParts(sub, cap));
      } else {
        finalOut.push(sub);
      }
    });
    return finalOut;
  }

  return _splitNumericParts(sec, cap);
}

function _splitNumericParts(sec, cap) {
  var span = (sec.endPage - sec.startPage) + 1;
  var parts = Math.max(2, Math.ceil(span / cap));
  var per = Math.ceil(span / parts);
  var out = [];
  for (var p = 0; p < parts; p++) {
    var sp = sec.startPage + p * per;
    if (sp > sec.endPage) break;
    var ep = (p === parts - 1) ? sec.endPage : Math.min(sec.endPage, sp + per - 1);
    var s = _bsNewSection(sec.title + ' — جزء ' + (p + 1), sp, ep, 2, p, sec.parentTitle || sec.title);
    out.push(s);
  }
  return out;
}

/* قاعدة إلزامية: تغطية 100% من الصفحة 1 إلى الصفحة N بلا أي فجوات وبلا وحدات ضخمة */
function enforceFullCoverage(rawSections, totalPages, pages, maxPagesPerLesson) {
  var maxP = Math.max(1, parseInt(totalPages, 10) || (Array.isArray(pages) ? pages.length : 1));
  var list = _bsFinalizeSections(rawSections || [], maxP);

  if (!list.length) {
    return _splitNumericParts(_bsNewSection('محتوى الكتاب', 1, maxP, 1, 0, ''), Math.max(10, Math.min(15, Math.ceil(maxP / Math.max(1, Math.ceil(maxP / 14))))));
  }

  var filled = [];
  /* 1) فرض البدء من الصفحة 1 دائماً — يمنع إسقاط الصفحات الأولى (1–74 مثلاً) */
  if (list[0].startPage > 1) {
    var preEnd = list[0].startPage - 1;
    filled.push(_bsNewSection('المقدمة والدروس الأولى', 1, preEnd, 1, 0, ''));
  }

  /* 2) سد أي فجوة في المنتصف وضمان التتابع الصارم */
  for (var i = 0; i < list.length; i++) {
    var cur = list[i];
    if (filled.length) {
      var prev = filled[filled.length - 1];
      if (cur.startPage > prev.endPage + 1) {
        filled.push(_bsNewSection('قسم مكمّل (ص ' + (prev.endPage + 1) + '–' + (cur.startPage - 1) + ')', prev.endPage + 1, cur.startPage - 1, 1, filled.length, ''));
      } else if (cur.startPage <= prev.endPage) {
        prev.endPage = Math.max(prev.startPage, cur.startPage - 1);
        if (cur.startPage === prev.startPage && filled.length > 0 && i > 0) {
          /* تجنب صفرتين على نفس الصفحة */
        }
      }
    }
    filled.push(cur);
  }

  /* 3) ضمان الوصول حتى آخر صفحة N */
  var last = filled[filled.length - 1];
  if (last.endPage < maxP) last.endPage = maxP;

  /* 4) تفكيك أي وحدة ضخمة (> 16 صفحة) إلى دروسها الحقيقية أو أجزاء متوازنة */
  var expanded = [];
  filled.forEach(function (sec) {
    var parts = splitHugeSection(sec, pages, maxPagesPerLesson || 15);
    parts.forEach(function (pt) { expanded.push(pt); });
  });

  /* إعادة ترقيم المعرفات والحفاظ على التغطية 1..N */
  expanded.sort(function (a, b) { return a.startPage - b.startPage || a.endPage - b.endPage; });
  expanded[0].startPage = 1;
  for (var j = 0; j < expanded.length - 1; j++) {
    if (expanded[j + 1].startPage > expanded[j].endPage + 1) {
      expanded[j].endPage = expanded[j + 1].startPage - 1;
    }
  }
  expanded[expanded.length - 1].endPage = maxP;
  return expanded;
}

/* الطبقة 2: كشف فهرس الكتاب المطبوع في أول 25 صفحة أو آخر 20 صفحة ومعايرة إزاحة الترقيم */
function parseTocFromText(pages) {
  var pList = Array.isArray(pages) ? pages : [];
  var total = pList.length;
  if (total < 3) return [];

  var tocHeaderRe = /(^|\s)(الفهرس|فهرس\s+المحتويات|فهرس\s+الكتاب|المحتويات|قائمة\s+المحتويات|جدول\s+المحتويات|table\s+of\s+contents|contents)(\s|:|$)/i;
  var lineEndNumRe = /^(.{3,100}?)\s*(?:[.·•…_\-\s]{2,}|\t|\s{2,}|\s+)(\d{1,4})\s*$/;
  var lineStartNumRe = /^(\d{1,4})\s*(?:[.·•…_\-\s]{2,}|\t|\s+)([\u0600-\u06FFa-zA-Z].{3,100})$/;

  /* فحص أول 25 صفحة وآخر 20 صفحة للكتب العربية التي تضع الفهرس في النهاية */
  var candidateIndices = [];
  for (var f = 0; f < Math.min(25, total); f++) candidateIndices.push(f);
  for (var b = Math.max(Math.min(25, total), total - 20); b < total; b++) candidateIndices.push(b);

  function extractFromWindow(startIdx) {
    var entries = [], lastIdx = startIdx;
    for (var p = startIdx; p < Math.min(startIdx + 7, total); p++) {
      var lines = String(pList[p].text || '').split(/\r?\n/);
      var hits = 0;
      lines.forEach(function (rawLn) {
        var ln = _bsDigits(rawLn).trim();
        if (!ln || ln.length < 5 || ln.length > 140) return;
        if (tocHeaderRe.test(_bsNorm(ln)) && ln.length < 32) return;
        var m = lineEndNumRe.exec(ln), title = '', pNum = 0;
        if (m) { title = m[1]; pNum = parseInt(m[2], 10); }
        else {
          var m2 = lineStartNumRe.exec(ln);
          if (m2 && /[\u0600-\u06FF]/.test(m2[2])) { pNum = parseInt(m2[1], 10); title = m2[2]; }
        }
        title = title.replace(/[.·•…_\-]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
        if (!title || title.length < 3 || /^\d+$/.test(title)) return;
        if (pNum < 1 || pNum > total + 60 || pNum >= 1900) return;
        entries.push({ title: title, printedPage: pNum });
        hits++;
      });
      if (hits >= 2) lastIdx = p;
      else if (p > startIdx && hits === 0) break;
    }
    return { entries: entries, startIdx: startIdx, endIdx: lastIdx };
  }

  var bestWin = { entries: [], startIdx: -1, endIdx: -1 };
  for (var ci = 0; ci < candidateIndices.length; ci++) {
    var idx = candidateIndices[ci];
    var tNorm = _bsNorm(pList[idx].text);
    if (tNorm.length < 12) continue;
    var hasHdr = tocHeaderRe.test(tNorm.slice(0, 220)) || (idx >= total - 20 && tocHeaderRe.test(tNorm));
    if (!hasHdr) continue;
    var win = extractFromWindow(idx);
    if (win.entries.length > bestWin.entries.length) bestWin = win;
  }

  if (bestWin.entries.length < 2) return [];

  var isBackToc = bestWin.startIdx >= Math.floor(total * 0.5);
  /* معايرة رياضية لفرق الترقيم (PDF page - printed page) باستثناء صفحات الفهرس نفسها */
  var deltas = [];
  bestWin.entries.slice(0, 14).forEach(function (en) {
    var keyToks = _bsTokens(en.title).filter(function (w) { return w.length >= 3; }).slice(0, 3);
    if (!keyToks.length) return;
    var sStart = isBackToc ? 0 : bestWin.endIdx + 1;
    var sEnd = isBackToc ? bestWin.startIdx : total;
    for (var j = sStart; j < sEnd; j++) {
      var pgHead = _bsNorm(String(pList[j].text || '').slice(0, 520));
      var matches = keyToks.filter(function (w) { return pgHead.indexOf(w) > -1; }).length;
      if (matches >= Math.min(2, keyToks.length)) {
        var delta = (j + 1) - en.printedPage;
        if (delta >= -5 && delta <= 60) { deltas.push(delta); break; }
      }
    }
  });

  var offset = 0;
  if (deltas.length >= 2) {
    var freq = {}, bestD = deltas[0], bestC = 0;
    deltas.forEach(function (d) { freq[d] = (freq[d] || 0) + 1; if (freq[d] > bestC) { bestC = freq[d]; bestD = d; } });
    offset = bestC >= 2 ? bestD : deltas.sort(function (a, b) { return a - b; })[Math.floor(deltas.length / 2)];
  } else if (deltas.length === 1 && deltas[0] >= 0) {
    offset = deltas[0];
  }

  var mapped = bestWin.entries.map(function (en) {
    var sp = Math.max(1, Math.min(total, en.printedPage + offset));
    var isMajor = /^(الوحدة|الوحده|الفصل|الباب|chapter|part|unit)/i.test(en.title);
    return { title: en.title, startPage: sp, level: isMajor ? 1 : 2 };
  });

  return _bsFinalizeSections(mapped, total);
}

function _bsIsBadHeading(ln) {
  if (typeof BookStore !== 'undefined' && BookStore.isBadTocTitle) return BookStore.isBadTocTitle(ln);
  var s = String(ln || '').trim();
  if (!s || s.length < 3) return true;
  if (/[|¦│]/.test(s)) return true;
  if (/^[\s\-–—_=.*•·…:;،,]+$/.test(s)) return true;
  if (/^(?:ص|صفحة|page)?\s*\d+$/i.test(s)) return true;
  return false;
}

/* الطبقة 3: كشف العناوين بالأحجام والتعابير النمطية (يدعم العنوان على سطرين) */
function buildHeuristicToc(pages, fontHeadings) {
  var pList = Array.isArray(pages) ? pages : [];
  var total = pList.length;
  if (!total) return [];

  var headingRe = /^((الفصل|الوحده|الباب|المبحث|المحاضره|الدرس|القسم|قصيده|القصيده|معلقه|نص)\s+(ال(?:اول|اولي|ثاني|ثانيه|ثالث|ثالثه|رابع|رابعه|خامس|خامسه|سادس|سادسه|سابع|سابعه|ثامن|ثامنه|تاسع|تاسعه|عاشر|عاشره|حادي|حاديه)(?:\s+عشر[هة]?)?|\d+|.{3,40})|(chapter|unit|part|section|lecture|poem)\s+(\d+|[ivx]+))(?:\s*[:\-–—]|\s+|$).{0,70}$/i;
  var found = [];

  /* دمج العناوين الكبرى المستخرجة من أحجام الخطوط في pdf.js إن توفّرت */
  if (Array.isArray(fontHeadings) && fontHeadings.length >= 2) {
    fontHeadings.forEach(function (fh) {
      if (fh && fh.title && !_bsIsBadHeading(fh.title) && fh.page >= 1 && fh.page <= total) {
        found.push({ title: fh.title, startPage: fh.page, level: fh.level || 1 });
      }
    });
  }

  for (var i = 0; i < total; i++) {
    var lines = String(pList[i].text || '').split(/\r?\n/).slice(0, 12);
    for (var j = 0; j < lines.length; j++) {
      var ln = _bsDigits(lines[j]).replace(/\s+/g, ' ').trim();
      if (ln.length < 5 || ln.length > 90 || _bsIsBadHeading(ln)) continue;
      if (/[.؟!،]$/.test(ln) && ln.length > 45) continue;
      var lnCheck = ln.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
      if (headingRe.test(lnCheck)) {
        /* إذا كان السطر عنواناً قصيراً متبوعاً بعنوان فرعي قصير مدموج */
        var title = ln;
        if (ln.length < 22 && lines[j + 1]) {
          var nxt = _bsDigits(lines[j + 1]).trim();
          if (nxt.length >= 4 && nxt.length <= 42 && !_bsIsBadHeading(nxt) && !/[.؟!]$/.test(nxt)) title = ln + ': ' + nxt;
        }
        var isUnit = /^(الفصل|الوحده|الباب|chapter|unit|part)/i.test(lnCheck);
        found.push({ title: title, startPage: pList[i].n || (i + 1), level: isUnit ? 1 : 2 });
        break;
      }
    }
  }

  if (found.length >= 2) return _bsFinalizeSections(found, total);

  var chunkSize = total <= 12 ? total : (total <= 60 ? 10 : Math.max(12, Math.ceil(total / 20)));
  var chunks = [];
  for (var sp = 1; sp <= total; sp += chunkSize) {
    var ep = Math.min(total, sp + chunkSize - 1);
    var firstPage = pList[sp - 1];
    var hint = '';
    if (firstPage && firstPage.text) {
      var firstLn = String(firstPage.text).split(/\r?\n/).map(_bsCleanLine).find(function (z) {
        return z.length >= 8 && z.length <= 48 && !_bsIsBadHeading(z);
      });
      if (firstLn) hint = ' — ' + firstLn;
    }
    var rawTitle = 'القسم ' + (chunks.length + 1) + (hint || (' (ص ' + sp + (ep > sp ? ('–' + ep) : '') + ')'));
    if (typeof BookStore !== 'undefined' && BookStore.cleanTocTitle) {
      rawTitle = BookStore.cleanTocTitle(rawTitle, 'القسم ' + (chunks.length + 1) + ' (ص ' + sp + '–' + ep + ')', sp, ep);
    }
    chunks.push({ title: rawTitle, startPage: sp, level: 1 });
  }
  return _bsFinalizeSections(chunks, total);
}

/* ============================================================================
   المحرك 3: الوعي الشامل بالكتاب (bookIndex + موجه الأسئلة + Local RAG)
============================================================================ */
function buildBookIndex(pages, sections) {
  var pList = Array.isArray(pages) ? pages : [];
  var sList = Array.isArray(sections) ? sections : [];
  var poems = [], equations = [], articles = [], termFreq = {};
  var seenPoem = {}, seenEq = {}, seenArt = {};

  var poemHdrRe = /(?:^|\n)\s*((?:قصيدة|القصيدة|نشيد|معلّقة|معلقة|نص\s+شعري|نص\s+أدبي|الأبيات|من\s+قصيدة)\s*[:\-–—]?\s*[^\n]{3,80})/g;
  var poetRe = /(?:للشاعر|الشاعر|نظم|قال)\s*[:\-]?\s*([\u0600-\u06FF \t]{3,35})/;
  var artRe = /(?:المادة|الماده)\s*\(?(\d{1,4})\)?[^\n]{0,85}/g;
  var eqRe = /(\$\$[\s\S]{3,140}?\$\$|[^\n]{0,25}=[^\n]{2,55})/g;

  pList.forEach(function (p) {
    var txt = String((p && p.text) || '');
    var pg = (p && p.n) || 1;
    if (!txt.trim()) return;

    /* 1) كشف القصائد والنصوص الشعرية في كامل الكتاب */
    var m;
    poemHdrRe.lastIndex = 0;
    while ((m = poemHdrRe.exec(txt)) !== null) {
      var title = m[1].replace(/\s+/g, ' ').trim().slice(0, 90);
      var key = _bsNorm(title).slice(0, 35);
      if (key.length >= 4 && !seenPoem[key]) {
        seenPoem[key] = 1;
        var pm = poetRe.exec(txt.slice(m.index, m.index + 160));
        poems.push({ title: title, poet: pm ? pm[1].trim() : '', page: pg });
      }
    }
    /* التقاط صفحات تحوي أبيات شعرية صريحة (شطرين بـ *** أو ۝) حتى بلا عنوان «قصيدة» */
    var verseMatches = txt.match(/\*{3}|۝/g) || [];
    if (verseMatches.length >= 2) {
      var pKey = 'verse_pg_' + pg;
      var alreadyOnPage = poems.some(function (pm) { return pm.page === pg; });
      if (!alreadyOnPage && !seenPoem[pKey]) {
        seenPoem[pKey] = 1;
        var firstTitle = txt.split(/\r?\n/).map(_bsCleanLine).find(function (l) { return l.length >= 4 && l.length <= 65 && !/\*{3}|۝/.test(l); }) || ('نص شعري (ص ' + pg + ')');
        poems.push({ title: firstTitle, poet: '', page: pg });
      }
    }

    /* 2) كشف المواد القانونية */
    artRe.lastIndex = 0;
    while ((m = artRe.exec(_bsDigits(txt))) !== null && articles.length < 120) {
      var num = m[1];
      if (!seenArt[num]) {
        seenArt[num] = 1;
        articles.push({ num: num, snippet: m[0].replace(/\s+/g, ' ').trim().slice(0, 100), page: pg });
      }
    }

    /* 3) كشف المعادلات/القوانين */
    if (equations.length < 80) {
      eqRe.lastIndex = 0;
      while ((m = eqRe.exec(txt)) !== null && equations.length < 80) {
        var es = m[1].replace(/\s+/g, ' ').trim();
        if (es.length >= 5 && !/https?:\/\//i.test(es) && /[A-Za-z0-9]/.test(es)) {
          var ek = es.slice(0, 32);
          if (!seenEq[ek]) { seenEq[ek] = 1; equations.push({ snippet: es.slice(0, 90), page: pg }); }
        }
      }
    }

    /* 4) المصطلحات المتكررة */
    _bsTokens(txt).forEach(function (w) {
      if (w.length >= 4 && w.length <= 24) termFreq[w] = (termFreq[w] || 0) + 1;
    });
  });

  /* استكمال قائمة القصائد من عناوين الفهرس دون تكرار القصائد المكتشفة داخل النص */
  sList.forEach(function (s) {
    if (/(قصيدة|القصيدة|قصائد|معلّقة|معلقة|نشيد)/.test(s.title)) {
      var sn = _bsNorm(s.title);
      var sk = sn.slice(0, 35);
      var dup = seenPoem[sk] || poems.some(function (pm) {
        var pn = _bsNorm(pm.title);
        return pm.page === s.startPage || (pn.length >= 6 && sn.indexOf(pn) === 0) || (sn.length >= 6 && pn.indexOf(sn) === 0);
      });
      if (!dup) { seenPoem[sk] = 1; poems.push({ title: s.title, poet: '', page: s.startPage }); }
    }
  });
  poems.sort(function (a, b) { return a.page - b.page; });

  var topTerms = Object.keys(termFreq)
    .sort(function (a, b) { return termFreq[b] - termFreq[a]; })
    .slice(0, 20);

  return {
    totalPages: pList.length,
    unitCount: sList.filter(function (s) { return s.level === 1; }).length || sList.length,
    lessonCount: sList.length,
    poems: poems,
    equations: equations,
    articles: articles,
    topTerms: topTerms
  };
}

function _searchBookPages(pages, query, limit) {
  var qToks = _bsTokens(query);
  if (!qToks.length) return [];
  var scored = [];
  (pages || []).forEach(function (p) {
    var txt = String((p && p.text) || '');
    if (txt.length < 15) return;
    var normTxt = _bsNorm(txt);
    var sc = 0;
    qToks.forEach(function (w) {
      if (normTxt.indexOf(w) > -1) sc += 2;
    });
    if (sc > 0) {
      scored.push({ page: p.n, score: sc, snippet: txt.replace(/\s+/g, ' ').slice(0, 420) });
    }
  });
  scored.sort(function (a, b) { return b.score - a.score || a.page - b.page; });
  return scored.slice(0, limit || 6);
}

/* موجه ذكي ينهي فشل سؤال «كم قصيدة في الكتاب؟» إلى الأبد */
function routeBookQuery(query, bookData, pages, curLessonIdx) {
  var qNorm = _bsNorm(query);
  var idx = (bookData && bookData.bookIndex) || buildBookIndex(pages || [], (bookData && bookData.sections) || []);
  var secs = (bookData && bookData.sections) || [];

  var isBookWide = /(كم\s+(?:قصيده|قصايد|نص|وحده|درس|فصل|معادله|قانون|ماده|صفحه|بحث|موضوع)|عدد\s+(?:القصايد|القصائد|الوحدات|الدروس|الفصول|المعادلات|المواد|النصوص)|ما\s+(?:هي|عدد|اسماء)\s+(?:القصايد|القصائد|الوحدات|الدروس|الفصول|النصوص|المواد)|اين\s+(?:يرد|ذكر|ترد|يوجد|توجد|نجد)|في\s+اي\s+(?:صفحه|درس|وحده|فصل)|الكتاب\s+(?:كامل|كله|بكامله)|محور\s+الكتاب|عن\s+ماذا\s+يتحدث\s+الكتاب|فهرس\s+الكتاب|خريطه\s+الكتاب|how\s+many|table\s+of\s+contents|where\s+is)/i.test(qNorm);

  var tocSummary = secs.slice(0, 40).map(function (s, i) {
    return (i + 1) + '. ' + s.title + ' (ص ' + s.startPage + '–' + s.endPage + ')';
  }).join('\n');

  if (isBookWide) {
    var statsLines = [
      'إحصاء الكتاب الكامل (مستخرج برمجياً من جميع الصفحات 1 إلى ' + idx.totalPages + '):',
      '- إجمالي الصفحات: ' + idx.totalPages,
      '- عدد الدروس والأجزاء المفهرسة: ' + idx.lessonCount,
      '- عدد القصائد/النصوص الشعرية المكتشفة في كامل الكتاب: ' + idx.poems.length,
      idx.poems.length ? ('قائمة القصائد/النصوص مع صفحاتها:\n' + idx.poems.map(function (pm, i) {
        return '  ' + (i + 1) + ') ' + pm.title + (pm.poet ? ' — ' + pm.poet : '') + ' (ص ' + pm.page + ')';
      }).join('\n')) : '',
      idx.articles.length ? ('- عدد المواد القانونية المكتشفة: ' + idx.articles.length) : '',
      idx.equations.length ? ('- عدد المعادلات/العلاقات المكتشفة: ' + idx.equations.length) : ''
    ].filter(Boolean).join('\n');

    var matched = _searchBookPages(pages, query, 6);
    var ragText = matched.map(function (m) { return '[ص ' + m.page + '] ' + m.snippet; }).join('\n\n');

    return {
      mode: 'book_wide',
      indexStats: idx,
      statsText: statsLines,
      matchedPages: matched,
      contextText: statsLines + '\n\nفهرس الكتاب الكامل:\n' + tocSummary + (ragText ? ('\n\nمقاطع مطابقة من مختلف صفحات الكتاب:\n' + ragText) : '')
    };
  }

  /* سؤال عن الدرس الحالي مع لمحة من الفهرس */
  var curSec = secs[curLessonIdx] || secs[0];
  var lessonSlice = curSec ? (pages || []).filter(function (p) { return p.n >= curSec.startPage && p.n <= curSec.endPage; }) : [];
  var lessonText = lessonSlice.map(function (p) { return '[ص ' + p.n + '] ' + String(p.text || '').slice(0, 1200); }).join('\n\n').slice(0, 5200);
  return {
    mode: 'lesson_local',
    indexStats: idx,
    statsText: 'الدرس الحالي: ' + (curSec ? curSec.title + ' (ص ' + curSec.startPage + '–' + curSec.endPage + ')' : '') + ' | إجمالي صفحات الكتاب: ' + idx.totalPages,
    matchedPages: lessonSlice.slice(0, 4).map(function (p) { return { page: p.n, score: 1, snippet: '' }; }),
    contextText: 'لمحة من فهرس الكتاب:\n' + tocSummary.slice(0, 1200) + '\n\nنص الدرس الحالي:\n' + lessonText
  };
}

/* ============================================================================
   المحرك 4: عرض النصوص (حماية المعادلات متعددة الأسطر + الأبيات دون الروابط + تنظيف LaTeX للصوت)
============================================================================ */
function stripLatexForSpeech(text) {
  var s = String(text || '');
  /* تحويل المعادلات الشائعة لقراءة عربية مفهومة قبل حذف رموز LaTeX */
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, ' معادلة رياضية ');
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, ' معادلة رياضية ');
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1 على $2');
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, 'جذر $1');
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, '$1');
  s = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, function (_, inner) {
    return inner.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}_^\\]/g, ' ');
  });
  s = s.replace(/\\[a-zA-Z]+/g, ' ');
  s = s.replace(/[{}_^\\]/g, ' ');
  s = s.replace(/https?:\/\/\S+/gi, ' رابط ');
  s = s.replace(/\*\*\*|۝/g, '، ');
  s = s.replace(/\[(?:ص|صفحة)\s*\d+\]/g, '');
  s = s.replace(/[#*`>~]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function formatAcademicRichText(rawText, domainId, bookId) {
  var src = String(rawText || '').trim();
  if (!src) return '';

  /* 1) استخراج المعادلات متعددة الأسطر والسطرية قبل تقسيم الأسطر باستخدام دالة بديل آمنة */
  var blockMaths = [];
  src = src.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, function (match) {
    blockMaths.push(match);
    return '\n@@BLOCKMATH_' + (blockMaths.length - 1) + '@@\n';
  });

  var inlineMaths = [];
  function protectInlineMath(s) {
    return s.replace(/\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]{1,140}?)(?<!\s)\$/g, function (m) {
      inlineMaths.push(m);
      return '@@INLINEMATH_' + (inlineMaths.length - 1) + '@@';
    });
  }

  function inlineFmt(s) {
    var safe = protectInlineMath(s);
    safe = esc(safe);
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    safe = safe.replace(/\[(?:ص|صفحة)\s*(\d+)\]/g, function (_, pg) {
      return bookId
        ? '<button type="button" class="bp-pg-chip" data-pg="' + pg + '" onclick="openBookPdfAt(\'' + esc(bookId) + '\',' + pg + ')">ص ' + pg + '</button>'
        : '<span class="bp-pg-chip">ص ' + pg + '</span>';
    });
    safe = safe.replace(/@@INLINEMATH_(\d+)@@/g, function (_, idx) {
      return '<span class="bp-inline-math" dir="ltr">' + esc(inlineMaths[parseInt(idx, 10)] || '') + '</span>';
    });
    return safe;
  }

  var lines = src.split(/\r?\n/);
  var html = [], inList = false;
  function closeList() { if (inList) { html.push('</ul>'); inList = false; } }

  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i].trim();
    if (!ln) { closeList(); continue; }

    var bm = /^@@BLOCKMATH_(\d+)@@$/.exec(ln);
    if (bm) {
      closeList();
      html.push('<div class="bp-math-box" dir="ltr">' + esc(blockMaths[parseInt(bm[1], 10)] || '') + '</div>');
      continue;
    }

    /* كشف البيت الشعري فقط عند غياب أي رابط http:// أو https:// أو www. */
    var isUrlLine = /https?:\/\/|www\./i.test(ln);
    var vMatch = !isUrlLine ? /^(.{5,95}?)\s*(?:\*{3}|۝|\s\/\/\s)\s*(.{5,95})$/.exec(ln) : null;
    if (vMatch && /[\u0600-\u06FF]/.test(ln)) {
      closeList();
      html.push(
        '<div class="bp-verse">' +
          '<span class="bp-shatr">' + esc(vMatch[1].trim()) + '</span>' +
          '<span class="bp-sep" aria-hidden="true">✦</span>' +
          '<span class="bp-shatr">' + esc(vMatch[2].trim()) + '</span>' +
        '</div>'
      );
      continue;
    }

    if (/^#{1,4}\s+/.test(ln)) {
      closeList();
      html.push('<h4 class="bp-h">' + inlineFmt(ln.replace(/^#{1,4}\s+/, '')) + '</h4>');
      continue;
    }

    if (/^([-•*●▪]|\d+[.)])\s+/.test(ln)) {
      if (!inList) { html.push('<ul class="bp-ul">'); inList = true; }
      html.push('<li>' + inlineFmt(ln.replace(/^([-•*●▪]|\d+[.)])\s+/, '')) + '</li>');
      continue;
    }

    closeList();
    html.push('<p class="bp-p' + (domainId === 'arabic_lit' ? ' lit' : '') + '">' + inlineFmt(ln) + '</p>');
  }
  closeList();
  return html.join('');
}

/* ============================================================================
   المحرك 5: بوابة التحقق المزدوجة ضد الهلوسة (strictVerifyQuestions)
============================================================================ */
function _hasConsecutiveSequence(needleWords, hayNorm, minRun) {
  var k = Math.min(minRun, needleWords.length);
  if (k < 2) return false;
  for (var i = 0; i <= needleWords.length - k; i++) {
    var phrase = needleWords.slice(i, i + k).join(' ');
    if (phrase.length >= 6 && hayNorm.indexOf(phrase) > -1) return true;
  }
  return false;
}

var _NEG_RE = /^(?:[وف])?(لا|لم|لن|ليس|ليست|غير|دون|بدون|الا)$/;
function _negationCount(words) {
  var c = 0;
  for (var i = 0; i < words.length; i++) {
    if (_NEG_RE.test(words[i])) c++;
  }
  return c;
}

function _findBestLocalWindow(qWords, pWords) {
  var winLen = Math.max(qWords.length + 6, 14);
  if (pWords.length <= winLen) return pWords.join(' ');
  var bestScore = -1, bestSlice = '';
  var step = Math.max(1, Math.floor(qWords.length / 2));
  for (var i = 0; i < pWords.length; i += step) {
    var seg = pWords.slice(i, i + winLen);
    var segSet = {};
    seg.forEach(function (w) { segSet[w] = 1; });
    var sc = 0;
    qWords.forEach(function (w) { if (segSet[w]) sc++; });
    if (sc > bestScore) { bestScore = sc; bestSlice = seg.join(' '); }
  }
  return bestSlice;
}

function strictVerifyQuestions(rawList, pagesSlice, existingList) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var seen = {};
  (existingList || []).forEach(function (ex) {
    var sig = _bsTokens(ex && ex.q).slice(0, 8).join(' ');
    if (sig) seen[sig] = 1;
  });

  var trivialRe = /^(كل ما سبق|جميع ما سبق|لا شيء مما سبق|أ و ب معاً|أ وب معاً|كلاهما صحيح|جميع الإجابات)/;
  var kept = [], dropped = 0, reasons = [];

  var normPages = pList.map(function (p) {
    var pn = _bsNorm(p.text || '');
    return { n: p.n || 1, norm: pn, words: pn ? pn.split(' ') : [] };
  }).filter(function (p) { return p.norm.length >= 10; });

  (rawList || []).forEach(function (x) {
    if (!x || !x.q || !Array.isArray(x.o) || x.o.length < 3) { dropped++; reasons.push('صيغة ناقصة'); return; }
    var qTxt = String(x.q).replace(/\s+/g, ' ').trim();
    var aIdx = parseInt(x.a, 10);
    if (!(aIdx >= 0 && aIdx < x.o.length) || qTxt.length < 16) { dropped++; reasons.push('سؤال قصير أو فهرس خطأ'); return; }

    var sig = _bsTokens(qTxt).slice(0, 8).join(' ');
    if (sig && seen[sig]) { dropped++; reasons.push('مكرر'); return; }

    var cleanOpts = x.o.map(function (z) { return String(z || '').trim(); });
    var optSeen = {}, badOpt = false;
    for (var k = 0; k < cleanOpts.length; k++) {
      var nk = _bsNorm(cleanOpts[k]);
      if (!nk || optSeen[nk]) { badOpt = true; break; }
      optSeen[nk] = 1;
    }
    if (badOpt) { dropped++; reasons.push('خيارات مكررة/فارغة'); return; }

    if (trivialRe.test(cleanOpts[aIdx]) || /^أكمل الفراغ/i.test(qTxt)) {
      dropped++; reasons.push('خيار غير أكاديمي'); return;
    }

    var quoteStr = String(x.quote || '').trim();
    var qNorm = _bsNorm(quoteStr);
    if (qNorm.length < 12 || !normPages.length) {
      dropped++; reasons.push('غياب الاقتباس المرجعي'); return;
    }

    var qWords = qNorm.split(' ').filter(Boolean);
    var qToks = _bsTokens(quoteStr);

    var bestPg = 0, bestPct = 0, exactSeq = false, fullSubstring = false, bestWindow = '';
    for (var i = 0; i < normPages.length; i++) {
      var np = normPages[i];
      if (np.norm.indexOf(qNorm) > -1) {
        bestPg = np.n; bestPct = 100; exactSeq = true; fullSubstring = true;
        var pos = np.norm.indexOf(qNorm);
        bestWindow = np.norm.slice(Math.max(0, pos - 140), pos + qNorm.length + 180);
        break;
      }
      var has4 = _hasConsecutiveSequence(qWords, np.norm, 4);
      var winText = _findBestLocalWindow(qWords, np.words);
      var hits = 0;
      qToks.forEach(function (tk) { if (winText.indexOf(tk) > -1) hits++; });
      var pct = qToks.length ? Math.round((hits / qToks.length) * 100) : 0;
      if (has4 && (pct > bestPct || !exactSeq)) {
        bestPct = pct; bestPg = np.n; bestWindow = winText; exactSeq = true;
      } else if (!exactSeq && pct > bestPct) {
        bestPct = pct; bestPg = np.n; bestWindow = winText;
      }
    }

    /* 1) اشتراط تسلسل حرفي حقيقي (>= 4 كلمات متتالية) وتطابق محلي >= 72% معاً */
    if (!exactSeq || bestPct < 72) {
      dropped++; reasons.push('اقتباس مبعثر أو ضعيف (' + bestPct + '%)'); return;
    }

    /* 2) رفض قلب أو تحريف أدوات النفي دائماً ما لم يكن الاقتباس تطابقاً حرفياً تاماً */
    if (!fullSubstring && bestWindow) {
      var qNeg = _negationCount(qWords);
      var exactSrcPos = bestWindow.indexOf(qWords.slice(0, Math.min(3, qWords.length)).join(' '));
      var compareWin = exactSrcPos > -1
        ? bestWindow.slice(Math.max(0, exactSrcPos - 18), exactSrcPos + qNorm.length + 18)
        : bestWindow;
      var wNeg = _negationCount(compareWin.split(' ').filter(Boolean));
      if ((qNeg === 0 && wNeg > 0) || (qNeg > 0 && wNeg === 0) || qNeg !== wNeg) {
        dropped++; reasons.push('تحريف أو قلب في النفي'); return;
      }
    }

    /* 3) التحقق من دعم الإجابة الصحيحة (أرقاماً ومفاهيم) بالسياق */
    var correctStr = cleanOpts[aIdx];
    var ansNums = (_bsDigits(correctStr).match(/\d+(?:[.,]\d+)?/g) || []).filter(Boolean);
    var supportScope = qNorm + ' ' + bestWindow;
    if (ansNums.length) {
      var missingNum = ansNums.some(function (nm) {
        return supportScope.indexOf(nm.replace(',', '.')) < 0 && supportScope.indexOf(nm) < 0;
      });
      if (missingNum) { dropped++; reasons.push('رقم في الجواب غير موجود بالنص'); return; }
    }
    var ansToks = _bsTokens(correctStr).filter(function (w) { return w.length >= 3; });
    if (ansToks.length >= 2) {
      var aHits = ansToks.filter(function (w) { return supportScope.indexOf(w) > -1; }).length;
      if ((aHits / ansToks.length) < 0.45) {
        dropped++; reasons.push('الإجابة غير مدعومة بالنص المرجعي'); return;
      }
    }

    if (sig) seen[sig] = 1;
    kept.push(Object.assign({}, x, {
      q: qTxt,
      o: cleanOpts,
      a: aIdx,
      e: String(x.e || '').trim(),
      quote: quoteStr.slice(0, 280),
      pg: bestPg || parseInt(x.pg, 10) || pList[0].n || 1,
      matchPct: bestPct,
      verified: true,
      exactQuote: bestPct === 100 || exactSeq,
      kind: String(x.kind || 'توقع امتحاني').trim(),
      bloom: String(x.bloom || '').trim(),
      imp: Math.min(3, Math.max(1, parseInt(x.imp, 10) || 3))
    }));
  });

  return { questions: kept, dropped: dropped, reasons: reasons };
}

/* ============================================================================
   تقطيع الدرس إلى أجزاء قراءة متسلسلة تحفظ المعادلات والأبيات
============================================================================ */
function buildLessonStops(pagesSlice, maxChars) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var cap = Math.max(1200, parseInt(maxChars, 10) || 4800);
  if (!pList.length) return [];

  var stops = [], curPages = [], curText = [], curLen = 0;
  function flush() {
    if (!curPages.length) return;
    stops.push({ idx: stops.length, startPage: curPages[0], endPage: curPages[curPages.length - 1], text: curText.join('\n\n').trim(), pages: curPages.slice() });
    curPages = []; curText = []; curLen = 0;
  }
  for (var i = 0; i < pList.length; i++) {
    var pg = pList[i], pgNum = pg.n || (i + 1);
    var cleanPg = String(pg.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
    var block = '[صفحة ' + pgNum + ']\n' + (cleanPg || '(صفحة مصوّرة أو فارغة)');
    if (curLen > 0 && curLen + block.length > cap) flush();
    curPages.push(pgNum); curText.push(block); curLen += block.length;
  }
  flush();
  return stops;
}

function _bsParseStudyJson(raw) {
  var s = String(raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  var st = s.indexOf('{'), en = s.lastIndexOf('}');
  if (st === -1 || en <= st) return null;
  var slice = s.slice(st, en + 1);
  try { return JSON.parse(slice); } catch (e) {
    try { return JSON.parse(slice.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { return null; }
  }
}

/* دوال مساعدة توافقية مع v69 */
function compressSectionForAI(pagesSlice, budgetChars) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var budget = Math.max(800, parseInt(budgetChars, 10) || 3600);
  var origChars = 0, out = [];
  pList.forEach(function (p) {
    var t = String(p.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
    origChars += t.length;
    if (t) out.push('[ص ' + (p.n || 1) + ']\n' + t);
  });
  var joined = out.join('\n\n').slice(0, budget);
  return {
    text: joined, origChars: origChars, compChars: joined.length,
    savedPct: origChars > 0 ? Math.max(0, Math.round((1 - joined.length / origChars) * 100)) : 0,
    estTokensIn: estimateTokens(joined), estTokensOrig: estimateTokens('a'.repeat(origChars))
  };
}

function localSectionDigest(pagesSlice) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var wordCount = 0, terms = [], numbers = [], scored = [], seen = {};
  pList.forEach(function (p) {
    var txt = String(p.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
    if (!txt) return;
    wordCount += txt.split(/\s+/).filter(Boolean).length;
    txt.split(/[.؟!؛\n]+/).forEach(function (raw) {
      var s = raw.replace(/\s+/g, ' ').trim();
      if (s.length < 24 || s.length > 260) return;
      var ns = _bsNorm(s).slice(0, 48);
      if (seen[ns]) return;
      seen[ns] = 1;
      var dm = /^([\u0600-\u06FFa-zA-Z0-9\s]{3,42}?)\s+(هو|هي|يعرف بأنه|تعرف بأنها|عبارة عن|يسمى)\s+(.{14,180})$/.exec(s);
      if (dm && terms.length < 8) terms.push({ term: dm[1].trim(), def: dm[3].trim(), pg: p.n || 1 });
      if (numbers.length < 6 && /\d+/.test(s) && /(%|٪|مم|سم|متر|ثانية|درجة|كغ|ملي|بار|عام|سنة|=)/.test(s)) numbers.push({ pt: s, pg: p.n || 1 });
      scored.push({ pt: s, pg: p.n || 1, sc: dm ? 5 : (/\d+/.test(s) ? 2 : 1) });
    });
  });
  scored.sort(function (a, b) { return b.sc - a.sc; });
  return { wordCount: wordCount, pageCount: pList.length, core: scored.slice(0, 2).map(function (x) { return x.pt; }).join(' — '), must: scored.slice(0, 5), important: scored.slice(5, 10), terms: terms, numbers: numbers };
}

/* ============================================================================
   استيراد الكتاب PDF كاملاً (دون مضاعفة الذاكرة + تدقيق + إنقاذ تلقائي بـ VisionOcr + حفظ مستقل للصفحات)
============================================================================ */
async function importFullBook(file, meta, onProgress) {
  meta = meta || {};
  var pdfjs = await loadPdfJs();
  if (onProgress) onProgress(5, 'استخراج وحفظ ملف PDF…');
  var buf = await file.arrayBuffer();
  var bytes = new Uint8Array(buf); /* قراءة مباشرة دون مضاعفة الذاكرة */
  var blob = new Blob([bytes], { type: 'application/pdf' });
  var id = uid();
  var bookFileName = String(meta.fname || file.name || 'book.pdf');
  var pdfId = 'pdf_book_' + id;
  var bookDataKey = 'book_data_' + id;
  await IDB.set(pdfId, { blob: blob, name: bookFileName, size: bytes.byteLength }, 'pdfs');

  var pdf = await pdfjs.getDocument({ data: bytes }).promise;
  var N = pdf.numPages, pages = [], fontSamples = [], thumb = null, needVision = [];

  try {
    var p1 = await pdf.getPage(1);
    var vp1 = p1.getViewport({ scale: 1 });
    var vp = p1.getViewport({ scale: Math.min(0.65, 220 / Math.max(200, vp1.width)) });
    var cv = document.createElement('canvas'); cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    var c2 = cv.getContext('2d'); c2.fillStyle = '#ffffff'; c2.fillRect(0, 0, cv.width, cv.height);
    await p1.render({ canvasContext: c2, viewport: vp }).promise;
    thumb = cv.toDataURL('image/jpeg', 0.6);
  } catch (e) {}

  /* 1) استخراج وتدقيق كل صفحة 1..N مع قياس أحجام الخطوط */
  var allFontSizes = [];
  for (var i = 1; i <= N; i++) {
    if (onProgress && (i === 1 || i % 5 === 0 || i === N)) {
      onProgress(8 + Math.round((i / N) * 52), 'استخراج وتدقيق الصفحة ' + i + ' من ' + N);
    }
    var txt = '', items = [];
    try {
      var pg = await pdf.getPage(i);
      var tc = await pg.getTextContent();
      items = tc.items || [];
      txt = cleanExtractedText(extractVisualPageText(items));
      /* رصد أكبر سطر نصي في أعلى الصفحة لكشف العناوين لاحقاً */
      var topLine = null;
      items.forEach(function (it) {
        var h = Math.abs(it.height || (it.transform && it.transform[3]) || 0);
        var s = String(it.str || '').trim();
        if (h > 4 && s.length >= 2) {
          if (allFontSizes.length < 4000) allFontSizes.push(h);
          if (!topLine || h > topLine.h) topLine = { h: h, str: s };
        }
      });
      if (topLine && topLine.str.length >= 4) fontSamples.push({ page: i, h: topLine.h, text: topLine.str });
    } catch (e) {}
    var aud = auditPageQuality(txt);
    pages.push({ n: i, text: aud.ok ? txt : '', src: 'pdf', ok: aud.ok, ocrNeeded: !aud.ok });
    if (!aud.ok) needVision.push(i);
  }

  /* 2) إنقاذ تلقائي للصفحات المصوّرة/المشوّهة عبر VisionOcr إن توفّر مفتاح */
  if (needVision.length && typeof VisionOcr !== 'undefined' && VisionOcr.hasProvider && VisionOcr.hasProvider()) {
    var rescueCap = Math.min(needVision.length, 40);
    for (var vi = 0; vi < rescueCap; vi++) {
      var pn = needVision[vi];
      if (onProgress) onProgress(60 + Math.round((vi / rescueCap) * 20), 'معالجة الصفحة المصوّرة ' + pn + ' بالرؤية (' + (vi + 1) + '/' + rescueCap + ')');
      try {
        var jpg = await VisionOcr.pageToJpeg(pdfId, pn, pdf);
        var ocrTxt = await VisionOcr.extractDataUrl(jpg);
        if (ocrTxt && ocrTxt.trim().length >= 10) {
          pages[pn - 1] = { n: pn, text: ocrTxt.trim(), src: 'vision', ok: true, ocrNeeded: false };
        }
      } catch (ve) {}
    }
  }

  /* 3) استخراج العناوين بناءً على أحجام الخطوط مقارنة بالوسيط */
  allFontSizes.sort(function (a, b) { return a - b; });
  var medianFont = allFontSizes.length ? allFontSizes[Math.floor(allFontSizes.length / 2)] : 12;
  var fontHeadings = fontSamples.filter(function (fs) { return fs.h >= medianFont * 1.28 && fs.text.length >= 4 && fs.text.length <= 80; }).map(function (fs) {
    return { page: fs.page, title: fs.text, level: fs.h >= medianFont * 1.5 ? 1 : 2 };
  });

  /* 4) بناء الفهرس عبر 4 طبقات */
  if (onProgress) onProgress(84, 'بناء الفهرس والوعي الشامل بالكتاب…');
  var rawSections = [], tocSource = 'heuristic';
  try {
    var outline = await pdf.getOutline();
    if (Array.isArray(outline) && outline.length) {
      var rawOut = [];
      async function walkOutline(items, level, parent) {
        for (var k = 0; k < items.length; k++) {
          var item = items[k]; if (!item || !item.title) continue;
          var dest = item.dest, pageIdx = -1;
          try {
            if (typeof dest === 'string') dest = await pdf.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) pageIdx = await pdf.getPageIndex(dest[0]);
          } catch (e) {}
          if (pageIdx >= 0 && pageIdx < N) rawOut.push({ title: item.title, startPage: pageIdx + 1, level: level, parentTitle: parent || '' });
          if (level < 2 && Array.isArray(item.items) && item.items.length && rawOut.length < 120) {
            await walkOutline(item.items, level + 1, item.title);
          }
        }
      }
      await walkOutline(outline, 1, '');
      if (rawOut.length >= 2) { rawSections = _bsFinalizeSections(rawOut, N); tocSource = 'outline'; }
    }
  } catch (e) {}
  try { pdf.destroy(); } catch (e) {}

  if (rawSections.length < 2) {
    var printed = parseTocFromText(pages);
    if (printed.length >= 2) { rawSections = printed; tocSource = 'toc_page'; }
  }
  if (rawSections.length < 2) {
    rawSections = buildHeuristicToc(pages, fontHeadings);
    tocSource = fontHeadings.length >= 2 ? 'font_headings' : 'heuristic';
  }

  /* قاعدة إلزامية: تغطية 100% من ص 1 إلى ص N + تفكيك الوحدات الضخمة */
  var sections = enforceFullCoverage(rawSections, N, pages, 15);
  var title = String(meta.title || bookFileName.replace(/\.pdf$/i, '')).trim() || 'كتاب جديد';
  var domain = detectBookDomain(pages, title, meta.subject || '');
  var bookIndex = buildBookIndex(pages, sections);
  var scannedLeft = pages.filter(function (p) { return !p.ok; }).length;

  /* حفظ كل صفحة في مفتاح مستقل book_pg_<id>_<n> */
  if (onProgress) onProgress(93, 'حفظ الصفحات والفهرس محلياً…');
  await _saveBookPagesPerKey(id, pages);

  var bookData = {
    id: id, version: 'v71', perPageStorage: true, numPages: N,
    domain: domain, tocSource: tocSource, sections: sections,
    bookIndex: bookIndex, scannedCount: scannedLeft,
    progress: { lessonIdx: 0, partIdx: 0, page: 1, updatedAt: 0 },
    chatHistory: [], tokenUsed: 0, tokenSaved: 0, defaultBudget: 'bal',
    thumb: thumb || '', updatedAt: Date.now()
  };
  await IDB.set(bookDataKey, bookData, 'kv');

  var rec = {
    id: id, title: title, author: String(meta.author || '').trim(), subject: String(meta.subject || '').trim(),
    type: 'كتاب', note: String(meta.note || '').trim(), fname: bookFileName,
    pdfId: pdfId, bookDataKey: bookDataKey, numPages: N,
    sectionCount: sections.length, doneSections: 0, domain: domain,
    curPage: 1, poemCount: bookIndex.poems.length, scannedCount: scannedLeft,
    tocSource: tocSource, fav: 0, ts: Date.now()
  };
  var list = rfsList(); list.unshift(rec); rfsSaveList(list);
  if (onProgress) onProgress(100, 'جاهز');
  return rec;
}

async function upgradeLegacyRefToBook(refId) {
  var r = rfsList().find(function (x) { return x.id === refId; });
  if (!r || !r.fk) return toast('لا يوجد ملف PDF مرفق');
  var blob = await IDB.get(r.fk, 'files');
  if (!blob) return toast('تعذّر العثور على الملف');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File) ? blob : new Blob([blob], { type: 'application/pdf' });
  ldShow('استخراج وفهرسة الكتاب');
  try {
    var rec = await importFullBook(fileObj, { title: r.title, author: r.author, subject: r.subject, note: r.note, fname: r.fname || (r.title + '.pdf') }, function (pct, msg) { ldSet(pct, msg); });
    await IDB.del(r.fk, 'files');
    rfsSaveList(rfsList().filter(function (x) { return x.id !== refId; }));
    ldHide();
    toast('تمت الفهرسة: ' + rec.sectionCount + ' درس (ص 1–' + rec.numPages + ') ✓');
    openBookStudio(rec.id);
  } catch (e) { ldHide(); toast('تعذّرت الفهرسة: ' + e.message); }
}

async function rescueBookPagesWithVision(bookId) {
  var meta = _bsGetMeta(bookId), data = BS_STATE.bookData, pages = BS_STATE.pagesCache || [];
  if (!meta || !meta.pdfId || !data) return toast('ملف PDF الأصلي غير محفوظ على هذا الجهاز');
  if (typeof VisionOcr === 'undefined' || !VisionOcr.hasProvider || !VisionOcr.hasProvider()) {
    return toast('أضف مفتاح Gemini أو Groq في الإعدادات لتشغيل معالجة الرؤية');
  }
  var missing = pages.filter(function (p) { return !p.ok; }).map(function (p) { return p.n; });
  if (!missing.length) return toast('لا توجد صفحات مصوّرة متبقية');
  var cap = Math.min(missing.length, 30);
  ldShow('معالجة الصفحات المصوّرة بالرؤية');
  try {
    var rescued = 0;
    for (var i = 0; i < cap; i++) {
      var pn = missing[i];
      ldSet(Math.round(((i + 1) / cap) * 100), 'صفحة ' + pn + ' (' + (i + 1) + '/' + cap + ')');
      try {
        var jpg = await VisionOcr.pageToJpeg(meta.pdfId, pn);
        var txt = await VisionOcr.extractDataUrl(jpg);
        if (txt && txt.trim().length >= 10) {
          var pObj = { n: pn, text: txt.trim(), src: 'vision', ok: true, ocrNeeded: false };
          pages[pn - 1] = pObj;
          if (data.perPageStorage) await IDB.set(_pgKey(bookId, pn), pObj, 'kv');
          rescued++;
        }
      } catch (e) {}
    }
    BS_STATE.pagesCache = pages;
    data.scannedCount = pages.filter(function (p) { return !p.ok; }).length;
    data.bookIndex = buildBookIndex(pages, data.sections);
    await _bsSaveBookData(bookId, data);
    ldHide();
    toast('تم استخراج ' + rescued + ' صفحة بنجاح ✓');
    _bpRender();
  } catch (e) { ldHide(); toast(e.message); }
}

/* ============================================================================
   التخزين والهجرة الصامتة + إعادة الفهرسة
============================================================================ */
function _bsGetMeta(bookId) {
  return rfsList().find(function (x) { return x.id === bookId; }) || null;
}

function _bpEnsureV71(data, meta, pages) {
  if (!data) return data;
  data.numPages = data.numPages || (pages ? pages.length : 0);
  if (!data.domain) data.domain = detectBookDomain(pages || [], meta && meta.title, meta && meta.subject);
  if (!Array.isArray(data.chatHistory)) data.chatHistory = [];
  if (!data.progress || typeof data.progress !== 'object') data.progress = { lessonIdx: 0, partIdx: 0, page: 1, updatedAt: 0 };
  if (!Array.isArray(data.sections) || !data.sections.length || data.sections[0].startPage > 1) {
    data.sections = enforceFullCoverage(data.sections || [], data.numPages || 1, pages || [], 15);
  }
  if (!data.bookIndex) data.bookIndex = buildBookIndex(pages || [], data.sections);
  data.sections.forEach(function (s) {
    if (!s.stops || typeof s.stops !== 'object') s.stops = {};
    if (!Array.isArray(s.tasks)) s.tasks = [];
  });
  return data;
}

async function _bsSaveBookData(bookId, data) {
  var list = rfsList();
  var meta = list.find(function (x) { return x.id === bookId; });
  if (!meta) return;
  data.updatedAt = Date.now();
  await IDB.set(meta.bookDataKey, data, 'kv');
  meta.sectionCount = (data.sections || []).length;
  meta.doneSections = (data.sections || []).filter(function (s) { return s.status === 'done'; }).length;
  meta.domain = data.domain;
  meta.curPage = (data.progress && data.progress.page) || 1;
  meta.poemCount = (data.bookIndex && data.bookIndex.poems) ? data.bookIndex.poems.length : 0;
  meta.scannedCount = data.scannedCount || 0;
  meta.tocSource = data.tocSource || meta.tocSource;
  rfsSaveList(list);
}

function _bpStopSpeech() {
  BS_STATE.speaking = false;
  if (typeof stopSpeaking === 'function') stopSpeaking();
}

function _bpApplyMath() {
  if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    var root = $('ov') || document.body;
    setTimeout(function () { MathRender.renderIn(root); }, 35);
  }
}

async function openBookPdfAt(bookId, pageNum) {
  _bpStopSpeech();
  var meta = _bsGetMeta(bookId); if (!meta) return toast('الكتاب غير موجود');
  var rec = meta.pdfId ? await IDB.get(meta.pdfId, 'pdfs') : null;
  var blob = (rec && rec.blob) || (meta.fk ? await IDB.get(meta.fk, 'files') : null);
  if (!blob) return toast('ملف PDF الأصلي غير محفوظ على هذا الجهاز');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File) ? blob : new Blob([blob], { type: 'application/pdf' });
  fileObj.name = (rec && rec.name) || meta.fname || (meta.title + '.pdf');
  openStandalonePdfReader(fileObj, parseInt(pageNum, 10) || 1);
}

async function bpReindexBook() {
  var data = BS_STATE.bookData, pages = BS_STATE.pagesCache || [];
  if (!data || !pages.length) return toast('لا توجد صفحات لإعادة الفهرسة');
  var printed = parseTocFromText(pages), src = 'toc_page';
  if (printed.length < 2) { printed = buildHeuristicToc(pages); src = 'heuristic'; }
  data.sections = enforceFullCoverage(printed, data.numPages || pages.length, pages, 15);
  data.bookIndex = buildBookIndex(pages, data.sections);
  data.tocSource = src;
  data.progress = { lessonIdx: 0, partIdx: 0, page: 1, updatedAt: Date.now() };
  await _bsSaveBookData(BS_STATE.bookId, data);
  toast('تمت إعادة الفهرسة: ' + data.sections.length + ' درس (ص 1–' + data.numPages + ') ✓');
  _bpRender();
}

/* ============================================================================
   الواجهة الأكاديمية النظيفة (3 تبويبات فقط بلا ألفاظ مسرحية)
   التبويبات: الفهرس والدروس · الشرح والدراسة · الأسئلة والبحث
============================================================================ */
async function openBookStudio(bookId, tab) {
  _bpStopSpeech();
  ldShow('فتح الكتاب');
  var meta = _bsGetMeta(bookId);
  if (!meta || !meta.bookDataKey) { ldHide(); return toast('بيانات الكتاب غير متوفرة'); }
  var data = await IDB.get(meta.bookDataKey, 'kv');
  if (!data) { ldHide(); return toast('بيانات الكتاب غير متوفرة'); }
  var pages = await _loadBookPages(bookId, data);
  BS_STATE.bookId = bookId;
  BS_STATE.pagesCache = pages;
  BS_STATE.bookData = _bpEnsureV71(data, meta, pages);
  BS_STATE.budget = data.defaultBudget || 'bal';
  BS_STATE.lessonIdx = Math.max(0, Math.min(data.sections.length - 1, (data.progress && data.progress.lessonIdx) || 0));
  BS_STATE.partIdx = Math.max(0, (data.progress && data.progress.partIdx) || 0);
  BS_STATE.chatHistory = Array.isArray(data.chatHistory) ? data.chatHistory.slice(-12) : [];
  BS_STATE.tab = (tab === 'study' || tab === 'qa') ? tab : 'toc';
  BS_STATE.showRaw = false;
  ldHide();
  _bpRender();
}

function _bpRender() {
  var meta = _bsGetMeta(BS_STATE.bookId), data = BS_STATE.bookData;
  if (!meta || !data) return forceCloseOv();
  var body = '';
  if (BS_STATE.tab === 'toc') body = _bpHtmlTocTab(meta, data);
  else if (BS_STATE.tab === 'study') body = _bpHtmlStudyTab(meta, data);
  else body = _bpHtmlQaTab(meta, data);

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bpStopSpeech();forceCloseOv();cRefs()">← المكتبة</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(meta.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + ((data.progress && data.progress.page) || 1) + ')">تصفح الأصل</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="seg">' +
        '<button type="button" class="' + (BS_STATE.tab === 'toc' ? 'on' : '') + '" onclick="_bpStopSpeech();BS_STATE.tab=\'toc\';_bpRender()">الفهرس والدروس</button>' +
        '<button type="button" class="' + (BS_STATE.tab === 'study' ? 'on' : '') + '" onclick="_bpStopSpeech();BS_STATE.tab=\'study\';_bpRender()">الشرح والدراسة</button>' +
        '<button type="button" class="' + (BS_STATE.tab === 'qa' ? 'on' : '') + '" onclick="_bpStopSpeech();BS_STATE.tab=\'qa\';_bpRender()">الأسئلة والبحث</button>' +
      '</div>' +
      body +
    '</div>'
  );
  _bpApplyMath();
}

function _bpHtmlTocTab(meta, data) {
  var secs = data.sections || [], idx = data.bookIndex || { totalPages: data.numPages, poems: [], lessonCount: secs.length };
  var dm = getDomainInfo(data.domain);
  var doneN = secs.filter(function (s) { return s.status === 'done'; }).length;
  var pct = secs.length ? Math.round((doneN / secs.length) * 100) : 0;
  var curSec = secs[BS_STATE.lessonIdx] || secs[0];

  var statBits = [data.numPages + ' ص', secs.length + ' درس'];
  if (idx.poems && idx.poems.length) statBits.push(idx.poems.length + ' نص/قصيدة');
  if (idx.articles && idx.articles.length) statBits.push(idx.articles.length + ' مادة');
  if (idx.equations && idx.equations.length) statBits.push(idx.equations.length + ' معادلة');

  return (
    '<div class="bp-hero">' +
      '<div class="bp-hero-top">' +
        '<span class="bk-hero-chip">' + esc(dm.short) + '</span>' +
        '<span class="bp-hero-pg">' + esc(statBits.join(' · ')) + '</span>' +
      '</div>' +
      '<h2>' + esc(meta.title) + '</h2>' +
      '<div class="bp-where">الموضع الحالي: <b>' + esc(curSec ? curSec.title : '') + '</b> (ص ' + ((data.progress && data.progress.page) || 1) + ')</div>' +
      '<div class="bk-prog"><i style="width:' + pct + '%"></i></div>' +
      '<div class="bp-hero-acts">' +
        '<button type="button" class="btn bp-cta" onclick="bpOpenLesson(' + BS_STATE.lessonIdx + ',' + BS_STATE.partIdx + ')">متابعة الشرح</button>' +
        '<button type="button" class="bp-ghost-btn" onclick="bpReindexBook()">إعادة فهرسة</button>' +
      '</div>' +
    '</div>' +
    (data.scannedCount > 0 ?
      '<div class="bp-honest">' +
        '<b>صفحات مصوّرة أو بلا نص رقمي (' + data.scannedCount + ')</b>' +
        '<p>لم يُستخرج نص رقمي سليم من هذه الصفحات. يمكنك معالجتها تلقائياً عبر الرؤية (Vision OCR) لتدخل الفهرس والشرح.</p>' +
        '<button type="button" class="btn sm" onclick="rescueBookPagesWithVision(\'' + esc(meta.id) + '\')">معالجة الصفحات المصوّرة</button>' +
      '</div>' : '') +
    '<div class="card" style="padding:10px 12px">' +
      '<small style="display:block;margin-bottom:6px">التخصّص الأكاديمي:</small>' +
      '<div class="modes" style="flex-wrap:wrap;overflow:visible;margin:0">' +
        Object.keys(BP_DOMAINS).map(function (dk) {
          return '<button type="button" class="pill ' + (data.domain === dk ? 'on' : '') + '" onclick="bpSetDomain(\'' + dk + '\')">' + esc(BP_DOMAINS[dk].short) + '</button>';
        }).join('') +
      '</div>' +
    '</div>' +
    '<div class="bp-journey-hdr"><b>قائمة الدروس (ص 1–' + data.numPages + ')</b><button type="button" class="pill" style="font-size:11px;padding:3px 9px" onclick="openTocEditor(\'' + esc(meta.id) + '\')">تعديل الفهرس</button></div>' +
    secs.map(function (s, i) {
      var isCur = i === BS_STATE.lessonIdx && s.status !== 'done';
      var isDone = s.status === 'done';
      return '<button type="button" class="bp-step' + (isCur ? ' here' : (isDone ? ' done' : '')) + '" onclick="bpOpenLesson(' + i + ',0)">' +
        '<span class="bp-step-dot">' + (isDone ? '✓' : (i + 1)) + '</span>' +
        '<span class="grow">' +
          '<b>' + esc(s.title) + '</b>' +
          '<small>ص ' + s.startPage + '–' + s.endPage + (s.parentTitle ? (' · ' + esc(s.parentTitle)) : '') + (isDone ? ' · مكتمل' : (isCur ? ' · الدرس الحالي' : '')) + '</small>' +
        '</span>' +
      '</button>';
    }).join('')
  );
}

function _bpHtmlStudyTab(meta, data) {
  var secs = data.sections || [], sec = secs[BS_STATE.lessonIdx] || secs[0];
  if (!sec) return '<div class="empty">لا توجد دروس مفهرسة.</div>';
  var pages = BS_STATE.pagesCache || [];
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.bal;
  var slice = pages.filter(function (p) { return p.n >= sec.startPage && p.n <= sec.endPage; });
  var stops = buildLessonStops(slice, bCfg.chars);
  if (!stops.length) stops = [{ idx: 0, startPage: sec.startPage, endPage: sec.endPage, text: '', pages: [sec.startPage] }];
  var curStop = stops[Math.min(BS_STATE.partIdx, stops.length - 1)];
  var sKey = String(curStop.idx);
  var store = (sec.stops && sec.stops[sKey]) || {};
  var les = store.lesson || null;
  var quality = checkStopReadability(curStop.text);
  var rangeStr = curStop.startPage === curStop.endPage ? ('ص ' + curStop.startPage) : ('ص ' + curStop.startPage + '–' + curStop.endPage);
  var isLastStop = curStop.idx >= stops.length - 1;
  var isLastSec = BS_STATE.lessonIdx >= secs.length - 1;

  var dots = stops.length > 1 ? stops.map(function (st) {
    var done = sec.stops && sec.stops[String(st.idx)] && sec.stops[String(st.idx)].done;
    return '<i class="' + (st.idx === curStop.idx ? 'on' : (done ? 'd' : '')) + '" onclick="bpOpenLesson(' + BS_STATE.lessonIdx + ',' + st.idx + ')"></i>';
  }).join('') : '';

  var body = '';
  if (!quality.ok) {
    body =
      '<div class="bp-honest">' +
        '<b>تعذّر استخراج نص مقروء من ' + rangeStr + '</b>' +
        '<p>' + esc(quality.reason) + '</p>' +
        '<div class="row">' +
          '<button type="button" class="btn sm" onclick="rescueBookPagesWithVision(\'' + esc(meta.id) + '\')">معالجة بالرؤية</button>' +
          '<button type="button" class="btn g sm" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + curStop.startPage + ')">تصفح الأصل</button>' +
        '</div>' +
      '</div>';
  } else if (les) {
    var bookEx = Array.isArray(les.bookExercises) ? les.bookExercises : [];
    var qs = Array.isArray(les.questions) ? les.questions : [];
    body =
      '<div class="bp-prof-card">' +
        '<div class="bp-prof-head">' +
          '<div class="grow"><b>' + esc(sec.title) + '</b><small>' + rangeStr + ' · ' + esc(getDomainInfo(data.domain).short) + '</small></div>' +
          '<button type="button" class="pill" style="font-size:11px" onclick="bpToggleListen()">' + (BS_STATE.speaking ? 'إيقاف الصوت' : 'استماع') + '</button>' +
        '</div>' +
        (les.intro ? '<div class="bp-hook">' + formatAcademicRichText(les.intro, data.domain, meta.id) + '</div>' : '') +
        '<div class="bp-rich">' + formatAcademicRichText(les.explanation, data.domain, meta.id) + '</div>' +
        '<div class="row-wrap" style="margin-top:10px;gap:6px">' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="BS_STATE.showRaw=!BS_STATE.showRaw;_bpRender()">' + (BS_STATE.showRaw ? 'إخفاء الأصل' : 'النص الأصلي') + '</button>' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="bpExplainPart()">إعادة الشرح</button>' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="bpExportPartPdf()">تصدير PDF</button>' +
        '</div>' +
        (BS_STATE.showRaw ? '<div class="bp-raw">' + formatAcademicRichText(curStop.text, data.domain, meta.id) + '</div>' : '') +
      '</div>' +
      ((les.must || []).length ? '<h3 class="bp-sec-t">النقاط الجوهرية (أهم)</h3>' + les.must.map(function (m) {
        return '<div class="bk-tier-must"><small>أهم · ص ' + (m.pg || curStop.startPage) + '</small><div class="bp-rich-mini">' + formatAcademicRichText(m.pt, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      ((les.important || []).length ? '<h3 class="bp-sec-t">نقاط مهمة</h3>' + les.important.map(function (m) {
        return '<div class="bk-tier-imp"><small>مهم · ص ' + (m.pg || curStop.startPage) + '</small><div class="bp-rich-mini">' + formatAcademicRichText(m.pt, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      (bookEx.length ? '<h3 class="bp-sec-t">تمارين الكتاب الأصلية</h3>' + bookEx.map(function (ex) {
        return '<div class="card" style="padding:11px 12px"><small style="color:var(--b);font-weight:700">تمرين من الكتاب · ص ' + (ex.pg || curStop.startPage) + '</small><div class="bp-rich-mini" style="margin-top:4px">' + formatAcademicRichText(ex.t, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      (qs.length ? '<h3 class="bp-sec-t">أسئلة التحقق والامتحان (مدقّقة)</h3>' + qs.map(function (q, qi) {
        return '<div class="card bp-q-card">' +
          '<div class="row-wrap" style="align-items:center;margin-bottom:5px">' +
            '<span class="chip ok" style="font-size:10px;padding:2px 7px">موثّق · ص ' + q.pg + '</span>' +
            (q.bloom ? '<span class="chip info" style="font-size:10px;padding:2px 7px">' + esc(q.bloom) + '</span>' : '') +
          '</div>' +
          '<b style="font-size:13.5px;line-height:1.55">' + esc(q.q) + '</b>' +
          '<div class="bp-q-opts">' + (q.o || []).map(function (opt, oi) {
            return '<button type="button" class="bp-opt" data-qi="' + qi + '" data-oi="' + oi + '" onclick="bpAnswerInline(this,' + qi + ',' + oi + ')">' + esc(opt) + '</button>';
          }).join('') + '</div>' +
          '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--b)">الحل والاقتباس المرجعي</summary>' +
            '<small style="display:block;margin-top:5px;color:var(--ok)"><b>الصحيح:</b> ' + esc((q.o || [])[q.a] || '') + '</small>' +
            (q.e ? '<small style="display:block;margin-top:3px">' + esc(q.e) + '</small>' : '') +
            '<div class="bk-quote">«' + esc(q.quote) + '»</div>' +
          '</details>' +
        '</div>';
      }).join('') : '<div class="box"><small>لم تُعتمد أسئلة لهذا الجزء لأن بوابة التحقق الصارمة رفضت أي سؤال غير مدعوم نصياً بالكامل.</small></div>');
  } else {
    body =
      '<div class="bp-prof-card">' +
        '<b>' + esc(sec.title) + ' — ' + rangeStr + '</b>' +
        '<p class="bp-p" style="margin:6px 0 12px">اضغط «شرح الدرس» لإنشاء شرح أكاديمي منظّم ومتدرج مع النقاط الجوهرية والتمارين وأسئلة التحقق المدقّقة.</p>' +
        '<div class="seg" style="margin-bottom:10px">' + ['eco', 'bal', 'full'].map(function (k) {
          return '<button type="button" class="' + (BS_STATE.budget === k ? 'on' : '') + '" onclick="BS_STATE.budget=\'' + k + '\';_bpRender()">' + BS_BUDGETS[k].label + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="btn" onclick="bpExplainPart()">شرح الدرس</button>' +
        '<button type="button" class="btn g sm" style="width:100%;margin-top:8px" onclick="BS_STATE.showRaw=!BS_STATE.showRaw;_bpRender()">' + (BS_STATE.showRaw ? 'إخفاء الأصل' : 'النص الأصلي') + '</button>' +
        (BS_STATE.showRaw ? '<div class="bp-raw">' + formatAcademicRichText(curStop.text, data.domain, meta.id) + '</div>' : '') +
      '</div>';
  }

  return (
    '<div class="bp-stop-bar">' +
      '<small>' + rangeStr + (stops.length > 1 ? (' · جزء ' + (curStop.idx + 1) + '/' + stops.length) : '') + '</small>' +
      (dots ? '<div class="bp-dots">' + dots + '</div>' : '<button type="button" class="pill" style="font-size:10.5px;padding:2px 8px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + curStop.startPage + ')">ص ' + curStop.startPage + '</button>') +
    '</div>' +
    body +
    '<div class="bp-nav-foot">' +
      '<button type="button" class="btn g sm" style="flex:none" onclick="bpPrevPart()" ' + (BS_STATE.partIdx === 0 && BS_STATE.lessonIdx === 0 ? 'disabled' : '') + '>السابق</button>' +
      '<button type="button" class="btn sm" style="flex:1" onclick="bpNextPart()">' + (isLastStop ? (isLastSec ? 'إنهاء الكتاب ✓' : 'الدرس التالي ←') : 'الجزء التالي ←') + '</button>' +
    '</div>'
  );
}

function _bpHtmlQaTab(meta, data) {
  var pages = BS_STATE.pagesCache || [];
  var allQs = [], allMust = [];
  (data.sections || []).forEach(function (sec) {
    Object.keys(sec.stops || {}).forEach(function (sk) {
      var l = sec.stops[sk] && sec.stops[sk].lesson;
      if (!l) return;
      (l.questions || []).forEach(function (q) { allQs.push(Object.assign({}, q, { bookId: meta.id, lec: sec.title, subject: meta.subject || meta.title, t: sec.title })); });
      (l.must || []).forEach(function (m) { allMust.push({ pt: m.pt, pg: m.pg || sec.startPage, sec: sec.title }); });
    });
  });
  var qHits = _bsNorm(BS_STATE.searchQ).length >= 2 ? _searchBookPages(pages, BS_STATE.searchQ, 8) : [];
  var idx = data.bookIndex || { totalPages: data.numPages, poems: [], lessonCount: (data.sections || []).length };

  return (
    '<div class="bp-qa-box">' +
      '<b>اسأل عن الكتاب كاملاً أو عن الدرس الحالي</b>' +
      '<small style="display:block;margin:2px 0 8px">أسئلة مثل «كم قصيدة في الكتاب؟» أو «أين يرد موضوع كذا؟» تُحلّ تلقائياً عبر فهرس الكتاب الكامل (1–' + data.numPages + ') قبل الإجابة.</small>' +
      (BS_STATE.chatHistory.slice(-8).map(function (m) {
        return m.role === 'user'
          ? '<div class="bp-qa-q">' + esc(m.content) + '</div>'
          : '<div class="bp-qa-a">' + formatAcademicRichText(m.content, data.domain, meta.id) + '</div>';
      }).join('')) +
      '<div class="row" style="margin-top:8px">' +
        '<input class="in" id="bp-ask-in" placeholder="اكتب سؤالك…" onkeydown="if(event.key===\'Enter\')bpAskBook()">' +
        '<button type="button" class="btn sm" style="flex:none" onclick="bpAskBook()">إرسال</button>' +
      '</div>' +
    '</div>' +
    '<div class="card">' +
      '<b>الأسئلة المهمة وبنك الكتاب (' + allQs.length + ')</b>' +
      '<div class="row" style="margin-top:8px">' +
        '<button type="button" class="btn sm" onclick="bsLaunchBookQuiz()" ' + (allQs.length ? '' : 'disabled') + '>اختبار الكتاب</button>' +
        '<button type="button" class="btn g sm" onclick="bsAllQsToCards()" ' + (allQs.length ? '' : 'disabled') + '>بطاقات FSRS</button>' +
      '</div>' +
      (allMust.length ? '<details style="margin-top:9px"><summary style="cursor:pointer;font-size:12px;font-weight:700;color:var(--b)">النقاط الجوهرية (' + allMust.length + ')</summary>' +
        allMust.slice(0, 15).map(function (m) { return '<div class="bk-tier-must" style="margin-top:6px"><small>' + esc(m.sec) + ' · ص ' + m.pg + '</small><div>' + formatAcademicRichText(m.pt, data.domain, meta.id) + '</div></div>'; }).join('') +
      '</details>' : '') +
    '</div>' +
    '<div class="card">' +
      '<b>ابحث في الكتاب</b>' +
      '<input class="in" id="bp-sq" style="margin-top:8px" placeholder="ابحث في كامل صفحات الكتاب…" value="' + esc(BS_STATE.searchQ) + '" oninput="BS_STATE.searchQ=this.value;bpUpdateSearch()">' +
      '<div id="bp-search-res">' + _bpRenderSearchHits(meta.id, qHits) + '</div>' +
    '</div>' +
    (idx.poems && idx.poems.length ? '<div class="card"><b>فهرس القصائد والنصوص (' + idx.poems.length + ')</b>' +
      idx.poems.slice(0, 30).map(function (pm, i) {
        return '<div class="bp-hit" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + pm.page + ')"><b>' + (i + 1) + '. ' + esc(pm.title) + '</b><small>' + (pm.poet ? esc(pm.poet) + ' · ' : '') + 'ص ' + pm.page + '</small></div>';
      }).join('') + '</div>' : '')
  );
}

function _bpRenderSearchHits(bookId, hits) {
  return hits.map(function (h) {
    return '<div class="bp-hit" onclick="openBookPdfAt(\'' + esc(bookId) + '\',' + h.page + ')"><b>ص ' + h.page + '</b><small>' + esc(h.snippet) + '…</small></div>';
  }).join('');
}

function bpUpdateSearch() {
  var box = $('bp-search-res');
  if (!box) return;
  var hits = _bsNorm(BS_STATE.searchQ).length >= 2 ? _searchBookPages(BS_STATE.pagesCache || [], BS_STATE.searchQ, 8) : [];
  box.innerHTML = _bpRenderSearchHits(BS_STATE.bookId, hits);
}

/* ============================================================================
   التفاعل والشرح الصوتي والأسئلة والربط الكامل مع FSRS وMasteryEngine
============================================================================ */
function bpOpenLesson(lIdx, pIdx) {
  _bpStopSpeech();
  var secs = (BS_STATE.bookData && BS_STATE.bookData.sections) || [];
  BS_STATE.lessonIdx = Math.max(0, Math.min(secs.length - 1, parseInt(lIdx, 10) || 0));
  BS_STATE.partIdx = Math.max(0, parseInt(pIdx, 10) || 0);
  BS_STATE.tab = 'study';
  BS_STATE.showRaw = false;
  var sec = secs[BS_STATE.lessonIdx];
  if (sec) {
    BS_STATE.bookData.progress = { lessonIdx: BS_STATE.lessonIdx, partIdx: BS_STATE.partIdx, page: sec.startPage, updatedAt: Date.now() };
    _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  }
  _bpRender();
}

async function bpSetDomain(dk) {
  if (!BP_DOMAINS[dk] || !BS_STATE.bookData) return;
  BS_STATE.bookData.domain = dk;
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('تم تحديث التخصّص: ' + BP_DOMAINS[dk].short + ' ✓');
  _bpRender();
}

function bpToggleListen() {
  if (BS_STATE.speaking) { _bpStopSpeech(); _bpRender(); return; }
  var sec = (BS_STATE.bookData.sections || [])[BS_STATE.lessonIdx];
  var st = sec && sec.stops && sec.stops[String(BS_STATE.partIdx)];
  var les = st && st.lesson;
  if (!les || typeof speakText !== 'function') return toast('أنشئ شرح الدرس أولاً');
  var clean = stripLatexForSpeech((les.intro ? les.intro + '. ' : '') + (les.explanation || ''));
  BS_STATE.speaking = true; _bpRender();
  speakText(clean, function () { BS_STATE.speaking = false; if (BS_STATE.tab === 'study') _bpRender(); }, { styleKey: 'professor', voice: 'Charon' });
}

async function bpExplainPart() {
  var meta = _bsGetMeta(BS_STATE.bookId), data = BS_STATE.bookData;
  var sec = (data.sections || [])[BS_STATE.lessonIdx];
  if (!meta || !sec) return;
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.bal;
  var slice = (BS_STATE.pagesCache || []).filter(function (p) { return p.n >= sec.startPage && p.n <= sec.endPage; });
  var stops = buildLessonStops(slice, bCfg.chars);
  var curStop = stops[Math.min(BS_STATE.partIdx, stops.length - 1)];
  if (!curStop) return;
  var qual = checkStopReadability(curStop.text);
  if (!qual.ok) return toast(qual.reason, 4200);

  var dm = getDomainInfo(data.domain);
  var rangeStr = curStop.startPage === curStop.endPage ? ('ص ' + curStop.startPage) : ('ص ' + curStop.startPage + '–' + curStop.endPage);
  var sys = 'محاضر جامعي متخصص في ' + dm.label + '. اشرح نص «' + sec.title + '» (' + rangeStr + ') من كتاب «' + meta.title + '» بالتسلسل الواضح دون أي لغة مسرحية أو مخاطبة شخصية مبالغة.\n' +
    'القواعد:\n- ' + dm.rules + '\n' +
    '- اعتمد حصراً على <<<النص>>> ولا تختلق أي حقيقة أو رقم أو بيت شعر.\n' +
    '- افصل تمارين الكتاب الأصلية في "bookExercises" (إن وجدت حرفياً بالنص فقط).\n' +
    '- ضع ' + bCfg.qCount + ' أسئلة امتحانية حقيقية في "questions" مع اقتباس حرفي متصل (quote) ورقم الصفحة (pg)، وبلا نفي محرّف أو خيارات تافهة.\n' +
    'أرجع JSON واحداً فقط:\n{"intro":"تمهيد مختصر للفكرة","explanation":"شرح متدرج وواضح خطوة بخطوة مع [ص X]","must":[{"pt":"","pg":1}],"important":[{"pt":"","pg":1}],"bookExercises":[{"t":"","pg":1}],"questions":[{"q":"","o":["","","",""],"a":0,"e":"","quote":"","pg":1,"bloom":"تحليل|تطبيق|فهم"}]}';

  ldShow('إعداد شرح ' + rangeStr);
  try {
    var raw = await callGroqMessages([
      { role: 'system', content: sys },
      { role: 'user', content: '<<<النص>>>\n' + curStop.text + '\n<<<النص>>>' }
    ], 0.22, bCfg.maxOut, { cache: 1, autoContinue: true });

    var parsed = _bsParseStudyJson(raw);
    if (!parsed || !parsed.explanation) throw new Error('تعذّر تحليل الشرح — أعد المحاولة');

    var stopPages = slice.filter(function (p) { return curStop.pages.indexOf(p.n) > -1; });
    var audited = strictVerifyQuestions(parsed.questions || [], stopPages.length ? stopPages : slice, []);

    sec.stops = sec.stops || {};
    var sKey = String(curStop.idx);
    sec.stops[sKey] = sec.stops[sKey] || { done: false };
    sec.stops[sKey].lesson = {
      src: 'ai', at: Date.now(),
      intro: String(parsed.intro || '').trim(),
      explanation: String(parsed.explanation || '').trim(),
      must: (parsed.must || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || curStop.startPage }; }).filter(function (m) { return m.pt; }),
      important: (parsed.important || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || curStop.startPage }; }).filter(function (m) { return m.pt; }),
      bookExercises: (parsed.bookExercises || []).map(function (e) { return { t: String((e && e.t) || e || '').trim(), pg: parseInt(e && e.pg, 10) || curStop.startPage }; }).filter(function (e) { return e.t; }),
      questions: audited.questions
    };

    /* مزامنة الأسئلة المدقّقة مع بنك الأسئلة العام myQuestions */
    if (audited.questions.length && typeof getData === 'function') {
      var d = getData(); d.myQuestions = d.myQuestions || [];
      var qSeen = {}; d.myQuestions.forEach(function (q) { qSeen[_bsNorm(q.q)] = 1; });
      audited.questions.forEach(function (q) {
        if (!qSeen[_bsNorm(q.q)]) {
          qSeen[_bsNorm(q.q)] = 1;
          d.myQuestions.push(Object.assign({ id: uid(), bookId: meta.id, subject: meta.subject || meta.title, lec: sec.title, t: sec.title, src: 'book' }, q));
        }
      });
      if (typeof persistData === 'function') persistData();
    }

    if (sec.status === 'new') sec.status = 'doing';
    data.progress = { lessonIdx: BS_STATE.lessonIdx, partIdx: curStop.idx, page: curStop.startPage, updatedAt: Date.now() };
    data.tokenUsed = (data.tokenUsed || 0) + estimateTokens(sys + curStop.text + raw);
    await _bsSaveBookData(BS_STATE.bookId, data);
    ldHide();
    toast('تم حفظ الشرح ✓' + (audited.dropped ? (' · استُبعد ' + audited.dropped + ' سؤال غير مطابق') : ''), 3800);
    _bpRender();
  } catch (e) { ldHide(); toast(e.message); }
}

function bpAnswerInline(btn, qIdx, optIdx) {
  var wrap = btn.parentNode;
  if (!wrap || wrap.dataset.done === '1') return;
  wrap.dataset.done = '1';
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = (BS_STATE.bookData.sections || [])[BS_STATE.lessonIdx];
  var st = sec && sec.stops && sec.stops[String(BS_STATE.partIdx)];
  var q = st && st.lesson && st.lesson.questions && st.lesson.questions[qIdx];
  if (!q) return;
  var ok = optIdx === q.a;
  btn.classList.add(ok ? 'ok' : 'bad');
  var subj = (meta && (meta.subject || meta.title)) || 'كتاب';
  if (typeof MasteryEngine !== 'undefined' && MasteryEngine.recordAttempt) {
    MasteryEngine.recordAttempt(subj, ok ? 100 : 0, []);
  }
  if (!ok) {
    var det = wrap.parentNode && wrap.parentNode.querySelector('details');
    if (det) det.open = true;
    /* حفظ تلقائي للخطأ في دفتر أخطائي وبطاقات FSRS */
    if (typeof errRecord === 'function') {
      errRecord({ subject: subj, lec: sec.title, pg: q.pg || sec.startPage, q: q.q, o: q.o, a: q.a, userAns: optIdx, e: q.e || '', conf: 2 });
    }
    var d = getData(); d.cards = d.cards || [];
    if (!d.cards.some(function (c) { return _bsNorm(c.q) === _bsNorm(q.q); })) {
      d.cards.push({ id: uid(), subject: subj, lecId: '', q: q.q, a: (q.o[q.a] || '') + (q.e ? '\n' + q.e : '') + ' (ص ' + (q.pg || sec.startPage) + ')', s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: Date.now() });
      if (typeof persistData === 'function') persistData();
    }
  }
}

async function bpAskBook() {
  var inp = $('bp-ask-in');
  var qTxt = inp ? inp.value.trim() : '';
  if (!qTxt) return;
  var meta = _bsGetMeta(BS_STATE.bookId), data = BS_STATE.bookData;
  var routed = routeBookQuery(qTxt, data, BS_STATE.pagesCache || [], BS_STATE.lessonIdx);
  var dm = getDomainInfo(data.domain);

  var sys = 'مرجع أكاديمي دقيق لكتاب «' + meta.title + '» (' + dm.label + '). ' + dm.rules + '\n' +
    'أجب مباشرة ومختصراً بالأرقام والصفحات الحقيقية من البيانات المرفقة فقط دون أي عبارات إنشائية أو حشو. لا تخترع معلومة غير موجودة.';
  var hist = BS_STATE.chatHistory.slice(-6).map(function (m) { return { role: m.role, content: m.content }; });
  var msgs = [{ role: 'system', content: sys }].concat(hist).concat([
    { role: 'user', content: routed.contextText + '\n\nسؤال الطالب: ' + qTxt }
  ]);

  ldShow(routed.mode === 'book_wide' ? 'البحث في كامل الكتاب' : 'تحليل السؤال');
  try {
    var ans = await callGroqMessages(msgs, 0.15, 1100, { cache: 0, autoContinue: true });
    BS_STATE.chatHistory = BS_STATE.chatHistory.concat([{ role: 'user', content: qTxt }, { role: 'assistant', content: String(ans || '').trim() }]).slice(-12);
    data.chatHistory = BS_STATE.chatHistory;
    data.tokenUsed = (data.tokenUsed || 0) + estimateTokens(sys + routed.contextText + qTxt + ans);
    await _bsSaveBookData(BS_STATE.bookId, data);
    ldHide();
    _bpRender();
  } catch (e) { ldHide(); toast(e.message); }
}

async function bpNextPart() {
  _bpStopSpeech();
  var data = BS_STATE.bookData, secs = data.sections || [], sec = secs[BS_STATE.lessonIdx];
  if (!sec) return;
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.bal;
  var slice = (BS_STATE.pagesCache || []).filter(function (p) { return p.n >= sec.startPage && p.n <= sec.endPage; });
  var stops = buildLessonStops(slice, bCfg.chars);
  sec.stops = sec.stops || {};
  sec.stops[String(BS_STATE.partIdx)] = sec.stops[String(BS_STATE.partIdx)] || {};
  sec.stops[String(BS_STATE.partIdx)].done = true;

  if (BS_STATE.partIdx < stops.length - 1) {
    BS_STATE.partIdx++;
    data.progress = { lessonIdx: BS_STATE.lessonIdx, partIdx: BS_STATE.partIdx, page: stops[BS_STATE.partIdx].startPage, updatedAt: Date.now() };
  } else {
    sec.status = 'done';
    if (BS_STATE.lessonIdx < secs.length - 1) {
      BS_STATE.lessonIdx++; BS_STATE.partIdx = 0;
      data.progress = { lessonIdx: BS_STATE.lessonIdx, partIdx: 0, page: secs[BS_STATE.lessonIdx].startPage, updatedAt: Date.now() };
    } else {
      data.progress = { lessonIdx: BS_STATE.lessonIdx, partIdx: Math.max(0, stops.length - 1), page: sec.endPage, updatedAt: Date.now() };
      toast('اكتمل الكتاب ✓');
    }
  }
  await _bsSaveBookData(BS_STATE.bookId, data);
  _bpRender();
}

function bpPrevPart() {
  _bpStopSpeech();
  var secs = (BS_STATE.bookData && BS_STATE.bookData.sections) || [];
  if (BS_STATE.partIdx > 0) bpOpenLesson(BS_STATE.lessonIdx, BS_STATE.partIdx - 1);
  else if (BS_STATE.lessonIdx > 0) bpOpenLesson(BS_STATE.lessonIdx - 1, 0);
}

function bpExportPartPdf() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = (BS_STATE.bookData.sections || [])[BS_STATE.lessonIdx];
  var st = sec && sec.stops && sec.stops[String(BS_STATE.partIdx)];
  var les = st && st.lesson;
  if (!les || typeof exportArabicDocumentToPdf !== 'function') return toast('لا يوجد شرح للتصدير');
  var parts = [{ heading: 'الشرح', paras: [{ text: les.explanation.replace(/\*\*\*/g, ' — ') }] }];
  if ((les.must || []).length) parts.push({ heading: 'النقاط الجوهرية', paras: les.must.map(function (m) { return { text: '• ' + m.pt + ' (ص ' + m.pg + ')', hl: true }; }) });
  exportArabicDocumentToPdf({ title: sec.title, subtitle: meta.title, filename: meta.title + ' - ' + sec.title, sections: parts });
}

/* ============================================================================
   محرر الفهرس اليدوي + الاختبارات والبطاقات
============================================================================ */
function openTocEditor(bookId) {
  var data = BS_STATE.bookData; if (!data || BS_STATE.bookId !== bookId) return;
  var rows = (data.sections || []).map(function (s, i) {
    return '<div class="bk-toc-edit-row">' +
      '<input class="in" data-idx="' + i + '" data-f="title" value="' + esc(s.title) + '" placeholder="عنوان الدرس">' +
      '<input class="in" data-idx="' + i + '" data-f="start" type="number" min="1" max="' + data.numPages + '" value="' + s.startPage + '" style="width:74px;flex:none;text-align:center" dir="ltr">' +
      '<button type="button" class="del" data-idx="' + i + '" onclick="bsTocRemove(' + i + ')">✕</button>' +
    '</div>';
  }).join('');
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn" onclick="_bpRender()">← الكتاب</button><b>تعديل الفهرس</b><button type="button" class="x-btn" onclick="bsTocSave()">حفظ</button></div>' +
    '<div class="ov-body">' +
      '<small style="display:block;margin-bottom:10px">تُحفظ التغطية الكاملة تلقائياً من ص 1 إلى ص ' + data.numPages + '.</small>' +
      '<div id="bs-toc-rows">' + rows + '</div>' +
      '<div class="row" style="margin-top:10px"><button type="button" class="btn g sm" onclick="bsTocAdd()">+ درس جديد</button><button type="button" class="btn g sm" onclick="bpReindexBook()">إعادة فهرسة</button></div>' +
      '<button type="button" class="btn" style="margin-top:10px" onclick="bsTocSave()">حفظ الفهرس</button>' +
    '</div>'
  );
}

function _bsCollectTocInputs() {
  var rows = document.querySelectorAll('#bs-toc-rows .bk-toc-edit-row'), data = BS_STATE.bookData, out = [];
  rows.forEach(function (row, idx) {
    var tEl = row.querySelector('[data-f="title"]'), sEl = row.querySelector('[data-f="start"]'), orig = data.sections[idx] || {};
    var t = tEl ? tEl.value.trim() : orig.title, sp = sEl ? parseInt(sEl.value, 10) : orig.startPage;
    if (t) out.push(Object.assign({}, orig, { title: t, startPage: sp || 1 }));
  });
  return out;
}

function bsTocAdd() {
  var cur = _bsCollectTocInputs(), lastPg = cur.length ? cur[cur.length - 1].startPage : 1;
  cur.push(_bsNewSection('درس ' + (cur.length + 1), Math.min(BS_STATE.bookData.numPages, lastPg + 5), BS_STATE.bookData.numPages, 1, cur.length));
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.numPages);
  openTocEditor(BS_STATE.bookId);
}

function bsTocRemove(idx) {
  var cur = _bsCollectTocInputs(); cur.splice(idx, 1);
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.numPages);
  openTocEditor(BS_STATE.bookId);
}

async function bsTocSave() {
  var cur = _bsCollectTocInputs();
  if (!cur.length) return toast('أضف درساً واحداً على الأقل');
  BS_STATE.bookData.sections = enforceFullCoverage(cur, BS_STATE.bookData.numPages, BS_STATE.pagesCache || [], 18);
  BS_STATE.bookData.bookIndex = buildBookIndex(BS_STATE.pagesCache || [], BS_STATE.bookData.sections);
  BS_STATE.bookData.tocSource = 'manual';
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('تم حفظ الفهرس ✓');
  _bpRender();
}

function bsLaunchBookQuiz() {
  var meta = _bsGetMeta(BS_STATE.bookId), all = [];
  (BS_STATE.bookData.sections || []).forEach(function (sec) {
    Object.keys(sec.stops || {}).forEach(function (sk) {
      var l = sec.stops[sk] && sec.stops[sk].lesson;
      if (l && Array.isArray(l.questions)) l.questions.forEach(function (q) {
        all.push(Object.assign({}, q, { bookId: meta.id, lec: sec.title, subject: meta.subject || meta.title, t: sec.title }));
      });
    });
  });
  if (!all.length || typeof launchQuiz !== 'function') return toast('لا توجد أسئلة معتمدة بعد');
  launchQuiz('أسئلة: ' + meta.title, all.slice(0, 20), meta.subject || meta.title);
}

function bsAllQsToCards() {
  var meta = _bsGetMeta(BS_STATE.bookId), d = getData(); d.cards = d.cards || [];
  var existing = {}; d.cards.forEach(function (c) { existing[_bsNorm(c.q)] = 1; });
  var added = 0;
  (BS_STATE.bookData.sections || []).forEach(function (sec) {
    Object.keys(sec.stops || {}).forEach(function (sk) {
      var qs = (sec.stops[sk] && sec.stops[sk].lesson && sec.stops[sk].lesson.questions) || [];
      qs.forEach(function (q) {
        if (!q || !q.q || existing[_bsNorm(q.q)]) return;
        existing[_bsNorm(q.q)] = 1;
        d.cards.push({ id: uid(), subject: meta.subject || meta.title || 'كتاب', lecId: '', q: q.q, a: (q.o[q.a] || '') + (q.e ? '\n' + q.e : '') + ' (ص ' + (q.pg || sec.startPage) + ')', s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: Date.now() });
        added++;
      });
    });
  });
  if (added && typeof persistData === 'function') persistData();
  toast(added ? ('أُضيفت ' + added + ' بطاقة إلى FSRS ✓') : 'كل الأسئلة موجودة مسبقاً');
}

function openBookSection(bookId, secId) {
  var idx = ((BS_STATE.bookData && BS_STATE.bookData.sections) || []).findIndex(function (s) { return s.id === secId; });
  bpOpenLesson(idx >= 0 ? idx : 0, 0);
}
