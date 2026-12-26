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

function _resolveHomeActiveSubject(d) {
  var all = (typeof jmtAllSubjects === 'function') ? jmtAllSubjects() : knownSubjects();
  var saved = (typeof jmtGetActiveSubject === 'function') ? jmtGetActiveSubject(d) : ((d && d.os && d.os.activeSubject) || '');
  if (saved && all.some(function (s) { return (typeof jmtNormSubj === 'function' ? jmtNormSubj(s) === jmtNormSubj(saved) : s === saved); })) {
    return all.find(function (s) { return (typeof jmtNormSubj === 'function' ? jmtNormSubj(s) === jmtNormSubj(saved) : s === saved); });
  }
  return all[0] || '';
}

function apPickSubject(encSubj) {
  var chosen = decodeURIComponent(encSubj || '');
  if (typeof jmtSetActiveSubject === 'function') jmtSetActiveSubject(chosen, true);
  else {
    var d = getData();
    d.os = d.os || {};
    d.os.activeSubject = chosen;
    if (typeof persistData === 'function') persistData();
    render();
  }
}

function openLivingCheatSheet(subject) {
  if (typeof AutopilotOS === 'undefined' || !AutopilotOS.buildLivingCheatSheet) return;
  var d = getData();
  var targetSubj = String(subject || '').trim() || _resolveHomeActiveSubject(d);
  if (!targetSubj && typeof jmtOpenSubjectPicker === 'function') {
    jmtOpenSubjectPicker('ملخّص ليلة الامتحان', function (picked) { openLivingCheatSheet(picked); });
    return;
  }
  var sheet = AutopilotOS.buildLivingCheatSheet(d, targetSubj);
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
    return arr && arr.length ? arr.map(renderFn).join('') : '<div class="jmt-paper-empty">' + emptyMsg + '</div>';
  };
  var innerHtml =
    '<div class="ap-cs-acts">' +
      '<button type="button" class="jmt-paper-btn-primary" onclick="apCopyCheatSheet()">نسخ الملخّص</button>' +
      '<button type="button" class="jmt-paper-btn-sec" onclick="window.print()">طباعة</button>' +
    '</div>' +
    '<section class="jmt-paper-sec"><h3>نقاط تحتاج مراجعة</h3>' +
      escBox(sheet.dangerPoints, function (p) {
        return '<div class="jmt-paper-item"><b>' + p.titleHtml + '</b>' + (p.detailHtml ? '<small>' + p.detailHtml + '</small>' : '') + (p.page ? '<span class="jmt-paper-pg">ص ' + p.page + '</span>' : '') + '</div>';
      }, 'لا توجد أخطاء متكررة مسجّلة لهذه المادة حتى الآن.') +
    '</section>' +
    '<section class="jmt-paper-sec"><h3>مقارنات وأساسيات مرتبطة</h3>' +
      escBox(sheet.confusionsAndGaps, function (c) {
        return '<div class="jmt-paper-item"><b>' + c.titleHtml + '</b><small>' + c.noteHtml + '</small></div>';
      }, 'لا توجد مقارنات أو أساسيات مرتبطة تحتاج مراجعة حالياً.') +
    '</section>' +
    (sheet.professorTraps.length
      ? '<section class="jmt-paper-sec"><h3>ملاحظات من الدورات السابقة</h3>' +
          sheet.professorTraps.map(function (t) { return '<div class="jmt-paper-item">' + t.textHtml + '</div>'; }).join('') +
        '</section>'
      : '') +
    '<section class="jmt-paper-sec"><h3>المعادلات والمفاهيم الأساسية</h3>' +
      escBox(sheet.criticalFormulas, function (f) {
        var arN = (String(f.raw || '').match(/[\u0600-\u06FF]/g) || []).length;
        var isMathOnly = arN < 4;
        return '<div class="jmt-paper-item' + (isMathOnly ? ' jmt-paper-math' : '') + '" dir="' + (isMathOnly ? 'ltr' : 'rtl') + '">' + f.html + '</div>';
      }, 'ستظهر المعادلات والمفاهيم السليمة تلقائياً من محاضرات وكتب هذه المادة.') +
    '</section>';

  var paper = (typeof jmtPaperOpenHtml === 'function')
    ? jmtPaperOpenHtml({ subject: sheet.subject, docType: 'ملخّص ليلة الامتحان · محلي 100%', rightMeta: iso() }) + innerHtml + jmtPaperCloseHtml()
    : '<article class="jmt-paper-sheet"><div class="jmt-paper-body">' + innerHtml + '</div></article>';

  var html =
    '<div class="ov-head">' +
      (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn x-btn" onclick="forceCloseOv()">رجوع</button>') +
      '<b>ملخّص ليلة الامتحان · ' + esc(sheet.subject) + '</b>' +
    '</div>' +
    '<div class="ov-body jmt-cs-scroll">' + paper + '</div>';
  openOv(html);
  if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    try { MathRender.renderIn($('ov')); } catch (e) {}
  }
}

