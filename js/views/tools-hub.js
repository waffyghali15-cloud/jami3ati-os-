/* ============================================================================
   بوابة الأدوات (شبكة منظمة وسهلة الاستخدام مع زر رجوع وخروج لكل أداة)
============================================================================ */
var TOOLS_CATALOG = [
  { id: 'tests', ic: '🎯', title: 'الاختبارات', sub: 'حسب المادة أو المحاضرة أو عشوائي', render: function () { vTests(); } },
  { id: 'oral', ic: '🎙️', title: 'الامتحان الشفهي', sub: 'لجنة افتراضية تقيس فهمك صوتياً', render: function () { cOral(); } },
  { id: 'feynman', ic: '🧪', title: 'فاينمان والخرائط', sub: 'اشرح لتفهم + خرائط مفاهيم تفاعلية', render: function () { cFeynman(); } },
  { id: 'compass', ic: '🧭', title: 'البوصلة الأكاديمية', sub: 'منحنى النسيان + رادار + What-If GPA', render: function () { cCompass(); } },
  { id: 'campus', ic: '🏛️', title: 'الحرم الجامعي', sub: 'حزم الدفعة + بودكاست + توثيق علمي', render: function () { cCampus(); } },
  { id: 'life', ic: '☀️', title: 'حياتي والجدول', sub: 'تنظيم الوقت والامتحانات والتذكيرات', render: function () { vLife(); } },
  { id: 'cards', ic: '🃏', title: 'بطاقات FSRS', sub: 'مراجعة متباعدة ذكية', render: function () { cCards(); } },
  { id: 'hw', ic: '📝', title: 'الواجبات', sub: 'متابعة التسليمات والمواعيد', render: function () { cHw(); } },
  { id: 'prog', ic: '🏅', title: 'إنجازاتي', sub: 'المستوى والنقاط والشارات', render: function () { cProg(); } },
  { id: 'gpa', ic: '🎓', title: 'حاسبة المعدل', sub: 'المعدل المئوي وGPA', render: function () { cGpa(); } },
  { id: 'pdf', ic: '📖', title: 'قارئ PDF فوري', sub: 'افتح أي ملف PDF واقرأه مباشرة', action: function () { openStandalonePdfPicker(); } },
  { id: 'calc', ic: '🧮', title: 'حاسبة علمية', sub: 'دوال مثلثية ولوغاريتمات وسجل', render: function () { cCalc(); } },
  { id: 'wiki', ic: '🌐', title: 'ويكيبيديا', sub: 'بحث علمي وحفظ كمراجع', render: function () { cWiki(); } },
  { id: 'timer', ic: '⏱️', title: 'مؤقت التركيز', sub: 'بومودورو 25/5 و50/10 مع صوت', render: function () { cTimer(); } },
  { id: 'alarm', ic: '⏰', title: 'المنبّه', sub: 'منبهات دراسية يومية ومؤقتة', render: function () { cAlarm(); } },
  { id: 'refs', ic: '📚', title: 'المراجع والكتب', sub: 'مكتبتك وكتب مجانية', render: function () { cRefs(); } },
  { id: 'ai', ic: '🧠', title: 'مزوّدو الذكاء', sub: 'Groq وGemini وCerebras وOpenRouter', render: function () { cAi(); } }
];

function vToolsHub() {
  if (ACTIVE_TOOL) {
    var tool = TOOLS_CATALOG.find(function (t) { return t.id === ACTIVE_TOOL; });
    if (tool && tool.render) {
      setTopbar(
        tool.ic + ' ' + tool.title,
        '<button type="button" class="tb-btn" onclick="ACTIVE_TOOL=null;render()">← الأدوات</button>',
        '<button type="button" class="tb-btn danger" onclick="go(\'home\')">✕ خروج</button>'
      );
      $('view').innerHTML = '<div id="jt-b"></div>';
      tool.render();
      return;
    }
    ACTIVE_TOOL = null;
  }

  setTopbar(
    'الأدوات الأكاديمية',
    '<button type="button" class="tb-btn" onclick="go(\'home\')">← رجوع</button>',
    '<button type="button" class="tb-btn danger" onclick="requestAppExit()">خروج</button>'
  );

  var due = dueCards().length;
  var hwOpen = getData().hw.filter(function (h) { return !h.done; }).length;

  $('view').innerHTML =
    '<div class="tools-grid">' +
      TOOLS_CATALOG.map(function (t) {
        var extra = '';
        if (t.id === 'cards' && due) extra = ' <span class="tag">' + due + '</span>';
        if (t.id === 'hw' && hwOpen) extra = ' <span class="tag w">' + hwOpen + '</span>';
        var clk = t.action ? 'runDirectTool(\'' + t.id + '\')' : 'openTool(\'' + t.id + '\')';
        return '<button type="button" class="tool-tile" onclick="' + clk + '">' +
          '<span class="tic">' + t.ic + '</span>' +
          '<b>' + t.title + extra + '</b>' +
          '<small>' + t.sub + '</small>' +
        '</button>';
      }).join('') +
    '</div>';
}

function runDirectTool(id) {
  var t = TOOLS_CATALOG.find(function (x) { return x.id === id; });
  if (t && t.action) t.action();
}
