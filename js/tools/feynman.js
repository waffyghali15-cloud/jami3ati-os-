/* ============================================================================
   مختبر فاينمان والخرائط الذهنية التفاعلية (MIT / Caltech / Oxford)
   - وضع فاينمان (Teach-Back): اشرح المفهوم ببساطة فيكشف الذكاء فجوات الفهم
   - خريطة مفاهيم SVG تفاعلية أوفلاين 100% مرتبطة بصفحات PDF وبطاقات FSRS
============================================================================ */
var FY = { tab: 'teach', lecId: '', cptId: '', lastRes: null, selNode: null };

function cFeynman() {
  var box = $('jt-b') || $('view');
  var d = getData();
  var ls = d.lectures || [];
  if (!FY.lecId && ls.length) FY.lecId = ls[0].id;

  var seg =
    '<div class="seg">' +
      '<button type="button" class="' + (FY.tab === 'teach' ? 'on' : '') + '" onclick="FY.tab=\'teach\';cFeynman()">🧪 مختبر فاينمان</button>' +
      '<button type="button" class="' + (FY.tab === 'map' ? 'on' : '') + '" onclick="FY.tab=\'map\';cFeynman()">🗺️ خريطة المفاهيم</button>' +
    '</div>';

  if (!ls.length) {
    box.innerHTML = seg + '<div class="empty"><span class="big">🧠</span>أضف محاضرة أولاً لتبدأ مختبر فاينمان وخريطة المفاهيم</div>';
    return;
  }

  var lecSel = fld('المحاضرة', '<select class="in" id="fy-l" onchange="FY.lecId=this.value;FY.cptId=\'\';FY.selNode=null;cFeynman()">' +
    ls.map(function (l) {
      return '<option value="' + esc(l.id) + '" ' + (l.id === FY.lecId ? 'selected' : '') + '>' + esc(l.subject) + ' — ' + esc(l.title) + '</option>';
    }).join('') + '</select>');

  if (FY.tab === 'map') {
    box.innerHTML = seg + '<div class="card">' + lecSel + renderConceptMapHtml(FY.lecId) + '</div>';
    return;
  }

  var cs = (typeof MasteryEngine !== 'undefined') ? MasteryEngine.list().filter(function (c) { return c.lectureId === FY.lecId; }) : [];
  if (FY.cptId && !cs.some(function (c) { return c.id === FY.cptId; })) FY.cptId = '';

  var cptSel = cs.length
    ? fld('مفهوم محدد (أو المحاضرة كاملة)', '<select class="in" id="fy-c" onchange="FY.cptId=this.value">' +
        '<option value="">— كامل المحاضرة —</option>' +
        cs.map(function (c) {
          return '<option value="' + esc(c.id) + '" ' + (c.id === FY.cptId ? 'selected' : '') + '>' + esc(c.title) + '</option>';
        }).join('') + '</select>')
    : '<div class="box"><small>💡 يمكنك استخراج مفاهيم المحاضرة أولاً من «خريطة المفاهيم» لتختبر كل مفهوم على حدة.</small></div>';

  box.innerHTML = seg +
    '<div class="card">' +
      '<p class="m" style="margin-bottom:10px"><b>قاعدة فاينمان (Caltech):</b> إذا لم تستطع شرح الفكرة ببساطة لطالب سنة أولى، فهناك فجوة في فهمك. اشرحها بأسلوبك صوتياً أو كتابياً وسأكشف الفجوات بدقة.</p>' +
      lecSel + cptSel +
      fld('اشرح الفكرة ببساطة', '<textarea class="in" id="fy-ans" rows="5" placeholder="مثلاً: تخيّل أن الجهد الكهربائي يشبه ضغط الماء في الأنبوب…"></textarea>') +
      '<div class="row">' +
        '<button type="button" class="btn g sm" onclick="toggleVoiceInput(\'fy-ans\')">🎤 إملاء صوتي</button>' +
        '<button type="button" class="btn" onclick="runFeynmanEval()">✨ قيّم فهمي</button>' +
      '</div>' +
    '</div>' +
    (FY.lastRes ? renderFeynmanResult(FY.lastRes) : '');
}

