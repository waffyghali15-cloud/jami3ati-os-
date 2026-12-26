/* استخراج النص والمعادلات بالرؤية (سريع بالتوازي 3 صفحات مع مهلة زمنية) */
var VisionOcr = (function () {
  var _busy = false;
  var _groqVis = null;
  var _groqVisKey = '';
  async function detectGroqVision(key) {
    if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) return [];
    if (_groqVis !== null && _groqVisKey === key) return _groqVis;
    _groqVisKey = key;
    _groqVis = [];
    try {
      var r = await fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } });
      var j = await r.json();
      _groqVis = (j.data || []).map(function (x) { return x.id || ''; }).filter(function (id) {
        return /qwen3\.8|vision|maverick|scout|llama-4|pixtral|llava/i.test(id);
      });
    } catch (e) {}
    return _groqVis;
  }
  function pickProviders() {
    var out = [];
    if (typeof LLM_PROVIDERS === 'undefined') return out;
    if (LLM_PROVIDERS.gemini && LLM_PROVIDERS.gemini.key()) {
      var gm = localStorage.getItem('JMT_M_gemini') || 'gemini-3.5-flash-lite';
      out.push({ p: 'gemini', m: gm });
    }
    if (LLM_PROVIDERS.groq && LLM_PROVIDERS.groq.key())
      out.push({ p: 'groq', m: '__AUTO__' });
    if (LLM_PROVIDERS.openrouter && LLM_PROVIDERS.openrouter.key())
      out.push({ p: 'openrouter', m: localStorage.getItem('JMT_M_openrouter') || 'qwen/qwen3.8-27b' });
    return out;
  }
  async function callVision(dataUrl, customPrompt) {
    if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
      throw (typeof createOfflineError === 'function' ? createOfflineError() : new Error('لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.'));
    }
    var cands = pickProviders();
    if (!cands.length) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    var prompt = customPrompt || 'انسخ نص ومعادلات هذه الصفحة بدقة كما هي (عربي سليم مع حفظ التشكيل والأبيات الشعرية ومعادلات LaTeX مرتبة على أسطر مستقلة) بلا مقدمات أو شرح.';
    var msgs = [{ role: 'user', content: [
      { type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }
    ] }];
    var lastErr = null;
    var resolved = [];
    for (var k = 0; k < cands.length; k++) {
      if (cands[k].p === 'groq' && cands[k].m === '__AUTO__') {
        var gvs = await detectGroqVision(LLM_PROVIDERS.groq.key());
        gvs.slice(0, 2).forEach(function (gm) { resolved.push({ p: 'groq', m: gm }); });
      } else resolved.push(cands[k]);
    }
    if (!resolved.length) throw new Error('حساب Groq لا يدعم قراءة الصور — أضف مفتاح Gemini المجاني من أدوات ← الذكاء');
    for (var i = 0; i < resolved.length; i++) {
      var c = resolved[i], prov = LLM_PROVIDERS[c.p];
      var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var tm = ctl ? setTimeout(function () { ctl.abort(); }, 25000) : null;
      try {
        var r = await fetch(prov.url, {
          method: 'POST', signal: ctl ? ctl.signal : undefined,
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + prov.key() },
          body: JSON.stringify({ model: c.m, messages: msgs, temperature: 0.1, max_tokens: 1500 })
        });
        if (tm) clearTimeout(tm);
        var j = {}; try { j = await r.json(); } catch (e) {}
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        var tx = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (!tx) throw new Error('استجابة فارغة');
        if (typeof _llmTrackUsage === 'function') _llmTrackUsage(c.p + '|' + c.m, j.usage);
        return String(tx).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      } catch (e) { if (tm) clearTimeout(tm); lastErr = e; }
    }
    throw lastErr || new Error('فشل الاتصال بمزود الرؤية');
  }
  async function openIsolatedDoc(pdfId) {
    if (PDF_VIEWER.doc && PDF_VIEWER.pdfId === pdfId) return { doc: PDF_VIEWER.doc, own: false };
    var pdfjs = await loadPdfJs();
    var rec = await IDB.get(pdfId, 'pdfs');
    if (!rec || !rec.blob) throw new Error('ملف PDF الأصلي غير محفوظ على هذا الجهاز');
    var buf = await rec.blob.arrayBuffer();
    var doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
    return { doc: doc, own: true };
  }
  async function pageToJpeg(pdfId, pageNum, docRef) {
    var owned = !docRef;
    var opened = docRef ? { doc: docRef, own: false } : await openIsolatedDoc(pdfId);
    try {
      var pg = await opened.doc.getPage(Math.max(1, Math.min(opened.doc.numPages, pageNum)));
      var vp1 = pg.getViewport({ scale: 1 });
      var sc = Math.min(1.5, Math.max(1.0, 1050 / Math.max(300, vp1.width)));
      var vp = pg.getViewport({ scale: sc });
      var cv = document.createElement('canvas');
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: ctx, viewport: vp }).promise;
      var out = cv.toDataURL('image/jpeg', 0.72);
      cv.width = 0; cv.height = 0;
      return out;
    } finally {
      if (owned && opened.own && opened.doc) { try { opened.doc.destroy(); } catch (e) {} }
    }
  }
  async function extractPage(id, n) {
    if (_busy) return toast('الاستخراج قيد التنفيذ...');
    var l = getData().lectures.find(function (x) { return x.id === id; });
    if (!l) return;
    if (!l.pdfId) { toast('اربط ملف PDF الأصلي أولاً'); return reattachPdf(id); }
    _busy = true; ldShow('قراءة الصفحة بدقة (عربي + معادلات)');
    try {
      ldSet(30, 'تصوير الصفحة ' + n + '...');
      var jpg = await pageToJpeg(l.pdfId, n);
      ldSet(65, 'استخراج النص والمعادلات بالرؤية...');
      var txt = await callVision(jpg), P = lecPages(l);
      while (P.length < n) P.push({ n: P.length + 1, text: '', src: 'pdf' });
      P[n - 1] = Object.assign(P[n - 1] || { n: n }, { n: n, text: txt, src: 'vision', ok: true });
      l.pages = P; await persistData(); ldHide();
      toast('تم استخراج الصفحة بدقة ✓', 3000);
      if (typeof openLecExtract === 'function') openLecExtract(id, n);
    } catch (e) { ldHide(); toast('فشل الاستخراج: ' + (e && e.message ? e.message : e), 4500); }
    finally { _busy = false; }
  }
  function reattachPdf(id) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.pdf,application/pdf'; inp.style.display = 'none'; document.body.appendChild(inp);
    inp.onchange = async function () {
      var f = inp.files && inp.files[0]; if (inp.parentNode) inp.parentNode.removeChild(inp); if (!f) return;
      var l = getData().lectures.find(function (x) { return x.id === id; }); if (!l) return;
      ldShow('ربط ملف PDF الأصلي');
      try {
        var buf = await f.arrayBuffer(), pdfId = 'pdf_' + uid();
        await IDB.set(pdfId, { blob: new Blob([buf], { type: 'application/pdf' }), name: f.name, size: f.size }, 'pdfs');
        l.pdfId = pdfId; l.fname = f.name; await loadPdfIntoViewer(pdfId);
        var P = lecPages(l);
        for (var i = P.length + 1; i <= PDF_VIEWER.numPages; i++) P.push({ n: i, text: '', src: 'pdf' });
        l.pages = P; await persistData(); ldHide();
        toast('تم ربط ملف PDF الأصلي ✓ (' + PDF_VIEWER.numPages + ' صفحة)', 3000);
        viewLecture(id, (typeof CUR !== 'undefined' && CUR.n) ? CUR.n : 1);
      } catch (e) { ldHide(); toast('تعذّر ربط الملف: ' + e.message, 4000); }
    };
    inp.click();
  }
  async function ensureText(l, mode, onProg) {
    if (!l || !l.pdfId) return 0;
    if (_busy) throw new Error('استخراج نص آخر قيد التنفيذ حالياً');
    var P = lecPages(l), cur = (typeof CUR !== 'undefined' && CUR.n) ? CUR.n : 1;
    var cleanLen = function (p) { return String((p && p.text) || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim().length; };
    var totalLen = P.reduce(function (a, x) { return a + cleanLen(x); }, 0);
    if (mode === 'all' && totalLen >= 250 && P.filter(function (p) { return cleanLen(p) < 40 && p.src !== 'vision'; }).length <= Math.floor(P.length * 0.25)) return totalLen;
    if (mode !== 'all' && (cleanLen(P[cur - 1]) >= 40 || (P[cur - 1] && P[cur - 1].src === 'vision'))) return totalLen;
    if (!pickProviders().length) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    _busy = true;
    var opened = null;
    try {
      opened = await openIsolatedDoc(l.pdfId);
      var N = opened.doc.numPages || P.length || 1;
      while (P.length < N) P.push({ n: P.length + 1, text: '', src: 'pdf' });
      var targets = [];
      if (mode === 'all') {
        for (var i = 1; i <= Math.min(N, 12); i++) if (cleanLen(P[i - 1]) < 40 && P[i - 1].src !== 'vision') targets.push(i);
        if (N > 12 && onProg) toast('سيتم استخراج أول 12 صفحة تلقائياً (يمكنك استخراج البقية صفحة بصفحة)', 3500);
      } else targets.push(Math.max(1, Math.min(N, cur)));
      if (!targets.length) return totalLen;
      var done = 0, lastErr = null, BATCH = 3;
      for (var b = 0; b < targets.length; b += BATCH) {
        var chunk = targets.slice(b, b + BATCH), imgs = [];
        for (var j = 0; j < chunk.length; j++) {
          try { imgs.push({ pg: chunk[j], jpg: await pageToJpeg(l.pdfId, chunk[j], opened.doc) }); } catch (e) { lastErr = e; }
        }
        if (onProg) onProg(Math.round(((done + 0.4) / targets.length) * 100), 'قراءة الصفحات ' + chunk[0] + '–' + chunk[chunk.length - 1] + ' من ' + N + ' بالتوازي...');
        await Promise.all(imgs.map(async function (it) {
          try {
            var txt = await callVision(it.jpg);
            P[it.pg - 1] = Object.assign(P[it.pg - 1] || { n: it.pg }, { n: it.pg, text: txt, src: 'vision', ok: true });
            totalLen += txt.length;
          } catch (e) { lastErr = e; }
          done++;
          if (onProg) onProg(Math.round((done / targets.length) * 100), 'اكتملت ' + done + ' من ' + targets.length + ' صفحة...');
        }));
        l.pages = P; await persistData();
      }
      if (totalLen < 40 && lastErr) throw lastErr;
      return totalLen;
    } finally {
      _busy = false;
      if (opened && opened.own && opened.doc) { try { opened.doc.destroy(); } catch (e) {} }
    }
  }
  /* استخراج فوري وشامل لكل صفحات PDF إلى نص (PDF.js محلي -> Vision OCR -> Tesseract أوفلاين) */
  async function ensureFullText(l, onProg, opts) {
    opts = opts || {};
    if (!l || !l.pdfId) {
      return lecPages(l).reduce(function (a, x) { return a + String((x && x.text) || '').trim().length; }, 0);
    }
    if (_busy) throw new Error('استخراج نص آخر قيد التنفيذ حالياً — انتظر ثواني');
    var P = lecPages(l);
    var cleanLen = function (p) {
      return String((p && p.text) || '')
        .replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '')
        .trim().length;
    };
    var hasMissing = function (arr, totalPages) {
      for (var k = 0; k < totalPages; k++) if (cleanLen(arr[k]) < 25) return true;
      return false;
    };
    if (!opts.force && P.length && !hasMissing(P, P.length)) {
      return P.reduce(function (a, x) { return a + cleanLen(x); }, 0);
    }

    _busy = true;
    var opened = null;
    var totalLen = 0;
    try {
      if (onProg) onProg(5, 'فتح ملف PDF لاستخراج النص الفوري…');
      opened = await openIsolatedDoc(l.pdfId);
      var N = opened.doc.numPages || P.length || 1;
      while (P.length < N) P.push({ n: P.length + 1, text: '', src: 'pdf' });

      /* المرحلة 1: استخراج طبقة النص الأصلية بسرعة فائقة وأوفلاين (PDF.js) */
      var needOcr = [];
      for (var i = 1; i <= N; i++) {
        if (opts.shouldCancel && opts.shouldCancel()) break;
        if (opts.force || cleanLen(P[i - 1]) < 25) {
          var extracted = '';
          try {
            var pg = await opened.doc.getPage(i);
            var tc = await pg.getTextContent();
            var raw = (typeof extractVisualPageText === 'function')
              ? cleanExtractedText(extractVisualPageText(tc.items))
              : tc.items.map(function (it) { return it.str || ''; }).join(' ').trim();
            if (raw && (typeof isGarbledText !== 'function' || !isGarbledText(raw))) extracted = raw;
          } catch (e) {}
          if (extracted && cleanLen({ text: extracted }) >= 25) {
            P[i - 1] = Object.assign(P[i - 1] || { n: i }, { n: i, text: extracted, src: 'pdf' });
          } else {
            needOcr.push(i);
          }
        }
        if (onProg && (i === 1 || i % 5 === 0 || i === N)) {
          onProg(Math.round(8 + (i / N) * 32), 'فحص واستخراج النص الأصلي (' + i + ' / ' + N + ')…');
        }
      }
      l.pages = P;
      if (typeof persistData === 'function') await persistData();

      /* المرحلة 2: إذا بقيت صفحات مصوّرة أو مشوّهة، استعمل Vision OCR إن توفّر مفتاح */
      var stillNeedLocal = [];
      if (needOcr.length && pickProviders().length && !(opts.shouldCancel && opts.shouldCancel())) {
        var doneV = 0, BATCH = 3;
        for (var b = 0; b < needOcr.length; b += BATCH) {
          if (opts.shouldCancel && opts.shouldCancel()) break;
          var chunk = needOcr.slice(b, b + BATCH), imgs = [];
          for (var j = 0; j < chunk.length; j++) {
            try { imgs.push({ pg: chunk[j], jpg: await pageToJpeg(l.pdfId, chunk[j], opened.doc) }); }
            catch (e) { stillNeedLocal.push(chunk[j]); }
          }
          if (onProg) onProg(Math.round(40 + (doneV / needOcr.length) * 48), 'قراءة الصفحات المصوّرة بالذكاء (' + chunk[0] + '–' + chunk[chunk.length - 1] + ' / ' + N + ')…');
          await Promise.all(imgs.map(async function (it) {
            try {
              var txt = await callVision(it.jpg);
              if (txt && txt.trim().length >= 5) {
                P[it.pg - 1] = Object.assign(P[it.pg - 1] || { n: it.pg }, { n: it.pg, text: txt, src: 'vision', ok: true });
              } else {
                stillNeedLocal.push(it.pg);
              }
            } catch (e) {
              stillNeedLocal.push(it.pg);
            }
            doneV++;
            if (onProg) onProg(Math.round(40 + (doneV / needOcr.length) * 48), 'تمت قراءة ' + doneV + ' من ' + needOcr.length + ' صفحة مصوّرة…');
          }));
          l.pages = P;
          if (typeof persistData === 'function') await persistData();
        }
      } else if (needOcr.length) {
        stillNeedLocal = needOcr.slice();
      }

      /* المرحلة 3: بديل Tesseract المحلي (أوفلاين وبدون مفاتيح API) للصفحات المتبقية */
      if (stillNeedLocal.length && typeof loadTesseract === 'function' && typeof renderPageForOcr === 'function' && !(opts.shouldCancel && opts.shouldCancel())) {
        var worker = null;
        try {
          if (onProg) onProg(88, 'تشغيل OCR المحلي العربي (' + stillNeedLocal.length + ' صفحة)…');
          var T = await loadTesseract();
          worker = await T.createWorker('ara+eng');
          for (var t = 0; t < stillNeedLocal.length; t++) {
            if (opts.shouldCancel && opts.shouldCancel()) break;
            var pn = stillNeedLocal[t];
            if (onProg) onProg(Math.round(88 + ((t + 1) / stillNeedLocal.length) * 10), 'استخراج OCR محلي للصفحة ' + pn + ' (' + (t + 1) + '/' + stillNeedLocal.length + ')…');
            try {
              var pObj = await opened.doc.getPage(pn);
              var cnv = await renderPageForOcr(pObj);
              var res = await worker.recognize(cnv);
              cnv.width = 0; cnv.height = 0;
              var ot = (typeof cleanExtractedText === 'function') ? cleanExtractedText((res && res.data && res.data.text) || '') : String((res && res.data && res.data.text) || '').trim();
              if (ot) P[pn - 1] = Object.assign(P[pn - 1] || { n: pn }, { n: pn, text: ot, src: 'ocr' });
            } catch (e) {}
          }
          l.pages = P;
          if (typeof persistData === 'function') await persistData();
        } catch (e) {}
        finally {
          if (worker) { try { await worker.terminate(); } catch (e) {} }
        }
      }

      totalLen = P.reduce(function (a, x) { return a + cleanLen(x); }, 0);
      if (onProg) onProg(100, 'اكتمل استخراج النص (' + N + ' صفحة)');
      return totalLen;
    } finally {
      _busy = false;
      if (opened && opened.own && opened.doc) { try { opened.doc.destroy(); } catch (e) {} }
    }
  }
  async function extractDataUrl(dataUrl, customPrompt) { return callVision(dataUrl, customPrompt); }
  function hasProvider() { return pickProviders().length > 0; }
  return { extractPage: extractPage, reattachPdf: reattachPdf, ensureText: ensureText, ensureFullText: ensureFullText, extractDataUrl: extractDataUrl, pageToJpeg: pageToJpeg, hasProvider: hasProvider };
})();
