/* ============================================================================
   محرك الاختبارات الجامعية الصارم — جامعتي OS v69
   - توليد أسئلة امتحانية حقيقية (تطبيق، تحليل، استثناءات، علاقات سببية، أرقام وشروط)
   - تدقيق نصّي تلقائي صفر-توكن (auditAndFilterQuestions): يطابق الاقتباس الحرفي
     مع صفحات المحاضرة، يصحّح رقم الصفحة تلقائياً، ويحذف الأسئلة المختلقة أو المكرّرة
   - مولّد محلي مُطوَّر يستخرج الجمل العلمية والعلاقات بدلاً من اختيار أطول كلمة عشوائياً
============================================================================ */
var QUIZ = null;
var TS = { mode: 'subject', sub: null, lec: null, cnt: 10, src: 'bank', level: 'exam', focus: 'all', conf: true };

var _AR_SW = /^(هذا|هذه|ذلك|تلك|التي|الذي|الذين|اللذان|اللتان|عندما|حيث|وذلك|كذلك|أيضا|أيضاً|والتي|والذي|عليها|منها|فيها|لديه|بينما|كانت|يمكن|يكون|تكون|بعض|جميع|خلال|بحيث|لذلك|لأن|لانه|لأنها|حتى|فقط|على|إلى|عن|مع|من|في|أو|أن|إن|كما|قد|لم|لن|لا|ما|هو|هي|هم|هن|نحن|أنت|ليس|ليست|غير|بعد|قبل|بين|عند|حول|وفق|ضمن|مثل|أكثر|أقل|كل|أي|إلا|بل|ثم|ولو)$/;

var TS_LEVELS = [
  { id: 'standard', label: 'متوازن', desc: 'فهم وتطبيق مباشر مع تعليل مرجعي' },
  { id: 'exam', label: 'امتحاني صارم', desc: 'سيناريوهات واستثناءات ومموّهات قريبة جداً' },
  { id: 'hard', label: 'تحدٍّ عميق', desc: 'تحليل متعدد الخطوات وربط أفكار عبر الصفحات' }
];

var TS_FOCUSES = [
  { id: 'all', label: 'شامل' },
  { id: 'analysis', label: 'تحليل وتطبيق' },
  { id: 'traps', label: 'استثناءات وفخاخ' },
  { id: 'facts', label: 'تعريفات وأرقام' }
];

function _qNorm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function _qTokens(s) {
  return _qNorm(s).split(' ').filter(function (w) {
    return w.length >= 2 && !_AR_SW.test(w);
  }).map(function (w) {
    return (w.length > 4 && w.indexOf('ال') === 0) ? w.slice(2) : w;
  });
}

function _qStemSig(q) {
  return _qTokens(q).slice(0, 9).join(' ');
}

function _qIcon(name, sz) {
  return typeof uiIcon === 'function' ? uiIcon(name, sz || 15) : '';
}

/* حساب مطابقة الاقتباس/السؤال مع صفحات المحاضرة الفعلية (صفر توكن) */
function matchQuoteToPages(quote, answerText, pages) {
  var pList = Array.isArray(pages) ? pages : [];
  if (!pList.length) return { pct: 0, pg: 0, verified: false, exact: false };
  var nq = _qNorm(quote);
  var qToks = _qTokens(quote);
  if (!qToks.length) qToks = _qTokens(answerText);
  if (!qToks.length) return { pct: 0, pg: 0, verified: false, exact: false };

  var best = { pct: 0, pg: pList[0].n || 1, verified: false, exact: false };
  for (var i = 0; i < pList.length; i++) {
    var pn = _qNorm(pList[i].text);
    if (!pn || pn.length < 15) continue;
    /* تطابق حرفي كامل أو شبه كامل للاقتباس داخل الصفحة */
    if (nq.length >= 18 && pn.indexOf(nq.slice(0, Math.min(nq.length, 48))) > -1) {
      return { pct: 100, pg: pList[i].n || (i + 1), verified: true, exact: true };
    }
    var hit = 0;
    for (var j = 0; j < qToks.length; j++) {
      if (pn.indexOf(qToks[j]) > -1) hit++;
    }
    var ratio = Math.round((hit / qToks.length) * 100);
    if (ratio > best.pct) {
      best = { pct: ratio, pg: pList[i].n || (i + 1), verified: ratio >= 60, exact: false };
    }
  }
  return best;
}

/* تدقيق صارم للأسئلة المولّدة: حذف المختلقة والمكرّرة والسطحية وتصحيح أرقام الصفحات */
function auditAndFilterQuestions(rawList, pages, existingList, opts) {
  var o = opts || {};
  var minOverlap = typeof o.minOverlap === 'number' ? o.minOverlap : 45;
  var allowUnquoted = !!o.allowUnquoted;
  var seen = {};
  (existingList || []).forEach(function (ex) {
    var sig = _qStemSig(ex && ex.q);
    if (sig) seen[sig] = 1;
  });

  var kept = [];
  var dropped = 0;
  var trivialWords = /^(كل ما سبق|جميع ما سبق|لا شيء مما سبق|أ و ب معاً|أ وب معاً)$/;

  (rawList || []).forEach(function (x) {
    if (!x || !x.q || !Array.isArray(x.o) || x.o.length < 3) { dropped++; return; }
    var qTxt = String(x.q).replace(/\s+/g, ' ').trim();
    var ansIdx = parseInt(x.a, 10);
    if (!(ansIdx >= 0 && ansIdx < x.o.length) || qTxt.length < 18) { dropped++; return; }

    /* إزالة التكرار الدلالي مع البنك أو داخل نفس الدفعة */
    var sig = _qStemSig(qTxt);
    if (sig && seen[sig]) { dropped++; return; }

    /* إزالة الخيارات الفارغة أو المكرّرة */
    var cleanOpts = x.o.map(function (z) { return String(z || '').trim(); });
    var uniqueOpt = {};
    var badOpt = false;
    for (var k = 0; k < cleanOpts.length; k++) {
      var nk = _qNorm(cleanOpts[k]);
      if (!nk || uniqueOpt[nk]) { badOpt = true; break; }
      uniqueOpt[nk] = 1;
    }
    if (badOpt) { dropped++; return; }

    /* رفض الأسئلة التي تجعل الجواب الصحيح «كل ما سبق» فقط حين تكون مفرطة السطحية */
    var correctStr = cleanOpts[ansIdx];
    if (o.rejectTrivial && (trivialWords.test(correctStr.trim()) || /^أكمل الفراغ/i.test(qTxt))) {
      dropped++;
      return;
    }

    /* التحقق النصي من الاقتباس الحرفي ضد صفحات المحاضرة */
    var quoteStr = String(x.quote || x.ref || '').trim();
    var m = matchQuoteToPages(quoteStr || x.e || qTxt, correctStr, pages);
    var hasPages = Array.isArray(pages) && pages.length > 0;
    if (hasPages && quoteStr.length >= 12 && m.pct < minOverlap) {
      dropped++;
      return;
    }
    if (hasPages && !quoteStr && !allowUnquoted && m.pct < 38) {
      dropped++;
      return;
    }

    var finalPg = m.verified && m.pg ? m.pg : (parseInt(x.pg, 10) || (m.pg || 1));
    if (sig) seen[sig] = 1;
    kept.push(Object.assign({}, x, {
      q: qTxt,
      o: cleanOpts,
      a: ansIdx,
      e: String(x.e || '').trim(),
      quote: quoteStr.slice(0, 260),
      bloom: String(x.bloom || '').trim(),
      imp: Math.min(3, Math.max(1, parseInt(x.imp, 10) || 2)),
      pg: finalPg,
      matchPct: hasPages ? m.pct : 0,
      verified: hasPages ? m.verified : false,
      exactQuote: !!m.exact
    }));
  });

  return { questions: kept, dropped: dropped };
}

