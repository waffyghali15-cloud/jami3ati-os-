/* ============================================================================
   محرك PDF الشامل:
   1. استخراج دقيق للنص العربي RTL (ترتيب بصري حسب X/Y + مسافات ذكية + كاشف تشويه + OCR تلقائي)
   2. قارئ PDF أصلي مدمج داخل التطبيق (متناسب تماماً مع عرض الشاشة + تكبير/تصغير + وضع ليلي)
   3. تصدير PDF (تحميل الملف الأصلي أو توليد PDF عربي منسّق بالخط العربي السليم)
============================================================================ */
var PDF_VIEWER = {
  doc: null,
  pdfId: null,
  page: 1,
  numPages: 0,
  zoom: 1.0,
  night: false,
  rendering: false,
  pendingPage: null
};

function loadPdfJs() {
  return loadScriptOnce(
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    function () { return !!window.pdfjsLib; }
  ).then(function () {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    return window.pdfjsLib;
  });
}

function loadTesseract() {
  return loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    function () { return !!window.Tesseract; }
  ).then(function () { return window.Tesseract; });
}

function loadHtml2Canvas() {
  return loadScriptOnce(
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
    function () { return !!window.html2canvas; }
  ).then(function () { return window.html2canvas; });
}

function loadJsPdf() {
  return loadScriptOnce(
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    function () { return !!(window.jspdf && window.jspdf.jsPDF); }
  ).then(function () { return window.jspdf.jsPDF; });
}

/* --- 1. استخراج النص العربي RTL بدقة بصرية عالية --- */
function hasArabicChars(str) {
  return /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(str || '');
}

function cleanExtractedText(str) {
  return String(str || '')
    .replace(/[\uFB50-\uFDFF\uFE70-\uFEFF]+/g, function (m) { return m.normalize('NFKC'); })
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* كاشف النصوص المشوّهة أو ذات جداول الخطوط التالفة في PDF العربي */
function isGarbledText(text) {
  var t = String(text || '').trim();
  if (t.length < 25) return true;
  var total = t.replace(/\s+/g, '').length;
  if (!total) return true;

  /* 1. محارف استبدال أو Private Use Area */
  var badChars = (t.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000C\u000E-\u001F]/g) || []).length;
  if (badChars / total > 0.025) return true;

  /* 2. رموز لاتينية موسّعة مشوّهة (تظهر عند تلف ترميز الخط العربي في Word/LaTeX) */
  var extLatin = (t.match(/[\u00C0-\u024F]/g) || []).length;
  var arabic = (t.match(/[\u0600-\u06FF]/g) || []).length;
  var asciiLet = (t.match(/[A-Za-z]/g) || []).length;
  if (extLatin / total > 0.12 && arabic < total * 0.2 && asciiLet < total * 0.4) return true;

  /* 3. تقطّع الحروف العربية إلى حروف منفصلة (مثل: ا ل ج ا م ع ة) */
  var arTokens = t.match(/[\u0600-\u06FF]+/g) || [];
  if (arTokens.length >= 12) {
    var singleCharAr = arTokens.filter(function (w) { return w.length === 1 && !/^[و]$/.test(w); }).length;
    if (singleCharAr / arTokens.length > 0.42) return true;
  }

  return false;
}

