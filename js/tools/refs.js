/* ============================================================================
   مكتبة الكتب والمراجع المطوّرة — جامعتي OS v69
   - استيراد كتاب PDF كامل وتقسيمه حسب الفهرس تلقائياً عبر استوديو الكتب
   - ترقية الكتب القديمة المخزّنة كملف PDF إلى كتاب مفهرس عميق بنقرة واحدة
   - الحفاظ الكامل على المراجع/الروابط/الصور وكتب OpenLibrary المجانية
============================================================================ */
var JR = { mode: 'my', q: '', sub: '', ol: [], olq: '', formTab: 'book' };

function rfsList() { return userLsGet('JMT_RF', []); }
function rfsSaveList(list) { userLsSet('JMT_RF', list); }

function _rfIcon(name, sz) {
  return typeof uiIcon === 'function' ? uiIcon(name, sz || 15) : '';
}

function cRefs() {
  var box = $('jt-b') || $('view');
  var a = rfsList(), q = norm(JR.q), subs = [];
  a.forEach(function (r) { if (r.subject && subs.indexOf(r.subject) < 0) subs.push(r.subject); });
  var L2 = a.filter(function (r) {
    return (!JR.sub || r.subject === JR.sub) && (!q || norm(r.title + ' ' + r.author + ' ' + r.subject + ' ' + r.note).indexOf(q) > -1);
  }).sort(function (x, y) {
    var xb = x.bookDataKey ? 1 : 0, yb = y.bookDataKey ? 1 : 0;
    return (y.fav - x.fav) || (yb - xb) || (y.ts - x.ts);
  });

  var indexedCount = a.filter(function (r) { return !!r.bookDataKey; }).length;
  var totalSections = a.reduce(function (s, r) { return s + (parseInt(r.sectionCount, 10) || 0); }, 0);

  box.innerHTML =
    '<div class="seg"><button type="button" class="' + (JR.mode === 'my' ? 'on' : '') + '" onclick="JR.mode=\'my\';cRefs()">مكتبتي (' + a.length + ')</button>' +
    '<button type="button" class="' + (JR.mode === 'ol' ? 'on' : '') + '" onclick="JR.mode=\'ol\';cRefs()">كتب مجانية</button></div>' +
    (JR.mode === 'ol' ?
      '<div class="row" style="margin-bottom:10px"><input class="in" id="ol-q" placeholder="اسم كتاب أو موضوع" value="' + esc(JR.olq) + '" onkeydown="if(event.key===\'Enter\')olGo()"><button type="button" class="btn sm" style="flex:none" onclick="olGo()">بحث</button></div><div id="ol-r">' + olHtml() + '</div>'
    :
      '<div class="bk-top-card">' +
        '<div class="bk-top-info">' +
          '<b>الأستاذ الشخصي للكتب</b>' +
          '<small>' + (indexedCount ? (indexedCount + ' كتاب جاهز مع الأستاذ · ' + totalSections + ' درس بالترتيب') : 'حمّل الكتاب PDF كاملاً ليقدّمه لك الأستاذ من الألف إلى الياء حسب تخصّصه (أدب وتشكيل، رياضيات ومعادلات، أحياء، قانون…) بلا هلوسة.') + '</small>' +
        '</div>' +
        '<div class="row" style="margin-top:10px">' +
          '<button type="button" class="btn sm" onclick="rfForm(\'book\')">' + _rfIcon('refs', 15) + 'استيراد كتاب كامل</button>' +
          '<button type="button" class="btn g sm" style="flex:none" onclick="rfForm(\'ref\')">+ مرجع</button>' +
        '</div>' +
      '</div>' +
      '<input class="in" style="margin:10px 0" placeholder="ابحث في كتبك ومراجعك…" value="' + esc(JR.q) + '" oninput="JR.q=this.value;cRefs()">' +
      (subs.length ? '<div class="modes" style="flex-wrap:wrap;overflow:visible"><button type="button" class="pill ' + (JR.sub ? '' : 'on') + '" onclick="JR.sub=\'\';cRefs()">الكل</button>' +
        subs.map(function (s) { return '<button type="button" class="pill ' + (JR.sub === s ? 'on' : '') + '" onclick="JR.sub=decodeURIComponent(\'' + ea(s) + '\');cRefs()">' + esc(s) + '</button>'; }).join('') + '</div>' : '') +
      (L2.map(function (r) {
        var isBook = !!r.bookDataKey;
        var isLegacyPdf = !isBook && r.fk && ((r.fname || '').toLowerCase().endsWith('.pdf') || r.type === 'كتاب');
        var secN = parseInt(r.sectionCount, 10) || 0;
        var doneN = parseInt(r.doneSections, 10) || 0;
        var pct = secN ? Math.round((doneN / secN) * 100) : 0;
        var domLbl = (isBook && typeof getDomainInfo === 'function' && r.domain) ? getDomainInfo(r.domain).short : '';
        var curPg = parseInt(r.curPage, 10) || 0;
        var metaLine = [domLbl, r.author, r.subject, r.numPages ? (r.numPages + ' ص') : '', secN ? (secN + ' درس') : r.type].filter(Boolean).join(' · ');

        return '<div class="bk-lib-card' + (isBook ? ' is-book' : '') + '">' +
          '<div class="bk-lib-top">' +
            '<span class="tile-ic ' + (isBook ? 'sage' : 'slate') + '" style="flex:none">' + _rfIcon(isBook ? 'refs' : 'pdf', 18) + '</span>' +
            '<div class="grow">' +
              '<b>' + esc(r.title) + '</b>' +
              '<small>' + esc(metaLine) + '</small>' +
              (r.note && !isBook ? '<small>' + esc(r.note.slice(0, 85)) + '</small>' : '') +
            '</div>' +
            '<button type="button" class="x-btn" onclick="rfFav(\'' + r.id + '\')" aria-label="تفضيل">' + (r.fav ? '★' : '☆') + '</button>' +
            '<button type="button" class="del" onclick="rfDel(\'' + r.id + '\')" aria-label="حذف">' + _rfIcon('trash', 15) + '</button>' +
          '</div>' +
          (isBook ?
            '<div class="bk-lib-prog">' +
              '<div class="bk-prog" style="margin:0"><i style="width:' + pct + '%"></i></div>' +
              '<small>' + (curPg > 1 ? ('توقّفت عند ص ' + curPg + ' · ') : '') + doneN + '/' + secN + ' درس (' + pct + '%)</small>' +
            '</div>' : '') +
          '<div class="bk-lib-acts">' +
            (isBook ?
              '<button type="button" class="btn sm" onclick="openBookStudio(\'' + r.id + '\')">' + (curPg > 1 || doneN ? 'أكمل مع الأستاذ' : 'ابدأ مع الأستاذ') + '</button>' +
              '<button type="button" class="btn g sm" style="flex:none" onclick="openBookPdfAt(\'' + r.id + '\',' + (curPg || 1) + ')">PDF</button>'
            : isLegacyPdf ?
              '<button type="button" class="btn sm" onclick="upgradeLegacyRefToBook(\'' + r.id + '\')">افتحه مع الأستاذ</button>' +
              '<button type="button" class="btn g sm" style="flex:none" onclick="rfOpen(\'' + r.id + '\')">فتح</button>'
            :
              '<button type="button" class="btn g sm" style="flex:1" onclick="rfOpen(\'' + r.id + '\')">فتح المرجع</button>') +
          '</div>' +
        '</div>';
      }).join('') || (typeof uiEmptyArt === 'function'
        ? uiEmptyArt('مكتبتك فارغة حالياً', 'استورد أي كتاب PDF كاملاً ليُقسّم حسب الفهرس وتدرسه قسماً قسماً بملخصات مهمة وأسئلة موثّقة.')
        : '<div class="empty">أضف كتبك ومراجعك: كتاب PDF كامل، روابط، أو صور.</div>')));
}

