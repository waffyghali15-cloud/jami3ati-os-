/* ============================================================================
   استوديو البودكاست والصوت الكامل داخل بوابة المواد (Subject Podcast Studio)
   - زر فخم وكبير داخل كل مادة يفتح الاستوديو مباشرةً
   - 3 أوضاع:
     1. قراءة حرفية كاملة للمحاضرة (الافتراضي — يأخذ المحاضرة كلها كلمة بكلمة)
     2. شرح أكاديمي مفصّل (أعمق وأدق من الملخّص البسيط)
     3. حوار إذاعي بين مذيعين (NotebookLM + أصوات Gemini 3.8 المتعددة)
   - إيقاف مؤقت ومتابعة حقيقية من نفس الثانية ونفس الجزء حتى بعد إغلاق التطبيق
   - استخراج تلقائي وفوري لنص PDF قبل التشغيل أو التوليد أو التحميل في أي حالة
   - تحميل كل شيء أوفلاين: WAV كامل مدمج + PDF نصي + TXT + PDF أصلي + حزمة دراسة
============================================================================ */
var SP = {
  open: false,
  subject: '',
  lecId: '',
  mode: 'verbatim',
  speed: 1.0,
  chunks: [],
  chunkIdx: 0,
  status: 'idle', /* idle | loading | playing | paused | done | error */
  engineUsed: 'gemini',
  timeSec: 0,
  durSec: 0,
  runToken: 0,
  lastSaveTs: 0,
  brParts: [],
  brPartIdx: 0,
  brChunkBase: 0,
  busyMsg: ''
};

function _spFindLec(id) {
  return (getData().lectures || []).find(function (x) { return x.id === id; }) || null;
}

function _spSubjectLecs(subj) {
  return (getData().lectures || [])
    .filter(function (l) { return l.subject === subj; })
    .sort(function (a, b) {
      return a.title.localeCompare(b.title, 'ar', { numeric: true }) || (a.created || 0) - (b.created || 0);
    });
}

function _spTextStats(l) {
  var ps = lecPages(l);
  var total = ps.length;
  var filled = 0;
  var chars = 0;
  var words = 0;
  for (var i = 0; i < ps.length; i++) {
    var t = String((ps[i] && ps[i].text) || '')
      .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
      .trim();
    if (t.length >= 25) filled++;
    chars += t.length;
    if (t) words += t.split(/\s+/).length;
  }
  return { totalPages: total, filledPages: filled, missingPages: Math.max(0, total - filled), chars: chars, words: words, needsExtract: !!(l.pdfId && (total === 0 || filled < total)) };
}

function _spRawTextForMode(l, mode) {
  if (!l) return '';
  if (mode === 'deep') return String(l.deepAudioScript || '').trim();
  if (mode === 'duo') return String(l.audioScript || '').trim();
  /* القراءة الحرفية الكاملة: جميع صفحات المحاضرة بالترتيب بدون حذف */
  return lecPages(l).map(function (p) {
    var t = String((p && p.text) || '').trim();
    return t;
  }).filter(Boolean).join('\n\n');
}

function _spChunksFor(l, mode) {
  var raw = _spRawTextForMode(l, mode);
  if (!raw) return [];
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.splitTextIntoChunks) {
    var maxCh = (mode === 'duo') ? 2400 : 1500;
    return GeminiTTS.splitTextIntoChunks(raw, maxCh);
  }
  return [raw];
}

function _spOverallPct() {
  var n = SP.chunks.length || 1;
  var inside = SP.durSec > 0 ? Math.min(1, SP.timeSec / SP.durSec) : 0;
  if (SP.status === 'done') return 100;
  return Math.max(0, Math.min(100, Math.round(((SP.chunkIdx + inside) / n) * 100)));
}

function _spPersistPos(force) {
  if (!SP.lecId || typeof GeminiTTS === 'undefined' || !GeminiTTS.saveProgress) return;
  var now = Date.now();
  if (!force && now - SP.lastSaveTs < 1400) return;
  SP.lastSaveTs = now;
  GeminiTTS.saveProgress(SP.lecId, SP.mode, {
    chunkIndex: SP.chunkIdx,
    chunkCount: Math.max(1, SP.chunks.length),
    timeSec: SP.engineUsed === 'browser' ? SP.brPartIdx : SP.timeSec,
    durationSec: SP.engineUsed === 'browser' ? (SP.brParts.length || 0) : SP.durSec,
    pct: _spOverallPct()
  });
}

function _spRestorePos(lecId, mode) {
  SP.chunkIdx = 0;
  SP.timeSec = 0;
  SP.durSec = 0;
  SP.brPartIdx = 0;
  if (!lecId || typeof GeminiTTS === 'undefined' || !GeminiTTS.getProgress) return null;
  var p = GeminiTTS.getProgress(lecId, mode);
  if (!p) return null;
  if (SP.chunks.length && p.chunkIndex < SP.chunks.length) {
    SP.chunkIdx = p.chunkIndex;
    SP.timeSec = p.timeSec || 0;
    SP.durSec = p.durationSec || 0;
    if (p.timeSec >= 1) SP.brPartIdx = Math.floor(p.timeSec);
  }
  return p;
}

