import { $, esc, ea, uid, iso, fmtDate, fmtTime, weekDays, isUpcoming, examTs, fld, md } from '../../core/utils.js';
import { STATE, getData, persistData, bumpActivity, knownSubjects } from '../../core/store.js';
import { callAI } from '../../services/ai.service.js';
import { openOv, closeOv, toast, ldShow, ldHide } from '../../ui/components.js';
import { render } from '../../core/router.js';

let W = { step: 1 };
let LT = 'today';

export function lifeInit() {
  const d = getData();
  if (!d.life) {
    d.life = {
      setup: false,
      p: { wake: '07:00', sleep: '23:30', best: 'evening', ses: 50, brk: 10, daily: 3, rest: [5], coms: [], hol: [], wants: [] },
      plan: [],
      fired: {},
    };
  }
  return d.life;
}

const m2 = (t) => { const p = String(t || '0:0').split(':'); return +p[0] * 60 + (+p[1] || 0); };
const t2 = (m) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
const ovl = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));

function pickSub(names, subs, ds, tot, d) {
  let best = null;
  let bs = -1;
  names.forEach((n) => {
    const ex = d.exams.filter((e) => e.subject === n && e.date >= ds).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    const dd = ex ? Math.max(0, (new Date(ex.date) - new Date(ds)) / 864e5) : 30;
    const score = ((subs[n] || 2) * (1 + 8 / (dd + 1))) / (1 + (tot[n] || 0) / 60);
    if (score > bs) { bs = score; best = n; }
  });
  return best;
}

function genPlan() {
  const d = getData();
  const P = lifeInit().p;
  const out = [];
  const now = new Date();
  const tot = {};
  const BW = { morning: [360, 720], afternoon: [720, 1020], evening: [1020, 1320], night: [1260, 1500] };
  const subs = {};
  P.wants.forEach((w) => { subs[w.subject] = w.prio; });
  d.exams.filter(isUpcoming).forEach((e) => { if (!subs[e.subject]) subs[e.subject] = 2; });
  const names = Object.keys(subs);
  if (!names.length) return [];

  for (let k = 0; k < 14; k++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k);
    const ds = iso(day);
    const wd = day.getDay();
    if (P.rest.includes(wd)) continue;
    const busy = [];
    d.weekly.filter((w) => w.day === wd).forEach((w) => busy.push([m2(w.time), m2(w.end || t2(m2(w.time) + 90))]));
    d.exams.filter((e) => e.date === ds).forEach((e) => { const s = m2(e.time || '09:00'); busy.push([s - 30, s + 180]); });
    let lo = m2(P.wake) + 60;
    const hi = (m2(P.sleep) <= m2(P.wake) ? m2(P.sleep) + 1440 : m2(P.sleep)) - 60;
    if (k === 0) lo = Math.max(lo, Math.ceil((now.getHours() * 60 + now.getMinutes() + 15) / 15) * 15);
    const free = [];
    let cur = lo;
    busy.sort((a, b) => a[0] - b[0]).forEach((b) => { if (b[0] > cur) free.push([cur, Math.min(b[0], hi)]); cur = Math.max(cur, b[1]); });
    if (cur < hi) free.push([cur, hi]);
    free.sort((a, b) => ovl(b, BW[P.best]) - ovl(a, BW[P.best]));
    const target = P.daily * 60;
    let done = 0;
    free.forEach((f) => {
      let s = f[0];
      while (done < target && f[1] - s >= 25) {
        const len = Math.min(P.ses, f[1] - s, target - done);
        if (len < 25) break;
        const sub = pickSub(names, subs, ds, tot, d);
        tot[sub] = (tot[sub] || 0) + len;
        out.push({ id: uid(), date: ds, start: t2(s), end: t2(s + len), subject: sub, note: 'جلسة مذاكرة', done: false });
        done += len;
        s += len + P.brk;
      }
    });
  }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

export function todayEvents(ds = iso()) {
  const d = getData();
  const wd = new Date(`${ds}T00:00:00`).getDay();
  const ev = [];
  d.weekly.filter((w) => w.day === wd).forEach((w) => ev.push({ t: w.time, e: w.end, title: w.subject, sub: `محاضرة${w.hall ? ` · ${w.hall}` : ''}`, k: 'c' }));
  ((d.life && d.life.plan) || []).filter((s) => s.date === ds).forEach((s) => ev.push({ t: s.start, e: s.end, title: s.subject, sub: s.note, k: 's', id: s.id, done: s.done }));
  d.exams.filter((e) => e.date === ds).forEach((e) => ev.push({ t: e.time || '09:00', title: `${e.kind || 'امتحان'} ${e.subject}`, sub: e.hall || '', k: 'x' }));
  return ev.sort((a, b) => a.t.localeCompare(b.t));
}

