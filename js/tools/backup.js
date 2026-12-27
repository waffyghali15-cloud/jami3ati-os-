/* ============================================================================
   النسخ الاحتياطي والاستعادة الكاملة (JSON + PDFs ZIP) — v64
   - محرك ZIP STORE نقي مع CRC32 وUTF-8 (يعمل 100% أوفلاين بدون مكتبات خارجية)
   - يصدّر ويستعيد البيانات كاملة مع ملفات PDF المخزّنة في IndexedDB والإعدادات المحلية
   - يعرض معاينة بالأرقام قبل الاستعادة مع خيار الدمج الآمن أو الاستبدال الكامل
============================================================================ */
var BackupZip = (function () {
  var _crcTbl = null;
  function crcTable() {
    if (_crcTbl) return _crcTbl;
    _crcTbl = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      _crcTbl[i] = c >>> 0;
    }
    return _crcTbl;
  }
  function crc32(bytes) {
    var tbl = crcTable(), c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = tbl[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function encUtf8(str) {
    return new TextEncoder().encode(String(str));
  }
  function decUtf8(bytes) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  function dosDateTime(d) {
    d = d || new Date();
    var yr = Math.max(1980, d.getFullYear());
    var time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
    var date = (((yr - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    return { time: time, date: date };
  }

  /* entries: [{ name: 'path/file', data: Uint8Array }] */
  function createZip(entries) {
    var dt = dosDateTime(new Date());
    var locals = [], centrals = [];
    var offset = 0;
    for (var i = 0; i < entries.length; i++) {
      var nameBytes = encUtf8(entries[i].name);
      var data = entries[i].data instanceof Uint8Array ? entries[i].data : new Uint8Array(entries[i].data);
      var crc = crc32(data);
      var sz = data.length;

      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true); // STORE (no compression, instant & safe on mobile)
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, sz, true);
      lv.setUint32(22, sz, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      locals.push(lh, data);

      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, sz, true);
      cv.setUint32(24, sz, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centrals.push(ch);

      offset += lh.length + data.length;
    }

    var cdSize = centrals.reduce(function (s, x) { return s + x.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var total = offset + cdSize + 22;
    var out = new Uint8Array(total);
    var pos = 0;
    locals.forEach(function (part) { out.set(part, pos); pos += part.length; });
    centrals.forEach(function (part) { out.set(part, pos); pos += part.length; });
    out.set(eocd, pos);
    return out;
  }

  function parseZip(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocdPos = -1;
    var minPos = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocdPos = i; break; }
    }
    if (eocdPos < 0) throw new Error('ملف ZIP غير صالح');
    var count = view.getUint16(eocdPos + 10, true);
    var cdOffset = view.getUint32(eocdPos + 16, true);
    var pos = cdOffset;
    var files = [];

    for (var j = 0; j < count; j++) {
      if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) throw new Error('فهرس ملف ZIP تالف');
      var method = view.getUint16(pos + 10, true);
      var crc = view.getUint32(pos + 16, true);
      var compSize = view.getUint32(pos + 20, true);
      var nameLen = view.getUint16(pos + 28, true);
      var extraLen = view.getUint16(pos + 30, true);
      var cmtLen = view.getUint16(pos + 32, true);
      var lhOffset = view.getUint32(pos + 42, true);
      var name = decUtf8(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + cmtLen;

      if (lhOffset + 30 > bytes.length || view.getUint32(lhOffset, true) !== 0x04034b50) throw new Error('بيانات الملف داخل ZIP تالفة');
      var lhNameLen = view.getUint16(lhOffset + 26, true);
      var lhExtraLen = view.getUint16(lhOffset + 28, true);
      var dataStart = lhOffset + 30 + lhNameLen + lhExtraLen;
      if (method !== 0) throw new Error('يدعم الاستعادة ملفات ZIP المُصدّرة من جامعتي (غير مضغوطة)');
      var data = bytes.slice(dataStart, dataStart + compSize);
      if (crc32(data) !== crc) throw new Error('فشل التحقق من سلامة الملف: ' + name);
      files.push({ name: name, data: data });
    }
    return files;
  }

  return { crc32: crc32, createZip: createZip, parseZip: parseZip, encUtf8: encUtf8, decUtf8: decUtf8 };
})();

/* ---------- أدوات قراءة ملفات PDF من IndexedDB ---------- */
function _bkListPdfKeys() {
  return new Promise(function (resolve) {
    if (typeof IDB === 'undefined' || !IDB.db || !IDB.db.objectStoreNames.contains('pdfs')) {
      resolve([]); return;
    }
    try {
      var req = IDB.db.transaction('pdfs', 'readonly').objectStore('pdfs').getAllKeys();
      req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
      req.onerror = function () { resolve([]); };
    } catch (e) { resolve([]); }
  });
}

function buildBackupObject(pdfManifest) {
  var d = getData();
  return {
    format: 'jami3ati-backup-v2',
    version: (typeof APP_VERSION !== 'undefined') ? APP_VERSION : 'v64',
    exportedAt: new Date().toISOString(),
    user: STATE.user ? { name: STATE.user.name, email: STATE.user.email } : null,
    data: d,
    localState: {
      alarms: (typeof userLsGet === 'function') ? (userLsGet('JMT_AL', []) || []) : [],
      refs: (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [],
      timer: (typeof userLsGet === 'function') ? userLsGet('JMT_TM', null) : null,
      teacherLessons: (typeof window !== 'undefined' && typeof window.jmtReadTeacherVault === 'function') ? window.jmtReadTeacherVault() : {}
    },
    pdfs: Array.isArray(pdfManifest) ? pdfManifest : []
  };
}

function _bkDownloadBlob(blob, filename) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1200);
}

function _bkStamp() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function exportBackupJson() {
  try {
    var payload = buildBackupObject([]);
    var blob = new Blob([JSON.stringify(payload)], { type: 'application/json;charset=utf-8' });
    _bkDownloadBlob(blob, 'jami3ati-backup-' + _bkStamp() + '.json');
    toast('تم تحميل النسخة الاحتياطية (JSON) ✓');
  } catch (e) {
    toast('تعذّر التصدير: ' + (e.message || e));
  }
}

async function exportFullBackupZip() {
  if (typeof ldShow === 'function') ldShow('تجهيز النسخة الاحتياطية الكاملة');
  try {
    var keys = await _bkListPdfKeys();
    var pdfManifest = [], entries = [];
    var d = getData();
    var knownIds = {};
    (d.lectures || []).forEach(function (l) { if (l.pdfId) knownIds[l.pdfId] = l.fname || (l.title + '.pdf'); });
    var rfItems = (typeof userLsGet === 'function') ? (userLsGet('JMT_RF', []) || []) : [];
    rfItems.forEach(function (r) { if (r && r.pdfId) knownIds[r.pdfId] = r.fname || (r.title + '.pdf'); });
    var targetKeys = keys.filter(function (k) { return !!knownIds[k]; });
    if (!targetKeys.length && keys.length) targetKeys = keys.slice();

    for (var i = 0; i < targetKeys.length; i++) {
      var k = String(targetKeys[i]);
      if (typeof ldSet === 'function') ldSet(Math.round((i / Math.max(1, targetKeys.length)) * 75), 'تجميع ملفات PDF (' + (i + 1) + '/' + targetKeys.length + ')');
      var rec = await IDB.get(k, 'pdfs');
      if (!rec || !rec.blob) continue;
      var buf = await rec.blob.arrayBuffer();
      var entryName = 'pdfs/' + k.replace(/[^\w.\-]/g, '_') + '.pdf';
      pdfManifest.push({ id: k, entry: entryName, name: rec.name || knownIds[k] || (k + '.pdf'), size: buf.byteLength });
      entries.push({ name: entryName, data: new Uint8Array(buf) });
    }

    var bookDataMap = {};
    if (typeof IDB !== 'undefined') {
      for (var bi = 0; bi < rfItems.length; bi++) {
        var br = rfItems[bi];
        if (br && br.bookDataKey) {
          var bd = await IDB.get(br.bookDataKey, 'kv');
          if (bd) bookDataMap[br.bookDataKey] = bd;
        }
      }
    }

    if (typeof ldSet === 'function') ldSet(85, 'بناء الأرشيف…');
    var metaObj = buildBackupObject(pdfManifest);
    if (Object.keys(bookDataMap).length) metaObj.bookData = bookDataMap;
    entries.unshift({ name: 'jami3ati-backup.json', data: BackupZip.encUtf8(JSON.stringify(metaObj)) });
    var zipBytes = BackupZip.createZip(entries);
    var blob = new Blob([zipBytes], { type: 'application/zip' });
    _bkDownloadBlob(blob, 'jami3ati-full-' + _bkStamp() + '.zip');
    if (typeof ldHide === 'function') ldHide();
    toast('تم تحميل النسخة الكاملة (' + pdfManifest.length + ' ملف PDF) ✓', 3600);
  } catch (e) {
    if (typeof ldHide === 'function') ldHide();
    toast('تعذّر إنشاء النسخة الكاملة: ' + (e.message || e), 4500);
  }
}

/* ---------- الدمج الآمن / الاستبدال ---------- */
function mergeBackupData(current, incoming, mode) {
  var base = (typeof emptyUserData === 'function') ? emptyUserData() : {};
  if (mode === 'replace') {
    return Object.assign(base, incoming || {}, { updatedAt: Date.now() });
  }
  var out = Object.assign(base, current || {});
  var arrKeys = ['lectures', 'exams', 'weekly', 'results', 'myQuestions', 'cards', 'chats', 'hw', 'gpa', 'concepts', 'quizAttempts', 'studyLog', 'errorLog', 'comparisons'];
  arrKeys.forEach(function (k) {
    var cur = Array.isArray(out[k]) ? out[k].slice() : [];
    var inc = Array.isArray(incoming && incoming[k]) ? incoming[k] : [];
    var seen = {};
    cur.forEach(function (x) { if (x && x.id) seen[x.id] = 1; });
    inc.forEach(function (x) {
      if (!x) return;
      if (x.id && seen[x.id]) return;
      if (x.id) seen[x.id] = 1;
      cur.push(x);
    });
    out[k] = cur;
  });
  out.subjectMeta = Object.assign({}, (incoming && incoming.subjectMeta) || {}, out.subjectMeta || {});
  out.activity = Object.assign({}, (incoming && incoming.activity) || {}, out.activity || {});
  out.dayXp = Object.assign({}, (incoming && incoming.dayXp) || {}, out.dayXp || {});
  out.badges = Object.assign({}, (incoming && incoming.badges) || {}, out.badges || {});
  out.xp = Math.max(+out.xp || 0, +(incoming && incoming.xp) || 0);
  out.goal = out.goal || (incoming && incoming.goal) || 100;
  var curAtt = Object.assign({}, out.attendance || {});
  var incAtt = (incoming && incoming.attendance) || {};
  Object.keys(incAtt).forEach(function (subj) {
    if (!curAtt[subj]) { curAtt[subj] = incAtt[subj]; return; }
    var cRecs = Array.isArray(curAtt[subj].records) ? curAtt[subj].records.slice() : [];
    var seenR = {};
    cRecs.forEach(function (r) { if (r && r.id) seenR[r.id] = 1; });
    (incAtt[subj].records || []).forEach(function (r) { if (r && r.id && !seenR[r.id]) cRecs.push(r); });
    curAtt[subj] = Object.assign({}, curAtt[subj], { records: cRecs });
  });
  out.attendance = curAtt;
  if (typeof TeacherBrain !== 'undefined' && TeacherBrain.mergeMemory) {
    out.teacherMemory = TeacherBrain.mergeMemory(out.teacherMemory, incoming && incoming.teacherMemory);
  } else if (incoming && incoming.teacherMemory && !out.teacherMemory) {
    out.teacherMemory = incoming.teacherMemory;
  }
  out.updatedAt = Date.now();
  return out;
}

var _pendingBackup = null;

function openRestorePicker() {
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.zip,.json,application/zip,application/json';
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    if (f) handleRestoreFile(f);
  };
  inp.click();
}

async function handleRestoreFile(file) {
  if (typeof ldShow === 'function') ldShow('قراءة النسخة الاحتياطية');
  try {
    var name = String(file.name || '').toLowerCase();
    var meta = null, pdfFiles = {};
    if (name.endsWith('.zip')) {
      var buf = await file.arrayBuffer();
      var entries = BackupZip.parseZip(buf);
      var jsonEntry = entries.find(function (e) { return e.name === 'jami3ati-backup.json'; });
      if (!jsonEntry) throw new Error('لم يُعثر على ملف البيانات داخل الأرشيف');
      meta = JSON.parse(BackupZip.decUtf8(jsonEntry.data));
      entries.forEach(function (e) {
        if (e.name.indexOf('pdfs/') === 0) pdfFiles[e.name] = e.data;
      });
    } else {
      var txt = await file.text();
      meta = JSON.parse(txt);
    }
    if (!meta || !meta.data || (meta.format !== 'jami3ati-backup-v2' && !Array.isArray(meta.data.lectures))) {
      throw new Error('صيغة ملف النسخة الاحتياطية غير معروفة');
    }
    _pendingBackup = { meta: meta, pdfFiles: pdfFiles };
    if (typeof ldHide === 'function') ldHide();
    var inc = meta.data;
    var pdfCount = (meta.pdfs || []).length || Object.keys(pdfFiles).length;
    openOv(
      '<div class="ov-head">' + (typeof uiBackBtnHtml === 'function' ? uiBackBtnHtml('_pendingBackup=null;forceCloseOv()', 'رجوع') : '<button type="button" class="jmt-back-btn" onclick="_pendingBackup=null;forceCloseOv()">رجوع</button>') + '<b>معاينة الاستعادة</b></div>' +
      '<div class="ov-body">' +
        '<div class="box" style="margin-bottom:12px"><small>نسخة صادرة بتاريخ: <b>' + esc(fmtDate(meta.exportedAt || Date.now())) + '</b> · الإصدار ' + esc(meta.version || '') + '</small></div>' +
        '<div class="ch-kpis">' +
          '<div><b>' + ((inc.lectures || []).length) + '</b>محاضرة</div>' +
          '<div><b>' + pdfCount + '</b>ملف PDF</div>' +
          '<div><b>' + ((inc.cards || []).length) + '</b>بطاقة FSRS</div>' +
          '<div><b>' + ((inc.errorLog || []).length) + '</b>خطأ محفوظ</div>' +
          '<div><b>' + ((inc.myQuestions || []).length) + '</b>سؤال</div>' +
          '<div><b>' + ((inc.studyLog || []).length) + '</b>جلسة مذاكرة</div>' +
        '</div>' +
        '<button type="button" class="btn" style="margin-bottom:8px" onclick="applyPendingBackup(\'merge\')">دمج آمن مع بياناتي الحالية</button>' +
        '<button type="button" class="btn d" onclick="applyPendingBackup(\'replace\')">استبدال كامل بالنسخة</button>' +
      '</div>'
    );
  } catch (e) {
    if (typeof ldHide === 'function') ldHide();
    toast('تعذّرت القراءة: ' + (e.message || e), 4500);
  }
}

async function applyPendingBackup(mode) {
  if (!_pendingBackup) return;
  var p = _pendingBackup;
  _pendingBackup = null;
  if (typeof ldShow === 'function') ldShow(mode === 'replace' ? 'استبدال البيانات' : 'دمج النسخة الاحتياطية');
  try {
    STATE.data = mergeBackupData(getData(), p.meta.data, mode);
    var ls = p.meta.localState || {};
    if (typeof userLsGet === 'function' && typeof userLsSet === 'function') {
      if (Array.isArray(ls.alarms) && (mode === 'replace' || !(userLsGet('JMT_AL', []) || []).length)) userLsSet('JMT_AL', ls.alarms);
      if (Array.isArray(ls.refs)) {
        if (mode === 'replace') {
          userLsSet('JMT_RF', ls.refs);
        } else {
          var curRf = userLsGet('JMT_RF', []) || [];
          var seenRf = {};
          curRf.forEach(function (x) { if (x && x.id) seenRf[x.id] = 1; });
          ls.refs.forEach(function (x) { if (x && x.id && !seenRf[x.id]) { seenRf[x.id] = 1; curRf.push(x); } });
          userLsSet('JMT_RF', curRf);
        }
      }
      if (ls.timer && (mode === 'replace' || !userLsGet('JMT_TM', null))) userLsSet('JMT_TM', ls.timer);
      if (ls.teacherLessons && typeof ls.teacherLessons === 'object' && typeof window !== 'undefined' && typeof window.jmtMergeTeacherVault === 'function') window.jmtMergeTeacherVault(ls.teacherLessons, mode);
    }
    var bMap = p.meta.bookData || {};
    var bKeys = Object.keys(bMap);
    if (bKeys.length && typeof IDB !== 'undefined') {
      for (var bk = 0; bk < bKeys.length; bk++) {
        await IDB.set(bKeys[bk], bMap[bKeys[bk]], 'kv');
      }
    }
    var restoredPdfs = 0;
    var manifest = Array.isArray(p.meta.pdfs) ? p.meta.pdfs : [];
    for (var i = 0; i < manifest.length; i++) {
      var m = manifest[i];
      var raw = p.pdfFiles[m.entry];
      if (!raw || !m.id || typeof IDB === 'undefined') continue;
      if (typeof ldSet === 'function') ldSet(Math.round((i / Math.max(1, manifest.length)) * 85), 'استعادة ملفات PDF (' + (i + 1) + '/' + manifest.length + ')');
      await IDB.set(m.id, { blob: new Blob([raw], { type: 'application/pdf' }), name: m.name || (m.id + '.pdf'), size: raw.length }, 'pdfs');
      restoredPdfs++;
    }
    if (typeof OSKernel !== 'undefined' && OSKernel.applyDomainEvent) {
      OSKernel.applyDomainEvent(STATE.data, 'backup:restored', { mode: mode, exportedAt: p.meta.exportedAt || '', restoredPdfs: restoredPdfs });
    }
    await persistData();
    if (typeof ldHide === 'function') ldHide();
    forceCloseOv();
    toast('تمت الاستعادة بنجاح ✓' + (restoredPdfs ? (' (' + restoredPdfs + ' ملف PDF)') : ''), 3800);
    render();
  } catch (e) {
    if (typeof ldHide === 'function') ldHide();
    toast('فشلت الاستعادة: ' + (e.message || e), 4500);
  }
}

if (typeof window !== 'undefined') {
  window.BackupZip = BackupZip;
  window.buildBackupObject = buildBackupObject;
  window.mergeBackupData = mergeBackupData;
  window.exportBackupJson = exportBackupJson;
  window.exportFullBackupZip = exportFullBackupZip;
  window.openRestorePicker = openRestorePicker;
}
