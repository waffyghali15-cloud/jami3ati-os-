/* ============================================================================
   مساعدات الرسوم التحريرية والرسوم البيانية الناعمة — جامعتي OS v66
   رسوم SVG خفيفة وسلسة متوافقة مع الوضعين الفاتح والداكن دون أي مكتبات خارجية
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

  /* أيقونة خطّية موحّدة */
  window.uiIconSvg = function (paths, size) {
    var sz = size || 18;
    return '<svg viewBox="0 0 24 24" width="' + sz + '" height="' + sz + '" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  };

  /* حالة فارغة فنية هادئة تعتمد على رسمة المكتب التحريرية */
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

  /* حلقة تقدّم دائرية متدرّجة (تيراكوتا ← نحاس عتيق) */
  window.uiProgressRing = function (pct, size, stroke) {
    var p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    var sz = size || 66;
    var sw = stroke || 6;
    var r = (sz / 2) - sw;
    var c = 2 * Math.PI * r;
    var off = c * (1 - p / 100);
    var gid = 'ui-rg-' + sz + '-' + p;
    return '<div class="ui-ring" style="width:' + sz + 'px;height:' + sz + 'px">' +
      '<svg viewBox="0 0 ' + sz + ' ' + sz + '" aria-hidden="true">' +
        '<defs><linearGradient id="' + gid + '" x1="0%" y1="0%" x2="100%" y2="100%">' +
          '<stop offset="0%" stop-color="var(--gold)"/>' +
          '<stop offset="100%" stop-color="var(--b)"/>' +
        '</linearGradient></defs>' +
        '<circle cx="' + (sz / 2) + '" cy="' + (sz / 2) + '" r="' + r + '" fill="none" stroke="var(--c3)" stroke-width="' + sw + '"/>' +
        '<circle cx="' + (sz / 2) + '" cy="' + (sz / 2) + '" r="' + r + '" fill="none" stroke="url(#' + gid + ')" stroke-width="' + sw + '" stroke-linecap="round" ' +
          'stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 ' + (sz / 2) + ' ' + (sz / 2) + ')"/>' +
      '</svg>' +
      '<span class="ui-ring-val">' + p + '%</span>' +
    '</div>';
  };

  /* ميدالية حرف أول أنيقة للملف الشخصي */
  window.uiAvatar = function (name, size) {
    var clean = String(name || 'ط').trim();
    var ch = clean ? clean.charAt(0).toUpperCase() : 'ط';
    var sz = size || 52;
    return '<span class="ui-avatar" style="width:' + sz + 'px;height:' + sz + 'px;font-size:' + Math.round(sz * 0.44) + 'px" aria-hidden="true">' + _esc(ch) + '</span>';
  };

  /* مخطط مساحي انسيابي لآخر 7 أيام (يستبدل الأعمدة المستطيلة الثقيلة) */
  window.uiAreaSparkline = function (values, labels, todayIdx) {
    var vals = Array.isArray(values) && values.length ? values.map(function (v) { return Math.max(0, Number(v) || 0); }) : [0, 0, 0, 0, 0, 0, 0];
    var lbls = Array.isArray(labels) && labels.length === vals.length ? labels : vals.map(function () { return ''; });
    var n = vals.length;
    var W = 320, H = 96;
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

    var gridY1 = (padTop).toFixed(1);
    var gridY2 = (padTop + innerH * 0.5).toFixed(1);

    var dots = pts.map(function (pt, idx) {
      if (idx === tIdx) {
        return '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="8" fill="var(--a-soft)"/>' +
          '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="4" fill="var(--b)" stroke="var(--card)" stroke-width="2"/>';
      }
      if (pt.v > 0) {
        return '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="2.6" fill="var(--card)" stroke="var(--a)" stroke-width="1.8"/>';
      }
      return '';
    }).join('');

    var peakVal = hasAny ? (tPt.v > 0 ? tPt.v : maxV) : 0;
    var badgeHtml = '<text x="' + tPt.x.toFixed(1) + '" y="' + Math.max(11, tPt.y - 10).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="var(--b)">' + (peakVal > 0 ? peakVal : '') + '</text>';

    var lblRow = '<div class="ui-spark-lbls" dir="ltr">' + lbls.map(function (l, i) {
      return '<span class="' + (i === tIdx ? 'today' : '') + '">' + _esc(l) + '</span>';
    }).join('') + '</div>';

    return '<div class="ui-spark">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" dir="ltr" role="img" aria-label="نشاط آخر 7 أيام">' +
        '<defs><linearGradient id="ui-sp-fill" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="var(--a)" stop-opacity="0.34"/>' +
          '<stop offset="100%" stop-color="var(--a)" stop-opacity="0.02"/>' +
        '</linearGradient></defs>' +
        '<line x1="' + padX + '" y1="' + gridY1 + '" x2="' + (W - padX) + '" y2="' + gridY1 + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
        '<line x1="' + padX + '" y1="' + gridY2 + '" x2="' + (W - padX) + '" y2="' + gridY2 + '" stroke="var(--line)" stroke-dasharray="3 4"/>' +
        '<line x1="' + padX + '" y1="' + baseY + '" x2="' + (W - padX) + '" y2="' + baseY + '" stroke="var(--line-strong)"/>' +
        '<path d="' + areaD + '" fill="url(#ui-sp-fill)"/>' +
        '<path d="' + lineD + '" fill="none" stroke="var(--b)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="' + (hasAny ? '1' : '0.45') + '"/>' +
        dots + badgeHtml +
      '</svg>' +
      lblRow +
    '</div>';
  };
})();
