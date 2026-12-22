/* ============================================================================
   مولّد جداول المقارنة التلقائي (v64)
   - يولّد جداول مقارنة منظّمة من محاضراتك أو بين أي مفهومَين/أكثر بالذكاء الاصطناعي
   - يدعم التحرير اليدوي أوفلاين، نسخ Markdown، تصدير PDF، الحفظ، وتحويل الصفوف لبطاقات FSRS
============================================================================ */
var _cmpViewId = null;
var _cmpBusy = false;

function cmpList() {
  var d = getData();
  if (!Array.isArray(d.comparisons)) d.comparisons = [];
  return d.comparisons;
}

function parseComparisonJson(raw, fallbackTitle) {
  var objs = (typeof salvageJsonObjects === 'function') ? salvageJsonObjects(raw) : [];
  var obj = objs.find(function (x) { return x && Array.isArray(x.columns) && Array.isArray(x.rows); });
  if (!obj) {
    // محاولة قراءة كائن JSON مباشر إن لم يُستخرج بمصفوفة
    try {
      var m = String(raw || '').match(/\{[\s\S]*\}/);
      if (m) {
        var direct = JSON.parse(m[0]);
        if (direct && Array.isArray(direct.columns) && Array.isArray(direct.rows)) obj = direct;
      }
    } catch (e) {}
  }
  if (!obj) return null;
  var cols = obj.columns.map(function (c) { return String(c || '').trim(); }).filter(Boolean);
  if (cols.length < 2) return null;
  var rows = obj.rows.map(function (r) {
    if (Array.isArray(r)) return cols.map(function (_, i) { return String(r[i] != null ? r[i] : '').trim(); });
    return null;
  }).filter(function (r) { return r && r.some(Boolean); });
  if (!rows.length) return null;
  return {
    title: String(obj.title || fallbackTitle || 'جدول مقارنة').trim().slice(0, 90),
    columns: cols.slice(0, 5),
    rows: rows.slice(0, 20).map(function (r) { return r.slice(0, 5); }),
    takeaway: String(obj.takeaway || '').trim().slice(0, 260)
  };
}

function buildComparisonMarkdown(tbl) {
  if (!tbl || !Array.isArray(tbl.columns) || !Array.isArray(tbl.rows)) return '';
  var escCell = function (s) { return String(s || '').replace(/\|/g, '/').replace(/\n/g, ' ').trim(); };
  var head = '| ' + tbl.columns.map(escCell).join(' | ') + ' |';
  var sep = '| ' + tbl.columns.map(function () { return '---'; }).join(' | ') + ' |';
  var body = tbl.rows.map(function (r) {
    return '| ' + tbl.columns.map(function (_, i) { return escCell(r[i]); }).join(' | ') + ' |';
  }).join('\n');
  return '# ' + (tbl.title || 'جدول مقارنة') + '\n\n' + head + '\n' + sep + '\n' + body +
    (tbl.takeaway ? '\n\n> **الخلاصة:** ' + tbl.takeaway : '');
}

