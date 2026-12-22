/* ============================================================================
   المنبّه الذكي المتطوّر (Jami3ati Alarm Engine v62)
   - إشعارات الجوال الحقيقية (Service Worker showNotification + أزرار غفوة/إيقاف)
   - دعم Notification Triggers المجدولة على المتصفحات الداعمة + Wake Lock
   - 6 نغمات مركّبة عبر Web Audio API أوفلاين بالكامل + رفع صوت تدريجي (Fade-in)
   - أنماط اهتزاز متعدّدة + نطق صوتي صباحي عبر Gemini 3.8 TTS أو صوت المتصفح
   - تكرار مرن مع اختيار أيام الأسبوع + تحديات استيقاظ ذكية لمنع العودة للنوم
   - وضع القيلولة والمؤقّت السريع + وضع السرير الليلي (OLED) + تصدير .ics لتقويم الجوال
   - متوافق 100% مع المنبّهات السابقة ومزامنة sync-engine.js (JMT_AL)
============================================================================ */
var AL_DAYS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
var AL_DAYS_FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

var AL_CATS = {
  wake:   { label: 'استيقاظ',  ic: '☀️' },
  study:  { label: 'مذاكرة',   ic: '📚' },
  exam:   { label: 'امتحان',   ic: '🎓' },
  nap:    { label: 'قيلولة',   ic: '😴' },
  break:  { label: 'استراحة',  ic: '☕' },
  prayer: { label: 'تذكير',    ic: '🔔' }
};

var AL_TONES = {
  sunrise: { label: 'فجر هادئ (تدرّج ناعم)' },
  chime:   { label: 'أجراس كريستال' },
  pulse:   { label: 'نبض رقمي حديث' },
  radar:   { label: 'رادار قوي (للمستغرقين)' },
  zen:     { label: 'تأمل وأمواج' },
  classic: { label: 'كلاسيك جامعي' }
};

var AL_VIBES = {
  heartbeat: { label: 'نبض متدرّج', pattern: [260, 140, 180, 500] },
  strong:    { label: 'قوي ومتواصل', pattern: [600, 180, 600, 180] },
  soft:      { label: 'لطيف وقصير', pattern: [160, 320, 160, 600] },
  sos:       { label: 'طارئ (امتحان)', pattern: [180, 100, 180, 100, 180, 220, 420, 120, 420] },
  off:       { label: 'بدون اهتزاز', pattern: [] }
};

var AL_CHALLENGES = {
  none: { label: 'بدون تحدٍ (إيقاف مباشر)' },
  math: { label: 'مسألة رياضيات' },
  type: { label: 'كتابة عبارة تركيز' },
  tap:  { label: 'سلسلة نقرات متتالية' },
  card: { label: 'إجابة بطاقة مراجعة FSRS' }
};

var AL_PHRASES = [
  'صباح الهمة والنجاح',
  'مستقبلي يستحق الاستيقاظ الآن',
  'ساعة دراسة صباحية تصنع الفرق',
  'أنا جاهز ليوم مثمر'
];

var _alUI = { tab: 'list', editId: null, clockTimer: null, nightTimer: null };
var _alRingState = {
  active: false,
  alarm: null,
  interval: null,
  autoStop: null,
  startedAt: 0,
  wakeLock: null,
  challengeData: null,
  challengeSolved: false,
  previewStop: null
};
var _alNightLock = null;
var _alSwBound = false;

/* --- 1. التطبيع والحسابات الدقيقة (مختبرة في verify.mjs) --- */
function alNormalize(a) {
  a = a || {};
  var r = a.r || (a.q ? 'quick' : 'once');
  var days;
  if (Array.isArray(a.days) && a.days.length) {
    days = a.days.map(function (x) { return parseInt(x, 10); }).filter(function (x) { return x >= 0 && x <= 6; });
    days = days.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).sort();
  } else if (r === 'daily') {
    days = [0, 1, 2, 3, 4, 5, 6];
  } else if (r === 'study') {
    days = [0, 1, 2, 3, 4];
  } else if (r === 'weekend') {
    days = [5, 6];
  } else {
    days = [];
  }
  return {
    id: String(a.id || (typeof uid === 'function' ? uid() : ('al_' + Date.now()))),
    t: /^\d{2}:\d{2}$/.test(a.t || '') ? a.t : '07:00',
    l: String(a.l || 'منبّه جامعي').trim(),
    r: r,
    days: days,
    on: a.on ? 1 : 0,
    q: a.q ? 1 : 0,
    at: a.at ? Number(a.at) : 0,
    last: String(a.last || ''),
    lastFiredAt: Number(a.lastFiredAt) || 0,
    cat: AL_CATS[a.cat] ? a.cat : (a.q ? 'nap' : 'wake'),
    tone: AL_TONES[a.tone] ? a.tone : 'sunrise',
    gradual: a.gradual === false ? false : true,
    vol: Math.max(0.2, Math.min(1.0, Number(a.vol) || 0.9)),
    vibe: AL_VIBES[a.vibe] ? a.vibe : 'heartbeat',
    snoozeMin: [5, 10, 15, 20].indexOf(Number(a.snoozeMin)) > -1 ? Number(a.snoozeMin) : 5,
    maxSnooze: a.maxSnooze != null ? Math.max(0, Math.min(5, parseInt(a.maxSnooze, 10) || 0)) : 3,
    snoozeCount: Math.max(0, parseInt(a.snoozeCount, 10) || 0),
    challenge: AL_CHALLENGES[a.challenge] ? a.challenge : 'none',
    challengeLvl: Math.max(1, Math.min(3, parseInt(a.challengeLvl, 10) || 1)),
    speak: !!a.speak
  };
}

function alLoad() {
  var raw = (typeof userLsGet === 'function') ? userLsGet('JMT_AL', []) : [];
  if (!Array.isArray(raw)) return [];
  return raw.map(alNormalize);
}

function alSave(list) {
  var normList = (list || []).map(alNormalize);
  if (typeof userLsSet === 'function') userLsSet('JMT_AL', normList);
  alSyncScheduledNotifications(normList);
  if (typeof persistData === 'function' && typeof STATE !== 'undefined' && STATE.user) {
    try { persistData(); } catch (e) {}
  }
}

