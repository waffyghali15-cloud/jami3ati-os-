/* ============================================================================
   الدوام الأسبوعي الملوّن + عدّاد الغياب والحرمان + تقرير ساعات المذاكرة (v63)
   متوافق بالكامل مع مخطط d.weekly الحالي ومزامنة Supabase بدون ترحيل قاعدة البيانات
============================================================================ */
var ATT_DAY_SHORT = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
var _schTab = 'week';
var _schDay = (typeof Date === 'function') ? new Date().getDay() : 0;
var _schGridAll = false;
var _studyDays = 7;
var _attHistOpen = {};

function _attSvg(name, size) {
  size = size || 16;
  var paths = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    alert: '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.plus) + '</svg>';
}

/* ---------- 1. دوال البيانات النقية (قابلة للاختبار في Node VM) ---------- */
function attEnsure(subj) {
  var d = getData();
  if (!d.attendance || typeof d.attendance !== 'object') d.attendance = {};
  var k = String(subj || '').trim();
  if (!k) return { maxAbsentPct: 20, totalSessions: 14, maxAllowed: null, records: [] };
  if (!d.attendance[k] || typeof d.attendance[k] !== 'object') {
    d.attendance[k] = { maxAbsentPct: 20, totalSessions: 14, maxAllowed: null, records: [] };
  }
  var cfg = d.attendance[k];
  if (!Array.isArray(cfg.records)) cfg.records = [];
  if (!Number.isFinite(+cfg.totalSessions) || +cfg.totalSessions < 1) cfg.totalSessions = 14;
  if (!Number.isFinite(+cfg.maxAbsentPct) || +cfg.maxAbsentPct < 1) cfg.maxAbsentPct = 20;
  return cfg;
}

function attCalc(subj) {
  var d = getData();
  var k = String(subj || '').trim();
  var cfg = (d.attendance && d.attendance[k]) || { maxAbsentPct: 20, totalSessions: 14, maxAllowed: null, records: [] };
  var total = Math.max(1, Math.round(+cfg.totalSessions || 14));
  var pctLimit = Math.min(80, Math.max(1, Math.round(+cfg.maxAbsentPct || 20)));
  var manualMax = (cfg.maxAllowed != null && Number.isFinite(+cfg.maxAllowed) && +cfg.maxAllowed > 0)
    ? Math.floor(+cfg.maxAllowed)
    : null;
  var maxAllowed = manualMax || Math.max(1, Math.floor((total * pctLimit) / 100));

  var recs = Array.isArray(cfg.records) ? cfg.records : [];
  var absentCount = 0, lateCount = 0, excusedCount = 0, presentCount = 0;
  for (var i = 0; i < recs.length; i++) {
    var st = recs[i] && recs[i].status;
    if (st === 'absent') absentCount++;
    else if (st === 'late') lateCount++;
    else if (st === 'excused') excusedCount++;
    else if (st === 'present') presentCount++;
  }

  var remaining = Math.max(0, maxAllowed - absentCount);
  var pct = Math.min(100, Math.round((absentCount / Math.max(1, maxAllowed)) * 100));
  var level = 'safe';
  if (absentCount > maxAllowed) level = 'deprived';
  else if (remaining <= 1 && absentCount > 0) level = 'danger';
  else if (absentCount === maxAllowed && maxAllowed > 0) level = 'danger';
  else if (pct >= 50) level = 'warn';

  var label = level === 'deprived' ? 'تجاوز الحد' :
    (level === 'danger' ? (remaining === 0 ? 'على حافة الحرمان' : 'خطر حرمان') :
      (level === 'warn' ? 'انتبه للغياب' : 'وضعك آمن'));
  var chipCls = level === 'safe' ? 'ok' : (level === 'warn' ? 'warn' : 'bad');

  return {
    subject: k,
    total: total,
    pctLimit: pctLimit,
    manualMax: manualMax,
    maxAllowed: maxAllowed,
    absentCount: absentCount,
    lateCount: lateCount,
    excusedCount: excusedCount,
    presentCount: presentCount,
    remaining: remaining,
    pct: pct,
    level: level,
    label: label,
    chipCls: chipCls,
    records: recs.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || ((+b.at || 0) - (+a.at || 0));
    })
  };
}

