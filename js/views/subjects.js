/* ============================================================================
   تبويب المواد (Subjects Grid + Subject Detail + CRUD)
============================================================================ */
var jmtSubjOpen = null, jmtSubjTab = 'lecs', jmtKeep = 0, jmtSubjList = [], jmtFrm = null;

var JMT_SJ_COLORS = ['#183a5c', '#1a5244', '#234a70', '#694e2a', '#7c5d26', '#194e5a', '#632b38', '#2a3748', '#1e4252', '#3f5330'];
var JMT_SJ_ICONS = {
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M8 8h8M8 12h6"/>',
  flask: '<path d="M9 3h6M10 3v6.5L4.6 18.4a2 2 0 0 0 1.7 3.1h11.4a2 2 0 0 0 1.7-3.1L14 9.5V3"/><path d="M7.5 15h9"/>',
  atom: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  sigma: '<path d="M18 5H6l6 7-6 7h12"/>',
  dna: '<path d="M8 3c0 5 8 5 8 9s-8 4-8 9"/><path d="M16 3c0 5-8 5-8 9s8 4 8 9"/><path d="M9.5 6.5h5M9 17.5h6M8.6 12h6.8"/>',
  heart: '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/><path d="M7 12h3l1.5-3 2 6 1.5-3H17"/>',
  code: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/>',
  scale: '<path d="M12 3v18M6 21h12M5 7h14"/><path d="M5 7l-3 7a3.5 3.5 0 0 0 6 0zM19 7l-3 7a3.5 3.5 0 0 0 6 0z"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4z"/>'
};
var JMT_UI_ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'
};
var JMT_SJ_KEYS = [
  ['flask', /كيمي|chem/], ['atom', /فيزي|physic|ميكانيك|كمي/],
  ['sigma', /رياض|math|تفاضل|تكامل|جبر|احصاء|إحصاء|stat|calcul/],
  ['dna', /احياء|أحياء|bio|خلي|وراث|جين/],
  ['heart', /طب|تشريح|جراح|صيدل|تمريض|med|anat|pharm|فيزيولوج|مرض/],
  ['code', /برمج|حاسب|حاسوب|خوارزم|code|program|comput|data|شبكات|معلوماتي/],
  ['scale', /قانون|حقوق|law|شريع/], ['chart', /اقتصاد|محاسب|ادار|إدار|تسويق|econ|account|market|مال/],
  ['bolt', /هندس|كهرب|دارات|الكترون|إلكترون|eng|circuit/],
  ['globe', /تاريخ|جغراف|history|geo|سياس/],
  ['brain', /نفس|فلسف|اجتماع|psych|philos|socio|تربي/],
  ['book', /لغ|ادب|أدب|انجليز|إنجليز|عربي|english|arab|lang|literat/]
];

function jmtIc(n, size, extra) {
  return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + (extra || '') + '>' + (JMT_SJ_ICONS[n] || JMT_UI_ICONS[n] || JMT_SJ_ICONS.book) + '</svg>';
}

