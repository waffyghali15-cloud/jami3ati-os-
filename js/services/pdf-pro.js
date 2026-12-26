/* ============================================================================
   قارئ PDF الاحترافي (v65 — Pro PDF Reader)
   1. أوضاع القراءة: عادي | Sepia (سيبيا) | داكن/ليلي
   2. قص الهوامش التلقائي (Auto Margin Crop) لتكبير المحتوى على شاشة الجوال
   3. شريط المصغّرات (Thumbnails Strip) مع مؤشرات الملاحظات والتظليلات
   4. التظليل الدلالي بأربعة ألوان (تعريف / مثال / امتحاني / ربط)
   5. الملاحظات اللاصقة (Sticky Notes) لكل صفحة + ملخّص قابل للتصدير
   6. القص الذكي (Smart Snip) لمعادلة أو مخطط -> بطاقة FSRS / شرح AI / PNG / نسخ
   مخزّنة تلقائياً ضمن l.hl._notes و l.hl._marks للمزامنة السحابية بدون تعديل DB Schema
============================================================================ */
var PDF_HL_COLORS = {
  yellow: { id: 'yellow', label: 'تعريف / مهم', bg: 'rgba(234, 179, 8, 0.30)', border: '#ca8a04' },
  green:  { id: 'green',  label: 'مثال / مفهوم', bg: 'rgba(34, 197, 94, 0.25)', border: '#16a34a' },
  red:    { id: 'red',    label: 'امتحاني / خطير', bg: 'rgba(239, 68, 68, 0.24)', border: '#dc2626' },
  blue:   { id: 'blue',   label: 'ربط / سؤال', bg: 'rgba(59, 130, 246, 0.24)', border: '#2563eb' }
};

var PDF_PRO = {
  mode: 'normal', // 'normal' | 'sepia' | 'night'
  crop: false,
  tool: 'none',   // 'none' | 'hl' | 'erase' | 'snip'
  hlColor: 'red',
  thumbsOpen: false,
  thumbCache: {},
  undoStack: [],
  lastSnipUrl: '',
  annFilter: 'all'
};

(function _initPdfProPrefs() {
  try {
    var m = localStorage.getItem('JMT_PDF_MODE');
    if (m === 'normal' || m === 'sepia' || m === 'night') PDF_PRO.mode = m;
    PDF_PRO.crop = localStorage.getItem('JMT_PDF_CROP') === '1';
  } catch (e) {}
})();

/* ---------- 1. دوال البيانات النقية (قابلة للاختبار في Node VM) ---------- */
function detectContentBounds(rgba, width, height, opts) {
  opts = opts || {};
  var w = Math.max(0, Math.floor(+width || 0));
  var h = Math.max(0, Math.floor(+height || 0));
  if (!rgba || !w || !h || rgba.length < w * h * 4) {
    return { x: 0, y: 0, w: w, h: h, cropped: false, savedPct: 0 };
  }
  var step = Math.max(1, Math.floor(+opts.step || 4));
  var thr = opts.threshold != null ? +opts.threshold : 244;
  var minX = w, minY = h, maxX = -1, maxY = -1;

  for (var y = 0; y < h; y += step) {
    var rowOff = y * w * 4;
    for (var x = 0; x < w; x += step) {
      var i = rowOff + x * 4;
      var a = rgba[i + 3];
      if (a > 12 && (rgba[i] < thr || rgba[i + 1] < thr || rgba[i + 2] < thr)) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w: w, h: h, cropped: false, savedPct: 0 };
  }
  var pad = opts.pad != null ? +opts.pad : Math.max(8, Math.round(Math.min(w, h) * 0.022));
  var x0 = Math.max(0, minX - pad);
  var y0 = Math.max(0, minY - pad);
  var x1 = Math.min(w, maxX + step + pad);
  var y1 = Math.min(h, maxY + step + pad);
  var cw = Math.max(1, x1 - x0);
  var ch = Math.max(1, y1 - y0);
  var savedPct = Math.round((1 - (cw * ch) / (w * h)) * 100);
  if (savedPct < 5 || cw < w * 0.25 || ch < h * 0.2) {
    return { x: 0, y: 0, w: w, h: h, cropped: false, savedPct: 0 };
  }
  return { x: x0, y: y0, w: cw, h: ch, cropped: true, savedPct: savedPct };
}

function cropCanvasMargins(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return null;
  var ctx = canvas.getContext('2d');
  var w = canvas.width, h = canvas.height;
  var img = ctx.getImageData(0, 0, w, h);
  var b = detectContentBounds(img.data, w, h, { step: w > 1200 ? 6 : 4 });
  if (!b.cropped) return b;
  var tmp = document.createElement('canvas');
  tmp.width = b.w; tmp.height = b.h;
  tmp.getContext('2d').drawImage(canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  canvas.width = b.w;
  canvas.height = b.h;
  ctx.drawImage(tmp, 0, 0);
  return b;
}

function _pdfEnsureHl(lec) {
  if (!lec.hl || typeof lec.hl !== 'object') lec.hl = {};
  if (!Array.isArray(lec.hl._notes)) lec.hl._notes = [];
  if (!Array.isArray(lec.hl._marks)) lec.hl._marks = [];
  return lec.hl;
}

function _pdfFindLec(lecId) {
  if (!lecId) return null;
  return (getData().lectures || []).find(function (x) { return x.id === lecId; }) || null;
}

function pdfNotesForPage(lec, page) {
  if (!lec || !lec.hl || !Array.isArray(lec.hl._notes)) return [];
  return lec.hl._notes.filter(function (n) { return +n.page === +page; });
}

function pdfMarksForPage(lec, page) {
  if (!lec || !lec.hl || !Array.isArray(lec.hl._marks)) return [];
  return lec.hl._marks.filter(function (m) { return +m.page === +page; });
}

function pdfAddNote(lecId, page, text, color) {
  var lec = _pdfFindLec(lecId);
  var t = String(text || '').trim();
  if (!lec || !t) return null;
  var hl = _pdfEnsureHl(lec);
  var note = {
    id: uid(),
    page: Math.max(1, +page || 1),
    text: t.slice(0, 600),
    color: PDF_HL_COLORS[color] ? color : 'yellow',
    at: Date.now()
  };
  hl._notes.push(note);
  persistData();
  return note;
}

function pdfUpdateNote(lecId, noteId, text, color) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl || !Array.isArray(lec.hl._notes)) return null;
  var note = lec.hl._notes.find(function (n) { return n.id === noteId; });
  if (!note) return null;
  if (text != null) note.text = String(text).trim().slice(0, 600);
  if (color && PDF_HL_COLORS[color]) note.color = color;
  note.at = Date.now();
  persistData();
  return note;
}

function pdfDeleteNote(lecId, noteId) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl || !Array.isArray(lec.hl._notes)) return false;
  var before = lec.hl._notes.length;
  lec.hl._notes = lec.hl._notes.filter(function (n) { return n.id !== noteId; });
  if (lec.hl._notes.length !== before) { persistData(); return true; }
  return false;
}

function pdfAddMark(lecId, opts) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !opts) return null;
  var hl = _pdfEnsureHl(lec);
  var col = PDF_HL_COLORS[opts.color] ? opts.color : 'yellow';
  var mark = {
    id: uid(),
    page: Math.max(1, +opts.page || 1),
    color: col,
    label: PDF_HL_COLORS[col].label,
    text: String(opts.text || '').trim().slice(0, 400),
    rect: (opts.rect && opts.rect.w > 0.01 && opts.rect.h > 0.008) ? {
      x: Math.max(0, Math.min(1, +opts.rect.x || 0)),
      y: Math.max(0, Math.min(1, +opts.rect.y || 0)),
      w: Math.max(0.01, Math.min(1, +opts.rect.w || 0)),
      h: Math.max(0.008, Math.min(1, +opts.rect.h || 0))
    } : null,
    at: Date.now()
  };
  hl._marks.push(mark);
  if (opts.paraIdx != null && isFinite(+opts.paraIdx)) {
    mark.paraIdx = Math.floor(+opts.paraIdx);
    hl[mark.page + ':' + mark.paraIdx] = 1;
  }
  persistData();
  return mark;
}

