/* ============================================================================
   أداة «حياتي» — معالج تنظيم الوقت (مع زر خروج في كل خطوة) + الجدول + التذكيرات
============================================================================ */
var W = { step: 1 }, LT = 'today';

function lifeInit() {
  var d = getData();
  if (!d.life) {
    d.life = {
      setup: false,
      p: { wake: '07:00', sleep: '23:30', best: 'evening', ses: 50, brk: 10, daily: 3, rest: [5], coms: [], hol: [], wants: [] },
      plan: [],
      fired: {}
    };
  }
  return d.life;
}

function m2(t) { var p = String(t || '0:0').split(':'); return +p[0] * 60 + (+p[1] || 0); }
function t2(m) { m = ((m % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); }
function ovl(a, b) { return Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])); }

function pickSub(names, subs, ds, tot, d) {
  var best = null, bs = -1;
  names.forEach(function (n) {
    var ex = d.exams.filter(function (e) { return e.subject === n && e.date >= ds; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
    var dd = ex ? Math.max(0, (new Date(ex.date) - new Date(ds)) / 864e5) : 30;
    var s = (subs[n] || 2) * (1 + 8 / (dd + 1)) / (1 + (tot[n] || 0) / 60);
    if (s > bs) { bs = s; best = n; }
  });
  return best;
}

function lecNote(sub, idx) {
  var L = getData().lectures.filter(function (l) { return l.subject === sub; }).sort(function (a, b) { return a.title.localeCompare(b.title, 'ar', { numeric: true }); });
  if (!L.length) return 'مراجعة عامة';
  idx[sub] = idx[sub] || 0;
  return 'المحاضرة: ' + L[idx[sub]++ % L.length].title;
}

function genPlan() {
  var d = getData(), P = lifeInit().p, out = [], now = new Date(), tot = {}, idx = {};
  var BW = { morning: [360, 720], afternoon: [720, 1020], evening: [1020, 1320], night: [1260, 1500] }, subs = {};
  P.wants.forEach(function (w) { subs[w.subject] = w.prio; });
  d.exams.filter(isUpcoming).forEach(function (e) { if (!subs[e.subject]) subs[e.subject] = 2; });
  var names = Object.keys(subs);
  if (!names.length) return [];

  for (var k = 0; k < 14; k++) {
    var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k), ds = iso(day), wd = day.getDay();
    if (P.rest.indexOf(wd) > -1 || P.hol.some(function (h) { return ds >= h.from && ds <= (h.to || h.from); })) continue;
    var busy = [];
    d.weekly.filter(function (w) { return w.day === wd; }).forEach(function (w) { busy.push([m2(w.time), m2(w.end || t2(m2(w.time) + 90))]); });
    P.coms.filter(function (c) { return c.day === '' || +c.day === wd; }).forEach(function (c) { busy.push([m2(c.from), m2(c.to)]); });
    d.exams.filter(function (e) { return e.date === ds; }).forEach(function (e) { var s = m2(e.time || '09:00'); busy.push([s - 30, s + 180]); });
    var lo = m2(P.wake) + 60, hi = (m2(P.sleep) <= m2(P.wake) ? m2(P.sleep) + 1440 : m2(P.sleep)) - 60;
    if (k === 0) lo = Math.max(lo, Math.ceil((now.getHours() * 60 + now.getMinutes() + 15) / 15) * 15);
    var free = [], cur = lo;
    busy.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (b) { if (b[0] > cur) free.push([cur, Math.min(b[0], hi)]); cur = Math.max(cur, b[1]); });
    if (cur < hi) free.push([cur, hi]);
    var bw = BW[P.best];
    free.sort(function (a, b) { return ovl(b, bw) - ovl(a, bw); });
    var target = P.daily * 60;
    if (d.exams.some(function (e) { var x = (examTs(e) - day) / 864e5; return x > 0 && x <= 7; })) target = Math.round(target * 1.3);
    var done = 0;
    free.forEach(function (f) {
      var s = f[0];
      while (done < target && f[1] - s >= 25) {
        var len = Math.min(P.ses, f[1] - s, target - done);
        if (len < 25) break;
        var sub = pickSub(names, subs, ds, tot, d);
        tot[sub] = (tot[sub] || 0) + len;
        var sDayOff = Math.floor(s / 1440);
        var sDate = sDayOff ? iso(new Date(day.getFullYear(), day.getMonth(), day.getDate() + sDayOff)) : ds;
        out.push({ id: uid(), date: sDate, start: t2(s), end: t2(s + len), subject: sub, note: lecNote(sub, idx), done: false, xpAwarded: false });
        done += len;
        s += len + P.brk;
      }
    });
  }
  return out.sort(function (a, b) { return (a.date + a.start).localeCompare(b.date + b.start); });
}