function _home3d(name, sz, eager) {
  if (typeof renderOsIcon === 'function') return renderOsIcon(name, { size: sz || 36, eager: !!eager });
  return _portalSvg('hw');
}

function _sparkSvg(cls) {
  return '<svg class="hud-cta-spark ' + cls + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 6.6L20.5 10.5l-6.6 1.9L12 19l-1.9-6.6L3.5 10.5l6.6-1.9z"/></svg>';
}

function _homeGoalRing(done, total) {
  var t = Math.max(1, Number(total) || 3);
  var d = Math.max(0, Math.min(t, Number(done) || 0));
  var r = 25, c = 2 * Math.PI * r;
  var off = c * (1 - d / t);
  var nodes = [
    [33, 5], [57, 19], [57, 47], [33, 61], [9, 47], [9, 19]
  ].slice(0, 4);
  var dots = [
    [33, 8], [58, 33], [33, 58], [8, 33]
  ].map(function (pt, idx) {
    var lit = idx < Math.max(1, d);
    return '<rect x="' + (pt[0] - 3.2) + '" y="' + (pt[1] - 3.2) + '" width="6.4" height="6.4" rx="1.2" transform="rotate(45 ' + pt[0] + ' ' + pt[1] + ')" fill="' + (lit ? '#f6dc8c' : '#1b353c') + '" stroke="' + (lit ? '#fff6d6' : 'rgba(229,193,104,.55)') + '" stroke-width="1"/>';
  }).join('');
  void nodes;
  return '<svg viewBox="0 0 66 66" aria-hidden="true">' +
    '<defs><linearGradient id="hud-rg-gold" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#f6dc8c"/><stop offset="55%" stop-color="#e5c168"/><stop offset="100%" stop-color="#b88a2e"/>' +
    '</linearGradient></defs>' +
    '<circle cx="33" cy="33" r="' + r + '" fill="rgba(7,17,22,0.58)" stroke="rgba(229,193,104,0.22)" stroke-width="4.5"/>' +
    '<circle cx="33" cy="33" r="' + r + '" fill="none" stroke="url(#hud-rg-gold)" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 33 33)"/>' +
    dots +
  '</svg>' +
  '<span class="hud-ring-txt"><b dir="ltr">' + d + '/' + t + '</b><small>اليوم</small></span>';
}

function renderClassicHomeFallback() {
  var d = getData();
  var last = d.lectures.find(function (l) { return l.id === d.lastLec; }) || d.lectures[d.lectures.length - 1] || null;
  var due = dueCards().length;
  var title = last ? esc(last.title) : (due ? _hudArCount(due, 'بطاقة واحدة جاهزة', 'بطاقتان جاهزتان', 'بطاقات جاهزة', 'بطاقة جاهزة') : 'بداية هادئة لدراستك اليوم');
  return '<div class="hud-hero"><div class="hud-hero-scrim">' +
    '<div class="hud-hero-head"><span class="hud-hero-ico">' + _home3d('subj-general', 52, true) + '</span><div class="hud-hero-titles"><h2>' + title + '</h2><p class="hud-hero-sub">أضف محاضرتك أو تابع القراءة مباشرة.</p></div></div>' +
    '<button type="button" class="hud-cta-emerald" onclick="' + (last ? ('viewLecture(\'' + esc(last.id) + '\')') : 'lecForm()') + '">' + _sparkSvg('s1') + _homeSvg('play', 16) + (last ? 'متابعة المحاضرة' : 'إضافة محاضرة') + _sparkSvg('s2') + '</button>' +
  '</div></div>';
}

