/* ============================================================================
   الأستاذ الشخصي للكتاب — جامعتي OS v70
   - فهم مبدأ الكتاب ومجاله العلمي أولاً (عربي/شعر بتشكيل وأبيات، رياضيات/فيزياء بمعادلات LaTeX/KaTeX،
     علم الحياة والطب، قانون وشريعة وتاريخ، لغات، أو منهج جامعي عام)
   - شرح متسلسل من الألف إلى الياء (من الصفحة 1 حتى النهاية — بلا قفز عشوائي للمنتصف)
   - وقفات تدريسية قصيرة مريحة بأسلوب الأستاذ والبودكاست الصوتي + تفاعل مباشر («اسأل الأستاذ»)
   - حفظ موضع التوقّف بدقة («أين وصلت؟» + تذكير بآخر ما درسناه + استكمال فوري)
   - قفل صارم ضد الهلوسة (strictVerifyQuestions + checkStopReadability + تمرير نص متسلسل أصلي غير مبعثر)
   - يحافظ على توافق دوال v69 (parseTocFromText, buildHeuristicToc, compressSectionForAI, localSectionDigest)
============================================================================ */
var BS_STATE = {
  bookId: null,
  bookData: null,
  view: 'home',       /* home | orient | desk | toc_edit */
  homeTab: 'journey', /* journey | kit | settings */
  lessonIdx: 0,
  stopIdx: 0,
  showRaw: false,
  speakingStop: false,
  searchQ: '',
  budget: 'eco'
};

var BS_BUDGETS = {
  eco: { id: 'eco', label: 'اقتصادي', chars: 2600, maxOut: 1950, qCount: 2, desc: 'وقفة مريحة ≈ 850 توكن إدخال (متسلسلة تماماً)' },
  bal: { id: 'bal', label: 'متوازن', chars: 4200, maxOut: 2450, qCount: 3, desc: 'وقفة أوسع ≈ 1,350 توكن إدخال' },
  full: { id: 'full', label: 'شامل', chars: 6400, maxOut: 3100, qCount: 4, desc: 'وقفة كاملة ≈ 2,000 توكن إدخال' }
};