function alMmss2(ts) {
  var d = new Date(ts);
  var h = d.getHours(), m = d.getMinutes();
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

function alNextOccurrence(a, nowMs) {
  a = alNormalize(a);
  if (!a.on) return null;
  var now = nowMs != null ? nowMs : Date.now();
  if (a.q && a.at) return a.at >= now - 60000 ? a.at : null;

  var parts = a.t.split(':');
  var hh = parseInt(parts[0], 10) || 0;
  var mm = parseInt(parts[1], 10) || 0;
  var allowed = (a.r === 'once' || !a.days.length) ? null : a.days;

  for (var dOff = 0; dOff <= 7; dOff++) {
    var cand = new Date(now);
    cand.setSeconds(0, 0);
    cand.setDate(cand.getDate() + dOff);
    cand.setHours(hh, mm, 0, 0);
    var ts = cand.getTime();
    if (ts <= now) continue;
    if (!allowed || allowed.indexOf(cand.getDay()) > -1) return ts;
  }
  return null;
}

function alFormatRemaining(targetMs, nowMs) {
  if (!targetMs) return '';
  var diff = targetMs - (nowMs != null ? nowMs : Date.now());
  if (diff <= 0) return 'الآن';
  var totalMin = Math.ceil(diff / 60000);
  if (totalMin < 1) return 'أقل من دقيقة';
  var dd = Math.floor(totalMin / 1440);
  var hh = Math.floor((totalMin % 1440) / 60);
  var mm = totalMin % 60;
  var parts = [];
  if (dd > 0) parts.push(dd === 1 ? 'يوم' : dd === 2 ? 'يومين' : dd + ' أيام');
  if (hh > 0) parts.push(hh + ' س');
  if (mm > 0 && dd === 0) parts.push(mm + ' د');
  return 'بعد ' + parts.join(' و ');
}

function alRepeatLabel(a) {
  a = alNormalize(a);
  if (a.q) return 'مؤقّت سريع';
  if (a.r === 'once') return 'مرة واحدة';
  if (a.r === 'daily' || a.days.length === 7) return 'يومياً';
  if (a.r === 'study' || a.days.join(',') === '0,1,2,3,4') return 'أيام الدراسة (أحد–خميس)';
  if (a.r === 'weekend' || a.days.join(',') === '5,6') return 'عطلة الأسبوع (جمعة–سبت)';
  return a.days.map(function (d) { return AL_DAYS[d]; }).join(' · ');
}

function alShouldFire(a, nowMs) {
  a = alNormalize(a);
  if (!a.on) return false;
  var now = nowMs != null ? nowMs : Date.now();
  /* منع التكرار داخل نفس الدقيقة */
  if (a.lastFiredAt && now - a.lastFiredAt < 65000) return false;

  if (a.q && a.at) {
    /* سماحية حتى 15 دقيقة إذا كان الجوال في وضع السكون */
    return now >= a.at && now <= a.at + 15 * 60000;
  }
  var n = new Date(now);
  var hm = alMmss2(now);
  if (a.t !== hm) return false;
  if (a.r !== 'once' && a.days.length && a.days.indexOf(n.getDay()) === -1) return false;
  return true;
}

function alGenMathChallenge(lvl) {
  var L = Math.max(1, Math.min(3, parseInt(lvl, 10) || 1));
  var a, b, c, text, ans;
  if (L === 1) {
    a = 12 + Math.floor(Math.random() * 35);
    b = 7 + Math.floor(Math.random() * 28);
    text = a + ' + ' + b + ' = ؟';
    ans = a + b;
  } else if (L === 2) {
    a = 6 + Math.floor(Math.random() * 9);
    b = 4 + Math.floor(Math.random() * 9);
    c = 5 + Math.floor(Math.random() * 20);
    text = '(' + a + ' × ' + b + ') + ' + c + ' = ؟';
    ans = a * b + c;
  } else {
    a = 11 + Math.floor(Math.random() * 14);
    b = 6 + Math.floor(Math.random() * 8);
    c = 15 + Math.floor(Math.random() * 30);
    text = '(' + a + ' × ' + b + ') − ' + c + ' = ؟';
    ans = a * b - c;
  }
  return { kind: 'math', text: text, answer: String(ans) };
}

/* تصدير المنبه كملف .ics رسمي (VALARM) لإضافته لتقويم/منبّه الجوال الأصلي */
function alBuildIcs(a) {
  a = alNormalize(a);
  var next = alNextOccurrence(a, Date.now()) || (Date.now() + 3600000);
  var dt = new Date(next);
  function f(n) { return n < 10 ? '0' + n : '' + n; }
  var stamp = function (d) {
    return d.getUTCFullYear() + f(d.getUTCMonth() + 1) + f(d.getUTCDate()) + 'T' +
      f(d.getUTCHours()) + f(d.getUTCMinutes()) + f(d.getUTCSeconds()) + 'Z';
  };
  var local = dt.getFullYear() + f(dt.getMonth() + 1) + f(dt.getDate()) + 'T' + f(dt.getHours()) + f(dt.getMinutes()) + '00';
  var endDt = new Date(dt.getTime() + 10 * 60000);
  var localEnd = endDt.getFullYear() + f(endDt.getMonth() + 1) + f(endDt.getDate()) + 'T' + f(endDt.getHours()) + f(endDt.getMinutes()) + '00';
  var icsDays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  var rrule = '';
  if (!a.q && a.r !== 'once' && a.days.length) {
    rrule = a.days.length === 7
      ? 'RRULE:FREQ=DAILY'
      : 'RRULE:FREQ=WEEKLY;BYDAY=' + a.days.map(function (d) { return icsDays[d]; }).join(',');
  }
  var cleanLbl = String(a.l || 'منبه جامعتي').replace(/[\r\n;,]/g, ' ');
  var lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jami3ati OS//Modern Alarm v62//AR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + a.id + '@jami3ati.os',
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + local,
    'DTEND:' + localEnd,
    'SUMMARY:' + cleanLbl,
    'DESCRIPTION:منبّه مُصدّر من جامعتي OS'
  ];
  if (rrule) lines.push(rrule);
  lines.push(
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    'DESCRIPTION:' + cleanLbl,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );
  return lines.join('\r\n');
}

