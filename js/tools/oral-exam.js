/* ============================================================================
   محاكي الامتحان الشفهي / اللجنة الامتحانية (Virtual University Viva Mode)
   - يطرح الأستاذ الافتراضي أسئلة شفهية من المحاضرة المختارة واحداً تلو الآخر
   - يدعم الإجابة بالصوت (STT) أو بالكتابة + نطق السؤال (TTS)
   - يقيّم الفهم لا الحفظ الحرفي ويعرض العلامة والنقاط الناقصة
============================================================================ */
var ORAL = null;

function cOral() {
  var box = $('jt-b') || $('view');
  var d = getData();
  if (ORAL && ORAL.active) {
    renderOralStep(box);
    return;
  }
  var ls = d.lectures || [];
  box.innerHTML =
    '<div class="card">' +
      '<b>🎙️ محاكي الامتحان الشفهي (اللجنة الامتحانية)</b>' +
      '<p class="m" style="margin:6px 0 12px">يطرح عليك الأستاذ الافتراضي أسئلة شفهية من محاضرتك صوتياً أو نصياً، ويقيّم مدى فهمك الحقيقي ويعطيك علامة من 100 وتغذية راجعة فورية.</p>' +
      (ls.length
        ? fld('اختر المحاضرة', '<select class="in" id="or-l">' + ls.map(function (l) {
            return '<option value="' + esc(l.id) + '">' + esc(l.subject) + ' — ' + esc(l.title) + '</option>';
          }).join('') + '</select>') +
          fld('عدد الأسئلة الشفهية', '<select class="in" id="or-n"><option value="3" selected>3 أسئلة (سريع)</option><option value="5">5 أسئلة (كامل)</option></select>') +
          '<button type="button" class="btn" onclick="startOralExam()">🎓 ابدأ اللجنة الشفهية</button>'
        : '<div class="empty">أضف محاضرة أولاً لتدخل اللجنة الشفهية</div>') +
    '</div>' +
    (ORAL && ORAL.summary ? renderOralSummaryHtml(ORAL) : '');
}

async function startOralExam() {
  var lecId = $('or-l') && $('or-l').value;
  var cnt = +($('or-n') && $('or-n').value) || 3;
  var l = getData().lectures.find(function (x) { return x.id === lecId; });
  if (!l) return toast('اختر محاضرة');

  ldShow('تحضير اللجنة الامتحانية');
  try {
    if (l.pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      await VisionOcr.ensureText(l, 'all', function (p, m) { ldSet(p * 0.45, m); });
    }
    var txt = lecText(l).slice(0, 7500);
    if (txt.trim().length < 40) throw new Error('النص قصير جداً — استخرج النص أولاً');
    ldSet(60, 'الأستاذ يصوغ الأسئلة الشفهية…');
    var raw = await callGroqMessages([
      { role: 'system', content: 'أنت أستاذ جامعي في لجنة امتحان شفهي لمحاضرة «' + l.title + '». ولّد ' + cnt + ' أسئلة شفهية عميقة تختبر الفهم والتحليل (وليست اختيار من متعدد). أرجع JSON فقط: [{"q":"السؤال الشفهي","key":"النقاط الجوهرية للإجابة النموذجية"}]' },
      { role: 'user', content: txt }
    ], 0.35, 1000);
    var qs = salvageJsonObjects(raw).filter(function (x) { return x && x.q; }).slice(0, cnt);
    if (!qs.length) throw new Error('تعذّر توليد الأسئلة الشفهية — أعد المحاولة');
    ORAL = { active: true, lec: l, qs: qs, i: 0, log: [], busy: false, summary: false };
    ldHide();
    cOral();
    if (typeof speakText === 'function') speakText(qs[0].q, null, { styleKey: 'exam' });
  } catch (e) {
    ldHide();
    toast('❌ ' + (e.message || e), 4500);
  }
}

function renderOralStep(box) {
  var q = ORAL.qs[ORAL.i];
  if (!q) { finishOralExam(); return; }
  box.innerHTML =
    '<div class="hd"><small>السؤال الشفهي ' + (ORAL.i + 1) + ' من ' + ORAL.qs.length + ' · ' + esc(ORAL.lec.subject) + '</small>' +
      '<button type="button" class="tb-btn danger" onclick="ORAL.active=false;cOral()">إنهاء</button></div>' +
    '<div class="bar"><i style="width:' + Math.round((ORAL.i / ORAL.qs.length) * 100) + '%"></i></div>' +
    '<div class="card" style="margin-top:10px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>👨‍🏫 سؤال الأستاذ:</b>' +
        '<button type="button" class="x-btn" onclick="speakText(ORAL.qs[ORAL.i].q,null,{styleKey:\'exam\'})">🔊 استماع</button></div>' +
      '<p class="q-text" style="margin:4px 0 0">' + esc(q.q) + '</p>' +
    '</div>' +
    '<div class="card">' +
      '<label class="m" style="display:block;margin-bottom:6px">إجابتك (اكتبها أو استخدم الميكروفون):</label>' +
      '<textarea class="in" id="or-ans" rows="4" placeholder="اشرح إجابتك بأسلوبك كما لو كنت أمام اللجنة…"></textarea>' +
      '<div class="row" style="margin-top:8px">' +
        '<button type="button" class="btn g sm" onclick="toggleVoiceInput(\'or-ans\')">🎤 إملاء صوتي</button>' +
        '<button type="button" class="btn" id="or-sub" ' + (ORAL.busy ? 'disabled' : '') + ' onclick="submitOralAns()">' + (ORAL.busy ? 'جارٍ التقييم…' : 'إرسال للتقييم') + '</button>' +
      '</div>' +
    '</div>' +
    (ORAL.lastFb ? '<div class="exp"><b>تقييم الإجابة السابقة: ' + ORAL.lastFb.score + '/100</b><br>' + esc(ORAL.lastFb.fb) + (ORAL.lastFb.miss ? '<br><small>نقاط مفقودة: ' + esc(ORAL.lastFb.miss) + '</small>' : '') + '</div>' : '');
}

