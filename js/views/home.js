/* ============================================================================
   تبويب اليوم (Home View) — جامعتي OS v87 (Tactile Royal HUD)
   4 طبقات بصرية متناسقة: شريط HUD حي + بوابة جلسة 3D + 5 بوابات ذكية ملوّنة + عدّادات حية
   محمي بالكامل بـ OSKernel.withCircuitBreaker('autopilot_home', ...)
   ============================================================================ */
var _lastApMission = null;
var _lastApSheetText = '';
var _homeCdTimer = null;
var _homeCdUnmount = null;

function _hudArCount(n, one, two, few, many) {
  if (typeof arCount === 'function') return arCount(n, one, two, few, many);
  if (typeof OSKernel !== 'undefined' && OSKernel.arCount) return OSKernel.arCount(n, one, two, few, many);
  var k = Math.abs(Math.floor(Number(n) || 0));
  if (k === 0) return '0 ' + (few || many || one);
  if (k === 1) return one;
  if (k === 2) return two;
  var m = k % 100;
  return (m >= 3 && m <= 10) ? (k + ' ' + few) : (k + ' ' + (many || few || one));
}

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
  return '<svg viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
}

function _portalSvg(kind) {
  var paths = {
    hw: '<rect x="4" y="3" width="16" height="18" rx="3" fill="rgba(255,255,255,.18)"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#fff" stroke-width="2" stroke-linecap="round"/><circle cx="17" cy="16" r="2.2" fill="#93c5fd"/>',
    exam: '<circle cx="12" cy="13" r="8" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.8"/><path d="M12 9v4l2.8 2M9 3h6M12 3v2" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
    summary: '<path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22.5z" fill="rgba(212,175,55,.22)" stroke="#f6df98" stroke-width="1.8"/><path d="M9 7h6M9 11h6M9 15h4" stroke="#f6df98" stroke-width="1.8" stroke-linecap="round"/>',
    teach: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4 4v-4H6.5A2.5 2.5 0 0 1 4 13.5z" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.8"/><path d="M8.5 8.5h7M8.5 12h4.5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
    past: '<path d="M4 19V5M4 19h16" stroke="#fff" stroke-width="2" stroke-linecap="round"/><rect x="7" y="11" width="3" height="6" rx="1" fill="#fde68a"/><rect x="11.5" y="8" width="3" height="9" rx="1" fill="#fff"/><rect x="16" y="5" width="3" height="12" rx="1" fill="rgba(255,255,255,.55)"/>',
    streak: '<path d="M12 2.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z" fill="#e7be6b" stroke="#fff6d6" stroke-width="1.2"/>',
    gauge: '<path d="M4 16a8 8 0 1 1 16 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 16l4-5" stroke="#e7be6b" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="16" r="1.6" fill="#e7be6b"/>'
  };
  return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">' + (paths[kind] || paths.hw) + '</svg>';
}

function _hwCountdownText() {
  var now = new Date();
  var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 22, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  var diffMin = Math.max(0, Math.round((target - now) / 60000));
  var hh = Math.floor(diffMin / 60);
  var mm = diffMin % 60;
  return hh + ' س ' + mm + ' د';
}

function _stopHomeCdTimer() {
  if (_homeCdTimer) { clearInterval(_homeCdTimer); _homeCdTimer = null; }
  if (typeof _homeCdUnmount === 'function') { try { _homeCdUnmount(); } catch (e) {} _homeCdUnmount = null; }
}