/* --- 2. محرك النغمات المركّبة عبر Web Audio API (أوفلاين بالكامل) --- */
function _alNote(ctx, freq, start, dur, type, gainPeak) {
  var o = ctx.createOscillator();
  var g = ctx.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(Math.max(0.001, gainPeak), start + Math.min(0.04, dur * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(start);
  o.stop(start + dur + 0.04);
}

function alPlayToneBurst(toneId, volScale) {
  var ctx = (typeof getAudioCtx === 'function') ? getAudioCtx() : null;
  if (!ctx) return;
  var t = ctx.currentTime + 0.02;
  var v = Math.max(0.04, Math.min(0.85, Number(volScale) || 0.6));

  if (toneId === 'chime') {
    [587.33, 880, 1174.66, 1318.5].forEach(function (f, i) {
      _alNote(ctx, f, t + i * 0.19, 0.72, 'sine', v * 0.55);
      _alNote(ctx, f * 2, t + i * 0.19, 0.35, 'triangle', v * 0.18);
    });
  } else if (toneId === 'pulse') {
    [523.25, 659.25, 783.99, 1046.5, 783.99].forEach(function (f, i) {
      _alNote(ctx, f, t + i * 0.14, 0.19, 'triangle', v * 0.65);
    });
  } else if (toneId === 'radar') {
    for (var r = 0; r < 4; r++) {
      _alNote(ctx, 1046.5, t + r * 0.22, 0.11, 'square', v * 0.32);
      _alNote(ctx, 1396.9, t + r * 0.22 + 0.09, 0.09, 'sawtooth', v * 0.24);
    }
  } else if (toneId === 'zen') {
    _alNote(ctx, 261.63, t, 1.35, 'sine', v * 0.48);
    _alNote(ctx, 392.00, t + 0.08, 1.25, 'sine', v * 0.36);
    _alNote(ctx, 523.25, t + 0.22, 1.15, 'sine', v * 0.28);
  } else if (toneId === 'classic') {
    [880, 880, 1174.66].forEach(function (f, i) {
      _alNote(ctx, f, t + i * 0.24, 0.15, 'sine', v * 0.68);
    });
  } else {
    /* sunrise (الافتراضي): نغمة فجر دافئة متصاعدة */
    [392.00, 493.88, 587.33, 739.99, 783.99].forEach(function (f, i) {
      _alNote(ctx, f, t + i * 0.2, 0.85, 'sine', v * 0.52);
    });
  }
}

function alPreviewTone(toneId, vol) {
  if (_alRingState.previewStop) { clearInterval(_alRingState.previewStop); _alRingState.previewStop = null; }
  alPlayToneBurst(toneId, vol != null ? vol : 0.7);
  if (typeof toast === 'function') toast('🔊 تجربة نغمة: ' + ((AL_TONES[toneId] && AL_TONES[toneId].label) || toneId), 1800);
}

/* --- 3. إشعارات الجوال الحقيقية + Service Worker + Wake Lock --- */
function alNotifPermission() {
  try { return (typeof Notification !== 'undefined' && Notification.permission) || 'unsupported'; }
  catch (e) { return 'unsupported'; }
}

function alRequestNotif() {
  if (typeof Notification === 'undefined') return toast('هذا المتصفح لا يدعم إشعارات الجوال');
  Notification.requestPermission().then(function (perm) {
    if (perm === 'granted') {
      toast('✅ تم تفعيل إشعارات الجوال للمنبّه!');
      alSyncScheduledNotifications(alLoad());
      alSendTestNotification(true);
    } else if (perm === 'denied') {
      toast('⚠ تم رفض الإشعارات — يمكنك تفعيلها من إعدادات المتصفح');
    }
    if (TAB === 'tools' && ACTIVE_TOOL === 'alarm') cAlarm();
  }).catch(function () {});
}

function alBuildNotifOptions(a) {
  var vb = AL_VIBES[a.vibe] ? AL_VIBES[a.vibe].pattern : [260, 140, 180, 500];
  var opts = {
    body: (AL_CATS[a.cat] ? AL_CATS[a.cat].ic + ' ' : '') + alMmss2(Date.now()) + ' · ' + alRepeatLabel(a),
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'jmt-alarm-' + a.id,
    renotify: true,
    requireInteraction: true,
    silent: false,
    data: { id: a.id, snoozeMin: a.snoozeMin || 5, label: a.l },
    actions: [
      { action: 'snooze', title: '💤 غفوة ' + (a.snoozeMin || 5) + ' د' },
      { action: 'dismiss', title: '✕ إيقاف المنبه' }
    ]
  };
  if (vb && vb.length) opts.vibrate = vb;
  return opts;
}

function alDispatchNotification(title, opts, msgType, atMs) {
  try {
    if (alNotifPermission() !== 'granted') return;
    if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) { try { new Notification(title, { body: opts.body, icon: opts.icon, tag: opts.tag }); } catch (e) {} return; }
        if (msgType === 'schedule' && atMs && reg.active) {
          reg.active.postMessage({ type: 'JMT_SCHEDULE_NOTIFICATION', title: title, at: atMs, options: opts });
        } else if (reg.showNotification) {
          reg.showNotification(title, opts).catch(function () {
            try { new Notification(title, { body: opts.body, icon: opts.icon, tag: opts.tag }); } catch (e) {}
          });
        }
      }).catch(function () {});
    } else if (typeof Notification !== 'undefined') {
      new Notification(title, { body: opts.body, icon: opts.icon, tag: opts.tag });
    }
  } catch (e) {}
}

function alSyncScheduledNotifications(list) {
  if (alNotifPermission() !== 'granted') return;
  if (typeof navigator === 'undefined' || !navigator.serviceWorker || !navigator.serviceWorker.getRegistration) return;
  if (typeof TimestampTrigger === 'undefined') return; /* جدولة نظام Chrome فقط عند دعمها */
  navigator.serviceWorker.getRegistration().then(function (reg) {
    if (!reg || !reg.active) return;
    (list || []).forEach(function (a) {
      var tag = 'jmt-alarm-' + a.id;
      reg.active.postMessage({ type: 'JMT_CANCEL_NOTIFICATION', tag: tag });
      var next = alNextOccurrence(a, Date.now());
      if (a.on && next) {
        var opts = alBuildNotifOptions(a);
        opts.body = (AL_CATS[a.cat] ? AL_CATS[a.cat].ic + ' ' : '') + 'موعد المنبّه: ' + (a.q ? alMmss2(a.at) : a.t);
        reg.active.postMessage({
          type: 'JMT_SCHEDULE_NOTIFICATION',
          title: '⏰ ' + a.l,
          at: next,
          options: opts
        });
      }
    });
  }).catch(function () {});
}

function alSendTestNotification(silent) {
  var perm = alNotifPermission();
  if (perm === 'default') { alRequestNotif(); return; }
  if (perm !== 'granted') {
    if (!silent) toast('⚠ فعّل إذن إشعارات المتصفح أولاً لتجربة إشعار الجوال');
    alPreviewTone('sunrise', 0.7);
    return;
  }
  alPreviewTone('sunrise', 0.65);
  try { if (navigator.vibrate) navigator.vibrate([180, 100, 180]); } catch (e) {}
  alDispatchNotification('⏰ تجربة منبّه جامعتي OS', {
    body: 'إشعارات الجوال تعمل بنجاح! يمكنك الضغط على «غفوة» أو «إيقاف» من الإشعار.',
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'jmt-alarm-test',
    renotify: true,
    data: { id: '__test__', snoozeMin: 5, label: 'تجربة' },
    actions: [
      { action: 'snooze', title: '💤 غفوة 5 د' },
      { action: 'dismiss', title: '✕ إغلاق' }
    ]
  });
  if (!silent) toast('تم إرسال إشعار تجريبي إلى شريط إشعارات الجوال ✓');
}

function alBindSwListener() {
  if (_alSwBound || typeof navigator === 'undefined' || !navigator.serviceWorker || !navigator.serviceWorker.addEventListener) return;
  _alSwBound = true;
  navigator.serviceWorker.addEventListener('message', function (ev) {
    var msg = ev.data || {};
    if (msg.type !== 'JMT_ALARM_ACTION') return;
    if (msg.id === '__test__') {
      toast(msg.action === 'snooze' ? 'تم التقاط زر «غفوة» من الإشعار ✓' : 'تم التقاط زر «إيقاف» من الإشعار ✓');
      return;
    }
    if (msg.action === 'snooze') alStop(true, msg.snoozeMin);
    else if (msg.action === 'dismiss') alForceStop();
    else if (msg.action === 'open' && !_alRingState.active && msg.id) {
      var found = alLoad().find(function (x) { return x.id === msg.id; });
      if (found) alRing(found);
    }
  });
}

