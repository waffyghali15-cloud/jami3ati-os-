/* ============================================================================
   نقطة الإقلاع الرئيسية (Bootstrap) + تسجيل Service Worker + المؤقتات
============================================================================ */
var _mainTick = null;
var _fastTick = null;

function updateCountdowns() {
  $$('[data-cd]').forEach(function (e) {
    e.textContent = fullCd(e.getAttribute('data-cd'), e.getAttribute('data-tm'));
  });
}

function startTickers() {
  if (_mainTick) clearInterval(_mainTick);
  _mainTick = setInterval(function () {
    updateCountdowns();
    remTick();
  }, 30000);
  remTick();

  if (_fastTick) clearInterval(_fastTick);
  _fastTick = setInterval(function () {
    try { tmTick(); alTick(); } catch (e) {}
  }, 400);
}

/* تسجيل Service Worker لـ PWA مع إشعار تحديث أنيق أسفل الرأس العلوي دون تغطية الشعار أو البحث */
function _showSwUpdateBanner() {
  if (document.getElementById('jmt-sw-banner')) return;
  var bar = document.createElement('div');
  bar.id = 'jmt-sw-banner';
  bar.className = 'jmt-sw-banner';
  bar.setAttribute('role', 'status');
  bar.innerHTML =
    '<span class="jmt-sw-msg"><i class="jmt-sw-dot" aria-hidden="true"></i>تحديث متاح الآن</span>' +
    '<div class="jmt-sw-acts">' +
      '<button type="button" id="jmt-sw-reload" class="jmt-sw-reload">أعد التحميل</button>' +
      '<button type="button" id="jmt-sw-close" class="jmt-sw-close" aria-label="إغلاق">×</button>' +
    '</div>';
  var tb = document.getElementById('topbar');
  var shell = document.getElementById('app-shell');
  if (tb && tb.parentElement) tb.insertAdjacentElement('afterend', bar);
  else if (shell) shell.insertBefore(bar, shell.firstChild);
  else document.body.appendChild(bar);
  var btn = document.getElementById('jmt-sw-reload');
  if (btn) {
    btn.onclick = function () {
      if (typeof OSKernel !== 'undefined' && OSKernel.SessionJournal) {
        try { OSKernel.SessionJournal.flush(); } catch (e) {}
      }
      location.reload();
    };
  }
  var clsBtn = document.getElementById('jmt-sw-close');
  if (clsBtn) {
    clsBtn.onclick = function () { bar.remove(); };
  }
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () {
    var _hadSw = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!_hadSw) return;
      if (typeof OSKernel !== 'undefined' && OSKernel.SessionJournal) {
        try { OSKernel.SessionJournal.flush(); } catch (e) {}
      }
      window._jmtSwUpdatePending = true;
      if (typeof STATE !== 'undefined' && STATE.user) {
        _showSwUpdateBanner();
        return;
      }
      location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) _showSwUpdateBanner();
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) _showSwUpdateBanner();
        });
      });
      try { reg.update(); } catch (e) {}
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') { try { reg.update(); } catch (e) {} }
      });
    }).catch(function () {});
  });
}

/* تطبيق الثيم وألوان الأعلى/الأسفل فوراً قبل الرسم */
applyTheme();

/* إدارة شاشة الإقلاع ثلاثية الأبعاد (Genesis Splash + Canvas Particles + Burst Zoom) */
var _splashT0 = Date.now();
var _splashClosed = false;
var _splashRaf = null;
var _splashBurst = false;
var _splashPct = 0;
var _splashTarget = 18;
var _spParticles = [];
var _spStages = [
  'جارٍ استدعاء المعمارية الأكاديمية…',
  'جارٍ تهيئة خوارزميات الذاكرة السحابية…',
  'جارٍ ضبط محرك Gemini & FSRS…',
  'جاهز للإقلاع'
];
var _spStageIdx = 0;

function _splashStatus(msg) {
  var el = $('sp-status');
  if (el && msg) el.textContent = msg;
}