function jmtSjHash(t) { var h = 0; for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; }
function jmtShade(hex, k) {
  var n = parseInt(hex.slice(1), 16);
  var r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

var _JMT_LOUD_COL_RE = /^#(4f46e5|6366f1|7c3aed|4c1d95|2563eb|1d4ed8|3b82f6|8b5cf6|9333ea)$/i;
function jmtSjMeta(name) {
  var d = getData(), m = (d.subjectMeta && d.subjectMeta[name]) || {}, ic = m.icon, low = String(name).toLowerCase();
  if (!ic || !JMT_SJ_ICONS[ic]) {
    ic = 'book';
    for (var i = 0; i < JMT_SJ_KEYS.length; i++) {
      if (JMT_SJ_KEYS[i][1].test(low)) { ic = JMT_SJ_KEYS[i][0]; break; }
    }
  }
  var rawCol = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '';
  var col = (rawCol && !_JMT_LOUD_COL_RE.test(rawCol)) ? rawCol : JMT_SJ_COLORS[jmtSjHash(String(name)) % JMT_SJ_COLORS.length];
  return { icon: ic, color: col };
}

function jmtSubjects() {
  var d = getData(), map = {};
  function add(n) { n = String(n || '').trim(); if (!n) return null; if (!map[n]) map[n] = { name: n, lecs: [], exams: [], weekly: 0 }; return map[n]; }
  Object.keys(d.subjectMeta || {}).forEach(add);
  d.lectures.forEach(function (l) { var s = add(l.subject); if (s) s.lecs.push(l); });
  d.exams.forEach(function (e) { var s = add(e.subject); if (s) s.exams.push(e); });
  d.weekly.forEach(function (w) { var s = add(w.subject); if (s) s.weekly++; });
  return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
}

function jmtSjStats(s) {
  var pages = 0, seen = 0;
  s.lecs.forEach(function (l) { var n = lecPages(l).length; pages += n; seen += Math.min(n, l.maxPage || 0); });
  return { n: s.lecs.length, pages: pages, pct: pages ? Math.round(seen / pages * 100) : 0 };
}

function jmtNextExam(s) {
  var best = null, now = Date.now();
  s.exams.forEach(function (e) {
    var t = new Date(e.date + 'T' + (e.time || '09:00') + ':00').getTime();
    if (t + 3 * 36e5 > now && (!best || t < best)) best = t;
  });
  if (!best) return null;
  var dd = Math.ceil((best - now) / 864e5);
  return dd <= 0 ? 'امتحان اليوم' : dd === 1 ? 'امتحان غداً' : dd === 2 ? 'امتحان بعد يومين' : dd <= 10 ? 'امتحان بعد ' + dd + ' أيام' : 'امتحان بعد ' + dd + ' يوماً';
}

function vLectures() {
  if (jmtSubjOpen !== null) return jmtVSubject();
  var d = getData();
  jmtSubjList = jmtSubjects();

  setTopbar(
    'موادي',
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml("go('home')", 'اليوم') : '<button type="button" class="jmt-back-btn" onclick="go(\'home\')">اليوم</button>'),
    '<button type="button" class="tb-btn" onclick="openStandalonePdfPicker()">' + (typeof uiIcon === 'function' ? uiIcon('pdf', 15) : '') + 'PDF</button>'
  );

  var cards = jmtSubjList.map(function (s, i) {
    var m = jmtSjMeta(s.name), st = jmtSjStats(s), ex = jmtNextExam(s);
    var att = typeof attCalc === 'function' ? attCalc(s.name) : null;
    var attWarn = att && (att.level === 'danger' || att.level === 'deprived') && att.absentCount > 0;
    var sIco = (typeof renderOsIcon === 'function' && typeof resolveSubjectIcon === 'function')
      ? renderOsIcon(resolveSubjectIcon(s.name), { size: 32 })
      : jmtIc(m.icon, 22);
    return '<button type="button" class="sj-card" onclick="jmtOpenSubj(' + i + ')">' +
      '<span class="sj-wm">' + jmtIc(m.icon, 142) + '</span>' +
      '<span class="sj-tile">' + sIco + '</span>' +
      (ex ? '<span class="sj-ex">' + ex + '</span>' : (attWarn ? '<span class="sj-att-dot" title="تنبيه غياب"></span>' : '')) +
      '<span class="sj-name">' + esc(s.name) + '</span>' +
      '<span class="sj-meta">' + st.n + ' محاضرة · ' + st.pages + ' صفحة' + (st.pct ? ' · <span class="sj-pct" dir="ltr">' + st.pct + '%</span>' : '') + '</span>' +
      '<span class="sj-bar"><i style="width:' + st.pct + '%"></i></span></button>';
  }).join('');

  $('view').innerHTML =
    '<div class="ui-portal-banner light">' +
      '<img src="./assets/art/portal-subjects.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<div class="ui-portal-scrim">' +
        '<div>' +
          '<span class="ui-portal-eyebrow">' + (typeof uiIcon === 'function' ? uiIcon('subjects', 12) : '') + ' المكتبة الأكاديمية</span>' +
          '<h1>موادي</h1>' +
          '<p class="ui-portal-sub">' + jmtSubjList.length + ' مادة · ' + d.lectures.length + ' محاضرة · استوديو البودكاست الكامل</p>' +
        '</div>' +
        '<div class="ui-portal-acts">' +
          '<button type="button" class="btn sm" onclick="jmtSubjForm(false)">' + (typeof uiIcon === 'function' ? uiIcon('plus', 15) : '＋') + 'مادة جديدة</button>' +
          '<button type="button" class="btn g sm" onclick="lecForm()">' + (typeof uiIcon === 'function' ? uiIcon('plus', 15) : '＋') + 'محاضرة</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<input class="in" id="sj-q" placeholder="ابحث في كل محاضراتك…" oninput="jmtSjSearch(this.value)" style="margin-bottom:12px">' +
    '<div id="sj-grid">' + (cards
      ? '<div class="sj-grid">' + cards + '</div>'
      : uiEmptyArt(
          'ابدأ بإضافة مادتك الأولى',
          'نظّم محاضراتك من PDF أو صور أو نص واستمتع بالبودكاست الكامل.',
          '<button type="button" class="btn sm" onclick="jmtSubjForm(false)">' + (typeof uiIcon === 'function' ? uiIcon('plus', 15) : '＋') + 'إضافة مادة</button>'
        )) + '</div>' +
    '<div id="lec-list" style="display:none"></div>';
}

