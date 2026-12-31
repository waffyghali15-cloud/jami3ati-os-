/* ============================================================================
 * TeacherClinic v3 — عيادة نقاط الضعف، مؤشر الجاهزية الحتمي، الربط الثنائي،
 * الخطة اليومية، التقرير الأسبوعي، ومقيّم الرياضيات الآمن (SafeMath)
 * - Vanilla JS (UMD) متوافق مع المتصفح وNode vm بدون build
 * - عزل 100% بين المواد (subjectKey) · لا eval · لا Function · لا speechSynthesis
 * ============================================================================ */
(function (root) {
  'use strict';

  var _seenEvents = Object.create(null);
  var _seenOrder = [];
  var MAX_SEEN = 250;

  function _normSubj(s) {
    if (root.TeacherBrain && typeof root.TeacherBrain.normalizeSubject === 'function') {
      return root.TeacherBrain.normalizeSubject(s);
    }
    return String(s || '')
      .replace(/^[،,.:؛!?؟\-–—\s]+|[،,.:؛!?؟\-–—\s]+$/g, '')
      .trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function _cleanSubj(s) {
    if (root.TeacherBrain && typeof root.TeacherBrain.cleanSubjectName === 'function') {
      return root.TeacherBrain.cleanSubjectName(s);
    }
    return String(s == null ? '' : s)
      .replace(/^[،,.:؛!?؟\-–—\s]+|[،,.:؛!?؟\-–—\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function _clamp(v, lo, hi) {
    v = Number(v);
    if (!isFinite(v)) return lo;
    return Math.max(lo, Math.min(hi, v));
  }

  /* ==========================================================================
   * 1. SafeMath — مقيّم تعابير رياضية آمن (Recursive Descent بدون eval/Function)
   * ========================================================================== */
  var SAFE_FUNCS = {
    sqrt: Math.sqrt,
    abs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    log: Math.log10 ? Math.log10 : function (x) { return Math.log(x) / Math.LN10; },
    ln: Math.log,
    exp: Math.exp,
    round: Math.round,
    floor: Math.floor,
    ceil: Math.ceil,
    min: Math.min,
    max: Math.max
  };
  var SAFE_CONSTS = { pi: Math.PI, e: Math.E };

  function _tokenizeMath(expr) {
    var s = String(expr || '').trim();
    if (!s || s.length > 240) throw new Error('EMPTY_OR_LONG_EXPR');
    if (/(?:constructor|prototype|__proto__|window|global|function|eval|return|new\s)/i.test(s)) {
      throw new Error('FORBIDDEN_TOKEN');
    }
    var toks = [];
    var i = 0;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (/[0-9.]/.test(c)) {
        var j = i;
        while (j < s.length && /[0-9.eE]/.test(s[j])) {
          if ((s[j] === 'e' || s[j] === 'E') && j + 1 < s.length && (s[j + 1] === '+' || s[j + 1] === '-')) {
            j += 2;
            continue;
          }
          j++;
        }
        var num = Number(s.slice(i, j));
        if (!isFinite(num)) throw new Error('BAD_NUMBER');
        toks.push({ t: 'num', v: num });
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        var k = i;
        while (k < s.length && /[A-Za-z0-9_]/.test(s[k])) k++;
        toks.push({ t: 'id', v: s.slice(i, k) });
        i = k;
        continue;
      }
      if ('+-*/^(),'.indexOf(c) >= 0) {
        toks.push({ t: 'op', v: c });
        i++;
        continue;
      }
      throw new Error('UNEXPECTED_CHAR:' + c);
    }
    return toks;
  }

  function safeMathEval(expr, vars) {
    var toks = _tokenizeMath(expr);
    var pos = 0;
    var env = (vars && typeof vars === 'object') ? vars : {};

    function peek() { return toks[pos] || null; }
    function next() { return toks[pos++] || null; }

    function parseExpr() {
      var left = parseTerm();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        var op = next().v;
        var right = parseTerm();
        left = (op === '+') ? (left + right) : (left - right);
      }
      return left;
    }

    function parseTerm() {
      var left = parsePower();
      while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
        var op = next().v;
        var right = parsePower();
        if (op === '/') {
          if (right === 0) throw new Error('DIV_BY_ZERO');
          left = left / right;
        } else {
          left = left * right;
        }
      }
      return left;
    }

    function parsePower() {
      var base = parseUnary();
      if (peek() && peek().t === 'op' && peek().v === '^') {
        next();
        var exp = parsePower();
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary() {
      if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        var op = next().v;
        var val = parseUnary();
        return op === '-' ? -val : val;
      }
      return parsePrimary();
    }

    function parsePrimary() {
      var tk = peek();
      if (!tk) throw new Error('UNEXPECTED_EOF');
      if (tk.t === 'num') { next(); return tk.v; }
      if (tk.t === 'op' && tk.v === '(') {
        next();
        var v = parseExpr();
        var cl = next();
        if (!cl || cl.t !== 'op' || cl.v !== ')') throw new Error('MISSING_PAREN');
        return v;
      }
      if (tk.t === 'id') {
        next();
        var name = tk.v;
        if (peek() && peek().t === 'op' && peek().v === '(') {
          var fn = SAFE_FUNCS[name.toLowerCase()];
          if (typeof fn !== 'function') throw new Error('UNKNOWN_FUNC:' + name);
          next();
          var args = [];
          if (!peek() || !(peek().t === 'op' && peek().v === ')')) {
            args.push(parseExpr());
            while (peek() && peek().t === 'op' && peek().v === ',') {
              next();
              args.push(parseExpr());
            }
          }
          var endP = next();
          if (!endP || endP.t !== 'op' || endP.v !== ')') throw new Error('MISSING_FUNC_PAREN');
          return fn.apply(null, args);
        }
        if (Object.prototype.hasOwnProperty.call(env, name)) {
          var ev = Number(env[name]);
          if (!isFinite(ev)) throw new Error('BAD_VAR:' + name);
          return ev;
        }
        var lc = name.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(SAFE_CONSTS, lc)) return SAFE_CONSTS[lc];
        throw new Error('UNKNOWN_VAR:' + name);
      }
      throw new Error('SYNTAX_ERROR');
    }

    var res = parseExpr();
    if (pos !== toks.length) throw new Error('TRAILING_TOKENS');
    if (!isFinite(res)) throw new Error('NON_FINITE_RESULT');
    return res;
  }

  /* ==========================================================================
   * 2. الربط الثنائي الخفيف مع محركات النظام (Idempotent + Subject Isolated)
   * ========================================================================== */
  function syncOutcomeToEngines(data, evt) {
    if (!evt || typeof evt !== 'object') return { applied: false, reason: 'INVALID_EVENT' };
    var subj = String(evt.subject || '').trim();
    var skey = _normSubj(subj);
    if (!skey) return { applied: false, reason: 'MISSING_SUBJECT' };

    var idemKey = String(evt.key || (skey + '|' + (evt.unitId || '') + '|' + (evt.kind || '') + '|' + (evt.refId || '') + '|' + Math.floor((Number(evt.ts) || Date.now()) / 2000)));
    if (_seenEvents[idemKey]) return { applied: false, duplicate: true, key: idemKey };
    _seenEvents[idemKey] = true;
    _seenOrder.push(idemKey);
    if (_seenOrder.length > MAX_SEEN) {
      var oldK = _seenOrder.shift();
      delete _seenEvents[oldK];
    }

    var synced = [];
    var isCorrect = Boolean(evt.correct);
    var score01 = evt.score != null ? _clamp(Number(evt.score) > 1 ? Number(evt.score) / 100 : Number(evt.score), 0, 1) : (isCorrect ? 1 : 0);

    try {
      if (root.MasteryEngine && typeof root.MasteryEngine.recordAttempt === 'function') {
        var conceptName = String(evt.concept || evt.unitTitle || subj).slice(0, 80);
        root.MasteryEngine.recordAttempt(subj, conceptName, isCorrect, Math.round(score01 * 100));
        synced.push('MasteryEngine');
      }
    } catch (e) {}

    try {
      if (root.CognitiveEngine && typeof root.CognitiveEngine.recordQuizOutcome === 'function' && data) {
        var nodeId = skey + '::' + String(evt.unitId || 'general');
        root.CognitiveEngine.recordQuizOutcome(data, nodeId, isCorrect, {
          subject: subj,
          hintsUsed: Number(evt.hintsUsed) || 0,
          score: score01
        });
        synced.push('CognitiveEngine');
      }
    } catch (e) {}

    try {
      if (evt.kind === 'defense' && isCorrect && typeof root.addXp === 'function') {
        root.addXp(25);
        synced.push('XP');
      } else if (evt.kind === 'clinic_resolve' && typeof root.addXp === 'function') {
        root.addXp(15);
        synced.push('XP');
      }
    } catch (e) {}

    return { applied: true, key: idemKey, subjectKey: skey, synced: synced };
  }

  /* ==========================================================================
   * 3. مؤشر الجاهزية الحتمي (Readiness 0..100 + ثقة + أكبر 3 عوامل تخفض الرقم)
   * ========================================================================== */
  function _getDaysToExam(data, subject, nowMs) {
    try {
      var key = _normSubj(subject);
      if (!key || !data || !Array.isArray(data.exams)) return null;
      var now = Number(nowMs) || Date.now();
      var best = null;
      data.exams.forEach(function (ex) {
        if (!ex || ex.done) return;
        if (_normSubj(ex.subject || ex.title) !== key) return;
        var ts = Date.parse(String(ex.date || ex.starts_at || ''));
        if (isNaN(ts)) return;
        var days = Math.ceil((ts - now) / 86400000);
        if (days >= 0 && (best === null || days < best)) best = days;
      });
      return best;
    } catch (e) { return null; }
  }

  function computeReadiness(data, subject, nowMs) {
    var TB = root.TeacherBrain;
    if (!TB || !data) {
      return { subject: subject, score: 0, confidence: 'low', confidenceAr: 'منخفضة', daysToExam: null, factors: [], breakdown: {} };
    }
    var now = Number(nowMs) || Date.now();
    var units = TB.sliceSubjectCurriculum(data, subject);
    var sm = TB.getSubjectMemory(data, subject);
    var completed = sm.completedUnits || {};
    var totalUnits = units.length;
    var doneIds = Object.keys(completed);

    // C: Coverage (0..1)
    var C = totalUnits > 0 ? _clamp(doneIds.length / totalUnits, 0, 1) : 0;

    // M: Mastery (0..1) from defense scores + profile accuracy + MasteryEngine radar
    var scores = doneIds.map(function (id) { return Number(completed[id] && completed[id].score) || 0; }).filter(function (x) { return x > 0; });
    var avgDef = scores.length ? (scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) / 100 : 0;
    var prof = typeof TB.buildStudentProfile === 'function' ? TB.buildStudentProfile(data, subject) : { totalAttempts: 0, accuracyPct: null };
    var acc01 = prof.accuracyPct != null ? (prof.accuracyPct / 100) : avgDef;
    var M = scores.length ? _clamp(avgDef * 0.65 + acc01 * 0.35, 0, 1) : _clamp(acc01 * 0.6, 0, 1);

    // R: Retention (0..1) unified with FSRS-5 when available, else exponential decay
    var R = 0;
    var f5 = (root.FSRS5 && typeof root.FSRS5.predictRecall === 'function') ? root.FSRS5 : null;
    if (doneIds.length) {
      var rSum = 0;
      doneIds.forEach(function (id) {
        var rec = completed[id];
        var fCard = sm.fsrs && sm.fsrs[id];
        if (f5 && fCard && fCard.reps) {
          rSum += _clamp(f5.predictRecall(fCard, now), 0, 1);
          return;
        }
        var ts = Number(rec && rec.completedAt) || now;
        var days = Math.max(0, (now - ts) / 86400000);
        var scR = (rec && rec.score != null && isFinite(Number(rec.score))) ? Number(rec.score) : 80;
        var halfLife = (rec && rec.provisional) ? 2 : (scR < 72 ? 6 : 14);
        rSum += Math.exp(-days / halfLife);
      });
      R = _clamp(rSum / doneIds.length, 0, 1);
    }

    // W: Weak points health (0..1)
    var allWeak = Array.isArray(sm.weakPoints) ? sm.weakPoints : [];
    var openWeak = allWeak.filter(function (w) { return w && !w.resolved; });
    var openSev = openWeak.reduce(function (a, w) { return a + (Number(w.severity) || 2); }, 0);
    var W = _clamp(1 - (openSev / Math.max(6, openSev + 4)), 0, 1);
    if (openWeak.length === 0) W = 1;

    // P: redistribute ExamDNA weight (0.15) to M when ExamDNA not yet present
    var rawScore = 100 * (0.25 * C + 0.45 * M + 0.20 * R + 0.10 * W);
    var score = Math.round(_clamp(rawScore, 0, 100));

    var eventsCount = (Number(prof.totalAttempts) || 0) + doneIds.length * 3 + allWeak.length;
    var confidence = eventsCount >= 20 ? 'high' : (eventsCount >= 6 ? 'mid' : 'low');
    var confidenceAr = confidence === 'high' ? 'عالية' : (confidence === 'mid' ? 'متوسطة' : 'منخفضة');
    var daysToExam = _getDaysToExam(data, subject, now);

    // Top 3 negative factors
    var factors = [];
    if (C < 0.85 && totalUnits > 0) {
      factors.push({ key: 'coverage', impact: Math.round((1 - C) * 25), text: 'تغطية المنهج ' + doneIds.length + ' من ' + totalUnits + ' وحدة فقط' });
    }
    if (openWeak.length > 0) {
      factors.push({ key: 'weak', impact: Math.round((1 - W) * 15) + openWeak.length * 2, text: 'يوجد ' + openWeak.length + ' نقطة ضعف غير مغلقة بدليل' });
    }
    var decay = typeof TB.getDecayingUnit === 'function' ? TB.getDecayingUnit(data, subject, now) : null;
    if (decay) {
      factors.push({ key: 'decay', impact: Math.round((1 - R) * 20) + 4, text: 'وحدة «' + (decay.title || 'سابقة') + '» تضعف منذ ' + decay.daysAgo + ' أيام' });
    }
    if (M < 0.72 && (scores.length > 0 || prof.totalAttempts > 0)) {
      factors.push({ key: 'mastery', impact: Math.round((1 - M) * 35), text: 'متوسط الإتقان الحالي ' + Math.round(M * 100) + '% يحتاج تثبيتاً' });
    }
    factors.sort(function (a, b) { return b.impact - a.impact; });

    return {
      subject: _cleanSubj(subject),
      subjectKey: _normSubj(subject),
      score: score,
      confidence: confidence,
      confidenceAr: confidenceAr,
      daysToExam: daysToExam,
      openWeakCount: openWeak.length,
      completedUnits: doneIds.length,
      totalUnits: totalUnits,
      factors: factors.slice(0, 3),
      breakdown: {
        coverage: Math.round(C * 100),
        mastery: Math.round(M * 100),
        retention: Math.round(R * 100),
        weakHealth: Math.round(W * 100)
      }
    };
  }

  /* ==========================================================================
   * 4. عيادة نقاط الضعف ووضع Exam Blitz (أولوية رياضية + إغلاق بدليلين)
   * ========================================================================== */
  function buildClinicQueue(data, subject, opts) {
    opts = opts || {};
    var TB = root.TeacherBrain;
    if (!TB || !data) return { subject: subject, items: [], totalMinutes: 0, blitzMinutes: Number(opts.minutes) || 25 };
    var now = Number(opts.nowMs) || Date.now();
    var budgetMin = Math.max(10, Number(opts.minutes) || 25);
    var sm = TB.getSubjectMemory(data, subject);
    var skey = _normSubj(subject);
    var daysToExam = _getDaysToExam(data, subject, now);
    var urgency = daysToExam !== null ? (1 + 3 / (daysToExam + 1)) : 1;

    var candidates = [];

    // (أ) نقاط الضعف غير المحلولة في نفس المادة حصراً
    var openWeak = (Array.isArray(sm.weakPoints) ? sm.weakPoints : []).filter(function (w) { return w && !w.resolved; });
    openWeak.forEach(function (w) {
      var sev = _clamp(Number(w.severity) || 2, 1, 3);
      var hits = Math.max(1, Number(w.hits) || 1);
      var prio = sev * (1 + Math.log(1 + hits)) * 1.0 * urgency;
      candidates.push({
        id: w.id || ('wp_' + Math.random().toString(36).slice(2, 8)),
        kind: 'weak_point',
        subjectKey: skey,
        unitId: w.unitId || '',
        unitTitle: w.unitTitle || '',
        concept: w.concept || w.unitTitle || 'مفهوم يحتاج تثبيتاً',
        reason: w.reason || 'نقطة ضعف مسجّلة من حصة سابقة',
        question: w.question || '',
        estMin: 6,
        priority: Math.round(prio * 100) / 100,
        gainPerMin: Math.round((prio / 6) * 100) / 100
      });
    });

    // (أ-2) المغالطات المفاهيمية الصريحة (أولوية مضاعفة للتصحيح الفائق)
    var openMc = (Array.isArray(sm.misconceptions) ? sm.misconceptions : []).filter(function (m) { return m && !m.resolved; });
    openMc.forEach(function (m) {
      var sevM = _clamp(Number(m.severity) || (m.hypercorrection ? 3 : 2), 1, 3);
      var hitsM = Math.max(1, Number(m.hits) || 1);
      var hyperBoost = m.hypercorrection ? 1.35 : 1.0;
      var prioM = sevM * (1 + Math.log(1 + hitsM)) * hyperBoost * urgency;
      candidates.push({
        id: m.id || ('mc_' + Math.random().toString(36).slice(2, 8)),
        kind: 'misconception',
        subjectKey: skey,
        unitId: m.unitId || '',
        unitTitle: m.unitTitle || '',
        concept: m.concept || m.unitTitle || 'مغالطة مفاهيمية',
        reason: (m.hypercorrection ? 'تصحيح فائق: ' : 'مغالطة مفاهيمية: ') + (m.hypothesis || ''),
        question: '',
        estMin: 5,
        priority: Math.round(prioM * 100) / 100,
        gainPerMin: Math.round((prioM / 5) * 100) / 100
      });
    });

    // (ب) الوحدات المتلاشية حسب منحنى النسيان
    var decay = typeof TB.getDecayingUnit === 'function' ? TB.getDecayingUnit(data, subject, now) : null;
    if (decay) {
      var dPrio = 2.2 * (1 + Math.min(2, decay.daysAgo / 7)) * urgency;
      candidates.push({
        id: 'decay_' + decay.unitId,
        kind: 'decaying_unit',
        subjectKey: skey,
        unitId: decay.unitId,
        unitTitle: decay.title || 'وحدة سابقة',
        concept: decay.title || 'مراجعة وحدة متلاشية',
        reason: 'مرّ عليها ' + decay.daysAgo + ' أيام بدون مراجعة (آخر درجة ' + decay.lastScore + '%)',
        question: '',
        estMin: 8,
        priority: Math.round(dPrio * 100) / 100,
        gainPerMin: Math.round((dPrio / 8) * 100) / 100
      });
    }

    candidates.sort(function (a, b) { return b.gainPerMin - a.gainPerMin; });

    // اختيار جشع ضمن ميزانية الوقت مع سقف تنويع (لا تستحوذ وحدة واحدة على كل الجلسة إن وُجد غيرها)
    var selected = [];
    var usedMin = 0;
    var unitCount = Object.create(null);
    var maxPerUnit = candidates.length > 2 ? Math.max(1, Math.floor(candidates.length * 0.4) + 1) : 2;

    candidates.forEach(function (c) {
      if (usedMin + c.estMin > budgetMin && selected.length > 0) return;
      var uk = c.unitId || c.id;
      if ((unitCount[uk] || 0) >= maxPerUnit && candidates.length > 2) return;
      unitCount[uk] = (unitCount[uk] || 0) + 1;
      selected.push(c);
      usedMin += c.estMin;
    });

    return {
      subject: _cleanSubj(subject),
      subjectKey: skey,
      blitzMinutes: budgetMin,
      totalMinutes: usedMin,
      daysToExam: daysToExam,
      items: selected
    };
  }

  function resolveWeakPoint(data, subject, weakPointId, evidence) {
    var TB = root.TeacherBrain;
    if (!TB || !data) return { ok: false, reason: 'NO_BRAIN' };
    var sm = TB.getSubjectMemory(data, subject);
    var wp = (Array.isArray(sm.weakPoints) ? sm.weakPoints : []).find(function (w) { return w && w.id === weakPointId; });
    if (!wp) return { ok: false, reason: 'NOT_FOUND' };

    var ev = evidence && typeof evidence === 'object' ? evidence : {};
    var proofs = Array.isArray(ev.proofs) ? ev.proofs.filter(Boolean) : [];
    var uniqueProofs = proofs.filter(function (p, i, a) { return a.indexOf(p) === i; });
    var minScore = ev.defenseScore != null ? Number(ev.defenseScore) : 70;

    // قاعدة الإغلاق: يتطلب دليلين مختلفين على الأقل (مثلاً verifyCheck + twin/defense) ودرجة >= 70
    if (uniqueProofs.length < 2 || minScore < 70) {
      return {
        ok: false,
        closed: false,
        reason: 'يتطلب إغلاق نقطة الضعف دليلين مختلفين على الأقل (مثل نجاح التحقق + دفاع/سؤال بديل بدرجة 70%+).'
      };
    }

    wp.resolved = true;
    wp.resolution = {
      at: Number(ev.nowMs) || Date.now(),
      via: uniqueProofs,
      evidenceIds: Array.isArray(ev.evidenceIds) ? ev.evidenceIds : []
    };
    syncOutcomeToEngines(data, {
      kind: 'clinic_resolve',
      subject: subject,
      unitId: wp.unitId || '',
      concept: wp.concept || '',
      refId: wp.id,
      correct: true,
      score: minScore,
      ts: wp.resolution.at
    });
    return { ok: true, closed: true, weakPoint: wp };
  }

  function reopenWeakPoint(data, subject, weakPointId, nowMs) {
    var TB = root.TeacherBrain;
    if (!TB || !data) return { ok: false };
    var sm = TB.getSubjectMemory(data, subject);
    var wp = (Array.isArray(sm.weakPoints) ? sm.weakPoints : []).find(function (w) { return w && w.id === weakPointId; });
    if (!wp) return { ok: false };
    wp.resolved = false;
    wp.reopenedAt = Number(nowMs) || Date.now();
    wp.hits = (Number(wp.hits) || 1) + 1;
    wp.severity = Math.min(3, (Number(wp.severity) || 2) + 1);
    return { ok: true, reopened: true, weakPoint: wp };
  }

  /* ==========================================================================
   * 5. الخطة اليومية («ماذا أدرس في 25 دقيقة؟») + التقرير الأسبوعي الحتمي
   * ========================================================================== */
  function buildDailyPlan(data, subjects, minutes, nowMs) {
    var list = Array.isArray(subjects) ? subjects : [];
    var budget = Math.max(15, Number(minutes) || 25);
    var now = Number(nowMs) || Date.now();
    var all = [];

    list.forEach(function (subj) {
      var cleanS = _cleanSubj(subj);
      var r = computeReadiness(data, subj, now);
      if (r.totalUnits === 0) return;
      var q = buildClinicQueue(data, subj, { minutes: budget, nowMs: now });
      if (q.items.length) {
        var top = q.items[0];
        var why = r.daysToExam !== null
          ? ('الامتحان بعد ' + r.daysToExam + ' أيام وجاهزيتك التقديرية ' + r.score + '%')
          : ('جاهزيتك التقديرية ' + r.score + '% — إغلاق هذه النقطة يرفع ثباتك');
        all.push({
          subject: cleanS,
          subjectKey: r.subjectKey,
          kind: top.kind,
          unitId: top.unitId,
          title: top.concept,
          estMin: top.estMin,
          priority: top.priority,
          reason: why
        });
      } else if (r.completedUnits < r.totalUnits) {
        var urg = r.daysToExam !== null ? (1 + 3 / (r.daysToExam + 1)) : 1;
        all.push({
          subject: cleanS,
          subjectKey: r.subjectKey,
          kind: 'next_unit',
          unitId: '',
          title: 'استكمال الوحدة التالية في ' + cleanS,
          estMin: 12,
          priority: Math.round((1.5 * urg) * 100) / 100,
          reason: 'تغطية المنهج ' + r.completedUnits + '/' + r.totalUnits + ' (جاهزية ' + r.score + '%)'
        });
      }
    });

    all.sort(function (a, b) { return b.priority - a.priority; });
    var picked = [];
    var used = 0;
    all.forEach(function (item) {
      if (picked.length >= 4) return;
      if (used + item.estMin > budget && picked.length > 0) return;
      picked.push(item);
      used += item.estMin;
    });
    return { minutesBudget: budget, estimatedMinutes: used, items: picked };
  }

  function buildWeeklyReport(data, subjects, nowMs) {
    var TB = root.TeacherBrain;
    var now = Number(nowMs) || Date.now();
    var weekAgo = now - 7 * 86400000;
    var list = Array.isArray(subjects) ? subjects : [];
    var unitsMastered = 0;
    var weakClosed = 0;
    var scores = [];
    var bySubject = [];

    list.forEach(function (subj) {
      if (!TB) return;
      var sm = TB.getSubjectMemory(data, subj);
      var r = computeReadiness(data, subj, now);
      var comp = sm.completedUnits || {};
      Object.keys(comp).forEach(function (uid) {
        var c = comp[uid];
        if (c && Number(c.completedAt) >= weekAgo) {
          unitsMastered++;
          if (c.score) scores.push(Number(c.score));
        }
      });
      (sm.weakPoints || []).forEach(function (w) {
        if (w && w.resolved && w.resolution && Number(w.resolution.at) >= weekAgo) weakClosed++;
      });
      if (r.totalUnits > 0) {
        bySubject.push({ subject: _cleanSubj(subj), readiness: r.score, openWeak: r.openWeakCount });
      }
    });

    var avgScore = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : null;
    return {
      periodDays: 7,
      unitsMastered: unitsMastered,
      weakPointsClosed: weakClosed,
      avgDefenseScore: avgScore,
      subjects: bySubject
    };
  }


  /* ==========================================================================
   * 6. رادار الدورات وبصمة الدكتور (ExamDNA — استدلال إحصائي + توثيق حرفي)
   * ========================================================================== */
  var EXAM_VERBS = ['عرّف', 'عرف', 'علّل', 'علل', 'قارن', 'احسب', 'اشرح', 'اذكر', 'بيّن', 'بين', 'برهن', 'استنتج', 'فسّر', 'فسر', 'ما الفرق'];

  function _normArText(s) {
    return String(s || '')
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function verifyGroundedQuote(quote, sourceText) {
    var qNorm = _normArText(quote);
    var sNorm = _normArText(sourceText);
    if (!qNorm || !sNorm) return { ok: false, reason: 'EMPTY_TEXT' };
    var words = qNorm.split(' ').filter(Boolean);
    if (words.length < 5) return { ok: false, reason: 'QUOTE_TOO_SHORT', wordCount: words.length };
    var idx = sNorm.indexOf(qNorm);
    if (idx >= 0) return { ok: true, exact: true, offset: idx, wordCount: words.length };
    // Check contiguous 5-word window match
    for (var i = 0; i <= words.length - 5; i++) {
      var win = words.slice(i, i + 5).join(' ');
      var pos = sNorm.indexOf(win);
      if (pos >= 0) return { ok: true, exact: false, offset: pos, matchedWindow: win };
    }
    return { ok: false, reason: 'QUOTE_NOT_FOUND_IN_SOURCE' };
  }

  function _collectPastExamItems(data, subject) {
    var skey = _normSubj(subject);
    var items = [];
    if (!data || !skey) return items;
    var pools = [];
    if (Array.isArray(data.pastExams)) pools.push(data.pastExams);
    if (Array.isArray(data.pastQuestions)) pools.push(data.pastQuestions);
    if (Array.isArray(data.exams)) {
      pools.push(data.exams.filter(function (e) { return e && (e.text || e.questions || e.notes); }));
    }
    pools.forEach(function (arr) {
      arr.forEach(function (entry) {
        if (!entry) return;
        if (_normSubj(entry.subject || entry.course || entry.title) !== skey) return;
        if (Array.isArray(entry.questions)) {
          entry.questions.forEach(function (q) {
            items.push({
              paperId: String(entry.id || entry.year || 'p'),
              text: String((q && (q.text || q.question || q.q)) || q || '')
            });
          });
        } else if (entry.text || entry.notes) {
          items.push({
            paperId: String(entry.id || entry.year || 'p'),
            text: String(entry.text || entry.notes || '')
          });
        }
      });
    });
    return items.filter(function (it) { return it.text.trim().length >= 8; });
  }

  function buildExamDNA(data, subject) {
    var TB = root.TeacherBrain;
    var skey = _normSubj(subject);
    var units = (TB && typeof TB.sliceSubjectCurriculum === 'function') ? TB.sliceSubjectCurriculum(data, subject) : [];
    var pastItems = _collectPastExamItems(data, subject);
    var paperSet = Object.create(null);
    pastItems.forEach(function (it) { paperSet[it.paperId] = true; });
    var nPapers = Object.keys(paperSet).length;

    var verbs = {};
    pastItems.forEach(function (it) {
      var nt = _normArText(it.text);
      EXAM_VERBS.forEach(function (v) {
        var nv = _normArText(v);
        if ((' ' + nt + ' ').indexOf(' ' + nv + ' ') >= 0) verbs[v] = (verbs[v] || 0) + 1;
      });
    });

    var topicProbs = {};
    var alpha = 0.5;
    units.forEach(function (u) {
      if (!u || !u.id) return;
      var terms = (Array.isArray(u.keyTerms) && u.keyTerms.length ? u.keyTerms : [u.title]).slice(0, 6).map(_normArText).filter(function (t) { return t.length >= 3; });
      if (nPapers === 0) {
        topicProbs[u.id] = { unitId: u.id, title: u.title, k: 0, p: 0.5 };
        return;
      }
      var hitPapers = Object.create(null);
      pastItems.forEach(function (it) {
        var nt = _normArText(it.text);
        for (var i = 0; i < terms.length; i++) {
          if (nt.indexOf(terms[i]) >= 0) { hitPapers[it.paperId] = true; break; }
        }
      });
      var k = Object.keys(hitPapers).length;
      var p = (k + alpha) / (nPapers + 2 * alpha);
      topicProbs[u.id] = { unitId: u.id, title: u.title, k: k, p: Math.round(p * 1000) / 1000 };
    });

    var topTopics = Object.keys(topicProbs).map(function (id) { return topicProbs[id]; })
      .sort(function (a, b) { return b.p - a.p; })
      .slice(0, 4);

    return {
      subject: _cleanSubj(subject),
      subjectKey: skey,
      nPapers: nPapers,
      confidence: nPapers >= 3 ? 'high' : (nPapers >= 1 ? 'mid' : 'low'),
      confidenceNote: nPapers >= 3 ? 'تقدير إحصائي من ' + nPapers + ' دورات' : (nPapers >= 1 ? 'عيّنة صغيرة (' + nPapers + ' دورة) — تقدير أولي' : 'لا توجد دورات مرفوعة بعد — توزيع متساوٍ'),
      topicProbs: topicProbs,
      topTopics: topTopics,
      verbs: verbs
    };
  }

  var api = {
    SafeMath: { eval: safeMathEval },
    syncOutcomeToEngines: syncOutcomeToEngines,
    computeReadiness: computeReadiness,
    buildClinicQueue: buildClinicQueue,
    resolveWeakPoint: resolveWeakPoint,
    reopenWeakPoint: reopenWeakPoint,
    buildDailyPlan: buildDailyPlan,
    buildWeeklyReport: buildWeeklyReport,
    buildExamDNA: buildExamDNA,
    verifyGroundedQuote: verifyGroundedQuote
  };

  root.TeacherClinic = api;
  root.SafeMath = api.SafeMath;
  root.JMT = root.JMT || {};
  root.JMT.TeacherClinic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
