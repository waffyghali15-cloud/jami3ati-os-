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

function _apModeMeta(mode) {
  var map = {
    normal: { label: 'خطة اليوم الدراسية', cls: 'normal' },
    micro_start: { label: 'مراجعة سريعة (3 دقائق)', cls: 'micro' },
    exam_triage_72h: { label: 'مراجعة ما قبل الامتحان', cls: 'triage' },
    fatigue_recovery: { label: 'استراحة قصيرة', cls: 'recover' },
    cold_start: { label: 'بداية جديدة', cls: 'cold' }
  };
  return map[mode] || map.normal;
}

var _lastApMission = null;
var _lastApSheetText = '';
function apSetBudget(mins) {
  if (typeof AutopilotOS === 'undefined') return;
  AutopilotOS.setBudgetMinutes(getData(), mins);
  if (typeof persistData === 'function') persistData();
  render();
}

function apCopyCheatSheet() {
  var txt = _lastApSheetText || '';
  if (!txt) return;
  var done = function () { if (typeof toast === 'function') toast('تم نسخ ملخّص ليلة الامتحان.'); };
  var fb = function () {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    } catch (e) {}
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done).catch(fb);
  } else {
    fb();
  }
}

function apRunAction(act) {
  if (!act || !act.actionType) return;
  try {
    if (typeof OSKernel !== 'undefined' && OSKernel.SessionJournal) {
      OSKernel.SessionJournal.update({ route: 'home:autopilot', lastAction: act.actionType, subject: act.subject || '' });
      OSKernel.SessionJournal.flush();
    }
  } catch (e) {}
  var t = act.actionType;
  if (t === 'OPEN_BOOK_PAGES' && act.bookId && typeof openBookStudio === 'function') {
    openBookStudio(act.bookId, 'read');
  } else if (t === 'LINK_LOCAL_PDF_OR_REVIEW') {
    if (typeof go === 'function') go('lib');
  } else if (t === 'OPEN_LECTURE' && act.lectureId && typeof viewLecture === 'function') {
    viewLecture(act.lectureId);
  } else if (t === 'OPEN_ERROR_LOG' && typeof openErrorLog === 'function') {
    openErrorLog();
  } else if (t === 'OPEN_CARDS' && typeof openTool === 'function') {
    openTool('cards');
  } else if (t === 'OPEN_TESTS' && typeof openTool === 'function') {
    if (typeof TS !== 'undefined' && act.subject) { TS.mode = 'subject'; TS.sub = act.subject; }
    openTool('tests');
  } else if (t === 'OPEN_PODCAST' && typeof openSubjectPodcast === 'function' && act.subject) {
    openSubjectPodcast(act.subject);
  } else if (t === 'REST_TIMER' && typeof openTool === 'function') {
    openTool('timer');
  } else if (t === 'OPEN_ADD_LECTURE' && typeof lecForm === 'function') {
    lecForm();
  } else if (t === 'OPEN_CHEATSHEET') {
    openLivingCheatSheet(act.subject || '');
  } else if (typeof openTool === 'function') {
    openTool('tests');
  }
}

function apLaunchPrimary() {
  if (_lastApMission && _lastApMission.primaryAction) apRunAction(_lastApMission.primaryAction);
}

function apLaunchStage(idx) {
  if (_lastApMission && _lastApMission.stages && _lastApMission.stages[idx] && _lastApMission.stages[idx].action) {
    apRunAction(_lastApMission.stages[idx].action);
  }
}

