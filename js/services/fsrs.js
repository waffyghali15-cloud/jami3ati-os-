/* ============================================================================
   خوارزمية FSRS للمراجعة المتباعدة + نظام النقاط (XP) والشارات والسلسلة
============================================================================ */
function cardDueMs(card) {
  if (!card || card.due == null || card.due === '') return 0;
  if (typeof card.due === 'number' && isFinite(card.due)) return card.due;
  var p = Date.parse(card.due);
  return isNaN(p) ? 0 : p;
}

function normalizeCard(card) {
  if (!card || typeof card !== 'object') return card;
  if (card.s == null && card.stability != null) card.s = +card.stability || 0.5;
  if (card.d == null && card.difficulty != null) card.d = +card.difficulty || 5.0;
  card.s = Number((+card.s || 0.5).toFixed(2));
  card.d = Number((+card.d || 5.0).toFixed(2));
  card.stability = card.s;
  card.difficulty = card.d;
  card.reps = +card.reps || 0;
  card.lapses = +card.lapses || 0;
  card.due = cardDueMs(card);
  return card;
}

function fsrsNext(card, rating) {
  normalizeCard(card);
  var now = Date.now(), s = card.s || 0.5, d = card.d || 5.0, reps = (card.reps || 0) + 1, lapses = card.lapses || 0, days = 1;
  if (rating === 1) { lapses++; d = Math.min(10, d + 1.2); s = Math.max(0.2, s * 0.25); days = 0.007; }
  else if (rating === 2) { d = Math.min(10, d + 0.4); s = reps === 1 ? 1 : s * 1.25; days = s; }
  else if (rating === 3) { d = Math.max(1, d - 0.15); s = reps === 1 ? 3 : s * (2.3 - d * 0.1); days = s; }
  else { d = Math.max(1, d - 0.6); s = reps === 1 ? 6 : s * (3.1 - d * 0.12); days = s; }
  days = Math.max(0.007, Math.min(180, days));
  card.s = card.stability = Number(s.toFixed(2));
  card.d = card.difficulty = Number(d.toFixed(2));
  card.reps = reps;
  card.lapses = lapses;
  card.due = now + Math.round(days * 86400000);
  return days;
}

function fmtDays(d) {
  if (d < 0.05) return '10 دقائق';
  if (d < 1) return Math.round(d * 24) + ' ساعة';
  if (d < 2) return 'يوم واحد';
  return Math.round(d) + ' أيام';
}

function dueCards() {
  var now = Date.now();
  return getData().cards.filter(function (c) { return cardDueMs(c) <= now; });
}

function xpLevel(xp) {
  return Math.floor(Math.sqrt((xp || 0) / 50)) + 1;
}

function calcStreak() {
  var d = getData(), s = 0, a = d.activity || {};
  for (var i = 0; i < 400; i++) {
    var x = new Date();
    x.setDate(x.getDate() - i);
    if (a[iso(x)]) s++;
    else if (i > 0) break;
  }
  return s;
}

var BADGES_DEF = [
  ['first', '📖', 'البداية', 'أضف أول محاضرة', function (d) { return d.lectures.length >= 1; }],
  ['l10', '📚', 'طالب مجتهد', '10 محاضرات', function (d) { return d.lectures.length >= 10; }],
  ['st3', '🔥', 'ثلاثة أيام', '3 أيام متواصلة', function (d, c) { return c.st >= 3; }],
  ['st7', '⚡', 'أسبوع ذهبي', '7 أيام متواصلة', function (d, c) { return c.st >= 7; }],
  ['st30', '🏆', 'شهر كامل', '30 يوماً متواصلة', function (d, c) { return c.st >= 30; }],
  ['rv50', '🧠', 'ذاكرة حديدية', 'راجع 50 بطاقة', function (d) { return d.revN >= 50; }],
  ['rv250', '🧬', 'حافظ متقن', 'راجع 250 بطاقة', function (d) { return d.revN >= 250; }],
  ['q90', '🎯', 'قنّاص', 'اختبار بنتيجة 90%+', function (d) { return d.results.some(function (r) { return r.pct >= 90; }); }],
  ['hw5', '✅', 'منضبط', 'أنجز 5 واجبات', function (d) { return d.hw.filter(function (h) { return h.done; }).length >= 5; }],
  ['lv5', '⭐', 'المستوى 5', 'بلوغ المستوى 5', function (d) { return xpLevel(d.xp) >= 5; }]
];

function checkBadges() {
  var d = getData(), c = { st: calcStreak() };
  BADGES_DEF.forEach(function (b) {
    if (!d.badges[b[0]] && b[4](d, c)) {
      d.badges[b[0]] = Date.now();
      toast('🏅 شارة جديدة: ' + b[2], 4200);
    }
  });
}

function addXp(n) {
  var d = getData(), k = iso(), l0 = xpLevel(d.xp), before = d.dayXp[k] || 0;
  d.xp += n;
  d.dayXp[k] = before + n;
  if (xpLevel(d.xp) > l0) toast('⬆️ ارتقيت إلى المستوى ' + xpLevel(d.xp) + ' 🎉', 3800);
  if (before < d.goal && d.dayXp[k] >= d.goal) setTimeout(function () { toast('🎯 حققت هدف اليوم!', 3800); }, 300);
  checkBadges();
}

function bump(k) {
  var d = getData(), t = iso();
  d.activity[t] = (d.activity[t] || 0) + (k || 1);
  addXp((k || 1) * 5);
}

function subStats() {
  var g = {};
  getData().results.forEach(function (r) { (g[r.subject] = g[r.subject] || []).push(r.pct); });
  return Object.keys(g).map(function (s) {
    return {
      s: s,
      pct: Math.round(g[s].reduce(function (a, b) { return a + b; }, 0) / g[s].length),
      n: g[s].length
    };
  });
}