function pdfDeleteMark(lecId, markId, skipUndo) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl || !Array.isArray(lec.hl._marks)) return false;
  var target = lec.hl._marks.find(function (m) { return m.id === markId; });
  if (!target) return false;
  lec.hl._marks = lec.hl._marks.filter(function (m) { return m.id !== markId; });
  if (target.paraIdx != null) {
    var still = lec.hl._marks.some(function (m) { return +m.page === +target.page && +m.paraIdx === +target.paraIdx; });
    if (!still) delete lec.hl[target.page + ':' + target.paraIdx];
  }
  if (!skipUndo) {
    PDF_PRO.undoStack = Array.isArray(PDF_PRO.undoStack) ? PDF_PRO.undoStack : [];
    PDF_PRO.undoStack.push({ lecId: lecId, mark: Object.assign({}, target) });
    if (PDF_PRO.undoStack.length > 25) PDF_PRO.undoStack.shift();
  }
  persistData();
  return true;
}

function pdfUndoLastMark(lecId) {
  var stack = PDF_PRO.undoStack || [];
  if (!stack.length) return null;
  var idx = -1;
  for (var i = stack.length - 1; i >= 0; i--) {
    if (!lecId || stack[i].lecId === lecId) { idx = i; break; }
  }
  if (idx < 0) return null;
  var entry = stack.splice(idx, 1)[0];
  var lec = _pdfFindLec(entry.lecId);
  if (!lec || !entry.mark) return null;
  var hl = _pdfEnsureHl(lec);
  hl._marks.push(entry.mark);
  if (entry.mark.paraIdx != null) hl[entry.mark.page + ':' + entry.mark.paraIdx] = 1;
  persistData();
  return entry.mark;
}

function pdfClearPageMarks(lecId, page) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl) return 0;
  var hl = _pdfEnsureHl(lec);
  var removed = hl._marks.filter(function (m) { return +m.page === +page; });
  hl._marks = hl._marks.filter(function (m) { return +m.page !== +page; });
  Object.keys(hl).forEach(function (k) {
    if (k.indexOf(page + ':') === 0) delete hl[k];
  });
  var count = removed.length;
  if (count) {
    PDF_PRO.undoStack = Array.isArray(PDF_PRO.undoStack) ? PDF_PRO.undoStack : [];
    removed.forEach(function (m) { PDF_PRO.undoStack.push({ lecId: lecId, mark: m }); });
    if (PDF_PRO.undoStack.length > 25) PDF_PRO.undoStack = PDF_PRO.undoStack.slice(-25);
  }
  persistData();
  return count;
}

function pdfClearAllMarks(lecId, includeNotes) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl) return 0;
  var hl = _pdfEnsureHl(lec);
  var total = hl._marks.length + (includeNotes ? hl._notes.length : 0);
  hl._marks = [];
  if (includeNotes) hl._notes = [];
  Object.keys(hl).forEach(function (k) {
    if (/^\d+:\d+$/.test(k)) delete hl[k];
  });
  persistData();
  return total;
}

function pdfToggleParaMark(lecId, page, paraIdx, paraText, color) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return { action: 'none' };
  var hl = _pdfEnsureHl(lec);
  var existing = hl._marks.find(function (m) { return +m.page === +page && m.paraIdx === +paraIdx; });
  if (PDF_PRO.tool === 'erase') {
    if (!existing && !hl[page + ':' + paraIdx]) return { action: 'none' };
    if (existing) pdfDeleteMark(lecId, existing.id);
    else { delete hl[page + ':' + paraIdx]; persistData(); }
    return { action: 'erased' };
  }
  var useCol = PDF_HL_COLORS[color] ? color : PDF_PRO.hlColor;
  if (existing && existing.color === useCol) {
    pdfDeleteMark(lecId, existing.id);
    return { action: 'erased' };
  }
  if (existing) pdfDeleteMark(lecId, existing.id, true);
  var mark = pdfAddMark(lecId, { page: page, color: useCol, text: paraText, paraIdx: paraIdx });
  return { action: existing ? 'recolored' : 'added', mark: mark };
}

/* تجميع كل المقاطع التي علّمها الطالب مرتّبة بالأولوية لتوجيه الذكاء الاصطناعي */
function getLectureHighlightedContext(lec, maxChars) {
  if (!lec || !lec.hl || typeof lec.hl !== 'object') {
    return { count: 0, examCount: 0, noteCount: 0, items: [], text: '' };
  }
  maxChars = Math.max(400, +maxChars || 2600);
  var weights = { red: 4, yellow: 3, green: 2, blue: 1 };
  var marks = Array.isArray(lec.hl._marks) ? lec.hl._marks.slice() : [];
  var notes = Array.isArray(lec.hl._notes) ? lec.hl._notes.slice() : [];
  var items = [];
  var seenPara = {};

  marks.forEach(function (m) {
    if (!m) return;
    if (m.paraIdx != null) seenPara[m.page + ':' + m.paraIdx] = 1;
    var lbl = (PDF_HL_COLORS[m.color] && PDF_HL_COLORS[m.color].label) || 'مهم';
    items.push({
      kind: 'mark',
      color: m.color || 'yellow',
      label: lbl,
      page: +m.page || 1,
      weight: weights[m.color] || 2,
      text: String(m.text || '').trim() || ('منطقة مظلّلة في صفحة ' + (+m.page || 1))
    });
  });

  // دعم التظليلات القديمة l.hl['page:idx'] = 1
  var pgs = (typeof lecPages === 'function') ? lecPages(lec) : (lec.pages || []);
  Object.keys(lec.hl).forEach(function (k) {
    if (!/^\d+:\d+$/.test(k) || !lec.hl[k] || seenPara[k]) return;
    var parts = k.split(':');
    var pn = +parts[0], pi = +parts[1];
    var pObj = pgs[pn - 1];
    var paras = pObj && pObj.text ? String(pObj.text).split('\n').filter(function (x) { return x.trim(); }) : [];
    var txt = (paras[pi] || '').trim();
    if (!txt) return;
    items.push({
      kind: 'mark', color: 'yellow', label: 'تعريف / مهم', page: pn, weight: 3, text: txt.slice(0, 320)
    });
  });

  notes.forEach(function (n) {
    if (!n || !n.text) return;
    items.push({
      kind: 'note', color: n.color || 'yellow', label: 'ملاحظة الطالب', page: +n.page || 1,
      weight: (n.color === 'red' ? 4 : 3), text: String(n.text).trim()
    });
  });

  items.sort(function (a, b) { return (b.weight - a.weight) || (a.page - b.page); });
  var examCount = items.filter(function (x) { return x.kind === 'mark' && x.color === 'red'; }).length;
  var noteCount = notes.length;
  var lines = [], used = 0;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var line = '- [' + it.label + ' · ص ' + it.page + ']: ' + it.text.replace(/\s+/g, ' ').slice(0, 300);
    if (used + line.length > maxChars && lines.length) break;
    lines.push(line);
    used += line.length + 1;
  }
  var block = lines.length
    ? ('[مقاطع وملاحظات علّمها الطالب بنفسه — أعطِها الأولوية القصوى]\n' + lines.join('\n'))
    : '';
  return { count: items.length, examCount: examCount, noteCount: noteCount, items: items, text: block };
}

