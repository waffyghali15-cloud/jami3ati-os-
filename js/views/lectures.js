/* ============================================================================
   إدارة المحاضرات: استيراد PDF مصحّح + قارئ PDF الأصلي + النص + التنقيح + التصدير
============================================================================ */
var lecState = {}, lecDraftImg = null, camStream = null;
var CUR = { id: null, n: 1, raw: false, mode: 'text', t: null };
var CURQ = [], CURT = '', CURS = '';

function jmtThumbFrom(src) {
  return new Promise(function (res) {
    var im = new Image();
    im.onload = function () {
      try {
        var sc = Math.min(1, 220 / im.width), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * sc));
        c.height = Math.max(1, Math.round(im.height * sc));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.6));
      } catch (e) { res(null); }
    };
    im.onerror = function () { res(null); };
    im.src = src;
  });
}

function _lec3d(name, sz) {
  return (typeof renderOsIcon === 'function') ? renderOsIcon(name, { size: sz || 26 }) : (typeof uiIcon === 'function' ? uiIcon('subjects', sz || 18) : '');
}
function _lecIco(name, sz) {
  return (typeof uiIcon === 'function') ? uiIcon(name, sz || 16) : '';
}
function _lecBack(js, lbl) {
  return (typeof uiBackBtnHtml === 'function') ? uiBackBtnHtml(js, lbl || 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="' + js + '">' + esc(lbl || 'رجوع') + '</button>';
}

function lecSearch(q) {
  var d = getData(), nq = norm(q), g = {};
  d.lectures.filter(function (l) {
    return !nq || norm(l.title + ' ' + l.subject + ' ' + lecText(l)).indexOf(nq) > -1;
  }).forEach(function (l) { (g[l.subject] = g[l.subject] || []).push(l); });

  var h = Object.keys(g).map(function (s) {
    return '<h3>' + esc(s) + '</h3>' + g[s].sort(function (a, b) {
      return a.title.localeCompare(b.title, 'ar', { numeric: true }) || a.created - b.created;
    }).map(function (l) {
      var n = lecPages(l).length, m = l.maxPage || 0;
      return '<div class="it" style="cursor:pointer" onclick="viewLecture(\'' + l.id + '\')">' +
        '<span class="tile-ic">' + _lec3d(l.pdfId ? 'lib-pdf' : 'lec-note', 26) + '</span>' +
        '<span class="grow"><b>' + esc(l.title) + '</b><small>' + n + ' صفحة' + (l.proof ? ' · منقّحة ✓' : '') + '</small>' +
        '<div class="bar"><i style="width:' + Math.round((m / Math.max(1, n)) * 100) + '%"></i></div></span>' +
        '<button type="button" class="lc-x del" aria-label="حذف" onclick="event.stopPropagation();delLecture(\'' + l.id + '\')">' + _lecIco('trash', 16) + '</button></div>';
    }).join('');
  }).join('');
  $('lec-list').innerHTML = h || '<div class="empty"><span class="big">' + _lec3d('lec-folder', 44) + '</span><br>لا توجد نتائج</div>';
}

function readLecFields() {
  lecState.subject = $('lf-sub') ? $('lf-sub').value : (lecState.subject || '');
  lecState.title = $('lf-tit') ? $('lf-tit').value : (lecState.title || '');
  lecState.text = $('lf-ta') ? $('lf-ta').value : (lecState.text || '');
}

function lecForm(keep, prefillSubj) {
  if (!keep) { lecDraftImg = null; lecState = prefillSubj ? { subject: String(prefillSubj).trim() } : {}; }
  else if (prefillSubj && !lecState.subject) { lecState.subject = String(prefillSubj).trim(); }
  var s = lecState;
  openOv(
    '<div class="ov-head">' + _lecBack('closeOv()', 'رجوع') + '<b>إضافة محاضرة</b></div>' +
    '<div class="ov-body">' +
      fld('المادة *', '<input class="in" id="lf-sub" list="s-dl" value="' + esc(s.subject || '') + '"><datalist id="s-dl">' + subjectOptions() + '</datalist>') +
      fld('العنوان *', '<input class="in" id="lf-tit" value="' + esc(s.title || '') + '">') +
      '<div class="lec-src-grid">' +
        '<button type="button" class="lec-src-btn" onclick="$(\'lf-pdf\').click()">' + _lec3d('lib-pdf', 28) + '<span>PDF</span></button>' +
        '<button type="button" class="lec-src-btn" onclick="$(\'lf-txt\').click()">' + _lec3d('lec-note', 28) + '<span>TXT</span></button>' +
        '<button type="button" class="lec-src-btn" onclick="openCamera()">' + _lec3d('lec-camera', 28) + '<span>كاميرا</span></button>' +
        '<button type="button" class="lec-src-btn" onclick="$(\'lf-img\').click()">' + _lec3d('lec-folder', 28) + '<span>المعرض</span></button>' +
      '</div>' +
      '<input type="file" id="lf-pdf" accept=".pdf,application/pdf" style="display:none" onchange="importPdfFile(this)">' +
      '<input type="file" id="lf-txt" accept=".txt,.md,text/plain" style="display:none" onchange="importTxtFile(this)">' +
      '<input type="file" id="lf-img" accept="image/*" style="display:none" onchange="handleImgFile(this)">' +
      '<div class="box" style="margin-top:10px"><small>' +
        (s.pages ? 'جاهز: ' + s.pages.length + ' صفحة من «' + esc(s.fname || 'PDF') + '»' + (s.pdfId ? ' + النسخة الأصلية محفوظة لقارئ PDF' : '') + (s.ocrCount ? ' (' + s.ocrCount + ' صفحة عبر OCR)' : '')
        : 'يُحفظ ملف الـ PDF الأصلي فوراً لقراءته بوضوح 100% مع ملء الشاشة والزوم، وتُقرأ الصفحات المصوّرة بالرؤية عند الحاجة فقط.') +
      '</small></div><div id="lf-prev"></div>' +
      fld('أو الصق / أضف نصاً', '<textarea class="in" id="lf-ta" style="min-height:100px">' + esc(s.text || '') + '</textarea>') +
      '<label class="chk"><input type="checkbox" id="lf-ai"> تنقيح بالذكاء الاصطناعي بعد الحفظ (اختياري)</label>' +
      '<button type="button" class="btn" onclick="saveLecture()">' + _lecIco('check', 16) + 'حفظ المحاضرة</button>' +
    '</div>'
  );
  if (lecDraftImg) showDraftImg();
}

function importTxtFile(inp) {
  var f = inp.files[0]; inp.value = ''; if (!f) return;
  var r = new FileReader();
  r.onload = function () {
    readLecFields();
    lecState.text = ((lecState.text ? lecState.text + '\n\n' : '') + r.result).trim();
    if (!lecState.title) lecState.title = f.name.replace(/\.[^.]+$/, '');
    lecForm(true);
    toast('تم استيراد النص ✓');
  };
  r.readAsText(f, 'UTF-8');
}

async function importPdfFile(inp) {
  var f = inp.files[0]; inp.value = ''; if (!f) return;
  readLecFields();
  ldShow('معالجة واستيراد ملف PDF');
  try {
    var res = await processPdfFile(f, function (pct, msg) { ldSet(pct, msg); });
    lecState.pdfId = res.pdfId;
    lecState.pages = res.pages;
    lecState.thumb = res.thumb;
    lecState.ocrCount = res.ocrCount;
    lecState.fname = f.name;
    if (!lecState.title) lecState.title = f.name.replace(/\.pdf$/i, '');
    ldSet(100, 'اكتمل الاستيراد');
    await new Promise(function (r) { setTimeout(r, 250); });
    ldHide();
    lecForm(true);
    toast('تم استيراد ' + res.numPages + ' صفحة + حفظ PDF الأصلي ✓');
  } catch (e) {
    ldHide();
    toast('خطأ في قراءة PDF: ' + e.message);
  }
}

function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('استخدم المعرض');
  readLecFields();
  openOv(
    '<div class="ov-head">' + _lecBack('forceCloseOv();lecForm(true)', 'رجوع') + '<b>تصوير صفحة</b></div>' +
    '<div class="ov-body"><div class="cam-wrap"><video id="cam-v" class="cam-video" autoplay playsinline muted></video><button type="button" class="cam-btn" onclick="capturePhoto()" aria-label="التقاط صورة">' + _lec3d('lec-camera', 34) + '</button></div></div>'
  );
  navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(function (st) {
    if (!$('cam-v')) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
    camStream = st;
    $('cam-v').srcObject = st;
  }).catch(function () { forceCloseOv(); lecForm(true); toast('تعذّر فتح الكاميرا'); });
}