function todayEvents(ds) {
  ds = ds || iso();
  var d = getData(), wd = new Date(ds + 'T00:00:00').getDay(), ev = [];
  d.weekly.filter(function (w) { return w.day === wd; }).forEach(function (w) {
    ev.push({ t: w.time, e: w.end, title: w.subject, sub: 'محاضرة' + (w.hall ? ' · ' + w.hall : ''), k: 'c' });
  });
  ((d.life && d.life.plan) || []).filter(function (s) { return s.date === ds; }).forEach(function (s) {
    ev.push({ t: s.start, e: s.end, title: s.subject, sub: s.note, k: 's', id: s.id, done: s.done });
  });
  d.exams.filter(function (e) { return e.date === ds; }).forEach(function (e) {
    ev.push({ t: e.time || '09:00', title: (e.kind || 'امتحان') + ' ' + e.subject, sub: e.hall || '', k: 'x' });
  });
  return ev.sort(function (a, b) { return a.t.localeCompare(b.t); });
}

function evRow(v) {
  var c = { c: 'var(--mut)', s: 'var(--b)', x: 'var(--bad)' }[v.k];
  return '<div class="it" style="border-inline-start:4px solid ' + c + '"><span class="grow"><b>' + esc(v.title) + '</b><small>' + fmtTime(v.t) + (v.e ? ' – ' + fmtTime(v.e) : '') + (v.sub ? ' · ' + esc(v.sub) : '') + '</small></span>' +
    (v.k === 's' ? '<input type="checkbox" ' + (v.done ? 'checked' : '') + ' onchange="sesDone(\'' + v.id + '\',this.checked)">' : '') + '</div>';
}

/* منع تكرار نقاط XP عند تكرار النقر على نفس الجلسة */
function sesDone(id, v) {
  var s = lifeInit().plan.find(function (x) { return x.id === id; });
  if (s) {
    s.done = v;
    if (v && !s.xpAwarded) { s.xpAwarded = true; bump(2); }
    persistData();
  }
}

function planHtml(list, del) {
  var g = {};
  list.forEach(function (s) { (g[s.date] = g[s.date] || []).push(s); });
  return Object.keys(g).sort().map(function (ds) {
    return '<h3>' + weekDays[new Date(ds + 'T00:00:00').getDay()] + ' · ' + fmtDate(ds) + '</h3>' + g[ds].map(function (s) {
      return '<div class="it"><span class="grow"><b>' + esc(s.subject) + '</b><small>' + fmtTime(s.start) + ' – ' + fmtTime(s.end) + ' · ' + esc(s.note || '') + '</small></span>' +
        (del ? '<button type="button" class="del" onclick="planDel(\'' + s.id + '\')">🗑</button>' : '') + '</div>';
    }).join('');
  }).join('');
}

function planDel(id) {
  var L = lifeInit();
  L.plan = L.plan.filter(function (s) { return s.id !== id; });
  persistData();
  vLife();
}

function remEvents() {
  var d = getData(), L = d.life, out = [];
  if (!L || !L.setup) return out;
  L.plan.forEach(function (s) { if (!s.done) out.push({ k: 's' + s.id, at: new Date(s.date + 'T' + s.start + ':00').getTime() - 10 * 60000, title: 'مذاكرة ' + s.subject, body: 'تبدأ بعد 10 دقائق · ' + (s.note || '') }); });
  for (var i = 0; i < 8; i++) {
    var day = new Date(); day.setDate(day.getDate() + i);
    var ds = iso(day);
    d.weekly.filter(function (w) { return w.day === day.getDay(); }).forEach(function (w) {
      out.push({ k: 'w' + w.id + ds, at: new Date(ds + 'T' + w.time + ':00').getTime() - 15 * 60000, title: 'محاضرة ' + w.subject, body: 'بعد 15 دقيقة' + (w.hall ? ' · ' + w.hall : '') });
    });
  }
  d.exams.filter(isUpcoming).forEach(function (e) {
    var t = examTs(e);
    [[3 * 864e5, 'بعد 3 أيام'], [864e5, 'غداً'], [3 * 36e5, 'بعد 3 ساعات']].forEach(function (a) {
      out.push({ k: 'e' + e.id + a[0], at: t - a[0], title: (e.kind || 'امتحان') + ' ' + e.subject, body: a[1] + (e.hall ? ' · ' + e.hall : '') });
    });
  });
  return out;
}