var BP_DOMAINS = {
  arabic_lit: {
    id: 'arabic_lit',
    label: 'اللغة العربية والأدب والشعر',
    short: 'أدب ولغة عربية',
    rules: 'حافظ على التشكيل العربي الأصلي كاملاً ولا تحذف أي حركة. انقل الأبيات الشعرية كما وردت في سطر مستقل بصيغة «الشطر الأول *** الشطر الثاني». استخدم مصطلحات النحو والبلاغة والعروض والأدب بدقة (إعراب، بحر، قافية، استعارة، تشبيه، كناية، دلالة).',
    tone: 'أستاذ أدب ولغة عربية بليغ وقريب من الطالب، يتذوّق المعاني ويشرح المفردات والصور البلاغية والإعراب ببساطة.',
    hint: 'يُحافظ على التشكيل وتنسيق الأبيات الشعرية'
  },
  stem_math: {
    id: 'stem_math',
    label: 'الرياضيات والفيزياء والهندسة',
    short: 'رياضيات وعلوم دقيقة',
    rules: 'انقل جميع المعادلات والقوانين والرموز الرياضية سليمة تماماً بصيغة LaTeX ($...$ للمضمنة و$$...$$ للمستقلة). لا تُفسِد أي إشارة أو أس أو كسر أو جذر. اشرح كل خطوة اشتقاق أو حل بالترتيب المنطقي مع ذكر معنى كل رمز ووحدة قياس.',
    tone: 'أستاذ رياضيات وفيزياء صبور يشرح المبدأ الفيزيائي/الرياضي خلف كل قانون ثم يبني الخطوات بوضوح.',
    hint: 'يعرض المعادلات سليمة عبر KaTeX'
  },
  life_sci: {
    id: 'life_sci',
    label: 'علم الحياة والطب والصيدلة',
    short: 'أحياء وطب',
    rules: 'استخدم مصطلحات علم الحياة/الطب الدقيقة الواردة في النص. اشرح الآليات السببية، التراكيب والوظائف، الاستثناءات السريرية، والقيم/النسب الرقمية كما وردت حرفياً.',
    tone: 'أستاذ علوم حياة وطب يشرح الآلية الحيوية كقصة مترابطة واضحة ثم يثبّت الفروق والاستثناءات الامتحانية.',
    hint: 'يركّز على الآليات والمصطلحات والأرقام الحرجة'
  },
  law_social: {
    id: 'law_social',
    label: 'القانون والشريعة والتاريخ والاقتصاد',
    short: 'قانون وإنسانيات',
    rules: 'احفظ أرقام المواد القانونية، الشروط، الأركان، الاستثناءات، التواريخ، والآراء الفقهية/الفكرية كما وردت بالضبط. وضّح العلاقة بين الأصل والاستثناء والسبب والنتيجة.',
    tone: 'أستاذ أكاديمي متمكّن يرتّب الأفكار في أركان وشروط وحالات عملية سهلة التذكّر.',
    hint: 'يثبّت المواد والشروط والاستثناءات والتواريخ'
  },
  language: {
    id: 'language',
    label: 'اللغات الأجنبية والترجمة',
    short: 'لغات وترجمة',
    rules: 'اشرح القواعد والملاحظات بالعربية السهلة، وأبقِ الأمثلة والمفردات الأجنبية سليمة تماماً بحروفها الأصلية دون تحريف مع ترجمة دقيقة وسياق استخدام.',
    tone: 'أستاذ لغات ودود يوضّح القاعدة مع أمثلة حيّة وينبّه على الأخطاء الشائعة.',
    hint: 'يحفظ الأمثلة الأجنبية مع شرحها بالعربية'
  },
  general: {
    id: 'general',
    label: 'منهج جامعي عام',
    short: 'منهج أكاديمي',
    rules: 'التزم حرفياً بمصطلحات الكتاب نفسه ولا تفرض مصطلحات من تخصّص آخر. إذا ظهرت معادلات فانقلها بصيغة LaTeX سليمة، وإذا ظهرت أبيات شعرية فحافظ على تشكيلها وفصل شطريها.',
    tone: 'أستاذ جامعي واضح وصبور يدرّس الطالب الكتاب من الألف إلى الياء بأسلوب شيّق ومتدرّج.',
    hint: 'يتكيّف تلقائياً مع مصطلحات الكتاب'
  }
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

function _bsTokens(s) {
  return _bsNorm(s).split(' ').filter(function (w) {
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
   1) كاشف هوية الكتاب ومجاله العلمي (صفر توكن)
============================================================================ */
function detectBookDomain(pages, title, subject) {
  var sample = [title || '', subject || ''].concat(
    (Array.isArray(pages) ? pages : []).slice(0, 18).map(function (p) { return String((p && p.text) || '').slice(0, 1200); })
  ).join('\n');
  var n = _bsNorm(sample);
  var raw = sample;

  var rules = {
    arabic_lit: [
      { re: /(الشعر|قصيد|ديوان|الادب|البلاغ|النحو|الصرف|العروض|القافي|بحر\s+ال|استعار|تشبيه|كنايه|اعراب|مبتدا|فاعل|مفعول|الشطر|شاعر|الجاهلي|العباسي|الاندلسي|المتنبي|امرؤ\s+القيس|فصيح|لغه\s+عربي)/g, w: 3 },
      { re: /[\u064E\u064F\u0650\u0651\u0652]/g, w: 0.15 }
    ],
    stem_math: [
      { re: /(معادل|تكامل|تفاضل|مشتق|مصفوف|متجه|برهان|نظريه|داله|خوارزمي|رياضيات|فيزياء|هندس|كيمياء|جبر|احتمالات|احصاء|ميكانيك|كهرباء|برمجه|كهربائي|طاقه\s+حركي|تسارع|مقاومه)/g, w: 3 },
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
      { re: /\b(grammar|vocabulary|tense|verb|adjective|pronunciation|dialogue|listening|reading|writing|chapter\s+exercise|lesson)\b/gi, w: 2.5 },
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
   2) فهرسة وتقسيم الكتاب بالترتيب الصارم (من الألف إلى الياء)
============================================================================ */
function _bsNewSection(title, startPage, endPage, level, idx) {
  return {
    id: 'sec_' + (idx != null ? idx + '_' : '') + Math.random().toString(36).slice(2, 7),
    title: String(title || 'درس بدون عنوان').replace(/\s+/g, ' ').trim().slice(0, 120),
    startPage: Math.max(1, parseInt(startPage, 10) || 1),
    endPage: Math.max(1, parseInt(endPage, 10) || parseInt(startPage, 10) || 1),
    level: level || 1,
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
    var sp = Math.max(1, Math.min(maxP, parseInt(it.startPage, 10) || 1));
    var t = String(it.title || '').replace(/\s+/g, ' ').trim();
    return { title: t, startPage: sp, level: it.level || 1, status: it.status, tasks: it.tasks, study: it.study, stops: it.stops, review: it.review, id: it.id };
  }).filter(function (it) {
    if (!it.title || it.title.length < 2) return false;
    var k = it.startPage + '|' + _bsNorm(it.title).slice(0, 30);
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
    var sec = _bsNewSection(cur.title, cur.startPage, Math.min(maxP, ep), cur.level, idx);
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
    if (tocHeaderRe.test(tNorm.slice(0, 140))) { tocStart = i; break; }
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
      if (m) { title = m[1]; pNum = parseInt(m[2], 10); }
      else {
        var m2 = lineStartNumRe.exec(ln);
        if (m2 && /[\u0600-\u06FF]/.test(m2[2])) { pNum = parseInt(m2[1], 10); title = m2[2]; }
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

  var deltas = [];
  entries.slice(0, 10).forEach(function (en) {
    var keyToks = _bsTokens(en.title).filter(function (w) { return w.length >= 3; }).slice(0, 3);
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
    return { title: en.title, startPage: sp, level: /^(الفصل|الباب|الوحدة|الدرس|chapter|part|unit)/i.test(en.title) ? 1 : 2 };
  });
  if (mapped.length > 45) {
    var majors = mapped.filter(function (m) { return m.level === 1; });
    if (majors.length >= 3) mapped = majors;
  }
  return _bsFinalizeSections(mapped, total);
}

/* الطبقة 3: كاشف عناوين الفصول والوحدات أو تقسيم متوازن من البداية للنهاية (آمن للغة العربية) */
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

  var chunkSize = total <= 10 ? total : (total <= 60 ? 8 : Math.max(12, Math.ceil(total / 20)));
  var chunks = [];
  for (var sp = 1; sp <= total; sp += chunkSize) {
    var ep = Math.min(total, sp + chunkSize - 1);
    var firstPage = pList[sp - 1];
    var hint = '';
    if (firstPage && firstPage.text) {
      var firstLn = String(firstPage.text).split(/\r?\n/).map(_bsCleanLine).find(function (z) { return z.length >= 8 && z.length <= 50; });
      if (firstLn) hint = ' — ' + firstLn;
    }
    chunks.push({ title: 'الدرس ' + (chunks.length + 1) + ' (ص ' + sp + '–' + ep + ')' + hint, startPage: sp, level: 1 });
  }
  return _bsFinalizeSections(chunks, total);
}

/* ============================================================================
   3) تقطيع الدرس إلى «وقفات تدريسية» متسلسلة تحفظ السياق والمعادلات والتشكيل
============================================================================ */
function buildLessonStops(pagesSlice, maxChars) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var cap = Math.max(1200, parseInt(maxChars, 10) || 2600);
  if (!pList.length) return [];

  var stops = [];
  var curPages = [];
  var curText = [];
  var curLen = 0;

  function flush() {
    if (!curPages.length) return;
    var sp = curPages[0];
    var ep = curPages[curPages.length - 1];
    stops.push({
      idx: stops.length,
      startPage: sp,
      endPage: ep,
      text: curText.join('\n\n').trim(),
      pages: curPages.slice()
    });
    curPages = [];
    curText = [];
    curLen = 0;
  }

  for (var i = 0; i < pList.length; i++) {
    var pg = pList[i];
    var pgNum = pg.n || (i + 1);
    /* نحافظ على التشكيل والأبيات والمعادلات بدون إتلاف — فقط نزيل CamScanner */
    var cleanPg = String(pg.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim();
    var markerBlock = '[صفحة ' + pgNum + ']\n' + (cleanPg || '(صفحة بدون نص رقمي)');

    /* إذا كانت الصفحة الواحدة أكبر من السقف، نقسّمها عند حدود الفقرات دون كسر بيت أو معادلة */
    if (markerBlock.length > cap && cleanPg.length > 0) {
      flush();
      var paras = cleanPg.split(/\n{2,}|\n(?=[A-Z\u0600-\u06FF])/).filter(Boolean);
      var buf = '', partIdx = 0;
      for (var k = 0; k < paras.length; k++) {
        var piece = paras[k].trim();
        if (!piece) continue;
        if (buf && (buf.length + piece.length + 2) > cap) {
          stops.push({
            idx: stops.length,
            startPage: pgNum,
            endPage: pgNum,
            text: '[صفحة ' + pgNum + (partIdx ? ' · تابع' : '') + ']\n' + buf,
            pages: [pgNum]
          });
          buf = piece;
          partIdx++;
        } else {
          buf = buf ? (buf + '\n\n' + piece) : piece;
        }
      }
      if (buf) {
        stops.push({
          idx: stops.length,
          startPage: pgNum,
          endPage: pgNum,
          text: '[صفحة ' + pgNum + (partIdx ? ' · تابع' : '') + ']\n' + buf,
          pages: [pgNum]
        });
      }
      continue;
    }

    if (curLen > 0 && curLen + markerBlock.length > cap) flush();
    curPages.push(pgNum);
    curText.push(markerBlock);
    curLen += markerBlock.length;
  }
  flush();
  return stops;
}

/* فحص جودة النص قبل استدعاء الذكاء: يمنع الهلوسة على الصفحات المصوّرة أو الفارغة */
function checkStopReadability(textOrPages) {
  var txt = Array.isArray(textOrPages)
    ? textOrPages.map(function (p) { return String((p && p.text) || ''); }).join('\n')
    : String(textOrPages || '');
  var clean = txt.replace(/\[صفحة[^\]]*\]|\(صفحة بدون نص رقمي\)|الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').replace(/\s+/g, ' ').trim();
  if (clean.length < 70) {
    return { ok: false, chars: clean.length, reason: 'هذه الصفحات مصوّرة أو نصها قصير جداً — لا يمكن للأستاذ أن يؤلّف شرحاً أو أسئلة من نص ناقص.' };
  }
  var bad = (clean.match(/[\uFFFD\uE000-\uF8FF]/g) || []).length;
  if (bad / clean.length > 0.03) {
    return { ok: false, chars: clean.length, reason: 'ترميز النص في هذه الصفحات تالف (رموز غير مقروءة) — افتحها كـ PDF أصلي لتجنّب أي هلوسة.' };
  }
  var words = clean.split(' ').filter(function (w) { return w.length >= 2; });
  if (words.length < 12) {
    return { ok: false, chars: clean.length, reason: 'النص المستخرج غير كافٍ لشرح دقيق دون تخمين.' };
  }
  return { ok: true, chars: clean.length, words: words.length, reason: '' };
}

/* ============================================================================
   4) قفل صارم ضد الهلوسة للأسئلة (Strict Anti-Hallucination Verifier)
============================================================================ */
var _BP_NEGS = { 'لا': 1, 'لم': 1, 'لن': 1, 'ليس': 1, 'ليست': 1, 'غير': 1, 'دون': 1, 'بلا': 1, 'ما': 1, 'عدم': 1, 'not': 1, 'no': 1, 'never': 1, 'without': 1 };
var _BP_STOP = { 'في': 1, 'من': 1, 'على': 1, 'الى': 1, 'عن': 1, 'مع': 1, 'هو': 1, 'هي': 1, 'ان': 1, 'التي': 1, 'الذي': 1, 'هذا': 1, 'هذه': 1, 'ذلك': 1, 'تلك': 1, 'بين': 1, 'كل': 1, 'او': 1, 'ثم': 1, 'قد': 1, 'عند': 1, 'حول': 1 };

function _bpAllWords(s) { return _bsNorm(s).split(' ').filter(Boolean); }
function _bpNegCount(w) { var c = 0; for (var i = 0; i < w.length; i++) if (_BP_NEGS[w[i]]) c++; return c; }
function _bpBigrams(tokens) {
  var out = {};
  for (var i = 0; i < tokens.length - 1; i++) out[tokens[i] + ' ' + tokens[i + 1]] = 1;
  return out;
}

function _bpMatchQuoteInPage(qWords, qNorm, np) {
  if (!qWords.length || !np.words.length) return { ok: false, pct: 0, exact: false, ctx: '' };
  if (qNorm.length >= 12 && (' ' + np.norm + ' ').indexOf(' ' + qNorm + ' ') > -1) {
    return { ok: true, pct: 100, exact: true, ctx: np.norm };
  }
  var minRun = Math.min(4, qWords.length), anchorP = -1, anchorQ = -1;
  for (var qi = 0; qi <= qWords.length - minRun && anchorP < 0; qi++) {
    for (var pi = 0; pi <= np.words.length - minRun; pi++) {
      var okRun = true;
      for (var k = 0; k < minRun; k++) if (np.words[pi + k] !== qWords[qi + k]) { okRun = false; break; }
      if (okRun) { anchorP = pi; anchorQ = qi; break; }
    }
  }
  if (anchorP < 0) return { ok: false, pct: 0, exact: false, ctx: '' };
  var wStart = Math.max(0, anchorP - anchorQ - 2);
  var wEnd = Math.min(np.words.length, wStart + qWords.length + 5);
  var win = np.words.slice(wStart, wEnd), hits = 0, cur = 0;
  for (var i = 0; i < qWords.length; i++) {
    var pos = win.indexOf(qWords[i], cur);
    if (pos > -1) { hits++; cur = pos + 1; }
  }
  var pct = Math.round((hits / qWords.length) * 100);
  if (pct < 72) return { ok: false, pct: pct, exact: false, ctx: '' };
  var exSpan = np.words.slice(Math.max(0, anchorP - anchorQ), Math.min(np.words.length, anchorP - anchorQ + qWords.length + 1));
  if (_bpNegCount(qWords) !== _bpNegCount(exSpan)) return { ok: false, pct: 0, exact: false, negFlip: true, ctx: '' };
  var ctx = np.words.slice(Math.max(0, wStart - 20), Math.min(np.words.length, wEnd + 20)).join(' ');
  return { ok: true, pct: pct, exact: pct === 100, ctx: ctx };
}

function strictVerifyQuestions(rawList, pagesSlice, existingList) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var seen = {};
  (existingList || []).forEach(function (ex) { var sig = _bsTokens(ex && ex.q).slice(0, 8).join(' '); if (sig) seen[sig] = 1; });
  var trivialRe = /^(كل ما سبق|جميع ما سبق|لا شيء مما سبق|أ و ب معاً|أ وب معاً|كلاهما صحيح|جميع الإجابات)/;
  var kept = [], dropped = 0, reasons = [];
  var normPages = pList.map(function (p) {
    var pn = _bsNorm(p.text || '');
    return { n: p.n || 1, norm: pn, words: pn.split(' ').filter(Boolean) };
  }).filter(function (p) { return p.norm.length >= 10; });

  (rawList || []).forEach(function (x) {
    if (!x || !x.q || !Array.isArray(x.o) || x.o.length < 3) { dropped++; reasons.push('صيغة ناقصة'); return; }
    var qTxt = String(x.q).replace(/\s+/g, ' ').trim(), aIdx = parseInt(x.a, 10);
    if (!(aIdx >= 0 && aIdx < x.o.length) || qTxt.length < 16) { dropped++; reasons.push('سؤال قصير أو فهرس خطأ'); return; }
    var sig = _bsTokens(qTxt).slice(0, 8).join(' ');
    if (sig && seen[sig]) { dropped++; reasons.push('مكرر'); return; }
    var cleanOpts = x.o.map(function (z) { return String(z || '').trim(); }), optSeen = {}, badOpt = false;
    for (var k = 0; k < cleanOpts.length; k++) { var nk = _bsNorm(cleanOpts[k]); if (!nk || optSeen[nk]) { badOpt = true; break; } optSeen[nk] = 1; }
    if (badOpt) { dropped++; reasons.push('خيارات مكررة/فارغة'); return; }
    if (trivialRe.test(cleanOpts[aIdx]) || /^أكمل الفراغ/i.test(qTxt)) { dropped++; reasons.push('خيار تافه'); return; }

    var quoteStr = String(x.quote || '').trim(), qNorm = _bsNorm(quoteStr), qWords = _bpAllWords(quoteStr);
    if (qNorm.length < 12 || qWords.length < 3 || !normPages.length) { dropped++; reasons.push('بلا اقتباس مرجعي'); return; }

    var best = { ok: false, pct: 0, exact: false, pg: 0, ctx: '', negFlip: false };
    for (var i = 0; i < normPages.length; i++) {
      var res = _bpMatchQuoteInPage(qWords, qNorm, normPages[i]);
      if (res.negFlip) best.negFlip = true;
      if (res.ok && res.pct > best.pct) { best = { ok: true, pct: res.pct, exact: res.exact, pg: normPages[i].n, ctx: res.ctx }; if (res.exact) break; }
    }
    if (!best.ok) { dropped++; reasons.push(best.negFlip ? 'تحريف نفي بالاقتباس' : 'اقتباس غير مطابق'); return; }

    var ansNums = (_bsDigits(cleanOpts[aIdx]).match(/\d+(?:[.,]\d+)?/g) || []);
    if (ansNums.length && ansNums.some(function (nm) { return best.ctx.indexOf(nm.replace(',', '.')) < 0 && best.ctx.indexOf(nm) < 0; })) {
      dropped++; reasons.push('رقم في الجواب غير موجود بالنص'); return;
    }
    var ansWords = _bpAllWords(cleanOpts[aIdx]).filter(function (w) { return w.length >= 3 && !_BP_STOP[w]; });
    if (ansWords.length >= 2) {
      var ansHits = 0;
      for (var ai = 0; ai < ansWords.length; ai++) {
        var aw = ansWords[ai], awBare = aw.replace(/^ال/, '');
        if (best.ctx.indexOf(aw) > -1 || (awBare.length >= 3 && best.ctx.indexOf(awBare) > -1)) ansHits++;
      }
      if (!ansHits) { dropped++; reasons.push('جواب غير مدعوم بالاقتباس'); return; }
    }

    if (sig) seen[sig] = 1;
    kept.push(Object.assign({}, x, {
      q: qTxt, o: cleanOpts, a: aIdx, e: String(x.e || '').trim(), quote: quoteStr.slice(0, 280),
      pg: best.pg || parseInt(x.pg, 10) || pList[0].n || 1, matchPct: best.pct, verified: true,
      exactQuote: best.exact, kind: String(x.kind || 'توقع امتحاني').trim(), bloom: String(x.bloom || '').trim(),
      imp: Math.min(3, Math.max(1, parseInt(x.imp, 10) || 3))
    }));
  });
  return { questions: kept, dropped: dropped, reasons: reasons };
}

/* ============================================================================
   5) مصيّر النصوص الأكاديمية (تشكيل + أبيات شعرية + معادلات LaTeX/KaTeX + [ص X])
============================================================================ */
function formatProfessorRichText(rawText, domainId, bookId) {
  var src = String(rawText || '').trim();
  if (!src) return '';
  var blockMaths = [];
  src = src.replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])/g, function (m) {
    if (m.indexOf('\n') < 0) return m;
    blockMaths.push(m.trim());
    return '\n@@BMATH' + (blockMaths.length - 1) + '@@\n';
  });
  var lines = src.split(/\r?\n/), html = [], inList = false;

  function closeList() { if (inList) { html.push('</ul>'); inList = false; } }
  function inlineFmt(s) {
    var maths = [];
    var safe = esc(s).replace(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{1,280}(?<!\s)\$)/g, function (m) {
      maths.push(m); return '@@MATH' + (maths.length - 1) + '@@';
    });
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    safe = safe.replace(/\[(?:ص|صفحة)\s*(\d+)\]/g, function (_, pg) {
      return bookId
        ? '<button type="button" class="bp-pg-chip" onclick="openBookPdfAt(\'' + esc(bookId) + '\',' + pg + ')">ص ' + pg + '</button>'
        : '<span class="bp-pg-chip">ص ' + pg + '</span>';
    });
    safe = safe.replace(/@@MATH(\d+)@@/g, function (_, idx) { return maths[parseInt(idx, 10)]; });
    return safe;
  }

  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i].trim();
    if (!ln) { closeList(); continue; }
    var bm = /^@@BMATH(\d+)@@$/.exec(ln);
    if (bm) { closeList(); html.push('<div class="bp-math-box" dir="ltr">' + esc(blockMaths[parseInt(bm[1], 10)]) + '</div>'); continue; }
    var vMatch = !/https?:\/\//i.test(ln) ? /^(.{6,95}?)\s*(?:\*{3}|\/\/|۝)\s*(.{6,95})$/.exec(ln) : null;
    if (vMatch && /[\u0600-\u06FF]/.test(ln)) {
      closeList();
      html.push('<div class="bp-verse"><span class="bp-shatr">' + esc(vMatch[1].trim()) + '</span><span class="bp-sep" aria-hidden="true">✦</span><span class="bp-shatr">' + esc(vMatch[2].trim()) + '</span></div>');
      continue;
    }
    if (/^\$\$[\s\S]+\$\$$/.test(ln) || /^\\\[[\s\S]+\\\]$/.test(ln)) {
      closeList(); html.push('<div class="bp-math-box" dir="ltr">' + esc(ln) + '</div>'); continue;
    }
    if (/^#{1,4}\s+/.test(ln)) {
      closeList(); html.push('<h4 class="bp-h">' + inlineFmt(ln.replace(/^#{1,4}\s+/, '')) + '</h4>'); continue;
    }
    if (/^([-•*●▪]|\d+[.)])\s+/.test(ln)) {
      if (!inList) { html.push('<ul class="bp-ul">'); inList = true; }
      html.push('<li>' + inlineFmt(ln.replace(/^([-•*●▪]|\d+[.)])\s+/, '')) + '</li>'); continue;
    }
    closeList();
    html.push('<p class="bp-p' + (domainId === 'arabic_lit' ? ' lit' : '') + '">' + inlineFmt(ln) + '</p>');
  }
  closeList();
  return html.join('');
}

