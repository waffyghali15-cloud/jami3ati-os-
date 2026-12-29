/* ============================================================================
   مسرح المعلّم الحي بنظام الورق الجامعي (TeacherStage) — v93
   - وضع الإحاطة والانطلاق: إشعار استكمال الجلسة + بطاقة قيادة المعلّم + خريطة
     المنهج الكاملة من البداية للنهاية (A→Z) + تنبيه محاضرات PDF غير المستخرجة
   - وضع مسرح الحصة الحي: ورق جامعي عاجي فاخر قابل للتبديل (ورقي / ليلي)
     مع معادلات KaTeX كاملة ($$ و$) ومخطط Mermaid عربي نظيف وتشبيه ونشاط
     تحقّق سريع تفاعلي ونص أصلي قابل للفتح ورزمة أوراق متقلّبة بالإصبع
   - عزل كامل لمستوى التوضيح البديل لكل ورقة سؤال + سؤال سريع مستقل (QA)
   - حفظ واستئناف كامل الجلسة الحية + عدم مسح إجابات الطالب عند عودة Gemini متأخراً
   - ممنوع أي نطق آلي تلقائي؛ الميكروفون يلتقط صوت الطالب لـ Gemini فقط
   ============================================================================ */
var _tsSession = null;
var _tsBusy = false;
var _tsNotice = '';
var _tsQuickReply = '';
var _tsQuickDraft = '';
var _tsDefenseText = '';
var _tsMicroOpen = false;
var _tsSourceOpen = false;
var _tsPaperMode = (function () {
  try { return localStorage.getItem('JMT_TS_PAPER') === 'night' ? 'night' : 'paper'; } catch (e) { return 'paper'; }
})();
var _tsRec = {
  active: false, mr: null, stream: null, chunks: [], mimeType: 'audio/webm',
  audioCtx: null, analyser: null, rafId: 0, timerId: 0, startedAt: 0
};
var _tsUnmountHook = null;

function _tsEsc(s) {
  if (typeof esc === 'function') return esc(s);
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function _tsArCount(n, one, two, few, many) {
  if (typeof arCount === 'function') return arCount(n, one, two, few, many);
  var k = Math.abs(Math.floor(Number(n) || 0));
  if (k === 0) return '0 ' + (few || many || one);
  if (k === 1) return one;
  if (k === 2) return two;
  var m = k % 100;
  return (m >= 3 && m <= 10) ? (k + ' ' + few) : (k + ' ' + (many || few || one));
}

function _tsIcon(name, sz, eager) {
  if (typeof renderOsIcon === 'function') return renderOsIcon(name, { size: sz || 36, eager: eager !== false });
  return '';
}

function _tsMicSvg(isStop) {
  if (isStop) return '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>';
  return '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>';
}

function _tsSendSvg() {
  return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>';
}

function _tsFormatTime(ms) {
  var sec = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}

function _tsStopAudioCleanup() {
  if (_tsRec.rafId) { try { cancelAnimationFrame(_tsRec.rafId); } catch (e) {} _tsRec.rafId = 0; }
  if (_tsRec.timerId) { clearInterval(_tsRec.timerId); _tsRec.timerId = 0; }
  if (_tsRec.mr && _tsRec.mr.state !== 'inactive') { try { _tsRec.mr.onstop = null; _tsRec.mr.stop(); } catch (e) {} }
  if (_tsRec.stream) { try { _tsRec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} _tsRec.stream = null; }
  if (_tsRec.audioCtx) { try { _tsRec.audioCtx.close(); } catch (e) {} _tsRec.audioCtx = null; }
  _tsRec.mr = null; _tsRec.analyser = null; _tsRec.active = false; _tsRec.chunks = [];
}

function _tsEnsureUnmount() {
  if (_tsUnmountHook || typeof registerUnmountHook !== 'function') return;
  _tsUnmountHook = registerUnmountHook(function () {
    _tsStopAudioCleanup();
    var root = document.getElementById('view');
    if (root) root.classList.remove('ts-in-stage');
  });
}

function _tsRichRender(el) {
  if (!el) return;
  if (typeof RichRender !== 'undefined' && RichRender.renderAll) {
    try { RichRender.renderAll(el); } catch (e) {}
  } else if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    try { MathRender.renderIn(el); } catch (e) {}
  }
}

function _tsPersist() {
  if (_tsSession && typeof TeacherBrain !== 'undefined' && TeacherBrain.saveSessionSnapshot) {
    _tsSession.defenseText = _tsDefenseText;
    TeacherBrain.saveSessionSnapshot(getData(), _tsSession);
  }
  if (typeof persistData === 'function') {
    try { persistData(); } catch (e) {}
  }
}

function _tsResetTransient() {
  _tsQuickReply = '';
  _tsNotice = '';
  _tsMicroOpen = false;
  _tsSourceOpen = false;
}

function _tsScrollTop() {
  var v = (typeof $ === 'function') ? $('view') : document.getElementById('view');
  if (v) v.scrollTop = 0;
  try { window.scrollTo(0, 0); } catch (e) {}
}

function _tsAllSubjects() {
  if (typeof jmtAllSubjects === 'function') return jmtAllSubjects();
  if (typeof knownSubjects === 'function') return knownSubjects();
  var d = (typeof getData === 'function') ? getData() : { lectures: [] };
  var out = [], seen = {};
  (d.lectures || []).forEach(function (l) {
    var s = String((l && l.subject) || '').trim();
    var k = typeof TeacherBrain !== 'undefined' ? TeacherBrain.normalizeSubject(s) : s;
    if (s && !seen[k]) { seen[k] = 1; out.push(s); }
  });
  return out;
}

function _tsPaperSheetCls(extra) {
  return 'jmt-paper-sheet ts-paper' + (_tsPaperMode === 'night' ? ' jmt-paper-night' : '') + (extra ? (' ' + extra) : '');
}

function tsTogglePaperMode() {
  _tsPaperMode = _tsPaperMode === 'night' ? 'paper' : 'night';
  try { localStorage.setItem('JMT_TS_PAPER', _tsPaperMode); } catch (e) {}
  renderTeacherStage();
}

function _tsSyncTopbar() {
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب', localOnly: true };
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'يزامن…' : (STATE.syncState === 'offline' ? 'غير متصل' : (STATE.syncState === 'synced' ? 'متزامن' : 'سحابي')));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? 'warn' : 'ok';
  if (typeof setTopbar !== 'function') return;
  if (_tsSession) {
    setTopbar(
      _tsSession.subject,
      (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('tsExitStage()', 'المعلّم') : '<button type="button" class="jmt-back-btn" onclick="tsExitStage()">رجوع</button>'),
      '<button type="button" class="ts-mode-chip" onclick="tsTogglePaperMode()" aria-label="تبديل نمط الورق">' + (_tsPaperMode === 'night' ? 'ورقي' : 'ليلي') + '</button>'
    );
  } else {
    setTopbar(
      'جامعتي OS',
      '<span class="chip ' + syncCls + '"><i class="sdot"></i>' + syncTxt + '</span>',
      '<button type="button" class="ui-icon-btn" aria-label="البحث الشامل" onclick="if(typeof openGlobalSearch===\'function\')openGlobalSearch()">' +
        (typeof uiIcon === 'function' ? uiIcon('search', 17) : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>') +
      '</button>'
    );
  }
}

