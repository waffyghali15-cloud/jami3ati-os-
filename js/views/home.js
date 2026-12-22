/* ============================================================================
   تبويب الرئيسية (Home View) — تصميم هادئ، مرتّب، خالٍ من الفوضى (v61)
============================================================================ */
function hwDueDays(h) {
  return h.due ? Math.ceil((new Date(h.due + 'T00:00') - new Date(iso() + 'T00:00')) / 864e5) : 999;
}

function _homeSvg(name) {
  var p = {
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    cards: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11a2 2 0 0 1 2 2v11"/>',
    test: '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>',
    hw: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pod: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (p[name] || p.plus) + '</svg>';
}

function vHome() {
  var u = STATE.user, d = getData();
  var h = new Date().getHours();
  var greet = h < 12 ? 'صباح الخير' : h < 18 ? 'نهارك سعيد' : 'مساء الخير';
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'جارٍ المزامنة…' : (STATE.syncState === 'offline' ? 'غير متصل' : (STATE.syncState === 'synced' ? 'متزامن' : 'سحابي')));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? 'warn' : 'ok';

  setTopbar(
    'جامعتي OS',
    '<span class="chip ' + syncCls + '"><i class="sdot"></i>' + syncTxt + '</span>',
    '<div class="row" style="gap:6px;flex:none">' +
      '<button type="button" class="tb-btn" aria-label="البحث الشامل" onclick="openGlobalSearch()"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>' +
      '<button type="button" class="tb-btn" onclick="openStandalonePdfPicker()">PDF</button>' +
    '</div>'
  );

  var next = d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); })[0];
  var avg = d.results.length ? Math.round(d.results.reduce(function (s, r) { return s + r.pct; }, 0) / d.results.length) : null;

  var todayK = iso();
  var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
    var x = new Date();
    x.setDate(x.getDate() - 6 + i);
    var k = iso(x);
    return { k: k, n: x.toLocaleDateString('ar', { weekday: 'short' }), today: k === todayK };
  });
  var mx = Math.max.apply(null, [1].concat(days.map(function (x) { return d.activity[x.k] || 0; })));
  var sk = calcStreak();

  var dx = d.dayXp[todayK] || 0;
  var p = Math.min(1, dx / (d.goal || 100));
  var C = 2 * Math.PI * 26;
  var due = dueCards().length;
  var pendingHw = d.hw.filter(function (x) { return !x.done; }).sort(function (a, b) { return hwDueDays(a) - hwDueDays(b); });

  var last = d.lectures.find(function (l) { return l.id === d.lastLec; }) || d.lectures[d.lectures.length - 1] || null;
  var lastPod = (last && typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) ? GeminiTTS.getBestProgressForLecture(last.id) : null;
  var hasLife = d.life && d.life.setup;
  var todayEv = hasLife ? todayEvents().filter(function (v) { return !v.done; }).slice(0, 3) : [];

  var heroHtml = next
    ? '<div class="hero"><div style="position:relative;z-index:1">' +
        '<small style="color:rgba(255,245,235,.88)">' + esc(next.kind || 'امتحان قادم') + ' · ' + esc(next.subject) + '</small>' +
        '<div class="count-big" data-cd="' + esc(next.date) + '" data-tm="' + esc(next.time || '') + '">' + fullCd(next.date, next.time) + '</div>' +
        '<small style="color:rgba(255,245,235,.86)">' + fmtDate(next.date) + (next.time ? ' · ' + fmtTime(next.time) : '') + (next.hall ? ' · ' + esc(next.hall) : '') + '</small>' +
      '</div></div>'
    : '<div class="hero calm"><div style="position:relative;z-index:1">' +
        '<small style="color:rgba(255,245,235,.78)">تركيز اليوم · المستوى ' + xpLevel(d.xp) + '</small>' +
        '<div class="count-big">' + (due ? due + ' بطاقة جاهزة للمراجعة' : pendingHw.length ? pendingHw.length + ' واجب قيد المتابعة' : 'يوم هادئ للمذاكرة') + '</div>' +
        '<small style="color:rgba(255,245,235,.78)">هدفك اليومي: ' + dx + ' من ' + (d.goal || 100) + ' XP' + (sk ? ' · سلسلة ' + sk + ' يوم' : '') + '</small>' +
      '</div></div>';

  var radarHtml = (function () {
    if (typeof MasteryEngine === 'undefined' || !MasteryEngine.list().length) return '';
    var subjs = knownSubjects().filter(function (s) { return MasteryEngine.forSubject(s).length > 0; });
    if (!subjs.length) return '';
    var top = subjs.map(function (s) { return MasteryEngine.subjectRadar(s); }).sort(function (a, b) { return b.risk - a.risk; })[0];
    if (!top || top.readiness >= 85) return '';
    var cls = top.status === 'safe' ? 'ok' : (top.status === 'warn' ? 'warn' : 'bad');
    return '<div class="card" style="cursor:pointer" onclick="openMasteryMap(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
      '<div class="hd" style="margin-bottom:4px"><b>أولوية المراجعة: ' + esc(top.subject) + '</b><span class="chip ' + cls + '">خطر ' + top.risk + '%</span></div>' +
      '<small>الجاهزية الحالية ' + top.readiness + '%' + (top.daysToExam != null ? ' · متبقي ' + top.daysToExam + ' يوم' : '') + ' — اضغط لخطة الإنقاذ</small>' +
      '<div class="bar"><i style="width:' + top.readiness + '%"></i></div></div>';
  })();

  var attWarnHtml = (function () {
    if (typeof attCalc !== 'function') return '';
    var risky = knownSubjects().map(attCalc).filter(function (s) {
      return (s.level === 'danger' || s.level === 'deprived') && s.absentCount > 0;
    }).sort(function (a, b) {
      return (a.level === 'deprived' ? -1 : 0) - (b.level === 'deprived' ? -1 : 0) || (a.remaining - b.remaining);
    });
    if (!risky.length) return '';
    var top = risky[0];
    var msg = top.level === 'deprived'
      ? ('تجاوزت حدّ الغياب المسموح (' + top.absentCount + '/' + top.maxAllowed + ')')
      : (top.remaining === 0 ? 'على حافة الحرمان — الغياب القادم حرمان!' : 'متبقّي غياب واحد فقط قبل الحرمان');
    return '<div class="card att-home-warn" style="cursor:pointer" onclick="openSubjectScheduleTab(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
      '<div class="hd" style="margin-bottom:4px"><b>تنبيه غياب: ' + esc(top.subject) + '</b><span class="chip bad">' + (risky.length > 1 ? risky.length + ' مواد' : top.label) + '</span></div>' +
      '<small>' + msg + ' — اضغط لإدارة الحضور والجدول</small>' +
      '<div class="att-bar ' + top.level + '" style="margin-top:8px"><i style="width:' + top.pct + '%"></i></div></div>';
  })();

  $('view').innerHTML =
    '<div class="hd" style="margin-bottom:12px">' +
      '<div><small>' + greet + '</small><h1>' + esc(u.name.split(' ')[0]) + '</h1></div>' +
      '<button type="button" class="btn g sm" onclick="go(\'ai\');newChat()">محادثة جديدة</button>' +
    '</div>' +

    heroHtml +

    '<div class="kpi-strip">' +
      '<div><b>' + sk + '</b>يوم متواصل</div>' +
      '<div><b>' + d.lectures.length + '</b>محاضرة</div>' +
      '<div><b>' + (avg === null ? '—' : avg + '%') + '</b>متوسط النتائج</div>' +
    '</div>' +

    attWarnHtml +

    (last
      ? '<div class="card" style="cursor:pointer" onclick="viewLecture(\'' + last.id + '\')">' +
          '<div class="hd" style="margin-bottom:6px">' +
            '<div style="min-width:0;flex:1"><small>تابع من حيث توقفت</small>' +
            '<b style="display:block;font-size:14.5px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(last.title) + '</b></div>' +
            '<button type="button" class="btn soft sm" onclick="event.stopPropagation();openSubjectPodcast(\'' + esc(last.subject) + '\',\'' + esc(last.id) + '\')">' + _homeSvg('pod') + (lastPod && lastPod.pct > 0 ? lastPod.pct + '%' : 'استماع') + '</button>' +
          '</div>' +
          '<small>' + esc(last.subject) + ' · صفحة ' + (last.lastPage || 1) + ' من ' + lecPages(last).length + '</small>' +
          '<div class="bar"><i style="width:' + Math.round(((last.maxPage || 0) / Math.max(1, lecPages(last).length)) * 100) + '%"></i></div>' +
        '</div>'
      : '') +

    '<h3>إجراءات سريعة</h3>' +
    '<div class="qa-grid">' +
      '<button type="button" class="qa-tile" onclick="openTool(\'cards\')"><span class="tile-ic">' + _homeSvg('cards') + '</span><span><b>مراجعة البطاقات</b><small>' + (due ? due + ' مستحقة اليوم' : 'لا بطاقات مستحقة') + '</small></span></button>' +
      '<button type="button" class="qa-tile" onclick="openTool(\'tests\')"><span class="tile-ic sage">' + _homeSvg('test') + '</span><span><b>اختبار سريع</b><small>تقييم فوري للمواد</small></span></button>' +
      '<button type="button" class="qa-tile" onclick="openTool(\'hw\')"><span class="tile-ic bronze">' + _homeSvg('hw') + '</span><span><b>الواجبات</b><small>' + (pendingHw.length ? pendingHw.length + ' قيد التسليم' : 'كلها منجزة') + '</small></span></button>' +
      '<button type="button" class="qa-tile" onclick="lecForm()"><span class="tile-ic slate">' + _homeSvg('plus') + '</span><span><b>إضافة محاضرة</b><small>PDF أو نص أو صورة</small></span></button>' +
    '</div>' +

    '<div class="card jt-pc">' +
      '<div class="jt-pr"><svg viewBox="0 0 64 64">' +
        '<circle cx="32" cy="32" r="26" class="jt-bg" style="stroke-width:6"/>' +
        '<circle cx="32" cy="32" r="26" class="jt-fg" style="stroke-width:6" stroke-dasharray="' + C + '" stroke-dashoffset="' + (C * (1 - p)) + '"/>' +
      '</svg><b>' + Math.round(p * 100) + '%</b></div>' +
      '<div class="grow"><b>هدف اليوم · المستوى ' + xpLevel(d.xp) + '</b>' +
        '<small>' + dx + ' / ' + (d.goal || 100) + ' XP · المجموع ' + d.xp + ' XP</small>' +
      '</div>' +
    '</div>' +

    radarHtml +

    '<h3>مهام اليوم' + (hasLife ? '<button type="button" class="pill" style="padding:2px 9px;font-size:11px" onclick="openTool(\'life\')">الجدول</button>' : '') + '</h3>' +
    (hasLife
      ? (todayEv.length ? todayEv.map(evRow).join('') : '<div class="box"><small>لا توجد مهام متبقية لليوم — وقت رائع لمراجعة خفيفة أو راحة.</small></div>')
      : '<button type="button" class="it" onclick="openTool(\'life\')"><span class="tile-ic bronze">' + _homeSvg('hw') + '</span><span class="grow"><b>رتّب جدولك الدراسي</b><small>إعداد سريع لمواعيدك والتذكيرات اليومية</small></span></button>') +

    '<h3>نشاط آخر 7 أيام</h3>' +
    '<div class="card"><div class="wk">' +
      days.map(function (x) {
        var val = d.activity[x.k] || 0;
        var hpx = Math.max(5, Math.round((val / mx) * 58));
        return '<div class="' + (x.today ? 'today' : '') + '"><i style="height:' + hpx + 'px"></i><small>' + x.n + '</small></div>';
      }).join('') +
    '</div></div>';
}