/* مولّد محلي مُحسَّن (عند انقطاع الذكاء فقط): يستخرج العلاقات والتعريفات والأرقام لا أطول كلمة */
function localQs(l, pages, k) {
  var items = [];
  var termDefs = [];
  var seenSent = {};

  (pages || []).forEach(function (p) {
    String(p.text || '').split(/[.؟!؛\n]+/).forEach(function (raw) {
      var s = raw.replace(/\s+/g, ' ').trim();
      if (s.length < 40 || s.length > 260) return;
      var ns = _qNorm(s);
      if (seenSent[ns]) return;
      seenSent[ns] = 1;

      /* نمط 1: تعريف صريح (X هو/هي/يعرّف بأنه/يسمى Y) */
      var dm = /^([\u0600-\u06FFa-zA-Z0-9\s]{4,46}?)\s+(هو|هي|يعرف بأنه|تعرف بأنها|يُعرَّف بأنه|تُعرَّف بأنها|عبارة عن|يسمى|تسمى|يُقصد به|يُقصد بها)\s+(.{18,160})$/.exec(s);
      if (dm) {
        var term = dm[1].trim().replace(/^(إن|أن|و|ف|الـ)\s*/, '');
        var def = dm[3].trim();
        if (term.split(' ').length <= 5 && def.split(' ').length >= 4) {
          termDefs.push({ term: term, def: def, s: s, pg: p.n, sc: 4, kind: 'تعريف' });
          return;
        }
      }

      /* نمط 2: جمل سببية / شرطية / رقمية عالية الأهمية */
      var sc = 0;
      if (/(لأن|بسبب|يؤدي إلى|تؤدي إلى|ينتج عن|يعتمد على|شرط|باستثناء|إلا في حال|لا يمكن|يمتاز ب|يختلف عن|مقارنة ب)/.test(s)) sc += 3;
      if (/\d+/.test(s) && /(٪|%|مم|سم|متر|ثانية|دقيقة|ساعة|درجة|غرام|كغ|ملي|بار|فولت|أمبير|عام|سنة)/.test(s)) sc += 3;
      if (/(يتكون من|تتكون من|ينقسم إلى|أهمية|وظيفة|آلية|مبدأ|قانون|قاعدة|الفرق بين)/.test(s)) sc += 2;
      if (sc >= 2) {
        items.push({ s: s, pg: p.n, sc: sc, kind: /(لأن|بسبب|يؤدي)/.test(s) ? 'علاقة سببية' : (/\d/.test(s) ? 'قيمة/شرط' : 'مبدأ علمي') });
      }
    });
  });

  var out = [];
  var allDefs = termDefs.map(function (x) { return x.def; });
  var allTerms = termDefs.map(function (x) { return x.term; });

  /* أولاً: أسئلة مصطلح ← تعريف (أكثر عمقاً بكثير من أطول كلمة) */
  shuffle(termDefs).forEach(function (td) {
    if (out.length >= k) return;
    var dists = shuffle(allDefs.filter(function (d) { return d !== td.def && _qNorm(d) !== _qNorm(td.def); })).slice(0, 3);
    if (dists.length === 3) {
      var opts = shuffle(dists.concat([td.def]));
      out.push({
        q: 'أيّ من العبارات التالية تمثّل الوصف الأدق لـ «' + td.term + '» وفق نص المحاضرة؟',
        o: opts,
        a: opts.indexOf(td.def),
        e: 'من نص المحاضرة حرفياً: ' + td.s,
        quote: td.s,
        bloom: 'تعريف دقيق',
        imp: 3,
        pg: td.pg,
        t: l.title,
        matchPct: 100,
        verified: true,
        exactQuote: true,
        src: 'local'
      });
    } else if (allTerms.length >= 4) {
      var tDists = shuffle(allTerms.filter(function (t) { return t !== td.term; })).slice(0, 3);
      var tOpts = shuffle(tDists.concat([td.term]));
      out.push({
        q: 'ما المصطلح الذي تصفه المحاضرة بأنه: «' + td.def + '»؟',
        o: tOpts,
        a: tOpts.indexOf(td.term),
        e: 'من نص المحاضرة حرفياً: ' + td.s,
        quote: td.s,
        bloom: 'فهم',
        imp: 3,
        pg: td.pg,
        t: l.title,
        matchPct: 100,
        verified: true,
        exactQuote: true,
        src: 'local'
      });
    }
  });

  /* ثانياً: اختيار العبارة الصحيحة من بين جمل علمية مشوّشة أو أرقام/شروط */
  items.sort(function (a, b) { return b.sc - a.sc; });
  for (var i = 0; i < items.length && out.length < k; i++) {
    var it = items[i];
    var numMatch = /(\d+(?:[.,]\d+)?)/.exec(it.s);
    if (numMatch) {
      var realNum = numMatch[1];
      var base = parseFloat(realNum.replace(',', '.'));
      if (!isNaN(base) && base > 0) {
        var cands = [];
        [0.5, 2, base >= 10 ? 1.25 : 1.5, base > 2 ? 0.75 : 3].forEach(function (f) {
          var v = base % 1 === 0 ? Math.max(1, Math.round(base * f)) : (base * f).toFixed(1);
          var vs = String(v);
          if (vs !== realNum && cands.indexOf(vs) < 0) cands.push(vs);
        });
        if (cands.length >= 3) {
          var nOpts = shuffle(cands.slice(0, 3).concat([realNum]));
          var blank = it.s.replace(realNum, '___');
          out.push({
            q: 'ما القيمة الصحيحة لإكمال النص العلمي التالي: «' + blank + '»؟',
            o: nOpts,
            a: nOpts.indexOf(realNum),
            e: 'القيمة الدقيقة كما وردت في المحاضرة: ' + it.s,
            quote: it.s,
            bloom: 'أرقام وشروط',
            imp: 3,
            pg: it.pg,
            t: l.title,
            matchPct: 100,
            verified: true,
            exactQuote: true,
            src: 'local'
          });
          continue;
        }
      }
    }
    var peerSents = items.filter(function (x) { return x.pg !== it.pg || x.s !== it.s; }).map(function (x) { return x.s; });
    if (peerSents.length >= 3) {
      var wds = it.s.split(' ').filter(function (z) { return z.length >= 5 && !_AR_SW.test(z) && !/[^\u0600-\u06FF]/.test(z); });
      var keyW = wds[Math.floor(wds.length / 2)] || wds[0];
      if (keyW) {
        var wPool = items.map(function (x) {
          return x.s.split(' ').filter(function (z) { return z.length >= 5 && z !== keyW && !_AR_SW.test(z) && !/[^\u0600-\u06FF]/.test(z); });
        }).reduce(function (a, b) { return a.concat(b); }, []).filter(function (v, idx, arr) { return arr.indexOf(v) === idx; });
        if (wPool.length >= 3) {
          var wDists = shuffle(wPool).slice(0, 3);
          var wOpts = shuffle(wDists.concat([keyW]));
          out.push({
            q: 'اختر المصطلح الدقيق الذي يكتمل به المبدأ التالي: «' + it.s.replace(keyW, '_____') + '»',
            o: wOpts,
            a: wOpts.indexOf(keyW),
            e: 'النص المرجعي: ' + it.s,
            quote: it.s,
            bloom: it.kind,
            imp: 2,
            pg: it.pg,
            t: l.title,
            matchPct: 100,
            verified: true,
            exactQuote: true,
            src: 'local'
          });
        }
      }
    }
  }
  return out;
}