/* ---------- وضع 1: الإحاطة، استكمال الجلسة، وخريطة المنهج ---------- */
function _tsStageLabel(st) {
  return st === 'ambush' ? 'كمين الاسترجاع' : (st === 'teach' ? 'الشرح' : (st === 'practice' ? 'التمارين' : (st === 'defend' ? 'بوابة الدفاع' : 'مُتقنة')));
}

function _tsRenderBriefing(d) {
  var subjs = _tsAllSubjects();
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب' };
  var firstName = String(u.name || 'طالب').split(' ')[0];
  var br = TeacherBrain.getBriefing(d, subjs);
  var statText = br.todayCompletedCount > 0
    ? ('أنجزت ' + _tsArCount(br.todayCompletedCount, 'وحدة', 'وحدتين', 'وحدات', 'وحدة'))
    : 'بداية اليوم';

  var resumeHtml = '';
  if (br.activeSession && br.activeSession.subject && br.activeSession.stage !== 'mastered') {
    var as = br.activeSession;
    var pHint = as.stage === 'practice' && Array.isArray(as.practiceDeck)
      ? (' · ورقة ' + ((Number(as.practiceIndex) || 0) + 1) + '/' + as.practiceDeck.length)
      : '';
    resumeHtml =
      '<div class="ts-resume-bar">' +
        '<div class="ts-res-txt"><small>جلسة محفوظة جاهزة للاستكمال</small><b>' + _tsEsc(as.subject) + ' · ' + _tsEsc(_tsStageLabel(as.stage)) + pHint + '</b></div>' +
        '<button type="button" class="ts-cta-btn sm" onclick="tsResumeActiveSession()">استكمل الآن ←</button>' +
      '</div>';
  }

  var cmdHtml =
    '<section class="ts-brief-card" aria-label="إحاطة المعلّم">' +
      '<img class="ts-brief-art" src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<div class="ts-brief-scrim">' +
        '<div class="ts-brief-top">' +
          '<span class="ts-brief-ava" aria-hidden="true">' + _tsIcon('avatar-student', 48, true) + '</span>' +
          '<div class="ts-brief-meta">' +
            '<span class="ts-kicker">' + _tsIcon('brand-logo', 16, true) + '<span>إحاطة المعلّم</span></span>' +
            '<h2>مرحباً يا ' + _tsEsc(firstName) + '</h2>' +
          '</div>' +
          '<span class="ts-day-pill">' + _tsEsc(statText) + '</span>' +
        '</div>' +
        '<p class="ts-brief-msg">' + _tsEsc(br.summary) + '</p>' +
      '</div>' +
    '</section>';

  var cardsHtml = '';
  if (!br.overviews.length) {
    cardsHtml =
      '<div class="ts-empty-card">' +
        '<span class="ts-empty-ic">' + _tsIcon('nav-subjects', 48, true) + '</span>' +
        '<h3>ابدأ ببناء أول مادة</h3>' +
        '<p>أضف أول مادة ومحاضرة من مساحة «موادي»، وسيقسّمها المعلّم تلقائياً إلى خريطة وحدات وحصص تفاعلية متكاملة.</p>' +
        '<button type="button" class="ts-cta-btn" onclick="go(\'lec\')">إضافة مادة ومحاضرة</button>' +
      '</div>';
  } else {
    cardsHtml = '<div class="ts-sec-hd"><b>موادك الدراسية</b><span>' + _tsArCount(br.overviews.length, 'مادة واحدة', 'مادتان', 'مواد', 'مادة') + '</span></div>' +
      '<div class="ts-subj-list">' +
      br.overviews.map(function (ov) {
        var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(ov.subject) : 'subj-general';
        var enc = (typeof ea === 'function') ? ea(ov.subject) : encodeURIComponent(ov.subject);
        var weakBadge = ov.pendingWeakCount > 0
          ? '<span class="ts-badge warn">' + _tsArCount(ov.pendingWeakCount, 'نقطة مراجعة', 'نقطتا مراجعة', 'نقاط مراجعة', 'نقطة مراجعة') + '</span>'
          : (ov.lowestRetention ? '<span class="ts-badge warn">استرجاع ' + ov.lowestRetention.rPct + '%</span>'
          : (ov.completedCount > 0 ? '<span class="ts-badge ok">' + ov.completedCount + '/' + Math.max(1, ov.totalUnits) + ' مُتقنة</span>'
          : '<span class="ts-badge">بداية جديدة</span>'));
        var metaLine = ov.hasContent
          ? (_tsArCount(ov.totalUnits, 'وحدة', 'وحدتان', 'وحدات', 'وحدة') + (ov.avgRetentionPct != null ? (' · ذاكرة ' + ov.avgRetentionPct + '%') : '') + (ov.hasProfessorDna ? ' · أنماط الدورات مفعّلة' : ''))
          : 'بلا محاضرات نصية بعد';
        var unextHtml = ov.unextractedCount > 0
          ? '<div class="ts-warn-strip">يوجد ' + _tsArCount(ov.unextractedCount, 'ملف PDF بلا نص مستخرج', 'ملفا PDF بلا نص', 'ملفات PDF بلا نص', 'ملف PDF بلا نص') + ' — افتحه من «موادي» لاستخراج النص.</div>'
          : '';
        var stopLine = ov.lastStoppedUnitTitle ? _tsEsc(ov.lastStoppedUnitTitle) : 'لم تبدأ بعد';
        var todayLine = ov.todayUnit ? _tsEsc(ov.todayUnit.title) : 'أضف أول محاضرة';
        var tmrLine = ov.tomorrowUnit ? _tsEsc(ov.tomorrowUnit.title) : (ov.hasContent ? 'مراجعة ختامية' : '—');
        var pct = ov.totalUnits ? Math.round((ov.completedCount / ov.totalUnits) * 100) : 0;
        var acts = ov.hasContent
          ? '<div class="ts-sc-acts">' +
              '<button type="button" class="ts-cta-btn" onclick="tsEnterSubject(\'' + enc + '\')">ادخل الحصة مع المعلّم</button>' +
              '<button type="button" class="ts-map-btn" onclick="tsOpenCurriculumMap(\'' + enc + '\')" aria-label="خريطة المنهج">خريطة المنهج</button>' +
            '</div>'
          : '<button type="button" class="ts-sec-btn" onclick="tsAddLectureFor(\'' + enc + '\')">+ أضف أول محاضرة للمادة</button>';

        return '<article class="ts-subj-card">' +
          '<div class="ts-sc-head">' +
            '<span class="ts-sc-ico">' + _tsIcon(icoKey, 44, true) + '</span>' +
            '<div class="ts-sc-ttl"><b>' + _tsEsc(ov.subject) + '</b><small>' + _tsEsc(metaLine) + '</small></div>' +
            weakBadge +
          '</div>' +
          '<div class="ts-sc-track"><i style="width:' + pct + '%"></i></div>' +
          '<div class="ts-sc-plan">' +
            '<div><small>أين توقّفنا</small><b>' + stopLine + '</b></div>' +
            '<div><small>وحدة اليوم</small><b>' + todayLine + '</b></div>' +
            '<div><small>خطة الغد</small><b>' + tmrLine + '</b></div>' +
          '</div>' +
          unextHtml +
          acts +
        '</article>';
      }).join('') +
      '</div>';
  }

  return '<div class="ts-shell ts-brief-mode">' + resumeHtml + cmdHtml + cardsHtml + '</div>';
}