async function _alRequestWakeLock() {
  try {
    if (typeof navigator !== 'undefined' && navigator.wakeLock && navigator.wakeLock.request) {
      return await navigator.wakeLock.request('screen');
    }
  } catch (e) {}
  return null;
}

/* --- 4. واجهة المنبّه الفاخرة (ساعة حية + قائمة + مؤقّت/قيلولة + محرّر) --- */
function _alClearUiTimers() {
  if (_alUI.clockTimer) { clearInterval(_alUI.clockTimer); _alUI.clockTimer = null; }
}

function cAlarm() {
  alBindSwListener();
  _alClearUiTimers();
  var box = $('jt-b') || $('view');
  if (!box) return;

  var AL = alLoad();
  var perm = alNotifPermission();
  var now = Date.now();
  var nextAlarm = null, nextTs = Infinity;
  AL.forEach(function (a) {
    var nt = alNextOccurrence(a, now);
    if (nt && nt < nextTs) { nextTs = nt; nextAlarm = a; }
  });

  var clockNow = new Date(now);
  var hStr = pad2(clockNow.getHours()) + ':' + pad2(clockNow.getMinutes());
  var sStr = pad2(clockNow.getSeconds());
  var dateStr = clockNow.toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' });

  var notifBar = perm === 'granted'
    ? '<div class="al-notif ok"><span><i class="sdot"></i> إشعارات الجوال مفعّلة مع أزرار غفوة وإيقاف</span><button type="button" class="pill" onclick="alSendTestNotification()">تجربة</button></div>'
    : perm === 'denied'
      ? '<div class="al-notif bad"><span>⚠ الإشعارات محظورة من المتصفح — اسمح بها من إعدادات الموقع</span><button type="button" class="pill" onclick="alPreviewTone(\'sunrise\',0.7)">صوت</button></div>'
      : '<div class="al-notif warn"><span>فعّل إشعارات الجوال لتظهر لك شاشة التنبيه وأزرار الغفوة</span><button type="button" class="btn sm" onclick="alRequestNotif()">تفعيل</button></div>';

  var seg =
    '<div class="seg">' +
      '<button type="button" class="' + (_alUI.tab === 'list' ? 'on' : '') + '" onclick="_alUI.tab=\'list\';cAlarm()">المنبّهات (' + AL.length + ')</button>' +
      '<button type="button" class="' + (_alUI.tab === 'nap' ? 'on' : '') + '" onclick="_alUI.tab=\'nap\';cAlarm()">قيلولة ومؤقّت سريع</button>' +
    '</div>';

  var body = '';
  if (_alUI.tab === 'nap') {
    var presets = [
      { m: 5,  title: '5 دقائق',  sub: 'تذكير فوري' },
      { m: 10, title: '10 دقائق', sub: 'استراحة قصيرة' },
      { m: 15, title: '15 دقيقة', sub: 'شحن نشاط' },
      { m: 20, title: '20 دقيقة', sub: 'قيلولة الطاقة المثالية' },
      { m: 30, title: '30 دقيقة', sub: 'استراحة غداء' },
      { m: 45, title: '45 دقيقة', sub: 'جلسة تركيز عميقة' },
      { m: 60, title: 'ساعة',     sub: 'مراجعة مكثّفة' },
      { m: 90, title: '90 دقيقة', sub: 'دورة نوم كاملة' }
    ];
    body =
      '<div class="al-nap-grid">' +
        presets.map(function (p) {
          return '<button type="button" class="al-nap-tile" onclick="alQuick(' + p.m + ',\'' + p.title + '\')">' +
            '<b>' + p.title + '</b><small>' + p.sub + '</small></button>';
        }).join('') +
      '</div>' +
      '<div class="card" style="margin-top:10px">' +
        '<b style="display:block;margin-bottom:8px">مؤقّت مخصّص بالدقائق</b>' +
        '<div class="row">' +
          '<input class="in" type="number" id="al-qmin" min="1" max="720" value="25" placeholder="عدد الدقائق">' +
          '<button type="button" class="btn" onclick="alQuickCustom()">ضبط الآن</button>' +
        '</div>' +
      '</div>';
  } else {
    var sorted = AL.slice().sort(function (a, b) {
      if (a.on !== b.on) return b.on - a.on;
      var na = alNextOccurrence(a, now) || Infinity;
      var nb = alNextOccurrence(b, now) || Infinity;
      return na - nb;
    });
    body =
      '<button type="button" class="btn" style="margin-bottom:12px" onclick="alOpenEditor()">＋ إضافة منبّه جديد</button>' +
      (sorted.length
        ? sorted.map(function (a) {
            var nt = alNextOccurrence(a, now);
            var catIc = (AL_CATS[a.cat] && AL_CATS[a.cat].ic) || '⏰';
            var toneLb = (AL_TONES[a.tone] && AL_TONES[a.tone].label.split(' ')[0]) || '';
            var chLb = a.challenge !== 'none' ? (AL_CHALLENGES[a.challenge] && AL_CHALLENGES[a.challenge].label) : '';
            var dayRow = (!a.q && a.r !== 'once' && a.days.length && a.days.length < 7)
              ? '<div class="al-day-dots">' + AL_DAYS.map(function (dn, di) {
                  return '<i class="' + (a.days.indexOf(di) > -1 ? 'on' : '') + '">' + dn + '</i>';
                }).join('') + '</div>'
              : '';
            return '<div class="al-card ' + (a.on ? 'on' : 'off') + '">' +
              '<div class="al-card-top">' +
                '<div class="al-time-box" onclick="alOpenEditor(\'' + esc(a.id) + '\')">' +
                  '<div class="al-time" dir="ltr">' + (a.q ? alMmss2(a.at) : a.t) + '</div>' +
                  '<div class="al-meta">' + esc(catIc + ' ' + a.l) + '</div>' +
                '</div>' +
                '<label class="switch"><input type="checkbox" ' + (a.on ? 'checked' : '') + ' onchange="alTog(\'' + esc(a.id) + '\')"><span class="sw"></span></label>' +
              '</div>' +
              dayRow +
              '<div class="al-tags">' +
                '<span class="chip ' + (a.on && nt ? 'ok' : '') + '">' + (a.on && nt ? alFormatRemaining(nt, now) : alRepeatLabel(a)) + '</span>' +
                (toneLb ? '<span class="chip">' + esc(toneLb) + '</span>' : '') +
                (chLb ? '<span class="chip warn">تحدّي: ' + esc(chLb) + '</span>' : '') +
                (a.speak ? '<span class="chip info">نطق صباحي</span>' : '') +
              '</div>' +
              '<div class="al-acts">' +
                '<button type="button" class="pill" onclick="alOpenEditor(\'' + esc(a.id) + '\')">تعديل</button>' +
                '<button type="button" class="pill" onclick="alExportIcs(\'' + esc(a.id) + '\')">إضافة لتقويم الجوال</button>' +
                '<button type="button" class="pill" onclick="alTestRing(\'' + esc(a.id) + '\')">تجربة</button>' +
                '<button type="button" class="pill al-del" onclick="alDel(\'' + esc(a.id) + '\')">حذف</button>' +
              '</div>' +
            '</div>';
          }).join('')
        : '<div class="empty"><span class="big">⏰</span>لا توجد منبّهات مضبوطة بعد<br><small>أضف منبّهاً ذكياً مع نغمة وتحدّي استيقاظ وإشعار للجوال</small></div>');
  }

  box.innerHTML =
    '<div class="al-hero">' +
      '<div class="al-hero-top">' +
        '<div>' +
          '<div class="al-clock" dir="ltr"><span id="al-live-hm">' + hStr + '</span><small id="al-live-s">' + sStr + '</small></div>' +
          '<div class="al-date">' + esc(dateStr) + '</div>' +
        '</div>' +
        '<button type="button" class="al-ns-btn" onclick="alOpenNightstand()" title="وضع السرير الليلي">🌙 وضع السرير</button>' +
      '</div>' +
      '<div class="al-next" id="al-next-lbl">' +
        (nextAlarm
          ? ('المنبّه القادم: <b>' + esc(nextAlarm.l) + '</b> · ' + (nextAlarm.q ? alMmss2(nextAlarm.at) : nextAlarm.t) + ' (' + alFormatRemaining(nextTs, now) + ')')
          : 'لا يوجد منبّه مفعّل حالياً') +
      '</div>' +
    '</div>' +
    notifBar +
    seg +
    body +
    '<div class="box" style="margin-top:12px"><small>💡 <b>ملاحظة موثوقية مهمة:</b> تعمل إشعارات الجوال والغفوة مباشرةً ما دام التطبيق مفتوحاً أو بالخلفية. للمواعيد المصيرية كالامتحانات عند إغلاق الجوال تماماً، اضغط <b>«إضافة لتقويم الجوال»</b> على أي منبّه لحفظه في تطبيق النظام (<code>.ics</code>) أو شغّل <b>«وضع السرير»</b> ليلاً.</small></div>';

  _alUI.clockTimer = setInterval(function () {
    var hmEl = $('al-live-hm'), sEl = $('al-live-s');
    if (!hmEl || !sEl) { _alClearUiTimers(); return; }
    var d = new Date();
    hmEl.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    sEl.textContent = pad2(d.getSeconds());
  }, 1000);
}