/* تقطيع ذكي يغطي بداية/وسط/نهاية المحاضرة مع إعطاء أولوية للصفحات المظلّلة */
function _sampleLectureChunks(Pg, maxChunks, chunkChars, hlPages) {
  var chunks = [], cur = [], len = 0;
  Pg.forEach(function (p) {
    var txt = String(p.text || '').trim();
    if (len + txt.length > chunkChars && cur.length) { chunks.push(cur); cur = []; len = 0; }
    cur.push(p);
    len += txt.length;
  });
  if (cur.length) chunks.push(cur);
  if (chunks.length <= maxChunks) return chunks;

  var chosen = {}, picked = [];
  /* أولوية للصفحات التي علّم عليها الطالب */
  if (hlPages && hlPages.length) {
    chunks.forEach(function (c, idx) {
      if (picked.length < maxChunks && c.some(function (p) { return hlPages.indexOf(p.n) > -1; })) {
        chosen[idx] = 1;
        picked.push(c);
      }
    });
  }
  /* توزيع طبقي من البداية حتى النهاية */
  var rem = maxChunks - picked.length;
  for (var i = 0; i < rem; i++) {
    var target = Math.min(chunks.length - 1, Math.round(i * (chunks.length - 1) / Math.max(1, rem - 1 || 1)));
    if (!chosen[target]) {
      chosen[target] = 1;
      picked.push(chunks[target]);
    } else {
      for (var d = 1; d < chunks.length; d++) {
        if (target + d < chunks.length && !chosen[target + d]) { chosen[target + d] = 1; picked.push(chunks[target + d]); break; }
        if (target - d >= 0 && !chosen[target - d]) { chosen[target - d] = 1; picked.push(chunks[target - d]); break; }
      }
    }
  }
  return picked.sort(function (a, b) { return (a[0].n || 0) - (b[0].n || 0); });
}