function stopCam() {
  if (camStream) { camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; }
}

function toDraft(src) {
  var img = new Image();
  img.onload = function () {
    var c = document.createElement('canvas'), sc = Math.min(1, 1400 / img.width);
    c.width = img.width * sc; c.height = img.height * sc;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    lecDraftImg = c.toDataURL('image/jpeg', 0.8);
    showDraftImg();
  };
  img.src = src;
}

function capturePhoto() {
  var v = $('cam-v'); if (!v || !v.videoWidth) return;
  var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  var u = c.toDataURL('image/jpeg', 0.9);
  stopCam(); lecForm(true); toDraft(u);
}

function handleImgFile(inp) {
  var f = inp.files[0]; inp.value = ''; if (!f) return;
  var r = new FileReader();
  r.onload = function () { toDraft(r.result); };
  r.readAsDataURL(f);
}

function showDraftImg() {
  var p = $('lf-prev');
  if (p && lecDraftImg) {
    p.innerHTML = '<img class="lec-img" src="' + lecDraftImg + '"><button type="button" class="btn g sm" style="margin:8px 0;width:100%" onclick="ocrDraft()">' + _lecIco('search', 15) + 'استخراج النص من الصورة (OCR)</button>';
  }
}

async function ocrDraft() {
  ldShow('قراءة النص من الصورة');
  try {
    ldSet(45, 'قراءة الصورة بالرؤية (عربي + معادلات)…');
    var txt = (typeof VisionOcr !== 'undefined' && VisionOcr.extractDataUrl) ? await VisionOcr.extractDataUrl(lecDraftImg) : '';
    if (!txt) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    readLecFields();
    lecState.text = ((lecState.text ? lecState.text + '\n\n' : '') + txt).trim();
    ldHide(); lecForm(true); toast('تم استخراج النص ✓');
  } catch (e) { ldHide(); toast('تعذّر OCR: ' + e.message); }
}

async function saveLecture() {
  if (window._savingLec) return;
  window._savingLec = true;
  try { await _saveLectureImpl(); } finally { window._savingLec = false; }
}

async function _saveLectureImpl() {
  readLecFields();
  var s = lecState, ai = $('lf-ai') && $('lf-ai').checked;
  if (!(s.subject || '').trim() || !(s.title || '').trim()) return toast('أدخل المادة والعنوان');
  var pages = s.pages ? s.pages.slice() : [];
  if ((s.text || '').trim()) {
    if (pages.length) pages.push({ n: pages.length + 1, text: s.text.trim(), src: 'text' });
    else pages = splitPages(s.text);
  }
  if (!pages.length && lecDraftImg) pages = [{ n: 1, text: '', src: 'img' }];
  if (!pages.length) return toast('أضف نصاً أو ملف PDF أو صورة');

  var th = s.thumb || (lecDraftImg ? await jmtThumbFrom(lecDraftImg) : null);
  var l = {
    id: uid(),
    subject: s.subject.trim(),
    title: s.title.trim(),
    date: iso(),
    pdfId: s.pdfId || null,
    fname: s.fname || '',
    pages: pages,
    img: lecDraftImg,
    thumb: th,
    hl: {},
    chat: [],
    created: Date.now(),
    maxPage: 0
  };
  getData().lectures.push(l);
  checkBadges();
  await persistData();
  forceCloseOv();
  jmtSubjOpen = l.subject;
  jmtKeep = 1;
  go('lec');
  toast('تم الحفظ بنجاح ✓');
  if (l.pdfId) viewLecture(l.id, 1, 'pdf');
  if (ai) proofLecture(l.id);
}

/* --- التنقيح بالذكاء الاصطناعي (بلا قصّ صامت للتوكنات) --- */
async function proofText(t) {
  var ch = [], c = '';
  t.split('\n').forEach(function (x) {
    if (c.length + x.length > 1300 && c) { ch.push(c); c = ''; }
    c += (c ? '\n' : '') + x;
  });
  if (c) ch.push(c);
  var out = [], allOk = true;
  for (var j = 0; j < ch.length; j++) {
    var s = ch[j], r = s, okChunk = false;
    for (var k = 0; k < 2; k++) {
      try {
        var a = (await callGroqMessages([
          { role: 'system', content: 'أنت مدقق لغوي ومصحّح أخطاء استخراج النصوص (PDF/OCR) في المحاضرات الجامعية العربية. صحّح فقط الحروف المشوّهة والكلمات المقطّعة وعلامات الترقيم. ممنوع الحذف أو الاختصار أو إعادة الصياغة أو تغيير الأرقام. أعد النص المصحّح فقط بلا أي مقدمة.' },
          { role: 'user', content: s }
        ], 0.1, 4096, { background: true })).trim();
        if (a.length >= s.length * 0.78 && a.length <= s.length * 1.35) r = a;
        okChunk = true;
        break;
      } catch (e) {
        if (/غير مفعّلة/.test(e.message)) throw e;
        await new Promise(function (z) { setTimeout(z, 2000); });
      }
    }
    if (!okChunk) allOk = false;
    out.push(r);
  }
  return { text: out.join('\n'), ok: allOk };
}