/* ============================================================================
   6) دوال v69 التوافقية (تبقى متاحة للاختبارات والملخصات الفورية)
============================================================================ */
function compressSectionForAI(pagesSlice, budgetChars) {
  var pList = Array.isArray(pagesSlice) ? pagesSlice : [];
  var budget = Math.max(800, parseInt(budgetChars, 10) || 3600);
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
  var origChars = 0, candidates = [], order = 0;

  pList.forEach(function (p) {
    var rawPage = String(p.text || '');
    origChars += rawPage.length;
    var pgNum = p.n || 1;
    rawPage.split(/\r?\n/).map(_bsCleanLine).filter(function (z) {
      if (!z || z.length < 14) return false;
      var nz = _bsNorm(z);
      return !(pList.length >= 3 && edgeFreq[nz] >= repeatCut);
    }).forEach(function (ln, li) {
      ln.split(/(?<=[.؟!؛])\s+/).forEach(function (pt) {
        var s = pt.trim();
        if (s.length < 18) return;
        if (s.length > 360) s = s.slice(0, 357) + '…';
        var sc = 0;
        if (/(هو|هي|يعرف بأنه|تعرف بأنها|يُعرَّف|تُعرَّف|عبارة عن|يسمى|يُقصد ب|defined as|refers to|means)/i.test(s)) sc += 5;
        if (/(لأن|بسبب|يؤدي إلى|ينتج عن|باستثناء|إلا في حال|شرط|لا يمكن|قانون|قاعدة|مبدأ|الفرق بين|مقارنة|أهمية|وظيفة|آلية)/.test(s)) sc += 4;
        if (/\d+/.test(s) && /(%|٪|مم|سم|متر|ثانية|دقيقة|ساعة|درجة|كغ|ملي|بار|فولت|أمبير|عام|سنة|=|±)/.test(s)) sc += 3;
        if (li === 0) sc += 1;
        candidates.push({ pg: pgNum, text: s, sc: sc, ord: order++ });
      });
    });
  });

  if (!candidates.length) return { text: '', origChars: origChars, compChars: 0, savedPct: 0, estTokensIn: 0, estTokensOrig: estimateTokens('a'.repeat(origChars)) };
  var ranked = candidates.slice().sort(function (a, b) { return b.sc - a.sc || a.ord - b.ord; });
  var seenS = {}, picked = [], used = 0;
  for (var i = 0; i < ranked.length; i++) {
    var c = ranked[i], ns = _bsNorm(c.text).slice(0, 48);
    if (seenS[ns] || (used + c.text.length + 10 > budget && picked.length >= 2) || used + c.text.length + 10 > budget) continue;
    seenS[ns] = 1; picked.push(c); used += c.text.length + 10;
  }
  picked.sort(function (a, b) { return a.ord - b.ord; });
  var outLines = [], lastPg = -1;
  picked.forEach(function (c) {
    if (c.pg !== lastPg) { outLines.push('[ص ' + c.pg + ']'); lastPg = c.pg; }
    outLines.push(c.text);
  });
  var outText = outLines.join('\n').slice(0, budget);
  return {
    text: outText, origChars: origChars, compChars: outText.length,
    savedPct: origChars > 0 ? Math.max(0, Math.round((1 - outText.length / origChars) * 100)) : 0,
    estTokensIn: estimateTokens(outText), estTokensOrig: Math.ceil(origChars / 3.6)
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
      if (s.length < 28 || s.length > 260) return;
      var ns = _bsNorm(s).slice(0, 48);
      if (seen[ns]) return;
      seen[ns] = 1;
      var dm = /^([\u0600-\u06FFa-zA-Z0-9\s]{3,42}?)\s+(هو|هي|يعرف بأنه|تعرف بأنها|يُعرَّف بأنه|تُعرَّف بأنها|عبارة عن|يُقصد به|يسمى)\s+(.{14,180})$/.exec(s);
      if (dm && terms.length < 8 && dm[1].split(' ').length <= 5) terms.push({ term: dm[1].trim(), def: dm[3].trim(), pg: p.n || 1 });
      if (numbers.length < 6 && /\d+/.test(s) && /(%|٪|مم|سم|متر|ثانية|دقيقة|ساعة|درجة|غرام|كغ|ملي|بار|فولت|أمبير|عام|سنة|=)/.test(s)) numbers.push({ pt: s, pg: p.n || 1 });
      var sc = (dm ? 5 : 0) + (/(لأن|بسبب|يؤدي إلى|ينتج عن|باستثناء|إلا|شرط|قانون|قاعدة|مبدأ|أهمية|وظيفة|الفرق بين|آلية)/.test(s) ? 3 : 0) + (/\d+/.test(s) ? 2 : 0);
      scored.push({ pt: s, pg: p.n || 1, sc: sc });
    });
  });
  scored.sort(function (a, b) { return b.sc - a.sc; });
  return {
    wordCount: wordCount, pageCount: pList.length,
    core: scored.slice(0, 2).map(function (x) { return x.pt; }).join(' — '),
    must: scored.slice(0, 5).map(function (x) { return { pt: x.pt, pg: x.pg }; }),
    important: scored.slice(5, 10).map(function (x) { return { pt: x.pt, pg: x.pg }; }),
    terms: terms, numbers: numbers
  };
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

/* ============================================================================
   7) صياغة برومبتات الأستاذ الشخصي (مدخل الكتاب / وقفة تدريسية / تفاعل مباشر)
============================================================================ */
function bpBuildOrientationPrompt(bookTitle, domainId) {
  var dm = getDomainInfo(domainId);
  return 'أنت ' + dm.tone + '\n' +
    'تستعد الآن لتعليم الطالب كتاب «' + bookTitle + '» من الألف إلى الياء.\n' +
    'قواعد التخصّص الصارمة:\n- ' + dm.rules + '\n' +
    '- لا تخترع فصولاً أو حقائق غير موجودة في الفهرس والتمهيد المعطى.\n' +
    'أرجع JSON واحداً فقط بدون أي كلام خارجه:\n' +
    '{"principle":"مبدأ الكتاب وفكرته العامة بأسلوب دافئ وواضح في 3 جمل","howToStudy":"كيف ندرسه خطوة بخطوة من الصفحة 1 للنهاية (جملتان)","keyTerms":[{"term":"","meaning":"شرح قصير بمصطلح هذا التخصّص نفسه"}],"firstGreeting":"جملة ترحيبية قصيرة من الأستاذ للطالب قبل بدء الدرس الأول"}';
}

function bpBuildStopPrompt(bookTitle, secTitle, stopRange, stopIdx, totalStops, domainId, prevRecap, qCount) {
  var dm = getDomainInfo(domainId);
  return 'أنت ' + dm.tone + '\n' +
    'تشرح الآن للطالب بصوت أستاذ جالس بجانبه (بأسلوب بودكاست جامعي متدرّج ومريح، لا نقاط جافة ولا قفز عن الفكرة) من كتاب «' + bookTitle + '» — درس «' + secTitle + '» — وقفة ' + (stopIdx + 1) + ' من ' + totalStops + ' (' + stopRange + ').\n' +
    (prevRecap ? 'آخر ما شرحناه للطالب في الوقفة السابقة (لتربط كلامك به بسلاسة): ' + prevRecap + '\n' : 'هذه بداية الدرس: ابدأ بتمهيد دافئ قصير قبل الشرح.\n') +
    'قواعد صارمة لا يُسمح بكسرها:\n' +
    '1) ' + dm.rules + '\n' +
    '2) اشرح النص بالترتيب من أول سطر إلى آخر سطر داخل <<<النص>>> فقط — يُمنع منعاً باتاً اختلاق أي معلومة أو سؤال أو رقم أو بيت شعر غير موجود في <<<النص>>>.\n' +
    '3) إذا وُجدت معادلات فانقلها سليمة بـ $...$ أو $$...$$. إذا وُجدت أبيات شعرية فانقلها بتشكيلها الكامل في سطر مستقل بصيغة «الشطر الأول *** الشطر الثاني».\n' +
    '4) في "explanation" اكتب شرحاً وافياً متسلسلاً يُقرأ كمحاضرة صوتية (استخدم فقرات وعناوين ### وقوائم - وتوثيق [ص X]).\n' +
    '5) في "questions" ضع ' + (qCount || 2) + ' أسئلة حقيقية بمستوى أسئلة الدورات، مستندة حصراً على <<<النص>>>؛ يجب نسخ اقتباس حرفي قصير (10–25 كلمة) داخل "quote" كما ورد بالضبط في <<<النص>>> مع رقم الصفحة "pg". يُمنع "كل ما سبق" أو الأسئلة التافهة.\n' +
    '6) في "exercises" استخلص التمارين أو الوظائف الفعلية من الصفحات (أو اقترح تمريناً تطبيقياً مرتبطاً مباشرة بها).\n' +
    'أرجع JSON واحداً فقط:\n' +
    '{"hook":"جملة ربط وتمهيد قصيرة","explanation":"شرح الأستاذ الوافي المتسلسل مع [ص X]","must":[{"pt":"","pg":1}],"important":[{"pt":"","pg":1}],"exercises":[{"t":"","kind":"تمرين|وظيفة|تطبيق"}],"questions":[{"q":"","o":["","","",""],"a":0,"e":"","quote":"اقتباس حرفي من النص","pg":1,"kind":"توقع دورات","bloom":"فهم|تحليل|تطبيق|إعراب|برهان"}],"recap":"جملة واحدة تلخّص أين وصلنا لنبدأ بها الوقفة القادمة"}';
}