function _spFmtSec(s) {
  s = Math.max(0, Math.floor(Number(s) || 0));
  var m = Math.floor(s / 60);
  var r = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
}

/* استخراج تلقائي وفوري لنص PDF في أي حالة قبل التشغيل أو التوليد أو التصدير */
async function ensurePodcastText(l, force) {
  if (!l) return 0;
  var st = _spTextStats(l);
  if (!l.pdfId) return st.chars;
  if (!force && !st.needsExtract && st.chars >= 40) return st.chars;
  if (typeof VisionOcr === 'undefined' || !VisionOcr.ensureFullText) {
    return st.chars;
  }
  ldShow('استخراج نص PDF فوراً');
  try {
    var len = await VisionOcr.ensureFullText(l, function (pct, msg) {
      ldSet(pct, msg);
    }, { force: !!force });
    await persistData();
    ldHide();
    return len;
  } catch (e) {
    ldHide();
    toast('⚠ تعذّر إكمال استخراج PDF: ' + (e.message || e), 4000);
    return _spTextStats(l).chars;
  }
}

function _spExitGuard(done) {
  spPause(true);
  SP.open = false;
  window.OV_EXIT_GUARD = null;
  if (typeof done === 'function') done();
}

/* فتح استوديو البودكاست والصوت داخل المادة */
function openSubjectPodcast(subjectName, lecId) {
  var subj = String(subjectName || (typeof jmtSubjOpen !== 'undefined' ? jmtSubjOpen : '') || '').trim();
  var lecs = subj ? _spSubjectLecs(subj) : (getData().lectures || []);
  if (!lecs.length) {
    toast('أضف محاضرة واحدة على الأقل داخل هذه المادة أولاً');
    return;
  }

  /* حفظ أي موضع تشغيل سابق قبل التبديل */
  if (SP.status === 'playing') spPause(true);

  SP.open = true;
  SP.subject = subj || lecs[0].subject;
  if (lecId && lecs.some(function (x) { return x.id === lecId; })) {
    SP.lecId = lecId;
  } else {
    /* اختيار آخر محاضرة كان الطالب يستمع إليها في هذه المادة */
    var bestLec = null, bestTs = 0;
    if (typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) {
      lecs.forEach(function (x) {
        var p = GeminiTTS.getBestProgressForLecture(x.id);
        if (p && (p.updatedAt || 0) > bestTs) { bestTs = p.updatedAt; bestLec = x; }
      });
    }
    SP.lecId = (bestLec && bestLec.id) || lecs[0].id;
  }
  if (!SP.mode) SP.mode = 'verbatim';
  var l = _spFindLec(SP.lecId);
  SP.chunks = _spChunksFor(l, SP.mode);
  _spRestorePos(SP.lecId, SP.mode);
  SP.status = (SP.chunkIdx > 0 || SP.timeSec > 0.5) ? 'paused' : 'idle';

  _spRender();
}

function spClose() {
  spPause(true);
  SP.open = false;
  window.OV_EXIT_GUARD = null;
  forceCloseOv();
  render();
}

function spSelectLecture(lecId) {
  if (SP.status === 'playing') spPause(true);
  else _spPersistPos(true);
  SP.runToken++;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  SP.lecId = lecId;
  var l = _spFindLec(lecId);
  SP.chunks = _spChunksFor(l, SP.mode);
  _spRestorePos(lecId, SP.mode);
  SP.status = (SP.chunkIdx > 0 || SP.timeSec > 0.5) ? 'paused' : 'idle';
  _spRender();
}

function spSelectMode(mode) {
  if (SP.status === 'playing') spPause(true);
  else _spPersistPos(true);
  SP.runToken++;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  SP.mode = mode;
  var l = _spFindLec(SP.lecId);
  SP.chunks = _spChunksFor(l, SP.mode);
  _spRestorePos(SP.lecId, SP.mode);
  SP.status = (SP.chunkIdx > 0 || SP.timeSec > 0.5) ? 'paused' : 'idle';
  _spRender();
}

function spSetSpeed(sp) {
  SP.speed = sp;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.setPlaybackRate) GeminiTTS.setPlaybackRate(sp);
  _spRenderLiveBar();
  $$('.sp-spd-pill').forEach(function (el) {
    el.classList.toggle('on', Number(el.getAttribute('data-sp')) === sp);
  });
}

