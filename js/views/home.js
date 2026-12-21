/* ============================================================================
   تبويب الرئيسية (Home View)
============================================================================ */
function hwDueDays(h) {
  return h.due ? Math.ceil((new Date(h.due + 'T00:00') - new Date(iso() + 'T00:00')) / 864e5) : 999;
}

function vHome() {
  var u = STATE.user, d = getData();
  var h = new Date().getHours();
  var greet = h < 12 ? 'صباح الخير' : h < 18 ? 'نهارك سعيد' : 'مساء الخير';
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'مزامنة…' : (STATE.syncState === 'offline' ? '⚠ غير متصل' : (STATE.syncState === 'synced' ? '☁ متزامن' : '☁ جاهز')));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? 'warn' : 'ok';

  setTopbar(
    'جامعتي OS',
    '<span class="chip ' + syncCls + '">' + syncTxt + '</span>',
    '<button type="button" class="tb-btn danger" onclick="requestAppExit()">خروج</button>'
  );

  var next = d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); })[0];
  var weak = subStats().filter(function (x) { return x.pct < 65; }).slice(0, 3);
  var avg = d.results.length ? Math.round(d.results.reduce(function (s, r) { return s + r.pct; }, 0) / d.results.length) : null;

  var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
    var x = new Date();
    x.setDate(x.getDate() - 6 + i);
    return { k: iso(x), n: x.toLocaleDateString('ar', { weekday: 'short' }) };
  });
  var mx = Math.max.apply(null, [1].concat(days.map(function (x) { return d.activity[x.k] || 0; })));
  var sk = calcStreak();

  var dx = d.dayXp[iso()] || 0;
  var p = Math.min(1, dx / (d.goal || 100));
  var C = 2 * Math.PI * 26;
  var due = dueCards().length;
  var pendingHw = d.hw.filter(function (x) { return !x.done; }).sort(function (a, b) { return hwDueDays(a) - hwDueDays(b); });
  var nxHw = pendingHw[0];

  var last = d.lectures.find(function (l) { return l.id === d.lastLec; });
  var hasLife = d.life && d.life.setup;
  var todayEv = hasLife ? todayEvents().filter(function (v) { return !v.done; }).slice(0, 4) : [];

  $('view').innerHTML =
    '<div class="hd"><div><small>' + greet + '</small><h2>' + esc(u.name.split(' ')[0]) + '</h2></div>' +
      '<button type="button" class="btn g sm" onclick="openStandalonePdfPicker()">📖 قارئ PDF</button></div>' +

    (next ?
      '<div class="hero"><div style="position:relative;z-index:1">' +
        '<small style="color:rgba(255,255,255,.9)">' + esc(next.kind || 'امتحان') + ' قادم: ' + esc(next.subject) + '</small>' +
        '<div class="count-big" data-cd="' + esc(next.date) + '" data-tm="' + esc(next.time || '') + '">' + fullCd(next.date, next.time) + '</div>' +
        '<small style="color:rgba(255,255,255,.9)">' + fmtDate(next.date) + (next.time ? ' · ' + fmtTime(next.time) : '') + (next.hall ? ' · ' + esc(next.hall) : '') + '</small>' +
      '</div></div>' : '') +

    '<div class="card jt-pc">' +
      '<div class="jt-pr"><svg viewBox="0 0 64 64">' +
        '<circle cx="32" cy="32" r="26" class="jt-bg" style="stroke-width:7"/>' +
        '<circle cx="32" cy="32" r="26" class="jt-fg" style="stroke-width:7" stroke-dasharray="' + C + '" stroke-dashoffset="' + (C * (1 - p)) + '"/>' +
      '</svg><b>' + Math.round(p * 100) + '%</b></div>' +
      '<div class="grow"><b>المستوى ' + xpLevel(d.xp) + ' · ' + d.xp + ' XP</b>' +
        '<small>هدف اليوم ' + dx + ' / ' + d.goal + ' · 🔥 ' + sk + ' يوم</small>' +
        (nxHw ? '<small>📝 ' + esc(nxHw.title) + (hwDueDays(nxHw) < 0 ? ' · متأخر!' : hwDueDays(nxHw) <= 2 ? ' · قريب' : '') + '</small>' : '') +
      '</div>' +
    '</div>' +

    '<div class="row" style="margin-bottom:10px">' +
      '<button type="button" class="btn g sm" onclick="openTool(\'cards\')">🃏 مراجعة (' + due + ')</button>' +
      '<button type="button" class="btn g sm" onclick="openTool(\'hw\')">📝 واجبات (' + pendingHw.length + ')</button>' +
      '<button type="button" class="btn g sm" onclick="openTool(\'tests\')">🎯 اختبار</button>' +
    '</div>' +

    '<div class="stat3">' +
      '<div><b>' + sk + '</b>يوم متواصل</div>' +
      '<div><b>' + d.lectures.length + '</b>محاضرة</div>' +
      '<div><b>' + (avg === null ? '—' : avg + '%') + '</b>معدل الاختبارات</div>' +
    '</div>' +

    (last ?
      '<div class="card" onclick="viewLecture(\'' + last.id + '\')" style="cursor:pointer">' +
        '<small>تابع من حيث توقفت</small>' +
        '<b style="display:block;margin:2px 0">' + esc(last.title) + '</b>' +
        '<small>صفحة ' + (last.lastPage || 1) + ' من ' + lecPages(last).length + (last.pdfId ? ' · PDF أصلي متاح' : '') + '</small>' +
        '<div class="bar"><i style="width:' + Math.round(((last.maxPage || 0) / Math.max(1, lecPages(last).length)) * 100) + '%"></i></div>' +
      '</div>' : '') +

    '<h3>اليوم</h3>' +
    (hasLife ?
      (todayEv.length ? todayEv.map(evRow).join('') : '<div class="box"><small>لا مهام متبقية اليوم 🌿</small></div>')
      : '<button type="button" class="it" onclick="openTool(\'life\')"><span class="ic">☀️</span><span class="grow"><b>ابنِ نظام حياتك الدراسية</b><small>أسئلة قصيرة لترتيب جدولك وتذكيراتك</small></span></button>') +

    '<h3>نشاط آخر 7 أيام</h3>' +
    '<div class="card"><div class="wk">' +
      days.map(function (x) { return '<div><i style="height:' + Math.max(4, (d.activity[x.k] || 0) / mx * 56) + 'px"></i><small>' + x.n + '</small></div>'; }).join('') +
    '</div></div>' +

    (weak.length ?
      '<h3>تحتاج تقوية</h3>' + weak.map(function (w) {
        return '<button type="button" class="it" onclick="TS.mode=\'subject\';TS.sub=decodeURIComponent(\'' + ea(w.s) + '\');openTool(\'tests\')">' +
          '<span class="grow"><b>' + esc(w.s) + '</b><small>متوسطك ' + w.pct + '% في ' + w.n + ' اختبار</small></span>' +
          '<span class="tag w">اختبر</span></button>';
      }).join('') : '') +

    (function () {
      if (typeof MasteryEngine === 'undefined' || !MasteryEngine.list().length) return '';
      var subjs = knownSubjects().filter(function (s) { return MasteryEngine.forSubject(s).length > 0; });
      if (!subjs.length) return '';
      var top = subjs.map(function (s) { return MasteryEngine.subjectRadar(s); }).sort(function (a, b) { return b.risk - a.risk; })[0];
      if (!top || top.readiness >= 85) return '';
      var cls = top.status === 'safe' ? 'ok' : (top.status === 'warn' ? 'warn' : 'bad');
      return '<div class="card" style="cursor:pointer;margin-top:10px" onclick="openMasteryMap(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b>📡 رادار الامتحان: ' + esc(top.subject) + '</b><span class="chip ' + cls + '">خطر ' + top.risk + '%</span></div>' +
        '<small>الجاهزية الحالية ' + top.readiness + '%' + (top.daysToExam != null ? ' · متبقي ' + top.daysToExam + ' يوم' : '') + ' — اضغط لخطة الإنقاذ</small>' +
        '<div class="bar"><i style="width:' + top.readiness + '%"></i></div></div>';
    })() +

    '<h3>وصول سريع</h3>' +
    '<div class="row">' +
      '<button type="button" class="btn g" onclick="lecForm()">＋ محاضرة</button>' +
      '<button type="button" class="btn g" onclick="go(\'ai\');newChat()">✎ محادثة</button>' +
    '</div>';
}
