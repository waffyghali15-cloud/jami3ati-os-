/* ============================================================================
   بطاقات المراجعة الذكية (FSRS) — توليد يغطي كامل المحاضرة + زر خروج
============================================================================ */
var RV = { q: [], i: 0, f: 0, on: 0, n: 0, gain: 0 };

function cCards() {
  var box = $('jt-b') || $('view');
  var d = getData();

  if (RV.on) {
    var c = RV.q[RV.i];
    if (!c) {
      RV.on = 0;
      box.innerHTML = '<div class="card" style="text-align:center"><div style="font-size:42px">🎉</div><b>أنهيت المراجعة</b><br><small>' + RV.n + ' بطاقة · +' + RV.gain + ' XP</small></div>' +
        '<button type="button" class="btn" onclick="cCards()">رجوع للبطاقات</button>';
      return;
    }
    box.innerHTML =
      '<div class="hd"><small>' + (RV.i + 1) + ' / ' + RV.q.length + ' · ' + esc(c.subject || '') + '</small>' +
      '<button type="button" class="tb-btn danger" onclick="rvExit()">✕ إنهاء المراجعة</button></div>' +
      '<div class="bar"><i style="width:' + (RV.i / RV.q.length * 100) + '%"></i></div>' +
      '<div class="jt-fl">' + esc(RV.f ? c.a : c.q) + '</div>' +
      (RV.f ? '<div class="jt-rt">' + [['نسيت', 1], ['صعب', 2], ['جيد', 3], ['سهل', 4]].map(function (r) {
        var c2 = Object.assign({}, c);
        return '<button type="button" onclick="rvRate(' + r[1] + ')">' + r[0] + '<small>' + fmtDays(fsrsNext(c2, r[1])) + '</small></button>';
      }).join('') + '</div>' : '<button type="button" class="btn" onclick="RV.f=1;cCards()">أظهر الجواب</button>');
    return;
  }

  var due = dueCards().length, ls = d.lectures;
  box.innerHTML =
    '<div class="stat3"><div><b>' + due + '</b>مستحقة الآن</div><div><b>' + d.cards.length + '</b>كل البطاقات</div><div><b>' + d.revN + '</b>تمت مراجعتها</div></div>' +
    '<button type="button" class="btn" ' + (due ? '' : 'disabled') + ' onclick="rvStart()">ابدأ المراجعة</button>' +
    '<p class="m" style="margin-top:6px">كل بطاقة تعود في الوقت الأمثل قبل النسيان (FSRS).</p>' +
    '<h3>توليد بطاقات من محاضرة كاملة</h3>' +
    '<div class="card">' +
      '<select class="in" id="cg-l" style="margin-bottom:8px">' + ls.map(function (l) { return '<option value="' + l.id + '">' + esc(l.title) + '</option>'; }).join('') + '</select>' +
      '<select class="in" id="cg-n" style="margin-bottom:8px"><option>5</option><option selected>10</option><option>15</option><option>20</option></select>' +
      '<button type="button" class="btn g" ' + (ls.length ? '' : 'disabled') + ' onclick="rvGen()">✨ ولّد بطاقات شاملة</button>' +
    '</div>' +
    '<button type="button" class="btn g" onclick="cdForm()">＋ إضافة بطاقة يدوية</button>' +
    '<h3>تصفّح وإدارة البطاقات (' + d.cards.length + ')</h3>' +
    '<input class="in" id="cd-search" placeholder="🔍 ابحث في البطاقات أو المادة…" value="' + esc(RV.qStr || '') + '" oninput="RV.qStr=this.value;cdDrawList()" style="margin-bottom:8px">' +
    '<div id="cd-list"></div>';
  cdDrawList();
}

function cdDrawList() {
  var host = $('cd-list');
  if (!host) return;
  var d = getData(), nq = norm(RV.qStr || '');
  var items = d.cards.filter(function (c) {
    return !nq || norm((c.subject || '') + ' ' + (c.q || '') + ' ' + (c.a || '')).indexOf(nq) > -1;
  }).slice(0, 60);
  host.innerHTML = items.length ? items.map(function (c) {
    var isDue = cardDueMs(c) <= Date.now();
    return '<div class="it">' +
      '<span class="grow"><b>' + esc(String(c.q || '').slice(0, 80)) + '</b>' +
      '<small>' + esc(c.subject || 'عام') + (isDue ? ' · مستحقة الآن' : ' · بعد ' + fmtDays((cardDueMs(c) - Date.now()) / 864e5)) + '</small></span>' +
      '<button type="button" class="del" onclick="cdDel(\'' + esc(c.id || '') + '\')">🗑</button></div>';
  }).join('') : '<div class="box"><small>لا بطاقات مطابقة.</small></div>';
}