function _spRender() {
  var lecs = _spSubjectLecs(SP.subject);
  var l = _spFindLec(SP.lecId) || lecs[0];
  if (!l) return;
  SP.lecId = l.id;
  SP.chunks = _spChunksFor(l, SP.mode);
  if (SP.chunkIdx >= SP.chunks.length && SP.chunks.length) SP.chunkIdx = 0;

  var st = _spTextStats(l);
  var gReady = (typeof GeminiTTS !== 'undefined' && GeminiTTS.isActive());
  var gCfg = (typeof GeminiTTS !== 'undefined') ? GeminiTTS.getConfig() : { voice: 'Charon', voice2: 'Zephyr' };
  var hasPos = (SP.chunkIdx > 0 || SP.timeSec > 0.5 || SP.brPartIdx > 0);
  var pct = _spOverallPct();
  var speeds = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5, 1.75, 2.0];
  var saved = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getProgress) ? GeminiTTS.getProgress(l.id, SP.mode) : null;
  var modeLabel = SP.mode === 'verbatim' ? 'قراءة حرفية كاملة' : SP.mode === 'deep' ? 'شرح أكاديمي مفصّل' : 'حوار مذيعين (NotebookLM)';

  var playBtnText = SP.status === 'playing'
    ? '⏸ إيقاف مؤقت'
    : SP.status === 'loading'
      ? '⏳ جارٍ التجهيز…'
      : (hasPos || (saved && saved.pct > 0 && saved.pct < 100))
        ? '▶ متابعة من حيث توقفت (' + (SP.chunkIdx + 1) + '/' + Math.max(1, SP.chunks.length) + ')'
        : '▶ تشغيل المحاضرة كاملة';

  var extractBadge = !l.pdfId
    ? '<span class="chip ok">📝 نص محفوظ (' + st.words + ' كلمة)</span>'
    : st.needsExtract
      ? '<span class="chip" style="background:rgba(217,119,6,.18);color:#d97706">⚠ ' + st.missingPages + ' من ' + st.totalPages + ' صفحة PDF تحتاج استخراج نص</span>'
      : '<span class="chip ok">✅ استُخرج كامل PDF (' + st.totalPages + '/' + st.totalPages + ' صفحة · ' + st.words + ' كلمة)</span>';

  var needGen = (SP.mode !== 'verbatim' && !SP.chunks.length);

  var html =
    '<div class="ov-head">' +
      '<button type="button" class="x-btn danger" onclick="spClose()">✕ إغلاق</button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🎧 استوديو الصوت — ' + esc(SP.subject) + '</b>' +
      '<button type="button" class="x-btn" onclick="spClose();go(\'settings\')" title="إعدادات أصوات Gemini">⚙</button>' +
    '</div>' +
    '<div class="ov-body">' +
      /* بطاقة الاختيار والاستخراج الفوري */
      '<div class="card sp-card-top">' +
        '<div class="row-wrap" style="margin-bottom:8px;gap:6px">' +
          '<span class="chip ' + (gReady ? 'ok' : '') + '">' + (gReady ? '✨ Gemini 3.8 (' + esc(SP.mode === 'duo' ? gCfg.voice2 + ' + ' + gCfg.voice : gCfg.voice) + ')' : '📱 صوت المتصفح (أضف مفتاح Gemini لجودة الاستوديو)') + '</span>' +
          extractBadge +
        '</div>' +
        fld('اختر المحاضرة داخل «' + esc(SP.subject) + '»', '<select class="in" onchange="spSelectLecture(this.value)">' +
          lecs.map(function (x) {
            var p = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) ? GeminiTTS.getBestProgressForLecture(x.id) : null;
            var xs = _spTextStats(x);
            return '<option value="' + esc(x.id) + '" ' + (x.id === l.id ? 'selected' : '') + '>' +
              esc(x.title) + ' (' + xs.totalPages + ' ص' + (p && p.pct > 0 ? ' · ' + p.pct + '%' : '') + ')' +
            '</option>';
          }).join('') +
        '</select>') +
        '<div class="row-wrap" style="margin-top:6px">' +
          '<button type="button" class="pill ' + (SP.mode === 'verbatim' ? 'on' : '') + '" onclick="spSelectMode(\'verbatim\')">📖 قراءة حرفية كاملة</button>' +
          '<button type="button" class="pill ' + (SP.mode === 'deep' ? 'on' : '') + '" onclick="spSelectMode(\'deep\')">🎓 شرح أكاديمي مفصّل</button>' +
          '<button type="button" class="pill ' + (SP.mode === 'duo' ? 'on' : '') + '" onclick="spSelectMode(\'duo\')">👥 حوار مذيعين</button>' +
        '</div>' +
        (l.pdfId
          ? '<div class="row-wrap" style="margin-top:8px">' +
              '<button type="button" class="btn g sm" onclick="spExtractNow(' + (st.needsExtract ? 'false' : 'true') + ')">' + (st.needsExtract ? '📄 استخراج نص PDF فوراً' : '🔄 إعادة استخراج نص PDF') + '</button>' +
              '<button type="button" class="btn g sm" onclick="spClose();viewLecture(\'' + esc(l.id) + '\')">📖 فتح المحاضرة</button>' +
            '</div>'
          : '') +
      '</div>' +

      /* المشغّل الصوتي الفخم مع الإيقاف المؤقت والمتابعة الحقيقية */
      '<div class="sp-player">' +
        '<div class="sp-pl-head">' +
          '<div>' +
            '<div class="sp-pl-mode">' + esc(modeLabel) + '</div>' +
            '<div class="sp-pl-title">' + esc(l.title) + '</div>' +
          '</div>' +
          '<div class="sp-wave ' + (SP.status === 'playing' ? 'on' : '') + '" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>' +
        '</div>' +
        '<div class="sp-prog-wrap">' +
          '<div class="sp-prog"><i id="sp-prog-fill" style="width:' + pct + '%"></i></div>' +
          '<div class="sp-prog-meta">' +
            '<span id="sp-pos-lbl">' + (SP.chunks.length ? ('الجزء ' + (SP.chunkIdx + 1) + ' من ' + SP.chunks.length) : (needGen ? 'بانتظار التوليد' : 'جاهز للاستخراج')) + '</span>' +
            '<span id="sp-time-lbl" dir="ltr">' + (SP.engineUsed === 'browser' ? '' : (_spFmtSec(SP.timeSec) + (SP.durSec > 0 ? ' / ' + _spFmtSec(SP.durSec) : '') + ' · ')) + pct + '%</span>' +
          '</div>' +
        '</div>' +
        '<div id="sp-st-msg" class="sp-st-msg">' + esc(SP.busyMsg || (SP.status === 'paused' ? '⏸ متوقف مؤقتاً — سيُكمل من نفس اللحظة تماماً' : SP.status === 'playing' ? '🔊 جارٍ الإلقاء الصوتي…' : SP.status === 'done' ? '✅ اكتملت المحاضرة بالكامل' : '')) + '</div>' +

        (needGen
          ? '<button type="button" class="sp-main-btn" onclick="spGenerateScript()">✨ ' + (SP.mode === 'deep' ? 'إعداد الشرح الأكاديمي المفصّل الآن' : 'إعداد حوار المذيعين (NotebookLM) الآن') + '</button>'
          : '<button type="button" class="sp-main-btn ' + (SP.status === 'playing' ? 'playing' : '') + '" id="sp-main-btn" onclick="spTogglePlay()">' + playBtnText + '</button>') +

        '<div class="sp-ctrl-row">' +
          '<button type="button" class="sp-cbtn" onclick="spStepChunk(-1)" title="الجزء السابق">⏮</button>' +
          '<button type="button" class="sp-cbtn" onclick="spSkip(-15)" title="رجوع 15 ثانية">⏪ 15ث</button>' +
          '<button type="button" class="sp-cbtn" onclick="spSkip(15)" title="تقديم 15 ثانية">15ث ⏩</button>' +
          '<button type="button" class="sp-cbtn" onclick="spStepChunk(1)" title="الجزء التالي">⏭</button>' +
          '<button type="button" class="sp-cbtn" onclick="spRestart()" title="إعادة من البداية">↺ البداية</button>' +
        '</div>' +

        '<div class="row-wrap" style="margin-top:10px;justify-content:center;gap:5px">' +
          speeds.map(function (sp) {
            return '<button type="button" class="pill sp-spd-pill ' + (SP.speed === sp ? 'on' : '') + '" data-sp="' + sp + '" onclick="spSetSpeed(' + sp + ')">' + sp + '×</button>';
          }).join('') +
        '</div>' +

        (SP.mode !== 'verbatim' && SP.chunks.length
          ? '<div style="text-align:center;margin-top:10px"><button type="button" class="btn g sm" onclick="spGenerateScript()">🔄 إعادة توليد ' + (SP.mode === 'deep' ? 'الشرح المفصّل' : 'الحوار') + '</button></div>'
          : '') +
      '</div>' +

      /* قسم تحميل كل شيء أوفلاين */
      '<div class="card">' +
        '<b style="display:block;margin-bottom:8px">⬇️ تحميل كل شيء للطالب (أوفلاين)</b>' +
        '<div class="sp-dl-grid">' +
          '<button type="button" class="btn sm" onclick="spDownloadFullAudio()">🎵 الصوت الكامل (.wav)</button>' +
          '<button type="button" class="btn g sm" onclick="spDownloadPdf()">📄 النص الكامل (PDF)</button>' +
          '<button type="button" class="btn g sm" onclick="spDownloadTxt()">📝 النص الكامل (.txt)</button>' +
          (l.pdfId ? '<button type="button" class="btn g sm" onclick="exportOriginalLecturePdf(_spFindLec(SP.lecId))">📕 PDF الأصلي</button>' : '') +
          '<button type="button" class="btn g sm" onclick="spDownloadPack()">📦 حزمة المحاضرة</button>' +
          '<button type="button" class="btn g sm" onclick="spDownloadAllSubject()">🗂️ كل محاضرات المادة</button>' +
        '</div>' +
        '<small style="display:block;margin-top:6px;color:var(--mut)">يتم استخراج نص PDF تلقائياً وفورياً قبل أي تحميل إذا كانت هناك صفحات لم تُستخرج بعد.</small>' +
      '</div>' +

      /* نص المحاضرة مقسّماً إلى أجزاء قابلة للضغط للقفز الفوري */
      (SP.chunks.length
        ? '<div class="card">' +
            '<div class="hd" style="margin-bottom:8px"><b>📜 نص الإلقاء الكامل (' + SP.chunks.length + ' جزء)</b><small>اضغط أي جزء للانتقال إليه</small></div>' +
            '<div class="sp-chunks">' +
              SP.chunks.map(function (ch, idx) {
                var active = idx === SP.chunkIdx;
                return '<div class="sp-chunk ' + (active ? 'on' : '') + '" id="sp-ch-' + idx + '" onclick="spJumpToChunk(' + idx + ')">' +
                  '<div class="sp-chunk-hd"><b>جزء ' + (idx + 1) + '</b><span>' + ch.length + ' حرف' + (active ? ' · الموضع الحالي' : '') + '</span></div>' +
                  '<div class="sp-chunk-tx">' + esc(ch) + '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>'
        : '') +
    '</div>';

  openOv(html, _spExitGuard);
}

function _spRenderLiveBar() {
  var fill = $('sp-prog-fill');
  var pos = $('sp-pos-lbl');
  var tm = $('sp-time-lbl');
  var st = $('sp-st-msg');
  var btn = $('sp-main-btn');
  var pct = _spOverallPct();
  if (fill) fill.style.width = pct + '%';
  if (pos && SP.chunks.length) pos.textContent = 'الجزء ' + (SP.chunkIdx + 1) + ' من ' + SP.chunks.length;
  if (tm) tm.textContent = (SP.engineUsed === 'browser' ? '' : (_spFmtSec(SP.timeSec) + (SP.durSec > 0 ? ' / ' + _spFmtSec(SP.durSec) : '') + ' · ')) + pct + '%';
  if (st) {
    st.textContent = SP.busyMsg || (SP.status === 'paused' ? '⏸ متوقف مؤقتاً عند ' + _spFmtSec(SP.timeSec) : SP.status === 'playing' ? '🔊 جارٍ الإلقاء الصوتي…' : SP.status === 'done' ? '✅ اكتملت المحاضرة بالكامل' : '');
  }
  if (btn) {
    btn.classList.toggle('playing', SP.status === 'playing');
    btn.textContent = SP.status === 'playing'
      ? '⏸ إيقاف مؤقت'
      : SP.status === 'loading'
        ? '⏳ جارٍ التجهيز…'
        : (SP.chunkIdx > 0 || SP.timeSec > 0.5 || SP.brPartIdx > 0)
          ? '▶ متابعة من حيث توقفت (' + (SP.chunkIdx + 1) + '/' + Math.max(1, SP.chunks.length) + ')'
          : '▶ تشغيل المحاضرة كاملة';
  }
  $$('.sp-chunk').forEach(function (el, idx) { el.classList.toggle('on', idx === SP.chunkIdx); });
}

async function spExtractNow(force) {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  var len = await ensurePodcastText(l, !!force);
  SP.chunks = _spChunksFor(l, SP.mode);
  toast(len > 20 ? ('✅ استُخرج نص المحاضرة بالكامل (' + _spTextStats(l).words + ' كلمة)') : '⚠ لم يُعثر على نص قابل للاستخراج');
  _spRender();
}

async function spTogglePlay() {
  if (SP.status === 'playing') {
    spPause(false);
    return;
  }
  if (SP.status === 'paused' && SP.engineUsed === 'gemini' && typeof GeminiTTS !== 'undefined' && GeminiTTS.getPlaybackState().paused) {
    if (GeminiTTS.resume()) {
      SP.status = 'playing';
      SP.busyMsg = '';
      _spRenderLiveBar();
      return;
    }
  }
  var l = _spFindLec(SP.lecId);
  if (!l) return;

  /* استخراج فوري تلقائي لنص PDF عند وجود أي صفحة غير مستخرجة */
  if (SP.mode === 'verbatim' && l.pdfId && _spTextStats(l).needsExtract) {
    await ensurePodcastText(l, false);
    SP.chunks = _spChunksFor(l, 'verbatim');
  }
  if (!SP.chunks.length) {
    if (SP.mode !== 'verbatim') { await spGenerateScript(); return; }
    toast('لا يوجد نص لهذه المحاضرة بعد');
    _spRender();
    return;
  }
  if (SP.status === 'done') {
    SP.chunkIdx = 0;
    SP.timeSec = 0;
    SP.brPartIdx = 0;
  }
  _spStartFrom(SP.chunkIdx, SP.timeSec);
}

function spPause(silent) {
  if (SP.status === 'playing' || SP.status === 'loading') {
    if (SP.engineUsed === 'gemini' && typeof GeminiTTS !== 'undefined' && GeminiTTS.pause) {
      var st = GeminiTTS.pause();
      if (st && st.currentTime >= 0) SP.timeSec = st.currentTime;
      if (st && st.duration > 0) SP.durSec = st.duration;
    } else {
      SP.runToken++;
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    }
    SP.status = 'paused';
    SP.busyMsg = '';
    _spPersistPos(true);
    if (!silent) _spRenderLiveBar();
  }
}

function spRestart() {
  SP.runToken++;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.clearProgress) GeminiTTS.clearProgress(SP.lecId, SP.mode);
  SP.chunkIdx = 0;
  SP.timeSec = 0;
  SP.durSec = 0;
  SP.brPartIdx = 0;
  SP.status = 'idle';
  SP.busyMsg = '';
  _spStartFrom(0, 0);
}

