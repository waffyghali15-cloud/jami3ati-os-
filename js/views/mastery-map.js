/* قائمة مواضيع المادة ومراجعتها — واجهة بسيطة وواضحة للطالب */
var _mmSubj = '';

function openMasteryMap(subj) {
  if (!subj || typeof MasteryEngine === 'undefined') return;
  _mmSubj = subj;
  var cs = MasteryEngine.forSubject(subj);
  var doneN = cs.filter(function (c) { return (c.mastery || 0) >= 80; }).length;
  var lecs = (getData().lectures || []).filter(function (l) { return (l.subject || l.subj) === subj; });
  var unparsed = lecs.filter(function (l) { return !cs.some(function (c) { return c.lectureId === l.id; }); });

  var cHtml = cs.length ? cs.map(function (c) {
    var ok = (c.mastery || 0) >= 80;
    return '<div class="card" style="padding:12px;margin-bottom:10px;border-right:4px solid ' + (ok ? '#059669' : '#64748b') + '">' +
      '<div style="font-weight:700;margin-bottom:4px">' + (ok ? '✅ ' : '') + esc(c.title) + '</div>' +
      '<div style="font-size:13px;opacity:.85;margin-bottom:8px;line-height:1.6">' + esc(c.explanation) + '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        ((c.lectureId && lecs.some(function (x) { return x.id === c.lectureId; })) ? '<button type="button" class="x-btn" onclick="viewLecture(\'' + c.lectureId + '\',' + (c.pageRef || 1) + ')">📖 صفحة ' + (c.pageRef || 1) + '</button>' : '') +
        '<button type="button" class="x-btn" style="' + (ok ? 'background:#059669;color:#fff' : '') + '" onclick="toggleTopicDone(\'' + c.id + '\')">' + (ok ? '✓ تمّت المراجعة' : '⬜ تحديد كمُراجع') + '</button>' +
      '</div></div>';
  }).join('') : '<div class="empty">لا توجد مواضيع مستخرجة بعد — اختر محاضرة بالأسفل لاستخراج أهم نقاطها</div>';

  var uHtml = unparsed.length ? '<div style="margin-bottom:14px"><b>استخراج النقاط المهمة من المحاضرات:</b>' + unparsed.map(function (l) {
    return '<div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:10px;margin-top:8px;gap:8px">' +
      '<span style="font-size:13px">' + esc(l.title) + '</span>' +
      '<button type="button" class="x-btn" onclick="StudyPipeline.runUi(\'' + l.id + '\',function(){openMasteryMap(_mmSubj)})">استخراج</button></div>';
  }).join('') + '</div>' : '';

  var pct = cs.length ? Math.round((doneN / cs.length) * 100) : 0;
  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn danger" onclick="forceCloseOv();render()">✕ إغلاق</button>' +
      '<b>📋 مواضيع ' + esc(subj) + '</b>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="card" style="padding:12px;margin-bottom:12px">' +
        '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px"><b>تقدّم المراجعة</b><span>' + doneN + ' من ' + cs.length + ' موضوع (' + pct + '%)</span></div>' +
        '<div style="height:8px;background:rgba(128,128,128,.2);border-radius:99px;overflow:hidden"><div style="height:100%;width:' + pct + '%;background:#059669"></div></div>' +
      '</div>' +
      uHtml + cHtml +
    '</div>'
  );
}

function toggleTopicDone(id) {
  var c = MasteryEngine.list().find(function (x) { return x.id === id; });
  if (!c) return;
  c.mastery = (c.mastery || 0) >= 80 ? 0 : 100;
  c.updatedAt = new Date().toISOString();
  persistData();
  openMasteryMap(_mmSubj);
}