function _buildExamSystemPrompt(title, subject, k, level, focus, hlCount) {
  var lvlRules = {
    standard: 'متوسط-جامعي: أسئلة فهم وتطبيق مباشر، ومموّهات معقولة من نفس سياق المحاضرة.',
    exam: 'امتحان جامعي صارم: سيناريوهات عملية/سريرية/تطبيقية، علاقات سببية، استثناءات («أي مما يلي لا يُعدّ...»، «ما الذي يحدث لو...»)، فروق دقيقة بين مفاهيم متشابهة، وأرقام/شروط حرجة.',
    hard: 'تحدٍّ عميق لطلاب الامتياز: أسئلة تحليل متعدد الخطوات تربط فكرتين من فقرات/صفحات مختلفة، تكشف الفخاخ المفاهيمية وتقيس الاستنتاج لا الحفظ الأعمى.'
  };
  var focusRules = {
    all: 'نوّع بين التطبيق والتحليل والاستثناءات والتعريفات الحرجة والأرقام/الشروط.',
    analysis: 'ركّز 70%+ على أسئلة «تحليل»، «تطبيق»، و«سيناريو» ("ماذا يحدث إذا..." / "أي تفسير يعلّل...").',
    traps: 'ركّز على أسئلة الاستثناءات والفروق الدقيقة والأخطاء الشائعة التي يقع فيها الطلاب.',
    facts: 'ركّز على الأرقام، النسب، الشروط الدقيقة، القوانين، والتعاريف الصريحة.'
  };
  var pastCtx = (typeof MentorAI !== 'undefined' && MentorAI.getPastExamsContext && typeof getData === 'function' && subject)
    ? MentorAI.getPastExamsContext(getData(), subject, 'groq')
    : '';
  return 'أنت رئيس لجنة امتحانات جامعية صارمة ودقيقة. مهمتك وضع ' + k + ' أسئلة اختيار من متعدد حقيقية عالية الجودة من نص «' + title + '»' + (subject ? ' (' + subject + ')' : '') + ' حصراً.\n' +
    (pastCtx ? (pastCtx + '\n') : '') +
    'قواعد صارمة لا تقبل التهاون:\n' +
    '1) التدقيق النصّي: كل سؤال يجب أن يستند إلى جملة فعلية داخل النص المعطى، مع نسخ اقتباس حرفي من النص داخل "quote" (10–24 كلمة) ورقم الصفحة الصحيح داخل "pg".\n' +
    '2) يُمنع منعاً باتاً اختلاق أي معلومة من خارج النص أو صياغة أسئلة تافهة أو بديهية أو "أكمل الفراغ" أو "جميع ما سبق/لا شيء مما سبق".\n' +
    '3) مستوى الصعوبة — ' + (lvlRules[level] || lvlRules.exam) + '\n' +
    '4) التركيز — ' + (focusRules[focus] || focusRules.all) + '\n' +
    '5) المموّهات الأربعة: متقاربة في الطول والأسلوب والمصطلحات العلمية حتى لا ينكشف الجواب من شكله. وزّع موضع الجواب الصحيح (a: 0..3) عشوائياً.\n' +
    '6) الشرح "e": اذكر بإيجاز لماذا الجواب الصحيح هو الأدق ولماذا أقرب مموّه غير صحيح.\n' +
    (hlCount ? '7) أعطِ الأولوية القصوى للمقاطع والملاحظات التي علّمها الطالب بنفسه (خصوصاً المصنّفة امتحاني/خطير ومهم).\n' : '') +
    'أرجع مصفوفة JSON صالحة فقط بدون أي نص قبلها أو بعدها:\n' +
    '[{"q":"","o":["","","",""],"a":0,"e":"","quote":"اقتباس حرفي قصير من النص","pg":1,"bloom":"تحليل|تطبيق|استثناء|مقارنة|تعريف دقيق","imp":3,"t":"عنوان المفهوم"}]';
}

async function genQs(l, n, onP, opts) {
  var o = opts || {};
  var level = o.level || TS.level || 'exam';
  var focus = o.focus || TS.focus || 'all';
  var _csRe = /الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi;
  var Pg = lecPages(l).filter(function (p) { return String(p.text || '').replace(_csRe, '').trim().length > 20; });
  if (!Pg.length) throw new Error('لا يوجد نص مستخرج في هذه المحاضرة');

  var hlCtx = (typeof getLectureHighlightedContext === 'function') ? getLectureHighlightedContext(l, 2200) : { count: 0, text: '', items: [] };
  var hlPages = (hlCtx.items || []).map(function (it) { return parseInt(it.page, 10); }).filter(Boolean);
  /* توازن بين تغطية شاملة للمحاضرة واقتصاد التوكنات (4 مقاطع كحد أقصى × 5200 حرف) */
  var ch = _sampleLectureChunks(Pg, Math.min(4, Math.max(2, Math.ceil(n / 5))), 5200, hlPages);
  var sz = ch.map(function (s) { return s.reduce(function (b, p) { return b + String(p.text || '').length; }, 0); });
  var tot = sz.reduce(function (a, b) { return a + b; }, 0) || 1;

  var existing = (typeof getData === 'function' && getData().myQuestions) || [];
  var all = [], droppedTotal = 0, bad = null;

  for (var idx = 0; idx < ch.length; idx++) {
    var k = Math.max(2, Math.min(10, Math.round(n * sz[idx] / tot)));
    if (onP) onP(idx, ch.length);
    var txt = (idx === 0 && hlCtx.text ? (hlCtx.text + '\n\n') : '') +
      ch[idx].map(function (p) { return '[صفحة ' + p.n + ']\n' + p.text; }).join('\n\n');
    try {
      var raw = await callGroqMessages([
        { role: 'system', content: _buildExamSystemPrompt(l.title, l.subject, k, level, focus, hlCtx.count) },
        { role: 'user', content: txt }
      ], 0.3, Math.min(4200, 340 * k + 500), { cache: (hlCtx.count || level !== 'exam' || focus !== 'all') ? 0 : 1 });

      var parsed = salvageJsonObjects(raw);
      var audited = auditAndFilterQuestions(parsed, Pg, existing.concat(all), { minOverlap: 42, rejectTrivial: true });
      droppedTotal += audited.dropped;
      audited.questions.forEach(function (x) {
        all.push({
          id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
          q: x.q, o: x.o, a: x.a, e: x.e, quote: x.quote, bloom: x.bloom,
          imp: x.imp, pg: x.pg, t: String(x.t || l.title),
          matchPct: x.matchPct, verified: x.verified, exactQuote: x.exactQuote,
          level: level, src: 'ai'
        });
      });
    } catch (e) { bad = e; }
  }

  /* محاولة تعويضية واحدة موجّهة فقط إذا حُذف عدد من الأسئلة أو نقصت الكمية */
  if (all.length < n && !bad && ch.length) {
    var need = Math.min(6, n - all.length);
    var extraChunk = ch[ch.length - 1];
    try {
      var avoid = all.slice(-6).map(function (x) { return '- ' + x.q.slice(0, 50); }).join('\n');
      var raw2 = await callGroqMessages([
        { role: 'system', content: _buildExamSystemPrompt(l.title, l.subject, need, level, focus, 0) + '\nتجنّب تكرار هذه الأسئلة:\n' + avoid },
        { role: 'user', content: extraChunk.map(function (p) { return '[صفحة ' + p.n + ']\n' + p.text; }).join('\n\n') }
      ], 0.35, Math.min(2800, 340 * need + 400), { cache: 0 });
      var aud2 = auditAndFilterQuestions(salvageJsonObjects(raw2), Pg, existing.concat(all), { minOverlap: 42, rejectTrivial: true });
      droppedTotal += aud2.dropped;
      aud2.questions.forEach(function (x) {
        all.push({
          id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
          q: x.q, o: x.o, a: x.a, e: x.e, quote: x.quote, bloom: x.bloom,
          imp: x.imp, pg: x.pg, t: String(x.t || l.title),
          matchPct: x.matchPct, verified: x.verified, exactQuote: x.exactQuote,
          level: level, src: 'ai'
        });
      });
    } catch (e) {}
  }

  var loc = 0;
  if (all.length < n) {
    localQs(l, Pg, n - all.length).forEach(function (x) {
      all.push({
        id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
        q: x.q, o: x.o, a: x.a, e: x.e, quote: x.quote, bloom: x.bloom,
        imp: x.imp, pg: x.pg, t: x.t, matchPct: x.matchPct, verified: x.verified,
        exactQuote: x.exactQuote, src: 'local'
      });
      loc++;
    });
  }
  if (!all.length) throw new Error(bad ? bad.message : 'النص قصير جداً لتوليد أسئلة');
  if (droppedTotal > 0) toast('تم تدقيق الأسئلة وحذف ' + droppedTotal + ' سؤال غير مطابق أو مكرّر', 3600);
  if (loc && bad) toast(loc + ' سؤال من المولّد المحلي (الذكاء غير متاح حالياً)', 4500);
  return all;
}