function cdDel(id) {
  if (!id) return;
  openConfirmModal({
    title: 'حذف البطاقة',
    message: 'هل تريد حذف هذه البطاقة نهائياً؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var d = getData();
      if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete('card', id);
      d.cards = d.cards.filter(function (c) { return c.id !== id; });
      persistData();
      cCards();
    }
  });
}

function rvExit() {
  openConfirmModal({
    title: 'إنهاء جلسة المراجعة',
    message: 'هل تريد الخروج من جلسة المراجعة الآن؟ تم حفظ البطاقات التي راجعتها.',
    confirmText: 'خروج',
    cancelText: 'متابعة',
    onConfirm: function () { RV.on = 0; cCards(); }
  });
}

function rvStart() {
  RV.q = dueCards().slice().sort(function (a, b) { return cardDueMs(a) - cardDueMs(b); }).slice(0, 30);
  RV.i = 0; RV.f = 0; RV.on = 1; RV.n = 0; RV.gain = 0; RV.rq = {};
  cCards();
}

function rvRate(r) {
  var c = RV.q[RV.i], d = getData();
  fsrsNext(c, r);
  delete c._rq;
  d.revN++; RV.n++; RV.gain += 5;
  RV.rq = RV.rq || {};
  var rk = c.id || (c.q || '');
  if (r === 1 && !RV.rq[rk]) { RV.rq[rk] = 1; RV.q.push(c); }
  bump(1);
  persistData();
  RV.i++; RV.f = 0;
  cCards();
}

function cdForm() {
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>بطاقة جديدة</b></div>' +
    '<div class="ov-body">' +
      fld('المادة', '<input class="in" id="cd-s" list="cd-sl"><datalist id="cd-sl">' + subjectOptions() + '</datalist>') +
      fld('السؤال', '<textarea class="in" id="cd-q"></textarea>') +
      fld('الجواب', '<textarea class="in" id="cd-a"></textarea>') +
      '<button type="button" class="btn" onclick="cdSave()">حفظ البطاقة</button>' +
    '</div>'
  );
}

function cdSave() {
  var q = $('cd-q').value.trim(), a = $('cd-a').value.trim();
  if (!q || !a) return toast('املأ السؤال والجواب');
  getData().cards.push({ id: uid(), subject: $('cd-s').value.trim(), q: q, a: a, s: 0.5, d: 5, reps: 0, lapses: 0, due: Date.now() });
  persistData().then(function () { forceCloseOv(); toast('أُضيفت البطاقة ✓'); cCards(); });
}

/* أخذ عينات متوازنة من كامل صفحات المحاضرة بدل قصّ أول 6000 حرف فقط */
async function rvGen() {
  var d = getData();
  var l = d.lectures.find(function (x) { return x.id === $('cg-l').value; });
  var n = +$('cg-n').value;
  if (!l) return;
  ldShow('توليد بطاقات من كامل المحاضرة');
  var pg = lecPages(l).filter(function (p) { return (p.text || '').length > 20; });
  var chunks = [], cur = '', out = [];
  pg.forEach(function (p) {
    if (cur.length + p.text.length > 5500 && cur) { chunks.push(cur); cur = ''; }
    cur += '\n[صفحة ' + p.n + ']\n' + p.text;
  });
  if (cur) chunks.push(cur);
  if (chunks.length > 3) {
    var st = chunks.length / 3, picked = [];
    for (var i = 0; i < 3; i++) picked.push(chunks[Math.floor(i * st)]);
    chunks = picked;
  }

  for (var idx = 0; idx < chunks.length; idx++) {
    var k = Math.max(1, Math.ceil(n / chunks.length));
    ldSet((idx / chunks.length) * 90, 'تحليل الجزء ' + (idx + 1) + ' من ' + chunks.length);
    try {
      var raw = await callGroqMessages([
        { role: 'system', content: 'من نص المحاضرة فقط اصنع ' + k + ' بطاقات مراجعة قصيرة: سؤال مباشر وجواب موجز دقيق. JSON فقط: [{"q":"","a":""}]' },
        { role: 'user', content: chunks[idx] }
      ], 0.3, Math.min(2500, 140 * k + 300), { cache: 1 });
      salvageJsonObjects(raw).forEach(function (x) {
        if (x && x.q && x.a) out.push({ q: String(x.q), a: String(x.a) });
      });
    } catch (e) {}
  }

  if (out.length < n) {
    localQs(l, pg, n - out.length).forEach(function (x) { out.push({ q: x.q, a: x.o[x.a] + '\n' + x.e }); });
  }
  out.slice(0, n).forEach(function (x) {
    d.cards.push({ id: uid(), subject: l.subject, lecId: l.id, q: x.q, a: x.a, s: 0.5, d: 5, reps: 0, lapses: 0, due: Date.now() });
  });
  ldHide();
  persistData();
  toast('✨ تمت إضافة ' + Math.min(n, out.length) + ' بطاقة');
  cCards();
}