function bpBuildAskPrompt(bookTitle, secTitle, stopRange, domainId) {
  var dm = getDomainInfo(domainId);
  return 'أنت ' + dm.tone + ' تُجيب الطالب مباشرة عمّا استشكله في «' + secTitle + '» (' + stopRange + ') من كتاب «' + bookTitle + '».\n' +
    dm.rules + '\n' +
    'أجب بصراحة ووضوح اعتماداً على <<<النص>>> فقط مع ذكر [ص X]. إن لم يكن جواب سؤال الطالب داخل هذه الصفحات، قل ذلك بوضوح ولا تخترع أو تهلوس.';
}

/* ============================================================================
   8) استيراد الكتاب PDF كاملاً وحفظه + ترقية الكتب القديمة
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

  var pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  var N = pdf.numPages, pages = [], thumb = null, garbledCount = 0;

  try {
    var p1 = await pdf.getPage(1);
    var vp1 = p1.getViewport({ scale: 1 });
    var vp = p1.getViewport({ scale: Math.min(0.65, 220 / Math.max(200, vp1.width)) });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    var c2 = cv.getContext('2d');
    c2.fillStyle = '#ffffff'; c2.fillRect(0, 0, cv.width, cv.height);
    await p1.render({ canvasContext: c2, viewport: vp }).promise;
    thumb = cv.toDataURL('image/jpeg', 0.6);
  } catch (e) {}

  for (var i = 1; i <= N; i++) {
    if (onProgress && (i === 1 || i % 10 === 0 || i === N)) {
      onProgress(15 + Math.round((i / N) * 68), 'استخراج نص الصفحة ' + i + ' من ' + N);
    }
    var txt = '', ocrNeeded = false;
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

  if (onProgress) onProgress(88, 'ترتيب دروس الكتاب حسب الفهرس…');
  var sections = [], tocSource = 'heuristic';
  try {
    var outline = await pdf.getOutline();
    if (Array.isArray(outline) && outline.length) {
      var rawOut = [];
      async function walkOutline(items, level) {
        for (var k = 0; k < items.length; k++) {
          var item = items[k];
          if (!item || !item.title) continue;
          var dest = item.dest, pageIdx = -1;
          try {
            if (typeof dest === 'string') dest = await pdf.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) pageIdx = await pdf.getPageIndex(dest[0]);
          } catch (e) {}
          if (pageIdx >= 0 && pageIdx < N) rawOut.push({ title: item.title, startPage: pageIdx + 1, level: level });
          if (level < 2 && Array.isArray(item.items) && item.items.length && rawOut.length < 60) {
            await walkOutline(item.items, level + 1);
          }
        }
      }
      await walkOutline(outline, 1);
      if (rawOut.length >= 2) { sections = _bsFinalizeSections(rawOut, N); tocSource = 'outline'; }
    }
  } catch (e) {}
  try { pdf.destroy(); } catch (e) {}

  if (sections.length < 2) {
    var printed = parseTocFromText(pages);
    if (printed.length >= 2) { sections = printed; tocSource = 'toc_page'; }
  }
  if (sections.length < 2) { sections = buildHeuristicToc(pages); tocSource = 'heuristic'; }

  var title = String(meta.title || bookFileName.replace(/\.pdf$/i, '')).trim() || 'كتاب جديد';
  var domain = detectBookDomain(pages, title, meta.subject || '');

  if (onProgress) onProgress(95, 'تجهيز الأستاذ الشخصي للكتاب…');
  var bookData = {
    id: id,
    version: 'v70',
    domain: domain,
    orientation: null,
    progress: { lessonIdx: 0, stopIdx: 0, page: sections[0] ? sections[0].startPage : 1, recap: '', updatedAt: 0 },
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

  var rec = {
    id: id, title: title, author: String(meta.author || '').trim(), subject: String(meta.subject || '').trim(),
    type: 'كتاب', note: String(meta.note || '').trim(), fname: bookFileName,
    pdfId: pdfId, bookDataKey: bookDataKey, numPages: N,
    sectionCount: sections.length, doneSections: 0, aiSections: 0,
    domain: domain, curPage: bookData.progress.page, tocSource: tocSource, fav: 0, ts: Date.now()
  };
  var list = rfsList(); list.unshift(rec); rfsSaveList(list);
  if (onProgress) onProgress(100, 'الكتاب جاهز للدراسة مع الأستاذ');
  return rec;
}

async function upgradeLegacyRefToBook(refId) {
  var r = rfsList().find(function (x) { return x.id === refId; });
  if (!r || !r.fk) return toast('لا يوجد ملف PDF مرفق للترقية');
  var blob = await IDB.get(r.fk, 'files');
  if (!blob) return toast('تعذّر العثور على ملف PDF');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File) ? blob : new Blob([blob], { type: 'application/pdf' });
  ldShow('تهيئة الكتاب مع الأستاذ');
  try {
    var rec = await importFullBook(fileObj, { title: r.title, author: r.author, subject: r.subject, note: r.note, fname: r.fname || (r.title + '.pdf') }, function (pct, msg) { ldSet(pct, msg); });
    await IDB.del(r.fk, 'files');
    rfsSaveList(rfsList().filter(function (x) { return x.id !== refId; }));
    ldHide();
    toast('تعرّفنا على الكتاب (' + getDomainInfo(rec.domain).short + ') وقسّمناه إلى ' + rec.sectionCount + ' درس ✓');
    openBookStudio(rec.id);
  } catch (e) { ldHide(); toast('تعذّرت الفهرسة: ' + e.message); }
}

/* ============================================================================
   9) التخزين والهجرة الصامتة من كتب v69
============================================================================ */
function _bsGetMeta(bookId) {
  return rfsList().find(function (x) { return x.id === bookId; }) || null;
}

function _bpEnsureV70(data, meta) {
  if (!data) return data;
  if (!data.domain) data.domain = detectBookDomain(data.pages || [], meta && meta.title, meta && meta.subject);
  if (!data.progress || typeof data.progress !== 'object') {
    var firstIdx = 0;
    (data.sections || []).some(function (s, idx) {
      if (s.status !== 'done') { firstIdx = idx; return true; }
      return false;
    });
    var fs = (data.sections || [])[firstIdx];
    data.progress = { lessonIdx: firstIdx, stopIdx: 0, page: fs ? fs.startPage : 1, recap: '', updatedAt: 0 };
  }
  (data.sections || []).forEach(function (s) {
    if (!s.stops || typeof s.stops !== 'object') s.stops = {};
    if (!Array.isArray(s.tasks)) s.tasks = [];
  });
  return data;
}

async function _bsLoadBook(bookId) {
  var meta = _bsGetMeta(bookId);
  if (!meta || !meta.bookDataKey) return null;
  var data = await IDB.get(meta.bookDataKey, 'kv');
  return data ? { meta: meta, data: _bpEnsureV70(data, meta) } : null;
}

async function _bsSaveBookData(bookId, data) {
  var list = rfsList();
  var meta = list.find(function (x) { return x.id === bookId; });
  if (!meta) return;
  data.updatedAt = Date.now();
  await IDB.set(meta.bookDataKey, data, 'kv');
  meta.sectionCount = (data.sections || []).length;
  meta.doneSections = (data.sections || []).filter(function (s) { return s.status === 'done'; }).length;
  meta.aiSections = (data.sections || []).filter(function (s) {
    return (s.study && s.study.src === 'ai') || Object.keys(s.stops || {}).some(function (k) { return s.stops[k] && s.stops[k].lesson; });
  }).length;
  meta.domain = data.domain;
  meta.curPage = (data.progress && data.progress.page) || 1;
  meta.tocSource = data.tocSource || meta.tocSource;
  rfsSaveList(list);
}

function _bsSlicePages(data, sec) {
  var sp = Math.max(1, parseInt(sec.startPage, 10) || 1);
  var ep = Math.max(sp, parseInt(sec.endPage, 10) || sp);
  return (data.pages || []).filter(function (p) { return p.n >= sp && p.n <= ep; });
}

function _bpStopKey(stopIdx, budgetId) {
  return String(stopIdx);
}

function _bpApplyMath() {
  if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    var root = $('ov') || document.body;
    setTimeout(function () { MathRender.renderIn(root); }, 30);
  }
}

function _bpStopSpeech() {
  BS_STATE.speakingStop = false;
  if (typeof stopSpeaking === 'function') stopSpeaking();
}

async function openBookPdfAt(bookId, pageNum) {
  _bpStopSpeech();
  var meta = _bsGetMeta(bookId);
  if (!meta) return toast('الكتاب غير موجود');
  var rec = meta.pdfId ? await IDB.get(meta.pdfId, 'pdfs') : null;
  var blob = (rec && rec.blob) || (meta.fk ? await IDB.get(meta.fk, 'files') : null);
  if (!blob) return toast('ملف PDF الأصلي غير محفوظ على هذا الجهاز');
  var fileObj = (typeof File !== 'undefined' && blob instanceof File) ? blob : new Blob([blob], { type: 'application/pdf' });
  fileObj.name = (rec && rec.name) || meta.fname || (meta.title + '.pdf');
  openStandalonePdfReader(fileObj, parseInt(pageNum, 10) || 1);
}

/* ============================================================================
   10) فتح الكتاب — 3 شاشات واضحة فقط: (الكتاب | مدخل الكتاب | قاعة الدرس)
============================================================================ */
async function openBookStudio(bookId, tab) {
  _bpStopSpeech();
  ldShow('فتح الكتاب');
  var loaded = await _bsLoadBook(bookId);
  ldHide();
  if (!loaded) return toast('بيانات الكتاب غير متوفرة — أعد استيراده');
  BS_STATE.bookId = bookId;
  BS_STATE.bookData = loaded.data;
  BS_STATE.budget = loaded.data.defaultBudget || 'eco';
  BS_STATE.homeTab = (tab === 'tasks' || tab === 'review') ? 'kit' : (tab === 'tokens' ? 'settings' : (tab || 'journey'));
  BS_STATE.view = 'home';
  _bpRender();
}

function _bpRender() {
  if (BS_STATE.view === 'orient') _bpRenderOrientation();
  else if (BS_STATE.view === 'desk') _bpRenderDesk();
  else _bsRenderStudio();
}

function _bpCollectBookKit(data, meta) {
  var must = [], imp = [], tasks = [], qs = [];
  (data.sections || []).forEach(function (sec, lIdx) {
    /* من الوقفات التدريسية الجديدة v70 */
    Object.keys(sec.stops || {}).sort(function (a, b) { return (+a) - (+b); }).forEach(function (sk) {
      var st = sec.stops[sk] && sec.stops[sk].lesson;
      if (!st) return;
      (st.must || []).forEach(function (m) { must.push({ pt: m.pt, pg: m.pg || sec.startPage, sec: sec.title }); });
      (st.important || []).forEach(function (m) { imp.push({ pt: m.pt, pg: m.pg || sec.startPage, sec: sec.title }); });
      (st.questions || []).forEach(function (q) { qs.push(Object.assign({}, q, { bookId: meta.id, lec: sec.title, subject: meta.subject || meta.title, t: sec.title })); });
    });
    /* ومن بيانات v69 السابقة إن وجدت */
    if (sec.study) {
      (sec.study.must || []).forEach(function (m) { must.push({ pt: m.pt, pg: m.pg || sec.startPage, sec: sec.title }); });
      (sec.study.important || []).forEach(function (m) { imp.push({ pt: m.pt, pg: m.pg || sec.startPage, sec: sec.title }); });
      (sec.study.questions || []).forEach(function (q) { qs.push(Object.assign({}, q, { bookId: meta.id, lec: sec.title, subject: meta.subject || meta.title, t: sec.title })); });
    }
    (sec.tasks || []).forEach(function (tk) { tasks.push({ secId: sec.id, lIdx: lIdx, secTitle: sec.title, task: tk }); });
  });
  return { must: must, imp: imp, tasks: tasks, qs: qs };
}

