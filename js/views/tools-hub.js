/* ============================================================================
   بوابة الأدوات الأكاديمية — جامعتي OS v66
   بانر أتيليه تحريري + 4 بطاقات مميّزة + تبويبات أقسام + صفوف مجمّعة أنيقة
============================================================================ */
var TOOLS_GROUPS = [
  { id: 'study', title: 'المراجعة والاختبارات', short: 'المراجعة' },
  { id: 'plan', title: 'التنظيم والأداء', short: 'التنظيم' },
  { id: 'studio', title: 'المصادر والاستوديو', short: 'المصادر' },
  { id: 'focus', title: 'التركيز والذكاء', short: 'التركيز' }
];

var TOOL_SVGS = {
  tests: '<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>',
  errors: '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  compare: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M12 4v16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  oral: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
  feynman: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M10.8 7.2L6.2 16.8M13.2 7.2l4.6 9.6M7.5 19h9"/>',
  cards: '<rect x="3" y="6" width="14" height="14" rx="2.5"/><path d="M7 3h11a2 2 0 0 1 2 2v11"/>',
  compass: '<circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/>',
  life: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  schedule: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 9h18M9 9v12M15 9v12M3 15h18"/>',
  hw: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
  prog: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
  gpa: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/>',
  campus: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 19h18"/>',
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  refs: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  wiki: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/>',
  alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3L2 6M22 6l-3-3"/>',
  calc: '<rect x="4" y="2" width="16" height="20" rx="2.5"/><path d="M8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h8"/>',
  ai: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>'
};

var TOOLS_SPOTLIGHT = ['schedule', 'errors', 'compass', 'pdf'];

var TOOLS_CATALOG = [
  { id: 'tests', group: 'study', tone: '', title: 'الاختبارات', sub: 'حسب المادة أو المحاضرة أو عشوائي', render: function () { vTests(); } },
  { id: 'errors', group: 'study', tone: 'bronze', title: 'دفتر أخطائي', sub: 'أخطاؤك التلقائية وإعادة اختبارها', render: function () { cErrorLog(); } },
  { id: 'oral', group: 'study', tone: 'bronze', title: 'الامتحان الشفهي', sub: 'لجنة افتراضية تقيس فهمك صوتياً', render: function () { cOral(); } },
  { id: 'cards', group: 'study', tone: 'sage', title: 'بطاقات FSRS', sub: 'مراجعة متباعدة ذكية', render: function () { cCards(); } },
  { id: 'feynman', group: 'study', tone: 'slate', title: 'فاينمان والخرائط', sub: 'اشرح لتفهم مع خريطة مفاهيم', render: function () { cFeynman(); } },
  { id: 'compare', group: 'study', tone: 'slate', title: 'جداول المقارنة', sub: 'مقارنة ذكية ويدوية مع تصدير PDF', render: function () { cCompare(); } },

  { id: 'schedule', group: 'plan', tone: '', title: 'الدوام والحرمان', sub: 'جدول أسبوعي، غياب، وساعات مذاكرة', render: function () { cSchedule(); } },
  { id: 'compass', group: 'plan', tone: 'slate', title: 'البوصلة الأكاديمية', sub: 'رادار الامتحانات وتوقّع المعدل', render: function () { cCompass(); } },
  { id: 'life', group: 'plan', tone: 'bronze', title: 'حياتي والجدول', sub: 'تنظيم الوقت والامتحانات والتذكيرات', render: function () { vLife(); } },
  { id: 'hw', group: 'plan', tone: '', title: 'الواجبات', sub: 'متابعة التسليمات والمواعيد', render: function () { cHw(); } },
  { id: 'prog', group: 'plan', tone: 'sage', title: 'إنجازاتي', sub: 'المستوى والنقاط والشارات', render: function () { cProg(); } },
  { id: 'gpa', group: 'plan', tone: 'slate', title: 'حاسبة المعدل', sub: 'المعدل المئوي والـ GPA', render: function () { cGpa(); } },

  { id: 'search', group: 'studio', tone: '', title: 'البحث الشامل', sub: 'ابحث بكل محاضراتك وبطاقاتك ومحادثاتك', action: function () { openGlobalSearch(); } },
  { id: 'campus', group: 'studio', tone: '', title: 'الحرم الجامعي', sub: 'حزم الدفعة وبودكاست وتوثيق', render: function () { cCampus(); } },
  { id: 'pdf', group: 'studio', tone: 'bronze', title: 'قارئ PDF فوري', sub: 'افتح أي ملف PDF واقرأه مباشرة', action: function () { openStandalonePdfPicker(); } },
  { id: 'refs', group: 'studio', tone: 'sage', title: 'المراجع والكتب', sub: 'مكتبتك ومصادرك الدراسية', render: function () { cRefs(); } },
  { id: 'wiki', group: 'studio', tone: 'slate', title: 'ويكيبيديا', sub: 'بحث علمي وحفظ كمراجع', render: function () { cWiki(); } },

  { id: 'timer', group: 'focus', tone: '', title: 'مؤقت التركيز', sub: 'بومودورو 25/5 و50/10 مرتبط بالمواد', render: function () { cTimer(); } },
  { id: 'alarm', group: 'focus', tone: 'bronze', title: 'المنبّه الذكي', sub: 'إشعارات الجوال · نغمات · تحديات · قيلولة', render: function () { cAlarm(); } },
  { id: 'calc', group: 'focus', tone: 'slate', title: 'حاسبة علمية', sub: 'دوال مثلثية ولوغاريتمات وسجل', render: function () { cCalc(); } },
  { id: 'ai', group: 'focus', tone: 'sage', title: 'مزوّدو الذكاء', sub: 'Groq وGemini وCerebras وOpenRouter', render: function () { cAi(); } }
];