function tsOpenCurriculumMap(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  var map = TeacherBrain.getCurriculumMap(getData(), subj);
  var enc = (typeof ea === 'function') ? ea(subj) : encodeURIComponent(subj);
  var body =
    '<div class="ts-map-summary">' +
      '<div><b dir="ltr">' + map.completedCount + ' / ' + map.totalUnits + '</b><small>وحدة مُتقنة</small></div>' +
      '<div><b dir="ltr">' + (map.avgRetentionPct != null ? (map.avgRetentionPct + '%') : '—') + '</b><small>معدّل التذكّر FSRS-5</small></div>' +
    '</div>' +
    '<div class="ts-map-list">' +
      map.items.map(function (it) {
        var encUid = (typeof ea === 'function') ? ea(it.id) : encodeURIComponent(it.id);
        var stTxt = it.status === 'mastered' ? 'مُتقنة' : (it.status === 'risk' ? 'تحتاج مراجعة' : (it.status === 'current' ? 'وحدة اليوم' : 'قادمة'));
        return '<button type="button" class="ts-map-row st-' + it.status + '" onclick="forceCloseOv();tsEnterSubject(\'' + enc + '\',\'' + encUid + '\')">' +
          '<span class="ts-mr-idx">' + (it.globalIndex + 1) + '</span>' +
          '<span class="ts-mr-txt"><b>' + _tsEsc(it.title) + '</b><small>محاضرة ' + it.lectureNumber + ': ' + _tsEsc(it.lectureTitle) + (it.retrievabilityPct != null ? (' · تذكّر ' + it.retrievabilityPct + '%') : '') + '</small></span>' +
          '<span class="ts-mr-st">' + stTxt + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  var paper = '<article class="' + _tsPaperSheetCls('ts-map-paper') + '"><div class="jmt-paper-head"><div><small>خريطة المنهج الكاملة</small><b>' + _tsEsc(subj) + '</b></div><span>من الوحدة 1 إلى ' + map.totalUnits + '</span></div>' + body + '</article>';
  openOv('<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>خريطة ' + _tsEsc(subj) + '</b></div><div class="ov-body">' + paper + '</div>');
}

/* ---------- وضع 2: مسرح الحصة الحي بنظام الورق الجامعي ---------- */
function _tsStageRail(curStage) {
  var steps = [['ambush', 'كمين'], ['teach', 'شرح'], ['practice', 'تمارين'], ['defend', 'دفاع'], ['mastered', 'ختم']];
  var curIdx = steps.findIndex(function (s) { return s[0] === curStage; });
  if (curIdx < 0) curIdx = 0;
  return '<div class="ts-rail" role="list" aria-label="مراحل الحصة">' +
    steps.map(function (s, i) {
      var cls = i < curIdx ? 'done' : (i === curIdx ? 'cur' : '');
      return '<div class="ts-rail-step ' + cls + '" role="listitem"><i class="ts-r-dot">' + (i < curIdx ? '✓' : (i + 1)) + '</i><span>' + s[1] + '</span></div>';
    }).join('') +
  '</div>';
}

function _tsFormatRichText(raw) {
  var s = String(raw == null ? '' : raw);
  if (typeof MathRender !== 'undefined' && MathRender.wrapMathHtml) {
    return MathRender.wrapMathHtml(s, _tsEsc, { formatText: function (t) { return t.replace(/\n/g, '<br>'); } });
  }
  return _tsEsc(s).replace(/\n/g, '<br>');
}

function _tsRenderRescuePanel(s) {
  if (!s.rescueActive || !s.rescueData) return '';
  var r = s.rescueData;
  var lv = Number(r.level || s.rescueLevel || 1);
  var body = '';
  if (lv === 1) {
    body = (r.whyWrong ? '<p class="ts-rs-why"><b>سبب الخطأ:</b> ' + _tsFormatRichText(r.whyWrong) + '</p>' : '') +
      (r.analogy ? '<p class="ts-rs-ana"><b>تشبيه واقعي:</b> ' + _tsFormatRichText(r.analogy) + '</p>' : '') +
      '<p class="ts-rs-prompt">' + _tsEsc(r.prompt || 'أعد المحاولة الآن بناءً على هذا التشبيه.') + '</p>';
  } else if (lv === 2) {
    var stList = Array.isArray(r.steps) ? r.steps : [];
    body = '<ol class="ts-rs-steps">' + stList.map(function (st) { return '<li>' + _tsFormatRichText(st) + '</li>'; }).join('') + '</ol>' +
      '<p class="ts-rs-prompt">' + _tsEsc(r.prompt || 'استنتج الإجابة من الخطوتين ثم أعد الاختيار.') + '</p>';
  } else {
    body = '<div class="ts-rs-sol"><b>الحل التشريحي الكامل:</b><p>' + _tsFormatRichText(r.fullSolution || '') + '</p></div>' +
      '<div class="ts-rs-flag">' + _tsEsc(r.takeaway || 'تم تسجيل المفهوم في نقاط المراجعة ليظهر في كمين الغد.') + '</div>';
  }
  return '<aside class="ts-rescue-card lv-' + lv + '" role="region" aria-label="التوضيح البديل">' +
    '<div class="ts-rs-hd"><span class="ts-rs-badge">المستوى ' + lv + ' من 3</span><b>' + _tsEsc(r.title || 'توضيح بديل') + '</b></div>' +
    body +
    '<div class="ts-rs-acts">' +
      (lv < 3 ? '<button type="button" class="ts-sec-btn sm" onclick="tsTriggerDontUnderstand()">ما زلت لم أفهم — المستوى التالي</button>' : '') +
      '<button type="button" class="ts-cta-btn sm" onclick="tsDismissRescue()">' + (lv >= 3 ? 'متابعة بعد التوضيح' : 'أعد المحاولة الآن') + '</button>' +
    '</div>' +
  '</aside>';
}

function _tsRenderAmbush(s) {
  var a = s.ambushData || {};
  var opts = Array.isArray(a.options) ? a.options : [];
  var rBadge = a.retrievabilityPct != null ? (' · استرجاع ' + a.retrievabilityPct + '%') : '';
  return '<article class="' + _tsPaperSheetCls('ts-sheet-pad') + '">' +
    '<div class="jmt-paper-head"><div><small>البوابة 1 · كمين الاسترجاع' + rBadge + '</small><b>' + _tsEsc(a.targetUnitTitle || s.subject) + '</b></div><span class="ts-paper-pill">فحص سريع</span></div>' +
    '<h3 class="ts-paper-q">' + _tsFormatRichText(a.question || 'استرجع الفكرة السابقة قبل البدء.') + '</h3>' +
    '<p class="ts-paper-hint">اجتز هذا الفحص السريع لفتح ورقة شرح وحدة اليوم.</p>' +
    '<div class="ts-dc-opts">' +
      opts.map(function (op, i) {
        return '<button type="button" class="jmt-paper-opt ts-paper-opt" onclick="tsSubmitAmbush(' + i + ')">' +
          '<span class="ts-p-k">' + String.fromCharCode(65 + i) + '</span>' +
          '<span>' + _tsFormatRichText(op) + '</span>' +
        '</button>';
      }).join('') +
    '</div>' +
    '<div class="ts-paper-foot"><button type="button" class="ts-dc-help" onclick="tsTriggerDontUnderstand()">لم أفهم — أعد بأسلوب آخر</button></div>' +
  '</article>' + _tsRenderRescuePanel(s);
}

function _tsRenderTeach(s) {
  var t = s.teachData || {};
  var bullets = Array.isArray(t.bullets) ? t.bullets : [];
  var formulas = Array.isArray(t.formulas) ? t.formulas : [];
  var mermaidCode = String(t.mermaid || '').trim();
  var mc = t.microCheck && t.microCheck.question ? t.microCheck : null;
  var sourceTxt = String((s.unit && s.unit.text) || '').trim();

  return '<article class="' + _tsPaperSheetCls('ts-sheet-pad ts-teach-sheet') + '">' +
    '<div class="jmt-paper-head"><div><small>البوابة 2 · ورقة الشرح · محاضرة ' + (s.unit.lectureNumber || 1) + '</small><b>' + _tsEsc(t.title || s.unit.title) + '</b></div><span class="ts-paper-pill" dir="ltr">' + (s.unit.globalIndex + 1) + ' / ' + s.totalUnits + '</span></div>' +
    (t.summary ? '<div class="ts-paper-lead">' + _tsFormatRichText(t.summary) + '</div>' : '') +
    (bullets.length ? '<ol class="ts-paper-bullets">' + bullets.map(function (b) { return '<li>' + _tsFormatRichText(b) + '</li>'; }).join('') + '</ol>' : '') +
    (formulas.length
      ? '<div class="ts-formulas">' + formulas.map(function (f) {
          var wrapped = /\$\$|\$|\\\(|\\\[/.test(f) ? f : ('$$' + f + '$$');
          return '<div class="ts-formula-box" dir="ltr">' + _tsFormatRichText(wrapped) + '</div>';
        }).join('') + '</div>'
      : '') +
    (mermaidCode
      ? '<div class="ts-diagram-box"><small>المخطط المفاهيمي</small><div class="jmt-mermaid" dir="ltr">' + _tsEsc(mermaidCode) + '</div></div>'
      : '') +
    (t.analogy ? '<div class="ts-paper-analogy"><b>تشبيه يثبّت الفكرة:</b> ' + _tsFormatRichText(t.analogy) + '</div>' : '') +
    (t.examTrap ? '<div class="ts-trap-box"><b>⚠ تنبيه امتحاني:</b> ' + _tsFormatRichText(t.examTrap) + '</div>' : '') +
    (t.dnaNote ? '<div class="ts-dna-note"><b>من تحليل الدورات السابقة:</b> ' + _tsEsc(t.dnaNote) + '</div>' : '') +
    (mc ? '<div class="ts-micro-box"><button type="button" class="ts-micro-btn" onclick="_tsMicroOpen=!_tsMicroOpen;renderTeacherStage()"><b>نشاط تحقّق سريع:</b> ' + _tsEsc(mc.question) + '<span>' + (_tsMicroOpen ? 'إخفاء الإجابة' : 'اكشف الجواب') + '</span></button>' + (_tsMicroOpen ? '<p class="ts-micro-ans">' + _tsFormatRichText(mc.answer) + '</p>' : '') + '</div>' : '') +
    (sourceTxt ? '<div class="ts-src-wrap"><button type="button" class="ts-src-toggle" onclick="_tsSourceOpen=!_tsSourceOpen;renderTeacherStage()">' + (_tsSourceOpen ? 'إخفاء النص الأصلي للوحدة ▲' : 'عرض النص الأصلي للوحدة ▼') + '</button>' + (_tsSourceOpen ? '<div class="ts-src-body">' + _tsFormatRichText(sourceTxt) + '</div>' : '') + '</div>' : '') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="jmt-paper-btn-sec" onclick="tsTriggerDontUnderstand()">لم أفهم — أعد بأسلوب آخر</button>' +
      '<button type="button" class="jmt-paper-btn-primary" onclick="tsStartPractice()">ابدأ التمارين الورقية ←</button>' +
    '</div>' +
  '</article>' + _tsRenderRescuePanel(s);
}

function _tsRenderPracticeDeck(s) {
  var deck = s.practiceDeck || [];
  var idx = Math.max(0, Math.min(deck.length - 1, Number(s.practiceIndex) || 0));
  s.practiceIndex = idx;
  var clearedCount = deck.filter(function (c) { return c.status === 'correct' || c.status === 'rescue_resolved'; }).length;
  var allDone = TeacherBrain.isPracticeCleared(s);

  var layers = deck.map(function (card, i) {
    var rel = i - idx;
    if (rel < -1 || rel > 2) return '';
    var isTop = rel === 0;
    var statusCls = card.status === 'correct' ? 'is-ok' : (card.status === 'wrong' ? 'is-err' : (card.status === 'rescue_resolved' ? 'is-rs' : ''));
    var depthStyle = rel === 1 ? 'transform:translate3d(0,10px,-10px) scale(0.96);opacity:0.72;z-index:2;pointer-events:none;'
      : (rel === 2 ? 'transform:translate3d(0,20px,-20px) scale(0.92);opacity:0.45;z-index:1;pointer-events:none;'
      : (rel === -1 ? 'transform:translate3d(-110%,0,0) rotate(-8deg);opacity:0;z-index:1;pointer-events:none;'
      : 'transform:translate3d(0,0,0) rotate(0deg);opacity:1;z-index:4;'));
    var opts = Array.isArray(card.options) ? card.options : [];
    var statusLbl = card.status === 'correct' ? 'إجابة صحيحة ✓' : (card.status === 'rescue_resolved' ? 'مسجّلة لمراجعة الغد' : (card.status === 'wrong' ? ('حاول مجدداً · م' + (card.rescueLevel || 1)) : card.level));
    return '<article class="' + _tsPaperSheetCls('ts-deck-card ' + statusCls + (isTop ? ' is-top' : '')) + '" data-card-idx="' + i + '" style="' + depthStyle + '">' +
      '<div class="ts-dc-head"><span class="ts-dc-lv">' + _tsEsc(statusLbl) + '</span><span class="ts-dc-num" dir="ltr">' + (i + 1) + ' / ' + deck.length + '</span></div>' +
      '<div class="ts-dc-q">' + _tsFormatRichText(card.question) + '</div>' +
      '<div class="ts-dc-opts">' +
        opts.map(function (op, oi) {
          var chosen = card.chosenIndex === oi;
          var oc = chosen ? (oi === card.correctIndex ? 'ok' : 'bad') : '';
          return '<button type="button" class="jmt-paper-opt ts-paper-opt ' + oc + '" onclick="tsAnswerPractice(' + i + ',' + oi + ')">' +
            '<span class="ts-p-k">' + String.fromCharCode(65 + oi) + '</span>' +
            '<span>' + _tsFormatRichText(op) + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
      (card.status === 'correct' ? '<div class="ts-dc-fb ok">' + _tsFormatRichText(card.explanation || 'إجابة دقيقة.') + '</div>' : '') +
      '<div class="ts-dc-foot"><small>اسحب الورقة يميناً أو يساراً للتنقل</small><button type="button" class="ts-dc-help" onclick="tsTriggerDontUnderstand()">لم أفهم؟</button></div>' +
    '</article>';
  }).join('');

  return '<section class="ts-deck-wrap" aria-label="رزمة الأوراق الجامعية">' +
    '<div class="ts-deck-meta"><span class="ts-sc-kicker">البوابة 3 · التمارين الورقية المتقلّبة</span><span class="ts-deck-prog">' + clearedCount + ' / ' + deck.length + ' مكتملة</span></div>' +
    '<div class="ts-deck-stack" id="ts-deck-stack">' + layers + '</div>' +
    '<div class="ts-deck-nav">' +
      '<button type="button" class="ts-nav-pill" onclick="tsFlipCard(-1)"' + (idx <= 0 ? ' disabled' : '') + '>› السابقة</button>' +
      '<span dir="ltr" class="ts-deck-cnt">' + (idx + 1) + ' / ' + deck.length + '</span>' +
      '<button type="button" class="ts-nav-pill" onclick="tsFlipCard(1)"' + (idx >= deck.length - 1 ? ' disabled' : '') + '>التالية ‹</button>' +
    '</div>' +
    _tsRenderRescuePanel(s) +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="ts-cta-btn' + (allDone ? '' : ' is-locked') + '" onclick="tsGoDefend()">' +
        (allDone ? 'افتح بوابة الدفاع النشط ←' : ('أكمل الأوراق أولاً (' + clearedCount + '/' + deck.length + ')')) +
      '</button>' +
    '</div>' +
  '</section>';
}

function _tsRenderRubricChips(unit, text) {
  var terms = (unit && Array.isArray(unit.keyTerms)) ? unit.keyTerms.slice(0, 4) : [];
  if (!terms.length) return '';
  var normTxt = typeof TeacherBrain !== 'undefined' ? TeacherBrain.normalizeSubject(text || '') : String(text || '');
  return '<div class="ts-rubric-chips" id="ts-rubric-chips">' +
    terms.map(function (t) {
      var nt = typeof TeacherBrain !== 'undefined' ? TeacherBrain.normalizeSubject(t) : t;
      var hit = nt && normTxt.indexOf(nt) > -1;
      return '<span class="ts-rchip' + (hit ? ' on' : '') + '">' + (hit ? '✓ ' : '') + _tsEsc(t) + '</span>';
    }).join('') +
  '</div>';
}

function _tsRenderDefend(s) {
  var d = s.defendData || {};
  var res = s.defenseResult;
  return '<article class="' + _tsPaperSheetCls('ts-sheet-pad') + '">' +
    '<div class="jmt-paper-head"><div><small>البوابة 5 · الدفاع النشط</small><b>' + _tsEsc(s.unit.title) + '</b></div><span class="ts-paper-pill">كتابة أو صوت</span></div>' +
    '<h3 class="ts-paper-q">' + _tsFormatRichText(d.prompt || 'اشرح الفكرة الرئيسية في جملتين أو ثلاث جمل.') + '</h3>' +
    _tsRenderRubricChips(s.unit, _tsDefenseText) +
    '<textarea id="ts-defend-in" class="ts-defend-paper-ta" rows="4" placeholder="اكتب دفاعك في جملتين أو ثلاث جمل واضحة، أو سجّل بصوتك من الشريط السفلي…" oninput="tsOnDefenseInput(this.value)">' + _tsEsc(_tsDefenseText) + '</textarea>' +
    (res && res.feedback
      ? '<div class="ts-def-fb ' + (res.passed ? 'ok' : 'warn') + '"><b>' + _tsEsc(res.verdict || '') + ' (' + (res.score || 0) + '%)</b><p>' + _tsEsc(res.feedback) + '</p>' +
          (res.transcript ? '<small>ما سمعه المعلّم: «' + _tsEsc(res.transcript) + '»</small>' : '') + '</div>'
      : '') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="jmt-paper-btn-primary" onclick="tsSubmitTextDefense()"' + (_tsBusy ? ' disabled' : '') + '>' + (_tsBusy ? 'جاري التقييم…' : 'تقييم الدفاع وإغلاق الوحدة') + '</button>' +
    '</div>' +
  '</article>';
}

function tsOnDefenseInput(val) {
  _tsDefenseText = String(val || '');
  if (!_tsSession) return;
  var box = document.getElementById('ts-rubric-chips');
  if (box) box.outerHTML = _tsRenderRubricChips(_tsSession.unit, _tsDefenseText);
}

function _tsRenderMastered(s) {
  var sc = (s.defenseResult && s.defenseResult.score) || 85;
  var nxt = s.tomorrowUnit;
  var fsrs = s.fsrsAfter;
  return '<article class="' + _tsPaperSheetCls('ts-sheet-pad ts-mastered-sheet') + '">' +
    '<span class="ts-mast-ico">' + _tsIcon('stat-trophy', 58, true) + '</span>' +
    '<span class="ts-paper-pill ok">شهادة إتقان الوحدة</span>' +
    '<h3 class="ts-paper-q">' + _tsEsc(s.unit.title) + '</h3>' +
    '<div class="ts-mast-stats">' +
      '<div><b dir="ltr">' + sc + '%</b><small>نتيجة الدفاع</small></div>' +
      '<div><b>' + (fsrs && fsrs.intervalDays ? (fsrs.intervalDays + ' يوم') : 'غداً') + '</b><small>المراجعة القادمة</small></div>' +
      '<div><b dir="ltr">' + (s.unit.globalIndex + 1) + ' / ' + s.totalUnits + '</b><small>تقدّم المادة</small></div>' +
    '</div>' +
    (nxt
      ? '<div class="ts-next-paper-box"><small>الوحدة القادمة / خطة الغد</small><b>' + _tsEsc(nxt.title) + '</b></div>'
      : '<div class="ts-next-paper-box"><small>حالة المنهج</small><b>أنهيت جميع وحدات هذه المادة الحالية.</b></div>') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="jmt-paper-btn-sec" onclick="tsExitStage()">العودة لإحاطة المواد</button>' +
      (nxt ? '<button type="button" class="jmt-paper-btn-primary" onclick="tsEnterSubject(\'' + _tsEsc(encodeURIComponent(s.subject)) + '\')">انتقل للوحدة التالية ←</button>' : '') +
    '</div>' +
  '</article>';
}

function _tsRenderSensoryBar() {
  var online = (typeof isNetworkOnline === 'function') ? isNetworkOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false);
  var hasKey = false;
  try { hasKey = Boolean(localStorage.getItem('JMT_K_gemini') && localStorage.getItem('JMT_K_gemini').trim()); } catch (e) {}
  var hint = !online ? 'أنت أوفلاين — الكتابة تعمل فوراً بلا انقطاع.'
    : (!hasKey ? 'مفتاح Gemini غير مضاف — الصوت يحتاج المفتاح، والكتابة تعمل فوراً.' : '');
  var statusHtml = (_tsNotice || hint) ? '<div class="ts-sense-note">' + _tsEsc(_tsNotice || hint) + '</div>' : '';
  var replyHtml = _tsQuickReply
    ? '<div class="ts-quick-reply"><b>إجابة المعلّم:</b> ' + _tsFormatRichText(_tsQuickReply) + '<button type="button" aria-label="إغلاق الرد" onclick="_tsQuickReply=\'\';renderTeacherStage()">×</button></div>'
    : '';
  return '<div class="ts-sensory-dock" id="ts-sensory-dock">' +
    replyHtml + statusHtml +
    (_tsRec.active ? '<div class="ts-wave-bar"><canvas id="ts-wave-canvas" width="220" height="32" aria-label="موجة صوتية حية"></canvas><span id="ts-rec-timer" dir="ltr">00:00</span></div>' : '') +
    '<div class="ts-sense-row">' +
      '<button type="button" id="ts-mic-btn" class="ts-mic-btn' + (_tsRec.active ? ' rec' : '') + '" onclick="tsToggleMic()" aria-label="' + (_tsRec.active ? 'إيقاف التسجيل وإرسال الصوت' : 'بدء تسجيل صوتي للمعلّم') + '">' + _tsMicSvg(_tsRec.active) + '</button>' +
      '<input type="text" id="ts-quick-in" class="ts-sense-in" value="' + _tsEsc(_tsQuickDraft) + '" oninput="_tsQuickDraft=this.value" placeholder="' + (_tsSession && _tsSession.stage === 'defend' ? 'اكتب دفاعك المختصر…' : 'اسأل المعلّم سؤالاً مباشراً…') + '" onkeydown="if(event.key===\'Enter\')tsSendQuick()">' +
      '<button type="button" class="ts-send-btn" onclick="tsSendQuick()" aria-label="إرسال">' + _tsSendSvg() + '</button>' +
    '</div>' +
  '</div>';
}

function _tsRenderStage(s) {
  var body = s.stage === 'ambush' ? _tsRenderAmbush(s)
    : (s.stage === 'teach' ? _tsRenderTeach(s)
    : (s.stage === 'practice' ? _tsRenderPracticeDeck(s)
    : (s.stage === 'defend' ? _tsRenderDefend(s) : _tsRenderMastered(s))));
  return '<div class="ts-shell ts-stage-mode">' +
    '<div class="ts-stage-hdr">' +
      '<div class="ts-sh-title"><small>محاضرة ' + (s.unit.lectureNumber || 1) + ' · ' + _tsEsc(s.unit.lectureTitle || s.subject) + '</small><b>' + _tsEsc(s.unit.title) + '</b></div>' +
      _tsStageRail(s.stage) +
    '</div>' +
    '<div class="ts-stage-body" id="ts-stage-body">' +
      (_tsBusy ? '<div class="ts-loading-pill">جاري التحديث من المعلّم…</div>' : '') +
      body +
    '</div>' +
    _tsRenderSensoryBar() +
  '</div>';
}

function _tsBindDeckSwipe() {
  var stack = document.getElementById('ts-deck-stack');
  if (!stack || !_tsSession || _tsSession.stage !== 'practice') return;
  var topCard = stack.querySelector('.ts-deck-card.is-top');
  if (!topCard) return;
  var startX = 0, startY = 0, dx = 0, dragging = false;
  topCard.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest('button, input, textarea, select')) return;
    startX = e.clientX; startY = e.clientY; dx = 0; dragging = true;
    topCard.style.transition = 'none';
    try { topCard.setPointerCapture(e.pointerId); } catch (err) {}
  });
  topCard.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    dx = e.clientX - startX;
    var dy = e.clientY - startY;
    if (Math.abs(dy) > Math.abs(dx) * 1.4 && Math.abs(dx) < 20) return;
    var rot = Math.max(-14, Math.min(14, dx / 18));
    topCard.style.transform = 'translate3d(' + dx + 'px, 0, 0) rotate(' + rot + 'deg)';
    topCard.style.opacity = String(Math.max(0.55, 1 - Math.abs(dx) / 360));
  });
  var finish = function () {
    if (!dragging) return;
    dragging = false;
    topCard.style.transition = 'transform 0.28s cubic-bezier(.22,.8,.28,1), opacity 0.24s ease';
    if (Math.abs(dx) >= 68) {
      var dir = dx < 0 ? 1 : -1;
      var nextIdx = _tsSession.practiceIndex + dir;
      if (nextIdx >= 0 && nextIdx < _tsSession.practiceDeck.length) {
        topCard.style.transform = 'translate3d(' + (dx < 0 ? '-115%' : '115%') + ', 0, 0) rotate(' + (dx < 0 ? -12 : 12) + 'deg)';
        topCard.style.opacity = '0';
        setTimeout(function () { tsFlipCard(dir); }, 180);
        return;
      }
    }
    topCard.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
    topCard.style.opacity = '1';
  };
  topCard.addEventListener('pointerup', finish);
  topCard.addEventListener('pointercancel', finish);
}

