/* ============================================================================
   نظام التنقل الموحّد (5 تبويبات) + الشريط العلوي + زر خروج لكل شاشة + تأكيد الخروج
============================================================================ */
var TAB = 'home';
var ACTIVE_TOOL = null; // null = شبكة الأدوات، أو اسم الأداة المفتوحة
var OV_EXIT_GUARD = null; // دالة اختيارية للتحقق قبل إغلاق Overlay (مثلاً أثناء اختبار)

var IC = {
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/>',
  lec: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M8.5 8h7.5M8.5 12h5.5"/>',
  ai: '<path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3z"/><path d="M18.5 16.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>',
  tools: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  lib: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  set: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'
};

var NAV_OS_ICONS = {
  home: 'brand-logo',
  lec: 'nav-subjects',
  lib: 'nav-library',
  ai: 'nav-assistant',
  tools: 'nav-tools',
  set: 'nav-profile'
};

function navSvg(k, active) {
  if (typeof renderOsIcon === 'function') {
    return renderOsIcon(NAV_OS_ICONS[k] || 'brand-logo', { size: 30, eager: true, cls: active ? 'is-on' : '' });
  }
  var map = {
    home: active ? 'homeActive' : 'home',
    lec: 'subjects',
    lib: 'refs',
    ai: 'assistant',
    tools: 'tools',
    set: 'profile'
  };
  if (typeof uiIcon === 'function') return uiIcon(map[k] || 'home', 20);
  return '<svg viewBox="0 0 24 24">' + (IC[k] || '') + '</svg>';
}

var TABS = [
  ['home', 'المعلّم'],
  ['lec', 'موادي'],
  ['lib', 'المكتبة'],
  ['set', 'حسابي']
];

function renderNav() {
  var nav = $('nav');
  if (!nav) return;
  var brandIc = (typeof renderOsIcon === 'function')
    ? renderOsIcon('brand-logo', { size: 32, eager: true })
    : (typeof uiIcon === 'function' ? uiIcon('assistant', 20) : '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="currentColor"/></svg>');
  var brandHtml =
    '<div class="nav-brand">' +
      '<span class="nav-brand-ic" aria-hidden="true">' + brandIc + '</span>' +
      '<div><b>جامعتي OS</b><small>رفيقك الأكاديمي الذكي</small></div>' +
    '</div>';
  nav.innerHTML = brandHtml + TABS.map(function (t) {
    var on = TAB === t[0];
    return '<button type="button" class="' + (on ? 'on' : '') + '" onclick="go(\'' + t[0] + '\')">' +
      '<i>' + navSvg(t[0], on) + '</i><span>' + t[1] + '</span></button>';
  }).join('');
}

function setTopbar(title, startHtml, endHtml) {
  var tb = $('topbar');
  if (!tb) return;
  var ttlEl = $('tb-title');
  if (ttlEl) {
    if (title === 'جامعتي OS' && typeof renderOsIcon === 'function') {
      ttlEl.innerHTML = '<span class="tb-brand"><span>جامعتي OS</span>' + renderOsIcon('brand-logo', { size: 28, eager: true }) + '</span>';
    } else {
      ttlEl.textContent = title || 'جامعتي';
    }
  }
  $('tb-start').innerHTML = startHtml || '';
  $('tb-end').innerHTML = endHtml || '';
}

function openOv(html, exitGuard) {
  OV_EXIT_GUARD = exitGuard || null;
  $('ov').innerHTML = '<div class="ov">' + html + '</div>';
  pushHistoryGuard();
}

var _unmountHooks = [];
function registerUnmountHook(fn) {
  if (typeof fn !== 'function') return function () {};
  if (_unmountHooks.indexOf(fn) < 0) _unmountHooks.push(fn);
  return function () { unregisterUnmountHook(fn); };
}
function unregisterUnmountHook(fn) {
  var i = _unmountHooks.indexOf(fn);
  if (i >= 0) _unmountHooks.splice(i, 1);
}
function _runUnmountHooks() {
  var snap = _unmountHooks.slice();
  for (var i = 0; i < snap.length; i++) {
    try { snap[i](); } catch (e) {}
  }
}

function forceCloseOv() {
  OV_EXIT_GUARD = null;
  _runUnmountHooks();
  $('ov').innerHTML = '';
  if (typeof stopCam === 'function') stopCam();
  if (typeof stopSpeaking === 'function') stopSpeaking();
  if (typeof vmStop === 'function' && window.VM_ON) vmStop();
  if (typeof pdfCleanup === 'function') pdfCleanup();
}

function closeOv() {
  if (typeof OV_EXIT_GUARD === 'function') {
    var guard = OV_EXIT_GUARD;
    guard(function () { forceCloseOv(); });
    return;
  }
  forceCloseOv();
}

function hasOpenOverlay() {
  var ov = $('ov');
  return !!(ov && ov.innerHTML.trim());
}