async function submitOralAns() {
  if (!ORAL || !ORAL.active || ORAL.busy) return;
  var ans = ($('or-ans') && $('or-ans').value || '').trim();
  if (ans.length < 3) return toast('اكتب أو تكلّم بإجابتك أولاً');
  var q = ORAL.qs[ORAL.i];
  ORAL.busy = true;
  if ($('or-sub')) { $('or-sub').disabled = true; $('or-sub').textContent = 'الأستاذ يقيّم إجابتك…'; }
  try {
    var raw = await callGroqMessages([
      { role: 'system', content: 'أنت أستاذ جامعي منصف تقيّم إجابة شفوية بناءً على الفهم لا الحفظ الحرفي. أرجع JSON فقط: {"score":0,"feedback":"تعليق مختصر مشجّع وموضوعي","missing":"النقاط الناقصة باختصار أو فارغ"}' },
      { role: 'user', content: 'السؤال: ' + q.q + '\nالإجابة النموذجية/النقاط: ' + (q.key || '') + '\nإجابة الطالب: ' + ans }
    ], 0.2, 450);
    var parsed = salvageJsonObjects(raw)[0] || {};
    var sc = Math.max(0, Math.min(100, parseInt(parsed.score, 10) || 0));
    var fb = String(parsed.feedback || 'تم تسجيل إجابتك.');
    var miss = String(parsed.missing || '');
    ORAL.log.push({ q: q.q, a: ans, score: sc, fb: fb, miss: miss });
    ORAL.lastFb = { score: sc, fb: fb, miss: miss };
    ORAL.i++;
    ORAL.busy = false;
    cOral();
    if (ORAL.active && ORAL.qs[ORAL.i] && typeof speakText === 'function') {
      setTimeout(function () { if (ORAL && ORAL.active && ORAL.qs[ORAL.i]) speakText(ORAL.qs[ORAL.i].q, null, { styleKey: 'exam' }); }, 350);
    }
  } catch (e) {
    ORAL.busy = false;
    toast('❌ تعذّر التقييم: ' + (e.message || e), 4500);
    cOral();
  }
}

function finishOralExam() {
  var total = ORAL.log.length || 1;
  var avg = Math.round(ORAL.log.reduce(function (a, x) { return a + x.score; }, 0) / total);
  ORAL.active = false;
  ORAL.summary = true;
  ORAL.finalScore = avg;
  getData().results.push({ subject: ORAL.lec.subject, title: 'شفهي: ' + ORAL.lec.title, correct: avg, total: 100, pct: avg, at: Date.now() });
  if (typeof MasteryEngine !== 'undefined' && ORAL.lec.subject) {
    MasteryEngine.recordAttempt(ORAL.lec.subject, avg, []);
  }
  bump(Math.max(1, Math.round(avg / 20)));
  persistData();
  if (typeof speakText === 'function') speakText('انتهى الامتحان الشفهي. علامتك النهائية هي ' + avg + ' من مئة.', null, { styleKey: 'exam' });
  cOral();
}

function renderOralSummaryHtml(o) {
  return '<div class="card" style="text-align:center"><h3>نتيجة اللجنة الشفهية</h3><div class="score-big">' + o.finalScore + '%</div><small>' + esc(o.lec.title) + '</small></div>' +
    o.log.map(function (it, idx) {
      return '<div class="card"><b>' + (idx + 1) + '. ' + esc(it.q) + '</b>' +
        '<div class="tag ' + (it.score >= 70 ? 'g' : 'w') + '" style="display:inline-block;margin:6px 0">' + it.score + '/100</div>' +
        '<small style="display:block">إجابتك: ' + esc(it.a) + '</small>' +
        '<div class="exp" style="margin-top:6px">' + esc(it.fb) + (it.miss ? '<br><small>نقاط للمراجعة: ' + esc(it.miss) + '</small>' : '') + '</div></div>';
    }).join('');
}