function killQuiz() {
  if (QUIZ && QUIZ.tId) clearInterval(QUIZ.tId);
  QUIZ = null;
}

function confirmLeaveQuiz(onYes) {
  openConfirmModal({
    title: 'تأكيد الخروج من الاختبار',
    message: 'هل أنت متأكد من مغادرة الاختبار الآن؟ ستفقد إجاباتك الحالية.',
    confirmText: 'خروج من الاختبار',
    cancelText: 'متابعة الاختبار',
    danger: true,
    onConfirm: onYes
  });
}

function jmtNormQ(q) {
  if (!q || !q.q) return null;
  var o = Array.isArray(q.o) ? q.o : (Array.isArray(q.options) ? q.options : null);
  if (!o || o.length < 2) return null;
  var a = parseInt(q.a !== undefined ? q.a : q.answer, 10);
  if (!(a >= 0 && a < o.length)) return null;
  return Object.assign({}, q, { o: o.map(String), a: a, e: String(q.e !== undefined ? q.e : (q.explanation || '')), imp: Math.min(3, Math.max(1, parseInt(q.imp, 10) || 2)) });
}

function launchQuiz(title, list, sub) {
  list = (list || []).map(jmtNormQ).filter(Boolean);
  if (!list.length) { toast('لا توجد أسئلة صالحة لهذا الاختبار'); return; }
  killQuiz();
  TAB = 'tools';
  ACTIVE_TOOL = 'tests';
  forceCloseOv();
  var qs = shuffle(list).map(function (q) {
    var o = Array.isArray(q.o) ? q.o : (Array.isArray(q.options) ? q.options : []);
    if (o.length < 2) return null;
    var rawA = q.a != null ? parseInt(q.a, 10) : parseInt(q.answer, 10);
    if (!(rawA >= 0 && rawA < o.length)) return null;
    var e = q.e || q.explanation || '';
    var ix = shuffle(o.map(function (_, i) { return i; }));
    return Object.assign({}, q, { o: ix.map(function (i) { return o[i]; }), a: ix.indexOf(rawA), e: e });
  }).filter(Boolean);
  if (!qs.length) return toast('لا توجد أسئلة صالحة لهذا الاختبار');
  var secPerQ = TS.level === 'hard' ? 100 : (TS.level === 'exam' ? 85 : 70);
  QUIZ = { title: title, sub: sub || title, qs: qs, idx: 0, ans: [], conf: [], useConf: !!TS.conf, pendAns: null, t: qs.length * secPerQ, tId: null };
  QUIZ.tId = setInterval(function () {
    if (!QUIZ) return;
    QUIZ.t--;
    var e = $('q-tm');
    if (e) e.textContent = fmtT(QUIZ.t);
    if (QUIZ.t <= 0) finishQuiz();
  }, 1000);
  renderNav();
  renderQuizQ();
}

function jumpQuizRef(lecId, pg, bookId) {
  if (lecId && typeof viewLecture === 'function') {
    var d = getData();
    var l = (d.lectures || []).find(function (x) { return x.id === lecId; });
    if (l) { l.lastPage = Math.max(1, parseInt(pg, 10) || 1); viewLecture(lecId); return; }
  }
  if (bookId && typeof openBookPdfAt === 'function') {
    openBookPdfAt(bookId, parseInt(pg, 10) || 1);
  }
}

