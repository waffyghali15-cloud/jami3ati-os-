/* ============================================================================
   خوارزمية FSRS-5 القياسية الخالصة (الاستقرار S، الصعوبة D، احتمال التذكّر R) — v93
   - تنفيذ رياضي نقي مستقل عن الواجهة (UMD: window.FSRS5 + module.exports)
   - يُشغّل بوابة الكمين في عقل المعلّم تلقائياً عند هبوط R تحت 85%
   - محصّن ضد NaN وInfinity وقفزات الساعة الزمنية
   ============================================================================ */
(function (root) {
  'use strict';

  /* معاملات FSRS-5 القياسية (19 وزناً) */
  var W = [
    0.40255, 1.18385, 3.173, 15.69105,
    7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925, 1.9395,
    0.11, 0.29605, 2.2698, 0.2315,
    2.9898, 0.51655, 0.6621
  ];
  var DECAY = -0.5;
  var FACTOR = 19 / 81; // يضمن R(S, S) === 0.90
  var DAY_MS = 86400000;
  var TARGET_RETENTION = 0.90;
  var AMBUSH_THRESHOLD = 0.85;

  function _clamp(v, lo, hi) {
    var n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  }

  function _safeDays(fromMs, toMs) {
    var a = Number(fromMs);
    var b = Number(toMs);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
    return Math.min(36500, (b - a) / DAY_MS);
  }

  function createCard(id, nowMs) {
    var ts = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    return {
      id: String(id || ''),
      s: 0,
      d: 5,
      reps: 0,
      lapses: 0,
      lastReview: ts,
      due: ts,
      state: 'new', // new | learning | review | relearning
      examRisk: false
    };
  }

  function initStability(rating) {
    var r = Math.round(_clamp(rating, 1, 4));
    return Math.max(0.1, W[r - 1]);
  }

  function initDifficulty(rating) {
    var r = _clamp(rating, 1, 4);
    return _clamp(W[4] - Math.exp(W[5] * (r - 1)) + 1, 1, 10);
  }

  function meanReversion(initD, d) {
    return _clamp(W[7] * initD + (1 - W[7]) * d, 1, 10);
  }

  function nextDifficulty(d, rating) {
    var r = _clamp(rating, 1, 4);
    var delta = -W[6] * (r - 3);
    var damped = d + delta * ((10 - d) / 9);
    return meanReversion(initDifficulty(4), damped);
  }

  function retrievability(elapsedDays, stability) {
    var s = Number(stability);
    var t = Math.max(0, Number(elapsedDays) || 0);
    if (!Number.isFinite(s) || s <= 0) return 0;
    if (t <= 0) return 1;
    return _clamp(Math.pow(1 + FACTOR * (t / s), DECAY), 0, 1);
  }

  function predictRecall(card, nowMs) {
    if (!card || card.state === 'new' || !card.reps) return 0;
    var s = Number(card.s || card.stability || 0);
    if (!Number.isFinite(s) || s <= 0) return 0;
    var now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    var elapsed = _safeDays(card.lastReview || now, now);
    return retrievability(elapsed, s);
  }

  function nextInterval(stability, desiredRetention) {
    var s = Math.max(0.1, Number(stability) || 0.1);
    var r = _clamp(desiredRetention || TARGET_RETENTION, 0.7, 0.98);
    var raw = (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
    return Math.max(1, Math.min(365, Math.round(raw)));
  }

  function nextRecallStability(d, s, r, rating) {
    var hardPenalty = rating === 2 ? W[15] : 1;
    var easyBonus = rating === 4 ? W[16] : 1;
    var gain = Math.exp(W[8]) *
      (11 - d) *
      Math.pow(Math.max(0.1, s), -W[9]) *
      (Math.exp((1 - r) * W[10]) - 1) *
      hardPenalty *
      easyBonus;
    return _clamp(s * (1 + Math.max(0, gain)), 0.1, 36500);
  }

  function nextForgetStability(d, s, r) {
    var sf = W[11] *
      Math.pow(Math.max(1, d), -W[12]) *
      (Math.pow(Math.max(0.1, s) + 1, W[13]) - 1) *
      Math.exp((1 - r) * W[14]);
    return _clamp(Math.min(sf, s), 0.1, 36500);
  }

  function shortTermStability(s, rating) {
    var base = Math.max(0.1, Number(s) || 0.4);
    var mult = Math.exp(W[17] * (_clamp(rating, 1, 4) - 3 + W[18]));
    return _clamp(base * mult, 0.1, 36500);
  }

  /* rating: 1=Again, 2=Hard, 3=Good, 4=Easy */
  function review(card, rating, nowMs) {
    var now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    var r = Math.round(_clamp(rating, 1, 4));
    var c = card ? Object.assign({}, card) : createCard('', now);
    var prevReps = Math.max(0, Math.floor(Number(c.reps) || 0));
    var prevLapses = Math.max(0, Math.floor(Number(c.lapses) || 0));
    var s = Number(c.s || c.stability || 0);
    var d = _clamp(c.d || c.difficulty || 5, 1, 10);
    var elapsed = prevReps > 0 ? _safeDays(c.lastReview || now, now) : 0;
    var curR = (prevReps > 0 && s > 0) ? retrievability(elapsed, s) : 0;

    var newS, newD, newState, intervalDays, lapses = prevLapses;
    if (prevReps === 0 || s <= 0) {
      newS = initStability(r);
      newD = initDifficulty(r);
      newState = r === 1 ? 'learning' : 'review';
      intervalDays = r === 1 ? 1 : nextInterval(newS, TARGET_RETENTION);
    } else if (elapsed < 0.5) {
      newS = shortTermStability(s, r);
      newD = nextDifficulty(d, r);
      newState = r === 1 ? 'relearning' : 'review';
      if (r === 1) lapses++;
      intervalDays = r === 1 ? 1 : nextInterval(newS, TARGET_RETENTION);
    } else if (r === 1) {
      newS = nextForgetStability(d, s, curR);
      newD = nextDifficulty(d, r);
      newState = 'relearning';
      lapses++;
      intervalDays = 1;
    } else {
      newS = nextRecallStability(d, s, curR, r);
      newD = nextDifficulty(d, r);
      newState = 'review';
      intervalDays = nextInterval(newS, TARGET_RETENTION);
    }

    var dueMs = now + intervalDays * DAY_MS;
    return {
      id: String(c.id || ''),
      s: Math.round(newS * 1000) / 1000,
      d: Math.round(newD * 1000) / 1000,
      reps: prevReps + 1,
      lapses: lapses,
      lastReview: now,
      due: dueMs,
      intervalDays: intervalDays,
      retrievabilityNow: 1,
      state: newState,
      examRisk: r === 1 ? true : (r >= 3 ? false : Boolean(c.examRisk))
    };
  }

  function needsAmbush(card, nowMs, threshold) {
    if (!card || !card.reps) return false;
    var th = Number.isFinite(Number(threshold)) ? Number(threshold) : AMBUSH_THRESHOLD;
    if (card.examRisk) return true;
    return predictRecall(card, nowMs) < th;
  }

  var api = {
    W: W,
    DECAY: DECAY,
    FACTOR: FACTOR,
    TARGET_RETENTION: TARGET_RETENTION,
    AMBUSH_THRESHOLD: AMBUSH_THRESHOLD,
    createCard: createCard,
    retrievability: retrievability,
    predictRecall: predictRecall,
    nextInterval: nextInterval,
    review: review,
    needsAmbush: needsAmbush
  };

  root.FSRS5 = api;
  root.JMT = root.JMT || {};
  root.JMT.FSRS5 = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