function attLog(subj, status, kind, dateStr, note) {
  var k = String(subj || '').trim();
  if (!k) return null;
  var cfg = attEnsure(k);
  var valid = { absent: 1, late: 1, excused: 1, present: 1 };
  var st = valid[status] ? status : 'absent';
  var rec = {
    id: uid(),
    date: dateStr || iso(),
    status: st,
    kind: kind === 'lab' ? 'lab' : 'theory',
    note: String(note || '').trim().slice(0, 120),
    at: Date.now()
  };
  cfg.records.push(rec);
  if (cfg.records.length > 200) cfg.records = cfg.records.slice(-200);
  persistData();
  return rec;
}

function attDelRecord(subj, recId) {
  var d = getData();
  var k = String(subj || '').trim();
  if (!d.attendance || !d.attendance[k]) return;
  d.attendance[k].records = (d.attendance[k].records || []).filter(function (r) { return r.id !== recId; });
  persistData();
}

function attSetPolicy(subj, totalSessions, maxAbsentPct, maxAllowed) {
  var cfg = attEnsure(subj);
  cfg.totalSessions = Math.min(120, Math.max(1, Math.round(+totalSessions || 14)));
  cfg.maxAbsentPct = Math.min(80, Math.max(1, Math.round(+maxAbsentPct || 20)));
  if (maxAllowed === '' || maxAllowed == null || !Number.isFinite(+maxAllowed) || +maxAllowed <= 0) {
    cfg.maxAllowed = null;
  } else {
    cfg.maxAllowed = Math.min(60, Math.max(1, Math.floor(+maxAllowed)));
  }
  persistData();
  return attCalc(subj);
}

function attRenameSubject(oldName, newName) {
  var d = getData();
  if (d.attendance && d.attendance[oldName]) {
    d.attendance[newName] = d.attendance[oldName];
    delete d.attendance[oldName];
  }
  if (Array.isArray(d.studyLog)) {
    d.studyLog.forEach(function (x) { if (x && x.subject === oldName) x.subject = newName; });
  }
}

function weeklyDaySlots(dayIdx) {
  var d = getData();
  var target = +dayIdx;
  return (d.weekly || []).filter(function (w) { return +w.day === target; }).slice().sort(function (a, b) {
    return String(a.time || '').localeCompare(String(b.time || ''));
  });
}

function weeklySaveSlot(slot) {
  var d = getData();
  if (!Array.isArray(d.weekly)) d.weekly = [];
  var item = {
    id: slot.id || uid(),
    subject: String(slot.subject || '').trim(),
    day: Math.min(6, Math.max(0, parseInt(slot.day, 10) || 0)),
    time: String(slot.time || '08:00').slice(0, 5),
    end: String(slot.end || '10:00').slice(0, 5),
    hall: String(slot.hall || '').trim().slice(0, 60),
    kind: slot.kind === 'lab' ? 'lab' : 'theory',
    prof: String(slot.prof || '').trim().slice(0, 60)
  };
  var idx = d.weekly.findIndex(function (w) { return w.id === item.id; });
  if (idx >= 0) d.weekly[idx] = item;
  else d.weekly.push(item);
  persistData();
  return item;
}

function weeklyDelSlot(id) {
  var d = getData();
  if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete('weekly', id);
  d.weekly = (d.weekly || []).filter(function (w) { return w.id !== id; });
  persistData();
}

function recordStudySession(subject, minutes) {
  var min = Math.max(1, Math.round(+minutes || 0));
  if (!min) return null;
  var d = getData();
  if (!Array.isArray(d.studyLog)) d.studyLog = [];
  var entry = {
    id: uid(),
    date: iso(),
    subject: String(subject || '').trim() || 'مذاكرة عامة',
    min: min,
    at: Date.now()
  };
  d.studyLog.push(entry);
  if (d.studyLog.length > 500) d.studyLog = d.studyLog.slice(-500);
  persistData();
  return entry;
}

function studyStatsBySubject(days) {
  days = Math.max(1, Math.round(+days || 7));
  var d = getData();
  var list = Array.isArray(d.studyLog) ? d.studyLog : [];
  var cutoff = new Date();
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  var cutIso = iso(cutoff);

  var map = {}, totalMin = 0, sessions = 0, recent = [];
  for (var i = 0; i < list.length; i++) {
    var x = list[i];
    if (!x || !x.date || x.date < cutIso) continue;
    var m = Math.max(0, +x.min || 0);
    if (!m) continue;
    var sn = String(x.subject || 'مذاكرة عامة').trim() || 'مذاكرة عامة';
    if (!map[sn]) map[sn] = { subject: sn, min: 0, sessions: 0 };
    map[sn].min += m;
    map[sn].sessions += 1;
    totalMin += m;
    sessions += 1;
    recent.push(x);
  }

  var bySubject = Object.keys(map).map(function (k) {
    var row = map[k];
    return {
      subject: row.subject,
      min: row.min,
      sessions: row.sessions,
      pct: totalMin ? Math.round((row.min / totalMin) * 100) : 0
    };
  }).sort(function (a, b) { return b.min - a.min || a.subject.localeCompare(b.subject, 'ar'); });

  recent.sort(function (a, b) { return (+b.at || 0) - (+a.at || 0); });
  return { days: days, totalMin: totalMin, sessions: sessions, bySubject: bySubject, recent: recent.slice(0, 12) };
}

