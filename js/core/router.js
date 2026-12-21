/* ============================================================================
   نظام التنقل الموحّد (5 تبويبات) + الشريط العلوي + زر خروج لكل شاشة + تأكيد الخروج
============================================================================ */
var TAB = 'home';
var ACTIVE_TOOL = null; // null = شبكة الأدوات، أو اسم الأداة المفتوحة
var OV_EXIT_GUARD = null; // دالة اختيارية للتحقق قبل إغلاق Overlay (مثلاً أثناء اختبار)

var IC = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  lec: '<path d="M4 4h10a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 20a4 4 0 0 1-4-4"/>',
  ai: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  tools: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  set: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
};

function navSvg(k) {
  return '<svg viewBox="0 0 24 24">' + (IC[k] || '') + '</svg>';
}

var TABS = [
  ['home', 'الرئيسية'],
  ['lec', 'المواد'],
  ['ai', 'المحادثة'],
  ['tools', 'أدواتي'],
  ['set', 'الإعدادات']
];

function renderNav() {
  var nav = $('nav');
  if (!nav) return;
  nav.innerHTML = TABS.map(function (t) {
    return '<button type="button" class="' + (TAB === t[0] ? 'on' : '') + '" onclick="go(\'' + t[0] + '\')">' +
      '<i>' + navSvg(t[0]) + '</i><span>' + t[1] + '</span></button>';
  }).join('');
}

function setTopbar(title, startHtml, endHtml) {
  var tb = $('topbar');
  if (!tb) return;
  $('tb-title').textContent = title || 'جامعتي';
  $('tb-start').innerHTML = startHtml || '';
  $('tb-end').innerHTML = endHtml || '';
}

function openOv(html, exitGuard) {
  OV_EXIT_GUARD = exitGuard || null;
  $('ov').innerHTML = '<div class="ov">' + html + '</div>';
  pushHistoryGuard();
}

function forceCloseOv() {
  OV_EXIT_GUARD = null;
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
  if (!STATE.user) {
    $('topbar').style.display = 'none';
    $('nav').style.display = 'none';
    $('ai-fab').style.display = 'none';
    showAuth();
    return;
  }
  $('topbar').style.display = 'flex';
  $('nav').style.display = 'grid';

  var routes = {
    home: vHome,
    lec: vLectures,
    ai: vChats,
    tools: vToolsHub,
    set: vSettings
  };
  (routes[TAB] || vHome)();
  renderNav();

  var fb = $('ai-fab');
  if (fb) fb.style.display = (TAB === 'home' || TAB === 'ai') ? 'flex' : 'none';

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