function jmtSjSearch(q) {
  var g = $('sj-grid'), l = $('lec-list');
  if (!g || !l) return;
  if (!String(q).trim()) { g.style.display = ''; l.style.display = 'none'; l.innerHTML = ''; return; }
  g.style.display = 'none';
  l.style.display = '';
  lecSearch(q);
}

function jmtOpenSubj(i) { var s = jmtSubjList[i]; if (!s) return; jmtSubjOpen = s.name; jmtSubjTab = 'lecs'; render(); }
function jmtSubjBack() { jmtSubjOpen = null; render(); }

function jmtDocThumb(color) {
  return '<span class="lc-th ph" style="color:' + color + '"><svg viewBox="0 0 40 52" width="50" height="64" aria-hidden="true"><rect x="1" y="1" width="38" height="50" rx="6" fill="currentColor" opacity=".14"/><path d="M8 13h24M8 20h24M8 27h24M8 34h15" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".6"/></svg></span>';
}

function jmtLecRow(l, color) {
  var n = lecPages(l).length, m = l.maxPage || 0, pct = n ? Math.round(Math.min(n, m) / n * 100) : 0, id = esc(l.id), im = l.thumb || l.img;
  var podP = (typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) ? GeminiTTS.getBestProgressForLecture(l.id) : null;
  var podIc = typeof uiIcon === 'function' ? uiIcon('headphones', 18) : jmtIc('headphones', 18);
  var trIc = typeof uiIcon === 'function' ? uiIcon('trash', 17) : jmtIc('trash', 17);
  return '<div class="lc" onclick="viewLecture(\'' + id + '\')">' +
    (im ? '<img class="lc-th" alt="" src="' + esc(im) + '">' : jmtDocThumb(color)) +
    '<span class="lc-b"><b>' + esc(l.title) + '</b><small>' + n + ' صفحة' + (l.pdfId ? ' · PDF' : '') + (l.proof ? ' · منقّحة' : '') + (pct ? ' · ' + pct + '%' : '') + (podP && podP.pct > 0 ? ' · صوت ' + podP.pct + '%' : '') + '</small>' +
    '<span class="sj-bar dk"><i style="width:' + pct + '%"></i></span></span>' +
    '<button type="button" class="lc-x" style="color:var(--b)" aria-label="استماع للبودكاست الكامل" onclick="event.stopPropagation();openSubjectPodcast(jmtSubjOpen,\'' + id + '\')" title="استوديو البودكاست الكامل">' + podIc + '</button>' +
    '<button type="button" class="lc-x" aria-label="حذف" onclick="event.stopPropagation();delLecture(\'' + id + '\')">' + trIc + '</button></div>';
}

function jmtSubjectTestQuick(subj) {
  if (typeof TS !== 'undefined') { TS.mode = 'subject'; TS.sub = subj; }
  openTool('tests');
}

