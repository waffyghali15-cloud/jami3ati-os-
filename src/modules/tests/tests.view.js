import { $, esc, ea, fmtDate, fmtTimer, shuffle } from '../../core/utils.js';
import { STATE, getData, persistData, bumpActivity, knownSubjects, subStats } from '../../core/store.js';
import { closeOv, toast, ldShow, ldSet, ldHide } from '../../ui/components.js';
import { go, renderNav } from '../../core/router.js';
import { genQuestionsForLecture } from '../lectures/lectures.view.js';

let QUIZ = null;
const TS = { mode: 'subject', sub: null, lec: null, cnt: 10, src: 'bank' };

export function setTestFilter(mode, sub) {
  TS.mode = mode;
  if (sub) TS.sub = sub;
}

export function killQuiz() {
  if (QUIZ && QUIZ.tId) clearInterval(QUIZ.tId);
  QUIZ = null;
}

export function launchQuiz(title, list, sub) {
  killQuiz();
  STATE.tab = 'test';
  closeOv();
  const qs = shuffle(list).map((q) => {
    const ix = shuffle(q.o.map((_, i) => i));
    return { ...q, o: ix.map((i) => q.o[i]), a: ix.indexOf(q.a) };
  });
  QUIZ = { title, sub: sub || title, qs, idx: 0, ans: [], t: qs.length * 75, tId: null };
  QUIZ.tId = setInterval(() => {
    if (!QUIZ) return;
    QUIZ.t--;
    const e = $('q-tm');
    if (e) e.textContent = `⏱ ${fmtTimer(QUIZ.t)}`;
    if (QUIZ.t <= 0) finishQuiz();
  }, 1000);
  renderNav();
  renderQuizQ();
}

function renderQuizQ() {
  const q = QUIZ.qs[QUIZ.idx];
  const n = QUIZ.qs.length;
  const a = QUIZ.ans[QUIZ.idx];
  const done = a !== undefined;
  const imp = { 3: 'الأهم', 2: 'مهم', 1: 'محتمل' }[q.imp];

  $('view').innerHTML = `
    <div class="hd"><button class="chip" id="q-exit">✕ خروج</button><span class="tm" id="q-tm">⏱ ${fmtTimer(QUIZ.t)}</span></div>
    <div class="dots">${QUIZ.qs.map((_, i) => `<i class="${QUIZ.ans[i] !== undefined ? (QUIZ.ans[i] === QUIZ.qs[i].a ? 'd' : 'w') : i === QUIZ.idx ? 'c' : ''}"></i>`).join('')}</div>
    <p class="m">${esc(q.lec || QUIZ.title)} · ${QUIZ.idx + 1}/${n}${imp ? ` <span class="tag i${q.imp}">${imp}</span>` : ''}</p>
    <p class="q-text">${esc(q.q)}</p>
    ${q.o.map((o, i) => {
      const cls = done ? (i === q.a ? 'ok' : i === a ? 'bad' : '') : '';
      return `<button class="opt ${cls}" data-i="${i}" ${done ? 'disabled' : ''}>${esc(o)}</button>`;
    }).join('')}
    ${done ? `
      <div class="exp">${a === q.a ? '✅ صحيح' : `❌ الصحيح: ${esc(q.o[q.a])}`}${q.e ? `<br>💡 ${esc(q.e)}` : ''}${q.pg ? `<br><small>📄 صفحة ${q.pg}</small>` : ''}</div>
      <button class="btn" id="q-next">${QUIZ.idx >= n - 1 ? 'إنهاء' : 'التالي'}</button>` : ''}`;

  $('q-exit').onclick = () => { killQuiz(); go('test'); };
  document.querySelectorAll('.opt').forEach((btn) => {
    btn.onclick = () => {
      if (!QUIZ || QUIZ.ans[QUIZ.idx] !== undefined) return;
      QUIZ.ans[QUIZ.idx] = Number(btn.dataset.i);
      renderQuizQ();
    };
  });
  if ($('q-next')) {
    $('q-next').onclick = () => {
      if (QUIZ.idx >= QUIZ.qs.length - 1) finishQuiz();
      else { QUIZ.idx++; renderQuizQ(); }
    };
  }
}

function finishQuiz() {
  if (!QUIZ) return;
  clearInterval(QUIZ.tId);
  const Q = QUIZ;
  const ok = Q.qs.filter((q, i) => Q.ans[i] === q.a).length;
  const pct = Math.round((ok / Q.qs.length) * 100);
  getData().results.push({ subject: Q.sub, title: Q.title, correct: ok, total: Q.qs.length, pct, at: Date.now() });
  bumpActivity(Q.qs.length);
  persistData();
  QUIZ = null;

  const wr = Q.qs.filter((q, i) => Q.ans[i] !== q.a);
  $('view').innerHTML = `
    <div class="card" style="text-align:center"><h2>النتيجة</h2><div class="score-big">${pct}%</div><small>${ok} من ${Q.qs.length} · ${esc(Q.title)}</small></div>
    ${wr.length ? `<h3>مراجعة الأخطاء</h3>${wr.map((q) => `<div class="card"><p class="q-text" style="font-size:14px">${esc(q.q)}</p><div class="exp">✅ ${esc(q.o[q.a])}${q.e ? `<br>💡 ${esc(q.e)}` : ''}</div></div>`).join('')}` : ''}
    <button class="btn" id="q-back">رجوع</button>`;
  $('q-back').onclick = () => go('test');
}

