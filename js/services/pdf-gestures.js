/* سحب وزوم بإصبعين (Pinch-to-Zoom) + نقر مزدوج + تحريك حر لقارئ PDF */
var PdfGestures = (function () {
  function dist(a, b) {
    var dx = a.clientX - b.clientX, dy = a.clientY - b.clientY;
    return Math.sqrt(dx * dx + dy * dy) || 1;
  }

  function applyZoom(stage, cv, z, fx, fy, mx, my) {
    PDF_VIEWER.zoom = Math.round(Math.max(0.85, Math.min(4.0, z)) * 100) / 100;
    if (PDF_VIEWER.zoom > 0.92 && PDF_VIEWER.zoom < 1.08) PDF_VIEWER.zoom = 1.0;
    renderPdfPageToCanvas(PDF_VIEWER.page || 1, cv.id, stage.id).then(function () {
      if (PDF_VIEWER.zoom > 1.05) {
        stage.scrollLeft = Math.max(0, fx * cv.offsetWidth - mx);
        stage.scrollTop = Math.max(0, fy * cv.offsetHeight - my);
      } else {
        stage.scrollLeft = 0;
        stage.scrollTop = 0;
      }
    });
  }

  function attach(stage, cv) {
    if (!stage || !cv || stage._pgBound) return;
    stage._pgBound = 1;
    stage.dir = 'ltr';
    stage.style.touchAction = 'pan-x pan-y';
    stage.style.webkitOverflowScrolling = 'touch';
    var g = { pinch: false, d0: 1, z0: 1, z: 1, fx: 0.5, fy: 0.5, mx: 0, my: 0,
              tx: 0, ty: 0, moved: false, lastTap: 0, lx: 0, ly: 0, skipUntil: 0 };

    stage.addEventListener('click', function (e) {
      if (Date.now() < g.skipUntil) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);

    stage.addEventListener('touchstart', function (e) {
      var curCv = $(cv.id) || cv;
      if (e.touches.length === 2) {
        g.pinch = true; g.moved = true;
        g.d0 = dist(e.touches[0], e.touches[1]);
        g.z0 = PDF_VIEWER.zoom || 1; g.z = g.z0;
        var cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        var cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        var sR = stage.getBoundingClientRect(), cR = curCv.getBoundingClientRect();
        g.mx = cx - sR.left; g.my = cy - sR.top;
        var ox = cx - cR.left, oy = cy - cR.top;
        g.fx = cR.width ? Math.max(0, Math.min(1, ox / cR.width)) : 0.5;
        g.fy = cR.height ? Math.max(0, Math.min(1, oy / cR.height)) : 0.5;
        curCv.style.transformOrigin = ox + 'px ' + oy + 'px';
        curCv.style.willChange = 'transform';
      } else if (e.touches.length === 1) {
        g.tx = e.touches[0].clientX; g.ty = e.touches[0].clientY; g.moved = false;
      }
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      var curCv = $(cv.id) || cv;
      if (g.pinch && e.touches.length === 2) {
        e.preventDefault();
        var r = dist(e.touches[0], e.touches[1]) / g.d0;
        g.z = Math.max(0.85, Math.min(4.0, g.z0 * r));
        curCv.style.transform = 'scale(' + (g.z / g.z0).toFixed(4) + ')';
        var zl = $('pdf-zoom-lbl');
        if (zl) zl.textContent = Math.round(g.z * 100) + '%';
      } else if (e.touches.length === 1 && !g.pinch) {
        var dx = e.touches[0].clientX - g.tx, dy = e.touches[0].clientY - g.ty;
        if (dx * dx + dy * dy > 100) g.moved = true;
      }
    }, { passive: false });

    function onEnd(e) {
      var curCv = $(cv.id) || cv;
      if (g.pinch && e.touches.length < 2) {
        g.pinch = false; g.skipUntil = Date.now() + 350;
        curCv.style.transform = ''; curCv.style.transformOrigin = ''; curCv.style.willChange = '';
        if (Math.abs(g.z - g.z0) > 0.03) applyZoom(stage, curCv, g.z, g.fx, g.fy, g.mx, g.my);
        return;
      }
      if (e.touches.length === 0) {
        if (g.moved) { g.skipUntil = Date.now() + 250; return; }
        var now = Date.now(), dx = g.tx - g.lx, dy = g.ty - g.ly;
        if (now - g.lastTap < 300 && (dx * dx + dy * dy) < 1200) {
          g.lastTap = 0; g.skipUntil = now + 380;
          var sR = stage.getBoundingClientRect(), cR = curCv.getBoundingClientRect();
          var fx = cR.width ? Math.max(0, Math.min(1, (g.tx - cR.left) / cR.width)) : 0.5;
          var fy = cR.height ? Math.max(0, Math.min(1, (g.ty - cR.top) / cR.height)) : 0.5;
          var target = (PDF_VIEWER.zoom || 1) > 1.15 ? 1.0 : 2.2;
          applyZoom(stage, curCv, target, fx, fy, g.tx - sR.left, g.ty - sR.top);
        } else {
          g.lastTap = now; g.lx = g.tx; g.ly = g.ty;
        }
      }
    }

    stage.addEventListener('touchend', onEnd, { passive: true });
    stage.addEventListener('touchcancel', onEnd, { passive: true });
  }

  return { attach: attach };
})();