function subjectWeeklyMinutes(subj, days) {
  var st = studyStatsBySubject(days || 7);
  var k = String(subj || '').trim();
  var found = st.bySubject.find(function (x) { return x.subject === k; });
  return found ? found.min : 0;
}

function formatStudyDuration(min) {
  min = Math.max(0, Math.round(+min || 0));
  if (min < 60) return min + ' د';
  var h = Math.floor(min / 60), r = min % 60;
  return r ? (h + ' س ' + r + ' د') : (h + ' س');
}

function _attStatusText(st) {
  return { absent: 'غياب', late: 'تأخير', excused: 'عذر', present: 'حضور' }[st] || st;
}
function _attStatusChip(st) {
  return { absent: 'bad', late: 'warn', excused: 'info', present: 'ok' }[st] || '';
}

function _slotColor(subj) {
  if (typeof jmtSjMeta === 'function') return jmtSjMeta(subj).color;
  return '#b85332';
}

/* ---------- 2. بطاقات قابلة لإعادة الاستخدام داخل حقيبة المادة ---------- */
function renderSubjectAttendanceCard(subj) {
  var k = String(subj || '').trim();
  var ek = ea(k);
  var st = attCalc(k);
  var histKey = 'h_' + k;
  var histOpen = !!_attHistOpen[histKey];
  var remMsg = st.level === 'deprived'
    ? ('تجاوزت الحد المسموح بـ ' + (st.absentCount - st.maxAllowed) + ' غياب')
    : (st.remaining === 0
      ? 'الغياب القادم يعني الحرمان!'
      : (st.remaining === 1 ? 'متبقّي غياب واحد فقط قبل الحرمان' : 'متبقّي ' + st.remaining + ' غيابات قبل الحرمان'));

  var histHtml = '';
  if (histOpen) {
    histHtml = '<div class="att-hist">' +
      (st.records.length
        ? st.records.map(function (r) {
          return '<div class="att-hist-row">' +
            '<span class="chip ' + _attStatusChip(r.status) + '">' + _attStatusText(r.status) + '</span>' +
            '<span class="grow"><small>' + fmtDate(r.date) + ' · ' + (r.kind === 'lab' ? 'عملي' : 'نظري') + (r.note ? ' · ' + esc(r.note) : '') + '</small></span>' +
            '<button type="button" class="del" aria-label="حذف السجل" onclick="attUiDelRec(decodeURIComponent(\'' + ek + '\'),\'' + esc(r.id) + '\')">' + _attSvg('trash', 14) + '</button>' +
          '</div>';
        }).join('')
        : '<small class="m">لا توجد سجلات حضور أو غياب لهذه المادة بعد.</small>') +
    '</div>';
  }

  return '<div class="card att-card lvl-' + st.level + '">' +
    '<div class="att-head">' +
      '<div class="att-title-wrap">' +
        '<b>' + esc(k) + '</b>' +
        '<small>' + st.absentCount + ' من ' + st.maxAllowed + ' غياب مسموح' + (st.manualMax ? ' (ثابت)' : ' · ' + st.pctLimit + '% من ' + st.total + ' جلسة') + '</small>' +
      '</div>' +
      '<span class="chip ' + st.chipCls + '">' + st.label + '</span>' +
    '</div>' +
    '<div class="att-bar-wrap"><div class="att-bar ' + st.level + '"><i style="width:' + st.pct + '%"></i></div></div>' +
    '<div class="att-meta">' +
      '<span class="att-rem ' + st.level + '">' + remMsg + '</span>' +
      '<span class="att-counts">' +
        (st.presentCount ? 'حضور ' + st.presentCount + ' · ' : '') +
        (st.lateCount ? 'تأخير ' + st.lateCount + ' · ' : '') +
        (st.excusedCount ? 'عذر ' + st.excusedCount : (st.presentCount || st.lateCount ? '' : 'بلا تأخير')) +
      '</span>' +
    '</div>' +
    '<div class="att-actions">' +
      '<button type="button" class="att-act abs" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'absent\')">＋ غياب</button>' +
      '<button type="button" class="att-act late" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'late\')">＋ تأخير</button>' +
      '<button type="button" class="att-act exc" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'excused\')">＋ عذر</button>' +
      '<button type="button" class="att-act prs" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'present\')">✓ حضور</button>' +
    '</div>' +
    '<div class="att-foot">' +
      '<button type="button" class="pill" onclick="attUiToggleHist(decodeURIComponent(\'' + ek + '\'))">' + (histOpen ? 'إخفاء السجل' : 'السجل (' + st.records.length + ')') + '</button>' +
      '<button type="button" class="pill" onclick="openAttPolicyEditor(decodeURIComponent(\'' + ek + '\'))">' + _attSvg('sliders', 13) + ' الحدّ المسموح</button>' +
    '</div>' +
    histHtml +
  '</div>';
}