function _bsRenderStudio() {
  BS_STATE.view = 'home';
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  if (!meta || !data) return forceCloseOv();
  var secs = data.sections || [];
  var dm = getDomainInfo(data.domain);
  var prog = data.progress || { lessonIdx: 0, stopIdx: 0, page: 1, recap: '' };
  var curLIdx = Math.max(0, Math.min(secs.length - 1, parseInt(prog.lessonIdx, 10) || 0));
  var curSec = secs[curLIdx];
  var doneN = secs.filter(function (s) { return s.status === 'done'; }).length;
  var pct = secs.length ? Math.round((doneN / secs.length) * 100) : 0;
  var started = prog.updatedAt > 0 || doneN > 0 || !!data.orientation;
  var kit = _bpCollectBookKit(data, meta);
  var openTasksN = kit.tasks.filter(function (x) { return !x.task.done; }).length;

  var body = '';
  if (BS_STATE.homeTab === 'journey') {
    body =
      '<div class="bp-journey-hdr"><b>خريطة الكتاب من البداية إلى النهاية</b><small>' + secs.length + ' درس بالترتيب</small></div>' +
      (secs.map(function (s, idx) {
        var isHere = idx === curLIdx && s.status !== 'done';
        var isDone = s.status === 'done';
        var studiedStops = Object.keys(s.stops || {}).filter(function (k) { return s.stops[k] && s.stops[k].lesson; }).length;
        var stLbl = isDone ? 'مُنجَز ✓' : (isHere ? 'أنت هنا' : (studiedStops ? ('درست ' + studiedStops + ' وقفة') : 'التالي'));
        return '<button type="button" class="bp-step' + (isHere ? ' here' : (isDone ? ' done' : '')) + '" onclick="openBookLesson(' + idx + ',' + (idx === curLIdx ? (prog.stopIdx || 0) : 0) + ')">' +
          '<span class="bp-step-dot">' + (isDone ? '✓' : (idx + 1)) + '</span>' +
          '<span class="grow">' +
            '<b>' + esc(s.title) + '</b>' +
            '<small>ص ' + s.startPage + '–' + s.endPage + ' · ' + stLbl + '</small>' +
          '</span>' +
          '<span class="bk-sec-chev">' + (typeof uiChevronSvg === 'function' ? uiChevronSvg() : '‹') + '</span>' +
        '</button>';
      }).join('') || '<div class="empty">لا توجد دروس — افتح «الفهرس والإعدادات» لإضافة الدروس.</div>');
  } else if (BS_STATE.homeTab === 'kit') {
    body =
      '<div class="card">' +
        '<b>اختبار ومراجعة مما درسناه فقط (0 توكن)</b>' +
        '<small style="display:block;margin:4px 0 10px">كل سؤال هنا موثّق باقتباس حرفي من الصفحات التي شرحها الأستاذ.</small>' +
        '<div class="row">' +
          '<button type="button" class="btn sm" onclick="bsLaunchBookQuiz()" ' + (kit.qs.length ? '' : 'disabled') + '>اختبار الدورات (' + kit.qs.length + ')</button>' +
          '<button type="button" class="btn g sm" onclick="bsAllQsToCards()" ' + (kit.qs.length ? '' : 'disabled') + '>بطاقات FSRS</button>' +
        '</div>' +
      '</div>' +
      (kit.must.length ? '<h3>الأهم للامتحان (' + kit.must.length + ')</h3>' + kit.must.slice(0, 14).map(function (m) {
        return '<div class="bk-tier-must"><small>' + esc(m.sec) + ' · ص ' + m.pg + '</small><div class="bp-rich-mini">' + formatProfessorRichText(m.pt, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      (kit.tasks.length ? '<h3>التمارين والوظائف (' + openTasksN + ' متبقٍ)</h3>' + kit.tasks.map(function (x) {
        var tk = x.task;
        return '<div class="bk-task-row' + (tk.done ? ' done' : '') + '">' +
          '<input type="checkbox" ' + (tk.done ? 'checked' : '') + ' onchange="bsToggleTask(\'' + esc(x.secId) + '\',\'' + esc(tk.id) + '\')">' +
          '<div class="grow"><b>' + esc(tk.t) + '</b><small>' + esc(x.secTitle) + (tk.kind ? ' · ' + esc(tk.kind) : '') + '</small></div>' +
          '<button type="button" class="pill" style="font-size:10.5px;padding:4px 8px" onclick="bsSendTaskToHw(\'' + esc(x.secId) + '\',\'' + esc(tk.id) + '\')">للواجبات</button>' +
        '</div>';
      }).join('') : '') +
      (!kit.must.length && !kit.tasks.length && !kit.qs.length ? '<div class="box"><small>ابدأ أول درس مع الأستاذ وسيُجمع هنا تلقائياً كل ما هو «مهم» و«الأهم» والتمارين والأسئلة الموثّقة.</small></div>' : '');
  } else {
    var used = data.tokenUsed || 0, saved = data.tokenSaved || 0;
    var savePct = (used + saved) ? Math.round((saved / (used + saved)) * 100) : 0;
    var qN = _bsNorm(BS_STATE.searchQ);
    var hits = qN.length >= 2 ? (data.pages || []).filter(function (p) { return _bsNorm(p.text).indexOf(qN) > -1; }).slice(0, 8) : [];

    body =
      '<div class="card"><b>البحث داخل نص الكتاب كاملاً</b>' +
        '<input class="in" style="margin-top:8px" placeholder="ابحث عن مصطلح، بيت شعر، أو قانون…" value="' + esc(BS_STATE.searchQ) + '" oninput="BS_STATE.searchQ=this.value;_bsRenderStudio()">' +
        (hits.map(function (p) {
          var snip = String(p.text || '').replace(/\s+/g, ' ').slice(0, 120);
          return '<div class="bp-hit" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + p.n + ')"><b>صفحة ' + p.n + '</b><small>' + esc(snip) + '…</small></div>';
        }).join('')) +
      '</div>' +
      '<div class="card"><b>تخصّص الكتاب وأسلوب الأستاذ</b>' +
        '<small style="display:block;margin:3px 0 8px">' + esc(dm.hint) + '</small>' +
        '<div class="modes" style="flex-wrap:wrap;overflow:visible">' + Object.keys(BP_DOMAINS).map(function (dk) {
          var d = BP_DOMAINS[dk];
          return '<button type="button" class="pill ' + (data.domain === dk ? 'on' : '') + '" onclick="bpSetDomain(\'' + dk + '\')">' + esc(d.short) + '</button>';
        }).join('') + '</div>' +
      '</div>' +
      '<div class="card"><b>إدارة الفهرس وحجم الوقفة</b>' +
        '<div class="seg" style="margin:8px 0">' + ['eco', 'bal', 'full'].map(function (k) {
          return '<button type="button" class="' + (BS_STATE.budget === k ? 'on' : '') + '" onclick="bsSetDefaultBudget(\'' + k + '\')">' + BS_BUDGETS[k].label + '</button>';
        }).join('') + '</div>' +
        '<small style="display:block;margin-bottom:10px">' + BS_BUDGETS[BS_STATE.budget].desc + '</small>' +
        '<div class="row">' +
          '<button type="button" class="btn g sm" onclick="openTocEditor(\'' + esc(meta.id) + '\')">تعديل الدروس</button>' +
          '<button type="button" class="btn g sm" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',1)">افتح PDF</button>' +
        '</div>' +
      '</div>' +
      '<div class="card"><b>استهلاك التوكنز (شفّاف)</b>' +
        '<div class="stat3" style="margin:8px 0"><div><b>' + used.toLocaleString() + '</b>مُستهلك</div><div><b>' + saved.toLocaleString() + '</b>وفّره الكاش</div><div><b>' + savePct + '%</b>توفير</div></div>' +
        '<div class="bk-tok-bar"><i style="width:' + Math.min(100, savePct) + '%"></i></div>' +
      '</div>';
  }

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bpStopSpeech();forceCloseOv();cRefs()">← المكتبة</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(meta.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + (prog.page || 1) + ')">PDF</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="bp-hero">' +
        '<div class="bp-hero-top">' +
          '<span class="bk-hero-chip">' + esc(dm.short) + '</span>' +
          '<span class="bp-hero-pg">ص ' + (prog.page || 1) + ' من ' + meta.numPages + '</span>' +
        '</div>' +
        '<h2>' + esc(meta.title) + '</h2>' +
        '<div class="bp-where">' +
          (curSec ? ('توقّفنا عند: <b>' + esc(curSec.title) + '</b>' + (prog.stopIdx ? ' · الوقفة ' + (prog.stopIdx + 1) : '')) : 'جاهز للانطلاق من الصفحة 1') +
        '</div>' +
        (prog.recap ? '<div class="bp-recap">آخر ما درسناه: ' + esc(prog.recap) + '</div>' : '') +
        '<div class="bk-prog"><i style="width:' + pct + '%"></i></div>' +
        '<div class="bp-hero-acts">' +
          '<button type="button" class="btn bp-cta" onclick="' + (!started ? 'bpOpenOrientation()' : ('openBookLesson(' + curLIdx + ',' + (prog.stopIdx || 0) + ')')) + '">' +
            _bsIcon('play', 14) + (!started ? 'ابدأ مع الأستاذ من الألف' : 'أكمل الدرس من حيث توقفت') +
          '</button>' +
          '<button type="button" class="bp-ghost-btn" onclick="bpOpenOrientation()">مدخل الكتاب</button>' +
        '</div>' +
      '</div>' +
      (data.garbledCount > 0 ? '<div class="box" style="border-inline-start:3px solid var(--warn)"><small>تنبيه صادق: <b>' + data.garbledCount + '</b> صفحة في هذا الكتاب مصوّرة أو بلا نص رقمي سليم. لن يؤلّف الأستاذ منها، ويمكنك تصفّحها كـ PDF.</small></div>' : '') +
      '<div class="seg">' +
        '<button type="button" class="' + (BS_STATE.homeTab === 'journey' ? 'on' : '') + '" onclick="BS_STATE.homeTab=\'journey\';_bsRenderStudio()">الرحلة</button>' +
        '<button type="button" class="' + (BS_STATE.homeTab === 'kit' ? 'on' : '') + '" onclick="BS_STATE.homeTab=\'kit\';_bsRenderStudio()">ملف المذاكرة</button>' +
        '<button type="button" class="' + (BS_STATE.homeTab === 'settings' ? 'on' : '') + '" onclick="BS_STATE.homeTab=\'settings\';_bsRenderStudio()">الفهرس والبحث</button>' +
      '</div>' +
      body +
    '</div>'
  );
  _bpApplyMath();
}

async function bpSetDomain(dk) {
  if (!BP_DOMAINS[dk] || !BS_STATE.bookData) return;
  BS_STATE.bookData.domain = dk;
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('تم ضبط أسلوب الأستاذ: ' + BP_DOMAINS[dk].short + ' ✓');
  _bsRenderStudio();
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
   11) مدخل الكتاب («أول شيء تفهيم الطالب مبدأ الكتاب»)
============================================================================ */
function bpOpenOrientation() {
  _bpStopSpeech();
  BS_STATE.view = 'orient';
  _bpRenderOrientation();
}

function _bpRenderOrientation() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  if (!meta || !data) return;
  var dm = getDomainInfo(data.domain);
  var ori = data.orientation;
  var secs = data.sections || [];

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bsRenderStudio()">← الكتاب</button>' +
      '<b>مدخل الكتاب وفهم مبدئه</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',1)">ص 1</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="bp-prof-card">' +
        '<div class="bp-prof-head">' +
          '<span class="bp-prof-avatar">' + _bsIcon('refs', 20) + '</span>' +
          '<div class="grow"><b>' + esc(meta.title) + '</b><small>تخصّص الكتاب: ' + esc(dm.label) + '</small></div>' +
        '</div>' +
        '<p class="bp-p" style="margin-top:8px">' + esc(ori ? ori.firstGreeting : 'قبل أن نغوص في التفاصيل، دعنا نفهم أولاً مبدأ هذا الكتاب ومصطلحاته وخريطتنا من الصفحة 1 إلى النهاية.') + '</p>' +
        (!ori ? '<button type="button" class="btn sm" onclick="bpGenerateOrientation()">قدّم لي الكتاب كأستاذ (طلب خفيف)</button>' : '<button type="button" class="btn g sm" onclick="bpGenerateOrientation()">تحديث التقديم</button>') +
      '</div>' +
      (ori ?
        '<div class="card"><b>مبدأ الكتاب وفكرته الأساسية</b><div class="bp-rich" style="margin-top:6px">' + formatProfessorRichText(ori.principle, data.domain, meta.id) + '</div></div>' +
        (ori.howToStudy ? '<div class="card"><b>كيف سندرسه معاً من البداية للنهاية؟</b><div class="bp-rich" style="margin-top:6px">' + formatProfessorRichText(ori.howToStudy, data.domain, meta.id) + '</div></div>' : '') +
        ((ori.keyTerms || []).length ? '<div class="card"><b>مفاتيح ومصطلحات هذا الكتاب</b>' + ori.keyTerms.map(function (t) {
          return '<div class="bp-term-row"><b>' + esc(t.term) + '</b><span>' + esc(t.meaning) + '</span></div>';
        }).join('') + '</div>' : '')
      :
        '<div class="card"><b>خريطة الدروس (' + secs.length + ' درس بالترتيب)</b>' +
          secs.slice(0, 8).map(function (s, i) {
            return '<div class="bp-term-row"><b>' + (i + 1) + '. ' + esc(s.title) + '</b><span>ص ' + s.startPage + '–' + s.endPage + '</span></div>';
          }).join('') +
        '</div>') +
      '<button type="button" class="btn" style="margin-top:8px" onclick="openBookLesson(0,0)">ابدأ الدرس الأول (من الصفحة ' + (secs[0] ? secs[0].startPage : 1) + ') ←</button>' +
    '</div>'
  );
  _bpApplyMath();
}

