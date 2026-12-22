/* ============================================================================
   الحرم الجامعي (Campus Studio):
   1. مشاركة حزم المحاضرات الخفيفة (.jmt.json) بين طلاب الدفعة (موفّر للباقة 20–80KB)
   2. استوديو البودكاست الأكاديمي (NotebookLM-Style Lecture Audio Brief)
   3. مولّد التوثيق الأكاديمي (APA 7 / IEEE / Harvard / MLA)
============================================================================ */
var CS_STATE = { tab: 'packs', lecId: '', citStyle: 'APA', audioSpeed: 1.0, playing: false };

function cCampus() {
  var box = $('jt-b') || $('view');
  var seg =
    '<div class="seg">' +
      '<button type="button" class="' + (CS_STATE.tab === 'packs' ? 'on' : '') + '" onclick="CS_STATE.tab=\'packs\';cCampus()">📦 حزم الدفعة</button>' +
      '<button type="button" class="' + (CS_STATE.tab === 'pod' ? 'on' : '') + '" onclick="CS_STATE.tab=\'pod\';cCampus()">🎧 بودكاست</button>' +
      '<button type="button" class="' + (CS_STATE.tab === 'cite' ? 'on' : '') + '" onclick="CS_STATE.tab=\'cite\';cCampus()">📑 التوثيق</button>' +
    '</div>';
  if (CS_STATE.tab === 'pod') { box.innerHTML = seg + renderPodcastHtml(); return; }
  if (CS_STATE.tab === 'cite') { box.innerHTML = seg + renderCitationsHtml(); return; }
  box.innerHTML = seg + renderPacksHtml();
}

/* --- 1. حزم المحاضرات القابلة للمشاركة (.jmt.json) --- */
function buildStudyPack(lecId) {
  var d = getData();
  var l = d.lectures.find(function (x) { return x.id === lecId; });
  if (!l) return null;
  var concepts = (typeof MasteryEngine !== 'undefined')
    ? MasteryEngine.list().filter(function (c) { return c.lectureId === lecId; }).map(function (c) {
        return { title: c.title, explanation: c.explanation || '', pageRef: c.pageRef || 1, importance: c.importance || 2 };
      })
    : [];
  var cards = (d.cards || []).filter(function (c) { return c.lecId === lecId; }).map(function (c) {
    return { q: c.q, a: c.a };
  });
  var questions = (d.myQuestions || []).filter(function (q) { return q.lecId === lecId; }).map(function (q) {
    return { q: q.q, o: q.o || q.options || [], a: q.a != null ? q.a : (q.answer || 0), e: q.e || q.explanation || '', imp: q.imp || 2, pg: q.pg || 1, t: q.t || '' };
  });
  return {
    format: 'jami3ati-pack-v1',
    exportedAt: new Date().toISOString(),
    lecture: {
      subject: l.subject,
      title: l.title,
      pages: lecPages(l).map(function (p) { return { n: p.n, text: p.text || '', src: p.src || 'pdf' }; }),
      summary: l.summary || '',
      audioScript: l.audioScript || '',
      cornell: l.cornell || null
    },
    concepts: concepts,
    cards: cards,
    questions: questions
  };
}

function importStudyPackObject(pack) {
  if (!pack || pack.format !== 'jami3ati-pack-v1' || !pack.lecture || !pack.lecture.title) {
    throw new Error('ملف الحزمة غير صالح (يجب أن يكون بصيغة jami3ati-pack-v1)');
  }
  var d = getData();
  var pl = pack.lecture;
  var newId = uid();
  var subj = String(pl.subject || 'مادة مشتركة').trim();
  var title = String(pl.title).trim();
  var dup = d.lectures.some(function (x) { return x.subject === subj && x.title === title; });
  if (dup) title = title + ' (مستوردة)';

  var newLec = {
    id: newId, subject: subj, title: title, date: iso(),
    pdfId: null, fname: '',
    pages: Array.isArray(pl.pages) && pl.pages.length ? pl.pages : [{ n: 1, text: '', src: 'manual' }],
    summary: String(pl.summary || ''), audioScript: String(pl.audioScript || ''), cornell: pl.cornell || null,
    hl: {}, chat: [], created: Date.now(), maxPage: 0, lastPage: 1
  };
  d.lectures.push(newLec);

  var addedConcepts = 0, addedCards = 0, addedQs = 0;
  if (Array.isArray(pack.concepts) && pack.concepts.length && typeof MasteryEngine !== 'undefined') {
    MasteryEngine.upsertConcepts(subj, newId, pack.concepts);
    addedConcepts = pack.concepts.length;
  }
  var nowMs = Date.now();
  (pack.cards || []).forEach(function (c, i) {
    if (!c || !c.q || !c.a) return;
    d.cards.push({ id: 'fc_' + nowMs + '_' + i, subject: subj, lecId: newId, q: String(c.q), a: String(c.a), s: 0.5, d: 5, stability: 0.5, difficulty: 5, reps: 0, lapses: 0, due: nowMs });
    addedCards++;
  });
  (pack.questions || []).forEach(function (q, i) {
    if (!q || !q.q || !Array.isArray(q.o) || q.o.length < 2) return;
    var rawA = parseInt(q.a, 10), ans = (rawA >= 0 && rawA < q.o.length) ? rawA : 0;
    d.myQuestions.push({ id: 'mq_' + nowMs + '_' + i, lecId: newId, subject: subj, lec: title, q: String(q.q), o: q.o.map(String), options: q.o.map(String), a: ans, answer: ans, e: String(q.e || ''), explanation: String(q.e || ''), imp: q.imp || 2, pg: q.pg || 1, t: String(q.t || '') });
    addedQs++;
  });
  return { title: title, concepts: addedConcepts, cards: addedCards, questions: addedQs };
}