/* --- 5. محرّر المنبّه الكامل --- */
var _alDraft = null;

function alOpenEditor(id) {
  var existing = id ? alLoad().find(function (x) { return x.id === id; }) : null;
  var defT = new Date(Date.now() + 30 * 60000);
  _alDraft = existing
    ? Object.assign({}, existing, { days: (existing.days || []).slice() })
    : alNormalize({
        id: '',
        t: pad2(defT.getHours()) + ':' + pad2(defT.getMinutes()),
        l: '',
        r: 'study',
        days: [0, 1, 2, 3, 4],
        on: 1,
        cat: 'study',
        tone: 'sunrise',
        gradual: true,
        vol: 0.9,
        vibe: 'heartbeat',
        snoozeMin: 5,
        maxSnooze: 3,
        challenge: 'math',
        challengeLvl: 1,
        speak: true
      });
  _alRenderEditor();
}

function _alRenderEditor() {
  var d = _alDraft;
  if (!d) return;
  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="x-btn" onclick="forceCloseOv();cAlarm()">✕ إلغاء</button>' +
      '<b>' + (d.id ? 'تعديل المنبّه' : 'منبّه ذكي جديد') + '</b>' +
    '</div>' +
    '<div class="ov-body">' +
      '<div class="al-ed-time-wrap">' +
        '<input type="time" id="ae-t" class="al-ed-time" value="' + esc(d.t) + '" onchange="_alDraft.t=this.value">' +
      '</div>' +

      '<div class="card">' +
        fld('اسم المنبّه', '<input class="in" id="ae-l" maxlength="60" placeholder="مثلاً: استيقاظ لمراجعة الفيزياء" value="' + esc(d.l) + '" oninput="_alDraft.l=this.value">') +
        '<small style="display:block;margin-bottom:6px">التصنيف</small>' +
        '<div class="row-wrap">' + Object.keys(AL_CATS).map(function (k) {
          return '<button type="button" class="pill ' + (d.cat === k ? 'on' : '') + '" onclick="_alDraft.cat=\'' + k + '\';_alRenderEditor()">' + AL_CATS[k].ic + ' ' + AL_CATS[k].label + '</button>';
        }).join('') + '</div>' +
      '</div>' +

      '<div class="card">' +
        '<b style="display:block;margin-bottom:8px">التكرار وأيام الأسبوع</b>' +
        '<div class="row-wrap" style="margin-bottom:10px">' +
          [['once', 'مرة واحدة'], ['daily', 'يومياً'], ['study', 'أيام الدراسة'], ['weekend', 'عطلة الأسبوع'], ['custom', 'مخصّص']].map(function (it) {
            return '<button type="button" class="pill ' + (d.r === it[0] ? 'on' : '') + '" onclick="alDraftRepeat(\'' + it[0] + '\')">' + it[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div class="al-days-pick">' + AL_DAYS.map(function (dn, di) {
          var on = d.days.indexOf(di) > -1;
          return '<button type="button" class="' + (on ? 'on' : '') + '" onclick="alDraftToggleDay(' + di + ')" title="' + AL_DAYS_FULL[di] + '">' + dn + '</button>';
        }).join('') + '</div>' +
      '</div>' +

      '<div class="card">' +
        '<b style="display:block;margin-bottom:8px">الصوت والاهتزاز</b>' +
        '<div class="row" style="align-items:center;margin-bottom:10px">' +
          '<select class="in" id="ae-tone" onchange="_alDraft.tone=this.value">' +
            Object.keys(AL_TONES).map(function (k) {
              return '<option value="' + k + '" ' + (d.tone === k ? 'selected' : '') + '>' + AL_TONES[k].label + '</option>';
            }).join('') +
          '</select>' +
          '<button type="button" class="btn g sm" style="flex:none" onclick="alPreviewTone(_alDraft.tone,_alDraft.vol)">تجربة</button>' +
        '</div>' +
        '<div class="field"><label>مستوى الصوت (<span id="ae-vol-v">' + Math.round(d.vol * 100) + '%</span>)</label>' +
          '<input type="range" min="0.2" max="1" step="0.05" value="' + d.vol + '" style="width:100%;accent-color:var(--b)" oninput="_alDraft.vol=Number(this.value);$(\'ae-vol-v\').textContent=Math.round(this.value*100)+\'%\'">' +
        '</div>' +
        '<div class="set"><span class="grow">رفع الصوت تدريجياً<small>يبدأ هادئاً ويرتفع خلال 25 ثانية</small></span>' +
          '<label class="switch"><input type="checkbox" ' + (d.gradual ? 'checked' : '') + ' onchange="_alDraft.gradual=this.checked"><span class="sw"></span></label></div>' +
        '<div class="set"><span class="grow">نطق صباحي ذكي<small>يقرأ الوقت واسم المنبّه (بأصوات Gemini إن فُعّلت)</small></span>' +
          '<label class="switch"><input type="checkbox" ' + (d.speak ? 'checked' : '') + ' onchange="_alDraft.speak=this.checked"><span class="sw"></span></label></div>' +
        fld('نمط الاهتزاز', '<select class="in" onchange="_alDraft.vibe=this.value">' +
          Object.keys(AL_VIBES).map(function (k) {
            return '<option value="' + k + '" ' + (d.vibe === k ? 'selected' : '') + '>' + AL_VIBES[k].label + '</option>';
          }).join('') +
        '</select>') +
      '</div>' +

      '<div class="card">' +
        '<b style="display:block;margin-bottom:8px">تحدّي الاستيقاظ والغفوة</b>' +
        fld('مهمة إيقاف المنبّه (تمنع إغلاقه وأنت نائم)', '<select class="in" onchange="_alDraft.challenge=this.value;_alRenderEditor()">' +
          Object.keys(AL_CHALLENGES).map(function (k) {
            return '<option value="' + k + '" ' + (d.challenge === k ? 'selected' : '') + '>' + AL_CHALLENGES[k].label + '</option>';
          }).join('') +
        '</select>') +
        (d.challenge === 'math'
          ? '<div class="row-wrap" style="margin-bottom:10px">' +
              [[1, 'سهل'], [2, 'متوسط'], [3, 'صعب']].map(function (lv) {
                return '<button type="button" class="pill ' + (d.challengeLvl === lv[0] ? 'on' : '') + '" onclick="_alDraft.challengeLvl=' + lv[0] + ';_alRenderEditor()">' + lv[1] + '</button>';
              }).join('') +
            '</div>'
          : '') +
        '<div class="row">' +
          fld('مدة الغفوة', '<select class="in" onchange="_alDraft.snoozeMin=Number(this.value)">' +
            [5, 10, 15, 20].map(function (m) {
              return '<option value="' + m + '" ' + (d.snoozeMin === m ? 'selected' : '') + '>' + m + ' دقائق</option>';
            }).join('') +
          '</select>') +
          fld('أقصى عدد للغفوات', '<select class="in" onchange="_alDraft.maxSnooze=Number(this.value)">' +
            [[0, 'بلا حد'], [1, 'مرة واحدة'], [2, 'مرتان'], [3, '3 مرات'], [5, '5 مرات']].map(function (it) {
              return '<option value="' + it[0] + '" ' + (d.maxSnooze === it[0] ? 'selected' : '') + '>' + it[1] + '</option>';
            }).join('') +
          '</select>') +
        '</div>' +
      '</div>' +

      '<button type="button" class="btn" onclick="alSaveDraft()">💾 حفظ المنبّه</button>' +
    '</div>'
  );
}

