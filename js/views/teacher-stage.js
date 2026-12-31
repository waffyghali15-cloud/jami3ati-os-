/* ============================================================================
   مسرح المعلّم المتدفق الدائم (TeacherStage) — v97 Persistent Lesson Vault
   - حفظ دائم لكل درس وحصة (الشرح، الكمين، التمارين، الإجابات، الإنقاذ، والحوار)
   - عودة فورية لنفس النقطة بلا مسح وبلا إعادة تحميل من الذكاء الاصطناعي
   - قائمة الدروس المحفوظة داخل كل مادة لمراجعة أي درس سابق أوفلاين
   - صفر صوت / صفر ميكروفون / صفر نطق آلي
   ============================================================================ */
var _tsSession = null;
var _tsFlow = null;
var _tsUnmountObs = null;
var _tsV2AbortCtl = null;
var _tsV2ReqGen = 0;
var _TS_VAULT_KEY = 'JMT_TEACHER_LESSONS_V1';

function _tsEsc(s) {
  if (typeof esc === 'function') return esc(s);
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function _tsArCount(n, one, two, few, many) {
  if (typeof arCount === 'function') return arCount(n, one, two, few, many);
  n = Number(n) || 0;
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return n + ' ' + few;
  return n + ' ' + many;
}

function _tsIcon(key, size, glow) {
  if (typeof renderOsIcon === 'function') return renderOsIcon(key, size || 24, Boolean(glow));
  return '';
}

function _tsCleanSubj(s) {
  if (typeof TeacherBrain !== 'undefined' && typeof TeacherBrain.cleanSubjectName === 'function') {
    return TeacherBrain.cleanSubjectName(s);
  }
  return String(s == null ? '' : s)
    .replace(/^[\u060C\u061B\u061F،,.:؛!?؟\-–—\s]+|[\u060C\u061B\u061F،,.:؛!?؟\-–—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function _tsCleanTitle(s) {
  return String(s == null ? '' : s)
    .replace(/^[\u060C\u061B،,.:؛\-–—\s]+|[\u060C\u061B،,.:؛\-–—\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

var _tsSlideDir = 0;
var _TS_AR_DIGITS = ['١', '٢', '٣', '٤', '٥'];

function _tsSvgCorners() {
  return '<i class="ts-fc tl" aria-hidden="true"></i>' +
    '<i class="ts-fc tr" aria-hidden="true"></i>' +
    '<i class="ts-fc bl" aria-hidden="true"></i>' +
    '<i class="ts-fc br" aria-hidden="true"></i>';
}

function _tsSvgOrnament() {
  return '<div class="ts-folio-svg-orn" aria-hidden="true">' +
    '<span class="ts-orn-line"></span>' +
    '<svg width="26" height="10" viewBox="0 0 26 10" fill="none">' +
      '<path d="M13 1L17 5L13 9L9 5Z" stroke="#8B5A2B" stroke-width="1.2"/>' +
      '<circle cx="13" cy="5" r="1.4" fill="#8B5A2B"/>' +
      '<circle cx="3" cy="5" r="1.1" fill="#CBBDA1"/>' +
      '<circle cx="23" cy="5" r="1.1" fill="#CBBDA1"/>' +
    '</svg>' +
    '<span class="ts-orn-line"></span>' +
  '</div>';
}

function _tsSvgAstrolabe() {
  var ticks = '';
  for (var i = 0; i < 36; i++) {
    var ang = i * 10;
    var major = (i % 3 === 0);
    var y1 = major ? 4 : 6;
    var y2 = major ? 12 : 10;
    ticks += '<line x1="58" y1="' + y1 + '" x2="58" y2="' + y2 + '" stroke="' + (major ? '#8B5A2B' : '#CBBDA1') + '" stroke-width="' + (major ? '1.5' : '1') + '" transform="rotate(' + ang + ' 58 58)"/>';
  }
  return '<svg class="ts-astro-svg" width="116" height="116" viewBox="0 0 116 116" fill="none" aria-hidden="true">' +
    '<defs>' +
      '<linearGradient id="ts-astro-grad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        '<stop offset="0%" stop-color="#7C2D12"/>' +
        '<stop offset="52%" stop-color="#8B5A2B"/>' +
        '<stop offset="100%" stop-color="#D49B54"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<g class="ts-orb-ticks">' + ticks + '</g>' +
    '<circle class="ts-orb-track" cx="58" cy="58" r="44"/>' +
    '<g class="ts-orb-arc-outer">' +
      '<path d="M58 14 A44 44 0 0 1 101 49" stroke="url(#ts-astro-grad)" stroke-width="2.6" stroke-linecap="round"/>' +
      '<circle cx="101" cy="49" r="3" fill="#D49B54" stroke="#7C2D12" stroke-width="1"/>' +
    '</g>' +
    '<circle class="ts-orb-arc-inner" cx="58" cy="58" r="33" stroke="#7C2D12" stroke-width="1.3" stroke-dasharray="2.5 5.5" stroke-linecap="round"/>' +
    '<g class="ts-orb-star-wrap">' +
      '<circle cx="58" cy="58" r="22" fill="#FBF8F1" stroke="#DDD3BE" stroke-width="1"/>' +
      '<circle cx="58" cy="58" r="18" fill="#EFE9DA" stroke="#8B5A2B" stroke-width="1.1"/>' +
      '<rect x="49" y="49" width="18" height="18" stroke="#8B5A2B" stroke-width="1.25" fill="none"/>' +
      '<rect x="49" y="49" width="18" height="18" stroke="#7C2D12" stroke-width="1.25" fill="none" transform="rotate(45 58 58)"/>' +
      '<circle cx="58" cy="58" r="2.6" fill="#7C2D12"/>' +
    '</g>' +
  '</svg>';
}

function _tsSvgMedallion() {
  var pts = [];
  var count = 20;
  for (var i = 0; i < count * 2; i++) {
    var rad = (i * Math.PI) / count;
    var r = (i % 2 === 0) ? 41 : 36;
    pts.push((44 + r * Math.cos(rad)).toFixed(1) + ',' + (44 + r * Math.sin(rad)).toFixed(1));
  }
  return '<svg class="ts-medallion-svg" width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">' +
    '<defs>' +
      '<linearGradient id="ts-med-grad" x1="0%" y1="0%" x2="100%" y2="100%">' +
        '<stop offset="0%" stop-color="#D49B54"/>' +
        '<stop offset="50%" stop-color="#8B5A2B"/>' +
        '<stop offset="100%" stop-color="#7C2D12"/>' +
      '</linearGradient>' +
    '</defs>' +
    '<polygon points="' + pts.join(' ') + '" fill="#EFE9DA" stroke="url(#ts-med-grad)" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<circle cx="44" cy="44" r="30" fill="#FBF8F1" stroke="#8B5A2B" stroke-width="1.4"/>' +
    '<circle cx="44" cy="44" r="25" fill="none" stroke="#DDD3BE" stroke-width="1" stroke-dasharray="2 3"/>' +
    '<path d="M33 44.5L40.5 52L55.5 36.5" stroke="#7C2D12" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';
}

function _tsSvgIcon(kind) {
  if (kind === 'compass') {
    return '<svg class="ts-ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.8 13.8 8.5 15.5 10.2 10.2 15.5 8.5"/></svg>';
  }
  if (kind === 'x') {
    return '<svg class="ts-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  }
  if (kind === 'check') {
    return '<svg class="ts-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  }
  if (kind === 'quill') {
    return '<svg class="ts-ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/></svg>';
  }
  if (kind === 'shield') {
    return '<svg class="ts-ic" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>';
  }
  if (kind === 'quote') {
    return '<svg class="ts-ic" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>';
  }
  return '';
}

function _tsAllSubjects() {
  var raw = [];
  if (typeof jmtAllSubjects === 'function') raw = jmtAllSubjects();
  else if (typeof knownSubjects === 'function') raw = knownSubjects();
  else {
    var d = (typeof getData === 'function') ? getData() : { lectures: [] };
    raw = (d.lectures || []).map(function (l) { return (l && l.subject) || ''; });
  }
  var out = [], seen = {};
  (Array.isArray(raw) ? raw : []).forEach(function (item) {
    var s = _tsCleanSubj(item);
    if (!s) return;
    var k = (typeof TeacherBrain !== 'undefined' && TeacherBrain.normalizeSubject) ? TeacherBrain.normalizeSubject(s) : s;
    if (k && !seen[k]) { seen[k] = 1; out.push(s); }
  });
  return out;
}

function _tsPersistAppData() {
  try {
    if (typeof persistData === 'function') { persistData(); return; }
    if (typeof saveData === 'function') { saveData(getData()); return; }
    if (typeof save === 'function') { save(); return; }
    if (typeof saveState === 'function') { saveState(); return; }
    if (typeof persist === 'function') { persist(); return; }
    if (typeof markDirty === 'function') { markDirty(); return; }
  } catch (e) {}
}

function _tsLessonKey(subjectKey, unitId) {
  return String(subjectKey || '').trim() + '::' + String(unitId || '').trim();
}

function _tsScopedVaultKey() {
  var uid = (typeof currentUserKey === 'function') ? currentUserKey() : 'guest';
  return _TS_VAULT_KEY + '_' + uid;
}

function _tsReadVault() {
  try {
    if (typeof localStorage === 'undefined') return {};
    var scopedKey = _tsScopedVaultKey();
    var raw = localStorage.getItem(scopedKey);
    var parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) {
      return parsed;
    }
    var legacyRaw = localStorage.getItem(_TS_VAULT_KEY);
    var legacy = legacyRaw ? JSON.parse(legacyRaw) : null;
    if (legacy && typeof legacy === 'object' && Object.keys(legacy).length) {
      try {
        localStorage.setItem(scopedKey, legacyRaw);
        localStorage.removeItem(_TS_VAULT_KEY);
      } catch (mErr) {}
      return legacy;
    }
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

function _tsWriteVault(vault) {
  try {
    if (typeof localStorage === 'undefined') return;
    var scopedKey = _tsScopedVaultKey();
    var keys = Object.keys(vault || {});
    if (keys.length > 60) {
      keys.sort(function (a, b) { return ((vault[a] && vault[a].updatedAt) || 0) - ((vault[b] && vault[b].updatedAt) || 0); });
      while (keys.length > 60) { delete vault[keys.shift()]; }
    }
    localStorage.setItem(scopedKey, JSON.stringify(vault));
  } catch (e) {
    try {
      var scopedKey2 = _tsScopedVaultKey();
      var ks = Object.keys(vault || {}).sort(function (a, b) {
        return ((vault[a] && vault[a].updatedAt) || 0) - ((vault[b] && vault[b].updatedAt) || 0);
      });
      if (ks.length > 2) {
        delete vault[ks[0]];
        delete vault[ks[1]];
        localStorage.setItem(scopedKey2, JSON.stringify(vault));
      }
    } catch (e2) {}
  }
}

function _tsMergeVault(incoming, mode) {
  if (!incoming || typeof incoming !== 'object') return 0;
  var cur = (mode === 'replace') ? {} : _tsReadVault();
  var count = 0;
  Object.keys(incoming).forEach(function (k) {
    var rec = incoming[k];
    if (!rec || typeof rec !== 'object' || !rec.unitId) return;
    var prev = cur[k];
    if (!prev || (Number(rec.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
      cur[k] = rec;
      count++;
    }
  });
  _tsWriteVault(cur);
  return count;
}

function _tsCleanFlowForSave(flow) {
  if (!flow) return null;
  var cleanStates = {};
  Object.keys(flow.states || {}).forEach(function (k) {
    if (flow.states[k] === 'ready' || flow.states[k] === 'offline') {
      cleanStates[k] = flow.states[k];
    }
  });
  var cleanRescues = {};
  Object.keys(flow.rescues || {}).forEach(function (k) {
    var r = flow.rescues[k];
    if (r && r.data && !r.loading) {
      cleanRescues[k] = { loading: false, error: '', level: r.level || 1, data: r.data };
    }
  });
  var cleanQa = (Array.isArray(flow.qaThread) ? flow.qaThread : [])
    .filter(function (x) { return x && x.q && !x.pending && x.reply; })
    .slice(-15);

  var cleanMargin = (flow.marginNote && !flow.marginNote.pending && (flow.marginNote.answer || flow.marginNote.error))
    ? {
        q: String(flow.marginNote.q || ''),
        answer: String(flow.marginNote.answer || ''),
        formula: String(flow.marginNote.formula || ''),
        tip: String(flow.marginNote.tip || ''),
        error: String(flow.marginNote.error || ''),
        model: String(flow.marginNote.model || ''),
        antiShortcutApplied: Boolean(flow.marginNote.antiShortcutApplied),
        pageNumber: Number(flow.marginNote.pageNumber) || 1,
        createdAt: Number(flow.marginNote.createdAt) || 0
      }
    : null;

  return {
    v2: true,
    slideIdx: Number(flow.slideIdx) || 0,
    maxSlide: Number(flow.maxSlide) || 0,
    hookPick: flow.hookPick != null ? flow.hookPick : null,
    coreRevealed: Math.max(1, Number(flow.coreRevealed) || 1),
    flawPick: flow.flawPick != null ? flow.flawPick : null,
    flawConfidence: String(flow.flawConfidence || ''),
    flawCalibration: flow.flawCalibration || null,
    flawAttempts: Number(flow.flawAttempts) || 0,
    appliedPick: flow.appliedPick != null ? flow.appliedPick : null,
    appliedConfidence: String(flow.appliedConfidence || ''),
    appliedCalibration: flow.appliedCalibration || null,
    appliedAttempts: Number(flow.appliedAttempts) || 0,
    appliedInput: String(flow.appliedInput || ''),
    appliedChecked: Boolean(flow.appliedChecked),
    appliedCorrect: Boolean(flow.appliedCorrect),
    showAppliedSteps: Boolean(flow.showAppliedSteps),
    marginNote: cleanMargin,
    showAmbush: Boolean(flow.showAmbush),
    ambushChosen: flow.ambushChosen != null ? flow.ambushChosen : null,
    ambushDone: Boolean(flow.ambushDone),
    showTeach: Boolean(flow.showTeach),
    teachVisible: Number(flow.teachVisible) || 1,
    showPractice: Boolean(flow.showPractice),
    practiceRevealed: Number(flow.practiceRevealed) || 1,
    showDefend: Boolean(flow.showDefend),
    showMastered: Boolean(flow.showMastered),
    defenseText: String(flow.defenseText || ''),
    evalBusy: false,
    states: cleanStates,
    errors: {},
    rescues: cleanRescues,
    qaThread: cleanQa
  };
}

function _tsSaveLessonNow() {
  if (!_tsSession || !_tsFlow || !_tsSession.unit) return;
  var key = _tsLessonKey(_tsSession.subjectKey, _tsSession.unit.id);
  var vault = _tsReadVault();
  vault[key] = {
    version: 2,
    key: key,
    subject: _tsSession.subject,
    subjectKey: _tsSession.subjectKey,
    unitId: _tsSession.unit.id,
    unitTitle: _tsSession.unit.title,
    updatedAt: Date.now(),
    pct: _tsComputeProgressPct(),
    stage: _tsSession.stage,
    slideDeck: _tsFlow.slides || null,
    slideMeta: _tsFlow.slideMeta || null,
    ambushPassed: Boolean(_tsSession.ambushPassed),
    ambushData: _tsSession.ambushData || null,
    teachData: _tsSession.teachData || null,
    practiceDeck: Array.isArray(_tsSession.practiceDeck) ? _tsSession.practiceDeck : [],
    defendData: _tsSession.defendData || null,
    defenseResult: _tsSession.defenseResult || null,
    flow: _tsCleanFlowForSave(_tsFlow)
  };
  _tsWriteVault(vault);
  _tsPersistAppData();
}

function _tsLoadSavedLesson(subjectKey, unitId) {
  var vault = _tsReadVault();
  var rec = vault[_tsLessonKey(subjectKey, unitId)];
  return (rec && typeof rec === 'object') ? rec : null;
}

function _tsGetSavedLessonsForSubject(subjectKey) {
  var vault = _tsReadVault();
  var list = [];
  Object.keys(vault).forEach(function (k) {
    var rec = vault[k];
    if (rec && rec.subjectKey === subjectKey && rec.unitId) {
      list.push(rec);
    }
  });
  list.sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
  return list;
}

function _tsUpdateTopbar() {
  if (_tsSession || typeof setTopbar !== 'function') return;
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب', localOnly: true };
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'يزامن…' : (STATE.syncState === 'offline' ? 'غير متصل' : 'متزامن'));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? ' warn' : '';
  var startHtml = '<span class="tb-sync-pill' + syncCls + '"><i></i><span>' + _tsEsc(syncTxt) + '</span></span>';
  var endHtml = (typeof openGlobalSearch === 'function')
    ? '<button type="button" class="tb-icon-btn" onclick="openGlobalSearch()" aria-label="بحث"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></button>'
    : '';
  try {
    setTopbar('جامعتي OS', startHtml, endHtml);
  } catch (e) {}
}

function _tsFormatRichText(raw) {
  var txt = String(raw == null ? '' : raw);
  if (!txt) return '';
  if (typeof MathRender !== 'undefined' && MathRender && typeof MathRender.wrapMathHtml === 'function') {
    return MathRender.wrapMathHtml(txt, _tsEsc, {
      formatText: function (s) {
        return s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
      }
    });
  }
  var safe = _tsEsc(txt);
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\n/g, '<br>');
  return safe;
}

function _tsSetImmersive(on) {
  if (typeof document === 'undefined') return;
  if (on) {
    document.body.classList.add('jmt-stage-immersive');
    _tsEnsureUnmountGuard();
  } else {
    document.body.classList.remove('jmt-stage-immersive');
    if (_tsUnmountObs) {
      try { _tsUnmountObs.disconnect(); } catch (e) {}
      _tsUnmountObs = null;
    }
  }
}

function _tsEnsureUnmountGuard() {
  if (_tsUnmountObs || typeof MutationObserver === 'undefined') return;
  var view = document.getElementById('view');
  if (!view) return;
  _tsUnmountObs = new MutationObserver(function () {
    if (!view.querySelector('#ts-stream-root') && !view.querySelector('#ts-v2-stage')) {
      _tsSetImmersive(false);
    }
  });
  _tsUnmountObs.observe(view, { childList: true });
}

function _tsBackSvg() {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 5l7 7-7 7"/></svg>';
}

function _tsSendSvg() {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
}

function _tsScrollToId(elId) {
  if (!elId || typeof document === 'undefined') return;
  setTimeout(function () {
    var el = document.getElementById(elId);
    if (el && typeof el.scrollIntoView === 'function') {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); }
    }
  }, 60);
}

function _tsSmartGuidanceLine(d, ov) {
  var rd = (typeof TeacherClinic !== 'undefined' && TeacherClinic.computeReadiness)
    ? TeacherClinic.computeReadiness(d, ov.subject)
    : null;
  var dec = (typeof TeacherBrain !== 'undefined' && TeacherBrain.getDecayingUnit)
    ? TeacherBrain.getDecayingUnit(d, ov.subject)
    : null;
  if (dec && dec.rPct != null && dec.rPct < 85) {
    return 'مراجعة مستحقة اليوم · تذكّر ' + dec.rPct + '%';
  }
  if (ov.pendingWeakCount > 0) {
    return _tsArCount(ov.pendingWeakCount, 'نقطة مراجعة واحدة تستحق التثبيت', 'نقطتا مراجعة تستحقان التثبيت', 'نقاط مراجعة تستحق التثبيت', 'نقطة مراجعة') + (rd ? (' · جاهزية ' + rd.score + '%') : '');
  }
  if (ov.completedCount >= ov.totalUnits && ov.totalUnits > 0) {
    return 'مُتقنة بالكامل' + (rd ? (' · جاهزية ' + rd.score + '%') : '');
  }
  if (ov.todayUnit && ov.todayUnit.title) {
    return 'التالي: ' + ov.todayUnit.title + (rd && rd.score > 10 ? (' · جاهزية ' + rd.score + '%') : '');
  }
  return ov.totalUnits > 0 ? (_tsArCount(ov.totalUnits, 'وحدة واحدة', 'وحدتان', 'وحدات', 'وحدة') + ' جاهزة للدراسة') : 'أضف أول محاضرة للبدء';
}

function _tsRenderBriefing(d) {
  var subjs = _tsAllSubjects();
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب' };
  var firstName = String(u.name || 'طالب').split(' ')[0];
  var br = TeacherBrain.getBriefing(d, subjs);
  var activeList = br.overviews.filter(function (o) { return o.hasContent; });
  var emptyList = br.overviews.filter(function (o) { return !o.hasContent; });

  var dp = (typeof TeacherClinic !== 'undefined' && TeacherClinic.buildDailyPlan && activeList.length)
    ? TeacherClinic.buildDailyPlan(d, activeList.map(function (o) { return o.subject; }), 25)
    : null;
  var headActions = activeList.length
    ? '<div class="ts-home-meta-row">' +
        '<span class="ts-home-kicker"><i></i>الصفحات الأكاديمية التفاعلية</span>' +
        '<button type="button" class="ts-home-link" onclick="tsOpenWeeklyReport()">التقرير الأسبوعي</button>' +
      '</div>'
    : '<span class="ts-home-kicker"><i></i>الصفحات الأكاديمية التفاعلية</span>';

  var headSub = (dp && dp.items && dp.items.length)
    ? (function () {
        var topS = _tsCleanSubj(dp.items[0].subject);
        var topT = String(dp.items[0].title || '').replace(/[\u060C\u061B،,;]+$/g, '').trim();
        return 'تركيز اليوم (' + dp.estimatedMinutes + ' د): ' + topS + (topT ? (' — ' + topT) : '');
      })()
    : br.summary;

  var headHtml =
    '<section class="ts-home-head">' +
      headActions +
      '<h2>مرحباً، ' + _tsEsc(firstName) + '</h2>' +
      '<p>' + _tsEsc(headSub) + '</p>' +
    '</section>';

  var bodyHtml = '';
  if (!br.overviews.length) {
    bodyHtml =
      '<div class="ts-home-empty">' +
        _tsIcon('nav-subjects', 48, false) +
        '<h3>أضف أول مادة لتبدأ</h3>' +
        '<p>أضف محاضراتك من تبويب «موادي»، ليُعدّ لك الأستاذ فصلاً جامعياً من 5 صفحات محرّرة لكل وحدة.</p>' +
        '<button type="button" class="ts-btn-primary accent" onclick="go(\'lec\')">إضافة مادة ومحاضرة</button>' +
      '</div>';
  } else {
    if (activeList.length) {
      bodyHtml +=
        '<div class="ts-home-sec"><b>موادك</b><span>' + _tsArCount(activeList.length, 'مادة واحدة', 'مادتان', 'مواد', 'مادة') + '</span></div>' +
        '<div class="ts-home-list">' +
        activeList.map(function (ov) {
          var cleanName = _tsCleanSubj(ov.subject);
          var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(cleanName) : 'subj-general';
          var enc = (typeof ea === 'function') ? ea(cleanName) : encodeURIComponent(cleanName);
          var pct = ov.totalUnits ? Math.round((ov.completedCount / ov.totalUnits) * 100) : 0;
          var curSaved = ov.todayUnit ? _tsLoadSavedLesson(ov.subjectKey, ov.todayUnit.id) : null;
          var savedSlide = (curSaved && curSaved.flow && curSaved.flow.v2 && curSaved.slideDeck)
            ? (Math.min(4, Math.max(0, Number(curSaved.flow.slideIdx) || 0)) + 1)
            : 0;
          var btnLabel = savedSlide && !(curSaved.flow && curSaved.flow.showMastered)
            ? ('تابع الصفحة ' + savedSlide + ' من 5 ←')
            : 'ابدأ المحاضرة ←';
          var guide = _tsSmartGuidanceLine(d, ov);

          return '<article class="ts-subj-card-v2">' +
            '<div class="ts-scv2-row">' +
              '<span class="ts-v97-sc-ico">' + _tsIcon(icoKey, 42, false) + '</span>' +
              '<div class="ts-scv2-txt">' +
                '<b class="ts-scv2-name">' + _tsEsc(cleanName) + '</b>' +
                '<p class="ts-scv2-guide">' + _tsEsc(guide) + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="ts-si-bar"><i style="width:' + pct + '%"></i></div>' +
            '<button type="button" class="ts-btn-primary accent ts-scv2-cta" onclick="tsEnterSubject(\'' + enc + '\')">' + btnLabel + '</button>' +
          '</article>';
        }).join('') +
        '</div>';
    }

    if (emptyList.length) {
      bodyHtml +=
        '<div class="ts-home-sec"><b>مواد بلا محاضرات بعد</b><span>' + emptyList.length + '</span></div>' +
        '<div class="ts-empty-rows">' +
        emptyList.map(function (ov) {
          var cleanName = _tsCleanSubj(ov.subject);
          var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(cleanName) : 'subj-general';
          var enc = (typeof ea === 'function') ? ea(cleanName) : encodeURIComponent(cleanName);
          return '<button type="button" class="ts-empty-row" onclick="tsAddLectureFor(\'' + enc + '\')">' +
            _tsIcon(icoKey, 28, false) +
            '<span class="ts-er-name">' + _tsEsc(cleanName) + '</span>' +
            '<span class="ts-er-cta">+ أضف محاضرة</span>' +
          '</button>';
        }).join('') +
        '</div>';
    }
  }

  return '<div class="ts-home">' + headHtml + bodyHtml + '</div>';
}

function _tsBuildLessonParts(s) {
  var t = (s && s.teachData) || {};
  var parts = [];
  var formulas = Array.isArray(t.formulas) ? t.formulas.filter(Boolean) : [];

  parts.push({
    label: 'جوهر الفكرة',
    heading: t.title || (s.unit && s.unit.title) || 'فهم الوحدة',
    html:
      (t.hook ? '<div class="ts-callout"><small>لماذا تهمك هذه الفكرة؟</small><p>' + _tsFormatRichText(t.hook) + '</p></div>' : '') +
      (t.summary ? '<p class="ts-prose">' + _tsFormatRichText(t.summary) + '</p>' : '') +
      (formulas.length
        ? formulas.map(function (f) {
            var wrapped = /\$\$|\$|\\\(|\\\[/.test(f) ? f : ('$$' + f + '$$');
            return '<div class="ts-formula-strip" dir="ltr">' + _tsFormatRichText(wrapped) + '</div>';
          }).join('')
        : '')
  });

  var blocks = Array.isArray(t.blocks) ? t.blocks : [];
  blocks.forEach(function (b) {
    if (!b || typeof b !== 'object') return;
    var type = String(b.type || 'concept').toLowerCase();
    var inner = '';
    if (type === 'comparison' && Array.isArray(b.rows) && b.rows.length) {
      var headers = Array.isArray(b.headers) ? b.headers : [];
      inner = '<div class="ts-table-wrap"><table class="ts-table">' +
        (headers.length ? '<thead><tr>' + headers.map(function (h) { return '<th>' + _tsFormatRichText(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
        '<tbody>' + b.rows.map(function (row) {
          var cells = Array.isArray(row) ? row : [row];
          return '<tr>' + cells.map(function (c) { return '<td>' + _tsFormatRichText(c) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>' +
      '</table></div>';
    } else if (type === 'steps' && Array.isArray(b.items) && b.items.length) {
      inner = '<ol class="ts-list">' + b.items.map(function (it) {
        return '<li>' + _tsFormatRichText(it) + '</li>';
      }).join('') + '</ol>';
    } else if (type === 'analogy') {
      inner = '<div class="ts-callout analogy"><small>تشبيه واقعي</small><p>' + _tsFormatRichText(b.body || '') + '</p></div>';
    } else {
      inner = '<p class="ts-prose">' + _tsFormatRichText(b.body || '') + '</p>';
    }
    var lblMap = { concept: 'تشريح الآلية', analogy: 'تشبيه واقعي', comparison: 'مقارنة منظّمة', steps: 'خطوات متسلسلة' };
    parts.push({
      label: lblMap[type] || 'تشريح المفهوم',
      heading: b.heading || '',
      html: inner
    });
  });

  var mermaidCode = String(t.mermaid || '').trim();
  if (mermaidCode) {
    parts.push({
      label: 'خريطة بصرية',
      heading: 'العلاقات بين المفاهيم',
      html: '<div class="ts-mermaid-wrap"><div class="jmt-mermaid" dir="ltr">' + _tsEsc(mermaidCode) + '</div></div>'
    });
  }

  var bullets = Array.isArray(t.bullets) ? t.bullets.filter(Boolean) : [];
  if (bullets.length || t.examTrap || t.checkQuestion) {
    parts.push({
      label: 'الخلاصة وفخّ الامتحان',
      heading: 'ما يجب أن يرسخ في ذهنك',
      html:
        (bullets.length ? '<ul class="ts-list">' + bullets.map(function (x) { return '<li>' + _tsFormatRichText(x) + '</li>'; }).join('') + '</ul>' : '') +
        (t.examTrap ? '<div class="ts-callout trap"><small>⚠ فخّ الامتحان المتوقع</small><p>' + _tsFormatRichText(t.examTrap) + '</p></div>' : '') +
        (t.checkQuestion ? '<div class="ts-callout check"><small>سؤال تأمّل سريع</small><p>' + _tsFormatRichText(t.checkQuestion) + '</p></div>' : '')
    });
  }

  return parts;
}

function _tsRenderInlineRescue(key) {
  var st = _tsFlow && _tsFlow.rescues && _tsFlow.rescues[key];
  if (!st) return '';
  if (st.loading) {
    return '<div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يعيد الشرح من زاوية مختلفة (المستوى ' + (st.level || 1) + ' من 3)…</span></div>';
  }
  if (st.error) {
    return '<div class="ts-err-inline"><b>تعذّر جلب التوضيح البديل</b><p>' + _tsEsc(st.error) + '</p>' +
      '<div class="ts-row-acts"><button type="button" class="ts-btn-primary sm accent" onclick="tsAskRescue(\'' + _tsEsc(key) + '\', true)">إعادة المحاولة</button></div></div>';
  }
  var r = st.data;
  if (!r) return '';
  var lv = Number(st.level || r.level || 1);
  var body = '';
  if (lv === 1) {
    body =
      (r.whyWrong ? '<div class="ts-ri-sec"><small>أين وقع الالتباس</small><p>' + _tsFormatRichText(r.whyWrong) + '</p></div>' : '') +
      (r.analogy ? '<div class="ts-ri-sec"><small>تشبيه واقعي يفتح الفكرة</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
      (r.prompt ? '<p class="ts-sub">' + _tsFormatRichText(r.prompt) + '</p>' : '');
  } else if (lv === 2) {
    var steps = Array.isArray(r.steps) ? r.steps : [];
    body =
      (r.whyWrong ? '<p class="ts-prose">' + _tsFormatRichText(r.whyWrong) + '</p>' : '') +
      (steps.length ? '<ol class="ts-list">' + steps.map(function (x) { return '<li>' + _tsFormatRichText(x) + '</li>'; }).join('') + '</ol>' : '') +
      (r.prompt ? '<p class="ts-sub">' + _tsFormatRichText(r.prompt) + '</p>' : '');
  } else {
    var vcHtml = '';
    var vc = r.verifyCheck;
    if (vc && vc.question && Array.isArray(vc.options) && vc.options.length >= 2) {
      var vcLetters = ['أ', 'ب', 'ج', 'د'];
      var vcChosen = st.verifyChosen;
      var vcDone = vcChosen != null;
      vcHtml =
        '<div class="ts-ri-sec" style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08)">' +
          '<small>تحقّق سريع من فهمك (سؤال بديل)</small>' +
          '<p style="margin:4px 0 8px"><b>' + _tsFormatRichText(vc.question) + '</b></p>' +
          '<div class="ts-opts">' +
            vc.options.map(function (op, oi) {
              var oc = '';
              if (vcChosen === oi) oc = (oi === vc.correctIndex) ? ' ok' : ' bad';
              else if (vcDone && oi === vc.correctIndex) oc = ' ok';
              return '<button type="button" class="ts-opt' + oc + '" onclick="tsPickRescueCheck(\'' + _tsEsc(key) + '\',' + oi + ')"' + (vcDone ? ' disabled' : '') + '>' +
                '<span class="ts-opt-k">' + (vcLetters[oi] || String.fromCharCode(65 + oi)) + '</span>' +
                '<span class="ts-opt-text">' + _tsFormatRichText(op) + '</span>' +
              '</button>';
            }).join('') +
          '</div>' +
          (vcDone
            ? '<div class="ts-fb-box ' + (vcChosen === vc.correctIndex ? '' : 'warn') + '" style="margin-top:8px"><b>' + (vcChosen === vc.correctIndex ? 'ممتاز — الفهم تثبّت فعلاً ✓' : 'تثبيت سريع') + '</b><p>' + _tsFormatRichText(vc.explanation || 'راجع الفكرة أعلاه قبل المتابعة.') + '</p></div>'
            : '') +
        '</div>';
    }
    body =
      '<div class="ts-ri-sec"><small>الحل التشريحي الكامل</small><p>' + _tsFormatRichText(r.fullSolution || r.analogy || '') + '</p></div>' +
      (r.analogy && r.fullSolution ? '<div class="ts-ri-sec"><small>رابط ذهني للامتحان</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
      vcHtml +
      '<p class="ts-sub">سُجّلت هذه النقطة تلقائياً في مراجعة الغد.</p>';
  }
  return '<div class="ts-rescue-inline">' +
    '<div class="ts-ri-head"><b>توضيح بديل · المستوى ' + lv + ' من 3</b>' +
      (r.model ? '<span class="ts-model-pill">' + _tsEsc(r.model) + '</span>' : '') +
    '</div>' +
    body +
    (lv < 3
      ? '<div class="ts-row-acts"><button type="button" class="ts-btn-subtle sm" onclick="tsAskRescue(\'' + _tsEsc(key) + '\')">ما زلت لم أفهم — المستوى التالي</button></div>'
      : '') +
  '</div>';
}

function _tsComputeProgressPct() {
  if (!_tsFlow) return 15;
  if (_tsFlow.showMastered) return 100;
  if (_tsFlow.v2) {
    var si = Math.max(0, Math.min(4, Number(_tsFlow.slideIdx) || 0));
    return (si + 1) * 20;
  }
  if (_tsFlow.showDefend) return 85;
  if (_tsFlow.showPractice) {
    var deck = (_tsSession && _tsSession.practiceDeck) || [];
    var done = deck.filter(function (c) { return c.status === 'correct' || c.status === 'rescue_resolved'; }).length;
    return 55 + Math.round((done / Math.max(1, deck.length)) * 25);
  }
  if (_tsFlow.showTeach) return 35;
  return 15;
}

function _tsRenderAmbushSection(s) {
  if (!_tsFlow.showAmbush) return '';
  var st = _tsFlow.states.ambush || '';
  if (st === 'loading') {
    return '<section class="ts-turn" id="ts-sec-ambush"><div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يجهّز سؤال فحص سريع مما سبق…</span></div></section>';
  }
  if (st === 'error') {
    return '<section class="ts-turn" id="ts-sec-ambush"><div class="ts-err-inline"><b>تعذّر الاتصال بالمعلّم الذكي</b><p>' + _tsEsc(_tsFlow.errors.ambush || '') + '</p>' +
      '<div class="ts-row-acts"><button type="button" class="ts-btn-primary sm accent" onclick="tsRetryPart(\'ambush\')">إعادة المحاولة</button>' +
      '<button type="button" class="ts-btn-subtle sm" onclick="tsGoSettings()">فحص المفتاح</button></div></div></section>';
  }
  var a = s.ambushData || {};
  var opts = Array.isArray(a.options) ? a.options : [];
  var letters = ['أ', 'ب', 'ج', 'د', 'هـ'];
  var chosen = _tsFlow.ambushChosen;
  var passed = Boolean(_tsFlow.ambushDone);

  return '<section class="ts-turn" id="ts-sec-ambush">' +
    '<div class="ts-turn-meta"><span class="ts-eyebrow warn">1 · فحص الاسترجاع السريع</span>' +
      (a.model ? '<span class="ts-model-pill">' + _tsEsc(a.model) + '</span>' : '') +
    '</div>' +
    '<h2 class="ts-h2">' + _tsFormatRichText(a.question || 'استرجع الفكرة السابقة قبل البدء.') + '</h2>' +
    '<div class="ts-opts">' +
      opts.map(function (op, i) {
        var cls = '';
        if (chosen === i) cls = (i === a.correctIndex) ? ' ok' : ' bad';
        else if (passed && i === a.correctIndex) cls = ' ok';
        return '<button type="button" class="ts-opt' + cls + '" onclick="tsPickAmbush(' + i + ')"' + (passed ? ' disabled' : '') + '>' +
          '<span class="ts-opt-k">' + (letters[i] || String.fromCharCode(65 + i)) + '</span>' +
          '<span class="ts-opt-text">' + _tsFormatRichText(op) + '</span>' +
        '</button>';
      }).join('') +
    '</div>' +
    (!passed && chosen != null && Array.isArray(a.optionReasons) && a.optionReasons[chosen]
      ? '<div class="ts-fb-box warn"><b>لماذا هذا الخيار خاطئ؟</b><p>' + _tsFormatRichText(a.optionReasons[chosen]) + '</p></div>'
      : '') +
    (passed
      ? '<div class="ts-fb-box"><b>إجابة صحيحة ✓</b><p>' + _tsFormatRichText(a.modelAnswer || 'ممتاز، الفكرة ثابتة في ذهنك.') + '</p></div>'
      : '<div class="ts-help-row"><button type="button" class="ts-link-muted" onclick="tsAskRescue(\'ambush\')">لم أفهم السؤال — اشرحه بأسلوب آخر</button></div>') +
    _tsRenderInlineRescue('ambush') +
    (passed && !_tsFlow.showTeach
      ? '<button type="button" class="ts-btn-primary accent" onclick="tsOpenTeach()">افتح شرح وحدة اليوم ↓</button>'
      : '') +
  '</section>';
}

function _tsRenderTeachSection(s) {
  if (!_tsFlow.showTeach) return '';
  var st = _tsFlow.states.teach || '';
  if (st === 'loading') {
    return '<section class="ts-turn" id="ts-sec-teach"><div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يُعدّ الشرح التشريحي والمقارنات والأمثلة للوحدة…</span></div></section>';
  }
  if (st === 'error') {
    return '<section class="ts-turn" id="ts-sec-teach"><div class="ts-err-inline"><b>تعذّر تجهيز الشرح من الذكاء الاصطناعي</b><p>' + _tsEsc(_tsFlow.errors.teach || '') + '</p>' +
      '<div class="ts-row-acts"><button type="button" class="ts-btn-primary sm accent" onclick="tsRetryPart(\'teach\')">إعادة المحاولة</button>' +
      '<button type="button" class="ts-btn-subtle sm" onclick="tsGoSettings()">فحص المفتاح</button></div></div></section>';
  }
  var parts = _tsBuildLessonParts(s);
  var count = Math.max(1, Math.min(parts.length, _tsFlow.teachVisible || 1));
  var visible = parts.slice(0, count);
  var hasMore = count < parts.length;
  var t = s.teachData || {};

  return '<section class="ts-turn" id="ts-sec-teach">' +
    '<div class="ts-turn-meta"><span class="ts-eyebrow">2 · الشرح التشريحي</span>' +
      (t.model ? '<span class="ts-model-pill">' + _tsEsc(t.model) + '</span>' : '') +
    '</div>' +
    visible.map(function (p, idx) {
      return '<div class="ts-lesson-part" id="ts-part-' + idx + '">' +
        (idx === 0
          ? '<h2 class="ts-h2">' + _tsEsc(p.heading) + '</h2>'
          : (p.heading ? '<h3 class="ts-h3">' + _tsEsc(p.heading) + '</h3>' : '')) +
        p.html +
      '</div>';
    }).join('') +
    _tsRenderInlineRescue('teach') +
    '<div class="ts-help-row">' +
      '<button type="button" class="ts-link-muted" onclick="tsAskRescue(\'teach\')">لم أفهم هذه النقطة — أعدها بتشبيه أبسط</button>' +
      (hasMore ? '<button type="button" class="ts-link-muted" onclick="tsRevealAllTeach()">عرض الشرح كاملاً (' + parts.length + ')</button>' : '') +
    '</div>' +
    (hasMore
      ? '<button type="button" class="ts-btn-primary" onclick="tsNextTeachPart()">تابع الشرح (' + count + '/' + parts.length + ') ↓</button>'
      : (!_tsFlow.showPractice
          ? '<button type="button" class="ts-btn-primary accent" onclick="tsOpenPractice()">اختبر فهمك بالتمارين ↓</button>'
          : '')) +
  '</section>';
}

function _tsRenderPracticeSection(s) {
  if (!_tsFlow.showPractice) return '';
  var st = _tsFlow.states.practice || '';
  if (st === 'loading') {
    return '<section class="ts-turn" id="ts-sec-practice"><div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يبني 4 تمارين جامعية متدرجة الصعوبة…</span></div></section>';
  }
  if (st === 'error') {
    return '<section class="ts-turn" id="ts-sec-practice"><div class="ts-err-inline"><b>تعذّر توليد التمارين من الذكاء الاصطناعي</b><p>' + _tsEsc(_tsFlow.errors.practice || '') + '</p>' +
      '<div class="ts-row-acts"><button type="button" class="ts-btn-primary sm accent" onclick="tsRetryPart(\'practice\')">إعادة المحاولة</button></div></div></section>';
  }
  var deck = s.practiceDeck || [];
  var clearedCount = deck.filter(function (c) { return c.status === 'correct' || c.status === 'rescue_resolved'; }).length;
  var revealN = Math.max(1, Math.min(deck.length, _tsFlow.practiceRevealed || 1));
  var letters = ['أ', 'ب', 'ج', 'د', 'هـ'];
  var allDone = TeacherBrain.isPracticeCleared(s);

  var cardsHtml = deck.slice(0, revealN).map(function (card, i) {
    var solved = card.status === 'correct' || card.status === 'rescue_resolved';
    var opts = Array.isArray(card.options) ? card.options : [];
    var rKey = 'card_' + i;
    var lbl = card.status === 'correct' ? 'صحيح ✓' : (card.status === 'rescue_resolved' ? 'معلّمة للمراجعة' : (card.level || 'تمرين'));
    return '<article class="ts-ex-block' + (solved ? ' is-solved' : '') + '" id="ts-ex-' + i + '">' +
      '<div class="ts-ex-head"><span class="ts-ex-tag">' + _tsEsc(lbl) + '</span><span class="ts-ex-num" dir="ltr">' + (i + 1) + ' / ' + deck.length + '</span></div>' +
      '<h3 class="ts-h3">' + _tsFormatRichText(card.question) + '</h3>' +
      '<div class="ts-opts">' +
        opts.map(function (op, oi) {
          var oc = '';
          if (card.chosenIndex === oi) oc = (oi === card.correctIndex) ? ' ok' : ' bad';
          else if (solved && oi === card.correctIndex) oc = ' ok';
          return '<button type="button" class="ts-opt' + oc + '" onclick="tsPickExercise(' + i + ',' + oi + ')"' + (solved ? ' disabled' : '') + '>' +
            '<span class="ts-opt-k">' + (letters[oi] || String.fromCharCode(65 + oi)) + '</span>' +
            '<span class="ts-opt-text">' + _tsFormatRichText(op) + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
      (!solved && card.chosenIndex != null && card.chosenIndex !== card.correctIndex && Array.isArray(card.optionReasons) && card.optionReasons[card.chosenIndex]
        ? '<div class="ts-fb-box warn"><b>لماذا هذا الخيار خاطئ؟</b><p>' + _tsFormatRichText(card.optionReasons[card.chosenIndex]) + '</p></div>'
        : '') +
      (card.status === 'correct'
        ? '<div class="ts-fb-box"><b>تفسير الإجابة</b><p>' + _tsFormatRichText(card.explanation || 'إجابة دقيقة.') + '</p></div>'
        : (!solved ? '<div class="ts-help-row"><button type="button" class="ts-link-muted" onclick="tsAskRescue(\'' + rKey + '\')">لم أفهم هذا السؤال — ساعدني</button></div>' : '')) +
      _tsRenderInlineRescue(rKey) +
    '</article>';
  }).join('');

  return '<section class="ts-turn" id="ts-sec-practice">' +
    '<div class="ts-turn-meta"><span class="ts-eyebrow">3 · تمارين تثبيت الفهم</span><span class="ts-model-pill">' + clearedCount + ' / ' + deck.length + ' مكتملة</span></div>' +
    cardsHtml +
    (revealN < deck.length && (deck[revealN - 1] && (deck[revealN - 1].status === 'correct' || deck[revealN - 1].status === 'rescue_resolved'))
      ? '<button type="button" class="ts-btn-primary" onclick="tsShowNextExercise()">التمرين التالي (' + (revealN + 1) + '/' + deck.length + ') ↓</button>'
      : '') +
    (allDone && !_tsFlow.showDefend
      ? '<button type="button" class="ts-btn-primary accent" onclick="tsOpenDefend()">انتقل لبوابة الدفاع النهائي ↓</button>'
      : '') +
  '</section>';
}

function _tsRenderDefendSection(s) {
  if (!_tsFlow.showDefend) return '';
  var st = _tsFlow.states.defend || '';
  if (st === 'loading') {
    return '<section class="ts-turn" id="ts-sec-defend"><div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يصوغ سؤال الدفاع النهائي لختم الوحدة…</span></div></section>';
  }
  if (st === 'error') {
    return '<section class="ts-turn" id="ts-sec-defend"><div class="ts-err-inline"><b>تعذّر تجهيز سؤال الدفاع</b><p>' + _tsEsc(_tsFlow.errors.defend || '') + '</p>' +
      '<div class="ts-row-acts"><button type="button" class="ts-btn-primary sm accent" onclick="tsRetryPart(\'defend\')">إعادة المحاولة</button></div></div></section>';
  }
  var d = s.defendData || {};
  var res = s.defenseResult;
  return '<section class="ts-turn" id="ts-sec-defend">' +
    '<div class="ts-turn-meta"><span class="ts-eyebrow">4 · الدفاع النشط (بأسلوبك الخاص)</span>' +
      (d.model ? '<span class="ts-model-pill">' + _tsEsc(d.model) + '</span>' : '') +
    '</div>' +
    '<h2 class="ts-h2">' + _tsFormatRichText(d.prompt || 'اشرح الفكرة المحورية للوحدة بـ 2 إلى 3 جمل بكلماتك الخاصة.') + '</h2>' +
    '<textarea id="ts-defend-in" class="ts-textarea" rows="4" placeholder="اكتب شرحك المختصر هنا بكلماتك الخاصة…" oninput="_tsFlow.defenseText=this.value;_tsSaveLessonNow()">' + _tsEsc(_tsFlow.defenseText || '') + '</textarea>' +
    (res && res.feedback
      ? '<div class="ts-fb-box ' + (res.passed ? '' : 'warn') + '"><b>' + _tsEsc(res.verdict || '') + ' · ' + (res.score || 0) + '%</b><p>' + _tsFormatRichText(res.feedback) + '</p>' +
        (!res.passed && Array.isArray(res.missingPoints) && res.missingPoints.length
          ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' + res.missingPoints.map(function (mp) { return '<span class="ts-model-pill">' + _tsEsc(mp) + '</span>'; }).join('') + '</div>'
          : '') +
        '</div>'
      : '') +
    (!_tsFlow.showMastered
      ? '<button type="button" class="ts-btn-primary accent" onclick="tsSubmitTextDefense()"' + (_tsFlow.evalBusy ? ' disabled' : '') + '>' + (_tsFlow.evalBusy ? 'المعلّم يقيّم إجابتك…' : 'تقييم فهمي وختم الوحدة') + '</button>'
      : '') +
  '</section>';
}

function _tsRenderMasteredSection(s) {
  if (!_tsFlow.showMastered) return '';
  var sc = (s.defenseResult && s.defenseResult.score) || 88;
  var nxt = s.tomorrowUnit;
  return '<section class="ts-turn" id="ts-sec-mastered">' +
    '<div class="ts-mastered-box">' +
      _tsIcon('stat-trophy', 54, false) +
      '<span class="ts-eyebrow ok">تم ختم الوحدة وحفظها بنجاح · ' + sc + '%</span>' +
      '<h2 class="ts-h2">' + _tsEsc(s.unit.title) + '</h2>' +
      '<p class="ts-sub">' + (nxt ? ('الوحدة القادمة: ' + _tsEsc(nxt.title)) : 'أنهيت جميع وحدات هذه المادة الحالية.') + '</p>' +
      '<div class="ts-row-acts" style="width:100%;justify-content:center;margin-top:6px;">' +
        '<button type="button" class="ts-btn-subtle" onclick="tsExitStage()">العودة للمواد</button>' +
        (nxt ? '<button type="button" class="ts-btn-primary sm accent" onclick="tsEnterSubject(\'' + _tsEsc(encodeURIComponent(s.subject)) + '\')">انتقل للوحدة التالية ←</button>' : '') +
      '</div>' +
    '</div>' +
  '</section>';
}

function _tsRenderQaThread() {
  if (!_tsFlow || !Array.isArray(_tsFlow.qaThread) || !_tsFlow.qaThread.length) return '';
  return '<section class="ts-turn" id="ts-sec-qa">' +
    '<div class="ts-turn-meta"><span class="ts-eyebrow">أسئلتك المحفوظة مع المعلّم</span></div>' +
    _tsFlow.qaThread.map(function (item, idx) {
      var ansHtml = '';
      if (item.pending) {
        ansHtml = '<div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يكتب الإجابة…</span></div>';
      } else if (item.error) {
        ansHtml = '<div class="ts-err-inline"><b>تعذّر الرد</b><p>' + _tsEsc(item.error) + '</p></div>';
      } else if (item.reply) {
        var r = item.reply;
        var diagSec = r.latencyMs ? (Math.round(r.latencyMs / 100) / 10) + 'ث' : '';
        var diagPill = (r.model || diagSec)
          ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px">' +
              '<span class="ts-model-pill" dir="ltr">' + _tsEsc([r.model, diagSec].filter(Boolean).join(' · ')) + '</span>' +
              (r.trace && r.trace.indexOf('→') >= 0 ? '<span class="ts-model-pill" dir="ltr" style="opacity:.75">' + _tsEsc(r.trace) + '</span>' : '') +
            '</div>'
          : '';
        ansHtml =
          diagPill +
          '<div class="ts-qa-a">' + _tsFormatRichText(r.directAnswer || '') + '</div>' +
          (r.analogy ? '<div class="ts-callout analogy"><small>تشبيه سريع</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
          (r.formula ? '<div class="ts-formula-strip" dir="ltr">' + _tsFormatRichText(/\$\$|\$|\\\(|\\\[/.test(r.formula) ? r.formula : ('$$' + r.formula + '$$')) + '</div>' : '') +
          (r.nextTip ? '<p class="ts-sub">' + _tsFormatRichText(r.nextTip) + '</p>' : '');
      }
      return '<div class="ts-qa-turn" id="ts-qa-' + idx + '">' +
        '<div class="ts-qa-q">' + _tsEsc(item.q) + '</div>' +
        ansHtml +
      '</div>';
    }).join('') +
  '</section>';
}

/* ---------- مسرح المعلّم v2: سبورة الشرائح التفاعلية + درج المقاطعة الحواري ---------- */
var _TS_SLIDE_KEYS = ['hook', 'core', 'flawCheck', 'applied', 'defensePrompt'];
var _TS_AR_LETTERS = ['أ', 'ب', 'ج', 'د'];

function _tsGetCurrentSlideObj() {
  if (!_tsFlow || !_tsFlow.slides) return null;
  var key = _TS_SLIDE_KEYS[Math.max(0, Math.min(4, Number(_tsFlow.slideIdx) || 0))];
  return _tsFlow.slides[key] || null;
}

function _tsFormatMarginTime(ts) {
  try {
    var d = ts ? new Date(ts) : new Date();
    var h = String(d.getHours()).padStart(2, '0');
    var m = String(d.getMinutes()).padStart(2, '0');
    var dd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return dd + ' · ' + h + ':' + m;
  } catch (e) {
    return '';
  }
}

function _tsRenderV2SlideContent(s, f) {
  if (f.loading) {
    return '<div class="ts-v2-state" role="status" aria-live="polite">' +
      '<div class="ts-folio-state-card">' +
        _tsSvgCorners() +
        '<div class="ts-folio-orb" aria-hidden="true">' +
          _tsSvgAstrolabe() +
        '</div>' +
        '<p class="ts-folio-load-label">جارٍ التحضير…</p>' +
        '<div class="ts-folio-shimmer" aria-hidden="true"><i></i></div>' +
        '<button type="button" class="ts-folio-cancel-btn" onclick="tsV2CancelLoad()">إلغاء والعودة</button>' +
      '</div>' +
    '</div>';
  }
  if (f.loadError || !f.slides) {
    var showKeyPrimary = Boolean(f.loadNoKey || f.loadAuthError);
    var errTitle = f.loadNoKey ? 'مفتاح الخدمة غير مضاف' : 'تعذّر فتح صفحات المحاضرة';
    return '<div class="ts-v2-state is-err">' +
      '<div class="ts-folio-state-card">' +
        _tsSvgCorners() +
        '<div class="ts-folio-orn" aria-hidden="true"><span>§</span></div>' +
        '<h2>' + errTitle + '</h2>' +
        '<p>' + _tsEsc(f.loadError || 'تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.') + '</p>' +
        (f.loadDiag ? '<span class="ts-folio-diag" dir="ltr">' + _tsEsc(f.loadDiag) + '</span>' : '') +
        '<div class="ts-v2-state-acts">' +
          (showKeyPrimary
            ? '<button type="button" class="ts-folio-btn primary" onclick="tsGoSettings()">إضافة / فحص المفتاح</button>' +
              '<button type="button" class="ts-folio-btn" onclick="tsV2RetryDeck()">إعادة المحاولة</button>'
            : '<button type="button" class="ts-folio-btn primary" onclick="tsV2RetryDeck()">إعادة المحاولة</button>' +
              '<button type="button" class="ts-folio-btn" onclick="tsExitStage()">العودة للمواد</button>') +
        '</div>' +
        (!showKeyPrimary
          ? '<button type="button" class="ts-folio-key-link" onclick="tsGoSettings()">إعدادات المفتاح</button>'
          : '<button type="button" class="ts-folio-key-link" onclick="tsExitStage()">العودة للمواد</button>') +
      '</div>' +
    '</div>';
  }

  var idx = Math.max(0, Math.min(4, Number(f.slideIdx) || 0));
  var sl = f.slides;
  var turnCls = _tsSlideDir < 0 ? ' is-turn-prev' : (_tsSlideDir > 0 ? ' is-turn-next' : '');

  /* الصفحة 1: المدخل العلمي والفرضية */
  if (idx === 0) {
    var h = sl.hook;
    var p = h.predict || { options: [] };
    var picked = f.hookPick;
    var hasPick = picked != null;
    var optsHtml = (p.options || []).map(function (op, oi) {
      var cls = '';
      if (hasPick) {
        if (oi === p.correctIndex) cls = ' is-ok';
        else if (picked === oi) cls = ' is-bad';
      }
      return '<button type="button" class="ts-v2-opt' + cls + '" onclick="tsV2PickHook(' + oi + ')">' +
        '<span class="ts-v2-k">' + (_TS_AR_LETTERS[oi] || (oi + 1)) + '.</span>' +
        '<span class="ts-v2-otxt">' + _tsFormatRichText(op) + '</span>' +
      '</button>';
    }).join('');
    var revealHtml = hasPick
      ? '<div class="ts-v2-note' + (picked === p.correctIndex ? ' ok' : '') + '">' +
          '<b>' + (picked === p.correctIndex ? 'توافق مع التحليل العلمي' : 'التعليل العلمي الصحيح') + '</b>' +
          '<p>' + _tsFormatRichText(h.revealExplanation || '') + '</p>' +
        '</div>'
      : '';
    return '<article class="ts-v2-slide' + turnCls + '">' +
      '<div class="ts-folio-rubric">أولاً · المدخل العلمي والفرضية</div>' +
      '<h2 class="ts-v2-title">' + _tsEsc(h.title) + '</h2>' +
      _tsSvgOrnament() +
      '<div class="ts-v2-lines">' +
        (h.lines || []).map(function (ln) { return '<p>' + _tsFormatRichText(ln) + '</p>'; }).join('') +
      '</div>' +
      (h.interleavedNote
        ? '<aside class="ts-v2-bridge"><small>' + _tsSvgIcon('compass') + '<span>جسر تمييزي مع وحدة سابقة في نفس المادة</span></small><p>' + _tsFormatRichText(h.interleavedNote) + '</p></aside>'
        : '') +
      '<div class="ts-v2-qblock">' +
        '<small>فرضية استدلالية قبل عرض القاعدة</small>' +
        '<h3>' + _tsFormatRichText(p.question || '') + '</h3>' +
        '<div class="ts-v2-opts">' + optsHtml + '</div>' +
        revealHtml +
      '</div>' +
    '</article>';
  }

  /* الصفحة 2: المتن والبرهان */
  if (idx === 1) {
    var c = sl.core;
    var steps = Array.isArray(c.revealSteps) ? c.revealSteps : [];
    var revN = Math.max(1, Math.min(steps.length || 1, Number(f.coreRevealed) || 1));
    var hasMore = revN < steps.length;
    var formulaHtml = c.formula
      ? '<div class="ts-v2-formula-card">' + _tsSvgCorners() + '<span class="ts-v2-formula-tag">الصيغة الحاكمة</span><div class="ts-v2-formula" dir="ltr">' + _tsFormatRichText(/\$\$|\$|\\\(|\\\[/.test(c.formula) ? c.formula : ('$$' + c.formula + '$$')) + '</div></div>'
      : '';
    var mmdHtml = c.mermaid
      ? '<div class="ts-v2-mermaid"><div class="jmt-mermaid" dir="ltr">' + _tsEsc(c.mermaid) + '</div></div>'
      : '';
    return '<article class="ts-v2-slide' + turnCls + '">' +
      '<div class="ts-folio-rubric">ثانياً · المتن والبرهان</div>' +
      '<h2 class="ts-v2-title">' + _tsEsc(c.title) + '</h2>' +
      _tsSvgOrnament() +
      '<p class="ts-v2-prose">' + _tsFormatRichText(c.summary) + '</p>' +
      formulaHtml +
      mmdHtml +
      '<ol class="ts-v2-steps">' +
        steps.slice(0, revN).map(function (st, si) {
          return '<li class="ts-v2-step">' +
            '<span class="ts-v2-snum">' + (si + 1) + '.</span>' +
            '<div class="ts-v2-stxt">' + _tsFormatRichText(st) + '</div>' +
          '</li>';
        }).join('') +
      '</ol>' +
      (hasMore
        ? '<div class="ts-v2-reveal-row">' +
            '<button type="button" class="ts-folio-btn" onclick="tsV2RevealCore()">إظهار البند التالي (' + revN + ' / ' + steps.length + ')</button>' +
            '<button type="button" class="ts-folio-link" onclick="tsV2RevealAllCore()">عرض سائر البنود</button>' +
          '</div>'
        : '') +
    '</article>';
  }

  /* الصفحة 3: نقد الاستدلال واكتشاف الخطأ */
  if (idx === 2) {
    var fl = sl.flawCheck;
    var fPick = f.flawPick;
    var fDone = fPick != null && fl.options[fPick];
    var fOptsHtml = fl.options.map(function (op, oi) {
      var cls = '';
      if (fPick === oi) cls = op.isCorrect ? ' is-ok' : ' is-bad';
      else if (fDone && fDone.isCorrect && op.isCorrect) cls = ' is-ok';
      return '<button type="button" class="ts-v2-opt' + cls + '" onclick="tsV2PickFlaw(' + oi + ')">' +
        '<span class="ts-v2-k">' + (_TS_AR_LETTERS[oi] || (oi + 1)) + '.</span>' +
        '<span class="ts-v2-otxt">' + _tsFormatRichText(op.text) + '</span>' +
      '</button>';
    }).join('');
    var reasonHtml = '';
    if (fDone) {
      reasonHtml = '<div class="ts-v2-note ' + (fDone.isCorrect ? 'ok' : 'bad') + '">' +
        '<b>' + (fDone.isCorrect ? 'تشخيص منهجي دقيق' : 'موضع القصور في هذا الاختيار') + '</b>' +
        '<p>' + _tsFormatRichText(fDone.isCorrect ? fDone.whyRight : fDone.whyWrong) + '</p>' +
      '</div>';
    }
    var caseHtml = fl.caseStatement
      ? '<blockquote class="ts-v2-case"><span class="ts-case-wm" aria-hidden="true">«</span><small>' + _tsSvgIcon('quote') + '<span>الحالة قيد النقد</span></small><p>' + _tsFormatRichText(fl.caseStatement) + '</p></blockquote>'
      : '';
    var fConf = String(f.flawConfidence || '');
    var fConfBar = !(fDone && fDone.isCorrect)
      ? '<div class="ts-v2-conf-bar" role="group" aria-label="مستوى اليقين">' +
          '<span class="ts-v2-conf-lbl">مستوى يقينك</span>' +
          '<div class="ts-v2-conf-seg">' +
            '<button type="button" class="ts-v2-conf-btn' + (fConf === 'confident' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'flaw\',\'confident\')">واثق</button>' +
            '<button type="button" class="ts-v2-conf-btn' + (fConf === 'unsure' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'flaw\',\'unsure\')">متردد</button>' +
            '<button type="button" class="ts-v2-conf-btn' + (fConf === 'guess' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'flaw\',\'guess\')">تخمين</button>' +
          '</div>' +
        '</div>'
      : '';
    var fCalHtml = (fDone && f.flawCalibration && f.flawCalibration.note)
      ? '<div class="ts-v2-cal' + (f.flawCalibration.outcome === 'hypercorrection' ? ' is-hyper' : '') + '">' + _tsEsc(f.flawCalibration.note) + '</div>'
      : '';
    var ccHtml = (fDone && fl.contrastCorrection && fl.contrastCorrection.flawedRule && fl.contrastCorrection.soundRule)
      ? '<div class="ts-v2-contrast">' +
          '<div class="ts-v2-cc-row is-bad"><small>' + _tsSvgIcon('x') + '<span>الاستدلال المغلوط</span></small><p>' + _tsFormatRichText(fl.contrastCorrection.flawedRule) + '</p></div>' +
          '<div class="ts-v2-cc-row is-ok"><small>' + _tsSvgIcon('check') + '<span>الاستدلال المحكوم بالشرط</span></small><p>' + _tsFormatRichText(fl.contrastCorrection.soundRule) + '</p></div>' +
        '</div>'
      : '';
    return '<article class="ts-v2-slide' + turnCls + '">' +
      '<div class="ts-folio-rubric">ثالثاً · ' + _tsEsc(fl.kind === 'what_if' ? 'اختبار تبدّل الشروط' : 'نقد الاستدلال واكتشاف الخطأ') + '</div>' +
      caseHtml +
      _tsSvgOrnament() +
      '<h2 class="ts-v2-title">' + _tsFormatRichText(fl.question) + '</h2>' +
      fConfBar +
      '<div class="ts-v2-opts">' + fOptsHtml + '</div>' +
      reasonHtml +
      fCalHtml +
      ccHtml +
      (fDone && !fDone.isCorrect ? '<p class="ts-v2-hint">أعد فحص العبارة قيد النقد لتحديد موضع المغالطة الدقيقة.</p>' : '') +
    '</article>';
  }

  /* الصفحة 4: مسألة / حالة جامعية تطبيقية */
  if (idx === 3) {
    var ap = sl.applied;
    var badgeTxt = ap.mode === 'quantitative'
      ? (ap.verifiedMath ? 'محقَّق حسابياً بـ SafeMath ✓' : 'مسألة كمّية')
      : (ap.grounded ? 'موثّق حرفياً من المتن ✓' : 'حالة تحليلية');
    var aForm = ap.formula
      ? '<div class="ts-v2-formula-card">' + _tsSvgCorners() + '<span class="ts-v2-formula-tag">الصيغة الحاكمة</span><div class="ts-v2-formula" dir="ltr">' + _tsFormatRichText(/\$\$|\$|\\\(|\\\[/.test(ap.formula) ? ap.formula : ('$$' + ap.formula + '$$')) + '</div></div>'
      : '';
    var inputBlock = '';
    if (ap.mode === 'quantitative' && ap.answer != null && (!Array.isArray(ap.options) || !ap.options.length)) {
      inputBlock =
        '<div class="ts-v2-num-row">' +
          '<input type="text" inputmode="decimal" id="ts-v2-app-num" class="ts-v2-num-in" value="' + _tsEsc(f.appliedInput || '') + '" placeholder="أدخل القيمة العددية…" oninput="_tsFlow.appliedInput=this.value">' +
          (ap.units ? '<span class="ts-v2-unit">' + _tsEsc(ap.units) + '</span>' : '') +
        '</div>' +
        '<div class="ts-v2-reveal-row"><button type="button" class="ts-folio-btn primary" onclick="tsV2CheckApplied()">التحقّق من النتيجة</button></div>';
    } else if (Array.isArray(ap.options) && ap.options.length) {
      inputBlock = '<div class="ts-v2-opts">' + ap.options.map(function (op, oi) {
        var cls = '';
        if (f.appliedChecked) {
          if (oi === ap.correctIndex) cls = ' is-ok';
          else if (f.appliedPick === oi) cls = ' is-bad';
        }
        return '<button type="button" class="ts-v2-opt' + cls + '" onclick="tsV2PickApplied(' + oi + ')">' +
          '<span class="ts-v2-k">' + (_TS_AR_LETTERS[oi] || (oi + 1)) + '.</span>' +
          '<span class="ts-v2-otxt">' + _tsFormatRichText(op) + '</span>' +
        '</button>';
      }).join('') + '</div>';
    } else {
      inputBlock = '<div class="ts-v2-reveal-row"><button type="button" class="ts-folio-btn" onclick="tsV2RevealAppliedSteps()">إظهار خطوات الحل المرقّمة</button></div>';
    }

    var apFb = '';
    if (f.appliedChecked) {
      apFb = '<div class="ts-v2-note ' + (f.appliedCorrect ? 'ok' : 'bad') + '">' +
        '<b>' + (f.appliedCorrect ? 'النتيجة مطابقة للتحليل' : 'راجع خطوات الحلّ أدناه') + '</b>' +
        '<p>' + _tsFormatRichText(ap.explanation || (ap.answer != null ? ('القيمة الدقيقة: ' + ap.answer + ' ' + ap.units) : 'تأمّل تسلسل البرهان المرقّم.')) + '</p>' +
      '</div>';
    }
    var stepsHtml = (Array.isArray(ap.solutionSteps) && ap.solutionSteps.length && (f.appliedChecked || f.showAppliedSteps))
      ? '<ol class="ts-v2-sol-list">' + ap.solutionSteps.map(function (st) { return '<li>' + _tsFormatRichText(st) + '</li>'; }).join('') + '</ol>'
      : '';
    var quoteHtml = (ap.sourceQuote && ap.grounded)
      ? '<blockquote class="ts-v2-quote">«' + _tsEsc(ap.sourceQuote) + '»</blockquote>'
      : '';

    var fadedHtml = (Array.isArray(ap.fadedSteps) && ap.fadedSteps.length)
      ? '<div class="ts-v2-faded"><small>الخطوات التمهيدية المحلولة (أكمل الخطوة الحاسمة)</small><ol>' +
          ap.fadedSteps.map(function (fsStep) { return '<li>' + _tsFormatRichText(fsStep) + '</li>'; }).join('') +
        '</ol><div class="ts-v2-faded-tail" aria-hidden="true"><span>الخطوة الحاسمة عليك…</span></div></div>'
      : '';
    var aConf = String(f.appliedConfidence || '');
    var aConfBar = !f.appliedChecked
      ? '<div class="ts-v2-conf-bar" role="group" aria-label="مستوى اليقين">' +
          '<span class="ts-v2-conf-lbl">مستوى يقينك</span>' +
          '<div class="ts-v2-conf-seg">' +
            '<button type="button" class="ts-v2-conf-btn' + (aConf === 'confident' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'applied\',\'confident\')">واثق</button>' +
            '<button type="button" class="ts-v2-conf-btn' + (aConf === 'unsure' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'applied\',\'unsure\')">متردد</button>' +
            '<button type="button" class="ts-v2-conf-btn' + (aConf === 'guess' ? ' is-on' : '') + '" onclick="tsV2SetConfidence(\'applied\',\'guess\')">تخمين</button>' +
          '</div>' +
        '</div>'
      : '';
    var aCalHtml = (f.appliedChecked && f.appliedCalibration && f.appliedCalibration.note)
      ? '<div class="ts-v2-cal' + (f.appliedCalibration.outcome === 'hypercorrection' ? ' is-hyper' : '') + '">' + _tsEsc(f.appliedCalibration.note) + '</div>'
      : '';
    var selfExpHtml = ap.selfExplainPrompt
      ? '<div class="ts-v2-selfexp"><small>' + _tsSvgIcon('quill') + '<span>تفسير ذاتي مبدئي</span></small><p>' + _tsFormatRichText(ap.selfExplainPrompt) + '</p></div>'
      : '';
    return '<article class="ts-v2-slide' + turnCls + '">' +
      '<div class="ts-folio-rubric">رابعاً · ' + _tsEsc(ap.title) + '</div>' +
      '<div class="ts-v2-verify-line">' + _tsEsc(badgeTxt) + '</div>' +
      '<p class="ts-v2-prose">' + _tsFormatRichText(ap.statement) + '</p>' +
      aForm +
      fadedHtml +
      aConfBar +
      inputBlock +
      apFb +
      aCalHtml +
      stepsHtml +
      selfExpHtml +
      quoteHtml +
      (!(f.appliedChecked || f.showAppliedSteps)
        ? '<div class="ts-v2-reveal-row"><button type="button" class="ts-folio-link" onclick="tsV2RevealAppliedSteps()">عرض خطوات الحلّ المرقّمة</button></div>'
        : '') +
    '</article>';
  }

  /* الصفحة 5: المساءلة التحريرية */
  var df = sl.defensePrompt;
  var res = s.defenseResult;
  if (f.showMastered) {
    var sc = (res && res.score) || 85;
    var nxt = s.tomorrowUnit;
    var ivDays = (s.fsrsAfter && s.fsrsAfter.intervalDays) ? Math.max(1, Math.round(Number(s.fsrsAfter.intervalDays))) : 0;
    var iv = ivDays ? ('بعد ' + _tsArCount(ivDays, 'يوم واحد', 'يومين', 'أيام', 'يوماً')) : 'غداً';
    return '<article class="ts-v2-slide ts-v2-done' + turnCls + '">' +
      '<div class="ts-folio-seal">' + _tsSvgMedallion() + '</div>' +
      '<div class="ts-folio-rubric">تمّ إغلاق الفصل واستيفاء المساءلة</div>' +
      '<h2 class="ts-v2-title">' + _tsEsc(_tsCleanTitle(s.unit.title)) + '</h2>' +
      _tsSvgOrnament() +
      '<div class="ts-done-metrics">' +
        '<div class="ts-dm-cell"><small>الدرجة المقدَّرة</small><b dir="ltr">' + sc + '%</b></div>' +
        '<div class="ts-dm-cell"><small>المراجعة القادمة · FSRS-5</small><b>' + iv + '</b></div>' +
      '</div>' +
      '<div class="ts-v2-state-acts">' +
        '<button type="button" class="ts-folio-btn" onclick="tsExitStage()">العودة إلى قائمة المواد</button>' +
        (nxt ? '<button type="button" class="ts-folio-btn primary" onclick="tsEnterSubject(\'' + _tsEsc(encodeURIComponent(_tsCleanSubj(s.subject))) + '\')">الفصل التالي ←</button>' : '') +
      '</div>' +
    '</article>';
  }

  return '<article class="ts-v2-slide' + turnCls + '">' +
    '<div class="ts-folio-rubric">خامساً · المساءلة التحريرية</div>' +
    '<h2 class="ts-v2-title">' + _tsFormatRichText(df.prompt) + '</h2>' +
    _tsSvgOrnament() +
    (Array.isArray(df.rubric) && df.rubric.length
      ? '<div class="ts-v2-rubric">' + df.rubric.map(function (r) { return '<span>' + _tsEsc(r) + '</span>'; }).join('') + '</div>'
      : '') +
    '<textarea id="ts-defend-in" class="ts-v2-textarea" rows="5" placeholder="حرّر إجابتك العلمية بلغة دقيقة ومنظّمة…" oninput="_tsFlow.defenseText=this.value">' + _tsEsc(f.defenseText || '') + '</textarea>' +
    (res && res.feedback
      ? '<div class="ts-v2-note ' + (res.passed ? 'ok' : 'bad') + '"><b>' + _tsEsc(res.verdict || '') + ' · <span dir="ltr">' + (res.score || 0) + '%</span></b><p>' + _tsFormatRichText(res.feedback) + '</p></div>'
      : '') +
    '<div class="ts-v2-nav-row">' +
      '<button type="button" class="ts-folio-btn primary" onclick="tsSubmitTextDefense()"' + (f.evalBusy ? ' disabled' : '') + '>' + (f.evalBusy ? 'يُقيّم الأستاذ الإجابة…' : 'اعتماد الإجابة وتقييمها') + '</button>' +
    '</div>' +
  '</article>';
}

function _tsRenderMarginSheet(s, f) {
  var open = Boolean(f.marginOpen);
  var pageNo = Math.max(0, Math.min(4, Number(f.slideIdx) || 0)) + 1;
  var note = f.marginNote || null;
  var noteHtml = '';
  if (!note) {
    noteHtml = '<p class="ts-ms-empty">اختر أحد محاور الاستيضاح الأكاديمية أعلاه أو اكتب استفسارك العلمي ليُحرَّر في هيئة حاشية موثّقة مرتبطة بهذه الصفحة.</p>';
  } else if (note.pending) {
    noteHtml = '<div class="ts-ms-loading"><span class="ts-spin ts-folio-spin"></span><span>جارٍ تحرير الحاشية العلمية…</span></div>';
  } else if (note.error) {
    noteHtml = '<div class="ts-v2-note bad"><b>تعذّر تحرير الحاشية</b><p>' + _tsEsc(note.error) + '</p></div>';
  } else {
    var stamp = _tsFormatMarginTime(note.createdAt);
    noteHtml = '<section class="ts-margin-footnote">' +
      '<header class="ts-mf-meta">' +
        '<span>حاشية علمية مؤرّخة وموثّقة · صفحة ' + (Number(note.pageNumber) || pageNo) + '</span>' +
        (stamp ? '<time dir="ltr">' + _tsEsc(stamp) + '</time>' : '') +
      '</header>' +
      (note.antiShortcutApplied ? '<div class="ts-mf-guard">' + _tsSvgIcon('shield') + '<span>توجيه سقراطي مضبوط — لا يُكشف الحل النهائي قبل محاولتك</span></div>' : '') +
      (note.q ? '<p class="ts-mf-q"><b>موضوع الاستيضاح:</b> ' + _tsEsc(note.q) + '</p>' : '') +
      '<div class="ts-mf-a">' + _tsFormatRichText(note.answer || '') + '</div>' +
      (note.formula ? '<div class="ts-v2-formula-card">' + _tsSvgCorners() + '<div class="ts-v2-formula" dir="ltr">' + _tsFormatRichText(/\$\$|\$|\\\(|\\\[/.test(note.formula) ? note.formula : ('$$' + note.formula + '$$')) + '</div></div>' : '') +
      (note.tip ? '<p class="ts-mf-tip"><b>ملاحظة منهجية:</b> ' + _tsFormatRichText(note.tip) + '</p>' : '') +
      (note.model ? '<span class="ts-mf-model" dir="ltr">' + _tsEsc(note.model) + '</span>' : '') +
    '</section>';
  }

  return '<div class="ts-margin-backdrop' + (open ? ' is-open' : '') + '" onclick="tsV2CloseMargin()"></div>' +
    '<aside class="ts-margin-sheet' + (open ? ' is-open' : '') + '" id="ts-margin-sheet" aria-hidden="' + (open ? 'false' : 'true') + '" aria-label="هامش الأستاذ">' +
      '<div class="ts-ms-handle" aria-hidden="true"><span></span></div>' +
      '<div class="ts-ms-hdr">' +
        '<div><b>هامش الأستاذ</b><span>' + _tsEsc(_tsCleanSubj(s.subject)) + ' · صفحة ' + pageNo + ' / 5</span></div>' +
        '<button type="button" class="ts-ms-close" onclick="tsV2CloseMargin()" aria-label="إغلاق هامش الأستاذ">×</button>' +
      '</div>' +
      '<div class="ts-ms-body" id="ts-ms-body">' +
        '<div class="ts-ms-actions">' +
          '<button type="button" onclick="tsV2MarginClarify(\'توضيح الدليل العلمي\')">توضيح الدليل العلمي</button>' +
          '<button type="button" onclick="tsV2MarginClarify(\'تمييز الفوارق الدقيقة\')">تمييز الفوارق الدقيقة</button>' +
          '<button type="button" onclick="tsV2MarginClarify(\'مثال تطبيقي من المقرر\')">مثال تطبيقي من المقرر</button>' +
        '</div>' +
        '<div class="ts-ms-form">' +
          '<input type="text" id="ts-margin-in" class="ts-ms-in" placeholder="اطرح استفسارك العلمي حول هذه الصفحة…" onkeydown="if(event.key===\'Enter\')tsV2AskMargin()">' +
          '<button type="button" class="ts-folio-btn primary sm" onclick="tsV2AskMargin()">إدراج</button>' +
        '</div>' +
        noteHtml +
      '</div>' +
    '</aside>';
}

function _tsRenderV2Stage(s, f) {
  var idx = Math.max(0, Math.min(4, Number(f.slideIdx) || 0));
  var maxVisited = Math.max(idx, Number(f.maxSlide) || 0);
  var pageNo = idx + 1;
  var cleanSubj = _tsCleanSubj(s.subject);
  var unitTitle = _tsCleanTitle((s.unit && s.unit.title) || '');
  var hdrLabel = cleanSubj + (unitTitle ? (' · ' + unitTitle) : '');
  var showPageNum = Boolean(f.slides && !f.loading && !f.loadError);
  var showFoot = Boolean(showPageNum && !f.showMastered);
  var canNext = showFoot && idx < 4;
  var canPrev = showFoot && idx > 0;
  var nextLabel = idx === 0
    ? 'الصفحة التالية ←'
    : (idx === 1
        ? 'الصفحة التالية ←'
        : (idx === 2
            ? 'المسألة التطبيقية ←'
            : (idx === 3 ? 'المساءلة التحريرية ←' : '')));

  var stepperHtml = '';
  if (showPageNum) {
    stepperHtml = '<nav class="ts-folio-stepper" aria-label="مسار صفحات المحاضرة">' +
      _TS_AR_DIGITS.map(function (dig, si) {
        var isCur = si === idx;
        var isVisited = si <= maxVisited && !isCur;
        var cls = 'ts-st-node' + (isCur ? ' is-cur' : (isVisited ? ' is-seen' : ''));
        var canTap = si <= maxVisited;
        var lineHtml = si < 4 ? '<i class="ts-st-line' + (si < maxVisited ? ' is-seen' : '') + '" aria-hidden="true"></i>' : '';
        return '<button type="button" class="' + cls + '"' + (canTap ? (' onclick="tsV2GoSlide(' + si + ')"') : ' disabled') + ' aria-label="صفحة ' + (si + 1) + ' من 5"' + (isCur ? ' aria-current="page"' : '') + '>' + dig + '</button>' + lineHtml;
      }).join('') +
    '</nav>';
  }

  return '<div class="ts-v2-stage" id="ts-v2-stage">' +
    '<div class="ts-folio-sheet">' +
      '<header class="ts-v2-hdr">' +
        '<button type="button" class="ts-v2-back" onclick="' + (f.loading ? 'tsV2CancelLoad()' : 'tsExitStage()') + '" aria-label="رجوع">' + _tsBackSvg() + '</button>' +
        '<h1 class="ts-v2-htitle">' + _tsEsc(hdrLabel) + '</h1>' +
        (showPageNum ? '<span class="ts-folio-pgnum">صفحة ' + pageNo + ' / 5</span>' : '') +
      '</header>' +
      stepperHtml +
      '<main class="ts-v2-board" id="ts-v2-board">' +
        _tsRenderV2SlideContent(s, f) +
      '</main>' +
      (showFoot
        ? '<footer class="ts-folio-foot">' +
            '<div class="ts-ff-nav">' +
              (canPrev ? '<button type="button" class="ts-folio-link" onclick="tsV2GoSlide(' + (idx - 1) + ')">→ السابقة</button>' : '') +
              (canNext ? '<button type="button" class="ts-folio-btn primary sm" onclick="tsV2GoSlide(' + (idx + 1) + ')">' + nextLabel + '</button>' : '') +
            '</div>' +
            '<button type="button" class="ts-folio-margin-btn" onclick="tsV2OpenMargin()">هامش الأستاذ</button>' +
          '</footer>'
        : '') +
    '</div>' +
    (showFoot ? _tsRenderMarginSheet(s, f) : '') +
  '</div>';
}

function renderTeacherStage(scrollTargetId) {
  var view = document.getElementById('view');
  if (!view) return;

  if (_tsSession && _tsFlow) {
    _tsSetImmersive(true);
    view.classList.add('ts-in-stage');
    if (_tsFlow.v2) {
      view.innerHTML = _tsRenderV2Stage(_tsSession, _tsFlow);
      _tsSlideDir = 0;
      if (scrollTargetId === 'top') {
        try { view.scrollTop = 0; } catch (e) {}
        if (typeof window !== 'undefined') {
          try { window.scrollTo(0, 0); } catch (e) {}
        }
      }
    } else {
      var pct = _tsComputeProgressPct();
      view.innerHTML =
        '<div class="ts-stream-root" id="ts-stream-root">' +
          '<header class="ts-stream-hdr">' +
            '<div class="ts-sh-row">' +
              '<button type="button" class="ts-sh-back" onclick="tsExitStage()" aria-label="العودة للمواد">' + _tsBackSvg() + '</button>' +
              '<div class="ts-sh-titles"><span>' + _tsEsc(_tsCleanSubj(_tsSession.subject)) + '</span><h1>' + _tsEsc((_tsSession.unit && _tsSession.unit.title) || '') + '</h1></div>' +
              '<span class="ts-sh-saved">محفوظ · ' + pct + '%</span>' +
            '</div>' +
            '<div class="ts-sh-line"><i style="width:' + pct + '%"></i></div>' +
          '</header>' +
          '<div class="ts-stream-feed" id="ts-stream-feed">' +
            _tsRenderAmbushSection(_tsSession) +
            _tsRenderTeachSection(_tsSession) +
            _tsRenderPracticeSection(_tsSession) +
            _tsRenderDefendSection(_tsSession) +
            _tsRenderMasteredSection(_tsSession) +
            _tsRenderQaThread() +
          '</div>' +
          '<div class="ts-composer-dock">' +
            '<div class="ts-composer-bar">' +
              '<input type="text" id="ts-quick-in" class="ts-composer-in" placeholder="اطرح استفساراً علمياً حول هذا الدرس…" onkeydown="if(event.key===\'Enter\')tsSendQuick()">' +
              '<button type="button" class="ts-composer-send" onclick="tsSendQuick()" aria-label="إرسال">' + _tsSendSvg() + '</button>' +
            '</div>' +
          '</div>' +
        '</div>';
      if (scrollTargetId) _tsScrollToId(scrollTargetId);
    }
  } else {
    _tsSetImmersive(false);
    view.classList.remove('ts-in-stage');
    _tsUpdateTopbar();
    view.innerHTML = _tsRenderBriefing(getData());
  }

  try {
    if (window.RichRender && typeof window.RichRender.renderAll === 'function') {
      window.RichRender.renderAll(view);
    } else if (window.MathRender && typeof window.MathRender.render === 'function') {
      window.MathRender.render(view);
    }
  } catch (e) {}
}

async function _tsFetchV2Deck() {
  if (!_tsSession || !_tsFlow) return;
  if (_tsFlow.loading) return;
  var curId = _tsSession.id;
  var reqGen = ++_tsV2ReqGen;
  if (_tsV2AbortCtl) {
    try { _tsV2AbortCtl.abort(); } catch (ae) {}
    _tsV2AbortCtl = null;
  }
  var localCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  _tsV2AbortCtl = localCtl;
  _tsFlow.loading = true;
  _tsFlow.loadError = '';
  _tsFlow.loadNoKey = false;
  _tsFlow.loadAuthError = false;
  renderTeacherStage('top');
  try {
    var gen = (typeof TeacherBrain.generateInteractiveLesson === 'function')
      ? await TeacherBrain.generateInteractiveLesson(getData(), _tsSession.subject, _tsSession.unit, {
          signal: localCtl ? localCtl.signal : undefined
        })
      : { ok: false, offlineOrError: true, message: 'مولّد الصفحات الأكاديمية غير متاح.' };
    if (reqGen !== _tsV2ReqGen || !_tsSession || _tsSession.id !== curId || !_tsFlow) return;
    if (gen && gen.aborted) return;
    _tsFlow.loading = false;
    if (gen && gen.ok && gen.slides) {
      _tsFlow.slides = gen.slides;
      _tsFlow.slideMeta = { model: gen.model || '', latencyMs: gen.latencyMs || 0, trace: gen.trace || '' };
      _tsFlow.slideIdx = 0;
      _tsFlow.maxSlide = 0;
      _tsFlow.loadError = '';
      _tsFlow.loadNoKey = false;
      _tsFlow.loadAuthError = false;
      if (gen.slides.defensePrompt) _tsSession.defendData = gen.slides.defensePrompt;
      _tsSaveLessonNow();
    } else {
      _tsFlow.slides = null;
      _tsFlow.loadNoKey = Boolean(gen && gen.noKey);
      _tsFlow.loadAuthError = Boolean(gen && gen.authError);
      _tsFlow.loadDiag = (gen && gen.trace) ? (gen.trace + (gen.latencyMs ? (' · ' + (Math.round(gen.latencyMs / 100) / 10) + 's') : '')) : '';
      _tsFlow.loadError = (gen && gen.message) || 'تعذّر فتح صفحات المحاضرة حالياً.';
    }
  } catch (e) {
    if (reqGen !== _tsV2ReqGen || !_tsFlow) return;
    if (localCtl && localCtl.signal && localCtl.signal.aborted) return;
    _tsFlow.loading = false;
    _tsFlow.slides = null;
    _tsFlow.loadNoKey = false;
    _tsFlow.loadAuthError = false;
    _tsFlow.loadError = (e && e.message) || 'حدث خطأ أثناء الاتصال بخدمة التحضير.';
  } finally {
    if (reqGen === _tsV2ReqGen) _tsV2AbortCtl = null;
  }
  if (reqGen === _tsV2ReqGen && _tsSession && _tsSession.id === curId) renderTeacherStage('top');
}

function tsV2CancelLoad() {
  _tsV2ReqGen++;
  if (_tsV2AbortCtl) {
    try { _tsV2AbortCtl.abort(); } catch (ae) {}
    _tsV2AbortCtl = null;
  }
  if (_tsFlow) {
    _tsFlow.loading = false;
  }
  tsExitStage();
}

function tsV2RetryDeck() { _tsFetchV2Deck(); }

function tsV2GoSlide(nextIdx) {
  if (!_tsSession || !_tsFlow || !_tsFlow.slides) return;
  var prev = Number(_tsFlow.slideIdx) || 0;
  var idx = Math.max(0, Math.min(4, Number(nextIdx) || 0));
  _tsSlideDir = idx === prev ? 0 : (idx > prev ? 1 : -1);
  _tsFlow.slideIdx = idx;
  if (idx > (_tsFlow.maxSlide || 0)) _tsFlow.maxSlide = idx;
  _tsFlow.marginOpen = false;
  if (idx === 4) _tsSession.stage = 'defend';
  _tsSaveLessonNow();
  renderTeacherStage('top');
}

function tsV2PickHook(oi) {
  if (!_tsFlow || !_tsFlow.slides || _tsFlow.hookPick != null) return;
  _tsFlow.hookPick = oi;
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2RevealCore() {
  if (!_tsFlow || !_tsFlow.slides) return;
  var total = ((_tsFlow.slides.core && _tsFlow.slides.core.revealSteps) || []).length;
  _tsFlow.coreRevealed = Math.min(Math.max(1, total), (Number(_tsFlow.coreRevealed) || 1) + 1);
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2RevealAllCore() {
  if (!_tsFlow || !_tsFlow.slides) return;
  _tsFlow.coreRevealed = Math.max(1, ((_tsFlow.slides.core && _tsFlow.slides.core.revealSteps) || []).length);
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2SetConfidence(stageKey, level) {
  if (!_tsFlow) return;
  if (stageKey === 'flaw') _tsFlow.flawConfidence = String(level || '');
  else if (stageKey === 'applied') _tsFlow.appliedConfidence = String(level || '');
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2PickFlaw(oi) {
  if (!_tsFlow || !_tsFlow.slides || !_tsSession) return;
  var op = _tsFlow.slides.flawCheck.options[oi];
  if (!op) return;
  var isFirst = (Number(_tsFlow.flawAttempts) || 0) === 0;
  _tsFlow.flawAttempts = (Number(_tsFlow.flawAttempts) || 0) + 1;
  _tsFlow.flawPick = oi;
  if (typeof TeacherBrain !== 'undefined' && typeof TeacherBrain.recordConfidenceEvent === 'function') {
    var cal = TeacherBrain.recordConfidenceEvent(getData(), _tsSession, {
      kind: 'flawCheck',
      confidence: _tsFlow.flawConfidence || '',
      correct: Boolean(op.isCorrect),
      isFirstAttempt: isFirst,
      concept: (_tsSession.unit && _tsSession.unit.title) || _tsFlow.slides.flawCheck.kind,
      whyWrong: op.whyWrong || ''
    });
    _tsFlow.flawCalibration = cal ? { outcome: cal.outcome, note: cal.note } : null;
  }
  if (typeof TeacherClinic !== 'undefined' && TeacherClinic.syncOutcomeToEngines) {
    TeacherClinic.syncOutcomeToEngines(getData(), {
      kind: 'answer', subject: _tsSession.subject,
      unitId: _tsSession.unit && _tsSession.unit.id,
      unitTitle: _tsSession.unit && _tsSession.unit.title,
      concept: _tsFlow.slides.flawCheck.kind, refId: 'flaw_' + (_tsSession.unit && _tsSession.unit.id),
      correct: Boolean(op.isCorrect), ts: Date.now()
    });
  }
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2CheckApplied() {
  if (!_tsFlow || !_tsFlow.slides || !_tsSession) return;
  var ap = _tsFlow.slides.applied;
  var inp = document.getElementById('ts-v2-app-num');
  var val = String(inp ? inp.value : (_tsFlow.appliedInput || '')).trim().replace(',', '.');
  _tsFlow.appliedInput = val;
  var num = Number(val);
  var ok = false;
  if (Number.isFinite(num) && ap.answer != null && Number.isFinite(Number(ap.answer))) {
    var tol = Math.max(0.05, Math.abs(Number(ap.answer)) * (Number(ap.tolerance) || 0.03));
    ok = Math.abs(num - Number(ap.answer)) <= tol;
  }
  var isFirst = (Number(_tsFlow.appliedAttempts) || 0) === 0;
  _tsFlow.appliedAttempts = (Number(_tsFlow.appliedAttempts) || 0) + 1;
  _tsFlow.appliedChecked = true;
  _tsFlow.appliedCorrect = ok;
  _tsFlow.showAppliedSteps = true;
  if (typeof TeacherBrain !== 'undefined' && typeof TeacherBrain.recordConfidenceEvent === 'function') {
    var cal = TeacherBrain.recordConfidenceEvent(getData(), _tsSession, {
      kind: 'applied',
      confidence: _tsFlow.appliedConfidence || '',
      correct: ok,
      isFirstAttempt: isFirst,
      concept: (_tsSession.unit && _tsSession.unit.title) || 'applied',
      whyWrong: ok ? '' : (ap.explanation || 'خطأ في التطبيق العددي للوحدة.')
    });
    _tsFlow.appliedCalibration = cal ? { outcome: cal.outcome, note: cal.note } : null;
  }
  if (typeof TeacherClinic !== 'undefined' && TeacherClinic.syncOutcomeToEngines) {
    TeacherClinic.syncOutcomeToEngines(getData(), {
      kind: 'drill', subject: _tsSession.subject,
      unitId: _tsSession.unit && _tsSession.unit.id,
      unitTitle: _tsSession.unit && _tsSession.unit.title,
      concept: 'applied', refId: 'app_' + (_tsSession.unit && _tsSession.unit.id),
      correct: ok, ts: Date.now()
    });
  }
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2PickApplied(oi) {
  if (!_tsFlow || !_tsFlow.slides || !_tsSession) return;
  var ap = _tsFlow.slides.applied;
  var ok = Number(oi) === Number(ap.correctIndex || 0);
  var isFirst = (Number(_tsFlow.appliedAttempts) || 0) === 0;
  _tsFlow.appliedAttempts = (Number(_tsFlow.appliedAttempts) || 0) + 1;
  _tsFlow.appliedPick = oi;
  _tsFlow.appliedChecked = true;
  _tsFlow.appliedCorrect = ok;
  _tsFlow.showAppliedSteps = true;
  if (typeof TeacherBrain !== 'undefined' && typeof TeacherBrain.recordConfidenceEvent === 'function') {
    var cal = TeacherBrain.recordConfidenceEvent(getData(), _tsSession, {
      kind: 'applied',
      confidence: _tsFlow.appliedConfidence || '',
      correct: ok,
      isFirstAttempt: isFirst,
      concept: (_tsSession.unit && _tsSession.unit.title) || 'applied',
      whyWrong: ok ? '' : (ap.explanation || 'خطأ في تحليل الحالة التطبيقية.')
    });
    _tsFlow.appliedCalibration = cal ? { outcome: cal.outcome, note: cal.note } : null;
  }
  if (typeof TeacherClinic !== 'undefined' && TeacherClinic.syncOutcomeToEngines) {
    TeacherClinic.syncOutcomeToEngines(getData(), {
      kind: 'drill', subject: _tsSession.subject,
      unitId: _tsSession.unit && _tsSession.unit.id,
      unitTitle: _tsSession.unit && _tsSession.unit.title,
      concept: 'applied', refId: 'app_' + (_tsSession.unit && _tsSession.unit.id),
      correct: ok, ts: Date.now()
    });
  }
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2RevealAppliedSteps() {
  if (!_tsFlow) return;
  _tsFlow.showAppliedSteps = true;
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsV2OpenMargin() {
  if (!_tsFlow) return;
  _tsFlow.marginOpen = true;
  renderTeacherStage();
}

function tsV2CloseMargin() {
  if (!_tsFlow) return;
  _tsFlow.marginOpen = false;
  renderTeacherStage();
}

function tsV2MarginClarify(label) {
  var inp = document.getElementById('ts-margin-in');
  if (inp) inp.value = label;
  tsV2AskMargin(label);
}

async function tsV2AskMargin(forcedText) {
  if (!_tsSession || !_tsFlow) return;
  var inp = document.getElementById('ts-margin-in');
  var q = String(forcedText != null ? forcedText : (inp ? inp.value : '')).trim();
  if (!q) return;
  if (_tsFlow.marginNote && _tsFlow.marginNote.pending) return;
  if (inp && forcedText == null) inp.value = '';
  var pageNo = Math.max(0, Math.min(4, Number(_tsFlow.slideIdx) || 0)) + 1;
  _tsFlow.marginOpen = true;
  _tsFlow.marginNote = { q: q, pending: true, answer: '', formula: '', tip: '', error: '', model: '', pageNumber: pageNo, createdAt: Date.now() };
  renderTeacherStage();

  var curId = _tsSession.id;
  var curSlide = _tsGetCurrentSlideObj();
  var unansweredChallenge = false;
  if (pageNo === 3 && curSlide && curSlide.options) {
    var fOpt = (_tsFlow.flawPick != null) ? curSlide.options[_tsFlow.flawPick] : null;
    unansweredChallenge = !(fOpt && fOpt.isCorrect);
  } else if (pageNo === 4) {
    unansweredChallenge = !Boolean(_tsFlow.appliedChecked);
  } else if (pageNo === 5) {
    unansweredChallenge = !Boolean(_tsFlow.showMastered);
  }
  var res = (typeof TeacherBrain.askSlideTutor === 'function')
    ? await TeacherBrain.askSlideTutor(_tsSession.subject, _tsSession.unit, curSlide, q, { pageNumber: pageNo, unansweredChallenge: unansweredChallenge })
    : { ok: false, offlineOrError: true, message: 'خدمة هامش الأستاذ غير متاحة.' };
  if (!_tsSession || _tsSession.id !== curId || !_tsFlow) return;
  if (res && res.ok) {
    _tsFlow.marginNote = {
      q: q,
      pending: false,
      answer: res.answer,
      formula: res.formula || '',
      tip: res.tip || '',
      error: '',
      model: res.model || '',
      antiShortcutApplied: Boolean(res.antiShortcutApplied),
      pageNumber: Number(res.pageNumber) || pageNo,
      createdAt: Number(res.createdAt) || Date.now()
    };
    _tsSaveLessonNow();
  } else {
    _tsFlow.marginNote = {
      q: q,
      pending: false,
      answer: '',
      formula: '',
      tip: '',
      error: (res && res.message) || 'تعذّر تحرير الحاشية العلمية.',
      model: '',
      pageNumber: pageNo,
      createdAt: Date.now()
    };
  }
  renderTeacherStage();
}

function tsV2CloseDrawer() { tsV2CloseMargin(); }
function tsV2AskTutor(forcedText) { return tsV2AskMargin(forcedText); }


async function _tsFetchStage(stage, scrollAnchor, forceRefresh) {
  if (!_tsSession || !_tsFlow) return;
  if (!forceRefresh && (_tsFlow.states[stage] === 'ready' || _tsFlow.states[stage] === 'loading')) {
    renderTeacherStage(scrollAnchor || '');
    return;
  }
  var curId = _tsSession.id;
  _tsFlow.states[stage] = 'loading';
  _tsFlow.errors[stage] = '';
  renderTeacherStage(scrollAnchor || '');
  try {
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, stage);
    if (!_tsSession || _tsSession.id !== curId || !_tsFlow) return;
    if (res && res.source === 'gemini') {
      if (stage === 'ambush') _tsSession.ambushData = res;
      else if (stage === 'teach') {
        _tsSession.teachData = res;
        _tsFlow.teachVisible = Math.max(1, _tsFlow.teachVisible || 1);
      } else if (stage === 'practice' && Array.isArray(res.cards)) {
        _tsSession.practiceDeck = res.cards.map(function (c) {
          return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, resolvedByRescue: false });
        });
        _tsFlow.practiceRevealed = 1;
      } else if (stage === 'defend') _tsSession.defendData = res;
      _tsFlow.states[stage] = 'ready';
      _tsSaveLessonNow();
    } else if (res && res.offline) {
      _tsFlow.states[stage] = 'offline';
      _tsSaveLessonNow();
    } else {
      _tsFlow.states[stage] = 'error';
      _tsFlow.errors[stage] = (res && res.fallbackReason) || 'تعذّر الاتصال بالمعلّم الذكي.';
    }
  } catch (e) {
    if (_tsFlow) {
      _tsFlow.states[stage] = 'error';
      _tsFlow.errors[stage] = (e && e.message) || 'خطأ غير متوقع أثناء الاتصال.';
    }
  }
  if (_tsSession && _tsSession.id === curId) renderTeacherStage();
}

function tsEnterSubject(encSubj, encUnitId) {
  var subj = decodeURIComponent(encSubj || '');
  var unitId = encUnitId ? decodeURIComponent(encUnitId) : '';
  var res = TeacherBrain.startSession(getData(), subj, unitId ? { unitId: unitId } : {});
  if (!res.ok) {
    if (typeof toast === 'function') toast(res.reason || 'أضف أول محاضرة لهذه المادة أولاً.');
    tsAddLectureFor(encSubj);
    return;
  }
  _tsSession = res.session;
  if (typeof pushHistoryGuard === 'function') pushHistoryGuard();

  var saved = _tsLoadSavedLesson(_tsSession.subjectKey, _tsSession.unit.id);
  if (saved && saved.flow && saved.flow.v2 && saved.slideDeck) {
    _tsFlow = Object.assign({
      v2: true,
      loading: false,
      loadError: '',
      slides: saved.slideDeck,
      slideMeta: saved.slideMeta || null,
      slideIdx: 0,
      maxSlide: 0,
      hookPick: null,
      coreRevealed: 1,
      flawPick: null,
      appliedPick: null,
      appliedInput: '',
      appliedChecked: false,
      appliedCorrect: false,
      showAppliedSteps: false,
      marginOpen: false,
      marginNote: null,
      showMastered: false,
      defenseText: '',
      evalBusy: false,
      states: {},
      errors: {},
      rescues: {},
      qaThread: []
    }, saved.flow);
    _tsFlow.loading = false;
    _tsFlow.loadError = '';
    _tsFlow.evalBusy = false;
    _tsFlow.marginOpen = false;
    if (saved.defenseResult) _tsSession.defenseResult = saved.defenseResult;
    if (saved.slideDeck.defensePrompt) _tsSession.defendData = saved.slideDeck.defensePrompt;
    renderTeacherStage('top');
    return;
  }

  _tsFlow = {
    v2: true,
    loading: false,
    loadError: '',
    slides: null,
    slideMeta: null,
    slideIdx: 0,
    maxSlide: 0,
    hookPick: null,
    coreRevealed: 1,
    flawPick: null,
    appliedPick: null,
    appliedInput: '',
    appliedChecked: false,
    appliedCorrect: false,
    showAppliedSteps: false,
    marginOpen: false,
    marginNote: null,
    showAmbush: false,
    ambushChosen: null,
    ambushDone: true,
    showTeach: true,
    teachVisible: 1,
    showPractice: false,
    practiceRevealed: 1,
    showDefend: false,
    showMastered: false,
    defenseText: '',
    evalBusy: false,
    states: {},
    errors: {},
    rescues: {},
    qaThread: []
  };
  _tsFetchV2Deck();
}

function tsRetryPart(stage) {
  if (_tsFlow && _tsFlow.v2) { _tsFetchV2Deck(); return; }
  _tsFetchStage(stage, '', true);
}

function tsAddLectureFor(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  _tsSetImmersive(false);
  if (typeof lecForm === 'function') lecForm(null, subj);
  else if (typeof go === 'function') go('lec');
}

function tsExitStage() {
  _tsV2ReqGen++;
  if (_tsV2AbortCtl) {
    try { _tsV2AbortCtl.abort(); } catch (ae) {}
    _tsV2AbortCtl = null;
  }
  _tsSaveLessonNow();
  _tsSession = null;
  _tsFlow = null;
  _tsSetImmersive(false);
  renderTeacherStage();
}

function tsGoSettings() {
  tsExitStage();
  if (typeof go === 'function') go('set');
}

function tsPickAmbush(optIdx) {
  if (!_tsSession || !_tsFlow || _tsFlow.ambushDone) return;
  _tsFlow.ambushChosen = optIdx;
  var opts = (_tsSession.ambushData && Array.isArray(_tsSession.ambushData.options)) ? _tsSession.ambushData.options : [];
  var chosenTxt = opts[optIdx] || '';
  var r = TeacherBrain.submitAmbushAnswer(getData(), _tsSession, optIdx);
  if (r && r.passed) {
    _tsFlow.ambushDone = true;
    _tsSaveLessonNow();
    renderTeacherStage();
  } else {
    _tsSaveLessonNow();
    renderTeacherStage();
    tsAskRescue('ambush', false, chosenTxt);
  }
}

function tsOpenTeach() {
  if (!_tsSession || !_tsFlow) return;
  _tsSession.stage = 'teach';
  _tsFlow.showTeach = true;
  _tsSaveLessonNow();
  _tsFetchStage('teach', 'ts-sec-teach');
}

function tsNextTeachPart() {
  if (!_tsSession || !_tsFlow) return;
  var parts = _tsBuildLessonParts(_tsSession);
  var nextIdx = Math.min(parts.length, (_tsFlow.teachVisible || 1) + 1);
  _tsFlow.teachVisible = nextIdx;
  _tsSaveLessonNow();
  renderTeacherStage('ts-part-' + (nextIdx - 1));
}

function tsRevealAllTeach() {
  if (!_tsSession || !_tsFlow) return;
  var parts = _tsBuildLessonParts(_tsSession);
  _tsFlow.teachVisible = parts.length;
  _tsSaveLessonNow();
  renderTeacherStage();
}

function tsOpenPractice() {
  if (!_tsSession || !_tsFlow) return;
  TeacherBrain.advanceFromTeach(getData(), _tsSession);
  _tsFlow.showPractice = true;
  _tsSaveLessonNow();
  _tsFetchStage('practice', 'ts-sec-practice');
}

function tsPickExercise(cardIdx, optIdx) {
  if (!_tsSession || !_tsFlow) return;
  var deck = _tsSession.practiceDeck || [];
  var card = deck[cardIdx];
  if (!card || card.status === 'correct' || card.status === 'rescue_resolved') return;
  var chosenTxt = (Array.isArray(card.options) && card.options[optIdx]) || '';
  var r = TeacherBrain.answerPracticeCard(getData(), _tsSession, cardIdx, optIdx);
  _tsSaveLessonNow();
  if (r && r.correct) {
    renderTeacherStage();
  } else {
    renderTeacherStage();
    tsAskRescue('card_' + cardIdx, false, chosenTxt);
  }
}

function tsShowNextExercise() {
  if (!_tsSession || !_tsFlow) return;
  var deck = _tsSession.practiceDeck || [];
  var nextN = Math.min(deck.length, (_tsFlow.practiceRevealed || 1) + 1);
  _tsFlow.practiceRevealed = nextN;
  _tsSaveLessonNow();
  renderTeacherStage('ts-ex-' + (nextN - 1));
}

function tsOpenDefend() {
  if (!_tsSession || !_tsFlow) return;
  var r = TeacherBrain.advanceFromPractice(getData(), _tsSession);
  if (!r.ok) return;
  _tsFlow.showDefend = true;
  _tsSaveLessonNow();
  _tsFetchStage('defend', 'ts-sec-defend');
}

async function tsAskRescue(key, isRetry, chosenOpt) {
  if (!_tsSession || !_tsFlow) return;
  var curId = _tsSession.id;
  var prev = _tsFlow.rescues[key];
  if (prev && prev.loading) return;
  var nextLv = isRetry && prev ? (prev.level || 1) : Math.min(3, ((prev && prev.level) || 0) + 1);
  var prevHist = (prev && Array.isArray(prev.history)) ? prev.history.slice(-3) : [];
  if (!isRetry && prev && prev.data) {
    var digest = [prev.data.whyWrong, prev.data.analogy, prev.data.fullSolution].filter(Boolean).join(' | ').slice(0, 320);
    if (digest) prevHist.push({ level: prev.level || 1, summary: digest });
  }
  _tsFlow.rescues[key] = { loading: true, error: '', level: nextLv, data: prev && prev.data, history: prevHist };

  var issue = { level: nextLv, chosenOption: chosenOpt || '', previousRescues: prevHist };
  if (key === 'ambush' && _tsSession.ambushData) {
    var ad = _tsSession.ambushData;
    issue.concept = ad.concept || _tsSession.unit.title;
    issue.question = ad.question || '';
    issue.correctOption = (ad.options || [])[ad.correctIndex] || '';
    if (Array.isArray(ad.optionReasons) && _tsFlow.ambushChosen != null) {
      issue.chosenOptionWhy = String(ad.optionReasons[_tsFlow.ambushChosen] || '');
    }
  } else if (key.indexOf('card_') === 0) {
    var ci = Number(key.slice(5)) || 0;
    var c = (_tsSession.practiceDeck || [])[ci];
    if (c) {
      issue.concept = c.concept || _tsSession.unit.title;
      issue.question = c.question || '';
      issue.correctOption = (c.options || [])[c.correctIndex] || c.explanation || '';
      if (Array.isArray(c.optionReasons) && c.chosenIndex != null) {
        issue.chosenOptionWhy = String(c.optionReasons[c.chosenIndex] || '');
      }
      if (nextLv >= 3) {
        c.status = 'rescue_resolved';
        c.resolvedByRescue = true;
        TeacherBrain.recordWeakPoint(getData(), _tsSession.subject, { concept: issue.concept, question: issue.question, reason: 'احتاج إنقاذ المستوى 3' });
        _tsSaveLessonNow();
      }
    }
  } else {
    issue.concept = (_tsSession.teachData && _tsSession.teachData.title) || _tsSession.unit.title;
    issue.question = 'شرح الوحدة: ' + issue.concept;
  }

  if (key === 'ambush' && nextLv >= 3) {
    _tsFlow.ambushDone = true;
    _tsSession.ambushPassed = true;
    TeacherBrain.recordWeakPoint(getData(), _tsSession.subject, { concept: issue.concept, question: issue.question, reason: 'احتاج إنقاذ المستوى 3 في الكمين' });
    _tsSaveLessonNow();
  }

  renderTeacherStage();
  try {
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, 'rescue', issue);
    if (!_tsSession || _tsSession.id !== curId || !_tsFlow) return;
    if (res && (res.source === 'gemini' || res.offline)) {
      _tsFlow.rescues[key] = { loading: false, error: '', level: nextLv, data: res, history: prevHist };
      _tsSaveLessonNow();
    } else {
      _tsFlow.rescues[key] = { loading: false, error: (res && res.fallbackReason) || 'تعذّر جلب الشرح البديل.', level: nextLv, data: null, history: prevHist };
    }
  } catch (e) {
    if (_tsFlow) {
      _tsFlow.rescues[key] = { loading: false, error: (e && e.message) || 'خطأ غير متوقع.', level: nextLv, data: null, history: prevHist };
    }
  }
  if (_tsSession && _tsSession.id === curId) renderTeacherStage();
}

async function tsSubmitTextDefense() {
  if (!_tsSession || !_tsFlow || _tsFlow.evalBusy) return;
  var ta = document.getElementById('ts-defend-in');
  var txt = (ta ? ta.value : _tsFlow.defenseText || '').trim();
  _tsFlow.defenseText = txt;
  _tsFlow.evalBusy = true;
  renderTeacherStage();
  var ev = await TeacherBrain.evaluateTextDefense(getData(), _tsSession, txt);
  _tsFlow.evalBusy = false;
  TeacherBrain.submitDefense(getData(), _tsSession, ev);
  if (ev && ev.passed) _tsFlow.showMastered = true;
  _tsSaveLessonNow();
  renderTeacherStage(ev && ev.passed ? 'ts-sec-mastered' : '');
}

async function tsSendQuick() {
  var inp = document.getElementById('ts-quick-in');
  var txt = inp ? inp.value.trim() : '';
  if (!txt || !_tsSession || !_tsFlow) return;
  if (_tsFlow.qaThread.some(function (x) { return x && x.pending; })) return;
  if (inp) inp.value = '';
  var idx = _tsFlow.qaThread.length;
  _tsFlow.qaThread.push({ q: txt, pending: true, reply: null, error: '' });
  renderTeacherStage('ts-qa-' + idx);

  var curId = _tsSession.id;
  var qaHist = _tsFlow.qaThread.slice(0, idx).filter(function (x) { return x && x.reply && x.reply.directAnswer; }).slice(-6).map(function (x) {
    return { student: x.q || '', teacher: (x.reply.directAnswer || '') + (x.reply.analogy ? (' — ' + x.reply.analogy) : '') };
  });
  var activeRescues = Object.keys(_tsFlow.rescues || {}).map(function (k) {
    var rv = _tsFlow.rescues[k];
    return (rv && rv.data) ? { key: k, level: rv.level, whyWrong: rv.data.whyWrong || '', analogy: rv.data.analogy || '' } : null;
  }).filter(Boolean).slice(-3);
  var res = (typeof TeacherBrain.askTeacherLive === 'function')
    ? await TeacherBrain.askTeacherLive(getData(), _tsSession, { text: txt, history: qaHist, rescues: activeRescues })
    : { ok: false, reason: 'دالة الحوار غير متوفرة.' };

  if (!_tsSession || _tsSession.id !== curId || !_tsFlow) return;
  if (res && res.ok) {
    _tsFlow.qaThread[idx] = { q: txt, pending: false, reply: res, error: '' };
    _tsSaveLessonNow();
  } else {
    _tsFlow.qaThread[idx] = { q: txt, pending: false, reply: null, error: (res && res.reason) || 'تعذّر الاتصال بالمعلّم.' };
  }
  renderTeacherStage('ts-qa-' + idx);
}


function tsPickRescueCheck(key, optIdx) {
  if (!_tsSession || !_tsFlow || !_tsFlow.rescues || !_tsFlow.rescues[key]) return;
  if (_tsFlow.rescues[key].verifyChosen != null) return;
  _tsFlow.rescues[key].verifyChosen = optIdx;
  _tsSaveLessonNow();
  renderTeacherStage();
}


function tsOpenClinic(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  if (!subj || typeof TeacherClinic === 'undefined') return;
  var d = getData();
  var rd = TeacherClinic.computeReadiness(d, subj);
  var q = TeacherClinic.buildClinicQueue(d, subj, { minutes: 25 });
  var itemsHtml = q.items.length
    ? q.items.map(function (it, idx) {
        var uidArg = it.unitId ? (',\'' + _tsEsc(encodeURIComponent(it.unitId)) + '\'') : '';
        return '<div class="ts-fb-box warn" style="margin-bottom:8px">' +
          '<b>' + (idx + 1) + '. ' + _tsEsc(it.concept) + ' · ' + it.estMin + ' د</b>' +
          '<p>' + _tsEsc(it.reason) + '</p>' +
          '<div class="ts-row-acts" style="margin-top:6px"><button type="button" class="ts-btn-primary sm accent" onclick="tsCloseClinic();tsEnterSubject(\'' + _tsEsc(encodeURIComponent(subj)) + '\'' + uidArg + ')">ابدأ معالجة النقطة ←</button></div>' +
        '</div>';
      }).join('')
    : '<div class="ts-fb-box"><b>لا توجد ثغرات مفتوحة حالياً ✓</b><p>واصل دراسة الوحدة التالية لرفع تغطية المنهج.</p></div>';

  var facHtml = rd.factors.length
    ? '<ul class="ts-list" style="margin:6px 0 10px">' + rd.factors.map(function (f) { return '<li>' + _tsEsc(f.text) + '</li>'; }).join('') + '</ul>'
    : '';

  var ov = document.getElementById('ts-clinic-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ts-clinic-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;padding:14px';
    document.body.appendChild(ov);
  }
  ov.innerHTML =
    '<div style="background:var(--bg2,#16161a);border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:520px;width:100%;max-height:86vh;overflow-y:auto;padding:18px;color:var(--tx,#f3f4f6)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<b>معالجة الثغرات · خطة 25 دقيقة · ' + _tsEsc(subj) + '</b>' +
        '<div style="display:flex;gap:6px"><button type="button" class="ts-btn-primary sm accent" onclick="tsCloseClinic();tsOpenSolver(\'' + _tsEsc(encodeURIComponent(subj)) + '\')">مسألة توأم</button><button type="button" class="ts-btn-subtle sm" onclick="tsCloseClinic()">إغلاق</button></div>' +
      '</div>' +
      '<div class="ts-fb-box" style="margin-bottom:10px">' +
        '<b>جاهزية تقديرية: ' + rd.score + '% (ثقة ' + _tsEsc(rd.confidenceAr) + ')</b>' +
        '<p style="opacity:.8;font-size:12px">تغطية ' + rd.breakdown.coverage + '% · إتقان ' + rd.breakdown.mastery + '% · ثبات ' + rd.breakdown.retention + '%</p>' +
        facHtml +
      '</div>' +
      itemsHtml +
    '</div>';
  ov.style.display = 'flex';
}

function tsCloseClinic() {
  var ov = document.getElementById('ts-clinic-modal');
  if (ov) ov.style.display = 'none';
}


var _tsSolverState = null;

async function tsOpenSolver(encSubj, encUnitId) {
  var subj = decodeURIComponent(encSubj || '');
  var unitId = decodeURIComponent(encUnitId || '');
  if (!subj || typeof ProblemSolver === 'undefined') return;
  var d = getData();
  var units = (typeof TeacherBrain !== 'undefined' && TeacherBrain.sliceSubjectCurriculum) ? TeacherBrain.sliceSubjectCurriculum(d, subj) : [];
  var unit = units.find(function (u) { return u && u.id === unitId; }) || units[0] || { id: unitId, title: subj, text: '' };
  _tsSolverState = { subject: subj, unit: unit, loading: true, mode: 'quantitative', source: '', grounded: false, tpl: null, inst: null, stepIdx: 0, feedback: '' };
  _tsRenderSolverModal();

  try {
    var gen = (typeof ProblemSolver.generateTemplateForUnit === 'function')
      ? await ProblemSolver.generateTemplateForUnit(d, subj, unit)
      : { ok: true, source: 'local', mode: 'quantitative', tpl: ProblemSolver.buildLocalFallbackTemplate(subj, unit) };
    if (!_tsSolverState || _tsSolverState.subject !== subj) return;
    var tpl = gen.tpl;
    var seed = Date.now() % 100000;
    var inst = (gen.mode === 'reasoning' && typeof ProblemSolver.instantiateReasoning === 'function')
      ? ProblemSolver.instantiateReasoning(tpl, seed)
      : ProblemSolver.instantiate(tpl, seed);
    _tsSolverState.loading = false;
    _tsSolverState.mode = gen.mode || 'quantitative';
    _tsSolverState.source = gen.source || 'local';
    _tsSolverState.grounded = Boolean(gen.grounded || gen.verifiedMath);
    _tsSolverState.tpl = tpl;
    _tsSolverState.inst = inst;
    _tsSolverState.stepIdx = 0;
    _tsSolverState.feedback = (tpl && tpl.fallbackReason) ? tpl.fallbackReason : '';
  } catch (e) {
    if (!_tsSolverState) return;
    var fbTpl = ProblemSolver.buildLocalFallbackTemplate(subj, unit);
    _tsSolverState.loading = false;
    _tsSolverState.mode = 'quantitative';
    _tsSolverState.source = 'local';
    _tsSolverState.tpl = fbTpl;
    _tsSolverState.inst = ProblemSolver.instantiate(fbTpl, Date.now() % 100000);
    _tsSolverState.feedback = 'تم التبديل للقالب المحلي الاحتياطي.';
  }
  _tsRenderSolverModal();
}

function tsSolverSubmit() {
  if (!_tsSolverState || !_tsSolverState.inst) return;
  var st = _tsSolverState.inst.steps[_tsSolverState.stepIdx];
  if (!st) return;
  var val = '';
  if (st.expect && st.expect.type === 'choice') {
    var rad = document.querySelector('input[name="ts-sol-opt"]:checked');
    if (!rad) { _tsSolverState.feedback = 'اختر أحد الخيارات أولاً.'; _tsRenderSolverModal(); return; }
    val = Number(rad.value);
  } else {
    var inp = document.getElementById('ts-sol-num');
    val = inp ? inp.value : '';
  }
  var res = ProblemSolver.checkStep(_tsSolverState.inst, st.id, val);
  if (res.correct) {
    _tsSolverState.feedback = res.feedback || 'صحيح ✓';
    if (_tsSolverState.stepIdx < _tsSolverState.inst.steps.length - 1) {
      _tsSolverState.stepIdx++;
    } else if (typeof TeacherClinic !== 'undefined' && TeacherClinic.syncOutcomeToEngines) {
      TeacherClinic.syncOutcomeToEngines(getData(), {
        kind: 'drill',
        subject: _tsSolverState.subject,
        unitId: _tsSolverState.unit && _tsSolverState.unit.id,
        unitTitle: _tsSolverState.unit && _tsSolverState.unit.title,
        refId: 'twin_' + _tsSolverState.inst.seed,
        correct: true,
        score: 100
      });
    }
  } else {
    _tsSolverState.feedback = (res.feedback ? (res.feedback + ' — ') : '') + (res.hint || '') + (res.revealAnswer != null ? (' (الجواب الدقيق: ' + res.revealAnswer + ')') : '');
  }
  _tsRenderSolverModal();
}

function tsSolverNextTwin() {
  if (!_tsSolverState || typeof ProblemSolver === 'undefined') return;
  if (_tsSolverState.mode === 'reasoning') {
    tsOpenSolver(encodeURIComponent(_tsSolverState.subject), encodeURIComponent((_tsSolverState.unit && _tsSolverState.unit.id) || ''));
    return;
  }
  _tsSolverState.inst = ProblemSolver.nextTwin(_tsSolverState.tpl, _tsSolverState.inst.seed);
  _tsSolverState.stepIdx = 0;
  _tsSolverState.feedback = 'تم توليد مسألة توأم بأرقام جديدة — جرّب حلّها الآن.';
  _tsRenderSolverModal();
}

function tsCloseSolver() {
  var ov = document.getElementById('ts-solver-modal');
  if (ov) ov.style.display = 'none';
}

function _tsRenderSolverModal() {
  if (!_tsSolverState) return;
  var ov = document.getElementById('ts-solver-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ts-solver-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,0.8);display:flex;align-items:center;justify-content:center;padding:14px';
    document.body.appendChild(ov);
  }
  if (_tsSolverState.loading || !_tsSolverState.inst) {
    ov.innerHTML =
      '<div style="background:var(--bg2,#16161a);border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:520px;width:100%;padding:22px;color:var(--tx,#f3f4f6)">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
          '<b>مدرّب المسائل التوأم · ' + _tsEsc(_tsSolverState.subject) + '</b>' +
          '<button type="button" class="ts-btn-subtle sm" onclick="tsCloseSolver()">إغلاق</button>' +
        '</div>' +
        '<div class="ts-loader-inline"><span class="ts-spin"></span><span>المعلّم يبني مسألة من نص محاضرتك ويتحقّق منها حتمياً…</span></div>' +
      '</div>';
    ov.style.display = 'flex';
    return;
  }

  var inst = _tsSolverState.inst;
  var st = inst.steps[_tsSolverState.stepIdx];
  var allSolved = inst.steps.every(function (x) { return x.solved; });
  var srcBadge = _tsSolverState.source === 'gemini'
    ? ('<span class="ts-model-pill">' + (_tsSolverState.mode === 'reasoning' ? 'حالة استدلالية من المحاضرة' : 'مولّدة من المحاضرة · متحقَّق حسابياً ✓') + '</span>')
    : '<span class="ts-model-pill" style="opacity:.75">قالب محلي احتياطي</span>';

  var stepHtml = '';
  if (st && !allSolved) {
    var inputHtml = (st.expect && st.expect.type === 'choice' && Array.isArray(st.expect.options))
      ? '<div style="display:flex;flex-direction:column;gap:8px;margin:10px 0">' +
          st.expect.options.map(function (op, oi) {
            return '<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.04);cursor:pointer"><input type="radio" name="ts-sol-opt" value="' + oi + '"><span>' + _tsEsc(op) + '</span></label>';
          }).join('') +
        '</div>'
      : '<input id="ts-sol-num" type="text" inputmode="decimal" placeholder="أدخل الرقم هنا…" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.16);background:rgba(0,0,0,0.28);color:inherit;margin:10px 0">';
    stepHtml =
      '<div class="ts-fb-box" style="margin-top:10px">' +
        '<b>الخطوة ' + (_tsSolverState.stepIdx + 1) + ' من ' + inst.steps.length + '</b>' +
        '<p>' + _tsEsc(st.prompt) + '</p>' +
        inputHtml +
        '<button type="button" class="ts-btn-primary sm accent" onclick="tsSolverSubmit()">تحقّق من الخطوة</button>' +
      '</div>';
  } else if (allSolved) {
    var nextLbl = _tsSolverState.mode === 'reasoning' ? 'حالة تطبيقية جديدة من المحاضرة ↻' : 'مسألة توأم بأرقام جديدة ↻';
    stepHtml =
      '<div class="ts-fb-box" style="margin-top:10px">' +
        '<b>أحسنت — أتممت حلّ المسألة بدقة ✓</b>' +
        '<p>النتيجة: ' + _tsEsc(String(inst.expectedAnswer)) + ' ' + _tsEsc(inst.units) + '</p>' +
        '<div class="ts-row-acts" style="margin-top:8px"><button type="button" class="ts-btn-primary sm accent" onclick="tsSolverNextTwin()">' + nextLbl + '</button></div>' +
      '</div>';
  }

  ov.innerHTML =
    '<div style="background:var(--bg2,#16161a);border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:520px;width:100%;max-height:86vh;overflow-y:auto;padding:18px;color:var(--tx,#f3f4f6)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap">' +
        '<b>مدرّب المسائل التوأم · ' + _tsEsc(_tsSolverState.subject) + '</b>' +
        '<button type="button" class="ts-btn-subtle sm" onclick="tsCloseSolver()">إغلاق</button>' +
      '</div>' +
      '<div style="margin-bottom:8px">' + srcBadge + '</div>' +
      '<div class="ts-fb-box"><p>' + _tsEsc(inst.statement) + '</p></div>' +
      (_tsSolverState.feedback ? '<div class="ts-fb-box warn" style="margin-top:8px"><p>' + _tsEsc(_tsSolverState.feedback) + '</p></div>' : '') +
      stepHtml +
    '</div>';
  ov.style.display = 'flex';
}


function tsOpenWeeklyReport() {
  if (typeof TeacherClinic === 'undefined' || !TeacherClinic.buildWeeklyReport) return;
  var d = getData();
  var subjs = _tsAllSubjects();
  var wr = TeacherClinic.buildWeeklyReport(d, subjs);
  var rowsHtml = wr.subjects.length
    ? wr.subjects.map(function (s) {
        return '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06)"><span>' + _tsEsc(s.subject) + '</span><span>جاهزية ' + s.readiness + '% · ثغرات: ' + s.openWeak + '</span></div>';
      }).join('')
    : '<p style="opacity:.75">لا توجد بيانات كافية بعد خلال آخر 7 أيام.</p>';

  var ov = document.getElementById('ts-weekly-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ts-weekly-modal';
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.78);display:flex;align-items:center;justify-content:center;padding:14px';
    document.body.appendChild(ov);
  }
  ov.innerHTML =
    '<div style="background:var(--bg2,#16161a);border:1px solid rgba(255,255,255,0.12);border-radius:16px;max-width:500px;width:100%;max-height:85vh;overflow-y:auto;padding:18px;color:var(--tx,#f3f4f6)">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<b>التقرير الأسبوعي (آخر 7 أيام)</b>' +
        '<button type="button" class="ts-btn-subtle sm" onclick="tsCloseWeeklyReport()">إغلاق</button>' +
      '</div>' +
      '<div class="ts-fb-box" style="margin-bottom:10px">' +
        '<b>وحدات مختومة: ' + wr.unitsMastered + ' · ثغرات أُغلقت: ' + wr.weakPointsClosed + '</b>' +
        (wr.avgDefenseScore != null ? '<p>متوسط درجات الدفاع: ' + wr.avgDefenseScore + '%</p>' : '') +
      '</div>' +
      rowsHtml +
    '</div>';
  ov.style.display = 'flex';
}

function tsCloseWeeklyReport() {
  var ov = document.getElementById('ts-weekly-modal');
  if (ov) ov.style.display = 'none';
}

if (typeof window !== 'undefined') {
  window.renderTeacherStage = renderTeacherStage;
  window.tsEnterSubject = tsEnterSubject;
  window.tsAddLectureFor = tsAddLectureFor;
  window.tsExitStage = tsExitStage;
  window.tsOpenClinic = tsOpenClinic;
  window.tsCloseClinic = tsCloseClinic;
  window.tsOpenSolver = tsOpenSolver;
  window.tsCloseSolver = tsCloseSolver;
  window.tsOpenWeeklyReport = tsOpenWeeklyReport;
  window.tsCloseWeeklyReport = tsCloseWeeklyReport;
  window.tsSolverSubmit = tsSolverSubmit;
  window.tsSolverNextTwin = tsSolverNextTwin;
  window.tsIsInStage = function () { return Boolean(_tsSession && _tsFlow); };
  window.tsGoSettings = tsGoSettings;
  window.tsRetryPart = tsRetryPart;
  window.tsPickAmbush = tsPickAmbush;
  window.tsOpenTeach = tsOpenTeach;
  window.tsNextTeachPart = tsNextTeachPart;
  window.tsRevealAllTeach = tsRevealAllTeach;
  window.tsOpenPractice = tsOpenPractice;
  window.tsPickExercise = tsPickExercise;
  window.tsShowNextExercise = tsShowNextExercise;
  window.tsOpenDefend = tsOpenDefend;
  window.tsAskRescue = tsAskRescue;
  window.tsPickRescueCheck = tsPickRescueCheck;
  window.tsSubmitTextDefense = tsSubmitTextDefense;
  window.tsSendQuick = tsSendQuick;
  window.tsV2RetryDeck = tsV2RetryDeck;
  window.tsV2CancelLoad = tsV2CancelLoad;
  window.tsV2GoSlide = tsV2GoSlide;
  window.tsV2PickHook = tsV2PickHook;
  window.tsV2RevealCore = tsV2RevealCore;
  window.tsV2RevealAllCore = tsV2RevealAllCore;
  window.tsV2SetConfidence = tsV2SetConfidence;
  window.tsV2PickFlaw = tsV2PickFlaw;
  window.tsV2CheckApplied = tsV2CheckApplied;
  window.tsV2PickApplied = tsV2PickApplied;
  window.tsV2RevealAppliedSteps = tsV2RevealAppliedSteps;
  window.tsV2OpenMargin = tsV2OpenMargin;
  window.tsV2CloseMargin = tsV2CloseMargin;
  window.tsV2MarginClarify = tsV2MarginClarify;
  window.tsV2AskMargin = tsV2AskMargin;
  window.tsV2CloseDrawer = tsV2CloseDrawer;
  window.tsV2AskTutor = tsV2AskTutor;
  window.jmtReadTeacherVault = _tsReadVault;
  window.jmtWriteTeacherVault = _tsWriteVault;
  window.jmtMergeTeacherVault = _tsMergeVault;
}