function renderSubjectWeeklyCard(subj) {
  var k = String(subj || '').trim();
  var ek = ea(k);
  var d = getData();
  var slots = (d.weekly || []).filter(function (w) { return w.subject === k; }).slice().sort(function (a, b) {
    return (+a.day - +b.day) || String(a.time || '').localeCompare(String(b.time || ''));
  });
  var rows = slots.map(function (w) {
    var kind = w.kind === 'lab' ? 'lab' : 'theory';
    return '<div class="wk-slot compact ' + kind + '">' +
      '<div class="wk-slot-top">' +
        '<span class="wk-kind ' + kind + '">' + (kind === 'lab' ? 'عملي' : 'نظري') + '</span>' +
        '<b>' + weekDays[w.day] + '</b>' +
        '<span class="wk-time">' + fmtTime(w.time) + (w.end ? ' – ' + fmtTime(w.end) : '') + '</span>' +
      '</div>' +
      ((w.hall || w.prof)
        ? '<div class="wk-slot-meta">' +
            (w.hall ? '<span>' + _attSvg('pin', 12) + esc(w.hall) + '</span>' : '') +
            (w.prof ? '<span>' + _attSvg('user', 12) + esc(w.prof) + '</span>' : '') +
          '</div>'
        : '') +
      '<div class="wk-slot-acts">' +
        '<button type="button" class="pill" onclick="openWeeklyEditor(decodeURIComponent(\'' + ek + '\'),\'' + esc(w.id) + '\')">تعديل</button>' +
        '<button type="button" class="pill bad" onclick="wkUiDel(\'' + esc(w.id) + '\')">حذف</button>' +
      '</div>' +
    '</div>';
  }).join('');

  return '<div class="sec-lbl"><span>مواعيد المادة في الجدول</span><button type="button" class="pill" onclick="openWeeklyEditor(decodeURIComponent(\'' + ek + '\'))">＋ إضافة حصة</button></div>' +
    (rows || '<div class="box"><small>لم تُضف حصص أسبوعية لهذه المادة بعد.</small></div>');
}

/* ---------- 3. تفاعلات الواجهة ---------- */
function _schRefresh() {
  if (TAB === 'tools' && ACTIVE_TOOL === 'schedule' && $('jt-b')) {
    cSchedule();
  } else if (TAB === 'lec' && jmtSubjOpen !== null && typeof jmtVSubject === 'function') {
    jmtVSubject();
  } else if (typeof render === 'function') {
    render();
  }
}

function attUiLog(subj, status, kind) {
  var rec = attLog(subj, status, kind || 'theory', iso(), '');
  if (!rec) return;
  var st = attCalc(subj);
  if (status === 'absent' && st.level === 'deprived') toast('⚠️ تجاوزت حدّ الغياب في ' + subj + '!', 3600);
  else if (status === 'absent' && st.level === 'danger') toast('⚠️ انتبه: ' + (st.remaining === 0 ? 'وصلت لحافة الحرمان' : 'متبقّي غياب واحد فقط') + ' في ' + subj, 3400);
  else toast('تم تسجيل ' + _attStatusText(status) + ' — ' + subj);
  _schRefresh();
}

function attUiDelRec(subj, recId) {
  attDelRecord(subj, recId);
  toast('تم حذف السجل');
  _schRefresh();
}