function alDraftRepeat(r) {
  _alDraft.r = r;
  if (r === 'once') _alDraft.days = [];
  else if (r === 'daily') _alDraft.days = [0, 1, 2, 3, 4, 5, 6];
  else if (r === 'study') _alDraft.days = [0, 1, 2, 3, 4];
  else if (r === 'weekend') _alDraft.days = [5, 6];
  else if (r === 'custom' && !_alDraft.days.length) _alDraft.days = [new Date().getDay()];
  _alRenderEditor();
}

function alDraftToggleDay(di) {
  var idx = _alDraft.days.indexOf(di);
  if (idx > -1) _alDraft.days.splice(idx, 1);
  else _alDraft.days.push(di);
  _alDraft.days.sort();
  _alDraft.r = _alDraft.days.length === 0 ? 'once' : _alDraft.days.length === 7 ? 'daily' : 'custom';
  _alRenderEditor();
}

function alSaveDraft() {
  if (!_alDraft) return;
  var t = ($('ae-t') && $('ae-t').value) || _alDraft.t;
  if (!/^\d{2}:\d{2}$/.test(t)) return toast('اختر وقتاً صحيحاً');
  _alDraft.t = t;
  _alDraft.l = ($('ae-l') && $('ae-l').value.trim()) || (AL_CATS[_alDraft.cat] && AL_CATS[_alDraft.cat].label) || 'منبّه جامعي';
  _alDraft.q = 0;
  _alDraft.on = 1;
  _alDraft.lastFiredAt = 0;
  _alDraft.snoozeCount = 0;
  if (!_alDraft.id) _alDraft.id = uid();
  var AL = alLoad();
  var i = AL.findIndex(function (x) { return x.id === _alDraft.id; });
  var saved = alNormalize(_alDraft);
  if (i > -1) AL[i] = saved;
  else AL.push(saved);
  alSave(AL);
  _alDraft = null;
  if (typeof getAudioCtx === 'function') getAudioCtx();
  forceCloseOv();
  _alUI.tab = 'list';
  cAlarm();
  var nt = alNextOccurrence(saved, Date.now());
  toast('⏰ تم حفظ المنبّه — سيرنّ ' + (nt ? alFormatRemaining(nt, Date.now()) : saved.t), 3500);
}

/* --- 6. إجراءات سريعة وتصدير .ics --- */
function alQuick(mins, label) {
  var m = Math.max(1, Math.min(720, parseInt(mins, 10) || 5));
  if (typeof getAudioCtx === 'function') getAudioCtx();
  var AL = alLoad();
  AL.push(alNormalize({
    id: uid(),
    at: Date.now() + m * 60000,
    l: label ? ('مؤقّت ' + label) : ('بعد ' + m + ' دقيقة'),
    on: 1,
    q: 1,
    cat: m >= 15 && m <= 90 ? 'nap' : 'break',
    tone: 'chime',
    gradual: true,
    snoozeMin: 5
  }));
  alSave(AL);
  _alUI.tab = 'list';
  cAlarm();
  toast('⏰ سيرنّ بعد ' + m + ' دقيقة');
}

function alQuickCustom() {
  var m = parseInt(($('al-qmin') && $('al-qmin').value) || '0', 10);
  if (!m || m < 1) return toast('أدخل عدد دقائق صحيح');
  alQuick(m, m + ' دقيقة');
}

function alTog(id) {
  var AL = alLoad();
  var toggled = null;
  AL.forEach(function (a) {
    if (a.id === id) {
      a.on = a.on ? 0 : 1;
      if (a.on) a.lastFiredAt = 0;
      toggled = a;
    }
  });
  alSave(AL);
  cAlarm();
  if (toggled && toggled.on) {
    var nt = alNextOccurrence(toggled, Date.now());
    if (nt) toast('مفعّل — سيرنّ ' + alFormatRemaining(nt, Date.now()));
  }
}

function alDel(id) {
  alSave(alLoad().filter(function (a) { return a.id !== id; }));
  cAlarm();
  toast('تم حذف المنبّه');
}

