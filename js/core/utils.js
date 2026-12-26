/* ============================================================================
   الأدوات المشتركة: DOM، تنسيق، تواريخ، Markdown، Toast، نافذة التأكيد، التحميل
============================================================================ */
var $ = function (id) { return document.getElementById(id); };
var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

var weekDays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
var AI_BUSY = false;

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ea(s) {
  return encodeURIComponent(String(s)).replace(/'/g, '%27');
}

function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

function arCount(n, one, two, few, many) {
  var k = Math.abs(Math.floor(Number(n) || 0));
  if (k === 0) return '0 ' + (few || many || one);
  if (k === 1) return one;
  if (k === 2) return two;
  var m = k % 100;
  if (m >= 3 && m <= 10) return k + ' ' + few;
  return k + ' ' + (many || few || one);
}

function shuffle(a) {
  a = a.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function dayK() { return new Date().toDateString(); }

function iso(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function fmtT(s) {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + pad2(s % 60);
}

function fmtDate(d) {
  try { return new Date(d).toLocaleDateString('ar', { year: 'numeric', month: 'short', day: 'numeric' }); }
  catch (e) { return d || ''; }
}

function fmtTime(t) {
  if (!t) return '';
  var p = t.split(':'), h = parseInt(p[0], 10);
  return (h % 12 || 12) + ':' + (p[1] || '00') + ' ' + (h >= 12 ? 'م' : 'ص');
}

function examTs(e) {
  return new Date(e.date + 'T' + (e.time || '09:00') + ':00').getTime();
}

function isUpcoming(e) {
  return examTs(e) + 3 * 3600000 > Date.now();
}

function fullCd(d, t) {
  var diff = new Date(d + 'T' + (t || '09:00') + ':00').getTime() - Date.now();
  if (diff <= 0) return 'حان الوقت!';
  var dd = Math.floor(diff / 86400000);
  var hh = Math.floor((diff % 86400000) / 3600000);
  var mm = Math.floor((diff % 3600000) / 60000);
  if (dd > 0) return 'متبقي ' + dd + ' يوم و ' + hh + ' ساعة';
  if (hh > 0) return 'متبقي ' + hh + ' ساعة و ' + mm + ' دقيقة';
  return 'متبقي ' + mm + ' دقيقة';
}

function fld(label, html) {
  return '<div class="field"><label>' + label + '</label>' + html + '</div>';
}

function md(s) {
  var blocks = [];
  var out = esc(s)
    .replace(/```([\s\S]*?)```/g, function (_, code) {
      blocks.push('<pre>' + code + '</pre>');
      return '\u0000B' + (blocks.length - 1) + '\u0000';
    })
    .replace(/`([^`]+)`/g, function (_, code) {
      blocks.push('<code>' + code + '</code>');
      return '\u0000B' + (blocks.length - 1) + '\u0000';
    })
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,4} (.+)$/gm, '<h4>$1</h4>')
    .replace(/^[-*•] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, function (m) { return '<ul>' + m + '</ul>'; });
  return out.replace(/\u0000B(\d+)\u0000/g, function (_, i) { return blocks[+i]; });
}

/* --- Toast --- */
var _toastTimer = null;
function toast(msg, ms) {
  var e = $('tt');
  if (!e) return;
  e.textContent = msg;
  e.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(function () { e.classList.remove('show'); }, ms || 2800);
}

/* --- نافذة التأكيد المخصّصة (بديل احترافي لـ confirm لتأكيد الخروج والحذف) --- */
var _modalCb = null;
function openConfirmModal(opts) {
  opts = opts || {};
  _modalCb = opts.onConfirm || null;
  var root = $('modal-root');
  if (!root) return;
  root.innerHTML =
    '<div class="modal-backdrop" onclick="if(event.target===this)closeConfirmModal()">' +
      '<div class="modal-card" role="dialog" aria-modal="true">' +
        '<h3>' + esc(opts.title || 'تأكيد') + '</h3>' +
        '<p>' + esc(opts.message || 'هل أنت متأكد من المتابعة؟') + '</p>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn g" onclick="closeConfirmModal()">' + esc(opts.cancelText || 'إلغاء') + '</button>' +
          '<button type="button" class="btn ' + (opts.danger ? 'd' : '') + '" onclick="runConfirmModal()">' + esc(opts.confirmText || 'تأكيد') + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function closeConfirmModal() {
  _modalCb = null;
  var root = $('modal-root');
  if (root) root.innerHTML = '';
}

function runConfirmModal() {
  var fn = _modalCb;
  closeConfirmModal();
  if (typeof fn === 'function') fn();
}

function hasOpenModal() {
  var root = $('modal-root');
  return !!(root && root.innerHTML.trim());
}

/* --- مؤشر التحميل الأوربيتالي ثلاثي الأبعاد الحي الموحّد (#ld / #jmt-live-loader) --- */
function ldShow(title, subtitle) {
  ldHide();
  var e = document.createElement('div');
  e.id = 'ld';
  e.className = 'is-indeterminate ld-spatial';
  e.setAttribute('data-loader', 'jmt-live-loader');
  e.setAttribute('role', 'status');
  e.setAttribute('aria-live', 'polite');
  e.innerHTML =
    '<div class="ld-in" id="jmt-live-loader">' +
      '<div class="ld-ring ld-orbital-stage">' +
        '<div class="ld-orb ld-orb-1" aria-hidden="true"></div>' +
        '<div class="ld-orb ld-orb-2" aria-hidden="true"></div>' +
        '<div class="ld-orb ld-orb-3" aria-hidden="true"></div>' +
        '<svg viewBox="0 0 120 120" aria-hidden="true">' +
          '<defs><linearGradient id="lg" x1="0%" y1="0%" x2="100%" y2="100%">' +
            '<stop offset="0%" stop-color="#fff0bc"/>' +
            '<stop offset="45%" stop-color="#e7be6b"/>' +
            '<stop offset="100%" stop-color="#6da8e4"/>' +
          '</linearGradient></defs>' +
          '<circle cx="60" cy="60" r="52" class="ld-tr"/>' +
          '<circle id="ld-c" cx="60" cy="60" r="52" class="ld-pr" stroke="url(#lg)"/>' +
        '</svg>' +
        '<div class="ld-pc" id="ld-p"><span class="ld-dot-core" aria-hidden="true"></span></div>' +
      '</div>' +
      '<h3 id="ld-t">' + esc(title || 'جارٍ استدعاء المعمارية…') + '</h3>' +
      '<p class="m" id="ld-m">' + esc(subtitle || 'يرجى الانتظار…') + '</p>' +
      '<div class="bar"><i id="ld-b" style="width:0"></i></div>' +
      '<button type="button" class="btn g sm" id="ld-x" style="display:none;margin-top:14px">إلغاء / تخطّي</button>' +
    '</div>';
  ($('app-shell') || document.body).appendChild(e);
}

function ldSet(p, msg) {
  var wrap = $('ld');
  if (p != null && !isNaN(p)) {
    p = Math.max(0, Math.min(100, Number(p)));
    if (wrap) wrap.classList.remove('is-indeterminate');
    var c = $('ld-c');
    if (c) c.style.strokeDashoffset = 327 * (1 - p / 100);
    if ($('ld-p')) $('ld-p').textContent = Math.round(p) + '%';
    if ($('ld-b')) $('ld-b').style.width = p + '%';
  }
  if (msg && $('ld-m')) $('ld-m').textContent = msg;
}

function ldHide() {
  var e = $('ld');
  if (e) e.remove();
}

/* --- تحميل مكتبات خارجية مرة واحدة عند الحاجة --- */
function loadScriptOnce(src, chk) {
  if (chk()) return Promise.resolve();
  return new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = function () { chk() ? res() : rej(new Error('تعذّر تحميل المكتبة')); };
    s.onerror = function () { rej(new Error('تحقق من الاتصال بالإنترنت')); };
    document.head.appendChild(s);
  });
}

/* --- مزامنة ألوان شريط النظام العلوي والسفلي مع الثيم --- */
function syncSystemBarColors() {
  try {
    var cs = getComputedStyle(document.body);
    var barBg = (cs.getPropertyValue('--bar-bg') || '').trim() || '#f1f3f7';
    var meta = $('meta-theme-color');
    if (meta) meta.setAttribute('content', barBg);
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var appleMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleMeta) appleMeta.setAttribute('content', isDark ? 'black-translucent' : 'default');
  } catch (e) {}
}

function applyTheme() {
  var t = localStorage.getItem(JMT_KEYS.theme);
  if (!t) t = (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  try { document.body.setAttribute('data-bg', localStorage.getItem(JMT_KEYS.bg) || ''); } catch (e) {}
  syncSystemBarColors();
}

function toggleTheme() {
  var cur = document.documentElement.getAttribute('data-theme');
  localStorage.setItem(JMT_KEYS.theme, cur === 'dark' ? 'light' : 'dark');
  applyTheme();
  if (typeof render === 'function') render();
}

/* --- أدوات النصوص والمواد المشتركة --- */
function splitPages(t) {
  var ps = String(t || '').split(/\n+/).filter(function (x) { return x.trim(); });
  var out = [], cur = '';
  ps.forEach(function (p) {
    if (cur.length + p.length > 1800 && cur) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + p;
  });
  if (cur) out.push(cur);
  return out.map(function (x, i) { return { n: i + 1, text: x }; });
}

function lecPages(l) {
  if (!l.pages || !l.pages.length) l.pages = splitPages(l.text || '');
  return l.pages;
}

function lecText(l) {
  return lecPages(l).map(function (p) { return p.text; }).join('\n\n');
}

function knownSubjects() {
  var d = getData(), s = {};
  Object.keys(d.subjectMeta || {}).forEach(function (k) { s[k] = 1; });
  d.lectures.forEach(function (l) { if (l.subject) s[l.subject] = 1; });
  d.exams.forEach(function (e) { if (e.subject) s[e.subject] = 1; });
  d.weekly.forEach(function (w) { if (w.subject) s[w.subject] = 1; });
  return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'ar'); });
}

function subjectOptions() {
  return knownSubjects().map(function (x) { return '<option value="' + esc(x) + '">'; }).join('');
}

function notify(t, b) {
  toast('🔔 ' + t + ' — ' + b, 7000);
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    if ('Notification' in window && Notification.permission === 'granted') {
      var o = { body: b, tag: t };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        navigator.serviceWorker.getRegistration().then(function (r) {
          if (r) r.showNotification(t, o);
          else new Notification(t, o);
        }).catch(function () { try { new Notification(t, o); } catch (e) {} });
      } else {
        new Notification(t, o);
      }
    }
  } catch (e) {}
}
