import { $, $$, fullCd } from './utils.js';
import { STATE } from './store.js';
import { closeOv } from '../ui/components.js';
import { showAuth } from '../modules/auth/auth.view.js';
import { vHome } from '../modules/home/home.view.js';
import { vLectures } from '../modules/lectures/lectures.view.js';
import { vLife, remTick } from '../modules/life/life.view.js';
import { vTests, killQuiz } from '../modules/tests/tests.view.js';
import { vChats, newChat } from '../modules/chat/chat.view.js';
import { vProfile } from '../modules/profile/profile.view.js';

const IC = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  lec: '<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 20a4 4 0 0 1-4-4"/>',
  life: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  test: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  ai: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24">${IC[k]}</svg>`;

const TABS = [
  ['home', svg('home'), 'الرئيسية'],
  ['lec', svg('lec'), 'المحاضرات'],
  ['life', svg('life'), 'حياتي'],
  ['test', svg('test'), 'اختبار'],
  ['ai', svg('ai'), 'المحادثات'],
  ['me', svg('me'), 'حسابي'],
];

let tick = null;

export function updateCountdowns() {
  $$('[data-cd]').forEach((e) => {
    e.textContent = fullCd(e.getAttribute('data-cd'), e.getAttribute('data-tm'));
  });
}

export function renderNav() {
  $('nav').innerHTML = TABS.map(
    (t) => `<button class="${STATE.tab === t[0] ? 'on' : ''}" data-tab="${t[0]}"><i>${t[1]}</i>${t[2]}</button>`
  ).join('');
  document.querySelectorAll('#nav button').forEach((btn) => {
    btn.onclick = () => go(btn.dataset.tab);
  });
}

export function enterApp() {
  $('nav').style.display = 'flex';
  $('ai-fab').style.display = 'flex';
  $('ai-fab').onclick = () => newChat();
  STATE.tab = 'home';
  render();
  if (tick) clearInterval(tick);
  tick = setInterval(() => { updateCountdowns(); remTick(); }, 30000);
  remTick();
}

export function go(t) {
  killQuiz();
  STATE.tab = t;
  closeOv();
  render();
}

export function render() {
  if (!STATE.user) { showAuth(); return; }
  ({ home: vHome, lec: vLectures, life: vLife, test: vTests, ai: vChats, me: vProfile })[STATE.tab]();
  renderNav();
  $('ai-fab').style.display = STATE.tab === 'home' || STATE.tab === 'ai' ? 'flex' : 'none';
  $('view').scrollTop = 0;
  updateCountdowns();
}