function enterApp() {
  $('topbar').style.display = 'flex';
  $('nav').style.display = 'grid';
  TAB = 'home';
  ACTIVE_TOOL = null;
  render();
  if (typeof startTickers === 'function') startTickers();
  pushHistoryGuard();
}

function go(t, toolId) {
  if (typeof QUIZ !== 'undefined' && QUIZ) {
    confirmLeaveQuiz(function () {
      killQuiz();
      _doGo(t, toolId);
    });
    return;
  }
  if (typeof OV_EXIT_GUARD === 'function') {
    var guard = OV_EXIT_GUARD;
    guard(function () { OV_EXIT_GUARD = null; _doGo(t, toolId); });
    return;
  }
  _doGo(t, toolId);
}

function _doGo(t, toolId) {
  _runUnmountHooks();
  if (t === 'lec') {
    if (window.jmtKeep) window.jmtKeep = 0;
    else window.jmtSubjOpen = null;
  }
  if (t === 'tools') {
    ACTIVE_TOOL = toolId || null;
  } else {
    ACTIVE_TOOL = null;
  }
  TAB = t;
  forceCloseOv();
  render();
}

function openTool(toolId) {
  go('tools', toolId);
}

function exitCurrentScreen() {
  if (hasOpenModal()) { closeConfirmModal(); return; }
  if (window.VM_ON && typeof vmStop === 'function') { vmStop(); return; }
  if (hasOpenOverlay()) { closeOv(); return; }
  if (TAB === 'home' && typeof window.tsIsInStage === 'function' && window.tsIsInStage() && typeof window.tsExitStage === 'function') {
    window.tsExitStage();
    return;
  }
  if (typeof QUIZ !== 'undefined' && QUIZ) {
    confirmLeaveQuiz(function () { killQuiz(); go('tools', 'tests'); });
    return;
  }
  if (TAB === 'lec' && window.jmtSubjOpen !== null) {
    window.jmtSubjOpen = null;
    render();
    return;
  }
  if (TAB === 'tools' && ACTIVE_TOOL) {
    ACTIVE_TOOL = null;
    render();
    return;
  }
  if (TAB !== 'home') {
    go('home');
    return;
  }
  requestAppExit();
}

function render() {
  var vw = $('view');
  if (!STATE.user) {
    $('topbar').style.display = 'none';
    $('nav').style.display = 'none';
    $('ai-fab').style.display = 'none';
    if (vw) vw.classList.add('auth-mode');
    showAuth();
    return;
  }
  if (vw) vw.classList.remove('auth-mode');
  $('topbar').style.display = 'flex';
  $('nav').style.display = 'grid';

  var routes = {
    home: vHome,
    lec: vLectures,
    lib: function () { setTopbar('المكتبة الأكاديمية', (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml("go('home')", 'المعلّم') : '')); if (typeof cRefs === 'function') cRefs(); },
    ai: vChats,
    tools: vToolsHub,
    set: vSettings
  };
  (routes[TAB] || vHome)();
  renderNav();

  var fb = $('ai-fab');
  if (fb) fb.style.display = (TAB === 'ai') ? 'flex' : 'none';

  $('view').scrollTop = 0;
  if (typeof updateCountdowns === 'function') updateCountdowns();
}

/* --- تأكيد الخروج من التطبيق (زر علوي + زر الرجوع في أندرويد) --- */
var _exiting = false, _gestureArmed = false, _depth = 0;
function pushHistoryGuard(fromGesture) {
  if (_exiting) return;
  if (_depth > 0 && (!fromGesture || _gestureArmed)) return;
  try {
    history.pushState({ jmt: 1, d: _depth + 1 }, '', '#app');
    _depth++;
    if (fromGesture) _gestureArmed = true;
  } catch (e) {}
}
document.addEventListener('click', function () {
  if (typeof STATE !== 'undefined' && STATE.user && !_exiting && !_gestureArmed && !hasOpenModal()) {
    pushHistoryGuard(true);
  }
});
function requestAppExit() {
  openConfirmModal({
    title: 'تأكيد الخروج',
    message: 'هل تريد الخروج من التطبيق؟',
    confirmText: 'خروج',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      _exiting = true;
      forceCloseOv();
      var b = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) || navigator.app || window.Android || window.App;
      if (b && b.exitApp) return b.exitApp();
      if (b && b.finish) return b.finish();
      try { window.close(); } catch (e) {}
      var steps = Math.max(1, _depth);
      _depth = 0;
      try { history.go(-(steps + 1)); } catch (e) {}
      setTimeout(function () {
        if (!document.hidden) {
          try { history.go(-steps); } catch (e) {}
          try { window.close(); } catch (e) {}
        }
      }, 150);
    }
  });
}
window.addEventListener('popstate', function (e) {
  _depth = (e && e.state && e.state.d) ? e.state.d : 0;
  _gestureArmed = false;
  if (!STATE.user || _exiting) return;
  exitCurrentScreen();
  if (!_exiting) pushHistoryGuard(false);
});
