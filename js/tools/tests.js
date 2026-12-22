/* ============================================================================
   محرك الاختبارات والأسئلة (توليد ذكي + مولّد محلي احتياطي + تأكيد الخروج من الاختبار)
============================================================================ */
var QUIZ = null;
var TS = { mode: 'subject', sub: null, lec: null, cnt: 10, src: 'bank' };

var _AR_SW = /^(هذا|هذه|ذلك|التي|الذي|الذين|عندما|حيث|وذلك|كذلك|أيضا|أيضاً|والتي|والذي|عليها|منها|فيها|لديه|بينما|كانت|يمكن|يكون|تكون|بعض|جميع|خلال|بحيث|لذلك)$/;

function localQs(l, pages, k) {
  var S = [];
  pages.forEach(function (p) {
    String(p.text || '').split(/[.؟!؛\n]+/).forEach(function (x) {
      x = x.trim();
      if (x.length < 35 || x.length > 230) return;
      var w = x.split(/[\s،,:()«»"]+/).filter(function (z) {
        return z.length >= 5 && z.length <= 14 && !/\d/.test(z) && !_AR_SW.test(z);
      });
      if (w.length < 3) return;
      w.sort(function (a, b) { return b.length - a.length; });
      var sc = (/(هو|هي|يعرف|تعرف|يسمى|تسمى|تعريف|عبارة عن|يتكون|تتكون|أهمية|وظيفة|يهدف|يعتبر|تعتبر|مصطلح)/.test(x) ? 2 : 0) + (/\d/.test(x) ? 1 : 0);
      S.push({ s: x, a: w[0], n: p.n, sc: sc, r: Math.random() });
    });
  });
  var pool = S.map(function (x) { return x.a; }).filter(function (a, i, A) { return A.indexOf(a) === i; });
  S.sort(function (a, b) { return b.sc - a.sc || a.r - b.r; });
  var out = [];
  for (var i = 0; i < S.length && out.length < k; i++) {
    var x = S[i];
    var ds = shuffle(pool.filter(function (a) { return a !== x.a && Math.abs(a.length - x.a.length) <= 4; })).slice(0, 3);
    if (ds.length < 3) ds = shuffle(pool.filter(function (a) { return a !== x.a; })).slice(0, 3);
    if (ds.length < 3) continue;
    var o = shuffle(ds.concat([x.a]));
    var blanked = x.s.replace(new RegExp('(^|[\\s،,:()«»"])' + x.a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[\\s،,:()«»".؟!؛])'), '$1_____');
    if (blanked === x.s) blanked = x.s.replace(x.a, '_____');
    out.push({
      q: 'أكمل الفراغ: «' + blanked + '»',
      o: o,
      a: o.indexOf(x.a),
      e: 'من نص المحاضرة: ' + x.s,
      imp: x.sc >= 2 ? 3 : x.sc ? 2 : 1,
      pg: x.n,
      t: l.title,
      src: 'local'
    });
  }
  return out;
}

async function genQs(l, n, onP) {
  var _csRe = /الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi;
  var Pg = lecPages(l).filter(function (p) { return String(p.text || '').replace(_csRe, '').trim().length > 20; });
  var ch = [], c = [], len = 0, all = [], bad = null;
  Pg.forEach(function (p) {
    if (len + p.text.length > 7000 && c.length) { ch.push(c); c = []; len = 0; }
    c.push(p);
    len += p.text.length;
  });
  if (c.length) ch.push(c);
  if (ch.length > 3) {
    var st = ch.length / 3, pk = [];
    for (var i = 0; i < 3; i++) pk.push(ch[Math.floor(i * st)]);
    ch = pk;
  }
  var sz = ch.map(function (s) { return s.reduce(function (b, p) { return b + p.text.length; }, 0); });
  var tot = sz.reduce(function (a, b) { return a + b; }, 0) || 1;

  var hlCtx = (typeof getLectureHighlightedContext === 'function') ? getLectureHighlightedContext(l, 2200) : { count: 0, text: '' };
  var hlInstr = hlCtx.count ? ' أعطِ الأولوية القصوى لتوليد أسئلة من المقاطع والملاحظات التي علّمها الطالب بنفسه (خصوصاً المصنّفة امتحاني/خطير ومهم).' : '';

  for (var idx = 0; idx < ch.length; idx++) {
    var k = Math.max(1, Math.min(12, Math.round(n * sz[idx] / tot)));
    if (onP) onP(idx, ch.length);
    var txt = (idx === 0 && hlCtx.text ? (hlCtx.text + '\n\n') : '') + ch[idx].map(function (p) { return '[صفحة ' + p.n + ']\n' + p.text; }).join('\n\n');
    try {
      var raw = await callGroqMessages([
        { role: 'system', content: 'أنت أستاذ جامعي صارم. من نص محاضرة «' + l.title + '» (' + l.subject + ') فقط ولّد ' + k + ' أسئلة اختيار من متعدد صعبة تتطلب فهماً وتحليلاً، بمموّهات قوية، دون أي معلومة من خارج النص.' + hlInstr + ' imp: 3 الأهم، 2 مهم، 1 محتمل. أرجع JSON فقط: [{"q":"","o":["","","",""],"a":0,"e":"تعليل من النص","imp":3,"pg":1,"t":"الموضوع"}]' },
        { role: 'user', content: txt }
      ], 0.4, Math.min(3800, 260 * k + 400), { cache: hlCtx.count ? 0 : 1 });
      salvageJsonObjects(raw).forEach(function (x) {
        if (!x || !x.q || !Array.isArray(x.o) || x.o.length < 3) return;
        var a = parseInt(x.a, 10);
        if (!(a >= 0 && a < x.o.length)) return;
        all.push({
          id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
          q: String(x.q), o: x.o.map(String), a: a, e: String(x.e || ''),
          imp: Math.min(3, Math.max(1, parseInt(x.imp, 10) || 2)), pg: x.pg, t: String(x.t || '')
        });
      });
    } catch (e) { bad = e; }
  }
  var loc = 0;
  if (all.length < n) {
    localQs(l, Pg, n - all.length).forEach(function (x) {
      all.push({
        id: uid(), lecId: l.id, subject: l.subject, lec: l.title,
        q: x.q, o: x.o, a: x.a, e: x.e, imp: x.imp, pg: x.pg, t: x.t, src: 'local'
      });
      loc++;
    });
  }
  if (!all.length) throw new Error(bad ? bad.message : 'النص قصير جداً لتوليد أسئلة');
  if (loc && bad) toast('⚠️ ' + loc + ' سؤال من المولّد المحلي (الذكاء غير متاح)', 4500);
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

function launchQuiz(title, list, sub) {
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
  QUIZ = { title: title, sub: sub || title, qs: qs, idx: 0, ans: [], conf: [], useConf: !!TS.conf, pendAns: null, t: qs.length * 75, tId: null };
  QUIZ.tId = setInterval(function () {
    if (!QUIZ) return;
    QUIZ.t--;
    var e = $('q-tm');
    if (e) e.textContent = '⏱ ' + fmtT(QUIZ.t);
    if (QUIZ.t <= 0) finishQuiz();
  }, 1000);
  renderNav();
  renderQuizQ();
}

function renderQuizQ() {
  var q = QUIZ.qs[QUIZ.idx], n = QUIZ.qs.length, a = QUIZ.ans[QUIZ.idx], done = a !== undefined;
  var imp = { 3: 'الأهم', 2: 'مهم', 1: 'محتمل' }[q.imp];
  setTopbar(
    'اختبار (' + (QUIZ.idx + 1) + '/' + n + ')',
    '<button type="button" class="tb-btn danger" onclick="confirmLeaveQuiz(function(){killQuiz();vTests()})">✕ خروج</button>',
    '<span class="tm" id="q-tm">⏱ ' + fmtT(QUIZ.t) + '</span>'
  );
  $('view').innerHTML =
    '<div class="dots">' + QUIZ.qs.map(function (_, i) {
      return '<i class="' + (QUIZ.ans[i] !== undefined ? (QUIZ.ans[i] === QUIZ.qs[i].a ? 'd' : 'w') : i === QUIZ.idx ? 'c' : '') + '"></i>';
    }).join('') + '</div>' +
    '<p class="m">' + esc(q.lec || QUIZ.title) + (imp ? ' <span class="tag i' + q.imp + '">' + imp + '</span>' : '') + '</p>' +
    '<p class="q-text">' + esc(q.q) + '</p>' +
    q.o.map(function (o, i) {
      var cls = done ? (i === q.a ? 'ok' : (i === a ? 'bad' : '')) : (QUIZ.pendAns === i ? 'on' : '');
      var sty = (!done && QUIZ.pendAns === i) ? ' style="border-color:var(--b);background:var(--c2)"' : '';
      return '<button type="button" class="opt ' + cls + '"' + sty + ' ' + (done ? 'disabled' : '') + ' onclick="pickAns(' + i + ')">' + esc(o) + '</button>';
    }).join('') +
    ((!done && QUIZ.useConf && QUIZ.pendAns !== null) ?
      '<div class="card" style="margin-top:8px"><small style="display:block;margin-bottom:6px"><b>🧠 ما مدى ثقتك بهذه الإجابة؟</b> (لرصد الأخطاء الواثقة)</small>' +
        '<div class="row">' +
          '<button type="button" class="btn g sm" onclick="confirmConf(1)">🎲 تخمين</button>' +
          '<button type="button" class="btn g sm" onclick="confirmConf(2)">🤔 متردد</button>' +
          '<button type="button" class="btn sm" onclick="confirmConf(3)">💯 متأكد</button>' +
        '</div></div>' : '') +
    (done ?
      '<div class="exp">' + (a === q.a ? '✅ صحيح' : '❌ الصحيح: ' + esc(q.o[q.a])) +
        (q.e ? '<br>💡 ' + esc(q.e) : '') + (q.pg ? '<br><small>📄 صفحة ' + q.pg + '</small>' : '') +
      '</div>' +
      '<button type="button" class="btn" onclick="if(QUIZ.idx>=QUIZ.qs.length-1)finishQuiz();else{QUIZ.idx++;QUIZ.pendAns=null;renderQuizQ()}">' + (QUIZ.idx >= n - 1 ? 'إنهاء وعرض النتيجة' : 'السؤال التالي') + '</button>' : '');
}

function pickAns(i) {
  if (!QUIZ || QUIZ.ans[QUIZ.idx] !== undefined) return;
  if (QUIZ.useConf) { QUIZ.pendAns = i; renderQuizQ(); return; }
  QUIZ.ans[QUIZ.idx] = i;
  renderQuizQ();
}

function confirmConf(lvl) {
  if (!QUIZ || QUIZ.pendAns === null || QUIZ.ans[QUIZ.idx] !== undefined) return;
  QUIZ.conf[QUIZ.idx] = lvl;
  QUIZ.ans[QUIZ.idx] = QUIZ.pendAns;
  QUIZ.pendAns = null;
  renderQuizQ();
}

function finishQuiz() {
  if (!QUIZ) return;
  clearInterval(QUIZ.tId);
  var Q = QUIZ;
  var ok = Q.qs.filter(function (q, i) { return Q.ans[i] === q.a; }).length;
  var answered = Q.ans.filter(function (x) { return x !== undefined; }).length;
  var pct = Math.round((ok / Q.qs.length) * 100);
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
    '<button type="button" class="tb-btn" onclick="render()">← رجوع</button>',
    '<button type="button" class="tb-btn danger" onclick="go(\'home\')">✕ خروج</button>'
  );
  $('view').innerHTML =
    '<div class="card" style="text-align:center"><h2>النتيجة النهائية</h2><div class="score-big">' + pct + '%</div><small>' + ok + ' من ' + Q.qs.length + ' · ' + esc(Q.title) + '</small></div>' +
    (Q.useConf ? '<div class="stat3"><div><b>' + blindSpots.length + '</b>أخطاء واثقة</div><div><b>' + luckyGuesses.length + '</b>صواب بالتخمين</div><div><b>' + (ok - luckyGuesses.length) + '</b>إتقان حقيقي</div></div>' : '') +
    (loggedErrs ? '<div class="box" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><small>حُفظ <b>' + loggedErrs + '</b> خطأ تلقائياً في دفتر أخطائي</small><button type="button" class="pill" style="flex:none" onclick="openErrorLog()">افتح الدفتر</button></div>' : '') +
    (blindSpots.length ? '<div class="card" style="border-inline-start:4px solid var(--bad)"><b>نقاط العمى المعرفي (كنت متأكداً وأخطأت):</b>' + blindSpots.map(function (q) { return '<div style="margin-top:6px"><small><b>' + esc(q.q) + '</b><br>الصحيح: ' + esc(q.o[q.a]) + '</small></div>'; }).join('') + '</div>' : '') +
    (wr.length ? '<h3>مراجعة الأخطاء</h3>' + wr.map(function (q) {
      return '<div class="card"><p class="q-text" style="font-size:14px">' + esc(q.q) + '</p><div class="exp">✅ ' + esc(q.o[q.a]) + (q.e ? '<br>💡 ' + esc(q.e) : '') + '</div></div>';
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

  var seg = [['subject', 'حسب المادة'], ['lecture', 'حسب المحاضرة'], ['random', 'عشوائي']].map(function (m) {
    return '<button type="button" class="' + (TS.mode === m[0] ? 'on' : '') + '" onclick="TS.mode=\'' + m[0] + '\';vTests()">' + m[1] + '</button>';
  }).join('');

  var scope = TS.mode === 'subject'
    ? '<div class="modes">' + subs.map(function (s) { return '<button type="button" class="pill ' + (TS.sub === s ? 'on' : '') + '" onclick="TS.sub=decodeURIComponent(\'' + ea(s) + '\');vTests()">' + esc(s) + '</button>'; }).join('') + '</div>'
    : TS.mode === 'lecture'
      ? '<select class="in" onchange="TS.lec=this.value">' + d.lectures.map(function (l) { return '<option value="' + esc(l.id) + '" ' + (TS.lec === l.id ? 'selected' : '') + '>' + esc(l.subject) + ' — ' + esc(l.title) + '</option>'; }).join('') + '</select>'
      : '<p class="m">أسئلة مختلطة من جميع موادك ومحاضراتك.</p>';

  var st = subStats();
  box.innerHTML =
    '<div class="hd"><small>بنك الأسئلة</small><span class="chip">' + d.myQuestions.length + ' سؤال محفوظ</span></div>' +
    (d.lectures.length ?
      '<div class="card"><div class="seg">' + seg + '</div>' + scope +
        '<h3>عدد الأسئلة</h3><div class="modes">' + [5, 10, 15, 20, 30].map(function (n) {
          return '<button type="button" class="pill ' + (TS.cnt === n ? 'on' : '') + '" onclick="TS.cnt=' + n + ';vTests()">' + n + '</button>';
        }).join('') + '</div>' +
        '<div class="seg"><button type="button" class="' + (TS.src === 'bank' ? 'on' : '') + '" onclick="TS.src=\'bank\';vTests()">من المحفوظة</button>' +
        '<button type="button" class="' + (TS.src === 'new' ? 'on' : '') + '" onclick="TS.src=\'new\';vTests()">توليد جديد</button></div>' +
        '<label class="chk"><input type="checkbox" ' + (TS.conf ? 'checked' : '') + ' onchange="TS.conf=this.checked"> وضع الدقة العلمية (قياس الثقة لرصد الأخطاء الواثقة)</label>' +
        '<button type="button" class="btn" onclick="startTest()">ابدأ الاختبار</button></div>'
      : '<div class="empty"><span class="big">📝</span>أضف محاضرة أولاً لتبدأ الاختبارات</div>') +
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
  ldShow('توليد اختبار جديد');
  try {
    var Ls = shuffle(L).slice(0, Math.min(n, 3)), per = Math.ceil(n / Ls.length), qs = [];
    for (var i = 0; i < Ls.length && qs.length < n; i++) {
      ldSet((i / Ls.length) * 100, Ls[i].title);
      if (Ls[i].pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
        await VisionOcr.ensureText(Ls[i], 'all', function (p, m) { ldSet(((i + p / 100) / Ls.length) * 85, m); });
      }
      qs = qs.concat((await genQs(Ls[i], per)).slice(0, per));
    }
    qs = shuffle(qs).slice(0, n);
    d.myQuestions = d.myQuestions.concat(qs);
    await persistData();
    ldHide();
    launchQuiz(title, qs, sub);
  } catch (e) { ldHide(); toast('❌ ' + e.message); }
}
