/* ============================================================================
   المكتبة الأكاديمية (الكتب والمراجع) — جامعتي OS v71
   - فصل حقل البحث عن إعادة رسم القائمة (#rf-list) لعدم إغلاق لوحة المفاتيح على أندرويد
   - تعديل المراجع والكتب (Edit) + عرض الملاحظات كاملة دون قصّ
   - عرض الصور داخل عارض التطبيق بدل تنزيلها + منع التكرار عند الحفظ من OpenLibrary
   - استبدال الحقن النصي للمعرّفات في onclick بسمات data-id وتفويض الأحداث
============================================================================ */
var JR = { mode: 'my', q: '', sub: '', ol: [], olq: '', formTab: 'book' };

function rfsList() { return userLsGet('JMT_RF', []); }
function rfsSaveList(list) { userLsSet('JMT_RF', list); }

function _rfIcon(name, sz) {
  return typeof uiIcon === 'function' ? uiIcon(name, sz || 15) : '';
}

function _rfNorm(s) {
  return typeof norm === 'function' ? norm(s) : String(s || '').toLowerCase().trim();
}

function _rfBindEvents(root) {
  if (!root || root.dataset.rfBound === '1') return;
  root.dataset.rfBound = '1';
  root.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-rf-act]') : null;
    if (!btn) return;
    var act = btn.getAttribute('data-rf-act');
    var id = btn.getAttribute('data-id') || '';
    if (act === 'open-book') { if (typeof openBookStudio === 'function') openBookStudio(id); }
    else if (act === 'open-pdf') { if (typeof openBookPdfAt === 'function') openBookPdfAt(id, parseInt(btn.getAttribute('data-pg'), 10) || 1); }
    else if (act === 'upgrade') { if (typeof upgradeLegacyRefToBook === 'function') upgradeLegacyRefToBook(id); }
    else if (act === 'open-ref') rfOpen(id);
    else if (act === 'edit') rfEdit(id);
    else if (act === 'fav') rfFav(id);
    else if (act === 'del') rfDel(id);
    else if (act === 'sub') { JR.sub = btn.getAttribute('data-sub') || ''; renderRefsList(); }
    else if (act === 'ol-save') olSave(parseInt(btn.getAttribute('data-idx'), 10) || 0);
  });
}

var _rfCovCache = {};
function _rfHydrateCovers(list) {
  if (typeof IDB === 'undefined') return;
  (list || []).forEach(function (r) {
    if (!r.bookDataKey) return;
    var apply = function (src) {
      if (!src) return;
      var img = document.getElementById('lib-cov-' + r.id);
      if (img) {
        img.src = src;
        img.style.display = 'block';
        var fb = img.nextElementSibling;
        if (fb && fb.classList.contains('lib-cover-fb')) fb.style.display = 'none';
      }
    };
    if (_rfCovCache[r.id]) { apply(_rfCovCache[r.id]); return; }
    IDB.get(r.bookDataKey, 'kv').then(function (d) {
      if (d && d.thumb) { _rfCovCache[r.id] = d.thumb; apply(d.thumb); }
    }).catch(function () {});
  });
}

function cRefs() {
  var box = $('jt-b') || $('view');
  if (!box) return;
  var a = rfsList();

  box.innerHTML =
    '<div class="seg" style="margin-bottom:12px">' +
      '<button type="button" class="' + (JR.mode === 'my' ? 'on' : '') + '" onclick="JR.mode=\'my\';cRefs()">مكتبتي (<span id="rf-cnt">' + a.length + '</span>)</button>' +
      '<button type="button" class="' + (JR.mode === 'ol' ? 'on' : '') + '" onclick="JR.mode=\'ol\';cRefs()">كتب مجانية</button>' +
    '</div>' +
    (JR.mode === 'ol'
      ? '<div class="row" style="margin-bottom:10px">' +
          '<input class="in" id="ol-q" placeholder="اسم كتاب أو موضوع" value="' + esc(JR.olq) + '" onkeydown="if(event.key===\'Enter\')olGo()">' +
          '<button type="button" class="btn sm" style="flex:none" onclick="olGo()">بحث</button>' +
        '</div><div id="ol-r">' + olHtml() + '</div>'
      : '<div class="lib-hero">' +
          '<div class="lib-hero-top">' +
            '<div><h2>المكتبة الأكاديمية</h2><p id="rf-summary">قراءة، فهرسة، شرح وأسئلة من مراجعك</p></div>' +
            '<span class="lib-stat-pill" id="rf-pill">' + a.length + ' كتاب</span>' +
          '</div>' +
          '<div class="lib-hero-acts">' +
            '<button type="button" class="lib-up" onclick="rfForm(\'book\')">' + (typeof renderOsIcon === 'function' ? renderOsIcon('lib-pdf', { size: 22 }) : _rfIcon('refs', 16)) + 'رفع كتاب PDF</button>' +
            '<button type="button" class="lib-add" onclick="rfForm(\'ref\')">' + _rfIcon('plus', 15) + 'مرجع</button>' +
          '</div>' +
        '</div>' +
        '<input class="in lib-search" id="rf-q" placeholder="ابحث في الكتب والمؤلفين والمواد…" value="' + esc(JR.q) + '" oninput="JR.q=this.value;renderRefsList()">' +
        '<div id="rf-subs"></div>' +
        '<div id="rf-list"></div>');

  _rfBindEvents(box);
  if (JR.mode === 'my') renderRefsList();
}