function olHtml() {
  return JR.ol.map(function (b, i) {
    return '<div class="card"><b>' + esc(b.title) + '</b><small style="display:block">' + esc((b.author_name || []).slice(0, 2).join('، ')) + (b.first_publish_year ? ' · ' + b.first_publish_year : '') + '</small>' +
      '<div class="row" style="margin-top:8px"><a class="btn g sm" target="_blank" rel="noopener" href="https://openlibrary.org' + esc(b.key) + '">فتح</a>' +
      '<button type="button" class="btn sm" onclick="olSave(' + i + ')">حفظ في مكتبتي</button></div></div>';
  }).join('');
}

function olGo() {
  var q = $('ol-q').value.trim(); if (!q) return;
  JR.olq = q; $('ol-r').innerHTML = '<p class="m">جاري البحث…</p>';
  fetch('https://openlibrary.org/search.json?limit=8&fields=title,author_name,first_publish_year,key&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); })
    .then(function (j) { JR.ol = j.docs || []; $('ol-r').innerHTML = olHtml() || '<p class="m">لا نتائج</p>'; })
    .catch(function () { $('ol-r').innerHTML = '<p class="m">تحتاج اتصالاً بالإنترنت للبحث</p>'; });
}

function olSave(i) {
  var b = JR.ol[i], a = rfsList();
  a.unshift({ id: uid(), title: b.title, author: (b.author_name || [])[0] || '', subject: '', type: 'كتاب', url: 'https://openlibrary.org' + b.key, note: '', fav: 0, ts: Date.now() });
  rfsSaveList(a); toast('حُفظ في مكتبتك ✓');
}

function rfFav(id) { var a = rfsList(); a.forEach(function (r) { if (r.id === id) r.fav = r.fav ? 0 : 1; }); rfsSaveList(a); cRefs(); }

function rfDel(id) {
  openConfirmModal({
    title: 'حذف الكتاب / المرجع',
    message: 'سيُحذف الكتاب مع فهرسه وملخصاته المحفوظة محلياً. هل أنت متأكد؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var a = rfsList();
      a.forEach(function (r) {
        if (r.id === id) {
          if (r.fk) IDB.del(r.fk, 'files');
          if (r.pdfId) IDB.del(r.pdfId, 'pdfs');
          if (r.bookDataKey) IDB.del(r.bookDataKey, 'kv');
        }
      });
      rfsSaveList(a.filter(function (r) { return r.id !== id; }));
      cRefs();
    }
  });
}