function jmtVSubject() {
  var name = jmtSubjOpen, s = null;
  jmtSubjects().forEach(function (x) { if (x.name === name) s = x; });
  if (!s) { jmtSubjOpen = null; return vLectures(); }
  var d = getData(), ek = ea(name);

  setTopbar(
    name,
    (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('jmtSubjBack()', 'المواد') : '<button type="button" class="jmt-back-btn" onclick="jmtSubjBack()">المواد</button>'),
    '<button type="button" class="tb-btn" onclick="jmtSubjForm(true)">' + (typeof uiIcon === 'function' ? uiIcon('pen', 14) : '') + 'تعديل</button>'
  );

  var m = jmtSjMeta(name), st = jmtSjStats(s), ex = jmtNextExam(s);
  var lecs = s.lecs.slice().sort(function (a, b) { return a.title.localeCompare(b.title, 'ar', { numeric: true }) || a.created - b.created; });
  var att = (typeof attCalc === 'function') ? attCalc(name) : null;

  /* البحث عن آخر موضع استماع محفوظ في هذه المادة لعرض زر المتابعة */
  var resumeLec = null, resumeProg = null;
  if (typeof GeminiTTS !== 'undefined' && GeminiTTS.getBestProgressForLecture) {
    lecs.forEach(function (x) {
      var p = GeminiTTS.getBestProgressForLecture(x.id);
      if (p && p.pct > 0 && p.pct < 100 && (!resumeProg || (p.updatedAt || 0) > (resumeProg.updatedAt || 0))) {
        resumeProg = p;
        resumeLec = x;
      }
    });
  }
  var podIco = (typeof renderOsIcon === 'function') ? renderOsIcon('lib-audio', { size: 36 }) : (typeof uiIcon === 'function' ? uiIcon('headphones', 24) : jmtIc('headphones', 24));
  var podCta =
    '<button type="button" class="sj-pod-hero" onclick="openSubjectPodcast(jmtSubjOpen' + (resumeLec ? ',\'' + esc(resumeLec.id) + '\'' : '') + ')">' +
      '<img class="sj-pod-art" src="./assets/art/portal-podcast.jpg" alt="" decoding="async" onerror="this.style.display=\'none\'">' +
      '<span class="sj-pod-glow" aria-hidden="true"></span>' +
      '<span class="sj-pod-icon" aria-hidden="true">' + podIco + '</span>' +
      '<span class="sj-pod-body">' +
        '<span class="sj-pod-badge">استوديو Gemini 3.8 · قراءة حرفية كاملة</span>' +
        '<b>بودكاست وصوت المادة الكامل</b>' +
        '<small>' + (resumeLec
          ? ('متابعة «' + esc(resumeLec.title) + '» من حيث توقفت (' + resumeProg.pct + '%)')
          : 'استمع لكل محاضرة كاملة حرفياً · متابعة فورية · تحميل أوفلاين') + '</small>' +
      '</span>' +
      '<span class="sj-pod-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
    '</button>';

  var seg =
    '<div class="seg" style="margin-bottom:14px">' +
      '<button type="button" class="' + (jmtSubjTab === 'lecs' ? 'on' : '') + '" onclick="jmtSubjTab=\'lecs\';jmtVSubject()">المحاضرات</button>' +
      '<button type="button" class="' + (jmtSubjTab === 'att' ? 'on' : '') + '" onclick="jmtSubjTab=\'att\';jmtVSubject()">الحضور والجدول' + (att && (att.level === 'danger' || att.level === 'deprived') && att.absentCount > 0 ? ' •' : '') + '</button>' +
      '<button type="button" class="' + (jmtSubjTab === 'stats' ? 'on' : '') + '" onclick="jmtSubjTab=\'stats\';jmtVSubject()">الملخص والأداء</button>' +
    '</div>';

  var tabBody = '';
  if (jmtSubjTab === 'att') {
    tabBody = (typeof renderSubjectAttendanceCard === 'function' ? renderSubjectAttendanceCard(name) : '') +
      (typeof renderSubjectWeeklyCard === 'function' ? renderSubjectWeeklyCard(name) : '');
  } else if (jmtSubjTab === 'stats') {
    var subjRes = (d.results || []).filter(function (r) { return r.subject === name; });
    var avgScore = subjRes.length ? Math.round(subjRes.reduce(function (a, r) { return a + (+r.pct || 0); }, 0) / subjRes.length) : null;
    var wkMin = (typeof subjectWeeklyMinutes === 'function') ? subjectWeeklyMinutes(name, 7) : 0;
    var subjDue = (typeof dueCards === 'function') ? dueCards().filter(function (c) { return c.subject === name; }).length : 0;
    var upExams = s.exams.filter(isUpcoming).sort(function (a, b) { return examTs(a) - examTs(b); });
    var pred = (typeof CognitiveEngine !== 'undefined' && CognitiveEngine.predictScore) ? CognitiveEngine.predictScore(d, name) : null;
    var readyCardHtml = pred
      ? '<div class="sj-ready-card">' +
          '<div class="hd" style="margin-bottom:8px"><b>مؤشّر الجاهزية والعلامة المتوقّعة</b>' +
          '<span class="chip ' + (pred.calibrated ? 'ok' : '') + '">' + (pred.calibrated ? (pred.score + '% ±' + pred.confidenceBand + '%') : 'بانتظار معايرة المستوى') + '</span></div>' +
          '<div class="sj-ready-split">' +
            '<div><small>الحفظ والاسترجاع</small><b dir="ltr">' + (pred.recallScore != null ? pred.recallScore + '%' : '—') + '</b></div>' +
            '<div><small>الفهم والاستنتاج</small><b dir="ltr">' + (pred.transferScore != null ? pred.transferScore + '%' : '—') + '</b></div>' +
          '</div>' +
        '</div>'
      : '';
    tabBody =
      readyCardHtml +
      '<div class="ch-kpis">' +
        '<div><b>' + (avgScore == null ? '—' : avgScore + '%') + '</b>متوسط الاختبارات</div>' +
        '<div><b>' + st.pct + '%</b>نسبة القراءة</div>' +
        '<div><b>' + wkMin + ' د</b>مذاكرة الأسبوع</div>' +
        '<div><b>' + subjDue + '</b>بطاقة مستحقة</div>' +
      '</div>' +
      (att ? '<div class="card" style="cursor:pointer" onclick="jmtSubjTab=\'att\';jmtVSubject()">' +
        '<div class="hd" style="margin-bottom:4px"><b style="font-size:14px">حالة الغياب والحرمان</b><span class="chip ' + att.chipCls + '">' + att.label + '</span></div>' +
        '<small>' + att.absentCount + ' من ' + att.maxAllowed + ' غياب مسموح · متبقّي ' + att.remaining + '</small>' +
        '<div class="att-bar ' + att.level + '" style="margin-top:8px"><i style="width:' + att.pct + '%"></i></div></div>' : '') +
      '<div class="sec-lbl"><span>الامتحانات القادمة</span><span>' + upExams.length + '</span></div>' +
      (upExams.length
        ? upExams.map(function (e) {
          return '<div class="it"><span class="grow"><b>' + esc(e.kind || 'امتحان') + ' · ' + esc(name) + '</b><small>' + fmtDate(e.date) + (e.time ? ' · ' + fmtTime(e.time) : '') + (e.hall ? ' · ' + esc(e.hall) : '') + '</small></span><span class="chip warn">' + fullCd(e.date, e.time) + '</span></div>';
        }).join('')
        : '<div class="box"><small>لا توجد امتحانات قادمة مسجّلة لهذه المادة.</small></div>') +
      '<div class="sec-lbl"><span>إجراءات المادة</span></div>' +
      '<div class="qa-grid">' +
        '<button type="button" class="qa-tile" onclick="openPastExamsModal(decodeURIComponent(\'' + ek + '\'))"><span><b>تحليل الدورات السابقة</b><small>استخلاص الأنماط والنقاط المهمة</small></span></button>' +
        '<button type="button" class="qa-tile" onclick="openTimedExamSimulator(decodeURIComponent(\'' + ek + '\'))"><span><b>محاكاة الامتحان المؤقّت</b><small>تدريب بعدّاد زمني لكل سؤال</small></span></button>' +
        '<button type="button" class="qa-tile" onclick="openLivingCheatSheet(decodeURIComponent(\'' + ek + '\'))"><span><b>ملخّص ليلة الامتحان</b><small>أهم النقاط والمقارنات محلياً</small></span></button>' +
        '<button type="button" class="qa-tile" onclick="openTeachBackModal(decodeURIComponent(\'' + ek + '\'))"><span><b>اشرح الفكرة بأسلوبك</b><small>تثبيت الفهم والتعليل</small></span></button>' +
        '<button type="button" class="qa-tile" onclick="jmtSubjectTestQuick(decodeURIComponent(\'' + ek + '\'))"><span><b>اختبار المادة</b><small>أسئلة فورية ومخصّصة</small></span></button>' +
        '<button type="button" class="qa-tile" onclick="openMasteryMap(jmtSubjOpen)"><span><b>خريطة المواضيع</b><small>تقدّم الفصول والمفاهيم</small></span></button>' +
      '</div>';
  } else {
    tabBody =
      '<div class="row" style="margin-bottom:14px">' +
        '<button type="button" class="btn" onclick="jmtAddLec()">' + jmtIc('plus', 17) + 'إضافة محاضرة</button>' +
        '<button type="button" class="btn g" onclick="openMasteryMap(jmtSubjOpen)">مواضيع المادة</button>' +
      '</div>' +
      (lecs.length
        ? '<div class="sec-lbl"><span>محاضرات المادة</span><span>' + lecs.length + '</span></div>' + lecs.map(function (l) { return jmtLecRow(l, m.color); }).join('')
        : uiEmptyArt(
            'لا محاضرات بعد',
            'أضف ملف PDF أو صوراً أو نصاً لتبدأ القراءة والاستماع.',
            '<button type="button" class="btn sm" onclick="jmtAddLec()">＋ إضافة محاضرة</button>'
          ));
  }

  var bannerIco = (typeof renderOsIcon === 'function' && typeof resolveSubjectIcon === 'function')
    ? renderOsIcon(resolveSubjectIcon(name), { size: 42, eager: true })
    : jmtIc(m.icon, 26);
  $('view').innerHTML =
    '<div class="sj-banner">' +
      '<span class="sj-wm" style="top:-24px">' + jmtIc(m.icon, 160) + '</span>' +
      '<span class="sj-tile big">' + bannerIco + '</span>' +
      '<div style="position:relative"><div class="sj-bn">' + esc(name) + '</div>' +
      '<div class="sj-bm">' + st.n + ' محاضرة · ' + st.pages + ' صفحة' + (st.pct ? ' · ' + st.pct + '% مقروء' : '') + '</div>' +
      (ex ? '<span class="sj-ex static">' + ex + '</span>' : '') + '</div>' +
    '</div>' +
    podCta +
    seg +
    tabBody;
}

