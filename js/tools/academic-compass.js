/* ============================================================================
   البوصلة الأكاديمية الذكية (Harvard Study Analytics & What-If GPA)
   - منحنى النسيان البصري (SVG) لكل مادة بناءً على متوسط الإتقان الفعّال
   - محاكي المعدل المستقبلي: ما العلامة المطلوبة في المواد القادمة لتحقيق هدفك؟
   - وصفة اليوم الذكية بضغطة واحدة
============================================================================ */
function calcWhatIfGpa(courses, targetAvg, nextCredits) {
  var cr = 0, ws = 0;
  (courses || []).forEach(function (c) {
    var cc = +c.cr || 0, gg = +c.g || 0;
    cr += cc; ws += cc * gg;
  });
  var curAvg = cr ? ws / cr : 0;
  var remCr = Math.max(1, +nextCredits || 15);
  var required = ((+targetAvg || 85) * (cr + remCr) - ws) / remCr;
  return {
    currentCredits: cr,
    currentAvg: Number(curAvg.toFixed(2)),
    nextCredits: remCr,
    requiredAvg: Number(required.toFixed(1)),
    achievable: required <= 100
  };
}

function buildForgettingCurveSvg(avgMastery) {
  var W = 340, H = 135, padL = 32, padB = 22, padT = 12, padR = 12;
  var iw = W - padL - padR, ih = H - padT - padB;
  var base = Math.max(5, Math.min(100, +avgMastery || 60));
  var pts = [];
  for (var d = 0; d <= 30; d += 2) {
    var x = padL + (d / 30) * iw;
    var r = base * Math.exp(-d / 14);
    var y = padT + (1 - r / 100) * ih;
    pts.push(x.toFixed(1) + ',' + y.toFixed(1));
  }
  var safeLineY = (padT + (1 - 0.75) * ih).toFixed(1);
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img" aria-label="منحنى النسيان">' +
    '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke="var(--line)" stroke-width="1.5"/>' +
    '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="var(--line)" stroke-width="1.5"/>' +
    '<line x1="' + padL + '" y1="' + safeLineY + '" x2="' + (W - padR) + '" y2="' + safeLineY + '" stroke="var(--ok)" stroke-width="1" stroke-dasharray="4 4"/>' +
    '<polyline fill="none" stroke="var(--b)" stroke-width="2.5" points="' + pts.join(' ') + '"/>' +
    '<text x="4" y="' + (padT + 8) + '" font-size="9" fill="var(--mut)">100%</text>' +
    '<text x="8" y="' + (parseFloat(safeLineY) + 3) + '" font-size="9" fill="var(--ok)">75%</text>' +
    '<text x="14" y="' + (H - padB) + '" font-size="9" fill="var(--mut)">0%</text>' +
    '<text x="' + padL + '" y="' + (H - 5) + '" font-size="9" fill="var(--mut)">اليوم</text>' +
    '<text x="' + (W / 2) + '" y="' + (H - 5) + '" text-anchor="middle" font-size="9" fill="var(--mut)">15 يوماً</text>' +
    '<text x="' + (W - padR) + '" y="' + (H - 5) + '" text-anchor="end" font-size="9" fill="var(--mut)">30 يوماً</text>' +
  '</svg>';
}