function renderAutopilotSurface(d, selectedSubj) {
  if (typeof AutopilotOS === 'undefined' || !AutopilotOS.buildTodayMission) {
    throw new Error('AUTOPILOT_UNAVAILABLE');
  }
  var refs = (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [];
  var mission = AutopilotOS.buildTodayMission(d, { localRefs: refs, subject: selectedSubj || '' });
  _lastApMission = mission;
  var curBudget = (AutopilotOS.getBudgetMinutes ? AutopilotOS.getBudgetMinutes(d) : mission.totalMinutes);
  var isMissingPdf = mission.primaryAction && mission.primaryAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW';

  var stepLabels = ['مراجعة', 'درس جديد', 'تثبيت'];
  var stepperHtml = mission.stages.length > 1
    ? '<div class="hud-stepper">' + mission.stages.map(function (st, i) {
        var conn = i < mission.stages.length - 1 ? '<span class="hud-step-conn" aria-hidden="true"><i class="hud-diamond"></i></span>' : '';
        return '<button type="button" class="hud-step" onclick="apLaunchStage(' + i + ')">' +
          '<b>' + (i + 1) + '. ' + (stepLabels[i] || esc(String(st.title || '').replace(/^\d+\.\s*/, ''))) + '</b>' +
          '<span>' + st.minutes + ' د</span>' +
        '</button>' + conn;
      }).join('') + '</div>'
    : '';

  var budgetPills = [20, 45, 90].map(function (b) {
    return '<button type="button" class="hud-bud' + (curBudget === b ? ' on' : '') + '" onclick="apSetBudget(' + b + ')">' + b + ' د</button>';
  }).join('');

  var subjIcoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(mission.subject || selectedSubj) : 'subj-general';
  var subjChip = mission.subject
    ? ('<span class="hud-subj-chip">' + _homeSvg('compass', 12) + esc(mission.subject) + '</span>')
    : '<span class="hud-subj-chip">اختر مادة</span>';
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
      '<div class="hud-hero-head">' +
        '<span class="hud-hero-ico" aria-hidden="true">' + _home3d(subjIcoKey, 52, true) + '</span>' +
        '<div class="hud-hero-titles">' +
          '<h2>' + esc(mission.headline) + '</h2>' +
          '<p class="hud-hero-sub">' + esc(mission.subline) + '</p>' +
        '</div>' +
      '</div>' +
      stepperHtml +
      '<div class="hud-hero-acts">' +
        '<button type="button" class="hud-cta-emerald" onclick="apLaunchPrimary()">' + _sparkSvg('s1') + _homeSvg('play', 17) + esc(primaryLabel) + _sparkSvg('s2') + '</button>' +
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
      '<button type="button" class="ui-icon-btn" aria-label="البحث الشامل" onclick="openGlobalSearch()">' + _homeSvg('search', 17) + '</button>' +
      '<button type="button" class="ui-icon-btn" aria-label="فتح PDF" onclick="openStandalonePdfPicker()">' + _homeSvg('pdf', 17) + '</button>' +
    '</div>'
  );

  var todayK = iso();
  var sk = calcStreak();
  var allSubjs = (typeof jmtAllSubjects === 'function') ? jmtAllSubjects() : knownSubjects();
  var activeSubj = _resolveHomeActiveSubject(d);
  if (activeSubj && (!d.os || d.os.activeSubject !== activeSubj)) {
    d.os = d.os || {};
    d.os.activeSubject = activeSubj;
  }

  var sameSubj = function (a, b) {
    if (typeof jmtNormSubj === 'function') {
      var na = jmtNormSubj(a), nb = jmtNormSubj(b);
      return !!(na && nb && na === nb);
    }
    return !!a && a === b;
  };

  var subjDue = dueCards().filter(function (c) { return !activeSubj || sameSubj(c && c.subject, activeSubj); }).length;

  var primarySurfaceHtml = (typeof OSKernel !== 'undefined' && OSKernel.withCircuitBreaker)
    ? OSKernel.withCircuitBreaker('autopilot_home', function () { return renderAutopilotSurface(d, activeSubj); }, renderClassicHomeFallback)
    : (function () { try { return renderAutopilotSurface(d, activeSubj); } catch (e) { return renderClassicHomeFallback(); } })();

  var encSubj = (typeof ea === 'function') ? ea(activeSubj) : encodeURIComponent(activeSubj);
  var dk = (typeof OSKernel !== 'undefined' && OSKernel.localDateKey) ? OSKernel.localDateKey(new Date()) : todayK;
  var srProg = (typeof StudyRunner !== 'undefined' && StudyRunner.getTodayStageProgress)
    ? StudyRunner.getTodayStageProgress(d)
    : { done: 0, total: 3, pct: 0 };

  var hwStore = (d.os && d.os.autoHomework) || {};
  var hwKey = dk + ':' + (typeof jmtNormSubj === 'function' ? jmtNormSubj(activeSubj) : activeSubj);
  var hwToday = activeSubj ? hwStore[hwKey] : null;
  var hwGraded = !!(hwToday && hwToday.status === 'graded' && hwToday.score != null);
  var hwBadge = hwGraded ? (hwToday.score + '/10') : 'بانتظار الحل';

  var csCount = 0;
  if (activeSubj && typeof AutopilotOS !== 'undefined' && AutopilotOS.buildLivingCheatSheet) {
    try {
      var sh = AutopilotOS.buildLivingCheatSheet(d, activeSubj);
      csCount = (sh.dangerPoints.length + sh.confusionsAndGaps.length + sh.criticalFormulas.length);
    } catch (e) {}
  }

  var dnaEntry = null;
  if (activeSubj && d.os && d.os.professorDna) {
    Object.keys(d.os.professorDna).forEach(function (k) { if (!dnaEntry && sameSubj(k, activeSubj)) dnaEntry = d.os.professorDna[k]; });
  }
  var dnaBadge = dnaEntry ? 'مُحلّل' : '+ أضف دورة سابقة';

  var nextEx = d.exams.filter(function (ex) {
    return isUpcoming(ex) && (!activeSubj || sameSubj(ex.subject, activeSubj));
  }).sort(function (a, b) { return examTs(a) - examTs(b); })[0];
  var examSlotVal = 'لا يوجد';
  var examSlotSub = activeSubj ? esc(activeSubj) : 'أضف امتحاناً';
  if (nextEx) {
    var hrs = Math.max(0, Math.floor((examTs(nextEx) - Date.now()) / 3600000));
    var dd = Math.floor(hrs / 24);
    var rh = hrs % 24;
    examSlotVal = dd > 0 ? (_hudArCount(dd, 'يوم واحد', 'يومان', 'أيام', 'يوماً') + ' ' + rh + ' س') : _hudArCount(Math.max(1, hrs), 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة');
    examSlotSub = esc(nextEx.subject || nextEx.kind || 'امتحان');
  }

  var goalPct = Math.max(0, Math.min(100, Math.round(srProg.pct || 0)));
  var hudTop =
    '<div class="hud-top-bar">' +
      '<div class="hud-user">' +
        '<span class="hud-avatar-3d" aria-hidden="true">' + _home3d('avatar-student', 52, true) + '</span>' +
        '<div class="hud-user-meta">' +
          '<div class="hud-user-line"><b>' + esc(u.name.split(' ')[0]) + '</b><small>· المستوى ' + xpLevel(d.xp) + '</small></div>' +
          '<span class="hud-streak-pill" title="سلسلة الأيام">' + _home3d('streak-star', 18, true) + '<span>' + sk + '</span></span>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="hud-ring-btn" onclick="openReadinessShowcase(decodeURIComponent(\'' + encSubj + '\'))" aria-label="تقرير الجاهزية وتقدّم اليوم">' +
        _homeGoalRing(srProg.done, srProg.total) +
      '</button>' +
    '</div>';

  var subjBarHtml = allSubjs.length
    ? '<div class="hud-subj-bar" role="tablist" aria-label="اختر المادة الدراسية">' +
        allSubjs.map(function (s) {
          var isOn = activeSubj && sameSubj(s, activeSubj);
          return '<button type="button" role="tab" aria-selected="' + (isOn ? 'true' : 'false') + '" class="hud-subj-pill' + (isOn ? ' on' : '') + '" onclick="apPickSubject(\'' + (typeof ea === 'function' ? ea(s) : encodeURIComponent(s)) + '\')">' + esc(s) + '</button>';
        }).join('') +
      '</div>'
    : '<div class="hud-subj-bar"><button type="button" class="hud-subj-pill" onclick="go(\'lec\')">+ أضف موادك الدراسية</button></div>';

  var portalsGrid =
    '<div class="hud-portals" aria-label="بوابات الدراسة الذكية">' +
      '<button type="button" class="hud-portal p-sapphire" onclick="openDailyHomeworkModal(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _home3d('portal-homework', 40, true) + '</span>' +
        '<span class="hud-p-badge">' + esc(hwBadge) + '</span>' +
        '<b>الوظيفة اليومية</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-violet" onclick="openTimedExamSimulator(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _home3d('portal-timed-exam', 40, true) + '</span>' +
        '<span class="hud-p-badge">تحدّي الوقت</span>' +
        '<b>محاكاة الامتحان المؤقّت</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-obsidian" onclick="openLivingCheatSheet(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _home3d('portal-cheatsheet', 40, true) + '</span>' +
        '<span class="hud-p-badge">' + _hudArCount(csCount, 'نقطة واحدة', 'نقطتان', 'نقاط', 'نقطة') + '</span>' +
        '<b>ملخّص ليلة الامتحان</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-teal" onclick="openTeachBackModal(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _home3d('portal-teachback', 40, true) + '</span>' +
        '<span class="hud-p-badge">تثبيت الفهم</span>' +
        '<b>اشرح الفكرة بأسلوبك</b>' +
      '</button>' +
      '<button type="button" class="hud-portal p-amber span-2" onclick="openPastExamsModal(decodeURIComponent(\'' + encSubj + '\'))">' +
        '<span class="hud-p-ic">' + _home3d('portal-past-exams', 42, true) + '</span>' +
        '<div class="hud-p-wide-txt"><b>تحليل الدورات السابقة</b><small>استخلاص أنماط الأسئلة والمواضيع المتكررة</small></div>' +
        '<span class="hud-p-badge">' + esc(dnaBadge) + '</span>' +
      '</button>' +
    '</div>';

  var slotsHtml =
    '<div class="hud-slots-card">' +
      '<div class="hud-slots">' +
        '<button type="button" class="hud-slot" onclick="openDailyHomeworkModal(decodeURIComponent(\'' + encSubj + '\'))">' +
          _home3d('slot-deadline', 32) +
          '<small>تسليم الوظيفة</small><b id="hud-hw-cd">' + _hwCountdownText() + '</b>' +
        '</button>' +
        '<button type="button" class="hud-slot" onclick="go(\'lec\')">' +
          _home3d('slot-next-exam', 32) +
          '<small>أقرب امتحان</small><b>' + examSlotVal + '</b><span class="hud-slot-sub">' + examSlotSub + '</span>' +
        '</button>' +
        '<button type="button" class="hud-slot" onclick="openTool(\'cards\')">' +
          _home3d('slot-flashcards', 32) +
          '<small>بطاقات المراجعة</small><b>' + _hudArCount(subjDue, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة') + '</b>' +
        '</button>' +
      '</div>' +
      '<div class="hud-goal-wrap">' +
        '<div class="hud-goal-hd"><b>الهدف اليومي</b><span dir="ltr">' + goalPct + '%</span></div>' +
        '<div class="hud-goal-track">' +
          '<div class="hud-goal-fill" style="width:' + goalPct + '%"></div>' +
          '<i class="hud-goal-node' + (srProg.done >= 1 ? ' on' : '') + '" style="left:33%"></i>' +
          '<i class="hud-goal-node' + (srProg.done >= 2 ? ' on' : '') + '" style="left:66%"></i>' +
          '<i class="hud-goal-node' + (srProg.done >= 3 ? ' on' : '') + '" style="left:96%"></i>' +
        '</div>' +
      '</div>' +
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

  /* سطح واحد نظيف بلا أي تكرار للبطاقات الكلاسيكية القديمة */
  $('view').innerHTML =
    '<div class="hud-shell">' +
      hudTop +
      subjBarHtml +
      primarySurfaceHtml +
      portalsGrid +
      slotsHtml +
      attWarnHtml +
    '</div>';

  _startHomeCdTimer();
}