function jmtAddLec() {
  lecDraftImg = null;
  lecState = { subject: jmtSubjOpen };
  lecForm(true);
}

function jmtSubjForm(edit) {
  var cur = edit ? jmtSubjOpen : null;
  var m = cur ? jmtSjMeta(cur) : { icon: 'book', color: JMT_SJ_COLORS[jmtSubjects().length % JMT_SJ_COLORS.length] };
  jmtFrm = { old: cur, icon: m.icon, color: m.color };

  openOv(
    '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('closeOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="closeOv()">رجوع</button>') + '<b>' + (cur ? 'تعديل المادة' : 'مادة جديدة') + '</b></div>' +
    '<div class="ov-body">' +
      fld('اسم المادة *', '<input class="in" id="sf-name" maxlength="60" value="' + esc(cur || '') + '">') +
      '<div class="field"><label>الأيقونة</label><div class="sf-icons" id="sf-icons"></div></div>' +
      '<div class="field"><label>اللون</label><div class="sf-cols" id="sf-cols"></div></div>' +
      '<div id="sf-prev"></div>' +
      '<button type="button" class="btn" onclick="jmtSubjSave()">' + (typeof uiIcon === 'function' ? uiIcon('check', 16) : '') + 'حفظ المادة</button>' +
      (cur ? '<button type="button" class="btn d" style="margin-top:8px" onclick="jmtSubjDel()">' + (typeof uiIcon === 'function' ? uiIcon('trash', 16) : '') + 'حذف المادة</button>' : '') +
    '</div>'
  );
  jmtFrmDraw();
}