function _startHomeCdTimer() {
  _stopHomeCdTimer();
  _homeCdTimer = setInterval(function () {
    var el = document.getElementById('hud-hw-cd');
    if (!el) { _stopHomeCdTimer(); return; }
    el.textContent = _hwCountdownText();
  }, 60000);
  if (typeof registerUnmountHook === 'function') {
    _homeCdUnmount = registerUnmountHook(_stopHomeCdTimer);
  }
}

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
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      done();
    } catch (e) {}
  };
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done).catch(fb);
  } else fb();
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
  if (t === 'OPEN_BOOK_PAGES' && act.bookId && typeof openBookStudio === 'function') openBookStudio(act.bookId, 'read');
  else if (t === 'LINK_LOCAL_PDF_OR_REVIEW') { if (typeof go === 'function') go('lib'); }
  else if (t === 'OPEN_LECTURE' && act.lectureId && typeof viewLecture === 'function') viewLecture(act.lectureId);
  else if (t === 'OPEN_ERROR_LOG' && typeof openErrorLog === 'function') openErrorLog();
  else if (t === 'OPEN_CARDS' && typeof openTool === 'function') openTool('cards');
  else if (t === 'OPEN_TESTS' && typeof openTool === 'function') {
    if (typeof TS !== 'undefined' && act.subject) { TS.mode = 'subject'; TS.sub = act.subject; }
    openTool('tests');
  } else if (t === 'OPEN_PODCAST' && typeof openSubjectPodcast === 'function' && act.subject) openSubjectPodcast(act.subject);
  else if (t === 'REST_TIMER' && typeof openTool === 'function') openTool('timer');
  else if (t === 'OPEN_ADD_LECTURE' && typeof lecForm === 'function') lecForm();
  else if (t === 'OPEN_CHEATSHEET') openLivingCheatSheet(act.subject || '');
  else if (typeof openTool === 'function') openTool('tests');
}

function apLaunchPrimary() {
  if (_lastApMission && _lastApMission.mode === 'cold_start' && _lastApMission.primaryAction && _lastApMission.primaryAction.actionType === 'OPEN_ADD_LECTURE') {
    apRunAction(_lastApMission.primaryAction);
    return;
  }
  if (typeof openStudyRunner === 'function') {
    openStudyRunner(_lastApMission);
    return;
  }
  if (_lastApMission && _lastApMission.primaryAction) apRunAction(_lastApMission.primaryAction);
}

function apLaunchStage(idx) {
  if (typeof openStudyRunner === 'function') {
    openStudyRunner(_lastApMission);
    return;
  }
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
  var last = d.lectures.find(function (l) { return l.id === d.lastLec; }) || d.lectures[d.lectures.length - 1] || null;
  var due = dueCards().length;
  var title = last ? esc(last.title) : (due ? _hudArCount(due, 'بطاقة واحدة جاهزة', 'بطاقتان جاهزتان', 'بطاقات جاهزة', 'بطاقة جاهزة') : 'بداية هادئة لدراستك اليوم');
  return '<div class="hud-hero"><img class="hud-hero-img" src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'"><div class="hud-hero-scrim">' +
    '<h2>' + title + '</h2>' +
    '<p class="hud-hero-sub">أضف محاضرتك أو تابع القراءة مباشرة.</p>' +
    '<button type="button" class="hud-cta-emerald" onclick="' + (last ? ('viewLecture(\'' + esc(last.id) + '\')') : 'lecForm()') + '">' + _homeSvg('play', 16) + (last ? 'متابعة المحاضرة' : 'إضافة محاضرة') + '</button>' +
  '</div></div>';
}