function pdfAnnotationsMarkdown(lec) {
  if (!lec) return '';
  var hl = _pdfEnsureHl(lec);
  var pages = {};
  hl._marks.forEach(function (m) { (pages[m.page] = pages[m.page] || { marks: [], notes: [] }).marks.push(m); });
  hl._notes.forEach(function (n) { (pages[n.page] = pages[n.page] || { marks: [], notes: [] }).notes.push(n); });
  var pNums = Object.keys(pages).map(Number).sort(function (a, b) { return a - b; });
  if (!pNums.length) return '';
  return '# ملاحظات وتظليلات: ' + (lec.title || 'محاضرة') + '\n\n' + pNums.map(function (pn) {
    var g = pages[pn];
    var lines = ['## صفحة ' + pn];
    g.marks.forEach(function (m) {
      var lbl = (PDF_HL_COLORS[m.color] && PDF_HL_COLORS[m.color].label) || 'تظليل';
      lines.push('- **[' + lbl + ']** ' + (m.text || '(تظليل على الصفحة)'));
    });
    g.notes.forEach(function (n) {
      lines.push('- **ملاحظة:** ' + n.text);
    });
    return lines.join('\n');
  }).join('\n\n');
}

/* ---------- 2. أوضاع القراءة وقص الهوامش ---------- */
function pdfModeLabel(m) {
  return m === 'sepia' ? 'سيبيا' : (m === 'night' ? 'ليلي' : 'عادي');
}

function pdfApplyReadMode(stage) {
  stage = stage || $('pdf-stage');
  if (stage) {
    stage.classList.remove('sepia', 'night');
    if (PDF_PRO.mode === 'sepia') stage.classList.add('sepia');
    if (PDF_PRO.mode === 'night') stage.classList.add('night');
  }
  PDF_VIEWER.night = PDF_PRO.mode === 'night';
  var btn = $('pdf-mode-btn');
  if (btn) btn.textContent = pdfModeLabel(PDF_PRO.mode);
}

function pdfCycleReadMode() {
  var order = ['normal', 'sepia', 'night'];
  var idx = order.indexOf(PDF_PRO.mode);
  PDF_PRO.mode = order[(idx + 1) % order.length];
  try { localStorage.setItem('JMT_PDF_MODE', PDF_PRO.mode); } catch (e) {}
  pdfApplyReadMode();
  toast('وضع القراءة: ' + pdfModeLabel(PDF_PRO.mode), 1600);
}

function pdfToggleCrop() {
  PDF_PRO.crop = !PDF_PRO.crop;
  try { localStorage.setItem('JMT_PDF_CROP', PDF_PRO.crop ? '1' : '0'); } catch (e) {}
  var btn = $('pdf-crop-btn');
  if (btn) btn.classList.toggle('on', PDF_PRO.crop);
  toast(PDF_PRO.crop ? 'تم تفعيل قص الهوامش التلقائي' : 'تم إلغاء قص الهوامش', 1600);
  if (PDF_VIEWER.doc && $('pdf-canvas')) renderPdfPageToCanvas(PDF_VIEWER.page || 1, 'pdf-canvas', 'pdf-stage');
}

/* ---------- 3. أدوات التظليل الدلالي والممحاة والقص الذكي فوق Canvas ---------- */
function pdfSetTool(tool) {
  PDF_PRO.tool = (PDF_PRO.tool === tool) ? 'none' : tool;
  var layer = $('pdf-ann-layer');
  if (layer) {
    layer.classList.toggle('drawing', PDF_PRO.tool === 'hl' || PDF_PRO.tool === 'snip');
    layer.classList.toggle('erasing', PDF_PRO.tool === 'erase');
    layer.classList.toggle('snip-mode', PDF_PRO.tool === 'snip');
  }
  var bHl = $('pdf-hl-btn'), bEr = $('pdf-erase-btn'), bSnip = $('pdf-snip-btn'), pal = $('pdf-hl-pal');
  if (bHl) bHl.classList.toggle('on', PDF_PRO.tool === 'hl');
  if (bEr) bEr.classList.toggle('on', PDF_PRO.tool === 'erase');
  if (bSnip) bSnip.classList.toggle('on', PDF_PRO.tool === 'snip');
  if (pal) pal.style.display = (PDF_PRO.tool === 'hl' || PDF_PRO.tool === 'erase') ? 'flex' : 'none';
  if (PDF_PRO.tool === 'snip') toast('اسحب فوق المعادلة أو المخطط لقصّه', 2200);
  else if (PDF_PRO.tool === 'hl') toast('اسحب لتظليل أي منطقة باللون المختار', 2000);
  else if (PDF_PRO.tool === 'erase') toast('اضغط على أي تظليل لمسحه فوراً', 2000);
}

function pdfSetHlColor(color) {
  if (!PDF_HL_COLORS[color]) return;
  PDF_PRO.hlColor = color;
  var pal = $('pdf-hl-pal');
  if (!pal) return;
  Array.prototype.forEach.call(pal.querySelectorAll('button[data-c]'), function (b) {
    b.classList.toggle('on', b.getAttribute('data-c') === color);
  });
}

function pdfSyncToolbarBadges(lecId, page) {
  var lec = _pdfFindLec(lecId);
  var nb = $('pdf-note-cnt');
  if (nb) {
    var cnt = lec ? pdfNotesForPage(lec, page).length : 0;
    nb.textContent = cnt ? (' ' + cnt) : '';
  }
  var ab = $('pdf-ann-cnt');
  if (ab && lec) {
    var hl = _pdfEnsureHl(lec);
    var total = hl._marks.length + hl._notes.length;
    ab.textContent = total ? (' (' + total + ')') : '';
  }
  var ub = $('pdf-undo-btn');
  if (ub) {
    var hasUndo = (PDF_PRO.undoStack || []).some(function (x) { return !lecId || x.lecId === lecId; });
    ub.style.display = hasUndo ? '' : 'none';
  }
  var mBtn = $('pdf-mode-btn');
  if (mBtn) mBtn.textContent = pdfModeLabel(PDF_PRO.mode);
  var cBtn = $('pdf-crop-btn');
  if (cBtn) cBtn.classList.toggle('on', PDF_PRO.crop);
}

function pdfEraseMarkUi(lecId, markId, page) {
  if (!pdfDeleteMark(lecId, markId)) return;
  toast('تم مسح التظليل — اضغط «تراجع» للاستعادة', 2200);
  if ($('pdf-ann-layer')) pdfRenderOverlayMarks(lecId, page);
  else if (typeof lecPage === 'function' && lecId) lecPage(lecId, page);
}

function pdfUndoMarkUi(lecId, page) {
  var m = pdfUndoLastMark(lecId);
  if (!m) return toast('لا يوجد تظليل للتراجع عنه');
  toast('تمت استعادة التظليل ✓', 1600);
  if ($('pdf-ann-layer')) pdfRenderOverlayMarks(lecId, page);
  else if (typeof lecPage === 'function' && lecId) lecPage(lecId, page);
}

function pdfClearPageUi(lecId, page) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return;
  var n = pdfClearPageMarks(lecId, page);
  toast(n ? ('تم مسح ' + n + ' تظليل من صفحة ' + page) : 'لا توجد تظليلات على هذه الصفحة');
  if ($('pdf-ann-layer')) pdfRenderOverlayMarks(lecId, page);
  else if (typeof lecPage === 'function' && lecId) lecPage(lecId, page);
}

