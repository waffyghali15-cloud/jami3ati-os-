/* ============================================================================
   دفتر أخطائي التلقائي (v64)
   - يلتقط تلقائياً كل خطأ في الاختبارات (وخصوصاً الأخطاء الواثقة / العمى المعرفي)
   - يدعم التصفية حسب المادة/الحالة، التحويل لبطاقة FSRS، وإعادة اختبار الأخطاء
   - يُزامَن تلقائياً ضمن student_state.stats.errorLog بدون ترحيل قاعدة البيانات
============================================================================ */
var _errSubj = '';
var _errFilter = 'open'; // 'open' | 'blind' | 'resolved' | 'all'

function _errKey(qText, subject) {
  return norm(String(subject || '')).trim() + '|' + norm(String(qText || '')).replace(/\s+/g, ' ').trim().slice(0, 140);
}

function errList() {
  var d = getData();
  if (!Array.isArray(d.errorLog)) d.errorLog = [];
  return d.errorLog;
}

function errRecord(entry) {
  if (!entry || !entry.q) return null;
  var list = errList();
  var subj = String(entry.subject || '').trim() || 'عام';
  var qText = String(entry.q || '').trim();
  var opts = Array.isArray(entry.o) ? entry.o.slice() : (Array.isArray(entry.options) ? entry.options.slice() : []);
  var ansIdx = entry.a != null ? parseInt(entry.a, 10) : parseInt(entry.answer, 10);
  if (isNaN(ansIdx)) ansIdx = 0;
  var userIdx = entry.userAns != null ? parseInt(entry.userAns, 10) : -1;
  var key = _errKey(qText, subj);
  var now = Date.now();
  var isBlind = !!entry.blindSpot || (+entry.conf === 3);

  var existing = list.find(function (x) { return x && _errKey(x.q, x.subject) === key; });
  if (existing) {
    existing.wrongCount = (+existing.wrongCount || 1) + 1;
    existing.lastWrongAt = now;
    existing.resolved = false;
    existing.rightStreak = 0;
    existing.userAns = userIdx >= 0 && opts[userIdx] ? String(opts[userIdx]) : (entry.userAnsText || existing.userAns || '');
    if (isBlind) existing.blindSpot = true;
    if (entry.e || entry.explanation) existing.e = String(entry.e || entry.explanation);
    if (opts.length) { existing.o = opts; existing.a = ansIdx; }
    if (entry.pg) existing.pg = +entry.pg;
    if (entry.lec) existing.lec = String(entry.lec);
    persistData();
    return existing;
  }

  var rec = {
    id: uid(),
    subject: subj,
    lec: String(entry.lec || entry.t || '').trim(),
    pg: +entry.pg || 0,
    q: qText,
    o: opts,
    a: ansIdx,
    correctText: (opts[ansIdx] != null ? String(opts[ansIdx]) : String(entry.correctText || '')),
    userAns: (userIdx >= 0 && opts[userIdx] != null) ? String(opts[userIdx]) : String(entry.userAnsText || ''),
    e: String(entry.e || entry.explanation || '').trim(),
    wrongCount: 1,
    blindSpot: isBlind,
    resolved: false,
    rightStreak: 0,
    createdAt: now,
    lastWrongAt: now
  };
  list.push(rec);
  if (list.length > 400) {
    // احتفظ بالأخطاء المفتوحة والواثقة والأحدث عند الوصول للحد الأقصى
    list.sort(function (x, y) {
      var sx = (x.resolved ? 0 : 2) + (x.blindSpot ? 1 : 0);
      var sy = (y.resolved ? 0 : 2) + (y.blindSpot ? 1 : 0);
      return (sy - sx) || ((+y.lastWrongAt || 0) - (+x.lastWrongAt || 0));
    });
    getData().errorLog = list.slice(0, 400);
  }
  persistData();
  return rec;
}

function errResolveMatching(qText, subject) {
  var list = errList();
  var key = _errKey(qText, subject);
  var found = list.find(function (x) { return x && !x.resolved && _errKey(x.q, x.subject) === key; });
  if (!found) return false;
  found.rightStreak = (+found.rightStreak || 0) + 1;
  found.resolved = true;
  found.resolvedAt = Date.now();
  persistData();
  return true;
}