async function runFeynmanEval() {
  var ans = ($('fy-ans') && $('fy-ans').value || '').trim();
  if (ans.length < 12) return toast('اكتب أو تكلّم بشرح أوضح (جملة أو أكثر)');
  var l = getData().lectures.find(function (x) { return x.id === FY.lecId; });
  if (!l) return toast('اختر محاضرة');
  var c = (FY.cptId && typeof MasteryEngine !== 'undefined')
    ? MasteryEngine.list().find(function (x) { return x.id === FY.cptId; }) : null;

  ldShow('تحليل شرحك بمنهجية فاينمان');
  try {
    var refText = c ? ('المفهوم: ' + c.title + '\nالشرح المرجعي: ' + (c.explanation || '')) : lecText(l).slice(0, 6500);
    if (refText.trim().length < 20) throw new Error('النص المرجعي قصير جداً — استخرج النص أولاً');
    var sys = 'أنت أستاذ في معهد MIT تقيّم شرح طالب بأسلوب فاينمان (القدرة على التبسيط بدون تعقيد أو حشو). أرجع JSON فقط: {"clarity":0,"accuracy":0,"gaps":["فجوة 1"],"jargon":["مصطلح لم يشرحه ببساطة"],"simple_version":"صياغة نموذجية مبسطة ممتازة في 3 أسطر","tip":"نصيحة واحدة عملية"}';
    var raw = await callGroqMessages([
      { role: 'system', content: sys },
      { role: 'user', content: 'المرجع:\n' + refText + '\n\nشرح الطالب:\n' + ans }
    ], 0.25, 700);
    var p = salvageJsonObjects(raw)[0] || {};
    var clarity = Math.max(0, Math.min(100, parseInt(p.clarity, 10) || 0));
    var accuracy = Math.max(0, Math.min(100, parseInt(p.accuracy, 10) || 0));
    var avg = Math.round(clarity * 0.45 + accuracy * 0.55);
    FY.lastRes = {
      title: c ? c.title : l.title,
      clarity: clarity,
      accuracy: accuracy,
      score: avg,
      gaps: Array.isArray(p.gaps) ? p.gaps.slice(0, 5) : [],
      jargon: Array.isArray(p.jargon) ? p.jargon.slice(0, 5) : [],
      simple: String(p.simple_version || ''),
      tip: String(p.tip || '')
    };
    if (c && typeof MasteryEngine !== 'undefined') MasteryEngine.recordResult(c.id, avg);
    if (typeof bump === 'function') bump(Math.max(1, Math.round(avg / 25)));
    await persistData();
    ldHide();
    cFeynman();
  } catch (e) {
    ldHide();
    toast('❌ ' + (e.message || e), 4500);
  }
}

function renderFeynmanResult(r) {
  return '<div class="card">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>📊 تقييم فاينمان: ' + esc(r.title) + '</b><span class="chip ' + (r.score >= 75 ? 'ok' : (r.score >= 50 ? 'warn' : 'bad')) + '">' + r.score + '/100</span></div>' +
    '<div class="stat3"><div><b>' + r.clarity + '%</b>الوضوح والتبسيط</div><div><b>' + r.accuracy + '%</b>الدقة العلمية</div><div><b>' + r.score + '%</b>مؤشر الفهم</div></div>' +
    (r.gaps.length ? '<h3>فجوات الفهم المكتشفة</h3><ul>' + r.gaps.map(function (g) { return '<li><small style="color:var(--ink)">' + esc(g) + '</small></li>'; }).join('') + '</ul>' : '') +
    (r.jargon.length ? '<div class="box"><small><b>مصطلحات تحتاج تبسيطاً أكثر:</b> ' + r.jargon.map(esc).join(' · ') + '</small></div>' : '') +
    (r.simple ? '<div class="exp"><b>💡 الصياغة المبسطة المثالية:</b><br>' + esc(r.simple) + '</div>' : '') +
    (r.tip ? '<small>🎯 ' + esc(r.tip) + '</small>' : '') +
  '</div>';
}

