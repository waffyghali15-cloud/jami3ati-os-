/* ============================================================================
   أداة الواجبات والتسليمات (مع منع تكرار XP الوهمي)
============================================================================ */
function cHw() {
  var box = $('jt-b') || $('view');
  var d = getData();
  var a = d.hw.slice().sort(function (x, y) { return ((+!!x.done) - (+!!y.done)) || hwDueDays(x) - hwDueDays(y); });
  box.innerHTML =
    '<button type="button" class="btn" style="margin-bottom:10px" onclick="hwForm()">＋ واجب / تسليم جديد</button>' +
    (a.map(function (h) {
      var n = hwDueDays(h);
      return '<div class="it">' +
        '<button type="button" class="x-btn" onclick="hwTog(\'' + h.id + '\')">' + (h.done ? '✅' : '⬜') + '</button>' +
        '<span class="grow"' + (h.done ? ' style="opacity:.5;text-decoration:line-through"' : '') + '><b>' + esc(h.title) + '</b>' +
        '<small>' + esc(h.subject || '') + (h.due ? ' · ' + h.due + (h.done ? '' : n < 0 ? ' · ⚠️ متأخر' : n === 0 ? ' · اليوم' : ' · بعد ' + n + ' يوم') : '') + '</small></span>' +
        '<button type="button" class="del" onclick="hwDel(\'' + h.id + '\')">🗑</button></div>';
    }).join('') || '<div class="empty">لا واجبات حالياً. أضف أول تسليم.</div>');
}

function hwForm() {
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>واجب جديد</b></div>' +
    '<div class="ov-body">' +
      fld('العنوان *', '<input class="in" id="hw-t">') +
      fld('المادة', '<input class="in" id="hw-s" list="hw-sl"><datalist id="hw-sl">' + subjectOptions() + '</datalist>') +
      fld('موعد التسليم', '<input class="in" id="hw-d" type="date">') +
      '<button type="button" class="btn" onclick="hwSave()">حفظ الواجب</button>' +
    '</div>'
  );
}

function hwSave() {
  var t = $('hw-t').value.trim();
  if (!t) return toast('العنوان مطلوب');
  getData().hw.push({ id: uid(), title: t, subject: $('hw-s').value.trim(), due: $('hw-d').value, done: 0, xpAwarded: false });
  persistData().then(function () { forceCloseOv(); cHw(); });
}

function hwTog(id) {
  var d = getData();
  d.hw.forEach(function (h) {
    if (h.id === id) {
      h.done = h.done ? 0 : Date.now();
      if (h.done && !h.xpAwarded) { h.xpAwarded = true; bump(2); }
    }
  });
  checkBadges();
  persistData();
  cHw();
}

function hwDel(id) {
  var d = getData();
  d.hw = d.hw.filter(function (h) { return h.id !== id; });
  persistData();
  cHw();
}