function attUiToggleHist(subj) {
  var key = 'h_' + subj;
  _attHistOpen[key] = !_attHistOpen[key];
  _schRefresh();
}

function wkUiDel(id) {
  openConfirmModal({
    title: 'حذف الحصة',
    message: 'هل تريد حذف هذه الحصة من جدول الدوام الأسبوعي؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      weeklyDelSlot(id);
      toast('تم حذف الحصة');
      _schRefresh();
    }
  });
}

function openAttPolicyEditor(subj) {
  var st = attCalc(subj);
  var ek = ea(subj);
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>ضبط حدّ الحرمان — ' + esc(subj) + '</b></div>' +
    '<div class="ov-body">' +
      '<div class="box" style="margin-bottom:14px"><small>يمكنك ضبط النسبة المئوية من إجمالي جلسات الفصل، أو تحديد عدد غيابات ثابت تتبّعه جامعتك مباشرة.</small></div>' +
      '<div class="row">' +
        fld('إجمالي جلسات المادة', '<input class="in" type="number" min="1" max="120" id="ap-tot" value="' + st.total + '" oninput="apPreview()">') +
        fld('نسبة الحرمان %', '<input class="in" type="number" min="1" max="80" id="ap-pct" value="' + st.pctLimit + '" oninput="apPreview()">') +
      '</div>' +
      fld('أو عدد غيابات مسموح ثابت (اختياري)', '<input class="in" type="number" min="1" max="60" id="ap-man" value="' + (st.manualMax || '') + '" placeholder="تلقائي حسب النسبة" oninput="apPreview()">') +
      '<div class="card" id="ap-prev" style="text-align:center"></div>' +
      '<button type="button" class="btn" onclick="apSave(decodeURIComponent(\'' + ek + '\'))">💾 حفظ الإعداد</button>' +
    '</div>'
  );
  apPreview();
}

function apPreview() {
  var box = $('ap-prev');
  if (!box) return;
  var tot = Math.max(1, Math.round(+$('ap-tot').value || 14));
  var pct = Math.min(80, Math.max(1, Math.round(+$('ap-pct').value || 20)));
  var man = $('ap-man').value ? Math.floor(+$('ap-man').value) : 0;
  var mx = man > 0 ? man : Math.max(1, Math.floor((tot * pct) / 100));
  box.innerHTML = '<small>الحد الأقصى للغياب قبل الحرمان</small><b style="display:block;font-size:24px;color:var(--b);margin-top:2px">' + mx + ' غياب</b>';
}

function apSave(subj) {
  attSetPolicy(subj, $('ap-tot').value, $('ap-pct').value, $('ap-man').value);
  forceCloseOv();
  toast('تم تحديث حدّ الحرمان ✓');
  _schRefresh();
}

function openWeeklyEditor(subjPreset, editId, dayPreset) {
  var d = getData();
  var ex = editId ? (d.weekly || []).find(function (w) { return w.id === editId; }) : null;
  var subj = ex ? ex.subject : (subjPreset || '');
  var day = ex ? +ex.day : (dayPreset != null ? +dayPreset : _schDay);
  var kind = ex ? (ex.kind === 'lab' ? 'lab' : 'theory') : 'theory';
  var tFrom = ex ? (ex.time || '08:00') : '08:00';
  var tTo = ex ? (ex.end || '10:00') : '10:00';
  var hall = ex ? (ex.hall || '') : '';
  var prof = ex ? (ex.prof || '') : '';

  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>' + (ex ? 'تعديل حصة' : 'إضافة حصة أسبوعية') + '</b></div>' +
    '<div class="ov-body">' +
      fld('المادة *', '<input class="in" id="wk-sub" list="wk-dl" value="' + esc(subj) + '" placeholder="اختر أو اكتب اسم المادة"><datalist id="wk-dl">' + subjectOptions() + '</datalist>') +
      '<div class="row">' +
        fld('اليوم', '<select class="in" id="wk-day">' + weekDays.map(function (w, i) { return '<option value="' + i + '" ' + (i === day ? 'selected' : '') + '>' + w + '</option>'; }).join('') + '</select>') +
        fld('نوع الحصة', '<select class="in" id="wk-kind"><option value="theory" ' + (kind === 'theory' ? 'selected' : '') + '>نظري</option><option value="lab" ' + (kind === 'lab' ? 'selected' : '') + '>عملي / مخبر</option></select>') +
      '</div>' +
      '<div class="row">' +
        fld('من', '<input class="in" type="time" id="wk-from" value="' + esc(tFrom) + '">') +
        fld('إلى', '<input class="in" type="time" id="wk-to" value="' + esc(tTo) + '">') +
      '</div>' +
      fld('القاعة / المدرّج', '<input class="in" id="wk-hall" value="' + esc(hall) + '" placeholder="مثال: مدرّج 3 أو مخبر الفيزياء">') +
      fld('اسم الدكتور / المعيد (اختياري)', '<input class="in" id="wk-prof" value="' + esc(prof) + '" placeholder="مثال: د. أحمد العلي">') +
      '<input type="hidden" id="wk-id" value="' + esc(ex ? ex.id : '') + '">' +
      '<button type="button" class="btn" onclick="wkSaveForm()">💾 حفظ الحصة</button>' +
    '</div>'
  );
}

