/* ============================================================================
   مساعدات الرسوم التحريرية والرسوم البيانية الحية — جامعتي OS v73
   - رسوم SVG متحركة (حلقات تقدّم مضيئة + مخطط مساحي متدرّج بنبض اليوم)
   - تتبّع انعكاس ضوئي ناعم للّمس والمؤشر + Parallax خفيف لبانرات 3D
   - متوافقة تماماً مع الوضعين الفاتح والداكن دون أي مكتبات خارجية
============================================================================ */
(function () {
  function _esc(s) {
    return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* سهم تنقّل يساري أنيق لواجهة RTL */
  window.uiChevronSvg = function () {
    return '<svg class="ui-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
  };

  /* زر رجوع ملكي موحّد (RTL Arrow points right) */
  window.uiBackArrowSvg = function (size) {
    var sz = size || 16;
    return '<svg class="jmt-back-arr" viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>';
  };

  window.uiBackBtnHtml = function (onclickJs, label, extraCls, ariaLabel) {
    var lbl = label == null ? 'رجوع' : String(label);
    var cls = 'jmt-back-btn' + (extraCls ? ' ' + extraCls : '');
    var al = ariaLabel || lbl;
    return '<button type="button" class="' + cls + '" onclick="' + onclickJs + '" aria-label="' + _esc(al) + '">' +
      window.uiBackArrowSvg(16) + (lbl ? '<span>' + _esc(lbl) + '</span>' : '') +
    '</button>';
  };

  /* حزمة الأيقونات ثلاثية الأبعاد الشفافة (44 ملف WebP في assets/icons/3d/) */
  var OS_ICON_NAMES = [
    'avatar-student', 'brand-logo',
    'lec-camera', 'lec-folder', 'lec-note',
    'lib-audio', 'lib-bookmark', 'lib-pdf',
    'nav-assistant', 'nav-library', 'nav-profile', 'nav-subjects', 'nav-today', 'nav-tools',
    'portal-cheatsheet', 'portal-homework', 'portal-past-exams', 'portal-teachback', 'portal-timed-exam',
    'set-api-key', 'set-sync', 'set-theme',
    'slot-deadline', 'slot-flashcards', 'slot-next-exam',
    'stat-rest', 'stat-target', 'stat-trophy', 'streak-star',
    'subj-arabic', 'subj-chemistry', 'subj-cs', 'subj-economy', 'subj-general', 'subj-language', 'subj-math', 'subj-physics', 'subj-science',
    'tool-backup', 'tool-errors', 'tool-gpa', 'tool-pomodoro', 'tool-quiz', 'tool-schedule'
  ];
  var OS_ICON_SET = {};
  OS_ICON_NAMES.forEach(function (n) { OS_ICON_SET[n] = 1; });

  var OS_ICON_SIZES = { sm: 20, md: 28, lg: 40, xl: 52 };
  var OS_FALLBACK_MAP = {
    'avatar-student': 'profile', 'brand-logo': 'assistant',
    'lec-camera': 'pdf', 'lec-folder': 'subjects', 'lec-note': 'hw',
    'lib-audio': 'headphones', 'lib-bookmark': 'refs', 'lib-pdf': 'pdf',
    'nav-assistant': 'assistant', 'nav-library': 'refs', 'nav-profile': 'profile',
    'nav-subjects': 'subjects', 'nav-today': 'home', 'nav-tools': 'tools',
    'portal-cheatsheet': 'refs', 'portal-homework': 'hw', 'portal-past-exams': 'compare',
    'portal-teachback': 'feynman', 'portal-timed-exam': 'timer',
    'set-api-key': 'key', 'set-sync': 'cloud', 'set-theme': 'moon',
    'slot-deadline': 'timer', 'slot-flashcards': 'cards', 'slot-next-exam': 'schedule',
    'stat-rest': 'moon', 'stat-target': 'compass', 'stat-trophy': 'prog', 'streak-star': 'prog',
    'subj-arabic': 'refs', 'subj-chemistry': 'tests', 'subj-cs': 'tools',
    'subj-economy': 'compare', 'subj-general': 'subjects', 'subj-language': 'oral',
    'subj-math': 'calc', 'subj-physics': 'compass', 'subj-science': 'tests',
    'tool-backup': 'archive', 'tool-errors': 'errors', 'tool-gpa': 'gpa',
    'tool-pomodoro': 'timer', 'tool-quiz': 'tests', 'tool-schedule': 'schedule'
  };

  window.OS_ICON_NAMES = OS_ICON_NAMES;

  window.resolveSubjectIcon = function (subjectName) {
    var s = String(subjectName || '').toLowerCase();
    if (/فيزي|physic|ميكانيك|كهرب|دارات|ضوء|بصر|موج|كهرومغناطيس|كمي|ثرمو|حرار|مائع|موائع/.test(s)) return 'subj-physics';
    if (/كيمي|chem|عضوي|لاعضوي|تحليلي|تفاعل|جزيئ|ذرة|محاليل/.test(s)) return 'subj-chemistry';
    if (/رياض|math|تفاضل|تكامل|جبر|هندس|احصاء|إحصاء|stat|calcul|تحليل رياضي|احتمال|معادلات تفاضلية/.test(s)) return 'subj-math';
    if (/عربي|ادب|أدب|شعر|بلاغ|نحو|صرف|قرآن|اسلام|إسلام|فقه|تاريخ|جغراف|arab|lit/.test(s)) return 'subj-arabic';
    if (/لغ|انجليز|إنجليز|فرنسي|ألماني|الماني|اسبان|إسبان|ترك|ترجم|english|french|german|lang/.test(s)) return 'subj-language';
    if (/برمج|حاسب|حاسوب|معلوماتي|خوارزم|ذكاء اصطناعي|شبكات|قواعد بيانات|ويب|كود|هندسة برمج|cs|code|comput|program|data|ai/.test(s)) return 'subj-cs';
    if (/اقتصاد|محاسب|إدار|ادار|مال|تسويق|قانون|حقوق|سياس|مشاريع|econ|account|market|law|fin/.test(s)) return 'subj-economy';
    if (/احياء|أحياء|علم حياة|جيولوج|ارض|أرض|طب|تشريح|صيدل|تمريض|جراح|وراث|بيئ|زراع|فلك|bio|geo|med|anat|pharm|earth|science|علوم/.test(s)) return 'subj-science';
    return 'subj-general';
  };

  window.renderOsIcon = function (name, opts) {
    var o = (opts && typeof opts === 'object') ? opts : {};
    var key = OS_ICON_SET[name] ? name : 'subj-general';
    var szRaw = o.size || 'md';
    var px = typeof szRaw === 'number' ? szRaw : (OS_ICON_SIZES[szRaw] || 28);
    var szCls = typeof szRaw === 'string' && OS_ICON_SIZES[szRaw] ? (' os-ico-' + szRaw) : '';
    var cls = 'os-ico' + szCls + (o.cls ? (' ' + o.cls) : '');
    var alt = o.alt != null ? String(o.alt) : '';
    var load = o.eager ? 'eager' : 'lazy';
    var fbKey = o.fallback || OS_FALLBACK_MAP[key] || 'subjects';
    var onErr = "if(!this.dataset.fb){this.dataset.fb='1';var d=document.createElement('span');d.className='os-ico-fb';d.style.width='" + px + "px';d.style.height='" + px + "px';d.innerHTML=(typeof uiIcon==='function'?uiIcon('" + fbKey + "'," + Math.round(px * 0.72) + "):'');this.replaceWith(d);}";
    return '<img class="' + _esc(cls) + '" src="./assets/icons/3d/' + _esc(key) + '.webp" width="' + px + '" height="' + px + '" style="width:' + px + 'px;height:' + px + 'px" alt="' + _esc(alt) + '" loading="' + load + '" decoding="async" draggable="false" onerror="' + _esc(onErr) + '">';
  };

  /* أيقونة خطّية موحّدة */
  window.uiIconSvg = function (paths, size) {
    var sz = size || 18;
    return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  };

  /* حالة فارغة فنية هادئة تعتمد على رسمة المكتب ثلاثية الأبعاد العائمة */
  window.uiEmptyArt = function (title, sub, ctaHtml) {
    return '<div class="ui-empty-art">' +
      '<div class="ui-empty-frame">' +
        '<img src="./assets/art/empty-desk.jpg" alt="" loading="lazy" decoding="async" onerror="this.parentElement.style.display=\'none\'">' +
      '</div>' +
      '<b>' + _esc(title || 'لا توجد عناصر بعد') + '</b>' +
      (sub ? '<small>' + _esc(sub) + '</small>' : '') +
      (ctaHtml ? '<div class="ui-empty-cta">' + ctaHtml + '</div>' : '') +
    '</div>';
  };

  /* حلقة تقدّم دائرية متدرّجة مضيئة (نحاس شامبانيا ← ياقوت بحري) مع رسم تدريجي */
  window.uiProgressRing = function (pct, size, stroke) {
    var p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    var sz = size || 66;
    var sw = stroke || 6;
    var r = (sz / 2) - sw;
    var c = 2 * Math.PI * r;
    var off = c * (1 - p / 100);
    var gid = 'ui-rg-' + sz + '-' + p;
    return '<div class="ui-ring" style="width:' + sz + 'px;height:' + sz + 'px;--ring-circ:' + c.toFixed(1) + '">' +
      '<svg viewBox="0 0 ' + sz + ' ' + sz + '" aria-hidden="true">' +
        '<defs><linearGradient id="' + gid + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
          '<stop offset="0%" stop-color="var(--gold)"/>' +
          '<stop offset="100%" stop-color="var(--b)"/>' +
        '</linearGradient></defs>' +
        '<circle cx="' + (sz / 2) + '" cy="' + (sz / 2) + '" r="' + (r + sw * 0.48) + '" fill="none" stroke="var(--line)" stroke-width="1" stroke-dasharray="2 5"/>' +
        '<circle cx="' + (sz / 2) + '" cy="' + (sz / 2) + '" r="' + r + '" fill="none" stroke="var(--c3)" stroke-width="' + sw + '"/>' +
        '<circle class="ui-ring-arc" cx="' + (sz / 2) + '" cy="' + (sz / 2) + '" r="' + r + '" fill="none" stroke="url(#' + gid + ')" stroke-width="' + sw + '" stroke-linecap="round" ' +
          'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 ' + (sz / 2) + ' ' + (sz / 2) + ')"/>' +
      '</svg>' +
      '<span class="ui-ring-val">' + p + '%</span>' +
    '</div>';
  };

  /* ميدالية حرف أول مجسّمة بإطار نحاسي للملف الشخصي */
  window.uiAvatar = function (name, size) {
    var clean = String(name || 'ط').trim();
    var ch = clean ? clean.charAt(0).toUpperCase() : 'ط';
    var sz = size || 52;
    return '<span class="ui-avatar" style="width:' + sz + 'px;height:' + sz + 'px;font-size:' + Math.round(sz * 0.44) + 'px" aria-hidden="true">' + _esc(ch) + '</span>';
  };

  /* مخطط مساحي انسيابي متحرك لآخر 7 أيام مع نبض نقطة اليوم */
  window.uiAreaSparkline = function (values, labels, todayIdx) {
    var vals = Array.isArray(values) && values.length ? values.map(function (v) { return Math.max(0, Number(v) || 0); }) : [0, 0, 0, 0, 0, 0, 0];
    var lbls = Array.isArray(labels) && labels.length === vals.length ? labels : vals.map(function () { return ''; });
    var n = vals.length;
    var W = 320, H = 98;
    var padX = 16, padTop = 18, padBot = 14;
    var innerW = W - padX * 2;
    var innerH = H - padTop - padBot;
    var maxV = Math.max.apply(null, [1].concat(vals));
    var hasAny = vals.some(function (v) { return v > 0; });

    var pts = vals.map(function (v, i) {
      var x = padX + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
      var y = hasAny ? (padTop + innerH - (v / maxV) * innerH) : (padTop + innerH - 2);
      return { x: x, y: y, v: v };
    });

    /* منحنى Catmull-Rom ناعم إلى Bezier */
    var lineD = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
    for (var i = 0; i < n - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[Math.min(n - 1, i + 2)];
      var c1x = p1.x + (p2.x - p0.x) / 6;
      var c1y = p1.y + (p2.y - p0.y) / 6;
      var c2x = p2.x - (p3.x - p1.x) / 6;
      var c2y = p2.y - (p3.y - p1.y) / 6;
      c1y = Math.max(padTop - 4, Math.min(padTop + innerH + 2, c1y));
      c2y = Math.max(padTop - 4, Math.min(padTop + innerH + 2, c2y));
      lineD += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
    }

    var baseY = (padTop + innerH).toFixed(1);
    var areaD = lineD + ' L ' + pts[n - 1].x.toFixed(1) + ' ' + baseY + ' L ' + pts[0].x.toFixed(1) + ' ' + baseY + ' Z';
    var tIdx = typeof todayIdx === 'number' ? todayIdx : (n - 1);
    var tPt = pts[tIdx] || pts[n - 1];

    var gridY1 = padTop.toFixed(1);
    var gridY2 = (padTop + innerH * 0.5).toFixed(1);

    var dots = pts.map(function (pt, idx) {
      if (idx === tIdx) {
        return '<circle class="ui-spark-beacon" cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="8" fill="var(--gold)"/>' +
          '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="7" fill="var(--gold-soft)"/>' +
          '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="4.2" fill="var(--gold)" stroke="var(--card)" stroke-width="2"/>';
      }
      if (pt.v > 0) {
        return '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="2.8" fill="var(--card)" stroke="var(--b)" stroke-width="1.8"/>';
      }
      return '';
    }).join('');

    var peakVal = hasAny ? (tPt.v > 0 ? tPt.v : maxV) : 0;
    var badgeHtml = '<text x="' + tPt.x.toFixed(1) + '" y="' + Math.max(11, tPt.y - 10).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--b)">' + (peakVal > 0 ? peakVal : '') + '</text>';

    var lblRow = '<div class="ui-spark-lbls" dir="ltr">' + lbls.map(function (l, i) {
      return '<span class="' + (i === tIdx ? 'today' : '') + '">' + _esc(l) + '</span>';
    }).join('') + '</div>';

    return '<div class="ui-spark">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" dir="ltr" role="img" aria-label="نشاط آخر 7 أيام">' +
        '<defs>' +
          '<linearGradient id="ui-sp-fill" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="var(--a)" stop-opacity="0.38"/>' +
            '<stop offset="55%" stop-color="var(--gold)" stop-opacity="0.12"/>' +
            '<stop offset="100%" stop-color="var(--a)" stop-opacity="0.01"/>' +
          '</linearGradient>' +
          '<linearGradient id="ui-sp-stroke" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="var(--a)"/>' +
            '<stop offset="72%" stop-color="var(--b)"/>' +
            '<stop offset="100%" stop-color="var(--gold)"/>' +
          '</linearGradient>' +
        '</defs>' +
        '<line x1="' + padX + '" y1="' + gridY1 + '" x2="' + (W - padX) + '" y2="' + gridY1 + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
        '<line x1="' + padX + '" y1="' + gridY2 + '" x2="' + (W - padX) + '" y2="' + gridY2 + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
        '<line x1="' + padX + '" y1="' + baseY + '" x2="' + (W - padX) + '" y2="' + baseY + '" stroke="var(--line-strong)"/>' +
        '<path class="ui-spark-area" d="' + areaD + '" fill="url(#ui-sp-fill)"/>' +
        '<path class="ui-spark-line" pathLength="100" d="' + lineD + '" fill="none" stroke="url(#ui-sp-stroke)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="' + (hasAny ? '1' : '0.45') + '"/>' +
        dots + badgeHtml +
      '</svg>' +
      lblRow +
    '</div>';
  };

  /* تتبّع انعكاس ضوئي حريري فوق البطاقات التفاعلية (خفيف جداً 60fps) + اهتزاز لمسي خفيف للأزرار الفخمة */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('pointermove', function (ev) {
      var target = ev.target && ev.target.closest ? ev.target.closest('.ui-hero-art, .ui-portal-banner, .ui-cat-card, .rf-book-tile, .lib-card, .sj-card, .card, .bsw-card, .ui-pulse') : null;
      if (!target || !target.getBoundingClientRect) return;
      var r = target.getBoundingClientRect();
      target.style.setProperty('--fx-x', (ev.clientX - r.left).toFixed(0) + 'px');
      target.style.setProperty('--fx-y', (ev.clientY - r.top).toFixed(0) + 'px');
    }, { passive: true });
    document.addEventListener('click', function (ev) {
      if (typeof navigator === 'undefined' || !navigator.vibrate) return;
      var btn = ev.target && ev.target.closest ? ev.target.closest('.btn:not(.g):not(.soft):not(.d), .rf-upload-cta, .bk-brass-cta, .bsw-opt, .bst-back') : null;
      if (btn && !btn.disabled) {
        try { navigator.vibrate(10); } catch (e) {}
      }
    }, { passive: true });
  }
})();
