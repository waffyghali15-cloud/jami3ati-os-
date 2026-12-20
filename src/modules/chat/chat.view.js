import { $, esc, norm, uid, md } from '../../core/utils.js';
import { STATE, getData, persistData } from '../../core/store.js';
import { callAI, buildStudentMemoryPrompt } from '../../services/ai.service.js';
import { speakText, toggleVoiceInput } from '../../services/voice.service.js';
import { openOv, closeOv, toast } from '../../ui/components.js';

let CH = null;
let CQ = '';

export function vChats() {
  $('view').innerHTML = `
    <div class="hd"><h2>المحادثات</h2></div>
    <button class="btn" id="c-new">＋ محادثة جديدة</button>
    <input class="in" id="c-q" style="margin:10px 0" placeholder="🔍 بحث في المحادثات…" value="${esc(CQ)}">
    <div id="cl"></div>`;
  $('c-new').onclick = () => newChat();
  $('c-q').oninput = (e) => { CQ = e.target.value; chatList(); };
  chatList();
}

function chatList() {
  const d = getData();
  const nq = norm(CQ);
  const g = {};
  d.chats
    .filter((c) => c.messages.length && (!nq || norm(`${c.title} ${c.messages.map((m) => m.content).join(' ')}`).includes(nq)))
    .sort((a, b) => b.updated - a.updated)
    .forEach((c) => {
      const dd = Math.floor((Date.now() - c.updated) / 864e5);
      const k = dd < 1 ? 'اليوم' : dd < 2 ? 'أمس' : dd < 8 ? 'آخر 7 أيام' : 'أقدم';
      (g[k] = g[k] || []).push(c);
    });

  const ks = ['اليوم', 'أمس', 'آخر 7 أيام', 'أقدم'].filter((k) => g[k]);
  $('cl').innerHTML = ks.length
    ? ks.map((k) => `<h3>${k}</h3>${g[k].map((c) => `
        <div class="it ch-open" data-id="${c.id}" style="cursor:pointer">
          <span class="grow"><b>${esc(c.title)}</b><small>${esc((c.messages[c.messages.length - 1].content || '').replace(/\n/g, ' ').slice(0, 60))}</small></span>
          <button class="del ch-del" data-id="${c.id}">🗑</button>
        </div>`).join('')}`).join('')
    : '<div class="empty"><span class="mk" style="font-size:40px">✻</span><br>ابدأ محادثتك الأولى</div>';

  document.querySelectorAll('.ch-open').forEach((el) => { el.onclick = () => openChat(el.dataset.id); });
  document.querySelectorAll('.ch-del').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      d.chats = d.chats.filter((c) => c.id !== el.dataset.id);
      persistData();
      chatList();
    };
  });
}

export function newChat() {
  openChat({ id: uid(), title: 'محادثة جديدة', messages: [], updated: Date.now() });
}

export function openChat(c) {
  CH = typeof c === 'string' ? getData().chats.find((x) => x.id === c) : c;
  if (!CH) return;
  openOv(`
    <div class="ov-head">
      <button class="x-btn" id="ch-close">›</button>
      <b id="ch-t">${esc(CH.title)}</b>
      <button class="x-btn" id="ch-ren">✎</button>
    </div>
    <div class="ov-body" id="ch-box"></div>
    <div class="cmp">
      <button class="mic" id="ch-mic">🎤</button>
      <textarea id="ch-in" rows="1" placeholder="اكتب رسالتك…"></textarea>
      <button class="snd" id="ch-snd">↑</button>
    </div>`);

  $('ch-close').onclick = () => { closeOv(); CH = null; if (STATE.tab === 'ai') vChats(); };
  $('ch-ren').onclick = () => {
    const t = prompt('اسم المحادثة', CH.title);
    if (t && t.trim()) { CH.title = t.trim().slice(0, 60); $('ch-t').textContent = CH.title; persistData(); }
  };
  $('ch-mic').onclick = () => toggleVoiceInput('ch-in');
  $('ch-snd').onclick = () => chSend();
  $('ch-in').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chSend(); } };
  drawCh();
}