function wkSaveForm() {
  var subj = ($('wk-sub').value || '').trim();
  var f = $('wk-from').value, t = $('wk-to').value;
  if (!subj) return toast('اكتب اسم المادة');
  if (!f || !t || (typeof m2 === 'function' ? m2(t) <= m2(f) : t <= f)) return toast('تحقّق من وقت البداية والنهاية');
  var slot = weeklySaveSlot({
    id: $('wk-id').value || undefined,
    subject: subj,
    day: +$('wk-day').value,
    kind: $('wk-kind').value,
    time: f,
    end: t,
    hall: $('wk-hall').value,
    prof: $('wk-prof').value
  });
  _schDay = slot.day;
  forceCloseOv();
  toast('تم حفظ الحصة ✓');
  _schRefresh();
}

/* ---------- 4. العرض الرئيسي للأداة ---------- */
function _renderWeekSlotCard(w) {
  var kind = w.kind === 'lab' ? 'lab' : 'theory';
  var ek = ea(w.subject);
  var col = _slotColor(w.subject);
  return '<div class="wk-slot ' + kind + '" style="--slot-col:' + col + '">' +
    '<div class="wk-slot-top">' +
      '<span class="wk-kind ' + kind + '">' + (kind === 'lab' ? 'عملي' : 'نظري') + '</span>' +
      '<b class="grow">' + esc(w.subject) + '</b>' +
      '<span class="wk-time">' + fmtTime(w.time) + (w.end ? ' – ' + fmtTime(w.end) : '') + '</span>' +
    '</div>' +
    ((w.hall || w.prof)
      ? '<div class="wk-slot-meta">' +
          (w.hall ? '<span>' + _attSvg('pin', 13) + esc(w.hall) + '</span>' : '') +
          (w.prof ? '<span>' + _attSvg('user', 13) + esc(w.prof) + '</span>' : '') +
        '</div>'
      : '') +
    '<div class="wk-slot-acts">' +
      '<button type="button" class="pill ok" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'present\',\'' + kind + '\')">✓ حاضر</button>' +
      '<button type="button" class="pill bad" onclick="attUiLog(decodeURIComponent(\'' + ek + '\'),\'absent\',\'' + kind + '\')">✕ غائب</button>' +
      '<button type="button" class="pill" onclick="openSubjectTimer(decodeURIComponent(\'' + ek + '\'))">' + _attSvg('timer', 12) + ' مؤقّت</button>' +
      '<button type="button" class="pill" onclick="openWeeklyEditor(\'\',\'' + esc(w.id) + '\')" aria-label="تعديل">' + _attSvg('edit', 12) + '</button>' +
      '<button type="button" class="pill" onclick="wkUiDel(\'' + esc(w.id) + '\')" aria-label="حذف">' + _attSvg('trash', 12) + '</button>' +
    '</div>' +
  '</div>';
}

function _wkCountLabel(n) {
  if (!n) return 'راحة';
  if (n === 1) return 'حصة واحدة';
  if (n === 2) return 'حصتان';
  if (n <= 10) return n + ' حصص';
  return n + ' حصة';
}