function scopeLecs() {
  const L = getData().lectures;
  if (TS.mode === 'subject') return L.filter((l) => l.subject === TS.sub);
  if (TS.mode === 'lecture') return L.filter((l) => l.id === TS.lec);
  return L;
}

export function vTests() {
  const d = getData();
  const subs = knownSubjects().filter((s) => d.lectures.some((l) => l.subject === s));
  if (!TS.sub || !subs.includes(TS.sub)) TS.sub = subs[0] || null;
  if (!TS.lec || !d.lectures.some((l) => l.id === TS.lec)) TS.lec = d.lectures[0]?.id || null;

  const st = subStats();
  $('view').innerHTML = `
    <div class="hd"><h2>اختبار</h2><span class="chip">${d.myQuestions.length} سؤال محفوظ</span></div>
    ${d.lectures.length ? `
      <div class="card">
        <div class="seg">
          <button class="${TS.mode === 'subject' ? 'on' : ''}" data-m="subject">حسب المادة</button>
          <button class="${TS.mode === 'lecture' ? 'on' : ''}" data-m="lecture">حسب المحاضرة</button>
          <button class="${TS.mode === 'random' ? 'on' : ''}" data-m="random">عشوائي</button>
        </div>
        ${TS.mode === 'subject' ? `<div class="modes">${subs.map((s) => `<button class="pill t-sub ${TS.sub === s ? 'on' : ''}" data-s="${ea(s)}">${esc(s)}</button>`).join('')}</div>`
          : TS.mode === 'lecture' ? `<select class="in" id="t-lec">${d.lectures.map((l) => `<option value="${esc(l.id)}" ${TS.lec === l.id ? 'selected' : ''}>${esc(l.subject)} — ${esc(l.title)}</option>`).join('')}</select>`
          : '<p class="m">أسئلة مختلطة من كل موادك ومحاضراتك.</p>'}
        <h3>عدد الأسئلة</h3>
        <div class="modes">${[5, 10, 15, 20].map((n) => `<button class="pill t-cnt ${TS.cnt === n ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
        <div class="seg">
          <button class="${TS.src === 'bank' ? 'on' : ''}" data-src="bank">من الأسئلة المحفوظة</button>
          <button class="${TS.src === 'new' ? 'on' : ''}" data-src="new">أسئلة جديدة بالذكاء</button>
        </div>
        <button class="btn" id="t-start">ابدأ الاختبار</button>
      </div>` : '<div class="empty"><span class="big">📝</span>أضف محاضرة أولاً لتبدأ الاختبارات</div>'}
    ${st.length ? `<h3>مستواك بحسب المادة</h3>${st.map((s) => `<div class="box"><b>${esc(s.s)}</b> <small>· ${s.n} اختبار</small><div class="bar"><i style="width:${s.pct}%"></i></div><small>${s.pct}%</small></div>`).join('')}` : ''}
    ${d.results.length ? `<h3>آخر النتائج</h3>${d.results.slice(-5).reverse().map((r) => `<div class="it"><span class="grow"><b>${esc(r.title || r.subject)}</b><small>${fmtDate(r.at)} · ${r.correct}/${r.total}</small></span><span class="tag ${r.pct >= 65 ? 'g' : 'w'}">${r.pct}%</span></div>`).join('')}` : ''}`;

  document.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { TS.mode = b.dataset.m; vTests(); }; });
  document.querySelectorAll('.t-sub').forEach((b) => { b.onclick = () => { TS.sub = decodeURIComponent(b.dataset.s); vTests(); }; });
  if ($('t-lec')) $('t-lec').onchange = (e) => { TS.lec = e.target.value; };
  document.querySelectorAll('.t-cnt').forEach((b) => { b.onclick = () => { TS.cnt = Number(b.dataset.n); vTests(); }; });
  document.querySelectorAll('[data-src]').forEach((b) => { b.onclick = () => { TS.src = b.dataset.src; vTests(); }; });
  if ($('t-start')) $('t-start').onclick = startTest;
}

async function startTest() {
  const d = getData();
  const L = scopeLecs();
  const n = TS.cnt;
  if (!L.length) return toast('لا توجد محاضرات ضمن هذا النطاق');
  const title = TS.mode === 'subject' ? TS.sub : TS.mode === 'lecture' ? L[0].title : 'اختبار عشوائي';
  const sub = TS.mode === 'random' ? 'عشوائي' : L[0].subject;
  const pool = d.myQuestions.filter((q) => (q.lecId ? L.some((l) => l.id === q.lecId) : TS.mode !== 'lecture' && L.some((l) => l.subject === q.subject)));

  if (TS.src === 'bank' && pool.length >= Math.min(n, 5)) {
    return launchQuiz(title, shuffle(pool).slice(0, n), sub);
  }

  ldShow('توليد اختبار جديد');
  try {
    const Ls = shuffle(L).slice(0, n);
    const per = Math.ceil(n / Ls.length);
    let qs = [];
    for (let i = 0; i < Ls.length && qs.length < n; i++) {
      ldSet((i / Ls.length) * 100, Ls[i].title);
      qs = qs.concat((await genQuestionsForLecture(Ls[i], per)).slice(0, per));
    }
    qs = shuffle(qs).slice(0, n);
    d.myQuestions.push(...qs);
    await persistData();
    ldHide();
    launchQuiz(title, qs, sub);
  } catch (e) {
    ldHide();
    toast(`❌ ${e.message}`);
  }
}
