import { $, esc, ea, iso, fmtDate, fmtTime, isUpcoming, examTs, fullCd } from '../../core/utils.js';
import { STATE, getData, subStats, lecPages } from '../../core/store.js';
import { go } from '../../core/router.js';
import { todayEvents, evRow } from '../life/life.view.js';
import { lecForm, viewLecture } from '../lectures/lectures.view.js';
import { newChat } from '../chat/chat.view.js';
import { setTestFilter } from '../tests/tests.view.js';

export function vHome() {
  const u = STATE.user;
  const d = getData();
  const h = new Date().getHours();
  const greet = h < 12 ? 'صباح الخير' : h < 18 ? 'نهارك سعيد' : 'مساء الخير';
  const next = d.exams.filter(isUpcoming).sort((a, b) => examTs(a) - examTs(b))[0];
  const weak = subStats().filter((x) => x.pct < 65).slice(0, 3);
  const avg = d.results.length ? Math.round(d.results.reduce((s, r) => s + r.pct, 0) / d.results.length) : null;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const x = new Date();
    x.setDate(x.getDate() - 6 + i);
    return { k: iso(x), n: x.toLocaleDateString('ar', { weekday: 'short' }) };
  });
  const mx = Math.max(1, ...days.map((x) => (d.activity && d.activity[x.k]) || 0));
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const x = new Date();
    x.setDate(x.getDate() - i);
    if (d.activity && d.activity[iso(x)]) streak++;
    else if (i > 0) break;
  }
  const last = d.lectures.find((l) => l.id === d.lastLec);
  const L = d.life && d.life.setup;
  const ev = L ? todayEvents().filter((v) => !v.done).slice(0, 4) : [];

  $('view').innerHTML = `
    <div class="hd">
      <div><small>${greet}</small><h2>${esc(u.name.split(' ')[0])}</h2></div>
      <span class="chip ok">${STATE.syncState === 'syncing' ? 'مزامنة…' : '☁ متزامن'}</span>
    </div>
    ${next ? `
      <div class="hero"><div style="position:relative;z-index:1">
        <small style="color:rgba(255,255,255,.9)">${esc(next.kind || 'امتحان')} قادم: ${esc(next.subject)}</small>
        <div class="count-big" data-cd="${esc(next.date)}" data-tm="${esc(next.time || '')}">${fullCd(next.date, next.time)}</div>
        <small style="color:rgba(255,255,255,.9)">${fmtDate(next.date)}${next.time ? ` · ${fmtTime(next.time)}` : ''}${next.hall ? ` · ${esc(next.hall)}` : ''}</small>
      </div></div>` : ''}
    <div class="stat3">
      <div><b>${streak}</b>يوم متواصل</div>
      <div><b>${d.lectures.length}</b>محاضرة</div>
      <div><b>${avg === null ? '—' : `${avg}%`}</b>معدل اختباراتك</div>
    </div>
    ${last ? `
      <div class="card" id="home-resume" style="cursor:pointer">
        <small>تابع من حيث توقفت</small>
        <b style="display:block;margin:2px 0">${esc(last.title)}</b>
        <small>صفحة ${last.lastPage || 1} من ${lecPages(last).length}</small>
        <div class="bar"><i style="width:${Math.round(((last.maxPage || 0) / Math.max(1, lecPages(last).length)) * 100)}%"></i></div>
      </div>` : ''}
    <h3>اليوم</h3>
    ${L ? (ev.length ? ev.map(evRow).join('') : '<div class="box"><small>لا مهام متبقية اليوم 🌿</small></div>') :
      '<button class="it" id="home-setup-life"><span class="ic">☀️</span><span class="grow"><b>ابنِ نظام حياتك الدراسية</b><small>أسئلة قصيرة وأنا أرتّب الجدول والتذكيرات</small></span></button>'}
    <h3>نشاط آخر 7 أيام</h3>
    <div class="card"><div class="wk">${days.map((x) => `<div><i style="height:${Math.max(4, (((d.activity && d.activity[x.k]) || 0) / mx) * 56)}px"></i><small>${x.n}</small></div>`).join('')}</div></div>
    ${weak.length ? `<h3>تحتاج تقوية</h3>${weak.map((w) => `<button class="it weak-btn" data-sub="${ea(w.s)}"><span class="grow"><b>${esc(w.s)}</b><small>متوسطك ${w.pct}% في ${w.n} اختبار</small></span><span class="tag w">اختبر</span></button>`).join('')}` : ''}
    <h3>وصول سريع</h3>
    <div class="row">
      <button class="btn g" id="q-add-lec">＋ محاضرة</button>
      <button class="btn g" id="q-rand-test">🎲 عشوائي</button>
      <button class="btn g" id="q-new-chat">✎ محادثة</button>
    </div>`;

  if ($('home-resume')) $('home-resume').onclick = () => viewLecture(last.id);
  if ($('home-setup-life')) $('home-setup-life').onclick = () => go('life');
  $('q-add-lec').onclick = () => lecForm(false);
  $('q-rand-test').onclick = () => { setTestFilter('random', null); go('test'); };
  $('q-new-chat').onclick = () => { go('ai'); newChat(); };
  document.querySelectorAll('.weak-btn').forEach((btn) => {
    btn.onclick = () => { setTestFilter('subject', decodeURIComponent(btn.dataset.sub)); go('test'); };
  });
}
