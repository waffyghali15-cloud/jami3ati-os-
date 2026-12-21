/* ============================================================================
   المنبّه الدراسي (معزول لكل مستخدم)
============================================================================ */
var _alI = null, _alT = null, _alL = '';

function alLoad() { return userLsGet('JMT_AL', []); }
function alSave(list) { userLsSet('JMT_AL', list); }
function alMmss2(ts) { var d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

function cAlarm() {
  var box = $('jt-b') || $('view');
  var AL = alLoad(), defT = new Date(Date.now() + 5 * 60000);
  box.innerHTML =
    '<div class="card">' +
      '<div class="row" style="margin-bottom:8px"><div><label class="m">الوقت</label><input class="in" type="time" id="ja-t" value="' + pad2(defT.getHours()) + ':' + pad2(defT.getMinutes()) + '"></div>' +
      '<div><label class="m">التكرار</label><select class="in" id="ja-r"><option value="once">مرة واحدة</option><option value="daily">يومياً</option><option value="study">أيام الدراسة (أحد–خميس)</option></select></div></div>' +
      '<input class="in" id="ja-l" placeholder="اسم المنبه (مثلاً: مراجعة الأحياء)" style="margin-bottom:8px">' +
      '<button type="button" class="btn" onclick="alAdd()">⏰ ضبط المنبه</button></div>' +
    '<div class="row-wrap" style="margin-bottom:10px">' +
      '<button type="button" class="pill" onclick="alQuick(5)">+5 د</button>' +
      '<button type="button" class="pill" onclick="alQuick(10)">+10 د</button>' +
      '<button type="button" class="pill" onclick="alQuick(30)">+30 د</button>' +
      '<button type="button" class="pill" onclick="alQuick(60)">+ساعة</button>' +
      '<button type="button" class="pill" onclick="alTest()">🔊 تجربة</button>' +
    '</div>' +
    (AL.map(function (a) {
      return '<div class="it"><span class="grow"><b>' + (a.q ? alMmss2(a.at) : a.t) + '</b> · ' + esc(a.l) + '<small>' + (a.q ? 'مؤقّت' : a.r === 'daily' ? 'يومياً' : a.r === 'study' ? 'أيام الدراسة' : 'مرة واحدة') + '</small></span>' +
        (a.q ? '' : '<button type="button" class="chip ' + (a.on ? 'ok' : '') + '" onclick="alTog(\'' + a.id + '\')">' + (a.on ? 'مفعّل' : 'متوقف') + '</button>') +
        '<button type="button" class="del" onclick="alDel(\'' + a.id + '\')">🗑</button></div>';
    }).join('') || '<p class="m">لا منبهات مضبوطة</p>');
}

function alRing(a) {
  if ($('jt-ring')) return;
  var d = document.createElement('div');
  d.id = 'jt-ring';
  d.innerHTML = '<div class="jt-rb">⏰</div><h2>' + esc(a.l) + '</h2><p class="m">' + alMmss2(Date.now()) + '</p>' +
    '<div class="row"><button type="button" class="btn g" onclick="alStop(1)">💤 غفوة 5 د</button><button type="button" class="btn" onclick="alStop()">إيقاف</button></div>';
  ($('app-shell') || document.body).appendChild(d);
  _alL = a.l;
  _alI = setInterval(function () { playAlarmTone(); if (navigator.vibrate) navigator.vibrate([400, 200, 400]); }, 1200);
  playAlarmTone();
  _alT = setTimeout(function () { alStop(); }, 120000);
  notify('⏰ ' + a.l, 'حان الوقت!');
}

function alAdd() { var t = $('ja-t').value; if (!t) return toast('اختر الوقت'); getAudioCtx(); var AL = alLoad(); AL.push({ id: uid(), t: t, l: $('ja-l').value.trim() || 'منبه', r: $('ja-r').value, on: 1, last: '' }); alSave(AL); cAlarm(); toast('تم ضبط المنبه ⏰'); }
function alQuick(m) { getAudioCtx(); var AL = alLoad(); AL.push({ id: uid(), at: Date.now() + m * 6e4, l: m + ' دقيقة', on: 1, q: 1 }); alSave(AL); cAlarm(); toast('سيرنّ بعد ' + m + ' دقيقة'); }
function alTog(id) { var AL = alLoad(); AL.forEach(function (a) { if (a.id === id) a.on = a.on ? 0 : 1; }); alSave(AL); cAlarm(); }
function alDel(id) { alSave(alLoad().filter(function (a) { return a.id !== id; })); cAlarm(); }
function alTest() { getAudioCtx(); playAlarmTone(); if (navigator.vibrate) navigator.vibrate(300); }
function alStop(snooze) {
  clearInterval(_alI); clearTimeout(_alT);
  var d = $('jt-ring'); if (d) d.remove();
  if (snooze) { var AL = alLoad(); AL.push({ id: uid(), at: Date.now() + 3e5, l: _alL || 'منبه', on: 1, q: 1 }); alSave(AL); }
}

function alTick() {
  if (!STATE.user) return;
  var AL = alLoad(), n = new Date(), hm = pad2(n.getHours()) + ':' + pad2(n.getMinutes()), ch = 0;
  AL = AL.filter(function (a) { if (a.q && a.on && Date.now() >= a.at) { alRing(a); ch = 1; return false; } return true; });
  AL.forEach(function (a) {
    if (a.q || !a.on || a.t !== hm || a.last === dayK()) return;
    if (a.r === 'study' && n.getDay() > 4) return;
    a.last = dayK();
    if (a.r === 'once') a.on = 0;
    alRing(a); ch = 1;
  });
  if (ch) { alSave(AL); if (TAB === 'tools' && ACTIVE_TOOL === 'alarm') cAlarm(); }
}
