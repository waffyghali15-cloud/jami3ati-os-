/* ============================================================================
   مكتبة الكتب والمراجع (إصلاح فلترة المواد + فتح ملفات PDF داخل قارئ التطبيق)
============================================================================ */
var JR = { mode: 'my', q: '', sub: '', ol: [], olq: '' };

function rfsList() { return userLsGet('JMT_RF', []); }
function rfsSaveList(list) { userLsSet('JMT_RF', list); }

function cRefs() {
  var box = $('jt-b') || $('view');
  var a = rfsList(), q = norm(JR.q), subs = [];
  a.forEach(function (r) { if (r.subject && subs.indexOf(r.subject) < 0) subs.push(r.subject); });
  var L2 = a.filter(function (r) {
    return (!JR.sub || r.subject === JR.sub) && (!q || norm(r.title + ' ' + r.author + ' ' + r.subject + ' ' + r.note).indexOf(q) > -1);
  }).sort(function (x, y) { return y.fav - x.fav || y.ts - x.ts; });

  box.innerHTML =
    '<div class="seg"><button type="button" class="' + (JR.mode === 'my' ? 'on' : '') + '" onclick="JR.mode=\'my\';cRefs()">مكتبتي (' + a.length + ')</button>' +
    '<button type="button" class="' + (JR.mode === 'ol' ? 'on' : '') + '" onclick="JR.mode=\'ol\';cRefs()">🌐 كتب مجانية</button></div>' +
    (JR.mode === 'ol' ?
      '<div class="row" style="margin-bottom:10px"><input class="in" id="ol-q" placeholder="اسم كتاب أو موضوع" value="' + esc(JR.olq) + '" onkeydown="if(event.key===\'Enter\')olGo()"><button type="button" class="btn sm" style="flex:none" onclick="olGo()">بحث</button></div><div id="ol-r">' + olHtml() + '</div>'
    :
      '<button type="button" class="btn" onclick="rfForm()">＋ إضافة كتاب / مرجع</button>' +
      '<input class="in" style="margin:10px 0" placeholder="🔍 بحث في مراجعي…" value="' + esc(JR.q) + '" oninput="JR.q=this.value;cRefs()">' +
      (subs.length ? '<div class="modes"><button type="button" class="pill ' + (JR.sub ? '' : 'on') + '" onclick="JR.sub=\'\';cRefs()">الكل</button>' +
        subs.map(function (s) { return '<button type="button" class="pill ' + (JR.sub === s ? 'on' : '') + '" onclick="JR.sub=decodeURIComponent(\'' + ea(s) + '\');cRefs()">' + esc(s) + '</button>'; }).join('') + '</div>' : '') +
      (L2.map(function (r) {
        return '<div class="it"><span class="grow"><b>' + esc(r.title) + '</b><small>' + esc([r.author, r.subject, r.type].filter(Boolean).join(' · ')) + '</small>' +
          (r.note ? '<small>' + esc(r.note.slice(0, 85)) + '</small>' : '') + '</span>' +
          '<button type="button" class="chip" onclick="rfOpen(\'' + r.id + '\')">فتح</button>' +
          '<button type="button" class="x-btn" onclick="rfFav(\'' + r.id + '\')">' + (r.fav ? '★' : '☆') + '</button>' +
          '<button type="button" class="del" onclick="rfDel(\'' + r.id + '\')">🗑</button></div>';
      }).join('') || '<div class="empty">أضف كتبك ومراجعك: روابط، PDF، أو صور.</div>'));
}

function olHtml() {
  return JR.ol.map(function (b, i) {
    return '<div class="card"><b>' + esc(b.title) + '</b><small style="display:block">' + esc((b.author_name || []).slice(0, 2).join('، ')) + (b.first_publish_year ? ' · ' + b.first_publish_year : '') + '</small>' +
      '<div class="row" style="margin-top:8px"><a class="btn g sm" target="_blank" rel="noopener" href="https://openlibrary.org' + esc(b.key) + '">فتح</a>' +
      '<button type="button" class="btn sm" onclick="olSave(' + i + ')">💾 حفظ</button></div></div>';
  }).join('');
}

function olGo() {
  var q = $('ol-q').value.trim(); if (!q) return;
  JR.olq = q; $('ol-r').innerHTML = '<p class="m">⏳ جاري البحث…</p>';
  fetch('https://openlibrary.org/search.json?limit=8&fields=title,author_name,first_publish_year,key&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); })
    .then(function (j) { JR.ol = j.docs || []; $('ol-r').innerHTML = olHtml() || '<p class="m">لا نتائج</p>'; })
    .catch(function () { $('ol-r').innerHTML = '<p class="m">❌ تحتاج إنترنت</p>'; });
}

function olSave(i) {
  var b = JR.ol[i], a = rfsList();
  a.unshift({ id: uid(), title: b.title, author: (b.author_name || [])[0] || '', subject: '', type: 'كتاب', url: 'https://openlibrary.org' + b.key, note: '', fav: 0, ts: Date.now() });
  rfsSaveList(a); toast('حُفظ في مكتبتك ✓');
}

function rfFav(id) { var a = rfsList(); a.forEach(function (r) { if (r.id === id) r.fav = r.fav ? 0 : 1; }); rfsSaveList(a); cRefs(); }

function rfDel(id) {
  openConfirmModal({
    title: 'حذف المرجع',
    message: 'هل تريد حذف هذا المرجع من مكتبتك؟',
    confirmText: 'حذف',
    cancelText: 'إلغاء',
    danger: true,
    onConfirm: function () {
      var a = rfsList();
      a.forEach(function (r) { if (r.id === id && r.fk) IDB.del(r.fk, 'files'); });
      rfsSaveList(a.filter(function (r) { return r.id !== id; }));
      cRefs();
    }
  });
}

function rfOpen(id) {
  var r = rfsList().find(function (x) { return x.id === id; }); if (!r) return;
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

function rfForm() {
  openOv(
    '<div class="ov-head"><button type="button" class="x-btn danger" onclick="forceCloseOv()">✕ خروج</button><b>مرجع جديد</b></div>' +
    '<div class="ov-body">' +
      fld('العنوان *', '<input class="in" id="rf-t">') +
      fld('المؤلف', '<input class="in" id="rf-a">') +
      fld('المادة', '<input class="in" id="rf-s" list="rf-sl"><datalist id="rf-sl">' + subjectOptions() + '</datalist>') +
      fld('النوع', '<select class="in" id="rf-y"><option>كتاب</option><option>مرجع</option><option>ملخص</option><option>رابط</option></select>') +
      fld('رابط (اختياري)', '<input class="in" id="rf-u" type="url" placeholder="https://">') +
      fld('ملف PDF أو صورة (اختياري)', '<input class="in" id="rf-f" type="file" accept=".pdf,image/*">') +
      fld('ملاحظات', '<textarea class="in" id="rf-n"></textarea>') +
      '<button type="button" class="btn" onclick="rfSave()">حفظ المرجع</button>' +
    '</div>'
  );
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