async function proofLecture(id, only) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var ps = lecPages(l).filter(function (p) { return (!only || p.n === only) && !p.ok && p.text.length > 8; }), skip = false;
  if (!ps.length) return toast('كل الصفحات منقّحة');
  ldShow('تنقيح المحاضرة بالذكاء الاصطناعي');
  $('ld-x').style.display = 'inline-flex';
  $('ld-x').onclick = function () { skip = true; };
  try {
    for (var i = 0; i < ps.length && !skip; i++) {
      var p = ps[i];
      ldSet((i / ps.length) * 100, 'تنقيح الصفحة ' + p.n + ' (' + (i + 1) + ' من ' + ps.length + ')');
      var res = await proofText(p.text);
      if (res.ok) {
        if (res.text !== p.text) { p.raw = p.raw || p.text; p.text = res.text; }
        p.ok = 1;
      }
      if (i % 3 === 2) await persistData();
    }
    l.proof = lecPages(l).every(function (p) { return p.ok || p.text.length <= 8; });
    await persistData();
    ldSet(100, 'اكتمل التنقيح');
    await new Promise(function (r) { setTimeout(r, 300); });
  } catch (e) { toast(String(e.message || e)); }
  ldHide();
  if ($('pg-box')) lecPage(id, CUR.n);
}

/* --- عارض المحاضرة: وضع قارئ PDF الأصلي + وضع النص المستخرج --- */
function togglePdfFs(forceOff) {
  var on = forceOff ? false : !CUR.fs;
  CUR.fs = on;
  var stage = $('pdf-stage'), cv = $('pdf-canvas');
  var fb = $('pdf-fs-bar'), ft = $('pdf-fs-top');
  if (stage) { stage.classList.toggle('fs-stage', on); stage.scrollLeft = 0; stage.scrollTop = 0; }
  if (stage) { stage.style.touchAction = 'pan-x pan-y'; stage.style.webkitOverflowScrolling = 'touch'; }
  if (fb) fb.style.display = on ? 'flex' : 'none';
  if (ft) ft.style.display = on ? 'flex' : 'none';
  try {
    if (on && document.documentElement.requestFullscreen) { var rq = document.documentElement.requestFullscreen(); if (rq && rq.catch) rq.catch(function () {}); }
    else if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
  } catch (e) {}
  setTimeout(function () {
    if (PDF_VIEWER.doc && $('pdf-canvas')) renderPdfPageToCanvas(CUR.n, 'pdf-canvas', 'pdf-stage');
  }, 120);
}
if (!window._jmtFsHook) {
  window._jmtFsHook = 1;
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && typeof CUR !== 'undefined' && CUR.fs) togglePdfFs(true);
  });
}

function toggleFsHud() {
  if (!CUR.fs) return;
  var fb = $('pdf-fs-bar'), ft = $('pdf-fs-top');
  var show = fb && fb.style.display === 'none';
  if (fb) fb.style.display = show ? 'flex' : 'none';
  if (ft) ft.style.display = show ? 'flex' : 'none';
}

function viewLecture(id, n) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  PDF_VIEWER.zoom = 1.0;
  CUR = { id: id, n: n || l.lastPage || 1, fs: false, mode: 'pdf', t: null, slT: null, xpT: 0 };
  var N = Math.max(1, lecPages(l).length);
  openOv(
    '<div class="ov-head">' +
      _lecBack("togglePdfFs(true);forceCloseOv();render()", 'رجوع') +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(l.title) + '</b>' +
      '<button type="button" class="ui-icon-btn" onclick="togglePdfFs(true);openLectureExportMenu(\'' + id + '\')" title="تصدير" aria-label="تصدير">' + _lecIco('download', 16) + '</button>' +
      '<button type="button" class="ui-icon-btn lib-ic del" onclick="togglePdfFs(true);delLecture(\'' + id + '\')" title="حذف" aria-label="حذف">' + _lecIco('trash', 16) + '</button>' +
    '</div>' +
    '<div class="ov-body" id="pg-box" style="padding:8px"></div>' +
    '<div class="pgbar">' +
      '<button type="button" class="x-btn" onclick="lecPage(\'' + id + '\',CUR.n+1)">›</button>' +
      '<input type="range" id="pg-r" min="1" max="' + N + '" value="' + CUR.n + '" oninput="lecSliderGo(\'' + id + '\',+this.value)">' +
      '<span class="tm" id="pg-n" dir="ltr"></span>' +
      '<button type="button" class="x-btn" onclick="lecPage(\'' + id + '\',CUR.n-1)">‹</button>' +
    '</div>'
  );
  _lecStartDwell(id, CUR.n, l.subject || '');
  lecPage(id, CUR.n);
}

var _lecDwell = null, _lecDwellTm = null, _lecDwellUnreg = null;
function _lecStopDwell() {
  if (_lecDwellTm) { clearInterval(_lecDwellTm); _lecDwellTm = null; }
  if (_lecDwellUnreg) { try { _lecDwellUnreg(); } catch (e) {} _lecDwellUnreg = null; }
  if (_lecDwell) { try { _lecDwell.stop(typeof getData === 'function' ? getData() : null); } catch (e) {} _lecDwell = null; }
}
function _lecStartDwell(id, pg, subj) {
  _lecStopDwell();
  if (typeof CognitiveEngine === 'undefined' || !CognitiveEngine.createActiveDwellTracker) return;
  _lecDwell = CognitiveEngine.createActiveDwellTracker();
  _lecDwell.start(id, pg, subj);
  _lecDwellTm = setInterval(function () { if (_lecDwell) _lecDwell.tick(); }, 1000);
  if (typeof registerUnmountHook === 'function') _lecDwellUnreg = registerUnmountHook(_lecStopDwell);
}

function lecSliderGo(id, v) {
  CUR.n = v;
  var N = $('pg-r') ? +$('pg-r').max : v;
  if ($('pg-n')) $('pg-n').textContent = v + ' / ' + N;
  clearTimeout(CUR.slT);
  CUR.slT = setTimeout(function () { lecPage(id, v, 1); }, 90);
}

function switchLectureMode(id) { lecPage(id, CUR.n); }

