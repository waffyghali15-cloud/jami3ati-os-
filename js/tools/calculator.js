/* ============================================================================
   الحاسبة العلمية الآمنة (Recursive Descent Parser بدون eval، معزولة لكل مستخدم)
============================================================================ */
var CC = { e: '', deg: 1, ans: 0, fresh: 0 };

function _ccHist() { return userLsGet('JMT_CH', []); }
function _ccSaveHist(h) { userLsSet('JMT_CH', h.slice(-30)); }
function _fnum(v) { if (!isFinite(v)) throw 0; return String(parseFloat(v.toPrecision(12))); }
function _fact(n) { if (n < 0 || n % 1 || n > 170) throw 0; var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; }

function _calcEval(s) {
  s = s.replace(/÷/g, '/').replace(/×/g, '*').replace(/−/g, '-').replace(/√/g, 'sqrt').replace(/π/g, 'pi').replace(/Ans/g, '(' + CC.ans + ')');
  var i = 0, D = CC.deg;
  function ws() { while (s[i] === ' ') i++; }
  function tr(x) { return D ? x * Math.PI / 180 : x; }
  function ir(x) { return D ? x * 180 / Math.PI : x; }
  function pe() { var v = pt(); ws(); while (s[i] === '+' || s[i] === '-') { var o = s[i++], r = pt(); v = o === '+' ? v + r : v - r; ws(); } return v; }
  function pt() { var v = pu(); ws(); for (;;) { var c = s[i]; if (c === '*' || c === '/') { i++; var r = pu(); v = c === '*' ? v * r : v / r; } else if (c && /[0-9.(a-z]/i.test(c)) { v *= pu(); } else break; ws(); } return v; }
  function pu() { ws(); if (s[i] === '-') { i++; return -pu(); } if (s[i] === '+') { i++; return pu(); } return pw(); }
  function pw() { var b = pp(); ws(); if (s[i] === '^') { i++; return Math.pow(b, pu()); } return b; }
  function pp() { var v = pa(); ws(); while (s[i] === '!' || s[i] === '%') { v = s[i++] === '!' ? _fact(v) : v / 100; ws(); } return v; }
  function pa() {
    ws(); var c = s[i];
    if (c === '(') { i++; var v = pe(); ws(); if (s[i] !== ')') throw 0; i++; return v; }
    var m = /^(\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(s.slice(i)); if (m) { i += m[0].length; return parseFloat(m[0]); }
    var f = /^[a-z]+/i.exec(s.slice(i)); if (!f) throw 0;
    var n = f[0].toLowerCase(); i += n.length;
    if (n === 'pi') return Math.PI;
    if (n === 'e') return Math.E;
    var a = s[i] === '(' ? pa() : pw(), r;
    switch (n) {
      case 'sin': r = Math.sin(tr(a)); break; case 'cos': r = Math.cos(tr(a)); break; case 'tan': r = Math.tan(tr(a)); break;
      case 'asin': r = ir(Math.asin(a)); break; case 'acos': r = ir(Math.acos(a)); break; case 'atan': r = ir(Math.atan(a)); break;
      case 'ln': r = Math.log(a); break; case 'log': r = Math.log10(a); break; case 'sqrt': r = Math.sqrt(a); break;
      case 'cbrt': r = Math.cbrt(a); break; case 'abs': r = Math.abs(a); break; case 'exp': r = Math.exp(a); break;
      default: throw 0;
    }
    return Math.abs(r) < 1e-12 && Math.abs(r) > 0 && /^(sin|cos|tan)$/.test(n) ? 0 : (Math.abs(r) >= 1e-9 || r === 0 ? Math.round(r * 1e12) / 1e12 : parseFloat(r.toPrecision(12)));
  }
  var v = pe(); ws(); if (i < s.length) throw 0; return v;
}

function cCalc() {
  var box = $('jt-b') || $('view');
  var K = [
    [['sin(', 'sin', 'fn'], ['cos(', 'cos', 'fn'], ['tan(', 'tan', 'fn'], ['ln(', 'ln', 'fn'], ['log(', 'log', 'fn']],
    [['asin(', 'sin⁻¹', 'fn'], ['acos(', 'cos⁻¹', 'fn'], ['atan(', 'tan⁻¹', 'fn'], ['√(', '√', 'fn'], ['^', 'xʸ', 'fn']],
    [['(', '('], [')', ')'], ['!', 'n!', 'fn'], ['%', '%', 'fn'], ['π', 'π', 'fn']],
    [['7'], ['8'], ['9'], ['÷', '÷', 'op'], ['DEL', '⌫', 'op']],
    [['4'], ['5'], ['6'], ['×', '×', 'op'], ['AC', 'AC', 'op']],
    [['1'], ['2'], ['3'], ['−', '−', 'op'], ['e', 'e', 'fn']],
    [['0'], ['.'], ['Ans', 'Ans', 'fn'], ['+', '+', 'op'], ['=', '=', 'eq']]
  ];
  box.innerHTML =
    '<div class="card"><div class="jc-top"><button type="button" class="chip" onclick="jcDeg()">' + (CC.deg ? 'DEG درجات' : 'RAD راديان') + '</button><small>حاسبة علمية</small></div><div class="jc-e" id="jc-e"></div><div class="jc-r" id="jc-r"></div></div>' +
    '<div class="jc-g">' + K.map(function (r) {
      return r.map(function (k) { return '<button type="button" class="jc-b ' + (k[2] || '') + '" data-k="' + k[0] + '" onclick="jcP(this.dataset.k)">' + (k[1] || k[0]) + '</button>'; }).join('');
    }).join('') + '</div><h3>السجل</h3><div id="jc-h"></div>';
  jcUp();
}

function jcUp() {
  var e = $('jc-e'); if (!e) return;
  e.textContent = CC.e || '0';
  var r = '';
  if (CC.e) { try { r = '= ' + _fnum(_calcEval(CC.e)); } catch (x) {} }
  $('jc-r').textContent = r;
  var h = _ccHist();
  $('jc-h').innerHTML = h.slice(-6).reverse().map(function (item, i) {
    return '<div class="it" style="cursor:pointer" onclick="CC_use(' + (h.length - 1 - i) + ')"><span class="grow"><small>' + esc(item[0]) + '</small><b>' + esc(item[1]) + '</b></span></div>';
  }).join('') || '<p class="m">لا عمليات بعد</p>';
}

function CC_use(i) { var h = _ccHist(); if (h[i]) { CC.e = h[i][1]; CC.fresh = 0; jcUp(); } }
function jcDeg() { CC.deg = CC.deg ? 0 : 1; cCalc(); }
function jcP(k) {
  if (k === 'AC') { CC.e = ''; CC.fresh = 0; }
  else if (k === 'DEL') { CC.e = CC.e.replace(/(asin|acos|atan|sin|cos|tan|ln|log|√)\($|[\s\S]$/, ''); }
  else if (k === '=') {
    try {
      var r = _fnum(_calcEval(CC.e));
      var h = _ccHist(); h.push([CC.e, r]); _ccSaveHist(h);
      CC.ans = r; CC.e = r; CC.fresh = 1;
    } catch (x) { toast('عملية غير صالحة'); }
  } else {
    if (CC.fresh && !/^[+\-×÷^!%−]$/.test(k)) CC.e = '';
    CC.fresh = 0;
    CC.e += k;
  }
  jcUp();
}