export function evRow(v) {
  const c = { c: 'var(--mut)', s: 'var(--a)', x: 'var(--bad)' }[v.k];
  return `<div class="it" style="border-inline-start:4px solid ${c}"><span class="grow"><b>${esc(v.title)}</b><small>${fmtTime(v.t)}${v.e ? ` – ${fmtTime(v.e)}` : ''}${v.sub ? ` · ${esc(v.sub)}` : ''}</small></span>${v.k === 's' ? `<input type="checkbox" class="ses-chk" data-id="${v.id}" ${v.done ? 'checked' : ''}>` : ''}</div>`;
}

export function remTick() {
  const d = getData();
  if (!STATE.user || !d.life || !d.life.setup) return;
  const now = Date.now();
  const F = d.life.fired || (d.life.fired = {});
  let changed = false;
  d.life.plan.forEach((s) => {
    if (s.done) return;
    const at = new Date(`${s.date}T${s.start}:00`).getTime() - 10 * 60000;
    if (at <= now && now - at < 3600000 && !F[s.id]) {
      F[s.id] = now; changed = true;
      toast(`🔔 مذاكرة ${s.subject} تبدأ بعد 10 دقائق`, 7000);
    }
  });
  if (changed) persistData();
}

export function vLife() {
  if (lifeInit().setup) vLifeDash();
  else vWiz();
}

