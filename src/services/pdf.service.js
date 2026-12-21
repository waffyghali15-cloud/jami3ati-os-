function loadScriptOnce(src, checkFn) {
  if (checkFn()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => (checkFn() ? resolve() : reject(new Error('تعذّر تحميل المكتبة')));
    s.onerror = () => reject(new Error('تحقق من الاتصال بالإنترنت'));
    document.head.appendChild(s);
  });
}

export async function loadPdfJs() {
  await loadScriptOnce(
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
    () => Boolean(window.pdfjsLib)
  );
  window.pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  return window.pdfjsLib;
}

export async function loadTesseract() {
  await loadScriptOnce(
    'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',
    () => Boolean(window.Tesseract)
  );
  return window.Tesseract;
}

export function enhanceCanvasForOcr(canvas) {
  try {
    const ctx = canvas.getContext('2d');
    const im = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = g > 165 ? 255 : g < 105 ? 0 : Math.min(255, Math.max(0, (g - 128) * 1.8 + 128));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(im, 0, 0);
  } catch { /* ignore cross-origin */ }
}

export function itemsToText(items) {
  let out = '';
  let ly = null;
  items.forEach((it) => {
    const s = it.str;
    if (!s && !it.hasEOL) return;
    const y = it.transform[5];
    if (ly !== null && Math.abs(y - ly) > (it.height || 8) * 0.6) out += '\n';
    else if (out && !/[\s]$/.test(out) && !/^\s/.test(s)) out += ' ';
    out += s;
    ly = y;
    if (it.hasEOL) out += '\n';
  });
  return out.normalize('NFKC').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

export function reflowText(t) {
  const out = [];
  t.split('\n').forEach((l) => {
    const line = l.trim();
    if (!line) return;
    const prev = out[out.length - 1];
    if (prev && prev.length > 40 && !/[.؟!:؛)\]]$/.test(prev) && !/^([-•*●▪◦]|\d+[.)\-]|[أ-ي][.)])\s*/.test(line)) {
      out[out.length - 1] = `${prev} ${line}`;
    } else {
      out.push(line);
    }
  });
  return out.join('\n');
}

export async function extractPdfPages(file, onProgress) {
  if (onProgress) onProgress(2, 'تحميل قارئ PDF…');
  const pdfjs = await loadPdfJs();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  const total = pdf.numPages;
  const pages = [];
  let worker = null;

  for (let i = 1; i <= total; i++) {
    if (onProgress) onProgress(4 + (i / total) * 92, `قراءة الصفحة ${i} من ${total}`);
    const pg = await pdf.getPage(i);
    const tc = await pg.getTextContent();
    let text = reflowText(itemsToText(tc.items));
    let src = 'pdf';

    if (text.length < 25) {
      if (!worker) {
        if (onProgress) onProgress(null, 'تحضير قارئ الصور (OCR)…');
        const T = await loadTesseract();
        worker = await T.createWorker('ara+eng');
      }
      if (onProgress) onProgress(null, `صفحة ${i} ممسوحة — قراءة بالـ OCR…`);
      const vp = pg.getViewport({ scale: 2.6 });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      await pg.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      enhanceCanvasForOcr(canvas);
      text = ((await worker.recognize(canvas)).data.text || '').trim();
      canvas.width = 0;
      src = 'ocr';
    }
    pages.push({ n: i, text, src, ok: 0 });
  }
  if (worker) await worker.terminate();
  return pages;
}

export async function ocrImageSource(imgSrc, onProgress) {
  if (onProgress) onProgress(25, 'تحضير الصورة…');
  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = imgSrc;
  });
  const canvas = document.createElement('canvas');
  const sc = Math.min(2, Math.max(1, 1800 / img.width));
  canvas.width = img.width * sc;
  canvas.height = img.height * sc;
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  enhanceCanvasForOcr(canvas);

  if (onProgress) onProgress(55, 'تشغيل OCR (عربي + إنجليزي)…');
  const T = await loadTesseract();
  const res = await T.recognize(canvas, 'ara+eng');
  return (res.data.text || '').trim();
}
