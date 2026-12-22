/* ============================================================================
   تبويب اليوم (Home View) — جامعتي OS v66
   4 مناطق هادئة ومنظمة: البانر المعماري + بطاقة النبض + شريط الاستوديو + الإيقاع الأسبوعي
============================================================================ */
function hwDueDays(h) {
  return h.due ? Math.ceil((new Date(h.due + 'T00:00') - new Date(iso() + 'T00:00')) / 864e5) : 999;
}

function _homeSvg(name) {
  var p = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    cards: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11a2 2 0 0 1 2 2v11"/>',
    test: '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',
    hw: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pod: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4"/>',
    alert: '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/>'
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (p[name] || p.plus) + '</svg>';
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
      '<button type="button" class="ui-icon-btn" style="width:34px;height:34px;border-radius:11px" aria-label="البحث الشامل" onclick="openGlobalSearch()">' + uiIconSvg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 16) + '</button>' +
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

  /* المنطقة 1: البانر المعماري التحريري (يركّز على أهم قرار واحد) */
  var heroKicker, heroTitle, heroSub, heroProg = '', heroActs = '';
  if (next) {
    heroKicker = esc(next.kind || 'امتحان قادم') + ' · ' + esc(next.subject);
    heroTitle = '<span data-cd="' + esc(next.date) + '" data-tm="' + esc(next.time || '') + '">' + fullCd(next.date, next.time) + '</span>';
    heroSub = fmtDate(next.date) + (next.time ? ' · ' + fmtTime(next.time) : '') + (next.hall ? ' · ' + esc(next.hall) : '');
    heroActs =
      (last
        ? '<button type="button" class="ui-hero-btn" onclick="viewLecture(\'' + esc(last.id) + '\')">' + _homeSvg('play') + 'تابع المحاضرة</button>'
        : '<button type="button" class="ui-hero-btn" onclick="openTool(\'tests\')">' + _homeSvg('test') + 'اختبر جاهزيتك</button>') +
      '<button type="button" class="ui-hero-btn ghost" onclick="openGlobalSearch()">' + _homeSvg('search') + 'بحث شامل</button>';
  } else if (last) {
    heroKicker = 'متابعة القراءة · ' + esc(last.subject);
    heroTitle = esc(last.title);
    heroSub = 'صفحة ' + (last.lastPage || 1) + ' من ' + lecPages(last).length + ' · ' + lastPct + '% مقروء';
    heroProg = '<div class="ui-hero-prog"><i style="width:' + lastPct + '%"></i></div>';
    heroActs =
      '<button type="button" class="ui-hero-btn" onclick="viewLecture(\'' + esc(last.id) + '\')">' + _homeSvg('play') + 'أكمل القراءة</button>' +
      '<button type="button" class="ui-hero-btn ghost" onclick="openSubjectPodcast(\'' + esc(last.subject) + '\',\'' + esc(last.id) + '\')">' + _homeSvg('pod') + (lastPod && lastPod.pct > 0 ? lastPod.pct + '%' : 'بودكاست') + '</button>';
  } else {
    heroKicker = 'تركيز اليوم · المستوى ' + xpLevel(d.xp);
    heroTitle = due ? (due + ' بطاقة جاهزة للمراجعة') : (pendingHw.length ? (pendingHw.length + ' واجب قيد المتابعة') : 'بداية هادئة ليومك الدراسي');
    heroSub = 'أضف أول محاضرة PDF أو استعن بالبحث الشامل لبدء رحلتك';
    heroActs =
      '<button type="button" class="ui-hero-btn" onclick="lecForm()">' + _homeSvg('plus') + 'إضافة محاضرة</button>' +
      '<button type="button" class="ui-hero-btn ghost" onclick="openGlobalSearch()">' + _homeSvg('search') + 'بحث شامل</button>';
  }

  /* المنطقة 2: التنبيهات السياقية (تظهر فقط عند الحاجة الفعلية) */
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
      '<span class="tile-ic" style="background:var(--bad-soft);color:var(--bad)">' + _homeSvg('alert') + '</span>' +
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
      '<span class="tile-ic bronze">' + _homeSvg('compass') + '</span>' +
      '<span class="grow"><b>أولوية المراجعة: ' + esc(top.subject) + '</b><small>الجاهزية ' + top.readiness + '%' + (top.daysToExam != null ? ' · متبقي ' + top.daysToExam + ' يوم' : '') + '</small></span>' +
      '<span class="chip warn">خطر ' + top.risk + '%</span>' +
      uiChevronSvg() +
    '</button>';
  })();

  var todayDateLbl = new Date().toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' });

  $('view').innerHTML =
    '<div class="ui-home-greet">' +
      '<div><small>' + greet + ' · ' + todayDateLbl + '</small><h1>' + esc(u.name.split(' ')[0]) + '</h1></div>' +
      '<button type="button" class="btn g sm" onclick="go(\'ai\');newChat()">محادثة</button>' +
    '</div>' +

    /* 1. البانر المعماري التحريري */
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

    /* 2. بطاقة النبض الموحّدة (حلقة XP + مؤشرات اليوم) */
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

    /* 3. شريط الاستوديو السريع (بنقرة واحدة) */
    '<div class="ui-strip qa-grid">' +
      '<button type="button" class="ui-strip-btn" onclick="openTool(\'cards\')">' +
        (due ? '<span class="ui-strip-badge">' + due + '</span>' : '') +
        '<span class="tile-ic">' + _homeSvg('cards') + '</span><b>بطاقاتي</b></button>' +
      '<button type="button" class="ui-strip-btn" onclick="openTool(\'tests\')">' +
        '<span class="tile-ic sage">' + _homeSvg('test') + '</span><b>اختبار</b></button>' +
      '<button type="button" class="ui-strip-btn" onclick="openTool(\'timer\')">' +
        '<span class="tile-ic bronze">' + _homeSvg('timer') + '</span><b>تركيز</b></button>' +
      '<button type="button" class="ui-strip-btn" onclick="lecForm()">' +
        '<span class="tile-ic slate">' + _homeSvg('plus') + '</span><b>محاضرة</b></button>' +
    '</div>' +

    attWarnHtml +
    radarHtml +

    /* 4. الخط الزمني لمهام اليوم */
    '<div class="sec-lbl"><span>مسار اليوم</span>' +
      (hasLife ? '<button type="button" class="pill" style="padding:2px 10px;font-size:11px" onclick="openTool(\'life\')">الجدول</button>' : '') +
    '</div>' +
    (hasLife
      ? (todayEv.length
          ? '<div class="ui-timeline">' + todayEv.map(evRow).join('') + '</div>'
          : '<div class="ui-row-group"><button type="button" class="ui-row" onclick="openTool(\'life\')"><span class="tile-ic sage">' + _homeSvg('test') + '</span><span class="grow"><b>لا مهام متبقية اليوم</b><small>وقت مثالي لمراجعة خفيفة أو راحة هادئة</small></span>' + uiChevronSvg() + '</button></div>')
      : '<div class="ui-row-group"><button type="button" class="ui-row" onclick="openTool(\'life\')"><span class="tile-ic bronze">' + _homeSvg('hw') + '</span><span class="grow"><b>رتّب يومك الدراسي</b><small>إعداد سريع للمواعيد والواجبات والتذكيرات</small></span>' + uiChevronSvg() + '</button></div>') +

    /* مخطط المساحة الانسيابي (آخر 7 أيام) */
    '<div class="ui-spark-card">' +
      '<div class="ui-spark-hd"><b>إيقاع آخر 7 أيام</b><small>' + weekTotal + ' نشاط</small></div>' +
      uiAreaSparkline(days.map(function (x) { return x.v; }), days.map(function (x) { return x.n; }), 6) +
    '</div>';
}