function pdfRenderOverlayMarks(lecId, page) {
  var layer = $('pdf-ann-layer');
  if (!layer) return;
  var lec = _pdfFindLec(lecId);
  var marks = lec ? pdfMarksForPage(lec, page).filter(function (m) { return !!m.rect; }) : [];
  var isErase = PDF_PRO.tool === 'erase';
  layer.innerHTML = marks.map(function (m) {
    var col = PDF_HL_COLORS[m.color] || PDF_HL_COLORS.yellow;
    var tapAttr = isErase
      ? ' onclick="event.stopPropagation();pdfEraseMarkUi(\'' + esc(lecId) + '\',\'' + esc(m.id) + '\',' + (+page || 1) + ')" title="اضغط لمسح هذا التظليل"'
      : '';
    var delBadge = isErase ? '<i class="pdf-hl-x" aria-hidden="true">×</i>' : '';
    return '<div class="pdf-hl-box' + (isErase ? ' erasable' : '') + '"' + tapAttr +
      ' style="left:' + (m.rect.x * 100).toFixed(2) + '%;top:' + (m.rect.y * 100).toFixed(2) + '%;width:' + (m.rect.w * 100).toFixed(2) + '%;height:' + (m.rect.h * 100).toFixed(2) + '%;background:' + col.bg + ';border-color:' + col.border + '">' + delBadge + '</div>';
  }).join('') + '<div id="pdf-drag-box" class="pdf-drag-box" style="display:none"></div>';
  layer.classList.toggle('drawing', PDF_PRO.tool === 'hl' || PDF_PRO.tool === 'snip');
  layer.classList.toggle('erasing', isErase);
  layer.classList.toggle('snip-mode', PDF_PRO.tool === 'snip');
  pdfSyncToolbarBadges(lecId, page);
}

/* استخراج النص الفعلي الواقع داخل مستطيل التظليل في صفحة PDF ليقرأه الذكاء بدقة */
async function pdfExtractTextInRect(pageNum, rect) {
  try {
    if (!PDF_VIEWER.doc || !rect) return '';
    var pg = await PDF_VIEWER.doc.getPage(pageNum);
    var vp = pg.getViewport({ scale: 1 });
    var tc = await pg.getTextContent();
    var hits = [];
    (tc.items || []).forEach(function (it) {
      if (!it || !it.str || !it.str.trim() || !it.transform) return;
      var tx = it.transform[4], ty = it.transform[5];
      var iw = Math.abs(it.width || 0), ih = Math.abs(it.height || Math.abs(it.transform[3]) || 10);
      var nx0 = tx / Math.max(1, vp.width);
      var nx1 = (tx + iw) / Math.max(1, vp.width);
      var ny1 = (vp.height - ty) / Math.max(1, vp.height);
      var ny0 = (vp.height - ty - ih) / Math.max(1, vp.height);
      var overlaps = nx1 >= rect.x && nx0 <= (rect.x + rect.w) && ny1 >= rect.y && ny0 <= (rect.y + rect.h);
      if (overlaps) hits.push(it.str.trim());
    });
    return hits.join(' ').replace(/\s+/g, ' ').trim().slice(0, 380);
  } catch (e) {
    return '';
  }
}

function pdfBindAnnotationLayer(lecId) {
  var layer = $('pdf-ann-layer');
  if (!layer || layer._ppBound) return;
  layer._ppBound = 1;
  var drag = null;

  function getPt(e) {
    var r = layer.getBoundingClientRect();
    var p = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
    return {
      x: Math.max(0, Math.min(1, (p.clientX - r.left) / Math.max(1, r.width))),
      y: Math.max(0, Math.min(1, (p.clientY - r.top) / Math.max(1, r.height)))
    };
  }

  function start(e) {
    if (PDF_PRO.tool !== 'hl' && PDF_PRO.tool !== 'snip') return;
    e.preventDefault();
    e.stopPropagation();
    drag = { p0: getPt(e), p1: null };
    var box = $('pdf-drag-box');
    if (box) { box.style.display = 'block'; box.classList.toggle('snip', PDF_PRO.tool === 'snip'); }
  }
  function move(e) {
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();
    drag.p1 = getPt(e);
    var x = Math.min(drag.p0.x, drag.p1.x), y = Math.min(drag.p0.y, drag.p1.y);
    var w = Math.abs(drag.p1.x - drag.p0.x), h = Math.abs(drag.p1.y - drag.p0.y);
    var box = $('pdf-drag-box');
    if (box) {
      box.style.left = (x * 100) + '%';
      box.style.top = (y * 100) + '%';
      box.style.width = (w * 100) + '%';
      box.style.height = (h * 100) + '%';
      if (PDF_PRO.tool === 'hl') {
        var col = PDF_HL_COLORS[PDF_PRO.hlColor] || PDF_HL_COLORS.yellow;
        box.style.background = col.bg;
        box.style.borderColor = col.border;
      } else {
        box.style.background = 'rgba(184, 83, 50, 0.14)';
        box.style.borderColor = 'var(--b)';
      }
    }
  }
  function end(e) {
    if (!drag) return;
    e.stopPropagation();
    var p1 = drag.p1 || getPt(e);
    var rect = {
      x: Math.min(drag.p0.x, p1.x),
      y: Math.min(drag.p0.y, p1.y),
      w: Math.abs(p1.x - drag.p0.x),
      h: Math.abs(p1.y - drag.p0.y)
    };
    var mode = PDF_PRO.tool;
    drag = null;
    var box = $('pdf-drag-box');
    if (box) box.style.display = 'none';
    if (rect.w < 0.025 || rect.h < 0.015) return;

    var curLecId = (typeof CUR !== 'undefined' && CUR && CUR.id) ? CUR.id : lecId;
    var curPage = PDF_VIEWER.page || ((typeof CUR !== 'undefined' && CUR && CUR.n) ? CUR.n : 1);
    if (mode === 'hl') {
      if (!curLecId) { toast('التظليل الدائم متاح داخل محاضراتك'); return; }
      var mark = pdfAddMark(curLecId, { page: curPage, color: PDF_PRO.hlColor, rect: rect });
      pdfRenderOverlayMarks(curLecId, curPage);
      toast('تم التظليل (' + PDF_HL_COLORS[PDF_PRO.hlColor].label + ') — جارٍ قراءة النص للذكاء…', 2000);
      pdfExtractTextInRect(curPage, rect).then(function (txt) {
        if (mark && txt) { mark.text = txt; persistData(); }
        else if (mark && !mark.text) {
          var lec = _pdfFindLec(curLecId);
          var fallback = lec && lecPages(lec)[curPage - 1] && lecPages(lec)[curPage - 1].text;
          if (fallback) { mark.text = String(fallback).trim().slice(0, 180); persistData(); }
        }
      });
    } else if (mode === 'snip') {
      pdfSetTool('none');
      var cv = $('pdf-canvas');
      if (!cv) return;
      var sx = Math.round(rect.x * cv.width), sy = Math.round(rect.y * cv.height);
      var sw = Math.max(8, Math.round(rect.w * cv.width)), sh = Math.max(8, Math.round(rect.h * cv.height));
      var out = document.createElement('canvas');
      out.width = sw; out.height = sh;
      out.getContext('2d').drawImage(cv, sx, sy, sw, sh, 0, 0, sw, sh);
      PDF_PRO.lastSnipUrl = out.toDataURL('image/png');
      pdfOpenSnipSheet(PDF_PRO.lastSnipUrl, curLecId, curPage);
    }
  }

  layer.addEventListener('pointerdown', start);
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', end);
  layer.addEventListener('pointercancel', function () { drag = null; var b = $('pdf-drag-box'); if (b) b.style.display = 'none'; });
}

/* ---------- 4. القص الذكي (Smart Snip Sheet) ---------- */
function pdfOpenSnipSheet(dataUrl, lecId, page) {
  var lec = _pdfFindLec(lecId);
  var subj = lec ? lec.subject : 'عام';
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn" onclick="' + (lecId ? 'viewLecture(\'' + esc(lecId) + '\',' + (+page || 1) + ')' : 'forceCloseOv()') + '">← رجوع</button><b>القص الذكي (Smart Snip)</b></div>' +
    '<div class="ov-body">' +
      '<div class="card" style="text-align:center;background:#fff;padding:10px"><img id="snip-img" alt="الجزء المقصوص" src="' + dataUrl + '" style="max-width:100%;max-height:280px;border-radius:8px;display:block;margin:0 auto"></div>' +
      fld('سؤال/عنوان للبطاقة (اختياري)', '<input class="in" id="snip-q" placeholder="مثال: اشرح هذه المعادلة أو المخطط">') +
      '<div class="row" style="margin-bottom:8px">' +
        '<button type="button" class="btn sm" onclick="pdfSnipToCard(decodeURIComponent(\'' + ea(subj) + '\'),' + (+page || 1) + ')">حفظ كبطاقة FSRS</button>' +
        '<button type="button" class="btn g sm" onclick="pdfSnipExplain()">شرح بالذكاء</button>' +
      '</div>' +
      '<div class="row">' +
        '<button type="button" class="btn g sm" onclick="pdfSnipDownload(' + (+page || 1) + ')">تحميل PNG</button>' +
        '<button type="button" class="btn g sm" onclick="pdfSnipCopy()">نسخ الصورة</button>' +
      '</div>' +
      '<div id="snip-ai-out" style="margin-top:12px"></div>' +
    '</div>'
  );
}