function openLecSummary(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var pts = (typeof MasteryEngine !== 'undefined')
    ? MasteryEngine.list().filter(function (c) { return c.lectureId === id; }) : [];
  var ptsHtml = pts.length ? pts.map(function (c) {
    return '<div class="card" style="padding:10px;margin-bottom:8px"><b>' + esc(c.title) + '</b>' +
      '<div style="font-size:13px;opacity:.85;margin-top:4px;line-height:1.6">' + esc(c.explanation) + '</div>' +
      '<button type="button" class="x-btn" style="margin-top:6px" onclick="viewLecture(\'' + id + '\',' + (c.pageRef || 1) + ')">' + _lecIco('refs', 14) + 'صفحة ' + (c.pageRef || 1) + '</button></div>';
  }).join('') : '';
  var sumHtml = l.summary
    ? '<div class="card" style="padding:12px;margin-bottom:12px;line-height:1.75;white-space:pre-wrap">' + esc(l.summary) + '</div>'
    : '<div class="empty" style="margin-bottom:12px">لم يتم تلخيص هذه المحاضرة بعد</div>';
  var cornellHtml = l.cornell
    ? '<div class="card" style="padding:12px;margin-bottom:12px"><b>ملاحظات كورنيل (Cornell Notes)</b>' +
        '<div style="display:grid;grid-template-columns:1fr 2fr;gap:8px;margin:8px 0;font-size:12.5px">' +
          '<div class="box" style="margin:0"><b>أسئلة/مفاتيح</b><br>' + esc((l.cornell.cues || []).join('\n• ')) + '</div>' +
          '<div class="box" style="margin:0"><b>الملاحظات</b><br>' + esc((l.cornell.notes || []).join('\n• ')) + '</div>' +
        '</div>' +
        '<div class="exp" style="margin:0"><b>الخلاصة:</b> ' + esc(l.cornell.summary || '') + '</div></div>'
    : '';
  openOv(
    '<div class="ov-head">' + _lecBack("viewLecture('" + id + "',CUR.n)", 'المحاضرة') + '<b>تلخيص المحاضرة</b></div>' +
    '<div class="ov-body">' + sumHtml + cornellHtml + ptsHtml +
      '<button type="button" class="btn" style="margin-bottom:8px" onclick="StudyPipeline.runUi(\'' + id + '\',function(){openLecSummary(\'' + id + '\')})">' + _lecIco('ai', 16) + (l.summary ? 'إعادة التلخيص واستخراج النقاط' : 'تلخيص المحاضرة الآن') + '</button>' +
      '<div class="row" style="margin-bottom:8px">' +
        '<button type="button" class="btn g sm" onclick="genCornellNotes(\'' + id + '\')">' + _lecIco('campus', 15) + 'كورنيل</button>' +
        '<button type="button" class="btn g sm" onclick="if(typeof CS_STATE!==\'undefined\'){CS_STATE.tab=\'pod\';CS_STATE.lecId=\'' + id + '\';openTool(\'campus\')}">' + _lecIco('headphones', 15) + 'بودكاست</button>' +
        '<button type="button" class="btn g sm" onclick="if(typeof FY!==\'undefined\'){FY.tab=\'map\';FY.lecId=\'' + id + '\';openTool(\'feynman\')}">' + _lecIco('feynman', 15) + 'خريطة</button>' +
      '</div>' +
    '</div>'
  );
}

async function genCornellNotes(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  ldShow('إعداد ملاحظات كورنيل');
  try {
    if (l.pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      await VisionOcr.ensureText(l, 'all', function (p, m) { ldSet(p * 0.45, m); });
    }
    var txt = lecText(l).slice(0, 7500);
    if (txt.trim().length < 40) throw new Error('النص قصير جداً — استخرج النص أولاً');
    var raw = await callGroqMessages([
      { role: 'system', content: 'أنشئ ملاحظات بنظام جامعة كورنيل (Cornell Notes). أرجع JSON فقط: {"cues":["سؤال/كلمة مفتاحية"],"notes":["نقطة شرح مركزة"],"summary":"خلاصة المحاضرة في سطرين"}' },
      { role: 'user', content: l.title + '\n\n' + txt }
    ], 0.25, 900);
    var p = salvageJsonObjects(raw)[0];
    if (!p || !Array.isArray(p.notes)) throw new Error('تعذّر بناء الملاحظات — أعد المحاولة');
    l.cornell = { cues: p.cues || [], notes: p.notes || [], summary: String(p.summary || '') };
    await persistData();
    ldHide();
    toast('تم إعداد ملاحظات كورنيل بنجاح ✓');
    openLecSummary(id);
  } catch (e) { ldHide(); toast(String(e.message || e), 4500); }
}

function openLecExtract(id, n) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var pg = n || CUR.n || 1, P = lecPages(l), p = P[pg - 1] || { text: '' };
  var txt = (p.text || '').trim();
  openOv(
    '<div class="ov-head">' + _lecBack("viewLecture('" + id + "'," + pg + ")", 'المحاضرة') + '<b>نص صفحة ' + pg + '</b></div>' +
    '<div class="ov-body">' +
      '<div style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn sm" style="flex:1;margin:0" onclick="VisionOcr.extractPage(\'' + id + '\',' + pg + ')">' + _lecIco('ai', 15) + 'استخراج بالرؤية</button>' +
        (l.pdfId ? '<button type="button" class="btn g sm" style="margin:0" onclick="runReOcrCurrentPage(\'' + id + '\',' + pg + ')">' + _lecIco('search', 15) + 'OCR محلي</button>' : '') +
        (txt ? '<button type="button" class="btn g sm" onclick="copyLectureText(\'' + id + '\',' + pg + ')">' + _lecIco('copy', 14) + 'نسخ</button>' : '') +
      '</div>' +
      (txt ? '<div class="card" style="padding:12px;white-space:pre-wrap;line-height:1.8;font-size:14px;user-select:text">' + esc(txt) + '</div>'
           : '<div class="empty">اضغط «استخراج بالرؤية» أو «OCR محلي» لقراءة نص هذه الصفحة ونسخها</div>') +
    '</div>'
  );
}