function spStepChunk(delta) {
  if (!SP.chunks.length) return;
  var next = Math.max(0, Math.min(SP.chunks.length - 1, SP.chunkIdx + delta));
  spJumpToChunk(next);
}

function spJumpToChunk(idx) {
  if (idx < 0 || idx >= SP.chunks.length) return;
  SP.runToken++;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.stop) GeminiTTS.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  SP.chunkIdx = idx;
  SP.timeSec = 0;
  SP.durSec = 0;
  SP.brPartIdx = 0;
  _spPersistPos(true);
  _spStartFrom(idx, 0);
}

function spSkip(deltaSec) {
  if (SP.engineUsed === 'gemini' && typeof GeminiTTS !== 'undefined' && GeminiTTS.getPlaybackState().hasAudio) {
    var t = GeminiTTS.skipBy(deltaSec);
    if (t != null) { SP.timeSec = t; _spPersistPos(true); _spRenderLiveBar(); }
  } else {
    spStepChunk(deltaSec > 0 ? 1 : -1);
  }
}

function _spTtsOptsForChunk(text) {
  var hasDuo = SP.mode === 'duo' && typeof GeminiTTS !== 'undefined' && !!GeminiTTS.parseDialogueTurns(text);
  return {
    model: (SP.mode === 'verbatim') ? GeminiTTS.getConfig().model : GeminiTTS.STUDIO_MODEL,
    styleKey: (SP.mode === 'verbatim') ? 'professor' : 'podcast',
    multiSpeaker: hasDuo,
    maxLen: Math.max(2200, String(text || '').length + 50),
    rate: SP.speed || 1.0,
    timeoutMs: 65000
  };
}