/* تجميع وترتيب عناصر الصفحة بصرياً (سطر بسطر، من اليمين لليسار للعربية) */
function extractVisualPageText(items) {
  var tokens = [];
  (items || []).forEach(function (it) {
    var raw = String(it.str || '');
    if (!raw && !it.hasEOL) return;
    var tx = it.transform || [1, 0, 0, 1, 0, 0];
    var x = tx[4] || 0;
    var y = tx[5] || 0;
    var h = Math.abs(it.height || tx[3] || tx[0] || 10) || 10;
    var w = Math.abs(it.width || 0);
    if (!raw.trim()) return;
    tokens.push({ str: raw, x: x, y: y, w: w, h: h, right: x + w });
  });

  if (!tokens.length) return '';

  /* تجميع العناصر في أسطر حسب الإحداثي Y */
  tokens.sort(function (a, b) { return b.y - a.y; });
  var lines = [];
  tokens.forEach(function (tk) {
    var placed = false;
    for (var i = lines.length - 1; i >= Math.max(0, lines.length - 4); i--) {
      var ln = lines[i];
      var tol = Math.max(4, Math.min(ln.h, tk.h) * 0.55);
      if (Math.abs(ln.y - tk.y) <= tol) {
        ln.items.push(tk);
        ln.y = (ln.y * (ln.items.length - 1) + tk.y) / ln.items.length;
        ln.h = Math.max(ln.h, tk.h);
        placed = true;
        break;
      }
    }
    if (!placed) lines.push({ y: tk.y, h: tk.h, items: [tk] });
  });

  lines.sort(function (a, b) { return b.y - a.y; });

  var outLines = lines.map(function (ln) {
    var joinedSample = ln.items.map(function (x) { return x.str; }).join('');
    var arCount = (joinedSample.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    var enCount = (joinedSample.match(/[A-Za-z]/g) || []).length;
    var isRtl = arCount >= enCount && arCount > 0;

    if (isRtl) {
      ln.items.sort(function (a, b) { return b.right - a.right; });
    } else {
      ln.items.sort(function (a, b) { return a.x - b.x; });
    }

    var lineStr = '';
    var prev = null;
    ln.items.forEach(function (cur) {
      var piece = cur.str;
      if (prev) {
        var gap = isRtl ? (prev.x - cur.right) : (cur.x - prev.right);
        var needSpace = gap > Math.max(1.5, cur.h * 0.18);
        var alreadySpaced = /\s$/.test(lineStr) || /^\s/.test(piece);
        if (needSpace && !alreadySpaced) lineStr += ' ';
      }
      lineStr += piece;
      prev = cur;
    });
    return cleanExtractedText(lineStr);
  }).filter(Boolean);

  return reflowArabicLines(outLines.join('\n'));
}

function reflowArabicLines(t) {
  var out = [];
  String(t || '').split('\n').forEach(function (l) {
    l = l.trim();
    if (!l) return;
    var prev = out[out.length - 1];
    var isHeadingOrBullet = /^([-•*●▪◦]|[\d\u0660-\u0669]+[.)\-]|[أ-ي][.)])\s*/.test(l);
    var mathy = /[=∑∫√±≤≥≈→^_∂∆∞]/.test(l) || (prev && /[=∑∫√±≤≥≈→^_∂∆∞]/.test(prev));
    if (prev && prev.length > 42 && !/[.؟!:؛)\]]$/.test(prev) && !isHeadingOrBullet && !mathy) {
      out[out.length - 1] = prev + ' ' + l;
    } else {
      out.push(l);
    }
  });
  return out.join('\n');
}

/* تهيئة صورة عالية التباين لـ OCR العربي */
async function renderPageForOcr(pg) {
  var vp = pg.getViewport({ scale: 2.2 });
  var c = document.createElement('canvas');
  c.width = vp.width;
  c.height = vp.height;
  var ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: ctx, viewport: vp }).promise;

  /* تحسين تباين الرمادي لرفع دقة التعرف على الحروف العربية */
  try {
    var img = ctx.getImageData(0, 0, c.width, c.height);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      var v = g > 195 ? 255 : (g < 85 ? 0 : Math.min(255, Math.max(0, (g - 85) * 2.3)));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(img, 0, 0);
  } catch (e) {}
  return c;
}

/* استيراد PDF كامل مع حفظ الملف الأصلي في IndexedDB للقراءة والتصدير */
async function processPdfFile(file, onProgress) {
  var pdfjs = await loadPdfJs();
  if (onProgress) onProgress(15, 'قراءة وحفظ ملف PDF الأصلي...');
  var buf = await file.arrayBuffer();
  var blob = new Blob([buf], { type: 'application/pdf' });
  var pdfId = 'pdf_' + uid();
  await IDB.set(pdfId, { blob: blob, name: file.name, size: file.size }, 'pdfs');

  var pdf = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  var N = pdf.numPages, pages = [], thumb = null;

  try {
    var p1 = await pdf.getPage(1);
    var vp1 = p1.getViewport({ scale: 1 });
    var sc = Math.min(0.8, 260 / Math.max(200, vp1.width));
    var vp = p1.getViewport({ scale: sc });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await p1.render({ canvasContext: ctx, viewport: vp }).promise;
    thumb = cv.toDataURL('image/jpeg', 0.65);
  } catch (e) {}

  for (var i = 1; i <= N; i++) {
    if (onProgress && (i === 1 || i % 10 === 0 || i === N)) {
      onProgress(25 + (i / N) * 70, 'فهرسة الصفحة ' + i + ' من ' + N);
    }
    var txt = '';
    try {
      var pg = await pdf.getPage(i);
      var tc = await pg.getTextContent();
      var raw = cleanExtractedText(extractVisualPageText(tc.items));
      if (raw && !isGarbledText(raw)) txt = raw;
    } catch (e) {}
    pages.push({ n: i, text: txt, src: 'pdf' });
  }

  try { pdf.destroy(); } catch (e) {}
  return { pdfId: pdfId, pages: pages, thumb: thumb, ocrCount: 0, numPages: N };
}

