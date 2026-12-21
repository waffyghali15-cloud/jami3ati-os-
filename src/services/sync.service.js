import { getSupabase } from '../config/supabase.js';
import { STATE, emptyUserData } from '../core/store.js';
import { IDB } from '../core/idb.js';

let syncTimer = null;

export function scheduleCloudSync() {
  const sb = getSupabase();
  if (!sb || !STATE.user) return;
  clearTimeout(syncTimer);
  STATE.syncState = 'syncing';
  syncTimer = setTimeout(() => pushAllToCloud(), 900);
}

export async function pushAllToCloud() {
  const sb = getSupabase();
  if (!sb || !STATE.user || !STATE.data) return;
  const uid = STATE.user.id;
  const d = STATE.data;

  try {
    // 1. الملف الشخصي وإعدادات الحياة والنشاط
    await sb.from('profiles').upsert({
      id: uid,
      full_name: STATE.user.name || 'طالب',
      university: STATE.user.uni || '',
      faculty: STATE.user.fac || '',
      major: STATE.user.maj || '',
      study_year: STATE.user.year || '',
      target_gpa: STATE.user.goal || 85,
      life_config: d.life || {},
      activity: d.activity || {},
      updated_at: new Date().toISOString(),
    });

    // 2. المحاضرات وصفحاتها
    if (d.lectures.length) {
      const lecRows = d.lectures.map((l) => ({
        id: l.id,
        user_id: uid,
        subject_name: l.subject,
        title: l.title,
        total_pages: (l.pages || []).length,
        last_page: l.lastPage || 1,
        max_page: l.maxPage || 0,
        is_proofread: Boolean(l.proof),
        updated_at: new Date().toISOString(),
      }));
      await sb.from('lectures').upsert(lecRows);

      const pageRows = [];
      d.lectures.forEach((l) => {
        (l.pages || []).forEach((p) => {
          pageRows.push({
            lecture_id: l.id,
            user_id: uid,
            page_number: p.n,
            raw_text: p.raw || p.text || '',
            clean_text: p.text || '',
            source_type: p.src === 'ocr' ? 'ocr' : (p.src === 'pdf' ? 'pdf' : 'manual'),
            is_proofread: Boolean(p.ok),
            highlights: l.hl || {},
          });
        });
      });
      if (pageRows.length) {
        await sb.from('lecture_pages').upsert(pageRows, { onConflict: 'lecture_id,page_number' });
      }
    }

    // 3. الامتحانات والجدول الأسبوعي
    if (d.exams.length) {
      await sb.from('exams').upsert(
        d.exams.map((e) => ({
          id: e.id,
          user_id: uid,
          subject_name: e.subject,
          kind: e.kind || 'امتحان',
          exam_date: e.date,
          exam_time: e.time || '09:00',
          hall: e.hall || '',
        }))
      );
    }

    if (d.weekly.length) {
      await sb.from('weekly_schedule').upsert(
        d.weekly.map((w) => ({
          id: w.id,
          user_id: uid,
          subject_name: w.subject,
          day_of_week: w.day,
          start_time: w.time,
          end_time: w.end || w.time,
          hall: w.hall || '',
        }))
      );
    }

    // 4. نتائج الاختبارات وبنك الأسئلة
    if (d.myQuestions.length) {
      await sb.from('questions').upsert(
        d.myQuestions.map((q) => ({
          id: q.id,
          user_id: uid,
          lecture_id: q.lecId || null,
          subject_name: q.subject,
          page_number: q.pg || null,
          topic: q.t || '',
          question_text: q.q,
          options: q.o,
          correct_index: q.a,
          explanation: q.e || '',
          importance: q.imp || 2,
        }))
      );
    }

    STATE.syncState = 'synced';
  } catch {
    STATE.syncState = 'offline';
  }
}

export async function hydrateFromCloud(userObj) {
  const sb = getSupabase();
  const localData = await IDB.get(`jmt_os_data_${userObj.id}`);
  const merged = Object.assign(emptyUserData(), localData || {});

  if (!sb) {
    STATE.data = merged;
    return;
  }

  try {
    const [profRes, lecRes, pageRes, examRes, wkRes, qRes] = await Promise.all([
      sb.from('profiles').select('*').eq('id', userObj.id).maybeSingle(),
      sb.from('lectures').select('*').eq('user_id', userObj.id),
      sb.from('lecture_pages').select('*').eq('user_id', userObj.id),
      sb.from('exams').select('*').eq('user_id', userObj.id),
      sb.from('weekly_schedule').select('*').eq('user_id', userObj.id),
      sb.from('questions').select('*').eq('user_id', userObj.id),
    ]);

    if (profRes.data) {
      const p = profRes.data;
      if (p.life_config && Object.keys(p.life_config).length) merged.life = p.life_config;
      if (p.activity && Object.keys(p.activity).length) merged.activity = p.activity;
    }

    if (lecRes.data && lecRes.data.length) {
      const pagesByLec = {};
      (pageRes.data || []).forEach((pg) => {
        (pagesByLec[pg.lecture_id] = pagesByLec[pg.lecture_id] || []).push({
          n: pg.page_number,
          text: pg.clean_text || pg.raw_text || '',
          raw: pg.raw_text || '',
          src: pg.source_type || 'pdf',
          ok: pg.is_proofread ? 1 : 0,
        });
      });
      merged.lectures = lecRes.data.map((l) => ({
        id: l.id,
        subject: l.subject_name,
        title: l.title,
        lastPage: l.last_page || 1,
        maxPage: l.max_page || 0,
        proof: l.is_proofread,
        pages: (pagesByLec[l.id] || []).sort((a, b) => a.n - b.n),
        hl: {},
        chat: [],
        created: new Date(l.created_at).getTime(),
      }));
    }

    if (examRes.data && examRes.data.length) {
      merged.exams = examRes.data.map((e) => ({
        id: e.id, subject: e.subject_name, kind: e.kind,
        date: e.exam_date, time: String(e.exam_time || '09:00').slice(0, 5), hall: e.hall || '',
      }));
    }

    if (wkRes.data && wkRes.data.length) {
      merged.weekly = wkRes.data.map((w) => ({
        id: w.id, subject: w.subject_name, day: w.day_of_week,
        time: String(w.start_time).slice(0, 5), end: String(w.end_time).slice(0, 5), hall: w.hall || '',
      }));
    }

    if (qRes.data && qRes.data.length) {
      merged.myQuestions = qRes.data.map((q) => ({
        id: q.id, lecId: q.lecture_id, subject: q.subject_name, pg: q.page_number,
        t: q.topic, q: q.question_text, o: q.options, a: q.correct_index, e: q.explanation, imp: q.importance,
      }));
    }

    STATE.syncState = 'synced';
  } catch {
    STATE.syncState = 'offline';
  }

  STATE.data = merged;
  await IDB.set(`jmt_os_data_${userObj.id}`, STATE.data);
}