function rfOpen(id) {
  var r = rfsList().find(function (x) { return x.id === id; }); if (!r) return;
  if (r.bookDataKey && typeof openBookStudio === 'function') { openBookStudio(r.id); return; }
  if (r.fk) {
    IDB.get(r.fk, 'files').then(function (b) {
      if (!b) return toast('الملف غير موجود');
      if ((r.fname || '').toLowerCase().endsWith('.pdf') || b.type === 'application/pdf') {
        var fileObj = (typeof File !== 'undefined' && b instanceof File) ? b : new Blob([b], { type: 'application/pdf' });
        openStandalonePdfReader(fileObj);
      } else {
        downloadBlobFile(b, r.fname || r.title);
      }
    });
  } else if (r.url && /^https?:\/\//i.test(String(r.url).trim())) window.open(String(r.url).trim(), '_blank', 'noopener');
  else if (r.url) toast('الرابط يجب أن يبدأ بـ https:// أو http://');
  else toast('لا رابط ولا ملف مرفق');
}

function rfForm(tab) {
  JR.formTab = tab || JR.formTab || 'book';
  var isBook = JR.formTab === 'book';
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>' + (isBook ? 'استيراد كتاب كامل' : 'إضافة مرجع') + '</b></div>' +
    '<div class="ov-body">' +
      '<div class="seg">' +
        '<button type="button" class="' + (isBook ? 'on' : '') + '" onclick="rfForm(\'book\')">كتاب PDF كامل (فهرسة)</button>' +
        '<button type="button" class="' + (!isBook ? 'on' : '') + '" onclick="rfForm(\'ref\')">مرجع / رابط / صورة</button>' +
      '</div>' +
      (isBook ?
        '<div class="box" style="margin-bottom:10px"><small>يُحفظ الكتاب كاملاً في جهازك (صفر توكن للاستخراج والفهرسة)، ويُقسَّم تلقائياً حسب الفهرس الأصلي أو صفحة المحتويات لتدرس كل قسم بملخص «مهم / أهم» وواجبات وأسئلة موثّقة.</small></div>' +
        fld('ملف الكتاب PDF *', '<input class="in" id="rf-bf" type="file" accept=".pdf,application/pdf" onchange="if(this.files[0] && !$(\'rf-t\').value.trim()) $(\'rf-t\').value=this.files[0].name.replace(/\\.pdf$/i,\'\')">') +
        fld('عنوان الكتاب', '<input class="in" id="rf-t" placeholder="يُملأ تلقائياً من اسم الملف">') +
        fld('المؤلف', '<input class="in" id="rf-a">') +
        fld('المادة', '<input class="in" id="rf-s" list="rf-sl"><datalist id="rf-sl">' + subjectOptions() + '</datalist>') +
        fld('ملاحظات', '<textarea class="in" id="rf-n"></textarea>') +
        '<button type="button" class="btn" onclick="rfSaveBook()">استيراد وفهرسة الكتاب</button>'
      :
        fld('العنوان *', '<input class="in" id="rf-t">') +
        fld('المؤلف', '<input class="in" id="rf-a">') +
        fld('المادة', '<input class="in" id="rf-s" list="rf-sl"><datalist id="rf-sl">' + subjectOptions() + '</datalist>') +
        fld('النوع', '<select class="in" id="rf-y"><option>مرجع</option><option>ملخص</option><option>رابط</option><option>كتاب</option></select>') +
        fld('رابط (اختياري)', '<input class="in" id="rf-u" type="url" dir="ltr" style="text-align:left" placeholder="https://">') +
        fld('ملف PDF أو صورة (اختياري)', '<input class="in" id="rf-f" type="file" accept=".pdf,image/*">') +
        fld('ملاحظات', '<textarea class="in" id="rf-n"></textarea>') +
        '<button type="button" class="btn" onclick="rfSave()">حفظ المرجع</button>') +
    '</div>'
  );
}

