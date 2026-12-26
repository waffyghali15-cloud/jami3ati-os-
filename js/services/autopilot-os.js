/* ============================================================================
   جامعتي OS — محرك خطة اليوم وملخّص ليلة الامتحان (V10 Batch 3)
   - حتمي 100% أوفلاين — صفر استدعاءات شبكة أو LLM
   - UMD + DI (`globalThis.JMT.AutopilotOS` + Node require via `createAutopilotOS`)
   - 5 أنماط تشغيل، سقف مراجعة 70/30، توزيع عادل للمواد، التركيز على الأولويات، تهيئة Fail-Open
   ============================================================================ */
(function (root, factory) {
  var osKernel = (root.JMT && root.JMT.OSKernel) || root.OSKernel || null;
  var cog = (root.JMT && root.JMT.CognitiveEngine) || root.CognitiveEngine || null;
  var fsrsRef = (typeof root.fsrsNext === 'function') ? { fsrsNext: root.fsrsNext } : null;
  var api = factory({ OSKernel: osKernel, CognitiveEngine: cog, FSRS: fsrsRef });
  root.JMT = root.JMT || {};
  root.JMT.AutopilotOS = api;
  root.AutopilotOS = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (defaultDeps) {
  'use strict';

  var DEFAULT_BUDGET_MIN = 45;
  var ALLOWED_BUDGETS = [20, 45, 90];
  var DEFAULT_REVIEW_RATIO = 0.30;
  var HARD_MAX_REVIEW_RATIO = 0.40;
  var PARETO_PROTECT_RATIO = 0.75;
  var TRIAGE_HOURS = 72;
  var TRIAGE_DAYS = 3;
  var MICRO_START_GAP_DAYS = 3;
  var MICRO_START_MIN = 3;
  var MAX_PROACTIVE_PER_SESSION = 1;

  function createAutopilotOS(deps) {
    deps = deps || {};
    var K = deps.OSKernel || null;
    var CE = deps.CognitiveEngine || null;
    var nowFn = (typeof deps.nowMsFn === 'function') ? deps.nowMsFn : Date.now;
    var _sessionNudgesShown = 0;

    function _now(nowMs) {
      return (typeof nowMs === 'number' && Number.isFinite(nowMs)) ? nowMs : nowFn();
    }

    function _finite(x, fb) {
      var n = Number(x);
      return Number.isFinite(n) ? n : (fb == null ? 0 : fb);
    }

    function _localDateKey(nowMs, tzOffsetMin) {
      if (K && typeof K.localDateKey === 'function') return K.localDateKey(new Date(nowMs), tzOffsetMin);
      var d = new Date(nowMs);
      return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }

    function _safeElapsedDays(prevMs, nowMs) {
      if (K && typeof K.safeElapsedDays === 'function') return K.safeElapsedDays(prevMs, nowMs);
      var p = Number(prevMs), n = Number(nowMs);
      if (!Number.isFinite(p) || !Number.isFinite(n) || n <= p) return 0;
      return Math.min(3650, Math.max(0, (n - p) / 86400000));
    }

    function _escapeKatex(raw) {
      if (K && typeof K.escapeHtmlPreserveKatex === 'function') return K.escapeHtmlPreserveKatex(raw);
      return String(raw == null ? '' : raw)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function _normSubj(name) {
      if (K && typeof K.normalizeSubjectKey === 'function') return K.normalizeSubjectKey(name);
      var s = String(name == null ? '' : name)
        .toLowerCase()
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
        .replace(/[^\u0600-\u06FFA-Za-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!s || s === 'عام' || s === 'كل المواد' || s === 'عشوائي') return '';
      return s;
    }

    function _sameSubj(a, b) {
      if (K && typeof K.isSameSubject === 'function') return K.isSameSubject(a, b);
      var na = _normSubj(a), nb = _normSubj(b);
      return !!(na && nb && na === nb);
    }

    function _isCorrupt(txt) {
      if (K && typeof K.isCorruptedOcrText === 'function') return K.isCorruptedOcrText(txt);
      var s = String(txt == null ? '' : txt).trim();
      return !s || /_{3,}|\uFFFD|gemTM/.test(s);
    }

    function _ensureState(state) {
      if (!state || typeof state !== 'object') state = {};
      if (K && typeof K.migrateDataSchema === 'function') K.migrateDataSchema(state);
      else {
        if (!state.os || typeof state.os !== 'object') state.os = {};
        if (!Array.isArray(state.os.events)) state.os.events = [];
      }
      if (!state.os.twin || typeof state.os.twin !== 'object') {
        state.os.twin = (CE && CE.createEmptyTwin) ? CE.createEmptyTwin() : {};
      }
      var tw = state.os.twin;
      if (!tw.nodes || typeof tw.nodes !== 'object') tw.nodes = {};
      if (!tw.predictions || typeof tw.predictions !== 'object') tw.predictions = {};
      if (!tw.calibration || typeof tw.calibration !== 'object') tw.calibration = { factor: 1, history: [], bySubject: {} };
      if (!tw.profile || typeof tw.profile !== 'object') tw.profile = { lastStudyBySubject: {}, recentMistakes: [], recentResponses: [] };
      if (!tw.paceBySubject || typeof tw.paceBySubject !== 'object') tw.paceBySubject = {};
      if (!tw.dwell || typeof tw.dwell !== 'object') tw.dwell = { byPage: {}, totalActiveMs: 0, backtracks: 0 };
      if (!state.os.autopilot || typeof state.os.autopilot !== 'object') {
        state.os.autopilot = { dailyBudgetMinutes: DEFAULT_BUDGET_MIN };
      }
      return state;
    }

    function getBudgetMinutes(state, overrideMin) {
      if (overrideMin != null && Number.isFinite(Number(overrideMin)) && Number(overrideMin) >= 10) {
        return Math.min(180, Math.max(10, Math.round(Number(overrideMin))));
      }
      var st = _ensureState(state);
      var saved = Number(st.os.autopilot.dailyBudgetMinutes);
      if (Number.isFinite(saved) && saved >= 10) return Math.min(180, Math.round(saved));
      var samples = (st.os.twin.profile && Array.isArray(st.os.twin.profile.focusSamples)) ? st.os.twin.profile.focusSamples : [];
      if (samples.length >= 3) {
        var avg = samples.reduce(function (a, b) { return a + _finite(b, 45); }, 0) / samples.length;
        if (avg >= 15) return Math.min(90, Math.max(20, Math.round(avg / 5) * 5));
      }
      return DEFAULT_BUDGET_MIN;
    }

    function setBudgetMinutes(state, mins) {
      var st = _ensureState(state);
      var clean = Math.min(180, Math.max(10, Math.round(_finite(mins, DEFAULT_BUDGET_MIN))));
      st.os.autopilot.dailyBudgetMinutes = clean;
      return clean;
    }

    function _daysUntilExam(ex, nowMs) {
      var raw = String((ex && (ex.date || ex.starts_at)) || '').slice(0, 10);
      if (!raw) return null;
      var tm = (ex && ex.time) ? String(ex.time).slice(0, 5) : '09:00';
      var ts = Date.parse(raw + 'T' + tm + ':00');
      if (!Number.isFinite(ts)) ts = Date.parse(raw + 'T09:00:00');
      if (!Number.isFinite(ts)) return null;
      var diff = (ts - nowMs) / 86400000;
      return diff >= -0.2 ? Math.max(0, diff) : null;
    }

    function _getUnified(state, localRefs) {
      if (K && typeof K.getUnifiedContent === 'function') {
        try { return K.getUnifiedContent(state, localRefs || []); } catch (e) {}
      }
      return (Array.isArray(state.lectures) ? state.lectures : []).map(function (l) {
        return { id: l.id, kind: 'lecture', title: l.title || '', subject: l.subject || '', pages: Array.isArray(l.pages) ? l.pages.length : 1, hasLocalPdf: !!l.pdfId, pdfId: l.pdfId || null };
      });
    }

    function _dueCardsList(state, nowMs) {
      return (Array.isArray(state.cards) ? state.cards : []).filter(function (c) {
        if (!c) return false;
        var due = typeof c.due === 'number' ? c.due : Date.parse(c.due || '');
        return !Number.isFinite(due) || due <= nowMs;
      });
    }

    function _openErrorsList(state) {
      return (Array.isArray(state.errorLog) ? state.errorLog : []).filter(function (e) { return e && !e.resolved; });
    }

    function _lastStudyMs(state, subject) {
      var twin = state.os && state.os.twin;
      var ls = (twin && twin.profile && twin.profile.lastStudyBySubject) || {};
      var best = subject ? _finite(ls[subject], 0) : 0;
      if (!subject) {
        Object.keys(ls).forEach(function (k) { best = Math.max(best, _finite(ls[k], 0)); });
      }
      var log = Array.isArray(state.studyLog) ? state.studyLog : [];
      log.forEach(function (row) {
        if (!row) return;
        if (subject && row.subject && row.subject !== subject) return;
        var ts = _finite(row.ts || row.at || Date.parse(row.date || ''), 0);
        if (ts > best) best = ts;
      });
      var res = Array.isArray(state.results) ? state.results : [];
      res.forEach(function (r) {
        if (!r) return;
        if (subject && r.subject && r.subject !== subject) return;
        var ts = _finite(r.at || r.ts, 0);
        if (ts > best) best = ts;
      });
      return best;
    }

    /* ---------------- 1. التوزيع متعدد المواد والتركيز على الأولويات ---------------- */
    function rankSubjectsAndBudget(state, opts) {
      opts = opts || {};
      var st = _ensureState(state);
      var now = _now(opts.nowMs);
      var budget = getBudgetMinutes(st, opts.budgetMinutes);
      var unified = _getUnified(st, opts.localRefs);
      var twinNodes = (st.os.twin && st.os.twin.nodes) || {};
      var dueCards = _dueCardsList(st, now);
      var openErrs = _openErrorsList(st);

      var subjSet = {};
      function addSubj(s) {
        var k = String(s || '').trim();
        if (k && k !== 'عشوائي') subjSet[k] = 1;
      }
      (Array.isArray(st.exams) ? st.exams : []).forEach(function (e) { if (e && !e.done) addSubj(e.subject || e.title); });
      Object.keys(st.subjectMeta || {}).forEach(addSubj);
      unified.forEach(function (u) { addSubj(u.subject); });
      Object.keys(twinNodes).forEach(function (id) { addSubj(twinNodes[id] && twinNodes[id].subject); });
      dueCards.forEach(function (c) { addSubj(c.subject); });
      openErrs.forEach(function (e) { addSubj(e.subject); });
      if (Array.isArray(opts.subjects)) opts.subjects.forEach(addSubj);

      var rows = Object.keys(subjSet).map(function (subj) {
        var minDays = Infinity;
        (Array.isArray(st.exams) ? st.exams : []).forEach(function (ex) {
          if (!ex || ex.done) return;
          if ((ex.subject || ex.title) !== subj) return;
          var d = _daysUntilExam(ex, now);
          if (d !== null && d < minDays) minDays = d;
        });
        var daysToExam = minDays === Infinity ? null : Math.round(minDays * 100) / 100;
        var effDays = daysToExam == null ? 30 : Math.max(1, daysToExam);

        var nodes = Object.keys(twinNodes).map(function (k) { return twinNodes[k]; }).filter(function (n) { return n && n.subject === subj; });
        var legacyConcepts = (Array.isArray(st.concepts) ? st.concepts : []).filter(function (c) { return c && c.subject === subj && !twinNodes[c.id]; });
        var contentItems = unified.filter(function (u) { return u.subject === subj; });
        var sErrs = openErrs.filter(function (e) { return e.subject === subj; });
        var sDue = dueCards.filter(function (c) { return c.subject === subj; });

        var unmasteredWeight = 0;
        var totalWeight = 0;
        var remMinutes = 0;
        var rankedConcepts = [];

        nodes.forEach(function (n) {
          var w = Math.max(0.2, _finite(n.weight, 1));
          var r = (CE && CE.computeNodeReadiness) ? CE.computeNodeReadiness(n, now, 0).readiness : _finite(n.readiness, 0);
          totalWeight += w;
          if (r < 0.85) {
            unmasteredWeight += w * (1 - r);
            remMinutes += Math.max(10, Math.round((0.85 - r) * 38 * w));
            rankedConcepts.push({ id: n.id, title: n.title || n.id, weight: w, readiness: r, impact: w * (1 - r), lectureId: n.lectureId || null, bookId: n.bookId || '' });
          }
        });
        legacyConcepts.forEach(function (c) {
          var w = Math.max(0.5, _finite(c.importance, 1));
          var r = Math.max(0, Math.min(1, _finite(c.mastery, 0) / 100));
          totalWeight += w;
          if (r < 0.85) {
            unmasteredWeight += w * (1 - r);
            remMinutes += Math.max(10, Math.round((0.85 - r) * 32 * w));
            rankedConcepts.push({ id: c.id, title: c.title || c.id, weight: w, readiness: r, impact: w * (1 - r), lectureId: c.lectureId || null, bookId: '' });
          }
        });

        /* حساب عمل متبقٍ للمحاضرات والكتب إن لم تُسجَّل عقد بعد */
        if (!nodes.length && !legacyConcepts.length && contentItems.length) {
          remMinutes += contentItems.length * 25;
          unmasteredWeight += contentItems.length;
          totalWeight += contentItems.length;
        }
        remMinutes += sErrs.length * 4 + sDue.length * 2;
        if (remMinutes === 0 && (contentItems.length || sErrs.length || sDue.length)) remMinutes = 10;

        var dailyNeeded = remMinutes / effDays;
        var urgency = remMinutes / effDays;
        rankedConcepts.sort(function (a, b) { return b.impact - a.impact; });

        return {
          subject: subj,
          daysToExam: daysToExam,
          effDays: effDays,
          remainingMinutes: Math.round(remMinutes),
          dailyNeededMinutes: Math.round(dailyNeeded * 10) / 10,
          urgency: Math.round(urgency * 100) / 100,
          totalWeight: Math.round(totalWeight * 100) / 100,
          dueCardsCount: sDue.length,
          openErrorsCount: sErrs.length,
          contentItems: contentItems,
          rankedConcepts: rankedConcepts,
          paretoProtected: [],
          allocatedMinutes: 0
        };
      });

      rows.sort(function (a, b) { return b.urgency - a.urgency; });

      var totalDailyNeeded = rows.reduce(function (s, r) { return s + r.dailyNeededMinutes; }, 0);
      var paretoMode = totalDailyNeeded > budget;

      /* توزيع عادل مانع للتجويع: وزن = sqrt(urgency) مع ضمان حصة دنيا لأي مادة لها امتحان قريب */
      if (rows.length) {
        var weights = rows.map(function (r) {
          var base = Math.sqrt(Math.max(0.5, r.urgency));
          if (r.daysToExam != null && r.daysToExam <= 10) base *= 1.15;
          return base;
        });
        var wSum = weights.reduce(function (a, b) { return a + b; }, 0) || 1;
        var remainingBudget = budget;
        rows.forEach(function (r, idx) {
          var share = Math.round((weights[idx] / wSum) * budget);
          /* ضمان حد أدنى عادل لمنع تجويع المواد المجاورة ذات العمل الفعلي */
          var minFloor = (rows.length > 1 && r.remainingMinutes > 0 && budget >= rows.length * 8) ? Math.min(10, Math.floor(budget * 0.2)) : 0;
          r.allocatedMinutes = Math.max(minFloor, share);
        });
        var sumAlloc = rows.reduce(function (s, r) { return s + r.allocatedMinutes; }, 0);
        if (sumAlloc > 0 && sumAlloc !== budget) {
          var diff = budget - sumAlloc;
          rows[0].allocatedMinutes = Math.max(0, rows[0].allocatedMinutes + diff);
        }
        remainingBudget = rows.reduce(function (s, r) { return s + r.allocatedMinutes; }, 0);
        if (remainingBudget > budget && rows[0]) rows[0].allocatedMinutes -= (remainingBudget - budget);

        if (paretoMode) {
          rows.forEach(function (r) {
            var targetW = r.totalWeight * PARETO_PROTECT_RATIO;
            var acc = 0;
            for (var ci = 0; ci < r.rankedConcepts.length; ci++) {
              r.paretoProtected.push(r.rankedConcepts[ci]);
              acc += r.rankedConcepts[ci].weight;
              if (targetW > 0 && acc >= targetW) break;
            }
          });
        }
      }

      return {
        dailyBudgetMinutes: budget,
        totalDailyNeeded: Math.round(totalDailyNeeded * 10) / 10,
        paretoMode: paretoMode,
        paretoProtectRatio: PARETO_PROTECT_RATIO,
        paretoWarning: paretoMode
          ? 'الوقت محدود اليوم؛ ركّزنا على الأهم أولاً.'
          : '',
        subjects: rows
      };
    }

    /* ---------------- 2. حماية الروابط المفقودة (hasLocalPdf) ---------------- */
    function _makeContentAction(item, fallbackSubject, pageStart, pageEnd) {
      if (!item) {
        return { actionType: 'OPEN_CHEATSHEET', subject: fallbackSubject || '', label: 'افتح ملخّص ليلة الامتحان', hasLocalPdf: false };
      }
      if (item.kind === 'book') {
        if (!item.hasLocalPdf) {
          return {
            actionType: 'LINK_LOCAL_PDF_OR_REVIEW',
            fallbackAction: 'CHEATSHEET',
            bookId: item.id,
            title: item.title || 'كتاب متزامن',
            subject: item.subject || fallbackSubject || '',
            hasLocalPdf: false,
            label: 'اختر ملف PDF على هذا الجهاز أو افتح ملخّص ليلة الامتحان'
          };
        }
        return {
          actionType: 'OPEN_BOOK_PAGES',
          bookId: item.id,
          pageStart: pageStart || 1,
          pageEnd: pageEnd || Math.min(Math.max(1, item.pages || 5), (pageStart || 1) + 4),
          title: item.title || '',
          subject: item.subject || fallbackSubject || '',
          hasLocalPdf: true,
          label: 'افتح الكتاب (ص ' + (pageStart || 1) + '–' + (pageEnd || Math.min(Math.max(1, item.pages || 5), (pageStart || 1) + 4)) + ')'
        };
      }
      return {
        actionType: 'OPEN_LECTURE',
        lectureId: item.id,
        title: item.title || '',
        subject: item.subject || fallbackSubject || '',
        hasLocalPdf: !!item.hasLocalPdf,
        label: 'افتح المحاضرة: ' + (item.title || '')
      };
    }

    /* ---------------- 3. باني خطة اليوم (5 أنماط + سقف 70/30) ---------------- */
    function buildTodayMission(state, opts) {
      opts = opts || {};
      var st = _ensureState(state);
      var now = _now(opts.nowMs);
      var dateKey = _localDateKey(now, opts.tzOffsetMin);
      var plan = rankSubjectsAndBudget(st, opts);
      var top = plan.subjects[0] || null;
      var primarySubject = (opts.subject || (st.os && st.os.activeSubject) || (top && top.subject) || '');
      var unified = _getUnified(st, opts.localRefs);
      var hasSubjLock = !!_normSubj(primarySubject);
      var openErrs = _openErrorsList(st).filter(function (e) {
        return (!hasSubjLock || _sameSubj(e.subject, primarySubject)) && !_isCorrupt(e.q || '');
      });
      var dueCards = _dueCardsList(st, now).filter(function (c) {
        return (!hasSubjLock || _sameSubj(c.subject, primarySubject)) && !_isCorrupt(c.q || c.front || '');
      });

      var pred = (CE && primarySubject)
        ? CE.predictScore(st, primarySubject, { nowMs: now })
        : { calibrated: false, label: 'بانتظار معايرة المستوى', score: null, confidenceBand: null };
      if (pred && !pred.calibrated) {
        pred = Object.assign({}, pred, { label: 'بانتظار معايرة المستوى' });
      }

      /* حساب الانقطاع وإعادة الحساب التلقائي GPS Recalculating */
      var lastAnyStudy = opts.lastStudyMs != null ? _finite(opts.lastStudyMs, 0) : _lastStudyMs(st, primarySubject || null);
      var daysSince = opts.daysSinceLastStudy != null
        ? Math.max(0, _finite(opts.daysSinceLastStudy, 0))
        : (lastAnyStudy > 0 ? _safeElapsedDays(lastAnyStudy, now) : 0);
      var recalculated = daysSince >= 1;

      /* فحص الإرهاق مزدوج الشرط */
      var fatigueRes = (CE && CE.evaluateFatigue)
        ? CE.evaluateFatigue({
            activeSessionMinutes: _finite(opts.activeSessionMinutes, 0),
            localHour: opts.localHour != null ? opts.localHour : new Date(now).getHours(),
            highJitter: !!opts.highJitter,
            responseSamples: (st.os.twin.profile && st.os.twin.profile.recentResponses) || [],
            recentMistakes: (st.os.twin.profile && st.os.twin.profile.recentMistakes) || []
          })
        : { fatigued: false };

      /* أقرب امتحان */
      var nearestExam = null;
      (Array.isArray(st.exams) ? st.exams : []).forEach(function (ex) {
        if (!ex || ex.done) return;
        var exSubj = ex.subject || ex.title || primarySubject;
        if (hasSubjLock && !_sameSubj(exSubj, primarySubject)) return;
        var d = _daysUntilExam(ex, now);
        if (d !== null && (!nearestExam || d < nearestExam.daysToExam)) {
          nearestExam = { subject: exSubj, daysToExam: d, title: ex.kind || ex.title || 'امتحان' };
        }
      });

      var hasTriage72h = !!(nearestExam && nearestExam.daysToExam <= TRIAGE_DAYS);
      var subjUnified = hasSubjLock ? unified.filter(function (u) { return _sameSubj(u.subject, primarySubject); }) : unified;
      var hasAnyContent = subjUnified.length > 0 || (Array.isArray(st.concepts) && st.concepts.length > 0) || Object.keys(st.os.twin.nodes || {}).length > 0;
      var totalObs = Object.keys(st.os.twin.nodes || {}).reduce(function (s, k) {
        var n = st.os.twin.nodes[k];
        if (hasSubjLock && n && !_sameSubj(n.subject, primarySubject)) return s;
        return s + _finite(n && n.attempts, 0) + _finite(n && n.recallReps, 0);
      }, 0);

      var primaryItem = hasSubjLock ? (subjUnified[0] || null) : (unified[0] || null);
      var baseAction = _makeContentAction(primaryItem, primarySubject, 1, primaryItem ? Math.min(Math.max(1, primaryItem.pages || 5), 5) : 5);
      var totalMin = plan.dailyBudgetMinutes;

      /* اختيار النمط من الأنماط الـ 5 المتبادلة */
      var mode = 'normal';
      var headline = '';
      var subline = '';
      var stages = [];
      var frozenLowWeight = [];
      var overflowReviewTags = [];
      var scoreDecayPts = 0;

      if (fatigueRes.fatigued) {
        mode = 'fatigue_recovery';
        totalMin = 10;
        headline = 'استراحة قصيرة — 10 دقائق';
        subline = 'رُصد إرهاق خفيف وتذبذب في الأداء؛ يُفضّل أخذ استراحة قصيرة أو الاستماع إلى مراجعة صوتية هادئة الآن.';
        stages = [
          { key: 'recover', title: 'استراحة بعيداً عن الشاشة', minutes: 5, detail: 'استراحة هادئة لاستعادة التركيز قبل متابعة الدراسة.', action: { actionType: 'REST_TIMER', minutes: 5, label: 'مؤقت استراحة 5 د' } },
          { key: 'audio', title: 'مراجعة صوتية خفيفة', minutes: 5, detail: 'استماع هادئ دون حل مسائل مطوّلة.', action: { actionType: 'OPEN_PODCAST', subject: primarySubject, label: 'تشغيل مراجعة صوتية' } }
        ];
      } else if (hasTriage72h) {
        mode = 'exam_triage_72h';
        var triageSubj = nearestExam.subject;
        var triageRow = plan.subjects.find(function (r) { return _sameSubj(r.subject, triageSubj); }) || top;
        var allC = (triageRow && triageRow.rankedConcepts) || [];
        var critical = allC.filter(function (c) { return c.weight >= 1.5 || c.impact >= 0.8; });
        if (!critical.length) critical = allC.slice(0, 3);
        frozenLowWeight = allC.filter(function (c) { return critical.indexOf(c) < 0; }).map(function (c) { return c.id; });
        var triageErrs = openErrs.filter(function (e) { return _sameSubj(e.subject, triageSubj); });
        var hrsLeft = Math.max(1, Math.round(nearestExam.daysToExam * 24));
        var _ar = function (n, one, two, few, many) {
          if (K && typeof K.arCount === 'function') return K.arCount(n, one, two, few, many);
          var k = Math.abs(Math.floor(Number(n) || 0));
          if (k === 0) return '0 ' + (few || many || one);
          if (k === 1) return one;
          if (k === 2) return two;
          var mm = k % 100;
          return (mm >= 3 && mm <= 10) ? (k + ' ' + few) : (k + ' ' + (many || few || one));
        };
        headline = 'مراجعة ما قبل الامتحان · ' + triageSubj;
        subline = 'متبقٍ قرابة ' + _ar(hrsLeft, 'ساعة واحدة', 'ساعتين', 'ساعات', 'ساعة') + ' — التركيز الآن على الأهم والأخطاء السابقة.';
        var m1 = Math.max(10, Math.round(totalMin * 0.45));
        var m2 = Math.max(10, totalMin - m1);
        var triageItem = unified.find(function (u) { return _sameSubj(u.subject, triageSubj); }) || primaryItem;
        stages = [
          { key: 'critical_errors', title: 'مراجعة الأخطاء والنقاط الأساسية', minutes: m1, count: triageErrs.length, detail: triageErrs.length ? (_ar(triageErrs.length, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') + ' للمراجعة السريعة.') : 'تثبيت أهم المفاهيم الامتحانية.', action: triageErrs.length ? { actionType: 'OPEN_ERROR_LOG', subject: triageSubj, label: 'مراجعة الأخطاء' } : _makeContentAction(triageItem, triageSubj, 1, 5) },
          { key: 'high_weight', title: 'اختبار سريع للمواضيع عالية الوزن', minutes: m2, frozenCount: frozenLowWeight.length, concepts: critical.slice(0, 4).map(function (c) { return c.title; }), detail: 'تأجيل ' + _ar(frozenLowWeight.length, 'موضوع واحد', 'موضوعين', 'مواضيع', 'موضوعاً') + ' منخفض الأهمية مؤقتاً.', action: { actionType: 'OPEN_TESTS', subject: triageSubj, label: 'اختبار سريع' } }
        ];
      } else if (daysSince >= MICRO_START_GAP_DAYS && hasAnyContent) {
        mode = 'micro_start';
        totalMin = MICRO_START_MIN;
        scoreDecayPts = Math.round(Math.min(28, Math.max(2, (1 - Math.exp(-daysSince / 14)) * 35)) * 10) / 10;
        headline = 'مراجعة سريعة · 3 دقائق';
        subline = 'مضت ' + Math.floor(daysSince) + ' أيام منذ آخر دراسة؛ خطوة قصيرة تحافظ على مستواك.';
        var msAction = (primaryItem && primaryItem.kind === 'book' && !primaryItem.hasLocalPdf)
          ? baseAction
          : (openErrs.length ? { actionType: 'OPEN_ERROR_LOG', subject: primarySubject, label: 'صحّح خطأً واحداً (3 د)' } : (dueCards.length ? { actionType: 'OPEN_CARDS', subject: primarySubject, limit: 3, label: 'راجع 3 بطاقات (3 د)' } : baseAction));
        stages = [
          { key: 'micro', title: 'مراجعة سريعة (3 دقائق)', minutes: 3, detail: 'خطوة قصيرة لتثبيت معلوماتك.', action: msAction }
        ];
      } else if (!hasAnyContent || (!pred.calibrated && totalObs === 0 && !dueCards.length && !openErrs.length)) {
        mode = 'cold_start';
        totalMin = 10;
        headline = 'بداية جديدة';
        subline = hasAnyContent
          ? 'ابدأ بأول درس أو 5 أسئلة تمهيدية لتحديد مستواك.'
          : 'أضف أول كتاب أو محاضرة لتجهيز جلستك اليومية.';
        stages = [
          { key: 'onboard', title: hasAnyContent ? 'فتح أول درس' : 'إضافة أول محاضرة', minutes: 10, detail: 'خطوة واحدة لبدء الدراسة.', action: hasAnyContent ? baseAction : { actionType: 'OPEN_ADD_LECTURE', label: 'أضف محاضرة أو كتاباً' } }
        ];
      } else {
        /* الخطة اليومية القياسية: 3 مراحل + سقف المراجعة الصارم 70/30 (بحد أقصى 40%) */
        mode = 'normal';
        var _arN = function (n, one, two, few, many) {
          if (K && typeof K.arCount === 'function') return K.arCount(n, one, two, few, many);
          var k = Math.abs(Math.floor(Number(n) || 0));
          if (k === 0) return '0 ' + (few || many || one);
          if (k === 1) return one;
          if (k === 2) return two;
          var mm = k % 100;
          return (mm >= 3 && mm <= 10) ? (k + ' ' + few) : (k + ' ' + (many || few || one));
        };
        var reviewDebt = dueCards.length + openErrs.length;
        var rawRevRatio = reviewDebt > 0 ? Math.min(HARD_MAX_REVIEW_RATIO, DEFAULT_REVIEW_RATIO + (reviewDebt > 15 ? 0.08 : 0)) : 0.20;
        var clampedRevRatio = Math.min(HARD_MAX_REVIEW_RATIO, Math.max(0.15, rawRevRatio));
        var s1Min = Math.max(5, Math.floor(totalMin * clampedRevRatio));
        if (s1Min > Math.floor(totalMin * HARD_MAX_REVIEW_RATIO)) {
          s1Min = Math.floor(totalMin * HARD_MAX_REVIEW_RATIO);
        }
        var remaining = Math.max(6, totalMin - s1Min);
        var s2Min = Math.max(4, Math.round(remaining * 0.72));
        var s3Min = Math.max(2, remaining - s2Min);

        var maxReviewCards = Math.max(3, Math.floor(s1Min / 1.5));
        if (dueCards.length > maxReviewCards) {
          overflowReviewTags = dueCards.slice(maxReviewCards, maxReviewCards + 8).map(function (c) { return c.subject || c.id; });
        }
        if (openErrs.length > 5) {
          overflowReviewTags = overflowReviewTags.concat(openErrs.slice(5, 10).map(function (e) { return e.subject || e.id; }));
        }

        var pgStart = 1;
        var pgEnd = primaryItem ? Math.min(Math.max(1, primaryItem.pages || 5), 5) : 5;
        if (primaryItem && primaryItem.kind === 'book' && st.os.bookMeta && st.os.bookMeta[primaryItem.id]) {
          var rs = st.os.bookMeta[primaryItem.id].resumeState;
          if (rs && rs.page) { pgStart = Math.max(1, Math.floor(_finite(rs.page, 1))); pgEnd = Math.min(Math.max(pgStart, primaryItem.pages || pgStart), pgStart + 4); }
        }
        var targetAction = _makeContentAction(primaryItem, primarySubject, pgStart, pgEnd);

        var errShown = Math.min(5, openErrs.length);
        var cardsShown = Math.min(maxReviewCards, dueCards.length);
        var revParts = [];
        if (errShown) revParts.push(_arN(errShown, 'خطأ واحد', 'خطأان', 'أخطاء', 'خطأً') + ' للمراجعة');
        if (cardsShown) revParts.push(_arN(cardsShown, 'بطاقة واحدة', 'بطاقتان', 'بطاقات', 'بطاقة'));
        if (!revParts.length) revParts.push('مراجعة سريعة');

        var studyShort = targetAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW'
          ? ('ربط ملف «' + (targetAction.title || primarySubject) + '»')
          : (primaryItem ? ('متابعة ' + primaryItem.title) : 'درس اليوم');

        headline = 'جلسة اليوم' + (primarySubject ? (' · ' + primarySubject) : '');
        subline = (plan.paretoMode ? 'الوقت محدود اليوم؛ ركّزنا على الأهم أولاً.' : (revParts[0] + '، ' + studyShort + '، وتثبيت سريع.'));

        stages = [
          {
            key: 'recall_repair',
            title: '1. مراجعة سابقة',
            minutes: s1Min,
            detail: revParts.join(' · '),
            action: openErrs.length ? { actionType: 'OPEN_ERROR_LOG', subject: primarySubject, label: 'مراجعة الأخطاء' } : { actionType: 'OPEN_CARDS', subject: primarySubject, label: 'مراجعة البطاقات' }
          },
          {
            key: 'targeted_new',
            title: '2. دراسة جديدة',
            minutes: s2Min,
            detail: targetAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW'
              ? ('اختر ملف «' + (targetAction.title || primarySubject) + '» على هذا الجهاز.')
              : (primaryItem ? (primaryItem.kind === 'book' ? ('«' + primaryItem.title + '» · ص ' + pgStart + '–' + pgEnd) : ('«' + primaryItem.title + '»')) : 'متابعة الدرس التالي'),
            action: targetAction
          },
          {
            key: 'lock_in',
            title: '3. تثبيت واختبار',
            minutes: s3Min,
            detail: overflowReviewTags.length
              ? ('اختبار سريع يضم ' + _arN(overflowReviewTags.length, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالاً'))
              : 'اختبار قصير لتثبيت ما درست اليوم',
            overflowCount: overflowReviewTags.length,
            action: { actionType: 'OPEN_TESTS', subject: primarySubject, interleaved: true, label: 'اختبار قصير' }
          }
        ];
      }

      var primaryCta = (stages[1] && stages[1].action && stages[1].action.actionType === 'LINK_LOCAL_PDF_OR_REVIEW')
        ? stages[1].action
        : (stages[0] && stages[0].action ? stages[0].action : baseAction);

      var reviewMinutes = mode === 'normal' ? stages[0].minutes : (mode === 'exam_triage_72h' ? stages[0].minutes : 0);
      var reviewPct = totalMin > 0 ? Math.round((reviewMinutes / totalMin) * 100) : 0;

      return {
        dateKey: dateKey,
        mode: mode,
        subject: primarySubject,
        headline: headline,
        subline: subline,
        totalMinutes: totalMin,
        reviewMinutes: reviewMinutes,
        reviewPct: reviewPct,
        recalculated: recalculated,
        daysSinceLastStudy: Math.round(daysSince * 10) / 10,
        scoreDecayPts: scoreDecayPts,
        prediction: pred,
        paretoMode: plan.paretoMode,
        paretoWarning: plan.paretoWarning,
        subjects: plan.subjects,
        frozenLowWeight: frozenLowWeight,
        overflowReviewTags: overflowReviewTags,
        stages: stages,
        primaryAction: primaryCta,
        scaffolding: getScaffoldingPolicy(nearestExam ? nearestExam.daysToExam : null)
      };
    }

    /* ---------------- 4. بوابة الاستدعاء Fail-Open وتلاشي المساعدة ---------------- */
    function evaluateRetrievalGate(state, context) {
      context = context || {};
      var isOnline = context.isOnline !== false;
      var hasCached = !!context.hasCachedQuestions;
      if (!isOnline && !hasCached) {
        return { required: false, bypass: true, reason: 'fail_open_offline' };
      }
      var st = _ensureState(state);
      var cid = String(context.conceptId || '');
      var node = cid && st.os.twin.nodes ? st.os.twin.nodes[cid] : null;
      if (node && (_finite(node.attempts, 0) > 0 || node.skippedFirstTime)) {
        return { required: false, bypass: false, reason: 'already_seen' };
      }
      return {
        required: true,
        bypass: false,
        allowSkipFirstTime: true,
        skipLabel: 'أول مرة أقرأ هذا الدرس — ابدأ الشرح',
        reason: 'new_concept_probe'
      };
    }

    function recordFirstTimeSkip(state, subject, conceptId, nowMs) {
      var st = _ensureState(state);
      var now = _now(nowMs);
      var cid = String(conceptId || (subject || 'gen') + ':intro');
      var nodes = st.os.twin.nodes = st.os.twin.nodes || {};
      var prev = nodes[cid] || { id: cid, subject: String(subject || ''), title: cid, weight: 1, recallStability: 0, recallDifficulty: 5, recallReps: 0, recallRetrievability: 0, transferMastery: 0, bktPL: 0.1, readiness: 0, attempts: 0, correct: 0, wrong: 0, untimedCorrect: 0, unseenPassed: false, lastTs: now, lastRecallTs: 0, lastDwellMs: 0, backtracks: 0, hasteErrors: 0, pressureErrors: 0, confusionErrors: 0, prereqGapErrors: 0, distractorCounts: {}, prereqs: [] };
      prev.priorKnowledge = 0.1;
      prev.bktPL = Math.min(_finite(prev.bktPL, 0.1), 0.1);
      prev.skippedFirstTime = true;
      prev.lastTs = now;
      nodes[cid] = prev;
      if (K && typeof K.appendEvent === 'function') {
        K.appendEvent(st, 'autopilot:first_time_skip', { subject: subject, conceptId: cid, priorKnowledge: 0.1 }, undefined, now);
      }
      return { conceptId: cid, priorKnowledge: 0.1, skipped: true };
    }

    function getScaffoldingPolicy(daysToExam) {
      if (daysToExam == null || !Number.isFinite(Number(daysToExam)) || Number(daysToExam) > 14) {
        return { level: 'full', allowHintBeforeAttempt: true, maxHints: 3 };
      }
      var d = Number(daysToExam);
      if (d > 7) {
        return { level: 'reduced', allowHintBeforeAttempt: true, maxHints: 1 };
      }
      return { level: 'minimal', allowHintBeforeAttempt: false, maxHints: 0 };
    }

    /* ---------------- 5. ضبط الإشعارات داخل الجلسة (<= 1 لكل جلسة) ---------------- */
    function resetProactivitySession() {
      _sessionNudgesShown = 0;
    }

    function evaluateProactiveNudge(state, runtimeCtx) {
      runtimeCtx = runtimeCtx || {};
      if (runtimeCtx.isActiveInput === true) {
        return { allowed: false, reason: 'active_input' };
      }
      var alreadyShown = runtimeCtx.shownInSession != null ? Number(runtimeCtx.shownInSession) : _sessionNudgesShown;
      if (alreadyShown >= MAX_PROACTIVE_PER_SESSION) {
        return { allowed: false, reason: 'budget_exhausted' };
      }
      var backtracks = _finite(runtimeCtx.backtracks, 0);
      var repeatedErrors = _finite(runtimeCtx.repeatedErrors, 0);
      if (backtracks < 3 && repeatedErrors < 2) {
        return { allowed: false, reason: 'no_proven_struggle' };
      }
      if (runtimeCtx.shownInSession == null) _sessionNudgesShown += 1;
      return {
        allowed: true,
        maxPerSession: MAX_PROACTIVE_PER_SESSION,
        reason: backtracks >= 3 ? 'repeated_backtracks' : 'repeated_errors',
        message: backtracks >= 3
          ? 'لاحظت عودتك لهذه الفقرة أكثر من مرة — هل تريد عرض مقارنة سريعة لها؟'
          : 'تكرّر سؤال مشابه لهذا الخطأ — هل تريد فتح ملخّص ليلة الامتحان؟'
      };
    }

    /* ---------------- 6. ملخّص ليلة الامتحان (100% محلي، صفر API، معزول بالمادة، محمي من قمامة OCR) ---------------- */
    function buildLivingCheatSheet(state, subject) {
      var st = _ensureState(state);
      var subj = String((subject != null && String(subject).trim()) ? subject : ((st.os && st.os.activeSubject) || '')).trim();
      var subjKey = _normSubj(subj);
      if (!subjKey) {
        return {
          subject: '',
          requiresSubject: true,
          offline: true,
          generatedAt: _now(),
          dangerPoints: [],
          confusionsAndGaps: [],
          professorTraps: [],
          criticalFormulas: []
        };
      }
      var twinNodes = (st.os.twin && st.os.twin.nodes) || {};
      var errors = (Array.isArray(st.errorLog) ? st.errorLog : []).filter(function (e) {
        return e && _sameSubj(e.subject, subj) && !_isCorrupt(e.q || '');
      });
      var nodes = Object.keys(twinNodes).map(function (k) { return twinNodes[k]; }).filter(function (n) {
        if (!n || !_sameSubj(n.subject, subj)) return false;
        var t = String(n.title || '').trim();
        if (!t || _isCorrupt(t)) return false;
        if (t === String(n.id || '').trim() && /^[A-Za-z0-9_:\-]+$/.test(t)) return false;
        if (/^(?:hw_|erq_|lq_|cq_|tb_)[A-Za-z0-9_:\-]+$/i.test(t)) return false;
        return true;
      });

      var dangerPoints = [];
      errors.slice().sort(function (a, b) { return (_finite(b.wrongCount, 1) - _finite(a.wrongCount, 1)); }).slice(0, 8).forEach(function (er) {
        var det = String(er.correctText || er.e || '').trim();
        if (det && _isCorrupt(det)) det = '';
        dangerPoints.push({
          titleRaw: er.q || '',
          titleHtml: _escapeKatex(er.q || ''),
          detailRaw: det,
          detailHtml: _escapeKatex(det),
          wrongCount: Math.max(1, _finite(er.wrongCount, 1)),
          page: er.pg || 0
        });
      });
      nodes.filter(function (n) { return _finite(n.transferMastery, 0) < 0.6; })
        .sort(function (a, b) { return (_finite(b.weight, 1) - _finite(a.weight, 1)); })
        .slice(0, 6)
        .forEach(function (n) {
          dangerPoints.push({
            titleRaw: n.title || n.id,
            titleHtml: _escapeKatex(n.title || n.id),
            detailRaw: 'مستوى الفهم: ' + Math.round(_finite(n.transferMastery, 0) * 100) + '%',
            detailHtml: _escapeKatex('مستوى الفهم: ' + Math.round(_finite(n.transferMastery, 0) * 100) + '%'),
            wrongCount: _finite(n.wrong, 0),
            page: n.pageStart || 0
          });
        });

      var confusionsAndGaps = [];
      nodes.filter(function (n) { return _finite(n.confusionErrors, 0) > 0 || _finite(n.prereqGapErrors, 0) > 0; })
        .forEach(function (n) {
          var kind = _finite(n.prereqGapErrors, 0) > 0 ? 'prerequisite_gap' : 'confusion';
          var note = kind === 'prerequisite_gap'
            ? ('أساس سابق يحتاج مراجعة' + (Array.isArray(n.prereqs) && n.prereqs.length ? (' (' + n.prereqs.join('، ') + ')') : ''))
            : 'تشابه مفاهيمي متكرر — يُنصح بجدول مقارنة';
          confusionsAndGaps.push({
            kind: kind,
            titleRaw: n.title || n.id,
            titleHtml: _escapeKatex(n.title || n.id),
            noteRaw: note,
            noteHtml: _escapeKatex(note)
          });
        });

      /* ملاحظات من الدورات السابقة لنفس المادة حصراً */
      var rawProfDna = null;
      if (st.os.professorDna && typeof st.os.professorDna === 'object') {
        Object.keys(st.os.professorDna).forEach(function (pk) {
          if (!rawProfDna && _sameSubj(pk, subj)) rawProfDna = st.os.professorDna[pk];
        });
      }
      var profDna = Array.isArray(rawProfDna)
        ? rawProfDna
        : (rawProfDna && typeof rawProfDna === 'object'
          ? (Array.isArray(rawProfDna.notes) && rawProfDna.notes.length ? rawProfDna.notes : (Array.isArray(rawProfDna.patterns) ? rawProfDna.patterns : []))
          : []);
      var professorTraps = profDna.map(function (tr) {
        return typeof tr === 'string' ? tr : (tr && (tr.text || tr.title || ''));
      }).filter(function (txt) {
        return txt && !_isCorrupt(txt);
      }).map(function (txt) {
        return { textRaw: txt, textHtml: _escapeKatex(txt) };
      });

      /* المعادلات والمفاهيم الأساسية النظيفة فقط (منع أكمل الفراغ وقمامة OCR) */
      var criticalFormulas = [];
      var seenFormula = {};
      function addFormula(raw) {
        var txt = String(raw || '').trim();
        if (!txt || seenFormula[txt]) return;
        if (/أكمل\s+الفراغ|_{2,}/.test(txt)) return;
        if (_isCorrupt(txt)) return;
        var hasMath = /\$\$|\$|\\(?:frac|sqrt|ce|text|mathrm)|[₀-₉⁰-⁹]|(?:[A-Z][a-z]?\d*[+\-]\s*[<>≤≥])|(?:[A-Za-z]\s*=\s*[A-Za-z0-9·×+\-*/^()])/.test(txt);
        var hasRule = /صيغة|معادلة|قانون/.test(txt);
        if (hasMath || hasRule) {
          seenFormula[txt] = 1;
          criticalFormulas.push({ raw: txt, html: _escapeKatex(txt) });
        }
      }
      errors.forEach(function (er) { addFormula(er.correctText || ''); addFormula(er.q || ''); });
      (Array.isArray(st.myQuestions) ? st.myQuestions : []).forEach(function (q) {
        if (q && _sameSubj(q.subject, subj)) {
          addFormula(q.q || '');
          if (q.e) addFormula(q.e);
        }
      });
      nodes.forEach(function (n) { addFormula(n.title || ''); });

      return {
        subject: subj,
        requiresSubject: false,
        offline: true,
        generatedAt: _now(),
        dangerPoints: dangerPoints,
        confusionsAndGaps: confusionsAndGaps,
        professorTraps: professorTraps,
        criticalFormulas: criticalFormulas.slice(0, 12)
      };
    }

    return {
      DEFAULT_BUDGET_MIN: DEFAULT_BUDGET_MIN,
      ALLOWED_BUDGETS: ALLOWED_BUDGETS,
      DEFAULT_REVIEW_RATIO: DEFAULT_REVIEW_RATIO,
      HARD_MAX_REVIEW_RATIO: HARD_MAX_REVIEW_RATIO,
      PARETO_PROTECT_RATIO: PARETO_PROTECT_RATIO,
      getBudgetMinutes: getBudgetMinutes,
      setBudgetMinutes: setBudgetMinutes,
      rankSubjectsAndBudget: rankSubjectsAndBudget,
      buildTodayMission: buildTodayMission,
      evaluateRetrievalGate: evaluateRetrievalGate,
      recordFirstTimeSkip: recordFirstTimeSkip,
      getScaffoldingPolicy: getScaffoldingPolicy,
      evaluateProactiveNudge: evaluateProactiveNudge,
      resetProactivitySession: resetProactivitySession,
      buildLivingCheatSheet: buildLivingCheatSheet
    };
  }

  var singleton = createAutopilotOS(defaultDeps || {});
  singleton.createAutopilotOS = createAutopilotOS;
  return singleton;
});
