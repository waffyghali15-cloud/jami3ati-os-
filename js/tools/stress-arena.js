/* ============================================================================
   جامعتي OS — محاكاة الامتحان المؤقّت (V10 Batch 4)
   - UMD + DI (`globalThis.JMT.TimedExamSimulator` + Node `module.exports`)
   - عدّاد صارم لكل سؤال (20 / 25 / 30 ث) + تصعيد الصعوبة بعد إجابتين صحيحتين
   - تمرير isUnseenVariant: true إلى CognitiveEngine لرفع سقف الاستنتاج فوق 0.85
   - حفظ واستئناف عبر OSKernel.SessionJournal وتنظيف كامل للمؤقتات عند المغادرة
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
  root.JMT.TimedExamSimulator = api;
  root.TimedExamSimulator = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (defaultDeps) {
  'use strict';

  var DEFAULT_SEC_PER_Q = 25;
  var ALLOWED_SEC = [20, 25, 30];
  var DIFF_LEVELS = ['easy', 'medium', 'hard'];

  function createTimedExamSimulator(deps) {
    deps = deps || {};
    var K = deps.OSKernel || null;
    var CE = deps.CognitiveEngine || null;
    var AP = deps.AutopilotOS || null;
    var nowFn = (typeof deps.nowMsFn === 'function') ? deps.nowMsFn : Date.now;
    var setInt = (typeof deps.setIntervalFn === 'function') ? deps.setIntervalFn : function (fn, ms) { return setInterval(fn, ms); };
    var clrInt = (typeof deps.clearIntervalFn === 'function') ? deps.clearIntervalFn : function (id) { return clearInterval(id); };
    var regUnmount = (typeof deps.registerUnmountHook === 'function') ? deps.registerUnmountHook : null;

    var _timer = null;
    var _unmountFn = null;
    var _activeSession = null;

    function _stopTimer() {
      if (_timer != null) {
        try { clrInt(_timer); } catch (e) {}
        _timer = null;
      }
    }

    function _saveJournal(sess) {
      if (!K || !K.SessionJournal || typeof K.SessionJournal.update !== 'function' || !sess) return;
      try {
        K.SessionJournal.update({
          route: 'timed_exam',
          subject: sess.subject || '',
          idx: sess.idx,
          timeLeftSec: sess.timeLeftSec,
          consecutiveCorrect: sess.consecutiveCorrect,
          difficulty: sess.difficulty,
          answers: sess.answers.slice()
        });
        if (typeof K.SessionJournal.flush === 'function') K.SessionJournal.flush();
      } catch (e) {}
    }

    function _loadJournal() {
      if (!K || !K.SessionJournal || typeof K.SessionJournal.restore !== 'function') return null;
      try {
        var j = K.SessionJournal.restore();
        return (j && j.route === 'timed_exam') ? j : null;
      } catch (e) { return null; }
    }

    function cleanup() {
      _stopTimer();
      if (typeof _unmountFn === 'function') {
        try { _unmountFn(); } catch (e) {}
        _unmountFn = null;
      }
    }

    function startSession(state, opts) {
      opts = opts || {};
      cleanup();

      var sec = ALLOWED_SEC.indexOf(Number(opts.secondsPerQuestion)) > -1 ? Number(opts.secondsPerQuestion) : DEFAULT_SEC_PER_Q;
      var subj = String(opts.subject || 'عام');
      var qs = Array.isArray(opts.questions) ? opts.questions.slice() : [];
      var scaffold = (AP && typeof AP.getScaffoldingPolicy === 'function')
        ? AP.getScaffoldingPolicy(opts.daysToExam)
        : { level: 'full', allowHintBeforeAttempt: true };

      var resume = opts.resume !== false ? _loadJournal() : null;
      var startIdx = (resume && resume.subject === subj && Number.isFinite(resume.idx) && resume.idx < qs.length) ? resume.idx : 0;

      _activeSession = {
        subject: subj,
        questions: qs,
        idx: startIdx,
        secondsPerQuestion: sec,
        timeLeftSec: (resume && resume.subject === subj && Number(resume.timeLeftSec) > 0) ? Number(resume.timeLeftSec) : sec,
        answers: (resume && resume.subject === subj && Array.isArray(resume.answers)) ? resume.answers.slice() : [],
        consecutiveCorrect: (resume && resume.subject === subj) ? (Number(resume.consecutiveCorrect) || 0) : 0,
        difficulty: (resume && resume.subject === subj && resume.difficulty) ? resume.difficulty : 'medium',
        allowHintBeforeAttempt: !!scaffold.allowHintBeforeAttempt,
        teachingMode: opts.teachingMode || 'ar',
        qStartedAt: nowFn(),
        totalResponseMs: 0,
        weakConcepts: [],
        done: qs.length === 0
      };

      if (regUnmount) {
        var unreg = regUnmount(cleanup);
        if (typeof unreg === 'function') _unmountFn = unreg;
      }

      if (!_activeSession.done && opts.autoStartTimer !== false) {
        _timer = setInt(function () {
          if (!_activeSession || _activeSession.done) { _stopTimer(); return; }
          _activeSession.timeLeftSec = Math.max(0, _activeSession.timeLeftSec - 1);
          _saveJournal(_activeSession);
          if (typeof opts.onTick === 'function') opts.onTick(_activeSession.timeLeftSec);
          if (_activeSession.timeLeftSec <= 0) {
            submitAnswer(state, -1, { timedOut: true, nowMs: nowFn() });
            if (typeof opts.onTimeout === 'function') opts.onTimeout(_activeSession);
          }
        }, 1000);
      }

      _saveJournal(_activeSession);
      return _activeSession;
    }

    function submitAnswer(state, chosenIndex, opts) {
      opts = opts || {};
      if (!_activeSession || _activeSession.done) return null;
      var s = _activeSession;
      var q = s.questions[s.idx];
      if (!q) { s.done = true; _stopTimer(); return finishSession(); }

      var now = (typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs)) ? opts.nowMs : nowFn();
      var responseMs = Math.max(200, opts.responseMs != null ? Number(opts.responseMs) : (now - s.qStartedAt));
      var correctIdx = Number(q.a != null ? q.a : q.answerIndex);
      var isCorrect = (!opts.timedOut && Number(chosenIndex) === correctIdx);
      var isUnseen = (opts.isUnseenVariant != null) ? !!opts.isUnseenVariant : !!q.isUnseenVariant;
      var cid = q.conceptId || (s.subject + ':' + (q.id || ('q' + s.idx)));

      if (isCorrect) {
        s.consecutiveCorrect += 1;
        if (s.consecutiveCorrect >= 2) {
          var di = DIFF_LEVELS.indexOf(s.difficulty);
          if (di < DIFF_LEVELS.length - 1) s.difficulty = DIFF_LEVELS[di + 1];
        }
      } else {
        s.consecutiveCorrect = 0;
        var diDown = DIFF_LEVELS.indexOf(s.difficulty);
        if (diDown > 0) s.difficulty = DIFF_LEVELS[diDown - 1];
        if (s.weakConcepts.indexOf(cid) === -1) s.weakConcepts.push(cid);
      }

      s.totalResponseMs += responseMs;
      s.answers.push({
        idx: s.idx,
        conceptId: cid,
        title: q.t || q.q || cid,
        chosenIndex: Number(chosenIndex),
        correctIndex: correctIdx,
        correct: isCorrect,
        timedOut: !!opts.timedOut,
        responseMs: responseMs,
        difficulty: s.difficulty,
        isUnseenVariant: isUnseen
      });

      if (CE && typeof CE.recordQuizOutcome === 'function') {
        try {
          CE.recordQuizOutcome(state, {
            subject: s.subject,
            conceptId: cid,
            correct: isCorrect,
            responseMs: responseMs,
            wordCount: Math.max(3, String(q.q || q.prompt || '').split(/\s+/).length),
            timed: true,
            isUnseenVariant: isUnseen,
            nowMs: now
          });
        } catch (e) {}
      }

      s.idx += 1;
      if (s.idx >= s.questions.length) {
        s.done = true;
        _stopTimer();
        _saveJournal(s);
        return finishSession();
      }
      s.timeLeftSec = s.secondsPerQuestion;
      s.qStartedAt = now;
      _saveJournal(s);
      return { done: false, correct: isCorrect, difficulty: s.difficulty, nextIndex: s.idx, session: s };
    }

    function finishSession() {
      _stopTimer();
      var s = _activeSession;
      if (!s) return null;
      var total = s.answers.length || 1;
      var correctCount = s.answers.filter(function (a) { return a.correct; }).length;
      var pct = Math.round((correctCount / total) * 100);
      var avgMs = Math.round(s.totalResponseMs / total);
      var weakList = s.answers.filter(function (a) { return !a.correct; }).map(function (a) {
        return { conceptId: a.conceptId, title: a.title, timedOut: a.timedOut };
      });
      return {
        done: true,
        subject: s.subject,
        total: s.answers.length,
        correctCount: correctCount,
        pct: pct,
        avgResponseSec: Math.round(avgMs / 100) / 10,
        finalDifficulty: s.difficulty,
        weakConcepts: s.weakConcepts.slice(),
        needsExtraPractice: weakList
      };
    }

    function getActiveSession() { return _activeSession; }
    function hasActiveTimer() { return _timer != null; }

    return {
      DEFAULT_SEC_PER_Q: DEFAULT_SEC_PER_Q,
      ALLOWED_SEC: ALLOWED_SEC,
      startSession: startSession,
      submitAnswer: submitAnswer,
      finishSession: finishSession,
      cleanup: cleanup,
      getActiveSession: getActiveSession,
      hasActiveTimer: hasActiveTimer
    };
  }

  var singleton = createTimedExamSimulator(defaultDeps || {});
  singleton.createTimedExamSimulator = createTimedExamSimulator;

  /* ---------- واجهة محاكاة الامتحان المؤقّت في المتصفح ---------- */
  if (typeof window !== 'undefined') {
    var _AR_OPTS = ['أ', 'ب', 'ج', 'د'];
    var _esc = function (s) {
      var K = defaultDeps && defaultDeps.OSKernel;
      if (K && typeof K.escapeHtmlPreserveKatex === 'function') return K.escapeHtmlPreserveKatex(s);
      return (typeof esc === 'function') ? esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    };
    function _sameSubj(a, b) {
      var K = defaultDeps && defaultDeps.OSKernel;
      if (K && K.isSameSubject) return K.isSameSubject(a, b);
      if (typeof jmtNormSubj === 'function') {
        var na = jmtNormSubj(a), nb = jmtNormSubj(b);
        return !!(na && nb && na === nb);
      }
      return !!String(a || '').trim() && String(a || '').trim() === String(b || '').trim();
    }
    function _isCorrupt(t) {
      var K = defaultDeps && defaultDeps.OSKernel;
      return (K && K.isCorruptedOcrText) ? K.isCorruptedOcrText(t) : false;
    }
    function _paperWrap(opts, inner) {
      if (typeof jmtPaperOpenHtml === 'function' && typeof jmtPaperCloseHtml === 'function') {
        return jmtPaperOpenHtml(opts) + inner + jmtPaperCloseHtml();
      }
      return '<article class="jmt-paper-sheet"><div class="jmt-paper-body">' + inner + '</div></article>';
    }

    window.openTimedExamSimulator = function (subject, onlyConceptIds) {
      var subj = String(subject || '').trim();
      if ((!subj || subj === 'عام' || subj === 'كل المواد') && typeof jmtGetActiveSubject === 'function') subj = jmtGetActiveSubject();
      if ((!subj || subj === 'عام' || subj === 'كل المواد') && typeof jmtSubjOpen !== 'undefined' && jmtSubjOpen) subj = jmtSubjOpen;
      if (!subj || subj === 'عام' || subj === 'كل المواد') {
        if (typeof jmtOpenSubjectPicker === 'function') {
          jmtOpenSubjectPicker('محاكاة الامتحان المؤقّت', function (picked) { window.openTimedExamSimulator(picked, onlyConceptIds); });
        }
        return;
      }

      var d = (typeof getData === 'function') ? getData() : { myQuestions: [], exams: [] };
      var pool = (d.myQuestions || []).filter(function (q) {
        if (!q || !_sameSubj(q.subject, subj)) return false;
        if (_isCorrupt(q.q || q.prompt || '')) return false;
        if (!Array.isArray(q.o || q.options) || (q.o || q.options).length < 2) return false;
        if (Array.isArray(onlyConceptIds) && onlyConceptIds.length) {
          var cid = q.conceptId || (subj + ':' + q.id);
          return onlyConceptIds.indexOf(cid) > -1;
        }
        return true;
      });
      if (!pool.length) {
        if (typeof openOv === 'function') {
          openOv(
            '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn x-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>محاكاة الامتحان المؤقّت · ' + _esc(subj) + '</b></div>' +
            '<div class="ov-body">' +
              _paperWrap({ subject: subj, docType: 'ورقة محاكاة الامتحان المؤقّت', rightMeta: 'غير جاهز محلياً' },
                '<div class="jmt-paper-callout">' +
                  '<b>لا توجد أسئلة اختيار من متعدد جاهزة لمادة «' + _esc(subj) + '» في الوضع المحلي بعد</b>' +
                  '<p style="margin:6px 0 0">اتصل بالإنترنت لتوليد اختبار جامعي من المقرر أو افتح كتاب المادة أولاً. تم حظر خلط أسئلة من مواد أخرى.</p>' +
                '</div>' +
                '<div class="jmt-paper-actions">' +
                  '<button type="button" class="jmt-paper-btn-primary" onclick="forceCloseOv();if(typeof openTool===\'function\')openTool(\'tests\')">فتح الاختبارات</button>' +
                  '<button type="button" class="jmt-paper-btn-sec" onclick="forceCloseOv();if(typeof go===\'function\')go(\'lib\')">فتح كتب المادة</button>' +
                '</div>'
              ) +
            '</div>'
          );
        }
        return;
      }

      var daysToExam = null;
      (d.exams || []).forEach(function (ex) {
        if (ex && _sameSubj(ex.subject, subj) && ex.date) {
          var diff = (Date.parse(ex.date + 'T09:00:00') - Date.now()) / 86400000;
          if (diff >= 0 && (daysToExam === null || diff < daysToExam)) daysToExam = diff;
        }
      });

      var qs = pool.slice(0, 10).map(function (q) {
        return Object.assign({}, q, { isUnseenVariant: true });
      });

      singleton.startSession(d, {
        subject: subj,
        questions: qs,
        secondsPerQuestion: 25,
        daysToExam: daysToExam,
        onTick: function (sec) {
          var el = document.getElementById('sa-time');
          if (el) el.textContent = sec + ' ث';
          var el2 = document.getElementById('sa-paper-time');
          if (el2) el2.textContent = sec + ' ث';
        },
        onTimeout: function () { _renderArena(); }
      });
      _renderArena();
    };

    window.saPickOpt = function (idx) {
      var res = singleton.submitAnswer(getData(), idx, {});
      if (typeof persistData === 'function') persistData();
      if (res && res.done) _renderArenaResult(res);
      else _renderArena();
    };

    window.saExit = function () {
      singleton.cleanup();
      if (typeof forceCloseOv === 'function') forceCloseOv();
    };

    function _renderArena() {
      var s = singleton.getActiveSession();
      if (!s) return;
      if (s.done) return _renderArenaResult(singleton.finishSession());
      var q = s.questions[s.idx];
      var opts = Array.isArray(q.o) ? q.o : (Array.isArray(q.options) ? q.options : []);
      var diffLbl = s.difficulty === 'hard' ? 'صعوبة متقدّمة' : (s.difficulty === 'easy' ? 'صعوبة تمهيدية' : 'صعوبة متوسطة');
      var html =
        '<div class="ov-head">' +
          (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('saExit()', 'خروج') : '<button type="button" class="jmt-back-btn x-btn" onclick="saExit()">خروج</button>') +
          '<b>محاكاة الامتحان · ' + _esc(s.subject) + '</b>' +
          '<span id="sa-time" class="chip warn">' + s.timeLeftSec + ' ث</span>' +
        '</div>' +
        '<div class="ov-body">' +
          _paperWrap({ subject: s.subject, docType: 'ورقة محاكاة الامتحان المؤقّت · ' + diffLbl, rightMeta: '<span id="sa-paper-time">' + s.timeLeftSec + ' ث</span>' },
            '<div class="jmt-paper-q">' +
              '<div class="jmt-paper-q-head"><span class="jmt-paper-qnum">س' + (s.idx + 1) + '/' + s.questions.length + '.</span><b>' + _esc(q.q || q.prompt || '') + '</b></div>' +
              (!s.allowHintBeforeAttempt ? '<div class="jmt-paper-callout" style="margin:8px 0">تم إخفاء التلميحات قبل المحاولة الأولى لقرب موعد الامتحان.</div>' : '') +
              '<div class="jmt-paper-opts">' +
                opts.map(function (o, i) {
                  return '<button type="button" class="jmt-paper-opt" onclick="saPickOpt(' + i + ')">' +
                    '<span class="jmt-opt-cir">' + (_AR_OPTS[i] || (i + 1)) + '</span>' +
                    '<span class="jmt-opt-txt">' + _esc(o) + '</span>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>'
          ) +
        '</div>';
      if (typeof openOv === 'function') openOv(html);
      if (typeof MathRender !== 'undefined' && MathRender.renderIn) {
        try { MathRender.renderIn(document.getElementById('ov')); } catch (e) {}
      }
    }

    function _renderArenaResult(rep) {
      if (!rep) return;
      var weakIdsJson = JSON.stringify(rep.weakConcepts || []).replace(/"/g, '&quot;');
      var weakHtml = rep.needsExtraPractice && rep.needsExtraPractice.length
        ? '<section class="jmt-paper-sec"><h3>المفاهيم التي تحتاج تدريباً إضافياً تحت الوقت</h3>' +
            rep.needsExtraPractice.map(function (w) {
              return '<div class="jmt-paper-item"><b>' + _esc(w.title) + '</b><small>' + (w.timedOut ? 'انتهى الوقت قبل الإجابة' : 'خطأ تحت ضغط الوقت') + '</small></div>';
            }).join('') +
            '<div class="jmt-paper-actions"><button type="button" class="jmt-paper-btn-primary" onclick="openTimedExamSimulator(decodeURIComponent(\'' + (typeof ea === 'function' ? ea(rep.subject) : _esc(rep.subject)) + '\'),' + weakIdsJson + ')">إعادة تدريب هذه المفاهيم فقط</button></div>' +
          '</section>'
        : '<div class="jmt-paper-callout ok"><b>أداء متوازن — لا توجد مفاهيم متعثرة تحت الوقت.</b></div>';
      if (typeof openOv === 'function') {
        openOv(
          '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('saExit()', 'رجوع') : '<button type="button" class="jmt-back-btn x-btn" onclick="saExit()">رجوع</button>') + '<b>تقرير المحاكاة المؤقّتة</b></div>' +
          '<div class="ov-body">' +
            _paperWrap({ subject: rep.subject, docType: 'تقرير محاكاة الامتحان المؤقّت', rightMeta: rep.pct + '%' },
              '<div class="jmt-paper-kpis">' +
                '<div><b>' + rep.pct + '%</b><span>الدرجة</span></div>' +
                '<div><b>' + rep.correctCount + '/' + rep.total + '</b><span>صحيح</span></div>' +
                '<div><b>' + rep.avgResponseSec + ' ث</b><span>متوسط الزمن</span></div>' +
              '</div>' +
              weakHtml
            ) +
          '</div>'
        );
      }
    }
  }

  return singleton;
});