function alExportIcs(id) {
  var a = alLoad().find(function (x) { return x.id === id; });
  if (!a) return;
  var ics = alBuildIcs(a);
  if (typeof downloadBlobFile === 'function') {
    var fname = (a.l || 'alarm').replace(/[\\/:*?"<>|]/g, '_') + '.ics';
    downloadBlobFile(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), fname);
    toast('📅 تم تحميل ملف التقويم (.ics) — افتحه لإضافته لمنبّه الجوال!');
  }
}

function alTest() { alSendTestNotification(false); }

function alTestRing(id) {
  var a = alLoad().find(function (x) { return x.id === id; });
  if (!a) return alSendTestNotification(false);
  if (typeof getAudioCtx === 'function') getAudioCtx();
  alRing(Object.assign({}, a, { _isTest: true }));
}

/* --- 7. شاشة الرنين السينمائية وتحديات الاستيقاظ --- */
function _alInitChallenge(a) {
  if (a.challenge === 'math') return alGenMathChallenge(a.challengeLvl);
  if (a.challenge === 'type') {
    var phrase = AL_PHRASES[Math.floor(Math.random() * AL_PHRASES.length)];
    return { kind: 'type', phrase: phrase };
  }
  if (a.challenge === 'tap') {
    return { kind: 'tap', need: 5, done: 0 };
  }
  if (a.challenge === 'card') {
    var due = (typeof getData === 'function' && getData().cards && getData().cards.length) ? getData().cards : [];
    if (due.length) {
      var c = due[Math.floor(Math.random() * due.length)];
      return { kind: 'card', q: c.q, a: c.a, flipped: false };
    }
    return alGenMathChallenge(1);
  }
  return null;
}

function _alRenderChallengeHtml(ch) {
  if (!ch) return '';
  if (ch.kind === 'math') {
    return '<div class="al-chal">' +
      '<small>حلّ المسألة لإيقاف المنبّه</small>' +
      '<div class="al-chal-q" dir="ltr">' + esc(ch.text) + '</div>' +
      '<div class="row"><input class="in" id="al-ch-in" type="number" inputmode="numeric" placeholder="الناتج" onkeydown="if(event.key===\'Enter\')alCheckChallenge()">' +
      '<button type="button" class="btn sm" onclick="alCheckChallenge()">تحقّق</button></div>' +
    '</div>';
  }
  if (ch.kind === 'type') {
    return '<div class="al-chal">' +
      '<small>اكتب العبارة التالية لإيقاف المنبّه</small>' +
      '<div class="al-chal-phrase">«' + esc(ch.phrase) + '»</div>' +
      '<input class="in" id="al-ch-in" placeholder="اكتب العبارة هنا…" oninput="alCheckChallenge(true)">' +
    '</div>';
  }
  if (ch.kind === 'tap') {
    return '<div class="al-chal">' +
      '<small>اضغط الزر ' + ch.need + ' مرات متتالية (' + ch.done + '/' + ch.need + ')</small>' +
      '<button type="button" class="btn" style="margin-top:8px" onclick="alTapChallenge()">أنا مستيقظ (' + ch.done + '/' + ch.need + ')</button>' +
    '</div>';
  }
  if (ch.kind === 'card') {
    return '<div class="al-chal">' +
      '<small>راجع البطاقة لإيقاف المنبّه</small>' +
      '<div class="al-chal-q">' + esc(ch.q) + '</div>' +
      (ch.flipped
        ? '<div class="box" style="color:var(--ink);margin:8px 0">' + esc(ch.a) + '</div><button type="button" class="btn" onclick="_alRingState.challengeSolved=true;alForceStop()">✓ حفظت الإجابة — إيقاف المنبّه</button>'
        : '<button type="button" class="btn" onclick="_alRingState.challengeData.flipped=true;_alRenderRingUi()">إظهار الإجابة</button>') +
    '</div>';
  }
  return '';
}

function _alRenderRingUi() {
  var d = $('jt-ring');
  var a = _alRingState.alarm;
  if (!d || !a) return;
  var canSnooze = !a.maxSnooze || (a.snoozeCount || 0) < a.maxSnooze;
  var leftSnooze = a.maxSnooze ? Math.max(0, a.maxSnooze - (a.snoozeCount || 0)) : null;
  var locked = a.challenge !== 'none' && !_alRingState.challengeSolved && !a._isTest;

  d.innerHTML =
    '<div class="al-ring-halo"><div class="al-ring-core">' + ((AL_CATS[a.cat] && AL_CATS[a.cat].ic) || '⏰') + '</div></div>' +
    '<div class="al-ring-time" dir="ltr">' + alMmss2(Date.now()) + '</div>' +
    '<h2 style="color:#fff;margin:2px 0">' + esc(a.l) + '</h2>' +
    '<small style="color:rgba(255,244,224,.8)">' + esc(alRepeatLabel(a)) + (a._isTest ? ' · وضع التجربة' : '') + '</small>' +
    ((locked || (a._isTest && a.challenge !== 'none' && !_alRingState.challengeSolved)) ? _alRenderChallengeHtml(_alRingState.challengeData) : '') +
    '<div class="row" style="width:100%;max-width:340px;margin-top:14px">' +
      (canSnooze
        ? '<button type="button" class="btn g" onclick="alStop(1)">غفوة ' + a.snoozeMin + ' د' + (leftSnooze != null ? ' (' + leftSnooze + ')' : '') + '</button>'
        : '') +
      '<button type="button" class="btn" ' + (locked ? 'disabled title="أكمل التحدي أولاً"' : '') + ' onclick="alStop(0)">' + (locked ? '🔒 أكمل التحدي' : 'إيقاف المنبّه') + '</button>' +
    '</div>' +
    (a._isTest ? '<button type="button" class="pill" style="margin-top:10px;background:rgba(255,244,224,.12);color:#fdecc8;border-color:rgba(246,213,142,.3)" onclick="alForceStop()">إنهاء التجربة</button>' : '');
}

function alCheckChallenge(silent) {
  var ch = _alRingState.challengeData;
  var inp = $('al-ch-in');
  if (!ch || !inp) return;
  var val = String(inp.value || '').trim();
  if (ch.kind === 'math') {
    if (val === ch.answer) {
      _alRingState.challengeSolved = true;
      toast('✅ أحسنت! تم فتح زر الإيقاف');
      alForceStop();
    } else if (!silent) {
      toast('❌ إجابة خاطئة — حاول مجدداً');
      inp.value = '';
    }
  } else if (ch.kind === 'type') {
    if (norm(val) === norm(ch.phrase)) {
      _alRingState.challengeSolved = true;
      toast('✅ صباح النشاط!');
      alForceStop();
    }
  }
}

function alTapChallenge() {
  var ch = _alRingState.challengeData;
  if (!ch || ch.kind !== 'tap') return;
  ch.done++;
  if (ch.done >= ch.need) {
    _alRingState.challengeSolved = true;
    alForceStop();
  } else {
    _alRenderRingUi();
  }
}

function alRing(a) {
  var isTest = !!(a && a._isTest);
  a = alNormalize(a);
  if (isTest) a._isTest = true;
  if ($('jt-ring')) return;
  _alRingState.active = true;
  _alRingState.alarm = a;
  _alRingState.startedAt = Date.now();
  _alRingState.challengeData = _alInitChallenge(a);
  _alRingState.challengeSolved = (a.challenge === 'none');

  var d = document.createElement('div');
  d.id = 'jt-ring';
  d.className = 'al-ring-screen';
  ($('app-shell') || document.body).appendChild(d);
  _alRenderRingUi();

  _alRequestWakeLock().then(function (wl) { _alRingState.wakeLock = wl; });

  var vb = (AL_VIBES[a.vibe] && AL_VIBES[a.vibe].pattern) || [];
  function pulse() {
    if (!_alRingState.active) return;
    var elapsed = (Date.now() - _alRingState.startedAt) / 1000;
    var factor = a.gradual ? Math.min(1, 0.14 + (elapsed / 25) * 0.86) : 1;
    alPlayToneBurst(a.tone, a.vol * factor);
    try { if (vb.length && navigator.vibrate) navigator.vibrate(vb); } catch (e) {}
  }
  pulse();
  _alRingState.interval = setInterval(pulse, 1650);
  _alRingState.autoStop = setTimeout(function () { alForceStop(); }, 180000);

  /* إشعار الجوال الأصلي مع أزرار غفوة وإيقاف */
  if (!a._isTest) {
    alDispatchNotification('⏰ ' + a.l, alBuildNotifOptions(a));
  }
  if (a.speak && typeof speakText === 'function') {
    setTimeout(function () {
      if (!_alRingState.active) return;
      var msg = 'حان وقت ' + a.l + '. الساعة الآن ' + alMmss2(Date.now()) + '.';
      try { speakText(msg); } catch (e) {}
    }, 900);
  }
}

function alForceStop() {
  _alRingState.active = false;
  if (_alRingState.interval) { clearInterval(_alRingState.interval); _alRingState.interval = null; }
  if (_alRingState.autoStop) { clearTimeout(_alRingState.autoStop); _alRingState.autoStop = null; }
  if (_alRingState.wakeLock) { try { _alRingState.wakeLock.release(); } catch (e) {} _alRingState.wakeLock = null; }
  if (typeof stopSpeaking === 'function') stopSpeaking();
  var d = $('jt-ring');
  if (d) d.remove();
  _alRingState.alarm = null;
}

function alStop(snooze, customMin) {
  var a = _alRingState.alarm;
  if (!a) return alForceStop();
  if (!snooze && a.challenge !== 'none' && !_alRingState.challengeSolved && !a._isTest) {
    toast('أكمل تحدّي الاستيقاظ أولاً لإيقاف المنبّه');
    return;
  }
  if (snooze) {
    var min = Number(customMin) || a.snoozeMin || 5;
    if (!a._isTest) {
      var AL = alLoad();
      AL.push(alNormalize({
        id: uid(),
        at: Date.now() + min * 60000,
        l: a.l + ' (غفوة)',
        on: 1,
        q: 1,
        cat: a.cat,
        tone: a.tone,
        gradual: a.gradual,
        vol: a.vol,
        vibe: a.vibe,
        snoozeMin: min,
        maxSnooze: a.maxSnooze,
        snoozeCount: (a.snoozeCount || 0) + 1,
        challenge: a.challenge,
        challengeLvl: a.challengeLvl,
        speak: a.speak
      }));
      alSave(AL);
      toast('💤 غفوة ' + min + ' دقائق — سيرنّ مجدداً ' + alMmss2(Date.now() + min * 60000));
    }
  }
  alForceStop();
  if (typeof TAB !== 'undefined' && TAB === 'tools' && ACTIVE_TOOL === 'alarm') cAlarm();
}

/* --- 8. وضع السرير الليلي (OLED Nightstand + Wake Lock) --- */
function alOpenNightstand() {
  if ($('al-ns')) return;
  var AL = alLoad(), now = Date.now(), nextAlarm = null, nextTs = Infinity;
  AL.forEach(function (a) {
    var nt = alNextOccurrence(a, now);
    if (nt && nt < nextTs) { nextTs = nt; nextAlarm = a; }
  });
  var ns = document.createElement('div');
  ns.id = 'al-ns';
  ns.className = 'al-nightstand';
  ns.onclick = alCloseNightstand;
  ns.innerHTML =
    '<div class="al-ns-clock" dir="ltr" id="al-ns-clk">' + alMmss2(now) + '</div>' +
    '<div class="al-ns-date">' + esc(new Date(now).toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' })) + '</div>' +
    '<div class="al-ns-next">' + (nextAlarm ? ('⏰ ' + esc(nextAlarm.l) + ' · ' + (nextAlarm.q ? alMmss2(nextAlarm.at) : nextAlarm.t)) : 'لا يوجد منبّه قادم') + '</div>' +
    '<small class="al-ns-hint">الشاشة نشطة لضمان دقة الرنين · اضغط في أي مكان للخروج</small>';
  ($('app-shell') || document.body).appendChild(ns);
  _alRequestWakeLock().then(function (wl) { _alNightLock = wl; });
  _alUI.nightTimer = setInterval(function () {
    var el = $('al-ns-clk');
    if (!el) { clearInterval(_alUI.nightTimer); _alUI.nightTimer = null; return; }
    el.textContent = alMmss2(Date.now());
  }, 1000);
}

function alCloseNightstand() {
  if (_alUI.nightTimer) { clearInterval(_alUI.nightTimer); _alUI.nightTimer = null; }
  if (_alNightLock) { try { _alNightLock.release(); } catch (e) {} _alNightLock = null; }
  var el = $('al-ns');
  if (el) el.remove();
}

/* --- 9. حلقة الفحص الدورية واستدراك المنبّهات عند عودة التطبيق --- */
function alTick() {
  if (typeof STATE === 'undefined' || !STATE.user) return;
  alBindSwListener();
  var AL = alLoad();
  var now = Date.now();
  var ch = false;
  var kept = [];

  for (var i = 0; i < AL.length; i++) {
    var a = AL[i];
    if (alShouldFire(a, now)) {
      a.lastFiredAt = now;
      a.last = (typeof dayK === 'function') ? dayK() : '';
      ch = true;
      alRing(a);
      if (a.q) continue; /* إزالة المؤقّت السريع بعد رنينه */
      if (a.r === 'once') a.on = 0;
    } else if (a.q && a.on && a.at && now > a.at + 15 * 60000) {
      ch = true;
      continue; /* تنظيف مؤقّت قديم جداً فات موعده */
    }
    kept.push(a);
  }
  if (ch) {
    alSave(kept);
    if (typeof TAB !== 'undefined' && TAB === 'tools' && ACTIVE_TOOL === 'alarm') cAlarm();
  }
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      try { alTick(); } catch (e) {}
    }
  });
}