function jmtFrmDraw() {
  $('sf-icons').innerHTML = Object.keys(JMT_SJ_ICONS).map(function (k) {
    return '<button type="button" class="' + (k === jmtFrm.icon ? 'on' : '') + '" onclick="jmtFrm.icon=\'' + k + '\';jmtFrmDraw()">' + jmtIc(k, 20) + '</button>';
  }).join('');
  $('sf-cols').innerHTML = JMT_SJ_COLORS.map(function (c) {
    return '<button type="button" class="' + (c === jmtFrm.color ? 'on' : '') + '" style="background:' + c + '" onclick="jmtFrm.color=\'' + c + '\';jmtFrmDraw()"></button>';
  }).join('');
  $('sf-prev').innerHTML = '<div class="sj-banner" style="min-height:84px"><span class="sj-wm">' + jmtIc(jmtFrm.icon, 110) + '</span><span class="sj-tile big">' + jmtIc(jmtFrm.icon, 24) + '</span></div>';
}

function jmtSubjSave() {
  var name = ($('sf-name').value || '').trim();
  if (!name) return toast('اكتب اسم المادة');
  var d = getData(), old = jmtFrm.old;
  d.subjectMeta = d.subjectMeta || {};
  if (old && name !== old && jmtSubjects().some(function (s) { return s.name === name; })) return toast('يوجد مادة بهذا الاسم');
  var prevMeta = (old && d.subjectMeta[old]) || d.subjectMeta[name] || {};
  if (old && old !== name) {
    d.lectures.forEach(function (l) { if (l.subject === old) l.subject = name; });
    d.exams.forEach(function (e) { if (e.subject === old) e.subject = name; });
    d.weekly.forEach(function (w) { if (w.subject === old) w.subject = name; });
    ['myQuestions', 'results', 'cards', 'hw', 'concepts', 'quizAttempts', 'chats'].forEach(function (k) { (d[k] || []).forEach(function (x) { if (x && x.subject === old) x.subject = name; }); });
    if (typeof attRenameSubject === 'function') attRenameSubject(old, name);
    if (typeof errRenameSubject === 'function') errRenameSubject(old, name);
    if (typeof cmpRenameSubject === 'function') cmpRenameSubject(old, name);
    delete d.subjectMeta[old];
    if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete('subject', old);
    if (typeof OSKernel !== 'undefined' && OSKernel.applyDomainEvent) {
      OSKernel.applyDomainEvent(d, 'subject:renamed', { oldName: old, newName: name });
    }
    jmtSubjOpen = name;
  }
  d.subjectMeta[name] = Object.assign({}, prevMeta, { icon: jmtFrm.icon, color: jmtFrm.color });
  persistData().then(function () { forceCloseOv(); toast('تم الحفظ ✓'); render(); });
}

function jmtSubjDel() {
  var s = null;
  jmtSubjects().forEach(function (x) { if (x.name === jmtSubjOpen) s = x; });
  if (!s) return;
  if (s.lecs.length || s.exams.length || s.weekly) return toast('لا يمكن حذف مادة فيها محاضرات أو امتحانات أو مواعيد');
  openConfirmModal({
    title: 'حذف المادة',
    message: 'هل تريد حذف مادة «' + s.name + '»؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var d = getData();
      if (d.subjectMeta) delete d.subjectMeta[s.name];
      if (typeof SyncEngine !== 'undefined' && SyncEngine.trackDelete) SyncEngine.trackDelete('subject', s.name);
      jmtSubjOpen = null;
      persistData().then(function () { forceCloseOv(); toast('تم الحذف'); render(); });
    }
  });
}