function openLivingCheatSheet(subject) {
  if (typeof AutopilotOS === 'undefined' || !AutopilotOS.buildLivingCheatSheet) return;
  var targetSubj = (subject != null) ? subject : ((_lastApMission && _lastApMission.subject) || '');
  var sheet = AutopilotOS.buildLivingCheatSheet(getData(), targetSubj);
  var lines = ['ملخّص ليلة الامتحان · ' + sheet.subject];
  if (sheet.dangerPoints.length) {
    lines.push('', 'نقاط تحتاج مراجعة:');
    sheet.dangerPoints.forEach(function (p) { lines.push('- ' + p.titleRaw + (p.detailRaw ? ' — ' + p.detailRaw : '')); });
  }
  if (sheet.confusionsAndGaps.length) {
    lines.push('', 'مقارنات وأساسيات مرتبطة:');
    sheet.confusionsAndGaps.forEach(function (c) { lines.push('- ' + c.titleRaw + ' — ' + c.noteRaw); });
  }
  if (sheet.professorTraps.length) {
    lines.push('', 'ملاحظات من الدورات السابقة:');
    sheet.professorTraps.forEach(function (t) { lines.push('- ' + t.textRaw); });
  }
  if (sheet.criticalFormulas.length) {
    lines.push('', 'المعادلات والمفاهيم الأساسية:');
    sheet.criticalFormulas.forEach(function (f) { lines.push('- ' + f.raw); });
  }
  _lastApSheetText = lines.join('\n');

  var escBox = function (arr, renderFn, emptyMsg) {
    return arr && arr.length ? arr.map(renderFn).join('') : '<div class="ap-cs-empty">' + emptyMsg + '</div>';
  };
  var html =
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="forceCloseOv()">← رجوع</button>' +
      '<b>ملخّص ليلة الامتحان</b>' +
    '</div>' +
    '<div class="ov-body ap-cs-body">' +
      '<div class="ap-cs-note">ملخّص محلي 100% · ' + esc(sheet.subject) + ' · يعمل بدون إنترنت</div>' +
      '<div class="ap-cs-acts">' +
        '<button type="button" class="tb-btn" onclick="apCopyCheatSheet()">نسخ الملخّص</button>' +
        '<button type="button" class="tb-btn" onclick="window.print()">طباعة</button>' +
      '</div>' +
      '<section class="ap-cs-sec"><h3>نقاط تحتاج مراجعة</h3>' +
        escBox(sheet.dangerPoints, function (p) {
          return '<div class="ap-cs-item"><b>' + p.titleHtml + '</b>' + (p.detailHtml ? '<small>' + p.detailHtml + '</small>' : '') + (p.page ? '<span class="ap-cs-pg">ص ' + p.page + '</span>' : '') + '</div>';
        }, 'لا توجد أخطاء متكررة مسجّلة حتى الآن.') +
      '</section>' +
      '<section class="ap-cs-sec"><h3>مقارنات وأساسيات مرتبطة</h3>' +
        escBox(sheet.confusionsAndGaps, function (c) {
          return '<div class="ap-cs-item"><b>' + c.titleHtml + '</b><small>' + c.noteHtml + '</small></div>';
        }, 'لا توجد مقارنات أو أساسيات مرتبطة تحتاج مراجعة حالياً.') +
      '</section>' +
      (sheet.professorTraps.length
        ? '<section class="ap-cs-sec"><h3>ملاحظات من الدورات السابقة</h3>' +
            sheet.professorTraps.map(function (t) { return '<div class="ap-cs-item">' + t.textHtml + '</div>'; }).join('') +
          '</section>'
        : '') +
      '<section class="ap-cs-sec"><h3>المعادلات والمفاهيم الأساسية</h3>' +
        escBox(sheet.criticalFormulas, function (f) {
          return '<div class="ap-cs-item ap-cs-math" dir="ltr">' + f.html + '</div>';
        }, 'ستظهر المعادلات والمفاهيم الأساسية تلقائياً من أخطائك وملاحظاتك.') +
      '</section>' +
    '</div>';
  openOv(html);
  if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    try { MathRender.renderIn($('ov')); } catch (e) {}
  }
}