/* --- خريطة المفاهيم التفاعلية (SVG نقي أوفلاين 100%) --- */
function buildConceptSvg(title, concepts, selectedId) {
  var W = 380;
  var n = Math.max(1, concepts.length);
  var perRow = 2;
  var rows = Math.ceil(n / perRow);
  var H = Math.max(240, 120 + rows * 92);
  var cx = W / 2, cy = 46;

  var lines = '', nodes = '';
  concepts.forEach(function (c, i) {
    var row = Math.floor(i / perRow), col = i % perRow;
    var isSingleLast = (i === n - 1 && n % 2 === 1);
    var nx = isSingleLast ? cx : (col === 0 ? 280 : 100);
    var ny = 128 + row * 92;
    var eff = (typeof MasteryEngine !== 'undefined') ? MasteryEngine.effectiveMastery(c) : (c.mastery || 0);
    var stroke = eff >= 75 ? '#2e8555' : (eff >= 40 ? '#c98a1b' : '#c6613f');
    var fill = c.id === selectedId ? stroke : 'var(--card)';
    var ink = c.id === selectedId ? '#ffffff' : 'var(--ink)';
    var lbl = String(c.title || '');
    if (lbl.length > 20) lbl = lbl.slice(0, 19) + '…';

    lines += '<path d="M ' + cx + ' ' + (cy + 20) + ' Q ' + cx + ' ' + ((cy + ny) / 2) + ' ' + nx + ' ' + (ny - 24) + '" fill="none" stroke="' + stroke + '" stroke-width="2" stroke-opacity="0.55"/>';
    nodes += '<g style="cursor:pointer" onclick="fySelectNode(\'' + esc(c.id) + '\')">' +
      '<rect x="' + (nx - 78) + '" y="' + (ny - 24) + '" width="156" height="48" rx="14" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2.2"/>' +
      '<text x="' + nx + '" y="' + (ny - 2) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="' + ink + '">' + esc(lbl) + '</text>' +
      '<text x="' + nx + '" y="' + (ny + 14) + '" text-anchor="middle" font-size="9.5" fill="' + (c.id === selectedId ? '#fefefe' : 'var(--mut)') + '">إتقان ' + eff + '% · ص ' + (c.pageRef || 1) + '</text>' +
    '</g>';
  });

  var tLbl = String(title || 'المحاضرة');
  if (tLbl.length > 28) tLbl = tLbl.slice(0, 27) + '…';

  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img" aria-label="خريطة المفاهيم">' +
    lines +
    '<rect x="' + (cx - 115) + '" y="' + (cy - 22) + '" width="230" height="44" rx="22" fill="var(--b)"/>' +
    '<text x="' + cx + '" y="' + (cy + 5) + '" text-anchor="middle" font-size="12.5" font-weight="700" fill="#ffffff">' + esc(tLbl) + '</text>' +
    nodes +
  '</svg>';
}

function renderConceptMapHtml(lecId) {
  var l = getData().lectures.find(function (x) { return x.id === lecId; });
  if (!l) return '';
  var cs = (typeof MasteryEngine !== 'undefined') ? MasteryEngine.list().filter(function (c) { return c.lectureId === lecId; }) : [];
  if (!cs.length) {
    return '<div class="empty">لم تُستخرج مفاهيم هذه المحاضرة بعد<br>' +
      '<button type="button" class="btn sm" style="margin-top:10px" onclick="StudyPipeline.runUi(\'' + esc(l.id) + '\',function(){cFeynman()})">✨ استخراج المفاهيم وبناء الخريطة</button></div>';
  }
  var sel = cs.find(function (c) { return c.id === FY.selNode; }) || cs[0];
  var eff = (typeof MasteryEngine !== 'undefined') ? MasteryEngine.effectiveMastery(sel) : (sel.mastery || 0);
  return '<div style="background:var(--c2);border-radius:16px;padding:8px;margin-bottom:10px">' + buildConceptSvg(l.title, cs, sel.id) + '</div>' +
    '<div class="box">' +
      '<b>' + esc(sel.title) + '</b> <small>· صفحة ' + (sel.pageRef || 1) + ' · الذاكرة ' + eff + '%</small>' +
      '<p class="m" style="color:var(--ink);margin:6px 0">' + esc(sel.explanation || 'لا يوجد شرح مضاف') + '</p>' +
      '<div class="row">' +
        '<button type="button" class="btn g sm" onclick="viewLecture(\'' + esc(l.id) + '\',' + (sel.pageRef || 1) + ')">📖 افتح الصفحة</button>' +
        '<button type="button" class="btn g sm" onclick="fyNodeToCard(\'' + esc(sel.id) + '\')">🃏 أضف بطاقة</button>' +
        '<button type="button" class="btn sm" onclick="FY.cptId=\'' + esc(sel.id) + '\';FY.tab=\'teach\';cFeynman()">🧪 اشرحه</button>' +
      '</div>' +
    '</div>';
}

function fySelectNode(id) {
  FY.selNode = id;
  cFeynman();
}

function fyNodeToCard(id) {
  var c = (typeof MasteryEngine !== 'undefined') ? MasteryEngine.list().find(function (x) { return x.id === id; }) : null;
  if (!c) return;
  var d = getData();
  var q = 'اشرح مفهوم: ' + c.title;
  if (d.cards.some(function (x) { return x.q === q && x.subject === c.subject; })) return toast('هذه البطاقة موجودة مسبقاً');
  var nowMs = Date.now();
  d.cards.push({ id: 'fc_' + nowMs, subject: c.subject, lecId: c.lectureId || null, q: q, a: c.explanation || c.title, s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: nowMs });
  persistData();
  toast('أُضيفت البطاقة إلى مراجعات FSRS ✓');
}
