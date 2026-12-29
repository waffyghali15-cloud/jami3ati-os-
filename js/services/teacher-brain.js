/* ============================================================================
   عقل المعلّم الذكي الصارم (TeacherBrain) — v93 (Autonomous AI Professor)
   - تفكيك المحاضرات إلى وحدات مفاهيمية (350–500 كلمة) بعزل صارم 100% بين المواد
   - توحيد "ال" التعريف العربية + تنظيف keyTerms ومخطط Mermaid من السوابق
   - تكامل FSRS-5 الرياضي (تفعيل الكمين تلقائياً عند هبوط R تحت 85% أو خطر امتحاني)
   - حقن ProfessorDNA (الدورات السابقة) + مجدول RequestScheduler + بوابة Gateway
   - عزل مستوى التوضيح البديل (rescueLevel 1->2->3) لكل ورقة سؤال على حدة
   - خلط موضع الإجابة الصحيحة محلياً + منع حشو الكلمات والكلام العشوائي في الدفاع
   - فصل مسار السؤال السريع (askQuickQuestion) عن مسار التوضيح البديل (rescue)
   - حفظ واستئناف كامل الجلسة الحية (activeSession snapshot) + خريطة المنهج الكاملة
   - محلل safeParseJson يعقّم شرطة LaTeX قبل JSON.parse لمنع تلف \frac/\text/\beta
   - متوافق مع المتصفح (<script>) وNode.js (module.exports) وبلا أي نطق آلي تلقائي
   ============================================================================ */