function _tsDrawWaveform() {
  var cv = document.getElementById('ts-wave-canvas');
  if (!cv || !_tsRec.active) return;
  var ctx = cv.getContext('2d'), w = cv.width, h = cv.height;
  var buf = _tsRec.analyser ? new Uint8Array(_tsRec.analyser.frequencyBinCount) : null;
  var draw = function () {
    if (!_tsRec.active) return;
    ctx.clearRect(0, 0, w, h);
    var bars = 24, step = w / bars;
    if (_tsRec.analyser && buf) _tsRec.analyser.getByteFrequencyData(buf);
    for (var i = 0; i < bars; i++) {
      var v = (buf && buf.length) ? (buf[Math.floor(i * buf.length / bars)] / 255) : (0.2 + Math.abs(Math.sin(Date.now() / 180 + i)) * 0.55);
      var bh = Math.max(4, Math.round(v * (h - 6)));
      ctx.fillStyle = (i % 3 === 0) ? '#E5C168' : '#34D399';
      ctx.fillRect(i * step + 2, (h - bh) / 2, Math.max(2, step - 4), bh);
    }
    _tsRec.rafId = requestAnimationFrame(draw);
  };
  _tsRec.rafId = requestAnimationFrame(draw);
}

/* ---------- الرسم + حماية مدخلات الطالب أثناء إعادة الرسم ---------- */
function renderTeacherStage() {
  _tsEnsureUnmount();
  var view = (typeof $ === 'function') ? $('view') : document.getElementById('view');
  if (!view) return;
  var prevFocusId = (document.activeElement && document.activeElement.id) || '';
  var prevQ = document.getElementById('ts-quick-in');
  if (prevQ) _tsQuickDraft = prevQ.value;
  var prevD = document.getElementById('ts-defend-in');
  if (prevD) _tsDefenseText = prevD.value;

  _tsSyncTopbar();
  if (_tsSession) {
    view.classList.add('ts-in-stage');
    view.innerHTML = _tsRenderStage(_tsSession);
    _tsBindDeckSwipe();
    _tsRichRender(document.getElementById('ts-stage-body'));
    if (_tsRec.active) _tsDrawWaveform();
    if (prevFocusId === 'ts-quick-in' || prevFocusId === 'ts-defend-in') {
      var el = document.getElementById(prevFocusId);
      if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
    }
  } else {
    view.classList.remove('ts-in-stage');
    view.innerHTML = _tsRenderBriefing(getData());
  }
}