function renderPacksHtml() {
  var ls = getData().lectures || [];
  return '<div class="card">' +
      '<b>📦 مشاركة حزم المحاضرات مع دفعتك</b>' +
      '<p class="m" style="margin:6px 0 10px">طالب واحد يجهّز المحاضرة (نص + ملخص + مفاهيم + بطاقات + أسئلة + بودكاست) ويشاركها كملف خفيف جداً (<b>20–80 KB</b> بدون PDF ثقيل) عبر تلغرام أو واتساب ليستفيد كل طلاب الدفعة بأقل استهلاك للإنترنت!</p>' +
      '<button type="button" class="btn" onclick="$(\'jmt-imp\').click()">📥 استيراد حزمة زميل (.jmt.json)</button>' +
      '<input type="file" id="jmt-imp" accept=".json,.jmt,application/json" style="display:none" onchange="handleImportPack(this)">' +
    '</div>' +
    '<h3>تصدير إحدى محاضراتك كحزمة خفيفة</h3>' +
    (ls.length ? ls.map(function (l) {
      return '<div class="it"><span class="grow"><b>' + esc(l.title) + '</b><small>' + esc(l.subject) + ' · ' + lecPages(l).length + ' صفحة' + (l.summary ? ' · ملخّصة' : '') + (l.audioScript ? ' · بودكاست' : '') + '</small></span>' +
        '<button type="button" class="chip ok" onclick="exportStudyPackFile(\'' + esc(l.id) + '\')">📤 تصدير</button></div>';
    }).join('') : '<div class="empty">لا توجد محاضرات لتصديرها بعد</div>');
}