async function lecPage(id, n, fromSlider) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l || !$('pg-box')) return;
  var P = lecPages(l);
  var N = Math.max(1, P.length, (PDF_VIEWER.doc && PDF_VIEWER.pdfId === l.pdfId) ? PDF_VIEWER.numPages : 0);
  n = Math.max(1, Math.min(N, n));
  CUR.n = n;
  if (_lecDwell) { try { _lecDwell.setPage(n); } catch (e) {} }
  if (n > (l.maxPage || 0)) {
    l.maxPage = n;
    var nowMs = Date.now();
    if (!CUR.xpT || nowMs - CUR.xpT > 6000) { bump(); CUR.xpT = nowMs; }
  }
  l.lastPage = n; getData().lastLec = id;
  clearTimeout(CUR.t); CUR.t = setTimeout(persistData, 700);
  if ($('pg-r')) { $('pg-r').max = N; if (!fromSlider) $('pg-r').value = n; }
  if ($('pg-n')) $('pg-n').textContent = n + ' / ' + N;
  if ($('pdf-fs-n')) $('pdf-fs-n').textContent = n + ' / ' + N;

  var studyBar =
    '<div class="lec-study-bar">' +
      '<button type="button" class="btn sm" onclick="lecChat(\'' + id + '\')">' + _lecIco('ai', 14) + 'اسأل</button>' +
      '<button type="button" class="btn g sm" onclick="lecExam(\'' + id + '\')">' + _lecIco('tests', 14) + 'امتحان</button>' +
      '<button type="button" class="btn g sm" onclick="openLecSummary(\'' + id + '\')">' + _lecIco('hw', 14) + 'تلخيص</button>' +
      '<button type="button" class="btn g sm" onclick="openLecExtract(\'' + id + '\',CUR.n)">' + _lecIco('copy', 14) + 'النص</button>' +
    '</div>';

  var isPdf = !!(l.pdfId || l.fname || (P[0] && (P[0].src === 'pdf' || P[0].src === 'ocr')));
  if (isPdf && !l.pdfId) {
    $('pg-box').innerHTML = studyBar +
      '<div class="empty" style="padding:36px 16px">اختر ملف PDF الأصلي لهذه المحاضرة مرة واحدة لحفظه دائماً<br>' +
      '<button type="button" class="btn" style="margin-top:14px" onclick="VisionOcr.reattachPdf(\'' + id + '\')">' + _lecIco('pdf', 16) + 'فتح ملف PDF الأصلي</button></div>';
    return;
  }

  if (l.pdfId) {
    if (!$('pdf-canvas')) {
      var proTb = (typeof pdfBuildProToolbar === 'function')
        ? pdfBuildProToolbar(id)
        : ('<div id="pdf-tb" class="pdf-toolbar" style="margin-bottom:8px">' +
            '<button type="button" class="tb-btn" onclick="pdfZoomBy(-0.2)">−</button>' +
            '<button type="button" class="tb-btn" onclick="pdfZoomReset()"><span id="pdf-zoom-lbl">' + Math.round(PDF_VIEWER.zoom * 100) + '%</span></button>' +
            '<button type="button" class="tb-btn" onclick="pdfZoomBy(0.2)">+</button>' +
            '<button type="button" class="tb-btn" onclick="pdfToggleNight()">ليلي</button>' +
            '<button type="button" class="tb-btn" onclick="togglePdfFs()">ملء الشاشة</button>' +
          '</div>');
      $('pg-box').innerHTML = studyBar +
        proTb +
        '<div id="pdf-fs-top" style="display:none;position:fixed;top:12px;right:12px;z-index:9999">' +
          _lecBack('togglePdfFs(true)', 'إنهاء') +
        '</div>' +
        '<div id="pdf-fs-bar" style="display:none;position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:9999;gap:6px;align-items:center;background:rgba(15,23,42,.88);padding:6px 12px;border-radius:99px">' +
          '<button type="button" class="tb-btn" onclick="lecPage(\'' + id + '\',CUR.n+1)">›</button>' +
          '<span id="pdf-fs-n" dir="ltr" style="color:#fff;font-size:12px;min-width:44px;text-align:center">' + n + ' / ' + N + '</span>' +
          '<button type="button" class="tb-btn" onclick="lecPage(\'' + id + '\',CUR.n-1)">‹</button>' +
          '<button type="button" class="tb-btn" onclick="pdfZoomBy(0.2)">+</button>' +
          '<button type="button" class="tb-btn" onclick="pdfZoomBy(-0.2)">−</button>' +
        '</div>' +
        '<div id="pdf-stage" class="pdf-stage ' + (typeof PDF_PRO !== 'undefined' && PDF_PRO.mode !== 'normal' ? PDF_PRO.mode : (PDF_VIEWER.night ? 'night' : '')) + '" style="min-height:68vh" onclick="if(typeof PDF_PRO===\'undefined\'||PDF_PRO.tool===\'none\')toggleFsHud()"><div class="pdf-page-wrap"><canvas id="pdf-canvas"></canvas><div id="pdf-ann-layer" class="pdf-ann-layer"></div></div></div>';
    }
    try {
      if (!PDF_VIEWER.doc || PDF_VIEWER.pdfId !== l.pdfId) {
        await loadPdfIntoViewer(l.pdfId);
        N = PDF_VIEWER.numPages;
        if ($('pg-r')) $('pg-r').max = N;
        if ($('pg-n')) $('pg-n').textContent = n + ' / ' + N;
        if ($('pdf-fs-n')) $('pdf-fs-n').textContent = n + ' / ' + N;
      }
      await renderPdfPageToCanvas(n, 'pdf-canvas', 'pdf-stage');
    } catch (e) {
      $('pg-box').innerHTML = studyBar +
        '<div class="empty" style="padding:36px 16px">تعذّر فتح ملف PDF (' + esc(e.message) + ')<br>' +
        '<button type="button" class="btn" style="margin-top:14px" onclick="VisionOcr.reattachPdf(\'' + id + '\')">' + _lecIco('pdf', 16) + 'إعادة اختيار ملف PDF</button></div>';
    }
    return;
  }

  var p = P[n - 1] || { n: n, text: '' };
  var hasPro = typeof PDF_PRO !== 'undefined' && typeof pdfNotesForPage === 'function';
  var tNotes = hasPro ? pdfNotesForPage(l, n) : [];
  var tMarks = hasPro ? pdfMarksForPage(l, n) : [];
  var hasUndo = hasPro && (PDF_PRO.undoStack || []).some(function (x) { return x.lecId === id; });
  var totalAnn = (l.hl && ((l.hl._notes || []).length + (l.hl._marks || []).length)) || 0;
  var modeCls = (hasPro && PDF_PRO.mode === 'sepia') ? ' sepia-text' : '';
  var txtBar = hasPro
    ? '<div class="pdf-toolbar pdf-pro-tb" style="margin-bottom:8px">' +
        '<button type="button" class="tb-btn" id="pdf-mode-btn" onclick="pdfCycleReadMode();lecPage(\'' + id + '\',' + n + ')">' + pdfModeLabel(PDF_PRO.mode) + '</button>' +
        Object.keys(PDF_HL_COLORS).map(function (ck) {
          var c = PDF_HL_COLORS[ck];
          var isOn = PDF_PRO.tool === 'hl' && PDF_PRO.hlColor === ck;
          return '<button type="button" class="tb-btn' + (isOn ? ' on' : '') + '" onclick="pdfPickTextTool(\'' + id + '\',' + n + ',\'hl\',\'' + ck + '\')"><i class="pdf-sw-dot" style="background:' + c.border + '"></i>' + c.label.split(' ')[0] + '</button>';
        }).join('') +
        '<button type="button" class="tb-btn' + (PDF_PRO.tool === 'erase' ? ' on' : '') + '" onclick="pdfPickTextTool(\'' + id + '\',' + n + ',\'erase\')">ممحاة</button>' +
        (hasUndo ? '<button type="button" class="tb-btn" onclick="pdfUndoMarkUi(\'' + id + '\',' + n + ')">تراجع</button>' : '') +
        '<button type="button" class="tb-btn" onclick="pdfOpenNotesSheet(\'' + id + '\',' + n + ')">ملاحظة' + (tNotes.length ? ' ' + tNotes.length : '') + '</button>' +
        '<button type="button" class="tb-btn" onclick="pdfOpenAnnotations(\'' + id + '\')">السجل' + (totalAnn ? ' (' + totalAnn + ')' : '') + '</button>' +
      '</div>'
    : '';
  var hint = (hasPro && PDF_PRO.tool === 'hl')
    ? '<div class="pdf-mode-hint">اضغط على أي فقرة لتعليمها بلون «' + PDF_HL_COLORS[PDF_PRO.hlColor].label + '» (يهتم بها الذكاء الاصطناعي تلقائياً)</div>'
    : ((hasPro && PDF_PRO.tool === 'erase') ? '<div class="pdf-mode-hint erase">وضع الممحاة: اضغط على أي فقرة مظلّلة لمسح التعليم عنها</div>' : '');

  var paras = String(p.text || '').split('\n').filter(function (x) { return x.trim(); });
  var parasHtml = paras.length
    ? paras.map(function (pt, idx) {
      var pm = tMarks.find(function (m) { return m.paraIdx === idx; });
      var legacyHl = !pm && l.hl && l.hl[n + ':' + idx];
      var col = pm ? (PDF_HL_COLORS[pm.color] || PDF_HL_COLORS.yellow) : (legacyHl ? PDF_HL_COLORS.yellow : null);
      var sty = col ? (' style="background:' + col.bg + ';border-inline-start-color:' + col.border + '"') : '';
      var tag = pm
        ? '<span class="pdf-para-tag" style="color:' + col.border + '">' + col.label.split(' ')[0] +
            '<button type="button" class="pdf-para-x" aria-label="مسح التظليل" onclick="event.stopPropagation();pdfEraseMarkUi(\'' + id + '\',\'' + esc(pm.id) + '\',' + n + ')">×</button></span>'
        : (legacyHl ? '<span class="pdf-para-tag" style="color:' + col.border + '">مهم<button type="button" class="pdf-para-x" aria-label="مسح" onclick="event.stopPropagation();toggleHl(\'' + id + '\',' + n + ',' + idx + ')">×</button></span>' : '');
      return '<div class="pdf-para' + (col ? ' marked' : '') + '"' + sty + ' onclick="pdfTapTextPara(\'' + id + '\',' + n + ',' + idx + ')">' +
        tag + esc(pt) + '</div>';
    }).join('')
    : '<div class="m">صفحة فارغة</div>';

  var annNotes = tNotes.length
    ? '<div style="margin-top:12px">' +
        tNotes.map(function (nt) {
          var c = PDF_HL_COLORS[nt.color] || PDF_HL_COLORS.yellow;
          return '<div class="card pdf-note-card" style="border-inline-start-color:' + c.border + ';padding:10px"><div class="hd" style="margin:0"><small style="font-weight:700">ملاحظة</small><button type="button" class="pill bad-pill" onclick="pdfDeleteNote(\'' + id + '\',\'' + esc(nt.id) + '\');lecPage(\'' + id + '\',' + n + ')">حذف</button></div><div style="font-size:13px;white-space:pre-wrap;margin-top:4px">' + esc(nt.text) + '</div></div>';
        }).join('') +
      '</div>'
    : '';
  var clearPgBtn = (hasPro && (tMarks.length > 0 || Object.keys(l.hl || {}).some(function (k) { return k.indexOf(n + ':') === 0; })))
    ? '<div style="margin-top:10px;display:flex;justify-content:flex-end"><button type="button" class="pill bad-pill" onclick="pdfClearPageUi(\'' + id + '\',' + n + ')">مسح تظليلات الصفحة</button></div>'
    : '';
  $('pg-box').innerHTML = studyBar + txtBar + hint +
    (l.img && n === 1 ? '<img class="lec-img" src="' + esc(l.img) + '" style="width:100%;border-radius:10px">' : '') +
    '<div class="pdf-text-body' + modeCls + '">' + parasHtml + '</div>' +
    clearPgBtn +
    annNotes;
  $('pg-box').scrollTop = 0;
}