function _spPrefetchChunk(idx, myTok) {
  if (idx < 0 || idx >= SP.chunks.length || typeof GeminiTTS === 'undefined' || !GeminiTTS.isActive()) return;
  if (myTok !== SP.runToken) return;
  GeminiTTS.synthesizeToBlob(SP.chunks[idx], _spTtsOptsForChunk(SP.chunks[idx])).catch(function () {});
}

function _spStartFrom(idx, startSec) {
  if (!SP.chunks.length || idx >= SP.chunks.length) {
    SP.status = 'done';
    SP.busyMsg = '';
    _spPersistPos(true);
    _spRenderLiveBar();
    return;
  }
  var myTok = ++SP.runToken;
  SP.chunkIdx = idx;
  SP.timeSec = startSec || 0;
  var text = SP.chunks[idx];
  var activeEl = $('sp-ch-' + idx);
  if (activeEl && activeEl.scrollIntoView) {
    try { activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }

  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.isActive()) {
    SP.engineUsed = 'gemini';
    SP.status = 'loading';
    SP.busyMsg = '⏳ جارٍ تجهيز الجزء ' + (idx + 1) + ' من ' + SP.chunks.length + '…';
    _spRenderLiveBar();

    GeminiTTS.synthesizeToBlob(text, _spTtsOptsForChunk(text)).then(function (res) {
      if (myTok !== SP.runToken) return;
      SP.status = 'playing';
      SP.busyMsg = res.cached ? '⚡ تشغيل فوري من الذاكرة المحلية' : '';
      _spRenderLiveBar();
      /* تحميل مسبق للجزء التالي لانتقال سلس بدون تقطّع */
      _spPrefetchChunk(idx + 1, myTok);

      GeminiTTS.playBlobAtTime(res.blob, {
        rate: SP.speed || 1.0,
        startAt: startSec || 0,
        onTimeUpdate: function (cur, dur) {
          if (myTok !== SP.runToken) return;
          SP.timeSec = cur;
          SP.durSec = dur;
          _spPersistPos(false);
          _spRenderLiveBar();
        }
      }, function (ok) {
        if (myTok !== SP.runToken) return;
        if (!ok) {
          toast('تعذّر تشغيل صوت Gemini — التحويل لصوت المتصفح');
          _spPlayBrowserChunk(idx, 0, myTok);
          return;
        }
        if (idx + 1 < SP.chunks.length) {
          _spStartFrom(idx + 1, 0);
        } else {
          SP.status = 'done';
          SP.timeSec = 0;
          SP.durSec = 0;
          SP.busyMsg = '✅ اكتمل الاستماع إلى المحاضرة بالكامل!';
          _spPersistPos(true);
          _spRenderLiveBar();
        }
      });
    }).catch(function (err) {
      if (myTok !== SP.runToken) return;
      toast('⚠ تعذّر صوت Gemini (' + ((err && err.message) || 'اتصال') + ') — تم التحويل لصوت المتصفح', 3500);
      _spPlayBrowserChunk(idx, 0, myTok);
    });
  } else {
    _spPlayBrowserChunk(idx, SP.brChunkBase === idx ? SP.brPartIdx : Math.floor(startSec || 0), myTok);
  }
}