function drawCh() {
  const b = $('ch-box');
  if (!b || !CH) return;
  const n = CH.messages.length;
  b.innerHTML = (n
    ? CH.messages.map((m, i) => (m.role === 'user'
        ? `<div class="msg me">${esc(m.content)}</div>`
        : `<div class="am"><span class="mk">✻</span>${md(m.content)}<div class="acts"><button class="c-cp" data-i="${i}">نسخ</button><button class="c-sp" data-i="${i}">🔊 استماع</button>${i === n - 1 ? '<button id="c-reg">↻ إعادة</button>' : ''}</div></div>`)).join('')
    : `<div class="empty" style="padding-top:60px"><span class="mk" style="font-size:44px">✻</span><h2 class="serif" style="margin-top:8px">كيف أساعدك اليوم يا ${esc(STATE.user.name.split(' ')[0])}؟</h2></div>
       <div class="sug">
         <button class="btn g ch-sug" data-q="ساعدني أضع خطة دراسة لهذا الأسبوع">خطة دراسة للأسبوع</button>
         <button class="btn g ch-sug" data-q="كيف أتغلب على التشتت وأركّز أثناء المذاكرة؟">كيف أركّز أثناء المذاكرة؟</button>
       </div>`) + (STATE.aiBusy ? '<div class="typing"><i></i><i></i><i></i></div>' : '');
  b.scrollTop = b.scrollHeight;

  document.querySelectorAll('.ch-sug').forEach((btn) => { btn.onclick = () => chSend(btn.dataset.q); });
  document.querySelectorAll('.c-cp').forEach((btn) => {
    btn.onclick = () => navigator.clipboard?.writeText(CH.messages[Number(btn.dataset.i)].content).then(() => toast('تم النسخ ✓'));
  });
  document.querySelectorAll('.c-sp').forEach((btn) => {
    btn.onclick = () => speakText(CH.messages[Number(btn.dataset.i)].content);
  });
  if ($('c-reg')) {
    $('c-reg').onclick = () => {
      if (STATE.aiBusy) return;
      while (CH.messages.length && CH.messages[CH.messages.length - 1].role === 'assistant') CH.messages.pop();
      const q = CH.messages.pop();
      if (q) chSend(q.content);
    };
  }
}

async function chSend(txt) {
  const inp = $('ch-in');
  const q = txt || (inp ? inp.value.trim() : '');
  if (!q || STATE.aiBusy || !CH) return;
  if (inp) inp.value = '';
  const d = getData();
  if (!d.chats.includes(CH)) d.chats.unshift(CH);
  CH.messages.push({ role: 'user', content: q });
  CH.updated = Date.now();
  STATE.aiBusy = true;
  drawCh();
  const first = CH.messages.length === 1;
  const cur = CH;

  try {
    const sys = `أنت «جامعتي»، مساعد أكاديمي ودود للطالب الجامعي، تتحدث بعربية واضحة ومنظمة وبلا حشو.\n\nمعلومات عن الطالب:\n${buildStudentMemoryPrompt()}`;
    const ans = await callAI({
      task: 'chat',
      messages: [{ role: 'system', content: sys }, ...cur.messages.slice(-14).map((m) => ({ role: m.role, content: m.content }))],
      temperature: 0.45,
    });
    cur.messages.push({ role: 'assistant', content: ans });
    if (first) {
      cur.title = q.slice(0, 40);
      callAI({
        task: 'fast',
        messages: [
          { role: 'system', content: 'اكتب عنواناً من 2 إلى 5 كلمات فقط لهذه المحادثة بلا علامات ترقيم.' },
          { role: 'user', content: `${q}\n${ans.slice(0, 300)}` },
        ],
        temperature: 0.3,
        max_tokens: 40,
      }).then((t) => {
        cur.title = t.replace(/["«»\n]/g, '').trim().slice(0, 40) || cur.title;
        persistData();
        if ($('ch-t') && CH === cur) $('ch-t').textContent = cur.title;
      }).catch(() => {});
    }
  } catch (e) {
    cur.messages.push({ role: 'assistant', content: `❌ ${e.message}` });
  }
  STATE.aiBusy = false;
  cur.updated = Date.now();
  await persistData();
  if (CH === cur) drawCh();
}