function pdfSnipToCard(subj, page) {
  var d = getData();
  if (!Array.isArray(d.cards)) d.cards = [];
  var q = ($('snip-q') && $('snip-q').value || '').trim() || ('راجع الشكل المقصوص — صفحة ' + page);
  var aiTxt = ($('snip-ai-out') && $('snip-ai-out').getAttribute('data-plain')) || '';
  d.cards.push({
    id: uid(), subject: subj || 'عام', q: q,
    a: aiTxt || ('قصّ بصري من صفحة ' + page),
    img: PDF_PRO.lastSnipUrl && PDF_PRO.lastSnipUrl.length < 180000 ? PDF_PRO.lastSnipUrl : undefined,
    s: 0.5, d: 5.5, stability: 0.5, difficulty: 5.5, reps: 0, lapses: 0, due: Date.now()
  });
  persistData();
  toast('تم حفظ القصّة كبطاقة مراجعة FSRS ✓');
}

function pdfSnipDownload(page) {
  if (!PDF_PRO.lastSnipUrl) return;
  fetch(PDF_PRO.lastSnipUrl).then(function (r) { return r.blob(); }).then(function (b) {
    downloadBlobFile(b, 'jami3ati-snip-p' + (page || 1) + '.png');
  });
}

function pdfSnipCopy() {
  if (!PDF_PRO.lastSnipUrl || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return toast('النسخ المباشر للصور غير مدعوم — استخدم «تحميل PNG»');
  }
  fetch(PDF_PRO.lastSnipUrl).then(function (r) { return r.blob(); }).then(function (blob) {
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }).then(function () { toast('تم نسخ الصورة للحافظة ✓'); }).catch(function () { toast('تعذّر النسخ — جرّب التحميل'); });
}

async function pdfSnipExplain() {
  var out = $('snip-ai-out');
  if (!out || !PDF_PRO.lastSnipUrl) return;
  if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
    out.innerHTML = '<div class="box"><small>' + esc(typeof OFFLINE_MESSAGE !== 'undefined' ? OFFLINE_MESSAGE : 'لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.') + '</small></div>';
    return;
  }
  if (typeof LLM_PROVIDERS === 'undefined') { toast('محرك الذكاء غير جاهز'); return; }
  var prov = null, model = '';
  if (LLM_PROVIDERS.gemini && LLM_PROVIDERS.gemini.key()) { prov = LLM_PROVIDERS.gemini; model = 'gemini-3.5-flash-lite'; }
  else if (LLM_PROVIDERS.openrouter && LLM_PROVIDERS.openrouter.key()) { prov = LLM_PROVIDERS.openrouter; model = localStorage.getItem('JMT_M_openrouter') || 'qwen/qwen3.8-27b'; }
  if (!prov) {
    out.innerHTML = '<div class="box"><small>أضف مفتاح <b>Gemini</b> أو <b>OpenRouter</b> (من أدواتي ← مزوّدو الذكاء) لشرح الصور والمعادلات المقصوصة.</small></div>';
    return;
  }
  out.innerHTML = '<div class="box"><small>جارٍ تحليل القصّة بالذكاء الاصطناعي…</small></div>';
  try {
    var r = await fetch(prov.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + prov.key() },
      body: JSON.stringify({
        model: model, temperature: 0.25, max_tokens: 900,
        messages: [{ role: 'user', content: [
          { type: 'text', text: 'اشرح هذا الجزء المقصوص من محاضرة جامعية بالعربية بوضوح ودقة، مع تفصيل أي معادلة أو مخطط أو مصطلح.' },
          { type: 'image_url', image_url: { url: PDF_PRO.lastSnipUrl } }
        ] }]
      })
    });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error((j.error && j.error.message) || ('HTTP ' + r.status));
    var txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    out.setAttribute('data-plain', txt);
    out.innerHTML = '<div class="card am">' + md(txt) + '</div>';
  } catch (e) {
    out.innerHTML = '<div class="box"><small>تعذّر الشرح: ' + esc(e.message || e) + '</small></div>';
  }
}

/* ---------- 5. شريط المصغّرات (Thumbnails Strip) ---------- */
function togglePdfThumbs(lecId) {
  PDF_PRO.thumbsOpen = !PDF_PRO.thumbsOpen;
  var strip = $('pdf-thumbs');
  var btn = $('pdf-th-btn');
  if (btn) btn.classList.toggle('on', PDF_PRO.thumbsOpen);
  if (!strip) return;
  if (!PDF_PRO.thumbsOpen) { strip.style.display = 'none'; return; }
  strip.style.display = 'flex';
  renderPdfThumbsStrip(lecId);
}

async function renderPdfThumbsStrip(lecId) {
  var strip = $('pdf-thumbs');
  if (!strip) return;
  var lec = _pdfFindLec(lecId);
  var total = (PDF_VIEWER.doc && (!lec || PDF_VIEWER.pdfId === lec.pdfId)) ? PDF_VIEWER.numPages : (lec ? lecPages(lec).length : 0);
  var curPg = PDF_VIEWER.page || ((typeof CUR !== 'undefined' && CUR && CUR.n) ? CUR.n : 1);
  if (!total) { strip.innerHTML = ''; return; }
  var maxShow = Math.min(total, 60);

  var html = [];
  for (var p = 1; p <= maxShow; p++) {
    var hasN = lec && pdfNotesForPage(lec, p).length > 0;
    var hasM = lec && pdfMarksForPage(lec, p).length > 0;
    var dots = (hasM ? '<i class="th-dot m"></i>' : '') + (hasN ? '<i class="th-dot n"></i>' : '');
    var goCall = lecId ? ('lecPage(\'' + esc(lecId) + '\',' + p + ')') : ('standalonePdfGo(' + p + ')');
    html.push(
      '<button type="button" class="pdf-th' + (p === curPg ? ' on' : '') + '" data-pg="' + p + '" onclick="' + goCall + ';pdfHighlightActiveThumb(' + p + ')">' +
        '<canvas id="pdf-th-c-' + p + '" width="56" height="74"></canvas>' +
        '<span>' + p + dots + '</span>' +
      '</button>'
    );
  }
  strip.innerHTML = html.join('');
  var act = strip.querySelector('.pdf-th.on');
  if (act && act.scrollIntoView) act.scrollIntoView({ inline: 'center', behavior: 'smooth' });

  if (!PDF_VIEWER.doc) return;
  var cacheKey = PDF_VIEWER.pdfId || 'standalone';
  PDF_PRO.thumbCache[cacheKey] = PDF_PRO.thumbCache[cacheKey] || {};
  for (var i = 1; i <= maxShow; i++) {
    if (!PDF_PRO.thumbsOpen || !$('pdf-th-c-' + i)) break;
    var target = $('pdf-th-c-' + i);
    if (PDF_PRO.thumbCache[cacheKey][i]) {
      var imgC = PDF_PRO.thumbCache[cacheKey][i];
      target.width = imgC.width; target.height = imgC.height;
      target.getContext('2d').drawImage(imgC, 0, 0);
      continue;
    }
    try {
      var pg = await PDF_VIEWER.doc.getPage(i);
      var vp = pg.getViewport({ scale: 1 });
      var sc = 64 / Math.max(vp.width, 1);
      var vp2 = pg.getViewport({ scale: sc });
      var off = document.createElement('canvas');
      off.width = Math.max(1, Math.floor(vp2.width));
      off.height = Math.max(1, Math.floor(vp2.height));
      var oc = off.getContext('2d');
      oc.fillStyle = '#fff'; oc.fillRect(0, 0, off.width, off.height);
      await pg.render({ canvasContext: oc, viewport: vp2 }).promise;
      PDF_PRO.thumbCache[cacheKey][i] = off;
      var live = $('pdf-th-c-' + i);
      if (live) { live.width = off.width; live.height = off.height; live.getContext('2d').drawImage(off, 0, 0); }
    } catch (e) {}
  }
}