async function bpGenerateOrientation() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  if (!meta || !data) return;
  var tocLines = (data.sections || []).slice(0, 20).map(function (s, i) { return (i + 1) + '. ' + s.title + ' (ص ' + s.startPage + '–' + s.endPage + ')'; }).join('\n');
  var introPages = (data.pages || []).slice(0, 6).map(function (p) { return '[ص ' + p.n + '] ' + String(p.text || '').slice(0, 600); }).join('\n\n').slice(0, 2800);
  var userContent = 'فهرس الكتاب بالترتيب:\n' + tocLines + '\n\nبداية الكتاب:\n<<<النص>>>\n' + introPages + '\n<<<النص>>>';
  var sys = bpBuildOrientationPrompt(meta.title, data.domain);

  ldShow('الأستاذ يقرأ مدخل الكتاب');
  try {
    var raw = await callGroqMessages([
      { role: 'system', content: sys },
      { role: 'user', content: userContent }
    ], 0.3, 1200, { cache: 1 });
    var parsed = _bsParseStudyJson(raw);
    if (!parsed || !parsed.principle) throw new Error('تعذّر صياغة مدخل الكتاب — أعد المحاولة');
    data.orientation = {
      firstGreeting: String(parsed.firstGreeting || '').trim(),
      principle: String(parsed.principle || '').trim(),
      howToStudy: String(parsed.howToStudy || '').trim(),
      keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms.filter(function (t) { return t && t.term; }).slice(0, 8) : [],
      generatedAt: Date.now()
    };
    var used = estimateTokens(sys) + estimateTokens(userContent) + estimateTokens(raw);
    data.tokenUsed = (data.tokenUsed || 0) + used;
    await _bsSaveBookData(BS_STATE.bookId, data);
    ldHide();
    toast('جهّز لك الأستاذ مدخل الكتاب ✓');
    _bpRenderOrientation();
  } catch (e) { ldHide(); toast(e.message); }
}

/* ============================================================================
   12) قاعة الدرس التفاعلية (شرح الأستاذ المتسلسل + صوت + سؤال مباشر + أسئلة موثّقة)
============================================================================ */
function openBookLesson(lessonIdx, stopIdx) {
  _bpStopSpeech();
  var secs = (BS_STATE.bookData && BS_STATE.bookData.sections) || [];
  if (!secs.length) return;
  BS_STATE.lessonIdx = Math.max(0, Math.min(secs.length - 1, parseInt(lessonIdx, 10) || 0));
  var sec = secs[BS_STATE.lessonIdx];
  var stops = buildLessonStops(_bsSlicePages(BS_STATE.bookData, sec), (BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco).chars);
  BS_STATE.stopIdx = Math.max(0, Math.min(Math.max(0, stops.length - 1), parseInt(stopIdx, 10) || 0));
  BS_STATE.showRaw = false;
  BS_STATE.view = 'desk';
  /* نحفظ موضع الوصول الحالي فوراً */
  BS_STATE.bookData.progress = Object.assign({}, BS_STATE.bookData.progress, {
    lessonIdx: BS_STATE.lessonIdx,
    stopIdx: BS_STATE.stopIdx,
    page: stops[BS_STATE.stopIdx] ? stops[BS_STATE.stopIdx].startPage : sec.startPage,
    updatedAt: Date.now()
  });
  _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  _bpRenderDesk();
}