async function reOcrLecturePage(lec, pageNum) {
  if (!lec.pdfId) { toast('لا يوجد ملف PDF أصلي لهذه المحاضرة'); return false; }
  var rec = await IDB.get(lec.pdfId, 'pdfs');
  if (!rec || !rec.blob) { toast('ملف PDF غير متوفر على هذا الجهاز'); return false; }

  ldShow('إعادة قراءة الصفحة بـ OCR');
  try {
    ldSet(15, 'فتح ملف PDF…');
    var pdfjs = await loadPdfJs();
    var buf = await rec.blob.arrayBuffer();
    var pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    var pg = await pdf.getPage(pageNum);
    ldSet(40, 'تحضير محرك التعرف العربي…');
    var T = await loadTesseract();
    var worker = await T.createWorker('ara+eng');
    ldSet(65, 'استخراج النص من الصفحة ' + pageNum + '…');
    var canvas = await renderPageForOcr(pg);
    var res = await worker.recognize(canvas);
    canvas.width = 0;
    await worker.terminate();
    try { pdf.destroy(); } catch (e) {}

    var txt = cleanExtractedText((res && res.data && res.data.text) || '');
    var P = lecPages(lec);
    if (P[pageNum - 1]) {
      P[pageNum - 1].raw = P[pageNum - 1].text;
      P[pageNum - 1].text = txt;
      P[pageNum - 1].src = 'ocr';
    }
    await persistData();
    ldSet(100, 'تم الاستخراج بنجاح');
    ldHide();
    toast('تمت إعادة قراءة الصفحة بـ OCR ✓');
    return true;
  } catch (e) {
    ldHide();
    toast('❌ فشل OCR: ' + e.message);
    return false;
  }
}

/* --- 2. قارئ PDF الأصلي المدمج --- */
function pdfCleanup() {
  if (PDF_VIEWER.doc) {
    try { PDF_VIEWER.doc.destroy(); } catch (e) {}
  }
  PDF_VIEWER.doc = null;
  PDF_VIEWER.pdfId = null;
  PDF_VIEWER.rendering = false;
  PDF_VIEWER.pendingPage = null;
  if (typeof PDF_PRO !== 'undefined') PDF_PRO.tool = 'none';
}

async function loadPdfIntoViewer(pdfIdOrBlob) {
  var pdfjs = await loadPdfJs();
  var blob = null;
  if (typeof pdfIdOrBlob === 'string') {
    var rec = await IDB.get(pdfIdOrBlob, 'pdfs');
    blob = rec && rec.blob;
  } else {
    blob = pdfIdOrBlob;
  }
  if (!blob) throw new Error('ملف PDF الأصلي غير محفوظ على هذا الجهاز');

  pdfCleanup();
  var buf = (blob instanceof ArrayBuffer) ? blob : await blob.arrayBuffer();
  PDF_VIEWER.doc = await pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
  PDF_VIEWER.numPages = PDF_VIEWER.doc.numPages;
  PDF_VIEWER.pdfId = typeof pdfIdOrBlob === 'string' ? pdfIdOrBlob : null;
  return PDF_VIEWER.doc;
}

