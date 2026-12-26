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

    function _buildReviewItems(state, subj, now) {
      var out = [];
      (Array.isArray(state.errorLog) ? state.errorLog : []).filter(function (e) {
        return e && !e.resolved && (!subj || e.subject === subj);
      }).slice(0, 3).forEach(function (er) {
        out.push({
          kind: 'error',
          id: er.id || ('er_' + out.length),
          subject: er.subject || subj || 'عام',
          prompt: er.q || 'راجع هذا السؤال.',
          answer: er.correctText || er.e || '',
          options: Array.isArray(er.o) ? er.o : null,
          correctIdx: er.a != null ? Number(er.a) : null
        });
      });
      (Array.isArray(state.cards) ? state.cards : []).filter(function (c) {
        if (!c) return false;
        if (subj && c.subject && c.subject !== subj) return false;
        var due = typeof c.due === 'number' ? c.due : Date.parse(c.due || '');
        return !Number.isFinite(due) || due <= now;
      }).slice(0, 3).forEach(function (c) {
        out.push({
          kind: 'card',
          id: c.id || ('cd_' + out.length),
          subject: c.subject || subj || 'عام',
          prompt: c.q || c.front || 'بطاقة للمراجعة',
          answer: c.a || c.back || '',
          options: null,
          correctIdx: null
        });
      });
      return out;
    }

    function _buildLockInQuestions(state, subj) {
      var out = [];
      (Array.isArray(state.myQuestions) ? state.myQuestions : []).filter(function (q) {
        return q && (!subj || q.subject === subj) && Array.isArray(q.o) && q.o.length >= 2;
      }).slice(0, 5).forEach(function (q, i) {
        out.push({
          id: q.id || ('lq_' + i),
          subject: q.subject || subj || 'عام',
          conceptId: q.conceptId || (subj + ':' + (q.id || ('lq_' + i))),
          prompt: q.q || '',
          options: q.o.slice(0, 4),
          correctIdx: Number(q.a) || 0,
          explain: q.e || ''
        });
      });
      if (out.length < 3) {
        (Array.isArray(state.errorLog) ? state.errorLog : []).filter(function (e) {
          return e && (!subj || e.subject === subj);
        }).slice(0, 3 - out.length).forEach(function (er, i) {
          var ans = er.correctText || er.e || 'الإجابة المرجعية';
          out.push({
            id: 'erq_' + (er.id || i),
            subject: er.subject || subj || 'عام',
            conceptId: er.conceptId || (subj + ':err_' + i),
            prompt: er.q || 'سؤال تثبيت سريع',
            options: Array.isArray(er.o) && er.o.length >= 2 ? er.o.slice(0, 4) : [ans, 'ليست الإجابة الصحيحة'],
            correctIdx: (Array.isArray(er.o) && er.a != null) ? Number(er.a) : 0,
            explain: er.e || ''
          });
        });
      }
      if (!out.length) {
        (Array.isArray(state.cards) ? state.cards : []).filter(function (c) {
          return c && (!subj || c.subject === subj);
        }).slice(0, 3).forEach(function (c, i) {
          out.push({
            id: 'cq_' + (c.id || i),
            subject: c.subject || subj || 'عام',
            conceptId: subj + ':card_' + i,
            prompt: c.q || c.front || 'سؤال مراجعة',
            options: [c.a || c.back || 'صحيح', 'إجابة غير دقيقة'],
            correctIdx: 0,
            explain: c.a || c.back || ''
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
        beforeScore: (beforePred && beforePred.calibrated) ? beforePred.score : 0,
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
      var afterScore = (afterPred && afterPred.calibrated) ? afterPred.score : 0;
      var delta = Math.round(((afterScore - _active.beforeScore) || 0) * 10) / 10;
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
      var deltaHtml = (completionReport && completionReport.readinessDelta > 0)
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
          '<div class="ov-head"><button type="button" class="x-btn" onclick="forceCloseOv()">← رجوع</button><b>' + titleTxt + '</b></div>' +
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

    function _renderRunner() {
      var s = singleton.getActiveSession();
      if (!s) return;
      var stepCls = function (idx) { return s.stage === idx ? 'on' : (s.stage > idx ? 'done' : ''); };
      var head =
        '<div class="ov-head">' +
          '<button type="button" class="x-btn" onclick="srExit()">← خروج</button>' +
          '<b>جلسة اليوم · ' + _escH(s.subject) + '</b>' +
          '<span id="sr-elapsed" class="chip" dir="ltr">' + Math.floor(s.elapsedSec / 60) + ':' + ('0' + (s.elapsedSec % 60)).slice(-2) + '</span>' +
        '</div>';
      var steps =
        '<div class="sr-stepper">' +
          '<span class="' + stepCls(1) + '">1. مراجعة</span>' +
          '<span class="' + stepCls(2) + '">2. دراسة</span>' +
          '<span class="' + stepCls(3) + '">3. تثبيت</span>' +
        '</div>';
      var body = '';

      if (s.stage === 1) {
        var item = s.reviewItems[s.reviewIdx];
        if (!item) {
          body = '<div class="sr-stage-card"><h3>لا توجد أخطاء أو بطاقات مستحقة حالياً</h3><p class="m">يمكنك الانتقال مباشرة إلى دراسة الدرس الجديد.</p>' +
            '<button type="button" class="hud-cta-emerald" onclick="srSkipStage()">الانتقال إلى الدرس ←</button></div>';
        } else {
          body = '<div class="sr-stage-card">' +
            '<span class="chip warn">' + (item.kind === 'error' ? 'مراجعة خطأ سابق' : 'بطاقة مراجعة') + ' · ' + (s.reviewIdx + 1) + '/' + s.reviewItems.length + '</span>' +
            '<h3 style="margin-top:10px">' + _escH(item.prompt) + '</h3>' +
            '<div id="sr-rev-ans" style="display:none;margin-top:10px" class="box"><small>' + _escH(item.answer || 'تحقق من إجابتك ثم قيّم استرجاعك.') + '</small></div>' +
            '<button id="sr-rev-show" type="button" class="btn g" style="width:100%;justify-content:center;margin-top:12px" onclick="document.getElementById(\'sr-rev-ans\').style.display=\'\';this.style.display=\'none\';document.getElementById(\'sr-rev-btns\').style.display=\'grid\'">إظهار الإجابة</button>' +
            '<div id="sr-rev-btns" style="display:none;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px">' +
              '<button type="button" class="hud-cta-emerald" onclick="srAnswerReview(true)">تذكّرتها</button>' +
              '<button type="button" class="btn d" style="justify-content:center;border-radius:16px" onclick="srAnswerReview(false)">تحتاج مراجعة</button>' +
            '</div>' +
            '<button type="button" class="btn g sm" style="width:100%;justify-content:center;margin-top:10px" onclick="srSkipStage()">تخطّي المراجعة</button>' +
          '</div>';
        }
      } else if (s.stage === 2) {
        var missingPdf = s.studyAction && s.studyAction.actionType === 'LINK_LOCAL_PDF_OR_REVIEW';
        body = '<div class="sr-stage-card">' +
          '<span class="chip">المرحلة 2 · دراسة جديدة</span>' +
          '<h3 style="margin-top:10px">' + _escH(s.studyTitle) + '</h3>' +
          '<p class="m">اقرأ الجزء المحدّد بتركيز، ثم اشرح الفكرة بأسلوبك أو انتقل للتثبيت.</p>' +
          '<div style="display:flex;flex-direction:column;gap:9px;margin-top:14px">' +
            '<button type="button" class="btn" onclick="srOpenContent()">' + (missingPdf ? 'اختر ملف PDF محلياً' : 'افتح الصفحة في القارئ') + '</button>' +
            '<button type="button" class="btn g" onclick="if(typeof openTeachBackModal===\'function\')openTeachBackModal(decodeURIComponent(\'' + (typeof ea === 'function' ? ea(s.subject) : _escH(s.subject)) + '\'))">اشرحها بأسلوبك</button>' +
            '<button type="button" class="hud-cta-emerald" onclick="srFinishStudy()">أنهيت هذه الخطوة ← التثبيت</button>' +
          '</div>' +
        '</div>';
      } else {
        var q = s.quizItems[s.quizIdx];
        if (!q) {
          var doneRep = singleton.completeSession(getData());
          if (typeof persistData === 'function') persistData();
          return window.openReadinessShowcase(s.subject, doneRep);
        }
        body = '<div class="sr-stage-card">' +
          '<span class="chip ok">تثبيت سريع · ' + (s.quizIdx + 1) + '/' + s.quizItems.length + '</span>' +
          '<h3 style="margin-top:10px">' + _escH(q.prompt) + '</h3>' +
          '<div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">' +
            q.options.map(function (o, i) {
              return '<button type="button" class="ap-stage" onclick="srAnswerQuiz(' + i + ')">' +
                '<span class="ap-st-num">' + (i + 1) + '</span>' +
                '<span class="ap-st-body"><b>' + _escH(o) + '</b></span>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>';
      }

      if (typeof openOv === 'function') openOv(head + '<div class="ov-body">' + steps + body + '</div>');
      if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
        try { MathRender.renderIn(document.getElementById('ov')); } catch (e) {}
      }
    }

    window.openStudyRunner = function (mission) {
      var d = (typeof getData === 'function') ? getData() : {};
      var m = mission || window._lastApMission || (typeof AutopilotOS !== 'undefined' ? AutopilotOS.buildTodayMission(d) : null);
      singleton.startSession(d, m, {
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
