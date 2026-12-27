/* ============================================================================
   عقل المعلّم الذكي الصارم (TeacherBrain) — v92
   - تفكيك المحاضرات إلى وحدات مفاهيمية (350–500 كلمة) بعزل صارم 100% بين المواد
   - ذاكرة تعليمية حية عابرة للمواد (TeacherMemory + dailyCrossSubjectLog)
   - مُجمّع سياق مركّز + استدعاء Gemini 2.5 Flash بـ responseMimeType: application/json
   - آلة البوابات الـ 5 الإجبارية (ambush -> teach -> practice -> defend -> mastered)
     مع تصعيد التوضيح البديل ذي المستويات الـ 3 (rescue 1 -> 2 -> 3 + تسجيل weakPoints)
   - تقييم الإجابة الصوتية عبر Gemini Multimodal Audio (inlineData base64) بلا speechSynthesis
   - متوافق مع المتصفح (<script>) وNode.js (module.exports)
   ============================================================================ */
(function (root) {
  'use strict';

  var GEMINI_MODEL = 'gemini-2.5-flash';
  var TARGET_MIN_WORDS = 350;
  var TARGET_MAX_WORDS = 500;
  var STAGES = ['ambush', 'teach', 'practice', 'defend', 'mastered'];
  var MAX_WEAK_POINTS_PER_SUBJ = 40;
  var MAX_SESSIONS_PER_SUBJ = 20;

  var STOP_WORDS = /^(في|من|على|الي|إلى|عن|مع|ما|هو|هي|هم|هن|ان|إن|أن|او|أو|ثم|بل|لا|لم|لن|قد|كل|هذا|هذه|ذلك|تلك|التي|الذي|الذين|كان|كانت|يكون|تكون|بين|حتى|عند|قبل|بعد|غير|اي|أي|كيف|لماذا|ماذا|كما|لان|لأن|وهي|وهو|فان|فإن|التى)$/;

  function _normalizeSubject(name) {
    if (root.OSKernel && typeof root.OSKernel.normalizeSubjectKey === 'function') {
      return root.OSKernel.normalizeSubjectKey(name);
    }
    if (typeof jmtNormSubj === 'function') return jmtNormSubj(name);
    return String(name == null ? '' : name)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function _dateKey(nowMs) {
    var d = nowMs != null ? new Date(nowMs) : new Date();
    if (root.OSKernel && typeof root.OSKernel.localDateKey === 'function') {
      return root.OSKernel.localDateKey(d);
    }
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function _tomorrowKey(nowMs) {
    var base = nowMs != null ? Number(nowMs) : Date.now();
    return _dateKey(base + 86400000);
  }

  function _countWords(text) {
    var s = String(text || '').trim();
    if (!s) return 0;
    return s.split(/\s+/).filter(Boolean).length;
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
    var out = [];
    var seen = {};
    var add = function (raw) {
      var c = String(raw || '').trim();
      if (!c || c.length > 180 || seen[c]) return;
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
    var s = String(text || '').replace(/[\$\{\}\\\[\]().،,؛:!؟"']/g, ' ');
    var tokens = s.split(/\s+/).filter(function (w) {
      return w.length >= 4 && !/^\d+$/.test(w) && !STOP_WORDS.test(w.toLowerCase());
    });
    var freq = {};
    tokens.forEach(function (w) {
      var k = _normalizeSubject(w);
      if (k.length < 3) return;
      if (!freq[k]) freq[k] = { raw: w, count: 0 };
      freq[k].count++;
    });
    return Object.keys(freq)
      .sort(function (a, b) { return freq[b].count - freq[a].count || freq[b].raw.length - freq[a].raw.length; })
      .slice(0, 6)
      .map(function (k) { return freq[k].raw; });
  }

  function _splitSentences(text) {
    var clean = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!clean) return [];
    var paras = clean.split(/\n{2,}/).map(function (p) { return p.trim(); }).filter(Boolean);
    var out = [];
    paras.forEach(function (p) {
      var wc = _countWords(p);
      if (wc <= TARGET_MAX_WORDS) {
        out.push(p);
      } else {
        var sents = p.split(/(?<=[.!?؟!؛])\s+|\n+/).map(function (x) { return x.trim(); }).filter(Boolean);
        sents.forEach(function (st) {
          if (_countWords(st) <= TARGET_MAX_WORDS) {
            out.push(st);
          } else {
            var words = st.split(/\s+/);
            for (var i = 0; i < words.length; i += 400) {
              out.push(words.slice(i, i + 400).join(' '));
            }
          }
        });
      }
    });
    return out;
  }

  function _pickUnitTitle(text, lecTitle, unitIdx, totalUnits) {
    var lines = String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length && lines[0].length >= 4 && lines[0].length <= 64 && !/[.!؟]$/.test(lines[0])) {
      return lines[0].replace(/^#+\s*/, '');
    }
    var base = String(lecTitle || 'وحدة مفاهيمية').trim();
    return totalUnits > 1 ? (base + ' — الجزء ' + (unitIdx + 1)) : base;
  }

  function _stableHash(str) {
    var h = 5381;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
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
        if (u && /^gemini-/i.test(u)) list.push(u);
      }
    } catch (e) {}
    ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'].forEach(function (m) {
      if (list.indexOf(m) === -1) list.push(m);
    });
    return list;
  }

  function _getGeminiModel() {
    return _getGeminiModels()[0] || GEMINI_MODEL;
  }

  function _hasFallbackLlm() {
    if (typeof callGroqMessages !== 'function') return false;
    try {
      if (typeof localStorage === 'undefined') return false;
      if (localStorage.getItem('JMT_USE_GATEWAY') === '1') return true;
      var keys = ['GROQ_API_KEY', 'JMT_K_cerebras', 'JMT_K_openrouter', 'JMT_K_gemini'];
      return keys.some(function (k) { return Boolean(String(localStorage.getItem(k) || '').trim()); });
    } catch (e) {}
    return false;
  }

  /* ---------- 1. مفكك المحاضرات الذكي (عزل صارم 100% بين المواد) ---------- */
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

    var rawLecs = Array.isArray(data.lectures) ? data.lectures : [];
    var filtered = rawLecs.filter(function (l) {
      return l && _normalizeSubject(l.subject) === targetKey;
    });

    filtered.sort(function (a, b) {
      var oa = Number(a.order);
      var ob = Number(b.order);
      if (Number.isFinite(oa) && Number.isFinite(ob) && oa !== ob) return oa - ob;
      var da = String(a.date || '');
      var db = String(b.date || '');
      if (da && db && da !== db) return da < db ? -1 : 1;
      return 0;
    });

    var units = [];
    filtered.forEach(function (lec, lecIdx) {
      var lecTitle = String(lec.title || ('المحاضرة ' + (lecIdx + 1))).trim();
      var lecId = String(lec.id || ('lec_' + _stableHash(targetKey + ':' + lecIdx + ':' + lecTitle)));
      var text = _extractLectureRawText(lec);
      if (!text) return;

      var pieces = _splitSentences(text);
      var chunks = [];
      var cur = [];
      var curWords = 0;

      pieces.forEach(function (p) {
        var pw = _countWords(p);
        if (cur.length && (curWords + pw > TARGET_MAX_WORDS || (curWords >= TARGET_MIN_WORDS && pw >= 80))) {
          chunks.push(cur.join('\n\n'));
          cur = [p];
          curWords = pw;
        } else {
          cur.push(p);
          curWords += pw;
        }
      });
      if (cur.length) chunks.push(cur.join('\n\n'));

      /* دمج ذيل صغير جداً بالوحدة السابقة داخل نفس المحاضرة فقط إن أمكن */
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

  /* ---------- 2. الذاكرة التعليمية الحية العابرة للمواد (TeacherMemory) ---------- */
  function ensureMemory(data) {
    if (!data || typeof data !== 'object') {
      data = { lectures: [] };
    }
    if (!data.teacherMemory || typeof data.teacherMemory !== 'object') {
      data.teacherMemory = {
        version: 1,
        subjects: {},
        dailyCrossSubjectLog: {},
        activeSession: null
      };
    }
    var mem = data.teacherMemory;
    if (!mem.version) mem.version = 1;
    if (!mem.subjects || typeof mem.subjects !== 'object') mem.subjects = {};
    if (!mem.dailyCrossSubjectLog || typeof mem.dailyCrossSubjectLog !== 'object') mem.dailyCrossSubjectLog = {};
    return mem;
  }

  function getSubjectMemory(data, subject) {
    var mem = ensureMemory(data);
    var key = _normalizeSubject(subject);
    if (!key) {
      return {
        subject: '',
        subjectKey: '',
        lastStoppedUnitId: null,
        lastStoppedUnitTitle: '',
        lastStoppedIndex: 0,
        lastStoppedDate: '',
        completedUnits: {},
        weakPoints: [],
        tomorrowUnitId: null,
        tomorrowUnitTitle: '',
        lastReviewedByUnit: {},
        sessions: []
      };
    }
    if (!mem.subjects[key]) {
      mem.subjects[key] = {
        subject: String(subject || '').trim(),
        subjectKey: key,
        lastStoppedUnitId: null,
        lastStoppedUnitTitle: '',
        lastStoppedIndex: 0,
        lastStoppedDate: '',
        completedUnits: {},
        weakPoints: [],
        tomorrowUnitId: null,
        tomorrowUnitTitle: '',
        lastReviewedByUnit: {},
        sessions: []
      };
    } else if (subject && !mem.subjects[key].subject) {
      mem.subjects[key].subject = String(subject).trim();
    }
    var sm = mem.subjects[key];
    if (!sm.completedUnits || typeof sm.completedUnits !== 'object') sm.completedUnits = {};
    if (!Array.isArray(sm.weakPoints)) sm.weakPoints = [];
    if (!sm.lastReviewedByUnit || typeof sm.lastReviewedByUnit !== 'object') sm.lastReviewedByUnit = {};
    if (!Array.isArray(sm.sessions)) sm.sessions = [];
    return sm;
  }

  function recordCrossSubjectProgress(data, subject, entry, nowMs) {
    var mem = ensureMemory(data);
    var dk = (entry && entry.dateKey) || _dateKey(nowMs);
    if (!Array.isArray(mem.dailyCrossSubjectLog[dk])) mem.dailyCrossSubjectLog[dk] = [];
    var rec = {
      id: (entry && entry.id) || ('log_' + _stableHash(subject + ':' + (entry && entry.unitId || '') + ':' + (nowMs || Date.now()))),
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
    var sm = getSubjectMemory(data, subject);
    return sm.weakPoints.filter(function (w) { return w && !w.resolved; });
  }

  function recordWeakPoint(data, subject, wp, nowMs) {
    var sm = getSubjectMemory(data, subject);
    var key = _normalizeSubject(subject);
    var concept = String((wp && wp.concept) || (wp && wp.unitTitle) || 'نقطة تحتاج تثبيتاً').trim();
    var unitId = String((wp && wp.unitId) || '');
    var existing = sm.weakPoints.find(function (x) {
      return x && !x.resolved && ((unitId && x.unitId === unitId && _normalizeSubject(x.concept) === _normalizeSubject(concept)) || _normalizeSubject(x.concept) === _normalizeSubject(concept));
    });
    var nextDate = (wp && wp.nextAmbushDate) || _tomorrowKey(nowMs);
    if (existing) {
      existing.hits = (existing.hits || 1) + 1;
      existing.reason = String((wp && wp.reason) || existing.reason || '');
      existing.question = String((wp && wp.question) || existing.question || '');
      existing.nextAmbushDate = nextDate;
      existing.updatedAt = nowMs != null ? Number(nowMs) : Date.now();
      return existing;
    }
    var item = {
      id: 'wp_' + _stableHash(key + ':' + unitId + ':' + concept + ':' + (nowMs || Date.now())),
      subject: String(subject || '').trim(),
      subjectKey: key,
      unitId: unitId,
      unitTitle: String((wp && wp.unitTitle) || '').trim(),
      concept: concept,
      question: String((wp && wp.question) || '').trim(),
      reason: String((wp && wp.reason) || 'تعذّر تجاوز السؤال بعد المستوى الثالث من التوضيح.').trim(),
      hits: 1,
      addedAt: nowMs != null ? Number(nowMs) : Date.now(),
      nextAmbushDate: nextDate,
      resolved: false
    };
    sm.weakPoints.unshift(item);
    if (sm.weakPoints.length > MAX_WEAK_POINTS_PER_SUBJ) sm.weakPoints.length = MAX_WEAK_POINTS_PER_SUBJ;
    return item;
  }

  function _resolveUnitPointers(units, sm) {
    if (!units.length) {
      return { todayUnit: null, tomorrowUnit: null, completedCount: 0 };
    }
    var completed = sm.completedUnits || {};
    var completedCount = units.filter(function (u) { return !!completed[u.id]; }).length;
    var todayUnit = null;
    if (sm.lastStoppedUnitId) {
      var prev = units.find(function (u) { return u.id === sm.lastStoppedUnitId; });
      if (prev && !completed[prev.id]) todayUnit = prev;
    }
    if (!todayUnit) {
      todayUnit = units.find(function (u) { return !completed[u.id]; }) || units[units.length - 1];
    }
    var nextIdx = todayUnit ? (todayUnit.globalIndex + 1) : 0;
    var tomorrowUnit = (nextIdx < units.length) ? units[nextIdx] : null;
    return { todayUnit: todayUnit, tomorrowUnit: tomorrowUnit, completedCount: completedCount };
  }

  function getSubjectOverview(data, subject, nowMs) {
    var units = sliceSubjectCurriculum(data, subject);
    var hasContent = units.length > 0;
    var sm = getSubjectMemory(data, subject);
    var weak = hasContent ? getUnresolvedWeakPoints(data, subject) : [];
    var ptrs = _resolveUnitPointers(units, sm);
    var dk = _dateKey(nowMs);
    var todayDone = hasContent ? (ensureMemory(data).dailyCrossSubjectLog[dk] || []).filter(function (x) {
      return x && x.subjectKey === _normalizeSubject(subject) && x.action === 'mastered';
    }).length : 0;
    return {
      subject: String(subject || '').trim(),
      subjectKey: _normalizeSubject(subject),
      totalUnits: units.length,
      completedCount: hasContent ? ptrs.completedCount : 0,
      pendingWeakCount: weak.length,
      weakPoints: weak,
      lastStoppedUnitTitle: hasContent ? (sm.lastStoppedUnitTitle || '') : '',
      lastStoppedDate: hasContent ? (sm.lastStoppedDate || '') : '',
      todayUnit: hasContent ? ptrs.todayUnit : null,
      tomorrowUnit: hasContent ? (ptrs.tomorrowUnit || (sm.tomorrowUnitTitle ? { title: sm.tomorrowUnitTitle, id: sm.tomorrowUnitId } : null)) : null,
      todayCompletedCount: todayDone,
      hasContent: hasContent
    };
  }

  function getBriefing(data, subjectsList, nowMs) {
    var dk = _dateKey(nowMs);
    var subjects = Array.isArray(subjectsList) ? subjectsList.slice() : [];
    if (!subjects.length && data && Array.isArray(data.lectures)) {
      var seen = {};
      data.lectures.forEach(function (l) {
        var k = _normalizeSubject(l && l.subject);
        if (k && !seen[k]) { seen[k] = 1; subjects.push(String(l.subject).trim()); }
      });
    }
    var overviews = subjects.map(function (s) { return getSubjectOverview(data, s, nowMs); });
    overviews.sort(function (a, b) {
      if (a.hasContent !== b.hasContent) return a.hasContent ? -1 : 1;
      if (b.pendingWeakCount !== a.pendingWeakCount) return b.pendingWeakCount - a.pendingWeakCount;
      var dateCmp = String(b.lastStoppedDate || '').localeCompare(String(a.lastStoppedDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.totalUnits - a.totalUnits) || (a.completedCount - b.completedCount);
    });
    var todayLog = getCrossSubjectSummary(data, dk, '');
    var lastSubj = overviews
      .filter(function (o) { return o.hasContent && o.lastStoppedUnitTitle; })
      .sort(function (a, b) { return String(b.lastStoppedDate).localeCompare(String(a.lastStoppedDate)); })[0] || null;
    var priority = overviews.find(function (o) { return o.hasContent; }) || overviews[0] || null;

    var parts = [];
    if (lastSubj) parts.push('توقّفت مؤخّراً في ' + lastSubj.subject + ' عند «' + lastSubj.lastStoppedUnitTitle + '».');
    if (todayLog.totalCount > 0) parts.push('أنجزت اليوم ' + (todayLog.totalCount === 1 ? 'وحدة واحدة' : (todayLog.totalCount === 2 ? 'وحدتين' : (todayLog.totalCount + (todayLog.totalCount <= 10 ? ' وحدات' : ' وحدة')))) + ' عبر موادك.');
    else parts.push('جاهز لبدء حصة تدريس حقيقية الآن.');
    if (priority && priority.hasContent) {
      parts.push('أولويتك الآن: ' + priority.subject + (priority.pendingWeakCount > 0 ? (' (' + priority.pendingWeakCount + (priority.pendingWeakCount === 1 ? ' نقطة مراجعة' : ' نقاط مراجعة') + ').') : '.'));
    } else {
      parts.push('أضف أول محاضرة لإحدى موادك ليبدأ المعلّم التدريس الفعلي.');
    }

    return {
      dateKey: dk,
      headline: priority && priority.hasContent ? ('أولويتك الآن: ' + priority.subject) : 'مستعد لبدء أول حصة',
      summary: parts.join(' '),
      lastStopped: lastSubj,
      todayCompletedCount: todayLog.totalCount,
      prioritySubject: priority ? priority.subject : '',
      overviews: overviews
    };
  }

  /* دمج آمن للذاكرة عند الاستعادة من النسخة الاحتياطية */
  function mergeMemory(currentMem, incomingMem) {
    var out = {
      version: 1,
      subjects: {},
      dailyCrossSubjectLog: {},
      activeSession: null
    };
    var cur = (currentMem && typeof currentMem === 'object') ? currentMem : {};
    var inc = (incomingMem && typeof incomingMem === 'object') ? incomingMem : {};
    var sKeys = Object.keys(Object.assign({}, inc.subjects || {}, cur.subjects || {}));
    sKeys.forEach(function (k) {
      var a = (cur.subjects && cur.subjects[k]) || {};
      var b = (inc.subjects && inc.subjects[k]) || {};
      var wpSeen = {};
      var wpMerged = [];
      (a.weakPoints || []).concat(b.weakPoints || []).forEach(function (w) {
        if (!w) return;
        var wk = w.id || (_normalizeSubject(w.concept) + ':' + (w.unitId || ''));
        if (wpSeen[wk]) return;
        wpSeen[wk] = 1;
        wpMerged.push(w);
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
        tomorrowUnitId: a.tomorrowUnitId || b.tomorrowUnitId || null,
        tomorrowUnitTitle: a.tomorrowUnitTitle || b.tomorrowUnitTitle || '',
        lastReviewedByUnit: Object.assign({}, b.lastReviewedByUnit || {}, a.lastReviewedByUnit || {}),
        sessions: (a.sessions || []).concat(b.sessions || []).slice(-MAX_SESSIONS_PER_SUBJ)
      };
    });
    var dKeys = Object.keys(Object.assign({}, inc.dailyCrossSubjectLog || {}, cur.dailyCrossSubjectLog || {}));
    dKeys.forEach(function (dk) {
      var seen = {};
      var merged = [];
      ((cur.dailyCrossSubjectLog && cur.dailyCrossSubjectLog[dk]) || []).concat((inc.dailyCrossSubjectLog && inc.dailyCrossSubjectLog[dk]) || []).forEach(function (e) {
        if (!e) return;
        var eid = e.id || (e.subjectKey + ':' + e.unitId + ':' + e.action);
        if (seen[eid]) return;
        seen[eid] = 1;
        merged.push(e);
      });
      out.dailyCrossSubjectLog[dk] = merged;
    });
    out.activeSession = cur.activeSession || inc.activeSession || null;
    return out;
  }

  /* ---------- 3. محلل JSON الدفاعي + مُجمّع السياق + Gemini Structured Orchestrator ---------- */
  function _repairJsonText(str) {
    var s = String(str || '');
    s = s.replace(/\\(?!["\\/bfnrtu]|u[0-9a-fA-F]{4})/g, '\\\\');
    s = s.replace(/,\s*([}\]])/g, '$1');
    return s;
  }

  function safeParseJson(raw) {
    if (raw == null) return null;
    if (typeof raw === 'object') return raw;
    var s = String(raw).replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    if (!s) return null;
    var tries = [s, _repairJsonText(s)];
    if (root.MathRender && typeof root.MathRender.sanitizeLatexJsonText === 'function') {
      try { tries.push(root.MathRender.sanitizeLatexJsonText(s)); } catch (e) {}
    }
    for (var t = 0; t < tries.length; t++) {
      try { return JSON.parse(tries[t]); } catch (e0) {}
    }
    if (typeof extractBalancedJson === 'function') {
      var bj = extractBalancedJson(s);
      if (bj) return bj;
    }
    for (var ti = 0; ti < tries.length; ti++) {
      var src = tries[ti];
      var firstBrace = src.search(/[{\[]/);
      if (firstBrace < 0) continue;
      var open = src[firstBrace];
      var close = open === '{' ? '}' : ']';
      var depth = 0, inStr = false, escCh = false;
      for (var i = firstBrace; i < src.length; i++) {
        var c = src[i];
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
            var cand = _repairJsonText(src.slice(firstBrace, i + 1));
            try { return JSON.parse(cand); } catch (e2) { break; }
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
      recentWeakPoints: weak.map(function (w) { return { concept: w.concept, reason: w.reason, question: w.question }; }),
      recentErrors: legacyErrors.map(function (e) { return { q: String(e.q || e.question || '').slice(0, 120), note: String(e.note || e.correct || '').slice(0, 120) }; }),
      crossSubjectToday: cross.text
    };
  }

  async function _callGeminiJson(systemPrompt, userParts, maxTokens) {
    if (!_isOnline()) {
      return { ok: false, offline: true, reason: 'لا يوجد اتصال بالإنترنت.' };
    }
    var apiKey = _getGeminiKey();
    var hasAudio = Array.isArray(userParts) && userParts.some(function (p) { return p && p.inlineData; });
    var lastReason = '';

    if (apiKey) {
      var models = _getGeminiModels();
      var outTok = Math.max(Number(maxTokens) || 4096, 4096);
      for (var mi = 0; mi < models.length; mi++) {
        var model = models[mi];
        var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(apiKey);
        var payload = {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: userParts }],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: Math.min(outTok, 8192),
            responseMimeType: 'application/json'
          }
        };
        var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        var timer = ctl ? setTimeout(function () { ctl.abort(); }, 55000) : null;
        try {
          var res = await fetch(endpoint, {
            method: 'POST',
            signal: ctl ? ctl.signal : undefined,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          if (timer) clearTimeout(timer);
          var json = await res.json().catch(function () { return {}; });
          if (!res.ok) {
            var msg = (json && json.error && json.error.message) || ('HTTP ' + res.status);
            lastReason = 'Gemini (' + model + ') HTTP ' + res.status + ': ' + msg;
            if (res.status === 401 || res.status === 403) {
              break;
            }
            continue;
          }
          var cand0 = (json.candidates || [])[0] || {};
          var parts = (cand0.content || {}).parts;
          var raw = Array.isArray(parts) ? parts.map(function (p) { return p.text || ''; }).join('\n') : '';
          var parsed = safeParseJson(raw);
          if (parsed && typeof parsed === 'object') {
            return { ok: true, model: model, data: parsed, raw: raw };
          }
          lastReason = 'Gemini (' + model + '): ردّ غير مكتمل (' + (cand0.finishReason || 'JSON_PARSE') + ')';
        } catch (e) {
          if (timer) clearTimeout(timer);
          if (!_isOnline()) return { ok: false, offline: true, reason: 'انقطع الاتصال بالإنترنت.' };
          lastReason = (e && e.name === 'AbortError')
            ? ('انتهت مهلة الاتصال بـ ' + model + ' (55 ثانية).')
            : ('فشل الشبكة مع ' + model + ': ' + ((e && e.message) || 'Network error'));
        }
      }
    }

    if (!hasAudio && _hasFallbackLlm()) {
      try {
        var userText = Array.isArray(userParts)
          ? userParts.map(function (p) { return (p && p.text) || ''; }).join('\n')
          : String(userParts || '');
        var llmOut = await callGroqMessages(
          [{ role: 'system', content: systemPrompt }, { role: 'user', content: userText }],
          0.35,
          Math.min(Math.max(Number(maxTokens) || 3000, 2600), 4096),
          { jsonMode: true, priority: 'user_interactive' }
        );
        var llmParsed = safeParseJson(llmOut);
        if (llmParsed && typeof llmParsed === 'object') {
          var mUsed = (typeof window !== 'undefined' && window.JMT_LAST && window.JMT_LAST.m) || 'llm-fallback';
          return { ok: true, model: mUsed, data: llmParsed, raw: llmOut };
        }
        lastReason = lastReason || 'تعذّر تحليل JSON من المزوّد الاحتياطي.';
      } catch (le) {
        lastReason = lastReason || ((le && le.message) || 'تعذّر الاتصال بمزوّد الذكاء.');
      }
    }

    if (!apiKey && !_hasFallbackLlm()) {
      return { ok: false, noKey: true, reason: 'لا يوجد مفتاح ذكاء اصطناعي محفوظ. أضف مفتاح Gemini في «حسابي».' };
    }
    return { ok: false, reason: lastReason || 'تعذّر الاتصال بالمعلّم الذكي حالياً.' };
  }

  /* ---------- بدائل محلية ذكية مستخرجة من نفس الوحدة حصراً ---------- */
  function _unitSentences(unit) {
    var txt = String((unit && unit.text) || '').replace(/\r\n/g, '\n');
    return txt.split(/(?<=[.!؟؛])\s+|\n+/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 18; });
  }

  function _cleanMermaidLabel(s) {
    return String(s || '').replace(/["'\[\]()<>{};:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 34);
  }

  function _buildLocalAmbush(unit, weakList) {
    var wp = (weakList && weakList[0]) || null;
    var concept = wp ? wp.concept : ((unit && unit.keyTerms && unit.keyTerms[0]) || (unit && unit.title) || 'الفكرة السابقة');
    var prompt = (wp && wp.question)
      ? wp.question
      : ('قبل فتح وحدة اليوم، استرجع بدقة: ما المبدأ الأساسي المرتبط بـ «' + concept + '» في ' + ((unit && unit.subject) || 'المادة') + '؟');
    var hint = (wp && wp.reason) ? wp.reason : 'تذكّر العلاقة الجوهرية كما وردت في المحاضرة السابقة.';
    return {
      source: 'local',
      concept: concept,
      weakPointId: wp ? wp.id : '',
      question: prompt,
      options: [
        'ينطبق المفهوم وفق شروط وحدود القاعدة الأساسية في المحاضرة.',
        'ينطبق المفهوم دائماً بلا شروط أو استثناءات.',
        'لا توجد علاقة بين هذا المفهوم وتطبيقات الوحدة.'
      ],
      correctIndex: 0,
      modelAnswer: hint,
      trapNote: 'تحقّق من الشرط الأساسي قبل التعميم.'
    };
  }

  function _buildLocalTeach(unit) {
    var sents = _unitSentences(unit);
    var bullets = sents.slice(0, 5).map(function (s) { return s.slice(0, 220); });
    if (!bullets.length) bullets = ['تغطي هذه الوحدة مفهوم «' + (unit ? unit.title : 'الدرس') + '» كما ورد في محاضرتك.'];
    var terms = (unit && unit.keyTerms && unit.keyTerms.length) ? unit.keyTerms.slice(0, 3) : [(unit && unit.title) || 'المفهوم الأساسي'];
    var n1 = _cleanMermaidLabel(unit ? unit.title : 'بداية الوحدة');
    var n2 = _cleanMermaidLabel(terms[0] || 'القاعدة الأساسية');
    var n3 = _cleanMermaidLabel(terms[1] || 'الشرط والتطبيق');
    var n4 = _cleanMermaidLabel(terms[2] || 'النتيجة الامتحانية');
    var mermaid = 'flowchart TD\n' +
      '  A["' + n1 + '"] --> B["' + n2 + '"]\n' +
      '  B --> C["' + n3 + '"]\n' +
      '  C --> D["' + n4 + '"]';
    return {
      source: 'local',
      title: unit ? unit.title : 'شرح الوحدة',
      summary: bullets[0],
      bullets: bullets,
      formulas: (unit && unit.formulas) ? unit.formulas.slice(0, 3) : [],
      mermaid: mermaid,
      examTrap: 'نقطة فخ امتحاني متوقعة: راجع التمييز الدقيق بين «' + (terms[0] || 'المصطلح') + '» وشروط تطبيقه في أسئلة التعليل والمقارنة.'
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
      var correctTxt = st.slice(0, 120);
      if (i === 0) {
        cards.push({
          id: 'p_' + i + '_' + _stableHash(correctTxt),
          level: levels[0],
          kind: 'mcq',
          concept: t,
          question: 'وفقاً لنص الوحدة، أي عبارة تصف «' + t + '» بدقة؟',
          options: [
            correctTxt,
            'هو مفهوم منفصل تماماً لا يرتبط ببقية معطيات «' + (unit ? unit.title : 'الوحدة') + '».',
            'يعمل عكس القاعدة الواردة في المحاضرة دون أي شرط.'
          ],
          correctIndex: 0,
          explanation: 'الصياغة الصحيحة مأخوذة مباشرةً من نص الوحدة: ' + correctTxt,
          hint1: 'اربط «' + t + '» بمثاله العملي في الحياة اليومية: القاعدة تصف سلوكاً محدداً وليست نفياً مطلقاً.',
          step2: ['الخطوة 1: حدّد الكلمة المحورية في نص الوحدة: «' + t + '».', 'الخطوة 2: استبعد الخيارات التي تنفي وجود علاقة أو تعاكس النص، واختر الصياغة الأدق.']
        });
      } else if (i === 1) {
        cards.push({
          id: 'p_' + i + '_' + _stableHash(correctTxt),
          level: levels[1],
          kind: 'mcq',
          concept: t,
          question: 'انتبه للفخ الامتحاني: ما الخطأ الشائع عند التعامل مع «' + t + '»؟',
          options: [
            'تطبيق القاعدة حرفياً مع إغفال شروطها أو حدودها.',
            'التحقّق من المعطيات قبل البدء بالحل.',
            'ربط النتيجة بالوحدة القياسية أو السياق الصحيح.'
          ],
          correctIndex: 0,
          explanation: 'أكثر سبب للخطأ في «' + t + '» هو التعميم دون فحص شروط النص: ' + correctTxt,
          hint1: 'تخيّل أداة قياس أو قانوناً يومياً: هل يعطي نفس النتيجة إذا أهملت شرط تشغيله؟',
          step2: ['الخطوة 1: قارن بين السلوك الدقيق والسلوك المتسرّع عند حل المسألة.', 'الخطوة 2: اختر الخيار الذي يمثّل خطأً فعلياً وليس خطوة سليمة.']
        });
      } else {
        cards.push({
          id: 'p_' + i + '_' + _stableHash(correctTxt),
          level: levels[i] || 'سؤال تطبيق',
          kind: 'mcq',
          concept: t,
          question: 'تطبيق مباشر على «' + (unit ? unit.title : 'الوحدة') + '»: أي استنتاج ينسجم مع النص التالي؟\n«' + correctTxt + '»',
          options: [
            'الالتزام بالآلية أو العلاقة الواردة في العبارة عند تفسير الحالة.',
            'تجاهل العلاقة وتغيير القاعدة دون مبرر.',
            'افتراض أن النتيجة ثابتة مهما تغيّرت المعطيات.'
          ],
          correctIndex: 0,
          explanation: 'الاستنتاج المنطقي يرتكز على النص الأصلي: ' + correctTxt,
          hint1: 'فكّر في العبارة كسبب ونتيجة: إذا ثبّتنا السبب كما هو، فما النتيجة المنسجمة معه؟',
          step2: ['الخطوة 1: اقرأ العبارة المقتبسة وحدّد العلاقة الرئيسية فيها.', 'الخطوة 2: طابق كل خيار مع هذه العلاقة لاختيار الاستنتاج السليم.']
        });
      }
    }
    return { source: 'local', cards: cards };
  }

  function _buildLocalRescue(level, context) {
    var concept = (context && context.concept) || (context && context.unitTitle) || 'هذا المفهوم';
    var baseAns = (context && context.explanation) || (context && context.modelAnswer) || 'ارجع إلى الصياغة الدقيقة في نص الوحدة.';
    if (level === 1) {
      return {
        source: 'local',
        level: 1,
        title: 'توضيح بديل — المستوى 1',
        whyWrong: 'إجابتك وقعت في تعميم أو خلط حول «' + concept + '».',
        analogy: 'فكّر في «' + concept + '» كقفلٍ ومفتاح: الفكرة لا تنطبق إلا عندما تتطابق شروطها مع المعطى تماماً، وليس بالتخمين السريع.',
        prompt: 'أعد المحاولة الآن بناءً على هذا التشبيه دون استعجال.'
      };
    }
    if (level === 2) {
      return {
        source: 'local',
        level: 2,
        title: 'تفكيك إلى خطوتين — المستوى 2',
        steps: (context && Array.isArray(context.step2) && context.step2.length === 2)
          ? context.step2
          : [
              'الخطوة 1: حدّد الشرط الأساسي أو المعطى المباشر لـ «' + concept + '» في نص الوحدة.',
              'الخطوة 2: طبّق هذا الشرط على الخيارات واستبعد ما يناقضه للوصول إلى الجواب.'
            ],
        prompt: 'استنتج الإجابة بنفسك من الخطوتين أعلاه ثم أعد الاختيار.'
      };
    }
    return {
      source: 'local',
      level: 3,
      title: 'الحل التشريحي الكامل — المستوى 3',
      fullSolution: baseAns,
      takeaway: 'تم تسجيل «' + concept + '» تلقائياً في نقاط المراجعة ليظهر لك في كمين الغد.',
      recordedWeakPoint: true
    };
  }

  function _buildLocalDefendPrompt(unit) {
    var t = (unit && unit.title) || 'الوحدة';
    var k = (unit && unit.keyTerms && unit.keyTerms.slice(0, 2).join(' و')) || t;
    return {
      source: 'local',
      prompt: 'دافع عن فهمك للوحدة «' + t + '» في 2–3 جمل واضحة (كتابةً أو بصوتك): ما الفكرة المحورية حول ' + k + ' وما الخطأ الذي يجب تجنّبه؟',
      rubric: (unit && unit.keyTerms && unit.keyTerms.slice(0, 4)) || []
    };
  }

  async function requestStagePayload(data, session, stage, extra) {
    var unit = session && session.unit;
    if (!unit) return { source: 'local', empty: true };
    var ctx = assembleContextBundle(data, session.subject, unit, stage);
    var weak = getUnresolvedWeakPoints(data, session.subject);

    var sysPrompt = [
      'أنت البروفيسور الذكي المستقل في «جامعتي OS»؛ معلّم جامعي حقيقي صارم وعبقري في تبسيط أعقد الأفكار وبناء فهم عميق لا يُنسى.',
      'المادة الحالية حصراً: «' + ctx.subject + '» — ممنوع منعاً باتاً إقحام أي معلومة أو مصطلح من مادة أخرى.',
      'قواعد إلزامية لا تقبل التنازل:',
      '1) ممنوع نسخ فقرات المحاضرة حرفياً كشرح؛ بل اشرح الآلية (لماذا يحدث هذا؟ كيف يعمل؟ ما الشرط الحاكم؟) بلغة عربية علمية رصينة وحيّة.',
      '2) أنت المتحكم الكامل بطريقة العرض: اختر الكتل التعليمية الأنسب لطبيعة الفكرة (تشريح مفاهيمي، تشبيه واقعي عبقري، جدول مقارنة عند وجود طرفين أو نوعين، خطوات حل، مخطط Mermaid نظيف عند وجود علاقة/تسلسل، ومعادلات KaTeX مضبوطة).',
      '3) ممنوع الأسئلة التافهة أو الحفظ الأعمى أو الخيارات المضحكة الساذجة (مثل "يعمل عكس القاعدة" أو "لا يرتبط بالموضوع"). يجب أن تكون كل الخيارات الخاطئة أخطاءً علمية واقعية يقع فيها الطلاب فعلاً في الامتحان.',
      '4) أجب بصيغة JSON صالحة فقط بدون أي نص خارج JSON، وضاعف الشرطة المائلة داخل صيغ LaTeX مثل \\\\frac و \\\\rightarrow.'
    ].join('\n');

    var userPrompt = '';
    var localFn;

    if (stage === 'ambush') {
      userPrompt =
        'أنت الآن في البوابة 1 (كمين الاسترجاع الصارم).\n' +
        'صغ سؤال كمين جامعي واحد حاد يختبر فهم الطالب العميق لنقطة الضعف السابقة أو الفكرة الممهّدة قبل فتح درس اليوم (4 خيارات علمية مقنعة ومشتّتات حقيقية).\n' +
        'أعد JSON بهذا الهيكل حصراً:\n' +
        '{"question":"...","options":["...","...","...","..."],"correctIndex":0,"modelAnswer":"لماذا هذا هو الجواب الصحيح ولماذا تفشل الخيارات الأخرى","trapNote":"الفخ الذي يقع فيه الطلاب هنا","concept":"اسم المفهوم"}\n' +
        'سياق المادة والوحدة:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalAmbush(unit, weak); };
    } else if (stage === 'teach') {
      userPrompt =
        'أنت الآن في البوابة 2 (التشريح الحي — أنت المتحكم بالعرض والشيل والحط).\n' +
        'حلّل نص الوحدة وأعِد تدريسه كأفضل أستاذ جامعي؛ اختر من 2 إلى 4 كتل ديناميكية في المصفوفة blocks حسب ما يخدم فهم هذه الفقرة بالذات:\n' +
        '- type: "concept" (تشريح الآلية العلمية بوضوح وعمق)\n' +
        '- type: "analogy" (تشبيه واقعي حيّ يرسّخ الفكرة فوراً في ذهن الطالب)\n' +
        '- type: "comparison" (جدول مقارنة عند وجود نوعين/حالتين/طرفين، مع headers و rows)\n' +
        '- type: "steps" (خطوات ذهنية أو حسابية مرتبة في items)\n' +
        'وأضف معادلات KaTeX فقط إن وُجدت صيغ/معادلات علمية أو كيميائية، وأضف مخطط Mermaid (flowchart TD بوسوم عربية قصيرة بلا أقواس متداخلة) إذا كان يوضّح العلاقة بصرياً.\n' +
        'أعد JSON بهذا الهيكل حصراً:\n' +
        '{"title":"عنوان تدريسي دقيق","hook":"افتتاحية حادة تشرح لماذا هذه الفكرة مهمة وتربطها بما سبق","summary":"جوهر الفكرة في سطرين واضحين","blocks":[{"type":"concept","heading":"...","body":"..."},{"type":"analogy","heading":"...","body":"..."},{"type":"comparison","heading":"...","headers":["المعيار","...","..."],"rows":[["...","...","..."]]}],"bullets":["خلاصة مركّزة 1","خلاصة مركّزة 2","خلاصة مركّزة 3"],"formulas":["$$...$$"],"mermaid":"flowchart TD\\n  A[..] --> B[..]","examTrap":"فخّ الدكتور المتوقع في الامتحان وكيف تنجو منه","checkQuestion":"سؤال تأمّلي سريع يثبّت الفهم قبل التمارين"}\n' +
        'سياق المادة والوحدة:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalTeach(unit); };
    } else if (stage === 'practice') {
      userPrompt =
        'أنت الآن في البوابة 3 (التمارين الجامعية المتدرجة).\n' +
        'ولّد 4 أسئلة اختيار من متعدد حقيقية وعالية المستوى مبنية حصراً على هذه الوحدة (لكل سؤال 4 خيارات علمية واقعية متقاربة الطول بلا أي خيار ساذج أو واضح الخطأ):\n' +
        '1) level: "فهم عميق" — يختبر آلية الفكرة لا حفظ كلماتها.\n' +
        '2) level: "فخّ امتحاني" — يستغل الخلط الشائع بين المفهوم وما يشبهه.\n' +
        '3) level: "تطبيق حالة" — حالة أو مثال علمي واقعي يطبّق القاعدة.\n' +
        '4) level: "استنتاج وربط" — ماذا يحدث لو تغيّر شرط أو عنصر أساسي؟\n' +
        'أعد JSON بهذا الهيكل حصراً:\n' +
        '{"cards":[{"level":"فهم عميق","kind":"mcq","concept":"...","question":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"تفسير علمي دقيق لسبب صحة الإجابة وخطأ المشتّت الأقرب","hint1":"تلميح ذكي وتشبيه بدون كشف الجواب","step2":["خطوة استنتاجية أولى","خطوة استنتاجية ثانية"]}]}\n' +
        'سياق المادة والوحدة:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalPractice(unit); };
    } else if (stage === 'rescue') {
      var lv = (extra && extra.level) || session.rescueLevel || 1;
      userPrompt =
        'أنت الآن في بروتوكول الإنقاذ الصارم — المستوى ' + lv + ' من 3.\n' +
        (lv === 1
          ? 'ممنوع تكرار الشرح السابق وممنوع كشف الجواب النهائي؛ شخّص بدقة سبب الخطأ وقدّم تشبيهاً واقعياً عبقرياً يفتح ذهن الطالب للمحاولة الثانية.'
          : (lv === 2
              ? 'فكّك الفكرة أو السؤال إلى خطوتين صغيرتين متسلسلتين تقودان الطالب لاستنتاج الجواب بنفسه دون كشفه صراحةً.'
              : 'قدّم الحل التشريحي الكامل خطوة بخطوة مع رابط ذهني يمنع تكرار هذا الخطأ في الامتحان.')) +
        '\nأعد JSON بهذا الهيكل حصراً:\n' +
        '{"level":' + lv + ',"title":"...","whyWrong":"...","analogy":"...","steps":["...","..."],"fullSolution":"...","prompt":"سؤال توجيهي قصير للطالب"}\n' +
        'السياق:\n' + JSON.stringify({ subject: ctx.subject, unit: ctx.unitTitle, text: ctx.unitText.slice(0, 1800), issue: extra || {} });
      localFn = function () { return _buildLocalRescue(lv, extra || {}); };
    } else {
      userPrompt =
        'أنت الآن في البوابة 5 (الدفاع النشط).\n' +
        'صغ تحدّي دفاع ذكي يطلب من الطالب أن يشرح الفكرة الجوهرية أو يدافع عن تطبيق عملي لها بـ 2 إلى 3 جمل بأسلوبه الخاص (وليس بتسميع نص محفوظ)، مع معايير تقييم دقيقة.\n' +
        'أعد JSON بهذا الهيكل حصراً:\n' +
        '{"prompt":"...","rubric":["معيار 1","معيار 2","معيار 3"]}\n' +
        'سياق المادة والوحدة:\n' + JSON.stringify(ctx);
      localFn = function () { return _buildLocalDefendPrompt(unit); };
    }

    if (!_isOnline()) {
      var ofb = localFn();
      ofb.source = 'local';
      ofb.offline = true;
      ofb.fallbackReason = 'لا يوجد اتصال بالإنترنت — وضع القراءة المحلي.';
      return ofb;
    }
    if (!_getGeminiKey() && !_hasFallbackLlm()) {
      var kfb = localFn();
      kfb.source = 'local';
      kfb.noKey = true;
      kfb.fallbackReason = 'لم يُعثر على مفتاح Gemini. افتح «حسابي» وأضف المفتاح.';
      return kfb;
    }

    var res = await _callGeminiJson(sysPrompt, [{ text: userPrompt }], stage === 'practice' ? 6144 : 4096);
    if (!res.ok || !res.data || typeof res.data !== 'object') {
      var fb = localFn();
      fb.source = 'local';
      fb.aiError = true;
      fb.offline = Boolean(res && res.offline);
      fb.noKey = Boolean(res && res.noKey);
      fb.fallbackReason = (res && res.reason) || 'تعذّر الحصول على استجابة منظمة من الذكاء الاصطناعي.';
      return fb;
    }

    var out = Object.assign({}, res.data, { source: 'gemini', model: res.model });
    if (stage === 'practice') {
      var validCards = Array.isArray(out.cards) ? out.cards.filter(function (c) {
        return c && c.question && Array.isArray(c.options) && c.options.length >= 2;
      }) : [];
      if (validCards.length < 2) {
        var pfb = localFn();
        pfb.source = 'local';
        pfb.aiError = true;
        pfb.fallbackReason = 'ردّ الذكاء الاصطناعي ببطاقات ناقصة؛ أعد المحاولة.';
        return pfb;
      }
      out.cards = validCards.map(function (c) {
        var ci = Number(c.correctIndex);
        if (!isFinite(ci) || ci < 0 || ci >= c.options.length) ci = 0;
        return Object.assign({}, c, { correctIndex: ci });
      });
    }
    return out;
  }

  /* ---------- 4. تقييم الصوت الحقيقي عبر Gemini Multimodal Audio ---------- */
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
      } else {
        reject(new Error('NO_FILEREADER'));
      }
    });
  }

  async function evaluateAudioResponse(audioBlob, mimeType, context) {
    if (!_isOnline()) {
      return { ok: false, offline: true, reason: 'لا يوجد اتصال بالإنترنت — اكتب إجابتك نصياً بدلاً من الصوت.' };
    }
    if (!_getGeminiKey()) {
      return { ok: false, noKey: true, reason: 'مفتاح Gemini غير مضاف — أضف المفتاح من «حسابي» أو أرسل إجابتك نصياً.' };
    }
    var b64;
    try {
      b64 = await _blobToBase64(audioBlob);
    } catch (e) {
      return { ok: false, reason: 'تعذّرت قراءة المقطع الصوتي — جرّب الإجابة النصية.' };
    }
    var cleanMime = String(mimeType || (audioBlob && audioBlob.type) || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    var sysPrompt = 'أنت معلّم جامعي صارم تسمع إجابة الطالب بأي لهجة عربية أو إنجليزية وتقيّم فهمه العلمي بدقة. أعد JSON فقط بالشكل: {"transcript":"","passed":true,"score":80,"verdict":"","feedback":"","missingPoints":[""]}';
    var usrText = 'قيّم فهم الطالب للوحدة/السؤال التالي بناءً على التسجيل الصوتي المرفق:\n' + JSON.stringify({
      subject: (context && context.subject) || '',
      unitTitle: (context && context.unitTitle) || '',
      prompt: (context && context.prompt) || '',
      keyTerms: (context && context.keyTerms) || [],
      excerpt: String((context && context.unitText) || '').slice(0, 1200)
    });
    var res = await _callGeminiJson(sysPrompt, [
      { text: usrText },
      { inlineData: { mimeType: cleanMime, data: b64 } }
    ], 3072);
    if (!res.ok || !res.data) {
      return { ok: false, offline: !!res.offline, noKey: !!res.noKey, reason: res.reason || 'تعذّر تقييم الصوت.' };
    }
    var d = res.data;
    return {
      ok: true,
      source: 'gemini-audio',
      transcript: String(d.transcript || ''),
      passed: Boolean(d.passed || Number(d.score) >= 60),
      score: Math.max(0, Math.min(100, Math.round(Number(d.score) || 0))),
      verdict: String(d.verdict || (d.passed ? 'فهم دقيق — اجتزت البوابة' : 'يحتاج توضيحاً أدق')),
      feedback: String(d.feedback || ''),
      missingPoints: Array.isArray(d.missingPoints) ? d.missingPoints : []
    };
  }

  /* تقييم الدفاع النصي (محلياً عند الأوفلاين أو عبر Gemini عند التوفر) */
  function evaluateTextDefenseLocal(text, unit) {
    var s = String(text || '').trim();
    var wc = _countWords(s);
    if (wc < 6) {
      return {
        ok: true,
        source: 'local',
        passed: false,
        score: 25,
        verdict: 'الإجابة قصيرة جداً',
        feedback: 'اكتب 2–3 جمل واضحة تشرح فيها الفكرة المحورية للوحدة أو الشرط الأساسي فيها.',
        missingPoints: (unit && unit.keyTerms) ? unit.keyTerms.slice(0, 2) : []
      };
    }
    var normS = _normalizeSubject(s);
    var terms = (unit && Array.isArray(unit.keyTerms)) ? unit.keyTerms : [];
    var matched = terms.filter(function (t) { return normS.indexOf(_normalizeSubject(t)) > -1; });
    var ratio = terms.length ? (matched.length / Math.min(3, terms.length)) : 0.7;
    var score = Math.min(95, Math.round(45 + Math.min(1, ratio) * 40 + (wc >= 14 ? 10 : 4)));
    var passed = score >= 60;
    var missing = terms.filter(function (t) { return normS.indexOf(_normalizeSubject(t)) < 0; }).slice(0, 2);
    return {
      ok: true,
      source: 'local',
      passed: passed,
      score: score,
      verdict: passed ? 'دفاع متماسك — تم اجتياز البوابة' : 'تحتاج الفكرة لتثبيت أدق',
      feedback: passed
        ? ('أحسنت ربط الأفكار الأساسية' + (matched.length ? (' (' + matched.slice(0, 3).join('، ') + ')') : '') + '.')
        : ('حاول تضمين المصطلحات الأساسية في صياغتك: ' + (missing.join('، ') || 'الفكرة المحورية') + '.'),
      missingPoints: missing
    };
  }

  async function evaluateTextDefense(data, session, text) {
    var unit = session && session.unit;
    if (!_isOnline() || !_getGeminiKey()) return evaluateTextDefenseLocal(text, unit);
    var sysPrompt = 'أنت معلّم جامعي صارم تقيّم دفاع الطالب النصي عن فهمه للوحدة في 2–3 جمل. أعد JSON فقط: {"passed":true,"score":80,"verdict":"","feedback":"","missingPoints":[""]}';
    var res = await _callGeminiJson(sysPrompt, [{
      text: JSON.stringify({
        subject: session.subject,
        unitTitle: unit ? unit.title : '',
        unitExcerpt: unit ? String(unit.text || '').slice(0, 1400) : '',
        studentDefense: String(text || '').slice(0, 1500)
      })
    }], 768);
    if (!res.ok || !res.data) return evaluateTextDefenseLocal(text, unit);
    var d = res.data;
    return {
      ok: true,
      source: 'gemini',
      passed: Boolean(d.passed || Number(d.score) >= 60),
      score: Math.max(0, Math.min(100, Math.round(Number(d.score) || 0))),
      verdict: String(d.verdict || ''),
      feedback: String(d.feedback || ''),
      missingPoints: Array.isArray(d.missingPoints) ? d.missingPoints : []
    };
  }

  /* ---------- 5. آلة البوابات الـ 5 الإجبارية (Strict Mastery State Machine) ---------- */
  function startSession(data, subject, opts) {
    opts = opts || {};
    var nowMs = opts.nowMs != null ? Number(opts.nowMs) : Date.now();
    var dk = _dateKey(nowMs);
    var units = sliceSubjectCurriculum(data, subject);
    if (!units.length) {
      return { ok: false, empty: true, subject: String(subject || '').trim(), reason: 'لا توجد محاضرات لهذه المادة بعد.' };
    }
    var sm = getSubjectMemory(data, subject);
    var ptrs = _resolveUnitPointers(units, sm);
    var unit = opts.unitId ? (units.find(function (u) { return u.id === opts.unitId; }) || ptrs.todayUnit) : ptrs.todayUnit;
    var weak = getUnresolvedWeakPoints(data, subject);
    var needsAmbush = Boolean(weak.length > 0 || (sm.lastStoppedUnitId && sm.lastStoppedUnitId !== unit.id) || (sm.lastStoppedDate && sm.lastStoppedDate !== dk));
    var initialStage = needsAmbush ? 'ambush' : 'teach';

    var session = {
      id: 'ts_' + _stableHash(subject + ':' + unit.id + ':' + nowMs),
      subject: String(subject || '').trim(),
      subjectKey: _normalizeSubject(subject),
      unit: unit,
      totalUnits: units.length,
      tomorrowUnit: ptrs.tomorrowUnit ? { id: ptrs.tomorrowUnit.id, title: ptrs.tomorrowUnit.title } : null,
      stage: initialStage,
      ambushRequired: needsAmbush,
      ambushPassed: !needsAmbush,
      teachSeen: false,
      rescueLevel: 0,
      rescueActive: false,
      rescueData: null,
      rescueTarget: null,
      ambushData: _buildLocalAmbush(unit, weak),
      teachData: _buildLocalTeach(unit),
      practiceDeck: _buildLocalPractice(unit).cards.map(function (c) {
        return Object.assign({}, c, { status: 'pending', attempts: 0, chosenIndex: null, resolvedByRescue: false });
      }),
      practiceIndex: 0,
      defendData: _buildLocalDefendPrompt(unit),
      defenseResult: null,
      resolvedWeakIds: [],
      startedAt: nowMs,
      dateKey: dk,
      crossSubjectToday: getCrossSubjectSummary(data, dk, subject).text
    };

    /* تثبيت نقطة التوقّف الحالية */
    sm.lastStoppedUnitId = unit.id;
    sm.lastStoppedUnitTitle = unit.title;
    sm.lastStoppedIndex = unit.globalIndex;
    sm.lastStoppedDate = dk;
    sm.lastReviewedByUnit[unit.id] = dk;
    if (ptrs.tomorrowUnit) {
      sm.tomorrowUnitId = ptrs.tomorrowUnit.id;
      sm.tomorrowUnitTitle = ptrs.tomorrowUnit.title;
    }
    ensureMemory(data).activeSession = {
      subject: session.subject,
      unitId: unit.id,
      stage: session.stage,
      dateKey: dk
    };
    return { ok: true, session: session };
  }

  function triggerRescue(data, session, opts) {
    opts = opts || {};
    var nowMs = opts.nowMs != null ? Number(opts.nowMs) : Date.now();
    if (!session || session.stage === 'mastered') return { ok: false };
    var nextLv = Math.min(3, (Number(session.rescueLevel) || 0) + 1);
    session.rescueLevel = nextLv;
    session.rescueActive = true;
    session.rescueTarget = opts.target || session.stage;
    var context = {
      concept: opts.concept || (session.unit && session.unit.title) || session.subject,
      unitId: (session.unit && session.unit.id) || '',
      unitTitle: (session.unit && session.unit.title) || '',
      explanation: opts.explanation || (session.teachData && session.teachData.summary) || '',
      modelAnswer: opts.modelAnswer || '',
      step2: opts.step2 || null
    };
    var payload = _buildLocalRescue(nextLv, context);
    session.rescueData = payload;

    var wp = null;
    if (nextLv === 3) {
      wp = recordWeakPoint(data, session.subject, {
        unitId: context.unitId,
        unitTitle: context.unitTitle,
        concept: context.concept,
        question: opts.question || '',
        reason: context.explanation || 'وصلت للمستوى الثالث من التوضيح البديل.'
      }, nowMs);
      /* عند كشف الحل الكامل في المستوى الثالث ضمن التمارين، يُسمح بعبور الورقة مع وسمها للمراجعة */
      if (session.stage === 'practice' && opts.cardIndex != null && session.practiceDeck[opts.cardIndex]) {
        var card = session.practiceDeck[opts.cardIndex];
        card.status = 'rescue_resolved';
        card.resolvedByRescue = true;
      }
      if (session.stage === 'ambush') {
        session.ambushPassed = true;
      }
    }
    return { ok: true, level: nextLv, payload: payload, weakPoint: wp };
  }

  function triggerDontUnderstand(data, session, note, nowMs) {
    var card = (session && session.stage === 'practice') ? session.practiceDeck[session.practiceIndex] : null;
    return triggerRescue(data, session, {
      target: session ? session.stage : 'teach',
      concept: card ? card.concept : ((session && session.unit && session.unit.title) || ''),
      explanation: card ? card.explanation : ((session && session.teachData && session.teachData.summary) || ''),
      question: card ? card.question : (note || ''),
      step2: card ? card.step2 : null,
      cardIndex: card ? session.practiceIndex : null,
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
    if (passed) {
      session.ambushPassed = true;
      session.rescueActive = false;
      session.rescueLevel = 0;
      session.stage = 'teach';
      if (ambush.weakPointId) session.resolvedWeakIds.push(ambush.weakPointId);
      ensureMemory(data).activeSession = { subject: session.subject, unitId: session.unit.id, stage: 'teach', dateKey: session.dateKey };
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
    session.teachSeen = true;
    session.rescueActive = false;
    session.rescueLevel = 0;
    session.stage = 'practice';
    session.practiceIndex = 0;
    ensureMemory(data).activeSession = { subject: session.subject, unitId: session.unit.id, stage: 'practice', dateKey: session.dateKey };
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
      session.rescueActive = false;
      session.rescueLevel = 0;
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
    ensureMemory(data).activeSession = { subject: session.subject, unitId: session.unit.id, stage: 'defend', dateKey: session.dateKey };
    return { ok: true, stage: 'defend' };
  }

  function submitDefense(data, session, evalResult, nowMs) {
    if (!session || session.stage !== 'defend') return { ok: false, stage: session && session.stage };
    var dk = _dateKey(nowMs);
    session.defenseResult = evalResult;
    if (!evalResult || !evalResult.passed) {
      return { ok: true, passed: false, stage: 'defend', result: evalResult };
    }
    session.stage = 'mastered';
    session.rescueActive = false;
    session.rescueLevel = 0;

    var sm = getSubjectMemory(data, session.subject);
    sm.completedUnits[session.unit.id] = {
      completedAt: nowMs != null ? Number(nowMs) : Date.now(),
      dateKey: dk,
      score: Number(evalResult.score) || 80,
      defensePassed: true,
      source: evalResult.source || 'local'
    };
    sm.lastReviewedByUnit[session.unit.id] = dk;

    /* حل نقاط الضعف التي تم اجتياز كمينها فعلياً */
    if (Array.isArray(session.resolvedWeakIds) && session.resolvedWeakIds.length) {
      sm.weakPoints.forEach(function (wp) {
        if (wp && session.resolvedWeakIds.indexOf(wp.id) >= 0) wp.resolved = true;
      });
    }

    /* تحديث نقطة التوقف وخطة الغد للوحدة التالية */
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
    sm.sessions.push({
      id: session.id,
      unitId: session.unit.id,
      unitTitle: session.unit.title,
      dateKey: dk,
      score: Number(evalResult.score) || 80
    });
    if (sm.sessions.length > MAX_SESSIONS_PER_SUBJ) sm.sessions.shift();

    recordCrossSubjectProgress(data, session.subject, {
      unitId: session.unit.id,
      unitTitle: session.unit.title,
      action: 'mastered',
      score: Number(evalResult.score) || 80,
      dateKey: dk
    }, nowMs);

    ensureMemory(data).activeSession = null;
    return { ok: true, passed: true, stage: 'mastered', nextUnit: ptrs.todayUnit, tomorrowUnit: ptrs.tomorrowUnit };
  }

  function canAdvanceToNextUnit(session) {
    return Boolean(session && session.stage === 'mastered');
  }
  async function askTeacherLive(data, session, opts) {
    opts = opts || {};
    if (!_isOnline()) {
      return { ok: false, offline: true, reason: 'لا يوجد اتصال بالإنترنت حالياً.' };
    }
    var unit = session && session.unit;
    var subject = (session && session.subject) || '';
    var hasAudio = Boolean(opts.audioBlob);
    if (hasAudio && !_getGeminiKey()) {
      return { ok: false, noKey: true, reason: 'التحليل الصوتي يتطلب مفتاح Gemini في «حسابي».' };
    }
    if (!hasAudio && !_getGeminiKey() && !(typeof _hasFallbackLlm === 'function' && _hasFallbackLlm())) {
      return { ok: false, noKey: true, reason: 'أضف مفتاح Gemini في «حسابي» لتفعيل المعلّم الحي.' };
    }

    var currentQuestion = '';
    if (session && session.stage === 'ambush' && session.ambushData) {
      currentQuestion = session.ambushData.question || '';
    } else if (session && session.stage === 'practice' && Array.isArray(session.practiceDeck)) {
      var pc = session.practiceDeck[session.practiceIndex || 0];
      if (pc) currentQuestion = pc.question || '';
    }

    var sysPrompt = [
      'أنت البروفيسور الذكي في «جامعتي OS». الطالب يوجّه لك سؤالاً حياً أثناء الحصة (بالصوت بلهجته الطبيعية أو بالكتابة).',
      'المادة حصراً: «' + subject + '». ممنوع الخروج عن المادة أو الرد بقوالب عامة.',
      'افهم بدقة ما أربك الطالب، وأجب بوضوح عميق ومباشر، مع تشبيه واقعي أو صيغة KaTeX (استخدم $...$ داخل الجمل فقط و$$...$$ للمعادلات المستقلة) ($...$ داخل الجملة، أو $$...$$ في حقل formula فقط).',
      'أعد JSON صالحاً فقط بهذا الهيكل:',
      '{"heard":"ملخص ما قاله الطالب في جملة قصيرة","directAnswer":"إجابة علمية مباشرة وعميقة","analogy":"تشبيه واقعي سريع أو سلسلة فارغة","formula":"صيغة KaTeX اختيارية أو فارغة","nextTip":"خطوة عملية قصيرة"}'
    ].join('\n');

    var ctxObj = {
      subject: subject,
      stage: (session && session.stage) || 'teach',
      unitTitle: (unit && unit.title) || '',
      currentQuestion: currentQuestion,
      unitExcerpt: unit ? String(unit.text || '').slice(0, 1800) : '',
      studentQuestion: String(opts.text || '').trim()
    };

    var parts = [{
      text: (hasAudio
        ? 'استمع بدقة للتسجيل الصوتي المرفق من الطالب بأي لهجة، وأجبه كأفضل أستاذ جامعي بناءً على سياق الحصة:\n'
        : 'أجب عن سؤال الطالب التالي بعمق ووضوح بناءً على سياق الحصة:\n') + JSON.stringify(ctxObj)
    }];

    if (hasAudio) {
      var b64;
      try {
        b64 = await _blobToBase64(opts.audioBlob);
      } catch (e) {
        return { ok: false, reason: 'تعذّرت قراءة المقطع الصوتي المسجّل.' };
      }
      var cleanMime = String(opts.mimeType || (opts.audioBlob && opts.audioBlob.type) || 'audio/webm').split(';')[0].trim() || 'audio/webm';
      parts.push({ inlineData: { mimeType: cleanMime, data: b64 } });
    }

    var res = await _callGeminiJson(sysPrompt, parts, 4096);
    if (!res.ok || !res.data || typeof res.data !== 'object') {
      return { ok: false, offline: Boolean(res && res.offline), reason: (res && res.reason) || 'تعذّر الحصول على ردّ من المعلّم الذكي.' };
    }
    var d = res.data;
    return {
      ok: true,
      source: hasAudio ? 'gemini-audio' : 'gemini',
      model: res.model || '',
      heard: String(d.heard || opts.text || ''),
      directAnswer: String(d.directAnswer || d.feedback || d.analogy || ''),
      analogy: String(d.analogy || ''),
      formula: String(d.formula || ''),
      nextTip: String(d.nextTip || '')
    };
  }



  var api = {
    GEMINI_MODEL: GEMINI_MODEL,
    STAGES: STAGES,
    TARGET_MIN_WORDS: TARGET_MIN_WORDS,
    TARGET_MAX_WORDS: TARGET_MAX_WORDS,
    normalizeSubject: _normalizeSubject,
    sliceSubjectCurriculum: sliceSubjectCurriculum,
    ensureMemory: ensureMemory,
    getSubjectMemory: getSubjectMemory,
    getSubjectOverview: getSubjectOverview,
    getUnresolvedWeakPoints: getUnresolvedWeakPoints,
    recordWeakPoint: recordWeakPoint,
    recordCrossSubjectProgress: recordCrossSubjectProgress,
    getCrossSubjectSummary: getCrossSubjectSummary,
    getBriefing: getBriefing,
    mergeMemory: mergeMemory,
    assembleContextBundle: assembleContextBundle,
    safeParseJson: safeParseJson,
    requestStagePayload: requestStagePayload,
    evaluateAudioResponse: evaluateAudioResponse,
    askTeacherLive: askTeacherLive,
    evaluateTextDefense: evaluateTextDefense,
    evaluateTextDefenseLocal: evaluateTextDefenseLocal,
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