function pdfHighlightActiveThumb(p) {
  var strip = $('pdf-thumbs');
  if (!strip) return;
  Array.prototype.forEach.call(strip.querySelectorAll('.pdf-th'), function (b) {
    b.classList.toggle('on', +b.getAttribute('data-pg') === +p);
  });
}

/* ---------- 6. الملاحظات اللاصقة (Sticky Notes Sheet) ---------- */
function pdfOpenNotesSheet(lecId, page) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return toast('الملاحظات اللاصقة متاحة داخل محاضراتك');
  page = Math.max(1, +page || (typeof CUR !== 'undefined' && CUR.n) || 1);
  var notes = pdfNotesForPage(lec, page);
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn" onclick="viewLecture(\'' + esc(lecId) + '\',' + page + ')">← الصفحة</button><b>ملاحظات صفحة ' + page + '</b></div>' +
    '<div class="ov-body">' +
      '<div class="card">' +
        fld('أضف ملاحظة لاصقة جديدة', '<textarea class="in" id="pn-txt" rows="3" placeholder="اكتب تلخيصاً أو تلميحاً مهماً من الدكتور…"></textarea>') +
        '<div class="pdf-col-row" id="pn-cols">' +
          Object.keys(PDF_HL_COLORS).map(function (ck) {
            var c = PDF_HL_COLORS[ck];
            return '<button type="button" class="pill' + (ck === 'yellow' ? ' on' : '') + '" data-c="' + ck + '" onclick="pdfPickNoteCol(this)"><i style="background:' + c.border + '"></i>' + c.label.split(' ')[0] + '</button>';
          }).join('') +
        '</div>' +
        '<button type="button" class="btn" style="margin-top:10px" onclick="pdfSaveNewNote(\'' + esc(lecId) + '\',' + page + ')">حفظ الملاحظة</button>' +
      '</div>' +
      '<div class="sec-lbl"><span>الملاحظات على هذه الصفحة</span><span>' + notes.length + '</span></div>' +
      (notes.length
        ? notes.map(function (n) {
          var c = PDF_HL_COLORS[n.color] || PDF_HL_COLORS.yellow;
          return '<div class="card pdf-note-card" style="border-inline-start-color:' + c.border + '">' +
            '<p style="white-space:pre-wrap;font-size:13.5px;line-height:1.65">' + esc(n.text) + '</p>' +
            '<div class="hd" style="margin:8px 0 0"><small>' + fmtDate(n.at) + '</small>' +
              '<button type="button" class="pill bad-pill" onclick="pdfDelNoteUi(\'' + esc(lecId) + '\',' + page + ',\'' + esc(n.id) + '\')">حذف</button>' +
            '</div>' +
          '</div>';
        }).join('')
        : '<div class="empty">لا توجد ملاحظات على صفحة ' + page + ' بعد</div>') +
    '</div>'
  );
}

var _pnActiveCol = 'yellow';
function pdfPickNoteCol(btn) {
  _pnActiveCol = btn.getAttribute('data-c') || 'yellow';
  var row = $('pn-cols');
  if (!row) return;
  Array.prototype.forEach.call(row.querySelectorAll('button'), function (b) { b.classList.toggle('on', b === btn); });
}

function pdfSaveNewNote(lecId, page) {
  var txt = ($('pn-txt') && $('pn-txt').value || '').trim();
  if (!txt) return toast('اكتب نص الملاحظة أولاً');
  pdfAddNote(lecId, page, txt, _pnActiveCol);
  toast('تم حفظ الملاحظة اللاصقة ✓');
  pdfOpenNotesSheet(lecId, page);
}

function pdfDelNoteUi(lecId, page, noteId) {
  pdfDeleteNote(lecId, noteId);
  toast('تم حذف الملاحظة');
  pdfOpenNotesSheet(lecId, page);
}

/* ---------- 7. ملخص كل التظليلات والملاحظات + إجراءات الذكاء على المعلّم عليه ---------- */
function pdfMarkToCard(lecId, markId) {
  var lec = _pdfFindLec(lecId);
  if (!lec || !lec.hl || !Array.isArray(lec.hl._marks)) return;
  var m = lec.hl._marks.find(function (x) { return x.id === markId; });
  if (!m) return;
  var d = getData();
  if (!Array.isArray(d.cards)) d.cards = [];
  var txt = String(m.text || '').trim() || ('المقطع المظلّل في صفحة ' + m.page + ' من «' + lec.title + '»');
  var q = 'ما المهم في هذا المقطع المعلّم (' + m.label + ') من «' + lec.title + '» ص ' + m.page + '؟';
  if (d.cards.some(function (c) { return c.a === txt && c.subject === lec.subject; })) {
    toast('هذه البطاقة موجودة مسبقاً في FSRS'); return;
  }
  d.cards.push({
    id: uid(), subject: lec.subject || 'عام', lecId: lec.id, q: q, a: txt,
    s: 0.4, d: m.color === 'red' ? 7.0 : 5.5, stability: 0.4, difficulty: m.color === 'red' ? 7.0 : 5.5,
    reps: 0, lapses: 0, due: Date.now()
  });
  persistData();
  toast('تم تحويل التظليل إلى بطاقة مراجعة FSRS ✓');
}

function pdfConfirmClearAll(lecId) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return;
  openConfirmModal({
    title: 'مسح جميع التظليلات',
    message: 'هل تريد مسح كل التظليلات عن محاضرة «' + lec.title + '»؟ (ستبقى الملاحظات اللاصقة محفوظة).',
    confirmText: 'مسح التظليلات',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var n = pdfClearAllMarks(lecId, false);
      toast(n ? ('تم مسح ' + n + ' تظليل') : 'لا توجد تظليلات للمسح');
      pdfOpenAnnotations(lecId);
    }
  });
}