function buildComparisonHtml(tbl) {
  if (!tbl || !Array.isArray(tbl.columns) || !Array.isArray(tbl.rows)) return '';
  var th = tbl.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('');
  var trs = tbl.rows.map(function (r) {
    return '<tr>' + tbl.columns.map(function (_, i) {
      return i === 0 ? '<th>' + esc(r[i] || '') + '</th>' : '<td>' + esc(r[i] || '') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return '<div class="cmp-tbl-wrap"><table class="cmp-tbl"><thead><tr>' + th + '</tr></thead><tbody>' + trs + '</tbody></table></div>' +
    (tbl.takeaway ? '<div class="exp" style="margin-top:10px"><b>الخلاصة:</b> ' + esc(tbl.takeaway) + '</div>' : '');
}

function cmpSave(tbl) {
  var list = cmpList();
  var item = {
    id: tbl.id || uid(),
    title: String(tbl.title || 'جدول مقارنة').trim(),
    subject: String(tbl.subject || '').trim() || 'عام',
    columns: (tbl.columns || []).slice(0, 5),
    rows: (tbl.rows || []).slice(0, 20),
    takeaway: String(tbl.takeaway || '').trim(),
    at: Date.now()
  };
  var idx = list.findIndex(function (x) { return x.id === item.id; });
  if (idx >= 0) list[idx] = item;
  else list.unshift(item);
  if (list.length > 50) getData().comparisons = list.slice(0, 50);
  persistData();
  return item;
}

function cmpDelete(id) {
  getData().comparisons = cmpList().filter(function (x) { return x.id !== id; });
  if (_cmpViewId === id) _cmpViewId = null;
  persistData();
}

function cmpToCards(tbl) {
  if (!tbl || !tbl.rows || !tbl.rows.length) return 0;
  var d = getData();
  if (!Array.isArray(d.cards)) d.cards = [];
  var added = 0;
  var others = (tbl.columns || []).slice(1);
  tbl.rows.forEach(function (r) {
    if (!r || !r[0]) return;
    var q = 'قارن من حيث «' + r[0] + '» في: ' + tbl.title;
    if (d.cards.some(function (c) { return norm(c.q) === norm(q); })) return;
    var a = others.map(function (col, i) { return col + ': ' + (r[i + 1] || '—'); }).join('\n');
    d.cards.push({
      id: uid(), subject: tbl.subject || 'عام', q: q, a: a,
      s: 0.5, d: 5.5, stability: 0.5, difficulty: 5.5, reps: 0, lapses: 0, due: Date.now()
    });
    added++;
  });
  if (added) persistData();
  return added;
}

function cmpRenameSubject(oldName, newName) {
  cmpList().forEach(function (x) { if (x && x.subject === oldName) x.subject = newName; });
}

async function cmpGenerate() {
  if (_cmpBusy) return;
  var topic = ($('cmp-topic') && $('cmp-topic').value || '').trim();
  var lecId = ($('cmp-lec') && $('cmp-lec').value) || '';
  var subj = ($('cmp-subj') && $('cmp-subj').value || '').trim();
  var d = getData();
  var lec = lecId ? (d.lectures || []).find(function (l) { return l.id === lecId; }) : null;
  if (!topic && !lec) return toast('اكتب المفهومَين المراد مقارنتهما أو اختر محاضرة');
  if (!subj && lec) subj = lec.subject || 'عام';

  var contextTxt = '';
  if (lec) {
    if (lec.pdfId && typeof VisionOcr !== 'undefined' && VisionOcr.ensureText) {
      try { await VisionOcr.ensureText(lec, 'all', function () {}); } catch (e) {}
    }
    contextTxt = lecText(lec).slice(0, 7000);
  }
  var fallbackTitle = topic || ('مقارنة من «' + (lec ? lec.title : '') + '»');

  _cmpBusy = true;
  var btn = $('cmp-gen-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'جارٍ بناء جدول المقارنة…'; }
  try {
    var raw = await callGroqMessages([
      {
        role: 'system',
        content: 'أنت أستاذ جامعي مختص في التلخيص البصري. أعد JSON صالحاً فقط بدون أي نص خارجه أو markdown بالشكل:\n{"title":"عنوان المقارنة","columns":["وجه المقارنة","العنصر 1","العنصر 2"],"rows":[["معيار","قيمة 1","قيمة 2"]],"takeaway":"خلاصة في جملة واحدة تساعد الطالب على عدم الخلط في الامتحان"}\nالشروط: 3-4 أعمدة كحد أقصى، 5-8 صفوف دقيقة وموجزة ومناسبة لشاشة جوال.'
      },
      {
        role: 'user',
        content: (topic ? ('المطلوب مقارنة: ' + topic + '\n') : 'استخرج أهم مقارنة علمية بين مفهومَين أو تصنيفَين متقابلَين من النص التالي:\n') +
          (contextTxt ? ('نص المحاضرة:\n' + contextTxt) : '')
      }
    ], 0.25, 1100);
    var parsed = parseComparisonJson(raw, fallbackTitle);
    if (!parsed) throw new Error('لم يُرجِع الذكاء جدولاً صالحاً — أعد المحاولة');
    parsed.subject = subj || 'عام';
    var saved = cmpSave(parsed);
    _cmpViewId = saved.id;
    toast('تم إنشاء وحفظ جدول المقارنة ✓');
    _cmpBusy = false;
    cCompare();
  } catch (e) {
    _cmpBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = 'توليد بالذكاء'; }
    toast('تعذّر التوليد: ' + (e.message || e), 4000);
  }
}

function cmpOpenManualEditor(editId) {
  var existing = editId ? cmpList().find(function (x) { return x.id === editId; }) : null;
  var title = existing ? existing.title : '';
  var subj = existing ? existing.subject : '';
  var cols = existing ? existing.columns : ['وجه المقارنة', 'المفهوم الأول', 'المفهوم الثاني'];
  var rowsTxt = existing ? existing.rows.map(function (r) { return r.join(' | '); }).join('\n') : 'التعريف | ... | ...\nالأهمية | ... | ...\nالآلية | ... | ...';
  var takeaway = existing ? (existing.takeaway || '') : '';
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>' + (existing ? 'تعديل جدول مقارنة' : 'جدول مقارنة يدوي (أوفلاين)') + '</b></div>' +
    '<div class="ov-body">' +
      fld('عنوان المقارنة *', '<input class="in" id="cm-title" value="' + esc(title) + '" placeholder="مثال: الشرايين مقابل الأوردة">') +
      fld('المادة', '<input class="in" id="cm-subj" list="cm-dl" value="' + esc(subj) + '"><datalist id="cm-dl">' + subjectOptions() + '</datalist>') +
      fld('الأعمدة (مفصولة بعلامة |)', '<input class="in" id="cm-cols" value="' + esc(cols.join(' | ')) + '">') +
      fld('الصفوف (سطر لكل وجه مقارنة، القيم مفصولة بـ |)', '<textarea class="in" id="cm-rows" rows="6">' + esc(rowsTxt) + '</textarea>') +
      fld('خلاصة سريعة (اختياري)', '<input class="in" id="cm-take" value="' + esc(takeaway) + '">') +
      '<input type="hidden" id="cm-id" value="' + esc(existing ? existing.id : '') + '">' +
      '<button type="button" class="btn" onclick="cmpSaveManual()">💾 حفظ الجدول</button>' +
    '</div>'
  );
}

function cmpSaveManual() {
  var title = ($('cm-title').value || '').trim();
  var cols = ($('cm-cols').value || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
  var rows = ($('cm-rows').value || '').split('\n').map(function (line) {
    return line.split('|').map(function (c) { return c.trim(); });
  }).filter(function (r) { return r.some(Boolean); });
  if (!title || cols.length < 2 || !rows.length) return toast('أدخل العنوان وعمودَين على الأقل وصفاً واحداً');
  var saved = cmpSave({
    id: $('cm-id').value || undefined,
    title: title,
    subject: ($('cm-subj').value || '').trim() || 'عام',
    columns: cols.slice(0, 5),
    rows: rows.map(function (r) { return cols.slice(0, 5).map(function (_, i) { return r[i] || ''; }); }),
    takeaway: ($('cm-take').value || '').trim()
  });
  _cmpViewId = saved.id;
  forceCloseOv();
  toast('تم حفظ جدول المقارنة ✓');
  cCompare();
}

function cmpCopyMd(id) {
  var tbl = cmpList().find(function (x) { return x.id === id; });
  if (!tbl) return;
  var mdTxt = buildComparisonMarkdown(tbl);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(mdTxt).then(function () { toast('تم نسخ جدول Markdown ✓'); }).catch(function () { toast('تعذّر النسخ التلقائي'); });
  } else {
    toast('المتصفح لا يدعم النسخ المباشر');
  }
}

function cmpExportPdf(id) {
  var tbl = cmpList().find(function (x) { return x.id === id; });
  if (!tbl || typeof exportArabicDocumentToPdf !== 'function') return toast('مصدّر PDF غير جاهز');
  exportArabicDocumentToPdf({
    title: tbl.title,
    subtitle: 'مقارنة أكاديمية · ' + (tbl.subject || 'عام'),
    html: buildComparisonHtml(tbl)
  });
}

function cmpUiToCards(id) {
  var tbl = cmpList().find(function (x) { return x.id === id; });
  if (!tbl) return;
  var n = cmpToCards(tbl);
  toast(n ? ('تمت إضافة ' + n + ' بطاقة إلى FSRS ✓') : 'البطاقات موجودة مسبقاً');
}

function cmpUiDel(id) {
  openConfirmModal({
    title: 'حذف جدول المقارنة',
    message: 'هل تريد حذف هذا الجدول المحفوظ؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () { cmpDelete(id); toast('تم الحذف'); cCompare(); }
  });
}

function cCompare() {
  var box = $('jt-b') || $('view');
  if (!box) return;
  var d = getData();
  var list = cmpList();
  var lecs = d.lectures || [];
  var active = _cmpViewId ? list.find(function (x) { return x.id === _cmpViewId; }) : null;

  var activeHtml = active
    ? '<div class="card">' +
        '<div class="hd" style="margin-bottom:8px"><div><b style="font-size:15px">' + esc(active.title) + '</b><small style="display:block">' + esc(active.subject) + ' · ' + fmtDate(active.at) + '</small></div>' +
          '<button type="button" class="pill" onclick="_cmpViewId=null;cCompare()">إغلاق</button></div>' +
        buildComparisonHtml(active) +
        '<div class="row-wrap" style="margin-top:12px;gap:6px">' +
          '<button type="button" class="pill" onclick="cmpCopyMd(\'' + esc(active.id) + '\')">نسخ Markdown</button>' +
          '<button type="button" class="pill" onclick="cmpExportPdf(\'' + esc(active.id) + '\')">تصدير PDF</button>' +
          '<button type="button" class="pill" onclick="cmpUiToCards(\'' + esc(active.id) + '\')">تحويل لبطاقات</button>' +
          '<button type="button" class="pill" onclick="cmpOpenManualEditor(\'' + esc(active.id) + '\')">تعديل</button>' +
          '<button type="button" class="pill bad-pill" onclick="cmpUiDel(\'' + esc(active.id) + '\')">حذف</button>' +
        '</div>' +
      '</div>'
    : '';

  box.innerHTML =
    '<div class="card">' +
      '<b style="display:block;margin-bottom:4px">مولّد جداول المقارنة</b>' +
      '<small style="display:block;margin-bottom:10px">قارن بين مفهومَين أو نظريتَين في جدول جاهز للمراجعة والطباعة أو الحفظ كبطاقات.</small>' +
      fld('ماذا تريد أن تقارن؟', '<input class="in" id="cmp-topic" placeholder="مثال: الانقسام المنصف مقابل المتساوي">') +
      '<div class="row">' +
        fld('المادة', '<input class="in" id="cmp-subj" list="cmp-dl" placeholder="اختياري"><datalist id="cmp-dl">' + subjectOptions() + '</datalist>') +
        (lecs.length
          ? fld('من محاضرة (اختياري)', '<select class="in" id="cmp-lec"><option value="">— بدون —</option>' +
              lecs.map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.title) + '</option>'; }).join('') +
            '</select>')
          : '') +
      '</div>' +
      '<div class="row">' +
        '<button type="button" class="btn" id="cmp-gen-btn" onclick="cmpGenerate()">توليد بالذكاء</button>' +
        '<button type="button" class="btn g" onclick="cmpOpenManualEditor()">إنشاء يدوي</button>' +
      '</div>' +
    '</div>' +
    activeHtml +
    '<div class="sec-lbl"><span>الجداول المحفوظة</span><span>' + list.length + '</span></div>' +
    (list.length
      ? list.map(function (t) {
        return '<div class="it" style="cursor:pointer" onclick="_cmpViewId=\'' + esc(t.id) + '\';cCompare()">' +
          '<span class="grow"><b>' + esc(t.title) + '</b><small>' + esc(t.subject) + ' · ' + ((t.columns || []).length) + ' أعمدة · ' + ((t.rows || []).length) + ' صفوف</small></span>' +
          '<span class="chip">' + (active && active.id === t.id ? 'مفتوح' : 'عرض') + '</span>' +
        '</div>';
      }).join('')
      : '<div class="empty">لا توجد جداول مقارنة محفوظة بعد</div>');
}

if (typeof window !== 'undefined') {
  window.parseComparisonJson = parseComparisonJson;
  window.buildComparisonMarkdown = buildComparisonMarkdown;
  window.buildComparisonHtml = buildComparisonHtml;
  window.cmpSave = cmpSave;
  window.cmpDelete = cmpDelete;
  window.cmpToCards = cmpToCards;
  window.cmpRenameSubject = cmpRenameSubject;
  window.cCompare = cCompare;
}