async function renderPdfPageToCanvas(pageNum, canvasId, stageId) {
  if (!PDF_VIEWER.doc) return;
  if (PDF_VIEWER.rendering) {
    PDF_VIEWER.pendingPage = pageNum;
    return;
  }
  PDF_VIEWER.rendering = true;
  try {
    var n = Math.max(1, Math.min(PDF_VIEWER.numPages, pageNum));
    PDF_VIEWER.page = n;
    var pg = await PDF_VIEWER.doc.getPage(n);
    var stage = $(stageId || 'pdf-stage');
    var canvas = $(canvasId || 'pdf-canvas');
    if (!stage || !canvas) { PDF_VIEWER.rendering = false; return; }

    /* ملائمة العرض بدقة مع عرض الشاشة المتاح بدون أي تمدد أفقي */
    var isFs = stage.classList.contains('fs-stage');
    var availW = Math.max(240, isFs ? stage.clientWidth : (stage.clientWidth - 16));
    var vp1 = pg.getViewport({ scale: 1 });
    var availH = Math.max(240, stage.clientHeight || window.innerHeight);
    var fitScale = isFs ? Math.min(availW / vp1.width, availH / vp1.height) : (availW / vp1.width);
    var cssScale = fitScale * PDF_VIEWER.zoom;
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    var maxR = 2800 / Math.max(vp1.width, vp1.height, 1);
    var vp = pg.getViewport({ scale: Math.min(cssScale * dpr, maxR) });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;

    var cssW = Math.round(vp1.width * cssScale), cssH = Math.round(vp1.height * cssScale);
    if (typeof PDF_PRO !== 'undefined' && PDF_PRO.crop && typeof cropCanvasMargins === 'function') {
      var cropped = cropCanvasMargins(canvas);
      if (cropped && cropped.cropped && canvas.width > 0) {
        var aspect = canvas.height / canvas.width;
        cssW = Math.round((isFs ? Math.min(availW, availH / aspect) : availW) * PDF_VIEWER.zoom);
        cssH = Math.round(cssW * aspect);
      }
    }

    stage.dir = 'ltr';
    canvas.style.setProperty('width', cssW + 'px', 'important');
    canvas.style.setProperty('height', cssH + 'px', 'important');
    canvas.style.setProperty('min-width', cssW + 'px', 'important');
    canvas.style.setProperty('min-height', cssH + 'px', 'important');
    canvas.style.setProperty('max-width', 'none', 'important');
    canvas.style.setProperty('max-height', 'none', 'important');
    var wrap = canvas.parentElement;
    if (wrap && wrap.classList && wrap.classList.contains('pdf-page-wrap')) {
      wrap.style.width = cssW + 'px';
      wrap.style.height = cssH + 'px';
    }

    if (typeof pdfApplyReadMode === 'function') pdfApplyReadMode(stage);
    else stage.classList.toggle('night', !!PDF_VIEWER.night);
    if (typeof PdfGestures !== 'undefined') PdfGestures.attach(stage, canvas);
    var curLecId = (typeof CUR !== 'undefined' && CUR && CUR.id) ? CUR.id : '';
    if (typeof pdfRenderOverlayMarks === 'function') pdfRenderOverlayMarks(curLecId, n);
    if (typeof pdfBindAnnotationLayer === 'function') pdfBindAnnotationLayer(curLecId);
    if (typeof pdfHighlightActiveThumb === 'function') pdfHighlightActiveThumb(n);
    var zl = $('pdf-zoom-lbl');
    if (zl) zl.textContent = Math.round(PDF_VIEWER.zoom * 100) + '%';
  } catch (e) {
    toast('تعذّر عرض صفحة PDF: ' + e.message);
  }
  PDF_VIEWER.rendering = false;
  if (PDF_VIEWER.pendingPage !== null) {
    var nextP = PDF_VIEWER.pendingPage;
    PDF_VIEWER.pendingPage = null;
    renderPdfPageToCanvas(nextP, canvasId, stageId);
  }
}

/* فتح أي ملف PDF مباشرة كقارئ PDF مستقل */
function openStandalonePdfPicker() {
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.pdf,application/pdf';
  inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    if (inp.parentNode) inp.parentNode.removeChild(inp);
    if (f) openStandalonePdfReader(f);
  };
  inp.click();
}