function renderRefsList() {
  var listHost = $('rf-list');
  var subsHost = $('rf-subs');
  var cntEl = $('rf-cnt');
  var sumEl = $('rf-summary');
  var pillEl = $('rf-pill');
  if (!listHost) return;

  var a = rfsList();
  var q = _rfNorm(JR.q);
  var subs = [];
  a.forEach(function (r) { if (r.subject && subs.indexOf(r.subject) < 0) subs.push(r.subject); });
  if (JR.sub && subs.indexOf(JR.sub) < 0) JR.sub = '';

  var indexedCount = a.filter(function (r) { return !!r.bookDataKey; }).length;
  var totalPages = a.reduce(function (sum, r) { return sum + (parseInt(r.numPages, 10) || 0); }, 0);
  if (cntEl) cntEl.textContent = String(a.length);
  if (pillEl) pillEl.textContent = indexedCount ? (indexedCount + ' كتاب · ' + totalPages + ' ص') : (a.length + ' عنصر');
  if (sumEl) {
    sumEl.textContent = indexedCount
      ? 'اضغط على أي غلاف لفتح القارئ الأكاديمي والشرح والأسئلة'
      : 'ارفع ملف PDF ليُعرض بغلافه ويُفهرس كاملاً مع الشرح والأسئلة.';
  }

  if (subsHost) {
    subsHost.innerHTML = subs.length
      ? '<div class="modes" style="flex-wrap:wrap;overflow:visible;margin-bottom:10px">' +
          '<button type="button" class="pill ' + (JR.sub ? '' : 'on') + '" data-rf-act="sub" data-sub="">الكل</button>' +
          subs.map(function (sub) {
            return '<button type="button" class="pill ' + (JR.sub === sub ? 'on' : '') + '" data-rf-act="sub" data-sub="' + esc(sub) + '">' + esc(sub) + '</button>';
          }).join('') +
        '</div>'
      : '';
  }

  var filtered = a.filter(function (r) {
    return (!JR.sub || r.subject === JR.sub) && (!q || _rfNorm((r.title || '') + ' ' + (r.author || '') + ' ' + (r.subject || '') + ' ' + (r.note || '')).indexOf(q) > -1);
  }).sort(function (x, y) {
    var xb = x.bookDataKey ? 1 : 0, yb = y.bookDataKey ? 1 : 0;
    return ((y.fav || 0) - (x.fav || 0)) || (yb - xb) || ((y.ts || 0) - (x.ts || 0));
  });

  if (!filtered.length) {
    listHost.innerHTML = (typeof uiEmptyArt === 'function')
      ? uiEmptyArt('لا توجد كتب أو مراجع مطابقة', 'ارفع كتاب PDF كاملاً أو أضف مرجعاً جديداً.')
      : '<div class="empty">ارفع كتاب PDF أو أضف مرجعاً.</div>';
    return;
  }

  listHost.innerHTML = '<div class="lib-grid">' + filtered.map(function (r) {
    var isBook = !!r.bookDataKey;
    var isLegacyPdf = !isBook && r.fk && ((r.fname || '').toLowerCase().endsWith('.pdf') || r.type === 'كتاب');
    var secN = parseInt(r.sectionCount, 10) || 0;
    var doneN = parseInt(r.doneSections, 10) || 0;
    var numP = parseInt(r.numPages, 10) || 0;
    var curPg = Math.max(1, parseInt(r.curPage, 10) || 1);
    var pct = secN ? Math.round((doneN / secN) * 100) : (numP ? Math.min(100, Math.round((curPg / numP) * 100)) : 0);
    var domLbl = (isBook && typeof getDomainInfo === 'function' && r.domain) ? getDomainInfo(r.domain).short : (r.subject || r.type || 'مرجع');
    var subLine = [r.author, r.subject, secN ? (secN + ' درس') : ''].filter(Boolean).join(' · ') || (isBook ? 'كتاب مفهرس' : (r.type || 'مرجع'));
    var openAct = isBook ? 'open-book' : (isLegacyPdf ? 'upgrade' : 'open-ref');
    var cachedCov = _rfCovCache[r.id] || r.coverDataUrl || '';

    return '<article class="lib-card">' +
      '<div class="lib-cover" data-rf-act="' + openAct + '" data-id="' + esc(r.id) + '">' +
        '<img id="lib-cov-' + esc(r.id) + '" alt="' + esc(r.title) + '"' + (cachedCov ? ' src="' + esc(cachedCov) + '"' : ' style="display:none"') + '>' +
        '<div class="lib-cover-fb"' + (cachedCov ? ' style="display:none"' : '') + '>' +
          '<b>' + esc(r.title) + '</b>' +
          (r.author ? '<span class="lib-cover-auth">' + esc(r.author) + '</span>' : (!isBook && numP ? '<span class="lib-cover-auth">' + esc(numP + ' صفحة') + '</span>' : '')) +
        '</div>' +
        '<div class="lib-cover-scrim"></div>' +
        '<div class="lib-cover-top">' +
          '<span class="lib-dom-chip">' + esc(domLbl) + '</span>' +
          '<button type="button" class="lib-fav-btn" data-rf-act="fav" data-id="' + esc(r.id) + '" aria-label="تفضيل">' + (r.fav ? '★' : '☆') + '</button>' +
        '</div>' +
        (isBook
          ? '<div class="lib-cover-bot">' +
              '<div class="lib-pg-row"><span>ص ' + curPg + (numP ? (' / ' + numP) : '') + '</span><span>' + pct + '%</span></div>' +
              '<div class="lib-bar"><i style="width:' + pct + '%"></i></div>' +
            '</div>'
          : '') +
      '</div>' +
      '<div class="lib-body">' +
        '<div class="lib-title" data-rf-act="' + openAct + '" data-id="' + esc(r.id) + '">' + esc(r.title) + '</div>' +
        '<div class="lib-sub">' + esc(subLine) + '</div>' +
        (r.note ? '<div class="lib-note">' + esc(r.note) + '</div>' : '') +
        '<div class="lib-acts">' +
          '<button type="button" class="lib-open" data-rf-act="' + openAct + '" data-id="' + esc(r.id) + '">' + (isBook ? 'فتح' : (isLegacyPdf ? 'فهرسة' : 'فتح')) + '</button>' +
          (isBook ? '<button type="button" class="lib-ic" data-rf-act="open-pdf" data-id="' + esc(r.id) + '" data-pg="' + curPg + '" title="تصفح الأصل">PDF</button>' : '') +
          '<button type="button" class="lib-ic" data-rf-act="edit" data-id="' + esc(r.id) + '" aria-label="تعديل">' + _rfIcon('pen', 13) + '</button>' +
          '<button type="button" class="lib-ic del" data-rf-act="del" data-id="' + esc(r.id) + '" aria-label="حذف">' + _rfIcon('trash', 13) + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }).join('') + '</div>';

  _rfHydrateCovers(filtered);
}

