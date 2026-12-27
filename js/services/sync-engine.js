/* محرك المزامنة العلائقي المفصول: Delta Sync + حذف حقيقي + حفظ محادثات المحاضرات */
var SyncEngine = (function () {
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var _fp = {}; // بصمة آخر رفع ناجح لكل جدول لتجنّب إعادة رفع الصفحات كاملة
  var TABLE_MAP = {
    subject: 'subjects', lecture: 'lectures', card: 'flashcards',
    chat: 'chats', question: 'questions', exam: 'schedules',
    weekly: 'schedules', concept: 'concepts', quizAttempt: 'quiz_attempts'
  };
  var PFX_MAP = {
    subject: 's', lecture: 'l', card: 'c', chat: 'ch',
    question: 'q', exam: 'e', weekly: 'w', concept: 'cp', quizAttempt: 'qa'
  };
  function h32(s, seed) {
    var h = seed >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return ('00000000' + h.toString(16)).slice(-8);
  }
  function fpOf(val) {
    try { var s = JSON.stringify(val); return s.length + ':' + h32(s, 0x811c9dc5) + h32(s, 0x9e3779b9); }
    catch (e) { return String(Date.now()); }
  }
  function resetFingerprints() { _fp = {}; }
  function toUuid(raw, uid, pfx) {
    if (raw && UUID_RE.test(String(raw))) return String(raw).toLowerCase();
    var s = (uid || 'u') + '|' + pfx + '|' + String(raw == null ? '' : raw);
    var a = h32(s, 0x811c9dc5), b = h32(s, 0x01000193), c = h32(s, 0x9e3779b9), d = h32(s, 0x85ebca6b);
    return a + '-' + b.slice(0, 4) + '-4' + b.slice(5, 8) + '-a' + c.slice(1, 4) + '-' + c.slice(4, 8) + d;
  }
  function iso(v) { if (!v) return null; var d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString(); }
  function up(t, rows, col) { return (rows && rows.length) ? sb.from(t).upsert(rows, { onConflict: col || 'id' }) : Promise.resolve({ error: null }); }

  function trackDelete(kind, rawId) {
    try {
      if (!STATE || !STATE.data || !rawId) return;
      var uid = (STATE.user && STATE.user.id) || 'u';
      var tbl = TABLE_MAP[kind], pfx = PFX_MAP[kind];
      if (!tbl || !pfx) return;
      var uuid = toUuid(rawId, uid, pfx);
      var del = STATE.data.deletedIds = STATE.data.deletedIds || {};
      var arr = del[tbl] = Array.isArray(del[tbl]) ? del[tbl] : [];
      if (arr.indexOf(uuid) < 0) arr.push(uuid);
      if (arr.length > 500) del[tbl] = arr.slice(-500);
      var pd = STATE.data.pendingDeletes = STATE.data.pendingDeletes || {};
      var parr = pd[tbl] = Array.isArray(pd[tbl]) ? pd[tbl] : [];
      if (parr.indexOf(uuid) < 0) parr.push(uuid);
    } catch (e) {}
  }

  function flushDeletes(uid, d) {
    var pd = d && d.pendingDeletes;
    if (!pd) return Promise.resolve({ error: null });
    var tbls = Object.keys(pd).filter(function (t) { return Array.isArray(pd[t]) && pd[t].length; });
    if (!tbls.length) return Promise.resolve({ error: null });
    return Promise.all(tbls.map(function (t) {
      var ids = pd[t].slice();
      return sb.from(t).delete().eq('user_id', uid).in('id', ids).then(function (res) {
        if (!res || !res.error) {
          pd[t] = (pd[t] || []).filter(function (x) { return ids.indexOf(x) < 0; });
        }
        return res || { error: null };
      });
    })).then(function (arr) {
      var err = arr.find(function (r) { return r && r.error; });
      return { error: err ? err.error : null };
    });
  }

  function _readCompactTeacherLessons() {
    try {
      if (typeof window === 'undefined' || typeof window.jmtReadTeacherVault !== 'function') return {};
      var v = window.jmtReadTeacherVault() || {};
      var keys = Object.keys(v).sort(function (a, b) {
        return ((v[b] && v[b].updatedAt) || 0) - ((v[a] && v[a].updatedAt) || 0);
      });
      var out = {}, budget = 160000;
      for (var i = 0; i < keys.length && i < 20; i++) {
        var k = keys[i], rec = v[k];
        if (!rec || !rec.unitId) continue;
        var sz = JSON.stringify(rec).length;
        if (budget - sz < 0) break;
        budget -= sz;
        out[k] = rec;
      }
      return out;
    } catch (e) { return {}; }
  }

  function readToolsState() {
    try {
      if (typeof userLsGet !== 'function') return null;
      return {
        refs: (userLsGet('JMT_RF', []) || []).slice(0, 200),
        alarms: (userLsGet('JMT_AL', []) || []).slice(0, 50),
        timer: userLsGet('JMT_TM', null),
        teacherLessons: _readCompactTeacherLessons()
      };
    } catch (e) { return null; }
  }

  function applyToolsState(ts) {
    try {
      if (!ts || typeof userLsSet !== 'function') return;
      if (Array.isArray(ts.refs) && ts.refs.length && !(userLsGet('JMT_RF', []) || []).length) userLsSet('JMT_RF', ts.refs);
      if (Array.isArray(ts.alarms) && ts.alarms.length && !(userLsGet('JMT_AL', []) || []).length) userLsSet('JMT_AL', ts.alarms);
      if (ts.timer && !userLsGet('JMT_TM', null)) userLsSet('JMT_TM', ts.timer);
      if (ts.teacherLessons && typeof ts.teacherLessons === 'object' && typeof window !== 'undefined' && typeof window.jmtMergeTeacherVault === 'function') window.jmtMergeTeacherVault(ts.teacherLessons, 'merge');
    } catch (e) {}
  }

  function pushAll(user, d, opt) {
    if (!sb || !user || user.localOnly || !d) return Promise.resolve({ ok: false });
    if (opt && opt.force) resetFingerprints();
    var uid = user.id, now = new Date().toISOString(), meta = d.subjectMeta || {}, sMap = {}, sRows = [];
    var names = Object.keys(meta);
    (d.lectures || []).forEach(function (l) { var n = l.subject || l.subj; if (n && names.indexOf(n) < 0) names.push(n); });
    names.forEach(function (n) {
      var m = meta[n] || {}, id = toUuid(n, uid, 's'); sMap[n] = id;
      sRows.push({ id: id, user_id: uid, name: n, icon: m.icon || 'book', color: m.color || '#4361ee', exam_date: iso(m.examDate || m.exam_date), updated_at: now });
    });
    var lecs = (d.lectures || []).map(function (l, i) {
      var pg = Array.isArray(l.pages) ? l.pages : [];
      return { id: toUuid(l.id || ('l' + i + (l.title || '')), uid, 'l'), user_id: uid, subject_id: sMap[l.subject || l.subj] || null, title: String(l.title || l.name || 'محاضرة'), pdf_storage_path: l.pdfStoragePath || null, pages: pg, summary: l.summary || null, audio_script: l.audioScript || null, last_page: +l.lastPage || 1, max_page: +l.maxPage || pg.length || 0, updated_at: now };
    });
    var cards = (d.cards || []).map(function (c, i) {
      var st = c.s != null ? +c.s : (+c.stability || 0.5);
      var df = c.d != null ? +c.d : (+c.difficulty || 5);
      var dueVal = (typeof cardDueMs === 'function') ? (cardDueMs(c) || Date.now()) : (c.due || Date.now());
      return { id: toUuid(c.id || ('c' + i + (c.q || '').slice(0, 20)), uid, 'c'), user_id: uid, concept_id: null, subject_id: sMap[c.subject || c.subj] || null, question: String(c.q || c.question || ''), answer: String(c.a || c.answer || ''), stability: st, difficulty: df, reps: +c.reps || 0, lapses: +c.lapses || 0, due_at: iso(dueVal) || now, updated_at: now };
    });
    var chats = (d.chats || []).map(function (ch, i) {
      return { id: toUuid(ch.id || ('ch' + i), uid, 'ch'), user_id: uid, subject_id: sMap[ch.subject] || null, title: String(ch.title || 'محادثة'), messages: Array.isArray(ch.messages) ? ch.messages : [], updated_at: iso(ch.updated) || now };
    });
    var qs = (d.myQuestions || []).map(function (q, i) {
      return { id: toUuid(q.id || ('q' + i + (q.q || '').slice(0, 20)), uid, 'q'), user_id: uid, subject_id: sMap[q.subject || q.subj] || null, lecture_id: null, question: String(q.q || q.question || ''), options: Array.isArray(q.options) ? q.options : (Array.isArray(q.o) ? q.o : []), answer_index: +(q.answer != null ? q.answer : (q.a != null ? q.a : q.answer_index)) || 0, explanation: q.explanation || q.e || q.exp || null, updated_at: now };
    });
    var sch = [].concat(
      (d.exams || []).map(function (x, i) { return { id: toUuid(x.id || ('e' + i + (x.title || '')), uid, 'e'), user_id: uid, kind: 'exam', subject_id: sMap[x.subject] || null, title: String(x.title || x.subject || 'امتحان'), starts_at: iso(x.date || x.starts_at), meta: x, done: !!x.done, updated_at: now }; }),
      (d.weekly || []).map(function (x, i) { return { id: toUuid(x.id || ('w' + i), uid, 'w'), user_id: uid, kind: 'weekly', subject_id: sMap[x.subject] || null, title: String(x.title || x.subject || 'حصة'), starts_at: null, meta: x, done: false, updated_at: now }; })
    );
    var lMap = {}, lMeta = {};
    (d.lectures || []).forEach(function (l, i) {
      var lid = lecs[i].id; lMap[l.id] = lid;
      lMeta[lid] = { pdfId: l.pdfId || null, fname: l.fname || '', hl: l.hl || {}, date: l.date || '', created: l.created || Date.now(), chat: Array.isArray(l.chat) ? l.chat.slice(-24) : [], cornell: l.cornell || null };
    });
    var cpts = (d.concepts || []).map(function (c, i) { return { id: toUuid(c.id || ('cp' + i + (c.title || '')), uid, 'cp'), user_id: uid, subject_id: sMap[c.subject] || null, lecture_id: lMap[c.lectureId] || null, title: String(c.title || ''), explanation: c.explanation || null, page_ref: +c.pageRef || 1, importance: Math.min(3, Math.max(1, +c.importance || 2)), mastery_score: +c.mastery || 0, attempts: +c.attempts || 0, last_tested_at: iso(c.lastTestedAt), updated_at: now }; });
    var qas = (d.quizAttempts || []).map(function (a, i) { return { id: toUuid(a.id || ('qa' + i), uid, 'qa'), user_id: uid, subject_id: sMap[a.subject] || null, score_pct: +a.scorePct || 0, weak_concept_ids: (a.weakConceptIds || []).map(function (x) { return toUuid(x, uid, 'cp'); }), created_at: iso(a.createdAt) || now }; });
    var stRow = {
      user_id: uid, profile: user, homework: d.hw || [], gpa: d.gpa || [],
      stats: {
        xp: d.xp || 0, dayXp: d.dayXp || {}, badges: d.badges || {}, goal: d.goal || 100, revN: d.revN || 0,
        activity: d.activity || {}, memoryNotes: d.memoryNotes || [], activeChatId: d.activeChatId || null,
        life: d.life || null, results: d.results || [], subjectMeta: meta, lecMeta: lMeta,
        attendance: d.attendance || {}, studyLog: Array.isArray(d.studyLog) ? d.studyLog.slice(-500) : [],
        errorLog: Array.isArray(d.errorLog) ? d.errorLog.slice(-400) : [],
        comparisons: Array.isArray(d.comparisons) ? d.comparisons.slice(0, 50) : [],
        deletedIds: d.deletedIds || {}, toolsState: readToolsState(), os: (d.os && typeof d.os === 'object') ? d.os : null, teacherMemory: (d.teacherMemory && typeof d.teacherMemory === 'object') ? d.teacherMemory : null, updatedAt: d.updatedAt || Date.now()
      },
      updated_at: now
    };

    var stripTs = function (arr) { return arr.map(function (x) { var c = Object.assign({}, x); delete c.updated_at; return c; }); };
    var nextFp = {
      subjects: fpOf(stripTs(sRows)), lectures: fpOf(stripTs(lecs)), concepts: fpOf(stripTs(cpts)),
      quiz_attempts: fpOf(stripTs(qas)), flashcards: fpOf(stripTs(cards)), chats: fpOf(stripTs(chats)),
      questions: fpOf(stripTs(qs)), schedules: fpOf(stripTs(sch)),
      student_state: fpOf({ profile: stRow.profile, homework: stRow.homework, gpa: stRow.gpa, stats: Object.assign({}, stRow.stats, { updatedAt: 0 }) })
    };
    var changed = function (k) { return _fp[k] !== nextFp[k]; };
    var upIf = function (k, rows) {
      if (!changed(k)) return Promise.resolve({ error: null, skipped: true });
      return up(k, rows).then(function (r) { if (!r || !r.error) _fp[k] = nextFp[k]; return r; });
    };

    return upIf('subjects', sRows).then(function (r) {
      if (r && r.error) return [r];
      return upIf('lectures', lecs).then(function (rl) {
        if (rl && rl.error) return [rl];
        var ops = [
          upIf('concepts', cpts), upIf('quiz_attempts', qas), upIf('flashcards', cards),
          upIf('chats', chats), upIf('questions', qs), upIf('schedules', sch),
          changed('student_state')
            ? sb.from('student_state').upsert(stRow, { onConflict: 'user_id' }).then(function (rs) { if (!rs || !rs.error) _fp.student_state = nextFp.student_state; return rs; })
            : Promise.resolve({ error: null, skipped: true }),
          flushDeletes(uid, d)
        ];
        return Promise.all(ops);
      });
    }).then(function (arr) {
      var err = arr.find(function (r) { return r && r.error; });
      var pushedCount = arr.filter(function (r) { return r && !r.error && !r.skipped; }).length;
      return { ok: !err, error: err ? err.error : null, pushed: pushedCount };
    }).catch(function (e) { return { ok: false, error: e }; });
  }

  function pullAll(uid) {
    if (!sb || !uid) return Promise.resolve(null);
    return Promise.all([
      sb.from('student_state').select('*').eq('user_id', uid).maybeSingle(),
      sb.from('subjects').select('*').eq('user_id', uid),
      sb.from('lectures').select('*').eq('user_id', uid),
      sb.from('flashcards').select('*').eq('user_id', uid),
      sb.from('chats').select('*').eq('user_id', uid),
      sb.from('questions').select('*').eq('user_id', uid),
      sb.from('schedules').select('*').eq('user_id', uid),
      sb.from('concepts').select('*').eq('user_id', uid),
      sb.from('quiz_attempts').select('*').eq('user_id', uid)
    ]).then(function (r) {
      var bad = r.find(function (x) { return x && x.error; });
      if (bad) return { error: bad.error };
      var st = r[0] && r[0].data, stats = (st && st.stats) || {}, del = stats.deletedIds || {};
      var notDel = function (tbl, id) { return !Array.isArray(del[tbl]) || del[tbl].indexOf(id) < 0; };
      var subjs = ((r[1] && r[1].data) || []).filter(function (x) { return notDel('subjects', x.id); });
      var lecs = ((r[2] && r[2].data) || []).filter(function (x) { return notDel('lectures', x.id); });
      var cards = ((r[3] && r[3].data) || []).filter(function (x) { return notDel('flashcards', x.id); });
      var chats = ((r[4] && r[4].data) || []).filter(function (x) { return notDel('chats', x.id); });
      var qs = ((r[5] && r[5].data) || []).filter(function (x) { return notDel('questions', x.id); });
      var sch = ((r[6] && r[6].data) || []).filter(function (x) { return notDel('schedules', x.id); });
      var cpts = ((r[7] && r[7].data) || []).filter(function (x) { return notDel('concepts', x.id); });
      var qas = ((r[8] && r[8].data) || []).filter(function (x) { return notDel('quiz_attempts', x.id); });
      if (!st && !subjs.length && !lecs.length && !cards.length && !chats.length && !qs.length && !sch.length && !cpts.length && !qas.length) return null;
      if (stats.toolsState) applyToolsState(stats.toolsState);
      var id2n = {}, sMeta = Object.assign({}, stats.subjectMeta || {});
      subjs.forEach(function (s) { id2n[s.id] = s.name; sMeta[s.name] = Object.assign({ icon: s.icon, color: s.color, examDate: s.exam_date }, sMeta[s.name] || {}); });
      var payload = Object.assign(emptyUserData(), {
        subjectMeta: sMeta, hw: (st && st.homework) || [], gpa: (st && st.gpa) || [],
        xp: stats.xp || 0, dayXp: stats.dayXp || {}, badges: stats.badges || {}, goal: stats.goal || 100, revN: stats.revN || 0,
        activity: stats.activity || {}, memoryNotes: stats.memoryNotes || [], activeChatId: stats.activeChatId || null,
        life: stats.life || null, results: stats.results || [], deletedIds: del, pendingDeletes: {}, updatedAt: stats.updatedAt || Date.now(),
        attendance: (stats.attendance && typeof stats.attendance === 'object') ? stats.attendance : {},
        studyLog: Array.isArray(stats.studyLog) ? stats.studyLog : [],
        errorLog: Array.isArray(stats.errorLog) ? stats.errorLog : [],
        comparisons: Array.isArray(stats.comparisons) ? stats.comparisons : [],
        os: (stats.os && typeof stats.os === 'object') ? stats.os : undefined,
        teacherMemory: (stats.teacherMemory && typeof stats.teacherMemory === 'object') ? stats.teacherMemory : null,
        lectures: lecs.map(function (l) { var lm = (stats.lecMeta && stats.lecMeta[l.id]) || {}; return { id: l.id, title: l.title, subject: id2n[l.subject_id] || '', pdfId: lm.pdfId || null, fname: lm.fname || '', hl: lm.hl || {}, chat: Array.isArray(lm.chat) ? lm.chat : [], cornell: lm.cornell || null, date: lm.date || '', created: lm.created || Date.now(), thumb: null, img: null, pdfStoragePath: l.pdf_storage_path || null, pages: l.pages || [], summary: l.summary || '', audioScript: l.audio_script || '', lastPage: l.last_page || 1, maxPage: l.max_page || 0 }; }),
        cards: cards.map(function (c) { var dueMs = Date.parse(c.due_at); var stv = +c.stability || 0.5, df = +c.difficulty || 5; return { id: c.id, subject: id2n[c.subject_id] || '', q: c.question, a: c.answer, s: stv, d: df, stability: stv, difficulty: df, reps: c.reps || 0, lapses: c.lapses || 0, due: isNaN(dueMs) ? Date.now() : dueMs }; }),
        chats: chats.map(function (ch) { var ts = Date.parse(ch.updated_at); return { id: ch.id, title: ch.title, subject: id2n[ch.subject_id] || '', messages: ch.messages || [], updated: isNaN(ts) ? Date.now() : ts }; }),
        myQuestions: qs.map(function (q) { var opts = q.options || [], ans = +q.answer_index || 0, exp = q.explanation || ''; return { id: q.id, subject: id2n[q.subject_id] || '', q: q.question, options: opts, o: opts, answer: ans, a: ans, explanation: exp, e: exp }; }),
        exams: sch.filter(function (x) { return x.kind === 'exam'; }).map(function (x) { var dStr = (x.starts_at ? String(x.starts_at).slice(0, 10) : ''); return Object.assign({ id: x.id, title: x.title, subject: id2n[x.subject_id] || x.title || '', date: dStr, done: x.done }, x.meta || {}); }),
        weekly: sch.filter(function (x) { return x.kind === 'weekly'; }).map(function (x) { return Object.assign({ id: x.id, title: x.title, subject: id2n[x.subject_id] || x.title || '' }, x.meta || {}); }),
        concepts: cpts.map(function (c) { return { id: c.id, subject: id2n[c.subject_id] || '', lectureId: c.lecture_id || null, title: c.title, explanation: c.explanation || '', pageRef: c.page_ref || 1, importance: c.importance || 2, mastery: +c.mastery_score || 0, attempts: c.attempts || 0, lastTestedAt: c.last_tested_at || null, updatedAt: c.updated_at }; }),
        quizAttempts: qas.map(function (a) { return { id: a.id, subject: id2n[a.subject_id] || '', scorePct: a.score_pct || 0, weakConceptIds: a.weak_concept_ids || [], createdAt: a.created_at }; })
      });
      return { profile: (st && st.profile) || null, payload: payload, updated_at: (st && st.updated_at) || new Date().toISOString() };
    }).catch(function (e) { return { error: e || true }; });
  }
  return { toUuid: toUuid, pushAll: pushAll, pullAll: pullAll, trackDelete: trackDelete, resetFingerprints: resetFingerprints };
})();