function _spPlayBrowserChunk(idx, startPart, myTok) {
  if (!window.speechSynthesis) {
    SP.status = 'error';
    SP.busyMsg = 'النطق الصوتي غير مدعوم على هذا الجهاز';
    _spRenderLiveBar();
    return;
  }
  window.speechSynthesis.cancel();
  SP.engineUsed = 'browser';
  SP.brChunkBase = idx;
  var text = SP.chunks[idx] || '';
  var parts = text.match(/[^.!?؟۔\n]+[.!?؟۔]?/g) || [text];
  SP.brParts = parts;
  var pi = Math.max(0, Math.min(parts.length - 1, startPart || 0));
  SP.brPartIdx = pi;
  SP.status = 'playing';
  SP.busyMsg = '📱 تشغيل أوفلاين بصوت المتصفح (متابعة دقيقة بالجملة)';
  _spRenderLiveBar();

  var vs = window.speechSynthesis.getVoices() || [];
  var v = vs.filter(function (x) { return /^ar/i.test(x.lang); })[0];

  function next() {
    if (myTok !== SP.runToken || SP.status !== 'playing') return;
    if (pi >= parts.length) {
      if (idx + 1 < SP.chunks.length) {
        SP.brPartIdx = 0;
        _spPlayBrowserChunk(idx + 1, 0, myTok);
      } else {
        SP.status = 'done';
        SP.brPartIdx = 0;
        SP.busyMsg = '✅ اكتمل الاستماع إلى المحاضرة بالكامل!';
        _spPersistPos(true);
        _spRenderLiveBar();
      }
      return;
    }
    SP.brPartIdx = pi;
    SP.chunkIdx = idx;
    SP.timeSec = pi;
    SP.durSec = parts.length;
    _spPersistPos(false);
    _spRenderLiveBar();

    var line = parts[pi++].trim();
    if (!line) return next();
    var u = new SpeechSynthesisUtterance(line);
    u.lang = v ? v.lang : 'ar-SA';
    if (v) u.voice = v;
    u.rate = SP.speed || 1.0;
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  }
  next();
}