function errMarkResolved(id, resolved) {
  var rec = errList().find(function (x) { return x.id === id; });
  if (!rec) return null;
  rec.resolved = !!resolved;
  if (rec.resolved) rec.resolvedAt = Date.now();
  persistData();
  return rec;
}

function errDelete(id) {
  var d = getData();
  d.errorLog = errList().filter(function (x) { return x.id !== id; });
  persistData();
}

function errConvertToCard(id) {
  var rec = errList().find(function (x) { return x.id === id; });
  if (!rec) return null;
  var d = getData();
  if (!Array.isArray(d.cards)) d.cards = [];
  var ans = (rec.correctText || (rec.o && rec.o[rec.a]) || '') + (rec.e ? '\n\n' + rec.e : '');
  var exists = d.cards.some(function (c) { return norm(c.q) === norm(rec.q) && c.subject === rec.subject; });
  if (exists) return { duplicate: true };
  var card = {
    id: uid(),
    subject: rec.subject,
    q: rec.q,
    a: ans.trim() || 'راجع المحاضرة',
    s: 0.4,
    d: rec.blindSpot ? 7.0 : 6.0,
    stability: 0.4,
    difficulty: rec.blindSpot ? 7.0 : 6.0,
    reps: 0,
    lapses: 1,
    due: Date.now()
  };
  d.cards.push(card);
  rec.cardAdded = true;
  persistData();
  return { card: card };
}

function errRenameSubject(oldName, newName) {
  errList().forEach(function (x) { if (x && x.subject === oldName) x.subject = newName; });
}

function errFiltered(opts) {
  opts = opts || {};
  var subj = opts.subject || '';
  var filter = opts.filter || 'all';
  return errList().filter(function (x) {
    if (!x) return false;
    if (subj && x.subject !== subj) return false;
    if (filter === 'open') return !x.resolved;
    if (filter === 'blind') return !x.resolved && !!x.blindSpot;
    if (filter === 'resolved') return !!x.resolved;
    return true;
  }).slice().sort(function (a, b) {
    if (!a.resolved !== !b.resolved) return a.resolved ? 1 : -1;
    if (!!a.blindSpot !== !!b.blindSpot) return a.blindSpot ? -1 : 1;
    return ((+b.wrongCount || 1) - (+a.wrongCount || 1)) || ((+b.lastWrongAt || 0) - (+a.lastWrongAt || 0));
  });
}

function errStats() {
  var list = errList();
  var open = 0, blind = 0, resolved = 0;
  list.forEach(function (x) {
    if (!x) return;
    if (x.resolved) resolved++;
    else { open++; if (x.blindSpot) blind++; }
  });
  return { total: list.length, open: open, blind: blind, resolved: resolved };
}

function errOpenQuiz() {
  var pool = errFiltered({ subject: _errSubj, filter: _errFilter === 'resolved' ? 'all' : _errFilter }).filter(function (x) {
    return Array.isArray(x.o) && x.o.length >= 2 && x.a >= 0 && x.a < x.o.length;
  });
  if (!pool.length) return toast('لا توجد أسئلة اختيار من متعدد ضمن هذه التصفية');
  var qs = pool.slice(0, 20).map(function (x) {
    return { q: x.q, o: x.o.slice(), a: x.a, e: x.e || '', pg: x.pg || 0, t: x.lec || x.subject, src: 'errorLog' };
  });
  launchQuiz('إعادة اختبار أخطائي' + (_errSubj ? ' — ' + _errSubj : ''), qs, _errSubj || 'عشوائي');
}

function errUiCard(id) {
  var res = errConvertToCard(id);
  if (!res) return;
  if (res.duplicate) toast('البطاقة موجودة مسبقاً في FSRS');
  else { toast('تم تحويل الخطأ إلى بطاقة مراجعة FSRS ✓'); cErrorLog(); }
}

function errUiToggle(id, resolved) {
  errMarkResolved(id, resolved);
  toast(resolved ? 'أحسنت! تم تعليم الخطأ كمتقن ✓' : 'تمت إعادة فتح الخطأ للمراجعة');
  cErrorLog();
}