function olHtml() {
  var existing = rfsList();
  return JR.ol.map(function (b, i) {
    var url = 'https://openlibrary.org' + (b.key || '');
    var dup = existing.some(function (x) { return x.url === url || (_rfNorm(x.title) === _rfNorm(b.title) && _rfNorm(x.author) === _rfNorm((b.author_name || [])[0] || '')); });
    return '<div class="card"><b>' + esc(b.title) + '</b><small style="display:block">' + esc((b.author_name || []).slice(0, 2).join('، ')) + (b.first_publish_year ? ' · ' + b.first_publish_year : '') + '</small>' +
      '<div class="row" style="margin-top:8px"><a class="btn g sm" target="_blank" rel="noopener" href="' + esc(url) + '">فتح</a>' +
      '<button type="button" class="btn sm" data-rf-act="ol-save" data-idx="' + i + '"' + (dup ? ' disabled' : '') + '>' + (dup ? 'محفوظ مسبقاً' : 'حفظ في مكتبتي') + '</button></div></div>';
  }).join('');
}

function olGo() {
  var q = $('ol-q') ? $('ol-q').value.trim() : ''; if (!q) return;
  if (typeof isNetworkOnline === 'function' && !isNetworkOnline()) {
    $('ol-r').innerHTML = '<p class="m">' + esc(typeof OFFLINE_MESSAGE !== 'undefined' ? OFFLINE_MESSAGE : 'لا يوجد اتصال بالإنترنت — التطبيق يعمل حالياً في الوضع المحلي (أوفلاين). اتصل بالإنترنت لاستخدام الذكاء الاصطناعي أو المزامنة.') + '</p>';
    return;
  }
  JR.olq = q; $('ol-r').innerHTML = '<p class="m">جاري البحث…</p>';
  fetch('https://openlibrary.org/search.json?limit=8&fields=title,author_name,first_publish_year,key&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); })
    .then(function (j) { JR.ol = j.docs || []; $('ol-r').innerHTML = olHtml() || '<p class="m">لا نتائج</p>'; })
    .catch(function () { $('ol-r').innerHTML = '<p class="m">تحتاج اتصالاً بالإنترنت للبحث</p>'; });
}

function olSave(i) {
  var b = JR.ol[i]; if (!b) return;
  var url = 'https://openlibrary.org' + (b.key || '');
  var author = (b.author_name || [])[0] || '';
  var a = rfsList();
  var dup = a.some(function (x) {
    return x.url === url || (_rfNorm(x.title) === _rfNorm(b.title) && _rfNorm(x.author) === _rfNorm(author));
  });
  if (dup) { toast('المرجع محفوظ مسبقاً'); return; }
  a.unshift({ id: uid(), title: b.title, author: author, subject: '', type: 'كتاب', url: url, note: '', fav: 0, ts: Date.now() });
  rfsSaveList(a);
  if ($('ol-r')) $('ol-r').innerHTML = olHtml();
  toast('حُفظ في مكتبتك ✓');
}

function rfFav(id) {
  var a = rfsList();
  a.forEach(function (r) { if (r.id === id) r.fav = r.fav ? 0 : 1; });
  rfsSaveList(a);
  renderRefsList();
}

function rfDel(id) {
  openConfirmModal({
    title: 'حذف الكتاب / المرجع',
    message: 'سيُحذف العنصر وملفاته المفهرسة محلياً. هل أنت متأكد؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: async function () {
      var a = rfsList();
      for (var i = 0; i < a.length; i++) {
        var r = a[i];
        if (r.id === id) {
          if (r.fk) await IDB.del(r.fk, 'files');
          if (r.pdfId) await IDB.del(r.pdfId, 'pdfs');
          if (r.bookDataKey) await IDB.del(r.bookDataKey, 'kv');
          if (r.numPages && typeof _deleteBookPageKeys === 'function') await _deleteBookPageKeys(r.id, r.numPages);
        }
      }
      if (typeof OSKernel !== 'undefined' && OSKernel.applyDomainEvent) {
        OSKernel.applyDomainEvent(getData(), 'book:deleted', { bookId: id });
        if (typeof persistData === 'function') persistData();
      }
      rfsSaveList(a.filter(function (r) { return r.id !== id; }));
      renderRefsList();
    }
  });
}