/* توليد الشرح المفصّل أو حوار المذيعين مع استخراج نص PDF فوراً */
async function spGenerateScript() {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  if (SP.mode === 'verbatim') {
    await spExtractNow(false);
    return;
  }
  await ensurePodcastText(l, false);
  var raw = lecText(l).trim();
  if (raw.length < 40) {
    toast('❌ النص قصير جداً — تأكد من وضوح ملف PDF أو أضف نصاً للمحاضرة');
    return;
  }

  ldShow(SP.mode === 'deep' ? 'إعداد الشرح الأكاديمي المفصّل' : 'إعداد حوار المذيعين (NotebookLM)');
  try {
    var segments = (typeof GeminiTTS !== 'undefined' && GeminiTTS.splitTextIntoChunks)
      ? GeminiTTS.splitTextIntoChunks(raw, 7000)
      : [raw.slice(0, 7000)];
    var outParts = [];

    for (var i = 0; i < segments.length; i++) {
      ldSet(Math.round(((i + 0.2) / segments.length) * 90), 'معالجة القسم ' + (i + 1) + ' من ' + segments.length + ' بدقة…');
      var sys = SP.mode === 'deep'
        ? 'أنت أستاذ جامعي متمكّن تشرح المحاضرة بالكامل بأسلوب أكاديمي دقيق ومفصّل يُلقى صوتياً. لا تختصر المحاضرة ولا تسقط أي تعريف أو قانون أو خطوة أو مثال: اشرح كل فكرة في النص المرفق كاملةً وبوضوح، بصياغة عربية سليمة مترابطة خالية من رموز Markdown أو النجوم.'
        : 'أنت معدّ بودكاست جامعي عربي رائع (بأسلوب NotebookLM). حوّل هذا القسم من المحاضرة إلى حوار إذاعي دقيق وشامل لا يُسقط الأفكار الأساسية بين شخصين فقط: «المذيع:» و«الدكتور:». ابدأ كل سطر باسم المتحدث متبوعاً بنقطتين (المذيع: ... ثم الدكتور: ...) بدون أي رموز Markdown.';
      var partRes = await callGroqMessages([
        { role: 'system', content: sys },
        { role: 'user', content: 'المحاضرة: ' + l.title + ' (' + l.subject + ') — القسم ' + (i + 1) + ' من ' + segments.length + '\n\n' + segments[i] }
      ], SP.mode === 'deep' ? 0.35 : 0.5, 2200);
      outParts.push(String(partRes || '').replace(/[#*_`]/g, '').trim());
    }

    var finalScript = outParts.filter(Boolean).join('\n\n');
    if (SP.mode === 'deep') l.deepAudioScript = finalScript;
    else l.audioScript = finalScript;
    await persistData();
    ldHide();
    SP.chunks = _spChunksFor(l, SP.mode);
    SP.chunkIdx = 0;
    SP.timeSec = 0;
    SP.status = 'idle';
    toast(SP.mode === 'deep' ? '✅ تم إعداد الشرح الأكاديمي المفصّل الكامل!' : '✅ تم إعداد حوار المذيعين الكامل!');
    _spRender();
  } catch (e) {
    ldHide();
    toast('❌ تعذّر الإعداد: ' + (e.message || e), 4500);
  }
}

/* --- تحميل كل شيء للطالب --- */
async function spDownloadFullAudio() {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  if (typeof GeminiTTS === 'undefined' || !GeminiTTS.isActive()) {
    toast('أضف مفتاح Gemini أو فعّل بوابة السيرفر لتنزيل ملف الصوت (.wav)');
    return;
  }
  if (SP.mode === 'verbatim') await ensurePodcastText(l, false);
  var chunks = _spChunksFor(l, SP.mode);
  if (!chunks.length) {
    toast('لا يوجد نص لتوليد الصوت — استخرج النص أو ولّد الشرح أولاً');
    return;
  }
  var cancelled = false;
  ldShow('تحميل الصوت الكامل للمحاضرة');
  var xBtn = $('ld-x');
  if (xBtn) { xBtn.style.display = 'inline-flex'; xBtn.onclick = function () { cancelled = true; }; }
  try {
    var wavBlob = await GeminiTTS.synthesizeAllToWavBlob(
      chunks,
      Object.assign(_spTtsOptsForChunk(chunks[0]), { shouldCancel: function () { return cancelled; } }),
      function (pct, msg) { ldSet(pct, msg); }
    );
    ldHide();
    var suffix = SP.mode === 'verbatim' ? '_حرفي' : SP.mode === 'deep' ? '_شرح_مفصل' : '_بودكاست';
    var fname = (l.title || 'lecture').replace(/[\\/:*?"<>|]/g, '_') + suffix + '.wav';
    downloadBlobFile(wavBlob, fname);
    toast('✅ تم تحميل الصوت الكامل (' + chunks.length + ' جزء مدمجة في ملف WAV واحد)!', 4500);
  } catch (e) {
    ldHide();
    toast(cancelled ? 'تم إلغاء التحميل' : ('❌ تعذّر تحميل الصوت: ' + (e.message || e)), 4500);
  }
}

async function spDownloadPdf() {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  await ensurePodcastText(l, false);
  var sections;
  if (SP.mode === 'verbatim') {
    sections = lecPages(l).map(function (p) {
      return {
        heading: 'صفحة ' + p.n,
        paras: String(p.text || '').split('\n').filter(Boolean).map(function (t, i) {
          return { text: t, hl: !!(l.hl && l.hl[p.n + ':' + i]) };
        })
      };
    });
  } else {
    var sc = _spRawTextForMode(l, SP.mode);
    if (!sc) return toast('ولّد النص أولاً أو اختر الوضع الحرفي');
    sections = [{
      heading: SP.mode === 'deep' ? 'الشرح الأكاديمي المفصّل' : 'حوار البودكاست الكامل',
      paras: sc.split(/\n+/).filter(Boolean).map(function (t) { return { text: t }; })
    }];
  }
  exportArabicDocumentToPdf({
    title: l.title + (SP.mode === 'verbatim' ? '' : (SP.mode === 'deep' ? ' — شرح مفصّل' : ' — بودكاست')),
    subtitle: l.subject + ' · ' + lecPages(l).length + ' صفحة',
    sections: sections,
    filename: l.title + (SP.mode === 'verbatim' ? '_نص_كامل' : '_بودكاست')
  });
}

async function spDownloadTxt() {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  await ensurePodcastText(l, false);
  var body = SP.mode === 'verbatim'
    ? lecPages(l).map(function (p) { return '--- صفحة ' + p.n + ' ---\n' + (p.text || ''); }).join('\n\n')
    : _spRawTextForMode(l, SP.mode);
  if (!body.trim()) return toast('لا يوجد نص لتصديره');
  var full = l.title + ' (' + l.subject + ')\n\n' + body;
  downloadBlobFile(new Blob([full], { type: 'text/plain;charset=utf-8' }), (l.title || 'lecture').replace(/[\\/:*?"<>|]/g, '_') + '.txt');
  toast('✅ تم تنزيل الملف النصي الكامل!');
}

async function spDownloadPack() {
  var l = _spFindLec(SP.lecId);
  if (!l) return;
  await ensurePodcastText(l, false);
  if (typeof exportStudyPackFile === 'function') exportStudyPackFile(l.id);
}

async function spDownloadAllSubject() {
  var lecs = _spSubjectLecs(SP.subject);
  if (!lecs.length) return;
  ldShow('تجهيز كل محاضرات المادة للتحميل');
  try {
    var combinedTxt = ['مادة: ' + SP.subject, 'عدد المحاضرات: ' + lecs.length, ''].join('\n');
    var packs = [];
    for (var i = 0; i < lecs.length; i++) {
      var x = lecs[i];
      ldSet(Math.round((i / lecs.length) * 85), 'استخراج وتجهيز: ' + x.title + ' (' + (i + 1) + '/' + lecs.length + ')…');
      if (x.pdfId && _spTextStats(x).needsExtract && typeof VisionOcr !== 'undefined' && VisionOcr.ensureFullText) {
        try { await VisionOcr.ensureFullText(x); } catch (e) {}
      }
      combinedTxt += '\n==============================\n' + x.title + '\n==============================\n\n';
      combinedTxt += lecPages(x).map(function (p) { return '--- صفحة ' + p.n + ' ---\n' + (p.text || ''); }).join('\n\n') + '\n';
      if (typeof buildStudyPack === 'function') {
        var pk = buildStudyPack(x.id);
        if (pk) packs.push(pk);
      }
    }
    await persistData();
    ldHide();
    var safe = SP.subject.replace(/[\\/:*?"<>|]/g, '_');
    downloadBlobFile(new Blob([combinedTxt], { type: 'text/plain;charset=utf-8' }), safe + '_كل_المحاضرات.txt');
    if (packs.length) {
      var bundle = { format: 'jami3ati-subject-bundle-v1', subject: SP.subject, exportedAt: new Date().toISOString(), lectures: packs };
      setTimeout(function () {
        downloadBlobFile(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' }), safe + '_حزمة_المادة.jmt.json');
      }, 400);
    }
    toast('✅ تم تنزيل كل محاضرات المادة (نص شامل + حزمة كاملة)!', 4500);
  } catch (e) {
    ldHide();
    toast('❌ تعذّر تنزيل كل المحاضرات: ' + (e.message || e), 4500);
  }
}

window.openSubjectPodcast = openSubjectPodcast;
window.ensurePodcastText = ensurePodcastText;
