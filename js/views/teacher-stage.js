/* ============================================================================
   مسرح المعلّم الحي (TeacherStage) — v95 Immersive Editorial Academy
   - وضع الانغماس الكامل داخل الحصة (إخفاء الشريط السفلي والعلوي لتحرير 100% من الشاشة)
   - عرض تحريري مفتوح بلا صناديق متداخلة + شرائح تدريس تفاعلية متدرجة
   - رزمة أوراق التمارين العاجية المتقلّبة بحركة الإصبع (Pointer Events Swipe Physics)
   - استوديو تسجيل صوتي احترافي بموجة سائلة حية (Gemini-style Fluid Ribbon Wave)
   - إنقاذ تكيفي حي عبر Gemini AI وحوار فوري بالصوت أو الكتابة (بلا نطق آلي)
   ============================================================================ */
var _tsSession = null;
var _tsBusy = false;
var _tsNotice = '';
var _tsQuickReply = '';
var _tsDefenseText = '';
var _tsStageState = {};
var _tsLastError = '';
var _tsRescueState = 'idle';
var _tsRescueErr = '';
var _tsLastRescueIssue = null;
var _tsLiveReply = null;
var _tsAudioBusy = false;
var _tsSlideIdx = 0;
var _tsUnmountObs = null;
var _tsSwipeBoundEl = null;
var _tsSlideSwipeBoundEl = null;

var _tsRec = {
  active: false,
  cancelled: false,
  mr: null,
  stream: null,
  chunks: [],
  mimeType: 'audio/webm',
  audioCtx: null,
  analyser: null,
  rafId: 0,
  timerId: 0,
  startedAt: 0
};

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

function _tsAllSubjects() {
  if (typeof jmtAllSubjects === 'function') return jmtAllSubjects();
  if (typeof knownSubjects === 'function') return knownSubjects();
  var d = (typeof getData === 'function') ? getData() : { lectures: [] };
  var out = [], seen = {};
  (d.lectures || []).forEach(function (l) {
    var s = String((l && l.subject) || '').trim();
    if (s && !seen[s]) { seen[s] = 1; out.push(s); }
  });
  return out;
}

function _tsPersist() {
  if (typeof persistData === 'function') {
    try { persistData(); } catch (e) {}
  }
}

function _tsFormatTime(ms) {
  var sec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  var m = Math.floor(sec / 60);
  var s = sec % 60;
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function _tsFormatRichText(raw) {
  var txt = String(raw == null ? '' : raw);
  if (!txt) return '';
  var normalized = txt.replace(/\$\$([^$\n]{1,90})\$\$/g, function (m, inner) {
    return '$' + inner.trim() + '$';
  });
  var safe = _tsEsc(normalized);
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\n/g, '<br>');
  return safe;
}

function _tsStopAudioCleanup() {
  if (_tsRec.rafId) {
    try { cancelAnimationFrame(_tsRec.rafId); } catch (e) {}
    _tsRec.rafId = 0;
  }
  if (_tsRec.timerId) {
    try { clearInterval(_tsRec.timerId); } catch (e) {}
    _tsRec.timerId = 0;
  }
  if (_tsRec.stream) {
    try { _tsRec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    _tsRec.stream = null;
  }
  if (_tsRec.audioCtx) {
    try { _tsRec.audioCtx.close(); } catch (e) {}
    _tsRec.audioCtx = null;
  }
  _tsRec.analyser = null;
  _tsRec.mr = null;
  _tsRec.chunks = [];
  _tsRec.active = false;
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
    if (!view.querySelector('#ts-immersive-root')) {
      _tsStopAudioCleanup();
      _tsSetImmersive(false);
    }
  });
  _tsUnmountObs.observe(view, { childList: true });
}

function _tsUpdateTopbar() {
  if (_tsSession || typeof setTopbar !== 'function') return;
  try { setTopbar({ title: 'جامعتي OS', icon: 'brand-logo' }); } catch (e) {}
}

function _tsMicSvg() {
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>';
}

function _tsSendSvg() {
  return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
}

function _tsBackSvg() {
  return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 5l7 7-7 7"/></svg>';
}

/* ---------- 1. شاشة الإحاطة وقائمة المواد ---------- */
function _tsRenderBriefing(d) {
  var subjs = _tsAllSubjects();
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب' };
  var firstName = String(u.name || 'طالب').split(' ')[0];
  var br = TeacherBrain.getBriefing(d, subjs);
  var statText = br.todayCompletedCount > 0
    ? ('أنجزت اليوم ' + _tsArCount(br.todayCompletedCount, 'وحدة واحدة', 'وحدتين', 'وحدات', 'وحدة'))
    : 'جاهز لأول حصة اليوم';

  var activeList = br.overviews.filter(function (o) { return o.hasContent; });
  var emptyList = br.overviews.filter(function (o) { return !o.hasContent; });

  var heroHtml =
    '<section class="ts-v95-hero" aria-label="إحاطة المعلّم">' +
      '<div class="ts-v95-hero-top">' +
        '<span class="ts-v95-ava" aria-hidden="true">' + _tsIcon('avatar-student', 46, true) + '</span>' +
        '<div class="ts-v95-hero-meta">' +
          '<span class="ts-v95-kicker">المعلّم الذكي</span>' +
          '<h2>مرحباً يا ' + _tsEsc(firstName) + '</h2>' +
        '</div>' +
        '<span class="ts-v95-pill">' + _tsEsc(statText) + '</span>' +
      '</div>' +
      '<p class="ts-v95-hero-msg">' + _tsEsc(br.summary) + '</p>' +
    '</section>';

  var bodyHtml = '';
  if (!br.overviews.length) {
    bodyHtml =
      '<div class="ts-v95-empty">' +
        '<span class="ts-empty-ic">' + _tsIcon('nav-subjects', 48, true) + '</span>' +
        '<h3>ابدأ ببناء أول مادة</h3>' +
        '<p>أضف أول مادة ومحاضرة من مساحة «موادي»، وسيقسّمها المعلّم فوراً إلى حصص تفاعلية متكاملة.</p>' +
        '<button type="button" class="ts-v95-cta" onclick="go(\'lec\')">إضافة مادة ومحاضرة</button>' +
      '</div>';
  } else {
    if (activeList.length) {
      bodyHtml +=
        '<div class="ts-v95-sec-hd"><b>موادك الجاهزة للتدريس</b><span>' + _tsArCount(activeList.length, 'مادة واحدة', 'مادتان', 'مواد', 'مادة') + '</span></div>' +
        '<div class="ts-v95-subj-list">' +
        activeList.map(function (ov) {
          var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(ov.subject) : 'subj-general';
          var enc = (typeof ea === 'function') ? ea(ov.subject) : encodeURIComponent(ov.subject);
          var pct = ov.totalUnits ? Math.round((ov.completedCount / ov.totalUnits) * 100) : 0;
          var badge = ov.pendingWeakCount > 0
            ? '<span class="ts-v95-tag warn">' + _tsArCount(ov.pendingWeakCount, 'كمين مراجعة', 'كمينا مراجعة', 'كمائن مراجعة', 'كمين مراجعة') + '</span>'
            : '<span class="ts-v95-tag ok">' + ov.completedCount + ' / ' + ov.totalUnits + ' مُتقنة</span>';
          var todayTitle = ov.todayUnit ? _tsEsc(ov.todayUnit.title) : 'مراجعة شاملة';
          var stopTitle = ov.lastStoppedUnitTitle ? _tsEsc(ov.lastStoppedUnitTitle) : 'بداية المسار';
          var tmrTitle = ov.tomorrowUnit ? _tsEsc(ov.tomorrowUnit.title) : 'ختام المادة';
          return '<article class="ts-v95-subj-card">' +
            '<div class="ts-v95-sc-top">' +
              '<span class="ts-v95-sc-ico">' + _tsIcon(icoKey, 46, true) + '</span>' +
              '<div class="ts-v95-sc-ttl"><b>' + _tsEsc(ov.subject) + '</b><small>' + _tsArCount(ov.totalUnits, 'وحدة واحدة', 'وحدتان', 'وحدات', 'وحدة') + ' · ' + pct + '%</small></div>' +
              badge +
            '</div>' +
            '<div class="ts-v95-bar"><i style="width:' + pct + '%"></i></div>' +
            '<div class="ts-v95-roadmap">' +
              '<div><span>حصة اليوم</span><b>' + todayTitle + '</b></div>' +
              '<div class="ts-v95-rm-sub"><span>توقّفنا عند: ' + stopTitle + '</span><span>غداً: ' + tmrTitle + '</span></div>' +
            '</div>' +
            '<button type="button" class="ts-v95-cta" onclick="tsEnterSubject(\'' + enc + '\')">ابدأ الحصة الآن ←</button>' +
          '</article>';
        }).join('') +
        '</div>';
    }

    if (emptyList.length) {
      bodyHtml +=
        '<div class="ts-v95-sec-hd muted"><b>مواد بانتظار أول محاضرة</b><span>' + emptyList.length + '</span></div>' +
        '<div class="ts-v95-empty-list">' +
        emptyList.map(function (ov) {
          var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(ov.subject) : 'subj-general';
          var enc = (typeof ea === 'function') ? ea(ov.subject) : encodeURIComponent(ov.subject);
          return '<button type="button" class="ts-v95-mini-subj" onclick="tsAddLectureFor(\'' + enc + '\')">' +
            '<span class="ts-v95-ms-ico">' + _tsIcon(icoKey, 30, false) + '</span>' +
            '<span class="ts-v95-ms-name">' + _tsEsc(ov.subject) + '</span>' +
            '<span class="ts-v95-ms-add">+ أضف محاضرة</span>' +
          '</button>';
        }).join('') +
        '</div>';
    }
  }

  return '<div class="ts-v95-brief">' + heroHtml + bodyHtml + '</div>';
}

