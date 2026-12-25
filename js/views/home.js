/* ============================================================================
   تبويب اليوم (Home View) — جامعتي OS v67
   بانر معماري + بطاقة النبض الموحّدة + شريط الاستوديو برموز ثنائية الطبقة + مخطط مساحي
============================================================================ */
function hwDueDays(h) {
  return h.due ? Math.ceil((new Date(h.due + 'T00:00') - new Date(iso() + 'T00:00')) / 864e5) : 999;
}

function _homeSvg(name, size) {
  var map = {
    search: 'search', pdf: 'pdf', cards: 'cards', test: 'tests',
    timer: 'timer', hw: 'hw', plus: 'plus', pod: 'headphones',
    play: 'play', alert: 'errors', compass: 'compass'
  };
  if (typeof uiIcon === 'function') return uiIcon(map[name] || name || 'plus', size || 20);
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
}

function vHome() {
  var u = STATE.user, d = getData();
  var h = new Date().getHours();
  var greet = h < 12 ? 'صباح النور' : h < 18 ? 'نهارك هادئ' : 'مساء السكينة';
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'يزامن…' : (STATE.syncState === 'offline' ? 'غير متصل' : (STATE.syncState === 'synced' ? 'متزامن' : 'سحابي')));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? 'warn' : 'ok';

  setTopbar(
    'جامعتي OS',
    '<span class="chip ' + syncCls + '"><i class="sdot"></i>' + syncTxt + '</span>',
    '<div class="row" style="gap:6px;flex:none">' +
      '<button type="button" class="ui-icon-btn" style="width:34px;height:34px;border-radius:11px" aria-label="البحث الشامل" onclick="openGlobalSearch()">' + _homeSvg('search', 16) + '</button>' +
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
    return { k: k, n: x.toLocaleDateString('ar', { weekday: 'short' }), v: d.activity[k] || 0 };
  });
  var weekTotal = days.reduce(function (sum, x) { return sum + x.v; }, 0);
  var sk = calcStreak();

  var dx = d.dayXp[todayK] || 0;
  var goalXp = d.goal || 100;
  var pctXp = Math.round(Math.min(100, (dx / goalXp) * 100));
  var due = dueCards().length;
  var pendingHw = d.hw.filter(function (x) { return !x.done; }).sort(function (a, b) { return hwDueDays(a) - hwDueDays(b); });

  var last = d.lectures.find(function (l) { return l.id === d.lastLec; }) || d.lectures[d.lectures.length - 1] || null;
  var lastPod = (last && typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) ? GeminiTTS.getBestProgressForLecture(last.id) : null;
  var lastPct = last ? Math.round(((last.maxPage || 0) / Math.max(1, lecPages(last).length)) * 100) : 0;

  var hasLife = d.life && d.life.setup;
  var todayEv = hasLife ? todayEvents().filter(function (v) { return !v.done; }).slice(0, 3) : [];

  var heroKicker, heroTitle, heroSub, heroProg = '', heroActs = '';
  if (next) {
    heroKicker = esc(next.kind || 'امتحان قادم') + ' · ' + esc(next.subject);
    heroTitle = '<span data-cd="' + esc(next.date) + '" data-tm="' + esc(next.time || '') + '">' + fullCd(next.date, next.time) + '</span>';
    heroSub = fmtDate(next.date) + (next.time ? ' · ' + fmtTime(next.time) : '') + (next.hall ? ' · ' + esc(next.hall) : '');
    heroActs =
      (last
        ? '<button type="button" class="ui-hero-btn" onclick="viewLecture(\'' + esc(last.id) + '\')">' + _homeSvg('play', 14) + 'تابع المحاضرة</button>'
        : '<button type="button" class="ui-hero-btn" onclick="openTool(\'tests\')">' + _homeSvg('test', 15) + 'اختبر جاهزيتك</button>') +
      '<button type="button" class="ui-hero-btn ghost" onclick="openGlobalSearch()">' + _homeSvg('search', 15) + 'بحث شامل</button>';
  } else if (last) {
    heroKicker = 'متابعة القراءة · ' + esc(last.subject);
    heroTitle = esc(last.title);
    heroSub = 'صفحة ' + (last.lastPage || 1) + ' من ' + lecPages(last).length + ' · ' + lastPct + '% مقروء';
    heroProg = '<div class="ui-hero-prog"><i style="width:' + lastPct + '%"></i></div>';
    heroActs =
      '<button type="button" class="ui-hero-btn" onclick="viewLecture(\'' + esc(last.id) + '\')">' + _homeSvg('play', 14) + 'أكمل القراءة</button>' +
      '<button type="button" class="ui-hero-btn ghost" onclick="openSubjectPodcast(\'' + esc(last.subject) + '\',\'' + esc(last.id) + '\')">' + _homeSvg('pod', 15) + (lastPod && lastPod.pct > 0 ? lastPod.pct + '%' : 'بودكاست') + '</button>';
  } else {
    heroKicker = 'تركيز اليوم · المستوى ' + xpLevel(d.xp);
    heroTitle = due ? (due + ' بطاقة جاهزة للمراجعة') : (pendingHw.length ? (pendingHw.length + ' واجب قيد المتابعة') : 'بداية هادئة ليومك الدراسي');
    heroSub = 'أضف أول محاضرة PDF أو استعن بالبحث الشامل لبدء رحلتك';
    heroActs =
      '<button type="button" class="ui-hero-btn" onclick="lecForm()">' + _homeSvg('plus', 15) + 'إضافة محاضرة</button>' +
      '<button type="button" class="ui-hero-btn ghost" onclick="openGlobalSearch()">' + _homeSvg('search', 15) + 'بحث شامل</button>';
  }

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
      ? ('تجاوزت حدّ الغياب (' + top.absentCount + '/' + top.maxAllowed + ')')
      : (top.remaining === 0 ? 'على حافة الحرمان — الغياب القادم حرمان' : 'متبقّي غياب واحد قبل الحرمان');
    return '<button type="button" class="ui-alert-row" onclick="openSubjectScheduleTab(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
      '<span class="tile-ic" style="background:var(--bad-soft);color:var(--bad)">' + _homeSvg('alert', 20) + '</span>' +
      '<span class="grow"><b>تنبيه غياب: ' + esc(top.subject) + '</b><small>' + msg + '</small></span>' +
      '<span class="chip bad">' + (risky.length > 1 ? risky.length + ' مواد' : top.label) + '</span>' +
      uiChevronSvg() +
    '</button>';
  })();

  var radarHtml = (function () {
    if (typeof MasteryEngine === 'undefined' || !MasteryEngine.list().length) return '';
    var subjs = knownSubjects().filter(function (s) { return MasteryEngine.forSubject(s).length > 0; });
    if (!subjs.length) return '';
    var top = subjs.map(function (s) { return MasteryEngine.subjectRadar(s); }).sort(function (a, b) { return b.risk - a.risk; })[0];
    if (!top || top.readiness >= 85) return '';
    return '<button type="button" class="ui-alert-row warn" onclick="openMasteryMap(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
      '<span class="tile-ic bronze">' + _homeSvg('compass', 20) + '</span>' +
      '<span class="grow"><b>أولوية المراجعة: ' + esc(top.subject) + '</b><small>الجاهزية ' + top.readiness + '%' + (top.daysToExam != null ? ' · متبقي ' + top.daysToExam + ' يوم' : '') + '</small></span>' +
      '<span class="chip warn">خطر ' + top.risk + '%</span>' +
      uiChevronSvg() +
    '</button>';
  })();

  var todayDateLbl = new Date().toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' });

  $('view').innerHTML =
    '<div class="ui-home-greet">' +
      '<div><small>' + greet + ' · ' + todayDateLbl + '</small><h1>' + esc(u.name.split(' ')[0]) + '</h1></div>' +
      '<button type="button" class="btn g sm" onclick="go(\'ai\');newChat()">' + uiIcon('assistant', 15) + 'محادثة</button>' +
    '</div>' +

    '<div class="home-desk-grid">' +
      '<div class="home-col-main">' +
        '<div class="ui-hero-art">' +
          '<img src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
          '<div class="ui-hero-scrim">' +
            '<div>' +
              '<span class="ui-hero-kicker">' + heroKicker + '</span>' +
              '<div class="ui-hero-title">' + heroTitle + '</div>' +
              '<div class="ui-hero-sub">' + heroSub + '</div>' +
              heroProg +
            '</div>' +
            '<div class="ui-hero-acts">' + heroActs + '</div>' +
          '</div>' +
        '</div>' +

        attWarnHtml +
        radarHtml +

        '<div class="sec-lbl"><span>مسار اليوم</span>' +
          (hasLife ? '<button type="button" class="pill" style="padding:2px 10px;font-size:11px" onclick="openTool(\'life\')">الجدول</button>' : '') +
        '</div>' +
        (hasLife
          ? (todayEv.length
              ? '<div class="ui-timeline">' + todayEv.map(evRow).join('') + '</div>'
              : '<div class="ui-row-group"><button type="button" class="ui-row" onclick="openTool(\'life\')"><span class="tile-ic sage">' + _homeSvg('test', 20) + '</span><span class="grow"><b>لا مهام متبقية اليوم</b><small>وقت مثالي لمراجعة خفيفة أو راحة هادئة</small></span>' + uiChevronSvg() + '</button></div>')
          : '<div class="ui-row-group"><button type="button" class="ui-row" onclick="openTool(\'life\')"><span class="tile-ic bronze">' + _homeSvg('hw', 20) + '</span><span class="grow"><b>رتّب يومك الدراسي</b><small>إعداد سريع للمواعيد والواجبات والتذكيرات</small></span>' + uiChevronSvg() + '</button></div>') +
      '</div>' +

      '<div class="home-col-side">' +
        '<div class="ui-pulse">' +
          '<div class="ui-pulse-top">' +
            uiProgressRing(pctXp, 64, 6) +
            '<div class="ui-pulse-info">' +
              '<b>هدف اليوم · المستوى ' + xpLevel(d.xp) + '</b>' +
              '<small>' + dx + ' / ' + goalXp + ' XP · الإجمالي ' + d.xp + ' XP</small>' +
            '</div>' +
            '<button type="button" class="pill" onclick="openTool(\'prog\')">إنجازاتي</button>' +
          '</div>' +
          '<div class="kpi-strip">' +
            '<div><b>' + sk + '</b>يوم متواصل</div>' +
            '<div><b>' + d.lectures.length + '</b>محاضرة</div>' +
            '<div><b>' + (avg === null ? '—' : avg + '%') + '</b>متوسط النتائج</div>' +
          '</div>' +
        '</div>' +

        '<div class="ui-strip qa-grid">' +
          '<button type="button" class="ui-strip-btn" onclick="openTool(\'cards\')">' +
            (due ? '<span class="ui-strip-badge">' + due + '</span>' : '') +
            '<span class="tile-ic">' + _homeSvg('cards', 20) + '</span><b>بطاقاتي</b></button>' +
          '<button type="button" class="ui-strip-btn" onclick="openTool(\'tests\')">' +
            '<span class="tile-ic sage">' + _homeSvg('test', 20) + '</span><b>اختبار</b></button>' +
          '<button type="button" class="ui-strip-btn" onclick="openTool(\'timer\')">' +
            '<span class="tile-ic bronze">' + _homeSvg('timer', 20) + '</span><b>تركيز</b></button>' +
          '<button type="button" class="ui-strip-btn" onclick="lecForm()">' +
            '<span class="tile-ic slate">' + _homeSvg('plus', 20) + '</span><b>محاضرة</b></button>' +
        '</div>' +

        '<div class="ui-spark-card">' +
          '<div class="ui-spark-hd"><b>إيقاع آخر 7 أيام</b><small>' + weekTotal + ' نشاط</small></div>' +
          uiAreaSparkline(days.map(function (x) { return x.v; }), days.map(function (x) { return x.n; }), 6) +
        '</div>' +
      '</div>' +
    '</div>';
}
