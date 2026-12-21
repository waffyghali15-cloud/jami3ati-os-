/* ============================================================================
   أداة حاسبة المعدل التراكمي (المئوي وGPA/4)
============================================================================ */
function _g4(g) { return g >= 90 ? 4 : g >= 80 ? 3 : g >= 70 ? 2 : g >= 60 ? 1 : 0; }

function cGpa() {
  var box = $('jt-b') || $('view');
  var d = getData(), a = d.gpa, cr = 0, ws = 0, gp = 0;
  a.forEach(function (c) { cr += c.cr; ws += c.cr * c.g; gp += c.cr * _g4(c.g); });
  box.innerHTML =
    '<div class="stat3"><div><b>' + (cr ? (ws / cr).toFixed(1) : '—') + '</b>المعدل /100</div><div><b>' + (cr ? (gp / cr).toFixed(2) : '—') + '</b>GPA /4</div><div><b>' + cr + '</b>الساعات</div></div>' +
    '<div class="card"><input class="in" id="gp-n" placeholder="اسم المقرر" style="margin-bottom:8px">' +
      '<div class="row" style="margin-bottom:8px"><input class="in" id="gp-c" type="number" min="1" max="12" placeholder="الساعات"><input class="in" id="gp-g" type="number" min="0" max="100" placeholder="العلامة /100"></div>' +
      '<button type="button" class="btn" onclick="gpAdd()">＋ إضافة مقرر</button></div>' +
    a.map(function (c) {
      return '<div class="it"><span class="grow"><b>' + esc(c.n) + '</b><small>' + c.cr + ' ساعات · ' + c.g + '/100</small></span><button type="button" class="del" onclick="gpDel(\'' + c.id + '\')">🗑</button></div>';
    }).join('') +
    '<small>تحويل GPA تقريبي (90+=4 · 80+=3 · 70+=2 · 60+=1) وقد يختلف بين الجامعات.</small>';
}

function gpAdd() {
  var n = $('gp-n').value.trim(), c = +$('gp-c').value, g = +$('gp-g').value;
  if (!n || !(c > 0) || !(g >= 0 && g <= 100 && $('gp-g').value !== '')) return toast('أكمل الاسم والساعات والعلامة (0–100)');
  getData().gpa.push({ id: uid(), n: n, cr: c, g: g });
  persistData();
  cGpa();
}

function gpDel(id) {
  var d = getData();
  d.gpa = d.gpa.filter(function (c) { return c.id !== id; });
  persistData();
  cGpa();
}
