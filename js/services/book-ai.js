(function (global) {
  'use strict';
  var API_BASE = 'https://generativelanguage.googleapis.com';
  var UPLOAD_URL = API_BASE + '/upload/v1beta/files';
  var DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  var FALLBACK_MODEL = 'gemini-3.8-flash';
  var MAX_PDF_BYTES = 50 * 1024 * 1024;
  var TTL_RENEW_MS = 44 * 3600 * 1000;
  var DEFAULT_MAX_OUT_TEXT = 16384;
  var DEFAULT_MAX_OUT_JSON = 12288;

  var DOMAINS = {
    stem_math: { label: 'الرياضيات والفيزياء والهندسة', action: 'برهان / خطوات الحل', rubric: ['القانون والوحدات', 'خطوات الحل والبرهان', 'النتيجة والتحقق'] },
    chemistry: { label: 'الكيمياء', action: 'موازنة / آلية التفاعل', rubric: ['الصيغة والموازنة', 'شروط وآلية التفاعل', 'الحسابات والوحدات'] },
    life_sci: { label: 'الطب والأحياء والجيولوجيا', action: 'الآلية / المصطلح', rubric: ['المصطلح العلمي', 'الآلية السببية', 'الدقة والاستنتاج'] },
    law_social: { label: 'الحقوق والاقتصاد والعلوم الإنسانية', action: 'الأركان / التطبيق', rubric: ['النص والقاعدة', 'الأركان والشروط', 'التكييف والتطبيق'] },
    arabic_lit: { label: 'الآداب والشعر واللغة العربية', action: 'إعراب / بلاغة', rubric: ['الصورة أو القاعدة', 'الشاهد النصي', 'التعليل والدلالة'] },
    cs_tech: { label: 'علوم الحاسوب والبرمجة', action: 'تحليل / تعقيد', rubric: ['المنطق والخوارزمية', 'التعقيد والأداء', 'الدقة البرمجية'] },
    language: { label: 'اللغات الأجنبية وتعلّم اللغة', action: 'قواعد / مفردات', rubric: ['الدقة اللغوية والنحوية', 'استخدام المفردات والسياق', 'التركيب والأمثلة'] }
  };

  var STUDY_LANG_MODES = {
    ar: {
      id: 'ar',
      label: 'عربي أصلي',
      short: 'عربي',
      promptRule: 'اللغة: الكتاب عربي أصلي؛ اشرح بالعربية الفصحى الأكاديمية الواضحة مع الحفاظ على المصطلحات الأجنبية إن وردت داخل النص.'
    },
    hybrid_academic: {
      id: 'hybrid_academic',
      label: 'تدريس هجين (أكاديمي)',
      short: 'هجين',
      promptRule: 'منهجية التدريس الهجين للكتب العلمية/الجامعية الأجنبية (إلزامية):\n- ممنوع منعاً باتاً ترجمة الكتاب ترجمة عربية كاملة قسرية.\n- أبقِ المصطلحات العلمية، التعاريف الأساسية، القوانين، المعادلات، الصيغ، والأمثلة باللغة الأصلية للكتاب كما هي.\n- قدّم الشرح الأكاديمي والتفكيك والربط والتنبيهات الامتحانية باللغة العربية الواضحة (مع إبقاء المصطلح الأصلي ظاهراً عند أول ذكر وكل موضع مهم).'
    },
    hybrid_language: {
      id: 'hybrid_language',
      label: 'تدريس هجين (تعلّم لغة)',
      short: 'هجين لغة',
      promptRule: 'منهجية التدريس الهجين لكتب تعلّم اللغات الأجنبية (إلزامية):\n- ممنوع مسح أو استبدال اللغة المستهدفة بالعربية.\n- أبقِ المفردات، القواعد، الجمل، الحوارات، والتمارين باللغة الأصلية المستهدفة (الإنجليزية/الألمانية/الفرنسية…) كاملةً وسليمة.\n- قدّم الشرح النحوي والتوضيح الدلالي والنطق المبسّط والتنبيهات باللغة العربية فقط.'
    },
    bilingual: {
      id: 'bilingual',
      label: 'ترجمة مقابلة (الأصل + العربي)',
      short: 'مقابل',
      promptRule: 'منهجية الترجمة المقابلة:\n- اعرض كل فقرة/تعريف/مثال مهم بالنص الأصلي للكتاب أولاً، ثم أتبعه مباشرة بترجمة عربية دقيقة وشرح أكاديمي واضح.'
    },
    translate: {
      id: 'translate',
      label: 'ترجمة عربية كاملة',
      short: 'ترجمة',
      promptRule: 'منهجية الترجمة العربية الكاملة (بناءً على طلب الطالب):\n- ترجم محتوى الدرس ترجمة عربية أكاديمية أمينة ومتكاملة دون حذف أي تفصيل علمي، مع إبقاء المعادلات والرموز والصيغ الكيميائية/الرياضية بـ LaTeX سليمة.'
    }
  };

  var STRICT_ACADEMIC_RULES =
    'قواعد صارمة:\n' +
    '1. أسلوب أكاديمي مباشر ومحايد بلا مقدمات ترحيبية أو تمثيل.\n' +
    '2. الالتزام الحرفي بمحتوى الكتاب المرفق فقط مع توثيق كل فكرة بـ [ص X].\n' +
    '3. حظر تام لأسئلة الغلاف والوزارة ودار النشر وسنة الطباعة وISBN.\n' +
    '4. حفظ التشكيل في الشعر، وكتابة المعادلات الرياضية داخل $...$ أو $$...$$ والتفاعلات والصيغ الكيميائية داخل $\\ce{...}$ أو $\\text{...}$.';

  function getGeminiKey() { try { return (localStorage.getItem('JMT_K_gemini') || '').trim(); } catch (e) { return ''; } }
  function needsReupload(f) { return !f || !f.uri || !f.uploadedAt || (Date.now() - Number(f.uploadedAt)) > TTL_RENEW_MS; }

  /* كشف لغة الكتاب ونوعه تلقائياً لتفعيل التدريس الهجين للكتب الأجنبية */
  function detectBookLanguageInfo(sampleText, title, domain) {
    var txt = String(title || '') + '\n' + String(sampleText || '');
    var arCount = (txt.match(/[\u0600-\u06FF]/g) || []).length;
    var latCount = (txt.match(/[A-Za-zÄÖÜäöüßÀ-ÿ]/g) || []).length;
    var total = arCount + latCount;
    var arRatio = total > 0 ? (arCount / total) : 1;
    var isForeign = total >= 20 && arRatio < 0.32;
    var isLangLearn = /\b(grammar|vocabulary|tense|verb|adjective|adverb|pronunciation|dialogue|listening|reading|writing|worksheet|exercise|unit\s+\d+|lesson\s+\d+|present\s+simple|past\s+tense|grammatik|übung|vokabeln|wortschatz|lektion|kapitel|konjugation|français|vocabulaire|grammaire|conjugaison|ielts|toefl|cefr|[abc][12]\s+level)\b/i.test(txt) || domain === 'language';
    var defaultMode = !isForeign ? 'ar' : (isLangLearn ? 'hybrid_language' : 'hybrid_academic');
    return {
      isForeign: isForeign,
      isLanguageLearning: !!(isForeign && isLangLearn),
      arabicRatio: Math.round(arRatio * 100) / 100,
      defaultMode: defaultMode
    };
  }

  function getLangModeInfo(modeId) {
    return STUDY_LANG_MODES[modeId] || STUDY_LANG_MODES.ar;
  }

  function sanitizeJsonText(raw) {
    if (typeof MathRender !== 'undefined' && MathRender.sanitizeLatexJsonText) {
      return MathRender.sanitizeLatexJsonText(raw);
    }
    return String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
  }

  function repairLatexInObject(val) {
    if (typeof val === 'string') {
      return (typeof MathRender !== 'undefined' && MathRender.repairLatexString) ? MathRender.repairLatexString(val) : val;
    }
    if (Array.isArray(val)) return val.map(repairLatexInObject);
    if (val && typeof val === 'object') {
      var out = {};
      Object.keys(val).forEach(function (k) { out[k] = repairLatexInObject(val[k]); });
      return out;
    }
    return val;
  }

  function safeParseJson(t) {
    if (!t) return null;
    var raw = String(t).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
    var cleaned = sanitizeJsonText(raw);
    var parsed = null;
    try { parsed = JSON.parse(cleaned); } catch (e1) {
      try { parsed = JSON.parse(raw); } catch (e2) {
        var a = cleaned.indexOf('{'), b = cleaned.lastIndexOf('}');
        if (a >= 0 && b > a) {
          try { parsed = JSON.parse(cleaned.slice(a, b + 1).replace(/,\s*([}\]])/g, '$1')); } catch (e3) {
            var a2 = raw.indexOf('{'), b2 = raw.lastIndexOf('}');
            if (a2 >= 0 && b2 > a2) parsed = JSON.parse(raw.slice(a2, b2 + 1).replace(/,\s*([}\]])/g, '$1'));
            else throw e1;
          }
        } else {
          throw e1;
        }
      }
    }
    return repairLatexInObject(parsed);
  }

  function buildNativePayload(fileUri, sys, prompt, jsonMode, maxOutputTokens) {
    var parts = [];
    if (fileUri) parts.push({ file_data: { mime_type: 'application/pdf', file_uri: fileUri } });
    parts.push({ text: prompt });
    var genCfg = {
      temperature: jsonMode ? 0.15 : 0.3,
      maxOutputTokens: Number(maxOutputTokens) || (jsonMode ? DEFAULT_MAX_OUT_JSON : DEFAULT_MAX_OUT_TEXT)
    };
    if (jsonMode) genCfg.responseMimeType = 'application/json';
    return {
      system_instruction: { parts: [{ text: STRICT_ACADEMIC_RULES + (sys ? '\n\n' + sys : '') }] },
      contents: [{ role: 'user', parts: parts }],
      generationConfig: genCfg
    };
  }

  async function fetchWithTimeout(url, options, timeoutMs) {
    if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
      throw (typeof createOfflineError === 'function' ? createOfflineError() : new Error('لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.'));
    }
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { ctl.abort(); }, timeoutMs || 30000) : null;
    try {
      var opts = Object.assign({}, options || {});
      if (ctl) opts.signal = ctl.signal;
      return await fetch(url, opts);
    } catch (e) {
      if (e && e.name === 'AbortError') {
        var te = new Error('TIMEOUT_' + Math.round((timeoutMs || 30000) / 1000) + 'S');
        te.isNetwork = true;
        te.isTimeout = true;
        throw te;
      }
      if (typeof normalizeNetworkError === 'function') {
        var ne = normalizeNetworkError(e);
        if (ne) { ne.isNetwork = true; throw ne; }
      }
      e.isNetwork = true;
      throw e;
    } finally {
      if (tm) clearTimeout(tm);
    }
  }

  async function uploadPdfResumable(pdfBlob, displayName) {
    var key = getGeminiKey();
    if (!key) throw new Error('NO_GEMINI_KEY');
    if (!pdfBlob || !pdfBlob.size) throw new Error('EMPTY_PDF_BLOB');
    if (pdfBlob.size > MAX_PDF_BYTES) throw new Error('PDF_TOO_LARGE');

    var initRes = await fetchWithTimeout(UPLOAD_URL, {
      method: 'POST',
      headers: {
        'x-goog-api-key': key,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(pdfBlob.size),
        'X-Goog-Upload-Header-Content-Type': 'application/pdf',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: (displayName || 'book.pdf').slice(0, 120) } })
    }, 18000);
    if (!initRes.ok) throw new Error('UPLOAD_INIT_FAILED_' + initRes.status);
    var uploadUrl = initRes.headers.get('X-Goog-Upload-URL') || initRes.headers.get('x-goog-upload-url');
    if (!uploadUrl) throw new Error('MISSING_UPLOAD_URL');

    var upRes = await fetchWithTimeout(uploadUrl, {
      method: 'POST',
      headers: { 'Content-Length': String(pdfBlob.size), 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' },
      body: pdfBlob
    }, 45000);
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

  /* توافق مع استدعاء BookReader القديم ensureUploaded(pdfBlob, title, currentFileObj) */
  async function ensureUploaded(pdfBlob, displayName, existingFileObj) {
    if (!needsReupload(existingFileObj)) return existingFileObj;
    return await uploadPdfResumable(pdfBlob, displayName || 'book.pdf');
  }

  async function callGenerateContent(payload, model, timeoutMs) {
    var key = getGeminiKey();
    if (!key) throw new Error('NO_GEMINI_KEY');
    var target = model || DEFAULT_MODEL;
    var url = API_BASE + '/v1beta/models/' + encodeURIComponent(target) + ':generateContent';
    var res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(payload)
    }, timeoutMs || 45000);
    if (res.status === 404 && target !== FALLBACK_MODEL) return callGenerateContent(payload, FALLBACK_MODEL, timeoutMs);
    if (!res.ok) { var err = new Error('GEMINI_HTTP_' + res.status); err.status = res.status; throw err; }
    var json = await res.json();
    var cand = json && json.candidates && json.candidates[0];
    var parts = cand && cand.content && cand.content.parts;
    return {
      text: Array.isArray(parts) ? parts.map(function (p) { return p.text || ''; }).join('') : '',
      finishReason: (cand && cand.finishReason) || '',
      usage: json.usageMetadata || null
    };
  }

  async function generateWithBook(bookId, pdfBlob, meta, opts) {
    opts = opts || {};
    var uri = opts.fileUri || await ensureFileUri(bookId, pdfBlob, meta, false);
    var payload = buildNativePayload(uri, opts.systemInstruction || '', opts.prompt || '', !!opts.jsonMode, opts.maxOutputTokens);
    try { return await callGenerateContent(payload, opts.model); } catch (e) {
      if ((e.status === 403 || e.status === 404) && pdfBlob) {
        uri = await ensureFileUri(bookId, pdfBlob, meta, true);
        return await callGenerateContent(buildNativePayload(uri, opts.systemInstruction || '', opts.prompt || '', !!opts.jsonMode, opts.maxOutputTokens), opts.model);
      }
      throw e;
    }
  }

  function cleanTocFromXRay(res, totalPages) {
    if (!res || typeof res !== 'object') return res;
    if (Array.isArray(res.toc) && typeof BookStore !== 'undefined' && BookStore.normalizeToc) {
      res.toc = BookStore.normalizeToc(res.toc, totalPages || res.totalPages || 1);
    }
    return res;
  }

  async function extractBookXRay(bookId, pdfBlob, meta) {
    var p = 'افحص الكتاب كاملاً (ص 1..N) وافصل الوحدات والدروس من الفهرس الحقيقي دون إسقاط أي صفحة ودون تجاوز 18 صفحة للدرس.\n' +
      'قواعد حاسمة للعناوين: يُمنع منعاً باتاً وضع صفوف الجداول أو رؤوس الأعمدة (مثل | اسم الفلز | الصيغة | المنشأ |) أو الفواصل (---) أو أرقام الصفحات المجردة كعناوين دروس؛ اكتب عنواناً أكاديمياً نظيفاً وموجزاً يعبّر عن موضوع الدرس الحقيقي.\n' +
      'أعد JSON بالمفاتيح: {"domain":"stem_math|chemistry|life_sci|law_social|arabic_lit|cs_tech|language","lang":"ar|en|de|fr|other","isLanguageLearning":boolean,"totalPages":number,"toc":[{"unit":string,"lessons":[{"id":string,"title":string,"startPage":number,"endPage":number}]}],"poems":[{"title":string,"poet":string,"page":number}],"equations":[{"name":string,"latex":string,"page":number}],"reactions":[{"name":string,"equation":string,"conditions":string,"page":number}],"laws":[{"title":string,"summary":string,"page":number}],"definitions":[{"term":string,"def":string,"page":number}],"terms":[{"term":string,"def":string,"page":number}]}';
    var res = safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true, maxOutputTokens: 12288 })).text);
    return cleanTocFromXRay(res, meta && meta.totalPages);
  }

  /* توافق مباشر مع BookReader.BstReindexXRay */
  async function buildSmartTocAndXRay(fileUri, title, totalPages) {
    var p = 'افحص الكتاب "' + (title || '') + '" (' + (totalPages || '') + ' صفحة) من الصفحة 1 إلى آخر صفحة.\n' +
      'يُمنع منعاً باتاً اختيار صفوف أو رؤوس الجداول (التي تحتوي | أو ---) كعناوين دروس.\n' +
      'أعد JSON فقط بالشكل: {"domain":"stem_math|chemistry|life_sci|law_social|arabic_lit|cs_tech|language","toc":[{"unit":string,"lessons":[{"id":string,"title":string,"startPage":number,"endPage":number}]}],"xray":{"terms":[{"term":string,"def":string,"page":number}]}}';
    var r = await callGenerateContent(buildNativePayload(fileUri, '', p, true, 12288));
    var parsed = safeParseJson(r.text);
    return cleanTocFromXRay(parsed, totalPages);
  }

  async function askSelection(fileUri, domain, pageNum, promptText, act, langMode) {
    var lm = getLangModeInfo(langMode || 'ar');
    var taskLbl = act === 'summary' ? 'لخّص المقطع بدقة ونقاط مركّزة' : (act === 'ask' ? 'أجب عن السؤال بدقة أكاديمية' : 'اشرح المقطع شرحاً أكاديمياً وافياً خطوة بخطوة');
    var p = taskLbl + ' اعتماداً على الصفحة ' + pageNum + ' والتخصص (' + (domain || 'general') + ').\n' + lm.promptRule + '\nوثّق كل فكرة بـ [ص ' + pageNum + '].\n\n' + promptText;
    var r = await callGenerateContent(buildNativePayload(fileUri, lm.promptRule, p, false, 8192));
    return r.text;
  }

  async function askWholeBook(bookId, pdfBlob, meta, question, history) {
    var h = Array.isArray(history) && history.length ? 'سياق سابق:\n' + history.slice(-6).map(function (x) { return (x.role === 'user' ? 'س: ' : 'ج: ') + x.text; }).join('\n') + '\n\n' : '';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: h + 'السؤال عن الكتاب كاملاً:\n' + question + '\nأجب بدقة مع توثيق الصفحات [ص X].', jsonMode: false, maxOutputTokens: 8192 })).text;
  }

  async function explainLesson(bookId, pdfBlob, meta, lesson, langMode) {
    var lm = getLangModeInfo(langMode || (meta && meta.studyLangMode) || 'ar');
    var span = Math.max(1, (Number(lesson.endPage) || 1) - (Number(lesson.startPage) || 1) + 1);
    var pastCtx = (typeof MentorAI !== 'undefined' && MentorAI.getPastExamsContext && typeof getData === 'function')
      ? MentorAI.getPastExamsContext(getData(), (meta && meta.subject) || '', 'gemini')
      : '';
    var p = 'اشرح الدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + '، إجمالي ' + span + ' صفحة) شرحاً أكاديمياً كاملاً ووافياً دون أي اختصار أو سقف صفحات مصطنع.\n' +
      (pastCtx ? (pastCtx + '\n') : '') +
      'غطِّ كل فقرة، تعريف، قانون، جدول، معادلة، مثال، وتصنيف داخل هذا النطاق. افصل الصفحات بسطر ---PAGE---.\n' +
      lm.promptRule + '\n' +
      'اكتب المعادلات بـ $...$ أو $$...$$ والتفاعلات بـ $\\ce{...}$ ومخططات ```mermaid عند الحاجة، وحافظ على التشكيل في الشعر، ووثّق كل فكرة بـ [ص X].';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: false, maxOutputTokens: DEFAULT_MAX_OUT_TEXT, systemInstruction: lm.promptRule })).text;
  }

  async function summarizeScope(bookId, pdfBlob, meta, title, s, e) {
    var p = 'لخّص "' + title + '" (ص ' + s + '–' + e + ') أكاديمياً: 1) المفاهيم المحورية 2) القوانين/المعادلات/التفاعلات/الشواهد 3) نقاط المقارنة الامتحانية. وثّق بـ [ص X].';
    return (await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: false, maxOutputTokens: 8192 })).text;
  }

  function buildWorksheetPrompt(domain, lesson, langMode, subject) {
    var d = domain || 'stem_math';
    var rub = (DOMAINS[d] && DOMAINS[d].rubric) || DOMAINS.stem_math.rubric;
    var lm = getLangModeInfo(langMode || 'ar');
    var pastCtx = (typeof MentorAI !== 'undefined' && MentorAI.getPastExamsContext && typeof getData === 'function' && subject)
      ? MentorAI.getPastExamsContext(getData(), subject, 'gemini')
      : '';
    var qLangRule = lm.id === 'hybrid_language'
      ? 'لغة الأسئلة والخيارات: اكتب نص السؤال (prompt) والخيارات (options) باللغة المستهدفة الأصلية للكتاب، واكتب الشرح والتعليل بعد التصحيح (modelAnswer) باللغة العربية.'
      : (lm.id === 'hybrid_academic'
        ? 'لغة الأسئلة: أبقِ المصطلحات العلمية والرموز والصيغ والتعاريف باللغة الأصلية للكتاب، واكتب التعليل (modelAnswer) بالعربية.'
        : (lm.id === 'bilingual'
          ? 'لغة الأسئلة: اكتب المصطلح الأساسي باللغتين (الأصلي + العربي)، والتعليل بالعربية.'
          : 'لغة الأسئلة: عربية فصحى دقيقة مع إبقاء المعادلات والصيغ الكيميائية بـ LaTeX سليمة.'));

    return 'أنشئ ورقة أسئلة جامعية رصينة وموثّقة حرفياً من صفحات الدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + ') فقط.\n' +
      'التخصص: ' + d + ' | معايير التقييم: ' + rub.join('، ') + '.\n' +
      (pastCtx ? (pastCtx + '\n') : '') +
      qLangRule + '\n' +
      'قواعد الدقة العلمية الإلزامية:\n' +
      '1. حظر تام لأسئلة الغلاف والوزارة ودار النشر وسنة الطباعة وISBN والفهرس.\n' +
      '2. تحقّق داخلياً قبل كتابة كل سؤال اختيار من متعدد أن الإجابة الصحيحة موجودة فعلاً ضمن options عند الفهرس answerIndex (يبدأ من 0)، وتطابق النص الأصلي حرفياً (خصوصاً الصيغ الكيميائية والأرقام والمعادلات).\n' +
      '3. اكتب جميع المشتّتات (الخيارات الخاطئة) كمشتّتات علمية معقولة من نفس الموضوع، ويُمنع استخدام خيارات تافهة أو «كل ما سبق».\n' +
      '4. نوّع الأنماط (8 إلى 10 أسئلة): فهم وتحليل، مقارنة وتمييز، تعليل علمي، تمييز صيغ ومعادلات دقيقة، تطبيق/مسائل، صح/خطأ مع التصويب (خياران: ["صح","خطأ"] مع تصويب في modelAnswer)، ومقالي.\n' +
      '5. المعادلات والصيغ داخل JSON: أُحط كل صيغة/معادلة بـ $...$ واكتب الشرطات المائلة مزدوجة داخل JSON (مثال: "$\\\\text{Cu}_3(\\\\text{CO}_3)_2(\\\\text{OH})_2$" أو "$\\\\ce{NaCl}$").\n' +
      '6. أرفق مع كل سؤال اقتباساً حرفياً موثّقاً (quote) ورقم الصفحة الفعلي (page) وتعلِيلاً أكاديمياً دقيقاً (modelAnswer).\n' +
      'أعد JSON صالحاً فقط بالمفاتيح:\n' +
      '{"lessonTitle":string,"totalPoints":number,"questions":[{"id":string,"type":"فهم وتحليل|مقارنة وتمييز|تعليل علمي|تمييز صيغ ومعادلات|تطبيق ومسائل|صح/خطأ مع التصويب|مقالي تحليلي","points":number,"page":number,"excerpt":string,"prompt":string,"options":[string],"answerIndex":number,"correctAnswer":string,"modelAnswer":string,"quote":string,"rubric":[string]}]}';
  }

  async function generateLessonWorksheet(bookId, pdfBlob, meta, lesson, langMode) {
    var d = (meta && meta.domain) || 'stem_math';
    var mode = langMode || (meta && meta.studyLangMode) || 'ar';
    var p = buildWorksheetPrompt(d, lesson, mode, meta && meta.subject);
    return safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true, maxOutputTokens: DEFAULT_MAX_OUT_JSON })).text);
  }

  /* توافق مباشر مع BookReader.BstGenWorksheet */
  async function generateWorksheet(fileUri, domain, lesson, langMode) {
    var p = buildWorksheetPrompt(domain || 'stem_math', lesson, langMode || 'ar');
    var r = await callGenerateContent(buildNativePayload(fileUri, '', p, true, DEFAULT_MAX_OUT_JSON));
    return safeParseJson(r.text);
  }

  async function gradeLessonWorksheet(bookId, pdfBlob, meta, lesson, ws, ans) {
    var p = 'صحّح إجابات الدرس "' + lesson.title + '" (ص ' + lesson.startPage + '–' + lesson.endPage + ') بناءً على rubric ونص الكتاب فقط.\nالأسئلة:' + JSON.stringify(ws.questions) + '\nالإجابات:' + JSON.stringify(ans) + '\nأعد JSON: {"earnedPoints":number,"totalPoints":number,"percent":number,"results":[{"id":string,"earned":number,"max":number,"achieved":[string],"missing":[string],"modelAnswer":string,"page":number}]}';
    return safeParseJson((await generateWithBook(bookId, pdfBlob, meta, { prompt: p, jsonMode: true, maxOutputTokens: 8192 })).text);
  }

  global.BookAI = {
    DOMAINS: DOMAINS, STUDY_LANG_MODES: STUDY_LANG_MODES,
    DEFAULT_MODEL: DEFAULT_MODEL, FALLBACK_MODEL: FALLBACK_MODEL,
    DEFAULT_MAX_OUT_TEXT: DEFAULT_MAX_OUT_TEXT, DEFAULT_MAX_OUT_JSON: DEFAULT_MAX_OUT_JSON,
    getGeminiKey: getGeminiKey, needsReupload: needsReupload,
    detectBookLanguageInfo: detectBookLanguageInfo, getLangModeInfo: getLangModeInfo,
    sanitizeJsonText: sanitizeJsonText, safeParseJson: safeParseJson,
    buildNativePayload: buildNativePayload, uploadPdfResumable: uploadPdfResumable,
    ensureFileUri: ensureFileUri, ensureUploaded: ensureUploaded,
    callGenerateContent: callGenerateContent, generateWithBook: generateWithBook,
    extractBookXRay: extractBookXRay, buildSmartTocAndXRay: buildSmartTocAndXRay,
    askSelection: askSelection, askWholeBook: askWholeBook,
    explainLesson: explainLesson, summarizeScope: summarizeScope,
    buildWorksheetPrompt: buildWorksheetPrompt,
    generateLessonWorksheet: generateLessonWorksheet, generateWorksheet: generateWorksheet,
    gradeLessonWorksheet: gradeLessonWorksheet
  };
})(typeof window !== 'undefined' ? window : globalThis);