function vWiz() {
  const p = lifeInit().p;
  const d = getData();
  const stepHtml = W.step === 1 ? `
    ${fld('وقت الاستيقاظ', `<input class="in" type="time" id="w-wake" value="${p.wake}">`)}
    ${fld('وقت النوم', `<input class="in" type="time" id="w-sleep" value="${p.sleep}">`)}
    ${fld('أنشط وقت للدراسة', `<select class="in" id="w-best">${[['morning', 'صباحاً'], ['afternoon', 'ظهراً'], ['evening', 'مساءً'], ['night', 'ليلاً']].map((x) => `<option value="${x[0]}" ${p.best === x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}</select>`)}
    ${fld('ساعات المذاكرة يومياً', `<input class="in" type="number" min="1" max="10" id="w-daily" value="${p.daily}">`)}`
  : W.step === 2 ? `
    <p class="m" style="margin-bottom:8px">أضف المواد التي تريد جدولتها ومواعيد الامتحانات القادمة:</p>
    <div class="modes">${knownSubjects().map((s) => `<button class="pill w-add-sub" data-s="${ea(s)}">＋ ${esc(s)}</button>`).join('')}</div>
    ${p.wants.map((w) => `<div class="it"><span class="grow"><b>${esc(w.subject)}</b></span><button class="del w-del-sub" data-id="${w.id}">🗑</button></div>`).join('')}
    <div class="row" style="margin-bottom:12px"><input class="in" id="wt-s" placeholder="أضف مادة…"><button class="btn sm" id="wt-add" style="flex:none">＋</button></div>
    <h3>الامتحانات القادمة</h3>
    ${d.exams.map((e) => `<div class="it"><span class="grow"><b>${esc(e.subject)}</b><small>${fmtDate(e.date)}</small></span><button class="del w-del-ex" data-id="${e.id}">🗑</button></div>`).join('')}
    <div class="box">${fld('المادة', '<input class="in" id="x-s">')}${fld('التاريخ', '<input class="in" type="date" id="x-d">')}<button class="btn g" id="x-add">＋ أضف امتحان</button></div>`
  : `
    <button class="btn" id="w-gen">✨ اقترح خطة 14 يوماً</button>
    <div style="margin-top:10px">${lifeInit().plan.slice(0, 12).map((s) => `<div class="it"><span class="grow"><b>${esc(s.subject)}</b><small>${fmtDate(s.date)} · ${fmtTime(s.start)} – ${fmtTime(s.end)}</small></span></div>`).join('') || '<small>اضغط الزر أعلاه لتوليد خطتك المقترحة.</small>'}</div>`;

  $('view').innerHTML = `
    <div class="auth-wrap">
      <div class="logo">☀️</div>
      <h2 style="text-align:center">حياتي</h2>
      <div class="dots">${[1, 2, 3].map((i) => `<i class="${i < W.step ? 'd' : i === W.step ? 'c' : ''}"></i>`).join('')}</div>
      ${stepHtml}
      <div class="row" style="margin-top:12px">
        ${W.step > 1 ? '<button class="btn g" id="w-prev">رجوع</button>' : ''}
        <button class="btn" id="w-next">${W.step === 3 ? 'اعتماد الخطة' : 'التالي'}</button>
      </div>
    </div>`;

  if ($('w-prev')) $('w-prev').onclick = () => { W.step--; vWiz(); };
  $('w-next').onclick = () => {
    if (W.step === 1) {
      p.wake = $('w-wake').value || '07:00';
      p.sleep = $('w-sleep').value || '23:30';
      p.best = $('w-best').value;
      p.daily = Math.max(1, Number($('w-daily').value) || 3);
    }
    if (W.step === 3) {
      lifeInit().setup = true;
      persistData().then(() => { LT = 'today'; vLifeDash(); });
      return;
    }
    W.step++;
    persistData();
    vWiz();
  };
  document.querySelectorAll('.w-add-sub').forEach((b) => {
    b.onclick = () => { const s = decodeURIComponent(b.dataset.s); if (!p.wants.some((x) => x.subject === s)) p.wants.push({ id: uid(), subject: s, prio: 2 }); persistData(); vWiz(); };
  });
  document.querySelectorAll('.w-del-sub').forEach((b) => {
    b.onclick = () => { p.wants = p.wants.filter((x) => x.id !== b.dataset.id); persistData(); vWiz(); };
  });
  if ($('wt-add')) $('wt-add').onclick = () => { const s = $('wt-s').value.trim(); if (s) { p.wants.push({ id: uid(), subject: s, prio: 2 }); persistData(); vWiz(); } };
  if ($('x-add')) $('x-add').onclick = () => { const s = $('x-s').value.trim(), dt = $('x-d').value; if (s && dt) { d.exams.push({ id: uid(), kind: 'امتحان', subject: s, date: dt, time: '09:00', hall: '' }); persistData(); vWiz(); } };
  document.querySelectorAll('.w-del-ex').forEach((b) => {
    b.onclick = () => { d.exams = d.exams.filter((x) => x.id !== b.dataset.id); persistData(); vWiz(); };
  });
  if ($('w-gen')) $('w-gen').onclick = () => { const pl = genPlan(); if (!pl.length) return toast('أضف مادة أولاً'); lifeInit().plan = pl; persistData(); vWiz(); };
}

function vLifeDash() {
  const L = lifeInit();
  const ev = todayEvents();
  $('view').innerHTML = `
    <div class="hd"><h2>حياتي</h2><button class="chip" id="l-edit">✎ تعديل نظامي</button></div>
    <div class="seg">
      <button class="${LT === 'today' ? 'on' : ''}" data-lt="today">اليوم</button>
      <button class="${LT === 'week' ? 'on' : ''}" data-lt="week">الأسبوع</button>
      <button class="${LT === 'deal' ? 'on' : ''}" data-lt="deal">الخطة</button>
    </div>
    ${LT === 'today' ? (ev.length ? ev.map(evRow).join('') : '<div class="empty"><span class="big">🌿</span>يوم هادئ — لا شيء مجدول اليوم</div>')
      : LT === 'week' ? [0, 1, 2, 3, 4, 5, 6].map((i) => { const x = new Date(); x.setDate(x.getDate() + i); const ds = iso(x); const e2 = todayEvents(ds); return `<h3>${i ? `${weekDays[x.getDay()]} · ${fmtDate(ds)}` : 'اليوم'}</h3>${e2.length ? e2.map(evRow).join('') : '<small>—</small>'}`; }).join('')
      : `<div class="row" style="margin-bottom:10px"><button class="btn g" id="l-replan">🔄 إعادة الاقتراح</button><button class="btn g" id="l-adv">✨ رأي الذكاء</button></div>${L.plan.slice(0, 20).map((s) => `<div class="it"><span class="grow"><b>${esc(s.subject)}</b><small>${fmtDate(s.date)} · ${fmtTime(s.start)} – ${fmtTime(s.end)}</small></span></div>`).join('') || '<small>لا يوجد</small>'}`}`;

  $('l-edit').onclick = () => { L.setup = false; W.step = 1; persistData(); vLife(); };
  document.querySelectorAll('[data-lt]').forEach((b) => { b.onclick = () => { LT = b.dataset.lt; vLifeDash(); }; });
  document.querySelectorAll('.ses-chk').forEach((chk) => {
    chk.onchange = () => { const s = L.plan.find((x) => x.id === chk.dataset.id); if (s) { s.done = chk.checked; if (chk.checked) bumpActivity(2); persistData(); } };
  });
  if ($('l-replan')) $('l-replan').onclick = () => { L.plan = genPlan(); persistData(); vLifeDash(); toast('تم تحديث الخطة ✓'); };
  if ($('l-adv')) $('l-adv').onclick = async () => {
    ldShow('الذكاء يراجع خطتك');
    try {
      const a = await callAI({
        task: 'chat',
        messages: [
          { role: 'system', content: 'أنت مستشار تنظيم وقت لطالب جامعي. أعطه 4 ملاحظات عملية قصيرة بالعربية.' },
          { role: 'user', content: `الاستيقاظ ${L.p.wake} والنوم ${L.p.sleep} | هدف ${L.p.daily} ساعات يومياً | عدد الجلسات: ${L.plan.length}` },
        ],
      });
      ldHide();
      openOv(`<div class="ov-head"><button class="x-btn" id="adv-x">✕</button><b>رأي الذكاء في خطتك</b></div><div class="ov-body"><div class="am">${md(a)}</div></div>`);
      $('adv-x').onclick = () => { closeOv(); render(); };
    } catch (e) { ldHide(); toast(`❌ ${e.message}`); }
  };
}