function remTick() {
  var d = getData();
  if (!STATE.user || !d.life || !d.life.setup) return;
  var now = Date.now(), F = d.life.fired, ch = false;
  remEvents().forEach(function (r) {
    if (r.at <= now && now - r.at < 6 * 36e5 && !F[r.k]) { F[r.k] = now; ch = true; notify(r.title, r.body); }
  });
  if (ch) {
    Object.keys(F).forEach(function (k) { if (now - F[k] > 30 * 864e5) delete F[k]; });
    persistData();
  }
}

function askNotif() {
  if (!('Notification' in window)) return toast('المتصفح لا يدعم الإشعارات');
  Notification.requestPermission().then(function () { vLife(); });
}

var WS = [
  {
    t: 'إيقاع يومك', s: 'متى تستيقظ وتنام ومتى تكون أنشط؟',
    h: function () {
      var p = lifeInit().p;
      return fld('وقت الاستيقاظ', '<input class="in" type="time" id="w-wake" value="' + p.wake + '">') +
        fld('وقت النوم', '<input class="in" type="time" id="w-sleep" value="' + p.sleep + '">') +
        fld('أنشط وقت للدراسة', '<select class="in" id="w-best">' + [['morning', 'صباحاً'], ['afternoon', 'ظهراً'], ['evening', 'مساءً'], ['night', 'ليلاً']].map(function (x) { return '<option value="' + x[0] + '" ' + (p.best === x[0] ? 'selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select>') +
        fld('مدة الجلسة (دقيقة)', '<select class="in" id="w-ses">' + [25, 45, 50, 60, 90].map(function (x) { return '<option ' + (p.ses === x ? 'selected' : '') + '>' + x + '</option>'; }).join('') + '</select>') +
        fld('ساعات المذاكرة يومياً', '<input class="in" type="number" min="1" max="10" id="w-daily" value="' + p.daily + '">');
    },
    v: function () {
      var p = lifeInit().p;
      p.wake = $('w-wake').value || '07:00'; p.sleep = $('w-sleep').value || '23:30';
      p.best = $('w-best').value; p.ses = +$('w-ses').value; p.daily = Math.max(1, +$('w-daily').value || 3);
    }
  },
  {
    t: 'دوامك الأسبوعي', s: 'أضف محاضراتك وأوقات دوامك الثابتة.',
    h: function () {
      var d = getData();
      return (d.weekly.length ? d.weekly.slice().sort(function (a, b) { return a.day - b.day || a.time.localeCompare(b.time); }).map(function (w) {
        return '<div class="it"><span class="grow"><b>' + esc(w.subject) + '</b><small>' + weekDays[w.day] + ' · ' + fmtTime(w.time) + (w.end ? '–' + fmtTime(w.end) : '') + (w.hall ? ' · ' + esc(w.hall) : '') + '</small></span><button type="button" class="del" onclick="wDel(\'weekly\',\'' + w.id + '\')">🗑</button></div>';
      }).join('') : '') +
        '<div class="box">' + fld('اليوم', '<select class="in" id="n-day">' + weekDays.map(function (x, i) { return '<option value="' + i + '">' + x + '</option>'; }).join('') + '</select>') +
        fld('المادة', '<input class="in" id="n-sub" list="s-dl"><datalist id="s-dl">' + subjectOptions() + '</datalist>') +
        '<div class="row">' + fld('من', '<input class="in" type="time" id="n-f" value="08:00">') + fld('إلى', '<input class="in" type="time" id="n-t" value="10:00">') + '</div>' +
        fld('القاعة', '<input class="in" id="n-h">') + '<button type="button" class="btn g" onclick="wAddClass()">＋ أضف</button></div>';
    }
  },
  {
    t: 'راحتك وعطلاتك', s: 'أيام الراحة والالتزامات والعطل.',
    h: function () {
      var p = lifeInit().p;
      return '<label class="m">أيام الراحة</label><div class="modes">' + weekDays.map(function (x, i) {
        return '<button type="button" class="pill ' + (p.rest.indexOf(i) > -1 ? 'on' : '') + '" onclick="wRest(' + i + ')">' + x + '</button>';
      }).join('') + '</div><h3>التزامات ثابتة</h3>' +
        p.coms.map(function (c) { return '<div class="it"><span class="grow"><b>' + esc(c.label) + '</b><small>' + (c.day === '' ? 'كل يوم' : weekDays[c.day]) + ' · ' + fmtTime(c.from) + '–' + fmtTime(c.to) + '</small></span><button type="button" class="del" onclick="wDelP(\'coms\',\'' + c.id + '\')">🗑</button></div>'; }).join('') +
        '<div class="box">' + fld('الاسم', '<input class="in" id="c-l">') +
        fld('اليوم', '<select class="in" id="c-d"><option value="">كل يوم</option>' + weekDays.map(function (x, i) { return '<option value="' + i + '">' + x + '</option>'; }).join('') + '</select>') +
        '<div class="row">' + fld('من', '<input class="in" type="time" id="c-f" value="17:00">') + fld('إلى', '<input class="in" type="time" id="c-t" value="18:00">') + '</div>' +
        '<button type="button" class="btn g" onclick="wAddCom()">＋ أضف</button></div><h3>العطل</h3>' +
        p.hol.map(function (h) { return '<div class="it"><span class="grow"><b>' + esc(h.name) + '</b><small>' + fmtDate(h.from) + ' → ' + fmtDate(h.to || h.from) + '</small></span><button type="button" class="del" onclick="wDelP(\'hol\',\'' + h.id + '\')">🗑</button></div>'; }).join('') +
        '<div class="box">' + fld('الاسم', '<input class="in" id="h-n">') + '<div class="row">' + fld('من', '<input class="in" type="date" id="h-f">') + fld('إلى', '<input class="in" type="date" id="h-t">') + '</div><button type="button" class="btn g" onclick="wAddHol()">＋ أضف عطلة</button></div>';
    }
  },
  {
    t: 'ماذا تريد أن تدرس؟', s: 'اختر موادك وأولوياتها.',
    h: function () {
      var p = lifeInit().p, kn = knownSubjects().filter(function (s) { return !p.wants.some(function (w) { return w.subject === s; }); });
      return (kn.length ? '<div class="modes">' + kn.map(function (s) { return '<button type="button" class="pill" onclick="wWant(decodeURIComponent(\'' + ea(s) + '\'))">＋ ' + esc(s) + '</button>'; }).join('') + '</div>' : '') +
        p.wants.map(function (w) {
          return '<div class="it"><span class="grow"><b>' + esc(w.subject) + '</b></span><select class="in" style="width:auto" onchange="wPrio(\'' + w.id + '\',this.value)">' + [[3, 'عالية'], [2, 'متوسطة'], [1, 'منخفضة']].map(function (x) { return '<option value="' + x[0] + '" ' + (w.prio === x[0] ? 'selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select><button type="button" class="del" onclick="wDelP(\'wants\',\'' + w.id + '\')">🗑</button></div>';
        }).join('') +
        '<div class="row"><input class="in" id="wt-s" placeholder="مادة أخرى"><button type="button" class="btn sm" style="flex:none" onclick="wWant($(\'wt-s\').value.trim())">＋</button></div>';
    }
  },
  {
    t: 'المذاكرات والامتحانات', s: 'أضف مواعيد المذاكرات والامتحانات.',
    h: function () {
      var d = getData();
      return d.exams.slice().sort(function (a, b) { return examTs(a) - examTs(b); }).map(function (e) {
        return '<div class="it"><span class="grow"><b>' + esc(e.kind || 'امتحان') + ' · ' + esc(e.subject) + '</b><small>' + fmtDate(e.date) + (e.time ? ' · ' + fmtTime(e.time) : '') + (e.hall ? ' · ' + esc(e.hall) : '') + '</small></span><button type="button" class="del" onclick="wDel(\'exams\',\'' + e.id + '\')">🗑</button></div>';
      }).join('') +
        '<div class="box">' + fld('النوع', '<select class="in" id="x-k"><option>مذاكرة</option><option>امتحان</option></select>') +
        fld('المادة', '<input class="in" id="x-s" list="s-dl"><datalist id="s-dl">' + subjectOptions() + '</datalist>') +
        '<div class="row">' + fld('التاريخ', '<input class="in" type="date" id="x-d">') + fld('الوقت', '<input class="in" type="time" id="x-t" value="09:00">') + '</div>' +
        fld('القاعة', '<input class="in" id="x-h">') + '<button type="button" class="btn g" onclick="wAddExam()">＋ أضف</button></div>';
    }
  },
  {
    t: 'خطتك المقترحة', s: 'احذف ما لا يناسبك ثم اعتمد الخطة.',
    h: function () {
      return '<button type="button" class="btn" onclick="wGen()">✨ اقترح خطة مذاكرتي</button><div>' + planHtml(lifeInit().plan.filter(function (s) { return s.date >= iso(); }), true) + '</div>';
    }
  }
];

function vWiz() {
  var box = $('jt-b') || $('view');
  var s = WS[W.step - 1], n = WS.length;
  box.innerHTML =
    '<div class="hd"><div><b>إعداد جدول حياتي (' + W.step + '/' + n + ')</b></div><button type="button" class="tb-btn danger" onclick="ACTIVE_TOOL=null;render()">✕ خروج</button></div>' +
    '<div class="dots">' + WS.map(function (_, i) { return '<i class="' + (i < W.step - 1 ? 'd' : i === W.step - 1 ? 'c' : '') + '"></i>'; }).join('') + '</div>' +
    '<h3>' + s.t + '</h3><p class="m" style="margin-bottom:10px">' + s.s + '</p>' + s.h() +
    '<div class="row" style="margin-top:12px">' +
      (W.step > 1 ? '<button type="button" class="btn g" onclick="wNav(-1)">رجوع</button>' : '<button type="button" class="btn g" onclick="ACTIVE_TOOL=null;render()">إلغاء</button>') +
      '<button type="button" class="btn" onclick="wNav(1)">' + (W.step === n ? 'اعتماد وتفعيل التذكيرات' : 'التالي') + '</button>' +
    '</div>';
}

function wNav(dir) {
  var s = WS[W.step - 1];
  if (s.v) s.v();
  if (dir > 0 && W.step === WS.length) {
    var L = lifeInit();
    L.setup = true;
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    persistData().then(function () { LT = 'today'; vLife(); });
    return;
  }
  W.step = Math.max(1, W.step + dir);
  persistData();
  vWiz();
}

function wDel(k, id) {
  var d = getData();
  if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete(k === 'exams' ? 'exam' : 'weekly', id);
  d[k] = d[k].filter(function (x) { return x.id !== id; });
  persistData();
  vWiz();
}
function wDelP(k, id) { var p = lifeInit().p; p[k] = p[k].filter(function (x) { return x.id !== id; }); persistData(); vWiz(); }
function wRest(i) { var p = lifeInit().p, x = p.rest.indexOf(i); if (x > -1) p.rest.splice(x, 1); else p.rest.push(i); persistData(); vWiz(); }
function wAddClass() { var s = $('n-sub').value.trim(), f = $('n-f').value, t = $('n-t').value; if (!s || !f || !t || m2(t) <= m2(f)) return toast('تحقق من المادة والوقت'); getData().weekly.push({ id: uid(), day: +$('n-day').value, subject: s, time: f, end: t, hall: $('n-h').value.trim() }); persistData(); vWiz(); }
function wAddCom() { var l = $('c-l').value.trim(), f = $('c-f').value, t = $('c-t').value; if (!l || !f || !t || m2(t) <= m2(f)) return toast('تحقق من الاسم والوقت'); var dv = $('c-d').value; lifeInit().p.coms.push({ id: uid(), label: l, day: dv === '' ? '' : +dv, from: f, to: t }); persistData(); vWiz(); }
function wAddHol() { var n = $('h-n').value.trim(), f = $('h-f').value; if (!n || !f) return toast('أدخل الاسم والتاريخ'); lifeInit().p.hol.push({ id: uid(), name: n, from: f, to: $('h-t').value || f }); persistData(); vWiz(); }
function wWant(s) { if (!s) return; var p = lifeInit().p; if (!p.wants.some(function (w) { return w.subject === s; })) p.wants.push({ id: uid(), subject: s, prio: 2 }); persistData(); vWiz(); }
function wPrio(id, v) { var w = lifeInit().p.wants.find(function (x) { return x.id === id; }); if (w) { w.prio = +v; persistData(); } }
function wAddExam() { var s = $('x-s').value.trim(), dt = $('x-d').value; if (!s || !dt) return toast('أدخل المادة والتاريخ'); getData().exams.push({ id: uid(), kind: $('x-k').value, subject: s, date: dt, time: $('x-t').value, hall: $('x-h').value.trim() }); persistData(); vWiz(); }
function wGen() { var L = lifeInit(), p = genPlan(); if (!p.length) return toast('أضف مواد أو مواعيد امتحانات أولاً'); L.plan = L.plan.filter(function (s) { return s.done || s.date < iso(); }).concat(p); persistData(); vWiz(); }
function lifeEdit() { lifeInit().setup = false; W.step = 1; persistData(); vLife(); }
function rePlan() { wGen(); vLife(); toast('تم تحديث الاقتراح ✓'); }

function lifeAdvice() {
  var L = lifeInit(), P = L.p;
  ldShow('الذكاء يراجع خطتك');
  callGroqMessages([
    { role: 'system', content: 'أنت مستشار تنظيم وقت لطالب جامعي. اقرأ نظام حياته وأعطه 4 إلى 6 ملاحظات عملية قصيرة بالعربية.' },
    { role: 'user', content: 'الاستيقاظ ' + P.wake + ' والنوم ' + P.sleep + ' | أنشط وقت: ' + P.best + ' | جلسة ' + P.ses + ' دقيقة | هدف ' + P.daily + ' ساعات يومياً | عدد الجلسات: ' + L.plan.length }
  ], 0.5, 900).then(function (a) {
    ldHide();
    openOv('<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>رأي الذكاء في خطتك</b></div><div class="ov-body"><div class="am">' + md(a) + '</div></div>');
  }).catch(function (e) { ldHide(); toast('❌ ' + e.message); });
}

function vLife() {
  if (lifeInit().setup) vLifeDash();
  else vWiz();
}

function vLifeDash() {
  var box = $('jt-b') || $('view');
  var d = getData(), L = d.life, np = 'Notification' in window ? Notification.permission : 'unsupported', body = '';
  if (LT === 'today') {
    var ev = todayEvents();
    body = ev.length ? ev.map(evRow).join('') : '<div class="empty"><span class="big">🌿</span>يوم هادئ — لا شيء مجدول اليوم</div>';
  } else if (LT === 'week') {
    for (var i = 0; i < 7; i++) {
      var x = new Date(); x.setDate(x.getDate() + i);
      var ds = iso(x), e2 = todayEvents(ds);
      body += '<h3>' + (i ? weekDays[x.getDay()] + ' · ' + fmtDate(ds) : 'اليوم') + '</h3>' + (e2.length ? e2.map(evRow).join('') : '<small>—</small>');
    }
  } else {
    body = '<div class="card"><b>🔔 التذكيرات</b><p class="m">تذكير قبل المحاضرة بـ 15 دقيقة والمذاكرة بـ 10 دقائق والامتحان قبل 3 أيام ويوم و3 ساعات.</p>' +
      (np === 'granted' ? '<span class="chip ok">إشعارات الجهاز مفعّلة</span>' : np === 'unsupported' ? '<span class="chip warn">التنبيهات داخل التطبيق</span>' : '<button type="button" class="btn sm" onclick="askNotif()">تفعيل الإشعارات</button>') +
      '</div><div class="row"><button type="button" class="btn g" onclick="rePlan()">🔄 أعد الاقتراح</button><button type="button" class="btn g" onclick="lifeAdvice()">✨ رأي الذكاء</button></div>' +
      '<h3>الجلسات القادمة</h3>' + (planHtml(L.plan.filter(function (s) { return s.date >= iso(); }), true) || '<small>لا يوجد</small>') +
      '<h3>المذاكرات والامتحانات</h3>' + (d.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); }).map(function (e) {
        return '<div class="it"><span class="grow"><b>' + esc(e.kind || 'امتحان') + ' · ' + esc(e.subject) + '</b><small>' + fmtDate(e.date) + (e.time ? ' · ' + fmtTime(e.time) : '') + '</small></span></div>';
      }).join('') || '<small>لا يوجد</small>');
  }
  box.innerHTML =
    '<div class="hd"><small>نظام حياتك الدراسية</small><button type="button" class="chip" onclick="lifeEdit()">✎ تعديل نظامي</button></div>' +
    '<div class="seg">' + [['today', 'اليوم'], ['week', 'الأسبوع'], ['deal', 'الاتفاقات']].map(function (t) {
      return '<button type="button" class="' + (LT === t[0] ? 'on' : '') + '" onclick="LT=\'' + t[0] + '\';vLifeDash()">' + t[1] + '</button>';
    }).join('') + '</div>' + body;
}