function errUiDel(id) {
  errDelete(id);
  toast('تم حذف الخطأ من الدفتر');
  cErrorLog();
}

function openErrorLog(subjPreset) {
  _errSubj = subjPreset || '';
  _errFilter = 'open';
  openTool('errors');
}

function openErrManualEditor() {
  openOv(
    '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>تسجيل خطأ أو سؤال صعب</b></div>' +
    '<div class="ov-body">' +
      fld('المادة *', '<input class="in" id="em-subj" list="em-dl" value="' + esc(_errSubj || '') + '" placeholder="اختر أو اكتب اسم المادة"><datalist id="em-dl">' + subjectOptions() + '</datalist>') +
      fld('السؤال أو الفكرة *', '<textarea class="in" id="em-q" rows="3" placeholder="مثال: أين يقع الصمام التاجي؟"></textarea>') +
      fld('إجابتك الخاطئة (اختياري)', '<input class="in" id="em-wrong" placeholder="ماذا أجبت خطأً؟">') +
      fld('الإجابة الصحيحة *', '<input class="in" id="em-right" placeholder="الإجابة الدقيقة من المحاضرة">') +
      fld('الشرح أو التلميح (اختياري)', '<textarea class="in" id="em-exp" rows="2" placeholder="لماذا هذا الجواب هو الصحيح؟"></textarea>') +
      '<label class="chk" style="margin:6px 0 12px"><input type="checkbox" id="em-blind"> كنت متأكداً وأخطأت (خطأ واثق / عمى معرفي)</label>' +
      '<button type="button" class="btn" onclick="errSaveManual()">' + (typeof uiIcon === 'function' ? uiIcon('check', 16) : '') + 'حفظ في دفتر أخطائي</button>' +
    '</div>'
  );
}

function errSaveManual() {
  var subj = ($('em-subj').value || '').trim() || 'عام';
  var q = ($('em-q').value || '').trim();
  var right = ($('em-right').value || '').trim();
  if (!q || !right) return toast('اكتب السؤال والإجابة الصحيحة');
  errRecord({
    subject: subj,
    q: q,
    userAnsText: ($('em-wrong').value || '').trim(),
    correctText: right,
    e: ($('em-exp').value || '').trim(),
    blindSpot: !!($('em-blind') && $('em-blind').checked)
  });
  forceCloseOv();
  toast('تم حفظ الخطأ في الدفتر ✓');
  cErrorLog();
}