function renderClassicHomeFallback() {
  var d = getData();
  var next = d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); })[0];
  var due = dueCards().length;
  var pendingHw = d.hw.filter(function (x) { return !x.done; }).sort(function (a, b) { return hwDueDays(a) - hwDueDays(b); });
  var last = d.lectures.find(function (l) { return l.id === d.lastLec; }) || d.lectures[d.lectures.length - 1] || null;
  var lastPct = last ? Math.round(((last.maxPage || 0) / Math.max(1, lecPages(last).length)) * 100) : 0;
  var heroKicker = next ? (esc(next.kind || 'امتحان قادم') + ' · ' + esc(next.subject)) : (last ? ('متابعة القراءة · ' + esc(last.subject)) : ('تركيز اليوم · المستوى ' + xpLevel(d.xp)));
  var heroTitle = next ? ('<span data-cd="' + esc(next.date) + '" data-tm="' + esc(next.time || '') + '">' + fullCd(next.date, next.time) + '</span>') : (last ? esc(last.title) : (due ? (due + ' بطاقة جاهزة للمراجعة') : (pendingHw.length ? (pendingHw.length + ' واجب قيد المتابعة') : 'بداية هادئة ليومك الدراسي')));
  var heroSub = next ? (fmtDate(next.date) + (next.hall ? ' · ' + esc(next.hall) : '')) : (last ? ('صفحة ' + (last.lastPage || 1) + ' من ' + lecPages(last).length + ' · ' + lastPct + '%') : 'أضف أول محاضرة PDF لبدء الدراسة');
  return '<div class="ui-hero-art"><img src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'"><div class="ui-hero-scrim"><div><span class="ui-hero-kicker">' + heroKicker + '</span><div class="ui-hero-title">' + heroTitle + '</div><div class="ui-hero-sub">' + heroSub + '</div></div><div class="ui-hero-acts">' +
    (last ? '<button type="button" class="ui-hero-btn" onclick="viewLecture(\'' + esc(last.id) + '\')">' + _homeSvg('play', 14) + 'تابع المحاضرة</button>' : '<button type="button" class="ui-hero-btn" onclick="lecForm()">' + _homeSvg('plus', 15) + 'إضافة محاضرة</button>') +
    '<button type="button" class="ui-hero-btn ghost" onclick="openGlobalSearch()">' + _homeSvg('search', 15) + 'بحث شامل</button></div></div></div>';
}