function _initSplashCanvas() {
  var cv = $('sp-particles');
  if (!cv || !cv.getContext) return;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var w = window.innerWidth || 390;
  var h = window.innerHeight || 844;
  cv.width = Math.floor(w * dpr);
  cv.height = Math.floor(h * dpr);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  var ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  var count = w >= 1024 ? 68 : 42;
  _spParticles = [];
  for (var i = 0; i < count; i++) {
    var gold = Math.random() > 0.42;
    _spParticles.push({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.9 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.15 - Math.random() * 0.42,
      a: 0.25 + Math.random() * 0.6,
      gold: gold,
      tw: Math.random() * Math.PI * 2
    });
  }

  function frame() {
    var sp = $('jmt-splash');
    if (!sp || !sp.parentNode) { _splashRaf = null; return; }
    ctx.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h * 0.4;
    for (var i = 0; i < _spParticles.length; i++) {
      var p = _spParticles[i];
      p.tw += 0.04;
      if (_splashBurst) {
        var dx = p.x - cx, dy = p.y - cy;
        var dist = Math.max(12, Math.hypot(dx, dy));
        p.x += (dx / dist) * (10 + p.r * 2.2);
        p.y += (dy / dist) * (10 + p.r * 2.2);
        p.a *= 0.94;
      } else {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) { p.y = h + 8; p.x = Math.random() * w; }
        if (p.x < -10) p.x = w + 8;
        if (p.x > w + 10) p.x = -8;
      }
      var alpha = Math.max(0, Math.min(1, p.a * (0.7 + 0.3 * Math.sin(p.tw))));
      ctx.beginPath();
      ctx.fillStyle = p.gold ? ('rgba(231,190,107,' + alpha.toFixed(3) + ')') : ('rgba(138,192,248,' + alpha.toFixed(3) + ')');
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    _splashRaf = window.requestAnimationFrame(frame);
  }
  if (window.requestAnimationFrame) _splashRaf = window.requestAnimationFrame(frame);
}

var _splashTick = setInterval(function () {
  if (_splashClosed && _splashPct >= 100) { clearInterval(_splashTick); return; }
  var elapsed = Date.now() - _splashT0;
  var pace = Math.min(92, Math.round((elapsed / 1850) * 92));
  if (_splashTarget < pace) _splashTarget = pace;
  _splashPct += (_splashTarget - _splashPct) * 0.28 + 0.6;
  if (_splashPct > _splashTarget) _splashPct = _splashTarget;
  if (_splashPct > 100) _splashPct = 100;
  var rounded = Math.round(_splashPct);
  var pEl = $('sp-pct');
  var arcEl = $('sp-arc');
  if (pEl) pEl.textContent = rounded + '%';
  if (arcEl) arcEl.setAttribute('stroke-dashoffset', (220 * (1 - rounded / 100)).toFixed(1));
  var nextStage = rounded >= 95 ? 3 : (rounded >= 62 ? 2 : (rounded >= 30 ? 1 : 0));
  if (nextStage !== _spStageIdx) {
    _spStageIdx = nextStage;
    _splashStatus(_spStages[nextStage]);
  }
}, 45);

function hideSplashScreen() {
  if (_splashClosed) return;
  _splashClosed = true;
  var sp = $('jmt-splash');
  if (!sp) return;
  var wait = Math.max(0, 1900 - (Date.now() - _splashT0));
  setTimeout(function () {
    _splashTarget = 100;
    _splashPct = 100;
    var pEl = $('sp-pct');
    var arcEl = $('sp-arc');
    if (pEl) pEl.textContent = '100%';
    if (arcEl) arcEl.setAttribute('stroke-dashoffset', '0');
    _splashStatus(_spStages[3]);
    setTimeout(function () {
      _splashBurst = true;
      sp.classList.add('is-launching');
      sp.classList.add('is-done');
      setTimeout(function () {
        clearInterval(_splashTick);
        if (_splashRaf && window.cancelAnimationFrame) window.cancelAnimationFrame(_splashRaf);
        if (sp && sp.parentNode) sp.remove();
      }, 780);
    }, 180);
  }, wait);
}
_initSplashCanvas();
setTimeout(hideSplashScreen, 4400);

/* الإقلاع */
_splashStatus(_spStages[0]);
IDB.init().then(function () {
  _splashTarget = Math.max(_splashTarget, 45);
  var cachedUser = lsGet('jmt_user_cache', null);
  _splashStatus(_spStages[1]);
  var isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (sb && !isOffline) {
    var sessionRace = Promise.race([
      sb.auth.getSession(),
      new Promise(function (_, reject) { setTimeout(function () { reject(new Error('SESSION_TIMEOUT')); }, 2500); })
    ]);
    return sessionRace.then(function (res) {
      _splashTarget = Math.max(_splashTarget, 78);
      _splashStatus(_spStages[2]);
      var s = res.data && res.data.session;
      if (s && s.user) {
        var u = s.user, meta = u.user_metadata || {};
        return finishAuthSession({
          id: u.id, email: u.email, name: meta.name || u.email.split('@')[0],
          year: meta.year || '', uni: meta.uni || '', fac: meta.fac || '', maj: meta.maj || '', goal: meta.goal || 85
        });
      }
      if (cachedUser && cachedUser.localOnly) return finishAuthSession(cachedUser);
      showAuth();
    }).catch(function () {
      if (cachedUser) { STATE.syncState = 'offline'; return finishAuthSession(cachedUser); }
      showAuth();
    });
  }
  if (cachedUser) { if (isOffline) STATE.syncState = 'offline'; return finishAuthSession(cachedUser); }
  showAuth();
}).then(hideSplashScreen).catch(hideSplashScreen);