function _renderWeekTab() {
  var d = getData();
  var todayIdx = new Date().getDay();
  var hasByDay = {};
  (d.weekly || []).forEach(function (w) { hasByDay[+w.day] = (hasByDay[+w.day] || 0) + 1; });

  var head = '<div class="row" style="margin-bottom:10px">' +
    '<button type="button" class="btn sm" onclick="openWeeklyEditor(\'\',\'\',' + _schDay + ')">' + _attSvg('plus', 15) + 'إضافة حصة</button>' +
    '<button type="button" class="btn g sm" onclick="_schGridAll=!_schGridAll;cSchedule()">' +
      _attSvg(_schGridAll ? 'list' : 'grid', 15) + (_schGridAll ? 'عرض اليوم' : 'كل الأسبوع') +
    '</button>' +
  '</div>';

  if (_schGridAll) {
    var daysHtml = [0, 1, 2, 3, 4, 5, 6].map(function (di) {
      var slots = weeklyDaySlots(di);
      if (!slots.length && di === 5) return '';
      return '<div class="wk-day-col' + (di === todayIdx ? ' today' : '') + '">' +
        '<div class="wk-day-hd"><b>' + weekDays[di] + '</b>' + (slots.length ? '<small>' + _wkCountLabel(slots.length) + '</small>' : '') + '</div>' +
        (slots.length
          ? slots.map(function (w) {
            var kind = w.kind === 'lab' ? 'lab' : 'theory';
            return '<button type="button" class="wk-mini ' + kind + '" onclick="_schGridAll=false;_schDay=' + di + ';cSchedule()">' +
              '<b>' + esc(w.subject) + '</b>' +
              '<small>' + fmtTime(w.time) + (w.hall ? ' · ' + esc(w.hall) : '') + ' · ' + (kind === 'lab' ? 'عملي' : 'نظري') + '</small>' +
            '</button>';
          }).join('')
          : '<small class="m" style="display:block;padding:4px 0">راحة</small>') +
      '</div>';
    }).join('');
    return head + '<div class="wk-grid-all">' + daysHtml + '</div>';
  }

  var strip = '<div class="wk-days">' +
    [0, 1, 2, 3, 4, 5, 6].map(function (di) {
      var cls = (di === _schDay ? 'on' : '') + (di === todayIdx ? ' today' : '');
      return '<button type="button" class="' + cls + '" onclick="_schDay=' + di + ';cSchedule()">' +
        '<span>' + ATT_DAY_SHORT[di] + '</span>' +
        (hasByDay[di] ? '<i class="wk-dot"></i>' : '<i class="wk-dot empty"></i>') +
      '</button>';
    }).join('') +
  '</div>';

  var slots = weeklyDaySlots(_schDay);
  var body = slots.length
    ? slots.map(_renderWeekSlotCard).join('')
    : '<div class="empty">' + _attSvg('clock', 36) + '<br>لا توجد حصص يوم ' + weekDays[_schDay] + '<br><small>اضغط «إضافة حصة» لتنظيم دوامك النظري والعملي</small></div>';

  return head + strip +
    '<div class="sec-lbl"><span>' + weekDays[_schDay] + (_schDay === todayIdx ? ' · اليوم' : '') + '</span><span>' + _wkCountLabel(slots.length) + '</span></div>' +
    body;
}

function _renderAttTab() {
  var subjs = knownSubjects();
  if (!subjs.length) {
    return '<div class="empty">' + _attSvg('alert', 36) + '<br>لا توجد مواد بعد<br><small>أضف موادك من تبويب المواد أو أضف حصة في الدوام الأسبوعي</small></div>';
  }
  var order = { deprived: 0, danger: 1, warn: 2, safe: 3 };
  var stats = subjs.map(attCalc).sort(function (a, b) {
    return (order[a.level] - order[b.level]) || (b.pct - a.pct) || a.subject.localeCompare(b.subject, 'ar');
  });
  var safeN = stats.filter(function (s) { return s.level === 'safe'; }).length;
  var warnN = stats.filter(function (s) { return s.level === 'warn'; }).length;
  var badN = stats.filter(function (s) { return s.level === 'danger' || s.level === 'deprived'; }).length;

  return '<div class="kpi-strip">' +
    '<div><b style="color:var(--ok)">' + safeN + '</b>آمنة</div>' +
    '<div><b style="color:var(--warn)">' + warnN + '</b>تحتاج انتباه</div>' +
    '<div><b style="color:var(--bad)">' + badN + '</b>خطر / محروم</div>' +
  '</div>' +
  stats.map(function (s) { return renderSubjectAttendanceCard(s.subject); }).join('');
}