var _toolsQuery = '';
var _toolsCat = 'all';

function _toolIcon(id, tone) {
  return '<span class="tile-ic ' + (tone || '') + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + (TOOL_SVGS[id] || TOOL_SVGS.tests) + '</svg></span>';
}

function _toolBadgeHtml(id, due, hwOpen, errOpen) {
  if (id === 'cards' && due) return '<span class="tag">' + due + '</span>';
  if (id === 'hw' && hwOpen) return '<span class="tag w">' + hwOpen + '</span>';
  if (id === 'errors' && errOpen) return '<span class="tag w">' + errOpen + '</span>';
  return '';
}

function vToolsHub() {
  if (ACTIVE_TOOL) {
    var tool = TOOLS_CATALOG.find(function (t) { return t.id === ACTIVE_TOOL; });
    if (tool && tool.render) {
      setTopbar(
        tool.title,
        '<button type="button" class="tb-btn" onclick="ACTIVE_TOOL=null;render()">← الأدوات</button>',
        ''
      );
      $('view').innerHTML = '<div id="jt-b"></div>';
      tool.render();
      return;
    }
    ACTIVE_TOOL = null;
  }

  setTopbar(
    'الأدوات',
    '<button type="button" class="tb-btn" onclick="go(\'home\')">← اليوم</button>',
    ''
  );

  $('view').innerHTML =
    '<div class="ui-atelier">' +
      '<img src="./assets/art/tools-atelier.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<div class="ui-atelier-scrim">' +
        '<div><h1>الأدوات الأكاديمية</h1><small>' + TOOLS_CATALOG.length + ' أداة منظّمة للمراجعة والتخطيط والتركيز</small></div>' +
        '<input class="in" id="tools-q" placeholder="ابحث عن أداة…" value="' + esc(_toolsQuery) + '" oninput="_toolsQuery=this.value;renderToolsList()">' +
      '</div>' +
    '</div>' +
    '<div id="tools-cats" class="ui-cat-tabs"></div>' +
    '<div id="tools-list"></div>';
  renderToolsList();
}

function setToolsCat(cat) {
  _toolsCat = cat || 'all';
  renderToolsList();
}

function renderToolsList() {
  var host = $('tools-list');
  var catsHost = $('tools-cats');
  if (!host) return;
  var nq = norm(_toolsQuery).trim();
  var due = dueCards().length;
  var hwOpen = getData().hw.filter(function (h) { return !h.done; }).length;
  var errOpen = (typeof errStats === 'function') ? errStats().open : 0;

  if (catsHost) {
    var tabs = [{ id: 'all', label: 'الكل' }].concat(TOOLS_GROUPS.map(function (g) {
      return { id: g.id, label: g.short };
    }));
    catsHost.innerHTML = tabs.map(function (tb) {
      return '<button type="button" class="pill ' + (_toolsCat === tb.id ? 'on' : '') + '" onclick="setToolsCat(\'' + tb.id + '\')">' + tb.label + '</button>';
    }).join('');
  }

  var spotlightHtml = '';
  if (!nq && _toolsCat === 'all') {
    var spots = TOOLS_SPOTLIGHT.map(function (id) {
      return TOOLS_CATALOG.find(function (t) { return t.id === id; });
    }).filter(Boolean);
    spotlightHtml = '<div class="sec-lbl"><span>الأكثر استخداماً</span></div>' +
      '<div class="ui-spotlight-grid">' +
        spots.map(function (t) {
          var badge = _toolBadgeHtml(t.id, due, hwOpen, errOpen);
          var clk = t.action ? 'runDirectTool(\'' + t.id + '\')' : 'openTool(\'' + t.id + '\')';
          return '<button type="button" class="ui-spot-card" onclick="' + clk + '">' +
            '<div class="ui-spot-top">' + _toolIcon(t.id, t.tone) + badge + '</div>' +
            '<div><b>' + t.title + '</b><small style="display:block;margin-top:2px">' + t.sub + '</small></div>' +
          '</button>';
        }).join('') +
      '</div>';
  }

  var visibleGroups = _toolsCat === 'all' ? TOOLS_GROUPS : TOOLS_GROUPS.filter(function (g) { return g.id === _toolsCat; });
  var html = visibleGroups.map(function (g) {
    var items = TOOLS_CATALOG.filter(function (t) {
      return t.group === g.id && (!nq || norm(t.title + ' ' + t.sub).indexOf(nq) > -1);
    });
    if (!items.length) return '';
    return '<div class="sec-lbl"><span>' + g.title + '</span><span>' + items.length + '</span></div>' +
      '<div class="ui-row-group">' +
        items.map(function (t) {
          var badge = _toolBadgeHtml(t.id, due, hwOpen, errOpen);
          var clk = t.action ? 'runDirectTool(\'' + t.id + '\')' : 'openTool(\'' + t.id + '\')';
          return '<button type="button" class="ui-row" onclick="' + clk + '">' +
            _toolIcon(t.id, t.tone) +
            '<span class="grow"><b>' + t.title + '</b><small>' + t.sub + '</small></span>' +
            badge +
            uiChevronSvg() +
          '</button>';
        }).join('') +
      '</div>';
  }).join('');

  host.innerHTML = spotlightHtml + (html || uiEmptyArt('لا توجد أداة مطابقة', 'جرّب كلمة بحث أخرى أو اختر «الكل».'));
}

function runDirectTool(id) {
  var t = TOOLS_CATALOG.find(function (x) { return x.id === id; });
  if (t && t.action) t.action();
}
