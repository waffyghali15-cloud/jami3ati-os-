import { $, esc } from '../core/utils.js';
import { stopSpeaking } from '../services/voice.service.js';

let toastTimer = null;
let onOverlayClose = null;

export function setOverlayCloseHandler(fn) {
  onOverlayClose = fn;
}

export function toast(msg, ms = 2800) {
  const el = $('tt');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function openOv(html) {
  $('ov').innerHTML = `<div class="ov">${html}</div>`;
}

export function closeOv() {
  $('ov').innerHTML = '';
  stopSpeaking();
  if (onOverlayClose) onOverlayClose();
}

export function ldShow(title) {
  ldHide();
  const el = document.createElement('div');
  el.id = 'ld';
  el.innerHTML = `
    <div class="ld-in">
      <div class="ld-ring">
        <svg viewBox="0 0 120 120">
          <defs><linearGradient id="lg" x1="0" x2="1"><stop offset="0" stop-color="#f0b393"/><stop offset="1" stop-color="#c6613f"/></linearGradient></defs>
          <circle cx="60" cy="60" r="52" class="ld-tr"/>
          <circle id="ld-c" cx="60" cy="60" r="52" class="ld-pr" stroke="url(#lg)"/>
        </svg>
        <div class="ld-orb"><i></i><i></i><i></i></div>
        <div class="ld-pc" id="ld-p">0%</div>
      </div>
      <h3 id="ld-t" style="margin:0 0 6px">${esc(title)}</h3>
      <p class="m" id="ld-m">يرجى الانتظار…</p>
      <div class="bar"><i id="ld-b" style="width:0"></i></div>
      <button class="btn g sm" id="ld-x" style="display:none;margin-top:16px">تخطّي</button>
    </div>`;
  document.querySelector('.phone').appendChild(el);
}

export function ldSet(percent, message) {
  if (percent != null) {
    const p = Math.max(0, Math.min(100, percent));
    const c = $('ld-c');
    if (c) c.style.strokeDashoffset = 327 * (1 - p / 100);
    if ($('ld-p')) $('ld-p').textContent = `${Math.round(p)}%`;
    if ($('ld-b')) $('ld-b').style.width = `${p}%`;
  }
  if (message && $('ld-m')) $('ld-m').textContent = message;
}

export function ldHide() {
  const el = $('ld');
  if (el) el.remove();
}

export function applyTheme() {
  let t = localStorage.getItem('jmt_theme');
  if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
}

export function toggleTheme(rerender) {
  const cur = document.documentElement.getAttribute('data-theme');
  localStorage.setItem('jmt_theme', cur === 'dark' ? 'light' : 'dark');
  applyTheme();
  if (rerender) rerender();
}
