/* قائمة مواضيع المادة ومراجعتها + رادار الامتحان + خطة الإنقاذ */
var _mmSubj = '';

function openMasteryMap(subj) {
  if (!subj || typeof MasteryEngine === 'undefined') return;
  _mmSubj = subj;
  var cs = MasteryEngine.forSubject(subj);
  var rad = MasteryEngine.subjectRadar(subj);
  var doneN = cs.filter(function (c) { return MasteryEngine.effectiveMastery(c) >= 75; }).length;
  var lecs = (getData().lectures || []).filter(function (l) { return (l.subject || l.subj) === subj; });
  var unparsed = lecs.filter(function (l) { return !cs.some(function (c) { return c.lectureId === l.id; }); });

  var statusCol = rad.status === 'safe' ? 'var(--ok)' : (rad.status === 'warn' ? 'var(--warn)' : 'var(--bad)');
  var statusTxt = rad.status === 'safe' ? 'جاهز ✓' : (rad.status === 'warn' ? 'يحتاج مراجعة' : 'خطر مرتفع');

  var radarHtml = cs.length
    ? '<div class="card" style="border-inline-start:4px solid ' + statusCol + ';margin-bottom:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">' +
          '<b>📡 رادار الامتحان</b>' +
          '<span class="chip ' + (rad.status === 'safe' ? 'ok' : (rad.status === 'warn' ? 'warn' : 'bad')) + '">' + statusTxt + '</span>' +
        '</div>' +
        '<div class="stat3" style="margin:6px 0 8px">' +
          '<div><b>' + rad.readiness + '%</b>الجاهزية الحالية</div>' +
          '<div><b>' + (rad.daysToExam == null ? '—' : rad.daysToExam) + '</b>يوم للامتحان</div>' +
          '<div><b>' + rad.risk + '%</b>مؤشر الخطر</div>' +
        '</div>' +
        '<div class="row">' +
          '<button type="button" class="btn sm" onclick="openEmergencyPlan(_mmSubj)">🚨 خطة الإنقاذ</button>' +
          '<button type="button" class="btn g sm" onclick="TS.mode=\'subject\';TS.sub=_mmSubj;openTool(\'tests\')">🎯 اختبر المادة</button>' +
        '</div>' +
      '</div>'
    : '';

  var cHtml = cs.length ? cs.slice().sort(function (a, b) {
    return (MasteryEngine.effectiveMastery(a) - a.importance * 12) - (MasteryEngine.effectiveMastery(b) - b.importance * 12);
  }).map(function (c) {
    var eff = MasteryEngine.effectiveMastery(c);
    var ok = eff >= 75;
    var decayed = (c.mastery || 0) > eff + 8;
    var impTxt = c.importance >= 3 ? '🔥 أساسي' : (c.importance === 2 ? '⭐ مهم' : '📌 تكميلي');
    return '<div class="card" style="padding:12px;margin-bottom:10px;border-inline-start:4px solid ' + (ok ? 'var(--ok)' : (eff >= 40 ? 'var(--warn)' : 'var(--mut)')) + '">' +
      '<div style="display:flex;justify-content:space-between;gap:6px;align-items:center;margin-bottom:4px">' +
        '<b>' + (ok ? '✅ ' : '') + esc(c.title) + '</b>' +
        '<span class="tag i' + (c.importance || 2) + '">' + impTxt + '</span>' +
      '</div>' +
      '<div style="font-size:13px;opacity:.85;margin-bottom:6px;line-height:1.6">' + esc(c.explanation) + '</div>' +
      '<div class="bar"><i style="width:' + eff + '%"></i></div>' +
      '<small style="display:block;margin:4px 0 8px">الذاكرة الحالية: ' + eff + '%' + (decayed ? ' (تراجعت من ' + c.mastery + '% بسبب النسيان)' : '') + '</small>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        ((c.lectureId && lecs.some(function (x) { return x.id === c.lectureId; })) ? '<button type="button" class="x-btn" onclick="viewLecture(\'' + c.lectureId + '\',' + (c.pageRef || 1) + ')">📖 صفحة ' + (c.pageRef || 1) + '</button>' : '') +
        '<button type="button" class="x-btn" style="' + (ok ? 'background:var(--ok);color:#fff;border-color:var(--ok)' : '') + '" onclick="toggleTopicDone(\'' + c.id + '\')">' + (ok ? '✓ متقن' : '⬜ تحديد كمُراجع') + '</button>' +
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
      radarHtml +
      '<div class="card" style="padding:12px;margin-bottom:12px">' +
        '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px"><b>تقدّم المراجعة الفعّال</b><span>' + doneN + ' من ' + cs.length + ' موضوع (' + pct + '%)</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
      '</div>' +
      uHtml + cHtml +
    '</div>'
  );
}

function openEmergencyPlan(subj) {
  if (!subj || typeof MasteryEngine === 'undefined') return;
  var cs = MasteryEngine.forSubject(subj);
  var rad = MasteryEngine.subjectRadar(subj);
  var availMin = 120;
  var ranked = cs.map(function (c) {
    var eff = MasteryEngine.effectiveMastery(c);
    var weight = Math.max(1, (c.importance || 2) * (105 - eff));
    return { c: c, eff: eff, w: weight };
  }).sort(function (a, b) { return b.w - a.w; }).slice(0, 6);
  var totalW = ranked.reduce(function (a, x) { return a + x.w; }, 0) || 1;

  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="openMasteryMap(_mmSubj)">← المواضيع</button>' +
      '<b>🚨 خطة الإنقاذ — ' + esc(subj) + '</b>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="box"><small>مرتّبة تلقائياً حسب <b>(الأهمية × نسبة النسيان)</b> لتركيز ساعتَين (120 دقيقة) قبل الامتحان' + (rad.daysToExam != null ? ' (متبقي ' + rad.daysToExam + ' يوم)' : '') + '.</small></div>' +
      (ranked.map(function (it, i) {
        var mins = Math.max(10, Math.round((it.w / totalW) * availMin));
        return '<div class="card" style="display:flex;gap:10px;align-items:center">' +
          '<span class="tag i' + (it.c.importance || 2) + '">' + mins + ' د</span>' +
          '<div class="grow"><b>' + (i + 1) + '. ' + esc(it.c.title) + '</b>' +
            '<small style="display:block">إتقان فعّال: ' + it.eff + '% · صفحة ' + (it.c.pageRef || 1) + '</small></div>' +
          (it.c.lectureId ? '<button type="button" class="x-btn" onclick="viewLecture(\'' + it.c.lectureId + '\',' + (it.c.pageRef || 1) + ')">📖</button>' : '') +
        '</div>';
      }).join('') || '<div class="empty">لا توجد مفاهيم بعد — استخرج نقاط محاضراتك أولاً</div>') +
      '<div class="row" style="margin-top:10px">' +
        '<button type="button" class="btn g" onclick="openTool(\'timer\')">⏱️ افتح المؤقت</button>' +
        '<button type="button" class="btn" onclick="TS.mode=\'subject\';TS.sub=_mmSubj;openTool(\'tests\')">🎯 اختبار سريع</button>' +
      '</div>' +
    '</div>'
  );
}

function toggleTopicDone(id) {
  var c = MasteryEngine.list().find(function (x) { return x.id === id; });
  if (!c) return;
  var nowDone = MasteryEngine.effectiveMastery(c) < 75;
  c.mastery = nowDone ? 100 : 0;
  c.lastTestedAt = nowDone ? new Date().toISOString() : null;
  c.updatedAt = new Date().toISOString();
  if (nowDone) { bump(1); }
  persistData();
  openMasteryMap(_mmSubj);
}
