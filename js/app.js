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

/* تسجيل Service Worker لـ PWA */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function () {
    var _hadSw = !!navigator.serviceWorker.controller, _reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (_hadSw && !_reloaded) { _reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
      try { reg.update(); } catch (e) {}
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') { try { reg.update(); } catch (e) {} }
      });
    }).catch(function () {});
  });
}

/* تطبيق الثيم وألوان الأعلى/الأسفل فوراً قبل الرسم */
applyTheme();

/* الإقلاع */
IDB.init().then(function () {
  var cachedUser = lsGet('jmt_user_cache', null);
  if (sb) {
    return sb.auth.getSession().then(function (res) {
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
      if (cachedUser) return finishAuthSession(cachedUser);
      showAuth();
    });
  }
  if (cachedUser) return finishAuthSession(cachedUser);
  showAuth();
});