async function _tsHydrateStageAsync(stage) {
  if (!_tsSession) return;
  var curId = _tsSession.id;
  _tsBusy = true;
  var bodyEl = document.getElementById('ts-stage-body');
  if (bodyEl && !bodyEl.querySelector('.ts-loading-pill')) {
    var pill = document.createElement('div');
    pill.className = 'ts-loading-pill';
    pill.textContent = 'جاري تجهيز محتوى المعلّم…';
    bodyEl.insertBefore(pill, bodyEl.firstChild);
  }
  try {
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, stage);
    if (!_tsSession || _tsSession.id !== curId) return;
    if (res && res.source === 'gemini') {
      if (stage === 'ambush' && !_tsSession.ambushPassed && !_tsSession.ambushRescueLevel) {
        _tsSession.ambushData = res;
      } else if (stage === 'teach' && _tsSession.stage === 'teach') {
        _tsSession.teachData = res;
      } else if (stage === 'practice' && Array.isArray(res.cards)) {
        /* عدم استبدال الرزمة إذا بدأ الطالب الإجابة على أي ورقة بالفعل */
        var userStarted = (_tsSession.practiceDeck || []).some(function (c) { return (c.attempts || 0) > 0 || c.status !== 'pending'; });
        if (!userStarted) {
          _tsSession.practiceDeck = res.cards.map(function (c) {
            return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, rescueLevel: 0, resolvedByRescue: false });
          });
        }
      } else if (stage === 'defend' && _tsSession.stage === 'defend') {
        _tsSession.defendData = res;
      }
      _tsPersist();
    }
  } catch (e) {}
  _tsBusy = false;
  if (_tsSession && _tsSession.id === curId) renderTeacherStage();
}