function openImageViewer(blob, title) {
  var url = URL.createObjectURL(blob);
  openOv(
    '<div class="ov-head">' +
      '<button type="button" class="jmt-back-btn" id="img-v-close">' + (typeof uiBackArrowSvg === 'function' ? uiBackArrowSvg(16) : '') + '<span>إغلاق</span></button>' +
      '<b style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(title || 'صورة') + '</b>' +
      '<button type="button" class="tb-btn" id="img-v-dl">تحميل</button>' +
    '</div>' +
    '<div class="ov-body" style="display:flex;align-items:center;justify-content:center;padding:10px;background:var(--bg)">' +
      '<img src="' + url + '" alt="' + esc(title || '') + '" style="max-width:100%;max-height:80vh;border-radius:12px;object-fit:contain">' +
    '</div>'
  );
  if ($('img-v-close')) $('img-v-close').onclick = function () { URL.revokeObjectURL(url); forceCloseOv(); };
  if ($('img-v-dl')) $('img-v-dl').onclick = function () { downloadBlobFile(blob, title || 'image'); };
}

function _syncBookMeta(rec, fingerprint) {
  if (!rec || !rec.id || typeof getData !== 'function') return;
  try {
    var d = getData();
    if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(d);
    if (!d.os || typeof d.os !== 'object') return;
    d.os.bookMeta = d.os.bookMeta || {};
    var prev = d.os.bookMeta[rec.id] || {};
    d.os.bookMeta[rec.id] = Object.assign({}, prev, {
      title: rec.title || prev.title || '',
      subject: rec.subject || prev.subject || '',
      totalPages: Number(rec.numPages || rec.pages || prev.totalPages || 0) || 0,
      teachingMode: rec.teachingMode || rec.studyLangMode || prev.teachingMode || 'ar',
      hasLocalPdf: !!(rec.pdfId || rec.fk || rec.bookDataKey),
      fingerprint: fingerprint || rec.fingerprint || prev.fingerprint || '',
      updatedAt: Date.now()
    });
    if (typeof persistData === 'function') persistData();
  } catch (e) {}
}

