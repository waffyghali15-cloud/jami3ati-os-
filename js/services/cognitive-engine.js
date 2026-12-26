/* ============================================================================
   جامعتي OS — المحرك المعرفي الموحّد (V10 Batch 2 — Production-Locked)
   - UMD + Dependency Injection (`globalThis.JMT.CognitiveEngine` + Node require)
   - Anti-NaN pure math + single source of truth (Recall vs. Transfer)
   - Whole-syllabus calibrated score prediction + 3-trajectory simulator
   - 4-category silent mistake autopsy + ActiveDwellTracker + dual-condition fatigue guard
   ============================================================================ */
(function (root, factory) {
  var osKernel = (root.JMT && root.JMT.OSKernel) || root.OSKernel || null;
  var fsrsRef = (typeof root.fsrsNext === 'function') ? { fsrsNext: root.fsrsNext } : null;
  var api = factory({ OSKernel: osKernel, FSRS: fsrsRef });
  root.JMT = root.JMT || {};
  root.JMT.CognitiveEngine = api;
  root.CognitiveEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (defaultDeps) {
  'use strict';

  var UNSEEN_CAP = 0.85;
  var UNSTUDIED_BASE = 0.15;
  var RECALL_WEIGHT = 0.45;
  var TRANSFER_WEIGHT = 0.55;
  var COLD_MIN_OBS = 5;
  var COLD_MIN_COV = 0.05;
  var IDLE_PAUSE_MS = 25000;
  var CAL_MIN = 0.75;
  var CAL_MAX = 1.25;
  var FATIGUE_MIN_SESSION_MIN = 25;
  var MASTERED_THRESHOLD = 0.75;

  /* ---------------- تحصين رياضي ضد NaN وInfinity ---------------- */
  function finiteOr(x, fallback) {
    var fb = (typeof fallback === 'number' && Number.isFinite(fallback)) ? fallback : 0;
    var n = Number(x);
    return Number.isFinite(n) ? n : fb;
  }

  function clamp01(x) {
    var n = Number(x);
    if (!Number.isFinite(n)) return 0;
    return n < 0 ? 0 : (n > 1 ? 1 : n);
  }

  function safeDiv(a, b, fallback) {
    var fb = (typeof fallback === 'number' && Number.isFinite(fallback)) ? fallback : 0;
    var na = Number(a);
    var nb = Number(b);
    if (!Number.isFinite(na) || !Number.isFinite(nb) || nb === 0) return fb;
    var r = na / nb;
    return Number.isFinite(r) ? r : fb;
  }

  function createCognitiveEngine(deps) {
    deps = deps || {};
    var K = deps.OSKernel || null;
    var FSRS = deps.FSRS || null;
    var nowFn = (typeof deps.nowMsFn === 'function') ? deps.nowMsFn : Date.now;

    function _safeElapsedDays(prevMs, nowMs) {
      if (K && typeof K.safeElapsedDays === 'function') return K.safeElapsedDays(prevMs, nowMs);
      var p = Number(prevMs), n = Number(nowMs);
      if (!Number.isFinite(p) || !Number.isFinite(n) || n <= p) return 0;
      return Math.min(3650, Math.max(0, (n - p) / 86400000));
    }

    function _localDateKey(ms, tzOff) {
      if (K && typeof K.localDateKey === 'function') return K.localDateKey(ms, tzOff);
      var d = new Date(Number.isFinite(Number(ms)) ? Number(ms) : nowFn());
      var y = d.getFullYear(), m = ('0' + (d.getMonth() + 1)).slice(-2), dy = ('0' + d.getDate()).slice(-2);
      return y + '-' + m + '-' + dy;
    }

    function _ensureOs(state) {
      if (!state || typeof state !== 'object') state = {};
      if (K && typeof K.migrateDataSchema === 'function') {
        K.migrateDataSchema(state);
      } else {
        if (!state.os || typeof state.os !== 'object') state.os = {};
        if (!Array.isArray(state.os.events)) state.os.events = [];
      }
      if (!state.os.twin || typeof state.os.twin !== 'object') {
        state.os.twin = createEmptyTwin();
      }
      return state.os.twin;
    }

    function createEmptyTwin() {
      return {
        nodes: {},
        predictions: {},
        calibration: { factor: 1.0, history: [], bySubject: {} },
        profile: {
          hourBuckets: {},
          focusSamples: [],
          channelScores: { text: 0, audio: 0, table: 0, practice: 0 },
          lastStudyBySubject: {},
          recentMistakes: [],
          recentResponses: []
        },
        paceBySubject: {},
        dwell: { byPage: {}, totalActiveMs: 0, backtracks: 0 },
        updatedAt: 0
      };
    }

    function _defaultNode(id, info) {
      info = info || {};
      return {
        id: String(id),
        subject: String(info.subject || ''),
        bookId: info.bookId || '',
        lectureId: info.lectureId || null,
        title: String(info.title || id),
        pageStart: Math.max(1, Math.floor(finiteOr(info.pageStart, 1))),
        pageEnd: Math.max(1, Math.floor(finiteOr(info.pageEnd || info.pageStart, 1))),
        weight: Math.max(0.1, finiteOr(info.weight, 1)),
        recallStability: 0,
        recallDifficulty: 5.0,
        recallReps: 0,
        recallRetrievability: 0,
        transferMastery: 0,
        bktPL: UNSTUDIED_BASE,
        readiness: 0,
        attempts: 0,
        correct: 0,
        wrong: 0,
        untimedCorrect: 0,
        unseenPassed: false,
        lastTs: 0,
        lastRecallTs: 0,
        lastDwellMs: 0,
        backtracks: 0,
        hasteErrors: 0,
        pressureErrors: 0,
        confusionErrors: 0,
        prereqGapErrors: 0,
        distractorCounts: {},
        prereqs: Array.isArray(info.prereqs) ? info.prereqs.slice() : []
      };
    }

    function sanitizeTwinState(twin) {
      if (!twin || typeof twin !== 'object') return createEmptyTwin();
      if (!twin.nodes || typeof twin.nodes !== 'object') twin.nodes = {};
      if (!twin.predictions || typeof twin.predictions !== 'object') twin.predictions = {};
      if (!twin.calibration || typeof twin.calibration !== 'object') twin.calibration = { factor: 1.0, history: [], bySubject: {} };
      if (!twin.profile || typeof twin.profile !== 'object') twin.profile = createEmptyTwin().profile;
      if (!twin.paceBySubject || typeof twin.paceBySubject !== 'object') twin.paceBySubject = {};
      if (!twin.dwell || typeof twin.dwell !== 'object') twin.dwell = { byPage: {}, totalActiveMs: 0, backtracks: 0 };

      twin.calibration.factor = Math.max(CAL_MIN, Math.min(CAL_MAX, finiteOr(twin.calibration.factor, 1.0)));
      if (!Array.isArray(twin.calibration.history)) twin.calibration.history = [];
      if (!twin.calibration.bySubject || typeof twin.calibration.bySubject !== 'object') twin.calibration.bySubject = {};

      twin.dwell.totalActiveMs = Math.max(0, finiteOr(twin.dwell.totalActiveMs, 0));
      twin.dwell.backtracks = Math.max(0, Math.floor(finiteOr(twin.dwell.backtracks, 0)));
      if (!twin.dwell.byPage || typeof twin.dwell.byPage !== 'object') twin.dwell.byPage = {};

      var p = twin.profile;
      if (!p.hourBuckets || typeof p.hourBuckets !== 'object') p.hourBuckets = {};
      if (!Array.isArray(p.focusSamples)) p.focusSamples = [];
      if (!p.channelScores || typeof p.channelScores !== 'object') p.channelScores = { text: 0, audio: 0, table: 0, practice: 0 };
      if (!p.lastStudyBySubject || typeof p.lastStudyBySubject !== 'object') p.lastStudyBySubject = {};
      if (!Array.isArray(p.recentMistakes)) p.recentMistakes = [];
      if (!Array.isArray(p.recentResponses)) p.recentResponses = [];
      p.recentResponses = p.recentResponses.map(function (r) { return Math.max(0, finiteOr(r, 0)); }).filter(Number.isFinite).slice(-40);
      p.recentMistakes = p.recentMistakes.slice(-60);

      Object.keys(twin.nodes).forEach(function (nid) {
        var n = twin.nodes[nid];
        if (!n || typeof n !== 'object') { delete twin.nodes[nid]; return; }
        n.id = String(n.id || nid);
        n.weight = Math.max(0, finiteOr(n.weight, 1));
        n.recallStability = Math.max(0, finiteOr(n.recallStability, 0));
        n.recallDifficulty = Math.max(1, Math.min(10, finiteOr(n.recallDifficulty, 5)));
        n.recallReps = Math.max(0, Math.floor(finiteOr(n.recallReps, 0)));
        n.recallRetrievability = clamp01(n.recallRetrievability);
        n.transferMastery = clamp01(n.transferMastery);
        n.bktPL = clamp01(n.bktPL);
        n.unseenPassed = !!n.unseenPassed;
        if (!n.unseenPassed) {
          n.transferMastery = Math.min(UNSEEN_CAP, n.transferMastery);
        }
        n.readiness = clamp01(n.readiness);
        if (!n.unseenPassed) {
          n.readiness = Math.min(UNSEEN_CAP, n.readiness);
        }
        n.attempts = Math.max(0, Math.floor(finiteOr(n.attempts, 0)));
        n.correct = Math.max(0, Math.floor(finiteOr(n.correct, 0)));
        n.wrong = Math.max(0, Math.floor(finiteOr(n.wrong, 0)));
        n.untimedCorrect = Math.max(0, Math.floor(finiteOr(n.untimedCorrect, 0)));
        n.lastTs = Math.max(0, finiteOr(n.lastTs, 0));
        n.lastRecallTs = Math.max(0, finiteOr(n.lastRecallTs, 0));
        n.lastDwellMs = Math.max(0, finiteOr(n.lastDwellMs, 0));
        n.backtracks = Math.max(0, Math.floor(finiteOr(n.backtracks, 0)));
        n.hasteErrors = Math.max(0, Math.floor(finiteOr(n.hasteErrors, 0)));
        n.pressureErrors = Math.max(0, Math.floor(finiteOr(n.pressureErrors, 0)));
        n.confusionErrors = Math.max(0, Math.floor(finiteOr(n.confusionErrors, 0)));
        n.prereqGapErrors = Math.max(0, Math.floor(finiteOr(n.prereqGapErrors, 0)));
        if (!n.distractorCounts || typeof n.distractorCounts !== 'object') n.distractorCounts = {};
      });

      Object.keys(twin.predictions).forEach(function (subj) {
        var pr = twin.predictions[subj];
        if (!pr || typeof pr !== 'object') { delete twin.predictions[subj]; return; }
        if (pr.calibrated) {
          pr.score = Math.round(clamp01(safeDiv(pr.score, 100, 0)) * 1000) / 10;
          pr.confidenceBand = Math.max(0, Math.min(35, finiteOr(pr.confidenceBand, 15)));
        } else {
          pr.score = null;
          pr.confidenceBand = null;
        }
        pr.recallScore = Math.round(clamp01(safeDiv(pr.recallScore, 100, 0)) * 1000) / 10;
        pr.transferScore = Math.round(clamp01(safeDiv(pr.transferScore, 100, 0)) * 1000) / 10;
        pr.coverage = clamp01(pr.coverage);
      });

      twin.updatedAt = Math.max(0, finiteOr(twin.updatedAt, 0));
      return twin;
    }

    /* ---------------- فصل الحفظ (FSRS Recall) عن الاستنتاج (BKT Transfer) ---------------- */
    function computeRecallRetrievability(node, nowMs, horizonDays) {
      if (!node || finiteOr(node.recallReps, 0) <= 0 || finiteOr(node.recallStability, 0) <= 0) return 0;
      var s = Math.max(0.2, finiteOr(node.recallStability, 0));
      var elapsed = _safeElapsedDays(node.lastRecallTs || node.lastTs, nowMs);
      var horizon = Math.max(0, finiteOr(horizonDays, 0));
      var t = elapsed + horizon;
      return clamp01(Math.pow(1 + safeDiv(t, 9 * s, 0), -1));
    }

    function bktUpdate(pL, isCorrect, params) {
      params = params || {};
      var prior = clamp01(pL == null ? UNSTUDIED_BASE : pL);
      var pLearn = clamp01(params.pLearn != null ? params.pLearn : 0.18);
      var pSlip = clamp01(params.pSlip != null ? params.pSlip : 0.10);
      var pGuess = clamp01(params.pGuess != null ? params.pGuess : 0.22);
      var post;
      if (isCorrect) {
        post = safeDiv(prior * (1 - pSlip), prior * (1 - pSlip) + (1 - prior) * pGuess, prior);
      } else {
        post = safeDiv(prior * pSlip, prior * pSlip + (1 - prior) * (1 - pGuess), prior);
      }
      return clamp01(post + (1 - post) * pLearn);
    }

    function computeNodeReadiness(node, nowMs, horizonDays) {
      if (!node) return { recall: 0, transfer: 0, readiness: 0 };
      var r = computeRecallRetrievability(node, nowMs, horizonDays);
      var tr = clamp01(node.transferMastery);
      if (!node.unseenPassed) tr = Math.min(UNSEEN_CAP, tr);
      var raw = clamp01(RECALL_WEIGHT * r + TRANSFER_WEIGHT * tr);
      var ready = node.unseenPassed ? raw : Math.min(UNSEEN_CAP, raw);
      return { recall: r, transfer: tr, readiness: ready };
    }

    function _syncNodeMetrics(node, nowMs) {
      var m = computeNodeReadiness(node, nowMs, 0);
      node.recallRetrievability = m.recall;
      node.transferMastery = m.transfer;
      node.readiness = m.readiness;
      return m;
    }

    function _getOrCreateNode(twin, info) {
      var id = String(info.conceptId || info.id || ('cpt_' + (info.subject || 'gen')));
      if (!twin.nodes[id]) twin.nodes[id] = _defaultNode(id, info);
      else {
        var n = twin.nodes[id];
        if (info.subject && !n.subject) n.subject = String(info.subject);
        if (info.title && (!n.title || n.title === n.id)) n.title = String(info.title);
        if (info.weight != null) n.weight = Math.max(0.1, finiteOr(info.weight, n.weight || 1));
        if (info.bookId && !n.bookId) n.bookId = info.bookId;
        if (info.lectureId && !n.lectureId) n.lectureId = info.lectureId;
        if (Array.isArray(info.prereqs) && info.prereqs.length) n.prereqs = info.prereqs.slice();
      }
      return twin.nodes[id];
    }

    function recordFsrsReview(state, info) {
      info = info || {};
      var twin = _ensureOs(state);
      var now = finiteOr(info.nowMs, nowFn());
      var node = _getOrCreateNode(twin, info);
      var rating = Math.max(1, Math.min(4, Math.floor(finiteOr(info.rating, 3))));

      var newS = finiteOr(info.stability, 0);
      if (newS <= 0) {
        if (info.card && FSRS && typeof FSRS.fsrsNext === 'function') {
          FSRS.fsrsNext(info.card, rating);
          newS = finiteOr(info.card.stability || info.card.s, 1);
          node.recallDifficulty = Math.max(1, Math.min(10, finiteOr(info.card.difficulty || info.card.d, node.recallDifficulty)));
        } else {
          var prevS = Math.max(0.4, finiteOr(node.recallStability, 0.5));
          newS = rating === 1 ? Math.max(0.2, prevS * 0.25) : (rating === 2 ? Math.max(1, prevS * 1.25) : (rating === 3 ? (node.recallReps === 0 ? 3 : prevS * 1.9) : (node.recallReps === 0 ? 6 : prevS * 2.5)));
        }
      }
      node.recallStability = Math.max(0.2, Math.min(365, newS));
      node.recallReps += 1;
      node.lastRecallTs = now;
      node.lastTs = now;
      if (info.isUnseenVariant && rating >= 3) node.unseenPassed = true;
      var m = _syncNodeMetrics(node, now);
      if (node.subject) twin.profile.lastStudyBySubject[node.subject] = now;
      twin.updatedAt = now;
      sanitizeTwinState(twin);
      if (K && typeof K.appendEvent === 'function') {
        K.appendEvent(state, 'cognitive:fsrs', { conceptId: node.id, subject: node.subject, rating: rating, stability: node.recallStability }, undefined, now);
      }
      return { node: node, metrics: m };
    }

    /* ---------------- تشريح الأخطاء الصامت (4 فئات + علاجات حتمية) ---------------- */
    function _findUnmasteredPrereq(node, allNodes, dag) {
      var visited = {};
      visited[node.id] = 1;
      var queue = [];
      var direct = Array.isArray(node.prereqs) ? node.prereqs.slice() : [];
      if (dag && Array.isArray(dag.nodes)) {
        var dn = dag.nodes.find(function (x) { return x && x.id === node.id; });
        if (dn && Array.isArray(dn.prereqs)) {
          dn.prereqs.forEach(function (pid) { if (direct.indexOf(pid) < 0) direct.push(pid); });
        }
      }
      direct.forEach(function (pid) { queue.push({ id: pid, depth: 1 }); });
      while (queue.length) {
        var cur = queue.shift();
        if (cur.depth > 2 || visited[cur.id]) continue;
        visited[cur.id] = 1;
        var pn = allNodes && allNodes[cur.id];
        var ready = pn ? finiteOr(pn.readiness, 0) : 0;
        if (ready < 0.65) return cur.id;
        var nexts = (pn && Array.isArray(pn.prereqs)) ? pn.prereqs : [];
        if (dag && Array.isArray(dag.nodes)) {
          var dpn = dag.nodes.find(function (x) { return x && x.id === cur.id; });
          if (dpn && Array.isArray(dpn.prereqs)) nexts = nexts.concat(dpn.prereqs);
        }
        nexts.forEach(function (nid) { if (!visited[nid]) queue.push({ id: nid, depth: cur.depth + 1 }); });
      }
      return null;
    }

    function autopsyMistake(ctx) {
      ctx = ctx || {};
      var wordCount = Math.max(0, finiteOr(ctx.wordCount, 0));
      var minReadMs = Math.max(1800, wordCount * 140);
      var responseMs = finiteOr(ctx.responseMs, Infinity);
      var untimedCorrect = Math.max(0, finiteOr(ctx.untimedCorrect, 0));
      var failCount = Math.max(0, finiteOr(ctx.failCount, 0));

      /* 1. زلّة تسرّع */
      if (responseMs >= 0 && responseMs < minReadMs) {
        return { category: 'haste', remedy: 'focus_cue', minReadMs: minReadMs };
      }
      /* 2. انهيار تحت الضغط */
      if (ctx.timed === true && untimedCorrect >= 1) {
        return { category: 'pressure_collapse', remedy: 'stress_drill', minReadMs: minReadMs };
      }
      /* 3. فجوة أساس (فشل متكرر >= 2 مع متطلب سابق غير متقن depth <= 2) */
      var rootPrereq = ctx.unmasteredPrereqId || (ctx.node ? _findUnmasteredPrereq(ctx.node, ctx.nodes || {}, ctx.dag || null) : null);
      if (failCount >= 2 && rootPrereq) {
        return { category: 'prerequisite_gap', remedy: 'prerequisite_detour', rootConceptId: rootPrereq, minReadMs: minReadMs };
      }
      /* 4. التباس مفاهيم */
      return { category: 'confusion', remedy: 'comparison_table', confusedWith: ctx.distractorId || ctx.confusedWith || null, minReadMs: minReadMs };
    }

    function recordQuizOutcome(state, info) {
      info = info || {};
      var twin = _ensureOs(state);
      var now = finiteOr(info.nowMs, nowFn());
      var node = _getOrCreateNode(twin, info);
      var correct = !!info.correct;
      var wasMastered = finiteOr(node.readiness, 0) >= MASTERED_THRESHOLD;
      var responseMs = Math.max(0, finiteOr(info.responseMs, 5000));
      var wordCount = Math.max(0, finiteOr(info.wordCount, 0));

      node.attempts += 1;
      if (correct) {
        node.correct += 1;
        if (!info.timed) node.untimedCorrect += 1;
        if (info.isUnseenVariant) node.unseenPassed = true;
      } else {
        node.wrong += 1;
        if (info.distractorId) {
          var dk = String(info.distractorId);
          node.distractorCounts[dk] = (Number(node.distractorCounts[dk]) || 0) + 1;
        }
      }

      /* تحديث بايزي BKT لـ transferMastery */
      var prevPL = node.attempts === 1 ? UNSTUDIED_BASE : clamp01(node.bktPL);
      node.bktPL = bktUpdate(prevPL, correct);
      node.transferMastery = node.unseenPassed ? node.bktPL : Math.min(UNSEEN_CAP, node.bktPL);
      /* إذا لم يكن للطالب مراجعة FSRS بعد، نسجّل أثراً أولياً محافظاً للاستقرار عند الإجابة الصحيحة */
      if (node.recallReps === 0 && correct) {
        node.recallStability = Math.max(node.recallStability, 1.0);
        node.recallReps = 1;
        node.lastRecallTs = now;
      }
      node.lastTs = now;
      var metrics = _syncNodeMetrics(node, now);

      /* البصمة الزمنية والقنوات الصامتة */
      var hour = (typeof info.hour === 'number' && Number.isFinite(info.hour)) ? Math.max(0, Math.min(23, Math.floor(info.hour))) : new Date(now).getHours();
      var hk = String(hour);
      var hb = twin.profile.hourBuckets[hk] || (twin.profile.hourBuckets[hk] = { attempts: 0, correct: 0, dwellMs: 0 });
      hb.attempts += 1;
      if (correct) hb.correct += 1;
      if (node.subject) twin.profile.lastStudyBySubject[node.subject] = now;
      if (info.channel && twin.profile.channelScores[info.channel] != null) {
        twin.profile.channelScores[info.channel] += correct ? 1 : 0.25;
      }
      twin.profile.recentResponses.push(responseMs);
      if (twin.profile.recentResponses.length > 40) twin.profile.recentResponses.shift();

      var autopsy = null;
      if (!correct) {
        autopsy = autopsyMistake({
          wordCount: wordCount,
          responseMs: responseMs,
          timed: !!info.timed,
          untimedCorrect: Math.max(node.untimedCorrect, finiteOr(info.untimedCorrect, 0)),
          failCount: node.wrong,
          node: node,
          nodes: twin.nodes,
          dag: info.dag || null,
          distractorId: info.distractorId || null,
          unmasteredPrereqId: info.unmasteredPrereqId || null
        });
        if (autopsy.category === 'haste') node.hasteErrors += 1;
        else if (autopsy.category === 'pressure_collapse') node.pressureErrors += 1;
        else if (autopsy.category === 'prerequisite_gap') node.prereqGapErrors += 1;
        else node.confusionErrors += 1;

        twin.profile.recentMistakes.push({
          ts: now,
          conceptId: node.id,
          category: autopsy.category,
          wasMastered: wasMastered,
          isHardNew: node.attempts <= 2 && !wasMastered
        });
        if (twin.profile.recentMistakes.length > 60) twin.profile.recentMistakes.shift();
      }

      /* مزامنة legacy state.concepts لتوحيد SSOT مع MasteryEngine */
      if (Array.isArray(state.concepts)) {
        var lc = state.concepts.find(function (c) { return c && c.id === node.id; });
        if (lc) {
          lc.mastery = Math.round(metrics.readiness * 100);
          lc.attempts = node.attempts;
          lc.lastTestedAt = new Date(now).toISOString();
          lc.updatedAt = lc.lastTestedAt;
        }
      }

      twin.updatedAt = now;
      sanitizeTwinState(twin);
      if (K && typeof K.appendEvent === 'function') {
        K.appendEvent(state, 'cognitive:quiz', {
          conceptId: node.id,
          subject: node.subject,
          correct: correct,
          isUnseenVariant: !!info.isUnseenVariant,
          autopsy: autopsy ? autopsy.category : null
        }, undefined, now);
      }
      return { node: node, metrics: metrics, autopsy: autopsy };
    }

    /* ---------------- التنبؤ بالعلامة الموزونة بكامل المنهج + البداية الباردة ---------------- */
    function _resolveDaysToExam(state, subject, opts, nowMs) {
      if (opts && opts.daysToExam != null && Number.isFinite(Number(opts.daysToExam))) {
        return Number(opts.daysToExam);
      }
      var exams = (state && Array.isArray(state.exams)) ? state.exams : [];
      var best = Infinity;
      for (var i = 0; i < exams.length; i++) {
        var ex = exams[i];
        if (!ex || ex.done) continue;
        if (ex.subject !== subject && ex.title !== subject) continue;
        var raw = String(ex.date || ex.starts_at || '').slice(0, 10);
        if (!raw) continue;
        var ts = Date.parse(raw + 'T09:00:00');
        if (!Number.isFinite(ts)) continue;
        var d = (ts - nowMs) / 86400000;
        if (d < best) best = d;
      }
      return best === Infinity ? null : best;
    }

    function _collectSyllabusNodes(state, subject, twin, opts) {
      var byId = {};
      Object.keys(twin.nodes).forEach(function (id) {
        var n = twin.nodes[id];
        if (n && (!subject || n.subject === subject)) byId[id] = n;
      });
      var legacy = (state && Array.isArray(state.concepts)) ? state.concepts : [];
      for (var i = 0; i < legacy.length; i++) {
        var c = legacy[i];
        if (!c || !c.id || (subject && c.subject !== subject)) continue;
        if (!byId[c.id]) {
          var dn = _defaultNode(c.id, { subject: c.subject, title: c.title, weight: Math.max(0.5, finiteOr(c.importance, 1)), lectureId: c.lectureId });
          if (finiteOr(c.mastery, 0) > 0 && finiteOr(c.attempts, 0) > 0) {
            dn.attempts = Math.floor(finiteOr(c.attempts, 1));
            dn.transferMastery = Math.min(UNSEEN_CAP, clamp01(finiteOr(c.mastery, 0) / 100));
            dn.readiness = dn.transferMastery;
          }
          byId[c.id] = dn;
        }
      }
      if (opts && Array.isArray(opts.syllabusNodes)) {
        for (var j = 0; j < opts.syllabusNodes.length; j++) {
          var sn = opts.syllabusNodes[j];
          if (!sn || !sn.id) continue;
          if (!byId[sn.id]) byId[sn.id] = _defaultNode(sn.id, { subject: subject, title: sn.title, weight: sn.weight != null ? sn.weight : 1 });
        }
      }
      return Object.keys(byId).map(function (k) { return byId[k]; });
    }

    function predictScore(state, subject, opts) {
      opts = opts || {};
      var twin = _ensureOs(state);
      var now = finiteOr(opts.nowMs, nowFn());
      var nodes = _collectSyllabusNodes(state, subject, twin, opts);
      var daysToExam = _resolveDaysToExam(state, subject, opts, now);
      var horizonDays = (daysToExam == null) ? 7 : Math.max(0, daysToExam);

      var totalWeight = 0;
      var studiedWeight = 0;
      var numReady = 0;
      var numRecall = 0;
      var numTransfer = 0;
      var obs = 0;

      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var w = Math.max(0, finiteOr(n.weight, 0));
        if (w <= 0) continue;
        totalWeight += w;
        var nodeObs = Math.max(0, finiteOr(n.attempts, 0)) + Math.max(0, finiteOr(n.recallReps, 0));
        obs += nodeObs;
        if (nodeObs > 0) {
          studiedWeight += w;
          var m = computeNodeReadiness(n, now, horizonDays);
          var rProj = n.recallReps > 0 ? m.recall : UNSTUDIED_BASE;
          numReady += w * (m.readiness * (n.recallReps > 0 ? m.recall : 1));
          numRecall += w * rProj;
          numTransfer += w * m.transfer;
        } else {
          /* غير المدروس يبقى في المقام بأساس منخفض 0.15 */
          numReady += w * UNSTUDIED_BASE;
          numRecall += w * UNSTUDIED_BASE;
          numTransfer += w * UNSTUDIED_BASE;
        }
      }

      var coverage = safeDiv(studiedWeight, totalWeight, 0);
      var recallScore = Math.round(clamp01(safeDiv(numRecall, totalWeight, 0)) * 1000) / 10;
      var transferScore = Math.round(clamp01(safeDiv(numTransfer, totalWeight, 0)) * 1000) / 10;

      if (totalWeight <= 0 || obs < COLD_MIN_OBS || coverage < COLD_MIN_COV) {
        var cold = {
          calibrated: false,
          label: 'تقدير أولي: غير معاير بعد',
          score: null,
          confidenceBand: null,
          recallScore: recallScore,
          transferScore: transferScore,
          coverage: Math.round(coverage * 1000) / 1000,
          observations: obs,
          daysToExam: daysToExam
        };
        if (subject) twin.predictions[subject] = Object.assign({}, cold, { ts: now });
        sanitizeTwinState(twin);
        return cold;
      }

      var calFactor = Math.max(CAL_MIN, Math.min(CAL_MAX, finiteOr(twin.calibration.factor, 1.0)));
      var score = Math.round(100 * clamp01(calFactor * safeDiv(numReady, totalWeight, 0)) * 10) / 10;
      var bandRaw = 18 * (1 - 0.55 * coverage) * safeDiv(1, Math.sqrt(Math.max(1, obs / COLD_MIN_OBS)), 1);
      var confidenceBand = Math.round(Math.max(2, Math.min(20, finiteOr(bandRaw, 15))) * 10) / 10;

      var result = {
        calibrated: true,
        label: 'معاير على كامل المنهج',
        score: score,
        confidenceBand: confidenceBand,
        recallScore: recallScore,
        transferScore: transferScore,
        coverage: Math.round(coverage * 1000) / 1000,
        observations: obs,
        daysToExam: daysToExam,
        calibrationFactor: calFactor
      };
      if (subject) twin.predictions[subject] = Object.assign({}, result, { ts: now });
      sanitizeTwinState(twin);
      return result;
    }

    function getScoreBoosters(state, subject, limit, opts) {
      opts = opts || {};
      var cap = Math.max(1, Math.floor(finiteOr(limit, 4)));
      var twin = _ensureOs(state);
      var now = finiteOr(opts.nowMs, nowFn());
      var nodes = _collectSyllabusNodes(state, subject, twin, opts);
      var totalWeight = nodes.reduce(function (s, n) { return s + Math.max(0, finiteOr(n.weight, 0)); }, 0);
      if (totalWeight <= 0) return [];
      var calFactor = Math.max(CAL_MIN, Math.min(CAL_MAX, finiteOr(twin.calibration.factor, 1.0)));

      var ranked = nodes.map(function (n) {
        var w = Math.max(0, finiteOr(n.weight, 0));
        var cur = (n.attempts > 0 || n.recallReps > 0) ? computeNodeReadiness(n, now, 0).readiness : UNSTUDIED_BASE;
        var target = n.unseenPassed ? 0.95 : UNSEEN_CAP;
        var gain = Math.max(0, 100 * calFactor * safeDiv(w * (target - cur), totalWeight, 0));
        var mins = Math.max(8, Math.round(12 + (target - cur) * 26 * Math.min(2.5, Math.max(0.6, w))));
        return {
          conceptId: n.id,
          title: n.title || n.id,
          estimatedMinutes: mins,
          projectedGain: Math.round(gain * 10) / 10,
          currentReadiness: Math.round(cur * 100) / 100,
          summary: 'رفع «' + (n.title || n.id) + '» يضيف قرابة +' + (Math.round(gain * 10) / 10) + ' درجة خلال ~' + mins + ' د'
        };
      }).filter(function (x) { return x.projectedGain > 0; });
      ranked.sort(function (a, b) { return b.projectedGain - a.projectedGain; });
      return ranked.slice(0, cap);
    }

    /* ---------------- محاكي المسارات الثلاثة المبكر (< 2ms أوفلاين) ---------------- */
    function _actualDailyMinutes7d(state, subject, twin, nowMs) {
      var log = (state && Array.isArray(state.studyLog)) ? state.studyLog : [];
      var cutoff = nowMs - 7 * 86400000;
      var sum = 0;
      for (var i = 0; i < log.length; i++) {
        var row = log[i];
        if (!row) continue;
        if (subject && row.subject && row.subject !== subject) continue;
        var ts = finiteOr(row.ts || row.at || Date.parse(row.date || ''), 0);
        if (ts >= cutoff && ts <= nowMs + 60000) sum += Math.max(0, finiteOr(row.minutes || row.min, 0));
      }
      if (sum > 0) return sum / 7;
      var p = twin.paceBySubject && twin.paceBySubject[subject];
      return (p && finiteOr(p.dailyMinutes7d, 0) > 0) ? finiteOr(p.dailyMinutes7d, 0) : 15;
    }

    function forecastTrajectories(state, subject, nowMs, opts) {
      opts = opts || {};
      var twin = _ensureOs(state);
      var now = finiteOr(nowMs, nowFn());
      var nodes = _collectSyllabusNodes(state, subject, twin, opts);
      var daysRaw = _resolveDaysToExam(state, subject, opts, now);
      var daysToExam = daysRaw == null ? 14 : Math.max(1, daysRaw);
      var pCfg = (twin.paceBySubject && twin.paceBySubject[subject]) || {};
      var currentDaily = opts.dailyMinutes7d != null ? Math.max(0, finiteOr(opts.dailyMinutes7d, 0)) : _actualDailyMinutes7d(state, subject, twin, now);
      var targetDaily = Math.max(15, finiteOr(opts.targetDailyMinutes || pCfg.targetDailyMinutes, 45));
      var realisticCap = Math.max(20, finiteOr(opts.realisticDailyCap || pCfg.realisticDailyCap, 90));

      var totalWeight = 0;
      var baseWeighted = 0;
      var remainingMinutes = 0;
      var unfinished = 0;
      nodes.forEach(function (n) {
        var w = Math.max(0, finiteOr(n.weight, 0));
        totalWeight += w;
        var cur = (n.attempts > 0 || n.recallReps > 0) ? computeNodeReadiness(n, now, 0).readiness : UNSTUDIED_BASE;
        baseWeighted += w * cur;
        if (cur < UNSEEN_CAP) {
          unfinished++;
          remainingMinutes += Math.max(12, Math.round((UNSEEN_CAP - cur) * 40 * Math.max(0.5, w)));
        }
      });
      if (!nodes.length && opts.remainingMinutes != null) remainingMinutes = Math.max(0, finiteOr(opts.remainingMinutes, 0));
      var baseScore = totalWeight > 0 ? clamp01(safeDiv(baseWeighted, totalWeight, 0)) : UNSTUDIED_BASE;
      var calFactor = Math.max(CAL_MIN, Math.min(CAL_MAX, finiteOr(twin.calibration.factor, 1.0)));

      var curTotalMin = currentDaily * daysToExam;
      var guideTotalMin = targetDaily * daysToExam;
      var curRatio = remainingMinutes > 0 ? clamp01(safeDiv(curTotalMin, remainingMinutes, 1)) : 1;
      var guideRatio = remainingMinutes > 0 ? clamp01(safeDiv(guideTotalMin, remainingMinutes, 1)) : 1;
      var maxGain = Math.max(0, 0.96 - baseScore);

      var curScore = Math.round(100 * clamp01(calFactor * (baseScore + maxGain * curRatio)) * 10) / 10;
      var guideScore = Math.round(100 * clamp01(calFactor * (baseScore + maxGain * guideRatio)) * 10) / 10;
      var earlyWarning = (daysToExam >= 10) && (remainingMinutes > realisticCap * daysToExam);
      var requiredDaily = safeDiv(remainingMinutes, daysToExam, 0);
      var dailyDeficitMinutes = earlyWarning ? Math.max(0, Math.ceil(requiredDaily - realisticCap)) : 0;

      return {
        subject: subject,
        daysToExam: Math.round(daysToExam * 10) / 10,
        remainingMinutes: Math.round(remainingMinutes),
        currentPace: {
          dailyMinutes: Math.round(currentDaily),
          projectedScore: curScore,
          unitsAtRisk: Math.max(0, Math.round(unfinished * (1 - curRatio)))
        },
        guidedCommitment: {
          dailyMinutes: Math.round(targetDaily),
          projectedScore: guideScore,
          unitsAtRisk: Math.max(0, Math.round(unfinished * (1 - guideRatio)))
        },
        earlyWarning: earlyWarning,
        realisticDailyCap: Math.round(realisticCap),
        dailyDeficitMinutes: dailyDeficitMinutes
      };
    }

    /* ---------------- مؤقت البقاء النشط الآمن (ActiveDwellTracker) ---------------- */
    function createActiveDwellTracker(opts) {
      opts = opts || {};
      var clock = (typeof opts.nowMsFn === 'function') ? opts.nowMsFn : nowFn;
      var state = {
        active: false,
        subject: '',
        entityId: '',
        page: 1,
        hidden: false,
        blurred: false,
        lastInteractTs: 0,
        lastTickTs: 0,
        dwellMs: 0,
        backtracks: 0,
        pages: {}
      };

      function _canAccumulate(now) {
        if (!state.active || state.hidden || state.blurred) return false;
        return (now - state.lastInteractTs) <= IDLE_PAUSE_MS;
      }

      function tick(ts) {
        var now = finiteOr(ts, clock());
        if (state.lastTickTs > 0 && now > state.lastTickTs && _canAccumulate(now)) {
          var effEnd = Math.min(now, state.lastInteractTs + IDLE_PAUSE_MS);
          var delta = Math.max(0, effEnd - state.lastTickTs);
          state.dwellMs += delta;
          var pk = state.entityId + ':' + state.page;
          state.pages[pk] = (state.pages[pk] || 0) + delta;
        }
        state.lastTickTs = now;
        return state.dwellMs;
      }

      function start(entityId, page, subject, ts) {
        var now = finiteOr(ts, clock());
        state.active = true;
        state.entityId = String(entityId || '');
        state.subject = String(subject || '');
        state.page = Math.max(1, Math.floor(finiteOr(page, 1)));
        state.lastInteractTs = now;
        state.lastTickTs = now;
      }

      function setPage(nextPage, ts) {
        var now = finiteOr(ts, clock());
        tick(now);
        var p = Math.max(1, Math.floor(finiteOr(nextPage, 1)));
        if (state.active && p < state.page) state.backtracks += 1;
        state.page = p;
        state.lastInteractTs = now;
        state.lastTickTs = now;
        return state.backtracks;
      }

      function onInteraction(ts) {
        var now = finiteOr(ts, clock());
        if (_canAccumulate(now)) tick(now);
        state.lastInteractTs = now;
        state.lastTickTs = now;
      }

      function setHidden(hidden, ts) {
        var now = finiteOr(ts, clock());
        tick(now);
        state.hidden = !!hidden;
        state.lastTickTs = now;
      }

      function setBlurred(blurred, ts) {
        var now = finiteOr(ts, clock());
        tick(now);
        state.blurred = !!blurred;
        state.lastTickTs = now;
      }

      function stop(appState, ts) {
        var now = finiteOr(ts, clock());
        tick(now);
        var snap = {
          entityId: state.entityId,
          subject: state.subject,
          page: state.page,
          dwellMs: Math.round(state.dwellMs),
          backtracks: state.backtracks
        };
        if (appState && snap.entityId) {
          var twin = _ensureOs(appState);
          twin.dwell.totalActiveMs += snap.dwellMs;
          twin.dwell.backtracks += snap.backtracks;
          var pk = snap.entityId + ':' + snap.page;
          twin.dwell.byPage[pk] = (twin.dwell.byPage[pk] || 0) + snap.dwellMs;
          if (snap.subject) twin.profile.lastStudyBySubject[snap.subject] = now;
          if (K && typeof K.appendEvent === 'function' && (snap.dwellMs > 0 || snap.backtracks > 0)) {
            K.appendEvent(appState, 'page:dwell', snap, undefined, now);
          }
          sanitizeTwinState(twin);
        }
        state.active = false;
        state.dwellMs = 0;
        state.backtracks = 0;
        state.lastTickTs = 0;
        return snap;
      }

      function getSnapshot() {
        return {
          active: state.active,
          page: state.page,
          dwellMs: Math.round(state.dwellMs),
          backtracks: state.backtracks,
          hidden: state.hidden,
          blurred: state.blurred
        };
      }

      return { start: start, setPage: setPage, onInteraction: onInteraction, setHidden: setHidden, setBlurred: setBlurred, tick: tick, stop: stop, getSnapshot: getSnapshot };
    }

    /* ---------------- بصمة الطالب وحارس الإرهاق مزدوج الشرط ---------------- */
    function daysSinceLastStudy(state, subject, nowMs) {
      var twin = _ensureOs(state);
      var last = finiteOr(twin.profile.lastStudyBySubject && twin.profile.lastStudyBySubject[subject], 0);
      if (last <= 0) return null;
      return _safeElapsedDays(last, finiteOr(nowMs, nowFn()));
    }

    function getBestStudyHours(state) {
      var twin = _ensureOs(state);
      var buckets = twin.profile.hourBuckets || {};
      return Object.keys(buckets).map(function (h) {
        var b = buckets[h];
        var acc = safeDiv(b.correct, b.attempts, 0);
        return { hour: Number(h), attempts: finiteOr(b.attempts, 0), accuracy: Math.round(acc * 1000) / 1000 };
      }).filter(function (x) { return x.attempts >= 2; }).sort(function (a, b) { return b.accuracy - a.accuracy; });
    }

    function _hasLatencyJitter(samples) {
      if (!Array.isArray(samples) || samples.length < 4) return false;
      var nums = samples.slice(-10).map(function (x) { return Math.max(0, finiteOr(x, 0)); });
      var mean = safeDiv(nums.reduce(function (a, b) { return a + b; }, 0), nums.length, 0);
      if (mean <= 0) return false;
      var variance = safeDiv(nums.reduce(function (a, x) { return a + Math.pow(x - mean, 2); }, 0), nums.length, 0);
      return safeDiv(Math.sqrt(variance), mean, 0) >= 0.45;
    }

    function evaluateFatigue(ctx) {
      ctx = ctx || {};
      var sessionMin = Math.max(0, finiteOr(ctx.activeSessionMinutes, 0));
      var hour = (ctx.localHour != null && Number.isFinite(Number(ctx.localHour))) ? Number(ctx.localHour) : new Date(nowFn()).getHours();
      var condA = (sessionMin >= FATIGUE_MIN_SESSION_MIN) || (hour >= 23 || hour < 5);

      var hasteOnMastered = !!ctx.hasteOnMastered;
      if (!hasteOnMastered && Array.isArray(ctx.recentMistakes)) {
        hasteOnMastered = ctx.recentMistakes.some(function (m) {
          return m && m.category === 'haste' && !!m.wasMastered;
        });
      }
      var jitter = !!ctx.highJitter || _hasLatencyJitter(ctx.responseSamples);
      var condB = jitter || hasteOnMastered;

      return {
        fatigued: !!(condA && condB),
        condA: condA,
        condB: condB,
        reason: (condA && condB)
          ? (hasteOnMastered ? 'haste_on_mastered' : 'latency_jitter')
          : 'none'
      };
    }

    /* ---------------- معايرة ما بعد الامتحان (مقيّدة ضمن [0.75, 1.25]) ---------------- */
    function calibrateAfterExam(state, subject, actualScore, nowMs) {
      var twin = _ensureOs(state);
      var now = finiteOr(nowMs, nowFn());
      var actual = Math.max(0, Math.min(100, finiteOr(actualScore, 0)));
      var prevPredObj = twin.predictions[subject];
      var predicted = (prevPredObj && prevPredObj.calibrated && Number.isFinite(prevPredObj.score))
        ? prevPredObj.score
        : (prevPredObj && Number.isFinite(prevPredObj.transferScore) ? prevPredObj.transferScore : 50);

      var prevFactor = Math.max(CAL_MIN, Math.min(CAL_MAX, finiteOr(twin.calibration.factor, 1.0)));
      var safePred = Math.max(10, predicted);
      var rawRatio = safeDiv(actual, safePred, 1.0);
      var blended = prevFactor * 0.75 + Math.max(CAL_MIN, Math.min(CAL_MAX, rawRatio)) * 0.25;
      var nextFactor = Math.round(Math.max(CAL_MIN, Math.min(CAL_MAX, blended)) * 1000) / 1000;

      twin.calibration.factor = nextFactor;
      twin.calibration.bySubject[subject] = { lastActual: actual, lastPredicted: predicted, factor: nextFactor, ts: now };
      twin.calibration.history.push({ subject: subject, actual: actual, predicted: predicted, delta: Math.round((actual - predicted) * 10) / 10, factor: nextFactor, ts: now });
      if (twin.calibration.history.length > 100) twin.calibration.history.shift();
      twin.updatedAt = now;
      sanitizeTwinState(twin);
      if (K && typeof K.appendEvent === 'function') {
        K.appendEvent(state, 'cognitive:calibrated', { subject: subject, actual: actual, predicted: predicted, factor: nextFactor }, undefined, now);
      }
      return { subject: subject, actual: actual, predicted: predicted, factor: nextFactor };
    }

    function getNodeReadiness(state, conceptId, nowMs) {
      var twin = _ensureOs(state);
      var n = twin.nodes[conceptId];
      if (!n) return 0;
      return computeNodeReadiness(n, finiteOr(nowMs, nowFn()), 0).readiness;
    }

    return {
      UNSEEN_CAP: UNSEEN_CAP,
      UNSTUDIED_BASE: UNSTUDIED_BASE,
      IDLE_PAUSE_MS: IDLE_PAUSE_MS,
      CAL_MIN: CAL_MIN,
      CAL_MAX: CAL_MAX,
      finiteOr: finiteOr,
      clamp01: clamp01,
      safeDiv: safeDiv,
      createEmptyTwin: createEmptyTwin,
      sanitizeTwinState: sanitizeTwinState,
      computeRecallRetrievability: computeRecallRetrievability,
      bktUpdate: bktUpdate,
      computeNodeReadiness: computeNodeReadiness,
      recordFsrsReview: recordFsrsReview,
      recordQuizOutcome: recordQuizOutcome,
      autopsyMistake: autopsyMistake,
      predictScore: predictScore,
      getScoreBoosters: getScoreBoosters,
      forecastTrajectories: forecastTrajectories,
      createActiveDwellTracker: createActiveDwellTracker,
      daysSinceLastStudy: daysSinceLastStudy,
      getBestStudyHours: getBestStudyHours,
      evaluateFatigue: evaluateFatigue,
      calibrateAfterExam: calibrateAfterExam,
      getNodeReadiness: getNodeReadiness,
      localDateKey: _localDateKey
    };
  }

  var singleton = createCognitiveEngine(defaultDeps || {});
  singleton.createCognitiveEngine = createCognitiveEngine;
  return singleton;
});