/* ---------- 2. الشريط العلوي النحيف داخل الحصة (ملء الشاشة) ---------- */
function _tsStageStepIndex(stage) {
  var map = { ambush: 0, teach: 1, practice: 2, defend: 3, mastered: 4 };
  return map[stage] != null ? map[stage] : 1;
}

function _tsStageLabel(stage) {
  var map = {
    ambush: 'كمين الاسترجاع',
    teach: 'الشرح التشريحي',
    practice: 'أوراق التمارين',
    defend: 'الدفاع النشط',
    mastered: 'ختم الإتقان'
  };
  return map[stage] || 'الحصة';
}

function _tsRenderTopHud(s) {
  var curIdx = _tsStageStepIndex(s.stage);
  var segs = [0, 1, 2, 3, 4].map(function (i) {
    var cls = i < curIdx ? 'done' : (i === curIdx ? 'now' : '');
    return '<i class="' + cls + '"></i>';
  }).join('');

  return '<header class="ts-hud-top">' +
    '<div class="ts-hud-row">' +
      '<button type="button" class="ts-hud-back" onclick="tsExitStage()" aria-label="العودة للمواد">' + _tsBackSvg() + '</button>' +
      '<div class="ts-hud-meta">' +
        '<span class="ts-hud-subj">' + _tsEsc(s.subject) + ' · ' + _tsStageLabel(s.stage) + '</span>' +
        '<h1>' + _tsEsc((s.unit && s.unit.title) || '') + '</h1>' +
      '</div>' +
      '<span class="ts-hud-step" dir="ltr">' + (curIdx + 1) + '/5</span>' +
    '</div>' +
    '<div class="ts-hud-prog" aria-hidden="true">' + segs + '</div>' +
  '</header>';
}

/* ---------- 3. بوابة التحميل والخطأ الصريح للذكاء الاصطناعي ---------- */
function _tsRenderAiGate(s, stage) {
  var st = _tsStageState[stage] || '';
  if (st === 'loading') {
    var msgMap = {
      ambush: 'يصوغ سؤال كمين دقيق يقيس تثبيت المفاهيم السابقة…',
      teach: 'يُفكّك الفقرة إلى شرائح تشريحية وتشبيهات ومخطط حي…',
      practice: 'يبني 4 أوراق تمارين جامعية بأفخاخ امتحانية حقيقية…',
      defend: 'يجهّز تحدّي الدفاع النهائي لإغلاق الوحدة…'
    };
    return '<div class="ts-ed-loading" aria-live="polite">' +
      '<div class="ts-ed-orb" aria-hidden="true"><span></span></div>' +
      '<h2>المعلّم الذكي يُعدّ الحصة…</h2>' +
      '<p>' + _tsEsc(msgMap[stage] || 'يحلّل محتوى الوحدة الآن…') + '</p>' +
    '</div>';
  }
  if (st === 'error') {
    return '<div class="ts-ed-error" role="alert">' +
      '<span class="ts-ed-eyebrow warn">توقّف المعلّم الذكي — لا قوالب وهمية</span>' +
      '<h2>تعذّر الاتصال بعقل الذكاء الاصطناعي</h2>' +
      '<p class="ts-ed-errbox">' + _tsEsc(_tsLastError || 'خطأ غير معروف أثناء الاتصال بـ Gemini.') + '</p>' +
      '<div class="ts-ed-actions">' +
        '<button type="button" class="ts-v95-cta" onclick="tsRetryStage()">إعادة المحاولة الآن</button>' +
        '<button type="button" class="ts-v95-ghost" onclick="tsGoSettings()">فحص المفتاح في حسابي</button>' +
      '</div>' +
    '</div>';
  }
  return '';
}

function _tsRenderAiTag(payload) {
  if (payload && payload.source === 'gemini') {
    return '<span class="ts-ed-chip live">' + _tsEsc(payload.model || 'Gemini') + '</span>';
  }
  if (_tsSession && _tsStageState[_tsSession.stage] === 'offline') {
    return '<span class="ts-ed-chip warn">وضع أوفلاين</span>';
  }
  return '';
}