function cErrorLog() {
  var box = $('jt-b') || $('view');
  if (!box) return;
  var st = errStats();
  var list = errList();
  var subjs = [];
  list.forEach(function (x) { if (x && x.subject && subjs.indexOf(x.subject) < 0) subjs.push(x.subject); });
  subjs.sort(function (a, b) { return a.localeCompare(b, 'ar'); });

  var items = errFiltered({ subject: _errSubj, filter: _errFilter });

  var cardsHtml = items.length ? items.map(function (x) {
    var rightTxt = x.correctText || (x.o && x.o[x.a]) || '';
    return '<div class="card err-card' + (x.blindSpot && !x.resolved ? ' blind' : (x.resolved ? ' resolved' : '')) + '">' +
      '<div class="hd" style="margin-bottom:6px">' +
        '<div class="row-wrap" style="gap:5px">' +
          '<span class="chip">' + esc(x.subject) + '</span>' +
          (x.blindSpot && !x.resolved ? '<span class="chip bad">خطأ واثق</span>' : '') +
          (x.resolved ? '<span class="chip ok">متقن</span>' : '') +
          (x.wrongCount > 1 ? '<span class="chip warn">تكرر ×' + x.wrongCount + '</span>' : '') +
        '</div>' +
        '<small>' + fmtDate(x.lastWrongAt) + '</small>' +
      '</div>' +
      '<p class="err-q">' + esc(x.q) + '</p>' +
      (x.userAns ? '<div class="err-ans wrong"><small>إجابتك السابقة:</small> ' + esc(x.userAns) + '</div>' : '') +
      (rightTxt ? '<div class="err-ans right"><small>الإجابة الصحيحة:</small> ' + esc(rightTxt) + '</div>' : '') +
      (x.e ? '<div class="exp" style="margin:8px 0 0;font-size:12.5px">' + esc(x.e) + (x.pg ? ' <small>· ص ' + x.pg + '</small>' : '') + '</div>' : '') +
      '<div class="row-wrap" style="margin-top:10px;gap:6px">' +
        (x.resolved
          ? '<button type="button" class="pill" onclick="errUiToggle(\'' + esc(x.id) + '\',false)">إعادة للمراجعة</button>'
          : '<button type="button" class="pill ok-pill" onclick="errUiToggle(\'' + esc(x.id) + '\',true)">✓ تم فهمه</button>') +
        '<button type="button" class="pill" onclick="errUiCard(\'' + esc(x.id) + '\')">' + (x.cardAdded ? 'بطاقة مضافة' : 'تحويل لـ FSRS') + '</button>' +
        '<button type="button" class="pill bad-pill" onclick="errUiDel(\'' + esc(x.id) + '\')">حذف</button>' +
      '</div>' +
    '</div>';
  }).join('') :
    '<div class="empty">' +
      (st.total === 0
        ? 'لا توجد أخطاء مسجّلة بعد<br><small>كل سؤال تخطئ به في الاختبارات يُحفظ هنا تلقائياً — أو سجّل سؤالاً صعباً يدوياً</small>'
        : 'لا توجد أخطاء مطابقة لهذه التصفية') +
    '</div>';

  var retryCount = items.filter(function (x) {
    return !x.resolved && Array.isArray(x.o) && x.o.length >= 2 && x.a >= 0 && x.a < x.o.length;
  }).length;

  box.innerHTML =
    '<div class="kpi-strip">' +
      '<div><b style="color:var(--bad)">' + st.open + '</b>مفتوحة</div>' +
      '<div><b style="color:var(--warn)">' + st.blind + '</b>خطأ واثق</div>' +
      '<div><b style="color:var(--ok)">' + st.resolved + '</b>متقنة</div>' +
    '</div>' +
    '<div class="seg" style="margin-bottom:10px">' +
      [['open', 'مفتوحة'], ['blind', 'واثقة'], ['resolved', 'متقنة'], ['all', 'الكل']].map(function (f) {
        return '<button type="button" class="' + (_errFilter === f[0] ? 'on' : '') + '" onclick="_errFilter=\'' + f[0] + '\';cErrorLog()">' + f[1] + '</button>';
      }).join('') +
    '</div>' +
    (subjs.length > 1
      ? '<div class="row-wrap" style="margin-bottom:10px">' +
          '<button type="button" class="pill ' + (!_errSubj ? 'on' : '') + '" onclick="_errSubj=\'\';cErrorLog()">كل المواد</button>' +
          subjs.map(function (s) {
            return '<button type="button" class="pill ' + (_errSubj === s ? 'on' : '') + '" onclick="_errSubj=decodeURIComponent(\'' + ea(s) + '\');cErrorLog()">' + esc(s) + '</button>';
          }).join('') +
        '</div>'
      : '') +
    '<div class="row" style="margin-bottom:12px">' +
      (retryCount > 0 ? '<button type="button" class="btn sm" onclick="errOpenQuiz()">إعادة اختبار أخطائي (' + Math.min(20, retryCount) + ')</button>' : '') +
      '<button type="button" class="btn ' + (retryCount > 0 ? 'g' : '') + ' sm" onclick="openErrManualEditor()">＋ تسجيل خطأ</button>' +
    '</div>' +
    cardsHtml;
}

if (typeof window !== 'undefined') {
  window.errRecord = errRecord;
  window.errResolveMatching = errResolveMatching;
  window.errMarkResolved = errMarkResolved;
  window.errDelete = errDelete;
  window.errConvertToCard = errConvertToCard;
  window.errRenameSubject = errRenameSubject;
  window.errFiltered = errFiltered;
  window.errStats = errStats;
  window.openErrorLog = openErrorLog;
  window.openErrManualEditor = openErrManualEditor;
  window.cErrorLog = cErrorLog;
}