function pdfPickTextTool(id, n, tool, color) {
  if (typeof PDF_PRO === 'undefined') return;
  if (tool === 'erase') {
    PDF_PRO.tool = (PDF_PRO.tool === 'erase') ? 'none' : 'erase';
  } else {
    if (PDF_PRO.tool === 'hl' && PDF_PRO.hlColor === color) PDF_PRO.tool = 'none';
    else { PDF_PRO.tool = 'hl'; PDF_PRO.hlColor = color; }
  }
  lecPage(id, n);
}

function pdfTapTextPara(id, n, idx) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l || typeof pdfToggleParaMark !== 'function') return;
  var paras = String((lecPages(l)[n - 1] && lecPages(l)[n - 1].text) || '').split('\n').filter(function (x) { return x.trim(); });
  var pTxt = paras[idx] || '';
  // عند عدم تفعيل الممحاة أو اختيار لون، اسمح بالتمييز السريع أو إزالة التظليل الموجود
  var existing = l.hl && Array.isArray(l.hl._marks) && l.hl._marks.find(function (m) { return +m.page === +n && m.paraIdx === +idx; });
  if (PDF_PRO.tool === 'none' && !existing && !(l.hl && l.hl[n + ':' + idx])) return;
  var res = pdfToggleParaMark(id, n, idx, pTxt, PDF_PRO.hlColor || 'yellow');
  if (res.action === 'erased') toast('تم مسح التظليل — اضغط «تراجع» للاستعادة', 2000);
  else if (res.action === 'added' || res.action === 'recolored') toast('تم التعليم للذكاء (' + PDF_HL_COLORS[PDF_PRO.hlColor || 'yellow'].label + ') ✓', 1700);
  lecPage(id, n);
}

function pdfAddTextPageMark(id, n, color) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l || typeof pdfAddMark !== 'function') return;
  var sel = (window.getSelection ? String(window.getSelection() || '').trim() : '');
  var pText = (lecPages(l)[n - 1] && lecPages(l)[n - 1].text) || '';
  var excerpt = sel || pText.slice(0, 140);
  pdfAddMark(id, { page: n, color: color, text: excerpt });
  toast('تم حفظ تظليل «' + PDF_HL_COLORS[color].label + '» ✓', 1800);
  lecPage(id, n);
}


async function runReOcrCurrentPage(id, n) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var ok = await reOcrLecturePage(l, n);
  if (ok) { CUR.mode = 'text'; lecPage(id, n); }
}

/* قائمة خيارات التصدير لملف PDF / TXT */
function openLectureExportMenu(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  openOv(
    '<div class="ov-head">' + _lecBack("viewLecture('" + id + "'," + CUR.n + ",'" + CUR.mode + "')", 'رجوع') + '<b>تصدير واستوديو المحاضرة</b></div>' +
    '<div class="ov-body">' +
      '<div class="card"><b style="display:block">' + esc(l.title) + '</b><small style="display:block;margin-top:2px">' + esc(l.subject) + ' · ' + lecPages(l).length + ' صفحة</small></div>' +
      '<button type="button" class="sj-pod-hero" style="margin-bottom:12px" onclick="openSubjectPodcast(\'' + esc(l.subject) + '\',\'' + esc(id) + '\')">' +
        '<span class="sj-pod-icon" aria-hidden="true">' + _lec3d('lib-audio', 34) + '</span>' +
        '<span class="sj-pod-body"><b>استمع وحمّل المحاضرة كاملة صوتياً</b><small>قراءة حرفية كاملة · متابعة من حيث توقفت · حفظ WAV</small></span>' +
      '</button>' +
      (l.pdfId ? '<button type="button" class="btn" style="margin-bottom:10px" onclick="exportLectureOriginal(\'' + id + '\')">' + _lecIco('pdf', 16) + 'تصدير ملف PDF الأصلي</button>' : '') +
      '<button type="button" class="btn g" style="margin-bottom:10px" onclick="exportLectureFormattedPdf(\'' + id + '\')">' + _lecIco('download', 16) + 'استخراج وتصدير النص الكامل + التظليلات كـ PDF</button>' +
      '<button type="button" class="btn g" onclick="exportLectureTxt(\'' + id + '\')">' + _lecIco('copy', 16) + 'استخراج وتصدير كملف نصي (.txt)</button>' +
    '</div>'
  );
}

