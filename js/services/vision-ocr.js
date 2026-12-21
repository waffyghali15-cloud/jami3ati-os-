/* استخراج النص والمعادلات بالرؤية (سريع بالتوازي 3 صفحات مع مهلة زمنية) */
var VisionOcr = (function () {
  var _busy = false;
  var _groqVis = null;
  async function detectGroqVision(key) {
    if (_groqVis !== null) return _groqVis;
    _groqVis = [];
    try {
      var r = await fetch('https://api.groq.com/openai/v1/models', { headers: { 'Authorization': 'Bearer ' + key } });
      var j = await r.json();
      _groqVis = (j.data || []).map(function (x) { return x.id || ''; }).filter(function (id) {
        return /vision|maverick|scout|llama-4|pixtral|llava/i.test(id);
      });
    } catch (e) {}
    return _groqVis;
  }
  function pickProviders() {
    var out = [];
    if (typeof LLM_PROVIDERS === 'undefined') return out;
    if (LLM_PROVIDERS.gemini && LLM_PROVIDERS.gemini.key()) {
      var gm = localStorage.getItem('JMT_M_gemini') || 'gemini-2.5-flash';
      out.push({ p: 'gemini', m: gm });
      if (gm !== 'gemini-2.0-flash') out.push({ p: 'gemini', m: 'gemini-2.0-flash' });
    }
    if (LLM_PROVIDERS.openrouter && LLM_PROVIDERS.openrouter.key())
      out.push({ p: 'openrouter', m: 'google/gemini-2.0-flash-exp:free' });
    if (LLM_PROVIDERS.groq && LLM_PROVIDERS.groq.key())
      out.push({ p: 'groq', m: '__AUTO__' });
    return out;
  }
  async function callVision(dataUrl) {
    var cands = pickProviders();
    if (!cands.length) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    var prompt = 'انسخ نص ومعادلات هذه الصفحة بدقة كما هي (عربي سليم ومعادلات مرتبة على أسطر مستقلة) بلا مقدمات أو شرح.';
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
  async function pageToJpeg(pdfId, pageNum) {
    if (!PDF_VIEWER.doc || PDF_VIEWER.pdfId !== pdfId) await loadPdfIntoViewer(pdfId);
    var pg = await PDF_VIEWER.doc.getPage(Math.max(1, Math.min(PDF_VIEWER.numPages, pageNum)));
    var vp1 = pg.getViewport({ scale: 1 });
    var sc = Math.min(1.5, Math.max(1.0, 1050 / Math.max(300, vp1.width)));
    var vp = pg.getViewport({ scale: sc });
    var cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    return cv.toDataURL('image/jpeg', 0.72);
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
        viewLecture(id, CUR.n || 1);
      } catch (e) { ldHide(); toast('تعذّر ربط الملف: ' + e.message, 4000); }
    };
    inp.click();
  }
  async function ensureText(l, mode, onProg) {
    if (!l || !l.pdfId) return 0;
    var P = lecPages(l), cur = (typeof CUR !== 'undefined' && CUR.n) ? CUR.n : 1;
    var cleanLen = function (p) { return String((p && p.text) || '').replace(/الممسوحة ضوئي[ااً]\s*بـ?\s*CamScanner/gi, '').trim().length; };
    var totalLen = P.reduce(function (a, x) { return a + cleanLen(x); }, 0);
    if (mode === 'all' && totalLen >= 250) return totalLen;
    if (mode !== 'all' && cleanLen(P[cur - 1]) >= 40) return totalLen;
    if (!PDF_VIEWER.doc || PDF_VIEWER.pdfId !== l.pdfId) await loadPdfIntoViewer(l.pdfId);
    var N = PDF_VIEWER.numPages || P.length || 1;
    while (P.length < N) P.push({ n: P.length + 1, text: '', src: 'pdf' });
    var targets = [];
    if (mode === 'all') {
      for (var i = 1; i <= Math.min(N, 12); i++) if (cleanLen(P[i - 1]) < 40) targets.push(i);
    } else targets.push(Math.max(1, Math.min(N, cur)));
    if (!targets.length) return totalLen;
    if (!pickProviders().length) throw new Error('أضف مفتاح Gemini أو Groq في الإعدادات');
    var done = 0, lastErr = null, BATCH = 3;
    for (var b = 0; b < targets.length; b += BATCH) {
      var chunk = targets.slice(b, b + BATCH), imgs = [];
      for (var j = 0; j < chunk.length; j++) {
        try { imgs.push({ pg: chunk[j], jpg: await pageToJpeg(l.pdfId, chunk[j]) }); } catch (e) { lastErr = e; }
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
  }
  async function extractDataUrl(dataUrl) { return callVision(dataUrl); }
  return { extractPage: extractPage, reattachPdf: reattachPdf, ensureText: ensureText, extractDataUrl: extractDataUrl };
})();
