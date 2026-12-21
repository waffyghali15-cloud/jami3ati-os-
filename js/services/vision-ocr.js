/* استخراج النص والمعادلات بدقة عبر الرؤية (Vision AI) + ربط PDF المفقود */
var VisionOcr = (function () {
  var _busy = false;
  function pickProviders() {
    var out = [];
    if (typeof LLM_PROVIDERS === 'undefined') return out;
    if (LLM_PROVIDERS.gemini && LLM_PROVIDERS.gemini.key())
      out.push({ p: 'gemini', m: localStorage.getItem('JMT_M_gemini') || 'gemini-2.5-flash' });
    if (LLM_PROVIDERS.groq && LLM_PROVIDERS.groq.key())
      out.push({ p: 'groq', m: 'meta-llama/llama-4-scout-17b-16e-instruct' });
    if (LLM_PROVIDERS.openrouter && LLM_PROVIDERS.openrouter.key())
      out.push({ p: 'openrouter', m: 'google/gemini-2.0-flash-exp:free' });
    return out;
  }
  async function callVision(dataUrl) {
    var cands = pickProviders();
    if (!cands.length) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    var prompt = 'انسخ كل ما في هذه الصفحة بدقة 100% دون اختصار.\n' +
      '- حافظ على ترتيب النص العربي السليم والفقرات والأرقام.\n' +
      '- اكتب المعادلات والكسور والأسس بصيغة رياضية واضحة على سطر مستقل.\n' +
      '- أخرج النص المنسوخ فقط بلا مقدمات.';
    var msgs = [{ role: 'user', content: [
      { type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }
    ] }];
    var lastErr = null;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i], prov = LLM_PROVIDERS[c.p];
      try {
        var r = await fetch(prov.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + prov.key() },
          body: JSON.stringify({ model: c.m, messages: msgs, temperature: 0.1, max_tokens: 2200 })
        });
        var j = {}; try { j = await r.json(); } catch (e) {}
        if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
        var tx = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
        if (!tx) throw new Error('استجابة فارغة');
        if (typeof _llmTrackUsage === 'function') _llmTrackUsage(c.p + '|' + c.m, j.usage);
        return String(tx).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('فشل الاتصال بمزود الرؤية');
  }
  async function pageToJpeg(pdfId, pageNum) {
    if (!PDF_VIEWER.doc || PDF_VIEWER.pdfId !== pdfId) await loadPdfIntoViewer(pdfId);
    var pg = await PDF_VIEWER.doc.getPage(Math.max(1, Math.min(PDF_VIEWER.numPages, pageNum)));
    var vp1 = pg.getViewport({ scale: 1 });
    var sc = Math.min(2.0, Math.max(1.2, 1400 / Math.max(300, vp1.width)));
    var vp = pg.getViewport({ scale: sc });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    return cv.toDataURL('image/jpeg', 0.85);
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
      toast('تم استخراج الصفحة بدقة ✓', 3500);
      if (typeof openLecExtract === 'function') openLecExtract(id, n);
    } catch (e) { ldHide(); toast('فشل الاستخراج: ' + (e && e.message ? e.message : e), 4500); }
    finally { _busy = false; }
  }
  function reattachPdf(id) {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.pdf,application/pdf';
    inp.onchange = async function () {
      var f = inp.files && inp.files[0]; if (!f) return;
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
        viewLecture(id, CUR.n || 1, 'pdf');
      } catch (e) { ldHide(); toast('تعذّر ربط الملف: ' + e.message, 4000); }
    };
    inp.click();
  }
  async function ensureText(l, mode, onProg) {
    if (!l || !l.pdfId) return 0;
    var P = lecPages(l);
    var cur = (typeof CUR !== 'undefined' && CUR.n) ? CUR.n : 1;
    var totalLen = P.reduce(function (a, x) { return a + String((x && x.text) || '').trim().length; }, 0);
    if (mode === 'all' && totalLen >= 120) return totalLen;
    if (mode !== 'all') {
      var cp = P[cur - 1];
      if (cp && String(cp.text || '').trim().length >= 30) return totalLen;
    }
    if (!PDF_VIEWER.doc || PDF_VIEWER.pdfId !== l.pdfId) await loadPdfIntoViewer(l.pdfId);
    var N = PDF_VIEWER.numPages || P.length || 1;
    while (P.length < N) P.push({ n: P.length + 1, text: '', src: 'pdf' });
    var targets = [];
    if (mode === 'all') {
      for (var i = 1; i <= Math.min(N, 15); i++) {
        if (String((P[i - 1] && P[i - 1].text) || '').trim().length < 30) targets.push(i);
      }
    } else {
      targets.push(Math.max(1, Math.min(N, cur)));
    }
    if (!targets.length) return totalLen;
    var lastErr = null;
    for (var k = 0; k < targets.length; k++) {
      var pg = targets[k];
      if (onProg) onProg(Math.round(((k + 0.3) / targets.length) * 100), 'قراءة الصفحة ' + pg + ' من ' + N + ' بالرؤية...');
      try {
        var jpg = await pageToJpeg(l.pdfId, pg);
        var txt = await callVision(jpg);
        P[pg - 1] = Object.assign(P[pg - 1] || { n: pg }, { n: pg, text: txt, src: 'vision', ok: true });
        totalLen += txt.length;
        l.pages = P;
        if (k % 2 === 1 || k === targets.length - 1) await persistData();
      } catch (e) {
        lastErr = e;
        if (totalLen >= 120) break;
      }
    }
    if (totalLen < 40 && lastErr) throw lastErr;
    return totalLen;
  }
  return { extractPage: extractPage, reattachPdf: reattachPdf, ensureText: ensureText };
})();