function exportLectureOriginal(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (l) exportOriginalLecturePdf(l);
}

async function exportLectureFormattedPdf(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  if (l.pdfId && typeof ensurePodcastText === 'function') await ensurePodcastText(l, false);
  var sections = lecPages(l).map(function (p) {
    var paras = (p.text || '').split('\n').filter(function (x) { return x.trim(); }).map(function (x, i) {
      return { text: x, hl: !!(l.hl && l.hl[p.n + ':' + i]) };
    });
    return { heading: 'صفحة ' + p.n, paras: paras };
  });
  exportArabicDocumentToPdf({
    title: l.title,
    subtitle: l.subject + ' · ' + lecPages(l).length + ' صفحة',
    sections: sections,
    filename: l.title
  });
}

async function exportLectureTxt(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  if (l.pdfId && typeof ensurePodcastText === 'function') await ensurePodcastText(l, false);
  var txt = l.title + ' (' + l.subject + ')\n\n' + lecPages(l).map(function (p) {
    return '--- صفحة ' + p.n + ' ---\n' + (p.text || '');
  }).join('\n\n');
  downloadBlobFile(new Blob([txt], { type: 'text/plain;charset=utf-8' }), (l.title || 'lecture') + '.txt');
  toast('تم استخراج وتصدير الملف النصي ✓');
}

function toggleHl(id, n, i) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var k = n + ':' + i;
  if (l.hl[k]) delete l.hl[k];
  else l.hl[k] = 1;
  persistData();
  lecPage(id, n);
}

function delLecture(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  openConfirmModal({
    title: 'حذف المحاضرة',
    message: 'هل تريد حذف محاضرة «' + l.title + '» وجميع أسئلتها؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var d = getData();
      if (l.pdfId && !getData().lectures.some(function (x) { return x.id !== id && x.pdfId === l.pdfId; })) IDB.del(l.pdfId, 'pdfs');
      if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) {
        SyncEngine.trackDelete('lecture', id);
        d.myQuestions.forEach(function (q) { if (q.lecId === id) SyncEngine.trackDelete('question', q.id); });
        if (Array.isArray(d.concepts)) d.concepts.forEach(function (c) { if (c.lectureId === id) SyncEngine.trackDelete('concept', c.id); });
      }
      if (typeof OSKernel !== 'undefined' && OSKernel.applyDomainEvent) {
        OSKernel.applyDomainEvent(d, 'lecture:deleted', { lectureId: id });
      }
      d.lectures = d.lectures.filter(function (x) { return x.id !== id; });
      d.myQuestions = d.myQuestions.filter(function (q) { return q.lecId !== id; });
      if (Array.isArray(d.concepts)) d.concepts = d.concepts.filter(function (c) { return c.lectureId !== id; });
      if (d.lastLec === id) d.lastLec = null;
      persistData().then(function () { forceCloseOv(); toast('تم الحذف'); render(); });
    }
  });
}

/* --- محادثة خاصة بالمحاضرة --- */
function lecCtx(l, q) {
  var w = norm(q).split(/\s+/).filter(function (x) { return x.length > 2; });
  var lim = /(لخّص|لخص|تلخيص|كاملة|امتحان)/.test(q || '') ? 6 : 3;
  return lecPages(l).filter(function (p) { return String(p.text || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim().length > 15; }).map(function (p) {
    var h = norm(p.text);
    return { p: p, s: w.reduce(function (a, x) { return a + (h.indexOf(x) > -1 ? 1 : 0); }, 0) + (p.n === CUR.n ? 1.5 : 0) };
  }).sort(function (a, b) { return b.s - a.s; }).slice(0, lim).sort(function (a, b) { return a.p.n - b.p.n; }).map(function (x) {
    return '[صفحة ' + x.p.n + ']\n' + x.p.text.slice(0, 1800);
  }).join('\n\n');
}

function drawLc(l) {
  var b = $('lc-box'); if (!b) return;
  var hlCtx = (typeof getLectureHighlightedContext === 'function') ? getLectureHighlightedContext(l, 2200) : { count: 0, examCount: 0, text: '' };
  var hlBanner = hlCtx.count
    ? '<div class="pdf-mode-hint" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:right">' +
        '<span>أولوية الذكاء: <b>' + hlCtx.count + '</b> مقطع معلّم' + (hlCtx.examCount ? ' (' + hlCtx.examCount + ' امتحاني)' : '') + '</span>' +
        '<button type="button" class="pill" style="padding:2px 8px;font-size:11px;flex:none" onclick="lecSend(\'' + l.id + '\',\'اشرح لي وركّز على كل ما علّمته وظلّلته في هذه المحاضرة\')">ركّز عليها</button>' +
      '</div>'
    : '';
  b.innerHTML = hlBanner + (l.chat.length ? l.chat.map(function (m, i) {
    return m.role === 'user'
      ? '<div class="msg me">' + esc(m.content) + '</div>'
      : '<div class="am">' + md(m.content) +
          '<div class="acts">' +
            '<button type="button" onclick="copyLcMsg(\'' + l.id + '\',' + i + ')">' + _lecIco('copy', 12) + ' نسخ</button>' +
            '<button type="button" onclick="speakLcMsg(\'' + l.id + '\',' + i + ')">' + _lecIco('speaker', 12) + ' استماع</button>' +
          '</div></div>';
  }).join('') :
    '<div class="empty"><span class="mk">' + _lec3d('nav-assistant', 40) + '</span><br>اسألني عن «' + esc(l.title) + '» — أجيب من نصها فقط.</div>' +
    '<div class="sug">' +
      (hlCtx.count ? '<button type="button" class="btn sm" onclick="lecSend(\'' + l.id + '\',\'اشرح لي وركّز على كل النقاط والملاحظات التي علّمتها في هذه المحاضرة\')">اشرح ما علّمته فقط</button>' : '') +
      '<button type="button" class="btn g" onclick="lecSend(\'' + l.id + '\',\'اشرح لي الصفحة ' + CUR.n + ' بالتفصيل\')">اشرح الصفحة الحالية</button>' +
      '<button type="button" class="btn g" onclick="lecSend(\'' + l.id + '\',\'لخّص المحاضرة كاملة في نقاط مرتبة\')">لخّص المحاضرة</button>' +
      '<button type="button" class="btn g" onclick="lecSend(\'' + l.id + '\',\'ما أهم النقاط المتوقعة للامتحان؟\')">أهم نقاط الامتحان</button>' +
    '</div>') + (AI_BUSY ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
  b.scrollTop = b.scrollHeight;
  if (typeof MathRender !== 'undefined') MathRender.renderIn(b);
}

function copyLcMsg(id, i) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  var t = l && l.chat && l.chat[i] && l.chat[i].content;
  if (!t) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(t).then(function () { toast('تم النسخ ✓'); }).catch(function () { _fbCopy(t); });
  } else { _fbCopy(t); }
}
function speakLcMsg(id, i) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  var t = l && l.chat && l.chat[i] && l.chat[i].content;
  if (t && typeof speakText === 'function') speakText(t);
}