function tsEnterSubject(encSubj, encUnitId) {
  var subj = decodeURIComponent(encSubj || '');
  var unitId = encUnitId ? decodeURIComponent(encUnitId) : '';
  _tsResetTransient();
  _tsQuickDraft = '';
  _tsDefenseText = '';
  var res = TeacherBrain.startSession(getData(), subj, unitId ? { unitId: unitId, skipAmbush: true } : {});
  if (!res.ok) {
    if (typeof toast === 'function') toast(res.reason || 'أضف أول محاضرة نصية لهذه المادة أولاً.');
    tsAddLectureFor(encSubj);
    return;
  }
  _tsSession = res.session;
  _tsPersist();
  renderTeacherStage();
  _tsScrollTop();
  _tsHydrateStageAsync(_tsSession.stage);
}

function tsResumeActiveSession() {
  var restored = TeacherBrain.restoreSession(getData());
  if (!restored) {
    if (typeof toast === 'function') toast('لا توجد جلسة محفوظة للاستكمال.');
    renderTeacherStage();
    return;
  }
  _tsResetTransient();
  _tsSession = restored;
  _tsDefenseText = restored.defenseText || '';
  renderTeacherStage();
  _tsScrollTop();
}

function tsAddLectureFor(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  if (typeof lecForm === 'function') lecForm(false, subj);
  else go('lec');
}