function exportStudyPackFile(lecId) {
  var pack = buildStudyPack(lecId);
  if (!pack) return toast('المحاضرة غير موجودة');
  var fname = (pack.lecture.title || 'lecture').replace(/[\\/:*?"<>|]/g, '_') + '.jmt.json';
  downloadBlobFile(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json;charset=utf-8' }), fname);
  toast('تم تصدير الحزمة بنجاح ✓ (شارِكها مع دفعتك!)');
}

function handleImportPack(inp) {
  var f = inp.files && inp.files[0]; inp.value = '';
  if (!f) return;
  var r = new FileReader();
  r.onload = function () {
    try {
      var res = importStudyPackObject(JSON.parse(r.result));
      persistData().then(function () {
        toast('✅ استُوردت «' + res.title + '» (' + res.concepts + ' مفهوم · ' + res.cards + ' بطاقة · ' + res.questions + ' سؤال)', 5000);
        cCampus();
      });
    } catch (e) { toast('❌ ' + e.message, 4500); }
  };
  r.readAsText(f, 'UTF-8');
}

/* --- 2. استوديو البودكاست الأكاديمي (NotebookLM Audio Brief + Gemini 3.8 TTS) --- */
function renderPodcastHtml() {
  var ls = getData().lectures || [];
  if (!CS_STATE.lecId && ls.length) CS_STATE.lecId = ls[0].id;
  var cur = ls.find(function (x) { return x.id === CS_STATE.lecId; });
  if (!ls.length) return '<div class="empty"><span class="big">🎧</span>أضف محاضرة أولاً لتحويلها إلى حلقة بودكاست مسموعة</div>';

  var speeds = [0.85, 1.0, 1.25, 1.5];
  var podMode = CS_STATE.podMode || 'duo';
  var gReady = (typeof GeminiTTS !== 'undefined' && GeminiTTS.isActive());
  var gCfg = (typeof GeminiTTS !== 'undefined') ? GeminiTTS.getConfig() : { voice: 'Charon', voice2: 'Zephyr' };
  var hasDuo = cur && cur.audioScript && (typeof GeminiTTS !== 'undefined' && !!GeminiTTS.parseDialogueTurns(cur.audioScript));

  return '<div class="card">' +
    '<b>🎧 استوديو البودكاست الأكاديمي</b>' +
    '<p class="m" style="margin:6px 0 8px">يحوّل محاضرتك إلى حلقة إذاعية مشوّقة (بصوت واحد أو حوار بين مذيعين بأسلوب NotebookLM) — تُحفظ أوفلاين وتعمل بأصوات Gemini الحديثة!</p>' +
    '<div class="row" style="margin-bottom:8px;align-items:center">' +
      '<span class="chip ' + (gReady ? 'ok' : '') + '">' + (gReady ? '✨ Gemini TTS: ' + esc(gCfg.voice2) + ' + ' + esc(gCfg.voice) : '📱 صوت المتصفح (أضف مفتاح Gemini للاستوديو)') + '</span>' +
    '</div>' +
    fld('اختر المحاضرة', '<select class="in" onchange="stopSpeaking();CS_STATE.playing=false;CS_STATE.lecId=this.value;cCampus()">' +
      ls.map(function (l) { return '<option value="' + esc(l.id) + '" ' + (l.id === CS_STATE.lecId ? 'selected' : '') + '>' + esc(l.subject) + ' — ' + esc(l.title) + (l.audioScript ? ' 🎧' : '') + '</option>'; }).join('') +
    '</select>') +
    '<div class="row-wrap" style="margin-bottom:10px">' +
      '<button type="button" class="pill ' + (podMode === 'duo' ? 'on' : '') + '" onclick="CS_STATE.podMode=\'duo\';cCampus()">👥 حوار مذيعين (NotebookLM)</button>' +
      '<button type="button" class="pill ' + (podMode === 'solo' ? 'on' : '') + '" onclick="CS_STATE.podMode=\'solo\';cCampus()">🎙️ مقدّم واحد</button>' +
    '</div>' +
    '<button type="button" class="btn" style="margin-bottom:8px;background:linear-gradient(135deg,#1c1917,#431c0d,#8f3a1f);border:1px solid rgba(240,196,108,.24)" onclick="openSubjectPodcast(\'' + esc(cur.subject) + '\',\'' + esc(cur.id) + '\')">فتح الاستوديو الكامل داخل المادة (حرفي + متابعة + تحميل الكل)</button>' +
    '<button type="button" class="btn g" onclick="generateLecturePodcast(\'' + esc(cur.id) + '\')">✨ ' + (cur.audioScript ? 'إعادة توليد حلقة البودكاست' : 'ولّد حلقة البودكاست الآن') + '</button>' +
  '</div>' +
  (cur && cur.audioScript
    ? '<div class="card">' +
        '<div class="row-wrap" style="margin-bottom:8px">' +
          '<button type="button" class="btn sm" onclick="playPodcast(\'' + esc(cur.id) + '\')">▶ تشغيل الحلقة' + (hasDuo && gReady ? ' (صوتان)' : '') + '</button>' +
          '<button type="button" class="btn g sm" onclick="stopSpeaking();CS_STATE.playing=false;toast(\'تم الإيقاف\')">⏹ إيقاف</button>' +
          (gReady ? '<button type="button" class="btn g sm" onclick="downloadPodcastWav(\'' + esc(cur.id) + '\')">⬇️ حفظ WAV</button>' : '') +
        '</div>' +
        '<div class="row-wrap" style="margin-bottom:10px">' + speeds.map(function (sp) {
          return '<button type="button" class="pill ' + (CS_STATE.audioSpeed === sp ? 'on' : '') + '" onclick="setPodcastSpeed(' + sp + ')">' + sp + '×</button>';
        }).join('') + '</div>' +
        '<div class="box" style="white-space:pre-wrap;line-height:1.9;font-size:13.5px;max-height:280px;overflow-y:auto">' + esc(cur.audioScript) + '</div>' +
      '</div>'
    : '');
}

function setPodcastSpeed(sp) {
  CS_STATE.audioSpeed = sp;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.setPlaybackRate) GeminiTTS.setPlaybackRate(sp);
  cCampus();
}

async function generateLecturePodcast(lecId) {
  var l = getData().lectures.find(function (x) { return x.id === lecId; });
  if (!l) return;
  var duo = (CS_STATE.podMode || 'duo') === 'duo';
  ldShow('استخراج PDF وكتابة حلقة البودكاست');
  try {
    if (l.pdfId && typeof VisionOcr !== 'undefined') {
      if (VisionOcr.ensureFullText) await VisionOcr.ensureFullText(l, function (p, m) { ldSet(p * 0.45, m); });
      else if (VisionOcr.ensureText) await VisionOcr.ensureText(l, 'all', function (p, m) { ldSet(p * 0.45, m); });
    }
    var txt = lecText(l).slice(0, 14000);
    if (txt.trim().length < 40) throw new Error('النص قصير جداً — تأكد من وضوح ملف PDF');
    ldSet(60, duo ? 'إعداد حوار إذاعي دقيق بين مذيعين…' : 'إعداد شرح إذاعي مفصّل…');
    var sysPrompt = duo
      ? 'أنت معدّ بودكاست جامعي عربي رائع (بأسلوب NotebookLM). اكتب حواراً إذاعياً طبيعياً شاملاً لا يُسقط أي فكرة رئيسية بين شخصين فقط: «المذيع:» (يطرح أسئلة ذكية بلغة عربية فصحى دافئة ويبسّط للطالب) و«الدكتور:» (يشرح كل مفهوم ومثال بدقة). التزم بوضع اسم المتحدث متبوعاً بنقطتين رأسيتين في بداية كل سطر (المذيع: ... ثم الدكتور: ...)، وبدون أي رموز Markdown أو نجوم.'
      : 'أنت أستاذ جامعي عربي تشرح المحاضرة صوتياً بدقة ووضوح، دون إسقاط التعريفات أو القوانين أو الأمثلة، وبلا رموز Markdown أو نجوم كي يُنطق صوتياً بسلاسة.';
    var script = await callGroqMessages([
      { role: 'system', content: sysPrompt },
      { role: 'user', content: 'المحاضرة: ' + l.title + ' (' + l.subject + ')\n\n' + txt }
    ], 0.45, 2200);
    l.audioScript = String(script || '').replace(/[#*_`]/g, '').trim();
    await persistData();
    ldHide();
    toast('🎧 حلقة البودكاست جاهزة ومحفوظة أوفلاين!');
    cCampus();
  } catch (e) { ldHide(); toast('❌ ' + (e.message || e), 4500); }
}

function playPodcast(lecId) {
  var l = getData().lectures.find(function (x) { return x.id === lecId; });
  if (!l || !l.audioScript) return;
  if (typeof stopSpeaking === 'function') stopSpeaking();
  CS_STATE.playing = true;

  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.isActive()) {
    var hasDuo = !!GeminiTTS.parseDialogueTurns(l.audioScript);
    toast(hasDuo ? '🎧 جارٍ تجهيز الحوار الصوتي (Gemini Studio)…' : '🎧 جارٍ تجهيز الحلقة (Gemini TTS)…', 3500);
    var started = GeminiTTS.speak(
      l.audioScript,
      {
        model: GeminiTTS.STUDIO_MODEL,
        styleKey: 'podcast',
        multiSpeaker: hasDuo,
        maxLen: 4800,
        rate: CS_STATE.audioSpeed || 1.0,
        timeoutMs: 65000
      },
      function () { CS_STATE.playing = false; },
      function (reason) {
        if (!CS_STATE.playing) return;
        toast('⚠ تعذّر صوت Gemini (' + (reason || 'اتصال') + ') — تم التحويل لصوت المتصفح', 3500);
        _playPodcastBrowser(l.audioScript);
      }
    );
    if (started) return;
  }
  _playPodcastBrowser(l.audioScript);
}

function _playPodcastBrowser(script) {
  if (!window.speechSynthesis) { CS_STATE.playing = false; return toast('النطق الصوتي غير مدعوم على هذا الجهاز'); }
  window.speechSynthesis.cancel();
  var clean = String(script || '').replace(/\s+/g, ' ').slice(0, 3500);
  var parts = clean.match(/[^.!?؟۔\n]+[.!?؟۔]?/g) || [clean];
  var vs = window.speechSynthesis.getVoices();
  var v = vs.filter(function (x) { return /^ar/i.test(x.lang); })[0];
  var i = 0;
  toast('🎧 جارٍ التشغيل بصوت المتصفح (' + (CS_STATE.audioSpeed || 1.0) + '×)');
  function next() {
    if (!CS_STATE.playing || i >= parts.length) { CS_STATE.playing = false; return; }
    var u = new SpeechSynthesisUtterance(parts[i++].trim());
    u.lang = v ? v.lang : 'ar-SA';
    if (v) u.voice = v;
    u.rate = CS_STATE.audioSpeed || 1.0;
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  }
  next();
}

async function downloadPodcastWav(lecId) {
  var l = getData().lectures.find(function (x) { return x.id === lecId; });
  if (!l || !l.audioScript) return;
  if (typeof GeminiTTS === 'undefined' || !GeminiTTS.isActive()) {
    toast('أضف مفتاح Gemini أو فعّل بوابة السيرفر لتصدير الصوت');
    return;
  }
  ldShow('تجهيز ملف البودكاست الصوتي (WAV)');
  try {
    var hasDuo = !!GeminiTTS.parseDialogueTurns(l.audioScript);
    var res = await GeminiTTS.synthesizeToBlob(l.audioScript, {
      model: GeminiTTS.STUDIO_MODEL,
      styleKey: 'podcast',
      multiSpeaker: hasDuo,
      maxLen: 4800,
      timeoutMs: 70000
    });
    ldHide();
    var fname = (l.title || 'podcast').replace(/[\\/:*?"<>|]/g, '_') + '.wav';
    downloadBlobFile(res.blob, fname);
    toast(res.cached ? '✅ حُفظ ملف الصوت من الذاكرة المحلية!' : '✅ تم توليد وحفظ ملف الصوت (.wav) بنجاح!');
  } catch (e) {
    ldHide();
    toast('❌ تعذّر تصدير الصوت: ' + (e.message || e), 4500);
  }
}

/* --- 3. مولّد التوثيق الأكاديمي للبحوث والتقارير (APA / IEEE / Harvard / MLA) --- */
function formatCitation(ref, style) {
  var author = String(ref.author || 'مؤلف غير محدد').trim();
  var title = String(ref.title || 'بدون عنوان').trim();
  var year = String(ref.year || new Date().getFullYear()).trim();
  var url = String(ref.url || '').trim();
  if (style === 'IEEE') {
    return author + ', "' + title + '," ' + year + '.' + (url ? ' [Online]. Available: ' + url : '');
  }
  if (style === 'Harvard') {
    return author + ' (' + year + ') ' + title + '.' + (url ? ' Available at: ' + url : '');
  }
  if (style === 'MLA') {
    return author + '. "' + title + '." ' + year + (url ? ', ' + url : '') + '.';
  }
  // APA 7
  return author + '. (' + year + '). ' + title + '.' + (url ? ' ' + url : '');
}

function renderCitationsHtml() {
  var refs = (typeof rfsList === 'function') ? rfsList() : [];
  var styles = ['APA', 'IEEE', 'Harvard', 'MLA'];
  return '<div class="card">' +
    '<b>📑 مولّد التوثيق الأكاديمي (للأبحاث وحلقات البحث)</b>' +
    '<div class="row-wrap" style="margin:10px 0">' + styles.map(function (st) {
      return '<button type="button" class="pill ' + (CS_STATE.citStyle === st ? 'on' : '') + '" onclick="CS_STATE.citStyle=\'' + st + '\';cCampus()">' + st + '</button>';
    }).join('') + '</div>' +
    '<small>يسحب تلقائياً من مراجعك المحفوظة في أداة «المراجع والكتب».</small>' +
  '</div>' +
  (refs.length ? refs.map(function (r, i) {
    var cit = formatCitation(r, CS_STATE.citStyle);
    return '<div class="card">' +
      '<div style="font-size:13px;line-height:1.7;user-select:text" dir="auto">' + esc(cit) + '</div>' +
      '<button type="button" class="btn g sm" style="margin-top:8px" onclick="copyCit(' + i + ')">📋 نسخ الاقتباس (' + CS_STATE.citStyle + ')</button>' +
    '</div>';
  }).join('') : '<div class="empty">أضف مراجع أولاً في أداة «المراجع والكتب» أو «ويكيبيديا» لتوليد توثيقها فوراً</div>');
}

function copyCit(i) {
  var refs = (typeof rfsList === 'function') ? rfsList() : [];
  if (!refs[i]) return;
  var txt = formatCitation(refs[i], CS_STATE.citStyle);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('تم نسخ التوثيق ✓'); }).catch(function () { if (typeof _fbCopy === 'function') _fbCopy(txt); });
  } else if (typeof _fbCopy === 'function') { _fbCopy(txt); }
}