function renderAutopilotSurface(d) {
  if (typeof AutopilotOS === 'undefined' || !AutopilotOS.buildTodayMission) {
    throw new Error('AUTOPILOT_UNAVAILABLE');
  }
  var refs = (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [];
  var mission = AutopilotOS.buildTodayMission(d, { localRefs: refs });
  _lastApMission = mission;
  var curBudget = (AutopilotOS.getBudgetMinutes ? AutopilotOS.getBudgetMinutes(d) : mission.totalMinutes);
  var isMissingPdf = mission.primaryAction && mission.primaryAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW';

  var stepLabels = ['مراجعة', 'درس جديد', 'تثبيت'];
  var stepperHtml = mission.stages.length > 1
    ? '<div class="hud-stepper">' + mission.stages.map(function (st, i) {
        return '<button type="button" class="hud-step" onclick="apLaunchStage(' + i + ')">' +
          '<b>' + (i + 1) + '. ' + (stepLabels[i] || esc(String(st.title || '').replace(/^\d+\.\s*/, ''))) + '</b>' +
          '<span>' + st.minutes + ' د</span>' +
        '</button>';
      }).join('') + '</div>'
    : '';

  var budgetPills = [20, 45, 90].map(function (b) {
    return '<button type="button" class="hud-bud' + (curBudget === b ? ' on' : '') + '" onclick="apSetBudget(' + b + ')">' + b + ' د</button>';
  }).join('');

  var subjChip = mission.subject ? ('<span class="hud-subj-chip">' + esc(mission.subject) + '</span>') : '<span class="hud-subj-chip">خطة اليوم</span>';
  var primaryLabel = mission.mode === 'cold_start' && mission.primaryAction && mission.primaryAction.actionType === 'OPEN_ADD_LECTURE'
    ? 'أضف أول محاضرة'
    : (mission.mode === 'micro_start' ? 'ابدأ المراجعة السريعة' : (mission.mode === 'fatigue_recovery' ? 'ابدأ الاستراحة القصيرة' : 'ابدأ جلسة اليوم الآن'));

  return '<section class="hud-hero mode-' + esc(mission.mode) + '" aria-label="جلسة اليوم">' +
    '<img class="hud-hero-img" src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
    '<div class="hud-hero-scrim">' +
      '<div class="hud-hero-top">' +
        subjChip +
        '<div class="hud-budgets" aria-label="المدة اليومية">' + budgetPills + '</div>' +
      '</div>' +
      '<div class="hud-hero-mid">' +
        '<h2>' + esc(mission.headline) + '</h2>' +
        '<p class="hud-hero-sub">' + esc(mission.subline) + '</p>' +
        stepperHtml +
      '</div>' +
      '<div class="hud-hero-acts">' +
        '<button type="button" class="hud-cta-emerald" onclick="apLaunchPrimary()">' + _homeSvg('play', 17) + esc(primaryLabel) + '</button>' +
        (isMissingPdf ? '<button type="button" class="hud-ghost-btn" onclick="go(\'lib\')">اختر ملف PDF محلياً</button>' : '') +
      '</div>' +
    '</div>' +
  '</section>';
}

function vHome() {
  var u = STATE.user, d = getData();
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

  var todayK = iso();
  var sk = calcStreak();
  var dx = d.dayXp[todayK] || 0;
  var goalXp = d.goal || 100;
  var pctXp = Math.round(Math.min(100, (dx / goalXp) * 100));
  var avg = d.results.length ? Math.round(d.results.reduce(function (s, r) { return s + r.pct; }, 0) / d.results.length) : null;
  var due = dueCards().length;
  var days = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
    var x = new Date(); x.setDate(x.getDate() - 6 + i);
    var k = iso(x);
    return { k: k, n: x.toLocaleDateString('ar', { weekday: 'short' }), v: d.activity[k] || 0 };
  });
  var weekTotal = days.reduce(function (sum, x) { return sum + x.v; }, 0);

  var primarySurfaceHtml = (typeof OSKernel !== 'undefined' && OSKernel.withCircuitBreaker)
    ? OSKernel.withCircuitBreaker('autopilot_home', function () { return renderAutopilotSurface(d); }, renderClassicHomeFallback)
    : (function () { try { return renderAutopilotSurface(d); } catch (e) { return renderClassicHomeFallback(); } })();

  var activeSubj = (_lastApMission && _lastApMission.subject) || '';
  var encSubj = (typeof ea === 'function') ? ea(activeSubj) : encodeURIComponent(activeSubj);
  var dk = (typeof OSKernel !== 'undefined' && OSKernel.localDateKey) ? OSKernel.localDateKey(new Date()) : todayK;
  var srProg = (typeof StudyRunner !== 'undefined' && StudyRunner.getTodayStageProgress)
    ? StudyRunner.getTodayStageProgress(d)
    : { done: 0, total: 3, pct: 0 };

  /* حالة الوظيفة اليومية */
  var hwStore = (d.os && d.os.autoHomework) || {};
  var hwToday = hwStore[dk + ':all'] || (hwStore.latestId && hwStore[hwStore.latestId] && hwStore[hwStore.latestId].dateKey === dk ? hwStore[hwStore.latestId] : null);
  var hwGraded = !!(hwToday && hwToday.status === 'graded' && hwToday.score != null);
  var hwBadge = hwGraded ? (hwToday.score + '/10') : 'بانتظار الحل';

  /* عدد نقاط ملخّص ليلة الامتحان */
  var csCount = 0;
  if (typeof AutopilotOS !== 'undefined' && AutopilotOS.buildLivingCheatSheet) {
    try {
      var sh = AutopilotOS.buildLivingCheatSheet(d, activeSubj);
      csCount = (sh.dangerPoints.length + sh.confusionsAndGaps.length + sh.criticalFormulas.length);
    } catch (e) {}
  }

  /* حالة تحليل الدورات السابقة */
  var dnaEntry = activeSubj && d.os && d.os.professorDna && d.os.professorDna[activeSubj];
  var dnaBadge = dnaEntry ? 'مُحلّل' : 'أضف دورة سابقة';

  /* أقرب امتحان للعدادات السفلية */
  var nextEx = d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); })[0];
  var examSlotVal = 'لا يوجد';
  var examSlotSub = 'أضف امتحاناً';
  if (nextEx) {
    var hrs = Math.max(0, Math.floor((examTs(nextEx) - Date.now()) / 3600000));
    var dd = Math.floor(hrs / 24);
    var rh = hrs % 24;
    examSlotVal = dd > 0 ? (_hudArCount(dd, 'يوم واحد', 'يومان', 'أيام', 'يوماً') + ' ' + rh + ' س') : _hudArCount(Math.max(1, hrs), 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة');
    examSlotSub = esc(nextEx.subject || nextEx.kind || 'امتحان');
  }

  var initialLetter = esc((u.name || 'ط').trim().charAt(0));
  var hudTop =
    '<div class="hud-top-bar">' +
      '<div class="hud-user">' +
        '<span class="hud-avatar" aria-hidden="true">' + initialLetter + '</span>' +
        '<div class="hud-user-txt"><b>' + esc(u.name.split(' ')[0]) + '</b><small>المستوى ' + xpLevel(d.xp) + '</small></div>' +
      '</div>' +
      '<div class="hud-prog-wrap" aria-label="تقدّم جلسة اليوم">' +
        '<div class="hud-prog-lbl"><span>اليوم</span><b dir="ltr">' + srProg.done + '/' + srProg.total + '</b></div>' +
        '<div class="hud-prog-track"><i style="width:' + srProg.pct + '%"></i></div>' +
      '</div>' +
      '<div class="hud-top-right">' +
        '<span class="hud-streak" title="سلسلة الأيام">' + _portalSvg('streak') + '<b>' + sk + '</b></span>' +
        (!hwGraded ? '<span class="hud-pulse-dot" title="وظيفة يومية بانتظار الحل"></span>' : '') +
        '<button type="button" class="hud-ready-btn" onclick="openReadinessShowcase()" aria-label="تقرير الجاهزية">' + _portalSvg('gauge') + '</button>' +
      '</div>' +
    '</div>';

  var portalsGrid =
    '<div class="hud-portals" aria-label="بوابات الدراسة الذكية">' +
      '<button type="button" class="hud-portal p-sapphire" onclick="openDailyHomeworkModal()">' +
        '<span class="hud-p-ic">' + _portalSvg('hw') + '</span>' +
        '<span class="hud-p-badge">' + esc(hwBadge) + '</span>' +
        '<b>الوظيفة اليومية</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-violet" onclick="openTimedExamSimulator(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _portalSvg('exam') + '</span>' +
        '<span class="hud-p-badge">تحدّي الوقت</span>' +
        '<b>محاكاة الامتحان المؤقّت</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-obsidian" onclick="openLivingCheatSheet()">' +
        '<span class="hud-p-ic">' + _portalSvg('summary') + '</span>' +
        '<span class="hud-p-badge">' + _hudArCount(csCount, 'نقطة واحدة', 'نقطتان', 'نقاط', 'نقطة') + '</span>' +
        '<b>ملخّص ليلة الامتحان</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-teal" onclick="openTeachBackModal(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _portalSvg('teach') + '</span>' +
        '<span class="hud-p-badge">تثبيت الفهم</span>' +
        '<b>اشرح الفكرة بأسلوبك</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-amber span-2" onclick="openPastExamsModal(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _portalSvg('past') + '</span>' +
        '<div class="hud-p-wide-txt"><b>تحليل الدورات السابقة</b><small>استخلاص أنماط الأسئلة والمواضيع المتكررة</small></div>' +
        '<span class="hud-p-badge">' + esc(dnaBadge) + '</span>' +
      '</button>' +
    '</div>';

  var slotsHtml =
    '<div class="hud-slots">' +
      '<button type="button" class="hud-slot" onclick="openDailyHomeworkModal()">' +
        '<small>تسليم الوظيفة</small><b id="hud-hw-cd">' + _hwCountdownText() + '</b>' +
      '</button>' +
      '<button type="button" class="hud-slot" onclick="go(\'lec\')">' +
        '<small>أقرب امتحان</small><b>' + examSlotVal + '</b><span class="hud-slot-sub">' + examSlotSub + '</span>' +
      '</button>' +
      '<button type="button" class="hud-slot" onclick="openTool(\'cards\')">' +
        '<small>بطاقات المراجعة</small><b>' + _hudArCount(due, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') + '</b>' +
      '</button>' +
    '</div>';

  var attWarnHtml = (function () {
    if (typeof attCalc !== 'function') return '';
    var risky = knownSubjects().map(attCalc).filter(function (s) {
      return (s.level === 'danger' || s.level === 'deprived') && s.absentCount > 0;
    });
    if (!risky.length) return '';
    var top = risky[0];
    return '<button type="button" class="ui-alert-row" onclick="openSubjectScheduleTab(decodeURIComponent(\'' + ea(top.subject) + '\'))">' +
      '<span class="tile-ic" style="background:var(--bad-soft);color:var(--bad)">' + _homeSvg('alert', 20) + '</span>' +
      '<span class="grow"><b>تنبيه غياب: ' + esc(top.subject) + '</b><small>' + esc(top.label) + '</small></span>' +
      uiChevronSvg() +
    '</button>';
  })();

  $('view').innerHTML =
    hudTop +
    '<div class="home-desk-grid">' +
      '<div class="home-col-main">' +
        primarySurfaceHtml +
        portalsGrid +
        slotsHtml +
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
            '<button type="button" class="pill" onclick="openReadinessShowcase()">تقرير الجاهزية</button>' +
          '</div>' +
          '<div class="kpi-strip">' +
            '<div><b>' + sk + '</b>يوم متواصل</div>' +
            '<div><b>' + d.lectures.length + '</b>محاضرة</div>' +
            '<div><b>' + (avg === null ? '—' : avg + '%') + '</b>متوسط النتائج</div>' +
          '</div>' +
        '</div>' +

        '<div class="ui-spark-card">' +
          '<div class="ui-spark-hd"><b>إيقاع آخر 7 أيام</b><small>' + _hudArCount(weekTotal, 'نشاط واحد', 'نشاطان', 'أنشطة', 'نشاطاً') + '</small></div>' +
          uiAreaSparkline(days.map(function (x) { return x.v; }), days.map(function (x) { return x.n; }), 6) +
        '</div>' +
      '</div>' +
    '</div>';

  _startHomeCdTimer();
}