function tsExitStage() {
  _tsStopAudioCleanup();
  _tsPersist();
  _tsSession = null;
  _tsResetTransient();
  _tsQuickDraft = '';
  renderTeacherStage();
  _tsScrollTop();
}

function tsSubmitAmbush(idx) {
  if (!_tsSession) return;
  var r = TeacherBrain.submitAmbushAnswer(getData(), _tsSession, idx);
  if (r && r.passed) _tsResetTransient();
  _tsPersist();
  renderTeacherStage();
  if (r && r.passed) { _tsScrollTop(); _tsHydrateStageAsync('teach'); }
}

function tsStartPractice() {
  if (!_tsSession) return;
  var r = TeacherBrain.advanceFromTeach(getData(), _tsSession);
  if (!r.ok) return;
  _tsResetTransient();
  _tsPersist();
  renderTeacherStage();
  _tsScrollTop();
  _tsHydrateStageAsync('practice');
}

function tsFlipCard(delta) {
  if (!_tsSession || _tsSession.stage !== 'practice') return;
  _tsSession.practiceIndex = Math.max(0, Math.min(_tsSession.practiceDeck.length - 1, _tsSession.practiceIndex + Number(delta || 0)));
  _tsSession.rescueActive = false;
  _tsPersist();
  renderTeacherStage();
}

function tsAnswerPractice(cardIdx, optIdx) {
  if (!_tsSession) return;
  var r = TeacherBrain.answerPracticeCard(getData(), _tsSession, cardIdx, optIdx);
  _tsPersist();
  renderTeacherStage();
  if (r && r.correct && cardIdx < _tsSession.practiceDeck.length - 1) {
    setTimeout(function () {
      if (_tsSession && _tsSession.stage === 'practice' && _tsSession.practiceIndex === cardIdx) tsFlipCard(1);
    }, 650);
  }
}

function tsTriggerDontUnderstand() {
  if (!_tsSession) return;
  TeacherBrain.triggerDontUnderstand(getData(), _tsSession, 'طلب الطالب أسلوباً بديلاً');
  _tsPersist();
  renderTeacherStage();
}

function tsDismissRescue() {
  if (!_tsSession) return;
  TeacherBrain.dismissRescue(_tsSession);
  if (_tsSession.stage === 'ambush' && _tsSession.ambushPassed) {
    _tsSession.stage = 'teach';
    _tsSession.rescueLevel = 0;
    _tsSession.ambushRescueLevel = 0;
  }
  _tsPersist();
  renderTeacherStage();
}

function tsGoDefend() {
  if (!_tsSession) return;
  var r = TeacherBrain.advanceFromPractice(getData(), _tsSession);
  if (!r.ok) {
    _tsNotice = r.reason || 'أكمل جميع أوراق التمارين قبل فتح بوابة الدفاع.';
    renderTeacherStage();
    return;
  }
  _tsResetTransient();
  _tsPersist();
  renderTeacherStage();
  _tsScrollTop();
  _tsHydrateStageAsync('defend');
}