function _bpRenderDesk() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var data = BS_STATE.bookData;
  var secs = (data && data.sections) || [];
  var sec = secs[BS_STATE.lessonIdx];
  if (!meta || !data || !sec) return _bsRenderStudio();

  var dm = getDomainInfo(data.domain);
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco;
  var slice = _bsSlicePages(data, sec);
  var stops = buildLessonStops(slice, bCfg.chars);
  if (!stops.length) {
    stops = [{ idx: 0, startPage: sec.startPage, endPage: sec.endPage, text: '', pages: [sec.startPage] }];
  }
  var curStop = stops[Math.min(BS_STATE.stopIdx, stops.length - 1)];
  var sKey = _bpStopKey(curStop.idx, bCfg.id);
  var store = (sec.stops && sec.stops[sKey]) || {};
  var les = store.lesson || null;
  var qa = Array.isArray(store.qa) ? store.qa : [];
  var quality = checkStopReadability(curStop.text);
  var rangeStr = curStop.startPage === curStop.endPage ? ('ص ' + curStop.startPage) : ('ص ' + curStop.startPage + '–' + curStop.endPage);
  var isLastStop = curStop.idx >= stops.length - 1;
  var isLastLesson = BS_STATE.lessonIdx >= secs.length - 1;

  var stopDots = stops.map(function (st) {
    var done = sec.stops && sec.stops[_bpStopKey(st.idx)] && sec.stops[_bpStopKey(st.idx)].done;
    var active = st.idx === curStop.idx;
    return '<i class="' + (active ? 'on' : (done ? 'd' : '')) + '" onclick="openBookLesson(' + BS_STATE.lessonIdx + ',' + st.idx + ')"></i>';
  }).join('');

  var contentHtml = '';
  if (!quality.ok) {
    contentHtml =
      '<div class="bp-honest">' +
        '<b>الأستاذ يتوقّف بأمانة (لا هلوسة)</b>' +
        '<p>' + esc(quality.reason) + '</p>' +
        '<button type="button" class="btn sm" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + curStop.startPage + ')">افتح ' + rangeStr + ' في PDF</button>' +
      '</div>';
  } else if (les) {
    contentHtml =
      '<div class="bp-prof-card">' +
        '<div class="bp-prof-head">' +
          '<span class="bp-prof-avatar">' + _bsIcon('assistant', 19) + '</span>' +
          '<div class="grow"><b>الأستاذ يشرح: ' + esc(sec.title) + '</b><small>' + esc(dm.short) + ' · ' + rangeStr + ' · محفوظ (0 توكن)</small></div>' +
        '</div>' +
        (les.hook ? '<div class="bp-hook">' + formatProfessorRichText(les.hook, data.domain, meta.id) + '</div>' : '') +
        '<button type="button" class="bp-audio-btn" onclick="bpToggleListenStop()">' +
          _bsIcon(BS_STATE.speakingStop ? 'stop' : 'headphones', 16) +
          '<span>' + (BS_STATE.speakingStop ? 'إيقاف صوت الأستاذ' : 'استمع لشرح الأستاذ (بودكاست)') + '</span>' +
        '</button>' +
        '<div class="bp-rich">' + formatProfessorRichText(les.explanation, data.domain, meta.id) + '</div>' +
        '<div class="row-wrap" style="margin-top:10px;gap:6px">' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="BS_STATE.showRaw=!BS_STATE.showRaw;_bpRenderDesk()">' + (BS_STATE.showRaw ? 'إخفاء الأصل' : 'النص الأصلي') + '</button>' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="bpExplainStop()">إعادة الشرح</button>' +
          '<button type="button" class="pill" style="font-size:11px;flex:none" onclick="bpExportStopPdf()">تصدير PDF</button>' +
        '</div>' +
        (BS_STATE.showRaw ? '<div class="bp-raw">' + formatProfessorRichText(curStop.text, data.domain, meta.id) + '</div>' : '') +
      '</div>' +
      ((les.must || []).length ? '<h3 class="bp-sec-t">الأهم للحفظ والامتحان</h3>' + les.must.map(function (m) {
        return '<div class="bk-tier-must"><small>الأهم · ص ' + (m.pg || curStop.startPage) + '</small><div class="bp-rich-mini">' + formatProfessorRichText(m.pt, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      ((les.important || []).length ? '<h3 class="bp-sec-t">مهم للفهم والربط</h3>' + les.important.map(function (m) {
        return '<div class="bk-tier-imp"><small>مهم · ص ' + (m.pg || curStop.startPage) + '</small><div class="bp-rich-mini">' + formatProfessorRichText(m.pt, data.domain, meta.id) + '</div></div>';
      }).join('') : '') +
      ((les.questions || []).length ? '<h3 class="bp-sec-t">أسئلة موثّقة على نمط الدورات</h3>' + les.questions.map(function (q, qi) {
        return '<div class="card bp-q-card">' +
          '<div class="row-wrap" style="align-items:center;margin-bottom:5px">' +
            '<span class="chip ok" style="font-size:10px;padding:2px 7px">' + (q.exactQuote ? 'اقتباس حرفي ✓' : 'موثّق ' + q.matchPct + '%') + '</span>' +
            (q.bloom ? '<span class="chip info" style="font-size:10px;padding:2px 7px">' + esc(q.bloom) + '</span>' : '') +
          '</div>' +
          '<b style="font-size:13.5px;line-height:1.55">' + esc(q.q) + '</b>' +
          '<div class="bp-q-opts">' + (q.o || []).map(function (opt, oi) {
            return '<button type="button" class="bp-opt" onclick="bpRevealOpt(this,' + (oi === q.a ? 1 : 0) + ')">' + esc(opt) + '</button>';
          }).join('') + '</div>' +
          '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--b)">الحل والاقتباس من ص ' + q.pg + '</summary>' +
            '<small style="display:block;margin-top:5px;color:var(--ok)"><b>الصحيح:</b> ' + esc((q.o || [])[q.a] || '') + '</small>' +
            (q.e ? '<small style="display:block;margin-top:3px">' + esc(q.e) + '</small>' : '') +
            '<div class="bk-quote">«' + esc(q.quote) + '» <button type="button" class="pill" style="font-size:9.5px;padding:1px 6px" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + q.pg + ')">ص ' + q.pg + '</button></div>' +
          '</details>' +
        '</div>';
      }).join('') : '<div class="box"><small>لم تُمرَّر أسئلة لهذه الوقفة لأن التحقق الصارم استبعد أي سؤال لا يطابق النص حرفياً — حمايتك من الهلوسة أولوية.</small></div>');
  } else {
    contentHtml =
      '<div class="bp-prof-card">' +
        '<div class="bp-prof-head">' +
          '<span class="bp-prof-avatar">' + _bsIcon('assistant', 20) + '</span>' +
          '<div class="grow"><b>الوقفة ' + (curStop.idx + 1) + ' من ' + stops.length + ' (' + rangeStr + ')</b><small>' + esc(dm.short) + ' · ' + esc(dm.hint) + '</small></div>' +
        '</div>' +
        '<p class="bp-p" style="margin:8px 0 12px">سأشرح لك هذه الصفحات بالترتيب كلمةً بفكرة، بأسلوب أستاذ مريح وواضح مع التمارين وأسئلة الدورات الموثّقة حرفياً من النص — بدون أي تأليف أو هلوسة.</p>' +
        '<button type="button" class="btn" onclick="bpExplainStop()">' + _bsIcon('play', 15) + 'اشرح لي هذه الصفحات كأستاذ</button>' +
        '<button type="button" class="btn g sm" style="width:100%;margin-top:8px" onclick="BS_STATE.showRaw=!BS_STATE.showRaw;_bpRenderDesk()">' + (BS_STATE.showRaw ? 'إخفاء نص الكتاب الأصلي' : 'اقرأ نص الصفحات الأصلي (0 توكن)') + '</button>' +
        (BS_STATE.showRaw ? '<div class="bp-raw">' + formatProfessorRichText(curStop.text, data.domain, meta.id) + '</div>' : '') +
      '</div>';
  }

  /* قسم التفاعل المباشر: «اسأل الأستاذ عن هذه الصفحات» */
  var qaHtml =
    '<div class="bp-qa-box">' +
      '<b>اسأل الأستاذ عن ' + rangeStr + '</b>' +
      '<small style="display:block;margin:2px 0 8px">يجيبك الأستاذ من هذه الصفحات فقط دون هلوسة (مثلاً: اشرح لي هذه الفقرة / أعرب البيت / بسّط المعادلة).</small>' +
      qa.map(function (m) {
        return '<div class="bp-qa-q">أنت: ' + esc(m.q) + '</div>' +
          '<div class="bp-qa-a">' + formatProfessorRichText(m.a, data.domain, meta.id) + '</div>';
      }).join('') +
      '<div class="row" style="margin-top:8px">' +
        '<input class="in" id="bp-ask-in" placeholder="اكتب سؤالك للأستاذ…" onkeydown="if(event.key===\'Enter\')bpAskProfessor()">' +
        '<button type="button" class="btn sm" style="flex:none" onclick="bpAskProfessor()">اسأل</button>' +
      '</div>' +
    '</div>';

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bpStopSpeech();_bsRenderStudio()">← الرحلة</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(sec.title) + '</b>' +
      '<button type="button" class="x-btn" onclick="openBookPdfAt(\'' + esc(meta.id) + '\',' + curStop.startPage + ')">' + rangeStr + '</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="bp-stop-bar">' +
        '<small>الوقفة <b>' + (curStop.idx + 1) + '</b> من ' + stops.length + ' · ' + rangeStr + '</small>' +
        '<div class="bp-dots">' + stopDots + '</div>' +
      '</div>' +
      contentHtml +
      (quality.ok ? qaHtml : '') +
      '<div class="bp-nav-foot">' +
        '<button type="button" class="btn g sm" style="flex:none" onclick="bpPrevStop()" ' + (curStop.idx === 0 && BS_STATE.lessonIdx === 0 ? 'disabled' : '') + '>السابقة</button>' +
        '<button type="button" class="btn sm" style="flex:1" onclick="bpNextStop()">' +
          (isLastStop ? (isLastLesson ? 'إتمام الكتاب ✓' : 'فهمت — الدرس التالي ←') : 'فهمت — الوقفة التالية ←') +
        '</button>' +
      '</div>' +
    '</div>'
  );
  _bpApplyMath();
}

function bpRevealOpt(btn, isRight) {
  var wrap = btn.parentNode;
  if (!wrap || wrap.dataset.done === '1') return;
  wrap.dataset.done = '1';
  btn.classList.add(isRight ? 'ok' : 'bad');
  if (!isRight) {
    /* أظهر الحل تلقائياً داخل <details> */
    var det = wrap.parentNode && wrap.parentNode.querySelector('details');
    if (det) det.open = true;
  }
}

function bpToggleListenStop() {
  if (BS_STATE.speakingStop) { _bpStopSpeech(); _bpRenderDesk(); return; }
  var sec = (BS_STATE.bookData.sections || [])[BS_STATE.lessonIdx];
  var st = sec && sec.stops && sec.stops[_bpStopKey(BS_STATE.stopIdx)];
  var les = st && st.lesson;
  if (!les || typeof speakText !== 'function') return toast('اشرح الوقفة أولاً لتستمع للأستاذ');
  var script = ((les.hook ? les.hook + '.\n' : '') + (les.explanation || ''))
    .replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]/g, ' معادلة رياضية ')
    .replace(/\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{1,280}(?<!\s)\$/g, ' ')
    .replace(/\*\*\*/g, '، ').replace(/\[(?:ص|صفحة)\s*\d+\]/g, '').replace(/[#*_`]/g, ' ').replace(/\s+/g, ' ').trim();
  BS_STATE.speakingStop = true;
  _bpRenderDesk();
  speakText(script, function () {
    BS_STATE.speakingStop = false;
    if (BS_STATE.view === 'desk') _bpRenderDesk();
  }, { styleKey: 'professor', voice: 'Charon' });
}

async function _bpRecoverStopViaVision(data, meta, curStop) {
  if (!meta || !meta.pdfId || typeof VisionOcr === 'undefined' || typeof VisionOcr.extractDataUrl !== 'function' || typeof renderPageForOcr !== 'function') return false;
  var rec = await IDB.get(meta.pdfId, 'pdfs');
  if (!rec || !rec.blob) return false;
  var pdfjs = await loadPdfJs();
  var ab = (rec.blob instanceof ArrayBuffer) ? rec.blob : await rec.blob.arrayBuffer();
  var doc = await pdfjs.getDocument({ data: new Uint8Array(ab) }).promise;
  var fixed = 0;
  try {
    var pgs = (curStop.pages || []).slice(0, 4);
    for (var i = 0; i < pgs.length; i++) {
      var pn = pgs[i];
      var pgObj = (data.pages || []).find(function (p) { return p.n === pn; });
      if (!pgObj || checkStopReadability(pgObj.text).ok) continue;
      ldSet(18 + Math.round(((i + 1) / pgs.length) * 35), 'قراءة الصفحة المصوّرة ' + pn + ' بالرؤية…');
      var cnv = await renderPageForOcr(await doc.getPage(pn));
      var dUrl = cnv.toDataURL('image/jpeg', 0.82);
      cnv.width = 0; cnv.height = 0;
      var vt = await VisionOcr.extractDataUrl(dUrl);
      if (vt && vt.length > 25) { pgObj.text = vt; pgObj.src = 'vision'; pgObj.ocrNeeded = false; fixed++; }
    }
  } finally { try { doc.destroy(); } catch (e) {} }
  if (fixed > 0) await _bsSaveBookData(BS_STATE.bookId, data);
  return fixed > 0;
}

async function bpExplainStop() {
  var meta = _bsGetMeta(BS_STATE.bookId), data = BS_STATE.bookData;
  var sec = (data.sections || [])[BS_STATE.lessonIdx];
  if (!meta || !sec) return;
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco;
  var slice = _bsSlicePages(data, sec), stops = buildLessonStops(slice, bCfg.chars);
  var curStop = stops[Math.min(BS_STATE.stopIdx, stops.length - 1)];
  if (!curStop) return;

  var q = checkStopReadability(curStop.text);
  if (!q.ok) {
    ldShow('قراءة الصفحات المصوّرة بالرؤية');
    try {
      var recovered = await _bpRecoverStopViaVision(data, meta, curStop);
      if (recovered) {
        slice = _bsSlicePages(data, sec); stops = buildLessonStops(slice, bCfg.chars);
        curStop = stops[Math.min(BS_STATE.stopIdx, stops.length - 1)];
        q = checkStopReadability(curStop.text);
      }
    } catch (ve) {}
    if (!q.ok) { ldHide(); return toast(q.reason, 4200); }
  }

  var prevStopStore = curStop.idx > 0 ? (sec.stops && sec.stops[_bpStopKey(curStop.idx - 1)]) : null;
  var prevRecap = (prevStopStore && prevStopStore.lesson && prevStopStore.lesson.recap) || (data.progress && data.progress.recap) || '';
  var rangeStr = curStop.startPage === curStop.endPage ? ('ص ' + curStop.startPage) : ('ص ' + curStop.startPage + '–' + curStop.endPage);
  var sys = bpBuildStopPrompt(meta.title, sec.title, rangeStr, curStop.idx, stops.length, data.domain, prevRecap, bCfg.qCount);
  var userMsg = '<<<النص>>>\n' + curStop.text + '\n<<<النص>>>';

  ldShow('الأستاذ يحضّر شرح ' + rangeStr);
  try {
    var raw = await callGroqMessages([{ role: 'system', content: sys }, { role: 'user', content: userMsg }], 0.25, bCfg.maxOut, { cache: 1 });
    ldSet(75, 'تدقيق صارم لمنع الهلوسة…');
    var parsed = _bsParseStudyJson(raw);
    if (!parsed || !parsed.explanation) throw new Error('لم يصل شرح كامل — أعد المحاولة');

    var stopPages = slice.filter(function (p) { return curStop.pages.indexOf(p.n) > -1; });
    var audited = strictVerifyQuestions(parsed.questions || [], stopPages.length ? stopPages : slice, []);

    sec.stops = sec.stops || {};
    var sKey = _bpStopKey(curStop.idx);
    sec.stops[sKey] = sec.stops[sKey] || { qa: [], done: false };
    sec.stops[sKey].lesson = {
      src: 'ai', at: Date.now(), hook: String(parsed.hook || '').trim(),
      explanation: String(parsed.explanation || '').trim(),
      must: (parsed.must || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || curStop.startPage }; }).filter(function (m) { return m.pt; }),
      important: (parsed.important || []).map(function (m) { return { pt: String((m && m.pt) || m || '').trim(), pg: parseInt(m && m.pg, 10) || curStop.startPage }; }).filter(function (m) { return m.pt; }),
      questions: audited.questions, recap: String(parsed.recap || '').trim()
    };

    sec.tasks = sec.tasks || [];
    var seenT = {};
    sec.tasks.forEach(function (t) { seenT[_bsNorm(t.t)] = 1; });
    (parsed.exercises || []).forEach(function (ex) {
      var tx = String((ex && ex.t) || ex || '').trim();
      if (tx && !seenT[_bsNorm(tx)]) { seenT[_bsNorm(tx)] = 1; sec.tasks.push({ id: uid(), t: tx, kind: (ex && ex.kind) || 'تمرين', done: false }); }
    });

    if (sec.status === 'new') sec.status = 'doing';
    data.progress = { lessonIdx: BS_STATE.lessonIdx, stopIdx: curStop.idx, page: curStop.startPage, recap: sec.stops[sKey].lesson.recap || sec.title, updatedAt: Date.now() };
    var used = estimateTokens(sys) + estimateTokens(userMsg) + estimateTokens(raw);
    data.tokenUsed = (data.tokenUsed || 0) + used;
    data.tokenSaved = (data.tokenSaved || 0) + Math.round(used * 1.4);
    await _bsSaveBookData(BS_STATE.bookId, data);

    ldHide();
    toast('جاهز للشرح! حُفظت الوقفة للأبد' + (audited.dropped ? (' · استُبعد ' + audited.dropped + ' سؤال غير مطابق') : ''), 4000);
    _bpRenderDesk();
  } catch (e) { ldHide(); toast(e.message); }
}

