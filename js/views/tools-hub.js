/* ============================================================================
   بوابة الأدوات الأكاديمية — جامعتي OS v67
   بانر أتيليه ياقوتي + 4 بطاقات بوابات فئات مصوّرة + رموز ثنائية الطبقة عالية الجودة
============================================================================ */
var TOOLS_GROUPS = [
  { id: 'study', title: 'المراجعة والاختبارات', short: 'المراجعة', sub: 'اختبارات، أخطاء، بطاقات', art: './assets/art/cat-study.jpg' },
  { id: 'plan', title: 'التنظيم والأداء', short: 'التنظيم', sub: 'الدوام، البوصلة، المعدّل', art: './assets/art/cat-plan.jpg' },
  { id: 'studio', title: 'المصادر والاستوديو', short: 'المصادر', sub: 'بحث شامل، PDF، مراجع', art: './assets/art/cat-studio.jpg' },
  { id: 'focus', title: 'التركيز والذكاء', short: 'التركيز', sub: 'مؤقّت، منبّه، حاسبة، AI', art: './assets/art/cat-focus.jpg' }
];

var TOOL_SVGS = {
  tests: 'tests', errors: 'errors', compare: 'compare', search: 'search',
  oral: 'oral', feynman: 'feynman', cards: 'cards', compass: 'compass',
  life: 'life', schedule: 'schedule', hw: 'hw', prog: 'prog', gpa: 'gpa',
  campus: 'campus', pdf: 'pdf', refs: 'refs', wiki: 'wiki',
  timer: 'timer', alarm: 'alarm', calc: 'calc', ai: 'ai'
};

var TOOLS_SPOTLIGHT = ['schedule', 'errors', 'compass', 'pdf'];

var TOOLS_CATALOG = [
  { id: 'tests', group: 'study', tone: '', title: 'الاختبارات', sub: 'امتحانات صارمة مدقّقة بالاقتباس الحرفي', render: function () { vTests(); } },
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
  { id: 'refs', group: 'studio', tone: 'sage', title: 'المكتبة الأكاديمية', sub: 'الكتب والمراجع · فهرسة كاملة وشرح وأسئلة موثّقة', render: function () { cRefs(); } },
  { id: 'wiki', group: 'studio', tone: 'slate', title: 'ويكيبيديا', sub: 'بحث علمي وحفظ كمراجع', render: function () { cWiki(); } },

  { id: 'timer', group: 'focus', tone: '', title: 'مؤقت التركيز', sub: 'بومودورو 25/5 و50/10 مرتبط بالمواد', render: function () { cTimer(); } },
  { id: 'alarm', group: 'focus', tone: 'bronze', title: 'المنبّه الذكي', sub: 'إشعارات الجوال · نغمات · تحديات · قيلولة', render: function () { cAlarm(); } },
  { id: 'calc', group: 'focus', tone: 'slate', title: 'حاسبة علمية', sub: 'دوال مثلثية ولوغاريتمات وسجل', render: function () { cCalc(); } },
  { id: 'ai', group: 'focus', tone: 'sage', title: 'مزوّدو الذكاء', sub: 'Groq وGemini وCerebras وOpenRouter', render: function () { cAi(); } }
];

var _toolsQuery = '';
var _toolsCat = 'all';

var TOOL_OS_ICONS = {
  tests: 'tool-quiz',
  errors: 'tool-errors',
  oral: 'lib-audio',
  cards: 'slot-flashcards',
  feynman: 'portal-teachback',
  compare: 'portal-past-exams',
  schedule: 'tool-schedule',
  compass: 'stat-target',
  life: 'slot-next-exam',
  hw: 'portal-homework',
  prog: 'stat-trophy',
  gpa: 'tool-gpa',
  search: 'nav-library',
  campus: 'subj-general',
  pdf: 'lib-pdf',
  refs: 'lib-bookmark',
  wiki: 'subj-science',
  timer: 'tool-pomodoro',
  alarm: 'slot-deadline',
  calc: 'subj-math',
  ai: 'nav-assistant'
};

function _toolIcon(id, tone) {
  var osKey = TOOL_OS_ICONS[id];
  var ic = (osKey && typeof renderOsIcon === 'function')
    ? renderOsIcon(osKey, { size: 30 })
    : (typeof uiIcon === 'function'
      ? uiIcon(TOOL_SVGS[id] || 'tests', 24)
      : '<svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="9"/></svg>');
  return '<span class="tile-ic ' + (tone || '') + '" aria-hidden="true">' + ic + '</span>';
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
        (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('ACTIVE_TOOL=null;render()', 'الأدوات') : '<button type="button" class="jmt-back-btn" onclick="ACTIVE_TOOL=null;render()">الأدوات</button>'),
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
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml("go('home')", 'المعلّم') : '<button type="button" class="jmt-back-btn" onclick="go(\'home\')">المعلّم</button>'),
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

  /* بطاقات بوابات الفئات المصوّرة الأربعة */
  var catCardsHtml = '';
  if (!nq) {
    catCardsHtml = '<div class="sec-lbl"><span>البوابات حسب القسم</span></div>' +
      '<div class="ui-cat-grid">' +
        TOOLS_GROUPS.map(function (g) {
          var cnt = TOOLS_CATALOG.filter(function (t) { return t.group === g.id; }).length;
          return '<button type="button" class="ui-cat-card ' + (_toolsCat === g.id ? 'on' : '') + '" onclick="setToolsCat(\'' + (_toolsCat === g.id ? 'all' : g.id) + '\')">' +
            '<img src="' + g.art + '" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' +
            '<span class="ui-cat-count">' + cnt + '</span>' +
            '<span class="ui-cat-meta"><b>' + g.short + '</b><small>' + g.sub + '</small></span>' +
          '</button>';
        }).join('') +
      '</div>';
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

  host.innerHTML = catCardsHtml + spotlightHtml + (html || uiEmptyArt('لا توجد أداة مطابقة', 'جرّب كلمة بحث أخرى أو اختر «الكل».'));
}

function runDirectTool(id) {
  var t = TOOLS_CATALOG.find(function (x) { return x.id === id; });
  if (t && t.action) t.action();
}