function _renderStudyTab() {
  var st = studyStatsBySubject(_studyDays);
  var hrs = (st.totalMin / 60).toFixed(st.totalMin >= 60 ? 1 : 0);
  var bars = st.bySubject.length
    ? st.bySubject.map(function (r) {
      var col = _slotColor(r.subject);
      return '<div class="sh-row">' +
        '<div class="sh-row-hd"><b>' + esc(r.subject) + '</b><small>' + formatStudyDuration(r.min) + ' · ' + r.sessions + ' جلسة (' + r.pct + '%)</small></div>' +
        '<div class="sh-bar"><i style="width:' + Math.max(4, r.pct) + '%;background:' + col + '"></i></div>' +
      '</div>';
    }).join('')
    : '<div class="empty">' + _attSvg('timer', 36) + '<br>لا توجد جلسات تركيز مسجّلة خلال آخر ' + _studyDays + ' يوم<br><small>شغّل مؤقّت البومودورو واختر المادة لتُسجّل ساعاتك تلقائياً</small></div>';

  var recent = st.recent.length
    ? '<div class="sec-lbl"><span>آخر الجلسات</span><span>' + st.recent.length + '</span></div>' +
      st.recent.map(function (x) {
        return '<div class="it"><span class="grow"><b>' + esc(x.subject) + '</b><small>' + fmtDate(x.date) + '</small></span><span class="chip ok">' + formatStudyDuration(x.min) + '</span></div>';
      }).join('')
    : '';

  return '<div class="seg" style="margin-bottom:12px">' +
      '<button type="button" class="' + (_studyDays === 7 ? 'on' : '') + '" onclick="_studyDays=7;cSchedule()">آخر 7 أيام</button>' +
      '<button type="button" class="' + (_studyDays === 30 ? 'on' : '') + '" onclick="_studyDays=30;cSchedule()">آخر 30 يوماً</button>' +
    '</div>' +
    '<div class="kpi-strip">' +
      '<div><b>' + (st.totalMin >= 60 ? hrs : st.totalMin) + '</b>' + (st.totalMin >= 60 ? 'ساعة' : 'دقيقة') + '</div>' +
      '<div><b>' + st.sessions + '</b>جلسة تركيز</div>' +
      '<div><b>' + st.bySubject.length + '</b>مواد مدروسة</div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="hd" style="margin-bottom:10px"><b style="font-size:14px">توزيع ساعات المذاكرة</b>' +
        '<button type="button" class="pill" onclick="openTool(\'timer\')">' + _attSvg('timer', 13) + ' جلسة الآن</button>' +
      '</div>' +
      bars +
    '</div>' +
    recent;
}

function cSchedule() {
  var box = $('jt-b') || $('view');
  if (!box) return;
  var body = _schTab === 'att' ? _renderAttTab() : (_schTab === 'study' ? _renderStudyTab() : _renderWeekTab());
  box.innerHTML =
    '<div class="seg" style="margin-bottom:14px">' +
      '<button type="button" class="' + (_schTab === 'week' ? 'on' : '') + '" onclick="_schTab=\'week\';cSchedule()">الدوام الأسبوعي</button>' +
      '<button type="button" class="' + (_schTab === 'att' ? 'on' : '') + '" onclick="_schTab=\'att\';cSchedule()">الغياب والحرمان</button>' +
      '<button type="button" class="' + (_schTab === 'study' ? 'on' : '') + '" onclick="_schTab=\'study\';cSchedule()">ساعات المذاكرة</button>' +
    '</div>' +
    body;
}

function openSubjectScheduleTab(subj) {
  jmtSubjOpen = subj;
  jmtSubjTab = 'att';
  window.jmtKeep = 1;
  go('lec');
}

function openStudyReport() {
  _schTab = 'study';
  openTool('schedule');
}

if (typeof window !== 'undefined') {
  window.attEnsure = attEnsure;
  window.attCalc = attCalc;
  window.attLog = attLog;
  window.attDelRecord = attDelRecord;
  window.attSetPolicy = attSetPolicy;
  window.attRenameSubject = attRenameSubject;
  window.weeklyDaySlots = weeklyDaySlots;
  window.weeklySaveSlot = weeklySaveSlot;
  window.weeklyDelSlot = weeklyDelSlot;
  window.recordStudySession = recordStudySession;
  window.studyStatsBySubject = studyStatsBySubject;
  window.subjectWeeklyMinutes = subjectWeeklyMinutes;
  window.renderSubjectAttendanceCard = renderSubjectAttendanceCard;
  window.renderSubjectWeeklyCard = renderSubjectWeeklyCard;
  window.openWeeklyEditor = openWeeklyEditor;
  window.openAttPolicyEditor = openAttPolicyEditor;
  window.openSubjectScheduleTab = openSubjectScheduleTab;
  window.openStudyReport = openStudyReport;
  window.cSchedule = cSchedule;
}