async function rfSaveBook() {
  var inp = $('rf-bf');
  var f = inp && inp.files && inp.files[0];
  if (!f) return toast('اختر ملف PDF للكتاب أولاً');
  if (typeof importFullBook !== 'function') return toast('محرك الكتب غير محمّل');
  var meta = {
    title: $('rf-t').value.trim() || f.name.replace(/\.pdf$/i, ''),
    author: $('rf-a').value.trim(),
    subject: $('rf-s').value.trim(),
    note: $('rf-n').value.trim(),
    fname: f.name
  };
  ldShow('استيراد وفهرسة الكتاب كاملاً');
  try {
    var rec = await importFullBook(f, meta, function (pct, msg) { ldSet(pct, msg); });
    ldHide();
    forceCloseOv();
    cRefs();
    toast('قُسِّم الكتاب إلى ' + rec.sectionCount + ' قسم ✓');
    if (typeof openBookStudio === 'function') openBookStudio(rec.id);
  } catch (e) {
    ldHide();
    toast('تعذّر استيراد الكتاب: ' + e.message);
  }
}

function rfSave() {
  var t = $('rf-t').value.trim(); if (!t) return toast('العنوان مطلوب');
  var o = {
    id: uid(), title: t, author: $('rf-a').value.trim(), subject: $('rf-s').value.trim(),
    type: $('rf-y').value, url: $('rf-u').value.trim(), note: $('rf-n').value.trim(), fav: 0, ts: Date.now()
  };
  var f = $('rf-f').files[0];
  function fin() { var a = rfsList(); a.unshift(o); rfsSaveList(a); forceCloseOv(); cRefs(); toast('تمت الإضافة ✓'); }
  if (f) { o.fk = 'rf_' + uid(); o.fname = f.name; IDB.set(o.fk, f, 'files').then(fin).catch(function () { toast('تعذّر حفظ الملف'); fin(); }); }
  else fin();
}