function lecChat(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; }); if (!l) return;
  l.chat = l.chat || [];
  openOv(
    '<div class="ov-head">' +
      _lecBack("viewLecture('" + id + "'," + CUR.n + ")", 'المحاضرة') +
      '<b>' + esc(l.title) + '</b>' +
      '<button type="button" class="ui-icon-btn lib-ic del" onclick="forceCloseOv();render()" aria-label="إغلاق">' + _lecIco('close', 16) + '</button>' +
    '</div>' +
    '<div class="ov-body" id="lc-box"></div>' +
    '<div class="cmp">' +
      '<textarea id="lc-in" rows="1" placeholder="اسأل عن هذه المحاضرة…" onkeydown="if(event.key===\'Enter\'&&!event.shiftKey){event.preventDefault();lecSend(\'' + id + '\')}"></textarea>' +
      '<button type="button" class="snd" onclick="lecSend(\'' + id + '\')" aria-label="إرسال">' + _lecIco('send', 16) + '</button>' +
    '</div>'
  );
  drawLc(l);
}

async function lecSend(id, txt) {
  var l = getData().lectures.find(function (x) { return x.id === id; }), inp = $('lc-in');
  var q = txt || (inp ? inp.value.trim() : '');
  if (!l || !q || AI_BUSY) return;
  if (inp) inp.value = '';
  l.chat.push({ role: 'user', content: q });
  AI_BUSY = true;
  drawLc(l);
  try {
    if (typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      var vm = /(لخّص|لخص|تلخيص|كاملة|امتحان)/.test(q) ? 'all' : 'page';
      await VisionOcr.ensureText(l, vm, function (p, m) { toast(m, 1600); });
    }
    var hlCtx = (typeof getLectureHighlightedContext === 'function') ? getLectureHighlightedContext(l, 2600) : { count: 0, text: '' };
    var sys = 'أنت مساعد خاص بمحاضرة جامعية واحدة: «' + l.title + '» (' + l.subject + '). أجب حصراً من نص المحاضرة المرفق أدناه. اذكر رقم الصفحة بين قوسين عند الاستشهاد.' +
      (hlCtx.text ? ('\n\n' + hlCtx.text + '\n(توجيه: هذه النقاط علّمها الطالب بنفسه؛ اهتم بها أولاً وأعطِها الأولوية في الشرح والتنبيهات والأمثلة.)') : '') +
      '\n\nنص المحاضرة:\n' + lecCtx(l, q);
    var a = await callGroqMessages([{ role: 'system', content: sys }].concat(l.chat.slice(-6).map(function (m) { return { role: m.role, content: m.content }; })), 0.2, 2048);
    l.chat.push({ role: 'assistant', content: a });
  } catch (e) { l.chat.push({ role: 'assistant', content: 'تعذّر إكمال الطلب: ' + e.message }); }
  AI_BUSY = false;
  persistData();
  drawLc(l);
}

/* --- امتحان توقعي خاص بالمحاضرة --- */
function lecExam(id) {
  openOv(
    '<div class="ov-head">' + _lecBack("viewLecture('" + id + "'," + CUR.n + ",'" + CUR.mode + "')", 'المحاضرة') + '<b>امتحان توقعي</b><button type="button" class="ui-icon-btn lib-ic del" onclick="forceCloseOv();render()" aria-label="إغلاق">' + _lecIco('close', 16) + '</button></div>' +
    '<div class="ov-body">' +
      '<div class="box"><small>أسئلة صعبة تُولَّد من نص هذه المحاضرة وحدها، مصنّفة بحسب الأهمية: الأهم، مهم، محتمل.</small></div>' +
      fld('عدد الأسئلة', '<select class="in" id="ex-n"><option>10</option><option selected>15</option><option>20</option><option>30</option></select>') +
      '<button type="button" class="btn" onclick="runLecExam(\'' + id + '\')">' + _lecIco('tests', 16) + 'ولّد الامتحان</button>' +
    '</div>'
  );
}

async function runLecExam(id) {
  var l = getData().lectures.find(function (x) { return x.id === id; }), n = +$('ex-n').value;
  forceCloseOv();
  ldShow('توليد امتحان توقعي');
  try {
    if (typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      await VisionOcr.ensureText(l, 'all', function (p, m) { ldSet(p * 0.45, m); });
    }
    var qs = await genQs(l, n, function (i, t) { ldSet(45 + ((i + 0.5) / Math.max(1, t)) * 52, 'توليد الأسئلة ' + (i + 1) + ' من ' + t); });
    getData().myQuestions = getData().myQuestions.concat(qs);
    await persistData();
    ldHide();
    showPredict(l, qs);
  } catch (e) {
    ldHide();
    toast(String(e.message || e));
    viewLecture(id, CUR.n);
  }
}

function showPredict(l, qs) {
  CURQ = qs; CURT = l.title; CURS = l.subject;
  var by = function (k) { return qs.filter(function (q) { return q.imp === k; }); };
  openOv(
    '<div class="ov-head">' + _lecBack("forceCloseOv();render()", 'رجوع') + '<b>توقعات «' + esc(l.title) + '»</b></div>' +
    '<div class="ov-body">' +
      [[3, 'الأهم والمرجّح جداً'], [2, 'مهم'], [1, 'محتمل']].map(function (g) {
        return by(g[0]).length ? '<h3>' + g[1] + '</h3>' + by(g[0]).map(function (q) {
          return '<div class="box"><b>' + esc(q.t || q.q.slice(0, 50)) + '</b> <small>· صفحة ' + (q.pg || '؟') + '</small></div>';
        }).join('') : '';
      }).join('') +
      '<button type="button" class="btn" style="margin-top:10px" onclick="launchQuiz(CURT,CURQ,CURS)">' + _lecIco('play', 16) + 'ابدأ الامتحان (' + qs.length + ' سؤال)</button>' +
    '</div>'
  );
}

function copyLectureText(id, n) {
  var l = getData().lectures.find(function (x) { return x.id === id; });
  if (!l) return;
  var P = lecPages(l), p = P[(n || 1) - 1];
  var txt = (p && p.text) ? p.text : P.map(function (x) { return x.text || ''; }).filter(Boolean).join('\n\n');
  if (!txt) return toast('لا يوجد نص مستخرج للنسخ في هذه الصفحة');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('تم نسخ نص الصفحة ✓'); }).catch(function () { _fbCopy(txt); });
  } else { _fbCopy(txt); }
}
function _fbCopy(t) {
  var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); toast('تم نسخ النص ✓'); } catch (e) { toast('تعذّر النسخ'); }
  document.body.removeChild(ta);
}