async function pdfAiActionMarks(lecId, mode) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return;
  var ctxObj = getLectureHighlightedContext(lec, 4200);
  if (!ctxObj.count) return toast('علّم فقرات أو أضف ملاحظات أولاً ليستهدفها الذكاء');
  if (typeof callGroqMessages !== 'function') return toast('خدمة الذكاء غير جاهزة');
  var titles = { explain: 'شرح ذكي للمقاطع المعلّمة', summary: 'ملخّص مركّز لما علّمته', quiz: 'أسئلة امتحان من المعلّم عليه' };
  ldShow(titles[mode] || 'تحليل المقاطع المعلّمة');
  try {
    if (mode === 'quiz') {
      var rawQ = await callGroqMessages([
        { role: 'system', content: 'أنت أستاذ جامعي صارم. ولّد 5 إلى 8 أسئلة اختيار من متعدد تركز حصراً على المقاطع والملاحظات التي علّمها الطالب أدناه (أعطِ الأولوية القصوى لما صُنّف امتحاني/خطير). أرجع JSON فقط: [{"q":"","o":["","","",""],"a":0,"e":"تعليل","imp":3,"pg":1}]' },
        { role: 'user', content: 'المحاضرة: ' + lec.title + ' (' + lec.subject + ')\n\n' + ctxObj.text }
      ], 0.35, 2200);
      var qs = (typeof salvageJsonObjects === 'function' ? salvageJsonObjects(rawQ) : []).filter(function (x) {
        return x && x.q && Array.isArray(x.o) && x.o.length >= 2 && x.a >= 0 && x.a < x.o.length;
      }).map(function (x) {
        return { id: uid(), lecId: lec.id, subject: lec.subject, lec: lec.title, q: String(x.q), o: x.o.map(String), a: parseInt(x.a, 10) || 0, e: String(x.e || ''), imp: 3, pg: +x.pg || 1, t: 'المعلّم عليه' };
      });
      ldHide();
      if (!qs.length) throw new Error('تعذّر توليد الأسئلة — أعد المحاولة');
      launchQuiz('اختبار المعلّم عليه — ' + lec.title, qs, lec.subject);
      return;
    }
    var prompt = mode === 'summary'
      ? 'أنشئ ورقة مراجعة امتحانية شديدة التركيز ومنظمة في نقاط (مع تحديد «مصيدة الامتحان» لكل نقطة حمراء/امتحانية) تغطي فقط المقاطع التي علّمها الطالب أدناه.'
      : 'اشرح كل مقطع وملاحظة علّمها الطالب أدناه بأسلوب أستاذ جامعي مبسّط ودقيق مع مثال عملي قصير لكل نقطة، وأبرز النقاط الامتحانية أولاً.';
    var ans = await callGroqMessages([
      { role: 'system', content: 'أنت أستاذ جامعي خبير تهتم بأولويات الطالب. ' + prompt },
      { role: 'user', content: 'المحاضرة: ' + lec.title + ' (' + lec.subject + ')\n\n' + ctxObj.text }
    ], 0.25, 2000);
    ldHide();
    openOv(
      '<div class="ov-head"><button type="button" class="x-btn" onclick="pdfOpenAnnotations(\'' + esc(lecId) + '\')">← السجل</button><b>' + titles[mode] + '</b></div>' +
      '<div class="ov-body"><div class="card am" style="line-height:1.8">' + md(ans) + '</div>' +
        '<button type="button" class="btn g sm" style="margin-top:8px" onclick="pdfCopyRawText(decodeURIComponent(\'' + ea(ans) + '\'))">نسخ النتيجة</button>' +
      '</div>'
    );
  } catch (e) {
    ldHide();
    toast('تعذّر التحليل: ' + (e.message || e), 4200);
  }
}

function pdfCopyRawText(txt) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('تم النسخ ✓'); }).catch(function () { toast('تعذّر النسخ'); });
  }
}

function pdfOpenAnnotations(lecId) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return;
  var hl = _pdfEnsureHl(lec);
  var f = PDF_PRO.annFilter || 'all';
  var marks = hl._marks.filter(function (m) { return f === 'all' || m.color === f; });
  var notes = hl._notes.filter(function (n) { return f === 'all' || n.color === f; });
  var backPg = (typeof CUR !== 'undefined' && CUR && CUR.n) ? CUR.n : 1;
  var totalAll = hl._marks.length + hl._notes.length;
  var hasUndo = (PDF_PRO.undoStack || []).some(function (x) { return x.lecId === lecId; });

  openOv(
    '<div class="ov-head"><button type="button" class="x-btn" onclick="viewLecture(\'' + esc(lecId) + '\',' + backPg + ')">← المحاضرة</button><b>التظليلات والملاحظات</b></div>' +
    '<div class="ov-body">' +
      (totalAll > 0
        ? '<div class="card pdf-ai-hl-card">' +
            '<div class="hd" style="margin-bottom:6px"><b style="font-size:13.5px">تركيز الذكاء الاصطناعي على ما علّمته</b><span class="chip bad">' + totalAll + ' نقطة</span></div>' +
            '<small style="display:block;margin-bottom:9px">يتم تلقائياً إعطاء الأولوية لهذه النقاط في الدردشة والتلخيص والاختبارات.</small>' +
            '<div class="pdf-ai-grid">' +
              '<button type="button" class="btn sm" onclick="pdfAiActionMarks(\'' + esc(lecId) + '\',\'explain\')">اشرح المظلّل</button>' +
              '<button type="button" class="btn g sm" onclick="pdfAiActionMarks(\'' + esc(lecId) + '\',\'summary\')">ملخّص المظلّل</button>' +
              '<button type="button" class="btn g sm" onclick="pdfAiActionMarks(\'' + esc(lecId) + '\',\'quiz\')">أسئلة من المظلّل</button>' +
            '</div>' +
          '</div>'
        : '') +
      '<div class="row-wrap" style="margin-bottom:10px;gap:6px">' +
        '<button type="button" class="pill ' + (f === 'all' ? 'on' : '') + '" onclick="PDF_PRO.annFilter=\'all\';pdfOpenAnnotations(\'' + esc(lecId) + '\')">الكل (' + totalAll + ')</button>' +
        Object.keys(PDF_HL_COLORS).map(function (ck) {
          var c = PDF_HL_COLORS[ck];
          return '<button type="button" class="pill ' + (f === ck ? 'on' : '') + '" onclick="PDF_PRO.annFilter=\'' + ck + '\';pdfOpenAnnotations(\'' + esc(lecId) + '\')"><i class="pdf-sw-dot" style="background:' + c.border + '"></i>' + c.label.split(' ')[0] + '</button>';
        }).join('') +
      '</div>' +
      ((totalAll > 0 || hasUndo)
        ? '<div class="row-wrap" style="margin-bottom:12px;gap:6px">' +
            (totalAll > 0 ? '<button type="button" class="pill" onclick="pdfCopyAnnotationsMd(\'' + esc(lecId) + '\')">نسخ Markdown</button>' : '') +
            (hasUndo ? '<button type="button" class="pill ok-pill" onclick="pdfUndoLastMark(\'' + esc(lecId) + '\');pdfOpenAnnotations(\'' + esc(lecId) + '\')">↺ تراجع</button>' : '') +
            (hl._marks.length > 0 ? '<button type="button" class="pill bad-pill" onclick="pdfConfirmClearAll(\'' + esc(lecId) + '\')">مسح كل التظليلات</button>' : '') +
          '</div>'
        : '') +
      (marks.length ? '<div class="sec-lbl"><span>التظليلات الدلالية</span><span>' + marks.length + '</span></div>' +
        marks.map(function (m) {
          var c = PDF_HL_COLORS[m.color] || PDF_HL_COLORS.yellow;
          return '<div class="card pdf-note-card" style="border-inline-start-color:' + c.border + '">' +
            '<div class="hd" style="margin-bottom:4px"><span class="chip" style="background:' + c.bg + ';color:' + c.border + '">' + c.label + '</span>' +
              '<button type="button" class="pill" onclick="viewLecture(\'' + esc(lecId) + '\',' + m.page + ')">صفحة ' + m.page + '</button></div>' +
            '<small style="display:block;line-height:1.6">' + esc(m.text || 'منطقة مظلّلة على صفحة ' + m.page) + '</small>' +
            '<div class="row-wrap" style="margin-top:8px;gap:6px">' +
              '<button type="button" class="pill" onclick="pdfMarkToCard(\'' + esc(lecId) + '\',\'' + esc(m.id) + '\')">تحويل لـ FSRS</button>' +
              '<button type="button" class="pill bad-pill" onclick="pdfDeleteMark(\'' + esc(lecId) + '\',\'' + esc(m.id) + '\');pdfOpenAnnotations(\'' + esc(lecId) + '\')">مسح</button>' +
            '</div>' +
          '</div>';
        }).join('') : '') +
      (notes.length ? '<div class="sec-lbl"><span>الملاحظات اللاصقة</span><span>' + notes.length + '</span></div>' +
        notes.map(function (n) {
          var c = PDF_HL_COLORS[n.color] || PDF_HL_COLORS.yellow;
          return '<div class="card pdf-note-card" style="border-inline-start-color:' + c.border + '">' +
            '<div class="hd" style="margin-bottom:4px"><small>' + fmtDate(n.at) + '</small>' +
              '<button type="button" class="pill" onclick="viewLecture(\'' + esc(lecId) + '\',' + n.page + ')">صفحة ' + n.page + '</button></div>' +
            '<p style="white-space:pre-wrap;font-size:13.5px">' + esc(n.text) + '</p>' +
            '<div class="row-wrap" style="margin-top:8px;gap:6px">' +
              '<button type="button" class="pill bad-pill" onclick="pdfDeleteNote(\'' + esc(lecId) + '\',\'' + esc(n.id) + '\');pdfOpenAnnotations(\'' + esc(lecId) + '\')">حذف</button>' +
            '</div>' +
          '</div>';
        }).join('') : '') +
      (!marks.length && !notes.length ? '<div class="empty">لا توجد تظليلات أو ملاحظات محفوظة ضمن هذا التصنيف بعد</div>' : '') +
    '</div>'
  );
}