function cCompass() {
  var box = $('jt-b') || $('view');
  var d = getData();
  var subjs = knownSubjects().filter(function (s) { return typeof MasteryEngine !== 'undefined' && MasteryEngine.forSubject(s).length > 0; });
  var radars = subjs.map(function (s) { return MasteryEngine.subjectRadar(s); }).sort(function (a, b) { return b.risk - a.risk; });
  var avgReady = radars.length ? Math.round(radars.reduce(function (a, r) { return a + r.readiness; }, 0) / radars.length) : 0;
  var due = (typeof dueCards === 'function') ? dueCards().length : 0;

  var goalDef = (STATE.user && STATE.user.goal) || 85;
  var wiTarget = +userLsGet('JMT_WI_T', goalDef) || goalDef;
  var wiCred = +userLsGet('JMT_WI_C', 15) || 15;
  var wi = calcWhatIfGpa(d.gpa, wiTarget, wiCred);

  var topWeak = radars[0];
  box.innerHTML =
    '<div class="card">' +
      '<b>🎯 وصفة اليوم الذكية</b>' +
      '<p class="m" style="margin:6px 0 10px">' +
        (due ? 'لديك <b>' + due + ' بطاقة</b> مستحقة قبل النسيان' : 'لا بطاقات متأخرة اليوم ✓') +
        (topWeak ? ' · أولويتك القصوى: <b>' + esc(topWeak.subject) + '</b> (جاهزية ' + topWeak.readiness + '%)' : '') +
      '</p>' +
      '<div class="row">' +
        '<button type="button" class="btn sm" onclick="openTool(\'cards\')">🃏 مراجعة (' + due + ')</button>' +
        (topWeak ? '<button type="button" class="btn g sm" onclick="openEmergencyPlan(decodeURIComponent(\'' + ea(topWeak.subject) + '\'))">🚨 إنقاذ المادة</button>' : '') +
        '<button type="button" class="btn g sm" onclick="openTool(\'oral\')">🎙️ شفهي</button>' +
      '</div>' +
    '</div>' +

    '<div class="card">' +
      '<b>📉 منحنى التذكّر المتوقع (30 يوماً)</b>' +
      '<small style="display:block;margin-bottom:6px">بناءً على متوسط جاهزيتك الفعّالة (' + (radars.length ? avgReady : 60) + '%) — خط الأمان عند 75%</small>' +
      buildForgettingCurveSvg(radars.length ? avgReady : 60) +
    '</div>' +

    '<h3>📡 رادار جميع المواد</h3>' +
    (radars.length ? radars.map(function (r) {
      var cls = r.status === 'safe' ? 'ok' : (r.status === 'warn' ? 'warn' : 'bad');
      return '<div class="it" style="cursor:pointer" onclick="openMasteryMap(decodeURIComponent(\'' + ea(r.subject) + '\'))">' +
        '<span class="grow"><b>' + esc(r.subject) + '</b><small>جاهزية ' + r.readiness + '% · ' + r.total + ' مفهوم' + (r.daysToExam != null ? ' · بعد ' + r.daysToExam + ' يوم' : '') + '</small>' +
        '<div class="bar"><i style="width:' + r.readiness + '%"></i></div></span>' +
        '<span class="chip ' + cls + '">خطر ' + r.risk + '%</span></div>';
    }).join('') : '<div class="box"><small>استخرج مفاهيم أي محاضرة لتفعيل التحليل عبر الفصل الدراسي.</small></div>') +

    '<div class="card" style="margin-top:12px">' +
      '<b>🎓 محاكي المعدل المستقبلي (What-If GPA)</b>' +
      '<div class="row" style="margin:8px 0">' +
        fld('المعدل المستهدف %', '<input class="in" type="number" id="wi-t" min="50" max="100" value="' + wiTarget + '" onchange="wiUpdate()">') +
        fld('ساعات الفصل القادم', '<input class="in" type="number" id="wi-c" min="1" max="40" value="' + wiCred + '" onchange="wiUpdate()">') +
      '</div>' +
      '<div class="box">' +
        '<small>معدلك الحالي: <b>' + (wi.currentCredits ? wi.currentAvg + '%' : 'أضف مقررات في حاسبة المعدل') + '</b> (' + wi.currentCredits + ' ساعة)</small><br>' +
        '<b>' + (wi.achievable
          ? 'تحتاج متوسط ' + wi.requiredAvg + '% في الـ ' + wi.nextCredits + ' ساعة القادمة لبلوغ ' + wiTarget + '%'
          : 'الهدف (' + wiTarget + '%) يحتاج ' + wi.requiredAvg + '% (أعلى من 100%) — جرّب رفع الساعات أو خفض الهدف قليلاً') + '</b>' +
      '</div>' +
    '</div>';
}

function wiUpdate() {
  var t = Math.min(100, Math.max(50, +($('wi-t') && $('wi-t').value) || 85));
  var c = Math.min(40, Math.max(1, +($('wi-c') && $('wi-c').value) || 15));
  userLsSet('JMT_WI_T', t);
  userLsSet('JMT_WI_C', c);
  cCompass();
}