async function openStandalonePdfReader(file, initialPage) {
  ldShow('فتح ملف PDF');
  try {
    ldSet(35, 'تحميل القارئ…');
    PDF_VIEWER.zoom = 1.0;
    if (typeof CUR !== 'undefined') CUR = null;
    if (typeof PDF_PRO !== 'undefined') {
      PDF_PRO.tool = 'none';
      PDF_PRO.thumbsOpen = false;
    }
    await loadPdfIntoViewer(file);
    ldHide();

    var N = PDF_VIEWER.numPages;
    var startPg = Math.max(1, Math.min(N, parseInt(initialPage, 10) || 1));
    var tbHtml = (typeof pdfBuildProToolbar === 'function')
      ? pdfBuildProToolbar('')
      : ('<div class="pdf-toolbar">' +
          '<button type="button" class="tb-btn" onclick="pdfZoomBy(-0.2)">−</button>' +
          '<button type="button" class="tb-btn" onclick="pdfZoomReset()"><span id="pdf-zoom-lbl">100%</span></button>' +
          '<button type="button" class="tb-btn" onclick="pdfZoomBy(0.2)">+</button>' +
          '<button type="button" class="tb-btn" onclick="pdfToggleNight()">ليلي</button>' +
        '</div>');
    openOv(
      '<div class="ov-head">' +
        '<button type="button" class="x-btn danger" onclick="closeOv()">✕ خروج</button>' +
        '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(file.name) + '</b>' +
        '<button type="button" class="x-btn" onclick="downloadBlobFile(window._standalonePdfFile, window._standalonePdfFile.name)" title="تصدير">PDF</button>' +
      '</div>' +
      '<div class="ov-body" style="padding:8px">' +
        tbHtml +
        '<div id="pdf-stage" class="pdf-stage"><div class="pdf-page-wrap"><canvas id="pdf-canvas"></canvas><div id="pdf-ann-layer" class="pdf-ann-layer"></div></div></div>' +
      '</div>' +
      '<div class="pgbar">' +
        '<button type="button" class="x-btn" onclick="standalonePdfGo(PDF_VIEWER.page+1)">›</button>' +
        '<input type="range" id="sp-r" min="1" max="' + N + '" value="' + startPg + '" oninput="standalonePdfGo(+this.value)">' +
        '<span class="tm" id="sp-n" dir="ltr">' + startPg + ' / ' + N + '</span>' +
        '<button type="button" class="x-btn" onclick="standalonePdfGo(PDF_VIEWER.page-1)">‹</button>' +
      '</div>'
    );
    window._standalonePdfFile = file;
    standalonePdfGo(startPg);
  } catch (e) {
    ldHide();
    toast('تعذّر فتح PDF: ' + e.message);
  }
}

function standalonePdfGo(n) {
  n = Math.max(1, Math.min(PDF_VIEWER.numPages, n));
  if ($('sp-r')) $('sp-r').value = n;
  if ($('sp-n')) $('sp-n').textContent = n + ' / ' + PDF_VIEWER.numPages;
  renderPdfPageToCanvas(n, 'pdf-canvas', 'pdf-stage');
}

function pdfZoomBy(delta) {
  PDF_VIEWER.zoom = Math.max(0.85, Math.min(4.0, Number((PDF_VIEWER.zoom + delta).toFixed(2))));
  renderPdfPageToCanvas(PDF_VIEWER.page, 'pdf-canvas', 'pdf-stage');
}

function pdfZoomReset() {
  PDF_VIEWER.zoom = 1.0;
  renderPdfPageToCanvas(PDF_VIEWER.page, 'pdf-canvas', 'pdf-stage');
}

function pdfToggleNight() {
  if (typeof pdfCycleReadMode === 'function') { pdfCycleReadMode(); return; }
  PDF_VIEWER.night = !PDF_VIEWER.night;
  var st = $('pdf-stage');
  if (st) st.classList.toggle('night', PDF_VIEWER.night);
}