function renderQuizQ() {
  var q = QUIZ.qs[QUIZ.idx], n = QUIZ.qs.length, a = QUIZ.ans[QUIZ.idx], done = a !== undefined;
  if (!done && QUIZ.qShownIdx !== QUIZ.idx) { QUIZ.qShownIdx = QUIZ.idx; QUIZ.qShownAt = Date.now(); }
  var imp = { 3: 'الأهم', 2: 'مهم', 1: 'محتمل' }[q.imp];
  var verBadge = q.verified
    ? ('<span class="chip ok" style="font-size:10.5px;padding:2px 8px">' + (q.exactQuote ? 'اقتباس حرفي ✓' : 'موثّق ' + (q.matchPct || 100) + '%') + '</span>')
    : (q.src === 'local' ? '<span class="chip warn" style="font-size:10.5px;padding:2px 8px">محلي</span>' : '');
  setTopbar(
    'اختبار (' + (QUIZ.idx + 1) + '/' + n + ')',
    '<button type="button" class="tb-btn danger" onclick="confirmLeaveQuiz(function(){killQuiz();openTool(\'tests\')})">خروج</button>',
    '<span class="tm" id="q-tm">' + fmtT(QUIZ.t) + '</span>'
  );
  $('view').innerHTML =
    '<div class="dots">' + QUIZ.qs.map(function (_, i) {
      return '<i class="' + (QUIZ.ans[i] !== undefined ? (QUIZ.ans[i] === QUIZ.qs[i].a ? 'd' : 'w') : i === QUIZ.idx ? 'c' : '') + '"></i>';
    }).join('') + '</div>' +
    '<div class="row-wrap" style="align-items:center;margin:6px 0 8px">' +
      '<small style="font-weight:600">' + esc(q.lec || QUIZ.title) + '</small>' +
      (imp ? '<span class="tag i' + q.imp + '">' + imp + '</span>' : '') +
      (q.bloom ? '<span class="chip info" style="font-size:10.5px;padding:2px 8px">' + esc(q.bloom) + '</span>' : '') +
      verBadge +
    '</div>' +
    '<p class="q-text">' + esc(q.q) + '</p>' +
    q.o.map(function (o, i) {
      var cls = done ? (i === q.a ? 'ok' : (i === a ? 'bad' : '')) : (QUIZ.pendAns === i ? 'on' : '');
      var sty = (!done && QUIZ.pendAns === i) ? ' style="border-color:var(--b);background:var(--a-soft)"' : '';
      return '<button type="button" class="opt ' + cls + '"' + sty + ' ' + (done ? 'disabled' : '') + ' onclick="pickAns(' + i + ')">' + esc(o) + '</button>';
    }).join('') +
    ((!done && QUIZ.useConf && QUIZ.pendAns !== null) ?
      '<div class="card" style="margin-top:8px"><small style="display:block;margin-bottom:8px"><b>ما مدى ثقتك بهذه الإجابة؟</b> (لرصد نقاط العمى المعرفي)</small>' +
        '<div class="row">' +
          '<button type="button" class="btn g sm" onclick="confirmConf(1)">تخمين</button>' +
          '<button type="button" class="btn g sm" onclick="confirmConf(2)">متردد</button>' +
          '<button type="button" class="btn sm" onclick="confirmConf(3)">متأكد</button>' +
        '</div></div>' : '') +
    (done ?
      '<div class="exp">' +
        '<b>' + (a === q.a ? 'إجابة صحيحة ✓' : 'الصحيح: ' + esc(q.o[q.a])) + '</b>' +
        (q.e ? '<div style="margin-top:5px">' + esc(q.e) + '</div>' : '') +
        (q.quote ? '<details style="margin-top:6px"><summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--b)">الاقتباس الحرفي المرجعي' + (q.pg ? ' (ص ' + q.pg + ')' : '') + '</summary><small style="display:block;margin-top:4px;padding:7px 9px;border-radius:9px;background:var(--card);border-inline-start:3px solid var(--gold)">«' + esc(q.quote) + '»</small></details>' : '') +
        '<div class="row-wrap" style="align-items:center;justify-content:space-between;margin-top:7px">' +
          (q.pg ? '<small style="font-weight:600">المرجع: صفحة ' + q.pg + '</small>' : '<span></span>') +
          ((q.lecId || q.bookId) && q.pg ? '<button type="button" class="pill" style="padding:3px 10px;font-size:11px" onclick="jumpQuizRef(\'' + esc(q.lecId || '') + '\',' + (parseInt(q.pg, 10) || 1) + ',\'' + esc(q.bookId || '') + '\')">افتح الصفحة</button>' : '') +
        '</div>' +
      '</div>' +
      '<button type="button" class="btn" onclick="if(QUIZ.idx>=QUIZ.qs.length-1)finishQuiz();else{QUIZ.idx++;QUIZ.pendAns=null;renderQuizQ()}">' + (QUIZ.idx >= n - 1 ? 'إنهاء وعرض النتيجة' : 'السؤال التالي') + '</button>' : '');
}

function _cogRecordQuizAns(q, ansIdx) {
  if (typeof CognitiveEngine === 'undefined' || !CognitiveEngine.recordQuizOutcome || !q) return;
  try {
    var subj = (QUIZ && QUIZ.sub && QUIZ.sub !== 'عشوائي') ? QUIZ.sub : (q.t || q.subject || 'عام');
    var cid = q.conceptId || q.lecId || (subj + ':' + String(q.lec || q.t || (QUIZ && QUIZ.title) || 'q').slice(0, 40));
    var wordCount = String(q.q || '').trim().split(/\s+/).filter(Boolean).length;
    var responseMs = QUIZ && QUIZ.qShownAt ? Math.max(0, Date.now() - QUIZ.qShownAt) : 5000;
    CognitiveEngine.recordQuizOutcome(getData(), {
      subject: subj,
      conceptId: cid,
      title: q.lec || q.t || subj,
      lectureId: q.lecId || null,
      bookId: q.bookId || '',
      correct: ansIdx === q.a,
      responseMs: responseMs,
      wordCount: wordCount,
      timed: true,
      isUnseenVariant: !!(q.isUnseenVariant || q.verified || q.src === 'ai'),
      distractorId: ansIdx !== q.a ? ('opt_' + ansIdx) : null,
      channel: 'practice'
    });
  } catch (e) {}
}

function pickAns(i) {
  if (!QUIZ || QUIZ.ans[QUIZ.idx] !== undefined) return;
  if (QUIZ.useConf) { QUIZ.pendAns = i; renderQuizQ(); return; }
  QUIZ.ans[QUIZ.idx] = i;
  _cogRecordQuizAns(QUIZ.qs[QUIZ.idx], i);
  renderQuizQ();
}

function confirmConf(lvl) {
  if (!QUIZ || QUIZ.pendAns === null || QUIZ.ans[QUIZ.idx] !== undefined) return;
  QUIZ.conf[QUIZ.idx] = lvl;
  var chosen = QUIZ.pendAns;
  QUIZ.ans[QUIZ.idx] = chosen;
  QUIZ.pendAns = null;
  _cogRecordQuizAns(QUIZ.qs[QUIZ.idx], chosen);
  renderQuizQ();
}

