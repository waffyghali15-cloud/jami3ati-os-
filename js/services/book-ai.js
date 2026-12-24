(function (global) {
  'use strict';
  var API_BASE = 'https://generativelanguage.googleapis.com';
  var UPLOAD_URL = API_BASE + '/upload/v1beta/files';
  var DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  var FALLBACK_MODEL = 'gemini-3.8-flash';
  var MAX_PDF_BYTES = 50 * 1024 * 1024;
  var TTL_RENEW_MS = 44 * 3600 * 1000;

  var DOMAINS = {
    stem_math: { label: 'الرياضيات والفيزياء والهندسة', action: 'برهان / خطوات الحل', rubric: ['القانون والوحدات', 'خطوات الحل والبرهان', 'النتيجة والتحقق'] },
    chemistry: { label: 'الكيمياء', action: 'موازنة / آلية التفاعل', rubric: ['الصيغة والموازنة', 'شروط وآلية التفاعل', 'الحسابات والوحدات'] },
    life_sci: { label: 'الطب والأحياء والجيولوجيا', action: 'الآلية / المصطلح', rubric: ['المصطلح العلمي', 'الآلية السببية', 'الدقة والاستنتاج'] },
    law_social: { label: 'الحقوق والاقتصاد والعلوم الإنسانية', action: 'الأركان / التطبيق', rubric: ['النص والقاعدة', 'الأركان والشروط', 'التكييف والتطبيق'] },
    arabic_lit: { label: 'الآداب والشعر واللغة العربية', action: 'إعراب / بلاغة', rubric: ['الصورة أو القاعدة', 'الشاهد النصي', 'التعليل والدلالة'] },
    cs_tech: { label: 'علوم الحاسوب والبرمجة', action: 'تحليل / تعقيد', rubric: ['المنطق والخوارزمية', 'التعقيد والأداء', 'الدقة البرمجية'] }
  };

  var STRICT_ACADEMIC_RULES =
    'قواعد صارمة:\n' +
    '1. أسلوب أكاديمي عربي مباشر ومحايد بلا مقدمات ترحيبية أو تمثيل.\n' +
    '2. الالتزام الحرفي بمحتوى الكتاب المرفق فقط مع توثيق كل فكرة بـ [ص X].\n' +
    '3. حظر تام لأسئلة الغلاف والوزارة ودار النشر وسنة الطباعة وISBN.\n' +
    '4. حفظ التشكيل في الشعر، وكتابة المعادلات بـ LaTeX والتفاعلات بـ $\\ce{...}$.';

  function getGeminiKey() { try { return (localStorage.getItem('JMT_K_gemini') || '').trim(); } catch (e) { return ''; } }
  function needsReupload(f) { return !f || !f.uri || !f.uploadedAt || (Date.now() - Number(f.uploadedAt)) > TTL_RENEW_MS; }

  function buildNativePayload(fileUri, sys, prompt, jsonMode) {
    var parts = [];
    if (fileUri) parts.push({ file_data: { mime_type: 'application/pdf', file_uri: fileUri } });
    parts.push({ text: prompt });
    var p = {
      system_instruction: { parts: [{ text: STRICT_ACADEMIC_RULES + (sys ? '\n\n' + sys : '') }] },
      contents: [{ role: 'user', parts: parts }],
      generationConfig: { temperature: jsonMode ? 0.15 : 0.3 }
    };
    if (jsonMode) p.generationConfig.responseMimeType = 'application/json';
    return p;
  }

  async function uploadPdfResumable(pdfBlob, displayName) {
    var key = getGeminiKey();
    if (!key) throw new Error('NO_GEMINI_KEY');
    if (!pdfBlob || !pdfBlob.size) throw new Error('EMPTY_PDF_BLOB');
    if (pdfBlob.size > MAX_PDF_BYTES) throw new Error('PDF_TOO_LARGE');

    var initRes = await fetch(UPLOAD_URL + '?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(pdfBlob.size),
        'X-Goog-Upload-Header-Content-Type': 'application/pdf',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: (displayName || 'book.pdf').slice(0, 120) } })
    });
    if (!initRes.ok) throw new Error('UPLOAD_INIT_FAILED_' + initRes.status);
    var uploadUrl = initRes.headers.get('X-Goog-Upload-URL') || initRes.headers.get('x-goog-upload-url');
    if (!uploadUrl) throw new Error('MISSING_UPLOAD_URL');

    var upRes = await fetch(uploadUrl, {
      method: 'POST',
      headers: { 'Content-Length': String(pdfBlob.size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
      body: pdfBlob
    });
    if (!upRes.ok) throw new Error('UPLOAD_FINALIZE_FAILED_' + upRes.status);
    var data = await upRes.json();
    if (!data || !data.file || !data.file.uri) throw new Error('MISSING_FILE_URI');
    return { uri: data.file.uri, name: data.file.name || '', uploadedAt: Date.now() };
  }

  async function ensureFileUri(bookId, pdfBlob, meta, force) {
    meta = meta || {};
    if (!force && !needsReupload(meta.geminiFile)) return meta.geminiFile.uri;
    var uploaded = await uploadPdfResumable(pdfBlob, meta.title || bookId);
    meta.geminiFile = uploaded;
    if (typeof IDB !== 'undefined' && IDB.set && bookId) { try { await IDB.set('book_meta_' + bookId, meta); } catch (e) {} }
    return uploaded.uri;
  }

  async function callGenerateContent(payload, model) {
    var key = getGeminiKey();
    if (!key) throw new Error('NO_GEMINI_KEY');
    var target = model || DEFAULT_MODEL;
    var url = API_BASE + '/v1beta/models/' + encodeURIComponent(target) + ':generateContent?key=' + encodeURIComponent(key);
    var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (res.status === 404 && target !== FALLBACK_MODEL) return callGenerateContent(payload, FALLBACK_MODEL);
    if (!res.ok) { var err = new Error('GEMINI_HTTP_' + res.status); err.status = res.status; throw err; }
    var json = await res.json();
    var cand = json && json.candidates && json.candidates[0];
    var parts = cand && cand.content && cand.content.parts;
    return { text: Array.isArray(parts) ? parts.map(function (p) { return p.text || ''; }).join('') : '', usage: json.usageMetadata || null };
  }

  async function generateWithBook(bookId, pdfBlob, meta, opts) {
    opts = opts || {};
    var uri = await ensureFileUri(bookId, pdfBlob, meta, false);
    var payload = buildNativePayload(uri, opts.systemInstruction || '', opts.prompt || '', !!opts.jsonMode);
    try { return await callGenerateContent(payload, opts.model); } catch (e) {
      if ((e.status === 403 || e.status === 404) && pdfBlob) {
        uri = await ensureFileUri(bookId, pdfBlob, meta, true);
        return await callGenerateContent(buildNativePayload(uri, opts.systemInstruction || '', opts.prompt || '', !!opts.jsonMode), opts.model);
      }
      throw e;
    }
  }

  function safeParseJson(t) { return t ? JSON.parse(String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()) : null; }

  async function extractBookXRay(bookId, pdfBlob, meta) {
    var p = 'افحص الكتاب كاملاً (ص 1..N) وافصل الوحدات والدروس من الفهرس الحقيقي دون إسقاط أي صفحة ودون تجاوز 18 صفحة للدرس.\n' +
      'أعد JSON بالمفاتيح: {"domain":"stem_math|chemistry|life_sci|law_social|arabic_lit|cs_tech","totalPages":number,"toc":[{"unit":string,"lessons":[{"id":string,"title":string,"startPage":number,"endPage":number}]}],"poems":[{"title":string,"poet":string,"page":number}],"equations":[{"name":string,"latex":string,"page":number}],"reactions":[{"name":string,"equation":string,"conditions":string,"page":number}],"laws":[{"title":string,"summary":string,"page":number}],"definitions":[{"term":string,"page":number}]}';
    return safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true })).text);
  }

  async function askWholeBook(bookId, pdfBlob, meta, question, history) {
    var h = Array.isArray(history) && history.length ? 'سياق سابق:\n' + history.slice(-6).map(function (x) { return (x.role === 'user' ? 'س: ' : 'ج: ') + x.text; }).join('\n') + '\n\n' : '';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: h + 'السؤال عن الكتاب كاملاً:\n' + question + '\nأجب بدقة مع توثيق الصفحات [ص X].', jsonMode: false })).text;
  }

  async function explainLesson(bookId, pdfBlob, meta, lesson) {
    var p = 'اشرح الدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + ') بأسلوب الكتب الجامعية: عناوين منظمة، معادلات LaTeX و$\\ce{...}$، مخطط ```mermaid عند الحاجة، حفظ التشكيل، وتوثيق [ص X].';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: false })).text;
  }

  async function summarizeScope(bookId, pdfBlob, meta, title, s, e) {
    var p = 'لخّص "' + title + '" (ص ' + s + '–' + e + ') أكاديمياً: 1) المفاهيم المحورية 2) القوانين/المعادلات/التفاعلات/الشواهد 3) نقاط المقارنة الامتحانية. وثّق بـ [ص X].';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: false })).text;
  }

  async function generateLessonWorksheet(bookId, pdfBlob, meta, lesson) {
    var d = (meta && meta.domain) || 'stem_math';
    var rub = (DOMAINS[d] && DOMAINS[d].rubric) || DOMAINS.stem_math.rubric;
    var p = 'أنشئ ورقة أسئلة متقدمة للدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + '). التخصص: ' + d + ' | معايير: ' + rub.join('، ') + '. حظر تام لأسئلة الغلاف والوزارة.\n' +
      'أعد JSON: {"lessonTitle":string,"totalPoints":number,"questions":[{"id":string,"type":"written|error_spot|matrix|multistep|cloze|mcq","points":number,"page":number,"excerpt":string,"highlight":string,"prompt":string,"options":[string],"correctAnswer":string,"blanks":[string],"steps":[string],"matrixColumns":[string],"matrixRows":[string],"modelAnswer":string,"quote":string,"rubric":[{"criterion":string,"points":number}]}]} (8-10 أسئلة).';
    return safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true })).text);
  }

  async function gradeLessonWorksheet(bookId, pdfBlob, meta, lesson, ws, ans) {
    var p = 'صحّح إجابات الدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + ') بناءً على rubric ونص الكتاب فقط.\nالأسئلة:' + JSON.stringify(ws.questions) + '\nالإجابات:' + JSON.stringify(ans) + '\nأعد JSON: {"earnedPoints":number,"totalPoints":number,"percent":number,"results":[{"id":string,"earned":number,"max":number,"achieved":[string],"missing":[string],"modelAnswer":string,"page":number}]}';
    return safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true })).text);
  }

  global.BookAI = {
    DOMAINS: DOMAINS, getGeminiKey: getGeminiKey, needsReupload: needsReupload,
    buildNativePayload: buildNativePayload, uploadPdfResumable: uploadPdfResumable,
    ensureFileUri: ensureFileUri, generateWithBook: generateWithBook,
    extractBookXRay: extractBookXRay, askWholeBook: askWholeBook,
    explainLesson: explainLesson, summarizeScope: summarizeScope,
    generateLessonWorksheet: generateLessonWorksheet, gradeLessonWorksheet: gradeLessonWorksheet
  };
})(typeof window !== 'undefined' ? window : globalThis);