async function bpAskProfessor() {
  var inp = $('bp-ask-in'), qTxt = inp ? inp.value.trim() : '';
  if (!qTxt) return;
  var meta = _bsGetMeta(BS_STATE.bookId), data = BS_STATE.bookData;
  var sec = (data.sections || [])[BS_STATE.lessonIdx];
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco;
  var stops = buildLessonStops(_bsSlicePages(data, sec), bCfg.chars);
  var curStop = stops[Math.min(BS_STATE.stopIdx, stops.length - 1)];
  if (!curStop) return;

  var sKey = _bpStopKey(curStop.idx);
  sec.stops = sec.stops || {};
  sec.stops[sKey] = sec.stops[sKey] || { qa: [], done: false };
  var rangeStr = curStop.startPage === curStop.endPage ? ('ص ' + curStop.startPage) : ('ص ' + curStop.startPage + '–' + curStop.endPage);

  var msgs = [{ role: 'system', content: bpBuildAskPrompt(meta.title, sec.title, rangeStr, data.domain) + '\n\n<<<النص المرجعي للوقفة>>>\n' + curStop.text + '\n<<<النص>>>' }];
  (sec.stops[sKey].qa || []).slice(-5).forEach(function (it) {
    if (it && it.q) msgs.push({ role: 'user', content: it.q });
    if (it && it.a) msgs.push({ role: 'assistant', content: it.a });
  });
  msgs.push({ role: 'user', content: qTxt });

  ldShow('الأستاذ يفكّر في سؤالك');
  try {
    var ans = await callGroqMessages(msgs, 0.2, 950, { cache: 0 });
    sec.stops[sKey].qa = (sec.stops[sKey].qa || []).concat([{ q: qTxt, a: String(ans || '').trim(), at: Date.now() }]).slice(-12);
    data.tokenUsed = (data.tokenUsed || 0) + estimateTokens(msgs[0].content + qTxt + ans);
    await _bsSaveBookData(BS_STATE.bookId, data);
    ldHide();
    _bpRenderDesk();
  } catch (e) { ldHide(); toast(e.message); }
}

async function bpNextStop() {
  _bpStopSpeech();
  var data = BS_STATE.bookData;
  var secs = data.sections || [];
  var sec = secs[BS_STATE.lessonIdx];
  if (!sec) return;
  var bCfg = BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco;
  var stops = buildLessonStops(_bsSlicePages(data, sec), bCfg.chars);
  var sKey = _bpStopKey(BS_STATE.stopIdx);
  sec.stops = sec.stops || {};
  sec.stops[sKey] = sec.stops[sKey] || { qa: [], done: false };
  if (!sec.stops[sKey].done) {
    sec.stops[sKey].done = true;
    if (typeof bump === 'function') bump(5);
  }
  var curRecap = (sec.stops[sKey].lesson && sec.stops[sKey].lesson.recap) || (data.progress && data.progress.recap) || '';

  if (BS_STATE.stopIdx < stops.length - 1) {
    BS_STATE.stopIdx++;
    data.progress = { lessonIdx: BS_STATE.lessonIdx, stopIdx: BS_STATE.stopIdx, page: stops[BS_STATE.stopIdx].startPage, recap: curRecap, updatedAt: Date.now() };
    await _bsSaveBookData(BS_STATE.bookId, data);
    _bpRenderDesk();
  } else {
    sec.status = 'done';
    if (typeof bump === 'function') bump(15);
    if (BS_STATE.lessonIdx < secs.length - 1) {
      BS_STATE.lessonIdx++;
      BS_STATE.stopIdx = 0;
      var nextSec = secs[BS_STATE.lessonIdx];
      data.progress = { lessonIdx: BS_STATE.lessonIdx, stopIdx: 0, page: nextSec.startPage, recap: curRecap || ('أنهينا ' + sec.title), updatedAt: Date.now() };
      await _bsSaveBookData(BS_STATE.bookId, data);
      toast('ممتاز! أنهينا ' + sec.title + ' — نبدأ الآن ' + nextSec.title + ' ✓');
      _bpRenderDesk();
    } else {
      data.progress = { lessonIdx: BS_STATE.lessonIdx, stopIdx: stops.length - 1, page: sec.endPage, recap: 'أتممت الكتاب بالكامل!', updatedAt: Date.now() };
      await _bsSaveBookData(BS_STATE.bookId, data);
      toast('مبارك! أتممت رحلة الكتاب كاملة من الألف إلى الياء ✓');
      _bsRenderStudio();
    }
  }
}

function bpPrevStop() {
  _bpStopSpeech();
  var secs = (BS_STATE.bookData && BS_STATE.bookData.sections) || [];
  if (BS_STATE.stopIdx > 0) {
    openBookLesson(BS_STATE.lessonIdx, BS_STATE.stopIdx - 1);
  } else if (BS_STATE.lessonIdx > 0) {
    var prevSec = secs[BS_STATE.lessonIdx - 1];
    var pStops = buildLessonStops(_bsSlicePages(BS_STATE.bookData, prevSec), (BS_BUDGETS[BS_STATE.budget] || BS_BUDGETS.eco).chars);
    openBookLesson(BS_STATE.lessonIdx - 1, Math.max(0, pStops.length - 1));
  }
}

function bpExportStopPdf() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = (BS_STATE.bookData.sections || [])[BS_STATE.lessonIdx];
  var st = sec && sec.stops && sec.stops[_bpStopKey(BS_STATE.stopIdx)];
  var les = st && st.lesson;
  if (!les || typeof exportArabicDocumentToPdf !== 'function') return toast('لا يوجد شرح للتصدير');
  var parts = [];
  if (les.hook) parts.push({ heading: 'مدخل', paras: [{ text: les.hook }] });
  parts.push({ heading: 'شرح الأستاذ', paras: [{ text: les.explanation.replace(/\*\*\*/g, ' — ') }] });
  if ((les.must || []).length) parts.push({ heading: 'الأهم للامتحان', paras: les.must.map(function (m) { return { text: '• ' + m.pt + ' (ص ' + m.pg + ')', hl: true }; }) });
  if ((les.important || []).length) parts.push({ heading: 'مهم للفهم', paras: les.important.map(function (m) { return { text: '• ' + m.pt + ' (ص ' + m.pg + ')' }; }) });
  exportArabicDocumentToPdf({ title: sec.title, subtitle: meta.title, filename: meta.title + ' - ' + sec.title, sections: parts });
}

/* ============================================================================
   13) محرر الفهرس اليدوي + المهام والاختبارات والبطاقات
============================================================================ */
function openTocEditor(bookId) {
  var data = BS_STATE.bookData;
  if (!data || BS_STATE.bookId !== bookId) return;
  BS_STATE.view = 'toc_edit';
  var rows = (data.sections || []).map(function (s, i) {
    return '<div class="bk-toc-edit-row">' +
      '<input class="in" data-idx="' + i + '" data-f="title" value="' + esc(s.title) + '" placeholder="عنوان الدرس">' +
      '<input class="in" data-idx="' + i + '" data-f="start" type="number" min="1" max="' + data.pages.length + '" value="' + s.startPage + '" style="width:74px;flex:none;text-align:center" dir="ltr">' +
      '<button type="button" class="del" onclick="bsTocRemove(' + i + ')" title="حذف">✕</button>' +
    '</div>';
  }).join('');
  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="_bsRenderStudio()">← الكتاب</button>' +
      '<b>ترتيب دروس الكتاب</b>' +
      '<button type="button" class="x-btn" onclick="bsTocSave()">حفظ</button>' +
    '</div>' +
    '<div class="ov-body">' +
      '<small style="display:block;margin-bottom:10px">عدّل عنوان كل درس أو صفحة البداية (من 1 إلى ' + data.pages.length + ')، وسيُحسب نطاق النهاية بالترتيب تلقائياً.</small>' +
      '<div id="bs-toc-rows">' + rows + '</div>' +
      '<div class="row" style="margin-top:10px">' +
        '<button type="button" class="btn g sm" onclick="bsTocAdd()">+ درس جديد</button>' +
        '<button type="button" class="btn g sm" onclick="bsTocAutoRedetect()">إعادة فهرسة تلقائية</button>' +
      '</div>' +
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
  var cur = _bsCollectTocInputs(), lastPg = cur.length ? cur[cur.length - 1].startPage : 1, maxP = BS_STATE.bookData.pages.length;
  cur.push(_bsNewSection('درس جديد ' + (cur.length + 1), Math.min(maxP, lastPg + 5), maxP, 1, cur.length));
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, maxP);
  openTocEditor(BS_STATE.bookId);
}

function bsTocRemove(idx) {
  var cur = _bsCollectTocInputs(); cur.splice(idx, 1);
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.pages.length);
  openTocEditor(BS_STATE.bookId);
}

async function bsTocSave() {
  var cur = _bsCollectTocInputs();
  if (!cur.length) return toast('يجب أن يحتوي الكتاب على درس واحد على الأقل');
  BS_STATE.bookData.sections = _bsFinalizeSections(cur, BS_STATE.bookData.pages.length);
  BS_STATE.bookData.tocSource = 'manual';
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  toast('تم حفظ الفهرس ✓');
  _bsRenderStudio();
}

function bsTocAutoRedetect() {
  openConfirmModal({
    title: 'إعادة تقسيم الدروس تلقائياً',
    message: 'سيُعاد بناء قائمة الدروس بالترتيب من نص الكتاب (0 توكن). هل تتابع؟',
    confirmText: 'إعادة فهرسة', cancelText: 'إلغاء',
    onConfirm: async function () {
      var pages = BS_STATE.bookData.pages || [];
      var sec = parseTocFromText(pages), src = 'toc_page';
      if (sec.length < 2) { sec = buildHeuristicToc(pages); src = 'heuristic'; }
      BS_STATE.bookData.sections = sec;
      BS_STATE.bookData.tocSource = src;
      await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
      toast('أُعيد تقسيم الكتاب إلى ' + sec.length + ' درس ✓');
      _bsRenderStudio();
    }
  });
}

async function bsToggleTask(secId, taskId) {
  var sec = (BS_STATE.bookData.sections || []).find(function (s) { return s.id === secId; });
  var tk = sec && (sec.tasks || []).find(function (x) { return x.id === taskId; });
  if (!tk) return;
  tk.done = !tk.done;
  if (tk.done && typeof bump === 'function') bump(5);
  await _bsSaveBookData(BS_STATE.bookId, BS_STATE.bookData);
  _bsRenderStudio();
}

function bsSendTaskToHw(secId, taskId) {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var sec = (BS_STATE.bookData.sections || []).find(function (s) { return s.id === secId; });
  var tk = sec && (sec.tasks || []).find(function (x) { return x.id === taskId; });
  if (!tk) return;
  var hw = getData().hw, title = tk.t + ' (' + sec.title + ')';
  if (hw.some(function (h) { return _bsNorm(h.t) === _bsNorm(title); })) return toast('موجود مسبقاً في الواجبات');
  hw.unshift({ id: uid(), t: title, sub: (meta && meta.subject) || (meta && meta.title) || 'كتاب', due: '', done: false });
  if (typeof persistData === 'function') persistData();
  toast('أُرسل إلى قائمة الواجبات ✓');
}

function bsLaunchBookQuiz() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var kit = _bpCollectBookKit(BS_STATE.bookData, meta);
  if (!kit.qs.length || typeof launchQuiz !== 'function') return toast('ادرس وقفة واحدة مع الأستاذ أولاً لتجميع الأسئلة');
  launchQuiz('مراجعة دورات: ' + meta.title, kit.qs.slice(0, 20), meta.subject || meta.title);
}

function bsAllQsToCards() {
  var meta = _bsGetMeta(BS_STATE.bookId);
  var kit = _bpCollectBookKit(BS_STATE.bookData, meta);
  var d = getData(); d.cards = d.cards || [];
  var existing = {}; d.cards.forEach(function (c) { existing[_bsNorm(c.q)] = 1; });
  var added = 0;
  kit.qs.forEach(function (q) {
    if (!q || !q.q || existing[_bsNorm(q.q)]) return;
    existing[_bsNorm(q.q)] = 1;
    var ans = (q.o && q.o[q.a] != null) ? q.o[q.a] : '';
    d.cards.push({ id: uid(), subject: meta.subject || meta.title || 'كتاب', lecId: '', q: q.q, a: ans + (q.e ? '\n' + q.e : '') + (q.pg ? ' (ص ' + q.pg + ')' : ''), s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: Date.now() });
    added++;
  });
  if (added && typeof persistData === 'function') persistData();
  toast(added ? ('أُضيفت ' + added + ' بطاقة إلى FSRS ✓') : 'كل الأسئلة موجودة مسبقاً كبطاقات');
}

/* توافق مع روابط خارجية قد تستدعي openBookSection */
function openBookSection(bookId, secId) {
  var secs = (BS_STATE.bookData && BS_STATE.bookData.sections) || [];
  var idx = secs.findIndex(function (s) { return s.id === secId; });
  openBookLesson(idx >= 0 ? idx : 0, 0);
}
