/* شاشة خريطة إتقان أكسفورد ورادار خطر الامتحان لكل مادة */
var _mmSubj = '';

function openMasteryMap(subj) {
  if (!subj || typeof MasteryEngine === 'undefined') return;
  _mmSubj = subj;
  var r = MasteryEngine.subjectRadar(subj);
  var cs = MasteryEngine.forSubject(subj);
  var lecs = (getData().lectures || []).filter(function (l) { return (l.subject || l.subj) === subj; });
  var unparsed = lecs.filter(function (l) { return !cs.some(function (c) { return c.lectureId === l.id; }); });
  var col = r.status === 'safe' ? '#059669' : (r.status === 'warn' ? '#d97706' : '#dc2626');

  var cHtml = cs.length ? cs.slice().sort(function (a, b) {
    return MasteryEngine.effectiveMastery(a) - MasteryEngine.effectiveMastery(b);
  }).map(function (c) {
    var m = MasteryEngine.effectiveMastery(c);
    var bc = m >= 75 ? '#059669' : (m >= 45 ? '#d97706' : '#dc2626');
    return '<div class="card" style="padding:12px;margin-bottom:10px;border-right:4px solid ' + bc + '">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">' +
        '<b>' + esc(c.title) + '</b>' +
        '<span style="background:' + bc + ';color:#fff;padding:2px 8px;border-radius:99px;font-size:12px">' + m + '%</span>' +
      '</div>' +
      '<div style="font-size:13px;opacity:.85;margin:6px 0">' + esc(c.explanation) + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' +
        (c.lectureId ? '<button type="button" class="x-btn" onclick="viewLecture(\'' + c.lectureId + '\',' + (c.pageRef || 1) + ')">📖 ص ' + (c.pageRef || 1) + '</button>' : '') +
        (typeof OxfordTutor !== 'undefined' ? '<button type="button" class="x-btn" onclick="OxfordTutor.start(\'' + c.id + '\')">🎓 استجواب أكسفورد</button>' : '') +
        '<button type="button" class="x-btn" onclick="rateConceptQuick(\'' + c.id + '\',25)">ضعيف</button>' +
        '<button type="button" class="x-btn" onclick="rateConceptQuick(\'' + c.id + '\',65)">متوسط</button>' +
        '<button type="button" class="x-btn" onclick="rateConceptQuick(\'' + c.id + '\',100)">متقَن ✓</button>' +
      '</div></div>';
  }).join('') : '<div class="empty">لا توجد مفاهيم بعد — فكّك أي محاضرة بالأسفل لبناء خريطة أكسفورد</div>';

  var uHtml = unparsed.length ? '<div style="margin:12px 0"><b>محاضرات بانتظار التفكيك الذري:</b>' + unparsed.map(function (l) {
    return '<div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:10px;margin-top:8px;gap:8px">' +
      '<span style="font-size:13px">' + esc(l.title) + '</span>' +
      '<button type="button" class="x-btn" onclick="StudyPipeline.runUi(\'' + l.id + '\',function(){openMasteryMap(_mmSubj)})">⚡ تفكيك</button></div>';
  }).join('') + '</div>' : '';

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn danger" onclick="forceCloseOv();render()">✕ إغلاق</button>' +
      '<b>🎯 خريطة أكسفورد — ' + esc(subj) + '</b>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="card" style="padding:14px;margin-bottom:12px;display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center">' +
        '<div><div style="font-size:20px;font-weight:700;color:' + col + '">' + r.readiness + '%</div><div style="font-size:11px;opacity:.75">الجاهزية</div></div>' +
        '<div><div style="font-size:20px;font-weight:700;color:#dc2626">' + r.risk + '%</div><div style="font-size:11px;opacity:.75">خطر الامتحان</div></div>' +
        '<div><div style="font-size:20px;font-weight:700">' + (r.daysToExam != null ? r.daysToExam + ' يوم' : r.total) + '</div><div style="font-size:11px;opacity:.75">' + (r.daysToExam != null ? 'للامتحان' : 'مفهوم') + '</div></div>' +
      '</div>' +
      uHtml + cHtml +
    '</div>'
  );
}

function rateConceptQuick(id, pct) {
  MasteryEngine.recordResult(id, pct);
  openMasteryMap(_mmSubj);
}