function renderAutopilotSurface(d) {
  if (typeof AutopilotOS === 'undefined' || !AutopilotOS.buildTodayMission) {
    throw new Error('AUTOPILOT_UNAVAILABLE');
  }
  var refs = (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [];
  var mission = AutopilotOS.buildTodayMission(d, { localRefs: refs });
  _lastApMission = mission;
  var meta = _apModeMeta(mission.mode);
  var curBudget = (AutopilotOS.getBudgetMinutes ? AutopilotOS.getBudgetMinutes(d) : mission.totalMinutes);
  var predHtml = '';
  if (mission.prediction && mission.prediction.calibrated) {
    predHtml = '<div class="ap-pred"><b>' + mission.prediction.score + '%</b><span dir="ltr">±' + mission.prediction.confidenceBand + '%</span><small>التقدير المتوقّع</small></div>';
  } else {
    predHtml = '<div class="ap-pred cold"><small>' + esc((mission.prediction && mission.prediction.label) || 'بانتظار معايرة المستوى') + '</small></div>';
  }
  var isMissingPdf = mission.primaryAction && mission.primaryAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW';
  var primaryLabel = isMissingPdf
    ? 'اختر ملف PDF على هذا الجهاز'
    : (mission.mode === 'micro_start' ? 'ابدأ المراجعة السريعة' : (mission.mode === 'fatigue_recovery' ? 'ابدأ الاستراحة القصيرة' : 'ابدأ دراسة اليوم'));

  var stagesHtml = mission.stages.map(function (st, i) {
    var cleanTitle = String(st.title || '').replace(/^\d+\.\s*/, '');
    return '<button type="button" class="ap-stage" onclick="apLaunchStage(' + i + ')">' +
      '<span class="ap-st-num">' + (i + 1) + '</span>' +
      '<span class="ap-st-body"><b>' + esc(cleanTitle) + '</b><small>' + esc(st.detail) + '</small></span>' +
      '<span class="ap-st-min">' + st.minutes + ' د</span>' +
    '</button>';
  }).join('');

  var budgetPills = [20, 45, 90].map(function (b) {
    return '<button type="button" class="ap-bud' + (curBudget === b ? ' on' : '') + '" onclick="apSetBudget(' + b + ')">' + b + ' د</button>';
  }).join('');

  return '<section class="ap-card ap-mode-' + meta.cls + '" aria-label="خطة اليوم الدراسية">' +
    '<div class="ap-top">' +
      '<span class="ap-badge"><i class="sdot"></i>' + meta.label + '</span>' +
      '<div class="ap-budgets" aria-label="الوقت المتاح اليوم">' + budgetPills + '</div>' +
    '</div>' +
    '<div class="ap-head-row">' +
      '<div class="ap-head-txt"><h2>' + esc(mission.headline) + '</h2><p>' + esc(mission.subline) + '</p></div>' +
      predHtml +
    '</div>' +
    (mission.scoreDecayPts > 0 ? '<div class="ap-warn decay">أثر الانقطاع على العلامة المتوقّعة: <b dir="ltr">−' + mission.scoreDecayPts + '</b> نقطة — مراجعة قصيرة تحافظ على مستواك.</div>' : '') +
    (mission.paretoMode && mission.mode !== 'micro_start' ? '<div class="ap-warn pareto">التركيز على الأولويات: الوقت المتاح محدود؛ تم ترتيب المواضيع الأعلى أهمية أولاً.</div>' : '') +
    '<div class="ap-stages">' + stagesHtml + '</div>' +
    '<div class="ap-ctas">' +
      '<button type="button" class="ap-cta-main" onclick="apLaunchPrimary()">' + _homeSvg('play', 16) + esc(primaryLabel) + '</button>' +
      '<button type="button" class="ap-cta-sec" onclick="openLivingCheatSheet()">' + (isMissingPdf ? 'افتح ملخّص ليلة الامتحان' : 'ملخّص ليلة الامتحان') + '</button>' +
    '</div>' +
  '</section>';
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

  var primarySurfaceHtml = (typeof OSKernel !== 'undefined' && OSKernel.withCircuitBreaker)
    ? OSKernel.withCircuitBreaker('autopilot_home', function () { return renderAutopilotSurface(d); }, renderClassicHomeFallback)
    : (function () { try { return renderAutopilotSurface(d); } catch (e) { return renderClassicHomeFallback(); } })();

  var dailyHwHtml = (function () {
    if (typeof MentorAI === 'undefined' || typeof openDailyHomeworkModal !== 'function') return '';
    var dk = (typeof OSKernel !== 'undefined' && OSKernel.localDateKey) ? OSKernel.localDateKey(new Date()) : iso();
    var store = (d.os && d.os.autoHomework) || {};
    var hw = store[dk + ':all'] || (store.latestId && store[store.latestId] && store[store.latestId].dateKey === dk ? store[store.latestId] : null);
    var statusTxt = (hw && hw.status === 'graded' && hw.score != null)
      ? ('الدرجة ' + hw.score + '/10')
      : 'بانتظار الحل · التسليم 22:00';
    var badgeCls = (hw && hw.status === 'graded') ? (hw.score >= 6 ? 'ok' : 'warn') : '';
    return '<button type="button" class="ap-hw-strip" onclick="openDailyHomeworkModal()">' +
      '<span class="grow"><b>الوظيفة اليومية</b><small>' + statusTxt + '</small></span>' +
      '<span class="chip ' + badgeCls + '">' + ((hw && hw.status === 'graded') ? 'مراجعة' : 'فتح') + '</span>' +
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
        primarySurfaceHtml +
        dailyHwHtml +
        attWarnHtml +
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
