/* ============================================================================
   تبويب المعلّم (Home View) — جامعتي OS v92
   - يفوّض الشاشة الرئيسية بالكامل إلى مسرح المعلّم الحي (renderTeacherStage)
   - تم هدم البطاقات الخمس المبعثرة ومحوّل المدة (20/45/90 د) والعدّادات السفلية الميتة
   - يحتفظ بـ openLivingCheatSheet وapCopyCheatSheet وapRunAction لدعم المسارات الداخلية
   ============================================================================ */
var _lastApMission = null;
var _lastApSheetText = '';

function hwDueDays(h) {
  return h.due ? Math.ceil((new Date(h.due + 'T00:00') - new Date(iso() + 'T00:00')) / 864e5) : 999;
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
  else if (typeof go === 'function') go('home');
}

function _resolveHomeActiveSubject(d) {
  var all = (typeof jmtAllSubjects === 'function') ? jmtAllSubjects() : knownSubjects();
  var saved = (typeof jmtGetActiveSubject === 'function') ? jmtGetActiveSubject(d) : ((d && d.os && d.os.activeSubject) || '');
  if (saved && all.some(function (s) { return (typeof jmtNormSubj === 'function' ? jmtNormSubj(s) === jmtNormSubj(saved) : s === saved); })) {
    return all.find(function (s) { return (typeof jmtNormSubj === 'function' ? jmtNormSubj(s) === jmtNormSubj(saved) : s === saved); });
  }
  return all[0] || '';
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
  if (typeof RichRender !== 'undefined' && RichRender.renderAll) {
    try { RichRender.renderAll($('ov')); } catch (e) {}
  } else if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
    try { MathRender.renderIn($('ov')); } catch (e) {}
  }
}

function vHome() {
  if (typeof renderTeacherStage === 'function') {
    renderTeacherStage();
    return;
  }
  setTopbar('جامعتي OS', '', '');
  $('view').innerHTML = '<div class="ts-shell"><div class="ts-empty-card"><h3>جاري تجهيز مسرح المعلّم…</h3></div></div>';
}