function finishQuiz() {
  if (!QUIZ) return;
  clearInterval(QUIZ.tId);
  var Q = QUIZ;
  var ok = Q.qs.filter(function (q, i) { return Q.ans[i] === q.a; }).length;
  var answered = Q.ans.filter(function (x) { return x !== undefined; }).length;
  var pct = Math.round((ok / Q.qs.length) * 100);
  var verifiedN = Q.qs.filter(function (q) { return q.verified; }).length;
  var blindSpots = Q.qs.filter(function (q, i) { return Q.ans[i] !== undefined && Q.ans[i] !== q.a && Q.conf[i] === 3; });
  var luckyGuesses = Q.qs.filter(function (q, i) { return Q.ans[i] === q.a && Q.conf[i] === 1; });
  getData().results.push({ subject: Q.sub, title: Q.title, correct: ok, total: Q.qs.length, pct: pct, at: Date.now() });
  if (typeof MasteryEngine !== 'undefined' && Q.sub && Q.sub !== 'عشوائي') {
    MasteryEngine.recordAttempt(Q.sub, pct, []);
  }
  if (answered > 0) bump(Math.max(1, ok));
  persistData();
  QUIZ = null;
  var wr = Q.qs.filter(function (q, i) { return Q.ans[i] !== q.a; });
  var loggedErrs = 0;
  try {
    Q.qs.forEach(function (q, i) {
      var uAns = Q.ans[i];
      if (uAns === undefined) return;
      var subj = (Q.sub && Q.sub !== 'عشوائي') ? Q.sub : (q.t || 'عام');
      if (uAns === q.a) {
        if (typeof errResolveMatching === 'function') errResolveMatching(q.q, subj);
      } else if (typeof errRecord === 'function') {
        errRecord({
          subject: subj, lec: q.t || Q.title, pg: q.pg || 0,
          q: q.q, o: q.o, a: q.a, userAns: uAns, e: q.e || '', conf: Q.conf[i] || 0
        });
        loggedErrs++;
      }
    });
  } catch (e) {}

  setTopbar(
    'نتيجة الاختبار',
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('render()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="render()">رجوع</button>'),
    '<button type="button" class="tb-btn danger" onclick="go(\'home\')">خروج</button>'
  );
  $('view').innerHTML =
    '<div class="card" style="text-align:center"><h2>النتيجة النهائية</h2><div class="score-big">' + pct + '%</div>' +
      '<small>' + ok + ' من ' + Q.qs.length + ' · ' + esc(Q.title) + (verifiedN ? ' · ' + verifiedN + ' سؤال موثّق نصياً' : '') + '</small></div>' +
    (Q.useConf ? '<div class="stat3"><div><b>' + blindSpots.length + '</b>أخطاء واثقة</div><div><b>' + luckyGuesses.length + '</b>صواب بالتخمين</div><div><b>' + (ok - luckyGuesses.length) + '</b>إتقان حقيقي</div></div>' : '') +
    (loggedErrs ? '<div class="box" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><small>حُفظ <b>' + loggedErrs + '</b> خطأ تلقائياً في دفتر أخطائي</small><button type="button" class="pill" style="flex:none" onclick="openErrorLog()">افتح الدفتر</button></div>' : '') +
    (blindSpots.length ? '<div class="card" style="border-inline-start:4px solid var(--bad)"><b>نقاط العمى المعرفي (كنت متأكداً وأخطأت):</b>' + blindSpots.map(function (q) { return '<div style="margin-top:6px"><small><b>' + esc(q.q) + '</b><br>الصحيح: ' + esc(q.o[q.a]) + '</small></div>'; }).join('') + '</div>' : '') +
    (wr.length ? '<h3>مراجعة الأخطاء والتعليل المرجعي</h3>' + wr.map(function (q) {
      return '<div class="card"><p class="q-text" style="font-size:14px">' + esc(q.q) + '</p><div class="exp"><b>الصحيح:</b> ' + esc(q.o[q.a]) + (q.e ? '<br>' + esc(q.e) : '') + (q.quote ? '<br><small>«' + esc(q.quote) + '»' + (q.pg ? ' · ص ' + q.pg : '') + '</small>' : '') + '</div></div>';
    }).join('') : '<div class="box" style="text-align:center">ممتاز! إجابات كاملة بلا أخطاء</div>') +
    '<div class="row">' +
      '<button type="button" class="btn" onclick="openTool(\'tests\')">رجوع للاختبارات</button>' +
      (loggedErrs ? '<button type="button" class="btn g" onclick="openErrorLog()">دفتر أخطائي</button>' : '') +
    '</div>';
}

function scopeLecs() {
  var L = getData().lectures;
  if (TS.mode === 'subject') return L.filter(function (l) { return l.subject === TS.sub; });
  if (TS.mode === 'lecture') return L.filter(function (l) { return l.id === TS.lec; });
  return L;
}