function rfOpen(id) {
  var r = rfsList().find(function (x) { return x.id === id; }); if (!r) return;
  if (r.bookDataKey && typeof openBookStudio === 'function') { _syncBookMeta(r); openBookStudio(r.id); return; }
  if (r.fk) {
    IDB.get(r.fk, 'files').then(function (b) {
      if (!b) return toast('الملف غير موجود');
      var lname = (r.fname || '').toLowerCase();
      var bType = String(b.type || '').toLowerCase();
      if (lname.endsWith('.pdf') || bType === 'application/pdf') {
        var fileObj = (typeof File !== 'undefined' && b instanceof File) ? b : new Blob([b], { type: 'application/pdf' });
        openStandalonePdfReader(fileObj);
      } else if (/^image\//.test(bType) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(lname)) {
        openImageViewer(b, r.fname || r.title);
      } else {
        downloadBlobFile(b, r.fname || r.title);
      }
    });
  } else if (r.url && /^https?:\/\//i.test(String(r.url).trim())) window.open(String(r.url).trim(), '_blank', 'noopener');
  else if (r.url) toast('الرابط يجب أن يبدأ بـ https:// أو http://');
  else toast('لا رابط ولا ملف مرفق');
}

function rfEdit(id) {
  var r = rfsList().find(function (x) { return x.id === id; });
  if (!r) return;
  openOv(
    '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>تعديل بيانات المرجع</b></div>' +
    '<div class="ov-body">' +
      fld('العنوان *', '<input class="in" id="rfe-t" value="' + esc(r.title || '') + '">') +
      fld('المؤلف', '<input class="in" id="rfe-a" value="' + esc(r.author || '') + '">') +
      fld('المادة', '<input class="in" id="rfe-s" list="rf-sl" value="' + esc(r.subject || '') + '"><datalist id="rf-sl">' + subjectOptions() + '</datalist>') +
      fld('النوع', '<select class="in" id="rfe-y">' + ['كتاب', 'مرجع', 'ملخص', 'رابط'].map(function (tp) {
        return '<option' + (r.type === tp ? ' selected' : '') + '>' + tp + '</option>';
      }).join('') + '</select>') +
      fld('رابط (اختياري)', '<input class="in" id="rfe-u" type="url" dir="ltr" style="text-align:left" placeholder="https://" value="' + esc(r.url || '') + '">') +
      fld('ملاحظات', '<textarea class="in" id="rfe-n" rows="4">' + esc(r.note || '') + '</textarea>') +
      '<button type="button" class="btn" id="rfe-save">حفظ التعديلات</button>' +
    '</div>'
  );
  if ($('rfe-save')) {
    $('rfe-save').onclick = function () { rfUpdate(id); };
  }
}

function rfUpdate(id) {
  var t = $('rfe-t') ? $('rfe-t').value.trim() : '';
  if (!t) return toast('العنوان مطلوب');
  var a = rfsList();
  a.forEach(function (r) {
    if (r.id === id) {
      r.title = t;
      r.author = $('rfe-a').value.trim();
      r.subject = $('rfe-s').value.trim();
      r.type = $('rfe-y').value;
      r.url = $('rfe-u').value.trim();
      r.note = $('rfe-n').value.trim();
    }
  });
  rfsSaveList(a);
  forceCloseOv();
  renderRefsList();
  toast('تم حفظ التعديلات ✓');
}

function rfForm(tab) {
  JR.formTab = tab || JR.formTab || 'book';
  var isBook = JR.formTab === 'book';
  openOv(
    '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="forceCloseOv()">رجوع</button>') + '<b>' + (isBook ? 'رفع كتاب PDF' : 'إضافة مرجع') + '</b></div>' +
    '<div class="ov-body">' +
      '<div class="seg">' +
        '<button type="button" class="' + (isBook ? 'on' : '') + '" onclick="rfForm(\'book\')">كتاب PDF كامل</button>' +
        '<button type="button" class="' + (!isBook ? 'on' : '') + '" onclick="rfForm(\'ref\')">مرجع / رابط / صورة</button>' +
      '</div>' +
      (isBook
        ? fld('ملف PDF *', '<input class="in" id="rf-bf" type="file" accept=".pdf,application/pdf" onchange="if(this.files[0] && !$(\'rf-t\').value.trim()) $(\'rf-t\').value=this.files[0].name.replace(/\\.pdf$/i,\'\')">') +
          fld('عنوان الكتاب', '<input class="in" id="rf-t" placeholder="يُملأ تلقائياً من اسم الملف">') +
          fld('المؤلف', '<input class="in" id="rf-a">') +
          fld('المادة', '<input class="in" id="rf-s" list="rf-sl"><datalist id="rf-sl">' + subjectOptions() + '</datalist>') +
          fld('ملاحظات', '<textarea class="in" id="rf-n"></textarea>') +
          '<button type="button" class="btn" onclick="rfSaveBook()">رفع وفهرسة الكتاب</button>'
        : fld('العنوان *', '<input class="in" id="rf-t">') +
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
  var inp = $('rf-bf'), f = inp && inp.files && inp.files[0];
  if (!f) return toast('اختر ملف PDF أولاً');
  if (typeof importFullBook !== 'function') return toast('محرك الكتب غير محمّل');
  var meta = {
    title: $('rf-t').value.trim() || f.name.replace(/\.pdf$/i, ''),
    author: $('rf-a').value.trim(),
    subject: $('rf-s').value.trim(),
    note: $('rf-n').value.trim(),
    fname: f.name
  };
  ldShow('استخراج وتدقيق وفهرسة الكتاب');
  try {
    var rec = await importFullBook(f, meta, function (pct, msg) { ldSet(pct, msg); });
    var fp = '';
    if (typeof OSKernel !== 'undefined' && OSKernel.computeBookFingerprint && f && typeof f.slice === 'function') {
      try {
        var hBuf = await f.slice(0, 65536).arrayBuffer();
        var tBuf = await f.slice(Math.max(0, f.size - 65536), f.size).arrayBuffer();
        fp = await OSKernel.computeBookFingerprint(f.size, hBuf, tBuf);
      } catch (fe) {}
    }
    if (fp && rec) {
      rec.fingerprint = fp;
      var curList = rfsList();
      curList.forEach(function (item) { if (item && item.id === rec.id) item.fingerprint = fp; });
      rfsSaveList(curList);
    }
    _syncBookMeta(rec, fp);
    ldHide();
    forceCloseOv();
    renderRefsList();
    toast('جاهز: ' + rec.sectionCount + ' درس (ص 1–' + rec.numPages + ') ✓');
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
  function fin() { var a = rfsList(); a.unshift(o); rfsSaveList(a); forceCloseOv(); renderRefsList(); toast('تمت الإضافة ✓'); }
  if (f) { o.fk = 'rf_' + uid(); o.fname = f.name; IDB.set(o.fk, f, 'files').then(fin).catch(function () { toast('تعذّر حفظ الملف'); fin(); }); }
  else fin();
}
