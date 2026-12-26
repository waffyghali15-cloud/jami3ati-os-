/* محرك أكسفورد للإتقان ورادار الامتحان (محلي بلا استهلاك API) */
var MasteryEngine = (function () {
  function list() {
    var d = getData();
    if (!Array.isArray(d.concepts)) d.concepts = [];
    if (!Array.isArray(d.quizAttempts)) d.quizAttempts = [];
    return d.concepts;
  }
  function forSubject(subj) { return list().filter(function (c) { return c.subject === subj; }); }

  function upsertConcepts(subject, lectureId, items) {
    var all = list(), now = new Date().toISOString();
    (items || []).forEach(function (it, i) {
      var t = String(it.title || '').trim();
      if (!t) return;
      var nt = (typeof norm === 'function') ? norm(t) : t.toLowerCase();
      var ex = all.find(function (c) { var ct = (typeof norm === 'function') ? norm(c.title) : String(c.title || '').toLowerCase(); return c.subject === subject && c.lectureId === lectureId && ct === nt; });
      if (ex) {
        ex.explanation = it.explanation || ex.explanation;
        ex.pageRef = +it.pageRef || ex.pageRef || 1;
        ex.importance = Math.min(3, Math.max(1, +it.importance || ex.importance || 2));
        ex.updatedAt = now;
      } else {
        all.push({ id: 'cpt_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 5), subject: subject, lectureId: lectureId || null, title: t, explanation: String(it.explanation || '').trim(), pageRef: +it.pageRef || 1, importance: Math.min(3, Math.max(1, +it.importance || 2)), mastery: 0, attempts: 0, lastTestedAt: null, updatedAt: now });
      }
    });
    persistData();
    return forSubject(subject);
  }

  function recordResult(id, pct) {
    var c = list().find(function (x) { return x.id === id; });
    if (!c) return null;
    var s = Math.max(0, Math.min(100, Math.round(+pct || 0)));
    c.mastery = c.attempts ? Math.round(c.mastery * 0.4 + s * 0.6) : s;
    c.attempts = (c.attempts || 0) + 1;
    c.lastTestedAt = c.updatedAt = new Date().toISOString();
    if (typeof CognitiveEngine !== 'undefined' && CognitiveEngine.recordQuizOutcome) {
      try {
        var r = CognitiveEngine.recordQuizOutcome(getData(), {
          subject: c.subject,
          conceptId: c.id,
          title: c.title,
          weight: Math.max(0.5, +c.importance || 1),
          correct: s >= 60,
          responseMs: 6000,
          wordCount: 8,
          timed: false,
          isUnseenVariant: false
        });
        if (r && r.metrics) c.mastery = Math.round(r.metrics.readiness * 100);
      } catch (e) {}
    }
    persistData();
    return c;
  }

  function recordAttempt(subject, pct, weakIds) {
    var d = getData();
    if (!Array.isArray(d.quizAttempts)) d.quizAttempts = [];
    d.quizAttempts.push({ id: 'qa_' + Date.now(), subject: subject, scorePct: Math.max(0, Math.min(100, Math.round(+pct || 0))), weakConceptIds: Array.isArray(weakIds) ? weakIds : [], createdAt: new Date().toISOString() });
    persistData();
  }

  function effectiveMastery(c) {
    if (!c) return 0;
    if (typeof CognitiveEngine !== 'undefined' && CognitiveEngine.getNodeReadiness) {
      var d = getData();
      if (d && d.os && d.os.twin && d.os.twin.nodes && d.os.twin.nodes[c.id]) {
        return Math.round(CognitiveEngine.getNodeReadiness(d, c.id) * 100);
      }
    }
    if (!c.mastery) return 0;
    if (!c.lastTestedAt) return c.mastery;
    var days = Math.max(0, (Date.now() - new Date(c.lastTestedAt).getTime()) / 86400000);
    return Math.round(c.mastery * Math.exp(-days / 14));
  }

  function subjectRadar(subj) {
    var cs = forSubject(subj), d = getData();
    var ready = cs.length ? Math.round(cs.reduce(function (a, c) { return a + effectiveMastery(c); }, 0) / cs.length) : 0;
    var exs = (d.exams || []).filter(function (e) { return !e.done && (e.subject === subj || e.title === subj) && (e.date || e.starts_at); });
    var minDays = Infinity;
    exs.forEach(function (e) {
      var rawD = String(e.date || e.starts_at).slice(0, 10);
      var df = Math.ceil((new Date(rawD + 'T09:00:00').getTime() - Date.now()) / 86400000);
      if (df >= 0 && df < minDays) minDays = df;
    });
    var hasUpcoming = minDays !== Infinity;
    var days = hasUpcoming ? minDays : 30;
    var sorted = cs.slice().sort(function (a, b) { return (effectiveMastery(a) - a.importance * 12) - (effectiveMastery(b) - b.importance * 12); });
    return { subject: subj, total: cs.length, readiness: ready, daysToExam: hasUpcoming ? minDays : null, risk: Math.min(100, Math.round(((100 - ready) * (30 / Math.max(1, days))) / 3)), status: ready >= 75 ? 'safe' : (ready >= 45 ? 'warn' : 'danger'), topWeak: sorted.slice(0, 3) };
  }

  return { list: list, forSubject: forSubject, upsertConcepts: upsertConcepts, recordResult: recordResult, recordAttempt: recordAttempt, effectiveMastery: effectiveMastery, subjectRadar: subjectRadar };
})();
