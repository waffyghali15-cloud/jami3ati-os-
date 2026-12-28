/* ============================================================================
 * ProblemSolver v3 (Phase 5) — مدرّب المسائل التوأم خطوة بخطوة (Parametric Twin)
 * - يولّد قوالب مسائل بمعاملات ويتحقق حسابياً 100% عبر SafeMath.eval (بلا eval/Function)
 * - تصنيف حتمي للأخطاء (إشارة، مضاعفات 10/وحدات، حسابي) + سلّم تلميحات من 3 مستويات
 * - توليد مسألة توأم بأرقام جديدة حتمياً عبر بذرة (Seed) للتأكد من الإتقان الحقيقي
 * ============================================================================ */
(function (root) {
  'use strict';

  function _evalMath(expr, vars) {
    if (root.SafeMath && typeof root.SafeMath.eval === 'function') {
      return root.SafeMath.eval(expr, vars);
    }
    if (root.TeacherClinic && root.TeacherClinic.SafeMath && typeof root.TeacherClinic.SafeMath.eval === 'function') {
      return root.TeacherClinic.SafeMath.eval(expr, vars);
    }
    throw new Error('SAFEMATH_UNAVAILABLE');
  }

  function _seededRand(seed) {
    var s = (Number(seed) >>> 0) || 1337;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function _normalizeArabicDigits(str) {
    var map = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '٬': '', '،': '.', ',': '.', '−': '-', '–': '-' };
    return String(str == null ? '' : str).trim().replace(/[٠-٩٬،,−–]/g, function (ch) { return map[ch] != null ? map[ch] : ch; });
  }

  function _withinTol(actual, expected, tolObj) {
    var rel = (tolObj && Number(tolObj.rel) > 0) ? Number(tolObj.rel) : 0.02;
    var absTol = (tolObj && Number(tolObj.abs) > 0) ? Number(tolObj.abs) : 1e-6;
    var diff = Math.abs(actual - expected);
    if (Math.abs(expected) < 1e-9) return diff <= Math.max(absTol, 1e-4);
    return diff <= Math.max(absTol, Math.abs(expected) * rel);
  }

  function _interpolate(text, values) {
    return String(text || '').replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(values, k) ? String(values[k]) : m;
    });
  }

  /* ==========================================================================
   * 1. بوابة التحقق الحتمي من القالب (validateTemplate)
   * ========================================================================== */
  function validateTemplate(tpl) {
    if (!tpl || typeof tpl !== 'object' || !tpl.problem || typeof tpl.problem !== 'object') {
      return { ok: false, reason: 'MISSING_PROBLEM_BLOCK' };
    }
    var p = tpl.problem;
    if (!String(p.statement || '').trim()) return { ok: false, reason: 'EMPTY_STATEMENT' };
    if (!p.params || typeof p.params !== 'object' || !Object.keys(p.params).length) {
      return { ok: false, reason: 'MISSING_PARAMS' };
    }
    if (!p.answer || !String(p.answer.expr || '').trim()) {
      return { ok: false, reason: 'MISSING_ANSWER_EXPR' };
    }
    if (!p.example || !p.example.values || p.example.answer == null) {
      return { ok: false, reason: 'MISSING_EXAMPLE_CHECK' };
    }
    var computed;
    try {
      computed = _evalMath(p.answer.expr, p.example.values);
    } catch (e) {
      return { ok: false, reason: 'EXPR_EVAL_ERROR:' + (e && e.message ? e.message : 'ERR') };
    }
    var expectedEx = Number(p.example.answer);
    if (!isFinite(expectedEx) || !_withinTol(computed, expectedEx, p.answer.tolerance)) {
      return { ok: false, reason: 'EXAMPLE_MISMATCH', computed: computed, expected: expectedEx };
    }
    if (Array.isArray(tpl.steps)) {
      for (var i = 0; i < tpl.steps.length; i++) {
        var st = tpl.steps[i];
        if (st && st.expect && st.expect.type === 'numeric' && st.expect.expr) {
          try {
            _evalMath(st.expect.expr, p.example.values);
          } catch (se) {
            return { ok: false, reason: 'STEP_EXPR_ERROR:' + (st.id || i) };
          }
        }
      }
    }
    return { ok: true, computedExample: computed };
  }

  /* ==========================================================================
   * 2. توليد نسخة مسألة حتمية من القالب (instantiate & nextTwin)
   * ========================================================================== */
  function instantiate(tpl, seed) {
    var v = validateTemplate(tpl);
    if (!v.ok) return { ok: false, reason: v.reason };

    var usedSeed = (Number(seed) >>> 0) || 101;
    var rnd = _seededRand(usedSeed);
    var p = tpl.problem;
    var values = {};

    Object.keys(p.params).forEach(function (k) {
      var spec = p.params[k] || {};
      var min = Number(spec.min != null ? spec.min : 1);
      var max = Number(spec.max != null ? spec.max : 10);
      var step = Number(spec.step || (spec.int ? 1 : 0.5));
      if (max < min) { var tmp = min; min = max; max = tmp; }
      var count = Math.max(1, Math.floor((max - min) / step) + 1);
      var pick = min + Math.floor(rnd() * count) * step;
      values[k] = spec.int ? Math.round(pick) : Math.round(pick * 100) / 100;
    });

    var expectedAnswer;
    try {
      expectedAnswer = _evalMath(p.answer.expr, values);
    } catch (e) {
      return { ok: false, reason: 'INSTANTIATE_EVAL_ERROR' };
    }
    expectedAnswer = Math.round(expectedAnswer * 10000) / 10000;

    var rawSteps = Array.isArray(tpl.steps) && tpl.steps.length ? tpl.steps : [
      {
        id: 's_compute',
        kind: 'compute',
        prompt: 'عوّض بالقيم المعطاة واحسب النتيجة النهائية' + (p.answer.units ? (' بوحدة (' + p.answer.units + ')') : '') + ':',
        expect: { type: 'numeric', expr: p.answer.expr, tolerance: p.answer.tolerance || { rel: 0.02 } },
        hints: ['حدّد المعطيات بدقة من نص المسألة.', 'طبّق العلاقة الرياضية المناسبة وعوّض بالأرقام.', 'تأكّد من الإشارة والوحدة القياسية.']
      }
    ];

    var steps = rawSteps.map(function (st, idx) {
      var exp = Object.assign({}, st.expect || {});
      var expVal = null;
      if (exp.type === 'numeric') {
        expVal = Math.round(_evalMath(exp.expr || p.answer.expr, values) * 10000) / 10000;
      }
      return {
        id: st.id || ('s' + (idx + 1)),
        kind: st.kind || 'compute',
        prompt: _interpolate(st.prompt || '', values),
        expect: exp,
        expectedValue: expVal,
        misconceptions: st.misconceptions || {},
        hints: Array.isArray(st.hints) ? st.hints.map(function (h) { return _interpolate(h, values); }) : [],
        solved: false,
        attempts: 0,
        hintLevel: 0
      };
    });

    return {
      ok: true,
      seed: usedSeed,
      subject: String(tpl.subject || ''),
      unitId: String(tpl.unitId || ''),
      statement: _interpolate(p.statement, values),
      values: values,
      units: String(p.answer.units || ''),
      expectedAnswer: expectedAnswer,
      steps: steps
    };
  }

  function nextTwin(tpl, prevSeed) {
    var base = (Number(prevSeed) >>> 0) || 101;
    return instantiate(tpl, base + 7919);
  }

  /* ==========================================================================
   * 3. فحص خطوة الطالب وتصنيف الخطأ حتمياً (checkStep)
   * ========================================================================== */
  function checkStep(instance, stepId, userAnswer) {
    if (!instance || !Array.isArray(instance.steps)) return { ok: false, reason: 'INVALID_INSTANCE' };
    var step = instance.steps.find(function (s) { return s.id === stepId; });
    if (!step) return { ok: false, reason: 'STEP_NOT_FOUND' };

    step.attempts = (step.attempts || 0) + 1;
    var exp = step.expect || {};

    if (exp.type === 'choice') {
      var chosenIdx = Number(userAnswer);
      var correctIdx = Number(exp.correct);
      if (chosenIdx === correctIdx) {
        step.solved = true;
        return { ok: true, correct: true, errorType: null, feedback: 'اختيار دقيق ✓' };
      }
      var tag = (step.misconceptions && step.misconceptions[String(chosenIdx)]) || 'concept_mismatch';
      step.hintLevel = Math.min(3, (step.hintLevel || 0) + 1);
      var hintTxt = (step.hints && step.hints[step.hintLevel - 1]) || 'راجع الشرط الأساسي للقانون قبل الاختيار.';
      return { ok: true, correct: false, errorType: tag, hintLevel: step.hintLevel, hint: hintTxt };
    }

    // Numeric step
    var normStr = _normalizeArabicDigits(userAnswer);
    var numVal = Number(normStr);
    if (normStr === '' || !isFinite(numVal)) {
      return { ok: true, correct: false, errorType: 'invalid_number', hint: 'أدخل قيمة رقمية واضحة (مثال: 12.5).' };
    }

    var target = Number(step.expectedValue);
    if (_withinTol(numVal, target, exp.tolerance)) {
      step.solved = true;
      return { ok: true, correct: true, errorType: null, expectedValue: target, feedback: 'إجابة حسابية دقيقة ✓' };
    }

    var errType = 'arithmetic';
    var errMsg = 'راجع خطوات التعويض والحساب.';
    if (Math.abs(target) > 1e-9 && _withinTol(-numVal, target, exp.tolerance)) {
      errType = 'sign';
      errMsg = 'القيمة العددية صحيحة لكن الإشارة معكوسة (+ / -).';
    } else if (Math.abs(target) > 1e-9 && (
      _withinTol(numVal * 10, target, exp.tolerance) ||
      _withinTol(numVal / 10, target, exp.tolerance) ||
      _withinTol(numVal * 100, target, exp.tolerance) ||
      _withinTol(numVal / 100, target, exp.tolerance) ||
      _withinTol(numVal * 1000, target, exp.tolerance) ||
      _withinTol(numVal / 1000, target, exp.tolerance)
    )) {
      errType = 'units_or_scale';
      errMsg = 'القيمة تختلف بمضاعف 10 — راجع تحويل الوحدات أو موضع الفاصلة العشرية.';
    }

    step.hintLevel = Math.min(3, (step.hintLevel || 0) + 1);
    var hText = (step.hints && step.hints[step.hintLevel - 1]) || errMsg;
    return {
      ok: true,
      correct: false,
      errorType: errType,
      feedback: errMsg,
      hintLevel: step.hintLevel,
      hint: hText,
      revealAnswer: step.hintLevel >= 3 ? target : null
    };
  }

  /* ==========================================================================
   * 4. قالب محلي احتياطي ذكي (عند الأوفلاين أو فشل توليد القالب)
   * ========================================================================== */
  function buildLocalFallbackTemplate(subject, unit) {
    var title = (unit && unit.title) || subject || 'مسألة تطبيقية';
    return {
      schemaVersion: 1,
      subject: String(subject || ''),
      unitId: (unit && unit.id) || '',
      source: 'local',
      problem: {
        statement: 'تطبيق عددي على «' + title + '»: إذا كانت الكمية الأولى تساوي {a} والكمية الثانية تساوي {b} وفق علاقة تناسب طردي، فاحسب الناتج عندما يُضرب المعاملان معاً ثم يُقسَم على 2.',
        params: {
          a: { min: 4, max: 16, step: 2, int: true },
          b: { min: 3, max: 12, step: 1, int: true }
        },
        answer: { expr: '(a * b) / 2', units: 'وحدة', tolerance: { rel: 0.01 } },
        example: { values: { a: 6, b: 4 }, answer: 12 }
      },
      steps: [
        {
          id: 's1',
          kind: 'setup',
          prompt: 'ما التعبير الرياضي الصحيح لحساب الناتج؟',
          expect: { type: 'choice', options: ['(a + b) / 2', '(a * b) / 2', 'a / (2 * b)'], correct: 1 },
          misconceptions: { '0': 'formula_swap', '2': 'formula_swap' },
          hints: ['المسألة تذكر «ضرب المعاملين» ثم القسمة على 2.', 'اختر الصيغة التي تحتوي على ضرب a في b في البسط.', 'الصيغة الصحيحة هي (a * b) / 2.']
        },
        {
          id: 's2',
          kind: 'compute',
          prompt: 'عوّض بالقيم a = {a} و b = {b} واحسب الناتج النهائي:',
          expect: { type: 'numeric', expr: '(a * b) / 2', tolerance: { rel: 0.01 } },
          hints: ['اضرب {a} في {b} أولاً.', 'اقسم حاصل الضرب على 2.', 'تحقّق من الحساب النهائي بدقة.']
        }
      ]
    };
  }


  /* ==========================================================================
   * 5. توليد مسألة حقيقية من نص المحاضرة عبر الذكاء الاصطناعي + بوابة تحقق حتمي
   *    (Phase 7: كمّي عبر SafeMath.eval مع إعادة محاولة تلقائية + استدلالي موثّق)
   * ========================================================================== */
  function validateReasoningTemplate(tpl, sourceText) {
    if (!tpl || typeof tpl !== 'object' || !tpl.problem || typeof tpl.problem !== 'object') {
      return { ok: false, reason: 'MISSING_PROBLEM_BLOCK' };
    }
    if (!String(tpl.problem.statement || '').trim()) return { ok: false, reason: 'EMPTY_STATEMENT' };
    if (!Array.isArray(tpl.steps) || tpl.steps.length < 2) return { ok: false, reason: 'TOO_FEW_STEPS' };
    for (var i = 0; i < tpl.steps.length; i++) {
      var st = tpl.steps[i];
      if (!st || !String(st.prompt || '').trim()) return { ok: false, reason: 'EMPTY_STEP_PROMPT' };
      if (!st.expect || st.expect.type !== 'choice' || !Array.isArray(st.expect.options) || st.expect.options.length < 2) {
        return { ok: false, reason: 'INVALID_STEP_OPTIONS:' + i };
      }
      var ci = Number(st.expect.correct);
      if (!isFinite(ci) || ci < 0 || ci >= st.expect.options.length) {
        return { ok: false, reason: 'INVALID_CORRECT_INDEX:' + i };
      }
    }
    var quoteOk = true;
    if (sourceText && tpl.sourceQuote && root.TeacherClinic && typeof root.TeacherClinic.verifyGroundedQuote === 'function') {
      var qv = root.TeacherClinic.verifyGroundedQuote(tpl.sourceQuote, sourceText);
      quoteOk = Boolean(qv && qv.ok);
    }
    return { ok: true, grounded: quoteOk };
  }

  function instantiateReasoning(tpl, seed) {
    var v = validateReasoningTemplate(tpl, '');
    if (!v.ok) return { ok: false, reason: v.reason };
    var usedSeed = (Number(seed) >>> 0) || 101;
    var steps = tpl.steps.map(function (st, idx) {
      return {
        id: st.id || ('r' + (idx + 1)),
        kind: st.kind || 'reasoning',
        prompt: String(st.prompt || ''),
        expect: {
          type: 'choice',
          options: st.expect.options.slice(),
          correct: Number(st.expect.correct) || 0
        },
        expectedValue: null,
        misconceptions: st.misconceptions || {},
        hints: Array.isArray(st.hints) ? st.hints.slice() : [],
        solved: false,
        attempts: 0,
        hintLevel: 0
      };
    });
    return {
      ok: true,
      mode: 'reasoning',
      seed: usedSeed,
      subject: String(tpl.subject || ''),
      unitId: String(tpl.unitId || ''),
      statement: String(tpl.problem.statement || ''),
      sourceQuote: String(tpl.sourceQuote || ''),
      grounded: Boolean(tpl.grounded),
      values: {},
      units: '',
      expectedAnswer: 'تم التحقق من التسلسل الاستدلالي بالكامل',
      steps: steps
    };
  }

  async function generateTemplateForUnit(data, subject, unit, opts) {
    opts = opts || {};
    var TB = root.TeacherBrain;
    var subj = String(subject || '').trim();
    var u = unit || { id: '', title: subj, text: '' };
    var uText = String(u.text || '').slice(0, 3200);
    var unitType = opts.forceMode || ((TB && typeof TB.detectUnitPedagogy === 'function') ? TB.detectUnitPedagogy(u) : 'conceptual');
    var isQuant = (unitType === 'quantitative');

    if (!TB || typeof TB.callJson !== 'function' || !uText.trim()) {
      var fb0 = buildLocalFallbackTemplate(subj, u);
      fb0.mode = 'quantitative';
      fb0.fallbackReason = !uText.trim() ? 'لا يوجد نص محاضرة كافٍ للتوليد.' : 'وضع محلي احتياطي.';
      return { ok: true, source: 'local', mode: 'quantitative', tpl: fb0 };
    }

    if (isQuant) {
      var qSys = [
        'أنت أستاذ جامعي في مادة «' + subj + '» تبني قالب مسألة حسابية بمعاملات (Parametric Twin) من نص الوحدة المرفق حصراً.',
        'قواعد صارمة:',
        '1) استخدم في answer.expr و step.expect.expr عمليات حسابية صالحة فقط: + - * / ^ sqrt() abs() sin() cos() tan() log() ln() exp() وأسماء المعاملات الإنجليزية المعرّفة في params.',
        '2) يجب أن يطابق example.answer ناتج حساب answer.expr عند التعويض بقيم example.values بدقة.',
        '3) أجب بـ JSON صالح فقط بلا أي نص خارج JSON.'
      ].join('\n');

      var qSchema =
        '{"schemaVersion":1,"problem":{"statement":"نص مسألة جامعية من الوحدة تستخدم {x} و {y}","params":{"x":{"min":2,"max":10,"step":1,"int":true},"y":{"min":4,"max":20,"step":2,"int":true}},"answer":{"expr":"x * y","units":"وحدة","tolerance":{"rel":0.02}},"example":{"values":{"x":3,"y":8},"answer":24}},"steps":[{"id":"s1","kind":"setup","prompt":"ما القانون المناسب؟","expect":{"type":"choice","options":["قانون 1","قانون 2","قانون 3"],"correct":0},"misconceptions":{"1":"formula_swap","2":"formula_swap"},"hints":["تلميح 1","تلميح 2","تلميح 3"]},{"id":"s2","kind":"compute","prompt":"عوّض واحسب النتيجة لـ x={x} و y={y}:","expect":{"type":"numeric","expr":"x * y","tolerance":{"rel":0.02}},"hints":["تلميح 1","تلميح 2","تلميح 3"]}]}';

      var lastErr = '';
      for (var attempt = 0; attempt < 2; attempt++) {
        var retryNote = lastErr ? ('\nتنبيه تصحيح للمحاولة السابقة التي رُفضت بسبب (' + lastErr + '): تأكد أن example.answer يساوي ناتج expr بدقة وأن كل المتغيرات معرّفة في params.') : '';
        var qUser = 'الوحدة: ' + String(u.title || subj) + '\nالصيغ: ' + JSON.stringify(u.formulas || []) + '\nنص الوحدة:\n' + uText + '\nأعد JSON بهذا الهيكل حصراً:\n' + qSchema + retryNote;
        var res = await TB.callJson(qSys, [{ text: qUser }], 3072);
        if (!res || !res.ok || !res.data) {
          lastErr = (res && res.reason) || 'AI_CALL_FAILED';
          continue;
        }
        var cand = Object.assign({ schemaVersion: 1, subject: subj, unitId: u.id || '', source: 'gemini', model: res.model || '', mode: 'quantitative' }, res.data);
        var chk = validateTemplate(cand);
        if (chk.ok) {
          return { ok: true, source: 'gemini', model: res.model || '', mode: 'quantitative', verifiedMath: true, tpl: cand };
        }
        lastErr = chk.reason + (chk.computed != null ? (' (computed=' + chk.computed + ', expected=' + chk.expected + ')') : '');
      }
      var fbQ = buildLocalFallbackTemplate(subj, u);
      fbQ.mode = 'quantitative';
      fbQ.fallbackReason = 'تعذّر التحقق الحسابي من القالب المولّد (' + lastErr + ') — تم التبديل للقالب المحلي الموثوق.';
      return { ok: true, source: 'local', mode: 'quantitative', tpl: fbQ };
    }

    // Non-quantitative (conceptual / comparative / procedural): Socratic Reasoning Case grounded in lecture
    var rSys = [
      'أنت أستاذ جامعي في مادة «' + subj + '» تبني حالة تطبيقية استدلالية (3 خطوات سقراطية متسلسلة) من نص الوحدة المرفق حصراً.',
      'يجب أن تُرفق في sourceQuote اقتباساً حرفياً متجاوراً (6 كلمات على الأقل) من نص الوحدة يدعم الحل.',
      'أجب بـ JSON صالح فقط بلا أي نص خارج JSON.'
    ].join('\n');
    var rSchema =
      '{"schemaVersion":1,"mode":"reasoning","sourceQuote":"اقتباس حرفي من نص الوحدة (6 كلمات على الأقل)","problem":{"statement":"حالة علمية أو سيناريو امتحاني قصير من الوحدة يتطلب تحليلاً خطوة بخطوة"},"steps":[{"id":"r1","kind":"setup","prompt":"الخطوة 1 (تحديد المبدأ/الآلية): ...","expect":{"type":"choice","options":["خيار 1","خيار 2","خيار 3"],"correct":0},"hints":["تلميح 1","تلميح 2","تلميح 3"]},{"id":"r2","kind":"analysis","prompt":"الخطوة 2 (تطبيق الشرط/التعليل): ...","expect":{"type":"choice","options":["خيار 1","خيار 2","خيار 3"],"correct":1},"hints":["تلميح 1","تلميح 2","تلميح 3"]},{"id":"r3","kind":"check","prompt":"الخطوة 3 (الاستنتاج النهائي وتجنب الفخ): ...","expect":{"type":"choice","options":["خيار 1","خيار 2","خيار 3"],"correct":2},"hints":["تلميح 1","تلميح 2","تلميح 3"]}]}';
    var rUser = 'الوحدة: ' + String(u.title || subj) + '\nنص الوحدة:\n' + uText + '\nأعد JSON بهذا الهيكل حصراً:\n' + rSchema;
    var rRes = await TB.callJson(rSys, [{ text: rUser }], 3072);
    if (rRes && rRes.ok && rRes.data) {
      var rCand = Object.assign({ schemaVersion: 1, subject: subj, unitId: u.id || '', source: 'gemini', model: rRes.model || '', mode: 'reasoning' }, rRes.data);
      var rChk = validateReasoningTemplate(rCand, uText);
      if (rChk.ok) {
        rCand.grounded = Boolean(rChk.grounded);
        return { ok: true, source: 'gemini', model: rRes.model || '', mode: 'reasoning', grounded: Boolean(rChk.grounded), tpl: rCand };
      }
    }
    var fbR = buildLocalFallbackTemplate(subj, u);
    fbR.mode = 'quantitative';
    fbR.fallbackReason = 'تم التبديل للقالب المحلي الاحتياطي.';
    return { ok: true, source: 'local', mode: 'quantitative', tpl: fbR };
  }

  var api = {
    validateTemplate: validateTemplate,
    instantiate: instantiate,
    nextTwin: nextTwin,
    checkStep: checkStep,
    buildLocalFallbackTemplate: buildLocalFallbackTemplate,
    validateReasoningTemplate: validateReasoningTemplate,
    instantiateReasoning: instantiateReasoning,
    generateTemplateForUnit: generateTemplateForUnit
  };

  root.ProblemSolver = api;
  root.JMT = root.JMT || {};
  root.JMT.ProblemSolver = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