async function tsSubmitTextDefense() {
  if (!_tsSession || _tsBusy) return;
  var ta = document.getElementById('ts-defend-in');
  var txt = (ta ? ta.value : _tsDefenseText).trim();
  _tsDefenseText = txt;
  _tsSession.defenseText = txt;
  _tsBusy = true;
  renderTeacherStage();
  var ev = await TeacherBrain.evaluateTextDefense(getData(), _tsSession, txt);
  _tsBusy = false;
  var res = TeacherBrain.submitDefense(getData(), _tsSession, ev);
  _tsPersist();
  renderTeacherStage();
  if (res && res.passed) _tsScrollTop();
}

/* مسار السؤال السريع المستقل (QA) — لا يستدعي مسار rescue */
async function tsSendQuick() {
  var inp = document.getElementById('ts-quick-in');
  var txt = (inp ? inp.value : _tsQuickDraft).trim();
  if (!txt || !_tsSession) return;
  _tsQuickDraft = '';
  if (inp) inp.value = '';
  if (_tsSession.stage === 'defend') {
    _tsDefenseText = txt;
    await tsSubmitTextDefense();
    return;
  }
  _tsQuickReply = 'جاري صياغة الإجابة المباشرة من الوحدة…';
  renderTeacherStage();
  var qa = await TeacherBrain.askQuickQuestion(getData(), _tsSession, txt);
  _tsQuickReply = qa.answer + (qa.formula ? (' ' + qa.formula) : '') + (qa.tip ? (' — ' + qa.tip) : '');
  renderTeacherStage();
}

function _tsActivePromptContext() {
  if (!_tsSession) return '';
  if (_tsSession.stage === 'ambush') return (_tsSession.ambushData && _tsSession.ambushData.question) || '';
  if (_tsSession.stage === 'practice') {
    var c = _tsSession.practiceDeck[_tsSession.practiceIndex];
    return (c && c.question) || '';
  }
  if (_tsSession.stage === 'defend') return (_tsSession.defendData && _tsSession.defendData.prompt) || '';
  return (_tsSession.teachData && _tsSession.teachData.summary) || '';
}

async function tsToggleMic() {
  if (!_tsSession) return;
  if (_tsRec.active) {
    var mr = _tsRec.mr;
    if (mr && mr.state !== 'inactive') { try { mr.stop(); } catch (e) { _tsStopAudioCleanup(); renderTeacherStage(); } }
    else { _tsStopAudioCleanup(); renderTeacherStage(); }
    return;
  }
  var online = (typeof isNetworkOnline === 'function') ? isNetworkOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false);
  var hasKey = false;
  try { hasKey = Boolean(localStorage.getItem('JMT_K_gemini') && localStorage.getItem('JMT_K_gemini').trim()); } catch (e) {}
  if (!online || !hasKey) {
    _tsNotice = !online ? 'لا يوجد اتصال بالإنترنت — اكتب إجابتك في الخانة النصية.' : 'مفتاح Gemini غير مضاف — أضفه من «حسابي»، أو تابع بالكتابة الآن.';
    renderTeacherStage();
    var qin = document.getElementById('ts-quick-in') || document.getElementById('ts-defend-in');
    if (qin) qin.focus();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    _tsNotice = 'الميكروفون غير مدعوم على هذا المتصفح — استخدم الخانة النصية.';
    renderTeacherStage();
    return;
  }
  try {
    var stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    var preferred = (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm'))
      ? 'audio/webm' : ((MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/mp4')) ? 'audio/mp4' : '');
    var recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
    _tsRec.stream = stream; _tsRec.mr = recorder; _tsRec.chunks = [];
    _tsRec.mimeType = preferred || recorder.mimeType || 'audio/webm';
    _tsRec.startedAt = Date.now(); _tsRec.active = true; _tsNotice = '';
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        _tsRec.audioCtx = new AC();
        var src = _tsRec.audioCtx.createMediaStreamSource(stream);
        _tsRec.analyser = _tsRec.audioCtx.createAnalyser();
        _tsRec.analyser.fftSize = 64;
        src.connect(_tsRec.analyser);
      }
    } catch (ae) {}
    recorder.ondataavailable = function (ev) { if (ev && ev.data && ev.data.size > 0) _tsRec.chunks.push(ev.data); };
    recorder.onstop = async function () {
      var blob = new Blob(_tsRec.chunks, { type: _tsRec.mimeType });
      var mime = _tsRec.mimeType;
      _tsStopAudioCleanup();
      _tsBusy = true;
      _tsNotice = 'يستمع المعلّم لإجابتك الصوتية…';
      renderTeacherStage();
      var evRes = await TeacherBrain.evaluateAudioResponse(blob, mime, {
        subject: _tsSession ? _tsSession.subject : '',
        unitTitle: _tsSession && _tsSession.unit ? _tsSession.unit.title : '',
        prompt: _tsActivePromptContext(),
        keyTerms: _tsSession && _tsSession.unit ? _tsSession.unit.keyTerms : [],
        unitText: _tsSession && _tsSession.unit ? _tsSession.unit.text : ''
      });
      _tsBusy = false;
      if (!evRes.ok) { _tsNotice = evRes.reason || 'تعذّر تحليل الصوت — استخدم الكتابة.'; renderTeacherStage(); return; }
      _tsNotice = '';
      if (_tsSession && _tsSession.stage === 'defend') {
        TeacherBrain.submitDefense(getData(), _tsSession, evRes);
        _tsPersist();
      } else {
        _tsQuickReply = (evRes.verdict ? (evRes.verdict + ' — ') : '') + (evRes.feedback || '');
      }
      renderTeacherStage();
    };
    recorder.start();
    _tsRec.timerId = setInterval(function () {
      var tm = document.getElementById('ts-rec-timer');
      if (tm) tm.textContent = _tsFormatTime(Date.now() - _tsRec.startedAt);
    }, 500);
    renderTeacherStage();
  } catch (err) {
    _tsStopAudioCleanup();
    _tsNotice = 'تعذّر الوصول للميكروفون — استخدم الخانة النصية بدلاً منه.';
    renderTeacherStage();
  }
}

if (typeof window !== 'undefined') {
  window.renderTeacherStage = renderTeacherStage;
  window.tsEnterSubject = tsEnterSubject;
  window.tsResumeActiveSession = tsResumeActiveSession;
  window.tsOpenCurriculumMap = tsOpenCurriculumMap;
  window.tsTogglePaperMode = tsTogglePaperMode;
  window.tsAddLectureFor = tsAddLectureFor;
  window.tsExitStage = tsExitStage;
  window.tsSubmitAmbush = tsSubmitAmbush;
  window.tsStartPractice = tsStartPractice;
  window.tsFlipCard = tsFlipCard;
  window.tsAnswerPractice = tsAnswerPractice;
  window.tsTriggerDontUnderstand = tsTriggerDontUnderstand;
  window.tsDismissRescue = tsDismissRescue;
  window.tsGoDefend = tsGoDefend;
  window.tsSubmitTextDefense = tsSubmitTextDefense;
  window.tsOnDefenseInput = tsOnDefenseInput;
  window.tsSendQuick = tsSendQuick;
  window.tsToggleMic = tsToggleMic;
}