(function (root) {
  'use strict';

  var GEMINI_MODEL = 'gemini-2.5-flash';
  var TARGET_MIN_WORDS = 350;
  var TARGET_MAX_WORDS = 500;
  var STAGES = ['ambush', 'teach', 'practice', 'defend', 'mastered'];
  var MAX_WEAK_POINTS_PER_SUBJ = 40;
  var MAX_SESSIONS_PER_SUBJ = 24;
  var MAX_LOG_DAYS = 30;

  var STOP_WORDS_LIST = [
    'في','من','علي','على','الي','إلى','عن','مع','ما','هو','هي','هم','هن','ان','إن','أن','او','أو','ثم','بل','لا','لم','لن','قد',
    'كل','هذا','هذه','ذلك','تلك','التي','الذي','الذين','اللذان','اللتان','كان','كانت','يكون','تكون','بين','حتي','حتى','عند','قبل',
    'بعد','غير','اي','أي','كيف','لماذا','ماذا','كما','لان','لأن','وهي','وهو','فان','فإن','هنا','هناك','حيث','منها','منه','فيها',
    'فيه','اليها','اليه','عليها','عليه','التالية','التالي','معا','فقط','اذا','إذا','عندما','تعطي','يعطي','يتم','تتم','بها','لها',
    'له','بهم','لهم','كذلك','ايضا','أيضا','اكثر','أكثر','اقل','أقل','نحو','ضد','دون','مثل','حسب','وفق','خلال','حول','عبر','نفس','كلها'
  ];
  var STOP_WORDS = new Set(STOP_WORDS_LIST);

  var LATEX_CMDS = 'text|textbf|textit|textrm|mathrm|mathbf|mathit|mathcal|mathbb|ce|pu|frac|dfrac|tfrac|cfrac|sqrt|cbrt|left|right|rightarrow|leftarrow|leftrightarrow|longrightarrow|longleftarrow|rightleftharpoons|leftrightharpoons|Rightarrow|Leftarrow|Leftrightarrow|implies|iff|times|div|pm|mp|cdot|circ|deg|degree|leq|geq|le|ge|neq|ne|approx|equiv|sim|propto|infty|partial|nabla|sum|prod|int|iint|iiint|oint|lim|log|ln|exp|sin|cos|tan|cot|sec|csc|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|overline|underline|bar|hat|vec|tilde|dot|ddot|begin|end|quad|qquad|in|notin|subset|subseteq|cup|cap|forall|exists|neg|land|lor|perp|parallel|angle|triangle|therefore|because';
  var LATEX_START_RE = new RegExp('^(?:' + LATEX_CMDS + ')(?![A-Za-z])');

  function _fsrs() {
    return root.FSRS5 || (root.JMT && root.JMT.FSRS5) || null;
  }

  function _stripDiacritics(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه');
  }

  /* توحيد اسم المادة بما في ذلك "ال" التعريف العربية (فيزياء === الفيزياء) */
  function _normalizeSubject(name) {
    var base = _stripDiacritics(name).replace(/\s+/g, ' ').trim().toLowerCase();
    if (!base) return '';
    return base.split(' ').map(function (w) {
      if (w.length >= 5 && w.indexOf('ال') === 0) return w.slice(2);
      return w;
    }).join(' ');
  }

  function _dateKey(nowMs) {
    var d = nowMs != null ? new Date(nowMs) : new Date();
    if (root.OSKernel && typeof root.OSKernel.localDateKey === 'function') {
      return root.OSKernel.localDateKey(d);
    }
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function _tomorrowKey(nowMs) {
    return _dateKey((nowMs != null ? Number(nowMs) : Date.now()) + 86400000);
  }

  function _countWords(text) {
    var s = String(text || '').trim();
    return s ? s.split(/\s+/).filter(Boolean).length : 0;
  }

  function _stableHash(str) {
    var h = 5381;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h >>> 0;
  }

  function _stableHashStr(str) {
    return _stableHash(str).toString(36);
  }

  /* تنظيف كلمة عربية من السوابق اللاصقة (وال/بال/كال/فال/لل/ال/و/ب/ف/ل) لاستخراج مصطلح نظيف */
  function _cleanArabicTerm(raw) {
    var w = String(raw || '').replace(/^[^A-Za-z\u0600-\u06FF]+|[^A-Za-z\u0600-\u06FF0-9]+$/g, '').trim();
    if (!w) return '';
    var norm = _stripDiacritics(w).toLowerCase();
    if (STOP_WORDS.has(norm)) return '';
    if (/[\u0600-\u06FF]/.test(w)) {
      var multi = /^(?:وال|بال|كال|فال|ولل|وبال|فبال|ال|لل)/;
      if (multi.test(w) && w.length - w.match(multi)[0].length >= 3) {
        w = w.replace(multi, '');
      } else if (/^[وبفل]/.test(w) && w.length >= 5) {
        w = w.slice(1);
      }
      var normAfter = _stripDiacritics(w).toLowerCase();
      if (STOP_WORDS.has(normAfter) || normAfter.length < 3) return '';
      if (/^(?:ال|لل)/.test(w) && w.length >= 5) w = w.slice(2);
      if (STOP_WORDS.has(_stripDiacritics(w).toLowerCase())) return '';
    }
    return w.length >= 3 ? w : '';
  }

  function _extractLectureRawText(lec) {
    if (!lec) return '';
    if (typeof lecText === 'function') {
      try {
        var t = lecText(lec);
        if (t && String(t).trim()) return String(t).trim();
      } catch (e) {}
    }
    var parts = [];
    if (Array.isArray(lec.pages) && lec.pages.length) {
      lec.pages.forEach(function (p) {
        var pt = typeof p === 'string' ? p : ((p && (p.text || p.content)) || '');
        if (String(pt).trim()) parts.push(String(pt).trim());
      });
    }
    var direct = lec.text || lec.content || lec.ocrText || lec.body || lec.rawText || '';
    if (direct && String(direct).trim()) parts.unshift(String(direct).trim());
    if (lec.notes && String(lec.notes).trim()) parts.push(String(lec.notes).trim());
    return parts.join('\n\n').trim();
  }

  function _extractFormulas(text) {
    var s = String(text || '');
    var out = [], seen = {};
    var add = function (raw) {
      var c = String(raw || '').trim();
      if (!c || c.length > 200 || seen[c]) return;
      seen[c] = 1;
      out.push(c);
    };
    var latexRe = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]{2,140}(?<!\s)\$/g;
    var m;
    while ((m = latexRe.exec(s)) !== null) add(m[0]);
    if (!out.length) {
      var eqRe = /(?:^|[\s(])([A-Za-zΔαβγθωμλρσΦΩ][A-Za-z0-9_^*()\/+\-]{0,12}\s*=\s*[A-Za-z0-9_^*()\/+\-.\sΔαβγθωμλρσ]{1,36})(?=[.,،؛:\n)]|$)/g;
      while ((m = eqRe.exec(s)) !== null) {
        var cand = m[1].trim();
        if (cand.length >= 4 && /[0-9A-Za-z]/.test(cand)) add('$' + cand + '$');
      }
    }
    return out.slice(0, 6);
  }

  function _extractKeyTerms(text) {
    var s = String(text || '').replace(/[\$\{\}\\\[\]().،,؛:!؟"'«»]/g, ' ');
    var tokens = s.split(/\s+/);
    var freq = {};
    tokens.forEach(function (tok) {
      if (!tok || /^\d+$/.test(tok) || /^[A-Za-z]$/.test(tok)) return;
      var cleaned = _cleanArabicTerm(tok);
      if (!cleaned) return;
      var k = _stripDiacritics(cleaned).toLowerCase();
      if (k.length < 3 || STOP_WORDS.has(k)) return;
      if (!freq[k]) freq[k] = { raw: cleaned, count: 0 };
      freq[k].count++;
    });
    return Object.keys(freq)
      .sort(function (a, b) { return freq[b].count - freq[a].count || freq[b].raw.length - freq[a].raw.length; })
      .slice(0, 6)
      .map(function (k) { return freq[k].raw; });
  }

  function _contentWordSet(text) {
    var s = String(text || '').replace(/[\$\{\}\\\[\]().،,؛:!؟"'«»]/g, ' ');
    var out = {};
    s.split(/\s+/).forEach(function (tok) {
      var c = _cleanArabicTerm(tok);
      if (!c) return;
      var k = _stripDiacritics(c).toLowerCase();
      if (k.length >= 3 && !STOP_WORDS.has(k)) out[k] = 1;
    });
    return out;
  }

  function _splitSentences(text) {
    var clean = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!clean) return [];
    var paras = clean.split(/\n{2,}/).map(function (p) { return p.trim(); }).filter(Boolean);
    var out = [];
    paras.forEach(function (p) {
      if (_countWords(p) <= TARGET_MAX_WORDS) {
        out.push(p);
      } else {
        var sents = p.split(/(?<=[.!?؟!؛])\s+|\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
        sents.forEach(function (st) {
          if (_countWords(st) <= TARGET_MAX_WORDS) out.push(st);
          else {
            var words = st.split(/\s+/);
            for (var i = 0; i < words.length; i += 400) out.push(words.slice(i, i + 400).join(' '));
          }
        });
      }
    });
    return out;
  }

  function _pickUnitTitle(text, lecTitle, unitIdx, totalUnits) {
    var lines = String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length && lines[0].length >= 4 && lines[0].length <= 64 && !/[.!؟]$/.test(lines[0]) && !/\$\$|\$/.test(lines[0])) {
      return lines[0].replace(/^#+\s*/, '');
    }
    var base = String(lecTitle || 'وحدة مفاهيمية').trim();
    return totalUnits > 1 ? (base + ' — الجزء ' + (unitIdx + 1)) : base;
  }

  /* خلط حتمي للخيارات حتى لا يكون correctIndex دائماً 0 */
  function _shuffleOptions(options, correctIdx, seedStr) {
    var items = (Array.isArray(options) ? options : []).map(function (txt, idx) {
      return { txt: txt, isCorrect: idx === Number(correctIdx || 0) };
    });
    if (items.length <= 1) return { options: items.map(function (x) { return x.txt; }), correctIndex: 0 };
    var shift = _stableHash(seedStr || 'mcq') % items.length;
    /* نبدّل بحيث تتوزع الإجابات الصحيحة بين 0 و1 و2 */
    var out = items.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = _stableHash(seedStr + ':' + i + ':' + shift) % (i + 1);
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    var newIdx = out.findIndex(function (x) { return x.isCorrect; });
    return { options: out.map(function (x) { return x.txt; }), correctIndex: newIdx >= 0 ? newIdx : 0 };
  }

  function _isOnline() {
    try {
      if (typeof isNetworkOnline === 'function') return isNetworkOnline();
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    } catch (e) {}
    return true;
  }

  function _getGeminiKey() {
    try {
      if (typeof localStorage !== 'undefined') return String(localStorage.getItem('JMT_K_gemini') || '').trim();
    } catch (e) {}
    return '';
  }

  function _getGeminiModels() {
    var list = [];
    try {
      if (typeof localStorage !== 'undefined') {
        var u = String(localStorage.getItem('JMT_M_gemini') || '').trim();
        if (u && /gemini/i.test(u)) list.push(u);
      }
    } catch (e) {}
    if (list.indexOf(GEMINI_MODEL) < 0) list.push(GEMINI_MODEL);
    return list;
  }

  /* ---------- 1. تفكيك المنهج والعزل الصارم 100% ---------- */
  function getUnextractedLectures(data, subject) {
    var targetKey = _normalizeSubject(subject);
    if (!targetKey || !data || !Array.isArray(data.lectures)) return [];
    return data.lectures.filter(function (l) {
      if (!l || _normalizeSubject(l.subject) !== targetKey) return false;
      var txt = _extractLectureRawText(l);
      return !txt && Boolean(l.pdfId || l.img || l.pdfStoragePath);
    });
  }

  function sliceSubjectCurriculum(dataOrSubject, subjectOpt) {
    var data, subject;
    if (typeof dataOrSubject === 'string') {
      subject = dataOrSubject;
      data = (typeof getData === 'function') ? getData() : { lectures: [] };
    } else {
      data = dataOrSubject || { lectures: [] };
      subject = subjectOpt || '';
    }
    var targetKey = _normalizeSubject(subject);
    if (!targetKey) return [];

    var filtered = (Array.isArray(data.lectures) ? data.lectures : []).filter(function (l) {
      return l && _normalizeSubject(l.subject) === targetKey;
    });

    filtered.sort(function (a, b) {
      var oa = Number(a.order), ob = Number(b.order);
      if (Number.isFinite(oa) && Number.isFinite(ob) && oa !== ob) return oa - ob;
      var da = String(a.date || ''), db = String(b.date || '');
      if (da && db && da !== db) return da < db ? -1 : 1;
      return 0;
    });

    var units = [];
    filtered.forEach(function (lec, lecIdx) {
      var lecTitle = String(lec.title || ('المحاضرة ' + (lecIdx + 1))).trim();
      var lecId = String(lec.id || ('lec_' + _stableHashStr(targetKey + ':' + lecIdx + ':' + lecTitle)));
      var text = _extractLectureRawText(lec);
      if (!text) return;

      var pieces = _splitSentences(text);
      var chunks = [], cur = [], curWords = 0;

      pieces.forEach(function (p) {
        var pw = _countWords(p);
        if (cur.length && (curWords + pw > TARGET_MAX_WORDS || (curWords >= TARGET_MIN_WORDS && pw >= 80))) {
          chunks.push(cur.join('\n\n'));
          cur = [p]; curWords = pw;
        } else {
          cur.push(p); curWords += pw;
        }
      });
      if (cur.length) chunks.push(cur.join('\n\n'));

      if (chunks.length >= 2) {
        var lastWc = _countWords(chunks[chunks.length - 1]);
        var prevWc = _countWords(chunks[chunks.length - 2]);
        if (lastWc < 100 && prevWc + lastWc <= TARGET_MAX_WORDS + 120) {
          chunks[chunks.length - 2] = chunks[chunks.length - 2] + '\n\n' + chunks.pop();
        }
      }

      chunks.forEach(function (chunkText, uIdx) {
        var unitId = targetKey + '::' + lecId + '::u' + (uIdx + 1);
        units.push({
          id: unitId,
          subject: String(lec.subject || subject).trim(),
          subjectKey: targetKey,
          lectureId: lecId,
          lectureTitle: lecTitle,
          lectureNumber: lecIdx + 1,
          unitIndex: uIdx,
          totalInLecture: chunks.length,
          globalIndex: units.length,
          title: _pickUnitTitle(chunkText, lecTitle, uIdx, chunks.length),
          text: chunkText,
          wordCount: _countWords(chunkText),
          keyTerms: _extractKeyTerms(chunkText),
          formulas: _extractFormulas(chunkText)
        });
      });
    });

    return units;
  }

  /* ---------- 2. الذاكرة التعليمية الحية + FSRS-5 ---------- */
  function ensureMemory(data) {
    if (!data || typeof data !== 'object') data = { lectures: [] };
    if (!data.teacherMemory || typeof data.teacherMemory !== 'object') {
      data.teacherMemory = { version: 2, subjects: {}, dailyCrossSubjectLog: {}, activeSession: null };
    }
    var mem = data.teacherMemory;
    if (!mem.version || mem.version < 2) mem.version = 2;
    if (!mem.subjects || typeof mem.subjects !== 'object') mem.subjects = {};
    if (!mem.dailyCrossSubjectLog || typeof mem.dailyCrossSubjectLog !== 'object') mem.dailyCrossSubjectLog = {};
    /* تقليم السجل اليومي لحماية حجم التخزين والمزامنة */
    var dKeys = Object.keys(mem.dailyCrossSubjectLog).sort();
    while (dKeys.length > MAX_LOG_DAYS) delete mem.dailyCrossSubjectLog[dKeys.shift()];
    return mem;
  }

  function _emptySubjectMemory(subject, key) {
    return {
      subject: String(subject || '').trim(),
      subjectKey: key || '',
      lastStoppedUnitId: null,
      lastStoppedUnitTitle: '',
      lastStoppedIndex: 0,
      lastStoppedDate: '',
      completedUnits: {},
      weakPoints: [],
      fsrs: {},
      tomorrowUnitId: null,
      tomorrowUnitTitle: '',
      lastReviewedByUnit: {},
      sessions: []
    };
  }

  function getSubjectMemory(data, subject) {
    var mem = ensureMemory(data);
    var key = _normalizeSubject(subject);
    if (!key) return _emptySubjectMemory('', '');
    if (!mem.subjects[key]) mem.subjects[key] = _emptySubjectMemory(subject, key);
    else if (subject && !mem.subjects[key].subject) mem.subjects[key].subject = String(subject).trim();
    var sm = mem.subjects[key];
    if (!sm.completedUnits || typeof sm.completedUnits !== 'object') sm.completedUnits = {};
    if (!Array.isArray(sm.weakPoints)) sm.weakPoints = [];
    if (!sm.fsrs || typeof sm.fsrs !== 'object') sm.fsrs = {};
    if (!sm.lastReviewedByUnit || typeof sm.lastReviewedByUnit !== 'object') sm.lastReviewedByUnit = {};
    if (!Array.isArray(sm.sessions)) sm.sessions = [];
    return sm;
  }

  function _updateUnitFsrs(sm, unitId, rating, nowMs) {
    var f = _fsrs();
    if (!f || !unitId) return null;
    var cur = sm.fsrs[unitId] || f.createCard(unitId, nowMs);
    var updated = f.review(cur, rating, nowMs);
    sm.fsrs[unitId] = updated;
    return updated;
  }

  function getLowestRetentionUnit(data, subject, units, nowMs) {
    var f = _fsrs();
    var sm = getSubjectMemory(data, subject);
    if (!f || !units || !units.length) return null;
    var worst = null;
    units.forEach(function (u) {
      var card = sm.fsrs[u.id];
      if (!card || !card.reps) return;
      var r = f.predictRecall(card, nowMs);
      var needs = f.needsAmbush(card, nowMs, f.AMBUSH_THRESHOLD);
      if (needs && (!worst || r < worst.r || (card.examRisk && !worst.card.examRisk))) {
        worst = { unit: u, card: card, r: r, rPct: Math.round(r * 100) };
      }
    });
    return worst;
  }

  function recordCrossSubjectProgress(data, subject, entry, nowMs) {
    var mem = ensureMemory(data);
    var dk = (entry && entry.dateKey) || _dateKey(nowMs);
    if (!Array.isArray(mem.dailyCrossSubjectLog[dk])) mem.dailyCrossSubjectLog[dk] = [];
    var rec = {
      id: (entry && entry.id) || ('log_' + _stableHashStr(subject + ':' + (entry && entry.unitId || '') + ':' + (nowMs || Date.now()))),
      subject: String(subject || '').trim(),
      subjectKey: _normalizeSubject(subject),
      unitId: String((entry && entry.unitId) || ''),
      unitTitle: String((entry && entry.unitTitle) || ''),
      action: String((entry && entry.action) || 'mastered'),
      score: entry && entry.score != null ? Number(entry.score) : null,
      at: nowMs != null ? Number(nowMs) : Date.now()
    };
    var exists = mem.dailyCrossSubjectLog[dk].some(function (x) {
      return x && x.unitId && x.unitId === rec.unitId && x.action === rec.action;
    });
    if (!exists) mem.dailyCrossSubjectLog[dk].push(rec);
    return rec;
  }

  function getCrossSubjectSummary(data, dateKey, excludeSubject) {
    var mem = ensureMemory(data);
    var dk = dateKey || _dateKey();
    var exKey = excludeSubject ? _normalizeSubject(excludeSubject) : '';
    var list = Array.isArray(mem.dailyCrossSubjectLog[dk]) ? mem.dailyCrossSubjectLog[dk] : [];
    var filtered = exKey ? list.filter(function (x) { return x && x.subjectKey !== exKey; }) : list.slice();
    return {
      dateKey: dk,
      totalCount: list.length,
      items: filtered,
      allItems: list,
      text: filtered.length
        ? filtered.map(function (x) { return x.subject + ': ' + (x.unitTitle || 'وحدة') + (x.action === 'mastered' ? ' (مُتقنة)' : ' (قيد المراجعة)'); }).join('؛ ')
        : 'لا توجد وحدات منجزة في مواد أخرى اليوم بعد.'
    };
  }

  function getUnresolvedWeakPoints(data, subject) {
    return getSubjectMemory(data, subject).weakPoints.filter(function (w) { return w && !w.resolved; });
  }

  function recordWeakPoint(data, subject, wp, nowMs) {
    var sm = getSubjectMemory(data, subject);
    var key = _normalizeSubject(subject);
    var concept = String((wp && wp.concept) || (wp && wp.unitTitle) || 'نقطة تحتاج تثبيتاً').trim();
    var unitId = String((wp && wp.unitId) || '');
    var existing = sm.weakPoints.find(function (x) {
      return x && !x.resolved && (_normalizeSubject(x.concept) === _normalizeSubject(concept));
    });
    var nextDate = (wp && wp.nextAmbushDate) || _tomorrowKey(nowMs);
    var item;
    if (existing) {
      existing.hits = (existing.hits || 1) + 1;
      existing.reason = String((wp && wp.reason) || existing.reason || '');
      existing.question = String((wp && wp.question) || existing.question || '');
      existing.nextAmbushDate = nextDate;
      existing.updatedAt = nowMs != null ? Number(nowMs) : Date.now();
      item = existing;
    } else {
      item = {
        id: 'wp_' + _stableHashStr(key + ':' + unitId + ':' + concept + ':' + (nowMs || Date.now())),
        subject: String(subject || '').trim(),
        subjectKey: key,
        unitId: unitId,
        unitTitle: String((wp && wp.unitTitle) || '').trim(),
        concept: concept,
        question: String((wp && wp.question) || '').trim(),
        reason: String((wp && wp.reason) || 'وصلت للمستوى الثالث من التوضيح البديل.').trim(),
        hits: 1,
        addedAt: nowMs != null ? Number(nowMs) : Date.now(),
        nextAmbushDate: nextDate,
        resolved: false
      };
      sm.weakPoints.unshift(item);
      if (sm.weakPoints.length > MAX_WEAK_POINTS_PER_SUBJ) sm.weakPoints.length = MAX_WEAK_POINTS_PER_SUBJ;
    }
    if (unitId) _updateUnitFsrs(sm, unitId, 1, nowMs);
    return item;
  }

  function _resolveUnitPointers(units, sm) {
    if (!units.length) return { todayUnit: null, tomorrowUnit: null, completedCount: 0 };
    var completed = sm.completedUnits || {};
    var completedCount = units.filter(function (u) { return !!completed[u.id]; }).length;
    var todayUnit = null;
    if (sm.lastStoppedUnitId) {
      var prev = units.find(function (u) { return u.id === sm.lastStoppedUnitId; });
      if (prev && !completed[prev.id]) todayUnit = prev;
    }
    if (!todayUnit) todayUnit = units.find(function (u) { return !completed[u.id]; }) || units[units.length - 1];
    var nextIdx = todayUnit ? (todayUnit.globalIndex + 1) : 0;
    var tomorrowUnit = (nextIdx < units.length) ? units[nextIdx] : null;
    return { todayUnit: todayUnit, tomorrowUnit: tomorrowUnit, completedCount: completedCount };
  }

  function getCurriculumMap(data, subject, nowMs) {
    var units = sliceSubjectCurriculum(data, subject);
    var sm = getSubjectMemory(data, subject);
    var weak = getUnresolvedWeakPoints(data, subject);
    var ptrs = _resolveUnitPointers(units, sm);
    var f = _fsrs();
    var rSum = 0, rCount = 0;
    var items = units.map(function (u) {
      var comp = sm.completedUnits[u.id] || null;
      var card = sm.fsrs[u.id] || null;
      var r = (f && card && card.reps) ? f.predictRecall(card, nowMs) : null;
      if (r != null) { rSum += r; rCount++; }
      var unitWeak = weak.filter(function (w) { return w.unitId === u.id; }).length;
      var isRisk = unitWeak > 0 || (f && card && f.needsAmbush(card, nowMs));
      var status = isRisk ? 'risk' : (comp ? 'mastered' : ((ptrs.todayUnit && ptrs.todayUnit.id === u.id) ? 'current' : 'upcoming'));
      return {
        id: u.id,
        title: u.title,
        lectureTitle: u.lectureTitle,
        lectureNumber: u.lectureNumber,
        globalIndex: u.globalIndex,
        wordCount: u.wordCount,
        status: status,
        score: comp ? comp.score : null,
        retrievabilityPct: r != null ? Math.round(r * 100) : null,
        stabilityDays: card && card.s ? Math.round(card.s * 10) / 10 : null,
        weakCount: unitWeak
      };
    });
    return {
      subject: String(subject || '').trim(),
      totalUnits: units.length,
      completedCount: ptrs.completedCount,
      avgRetentionPct: rCount ? Math.round((rSum / rCount) * 100) : null,
      items: items
    };
  }

  function _getProfessorDnaFor(data, subject) {
    var dnaMap = data && data.os && data.os.professorDna;
    if (!dnaMap || typeof dnaMap !== 'object') return null;
    var targetKey = _normalizeSubject(subject);
    var keys = Object.keys(dnaMap);
    for (var i = 0; i < keys.length; i++) {
      if (_normalizeSubject(keys[i]) === targetKey) return dnaMap[keys[i]];
    }
    return null;
  }

  function _summarizeDna(dna) {
    if (!dna) return '';
    if (typeof dna === 'string') return dna.slice(0, 320);
    var parts = [];
    if (Array.isArray(dna.traps) && dna.traps.length) parts.push('أفخاخ متكررة: ' + dna.traps.slice(0, 3).join('، '));
    if (Array.isArray(dna.topics) && dna.topics.length) parts.push('موضوعات عالية الوزن: ' + dna.topics.slice(0, 3).map(function (t) { return typeof t === 'string' ? t : (t.name || t.title || ''); }).filter(Boolean).join('، '));
    if (Array.isArray(dna.patterns) && dna.patterns.length) parts.push('أنماط الأسئلة: ' + dna.patterns.slice(0, 3).join('، '));
    if (dna.summary) parts.push(String(dna.summary).slice(0, 180));
    return parts.join(' | ').slice(0, 380);
  }

  function getSubjectOverview(data, subject, nowMs) {
    var units = sliceSubjectCurriculum(data, subject);
    var sm = getSubjectMemory(data, subject);
    var weak = getUnresolvedWeakPoints(data, subject);
    var ptrs = _resolveUnitPointers(units, sm);
    var unextracted = getUnextractedLectures(data, subject);
    var lowestR = getLowestRetentionUnit(data, subject, units, nowMs);
    var map = getCurriculumMap(data, subject, nowMs);
    var dk = _dateKey(nowMs);
    var todayDone = (ensureMemory(data).dailyCrossSubjectLog[dk] || []).filter(function (x) {
      return x && x.subjectKey === _normalizeSubject(subject) && x.action === 'mastered';
    }).length;
    return {
      subject: String(subject || '').trim(),
      subjectKey: _normalizeSubject(subject),
      totalUnits: units.length,
      completedCount: ptrs.completedCount,
      pendingWeakCount: weak.length,
      weakPoints: weak,
      lowestRetention: lowestR ? { unitTitle: lowestR.unit.title, rPct: lowestR.rPct, examRisk: Boolean(lowestR.card.examRisk) } : null,
      avgRetentionPct: map.avgRetentionPct,
      hasProfessorDna: Boolean(_getProfessorDnaFor(data, subject)),
      unextractedCount: unextracted.length,
      lastStoppedUnitTitle: sm.lastStoppedUnitTitle || '',
      lastStoppedDate: sm.lastStoppedDate || '',
      todayUnit: ptrs.todayUnit,
      tomorrowUnit: ptrs.tomorrowUnit || (sm.tomorrowUnitTitle ? { title: sm.tomorrowUnitTitle, id: sm.tomorrowUnitId } : null),
      todayCompletedCount: todayDone,
      hasContent: units.length > 0
    };
  }

  function getBriefing(data, subjectsList, nowMs) {
    var dk = _dateKey(nowMs);
    var seen = {}, subjects = [];
    var pushUnique = function (s) {
      var k = _normalizeSubject(s);
      if (k && !seen[k]) { seen[k] = 1; subjects.push(String(s).trim()); }
    };
    (Array.isArray(subjectsList) ? subjectsList : []).forEach(pushUnique);
    if (data && Array.isArray(data.lectures)) data.lectures.forEach(function (l) { if (l && l.subject) pushUnique(l.subject); });

    var overviews = subjects.map(function (s) { return getSubjectOverview(data, s, nowMs); });
    var todayLog = getCrossSubjectSummary(data, dk, '');
    var lastSubj = overviews
      .filter(function (o) { return o.lastStoppedUnitTitle; })
      .sort(function (a, b) { return String(b.lastStoppedDate).localeCompare(String(a.lastStoppedDate)); })[0] || null;
    var priority = overviews.slice().sort(function (a, b) {
      return (b.pendingWeakCount - a.pendingWeakCount) ||
             (Number(Boolean(b.lowestRetention)) - Number(Boolean(a.lowestRetention))) ||
             (Number(b.hasContent) - Number(a.hasContent)) ||
             (a.completedCount - b.completedCount);
    })[0] || null;

    var parts = [];
    if (lastSubj) parts.push('توقّفت مؤخّراً في ' + lastSubj.subject + ' عند «' + lastSubj.lastStoppedUnitTitle + '».');
    if (todayLog.totalCount > 0) parts.push('أنجزت اليوم ' + todayLog.totalCount + (todayLog.totalCount === 1 ? ' وحدة' : (todayLog.totalCount === 2 ? ' وحدتين' : ' وحدات')) + ' عبر موادك.');
    else parts.push('لم تُختم أي وحدة اليوم بعد.');
    if (priority && priority.lowestRetention) {
      parts.push('تنبيه مراجعة: «' + priority.lowestRetention.unitTitle + '» في ' + priority.subject + ' (استرجاع ' + priority.lowestRetention.rPct + '%).');
    } else if (priority && priority.hasContent) {
      parts.push('أولويتك الآن: ' + priority.subject + (priority.pendingWeakCount > 0 ? (' (' + priority.pendingWeakCount + (priority.pendingWeakCount === 1 ? ' نقطة مراجعة' : ' نقاط مراجعة') + ').') : '.'));
    } else if (!overviews.length) {
      parts.push('أضف أول مادة ومحاضرة ليبدأ المعلّم ببناء منهجك الكامل.');
    }

    return {
      dateKey: dk,
      headline: priority && priority.hasContent ? ('أولويتك الآن: ' + priority.subject) : 'مستعد لبدء أول حصة',
      summary: parts.join(' '),
      lastStopped: lastSubj,
      todayCompletedCount: todayLog.totalCount,
      prioritySubject: priority ? priority.subject : '',
      overviews: overviews,
      activeSession: ensureMemory(data).activeSession || null
    };
  }

  function mergeMemory(currentMem, incomingMem) {
    var out = { version: 2, subjects: {}, dailyCrossSubjectLog: {}, activeSession: null };
    var cur = (currentMem && typeof currentMem === 'object') ? currentMem : {};
    var inc = (incomingMem && typeof incomingMem === 'object') ? incomingMem : {};
    var sKeys = Object.keys(Object.assign({}, inc.subjects || {}, cur.subjects || {}));
    sKeys.forEach(function (k) {
      var a = (cur.subjects && cur.subjects[k]) || {};
      var b = (inc.subjects && inc.subjects[k]) || {};
      var wpSeen = {}, wpMerged = [];
      (a.weakPoints || []).concat(b.weakPoints || []).forEach(function (w) {
        if (!w) return;
        var wk = w.id || (_normalizeSubject(w.concept) + ':' + (w.unitId || ''));
        if (wpSeen[wk]) return;
        wpSeen[wk] = 1; wpMerged.push(w);
      });
      var mergedFsrs = Object.assign({}, b.fsrs || {});
      Object.keys(a.fsrs || {}).forEach(function (uid) {
        var fc = a.fsrs[uid], fi = mergedFsrs[uid];
        if (!fi || (Number(fc.lastReview) || 0) >= (Number(fi.lastReview) || 0)) mergedFsrs[uid] = fc;
      });
      out.subjects[k] = {
        subject: a.subject || b.subject || k,
        subjectKey: k,
        lastStoppedUnitId: a.lastStoppedUnitId || b.lastStoppedUnitId || null,
        lastStoppedUnitTitle: a.lastStoppedUnitTitle || b.lastStoppedUnitTitle || '',
        lastStoppedIndex: Math.max(Number(a.lastStoppedIndex) || 0, Number(b.lastStoppedIndex) || 0),
        lastStoppedDate: (String(a.lastStoppedDate || '') >= String(b.lastStoppedDate || '')) ? (a.lastStoppedDate || '') : (b.lastStoppedDate || ''),
        completedUnits: Object.assign({}, b.completedUnits || {}, a.completedUnits || {}),
        weakPoints: wpMerged.slice(0, MAX_WEAK_POINTS_PER_SUBJ),
        fsrs: mergedFsrs,
        tomorrowUnitId: a.tomorrowUnitId || b.tomorrowUnitId || null,
        tomorrowUnitTitle: a.tomorrowUnitTitle || b.tomorrowUnitTitle || '',
        lastReviewedByUnit: Object.assign({}, b.lastReviewedByUnit || {}, a.lastReviewedByUnit || {}),
        sessions: (a.sessions || []).concat(b.sessions || []).slice(-MAX_SESSIONS_PER_SUBJ)
      };
    });
    var dKeys = Object.keys(Object.assign({}, inc.dailyCrossSubjectLog || {}, cur.dailyCrossSubjectLog || {})).sort().slice(-MAX_LOG_DAYS);
    dKeys.forEach(function (dk) {
      var seen = {}, merged = [];
      ((cur.dailyCrossSubjectLog && cur.dailyCrossSubjectLog[dk]) || []).concat((inc.dailyCrossSubjectLog && inc.dailyCrossSubjectLog[dk]) || []).forEach(function (e) {
        if (!e) return;
        var eid = e.id || (e.subjectKey + ':' + e.unitId + ':' + e.action);
        if (seen[eid]) return;
        seen[eid] = 1; merged.push(e);
      });
      out.dailyCrossSubjectLog[dk] = merged;
    });
    out.activeSession = cur.activeSession || inc.activeSession || null;
    return out;
  }

  /* ---------- 3. محلل JSON الدفاعي + تعقيم LaTeX قبل JSON.parse ---------- */
  function _sanitizeLatexJson(raw) {
    if (root.MathRender && typeof root.MathRender.sanitizeLatexJsonText === 'function') {
      return root.MathRender.sanitizeLatexJsonText(raw);
    }
    var s = String(raw || '').trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    var out = '', inStr = false, i = 0;
    while (i < s.length) {
      var ch = s[i];
      if (!inStr) { out += ch; if (ch === '"') inStr = true; i++; continue; }
      if (ch === '"') { out += ch; inStr = false; i++; continue; }
      if (ch === '\\' && i + 1 < s.length) {
        var nx = s[i + 1];
        if (nx === '\\') { out += '\\\\'; i += 2; continue; }
        if (nx === '"' || nx === '/') { out += ch + nx; i += 2; continue; }
        if (nx === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) { out += s.slice(i, i + 6); i += 6; continue; }
        if (LATEX_START_RE.test(s.slice(i + 1, i + 26))) { out += '\\\\' + nx; i += 2; continue; }
        if (nx === 'n' || nx === 'r' || nx === 't') { out += ch + nx; i += 2; continue; }
        out += '\\\\' + nx; i += 2; continue;
      }
      if (ch === '\n') { out += '\\n'; i++; continue; }
      if (ch === '\r') { out += '\\r'; i++; continue; }
      if (ch === '\t') { out += '\\t'; i++; continue; }
      out += ch; i++;
    }
    return out;
  }

  function safeParseJson(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    var s = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    if (!s) return null;

    /* تعقيم شرطات LaTeX المفردة قبل JSON.parse لتفادي التحويل الصامت إلى \x0c/\x08/\t */
    if (/\\(?!(?:["\\/nrt]|u[0-9a-fA-F]{4}))/.test(s) || new RegExp('\\\\(?:' + LATEX_CMDS + ')(?![A-Za-z])').test(s)) {
      try { return JSON.parse(_sanitizeLatexJson(s)); } catch (ePre) {}
    }
    try { return JSON.parse(s); } catch (e0) {}
    try { return JSON.parse(_sanitizeLatexJson(s)); } catch (e1) {}

    var firstBrace = s.search(/[{\[]/);
    if (firstBrace >= 0) {
      var open = s[firstBrace], close = open === '{' ? '}' : ']';
      var depth = 0, inStr = false, escCh = false;
      for (var i = firstBrace; i < s.length; i++) {
        var c = s[i];
        if (inStr) {
          if (escCh) escCh = false;
          else if (c === '\\') escCh = true;
          else if (c === '"') inStr = false;
          continue;
        }
        if (c === '"') { inStr = true; continue; }
        if (c === open) depth++;
        else if (c === close) {
          depth--;
          if (depth === 0) {
            var cand = s.slice(firstBrace, i + 1).replace(/,\s*([}\]])/g, '$1');
            try { return JSON.parse(_sanitizeLatexJson(cand)); } catch (e2) {}
            try { return JSON.parse(cand); } catch (e3) { break; }
          }
        }
      }
    }
    return null;
  }

  function assembleContextBundle(data, subject, unit, stage, nowMs) {
    var key = _normalizeSubject(subject);
    var weak = getUnresolvedWeakPoints(data, subject).slice(0, 3);
    var legacyErrors = (Array.isArray(data && data.errorLog) ? data.errorLog : [])
      .filter(function (e) { return e && _normalizeSubject(e.subject) === key; })
      .slice(-3);
    var cross = getCrossSubjectSummary(data, _dateKey(nowMs), subject);
    var dna = _summarizeDna(_getProfessorDnaFor(data, subject));
    return {
      subject: String(subject || '').trim(),
      subjectKey: key,
      stage: stage || 'teach',
      unitId: unit ? unit.id : '',
      unitTitle: unit ? unit.title : '',
      lectureTitle: unit ? unit.lectureTitle : '',
      lectureNumber: unit ? unit.lectureNumber : 0,
      unitText: unit ? String(unit.text || '').slice(0, 3200) : '',
      keyTerms: unit ? (unit.keyTerms || []) : [],
      formulas: unit ? (unit.formulas || []) : [],
      pastExamsInsights: dna,
      recentWeakPoints: weak.map(function (w) { return { concept: w.concept, reason: w.reason, question: w.question }; }),
      recentErrors: legacyErrors.map(function (e) { return { q: String(e.q || e.question || '').slice(0, 120), note: String(e.note || e.correct || '').slice(0, 120) }; }),
      crossSubjectToday: cross.text
    };
  }

  async function _invokeScheduled(fn, idempotencyKey) {
    var sched = root.RequestScheduler || (root.JMT && root.JMT.LLM && root.JMT.LLM.RequestScheduler);
    if (sched && typeof sched.enqueue === 'function') {
      return sched.enqueue(fn, { priority: 'user_interactive', idempotencyKey: idempotencyKey || '' });
    }
    return fn();
  }

  async function _callGeminiJson(systemPrompt, userParts, maxTokens, idemKey) {
    if (!_isOnline()) {
      return { ok: false, offline: true, reason: 'لا يوجد اتصال بالإنترنت — يعمل المعلّم الآن بالمحتوى المحلي المحفوظ.' };
    }
    var apiKey = _getGeminiKey();
    if (!apiKey) {
      /* محاولة بوابة Supabase السحابية إن كانت مفعّلة للمستخدم السحابي (نص فقط) */
      var useGw = false;
      try { useGw = typeof localStorage !== 'undefined' && localStorage.getItem('JMT_USE_GATEWAY') === '1'; } catch (e) {}
      var hasAudio = Array.isArray(userParts) && userParts.some(function (p) { return p && p.inlineData; });
      if (useGw && !hasAudio && typeof sb !== 'undefined' && sb && typeof STATE !== 'undefined' && STATE.user && !STATE.user.localOnly) {
        try {
          var gwText = userParts.map(function (p) { return p.text || ''; }).join('\n');
          var gwRes = await _invokeScheduled(function () {
            return sb.functions.invoke('ai-gateway', {
              body: {
                task: 'teacher_json',
                messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: gwText }],
                temperature: 0.35,
                max_tokens: maxTokens || 2048
              }
            });
          }, idemKey);
          if (!gwRes.error && gwRes.data && gwRes.data.content) {
            var gwParsed = safeParseJson(gwRes.data.content);
            if (gwParsed) return { ok: true, model: gwRes.data.model_used || 'ai-gateway', data: gwParsed, raw: gwRes.data.content };
          }
        } catch (ge) {}
      }
      return { ok: false, noKey: true, reason: 'مفتاح Gemini غير مضاف — أضف المفتاح من «حسابي» أو تابع بالوضع المحلي.' };
    }

    var models = _getGeminiModels();
    var lastErr = '';
    for (var mi = 0; mi < models.length; mi++) {
      var model = models[mi];
      var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
      var payload = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: userParts }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: maxTokens || 2048,
          responseMimeType: 'application/json'
        }
      };
      var result = await _invokeScheduled(async function () {
        var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { ctl.abort(); }, 35000) : null;
        try {
          var res = await fetch(endpoint, {
            method: 'POST',
            signal: ctl ? ctl.signal : undefined,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (timer) clearTimeout(timer);
          var json = await res.json().catch(function () { return {}; });
          if (!res.ok) return { ok: false, status: res.status, reason: (json && json.error && json.error.message) || ('HTTP ' + res.status) };
          var parts = (((json.candidates || [])[0] || {}).content || {}).parts;
          var raw = Array.isArray(parts) ? parts.map(function (p) { return p.text || ''; }).join('\n') : '';
          var parsed = safeParseJson(raw);
          if (!parsed) return { ok: false, parseError: true, raw: raw, reason: 'تعذّر تحليل استجابة JSON المنظمة.' };
          return { ok: true, model: model, data: parsed, raw: raw };
        } catch (e) {
          if (timer) clearTimeout(timer);
          return { ok: false, offline: !_isOnline(), reason: (e && e.name === 'AbortError') ? 'انتهت مهلة الاتصال بـ Gemini.' : 'تعذّر الوصول إلى Gemini حالياً.' };
        }
      }, idemKey ? (idemKey + ':' + model) : '');

      if (result.ok) return result;
      lastErr = result.reason || '';
      if (result.offline || (result.status && result.status !== 404 && result.status !== 400)) break;
    }
    return { ok: false, offline: !_isOnline(), reason: lastErr || 'تعذّر الاتصال بـ Gemini.' };
  }

  /* ---------- بدائل محلية ذكية ونظيفة (موزّعة الخيارات + بلا تكرار) ---------- */
  function _unitSentences(unit) {
    var txt = String((unit && unit.text) || '').replace(/\r\n/g, '\n');
    return txt.split(/(?<=[.!؟؛])\s+|\n+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 16; });
  }

  function _cleanMermaidLabel(s) {
    return String(s || '').replace(/["'\[\]()<>{};:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 32);
  }

  function _buildLocalAmbush(unit, weakList, targetInfo) {
    var wp = (weakList && weakList[0]) || null;
    var srcUnit = (targetInfo && targetInfo.unit) || unit;
    var concept = wp ? wp.concept : ((srcUnit && srcUnit.keyTerms && srcUnit.keyTerms[0]) || (srcUnit && srcUnit.title) || 'الفكرة السابقة');
    var prompt = (wp && wp.question)
      ? wp.question
      : ('كمين استرجاع' + (targetInfo && targetInfo.rPct != null ? (' (احتمال التذكّر ' + targetInfo.rPct + '%)') : '') + ': ما المبدأ الأساسي المرتبط بـ «' + concept + '» في «' + ((srcUnit && srcUnit.title) || 'الوحدة السابقة') + '»؟');
    var rawOpts = [
      'ينطبق المفهوم وفق شروط وحدود القاعدة الأساسية الواردة في الوحدة.',
      'ينطبق المفهوم دائماً بصورة مطلقة دون أي شروط أو استثناءات.',
      'لا توجد علاقة بين هذا المفهوم وتطبيقات الوحدة الحالية.'
    ];
    var shuf = _shuffleOptions(rawOpts, 0, 'amb:' + concept + ':' + (srcUnit ? srcUnit.id : ''));
    return {
      source: 'local',
      concept: concept,
      weakPointId: wp ? wp.id : '',
      targetUnitId: srcUnit ? srcUnit.id : '',
      targetUnitTitle: srcUnit ? srcUnit.title : '',
      retrievabilityPct: targetInfo ? targetInfo.rPct : null,
      question: prompt,
      options: shuf.options,
      correctIndex: shuf.correctIndex,
      modelAnswer: (wp && wp.reason) ? wp.reason : 'تذكّر العلاقة الأساسية وشروطها كما وردت في نص الوحدة السابقة.',
      trapNote: 'تحقّق من الشرط الأساسي قبل التعميم.'
    };
  }

  function _buildLocalTeach(unit, dnaText) {
    var sents = _unitSentences(unit);
    var summary = sents.length ? sents[0].slice(0, 220) : ('تتناول هذه الوحدة مفهوم «' + (unit ? unit.title : 'الدرس') + '» كما ورد في محاضرتك.');
    /* منع تكرار الجملة الأولى بين summary و bullets[0] */
    var bullets = sents.length >= 2
      ? sents.slice(1, 6).map(function (s) { return s.slice(0, 220); })
      : ['اربط العلاقة الأساسية في هذه الوحدة بشروط تطبيقها المباشر قبل الانتقال للتمارين.'];
    var terms = (unit && unit.keyTerms && unit.keyTerms.length) ? unit.keyTerms : ['الفكرة الأساسية', 'الشرط', 'التطبيق'];
    var n1 = _cleanMermaidLabel(unit ? unit.title : 'الوحدة');
    var n2 = _cleanMermaidLabel(terms[0] || 'المفهوم');
    var n3 = _cleanMermaidLabel(terms[1] || 'الشرط');
    var n4 = _cleanMermaidLabel(terms[2] || 'التطبيق');
    var mermaid = 'flowchart TD\n' +
      '  A["' + n1 + '"] --> B["' + n2 + '"]\n' +
      '  B --> C["' + n3 + '"]\n' +
      '  C --> D["' + n4 + '"]';
    return {
      source: 'local',
      title: unit ? unit.title : 'شرح الوحدة',
      summary: summary,
      bullets: bullets,
      formulas: (unit && unit.formulas) ? unit.formulas.slice(0, 3) : [],
      mermaid: mermaid,
      analogy: 'تخيّل «' + (terms[0] || 'المفهوم') + '» كآلية قياس دقيقة: تعطي نتيجة صحيحة متى احترمت شروطها، وتفشل عند تجاهل أي معطى رئيسي.',
      microCheck: {
        question: 'تحقّق سريع: ما الشرط الأهم لتطبيق «' + (terms[0] || (unit ? unit.title : 'المفهوم')) + '»؟',
        answer: summary
      },
      examTrap: 'نقطة فخ امتحاني متوقعة: راجع التمييز الدقيق بين «' + (terms[0] || 'المصطلح') + '» وشروط تطبيقه' + (dnaText ? (' — مستند أيضاً إلى أنماط الدورات السابقة.') : ' في أسئلة التعليل والمقارنة.'),
      dnaNote: dnaText || ''
    };
  }

  function _buildLocalPractice(unit) {
    var sents = _unitSentences(unit);
    var terms = (unit && unit.keyTerms && unit.keyTerms.length) ? unit.keyTerms : ['المفهوم الأساسي', 'القاعدة', 'الشرط', 'النتيجة'];
    var cards = [];
    var levels = ['سؤال فهم', 'سؤال فخ', 'سؤال تطبيق', 'سؤال تحليل'];
    var count = Math.min(4, Math.max(3, sents.length));
    for (var i = 0; i < count; i++) {
      var st = sents[i % Math.max(1, sents.length)] || ('قاعدة «' + (unit ? unit.title : '') + '».');
      var t = terms[i % terms.length] || 'المفهوم';
      var correctTxt = st.slice(0, 125);
      var q, rawOpts, exp, hint1, step2;
      if (i === 0) {
        q = 'وفقاً لنص الوحدة، أي عبارة تصف «' + t + '» بدقة؟';
        rawOpts = [
          correctTxt,
          'هو مفهوم منفصل تماماً لا يرتبط ببقية معطيات «' + (unit ? unit.title : 'الوحدة') + '».',
          'يعمل عكس القاعدة الواردة في المحاضرة دون أي شرط.'
        ];
        exp = 'الصياغة الصحيحة مستندة مباشرةً إلى نص الوحدة: ' + correctTxt;
        hint1 = 'اربط «' + t + '» بمثاله العملي: القاعدة تصف علاقة محددة وليست نفياً مطلقاً.';
        step2 = ['الخطوة 1: حدّد الفكرة المحورية حول «' + t + '» في نص الوحدة.', 'الخطوة 2: استبعد الخيارات التي تنفي العلاقة أو تعاكس النص، واختر الأدق.'];
      } else if (i === 1) {
        q = 'انتبه للفخ الامتحاني: ما الخطأ الشائع عند التعامل مع «' + t + '»؟';
        rawOpts = [
          'تطبيق القاعدة حرفياً مع إغفال شروطها أو حدودها.',
          'التحقّق من المعطيات الأساسية قبل البدء بالحل.',
          'ربط النتيجة بالوحدة القياسية أو السياق الصحيح.'
        ];
        exp = 'الخطأ الأكثر تكراراً حول «' + t + '» هو التعميم دون فحص شروط النص: ' + correctTxt;
        hint1 = 'تخيّل أداة قياس: هل تعطي نتيجة سليمة إذا أهملت شرط تشغيلها؟';
        step2 = ['الخطوة 1: قارن بين السلوك المتسرّع والسلوك المنهجي عند الحل.', 'الخطوة 2: اختر الخيار الذي يمثّل خطأً فعلياً لا خطوة سليمة.'];
      } else {
        q = 'تطبيق مباشر على «' + (unit ? unit.title : 'الوحدة') + '»: أي استنتاج ينسجم مع النص التالي؟\n«' + correctTxt + '»';
        rawOpts = [
          'الالتزام بالعلاقة الواردة في العبارة عند تفسير الحالة.',
          'تجاهل العلاقة وتغيير القاعدة دون مبرر علمي.',
          'افتراض ثبات النتيجة مهما تغيّرت المعطيات.'
        ];
        exp = 'الاستنتاج المنطقي يرتكز على النص الأصلي: ' + correctTxt;
        hint1 = 'فكّر في العبارة كسبب ونتيجة: إذا ثبّتنا السبب كما هو، فما النتيجة المنسجمة؟';
        step2 = ['الخطوة 1: حدّد العلاقة الرئيسية داخل العبارة المقتبسة.', 'الخطوة 2: طابق كل خيار مع هذه العلاقة لاختيار الاستنتاج السليم.'];
      }
      var shuf = _shuffleOptions(rawOpts, 0, (unit ? unit.id : '') + ':c' + i + ':' + t);
      cards.push({
        id: 'p_' + i + '_' + _stableHashStr(correctTxt),
        level: levels[i] || 'سؤال تطبيق',
        kind: 'mcq',
        concept: t,
        question: q,
        options: shuf.options,
        correctIndex: shuf.correctIndex,
        explanation: exp,
        hint1: hint1,
        step2: step2
      });
    }
    return { source: 'local', cards: cards };
  }

  function _buildLocalRescue(level, context) {
    var concept = (context && context.concept) || (context && context.unitTitle) || 'هذا المفهوم';
    var baseAns = (context && context.explanation) || (context && context.modelAnswer) || 'ارجع إلى الصياغة الدقيقة في نص الوحدة.';
    if (level === 1) {
      return {
        source: 'local', level: 1,
        title: 'توضيح بديل — المستوى 1',
        whyWrong: 'إجابتك وقعت في تعميم أو خلط حول «' + concept + '».',
        analogy: (context && context.hint1) || ('فكّر في «' + concept + '» كقفلٍ ومفتاح: الفكرة لا تنطبق إلا عندما تتطابق شروطها مع المعطى تماماً.'),
        prompt: 'أعد المحاولة الآن بناءً على هذا التشبيه دون استعجال.'
      };
    }
    if (level === 2) {
      return {
        source: 'local', level: 2,
        title: 'تفكيك إلى خطوتين — المستوى 2',
        steps: (context && Array.isArray(context.step2) && context.step2.length === 2)
          ? context.step2
          : ['الخطوة 1: حدّد الشرط الأساسي أو المعطى المباشر لـ «' + concept + '».', 'الخطوة 2: طبّق الشرط على الخيارات واستبعد ما يناقضه.'],
        prompt: 'استنتج الإجابة بنفسك من الخطوتين أعلاه ثم أعد الاختيار.'
      };
    }
    return {
      source: 'local', level: 3,
      title: 'الحل التشريحي الكامل — المستوى 3',
      fullSolution: baseAns,
      takeaway: 'تم تسجيل «' + concept + '» تلقائياً في نقاط المراجعة وتحديث جدول FSRS-5 ليظهر في كمين الغد.',
      recordedWeakPoint: true
    };
  }

  function _buildLocalDefendPrompt(unit) {
    var t = (unit && unit.title) || 'الوحدة';
    var k = (unit && unit.keyTerms && unit.keyTerms.slice(0, 2).join(' و')) || t;
    return {
      source: 'local',
      prompt: 'دافع عن فهمك للوحدة «' + t + '» في جملتين أو ثلاث جمل واضحة (كتابةً أو بصوتك): ما الفكرة المحورية حول ' + k + ' وما الخطأ الذي يجب تجنّبه؟',
      rubric: (unit && unit.keyTerms && unit.keyTerms.slice(0, 4)) || []
    };
  }

  /* مسار مستقل للسؤال السريع (QA) — لا يتّهم الطالب بالخطأ أبداً */
  async function askQuickQuestion(data, session, question) {
    var q = String(question || '').trim();
    var unit = session && session.unit;
    if (!q || !unit) return { ok: false, answer: 'اكتب سؤالك بوضوح لأجيبك مباشرة من الوحدة.' };
    var localAnswer = function () {
      var qTokens = Object.keys(_contentWordSet(q));
      var sents = _unitSentences(unit);
      var best = null, bestScore = 0;
      sents.forEach(function (st) {
        var stSet = _contentWordSet(st);
        var sc = qTokens.filter(function (tk) { return !!stSet[tk]; }).length;
        if (sc > bestScore) { bestScore = sc; best = st; }
      });
      return {
        ok: true, source: 'local',
        answer: best ? ('بحسب نص الوحدة الحالية: ' + best) : ('من ملخّص هذه الوحدة: ' + ((session.teachData && session.teachData.summary) || unit.title)),
        tip: 'اتصل بالإنترنت مع مفتاح Gemini للحصول على تحليل أوسع لهذا السؤال.'
      };
    };
    if (!_isOnline() || !_getGeminiKey()) return localAnswer();
    var ctx = assembleContextBundle(data, session.subject, unit, 'qa');
    var sysPrompt = 'أنت معلّم جامعي تجيب سؤال الطالب مباشرة وباختصار ودقة علمية من سياق الوحدة الحالية فقط (' + ctx.subject + '). لا تتهم الطالب بالخطأ ولا تستخدم مقدمات. أعد JSON فقط: {"answer":"","formula":"","tip":""}';
    var res = await _callGeminiJson(sysPrompt, [{ text: JSON.stringify({ question: q, context: ctx }) }], 900, 'ts_qa:' + unit.id + ':' + _stableHashStr(q));
    if (!res.ok || !res.data || !res.data.answer) return localAnswer();
    return {
      ok: true, source: 'gemini',
      answer: String(res.data.answer || ''),
      formula: String(res.data.formula || ''),
      tip: String(res.data.tip || '')
    };
  }

  async function requestStagePayload(data, session, stage, extra) {
    var unit = session && session.unit;
    if (!unit) return { source: 'local', empty: true };
    var ctx = assembleContextBundle(data, session.subject, unit, stage);
    var weak = getUnresolvedWeakPoints(data, session.subject);

    var sysPrompt = 'أنت معلّم جامعي أكاديمي صارم ودقيق. أجب بصيغة JSON فقط بدون مقدمات أو حوار جانبي. حافظ على العزل التام للمادة الحالية (' + ctx.subject + '). استخدم معادلات LaTeX صحيحة بصيغة KaTeX ($...$ أو $$...$$) بمضاعفة الشرطة المائلة داخل JSON.' +
      (ctx.pastExamsInsights ? (' راعِ أنماط الدورات السابقة: ' + ctx.pastExamsInsights) : '');
    var userPrompt = '', localFn;

    if (stage === 'ambush') {
      userPrompt = 'صغ سؤال كمين واحد حاد لاختبار نقطة الضعف أو الوحدة المتراجعة. JSON مطلوب: {"question":"","options":["","",""],"correctIndex":0,"modelAnswer":"","trapNote":"","concept":""}\nالسياق:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalAmbush(unit, weak, null); };
    } else if (stage === 'teach') {
      userPrompt = 'اشرح الوحدة الحالية شرحاً مكثفاً ومنظماً مع تشبيه واقعي وسؤال تحقق سريع ومعادلات KaTeX ومخطط Mermaid flowchart TD وتنبيه فخ امتحاني. JSON مطلوب: {"title":"","summary":"","bullets":[""],"formulas":[""],"mermaid":"","analogy":"","microCheck":{"question":"","answer":""},"examTrap":""}\nالسياق:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalTeach(unit, ctx.pastExamsInsights); };
    } else if (stage === 'practice') {
      userPrompt = 'ولّد 4 تمارين حقيقية متدرجة الصعوبة (سؤال فهم، سؤال فخ، سؤال تطبيق، سؤال تحليل) من نص الوحدة فقط مع توزيع موضع الإجابة الصحيحة. JSON مطلوب: {"cards":[{"level":"","kind":"mcq","concept":"","question":"","options":["","",""],"correctIndex":1,"explanation":"","hint1":"","step2":["",""]}]}\nالسياق:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalPractice(unit); };
    } else if (stage === 'rescue') {
      var lv = (extra && extra.level) || 1;
      userPrompt = 'بروتوكول التوضيح البديل — المستوى ' + lv + ' من 3. ' +
        (lv === 1 ? 'ممنوع تكرار نفس الشرح أو كشف الحل؛ وضّح سبب الخطأ وقدّم تشبيهاً واقعياً.' :
         lv === 2 ? 'فكّك الفكرة إلى خطوتين صغيرتين متتاليتين دون كشف الجواب النهائي.' :
                    'قدّم الحل التشريحي الكامل للخطأ.') +
        ' JSON مطلوب: {"level":' + lv + ',"title":"","whyWrong":"","analogy":"","steps":["",""],"fullSolution":"","prompt":""}\nالسياق:\n' +
        JSON.stringify({ unit: ctx.unitTitle, text: ctx.unitText.slice(0, 1200), issue: extra || {} });
      localFn = function () { return _buildLocalRescue(lv, extra || {}); };
    } else {
      userPrompt = 'صغ سؤال دفاع نشط يطلب من الطالب تلخيص الوحدة أو الدفاع عن حلّه بـ 2–3 جمل. JSON مطلوب: {"prompt":"","rubric":[""]}\nالسياق:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalDefendPrompt(unit); };
    }

    if (!_isOnline() || !_getGeminiKey()) {
      var useGw = false;
      try { useGw = typeof localStorage !== 'undefined' && localStorage.getItem('JMT_USE_GATEWAY') === '1'; } catch (e) {}
      if (!useGw) return localFn();
    }
    var res = await _callGeminiJson(sysPrompt, [{ text: userPrompt }], stage === 'practice' ? 2400 : 1800, 'ts_stage:' + session.id + ':' + stage);
    if (!res.ok || !res.data || typeof res.data !== 'object') {
      var fb = localFn();
      fb.fallbackReason = res.reason || '';
      return fb;
    }
    var out = Object.assign({}, res.data, { source: 'gemini', model: res.model });
    if (stage === 'practice' && (!Array.isArray(out.cards) || out.cards.length < 2)) return _buildLocalPractice(unit);
    return out;
  }

  /* ---------- 4. تقييم الصوت والدفاع النصي الصارم ---------- */
  function _blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      if (!blob) { reject(new Error('EMPTY_AUDIO')); return; }
      if (typeof FileReader !== 'undefined') {
        var r = new FileReader();
        r.onloadend = function () {
          var s = String(r.result || '');
          var idx = s.indexOf(',');
          resolve(idx >= 0 ? s.slice(idx + 1) : s);
        };
        r.onerror = function () { reject(new Error('READ_FAILED')); };
        r.readAsDataURL(blob);
      } else reject(new Error('NO_FILEREADER'));
    });
  }

  function _strictVerdict(d, source) {
    var score = Math.max(0, Math.min(100, Math.round(Number(d.score) || 0)));
    var explicitPass = typeof d.passed === 'boolean' ? d.passed : (score >= 60);
    /* حكم صارم: يجب توافق التصريح بالنجاح مع الدرجة >= 60 */
    var passed = Boolean(explicitPass && score >= 60);
    return {
      ok: true, source: source,
      transcript: d.transcript ? String(d.transcript) : '',
      passed: passed, score: score,
      verdict: String(d.verdict || (passed ? 'فهم دقيق — اجتزت البوابة' : 'يحتاج توضيحاً أدق')),
      feedback: String(d.feedback || ''),
      missingPoints: Array.isArray(d.missingPoints) ? d.missingPoints : []
    };
  }

  async function evaluateAudioResponse(audioBlob, mimeType, context) {
    if (!_isOnline()) return { ok: false, offline: true, reason: 'لا يوجد اتصال بالإنترنت — اكتب إجابتك نصياً بدلاً من الصوت.' };
    if (!_getGeminiKey()) return { ok: false, noKey: true, reason: 'مفتاح Gemini غير مضاف — أضف المفتاح من «حسابي» أو أرسل إجابتك نصياً.' };
    var b64;
    try { b64 = await _blobToBase64(audioBlob); } catch (e) { return { ok: false, reason: 'تعذّرت قراءة المقطع الصوتي — جرّب الإجابة النصية.' }; }
    var cleanMime = String(mimeType || (audioBlob && audioBlob.type) || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    var sysPrompt = 'أنت معلّم جامعي صارم تسمع إجابة الطالب بأي لهجة عربية أو إنجليزية وتقيّم فهمه العلمي بدقة. أعد JSON فقط: {"transcript":"","passed":true,"score":80,"verdict":"","feedback":"","missingPoints":[""]}';
    var usrText = 'قيّم فهم الطالب بناءً على التسجيل الصوتي المرفق:\n' + JSON.stringify({
      subject: (context && context.subject) || '',
      unitTitle: (context && context.unitTitle) || '',
      prompt: (context && context.prompt) || '',
      keyTerms: (context && context.keyTerms) || [],
      excerpt: String((context && context.unitText) || '').slice(0, 1200)
    });
    var res = await _callGeminiJson(sysPrompt, [{ text: usrText }, { inlineData: { mimeType: cleanMime, data: b64 } }], 1024, '');
    if (!res.ok || !res.data) return { ok: false, offline: !!res.offline, noKey: !!res.noKey, reason: res.reason || 'تعذّر تقييم الصوت.' };
    return _strictVerdict(res.data, 'gemini-audio');
  }

  /* تقييم محلي صارم يرفض الكلام العشوائي وحشو الكلمات المفتاحية */
  function evaluateTextDefenseLocal(text, unit) {
    var s = String(text || '').trim();
    var wc = _countWords(s);
    var terms = (unit && Array.isArray(unit.keyTerms)) ? unit.keyTerms : [];
    if (wc < 8) {
      return {
        ok: true, source: 'local', passed: false, score: 25,
        verdict: 'الإجابة قصيرة جداً',
        feedback: 'اكتب 2–3 جمل واضحة (8 كلمات على الأقل) تشرح الفكرة المحورية والشرط الأساسي.',
        missingPoints: terms.slice(0, 2)
      };
    }

    var unitWords = _contentWordSet(((unit && unit.text) || '') + ' ' + ((unit && unit.title) || ''));
    var studentWords = _contentWordSet(s);
    var sKeys = Object.keys(studentWords);
    var overlap = sKeys.filter(function (k) { return !!unitWords[k]; });
    var matchedTerms = terms.filter(function (t) { return !!studentWords[_stripDiacritics(t).toLowerCase()]; });
    var uniqueRatio = sKeys.length ? (sKeys.length / wc) : 0;

    /* كشف حشو الكلمات المفتاحية أو العشوائية (وجود كلمات مفسّرة/روابط + تداخل مع نص الوحدة) */
    var fillerRe = /(كلام عشوا|اختبار فارغ|مجرد جمل|غير مفهوم|لا علاقه|لا علاقة|تست|تجربه|تجربة)/;
    var hasRelationCue = /(لان|لأن|حيث|عندما|اذا|إذا|يعني|يساوي|يربط|يؤدي|يتوقف|شرط|نتيجه|نتيجة|عكس|فرق|تزداد|تقل|يبقي|يبقى|يحافظ|يتناسب|therefore|because|when|means|equals)/i.test(_stripDiacritics(s));
    var hasRealSubstance = !fillerRe.test(_stripDiacritics(s)) && uniqueRatio >= 0.45 && overlap.length >= 2 && (hasRelationCue || matchedTerms.length >= 2 && overlap.length >= 4);

    if (!hasRealSubstance) {
      var miss = terms.filter(function (t) { return !studentWords[_stripDiacritics(t).toLowerCase()]; }).slice(0, 2);
      return {
        ok: true, source: 'local', passed: false,
        score: Math.min(54, 20 + overlap.length * 8),
        verdict: 'تحتاج الفكرة لتعليل أدق',
        feedback: 'تجنّب سرد الكلمات منفردة أو الكلام العام؛ اربط المفهوم بشرطه أو سببه في جملتين واضحتين' + (miss.length ? (' (مثل: ' + miss.join('، ') + ')') : '') + '.',
        missingPoints: miss
      };
    }

    var termRatio = terms.length ? Math.min(1, matchedTerms.length / Math.min(2, terms.length)) : Math.min(1, overlap.length / 4);
    var score = Math.min(96, Math.round(52 + termRatio * 28 + Math.min(12, overlap.length * 2) + (hasRelationCue ? 6 : 0)));
    var passed = score >= 60;
    var missing = terms.filter(function (t) { return !studentWords[_stripDiacritics(t).toLowerCase()]; }).slice(0, 2);
    return {
      ok: true, source: 'local', passed: passed, score: score,
      verdict: passed ? 'دفاع متماسك — تم اجتياز البوابة' : 'تحتاج الفكرة لتثبيت أدق',
      feedback: passed
        ? ('أحسنت ربط الأفكار الأساسية وتعليلها' + (matchedTerms.length ? (' (' + matchedTerms.slice(0, 3).join('، ') + ')') : '') + '.')
        : ('أضف توضيحاً حول: ' + (missing.join('، ') || 'الفكرة المحورية') + '.'),
      missingPoints: missing
    };
  }

  async function evaluateTextDefense(data, session, text) {
    var unit = session && session.unit;
    if (!_isOnline() || !_getGeminiKey()) return evaluateTextDefenseLocal(text, unit);
    var sysPrompt = 'أنت معلّم جامعي صارم تقيّم دفاع الطالب النصي عن فهمه للوحدة في جملتين أو ثلاث جمل. ارفض أي كلام عام أو حشو كلمات. أعد JSON فقط: {"passed":true,"score":80,"verdict":"","feedback":"","missingPoints":[""]}';
    var res = await _callGeminiJson(sysPrompt, [{
      text: JSON.stringify({
        subject: session.subject,
        unitTitle: unit ? unit.title : '',
        unitExcerpt: unit ? String(unit.text || '').slice(0, 1400) : '',
        studentDefense: String(text || '').slice(0, 1500)
      })
    }], 768, '');
    if (!res.ok || !res.data) return evaluateTextDefenseLocal(text, unit);
    return _strictVerdict(res.data, 'gemini');
  }

  /* ---------- 5. آلة البوابات الـ 5 + عزل rescueLevel لكل بطاقة + حفظ الجلسة ---------- */
  function saveSessionSnapshot(data, session) {
    var mem = ensureMemory(data);
    if (!session || session.stage === 'mastered') {
      mem.activeSession = null;
      return;
    }
    mem.activeSession = {
      id: session.id,
      subject: session.subject,
      subjectKey: session.subjectKey,
      unitId: session.unit && session.unit.id,
      unitTitle: session.unit && session.unit.title,
      stage: session.stage,
      ambushRequired: session.ambushRequired,
      ambushPassed: session.ambushPassed,
      ambushRescueLevel: session.ambushRescueLevel || 0,
      teachRescueLevel: session.teachRescueLevel || 0,
      practiceIndex: session.practiceIndex || 0,
      practiceDeck: (session.practiceDeck || []).map(function (c) {
        return {
          id: c.id, level: c.level, kind: c.kind, concept: c.concept, question: c.question,
          options: c.options, correctIndex: c.correctIndex, explanation: c.explanation,
          hint1: c.hint1, step2: c.step2, status: c.status, attempts: c.attempts,
          chosenIndex: c.chosenIndex, rescueLevel: c.rescueLevel || 0, resolvedByRescue: Boolean(c.resolvedByRescue)
        };
      }),
      ambushData: session.ambushData,
      teachData: session.teachData,
      defendData: session.defendData,
      resolvedWeakIds: (session.resolvedWeakIds || []).slice(),
      defenseText: session.defenseText || '',
      dateKey: session.dateKey,
      savedAt: Date.now()
    };
  }

  function restoreSession(data, snapshot) {
    var snap = snapshot || ensureMemory(data).activeSession;
    if (!snap || !snap.subject || !snap.unitId || snap.stage === 'mastered') return null;
    var units = sliceSubjectCurriculum(data, snap.subject);
    var unit = units.find(function (u) { return u.id === snap.unitId; });
    if (!unit) return null;
    var ptrs = _resolveUnitPointers(units, getSubjectMemory(data, snap.subject));
    return {
      id: snap.id || ('ts_res_' + _stableHashStr(snap.subject + ':' + unit.id)),
      subject: snap.subject,
      subjectKey: _normalizeSubject(snap.subject),
      unit: unit,
      totalUnits: units.length,
      tomorrowUnit: ptrs.tomorrowUnit ? { id: ptrs.tomorrowUnit.id, title: ptrs.tomorrowUnit.title } : null,
      stage: snap.stage || 'teach',
      ambushRequired: Boolean(snap.ambushRequired),
      ambushPassed: Boolean(snap.ambushPassed),
      ambushRescueLevel: Number(snap.ambushRescueLevel) || 0,
      teachRescueLevel: Number(snap.teachRescueLevel) || 0,
      rescueLevel: 0,
      rescueActive: false,
      rescueData: null,
      rescueTarget: null,
      ambushData: snap.ambushData || _buildLocalAmbush(unit, getUnresolvedWeakPoints(data, snap.subject), null),
      teachData: snap.teachData || _buildLocalTeach(unit, _summarizeDna(_getProfessorDnaFor(data, snap.subject))),
      practiceDeck: Array.isArray(snap.practiceDeck) && snap.practiceDeck.length ? snap.practiceDeck : _buildLocalPractice(unit).cards.map(function (c) {
        return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, rescueLevel: 0, resolvedByRescue: false });
      }),
      practiceIndex: Math.max(0, Number(snap.practiceIndex) || 0),
      defendData: snap.defendData || _buildLocalDefendPrompt(unit),
      defenseResult: null,
      defenseText: snap.defenseText || '',
      resolvedWeakIds: Array.isArray(snap.resolvedWeakIds) ? snap.resolvedWeakIds.slice() : [],
      startedAt: snap.savedAt || Date.now(),
      dateKey: snap.dateKey || _dateKey(),
      crossSubjectToday: getCrossSubjectSummary(data, snap.dateKey || _dateKey(), snap.subject).text
    };
  }

  function startSession(data, subject, opts) {
    opts = opts || {};
    var nowMs = opts.nowMs != null ? Number(opts.nowMs) : Date.now();
    var dk = _dateKey(nowMs);
    var units = sliceSubjectCurriculum(data, subject);
    if (!units.length) {
      return { ok: false, empty: true, subject: String(subject || '').trim(), reason: 'لا توجد محاضرات نصية لهذه المادة بعد.' };
    }
    var sm = getSubjectMemory(data, subject);
    var ptrs = _resolveUnitPointers(units, sm);
    var unit = opts.unitId ? (units.find(function (u) { return u.id === opts.unitId; }) || ptrs.todayUnit) : ptrs.todayUnit;
    var weak = getUnresolvedWeakPoints(data, subject);
    var decayed = getLowestRetentionUnit(data, subject, units, nowMs);
    var prevDayStop = Boolean((sm.lastStoppedUnitId && sm.lastStoppedUnitId !== unit.id && !opts.unitId) || (sm.lastStoppedDate && sm.lastStoppedDate !== dk));
    var needsAmbush = Boolean(!opts.skipAmbush && (weak.length > 0 || decayed || prevDayStop));
    var dnaText = _summarizeDna(_getProfessorDnaFor(data, subject));
    var initialStage = needsAmbush ? 'ambush' : 'teach';

    var session = {
      id: 'ts_' + _stableHashStr(subject + ':' + unit.id + ':' + nowMs),
      subject: String(subject || '').trim(),
      subjectKey: _normalizeSubject(subject),
      unit: unit,
      totalUnits: units.length,
      tomorrowUnit: ptrs.tomorrowUnit ? { id: ptrs.tomorrowUnit.id, title: ptrs.tomorrowUnit.title } : null,
      stage: initialStage,
      ambushRequired: needsAmbush,
      ambushPassed: !needsAmbush,
      ambushRescueLevel: 0,
      teachRescueLevel: 0,
      rescueLevel: 0,
      rescueActive: false,
      rescueData: null,
      rescueTarget: null,
      ambushData: _buildLocalAmbush(unit, weak, decayed),
      teachData: _buildLocalTeach(unit, dnaText),
      practiceDeck: _buildLocalPractice(unit).cards.map(function (c) {
        return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, rescueLevel: 0, resolvedByRescue: false });
      }),
      practiceIndex: 0,
      defendData: _buildLocalDefendPrompt(unit),
      defenseResult: null,
      defenseText: '',
      resolvedWeakIds: [],
      startedAt: nowMs,
      dateKey: dk,
      crossSubjectToday: getCrossSubjectSummary(data, dk, subject).text
    };

    sm.lastStoppedUnitId = unit.id;
    sm.lastStoppedUnitTitle = unit.title;
    sm.lastStoppedIndex = unit.globalIndex;
    sm.lastStoppedDate = dk;
    sm.lastReviewedByUnit[unit.id] = dk;
    if (ptrs.tomorrowUnit) {
      sm.tomorrowUnitId = ptrs.tomorrowUnit.id;
      sm.tomorrowUnitTitle = ptrs.tomorrowUnit.title;
    }
    saveSessionSnapshot(data, session);
    return { ok: true, session: session };
  }

  /* مستوى التوضيح البديل معزول لكل ورقة سؤال/مرحلة — لا يتسرب بين البطاقات! */
  function triggerRescue(data, session, opts) {
    opts = opts || {};
    var nowMs = opts.nowMs != null ? Number(opts.nowMs) : Date.now();
    if (!session || session.stage === 'mastered') return { ok: false };

    var card = (session.stage === 'practice' && opts.cardIndex != null) ? session.practiceDeck[opts.cardIndex] : null;
    var nextLv;
    if (card) {
      nextLv = Math.min(3, (Number(card.rescueLevel) || 0) + 1);
      card.rescueLevel = nextLv;
    } else if (session.stage === 'ambush') {
      nextLv = Math.min(3, (Number(session.ambushRescueLevel) || 0) + 1);
      session.ambushRescueLevel = nextLv;
    } else {
      nextLv = Math.min(3, (Number(session.teachRescueLevel) || 0) + 1);
      session.teachRescueLevel = nextLv;
    }

    session.rescueLevel = nextLv;
    session.rescueActive = true;
    session.rescueTarget = opts.target || session.stage;
    var context = {
      concept: opts.concept || (card ? card.concept : ((session.unit && session.unit.title) || session.subject)),
      unitId: (session.unit && session.unit.id) || '',
      unitTitle: (session.unit && session.unit.title) || '',
      explanation: opts.explanation || (card ? card.explanation : ((session.teachData && session.teachData.summary) || '')),
      modelAnswer: opts.modelAnswer || '',
      hint1: (card && card.hint1) || '',
      step2: opts.step2 || (card && card.step2) || null
    };
    var payload = _buildLocalRescue(nextLv, context);
    session.rescueData = payload;

    var wp = null;
    if (nextLv === 3) {
      wp = recordWeakPoint(data, session.subject, {
        unitId: context.unitId,
        unitTitle: context.unitTitle,
        concept: context.concept,
        question: opts.question || (card ? card.question : ''),
        reason: context.explanation || 'وصلت للمستوى الثالث من التوضيح البديل.'
      }, nowMs);
      if (card) {
        card.status = 'rescue_resolved';
        card.resolvedByRescue = true;
      }
      if (session.stage === 'ambush') session.ambushPassed = true;
    }
    saveSessionSnapshot(data, session);
    return { ok: true, level: nextLv, payload: payload, weakPoint: wp };
  }

  function triggerDontUnderstand(data, session, note, nowMs) {
    var cardIdx = (session && session.stage === 'practice') ? session.practiceIndex : null;
    var card = cardIdx != null ? session.practiceDeck[cardIdx] : null;
    return triggerRescue(data, session, {
      target: session ? session.stage : 'teach',
      concept: card ? card.concept : ((session && session.unit && session.unit.title) || ''),
      explanation: card ? card.explanation : ((session && session.teachData && session.teachData.summary) || ''),
      question: card ? card.question : (note || ''),
      step2: card ? card.step2 : null,
      cardIndex: cardIdx,
      nowMs: nowMs
    });
  }

  function dismissRescue(session) {
    if (!session) return;
    session.rescueActive = false;
  }

  function submitAmbushAnswer(data, session, isCorrectOrIndex, nowMs) {
    if (!session || session.stage !== 'ambush') return { ok: false, stage: session && session.stage };
    var ambush = session.ambushData || {};
    var passed = (typeof isCorrectOrIndex === 'boolean')
      ? isCorrectOrIndex
      : (Number(isCorrectOrIndex) === Number(ambush.correctIndex || 0));
    var sm = getSubjectMemory(data, session.subject);
    if (passed) {
      session.ambushPassed = true;
      session.ambushRescueLevel = 0;
      session.rescueActive = false;
      session.rescueLevel = 0;
      session.stage = 'teach';
      if (ambush.weakPointId) session.resolvedWeakIds.push(ambush.weakPointId);
      if (ambush.targetUnitId) _updateUnitFsrs(sm, ambush.targetUnitId, 3, nowMs);
      saveSessionSnapshot(data, session);
      return { ok: true, passed: true, stage: 'teach' };
    }
    var r = triggerRescue(data, session, {
      target: 'ambush',
      concept: ambush.concept || session.unit.title,
      explanation: ambush.modelAnswer || '',
      question: ambush.question || '',
      nowMs: nowMs
    });
    return { ok: true, passed: false, stage: 'ambush', rescue: r };
  }

  function advanceFromTeach(data, session) {
    if (!session || session.stage !== 'teach') return { ok: false, stage: session && session.stage };
    session.rescueActive = false;
    session.rescueLevel = 0;
    session.stage = 'practice';
    session.practiceIndex = 0;
    saveSessionSnapshot(data, session);
    return { ok: true, stage: 'practice' };
  }

  function answerPracticeCard(data, session, cardIndex, answerOrBool, nowMs) {
    if (!session || session.stage !== 'practice') return { ok: false, stage: session && session.stage };
    var card = session.practiceDeck[cardIndex];
    if (!card) return { ok: false, reason: 'CARD_NOT_FOUND' };
    card.attempts = (card.attempts || 0) + 1;
    var isCorrect = (typeof answerOrBool === 'boolean')
      ? answerOrBool
      : (Number(answerOrBool) === Number(card.correctIndex || 0));
    if (typeof answerOrBool === 'number') card.chosenIndex = answerOrBool;

    if (isCorrect) {
      card.status = 'correct';
      card.rescueLevel = 0;
      session.rescueActive = false;
      session.rescueLevel = 0;
      saveSessionSnapshot(data, session);
      return { ok: true, correct: true, card: card, allCleared: isPracticeCleared(session) };
    }
    card.status = 'wrong';
    var r = triggerRescue(data, session, {
      target: 'practice',
      concept: card.concept,
      explanation: card.explanation,
      question: card.question,
      step2: card.step2,
      cardIndex: cardIndex,
      nowMs: nowMs
    });
    return { ok: true, correct: false, card: card, rescue: r, allCleared: isPracticeCleared(session) };
  }

  function isPracticeCleared(session) {
    if (!session || !Array.isArray(session.practiceDeck) || !session.practiceDeck.length) return false;
    return session.practiceDeck.every(function (c) {
      return c.status === 'correct' || c.status === 'rescue_resolved';
    });
  }

  function advanceFromPractice(data, session) {
    if (!session || session.stage !== 'practice') return { ok: false, blocked: true, stage: session && session.stage };
    if (!isPracticeCleared(session)) {
      var remaining = session.practiceDeck.filter(function (c) { return c.status !== 'correct' && c.status !== 'rescue_resolved'; }).length;
      return { ok: false, blocked: true, remaining: remaining, reason: 'يجب إكمال جميع أوراق التمارين قبل فتح بوابة الدفاع.' };
    }
    session.rescueActive = false;
    session.rescueLevel = 0;
    session.stage = 'defend';
    saveSessionSnapshot(data, session);
    return { ok: true, stage: 'defend' };
  }

  function submitDefense(data, session, evalResult, nowMs) {
    if (!session || session.stage !== 'defend') return { ok: false, stage: session && session.stage };
    var dk = _dateKey(nowMs);
    session.defenseResult = evalResult;
    if (!evalResult || !evalResult.passed) {
      saveSessionSnapshot(data, session);
      return { ok: true, passed: false, stage: 'defend', result: evalResult };
    }
    session.stage = 'mastered';
    session.rescueActive = false;
    session.rescueLevel = 0;

    var sm = getSubjectMemory(data, session.subject);
    var hadRescue3 = (session.practiceDeck || []).some(function (c) { return c.resolvedByRescue; });
    var fsrsRating = hadRescue3 ? 2 : (Number(evalResult.score) >= 90 ? 4 : 3);
    var fsrsCard = _updateUnitFsrs(sm, session.unit.id, fsrsRating, nowMs);
    session.fsrsAfter = fsrsCard;

    sm.completedUnits[session.unit.id] = {
      completedAt: nowMs != null ? Number(nowMs) : Date.now(),
      dateKey: dk,
      score: Number(evalResult.score) || 80,
      defensePassed: true,
      source: evalResult.source || 'local'
    };
    sm.lastReviewedByUnit[session.unit.id] = dk;

    if (Array.isArray(session.resolvedWeakIds) && session.resolvedWeakIds.length) {
      sm.weakPoints.forEach(function (wp) {
        if (wp && session.resolvedWeakIds.indexOf(wp.id) >= 0) wp.resolved = true;
      });
    }

    var units = sliceSubjectCurriculum(data, session.subject);
    var ptrs = _resolveUnitPointers(units, sm);
    if (ptrs.todayUnit) {
      sm.lastStoppedUnitId = ptrs.todayUnit.id;
      sm.lastStoppedUnitTitle = ptrs.todayUnit.title;
      sm.lastStoppedIndex = ptrs.todayUnit.globalIndex;
      sm.lastStoppedDate = dk;
    }
    if (ptrs.tomorrowUnit) {
      sm.tomorrowUnitId = ptrs.tomorrowUnit.id;
      sm.tomorrowUnitTitle = ptrs.tomorrowUnit.title;
    } else {
      sm.tomorrowUnitId = null;
      sm.tomorrowUnitTitle = '';
    }
    sm.sessions.push({ id: session.id, unitId: session.unit.id, unitTitle: session.unit.title, dateKey: dk, score: Number(evalResult.score) || 80 });
    if (sm.sessions.length > MAX_SESSIONS_PER_SUBJ) sm.sessions.shift();

    recordCrossSubjectProgress(data, session.subject, {
      unitId: session.unit.id, unitTitle: session.unit.title, action: 'mastered', score: Number(evalResult.score) || 80, dateKey: dk
    }, nowMs);

    ensureMemory(data).activeSession = null;
    return { ok: true, passed: true, stage: 'mastered', nextUnit: ptrs.todayUnit, tomorrowUnit: ptrs.tomorrowUnit, fsrs: fsrsCard };
  }

  function canAdvanceToNextUnit(session) {
    return Boolean(session && session.stage === 'mastered');
  }

  var api = {
    GEMINI_MODEL: GEMINI_MODEL,
    STAGES: STAGES,
    TARGET_MIN_WORDS: TARGET_MIN_WORDS,
    TARGET_MAX_WORDS: TARGET_MAX_WORDS,
    normalizeSubject: _normalizeSubject,
    cleanArabicTerm: _cleanArabicTerm,
    sliceSubjectCurriculum: sliceSubjectCurriculum,
    getUnextractedLectures: getUnextractedLectures,
    getCurriculumMap: getCurriculumMap,
    ensureMemory: ensureMemory,
    getSubjectMemory: getSubjectMemory,
    getSubjectOverview: getSubjectOverview,
    getUnresolvedWeakPoints: getUnresolvedWeakPoints,
    getLowestRetentionUnit: getLowestRetentionUnit,
    recordWeakPoint: recordWeakPoint,
    recordCrossSubjectProgress: recordCrossSubjectProgress,
    getCrossSubjectSummary: getCrossSubjectSummary,
    getBriefing: getBriefing,
    mergeMemory: mergeMemory,
    assembleContextBundle: assembleContextBundle,
    safeParseJson: safeParseJson,
    askQuickQuestion: askQuickQuestion,
    requestStagePayload: requestStagePayload,
    evaluateAudioResponse: evaluateAudioResponse,
    evaluateTextDefense: evaluateTextDefense,
    evaluateTextDefenseLocal: evaluateTextDefenseLocal,
    saveSessionSnapshot: saveSessionSnapshot,
    restoreSession: restoreSession,
    startSession: startSession,
    triggerRescue: triggerRescue,
    triggerDontUnderstand: triggerDontUnderstand,
    dismissRescue: dismissRescue,
    submitAmbushAnswer: submitAmbushAnswer,
    advanceFromTeach: advanceFromTeach,
    answerPracticeCard: answerPracticeCard,
    isPracticeCleared: isPracticeCleared,
    advanceFromPractice: advanceFromPractice,
    submitDefense: submitDefense,
    canAdvanceToNextUnit: canAdvanceToNextUnit
  };

  root.TeacherBrain = api;
  root.JMT = root.JMT || {};
  root.JMT.TeacherBrain = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
