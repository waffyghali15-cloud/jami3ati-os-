/* ============================================================================
   أداة إنجازاتي (المستوى، الهدف اليومي، الرسم الأسبوعي، الشارات)
============================================================================ */
function cProg() {
  var box = $('jt-b') || $('view');
  var d = getData(), L = xpLevel(d.xp), lo = 50 * (L - 1) * (L - 1), hi = 50 * L * L;
  var pc = Math.round(((d.xp - lo) / Math.max(1, hi - lo)) * 100);
  var wk = [], mx = d.goal || 100;
  for (var i = 6; i >= 0; i--) {
    var x = new Date(); x.setDate(x.getDate() - i);
    var v = d.dayXp[iso(x)] || 0;
    mx = Math.max(mx, v);
    wk.push([x.toLocaleDateString('ar', { weekday: 'short' }), v]);
  }
  box.innerHTML =
    '<div class="card"><b style="font-size:20px">المستوى ' + L + '</b><div class="bar"><i style="width:' + pc + '%"></i></div>' +
    '<small>' + d.xp + ' XP · باقي ' + Math.max(0, hi - d.xp) + ' للمستوى التالي · 🔥 ' + calcStreak() + ' يوم متواصل</small></div>' +
    '<h3>هدف اليوم</h3><div class="row-wrap" style="margin-bottom:10px">' + [50, 100, 200].map(function (g) {
      return '<button type="button" class="pill ' + (d.goal === g ? 'on' : '') + '" onclick="goalSet(' + g + ')">' + g + ' XP</button>';
    }).join('') + '</div>' +
    '<div class="card"><div class="wk">' + wk.map(function (w) {
      return '<div><i style="height:' + Math.max(4, (w[1] / mx) * 56) + 'px"></i><small>' + w[0] + '</small></div>';
    }).join('') + '</div></div>' +
    '<h3>الشارات (' + Object.keys(d.badges).length + '/' + BADGES_DEF.length + ')</h3>' +
    '<div class="jt-bgs">' + BADGES_DEF.map(function (b) {
      var u = d.badges[b[0]];
      return '<div class="jt-b ' + (u ? '' : 'lock') + '"><span>' + (u ? b[1] : '🔒') + '</span><b>' + b[2] + '</b><small>' + b[3] + '</small></div>';
    }).join('') + '</div>';
}

function goalSet(g) {
  getData().goal = g;
  persistData();
  cProg();
}
