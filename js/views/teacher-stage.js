/* ============================================================================
   مسرح المعلّم الحي (TeacherStage) — v92
   - وضع الإحاطة والانطلاق: بطاقة قيادة المعلّم العليا + بطاقات المواد الـ 3D
   - وضع مسرح الحصة الحي: البوابات الـ 5 + KaTeX/Mermaid أوفلاين + رزمة الأوراق
     الجامعية المتقلّبة بالإصبع (Pointer Events) + شريط الحواس الصوتي الاختياري
   - ممنوع أي نطق آلي تلقائي (speechSynthesis)؛ الميكروفون يلتقط صوت الطالب لـ Gemini فقط
   ============================================================================ */
var _tsSession = null;
var _tsBusy = false;
var _tsNotice = '';
var _tsQuickReply = '';
var _tsDefenseText = '';
var _tsRec = {
  active: false,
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
  if (isStop) {
    return '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="3"/></svg>';
  }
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
  if (_tsRec.mr && _tsRec.mr.state !== 'inactive') {
    try { _tsRec.mr.onstop = null; _tsRec.mr.stop(); } catch (e) {}
  }
  if (_tsRec.stream) {
    try { _tsRec.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    _tsRec.stream = null;
  }
  if (_tsRec.audioCtx) {
    try { _tsRec.audioCtx.close(); } catch (e) {}
    _tsRec.audioCtx = null;
  }
  _tsRec.mr = null;
  _tsRec.analyser = null;
  _tsRec.active = false;
  _tsRec.chunks = [];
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
  if (typeof persistData === 'function') {
    try { persistData(); } catch (e) {}
  }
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

function _tsSyncTopbar() {
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب', localOnly: true };
  var syncTxt = u.localOnly ? 'محلي' : (STATE.syncState === 'syncing' ? 'يزامن…' : (STATE.syncState === 'offline' ? 'غير متصل' : (STATE.syncState === 'synced' ? 'متزامن' : 'سحابي')));
  var syncCls = (u.localOnly || STATE.syncState === 'offline') ? 'warn' : 'ok';
  if (typeof setTopbar !== 'function') return;
  if (_tsSession) {
    setTopbar(
      _tsSession.subject,
      (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('tsExitStage()', 'المعلّم') : '<button type="button" class="jmt-back-btn" onclick="tsExitStage()">رجوع</button>'),
      '<span class="chip ' + syncCls + '"><i class="sdot"></i>' + syncTxt + '</span>'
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

/* ---------- وضع 1: الإحاطة والانطلاق ---------- */
function _tsRenderBriefing(d) {
  var subjs = _tsAllSubjects();
  var u = (typeof STATE !== 'undefined' && STATE.user) || { name: 'طالب' };
  var firstName = String(u.name || 'طالب').split(' ')[0];
  var br = TeacherBrain.getBriefing(d, subjs);
  var greeting = 'مرحباً يا ' + _tsEsc(firstName);
  var statText = br.todayCompletedCount > 0
    ? ('أنجزت اليوم ' + _tsArCount(br.todayCompletedCount, 'وحدة واحدة', 'وحدتين', 'وحدات', 'وحدة'))
    : 'لم تُختم وحدة اليوم بعد';

  var cmdHtml =
    '<section class="ts-brief-card" aria-label="إحاطة المعلّم">' +
      '<img class="ts-brief-art" src="./assets/art/hero-sanctuary.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<div class="ts-brief-scrim">' +
        '<div class="ts-brief-top">' +
          '<span class="ts-brief-ava" aria-hidden="true">' + _tsIcon('avatar-student', 52, true) + '</span>' +
          '<div class="ts-brief-meta">' +
            '<span class="ts-kicker">' + _tsIcon('brand-logo', 18, true) + '<span>إحاطة المعلّم</span></span>' +
            '<h2>' + greeting + '</h2>' +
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
        '<p>أضف أول مادة ومحاضرة من مساحة «موادي»، وسيقسّمها المعلّم فوراً إلى وحدات وحصص متتابعة.</p>' +
        '<button type="button" class="ts-cta-btn" onclick="go(\'lec\')">إضافة مادة ومحاضرة</button>' +
      '</div>';
  } else {
    cardsHtml = '<div class="ts-sec-hd"><b>موادك الدراسية</b><span>' + _tsArCount(br.overviews.length, 'مادة واحدة', 'مادتان', 'مواد', 'مادة') + '</span></div>' +
      '<div class="ts-subj-list">' +
      br.overviews.map(function (ov) {
        var icoKey = (typeof resolveSubjectIcon === 'function') ? resolveSubjectIcon(ov.subject) : 'subj-general';
        var enc = (typeof ea === 'function') ? ea(ov.subject) : encodeURIComponent(ov.subject);
        var weakBadge = ov.pendingWeakCount > 0
          ? '<span class="ts-badge warn">' + _tsArCount(ov.pendingWeakCount, 'نقطة مراجعة واحدة', 'نقطتا مراجعة', 'نقاط مراجعة', 'نقطة مراجعة') + '</span>'
          : (ov.completedCount > 0 ? '<span class="ts-badge ok">' + ov.completedCount + '/' + Math.max(1, ov.totalUnits) + ' مُتقنة</span>' : '<span class="ts-badge">بداية جديدة</span>');
        var stopLine = ov.lastStoppedUnitTitle ? _tsEsc(ov.lastStoppedUnitTitle) : 'لم تبدأ بعد';
        var todayLine = ov.todayUnit ? _tsEsc(ov.todayUnit.title) : 'أضف أول محاضرة';
        var tmrLine = ov.tomorrowUnit ? _tsEsc(ov.tomorrowUnit.title) : (ov.hasContent ? 'مراجعة ختامية' : '—');
        var cta = ov.hasContent
          ? '<button type="button" class="ts-cta-btn" onclick="tsEnterSubject(\'' + enc + '\')"><span>ادخل الحصة مع المعلّم</span></button>'
          : '<button type="button" class="ts-sec-btn" onclick="tsAddLectureFor(\'' + enc + '\')">+ أضف أول محاضرة للمادة</button>';
        var pct = ov.totalUnits ? Math.round((ov.completedCount / ov.totalUnits) * 100) : 0;

        return '<article class="ts-subj-card">' +
          '<div class="ts-sc-head">' +
            '<span class="ts-sc-ico">' + _tsIcon(icoKey, 48, true) + '</span>' +
            '<div class="ts-sc-ttl"><b>' + _tsEsc(ov.subject) + '</b><small>' + (ov.hasContent ? _tsArCount(ov.totalUnits, 'وحدة واحدة', 'وحدتان', 'وحدات', 'وحدة') : 'بلا محاضرات بعد') + '</small></div>' +
            weakBadge +
          '</div>' +
          '<div class="ts-sc-track"><i style="width:' + pct + '%"></i></div>' +
          '<div class="ts-sc-plan">' +
            '<div><small>أين توقّفنا</small><b>' + stopLine + '</b></div>' +
            '<div><small>وحدة اليوم</small><b>' + todayLine + '</b></div>' +
            '<div><small>خطة الغد</small><b>' + tmrLine + '</b></div>' +
          '</div>' +
          cta +
        '</article>';
      }).join('') +
      '</div>';
  }

  return '<div class="ts-shell ts-brief-mode">' + cmdHtml + cardsHtml + '</div>';
}

/* ---------- وضع 2: مسرح الحصة الحي ---------- */
function _tsStageRail(curStage) {
  var steps = [
    ['ambush', 'كمين'],
    ['teach', 'شرح'],
    ['practice', 'تمارين'],
    ['defend', 'دفاع'],
    ['mastered', 'ختم']
  ];
  var curIdx = steps.findIndex(function (s) { return s[0] === curStage; });
  if (curIdx < 0) curIdx = 0;
  return '<div class="ts-rail" role="list" aria-label="مراحل الحصة">' +
    steps.map(function (s, i) {
      var cls = i < curIdx ? 'done' : (i === curIdx ? 'cur' : '');
      return '<div class="ts-rail-step ' + cls + '" role="listitem"><i class="ts-r-dot">' + (i < curIdx ? '✓' : (i + 1)) + '</i><span>' + s[1] + '</span></div>';
    }).join('') +
  '</div>';
}

function _tsFormatRichText(txt, opts) {
  opts = opts || {};
  var s = String(txt || '');
  if (!s) return '';
  if (opts.inlineOnly) {
    s = s.replace(/\$\$([\s\S]*?)\$\$/g, function (_, m) { return '$' + m.trim() + '$'; });
  }
  return _tsEsc(s);
}

function _tsRenderRescuePanel(s) {
  if (!s.rescueActive || !s.rescueData) return '';
  var r = s.rescueData;
  var lv = Number(r.level || s.rescueLevel || 1);
  var body = '';
  if (lv === 1) {
    body =
      (r.whyWrong ? '<p class="ts-rs-why"><b>سبب الخطأ:</b> ' + _tsFormatRichText(r.whyWrong) + '</p>' : '') +
      (r.analogy ? '<p class="ts-rs-ana"><b>تشبيه واقعي:</b> ' + _tsFormatRichText(r.analogy) + '</p>' : '') +
      '<p class="ts-rs-prompt">' + _tsEsc(r.prompt || 'أعد المحاولة الآن بناءً على هذا التشبيه.') + '</p>';
  } else if (lv === 2) {
    var stList = Array.isArray(r.steps) ? r.steps : [];
    body =
      '<ol class="ts-rs-steps">' + stList.map(function (st) { return '<li>' + _tsFormatRichText(st) + '</li>'; }).join('') + '</ol>' +
      '<p class="ts-rs-prompt">' + _tsEsc(r.prompt || 'استنتج الإجابة من الخطوتين ثم أعد الاختيار.') + '</p>';
  } else {
    body =
      '<div class="ts-rs-sol"><b>الحل التشريحي الكامل:</b><p>' + _tsFormatRichText(r.fullSolution || '') + '</p></div>' +
      '<div class="ts-rs-flag">' + _tsEsc(r.takeaway || 'تم تسجيل المفهوم في نقاط المراجعة ليظهر في كمين الغد.') + '</div>';
  }
  return '<aside class="ts-rescue-card lv-' + lv + '" role="region" aria-label="التوضيح البديل">' +
    '<div class="ts-rs-hd">' +
      '<span class="ts-rs-badge">المستوى ' + lv + ' من 3</span>' +
      '<b>' + _tsEsc(r.title || 'توضيح بديل') + '</b>' +
    '</div>' +
    body +
    '<div class="ts-rs-acts">' +
      (lv < 3 ? '<button type="button" class="ts-sec-btn sm" onclick="tsTriggerDontUnderstand()">ما زلت لم أفهم — المستوى التالي</button>' : '') +
      '<button type="button" class="ts-cta-btn sm" onclick="tsDismissRescue()">' + (lv >= 3 ? 'متابعة بعد التوضيح' : 'أعد المحاولة الآن') + '</button>' +
    '</div>' +
  '</aside>';
}

var _tsStageState = {};
var _tsLastError = '';

function _tsRenderAiGate(s, stage) {
  var st = _tsStageState[stage] || '';
  if (st === 'loading') {
    return '<section class="ts-stage-card ts-ai-loading" aria-live="polite">' +
      '<div class="ts-ai-spinner" aria-hidden="true"></div>' +
      '<h3>المعلّم الذكي يُعدّ الحصة الآن…</h3>' +
      '<p class="ts-lead">يحلّل «' + _tsEsc((s && s.unit && s.unit.title) || '') + '» ليبني شرحاً تشريحياً وتمارين جامعية مخصّصة لك.</p>' +
    '</section>';
  }
  if (st === 'error') {
    return '<section class="ts-stage-card ts-ai-error-card" role="alert">' +
      '<div class="ts-sc-kicker warn">توقّف المعلّم الذكي — لا قوالب وهمية</div>' +
      '<h3>تعذّر الاتصال بعقل الذكاء الاصطناعي</h3>' +
      '<p class="ts-err-detail">' + _tsEsc(_tsLastError || 'خطأ غير معروف أثناء الاتصال بـ Gemini.') + '</p>' +
      '<div class="ts-stage-acts">' +
        '<button type="button" class="ts-cta-btn" onclick="tsRetryStage()">إعادة المحاولة الآن</button>' +
        '<button type="button" class="ts-sec-btn" onclick="go(\'set\')">فحص المفتاح في حسابي</button>' +
      '</div>' +
    '</section>';
  }
  return '';
}

function _tsRenderAiBadge(payload) {
  if (payload && payload.source === 'gemini') {
    return '<span class="ts-ai-live-badge">المعلّم الذكي · ' + _tsEsc(payload.model || 'Gemini') + '</span>';
  }
  if (_tsStageState[_tsSession && _tsSession.stage] === 'offline') {
    return '<span class="ts-ai-live-badge warn">وضع عدم الاتصال (محتوى محلي)</span>';
  }
  return '';
}

function _tsRenderDynamicBlocks(blocks) {
  if (!Array.isArray(blocks) || !blocks.length) return '';
  return '<div class="ts-dyn-blocks">' + blocks.map(function (b) {
    if (!b || typeof b !== 'object') return '';
    var type = String(b.type || 'concept').toLowerCase();
    var hd = b.heading ? '<h4>' + _tsEsc(b.heading) + '</h4>' : '';
    if (type === 'comparison' && Array.isArray(b.rows) && b.rows.length) {
      var headers = Array.isArray(b.headers) ? b.headers : [];
      return '<div class="ts-dyn-block is-comparison">' + hd +
        '<div class="ts-dyn-table-wrap"><table class="ts-dyn-table">' +
          (headers.length ? '<thead><tr>' + headers.map(function (h) { return '<th>' + _tsFormatRichText(h) + '</th>'; }).join('') + '</tr></thead>' : '') +
          '<tbody>' + b.rows.map(function (row) {
            var cells = Array.isArray(row) ? row : [row];
            return '<tr>' + cells.map(function (c) { return '<td>' + _tsFormatRichText(c) + '</td>'; }).join('') + '</tr>';
          }).join('') + '</tbody>' +
        '</table></div></div>';
    }
    if (type === 'steps' && Array.isArray(b.items) && b.items.length) {
      return '<div class="ts-dyn-block is-steps">' + hd +
        '<ol class="ts-dyn-steps">' + b.items.map(function (it) {
          return '<li>' + _tsFormatRichText(it) + '</li>';
        }).join('') + '</ol></div>';
    }
    if (type === 'analogy') {
      return '<div class="ts-dyn-block is-analogy">' + hd + '<p>' + _tsFormatRichText(b.body || '') + '</p></div>';
    }
    return '<div class="ts-dyn-block is-concept">' + hd + '<p>' + _tsFormatRichText(b.body || '') + '</p></div>';
  }).join('') + '</div>';
}

function _tsRenderAmbush(s) {
  var gate = _tsRenderAiGate(s, 'ambush');
  if (gate) return gate;
  var a = s.ambushData || {};
  var opts = Array.isArray(a.options) ? a.options : [];
  return '<section class="ts-stage-card">' +
    '<div class="ts-sc-toprow"><span class="ts-sc-kicker warn">البوابة 1 · كمين الاسترجاع</span>' + _tsRenderAiBadge(a) + '</div>' +
    '<h3>' + _tsFormatRichText(a.question || 'استرجع الفكرة السابقة قبل البدء.', { inlineOnly: true }, { inlineOnly: true }) + '</h3>' +
    '<p class="ts-sc-note">اجتز هذا الفحص السريع لفتح شرح وحدة اليوم.</p>' +
    '<div class="ts-opts">' +
      opts.map(function (op, i) {
        return '<button type="button" class="ts-opt-btn" onclick="tsSubmitAmbush(' + i + ')">' +
          '<span class="ts-opt-k">' + String.fromCharCode(65 + i) + '</span>' +
          '<span>' + _tsFormatRichText(op, { inlineOnly: true }, { inlineOnly: true }) + '</span>' +
        '</button>';
      }).join('') +
    '</div>' +
    '<button type="button" class="ts-link-btn" onclick="tsTriggerDontUnderstand()">لم أفهم — أعد بأسلوب آخر</button>' +
  '</section>' + _tsRenderRescuePanel(s);
}

function _tsRenderTeach(s) {
  var gate = _tsRenderAiGate(s, 'teach');
  if (gate) return gate;
  var t = s.teachData || {};
  var bullets = Array.isArray(t.bullets) ? t.bullets : [];
  var formulas = Array.isArray(t.formulas) ? t.formulas : [];
  var mermaidCode = String(t.mermaid || '').trim();
  var dynHtml = _tsRenderDynamicBlocks(t.blocks);
  return '<section class="ts-stage-card ts-teach-card">' +
    '<div class="ts-sc-toprow"><span class="ts-sc-kicker">البوابة 2 · التشريح الحي</span>' + _tsRenderAiBadge(t) + '</div>' +
    '<h3>' + _tsEsc(t.title || s.unit.title) + '</h3>' +
    (t.hook ? '<div class="ts-hook-box">' + _tsFormatRichText(t.hook) + '</div>' : '') +
    (t.summary ? '<p class="ts-lead">' + _tsFormatRichText(t.summary) + '</p>' : '') +
    dynHtml +
    (bullets.length ? '<div class="ts-summary-box"><small>الخلاصة الذهبية</small><ul class="ts-bullets">' +
      bullets.map(function (b) { return '<li>' + _tsFormatRichText(b) + '</li>'; }).join('') +
    '</ul></div>' : '') +
    (formulas.length
      ? '<div class="ts-formulas">' + formulas.map(function (f) {
          var wrapped = /\$\$|\$|\\\(|\\\[/.test(f) ? f : ('$$' + f + '$$');
          return '<div class="ts-formula-box" dir="ltr">' + _tsFormatRichText(wrapped) + '</div>';
        }).join('') + '</div>'
      : '') +
    (mermaidCode
      ? '<div class="ts-diagram-box"><small>المخطط المفاهيمي</small><div class="jmt-mermaid" dir="ltr">' + _tsEsc(mermaidCode) + '</div></div>'
      : '') +
    (t.examTrap ? '<div class="ts-trap-box"><b>⚠ فخّ الامتحان المتوقع:</b> ' + _tsFormatRichText(t.examTrap) + '</div>' : '') +
    (t.checkQuestion ? '<div class="ts-check-q"><small>سؤال تأمّل سريع قبل التمارين</small><p>' + _tsFormatRichText(t.checkQuestion) + '</p></div>' : '') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="ts-sec-btn" onclick="tsTriggerDontUnderstand()">لم أفهم — أعد بأسلوب آخر</button>' +
      '<button type="button" class="ts-cta-btn" onclick="tsStartPractice()">ابدأ التمارين الورقية ←</button>' +
    '</div>' +
  '</section>' + _tsRenderRescuePanel(s);
}

function _tsRenderPracticeDeck(s) {
  var gate = _tsRenderAiGate(s, 'practice');
  if (gate) return gate;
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
    var depthStyle = '';
    if (rel === 1) depthStyle = 'transform:translate3d(0,10px,-10px) scale(0.96);opacity:0.72;z-index:2;pointer-events:none;';
    else if (rel === 2) depthStyle = 'transform:translate3d(0,20px,-20px) scale(0.92);opacity:0.45;z-index:1;pointer-events:none;';
    else if (rel === -1) depthStyle = 'transform:translate3d(-110%,0,0) rotate(-8deg);opacity:0;z-index:1;pointer-events:none;';
    else depthStyle = 'transform:translate3d(0,0,0) rotate(0deg);opacity:1;z-index:4;';

    var opts = Array.isArray(card.options) ? card.options : [];
    var statusLbl = card.status === 'correct' ? 'إجابة صحيحة' : (card.status === 'rescue_resolved' ? 'مسجّلة للمراجعة' : (card.status === 'wrong' ? 'أعد المحاولة' : card.level));
    return '<article class="jmt-paper-sheet ts-deck-card ' + statusCls + (isTop ? ' is-top' : '') + '" data-card-idx="' + i + '" style="' + depthStyle + '">' +
      '<div class="ts-dc-head">' +
        '<span class="ts-dc-lv">' + _tsEsc(statusLbl) + '</span>' +
        '<span class="ts-dc-num" dir="ltr">' + (i + 1) + ' / ' + deck.length + '</span>' +
      '</div>' +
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
      '<div class="ts-dc-foot">' +
        '<small>اسحب الورقة يميناً أو يساراً للتنقل</small>' +
        '<button type="button" class="ts-dc-help" onclick="tsTriggerDontUnderstand()">لم أفهم؟</button>' +
      '</div>' +
    '</article>';
  }).join('');

  return '<section class="ts-deck-wrap" aria-label="رزمة الأوراق الجامعية">' +
    '<div class="ts-deck-meta">' +
      '<span class="ts-sc-kicker">البوابة 3 · التمارين الورقية المتقلّبة</span>' +
      '<span class="ts-deck-prog">' + clearedCount + ' / ' + deck.length + ' مكتملة</span>' +
    '</div>' +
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

function _tsRenderDefend(s) {
  var d = s.defendData || {};
  var res = s.defenseResult;
  return '<section class="ts-stage-card">' +
    '<div class="ts-sc-kicker">البوابة 5 · الدفاع النشط</div>' +
    '<h3>' + _tsFormatRichText(d.prompt || 'اشرح الفكرة الرئيسية في 2–3 جمل.', { inlineOnly: true }, { inlineOnly: true }) + '</h3>' +
    '<textarea id="ts-defend-in" class="ts-defend-ta" rows="4" placeholder="اكتب دفاعك المختصر هنا أو استخدم زر الميكروفون في الشريط السفلي لتسجيل صوتك مباشرةً…" oninput="_tsDefenseText=this.value">' + _tsEsc(_tsDefenseText) + '</textarea>' +
    (res && res.feedback
      ? '<div class="ts-def-fb ' + (res.passed ? 'ok' : 'warn') + '"><b>' + _tsEsc(res.verdict || '') + ' (' + (res.score || 0) + '%)</b><p>' + _tsEsc(res.feedback) + '</p>' +
          (res.transcript ? '<small>ما سمعه المعلّم: «' + _tsEsc(res.transcript) + '»</small>' : '') +
        '</div>'
      : '') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="ts-cta-btn" onclick="tsSubmitTextDefense()"' + (_tsBusy ? ' disabled' : '') + '>' + (_tsBusy ? 'جاري التقييم…' : 'تقييم الدفاع وإغلاق الوحدة') + '</button>' +
    '</div>' +
  '</section>';
}

function _tsRenderMastered(s) {
  var sc = (s.defenseResult && s.defenseResult.score) || 85;
  var nxt = s.tomorrowUnit;
  return '<section class="ts-stage-card ts-mastered-card">' +
    '<span class="ts-mast-ico">' + _tsIcon('stat-trophy', 56, true) + '</span>' +
    '<div class="ts-sc-kicker ok">تم ختم الوحدة بنجاح</div>' +
    '<h3>' + _tsEsc(s.unit.title) + '</h3>' +
    '<p class="ts-lead">أحكمت فهم الوحدة بنتيجة <b>' + sc + '%</b>، وسُجّل إنجازك في الذاكرة العابرة للمواد.</p>' +
    (nxt
      ? '<div class="ts-next-box"><small>الوحدة القادمة / خطة الغد</small><b>' + _tsEsc(nxt.title) + '</b></div>'
      : '<div class="ts-next-box"><small>الحالة</small><b>أنهيت جميع وحدات هذه المادة الحالية.</b></div>') +
    '<div class="ts-stage-acts">' +
      '<button type="button" class="ts-sec-btn" onclick="tsExitStage()">العودة لإحاطة المواد</button>' +
      (nxt ? '<button type="button" class="ts-cta-btn" onclick="tsEnterSubject(\'' + _tsEsc(encodeURIComponent(s.subject)) + '\')">انتقل للوحدة التالية ←</button>' : '') +
    '</div>' +
  '</section>';
}

function _tsRenderSensoryBar() {
  var online = (typeof isNetworkOnline === 'function') ? isNetworkOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false);
  var hasKey = false;
  try { hasKey = Boolean(localStorage.getItem('JMT_K_gemini') && localStorage.getItem('JMT_K_gemini').trim()); } catch (e) {}
  var hint = !online
    ? 'أنت أوفلاين — اكتب إجابتك نصياً للمتابعة بلا انقطاع.'
    : (!hasKey ? 'مفتاح Gemini غير مضاف — الصوت يحتاج المفتاح، والكتابة تعمل فوراً.' : '');
  var statusHtml = (_tsNotice || hint)
    ? '<div class="ts-sense-note">' + _tsEsc(_tsNotice || hint) + '</div>'
    : '';
  var replyHtml = _tsQuickReply
    ? '<div class="ts-quick-reply"><b>رد المعلّم:</b> ' + _tsFormatRichText(_tsQuickReply) + '<button type="button" aria-label="إغلاق الرد" onclick="_tsQuickReply=\'\';renderTeacherStage()">×</button></div>'
    : '';
  var isRec = Boolean(_tsRec && _tsRec.active);
  var waveHtml = isRec
    ? '<div class="ts-wave-bar is-live" role="status" aria-live="polite">' +
        '<span class="ts-rec-dot" aria-hidden="true"></span>' +
        '<canvas id="ts-wave-canvas" width="280" height="44" aria-label="موجة صوتية حية"></canvas>' +
        '<span id="ts-rec-timer" dir="ltr">00:00</span>' +
        '<button type="button" class="ts-rec-send-pill" onclick="tsToggleMic()">إرسال</button>' +
      '</div>'
    : '';
  return '<div class="ts-sensory-dock' + (isRec ? ' is-recording' : '') + '" id="ts-sensory-dock">' +
    replyHtml +
    statusHtml +
    waveHtml +
    '<div class="ts-sense-row">' +
      '<button type="button" id="ts-mic-btn" class="ts-mic-btn' + (isRec ? ' rec' : '') + '" onclick="tsToggleMic()" aria-label="' + (isRec ? 'إيقاف التسجيل وإرسال الصوت' : 'بدء تسجيل صوتي للمعلّم') + '">' +
        _tsMicSvg(isRec) +
      '</button>' +
      '<input type="text" id="ts-quick-in" class="ts-sense-in" placeholder="' + (_tsSession && _tsSession.stage === 'defend' ? 'اكتب دفاعك المختصر…' : 'سؤال سريع للمعلّم…') + '" onkeydown="if(event.key===\'Enter\')tsSendQuick()">' +
      '<button type="button" class="ts-send-btn" onclick="tsSendQuick()" aria-label="إرسال">' + _tsSendSvg() + '</button>' +
    '</div>' +
  '</div>';
}

function _tsRenderStage(s) {
  var body = '';
  if (s.stage === 'ambush') body = _tsRenderAmbush(s);
  else if (s.stage === 'teach') body = _tsRenderTeach(s);
  else if (s.stage === 'practice') body = _tsRenderPracticeDeck(s);
  else if (s.stage === 'defend') body = _tsRenderDefend(s);
  else body = _tsRenderMastered(s);

  return '<div class="ts-shell ts-stage-mode">' +
    '<div class="ts-stage-hdr">' +
      '<div class="ts-sh-title"><small>' + _tsEsc(s.unit.lectureTitle || s.subject) + '</small><b>' + _tsEsc(s.unit.title) + '</b></div>' +
      _tsStageRail(s.stage) +
    '</div>' +
    '<div class="ts-stage-body" id="ts-stage-body">' +
      (_tsBusy ? '<div class="ts-loading-pill">جاري تحديث الحصة من المعلّم…</div>' : '') +
      body +
    '</div>' +
    _tsRenderSensoryBar() +
  '</div>';
}

/* ---------- فيزياء تقليب الأوراق بالإصبع (Pointer Events) ---------- */
function _tsBindDeckSwipe() {
  var stack = document.getElementById('ts-deck-stack');
  if (!stack || !_tsSession || _tsSession.stage !== 'practice') return;
  var topCard = stack.querySelector('.ts-deck-card.is-top');
  if (!topCard) return;

  var startX = 0, startY = 0, dx = 0, dragging = false;
  topCard.addEventListener('pointerdown', function (e) {
    if (e.target && e.target.closest('button, input, textarea, select')) return;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    dragging = true;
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

/* ---------- رسم الموجة الصوتية الحية (Canvas / WebAudio) ---------- */
function _tsDrawWaveform() {
  var cv = document.getElementById('ts-wave-canvas');
  if (!cv || !_tsRec.active) return;
  var ctx = cv.getContext('2d');
  var w = cv.width, h = cv.height;
  var buf = _tsRec.analyser ? new Uint8Array(_tsRec.analyser.frequencyBinCount) : null;
  var draw = function () {
    if (!_tsRec.active) return;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#34D399';
    var bars = 24;
    var step = w / bars;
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

/* ---------- إجراءات المستخدم داخل المسرح ---------- */
function renderTeacherStage() {
  _tsEnsureUnmount();
  var view = (typeof $ === 'function') ? $('view') : document.getElementById('view');
  if (!view) return;
  _tsSyncTopbar();
  if (_tsSession) {
    view.classList.add('ts-in-stage');
    view.innerHTML = _tsRenderStage(_tsSession);
    _tsBindDeckSwipe();
    _tsRichRender(document.getElementById('ts-stage-body'));
    if (_tsRec.active) _tsDrawWaveform();
  } else {
    view.classList.remove('ts-in-stage');
    view.innerHTML = _tsRenderBriefing(getData());
  }
}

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
      else if (stage === 'teach') _tsSession.teachData = res;
      else if (stage === 'practice' && Array.isArray(res.cards)) {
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
  if (typeof lecForm === 'function') {
    lecForm(null, subj);
  } else {
    go('lec');
  }
}

function tsExitStage() {
  _tsStopAudioCleanup();
  _tsSession = null;
  _tsNotice = '';
  _tsQuickReply = '';
  _tsDefenseText = '';
  _tsPersist();
  renderTeacherStage();
}

function tsSubmitAmbush(idx) {
  if (!_tsSession) return;
  var r = TeacherBrain.submitAmbushAnswer(getData(), _tsSession, idx);
  _tsPersist();
  renderTeacherStage();
  if (r && r.passed) _tsHydrateStageAsync('teach');
}

function tsStartPractice() {
  if (!_tsSession) return;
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
  var r = TeacherBrain.answerPracticeCard(getData(), _tsSession, cardIdx, optIdx);
  _tsPersist();
  renderTeacherStage();
  if (r && r.correct && cardIdx < _tsSession.practiceDeck.length - 1) {
    setTimeout(function () {
      if (_tsSession && _tsSession.stage === 'practice' && _tsSession.practiceIndex === cardIdx) tsFlipCard(1);
    }, 650);
  }
}

async function tsTriggerDontUnderstand() {
  if (!_tsSession || _tsBusy) return;
  TeacherBrain.triggerDontUnderstand(getData(), _tsSession, 'طلب الطالب أسلوباً بديلاً');
  var lv = Math.max(1, Number(_tsSession.rescueLevel) || 1);
  _tsStageState['rescue'] = 'loading';
  _tsLastError = '';
  _tsBusy = true;
  _tsPersist();
  renderTeacherStage();
  try {
    var extra = {
      level: lv,
      stage: _tsSession.stage,
      card: (_tsSession.stage === 'practice' && Array.isArray(_tsSession.practiceDeck))
        ? _tsSession.practiceDeck[_tsSession.practiceIndex || 0]
        : null
    };
    var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, 'rescue', extra);
    if (res && (res.source === 'gemini' || res.title || res.analogy || res.fullSolution)) {
      _tsSession.rescueData = Object.assign({}, _tsSession.rescueData || {}, res, { level: lv });
      _tsStageState['rescue'] = 'ready';
    } else {
      _tsStageState['rescue'] = 'error';
      _tsLastError = (res && res.fallbackReason) || 'تعذّر توليد إعادة الشرح من الذكاء الاصطناعي.';
    }
  } catch (e) {
    _tsStageState['rescue'] = 'error';
    _tsLastError = (e && e.message) || 'خطأ أثناء طلب إعادة الشرح.';
  }
  _tsBusy = false;
  _tsPersist();
  renderTeacherStage();
}

function tsDismissRescue() {
  if (!_tsSession) return;
  TeacherBrain.dismissRescue(_tsSession);
  if (_tsSession.stage === 'ambush' && _tsSession.ambushPassed) {
    _tsSession.stage = 'teach';
    _tsSession.rescueLevel = 0;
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
  var online = (typeof isNetworkOnline === 'function') ? isNetworkOnline() : (typeof navigator === 'undefined' || navigator.onLine !== false);
  var hasKey = false;
  try { hasKey = Boolean(localStorage.getItem('JMT_K_gemini') && localStorage.getItem('JMT_K_gemini').trim()); } catch (e) {}
  if (!online || !hasKey) {
    _tsQuickReply = 'أنت في الوضع المحلي. لتفصيل فوري إضافي: ' + ((_tsSession.teachData && _tsSession.teachData.summary) || _tsSession.unit.title);
    renderTeacherStage();
    return;
  }
  _tsQuickReply = 'جاري صياغة الإجابة المركّزة…';
  renderTeacherStage();
  var res = await TeacherBrain.requestStagePayload(getData(), _tsSession, 'rescue', {
    level: Math.max(1, _tsSession.rescueLevel || 1),
    concept: txt,
    explanation: (_tsSession.teachData && _tsSession.teachData.summary) || ''
  });
  _tsQuickReply = (res && (res.analogy || res.fullSolution || res.whyWrong)) || 'راجع النقاط الرئيسية في البطاقة أعلاه.';
  renderTeacherStage();
}

async function tsToggleMic() {
  if (!_tsSession) return;
  if (_tsRec.active) {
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
      ? 'لا يوجد اتصال بالإنترنت — اكتب إجابتك في الخانة النصية بجانب الزر.'
      : 'مفتاح Gemini غير مضاف — يمكنك إضافته من «حسابي»، أو المتابعة بالكتابة الآن.';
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
      ? 'audio/webm'
      : ((MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported('audio/mp4')) ? 'audio/mp4' : '');
    var recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
    _tsRec.stream = stream;
    _tsRec.mr = recorder;
    _tsRec.chunks = [];
    _tsRec.mimeType = preferred || recorder.mimeType || 'audio/webm';
    _tsRec.startedAt = Date.now();
    _tsRec.active = true;
    _tsNotice = '';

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

    recorder.ondataavailable = function (ev) {
      if (ev && ev.data && ev.data.size > 0) _tsRec.chunks.push(ev.data);
    };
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
        prompt: _tsSession && _tsSession.defendData ? _tsSession.defendData.prompt : '',
        keyTerms: _tsSession && _tsSession.unit ? _tsSession.unit.keyTerms : [],
        unitText: _tsSession && _tsSession.unit ? _tsSession.unit.text : ''
      });
      _tsBusy = false;
      if (!evRes.ok) {
        _tsNotice = evRes.reason || 'تعذّر تحليل الصوت — استخدم الكتابة كبديل فوري.';
        renderTeacherStage();
        return;
      }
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
  window.tsSendQuick = tsSendQuick;
  window.tsToggleMic = tsToggleMic;
}
