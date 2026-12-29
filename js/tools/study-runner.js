/* ============================================================================
   جامعتي OS — مشغّل الجلسة الدراسية التفاعلي الحي (V10 Batch 5 · v87)
   - UMD + DI (`globalThis.JMT.StudyRunner` + Node `module.exports`)
   - يقود الطالب خطوة بخطوة: 1) مراجعة سابقة  2) دراسة جديدة  3) تثبيت واختبار
   - يحفظ التقدّم تلقائياً في OSKernel.SessionJournal وينظّف المؤقتات عند المغادرة
   ============================================================================ */
(function (root, factory) {
  var osKernel = (root.JMT && root.JMT.OSKernel) || root.OSKernel || null;
  var cog = (root.JMT && root.JMT.CognitiveEngine) || root.CognitiveEngine || null;
  var ap = (root.JMT && root.JMT.AutopilotOS) || root.AutopilotOS || null;
  var api = factory({
    OSKernel: osKernel,
    CognitiveEngine: cog,
    AutopilotOS: ap,
    registerUnmountHook: (typeof root.registerUnmountHook === 'function') ? root.registerUnmountHook : null
  });
  root.JMT = root.JMT || {};
  root.JMT.StudyRunner = api;
  root.StudyRunner = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (defaultDeps) {
  'use strict';

  function createStudyRunner(deps) {
    deps = deps || {};
    var K = deps.OSKernel || null;
    var CE = deps.CognitiveEngine || null;
    var AP = deps.AutopilotOS || null;
    var nowFn = (typeof deps.nowMsFn === 'function') ? deps.nowMsFn : Date.now;
    var setInt = (typeof deps.setIntervalFn === 'function') ? deps.setIntervalFn : function (fn, ms) { return setInterval(fn, ms); };
    var clrInt = (typeof deps.clearIntervalFn === 'function') ? deps.clearIntervalFn : function (id) { return clearInterval(id); };
    var regUnmount = (typeof deps.registerUnmountHook === 'function') ? deps.registerUnmountHook : null;

    var _active = null;
    var _tick = null;
    var _unmountFn = null;

    function _dateKey(ms) {
      if (K && typeof K.localDateKey === 'function') return K.localDateKey(new Date(ms));
      var d = new Date(ms);
      return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }

    function _ensureOs(state) {
      if (!state || typeof state !== 'object') state = {};
      if (K && typeof K.migrateDataSchema === 'function') K.migrateDataSchema(state);
      else if (!state.os || typeof state.os !== 'object') state.os = { events: [], snapshot: {}, deviceWatermarks: {}, tombstones: {}, restoreEpoch: 1, bookMeta: {}, diagnostics: [] };
      if (!state.os.autopilot || typeof state.os.autopilot !== 'object') state.os.autopilot = {};
      if (!state.os.autopilot.dailyStageByDate || typeof state.os.autopilot.dailyStageByDate !== 'object') state.os.autopilot.dailyStageByDate = {};
      return state;
    }

    function _stopTimer() {
      if (_tick != null) {
        try { clrInt(_tick); } catch (e) {}
        _tick = null;
      }
    }

    function _saveJournal(s) {
      if (!K || !K.SessionJournal || typeof K.SessionJournal.update !== 'function' || !s) return;
      try {
        K.SessionJournal.update({
          route: 'study_runner',
          dateKey: s.dateKey,
          subject: s.subject,
          stage: s.stage,
          reviewIdx: s.reviewIdx,
          quizIdx: s.quizIdx,
          completed: s.completed
        });
        if (typeof K.SessionJournal.flush === 'function') K.SessionJournal.flush();
      } catch (e) {}
    }

    function _persistStageCount(state, dateKey, count) {
      var st = _ensureOs(state);
      var prev = Number(st.os.autopilot.dailyStageByDate[dateKey]) || 0;
      st.os.autopilot.dailyStageByDate[dateKey] = Math.max(prev, Math.min(3, count));
    }

    function getTodayStageProgress(state, nowMs) {
      var st = _ensureOs(state);
      var dk = _dateKey(typeof nowMs === 'number' ? nowMs : nowFn());
      var v = Number(st.os.autopilot.dailyStageByDate[dk]) || 0;
      return { done: Math.max(0, Math.min(3, v)), total: 3, pct: Math.round((Math.min(3, v) / 3) * 100), dateKey: dk };
    }

    function _sameSubj(a, b) {
      if (K && typeof K.isSameSubject === 'function') return K.isSameSubject(a, b);
      var norm = function (s) {
        return String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
          .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
          .replace(/[^\u0600-\u06FFA-Za-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      };
      var na = norm(a), nb = norm(b);
      if (!na || !nb || na === 'عام' || nb === 'عام') return false;
      return na === nb;
    }

    function _isCorrupt(t) {
      if (K && typeof K.isCorruptedOcrText === 'function') return K.isCorruptedOcrText(t);
      return /_{3,}|\uFFFD|gemTM/.test(String(t || ''));
    }

    function _buildReviewItems(state, subj, now) {
      var out = [];
      if (!subj || subj === 'عام' || subj === 'كل المواد') return out;
      (Array.isArray(state.errorLog) ? state.errorLog : []).filter(function (e) {
        return e && !e.resolved && _sameSubj(e.subject, subj) && !_isCorrupt(e.q || '');
      }).slice(0, 3).forEach(function (er) {
        var ans = String(er.correctText || er.e || '').trim();
        if (ans && _isCorrupt(ans)) ans = '';
        var hasMcq = Array.isArray(er.o) && er.o.length >= 2 && er.a != null;
        out.push({
          kind: 'error',
          itemType: hasMcq ? 'mcq' : 'short',
          id: er.id || ('er_' + out.length),
          subject: subj,
          prompt: er.q || '',
          answer: ans,
          explain: String(er.e || ans),
          options: hasMcq ? er.o.slice(0, 4) : null,
          correctIdx: hasMcq ? Number(er.a) : null
        });
      });
      (Array.isArray(state.cards) ? state.cards : []).filter(function (c) {
        if (!c || !_sameSubj(c.subject, subj)) return false;
        var front = c.q || c.front || '';
        var back = c.a || c.back || '';
        if (!front || !back || _isCorrupt(front) || _isCorrupt(back)) return false;
        var due = typeof c.due === 'number' ? c.due : Date.parse(c.due || '');
        return !Number.isFinite(due) || due <= now;
      }).slice(0, 3).forEach(function (c) {
        out.push({
          kind: 'card',
          itemType: 'short',
          id: c.id || ('cd_' + out.length),
          subject: subj,
          prompt: c.q || c.front || '',
          answer: c.a || c.back || '',
          explain: c.a || c.back || '',
          options: null,
          correctIdx: null
        });
      });
      return out;
    }

    function _buildLockInQuestions(state, subj) {
      var out = [];
      if (!subj || subj === 'عام' || subj === 'كل المواد') return out;
      (Array.isArray(state.myQuestions) ? state.myQuestions : []).filter(function (q) {
        return q && _sameSubj(q.subject, subj) && !_isCorrupt(q.q || '') && Array.isArray(q.o) && q.o.length >= 2;
      }).slice(0, 5).forEach(function (q, i) {
        out.push({
          id: q.id || ('lq_' + i),
          subject: subj,
          conceptId: q.conceptId || (subj + ':' + (q.id || ('lq_' + i))),
          prompt: q.q || '',
          options: q.o.slice(0, 4),
          correctIdx: Number(q.a) || 0,
          explain: q.e || ''
        });
      });
      if (out.length < 3) {
        (Array.isArray(state.errorLog) ? state.errorLog : []).filter(function (e) {
          return e && _sameSubj(e.subject, subj) && !_isCorrupt(e.q || '') && Array.isArray(e.o) && e.o.length >= 2 && e.a != null;
        }).slice(0, 3 - out.length).forEach(function (er, i) {
          out.push({
            id: 'erq_' + (er.id || i),
            subject: subj,
            conceptId: er.conceptId || (subj + ':err_' + i),
            prompt: er.q || '',
            options: er.o.slice(0, 4),
            correctIdx: Number(er.a) || 0,
            explain: er.e || er.correctText || ''
          });
        });
      }
      return out;
    }

    function cleanup() {
      _stopTimer();
      if (typeof _unmountFn === 'function') {
        try { _unmountFn(); } catch (e) {}
        _unmountFn = null;
      }
    }

    function startSession(state, mission, opts) {
      opts = opts || {};
      cleanup();
      var st = _ensureOs(state);
      var now = (typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs)) ? opts.nowMs : nowFn();
      var dk = _dateKey(now);
      var subj = (mission && mission.subject) || opts.subject || '';
      var beforePred = (CE && CE.predictScore && subj) ? CE.predictScore(st, subj, { nowMs: now }) : null;
      var studyStage = (mission && Array.isArray(mission.stages) && (mission.stages[1] || mission.stages[0])) || null;

      _active = {
        dateKey: dk,
        subject: subj || 'عام',
        mission: mission || null,
        stage: opts.initialStage || 1,
        reviewItems: _buildReviewItems(st, subj, now),
        reviewIdx: 0,
        reviewAnswered: 0,
        reviewCorrect: 0,
        studyAction: (studyStage && studyStage.action) || (mission && mission.primaryAction) || null,
        studyTitle: (studyStage && studyStage.detail) || (mission && mission.headline) || 'متابعة درس اليوم',
        quizItems: _buildLockInQuestions(st, subj),
        quizIdx: 0,
        quizCorrect: 0,
        quizAnswered: 0,
        elapsedSec: 0,
        beforeScore: (beforePred && beforePred.calibrated) ? beforePred.score : null,
        beforeHadCal: !!(beforePred && beforePred.calibrated),
        completed: false,
        startedAt: now
      };

      if (regUnmount) {
        var unreg = regUnmount(cleanup);
        if (typeof unreg === 'function') _unmountFn = unreg;
      }
      if (opts.autoStartTimer !== false) {
        _tick = setInt(function () {
          if (!_active || _active.completed) { _stopTimer(); return; }
          _active.elapsedSec += 1;
          if (typeof opts.onTick === 'function') opts.onTick(_active.elapsedSec);
        }, 1000);
      }
      _saveJournal(_active);
      return _active;
    }

    function answerReviewItem(state, isCorrect, opts) {
      opts = opts || {};
      if (!_active || _active.stage !== 1) return null;
      var item = _active.reviewItems[_active.reviewIdx];
      var now = typeof opts.nowMs === 'number' ? opts.nowMs : nowFn();
      if (item) {
        _active.reviewAnswered += 1;
        if (isCorrect) {
          _active.reviewCorrect += 1;
          if (item.kind === 'error' && Array.isArray(state.errorLog)) {
            var found = state.errorLog.find(function (e) { return e && e.id === item.id; });
            if (found) found.resolved = true;
          }
        }
        if (CE && typeof CE.recordQuizOutcome === 'function') {
          try {
            CE.recordQuizOutcome(state, {
              subject: item.subject || _active.subject,
              conceptId: item.id,
              correct: !!isCorrect,
              responseMs: Number(opts.responseMs) || 6000,
              wordCount: Math.max(3, String(item.prompt || '').split(/\s+/).length),
              timed: false,
              isUnseenVariant: false,
              nowMs: now
            });
          } catch (e) {}
        }
      }
      _active.reviewIdx += 1;
      if (_active.reviewIdx >= _active.reviewItems.length) {
        _persistStageCount(state, _active.dateKey, 1);
        _active.stage = 2;
      }
      _saveJournal(_active);
      return _active;
    }

    function advanceFromStudy(state) {
      if (!_active) return null;
      _persistStageCount(state, _active.dateKey, 2);
      _active.stage = 3;
      _saveJournal(_active);
      return _active;
    }

    function answerQuizItem(state, chosenIdx, opts) {
      opts = opts || {};
      if (!_active || _active.stage !== 3) return null;
      var q = _active.quizItems[_active.quizIdx];
      var now = typeof opts.nowMs === 'number' ? opts.nowMs : nowFn();
      var ok = false;
      if (q) {
        ok = Number(chosenIdx) === Number(q.correctIdx);
        _active.quizAnswered += 1;
        if (ok) _active.quizCorrect += 1;
        if (CE && typeof CE.recordQuizOutcome === 'function') {
          try {
            CE.recordQuizOutcome(state, {
              subject: q.subject || _active.subject,
              conceptId: q.conceptId || q.id,
              correct: ok,
              responseMs: Number(opts.responseMs) || 7000,
              wordCount: Math.max(3, String(q.prompt || '').split(/\s+/).length),
              timed: false,
              isUnseenVariant: false,
              nowMs: now
            });
          } catch (e) {}
        }
      }
      _active.quizIdx += 1;
      var finished = _active.quizIdx >= _active.quizItems.length;
      if (finished) return completeSession(state, { nowMs: now });
      _saveJournal(_active);
      return { done: false, correct: ok, session: _active };
    }

    function completeSession(state, opts) {
      opts = opts || {};
      if (!_active) return null;
      var now = typeof opts.nowMs === 'number' ? opts.nowMs : nowFn();
      _persistStageCount(state, _active.dateKey, 3);
      _active.completed = true;
      _stopTimer();
      var afterPred = (CE && CE.predictScore && _active.subject) ? CE.predictScore(state, _active.subject, { nowMs: now }) : null;
      var afterScore = (afterPred && afterPred.calibrated) ? afterPred.score : null;
      var bothCalibrated = _active.beforeScore !== null && afterScore !== null;
      var delta = bothCalibrated ? Math.round((afterScore - _active.beforeScore) * 10) / 10 : null;
      var res = {
        done: true,
        subject: _active.subject,
        reviewAnswered: _active.reviewAnswered,
        reviewCorrect: _active.reviewCorrect,
        quizAnswered: _active.quizAnswered,
        quizCorrect: _active.quizCorrect,
        elapsedSec: _active.elapsedSec,
        beforeScore: _active.beforeScore,
        afterScore: afterScore,
        readinessDelta: delta,
        prediction: afterPred
      };
      _saveJournal(_active);
      return res;
    }

    function skipStage(state) {
      if (!_active) return null;
      if (_active.stage === 1) { _persistStageCount(state, _active.dateKey, 1); _active.stage = 2; }
      else if (_active.stage === 2) { _persistStageCount(state, _active.dateKey, 2); _active.stage = 3; }
      else if (_active.stage === 3) { return completeSession(state); }
      _saveJournal(_active);
      return _active;
    }

    function getActiveSession() { return _active; }
    function hasActiveTimer() { return _tick != null; }

    return {
      createStudyRunner: createStudyRunner,
      startSession: startSession,
      answerReviewItem: answerReviewItem,
      advanceFromStudy: advanceFromStudy,
      answerQuizItem: answerQuizItem,
      skipStage: skipStage,
      completeSession: completeSession,
      getTodayStageProgress: getTodayStageProgress,
      getActiveSession: getActiveSession,
      hasActiveTimer: hasActiveTimer,
      cleanup: cleanup
    };
  }

  var singleton = createStudyRunner(defaultDeps || {});
  singleton.createStudyRunner = createStudyRunner;

  /* ---------- واجهة مشغّل الجلسة الحي وتقرير الجاهزية المقسّم ---------- */
  if (typeof window !== 'undefined') {
    var _escH = function (s) {
      var K = defaultDeps && defaultDeps.OSKernel;
      if (K && typeof K.escapeHtmlPreserveKatex === 'function') return K.escapeHtmlPreserveKatex(s);
      if (typeof esc === 'function') return esc(s);
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };

    function _segBar(label, pct) {
      var v = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      var filled = Math.round(v / 10);
      var tone = v >= 70 ? 'hi' : (v >= 40 ? 'mid' : 'lo');
      var segs = '';
      for (var i = 0; i < 10; i++) segs += '<i class="' + (i < filled ? ('on ' + tone) : '') + '"></i>';
      return '<div class="sr-seg-row">' +
        '<div class="sr-seg-hd"><span>' + _escH(label) + '</span><b dir="ltr">' + v + '%</b></div>' +
        '<div class="sr-seg-bar">' + segs + '</div>' +
      '</div>';
    }

    function _buildMetricsForSubject(subj) {
      var d = (typeof getData === 'function') ? getData() : {};
      var pred = (typeof CognitiveEngine !== 'undefined' && CognitiveEngine.predictScore) ? CognitiveEngine.predictScore(d, subj || '') : null;
      var recall = (pred && pred.recallScore != null) ? pred.recallScore : 0;
      var transfer = (pred && pred.transferScore != null) ? pred.transferScore : 0;
      var cov = (pred && pred.coverage != null) ? Math.round(pred.coverage * 100) : 0;
      var resArr = (d.results || []).filter(function (r) { return !subj || r.subject === subj; });
      var timed = resArr.length ? Math.round(resArr.reduce(function (s, r) { return s + (Number(r.pct) || 0); }, 0) / resArr.length) : Math.round((recall + transfer) * 0.45);
      var traj = (typeof CognitiveEngine !== 'undefined' && CognitiveEngine.forecastTrajectories && subj)
        ? CognitiveEngine.forecastTrajectories(d, subj)
        : null;
      return { pred: pred, recall: recall, transfer: transfer, timed: timed, coverage: cov, traj: traj };
    }

    window.openReadinessShowcase = function (subject, completionReport) {
      var subj = subject || (window._lastApMission && window._lastApMission.subject) || '';
      var m = _buildMetricsForSubject(subj);
      var mainVal = (m.pred && m.pred.calibrated) ? (m.pred.score + '%') : 'بانتظار المعايرة';
      var deltaHtml = (completionReport && typeof completionReport.readinessDelta === 'number' && completionReport.readinessDelta > 0)
        ? '<span class="sr-delta"><bdi dir="ltr">+' + completionReport.readinessDelta + '%</bdi> اليوم</span>'
        : '';
      var titleTxt = completionReport ? 'أتممت جلسة اليوم' : 'تقرير الجاهزية';
      var isCal = !!(m.pred && m.pred.calibrated);
      var trajHtml = m.traj
        ? '<div class="sr-traj-box"><div><small>الوتيرة الحالية</small><b dir="ltr">' + (isCal && m.traj.currentPace && m.traj.currentPace.projectedScore != null ? m.traj.currentPace.projectedScore + '%' : '—') + '</b></div>' +
            '<div><small>بالالتزام اليومي</small><b dir="ltr">' + (isCal && m.traj.guidedCommitment && m.traj.guidedCommitment.projectedScore != null ? m.traj.guidedCommitment.projectedScore + '%' : '—') + '</b></div></div>' +
            (isCal ? '' : '<p style="margin:0;text-align:center;font-size:11.5px;color:rgba(226,232,240,0.72)">تتفعّل التوقعات الرقمية بعد 5 إجابات معايرة.</p>')
        : '';

      if (typeof openOv === 'function') {
        openOv(
          '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn x-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>' + titleTxt + '</b></div>' +
          '<div class="ov-body sr-showcase-wrap">' +
            '<div class="sr-showcase-card">' +
              '<div class="sr-hero-score"><span>' + _escH(subj || 'الأداء العام') + '</span><b>' + mainVal + '</b>' + deltaHtml +
              (isCal ? '<small dir="ltr">±' + m.pred.confidenceBand + '%</small>' : '') + '</div>' +
              _segBar('الحفظ والاسترجاع', m.recall) +
              _segBar('الفهم والاستنتاج', m.transfer) +
              _segBar('الأداء تحت الوقت', m.timed) +
              _segBar('تغطية المنهج', m.coverage) +
              trajHtml +
              '<button type="button" class="hud-cta-emerald" style="margin-top:14px" onclick="forceCloseOv();' + (completionReport ? 'render()' : 'openStudyRunner()') + '">' +
                (completionReport ? 'العودة إلى اليوم' : 'ابدأ جلسة اليوم الآن') +
              '</button>' +
            '</div>' +
          '</div>'
        );
      }
    };

    var _AR_OPTS = ['أ', 'ب', 'ج', 'د'];
    function _paperWrap(opts, inner) {
      if (typeof jmtPaperOpenHtml === 'function' && typeof jmtPaperCloseHtml === 'function') {
        return jmtPaperOpenHtml(opts) + inner + jmtPaperCloseHtml();
      }
      return '<article class="jmt-paper-sheet"><div class="jmt-paper-body">' + inner + '</div></article>';
    }

    function _renderRunner() {
      var s = singleton.getActiveSession();
      if (!s) return;
      var stepCls = function (idx) { return s.stage === idx ? 'on' : (s.stage > idx ? 'done' : ''); };
      var head =
        '<div class="ov-head">' +
          (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('srExit()', 'خروج') : '<button type="button" class="jmt-back-btn x-btn" onclick="srExit()">خروج</button>') +
          '<b>جلسة اليوم · ' + _escH(s.subject) + '</b>' +
          '<span id="sr-elapsed" class="chip" dir="ltr">' + Math.floor(s.elapsedSec / 60) + ':' + ('0' + (s.elapsedSec % 60)).slice(-2) + '</span>' +
        '</div>';
      var steps =
        '<div class="sr-stepper">' +
          '<span class="' + stepCls(1) + '">1. مراجعة الأخطاء</span>' +
          '<span class="' + stepCls(2) + '">2. الدراسة المركّزة</span>' +
          '<span class="' + stepCls(3) + '">3. ورقة التثبيت</span>' +
        '</div>';
      var body = '';
      var stageDocType = s.stage === 1 ? 'المرحلة 1 · مراجعة الأخطاء' : (s.stage === 2 ? 'المرحلة 2 · الدراسة المركّزة' : 'المرحلة 3 · ورقة اختبار قصير');

      if (s.stage === 1) {
        var item = s.reviewItems[s.reviewIdx];
        if (!item) {
          body = '<div class="jmt-paper-callout"><b>لا توجد أخطاء أو بطاقات مستحقة لمادة «' + _escH(s.subject) + '» حالياً</b>' +
            '<p style="margin:6px 0 0">انتقل مباشرة إلى دراسة المفهوم المحدّد لهذه المادة.</p></div>' +
            '<div class="jmt-paper-actions"><button type="button" class="jmt-paper-btn-primary" onclick="srSkipStage()">الانتقال إلى الدراسة المركّزة ←</button></div>';
        } else if (item.itemType === 'mcq' && Array.isArray(item.options) && item.options.length >= 2) {
          body = '<section class="jmt-paper-q">' +
            '<div class="jmt-paper-q-head"><span class="jmt-paper-qnum">س' + (s.reviewIdx + 1) + '/' + s.reviewItems.length + '.</span><b>' + _escH(item.prompt) + '</b></div>' +
            '<div class="jmt-paper-opts" id="sr-rev-opts">' +
              item.options.map(function (o, oi) {
                return '<button type="button" class="jmt-paper-opt" data-oi="' + oi + '" onclick="srGradeRevMcq(' + oi + ',' + Number(item.correctIdx) + ')">' +
                  '<span class="jmt-opt-cir">' + (_AR_OPTS[oi] || (oi + 1)) + '</span>' +
                  '<span class="jmt-opt-txt">' + _escH(o) + '</span>' +
                '</button>';
              }).join('') +
            '</div>' +
            '<div id="sr-rev-feedback" class="jmt-paper-exp" style="display:none"></div>' +
            '<div id="sr-rev-next" style="display:none" class="jmt-paper-actions"></div>' +
          '</section>';
        } else {
          body = '<section class="jmt-paper-q">' +
            '<div class="jmt-paper-q-head"><span class="jmt-paper-qnum">س' + (s.reviewIdx + 1) + '/' + s.reviewItems.length + '.</span><b>' + _escH(item.prompt) + '</b></div>' +
            '<textarea id="sr-rev-inp" class="jmt-paper-textarea jmt-lined" rows="3" placeholder="اكتب إجابتك للتحقق منها علمياً…"></textarea>' +
            '<div class="jmt-paper-actions" id="sr-rev-check-wrap">' +
              '<button type="button" class="jmt-paper-btn-primary" onclick="srCheckShortReview()">تصحيح الإجابة</button>' +
            '</div>' +
            '<div id="sr-rev-feedback" class="jmt-paper-exp" style="display:none"></div>' +
            '<div id="sr-rev-next" style="display:none" class="jmt-paper-actions"></div>' +
          '</section>';
        }
      } else if (s.stage === 2) {
        var missingPdf = s.studyAction && s.studyAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW';
        var studyTitle = s.studyTitle || ('متابعة مقرر ' + s.subject);
        var encSubj = (typeof ea === 'function') ? ea(s.subject) : encodeURIComponent(s.subject);
        var encTtl = (typeof ea === 'function') ? ea(studyTitle) : encodeURIComponent(studyTitle);
        body =
          '<div class="jmt-paper-callout accent">' +
            '<small class="jmt-paper-tag">المفهوم المستهدف · ' + _escH(s.subject) + '</small>' +
            '<h3 style="margin:4px 0 6px;font-size:16.5px">' + _escH(studyTitle) + '</h3>' +
            '<p style="margin:0;font-size:14px">اقرأ الجزء المحدّد من المقرر بتركيز، ثم اشرح هذا المفهوم بأسلوبك أو انتقل إلى ورقة التثبيت.</p>' +
          '</div>' +
          '<div class="jmt-paper-actions" style="flex-direction:column">' +
            '<button type="button" class="jmt-paper-btn-sec" onclick="srOpenContent()">' + (missingPdf ? 'اختر ملف PDF محلياً للمادة' : 'افتح الصفحة في القارئ') + '</button>' +
            '<button type="button" class="jmt-paper-btn-sec" onclick="if(typeof openTeachBackModal===\'function\')openTeachBackModal(decodeURIComponent(\'' + encSubj + '\'),null,\'\',decodeURIComponent(\'' + encTtl + '\'))">اشرح هذا المفهوم بأسلوبك</button>' +
            '<button type="button" class="jmt-paper-btn-primary" onclick="srFinishStudy()">أنهيت الدراسة ← ورقة التثبيت</button>' +
          '</div>';
      } else {
        var q = s.quizItems[s.quizIdx];
        if (!q) {
          body = '<div class="jmt-paper-callout"><b>لا توجد أسئلة اختيار من متعدد محلية لمادة «' + _escH(s.subject) + '» بعد</b>' +
            '<p style="margin:6px 0 0">اتصل بالإنترنت لتوليد اختبار جامعي من المقرر أو افتح كتاب المادة أولاً. تم حظر خلط أسئلة من مواد أخرى.</p></div>' +
            '<div class="jmt-paper-actions">' +
              '<button type="button" class="jmt-paper-btn-primary" onclick="srFinishEmptyQuiz()">عرض تقرير الجلسة</button>' +
              '<button type="button" class="jmt-paper-btn-sec" onclick="srExit();if(typeof go===\'function\')go(\'lib\')">فتح كتب المادة</button>' +
            '</div>';
        } else {
          body = '<section class="jmt-paper-q">' +
            '<div class="jmt-paper-q-head"><span class="jmt-paper-qnum">س' + (s.quizIdx + 1) + '/' + s.quizItems.length + '.</span><b>' + _escH(q.prompt) + '</b></div>' +
            '<div class="jmt-paper-opts" id="sr-quiz-opts">' +
              q.options.map(function (o, i) {
                return '<button type="button" class="jmt-paper-opt" data-oi="' + i + '" onclick="srGradeQuizMcq(' + i + ',' + Number(q.correctIdx) + ')">' +
                  '<span class="jmt-opt-cir">' + (_AR_OPTS[i] || (i + 1)) + '</span>' +
                  '<span class="jmt-opt-txt">' + _escH(o) + '</span>' +
                '</button>';
              }).join('') +
            '</div>' +
            '<div id="sr-quiz-feedback" class="jmt-paper-exp" style="display:none"></div>' +
            '<div id="sr-quiz-next" style="display:none" class="jmt-paper-actions"></div>' +
          '</section>';
        }
      }

      if (typeof openOv === 'function') {
        openOv(head + '<div class="ov-body">' + steps + _paperWrap({ subject: s.subject, docType: stageDocType, rightMeta: (typeof iso === 'function' ? iso() : '') }, body) + '</div>');
      }
      if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
        try { MathRender.renderIn(document.getElementById('ov')); } catch (e) {}
      }
    }

    function _tokenMatch(expected, given) {
      var norm = function (t) {
        return String(t || '').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
          .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
          .replace(/[^\u0600-\u06FFA-Za-z0-9\s]/g, ' ').trim();
      };
      var e = norm(expected), g = norm(given);
      if (!e || !g) return false;
      if (g.indexOf(e) >= 0 || e.indexOf(g) >= 0 && g.length >= Math.min(4, e.length)) return true;
      var ew = e.split(/\s+/).filter(function (w) { return w.length >= 2; });
      if (!ew.length) return false;
      var gw = {};
      g.split(/\s+/).forEach(function (w) { gw[w] = 1; });
      var hit = ew.filter(function (w) { return !!gw[w]; }).length;
      return (hit / ew.length) >= 0.45;
    }

    window.srGradeRevMcq = function (chosen, correct) {
      var s = singleton.getActiveSession();
      var item = s && s.reviewItems[s.reviewIdx];
      var ok = Number(chosen) === Number(correct);
      var opts = document.querySelectorAll('#sr-rev-opts .jmt-paper-opt');
      for (var i = 0; i < opts.length; i++) {
        var oi = Number(opts[i].getAttribute('data-oi'));
        opts[i].disabled = true;
        if (oi === Number(correct)) opts[i].classList.add('is-correct');
        else if (oi === Number(chosen) && !ok) opts[i].classList.add('is-wrong');
      }
      var fb = document.getElementById('sr-rev-feedback');
      if (fb) {
        fb.style.display = 'block';
        fb.className = 'jmt-paper-exp ' + (ok ? 'ok' : 'bad');
        fb.innerHTML = '<b>' + (ok ? 'إجابة صحيحة.' : 'إجابة غير دقيقة.') + '</b> ' + _escH((item && (item.explain || item.answer)) || '');
      }
      var nxt = document.getElementById('sr-rev-next');
      if (nxt) {
        nxt.style.display = 'flex';
        nxt.innerHTML = '<button type="button" class="jmt-paper-btn-primary" onclick="srAnswerReview(' + (ok ? 'true' : 'false') + ')">متابعة ←</button>';
      }
    };

    window.srCheckShortReview = function () {
      var s = singleton.getActiveSession();
      var item = s && s.reviewItems[s.reviewIdx];
      var inp = document.getElementById('sr-rev-inp');
      var given = inp ? String(inp.value || '').trim() : '';
      if (!given) { if (typeof toast === 'function') toast('اكتب إجابتك أولاً'); return; }
      var ok = item ? _tokenMatch(item.answer || '', given) : false;
      var wrap = document.getElementById('sr-rev-check-wrap');
      if (wrap) wrap.style.display = 'none';
      if (inp) inp.disabled = true;
      var fb = document.getElementById('sr-rev-feedback');
      if (fb) {
        fb.style.display = 'block';
        fb.className = 'jmt-paper-exp ' + (ok ? 'ok' : 'bad');
        fb.innerHTML = '<b>' + (ok ? 'إجابة سليمة.' : 'الإجابة المرجعية:') + '</b> ' + _escH((item && item.answer) || '');
      }
      var nxt = document.getElementById('sr-rev-next');
      if (nxt) {
        nxt.style.display = 'flex';
        nxt.innerHTML = '<button type="button" class="jmt-paper-btn-primary" onclick="srAnswerReview(' + (ok ? 'true' : 'false') + ')">متابعة ←</button>';
      }
    };

    window.srGradeQuizMcq = function (chosen, correct) {
      var s = singleton.getActiveSession();
      var q = s && s.quizItems[s.quizIdx];
      var ok = Number(chosen) === Number(correct);
      var opts = document.querySelectorAll('#sr-quiz-opts .jmt-paper-opt');
      for (var i = 0; i < opts.length; i++) {
        var oi = Number(opts[i].getAttribute('data-oi'));
        opts[i].disabled = true;
        if (oi === Number(correct)) opts[i].classList.add('is-correct');
        else if (oi === Number(chosen) && !ok) opts[i].classList.add('is-wrong');
      }
      var fb = document.getElementById('sr-quiz-feedback');
      if (fb) {
        fb.style.display = 'block';
        fb.className = 'jmt-paper-exp ' + (ok ? 'ok' : 'bad');
        fb.innerHTML = '<b>' + (ok ? 'صحيح.' : 'تحقّق من التعليل:') + '</b> ' + _escH((q && q.explain) || '');
      }
      var nxt = document.getElementById('sr-quiz-next');
      if (nxt) {
        nxt.style.display = 'flex';
        nxt.innerHTML = '<button type="button" class="jmt-paper-btn-primary" onclick="srAnswerQuiz(' + Number(chosen) + ')">' +
          ((s && s.quizIdx + 1 >= s.quizItems.length) ? 'عرض النتيجة النهائية' : 'السؤال التالي ←') + '</button>';
      }
    };

    window.srFinishEmptyQuiz = function () {
      var doneRep = singleton.completeSession(getData());
      if (typeof persistData === 'function') persistData();
      window.openReadinessShowcase(doneRep && doneRep.subject, doneRep);
    };

    window.openStudyRunner = function (mission) {
      var d = (typeof getData === 'function') ? getData() : {};
      var active = (typeof jmtGetActiveSubject === 'function') ? jmtGetActiveSubject(d) : '';
      if (!active && !(mission && mission.subject)) {
        if (typeof jmtOpenSubjectPicker === 'function') {
          jmtOpenSubjectPicker('جلسة اليوم', function (picked) {
            var m2 = (typeof AutopilotOS !== 'undefined') ? AutopilotOS.buildTodayMission(d, { subject: picked }) : { subject: picked };
            window.openStudyRunner(m2);
          });
          return;
        }
      }
      var m = mission || window._lastApMission || (typeof AutopilotOS !== 'undefined' ? AutopilotOS.buildTodayMission(d, { subject: active }) : { subject: active });
      singleton.startSession(d, m, {
        subject: active || (m && m.subject) || '',
        onTick: function (sec) {
          var el = document.getElementById('sr-elapsed');
          if (el) el.textContent = Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2);
        }
      });
      _renderRunner();
    };
    window.srAnswerReview = function (ok) { singleton.answerReviewItem(getData(), ok); if (typeof persistData === 'function') persistData(); _renderRunner(); };
    window.srSkipStage = function () { var r = singleton.skipStage(getData()); if (typeof persistData === 'function') persistData(); if (r && r.done) window.openReadinessShowcase(r.subject, r); else _renderRunner(); };
    window.srFinishStudy = function () { singleton.advanceFromStudy(getData()); if (typeof persistData === 'function') persistData(); _renderRunner(); };
    window.srAnswerQuiz = function (idx) { var r = singleton.answerQuizItem(getData(), idx); if (typeof persistData === 'function') persistData(); if (r && r.done) window.openReadinessShowcase(r.subject, r); else _renderRunner(); };
    window.srOpenContent = function () {
      var s = singleton.getActiveSession();
      var act = s && s.studyAction;
      singleton.cleanup();
      if (act && typeof apRunAction === 'function') apRunAction(act);
    };
    window.srExit = function () { singleton.cleanup(); if (typeof forceCloseOv === 'function') forceCloseOv(); if (typeof render === 'function') render(); };
  }

  return singleton;
});