/* --- 3. تصدير PDF (الأصلي أو PDF عربي منسّق) --- */
function downloadBlobFile(blob, filename) {
  if (!blob) { toast('الملف غير متاح'); return; }
  var a = document.createElement('a');
  var url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename || 'document.pdf';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

async function exportOriginalLecturePdf(lec) {
  if (!lec || !lec.pdfId) { toast('لا يوجد ملف PDF أصلي مرفق بهذه المحاضرة'); return; }
  var rec = await IDB.get(lec.pdfId, 'pdfs');
  if (!rec || !rec.blob) { toast('الملف الأصلي غير محفوظ على هذا الجهاز'); return; }
  var fname = (lec.title || 'lecture').replace(/[\\/:*?"<>|]/g, '_') + '.pdf';
  downloadBlobFile(rec.blob, fname);
  toast('تم تصدير ملف PDF الأصلي ✓');
}

/* تصدير أي محتوى عربي (محاضرة، ملخص، محادثة) إلى PDF حقيقي سليم 100% */
async function exportArabicDocumentToPdf(opts) {
  var title = opts.title || 'وثيقة جامعتي';
  var subtitle = opts.subtitle || '';
  var sections = opts.sections || [];
  var filename = (opts.filename || title).replace(/[\\/:*?"<>|]/g, '_') + '.pdf';

  var htmlContent =
    '<div style="direction:rtl;font-family:\'IBM Plex Sans Arabic\',Tahoma,sans-serif;color:#111;background:#fff;padding:22px;line-height:1.9;width:740px">' +
      '<div style="border-bottom:2px solid #c6613f;padding-bottom:10px;margin-bottom:16px">' +
        '<div style="font-size:22px;font-weight:700;color:#1f1e1d">' + esc(title) + '</div>' +
        (subtitle ? '<div style="font-size:13px;color:#555;margin-top:4px">' + esc(subtitle) + '</div>' : '') +
      '</div>' +
      sections.map(function (sec) {
        return '<div style="margin-bottom:16px">' +
          (sec.heading ? '<div style="font-size:15px;font-weight:700;color:#c6613f;margin-bottom:6px;border-right:3px solid #c6613f;padding-right:8px">' + esc(sec.heading) + '</div>' : '') +
          (sec.paras || []).map(function (p) {
            return '<p style="margin:0 0 8px;padding:' + (p.hl ? '4px 8px;background:#fef3c7;border-radius:6px' : '0') + ';font-size:14px;white-space:pre-wrap">' + esc(p.text) + '</p>';
          }).join('') +
        '</div>';
      }).join('') +
      '<div style="margin-top:20px;border-top:1px solid #ddd;padding-top:8px;font-size:11px;color:#777;text-align:center">تم التصدير من تطبيق جامعتي OS · ' + esc(fmtDate(Date.now())) + '</div>' +
    '</div>';

  ldShow('جارٍ تجهيز وتصدير PDF');
  try {
    ldSet(20, 'تحميل محرك تصدير PDF…');
    var h2c = await loadHtml2Canvas();
    var JsPDF = await loadJsPdf();

    ldSet(45, 'تصيير النص العربي بدقة عالية…');
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-99999px;top:0;width:740px;background:#fff;z-index:-1';
    host.innerHTML = htmlContent;
    document.body.appendChild(host);

    var canvas = await h2c(host.firstChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
    host.remove();

    ldSet(80, 'بناء صفحات ملف PDF…');
    var pdf = new JsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    var pageW = pdf.internal.pageSize.getWidth();
    var pageH = pdf.internal.pageSize.getHeight();
    var margin = 8;
    var printW = pageW - margin * 2;
    var printH = pageH - margin * 2;

    var pxPerMm = canvas.width / printW;
    var sliceHeightPx = Math.floor(printH * pxPerMm);
    var offsetY = 0;
    var pageIdx = 0;

    while (offsetY < canvas.height) {
      var curH = Math.min(sliceHeightPx, canvas.height - offsetY);
      var pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = curH;
      var pCtx = pageCanvas.getContext('2d');
      pCtx.fillStyle = '#ffffff';
      pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      pCtx.drawImage(canvas, 0, offsetY, canvas.width, curH, 0, 0, canvas.width, curH);

      if (pageIdx > 0) pdf.addPage();
      var imgData = pageCanvas.toDataURL('image/jpeg', 0.92);
      pdf.addImage(imgData, 'JPEG', margin, margin, printW, curH / pxPerMm);
      pageCanvas.width = 0;

      offsetY += curH;
      pageIdx++;
    }
    canvas.width = 0;

    ldSet(100, 'اكتمل التصدير');
    pdf.save(filename);
    ldHide();
    toast('تم تصدير ملف PDF بنجاح ✓');
  } catch (e) {
    ldHide();
    /* بديل فوري بدون إنترنت: الطباعة كـ PDF عبر النظام */
    var ps = $('print-sheet');
    if (ps) {
      ps.innerHTML = htmlContent;
      toast('تعذّر التحميل المباشر — فُتحت نافذة حفظ كـ PDF في النظام', 4000);
      setTimeout(function () { window.print(); }, 250);
    } else {
      toast('❌ تعذّر تصدير PDF: ' + e.message);
    }
  }
}