function vTests() {
  var box = $('jt-b') || $('view');
  var d = getData();
  var subs = knownSubjects().filter(function (s) { return d.lectures.some(function (l) { return l.subject === s; }); });
  if (!TS.sub || subs.indexOf(TS.sub) < 0) TS.sub = subs[0] || null;
  if (!TS.lec || !d.lectures.some(function (l) { return l.id === TS.lec; })) TS.lec = d.lectures[0] && d.lectures[0].id;
  if (!TS.level) TS.level = 'exam';
  if (!TS.focus) TS.focus = 'all';

  var seg = [['subject', 'حسب المادة'], ['lecture', 'حسب المحاضرة'], ['random', 'عشوائي']].map(function (m) {
    return '<button type="button" class="' + (TS.mode === m[0] ? 'on' : '') + '" onclick="TS.mode=\'' + m[0] + '\';vTests()">' + m[1] + '</button>';
  }).join('');

  var scope = TS.mode === 'subject'
    ? '<div class="modes">' + subs.map(function (s) { return '<button type="button" class="pill ' + (TS.sub === s ? 'on' : '') + '" onclick="TS.sub=decodeURIComponent(\'' + ea(s) + '\');vTests()">' + esc(s) + '</button>'; }).join('') + '</div>'
    : TS.mode === 'lecture'
      ? '<select class="in" onchange="TS.lec=this.value">' + d.lectures.map(function (l) { return '<option value="' + esc(l.id) + '" ' + (TS.lec === l.id ? 'selected' : '') + '>' + esc(l.subject) + ' — ' + esc(l.title) + '</option>'; }).join('') + '</select>'
      : '<p class="m">أسئلة مختلطة ومدقّقة من جميع موادك ومحاضراتك.</p>';

  var curLvl = TS_LEVELS.find(function (x) { return x.id === TS.level; }) || TS_LEVELS[1];
  var st = subStats();
  box.innerHTML =
    '<div class="hd"><small>محرك الامتحانات المدقَّق نصياً</small><span class="chip ok">' + d.myQuestions.length + ' سؤال محفوظ</span></div>' +
    (d.lectures.length ?
      '<div class="card"><div class="seg">' + seg + '</div>' + scope +
        '<h3>مستوى الصرامة</h3><div class="seg">' + TS_LEVELS.map(function (lv) {
          return '<button type="button" class="' + (TS.level === lv.id ? 'on' : '') + '" onclick="TS.level=\'' + lv.id + '\';vTests()">' + lv.label + '</button>';
        }).join('') + '</div>' +
        '<small style="display:block;margin:-8px 0 8px">' + curLvl.desc + '</small>' +
        '<h3>تركيز الأسئلة</h3><div class="modes" style="flex-wrap:wrap;overflow:visible">' + TS_FOCUSES.map(function (fc) {
          return '<button type="button" class="pill ' + (TS.focus === fc.id ? 'on' : '') + '" onclick="TS.focus=\'' + fc.id + '\';vTests()">' + fc.label + '</button>';
        }).join('') + '</div>' +
        '<h3>عدد الأسئلة</h3><div class="modes" style="flex-wrap:wrap;overflow:visible">' + [5, 10, 15, 20, 30].map(function (n) {
          return '<button type="button" class="pill ' + (TS.cnt === n ? 'on' : '') + '" onclick="TS.cnt=' + n + ';vTests()">' + n + '</button>';
        }).join('') + '</div>' +
        '<div class="seg"><button type="button" class="' + (TS.src === 'bank' ? 'on' : '') + '" onclick="TS.src=\'bank\';vTests()">من المحفوظة</button>' +
        '<button type="button" class="' + (TS.src === 'new' ? 'on' : '') + '" onclick="TS.src=\'new\';vTests()">توليد مدقَّق جديد</button></div>' +
        '<label class="chk"><input type="checkbox" ' + (TS.conf ? 'checked' : '') + ' onchange="TS.conf=this.checked"> وضع الدقة العلمية (قياس الثقة لرصد الأخطاء الواثقة)</label>' +
        '<button type="button" class="btn" onclick="startTest()">' + _qIcon('tests', 16) + 'ابدأ الامتحان</button></div>'
      : (typeof uiEmptyArt === 'function' ? uiEmptyArt('أضف محاضرة أولاً', 'بعد إضافة محاضراتك سيولّد المحرك أسئلة امتحانية موثّقة بالاقتباس الحرفي.') : '<div class="empty">أضف محاضرة أولاً لتبدأ الاختبارات</div>')) +
    (st.length ? '<h3>مستواك بحسب المادة</h3>' + st.map(function (s) {
      return '<div class="box"><b>' + esc(s.s) + '</b> <small>· ' + s.n + ' اختبار</small><div class="bar"><i style="width:' + s.pct + '%"></i></div><small>' + s.pct + '%</small></div>';
    }).join('') : '') +
    (d.results.length ? '<h3>آخر النتائج</h3>' + d.results.slice(-5).reverse().map(function (r) {
      return '<div class="it"><span class="grow"><b>' + esc(r.title || r.subject) + '</b><small>' + fmtDate(r.at) + ' · ' + r.correct + '/' + r.total + '</small></span><span class="tag ' + (r.pct >= 65 ? 'g' : 'w') + '">' + r.pct + '%</span></div>';
    }).join('') : '');
}

async function startTest() {
  var d = getData(), L = scopeLecs(), n = TS.cnt;
  if (!L.length) return toast('لا توجد محاضرات ضمن هذا النطاق');
  var title = TS.mode === 'subject' ? TS.sub : TS.mode === 'lecture' ? L[0].title : 'اختبار عشوائي';
  var sub = TS.mode === 'random' ? 'عشوائي' : L[0].subject;
  var pool = d.myQuestions.filter(function (q) {
    return q.lecId ? L.some(function (l) { return l.id === q.lecId; }) : (TS.mode !== 'lecture' && L.some(function (l) { return l.subject === q.subject; }));
  });
  if (TS.src === 'bank' && pool.length >= Math.min(n, 5)) return launchQuiz(title, shuffle(pool).slice(0, n), sub);
  ldShow('توليد امتحان مدقّق نصياً');
  try {
    var Ls = shuffle(L).slice(0, Math.min(n, 3)), per = Math.ceil(n / Ls.length), qs = [], lastErr = null;
    for (var i = 0; i < Ls.length && qs.length < n; i++) {
      ldSet((i / Ls.length) * 100, Ls[i].title);
      if (Ls[i].pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
        await VisionOcr.ensureText(Ls[i], 'all', function (p, m) { ldSet(((i + p / 100) / Ls.length) * 85, m); });
      }
      try {
        if (typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) await VisionOcr.ensureText(Ls[i], 'all', function (p, m) { ldSet((i / Ls.length) * 100 + (p / Ls.length) * 0.5, m); });
        qs = qs.concat((await genQs(Ls[i], per, null, { level: TS.level, focus: TS.focus })).slice(0, per));
      } catch (e2) { lastErr = e2; }
    }
    if (!qs.length) throw lastErr || new Error('لا توجد نصوص كافية لتوليد أسئلة');
    qs = shuffle(qs).slice(0, n);
    d.myQuestions = d.myQuestions.concat(qs);
    await persistData();
    ldHide();
    launchQuiz(title, qs, sub);
  } catch (e) { ldHide(); toast(e.message); }
}