function pdfCopyAnnotationsMd(lecId) {
  var lec = _pdfFindLec(lecId);
  if (!lec) return;
  var txt = pdfAnnotationsMarkdown(lec);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(function () { toast('تم نسخ الملاحظات والتظليلات ✓'); }).catch(function () { toast('تعذّر النسخ'); });
  }
}

/* شريط الأدوات الموحّد لقارئ PDF الاحترافي */
function pdfBuildProToolbar(lecId) {
  var isLec = !!lecId;
  var hasUndo = isLec && (PDF_PRO.undoStack || []).some(function (x) { return x.lecId === lecId; });
  return '<div id="pdf-tb" class="pdf-toolbar pdf-pro-tb">' +
      '<button type="button" class="tb-btn" aria-label="تصغير" onclick="pdfZoomBy(-0.2)">−</button>' +
      '<button type="button" class="tb-btn" onclick="pdfZoomReset()"><span id="pdf-zoom-lbl">' + Math.round((PDF_VIEWER.zoom || 1) * 100) + '%</span></button>' +
      '<button type="button" class="tb-btn" aria-label="تكبير" onclick="pdfZoomBy(0.2)">+</button>' +
      '<button type="button" class="tb-btn" id="pdf-mode-btn" onclick="pdfCycleReadMode()">' + pdfModeLabel(PDF_PRO.mode) + '</button>' +
      '<button type="button" class="tb-btn' + (PDF_PRO.crop ? ' on' : '') + '" id="pdf-crop-btn" onclick="pdfToggleCrop()">قص الهوامش</button>' +
      '<button type="button" class="tb-btn' + (PDF_PRO.thumbsOpen ? ' on' : '') + '" id="pdf-th-btn" onclick="togglePdfThumbs(\'' + esc(lecId || '') + '\')">المصغّرات</button>' +
      (isLec ? '<button type="button" class="tb-btn' + (PDF_PRO.tool === 'hl' ? ' on' : '') + '" id="pdf-hl-btn" onclick="pdfSetTool(\'hl\')">تظليل</button>' : '') +
      (isLec ? '<button type="button" class="tb-btn' + (PDF_PRO.tool === 'erase' ? ' on' : '') + '" id="pdf-erase-btn" onclick="pdfSetTool(\'erase\')">ممحاة</button>' : '') +
      (isLec ? '<button type="button" class="tb-btn" id="pdf-undo-btn" style="display:' + (hasUndo ? '' : 'none') + '" onclick="pdfUndoMarkUi(\'' + esc(lecId) + '\',CUR.n)">تراجع</button>' : '') +
      '<button type="button" class="tb-btn' + (PDF_PRO.tool === 'snip' ? ' on' : '') + '" id="pdf-snip-btn" onclick="pdfSetTool(\'snip\')">قص ذكي</button>' +
      (isLec ? '<button type="button" class="tb-btn" onclick="pdfOpenNotesSheet(\'' + esc(lecId) + '\',CUR.n)">ملاحظة<span id="pdf-note-cnt"></span></button>' : '') +
      (isLec ? '<button type="button" class="tb-btn" onclick="pdfOpenAnnotations(\'' + esc(lecId) + '\')">السجل<span id="pdf-ann-cnt"></span></button>' : '') +
      (isLec ? '<button type="button" class="tb-btn" onclick="togglePdfFs()">ملء الشاشة</button>' : '') +
    '</div>' +
    (isLec
      ? '<div id="pdf-hl-pal" class="pdf-hl-pal" style="display:' + ((PDF_PRO.tool === 'hl' || PDF_PRO.tool === 'erase') ? 'flex' : 'none') + '">' +
          Object.keys(PDF_HL_COLORS).map(function (ck) {
            var c = PDF_HL_COLORS[ck];
            return '<button type="button" class="' + (PDF_PRO.hlColor === ck && PDF_PRO.tool === 'hl' ? 'on' : '') + '" data-c="' + ck + '" onclick="PDF_PRO.tool=\'hl\';pdfSetHlColor(\'' + ck + '\');pdfRenderOverlayMarks(\'' + esc(lecId) + '\',CUR.n);if($(\'pdf-hl-btn\'))$(\'pdf-hl-btn\').classList.add(\'on\');if($(\'pdf-erase-btn\'))$(\'pdf-erase-btn\').classList.remove(\'on\')"><i style="background:' + c.border + '"></i>' + c.label.split(' ')[0] + '</button>';
          }).join('') +
          '<button type="button" class="bad-erase" onclick="pdfClearPageUi(\'' + esc(lecId) + '\',CUR.n)">مسح الصفحة</button>' +
        '</div>'
      : '') +
    '<div id="pdf-thumbs" class="pdf-thumbs" style="display:' + (PDF_PRO.thumbsOpen ? 'flex' : 'none') + '"></div>';
}

if (typeof window !== 'undefined') {
  window.PDF_HL_COLORS = PDF_HL_COLORS;
  window.PDF_PRO = PDF_PRO;
  window.detectContentBounds = detectContentBounds;
  window.cropCanvasMargins = cropCanvasMargins;
  window.pdfNotesForPage = pdfNotesForPage;
  window.pdfMarksForPage = pdfMarksForPage;
  window.pdfAddNote = pdfAddNote;
  window.pdfUpdateNote = pdfUpdateNote;
  window.pdfDeleteNote = pdfDeleteNote;
  window.pdfAddMark = pdfAddMark;
  window.pdfDeleteMark = pdfDeleteMark;
  window.pdfUndoLastMark = pdfUndoLastMark;
  window.pdfClearPageMarks = pdfClearPageMarks;
  window.pdfClearAllMarks = pdfClearAllMarks;
  window.pdfToggleParaMark = pdfToggleParaMark;
  window.getLectureHighlightedContext = getLectureHighlightedContext;
  window.pdfAnnotationsMarkdown = pdfAnnotationsMarkdown;
  window.pdfApplyReadMode = pdfApplyReadMode;
  window.pdfCycleReadMode = pdfCycleReadMode;
  window.pdfToggleCrop = pdfToggleCrop;
  window.pdfSetTool = pdfSetTool;
  window.pdfSetHlColor = pdfSetHlColor;
  window.pdfSyncToolbarBadges = pdfSyncToolbarBadges;
  window.pdfRenderOverlayMarks = pdfRenderOverlayMarks;
  window.pdfBindAnnotationLayer = pdfBindAnnotationLayer;
  window.pdfEraseMarkUi = pdfEraseMarkUi;
  window.pdfUndoMarkUi = pdfUndoMarkUi;
  window.pdfClearPageUi = pdfClearPageUi;
  window.pdfMarkToCard = pdfMarkToCard;
  window.pdfAiActionMarks = pdfAiActionMarks;
  window.togglePdfThumbs = togglePdfThumbs;
  window.pdfHighlightActiveThumb = pdfHighlightActiveThumb;
  window.pdfOpenNotesSheet = pdfOpenNotesSheet;
  window.pdfOpenAnnotations = pdfOpenAnnotations;
  window.pdfBuildProToolbar = pdfBuildProToolbar;
}