/* ---------- 4. لوحة الإنقاذ الصارم الحية (Gemini Live Rescue) ---------- */
function _tsRenderRescuePanel(s) {
  if (!s || !s.rescueActive) return '';
  var lv = Number((s.rescueData && s.rescueData.level) || s.rescueLevel || 1);
  if (_tsRescueState === 'loading') {
    return '<aside class="ts-ed-rescue is-loading" role="region" aria-live="polite">' +
      '<div class="ts-ed-r-top"><span class="ts-ed-chip warn">الإنقاذ · المستوى ' + lv + ' من 3</span></div>' +
      '<div class="ts-ed-r-wait"><span class="ts-mini-spin" aria-hidden="true"></span><span>المعلّم يبتكر تشبيهاً وزاوية شرح مختلفة تماماً الآن…</span></div>' +
    '</aside>';
  }
  if (_tsRescueState === 'error') {
    return '<aside class="ts-ed-rescue is-err" role="alert">' +
      '<div class="ts-ed-r-top"><span class="ts-ed-chip warn">الإنقاذ · المستوى ' + lv + ' من 3</span></div>' +
      '<p class="ts-ed-errbox">' + _tsEsc(_tsRescueErr || 'تعذّر جلب الشرح البديل من Gemini.') + '</p>' +
      '<div class="ts-ed-actions">' +
        '<button type="button" class="ts-v95-cta sm" onclick="tsRetryRescue()">إعادة المحاولة</button>' +
        '<button type="button" class="ts-v95-ghost sm" onclick="tsDismissRescue()">إغلاق</button>' +
      '</div>' +
    '</aside>';
  }
  if (!s.rescueData) return '';
  var r = s.rescueData;
  var body = '';
  if (lv === 1) {
    body =
      (r.whyWrong ? '<div class="ts-ed-r-sec"><small>أين وقع الالتباس</small><p>' + _tsFormatRichText(r.whyWrong) + '</p></div>' : '') +
      (r.analogy ? '<div class="ts-ed-r-sec is-ana"><small>تشبيه واقعي يفتح الفكرة</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
      (r.prompt ? '<p class="ts-ed-r-prompt">' + _tsFormatRichText(r.prompt) + '</p>' : '');
  } else if (lv === 2) {
    var stList = Array.isArray(r.steps) ? r.steps : [];
    body =
      (r.whyWrong ? '<p class="ts-ed-r-note">' + _tsFormatRichText(r.whyWrong) + '</p>' : '') +
      '<ol class="ts-ed-steps">' + stList.map(function (st) { return '<li>' + _tsFormatRichText(st) + '</li>'; }).join('') + '</ol>' +
      (r.prompt ? '<p class="ts-ed-r-prompt">' + _tsFormatRichText(r.prompt) + '</p>' : '');
  } else {
    body =
      '<div class="ts-ed-r-sec"><small>الحل التشريحي الكامل</small><p>' + _tsFormatRichText(r.fullSolution || r.analogy || '') + '</p></div>' +
      (r.analogy && r.fullSolution ? '<div class="ts-ed-r-sec is-ana"><small>رابط ذهني للامتحان</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
      '<p class="ts-ed-r-flag">سُجّلت هذه النقطة كـ «كمين مراجعة» لحصة الغد تلقائياً.</p>';
  }

  return '<aside class="ts-ed-rescue lv-' + lv + '" role="region" aria-label="التوضيح البديل">' +
    '<div class="ts-ed-r-top">' +
      '<span class="ts-ed-chip warn">توضيح بديل · ' + lv + '/3</span>' +
      (r.source === 'gemini' ? '<span class="ts-ed-chip live">' + _tsEsc(r.model || 'Gemini') + '</span>' : '') +
    '</div>' +
    '<h3>' + _tsEsc(r.title || 'زاوية شرح جديدة') + '</h3>' +
    body +
    '<div class="ts-ed-actions">' +
      (lv < 3 ? '<button type="button" class="ts-v95-ghost sm" onclick="tsTriggerDontUnderstand()">ما زلت لم أفهم — المستوى التالي</button>' : '') +
      '<button type="button" class="ts-v95-cta sm" onclick="tsDismissRescue()">' + (lv >= 3 ? 'متابعة بعد الفهم' : 'أعد المحاولة الآن') + '</button>' +
    '</div>' +
  '</aside>';
}

/* ---------- 5. البوابات الخمس (عرض تحريري مفتوح وشرائح وأوراق فاخرة) ---------- */
function _tsRenderAmbush(s) {
  var gate = _tsRenderAiGate(s, 'ambush');
  if (gate) return gate;
  var a = s.ambushData || {};
  var opts = Array.isArray(a.options) ? a.options : [];
  var letters = ['أ', 'ب', 'ج', 'د', 'هـ'];
  return '<section class="ts-ed-canvas">' +
    '<div class="ts-ed-meta-row">' +
      '<span class="ts-ed-eyebrow warn">كمين الاسترجاع</span>' +
      _tsRenderAiTag(a) +
    '</div>' +
    '<h2 class="ts-ed-question">' + _tsFormatRichText(a.question || 'استرجع الفكرة الأساسية قبل المتابعة.') + '</h2>' +
    '<p class="ts-ed-sub">اجتز هذا الفحص السريع لفتح شرائح الشرح الجديدة.</p>' +
    '<div class="ts-ed-opts">' +
      opts.map(function (op, i) {
        return '<button type="button" class="ts-ed-opt" onclick="tsSubmitAmbush(' + i + ')">' +
          '<span class="ts-ed-opt-k">' + (letters[i] || String.fromCharCode(65 + i)) + '</span>' +
          '<span class="ts-ed-opt-t">' + _tsFormatRichText(op) + '</span>' +
        '</button>';
      }).join('') +
    '</div>' +
    '<button type="button" class="ts-ed-help-link" onclick="tsTriggerDontUnderstand()">لم أفهم السؤال — أعد شرحه بأسلوب آخر</button>' +
    _tsRenderRescuePanel(s) +
  '</section>';
}

function _tsBuildTeachSlides(s) {
  var t = s.teachData || {};
  var slides = [];
  var formulas = Array.isArray(t.formulas) ? t.formulas.filter(Boolean) : [];

  slides.push({
    tag: 'جوهر الفكرة',
    title: t.title || (s.unit && s.unit.title) || 'فهم الوحدة',
    html:
      (t.hook ? '<p class="ts-ed-hook">' + _tsFormatRichText(t.hook) + '</p>' : '') +
      (t.summary ? '<div class="ts-ed-prose">' + _tsFormatRichText(t.summary) + '</div>' : '') +
      (formulas.length
        ? '<div class="ts-ed-formulas">' + formulas.map(function (f) {
            var wrapped = /\$\$|\$|\\\(|\\\[/.test(f) ? f : ('$$' + f + '$$');
            return '<div class="ts-ed-formula" dir="ltr">' + _tsFormatRichText(wrapped) + '</div>';
          }).join('') + '</div>'
        : '')
  });

  var blocks = Array.isArray(t.blocks) ? t.blocks : [];
  blocks.forEach(function (b) {
    if (!b || typeof b !== 'object') return;
    var type = String(b.type || 'concept').toLowerCase();
    var tagMap = {
      concept: 'تشريح الآلية',
      analogy: 'تشبيه واقعي',
      comparison: 'جدول مقارنة',
      steps: 'خطوات الفهم'
    };
    var inner = '';
    if (type === 'comparison' && Array.isArray(b.rows) && b.rows.length) {
      var headers = Array.isArray(b.headers) ? b.headers : [];
      inner = '<div class="ts-ed-table-wrap"><table class="ts-ed-table">' +
        (headers.length ? '<thead><tr>' + headers.map(function (h) { return '<th>' + _tsFormatRichText(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
        '<tbody>' + b.rows.map(function (row) {
          var cells = Array.isArray(row) ? row : [row];
          return '<tr>' + cells.map(function (c) { return '<td>' + _tsFormatRichText(c) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</tbody>' +
      '</table></div>';
    } else if (type === 'steps' && Array.isArray(b.items) && b.items.length) {
      inner = '<ol class="ts-ed-steps">' + b.items.map(function (it) {
        return '<li>' + _tsFormatRichText(it) + '</li>';
      }).join('') + '</ol>';
    } else if (type === 'analogy') {
      inner = '<div class="ts-ed-analogy">' + _tsFormatRichText(b.body || '') + '</div>';
    } else {
      inner = '<div class="ts-ed-prose">' + _tsFormatRichText(b.body || '') + '</div>';
    }
    slides.push({
      tag: tagMap[type] || 'تشريح المفهوم',
      title: b.heading || tagMap[type] || 'تفصيل الفكرة',
      html: inner
    });
  });

  var mermaidCode = String(t.mermaid || '').trim();
  if (mermaidCode) {
    slides.push({
      tag: 'خريطة بصرية',
      title: 'المخطط المفاهيمي للعلاقات',
      html: '<div class="ts-ed-mermaid"><div class="jmt-mermaid" dir="ltr">' + _tsEsc(mermaidCode) + '</div></div>'
    });
  }

  var bullets = Array.isArray(t.bullets) ? t.bullets.filter(Boolean) : [];
  if (bullets.length || t.examTrap || t.checkQuestion) {
    slides.push({
      tag: 'قبل التمارين',
      title: 'الخلاصة وفخّ الامتحان',
      html:
        (bullets.length ? '<ul class="ts-ed-bullets">' + bullets.map(function (x) { return '<li>' + _tsFormatRichText(x) + '</li>'; }).join('') + '</ul>' : '') +
        (t.examTrap ? '<div class="ts-ed-trap"><small>⚠ فخّ الامتحان المتوقع</small><p>' + _tsFormatRichText(t.examTrap) + '</p></div>' : '') +
        (t.checkQuestion ? '<div class="ts-ed-check"><small>تأمّل سريع قبل الأوراق</small><p>' + _tsFormatRichText(t.checkQuestion) + '</p></div>' : '')
    });
  }

  return slides;
}

function _tsRenderTeach(s) {
  var gate = _tsRenderAiGate(s, 'teach');
  if (gate) return gate;
  var slides = _tsBuildTeachSlides(s);
  var total = Math.max(1, slides.length);
  _tsSlideIdx = Math.max(0, Math.min(total - 1, _tsSlideIdx));
  var cur = slides[_tsSlideIdx] || slides[0];
  var isLast = _tsSlideIdx >= total - 1;

  var dots = slides.map(function (_, i) {
    return '<button type="button" class="ts-slide-dot' + (i === _tsSlideIdx ? ' on' : (i < _tsSlideIdx ? ' seen' : '')) + '" onclick="tsSlideGo(' + i + ')" aria-label="الشريحة ' + (i + 1) + '"></button>';
  }).join('');

  return '<section class="ts-ed-canvas ts-teach-canvas" id="ts-teach-swipe">' +
    '<div class="ts-ed-meta-row">' +
      '<span class="ts-ed-eyebrow">' + _tsEsc(cur.tag) + ' · ' + (_tsSlideIdx + 1) + '/' + total + '</span>' +
      _tsRenderAiTag(s.teachData) +
    '</div>' +
    '<h2 class="ts-ed-title">' + _tsEsc(cur.title) + '</h2>' +
    '<div class="ts-slide-body">' + cur.html + '</div>' +
    '<div class="ts-slide-dots" role="tablist" aria-label="شرائح الدرس">' + dots + '</div>' +
    '<div class="ts-ed-actions">' +
      (_tsSlideIdx > 0
        ? '<button type="button" class="ts-v95-ghost" onclick="tsSlideStep(-1)">السابق</button>'
        : '<button type="button" class="ts-v95-ghost" onclick="tsTriggerDontUnderstand()">لم أفهم — أعد بأسلوب آخر</button>') +
      (isLast
        ? '<button type="button" class="ts-v95-cta" onclick="tsStartPractice()">ابدأ أوراق التمارين ←</button>'
        : '<button type="button" class="ts-v95-cta" onclick="tsSlideStep(1)">التالي ←</button>') +
    '</div>' +
    (_tsSlideIdx > 0
      ? '<button type="button" class="ts-ed-help-link" onclick="tsTriggerDontUnderstand()">لم أفهم هذه الشريحة — أعد شرحها بأسلوب آخر</button>'
      : '') +
    _tsRenderRescuePanel(s) +
  '</section>';
}

function _tsRenderPracticeDeck(s) {
  var gate = _tsRenderAiGate(s, 'practice');
  if (gate) return gate;
  var deck = s.practiceDeck || [];
  var idx = Math.max(0, Math.min(deck.length - 1, Number(s.practiceIndex) || 0));
  s.practiceIndex = idx;
  var clearedCount = deck.filter(function (c) { return c.status === 'correct' || c.status === 'rescue_resolved'; }).length;
  var allDone = TeacherBrain.isPracticeCleared(s);
  var letters = ['أ', 'ب', 'ج', 'د', 'هـ'];

  var layers = deck.map(function (card, i) {
    var rel = i - idx;
    if (rel < -1 || rel > 2) return '';
    var isTop = rel === 0;
    var statusCls = card.status === 'correct' ? 'is-ok' : (card.status === 'wrong' ? 'is-err' : (card.status === 'rescue_resolved' ? 'is-rs' : ''));
    var depthStyle = '';
    if (rel === 1) depthStyle = 'transform:translate3d(0,12px,0) scale(0.96);opacity:0.78;z-index:2;pointer-events:none;';
    else if (rel === 2) depthStyle = 'transform:translate3d(0,22px,0) scale(0.92);opacity:0.46;z-index:1;pointer-events:none;';
    else if (rel === -1) depthStyle = 'transform:translate3d(-112%,0,0) rotate(-7deg);opacity:0;z-index:1;pointer-events:none;';
    else depthStyle = 'transform:translate3d(0,0,0) rotate(0deg);opacity:1;z-index:4;';

    var opts = Array.isArray(card.options) ? card.options : [];
    var statusLbl = card.status === 'correct' ? 'إجابة صحيحة ✓' : (card.status === 'rescue_resolved' ? 'معلّمة للمراجعة' : (card.status === 'wrong' ? 'أعد المحاولة' : (card.level || 'تمرين')));
    return '<article class="jmt-paper-sheet ts-v95-paper ' + statusCls + (isTop ? ' is-top' : '') + '" data-card-idx="' + i + '" style="' + depthStyle + '">' +
      '<div class="ts-p-head">' +
        '<span class="ts-p-tag">' + _tsEsc(statusLbl) + '</span>' +
        '<span class="ts-p-num" dir="ltr">' + (i + 1) + ' / ' + deck.length + '</span>' +
      '</div>' +
      '<div class="ts-p-q">' + _tsFormatRichText(card.question) + '</div>' +
      '<div class="ts-p-opts">' +
        opts.map(function (op, oi) {
          var chosen = card.chosenIndex === oi;
          var oc = chosen ? (oi === card.correctIndex ? 'ok' : 'bad') : '';
          return '<button type="button" class="ts-p-opt ' + oc + '" onclick="tsAnswerPractice(' + i + ',' + oi + ')">' +
            '<span class="ts-p-k">' + (letters[oi] || String.fromCharCode(65 + oi)) + '</span>' +
            '<span class="ts-p-t">' + _tsFormatRichText(op) + '</span>' +
          '</button>';
        }).join('') +
      '</div>' +
      (card.status === 'correct' ? '<div class="ts-p-fb">' + _tsFormatRichText(card.explanation || 'إجابة دقيقة.') + '</div>' : '') +
      '<div class="ts-p-foot">' +
        '<span>اسحب الورقة بإصبعك للتقليب</span>' +
        '<button type="button" class="ts-p-help" onclick="tsTriggerDontUnderstand()">لم أفهم؟</button>' +
      '</div>' +
    '</article>';
  }).join('');

  return '<section class="ts-ed-canvas ts-deck-canvas" aria-label="أوراق التمارين">' +
    '<div class="ts-ed-meta-row">' +
      '<span class="ts-ed-eyebrow">أوراق التمارين المتقلّبة</span>' +
      '<span class="ts-ed-chip live">' + clearedCount + ' / ' + deck.length + ' مكتملة</span>' +
    '</div>' +
    '<div class="ts-v95-stack" id="ts-deck-stack">' + layers + '</div>' +
    '<div class="ts-v95-deck-nav">' +
      '<button type="button" class="ts-v95-pill-btn" onclick="tsFlipCard(-1)"' + (idx <= 0 ? ' disabled' : '') + '>› السابقة</button>' +
      '<span dir="ltr">' + (idx + 1) + ' / ' + deck.length + '</span>' +
      '<button type="button" class="ts-v95-pill-btn" onclick="tsFlipCard(1)"' + (idx >= deck.length - 1 ? ' disabled' : '') + '>التالية ‹</button>' +
    '</div>' +
    _tsRenderRescuePanel(s) +
    '<div class="ts-ed-actions">' +
      '<button type="button" class="ts-v95-cta' + (allDone ? '' : ' is-locked') + '" onclick="tsGoDefend()">' +
        (allDone ? 'افتح بوابة الدفاع النشط ←' : ('أكمل الأوراق أولاً (' + clearedCount + '/' + deck.length + ')')) +
      '</button>' +
    '</div>' +
  '</section>';
}

function _tsRenderDefend(s) {
  var gate = _tsRenderAiGate(s, 'defend');
  if (gate) return gate;
  var d = s.defendData || {};
  var res = s.defenseResult;
  return '<section class="ts-ed-canvas">' +
    '<div class="ts-ed-meta-row">' +
      '<span class="ts-ed-eyebrow">بوابة الدفاع النشط</span>' +
      _tsRenderAiTag(d) +
    '</div>' +
    '<h2 class="ts-ed-question">' + _tsFormatRichText(d.prompt || 'اشرح الفكرة الجوهرية للوحدة بـ 2 إلى 3 جمل بأسلوبك الخاص.') + '</h2>' +
    '<button type="button" class="ts-def-voice-cta" onclick="tsToggleMic()">' +
      '<span class="ts-dvc-ico">' + _tsMicSvg() + '</span>' +
      '<span class="ts-dvc-txt"><b>دافع بصوتك مباشرةً</b><small>تحدّث بلهجتك الطبيعية وسيسمعك المعلّم ويقيّم فهمك فوراً</small></span>' +
    '</button>' +
    '<div class="ts-def-or"><span>أو اكتب دفاعك هنا</span></div>' +
    '<textarea id="ts-defend-in" class="ts-ed-textarea" rows="4" placeholder="اكتب شرحك المختصر بكلماتك الخاصة…" oninput="_tsDefenseText=this.value">' + _tsEsc(_tsDefenseText) + '</textarea>' +
    (res && res.feedback
      ? '<div class="ts-ed-def-fb ' + (res.passed ? 'ok' : 'warn') + '">' +
          '<b>' + _tsEsc(res.verdict || '') + ' · ' + (res.score || 0) + '%</b>' +
          '<p>' + _tsFormatRichText(res.feedback) + '</p>' +
          (res.transcript ? '<small>ما سمعه المعلّم: «' + _tsEsc(res.transcript) + '»</small>' : '') +
        '</div>'
      : '') +
    '<div class="ts-ed-actions">' +
      '<button type="button" class="ts-v95-cta" onclick="tsSubmitTextDefense()"' + (_tsBusy ? ' disabled' : '') + '>' + (_tsBusy ? 'المعلّم يقيّم فهمك…' : 'تقييم الدفاع وختم الوحدة') + '</button>' +
    '</div>' +
  '</section>';
}

function _tsRenderMastered(s) {
  var sc = (s.defenseResult && s.defenseResult.score) || 88;
  var nxt = s.tomorrowUnit;
  return '<section class="ts-ed-canvas ts-ed-mastered">' +
    '<span class="ts-mast-ico">' + _tsIcon('stat-trophy', 64, true) + '</span>' +
    '<span class="ts-ed-eyebrow ok">تم ختم الوحدة بنجاح</span>' +
    '<h2 class="ts-ed-title">' + _tsEsc(s.unit.title) + '</h2>' +
    '<p class="ts-ed-sub">أثبتّ فهمك الحقيقي بنتيجة <strong>' + sc + '%</strong>، وحُفظ تقدّمك في الذاكرة العابرة للمواد.</p>' +
    '<div class="ts-ed-next">' +
      '<small>' + (nxt ? 'الوحدة التالية / خطة الغد' : 'حالة المادة') + '</small>' +
      '<b>' + _tsEsc(nxt ? nxt.title : 'أنهيت جميع وحدات هذه المادة الحالية.') + '</b>' +
    '</div>' +
    '<div class="ts-ed-actions">' +
      '<button type="button" class="ts-v95-ghost" onclick="tsExitStage()">العودة للمواد</button>' +
      (nxt ? '<button type="button" class="ts-v95-cta" onclick="tsEnterSubject(\'' + _tsEsc(encodeURIComponent(s.subject)) + '\')">انتقل للوحدة التالية ←</button>' : '') +
    '</div>' +
  '</section>';
}

/* ---------- 6. استوديو الصوت الفاخر (Gemini Fluid Ribbon Wave) ---------- */
function _tsRenderLiveReplySheet() {
  if (_tsLiveReply && typeof _tsLiveReply === 'object') {
    var r = _tsLiveReply;
    return '<div class="ts-reply-sheet" role="region" aria-label="رد المعلّم الحي">' +
      '<div class="ts-rs-top">' +
        '<span class="ts-ed-chip live">المعلّم الذكي' + (r.source === 'gemini-audio' ? ' · استمع لصوتك' : '') + '</span>' +
        '<button type="button" class="ts-rs-x" onclick="tsCloseReply()" aria-label="إغلاق">✕</button>' +
      '</div>' +
      (r.heard ? '<div class="ts-rs-heard">«' + _tsEsc(r.heard) + '»</div>' : '') +
      (r.directAnswer ? '<div class="ts-rs-ans">' + _tsFormatRichText(r.directAnswer) + '</div>' : '') +
      (r.analogy ? '<div class="ts-rs-ana"><small>تشبيه يثبّت الفكرة</small><p>' + _tsFormatRichText(r.analogy) + '</p></div>' : '') +
      (r.formula ? '<div class="ts-ed-formula sm" dir="ltr">' + _tsFormatRichText(/\$\$|\$|\\\(|\\\[/.test(r.formula) ? r.formula : ('$$' + r.formula + '$$')) + '</div>' : '') +
      (r.nextTip ? '<p class="ts-rs-tip">' + _tsFormatRichText(r.nextTip) + '</p>' : '') +
    '</div>';
  }
  if (_tsQuickReply) {
    return '<div class="ts-reply-sheet">' +
      '<div class="ts-rs-top"><span class="ts-ed-chip live">المعلّم الذكي</span><button type="button" class="ts-rs-x" onclick="tsCloseReply()" aria-label="إغلاق">✕</button></div>' +
      '<div class="ts-rs-ans">' + _tsFormatRichText(_tsQuickReply) + '</div>' +
    '</div>';
  }
  return '';
}

function _tsRenderSensoryDock() {
  var replyHtml = _tsRenderLiveReplySheet();
  var noticeHtml = _tsNotice
    ? '<div class="ts-dock-toast"><span>' + _tsEsc(_tsNotice) + '</span><button type="button" onclick="_tsNotice=\'\';renderTeacherStage()" aria-label="إغلاق">✕</button></div>'
    : '';

  var body = '';
  if (_tsRec.active) {
    body =
      '<div class="ts-voice-sheet" role="region" aria-label="استوديو التسجيل الصوتي">' +
        '<div class="ts-vs-head">' +
          '<span class="ts-vs-live"><i class="ts-vs-dot"></i>المعلّم يستمع إليك…</span>' +
          '<span id="ts-rec-timer" class="ts-vs-timer" dir="ltr">00:00</span>' +
        '</div>' +
        '<canvas id="ts-fluid-wave" class="ts-fluid-wave" width="340" height="56" aria-label="موجة صوتية حية"></canvas>' +
        '<div class="ts-vs-acts">' +
          '<button type="button" class="ts-vs-cancel" onclick="tsCancelMic()">إلغاء</button>' +
          '<button type="button" class="ts-vs-send" onclick="tsToggleMic()">' +
            '<span>إرسال للمعلّم</span>' + _tsSendSvg() +
          '</button>' +
        '</div>' +
      '</div>';
  } else if (_tsAudioBusy) {
    body =
      '<div class="ts-voice-busy" aria-live="polite">' +
        '<span class="ts-mini-spin" aria-hidden="true"></span>' +
        '<span>المعلّم يستمع لصوتك ويصيغ الإجابة…</span>' +
      '</div>';
  } else {
    body =
      '<div class="ts-composer-pill">' +
        '<button type="button" id="ts-mic-btn" class="ts-cp-mic" onclick="tsToggleMic()" aria-label="تحدّث للمعلّم بالصوت">' +
          _tsMicSvg() +
        '</button>' +
        '<input type="text" id="ts-quick-in" class="ts-cp-in" placeholder="' + (_tsSession && _tsSession.stage === 'defend' ? 'اكتب دفاعك أو اضغط الميكروفون…' : 'اسأل المعلّم بالصوت أو الكتابة…') + '" onkeydown="if(event.key===\'Enter\')tsSendQuick()">' +
        '<button type="button" class="ts-cp-send" onclick="tsSendQuick()" aria-label="إرسال">' + _tsSendSvg() + '</button>' +
      '</div>';
  }

  return '<div class="ts-v95-dock' + (_tsRec.active ? ' is-rec' : '') + '" id="ts-sensory-dock">' +
    replyHtml +
    noticeHtml +
    body +
  '</div>';
}

function _tsStartFluidWave() {
  if (_tsRec.rafId) {
    try { cancelAnimationFrame(_tsRec.rafId); } catch (e) {}
    _tsRec.rafId = 0;
  }
  var phase = 0;
  var smoothAmp = 0.14;
  var timeBuf = null;

  function draw() {
    if (!_tsRec.active) return;
    var canvas = document.getElementById('ts-fluid-wave');
    if (canvas) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = canvas.getBoundingClientRect();
      var w = Math.max(200, Math.round(rect.width || 320));
      var h = Math.max(44, Math.round(rect.height || 56));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      var ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      var rms = 0.08;
      if (_tsRec.analyser) {
        if (!timeBuf || timeBuf.length !== _tsRec.analyser.fftSize) {
          timeBuf = new Uint8Array(_tsRec.analyser.fftSize);
        }
        _tsRec.analyser.getByteTimeDomainData(timeBuf);
        var sum = 0;
        for (var k = 0; k < timeBuf.length; k++) {
          var v = (timeBuf[k] - 128) / 128;
          sum += v * v;
        }
        rms = Math.sqrt(sum / timeBuf.length);
      }
      var targetAmp = Math.min(1, Math.max(0.14, rms * 4.2));
      smoothAmp = smoothAmp * 0.78 + targetAmp * 0.22;
      phase += 0.075 + smoothAmp * 0.06;

      var midY = h / 2;
      var layers = [
        { amp: 0.95, freq: 2.3, speed: 1.0, width: 2.6, c1: 'rgba(52,211,153,0.12)', c2: '#34D399', c3: 'rgba(52,211,153,0.12)' },
        { amp: 0.74, freq: 3.1, speed: 1.35, width: 2.2, c1: 'rgba(229,193,104,0.10)', c2: '#E5C168', c3: 'rgba(229,193,104,0.10)' },
        { amp: 0.48, freq: 4.2, speed: 1.75, width: 1.5, c1: 'rgba(167,243,208,0.08)', c2: '#A7F3D0', c3: 'rgba(167,243,208,0.08)' }
      ];

      for (var li = 0; li < layers.length; li++) {
        var L = layers[li];
        var grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, L.c1);
        grad.addColorStop(0.5, L.c2);
        grad.addColorStop(1, L.c3);
        ctx.strokeStyle = grad;
        ctx.lineWidth = L.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        var steps = 64;
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var x = t * w;
          var env = Math.sin(t * Math.PI);
          env = env * env;
          var y = midY + Math.sin(t * Math.PI * 2 * L.freq + phase * L.speed + li * 1.1) * (midY - 6) * smoothAmp * L.amp * env;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    _tsRec.rafId = requestAnimationFrame(draw);
  }
  _tsRec.rafId = requestAnimationFrame(draw);
}

/* ---------- 7. فيزياء السحب بالإصبع ---------- */
function _tsBindPracticeSwipe() {
  var stack = document.getElementById('ts-deck-stack');
  if (!stack || stack === _tsSwipeBoundEl) return;
  _tsSwipeBoundEl = stack;
  var startX = 0, startY = 0, dx = 0, dragging = false, lockedAxis = '';

  stack.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest('button')) return;
    var topCard = stack.querySelector('.ts-v95-paper.is-top');
    if (!topCard) return;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    dragging = true;
    lockedAxis = '';
    topCard.style.transition = 'none';
  });

  stack.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var mx = e.clientX - startX;
    var my = e.clientY - startY;
    if (!lockedAxis && (Math.abs(mx) > 10 || Math.abs(my) > 10)) {
      lockedAxis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
    }
    if (lockedAxis !== 'x') return;
    dx = mx;
    var topCard = stack.querySelector('.ts-v95-paper.is-top');
    if (topCard) {
      var rot = Math.max(-10, Math.min(10, dx / 22));
      topCard.style.transform = 'translate3d(' + dx + 'px,0,0) rotate(' + rot + 'deg)';
    }
  });

  function finishDrag() {
    if (!dragging) return;
    dragging = false;
    var topCard = stack.querySelector('.ts-v95-paper.is-top');
    if (topCard) topCard.style.transition = 'transform 0.28s cubic-bezier(.22,1,.36,1), opacity 0.25s ease';
    if (lockedAxis === 'x' && Math.abs(dx) > 58) {
      tsFlipCard(dx < 0 ? 1 : -1);
    } else if (topCard) {
      topCard.style.transform = 'translate3d(0,0,0) rotate(0deg)';
    }
    dx = 0;
    lockedAxis = '';
  }

  stack.addEventListener('pointerup', finishDrag);
  stack.addEventListener('pointercancel', finishDrag);
}

function _tsBindTeachSwipe() {
  var el = document.getElementById('ts-teach-swipe');
  if (!el || el === _tsSlideSwipeBoundEl) return;
  _tsSlideSwipeBoundEl = el;
  var sx = 0, sy = 0;
  el.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest('button, table, .ts-ed-mermaid')) return;
    sx = e.clientX;
    sy = e.clientY;
  });
  el.addEventListener('pointerup', function (e) {
    if (!sx) return;
    var dx = e.clientX - sx;
    var dy = e.clientY - sy;
    sx = 0; sy = 0;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      tsSlideStep(dx < 0 ? 1 : -1);
    }
  });
}

/* ---------- 8. المصيّر الرئيسي للمسرح ---------- */
function renderTeacherStage() {
  var view = document.getElementById('view');
  if (!view) return;

  if (_tsSession) {
    _tsSetImmersive(true);
    var stageHtml = '';
    if (_tsSession.stage === 'ambush') stageHtml = _tsRenderAmbush(_tsSession);
    else if (_tsSession.stage === 'teach') stageHtml = _tsRenderTeach(_tsSession);
    else if (_tsSession.stage === 'practice') stageHtml = _tsRenderPracticeDeck(_tsSession);
    else if (_tsSession.stage === 'defend') stageHtml = _tsRenderDefend(_tsSession);
    else stageHtml = _tsRenderMastered(_tsSession);

    view.classList.add('ts-in-stage');
    view.innerHTML =
      '<div class="ts-v95-immersive" id="ts-immersive-root">' +
        _tsRenderTopHud(_tsSession) +
        '<div class="ts-v95-main" id="ts-stage-body">' + stageHtml + '</div>' +
        (_tsSession.stage !== 'mastered' ? _tsRenderSensoryDock() : '') +
      '</div>';

    if (_tsSession.stage === 'practice') _tsBindPracticeSwipe();
    if (_tsSession.stage === 'teach') _tsBindTeachSwipe();
    if (_tsRec.active) _tsStartFluidWave();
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

/* ---------- 9. التحكم بالجلسة والمراحل والإنقاذ والصوت ---------- */
async function _tsHydrateStageAsync(stage) {
  if (!_tsSession) return;
  var curId = _tsSession.id;
  _tsBusy = true;
  _tsLastError = '';
  _tsStageState[stage] = 'loading';
  renderTeacherStage();
  try {
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, stage);
    if (!_tsSession || _tsSession.id !== curId) return;
    if (res && res.source === 'gemini') {
      if (stage === 'ambush') _tsSession.ambushData = res;
      else if (stage === 'teach') {
        _tsSession.teachData = res;
        _tsSlideIdx = 0;
      } else if (stage === 'practice' && Array.isArray(res.cards)) {
        _tsSession.practiceDeck = res.cards.map(function (c) {
          return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, resolvedByRescue: false });
        });
        _tsSession.practiceIndex = 0;
      } else if (stage === 'defend') _tsSession.defendData = res;
      _tsStageState[stage] = 'ready';
      _tsLastError = '';
      _tsPersist();
    } else if (res && res.offline) {
      _tsStageState[stage] = 'offline';
      _tsLastError = res.fallbackReason || 'لا يوجد اتصال بالإنترنت.';
    } else {
      _tsStageState[stage] = 'error';
      _tsLastError = (res && res.fallbackReason) || 'تعذّر الاتصال بالمعلّم الذكي.';
    }
  } catch (e) {
    _tsStageState[stage] = 'error';
    _tsLastError = (e && e.message) || 'خطأ غير متوقع أثناء الاتصال بالذكاء الاصطناعي.';
  }
  _tsBusy = false;
  if (_tsSession && _tsSession.id === curId) renderTeacherStage();
}

function tsRetryStage() {
  if (!_tsSession) return;
  _tsHydrateStageAsync(_tsSession.stage);
}

function tsEnterSubject(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  _tsNotice = '';
  _tsQuickReply = '';
  _tsDefenseText = '';
  _tsStageState = {};
  _tsLastError = '';
  _tsRescueState = 'idle';
  _tsRescueErr = '';
  _tsLiveReply = null;
  _tsSlideIdx = 0;
  var res = TeacherBrain.startSession(getData(), subj);
  if (!res.ok) {
    if (typeof toast === 'function') toast(res.reason || 'أضف أول محاضرة لهذه المادة أولاً.');
    tsAddLectureFor(encSubj);
    return;
  }
  _tsSession = res.session;
  _tsPersist();
  renderTeacherStage();
  _tsHydrateStageAsync(_tsSession.stage);
}

function tsAddLectureFor(encSubj) {
  var subj = decodeURIComponent(encSubj || '');
  _tsSetImmersive(false);
  if (typeof lecForm === 'function') lecForm(null, subj);
  else if (typeof go === 'function') go('lec');
}

function tsExitStage() {
  _tsStopAudioCleanup();
  _tsSession = null;
  _tsBusy = false;
  _tsAudioBusy = false;
  _tsNotice = '';
  _tsQuickReply = '';
  _tsLiveReply = null;
  _tsRescueState = 'idle';
  _tsSetImmersive(false);
  renderTeacherStage();
}

function tsGoSettings() {
  tsExitStage();
  if (typeof go === 'function') go('set');
}

function tsSlideStep(delta) {
  if (!_tsSession || _tsSession.stage !== 'teach') return;
  var slides = _tsBuildTeachSlides(_tsSession);
  var next = Math.max(0, Math.min(slides.length - 1, _tsSlideIdx + Number(delta || 0)));
  if (next === _tsSlideIdx) return;
  _tsSlideIdx = next;
  _tsRescueState = 'idle';
  _tsSession.rescueActive = false;
  renderTeacherStage();
  var main = document.getElementById('ts-stage-body');
  if (main) main.scrollTop = 0;
}

function tsSlideGo(idx) {
  if (!_tsSession || _tsSession.stage !== 'teach') return;
  var slides = _tsBuildTeachSlides(_tsSession);
  _tsSlideIdx = Math.max(0, Math.min(slides.length - 1, Number(idx) || 0));
  renderTeacherStage();
}

function tsCloseReply() {
  _tsLiveReply = null;
  _tsQuickReply = '';
  renderTeacherStage();
}

function _tsBuildRescueIssue(note, chosenOpt) {
  var s = _tsSession;
  if (!s) return { note: note || '' };
  var issue = { stage: s.stage, note: note || '', chosenOption: chosenOpt || '' };
  if (s.stage === 'ambush' && s.ambushData) {
    issue.question = s.ambushData.question || '';
    issue.concept = s.ambushData.concept || s.unit.title;
    var opts = Array.isArray(s.ambushData.options) ? s.ambushData.options : [];
    issue.correctOption = opts[s.ambushData.correctIndex] || s.ambushData.modelAnswer || '';
  } else if (s.stage === 'practice' && Array.isArray(s.practiceDeck)) {
    var card = s.practiceDeck[s.practiceIndex || 0];
    if (card) {
      issue.question = card.question || '';
      issue.concept = card.concept || s.unit.title;
      var copts = Array.isArray(card.options) ? card.options : [];
      issue.correctOption = copts[card.correctIndex] || card.explanation || '';
    }
  } else if (s.teachData) {
    var slides = _tsBuildTeachSlides(s);
    var curSlide = slides[_tsSlideIdx] || {};
    issue.concept = curSlide.title || s.teachData.title || s.unit.title;
    issue.question = 'شريحة الشرح: ' + issue.concept;
    issue.summary = s.teachData.summary || '';
  }
  return issue;
}

async function _tsHydrateRescueAsync(issue) {
  if (!_tsSession || !_tsSession.rescueActive) return;
  var curId = _tsSession.id;
  var lv = _tsSession.rescueLevel || 1;
  _tsLastRescueIssue = Object.assign({}, issue || {}, { level: lv });
  _tsRescueState = 'loading';
  _tsRescueErr = '';
  renderTeacherStage();
  try {
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, 'rescue', _tsLastRescueIssue);
    if (!_tsSession || _tsSession.id !== curId || !_tsSession.rescueActive) return;
    if (res && res.source === 'gemini') {
      _tsSession.rescueData = Object.assign({}, res, { level: lv, source: 'gemini' });
      _tsRescueState = 'ready';
      _tsRescueErr = '';
      _tsPersist();
    } else if (res && res.offline) {
      _tsRescueState = 'offline';
      _tsRescueErr = res.fallbackReason || '';
    } else {
      _tsRescueState = 'error';
      _tsRescueErr = (res && res.fallbackReason) || 'تعذّر جلب الشرح البديل من Gemini.';
    }
  } catch (e) {
    _tsRescueState = 'error';
    _tsRescueErr = (e && e.message) || 'خطأ غير متوقع أثناء جلب الشرح البديل.';
  }
  if (_tsSession && _tsSession.id === curId) renderTeacherStage();
}

function tsRetryRescue() {
  if (!_tsSession || !_tsSession.rescueActive) return;
  _tsHydrateRescueAsync(_tsLastRescueIssue || _tsBuildRescueIssue('إعادة طلب الشرح البديل'));
}

function tsSubmitAmbush(idx) {
  if (!_tsSession) return;
  var opts = (_tsSession.ambushData && Array.isArray(_tsSession.ambushData.options)) ? _tsSession.ambushData.options : [];
  var chosenTxt = opts[idx] || '';
  var r = TeacherBrain.submitAmbushAnswer(getData(), _tsSession, idx);
  _tsPersist();
  if (r && r.passed) {
    _tsRescueState = 'idle';
    _tsSlideIdx = 0;
    renderTeacherStage();
    _tsHydrateStageAsync('teach');
  } else {
    _tsHydrateRescueAsync(_tsBuildRescueIssue('أخطأ الطالب في كمين الاسترجاع واختار: ' + chosenTxt, chosenTxt));
  }
}

function tsStartPractice() {
  if (!_tsSession) return;
  _tsRescueState = 'idle';
  var r = TeacherBrain.advanceFromTeach(getData(), _tsSession);
  if (!r.ok) return;
  _tsPersist();
  renderTeacherStage();
  _tsHydrateStageAsync('practice');
}

function tsFlipCard(delta) {
  if (!_tsSession || _tsSession.stage !== 'practice') return;
  var next = Math.max(0, Math.min(_tsSession.practiceDeck.length - 1, _tsSession.practiceIndex + Number(delta || 0)));
  _tsSession.practiceIndex = next;
  renderTeacherStage();
}

function tsAnswerPractice(cardIdx, optIdx) {
  if (!_tsSession) return;
  var card = Array.isArray(_tsSession.practiceDeck) ? _tsSession.practiceDeck[cardIdx] : null;
  var chosenTxt = (card && Array.isArray(card.options) && card.options[optIdx]) || '';
  var r = TeacherBrain.answerPracticeCard(getData(), _tsSession, cardIdx, optIdx);
  _tsPersist();
  if (r && r.correct) {
    _tsRescueState = 'idle';
    renderTeacherStage();
    if (cardIdx < _tsSession.practiceDeck.length - 1) {
      setTimeout(function () {
        if (_tsSession && _tsSession.stage === 'practice' && _tsSession.practiceIndex === cardIdx) tsFlipCard(1);
      }, 750);
    }
  } else {
    _tsHydrateRescueAsync(_tsBuildRescueIssue('أخطأ الطالب في التمرين واختار: ' + chosenTxt, chosenTxt));
  }
}

function tsTriggerDontUnderstand() {
  if (!_tsSession) return;
  TeacherBrain.triggerDontUnderstand(getData(), _tsSession, 'طلب الطالب شرحاً بأسلوب بديل');
  _tsPersist();
  _tsHydrateRescueAsync(_tsBuildRescueIssue('ضغط الطالب: لم أفهم — أعد بأسلوب آخر'));
}

function tsDismissRescue() {
  if (!_tsSession) return;
  _tsRescueState = 'idle';
  _tsRescueErr = '';
  TeacherBrain.dismissRescue(_tsSession);
  if (_tsSession.stage === 'ambush' && _tsSession.ambushPassed) {
    _tsSession.stage = 'teach';
    _tsSession.rescueLevel = 0;
    _tsSlideIdx = 0;
    _tsPersist();
    renderTeacherStage();
    _tsHydrateStageAsync('teach');
    return;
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
  _tsNotice = '';
  _tsRescueState = 'idle';
  _tsPersist();
  renderTeacherStage();
  _tsHydrateStageAsync('defend');
}

async function tsSubmitTextDefense() {
  if (!_tsSession || _tsBusy) return;
  var ta = document.getElementById('ts-defend-in');
  var txt = (ta ? ta.value : _tsDefenseText).trim();
  _tsDefenseText = txt;
  _tsBusy = true;
  renderTeacherStage();
  var ev = await TeacherBrain.evaluateTextDefense(getData(), _tsSession, txt);
  _tsBusy = false;
  TeacherBrain.submitDefense(getData(), _tsSession, ev);
  _tsPersist();
  renderTeacherStage();
}

async function tsSendQuick() {
  var inp = document.getElementById('ts-quick-in');
  var txt = inp ? inp.value.trim() : '';
  if (!txt || !_tsSession) return;
  if (inp) inp.value = '';
  if (_tsSession.stage === 'defend') {
    _tsDefenseText = txt;
    await tsSubmitTextDefense();
    return;
  }
  _tsLiveReply = null;
  _tsQuickReply = 'المعلّم الذكي يفكّر في سؤالك…';
  _tsNotice = '';
  renderTeacherStage();
  var res = (typeof TeacherBrain.askTeacherLive === 'function')
    ? await TeacherBrain.askTeacherLive(getData(), _tsSession, { text: txt })
    : { ok: false, reason: 'دالة الحوار الحي غير متوفرة.' };
  if (res && res.ok) {
    _tsQuickReply = '';
    _tsLiveReply = res;
  } else {
    _tsQuickReply = '';
    _tsNotice = (res && res.reason) || 'تعذّر الحصول على ردّ الآن.';
  }
  renderTeacherStage();
}

function tsCancelMic() {
  if (!_tsRec.active) return;
  _tsRec.cancelled = true;
  var mr = _tsRec.mr;
  if (mr && mr.state !== 'inactive') {
    try { mr.stop(); } catch (e) { _tsStopAudioCleanup(); _tsRec.cancelled = false; renderTeacherStage(); }
  } else {
    _tsStopAudioCleanup();
    _tsRec.cancelled = false;
    renderTeacherStage();
  }
}

async function tsToggleMic() {
  if (!_tsSession) return;
  if (_tsRec.active) {
    _tsRec.cancelled = false;
    var mr = _tsRec.mr;
    if (mr && mr.state !== 'inactive') {
      try { mr.stop(); } catch (e) { _tsStopAudioCleanup(); renderTeacherStage(); }
    } else {
      _tsStopAudioCleanup();
      renderTeacherStage();
    }
    return;
  }
  var online = (typeof isNetworkOnline === 'function') ? isNetworkOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false);
  var hasKey = false;
  try { hasKey = Boolean(localStorage.getItem('JMT_K_gemini') && localStorage.getItem('JMT_K_gemini').trim()); } catch (e) {}
  if (!online || !hasKey) {
    _tsNotice = !online
      ? 'لا يوجد اتصال بالإنترنت — اكتب سؤالك في الخانة النصية.'
      : 'التسجيل الصوتي يتطلب مفتاح Gemini في «حسابي».';
    renderTeacherStage();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    _tsNotice = 'الميكروفون غير مدعوم على هذا المتصفح — استخدم الكتابة.';
    renderTeacherStage();
    return;
  }
  try {
    var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    var preferred = (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm;codecs=opus'))
      ? 'audio/webm;codecs=opus'
      : ((MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/webm'))
        ? 'audio/webm'
        : ((MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/mp4')) ? 'audio/mp4' : ''));
    var recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
    _tsRec.stream = stream;
    _tsRec.mr = recorder;
    _tsRec.chunks = [];
    _tsRec.cancelled = false;
    _tsRec.mimeType = (preferred || recorder.mimeType || 'audio/webm').split(';')[0];
    _tsRec.startedAt = Date.now();
    _tsRec.active = true;
    _tsNotice = '';

    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        _tsRec.audioCtx = new AC();
        var src = _tsRec.audioCtx.createMediaStreamSource(stream);
        _tsRec.analyser = _tsRec.audioCtx.createAnalyser();
        _tsRec.analyser.fftSize = 256;
        _tsRec.analyser.smoothingTimeConstant = 0.82;
        src.connect(_tsRec.analyser);
      }
    } catch (ae) {}

    recorder.ondataavailable = function (ev) {
      if (ev && ev.data && ev.data.size > 0) _tsRec.chunks.push(ev.data);
    };
    recorder.onstop = async function () {
      var wasCancelled = Boolean(_tsRec.cancelled);
      var blob = new Blob(_tsRec.chunks, { type: _tsRec.mimeType });
      var mime = _tsRec.mimeType;
      _tsStopAudioCleanup();
      _tsRec.cancelled = false;
      if (wasCancelled || !blob.size) {
        _tsNotice = '';
        renderTeacherStage();
        return;
      }
      _tsAudioBusy = true;
      _tsNotice = '';
      renderTeacherStage();

      if (_tsSession && _tsSession.stage === 'defend') {
        var evRes = await TeacherBrain.evaluateAudioResponse(blob, mime, {
          subject: _tsSession.subject || '',
          unitTitle: (_tsSession.unit && _tsSession.unit.title) || '',
          prompt: (_tsSession.defendData && _tsSession.defendData.prompt) || '',
          keyTerms: (_tsSession.unit && _tsSession.unit.keyTerms) || [],
          unitText: (_tsSession.unit && _tsSession.unit.text) || ''
        });
        _tsAudioBusy = false;
        if (!evRes.ok) {
          _tsNotice = evRes.reason || 'تعذّر تحليل الصوت — جرّب الكتابة.';
        } else {
          TeacherBrain.submitDefense(getData(), _tsSession, evRes);
          _tsPersist();
        }
        renderTeacherStage();
        return;
      }

      var liveRes = (typeof TeacherBrain.askTeacherLive === 'function')
        ? await TeacherBrain.askTeacherLive(getData(), _tsSession, { audioBlob: blob, mimeType: mime })
        : { ok: false, reason: 'دالة الحوار الصوتي غير متوفرة.' };
      _tsAudioBusy = false;
      if (liveRes && liveRes.ok) {
        _tsQuickReply = '';
        _tsLiveReply = liveRes;
      } else {
        _tsNotice = (liveRes && liveRes.reason) || 'تعذّر تحليل الصوت الآن.';
      }
      renderTeacherStage();
    };
    recorder.start(150);
    _tsRec.timerId = setInterval(function () {
      var tm = document.getElementById('ts-rec-timer');
      if (tm) tm.textContent = _tsFormatTime(Date.now() - _tsRec.startedAt);
    }, 250);
    renderTeacherStage();
  } catch (err) {
    _tsStopAudioCleanup();
    _tsNotice = 'تعذّر الوصول للميكروفون — تحقّق من إذن الميكروفون أو اكتب سؤالك.';
    renderTeacherStage();
  }
}

if (typeof window !== 'undefined') {
  window.renderTeacherStage = renderTeacherStage;
  window.tsEnterSubject = tsEnterSubject;
  window.tsAddLectureFor = tsAddLectureFor;
  window.tsExitStage = tsExitStage;
  window.tsGoSettings = tsGoSettings;
  window.tsSlideStep = tsSlideStep;
  window.tsSlideGo = tsSlideGo;
  window.tsCloseReply = tsCloseReply;
  window.tsSubmitAmbush = tsSubmitAmbush;
  window.tsStartPractice = tsStartPractice;
  window.tsFlipCard = tsFlipCard;
  window.tsAnswerPractice = tsAnswerPractice;
  window.tsTriggerDontUnderstand = tsTriggerDontUnderstand;
  window.tsDismissRescue = tsDismissRescue;
  window.tsRetryRescue = tsRetryRescue;
  window.tsRetryStage = tsRetryStage;
  window.tsGoDefend = tsGoDefend;
  window.tsSubmitTextDefense = tsSubmitTextDefense;
  window.tsSendQuick = tsSendQuick;
  window.tsToggleMic = tsToggleMic;
  window.tsCancelMic = tsCancelMic;
}
