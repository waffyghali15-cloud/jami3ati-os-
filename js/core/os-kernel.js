/* ============================================================================
   جامعتي OS — النواة السيادية المعزولة (V10 Batch 1 — Production-Locked)
   - UMD compatible: <script src="./js/core/os-kernel.js"> & Node require()
   - Zero direct `window` references inside pure logic functions
   - Zero destructive mutations to legacy localStorage / IndexedDB data
   ============================================================================ */
(function (root, factory) {
  var api = factory();
  root.JMT = root.JMT || {};
  root.JMT.OSKernel = api;
  root.OSKernel = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var APP_PROTOCOL_VERSION = 1;
  var META_DB_NAME = 'jami3ati_os_meta';
  var META_DB_VERSION = 1;
  var META_STORE = 'meta';
  var SYNC_CHANNEL_NAME = 'jmt_os_sync';
  var LOCK_NAME = 'jmt_idb_write';
  var COMPACT_MAX_EVENTS = 200;
  var COMPACT_MAX_AGE_MS = 14 * 86400000;
  var TOMBSTONE_TTL_MS = 90 * 86400000;
  var MAX_DIAGNOSTICS = 50;
  var CB_MAX_ERRORS = 3;
  var CB_WINDOW_MS = 10000;
  var WORKER_TIMEOUT_MS = 8000;
  var SESSION_FLUSH_MS = 2000;

  var _tabId = 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
  var _currentUserId = '';
  var _cachedDeviceId = '';
  var _metaDb = null;
  var _syncChannel = null;
  var _dirtyListeners = [];
  var _lockChain = Promise.resolve();
  var _diagnostics = [];
  var _breakers = {};
  var _workerFallbackFns = null;

  /* ---------------- مساعدات عامة نقية ---------------- */
  function _now(nowMs) {
    return (typeof nowMs === 'number' && Number.isFinite(nowMs)) ? nowMs : Date.now();
  }

  function _clone(val) {
    if (val === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(val)); } catch (e) { return val; }
  }

  function _genUuid() {
    var c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') {
      try { return c.randomUUID(); } catch (e) {}
    }
    var bytes = new Uint8Array(16);
    if (c && typeof c.getRandomValues === 'function') {
      c.getRandomValues(bytes);
    } else {
      for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = '';
    for (var j = 0; j < 16; j++) hex += ('0' + bytes[j].toString(16)).slice(-2);
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function _recordDiagnostic(mod, err, extra) {
    _diagnostics.push({
      ts: Date.now(),
      module: String(mod || 'kernel'),
      message: String((err && err.message) || err || '').slice(0, 180),
      extra: extra ? String(extra).slice(0, 100) : ''
    });
    if (_diagnostics.length > MAX_DIAGNOSTICS) {
      _diagnostics.splice(0, _diagnostics.length - MAX_DIAGNOSTICS);
    }
  }

  function getDiagnostics() {
    return _diagnostics.slice();
  }

  /* ---------------- ترحيل المخطط والعزل بين الحسابات ---------------- */
  function createEmptyOsState() {
    return {
      events: [],
      snapshot: {},
      deviceWatermarks: {},
      tombstones: {},
      restoreEpoch: 1,
      bookMeta: {},
      diagnostics: [],
      lastSeenEpochMs: 0
    };
  }

  function migrateDataSchema(data) {
    if (!data || typeof data !== 'object') data = {};
    data.schemaVersion = 1;
    if (!data.os || typeof data.os !== 'object') {
      data.os = createEmptyOsState();
    } else {
      var os = data.os;
      if (!Array.isArray(os.events)) os.events = [];
      if (!os.snapshot || typeof os.snapshot !== 'object') os.snapshot = {};
      if (!os.deviceWatermarks || typeof os.deviceWatermarks !== 'object') os.deviceWatermarks = {};
      if (!os.tombstones || typeof os.tombstones !== 'object') os.tombstones = {};
      if (!Number.isInteger(os.restoreEpoch) || os.restoreEpoch < 1) os.restoreEpoch = 1;
      if (!os.bookMeta || typeof os.bookMeta !== 'object') os.bookMeta = {};
      if (!Array.isArray(os.diagnostics)) os.diagnostics = [];
      if (typeof os.lastSeenEpochMs !== 'number' || !Number.isFinite(os.lastSeenEpochMs)) os.lastSeenEpochMs = 0;
    }
    return data;
  }

  function setCurrentUser(userId) {
    _currentUserId = String(userId || '');
    return _currentUserId;
  }

  function getCurrentUser() {
    return _currentUserId;
  }

  function getTabId() {
    return _tabId;
  }

  /* ---------------- IndexedDB الذرّي (Compute-Before-Transact) ---------------- */
  function attachVersionChangeGuard(db) {
    if (db && typeof db === 'object') {
      db.onversionchange = function () {
        try { db.close(); } catch (e) {}
        if (_metaDb === db) _metaDb = null;
      };
    }
    return db;
  }

  function idbTx(db, storeNames, mode, syncExecutor) {
    return new Promise(function (resolve, reject) {
      if (!db || typeof db.transaction !== 'function') {
        reject(new Error('IDB_UNAVAILABLE'));
        return;
      }
      var names = Array.isArray(storeNames) ? storeNames : [storeNames];
      var tx;
      try {
        tx = db.transaction(names, mode || 'readonly');
      } catch (e) {
        reject(e);
        return;
      }
      var stores = {};
      for (var i = 0; i < names.length; i++) {
        stores[names[i]] = tx.objectStore(names[i]);
      }
      var syncResult;
      var settled = false;
      function doneOk(v) { if (!settled) { settled = true; resolve(v); } }
      function doneErr(e) { if (!settled) { settled = true; reject(e || new Error('IDB_TX_FAILED')); } }
      tx.oncomplete = function () { doneOk(syncResult); };
      tx.onerror = function () { doneErr(tx.error); };
      tx.onabort = function () { doneErr(tx.error || new Error('IDB_TX_ABORTED')); };
      try {
        syncResult = syncExecutor(tx, stores, names.length === 1 ? stores[names[0]] : null);
        if (syncResult && typeof syncResult.then === 'function') {
          try { tx.abort(); } catch (ae) {}
          doneErr(new Error('NON_SYNC_EXECUTOR_IN_IDB_TX'));
        }
      } catch (err) {
        try { tx.abort(); } catch (ae) {}
        doneErr(err);
      }
    });
  }

  function openMetaDb() {
    if (_metaDb) return Promise.resolve(_metaDb);
    return new Promise(function (resolve) {
      if (typeof globalThis.indexedDB === 'undefined' || !globalThis.indexedDB) {
        resolve(null);
        return;
      }
      try {
        var req = globalThis.indexedDB.open(META_DB_NAME, META_DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(META_STORE)) {
            db.createObjectStore(META_STORE);
          }
        };
        req.onsuccess = function (e) {
          _metaDb = attachVersionChangeGuard(e.target.result);
          resolve(_metaDb);
        };
        req.onerror = function () { resolve(null); };
        req.onblocked = function () { resolve(null); };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function withIdbWriteLock(fn) {
    var nav = globalThis.navigator;
    if (nav && nav.locks && typeof nav.locks.request === 'function') {
      try {
        return nav.locks.request(LOCK_NAME, function () {
          return Promise.resolve().then(fn);
        });
      } catch (e) {}
    }
    var run = _lockChain.then(fn, fn);
    _lockChain = run.then(function () {}, function () {});
    return run;
  }

  async function getDeviceId() {
    if (_cachedDeviceId) return _cachedDeviceId;
    var db = await openMetaDb();
    if (db) {
      try {
        var existing = await new Promise(function (resolve, reject) {
          idbTx(db, META_STORE, 'readonly', function (tx, stores, store) {
            var r = store.get('device_id');
            r.onsuccess = function () { resolve(r.result || ''); };
            r.onerror = function () { reject(r.error); };
          }).catch(reject);
        });
        if (existing) { _cachedDeviceId = String(existing); return _cachedDeviceId; }
      } catch (e) {}
    }
    var created = _genUuid();
    _cachedDeviceId = created;
    if (db) {
      try {
        await withIdbWriteLock(function () {
          return idbTx(db, META_STORE, 'readwrite', function (tx, stores, store) {
            store.put(created, 'device_id');
          });
        });
      } catch (e) {}
    }
    return created;
  }

  /* ---------------- تزامن بين التبويبات (Invalidation-Only BroadcastChannel) ---------------- */
  function _ensureSyncChannel() {
    if (_syncChannel) return _syncChannel;
    if (typeof globalThis.BroadcastChannel !== 'function') return null;
    try {
      var ch = new globalThis.BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = function (ev) {
        var msg = ev && ev.data;
        if (!msg || msg.type !== 'IDB_DIRTY') return;
        if (msg.originTabId === _tabId) return;
        if (!msg.userId || msg.userId !== _currentUserId) return;
        /* لا إعادة بث أبداً (Invalidation-Only) */
        for (var i = 0; i < _dirtyListeners.length; i++) {
          try { _dirtyListeners[i](msg); } catch (e) { _recordDiagnostic('BroadcastChannel', e); }
        }
      };
      _syncChannel = ch;
    } catch (e) {
      _syncChannel = null;
    }
    return _syncChannel;
  }

  function broadcastDirty(rev, userId) {
    var uid = String(userId || _currentUserId || '');
    if (!uid) return false;
    var ch = _ensureSyncChannel();
    if (!ch) return false;
    try {
      ch.postMessage({
        type: 'IDB_DIRTY',
        rev: Number(rev) || Date.now(),
        userId: uid,
        originTabId: _tabId
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  function onRemoteDirty(fn) {
    if (typeof fn !== 'function') return function () {};
    _ensureSyncChannel();
    _dirtyListeners.push(fn);
    return function () {
      var i = _dirtyListeners.indexOf(fn);
      if (i >= 0) _dirtyListeners.splice(i, 1);
    };
  }

  /* ---------------- سجل الأحداث + الضغط + العلامات المائية + الدمج الحتمي ---------------- */
  function appendEvent(data, type, payload, deviceId, nowMs) {
    migrateDataSchema(data);
    var os = data.os;
    var dev = String(deviceId || _cachedDeviceId || 'dev_default');
    var ts = _now(nowMs);
    var maxSeq = Number(os.deviceWatermarks[dev]) || 0;
    for (var i = 0; i < os.events.length; i++) {
      var e = os.events[i];
      if (e && e.deviceId === dev && Number(e.seq) > maxSeq) maxSeq = Number(e.seq);
    }
    var seq = maxSeq + 1;
    var ev = {
      id: dev + ':' + seq + ':' + ts.toString(36),
      deviceId: dev,
      seq: seq,
      ts: ts,
      type: String(type || 'generic'),
      payload: payload === undefined ? null : _clone(payload)
    };
    os.events.push(ev);
    if (ts > os.lastSeenEpochMs) os.lastSeenEpochMs = ts;
    return ev;
  }

  function compactEvents(data, nowMs) {
    migrateDataSchema(data);
    var os = data.os;
    var ts = _now(nowMs);
    var cutoff = ts - COMPACT_MAX_AGE_MS;
    var events = os.events.slice().sort(function (a, b) {
      if ((a.ts || 0) !== (b.ts || 0)) return (a.ts || 0) - (b.ts || 0);
      if (a.deviceId !== b.deviceId) return String(a.deviceId).localeCompare(String(b.deviceId));
      return (a.seq || 0) - (b.seq || 0);
    });

    var needCountTrim = events.length > COMPACT_MAX_EVENTS;
    var keepFromIdx = needCountTrim ? Math.max(0, events.length - COMPACT_MAX_EVENTS) : 0;
    var toFold = [];
    var kept = [];
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!ev || !ev.deviceId) continue;
      var wm = Number(os.deviceWatermarks[ev.deviceId]) || 0;
      if (Number(ev.seq) <= wm) continue; /* طُوي مسبقاً */
      if (i < keepFromIdx || (Number(ev.ts) || 0) < cutoff) {
        toFold.push(ev);
      } else {
        kept.push(ev);
      }
    }

    if (toFold.length) {
      var snap = os.snapshot;
      snap.foldedCount = (Number(snap.foldedCount) || 0) + toFold.length;
      snap.byType = snap.byType && typeof snap.byType === 'object' ? snap.byType : {};
      for (var j = 0; j < toFold.length; j++) {
        var fe = toFold[j];
        var devWm = Number(os.deviceWatermarks[fe.deviceId]) || 0;
        if (Number(fe.seq) > devWm) os.deviceWatermarks[fe.deviceId] = Number(fe.seq);
        snap.byType[fe.type] = (Number(snap.byType[fe.type]) || 0) + 1;
        snap.lastCompactedAt = ts;
        snap.lastEventId = fe.id;
      }
    }
    os.events = kept;

    /* تنظيف شواهد الحذف الأقدم من 90 يوماً */
    var tombCut = ts - TOMBSTONE_TTL_MS;
    var tombKeys = Object.keys(os.tombstones);
    var cleanedTombs = 0;
    for (var k = 0; k < tombKeys.length; k++) {
      var tk = tombKeys[k];
      var tv = os.tombstones[tk];
      var delAt = (tv && typeof tv === 'object') ? (Number(tv.deletedAt || tv.updatedAt) || 0) : (Number(tv) || 0);
      if (delAt > 0 && delAt < tombCut) {
        delete os.tombstones[tk];
        cleanedTombs++;
      }
    }
    return { folded: toFold.length, kept: kept.length, cleanedTombstones: cleanedTombs };
  }

  function _tombTs(v) {
    if (!v) return 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    return Number(v.deletedAt || v.updatedAt || 0) || 0;
  }

  function _entityIsTombstoned(tombs, kind, id, entityUpdatedAt) {
    if (!id) return false;
    var t = Math.max(_tombTs(tombs[kind + ':' + id]), _tombTs(tombs[id]));
    return t > 0 && t >= (Number(entityUpdatedAt) || 0);
  }

  function _mergeEntityArray(localArr, cloudArr, kind, tombs) {
    var map = {};
    var anonymous = [];
    function ingest(arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var item = arr[i];
        if (!item || typeof item !== 'object') continue;
        var id = item.id;
        var ts = Number(item.updatedAt || item.updated || item.ts || 0) || 0;
        if (!id) { anonymous.push(_clone(item)); continue; }
        if (_entityIsTombstoned(tombs, kind, id, ts)) continue;
        var prev = map[id];
        if (!prev) {
          map[id] = _clone(item);
        } else {
          var prevTs = Number(prev.updatedAt || prev.updated || prev.ts || 0) || 0;
          if (ts >= prevTs) map[id] = _clone(item);
        }
      }
    }
    ingest(localArr);
    ingest(cloudArr);
    var out = Object.keys(map).map(function (k) { return map[k]; });
    return out.concat(anonymous);
  }

  function mergePayloads(localRaw, cloudRaw) {
    var local = migrateDataSchema(_clone(localRaw || {}));
    var cloud = migrateDataSchema(_clone(cloudRaw || {}));
    var lOs = local.os;
    var cOs = cloud.os;

    if (lOs.restoreEpoch !== cOs.restoreEpoch) {
      return {
        status: 'RESTORE_CONFLICT',
        local: local,
        cloud: cloud,
        localEpoch: lOs.restoreEpoch,
        cloudEpoch: cOs.restoreEpoch
      };
    }

    var mergedWm = Object.assign({}, lOs.deviceWatermarks);
    Object.keys(cOs.deviceWatermarks).forEach(function (dev) {
      var lv = Number(mergedWm[dev]) || 0;
      var cv = Number(cOs.deviceWatermarks[dev]) || 0;
      mergedWm[dev] = Math.max(lv, cv);
    });

    var mergedTombs = Object.assign({}, lOs.tombstones);
    Object.keys(cOs.tombstones).forEach(function (tk) {
      var lt = _tombTs(mergedTombs[tk]);
      var ct = _tombTs(cOs.tombstones[tk]);
      if (!mergedTombs[tk] || ct >= lt) mergedTombs[tk] = _clone(cOs.tombstones[tk]);
    });

    /* دمج الأحداث مع الحظر الصارم لكل حدث seq <= watermark */
    var seenEv = {};
    var mergedEvents = [];
    function ingestEvents(list) {
      for (var i = 0; i < list.length; i++) {
        var ev = list[i];
        if (!ev || !ev.deviceId) continue;
        var seq = Number(ev.seq) || 0;
        var wm = Number(mergedWm[ev.deviceId]) || 0;
        if (seq <= wm) continue;
        var key = ev.deviceId + ':' + seq;
        if (seenEv[key] || (ev.id && seenEv[ev.id])) continue;
        seenEv[key] = 1;
        if (ev.id) seenEv[ev.id] = 1;
        mergedEvents.push(_clone(ev));
      }
    }
    ingestEvents(lOs.events);
    ingestEvents(cOs.events);
    mergedEvents.sort(function (a, b) {
      if ((a.ts || 0) !== (b.ts || 0)) return (a.ts || 0) - (b.ts || 0);
      if (a.deviceId !== b.deviceId) return String(a.deviceId).localeCompare(String(b.deviceId));
      return (a.seq || 0) - (b.seq || 0);
    });

    var mergedBookMeta = Object.assign({}, lOs.bookMeta);
    Object.keys(cOs.bookMeta).forEach(function (bid) {
      if (_entityIsTombstoned(mergedTombs, 'book', bid, (cOs.bookMeta[bid] && cOs.bookMeta[bid].updatedAt) || 0)) return;
      var lb = mergedBookMeta[bid];
      var cb = cOs.bookMeta[bid];
      if (!lb || ((cb && cb.updatedAt) || 0) >= ((lb && lb.updatedAt) || 0)) {
        mergedBookMeta[bid] = _clone(cb);
      }
    });
    Object.keys(mergedBookMeta).forEach(function (bid) {
      if (_entityIsTombstoned(mergedTombs, 'book', bid, (mergedBookMeta[bid] && mergedBookMeta[bid].updatedAt) || 0)) {
        delete mergedBookMeta[bid];
      }
    });

    var merged = Object.assign({}, cloud, local);
    var mapSpecs = [
      ['lectures', 'lecture'], ['exams', 'exam'], ['weekly', 'weekly'],
      ['results', 'result'], ['myQuestions', 'question'], ['cards', 'card'],
      ['chats', 'chat'], ['hw', 'hw'], ['gpa', 'gpa'],
      ['concepts', 'concept'], ['quizAttempts', 'quizAttempt'],
      ['studyLog', 'studyLog'], ['errorLog', 'errorLog'], ['comparisons', 'comparison']
    ];
    for (var s = 0; s < mapSpecs.length; s++) {
      var k = mapSpecs[s][0];
      var kind = mapSpecs[s][1];
      if (Array.isArray(local[k]) || Array.isArray(cloud[k])) {
        merged[k] = _mergeEntityArray(local[k], cloud[k], kind, mergedTombs);
      }
    }

    var mergedSubjMeta = Object.assign({}, cloud.subjectMeta || {}, local.subjectMeta || {});
    Object.keys(mergedSubjMeta).forEach(function (sn) {
      if (_entityIsTombstoned(mergedTombs, 'subject', sn, (mergedSubjMeta[sn] && mergedSubjMeta[sn].updatedAt) || 0)) {
        delete mergedSubjMeta[sn];
      }
    });
    merged.subjectMeta = mergedSubjMeta;
    merged.activity = Object.assign({}, cloud.activity || {}, local.activity || {});
    merged.dayXp = Object.assign({}, cloud.dayXp || {}, local.dayXp || {});
    merged.badges = Object.assign({}, cloud.badges || {}, local.badges || {});
    merged.xp = Math.max(Number(local.xp) || 0, Number(cloud.xp) || 0);
    merged.updatedAt = Math.max(Number(local.updatedAt) || 0, Number(cloud.updatedAt) || 0);

    var mergedSnap = Object.assign({}, cOs.snapshot || {}, lOs.snapshot || {});
    mergedSnap.foldedCount = Math.max(Number(cOs.snapshot.foldedCount) || 0, Number(lOs.snapshot.foldedCount) || 0);

    merged.schemaVersion = 1;
    merged.os = {
      events: mergedEvents,
      snapshot: mergedSnap,
      deviceWatermarks: mergedWm,
      tombstones: mergedTombs,
      restoreEpoch: lOs.restoreEpoch,
      bookMeta: mergedBookMeta,
      diagnostics: (lOs.diagnostics || []).concat(cOs.diagnostics || []).slice(-MAX_DIAGNOSTICS),
      lastSeenEpochMs: Math.max(Number(lOs.lastSeenEpochMs) || 0, Number(cOs.lastSeenEpochMs) || 0)
    };

    return { status: 'OK', merged: merged };
  }

  /* ---------------- بصمة PDF الحتمية (SHA-256) ومحوّل المحتوى الموحّد ---------------- */
  function _sha256Pure(bytes) {
    var K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var len = bytes.length;
    var bitLen = len * 8;
    var padLen = Math.ceil((len + 9) / 64) * 64;
    var buf = new Uint8Array(padLen);
    buf.set(bytes);
    buf[len] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(padLen - 4, bitLen >>> 0, false);

    var W = new Uint32Array(64);
    for (var off = 0; off < padLen; off += 64) {
      for (var t = 0; t < 16; t++) W[t] = dv.getUint32(off + t * 4, false);
      for (var t2 = 16; t2 < 64; t2++) {
        var s0 = rotr(W[t2 - 15], 7) ^ rotr(W[t2 - 15], 18) ^ (W[t2 - 15] >>> 3);
        var s1 = rotr(W[t2 - 2], 17) ^ rotr(W[t2 - 2], 19) ^ (W[t2 - 2] >>> 10);
        W[t2] = (W[t2 - 16] + s0 + W[t2 - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (var r = 0; r < 64; r++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + K[r] + W[r]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (v) { return ('00000000' + v.toString(16)).slice(-8); }).join('');
  }

  function _toBytes(input) {
    if (!input) return new Uint8Array(0);
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    if (typeof input === 'string') {
      if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(input);
      var out = new Uint8Array(input.length);
      for (var i = 0; i < input.length; i++) out[i] = input.charCodeAt(i) & 0xff;
      return out;
    }
    return new Uint8Array(0);
  }

  async function computeBookFingerprint(size, headBytes, tailBytes) {
    var sz = Math.max(0, Number(size) || 0);
    var head = _toBytes(headBytes).subarray(0, 65536);
    var tail = _toBytes(tailBytes);
    if (tail.length > 65536) tail = tail.subarray(tail.length - 65536);
    var header = _toBytes('jmt-pdf:' + sz + ':');
    var sep = _toBytes('|');
    var combined = new Uint8Array(header.length + head.length + sep.length + tail.length);
    combined.set(header, 0);
    combined.set(head, header.length);
    combined.set(sep, header.length + head.length);
    combined.set(tail, header.length + head.length + sep.length);

    var c = globalThis.crypto;
    if (c && c.subtle && typeof c.subtle.digest === 'function') {
      try {
        var buf = await c.subtle.digest('SHA-256', combined);
        var arr = new Uint8Array(buf);
        var hex = '';
        for (var i = 0; i < arr.length; i++) hex += ('0' + arr[i].toString(16)).slice(-2);
        return hex;
      } catch (e) {}
    }
    return _sha256Pure(combined);
  }

  function deriveBookId(fingerprint) {
    var clean = String(fingerprint || '').replace(/[^a-f0-9]/gi, '').toLowerCase();
    return clean ? ('bk_' + clean.slice(0, 16)) : ('bk_' + _genUuid().slice(0, 12));
  }

  function getUnifiedContent(data, localRefs) {
    migrateDataSchema(data);
    var refs = Array.isArray(localRefs) ? localRefs : [];
    var refById = {};
    for (var i = 0; i < refs.length; i++) {
      if (refs[i] && refs[i].id) refById[refs[i].id] = refs[i];
    }
    var out = [];
    var lecs = Array.isArray(data.lectures) ? data.lectures : [];
    for (var l = 0; l < lecs.length; l++) {
      var lec = lecs[l];
      if (!lec || !lec.id) continue;
      out.push({
        id: lec.id,
        kind: 'lecture',
        title: lec.title || '',
        subject: lec.subject || '',
        pages: Array.isArray(lec.pages) ? lec.pages.length : (lec.maxPage || 0),
        hasLocalPdf: !!lec.pdfId,
        pdfId: lec.pdfId || null,
        updatedAt: Number(lec.updatedAt || lec.created || 0) || 0
      });
    }
    var seenBook = {};
    var bm = data.os.bookMeta || {};
    Object.keys(bm).forEach(function (bid) {
      seenBook[bid] = 1;
      var m = bm[bid] || {};
      var lr = refById[bid] || null;
      out.push({
        id: bid,
        kind: 'book',
        title: (lr && lr.title) || m.title || '',
        subject: (lr && lr.subject) || m.subject || '',
        pages: Number((lr && lr.numPages) || m.totalPages || 0) || 0,
        hasLocalPdf: !!(lr && (lr.pdfId || lr.fk || lr.bookDataKey)),
        pdfId: (lr && lr.pdfId) || null,
        fingerprint: m.fingerprint || (lr && lr.fingerprint) || '',
        updatedAt: Number(m.updatedAt || (lr && lr.ts) || 0) || 0
      });
    });
    for (var r = 0; r < refs.length; r++) {
      var rf = refs[r];
      if (!rf || !rf.id || seenBook[rf.id]) continue;
      out.push({
        id: rf.id,
        kind: (rf.bookDataKey || rf.type === 'كتاب') ? 'book' : 'ref',
        title: rf.title || '',
        subject: rf.subject || '',
        pages: Number(rf.numPages || 0) || 0,
        hasLocalPdf: !!(rf.pdfId || rf.fk || rf.bookDataKey),
        pdfId: rf.pdfId || null,
        fingerprint: rf.fingerprint || '',
        updatedAt: Number(rf.ts || 0) || 0
      });
    }
    return out;
  }

  function applyDomainEvent(data, type, payload, deviceId, nowMs) {
    migrateDataSchema(data);
    payload = payload || {};
    var ts = _now(nowMs);
    var os = data.os;

    if (type === 'subject:renamed') {
      var oldName = String(payload.oldName || '');
      var newName = String(payload.newName || '');
      if (oldName && newName && oldName !== newName) {
        Object.keys(os.bookMeta).forEach(function (bid) {
          if (os.bookMeta[bid] && os.bookMeta[bid].subject === oldName) {
            os.bookMeta[bid].subject = newName;
            os.bookMeta[bid].updatedAt = ts;
          }
        });
        os.tombstones['subject:' + oldName] = { kind: 'subject', id: oldName, deletedAt: ts, updatedAt: ts };
      }
    } else if (type === 'book:deleted') {
      var bid = String(payload.bookId || payload.id || '');
      if (bid) {
        delete os.bookMeta[bid];
        os.tombstones['book:' + bid] = { kind: 'book', id: bid, deletedAt: ts, updatedAt: ts };
        WorkerBridge.send('DELETE_ENTITY', { userId: _currentUserId, kind: 'book', entityId: bid }).catch(function () {});
      }
    } else if (type === 'lecture:deleted') {
      var lid = String(payload.lectureId || payload.id || '');
      if (lid) {
        os.tombstones['lecture:' + lid] = { kind: 'lecture', id: lid, deletedAt: ts, updatedAt: ts };
        WorkerBridge.send('DELETE_ENTITY', { userId: _currentUserId, kind: 'lecture', entityId: lid }).catch(function () {});
      }
    } else if (type === 'backup:restored') {
      os.restoreEpoch = (Number.isInteger(os.restoreEpoch) && os.restoreEpoch >= 1 ? os.restoreEpoch : 1) + 1;
      os.lastSeenEpochMs = ts;
    }

    return appendEvent(data, type, payload, deviceId, ts);
  }

  /* ---------------- قاطع الدائرة (Circuit Breaker) ---------------- */
  function withCircuitBreaker(moduleName, fn, fallbackFn, nowMsFn) {
    var name = String(moduleName || 'unknown');
    var getNow = typeof nowMsFn === 'function' ? nowMsFn : Date.now;
    var now = getNow();
    var st = _breakers[name] || (_breakers[name] = { errors: [], openUntil: 0 });
    st.errors = st.errors.filter(function (t) { return (now - t) <= CB_WINDOW_MS; });

    if (st.openUntil > now) {
      return typeof fallbackFn === 'function' ? fallbackFn(new Error('CIRCUIT_OPEN:' + name)) : null;
    }
    try {
      return fn();
    } catch (err) {
      st.errors.push(now);
      _recordDiagnostic(name, err, 'cb_err_' + st.errors.length);
      if (st.errors.length >= CB_MAX_ERRORS) {
        st.openUntil = now + CB_WINDOW_MS;
        _recordDiagnostic(name, new Error('CIRCUIT_OPENED'), 'isolated_10s');
      }
      return typeof fallbackFn === 'function' ? fallbackFn(err) : null;
    }
  }

  function resetCircuitBreaker(moduleName) {
    if (moduleName) delete _breakers[moduleName];
    else _breakers = {};
  }

  /* ---------------- دفتر حفظ الجلسة (SessionJournal) ---------------- */
  var SessionJournal = (function () {
    var _active = null;
    var _dirty = false;
    var _timer = null;
    var _bound = false;

    function _keyFor(uid) { return 'session_journal:' + String(uid || 'guest'); }

    function flush() {
      if (!_active || !_dirty || !_active.userId) return Promise.resolve(false);
      var snapshot = _clone(_active);
      snapshot.savedAt = Date.now();
      _dirty = false;
      return openMetaDb().then(function (db) {
        if (!db) return false;
        return withIdbWriteLock(function () {
          return idbTx(db, META_STORE, 'readwrite', function (tx, stores, store) {
            store.put(snapshot, _keyFor(snapshot.userId));
          });
        }).then(function () { return true; }).catch(function () { return false; });
      });
    }

    function _bindLifecycle() {
      if (_bound) return;
      _bound = true;
      var doc = globalThis.document;
      if (doc && typeof doc.addEventListener === 'function') {
        doc.addEventListener('visibilitychange', function () {
          if (doc.visibilityState === 'hidden') flush();
        });
      }
      if (typeof globalThis.addEventListener === 'function') {
        globalThis.addEventListener('pagehide', flush);
      }
    }

    function start(userId, initialState) {
      var uid = String(userId || _currentUserId || '');
      if (!uid) return;
      _active = Object.assign({ userId: uid, route: '', draft: '', updatedAt: Date.now() }, initialState || {}, { userId: uid });
      _dirty = true;
      _bindLifecycle();
      if (!_timer && typeof setInterval === 'function') {
        _timer = setInterval(flush, SESSION_FLUSH_MS);
      }
    }

    function update(patch) {
      if (!_active || !patch) return;
      Object.assign(_active, patch, { userId: _active.userId, updatedAt: Date.now() });
      _dirty = true;
    }

    function load(userId) {
      var uid = String(userId || _currentUserId || '');
      if (!uid) return Promise.resolve(null);
      return openMetaDb().then(function (db) {
        if (!db) return null;
        return idbTx(db, META_STORE, 'readonly', function (tx, stores, store) {
          var out = { val: null };
          var r = store.get(_keyFor(uid));
          r.onsuccess = function () { out.val = r.result || null; };
          return out;
        }).then(function (res) {
          var v = res && res.val;
          return (v && v.userId === uid) ? v : null;
        }).catch(function () { return null; });
      });
    }

    function close(clearStored) {
      var uid = _active && _active.userId;
      if (_timer && typeof clearInterval === 'function') {
        clearInterval(_timer);
        _timer = null;
      }
      _active = null;
      _dirty = false;
      if (clearStored && uid) {
        return openMetaDb().then(function (db) {
          if (!db) return;
          return withIdbWriteLock(function () {
            return idbTx(db, META_STORE, 'readwrite', function (tx, stores, store) {
              store.delete(_keyFor(uid));
            });
          }).catch(function () {});
        });
      }
      return Promise.resolve();
    }

    return { start: start, update: update, flush: flush, load: load, close: close };
  })();

  /* ---------------- تنظيف HTML المحمي لـ KaTeX ---------------- */
  function _escapeHtmlCore(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeHtmlPreserveKatex(raw) {
    var src = String(raw == null ? '' : raw);
    var blocks = [];
    function stash(m) {
      var idx = blocks.length;
      /* حماية داخل كتل KaTeX من أي حقن وسوم XSS دون كسر المعادلة */
      blocks.push(_escapeHtmlCore(m));
      return '\uE000K' + idx + '\uE001';
    }
    var masked = src
      .replace(/\$\$[\s\S]+?\$\$/g, stash)
      .replace(/(^|[^\\$])\$([^\$\n]+?)\$/g, function (_, pre, body) {
        return pre + stash('$' + body + '$');
      });
    var escaped = _escapeHtmlCore(masked);
    return escaped.replace(/\uE000K(\d+)\uE001/g, function (_, i) { return blocks[+i]; });
  }

  /* ---------------- المطبّع المعياري للصيغ الكيميائية والرياضية ---------------- */
  var _AR_DIGITS = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
  var _SUB_MAP = { '₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','₊':'+','₋':'-' };
  var _SUP_MAP = { '⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁺':'+','⁻':'-' };

  function canonicalizeFormula(str) {
    if (str == null) return '';
    var s = String(str);
    /* 1. تحويل الأرقام العربية/الهندية إلى لاتينية */
    s = s.replace(/[٠-٩۰-۹]/g, function (d) { return _AR_DIGITS[d] || d; });
    /* 2. تحويل السفلية Unicode إلى _... والعلوية Unicode إلى ^... مع حفظ الإشارات والأسس */
    s = s.replace(/[₀-₉₊₋]+/g, function (run) {
      var out = '';
      for (var i = 0; i < run.length; i++) out += _SUB_MAP[run[i]] || run[i];
      return '_' + out;
    });
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, function (run) {
      var out = '';
      for (var i = 0; i < run.length; i++) out += _SUP_MAP[run[i]] || run[i];
      return '^' + out;
    });
    /* 3. إزالة وسوم التنسيق الشكلية فقط دون مساس بـ _ و^ والإشارات والمعاملات */
    s = s
      .replace(/\\(?:mathrm|text|mathbf|mathit|ce|sf|tt|rm)\b/g, '')
      .replace(/[\{\}\$]/g, '')
      .replace(/\s+/g, '');
    /* 4. تطبيع الفواصل الزائدة مثل Cu_2_CO_3 -> Cu_2CO_3 دون المساس بـ x_2 أو x^2 أو 10^2 */
    s = s.replace(/(_\d+)_(?=[A-Za-z(])/g, '$1');
    return s;
  }

  /* ---------------- التوقيت المحلي وحارس قفز الساعة ---------------- */
  function localDateKey(date, tzOffsetMin) {
    var d = (date instanceof Date) ? date : new Date(date == null ? Date.now() : date);
    if (!Number.isFinite(d.getTime())) d = new Date(0);
    var offset = (typeof tzOffsetMin === 'number' && Number.isFinite(tzOffsetMin)) ? tzOffsetMin : d.getTimezoneOffset();
    var shifted = new Date(d.getTime() - offset * 60000);
    var y = shifted.getUTCFullYear();
    var m = ('0' + (shifted.getUTCMonth() + 1)).slice(-2);
    var day = ('0' + shifted.getUTCDate()).slice(-2);
    return y + '-' + m + '-' + day;
  }

  function safeElapsedDays(prevMs, nowMs) {
    var p = Number(prevMs);
    var n = Number(nowMs);
    if (!Number.isFinite(p) || !Number.isFinite(n)) return 0;
    if (n <= p) return 0;
    var days = (n - p) / 86400000;
    if (!Number.isFinite(days) || days < 0) return 0;
    return Math.min(3650, days);
  }

  /* ---------------- حماية مساحة التخزين (Persist + LRU 85%) ---------------- */
  async function safeStoragePersist() {
    var nav = globalThis.navigator;
    if (!nav || !nav.storage || typeof nav.storage.persist !== 'function') {
      return { supported: false, persisted: false };
    }
    try {
      var persisted = await nav.storage.persist();
      return { supported: true, persisted: !!persisted };
    } catch (e) {
      return { supported: true, persisted: false };
    }
  }

  async function enforceLruQuota(opts) {
    opts = opts || {};
    var threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.85;
    var nav = globalThis.navigator;
    var usage = opts.usage;
    var quota = opts.quota;
    if ((typeof usage !== 'number' || typeof quota !== 'number') && nav && nav.storage && typeof nav.storage.estimate === 'function') {
      try {
        var est = await nav.storage.estimate();
        usage = Number(est && est.usage) || 0;
        quota = Number(est && est.quota) || 0;
      } catch (e) {
        return { checked: false, evicted: 0 };
      }
    }
    if (!quota || quota <= 0) return { checked: false, evicted: 0 };
    var ratio = usage / quota;
    if (ratio < threshold) return { checked: true, ratio: ratio, evicted: 0 };
    var evicted = 0;
    if (typeof opts.evictOldest === 'function') {
      try { evicted = Number(await opts.evictOldest(ratio)) || 0; } catch (e) { _recordDiagnostic('LRU', e); }
    }
    return { checked: true, ratio: ratio, evicted: evicted };
  }

  /* ---------------- جسر الـ Web Worker (مصافحة بروتوكول + مهلة 8ث + بديل الخيط الرئيسي) ---------------- */
  var WorkerBridge = (function () {
    var _worker = null;
    var _ready = false;
    var _failed = false;
    var _handshakePromise = null;
    var _reqId = 0;
    var _pending = {};

    function setFallbackHandlers(handlers) {
      _workerFallbackFns = handlers || null;
    }

    function _runFallback(type, payload) {
      return new Promise(function (resolve, reject) {
        var run = function () {
          var h = _workerFallbackFns;
          if (!h) { resolve({ ok: true, fallback: true, skipped: true }); return; }
          try {
            if (typeof h[type] === 'function') resolve(h[type](payload));
            else resolve({ ok: true, fallback: true, skipped: true });
          } catch (e) {
            reject(e);
          }
        };
        if (typeof setTimeout === 'function') setTimeout(run, 0);
        else run();
      });
    }

    function _clearPending(err) {
      var keys = Object.keys(_pending);
      for (var i = 0; i < keys.length; i++) {
        var p = _pending[keys[i]];
        if (p) {
          clearTimeout(p.tm);
          p.reject(err);
        }
        delete _pending[keys[i]];
      }
    }

    function terminate() {
      if (_worker) {
        try { _worker.terminate(); } catch (e) {}
      }
      _worker = null;
      _ready = false;
      _handshakePromise = null;
      _clearPending(new Error('WORKER_TERMINATED'));
    }

    function _handleMessage(ev) {
      var msg = ev && ev.data;
      if (!msg || !msg.id) return;
      var p = _pending[msg.id];
      if (!p) return;
      clearTimeout(p.tm);
      delete _pending[msg.id];
      if (msg.ok === false) p.reject(new Error(msg.error || 'WORKER_ERROR'));
      else p.resolve(msg);
    }

    function _sendRaw(type, payload) {
      return new Promise(function (resolve, reject) {
        if (!_worker) { reject(new Error('WORKER_UNAVAILABLE')); return; }
        var id = 'w_' + (++_reqId) + '_' + Date.now().toString(36);
        var tm = setTimeout(function () {
          delete _pending[id];
          reject(new Error('WORKER_TIMEOUT_' + WORKER_TIMEOUT_MS + 'MS'));
        }, WORKER_TIMEOUT_MS);
        _pending[id] = { resolve: resolve, reject: reject, tm: tm };
        try {
          _worker.postMessage({
            id: id,
            type: type,
            protocolVersion: APP_PROTOCOL_VERSION,
            userId: _currentUserId,
            payload: payload || {}
          });
        } catch (e) {
          clearTimeout(tm);
          delete _pending[id];
          reject(e);
        }
      });
    }

    function ensureReady() {
      if (_ready && _worker) return Promise.resolve(true);
      if (_failed) return Promise.resolve(false);
      if (_handshakePromise) return _handshakePromise;
      var doc = globalThis.document;
      if (typeof globalThis.Worker !== 'function' || !doc || !doc.baseURI) {
        _failed = true;
        return Promise.resolve(false);
      }
      _handshakePromise = (async function () {
        try {
          var url = new URL('./js/workers/os-worker.js', doc.baseURI);
          _worker = new globalThis.Worker(url);
          _worker.onmessage = _handleMessage;
          _worker.onerror = function (e) {
            _recordDiagnostic('WorkerBridge', e && e.message ? e.message : 'WORKER_CRASH');
            _failed = true;
            terminate();
          };
          var ack = await _sendRaw('HELLO', { protocolVersion: APP_PROTOCOL_VERSION });
          if (!ack || ack.type !== 'HELLO_ACK' || ack.protocolVersion !== APP_PROTOCOL_VERSION) {
            throw new Error('PROTOCOL_MISMATCH');
          }
          _ready = true;
          return true;
        } catch (e) {
          _recordDiagnostic('WorkerBridge', e);
          _failed = true;
          terminate();
          return false;
        }
      })();
      return _handshakePromise;
    }

    async function send(type, payload) {
      var ok = await ensureReady();
      if (!ok) return _runFallback(type, payload);
      try {
        return await _sendRaw(type, payload);
      } catch (e) {
        _recordDiagnostic('WorkerBridge', e, type);
        return _runFallback(type, payload);
      }
    }

    function reset() {
      terminate();
      _failed = false;
    }

    return { ensureReady: ensureReady, send: send, terminate: terminate, reset: reset, setFallbackHandlers: setFallbackHandlers };
  })();

  /* ---------------- إغلاق نظيف عند تسجيل الخروج ---------------- */
  function onLogout() {
    WorkerBridge.terminate();
    SessionJournal.close(false);
    _currentUserId = '';
    return true;
  }

  function arCount(n, one, two, few, many) {
    var k = Math.abs(Math.floor(Number(n) || 0));
    if (k === 0) return '0 ' + (few || many || one);
    if (k === 1) return one;
    if (k === 2) return two;
    var m = k % 100;
    if (m >= 3 && m <= 10) return k + ' ' + few;
    return k + ' ' + (many || few || one);
  }

  return {
    APP_PROTOCOL_VERSION: APP_PROTOCOL_VERSION,
    arCount: arCount,
    migrateDataSchema: migrateDataSchema,
    createEmptyOsState: createEmptyOsState,
    setCurrentUser: setCurrentUser,
    getCurrentUser: getCurrentUser,
    getTabId: getTabId,
    attachVersionChangeGuard: attachVersionChangeGuard,
    idbTx: idbTx,
    openMetaDb: openMetaDb,
    withIdbWriteLock: withIdbWriteLock,
    getDeviceId: getDeviceId,
    broadcastDirty: broadcastDirty,
    onRemoteDirty: onRemoteDirty,
    appendEvent: appendEvent,
    compactEvents: compactEvents,
    mergePayloads: mergePayloads,
    computeBookFingerprint: computeBookFingerprint,
    deriveBookId: deriveBookId,
    getUnifiedContent: getUnifiedContent,
    applyDomainEvent: applyDomainEvent,
    withCircuitBreaker: withCircuitBreaker,
    resetCircuitBreaker: resetCircuitBreaker,
    getDiagnostics: getDiagnostics,
    SessionJournal: SessionJournal,
    escapeHtmlPreserveKatex: escapeHtmlPreserveKatex,
    canonicalizeFormula: canonicalizeFormula,
    localDateKey: localDateKey,
    safeElapsedDays: safeElapsedDays,
    safeStoragePersist: safeStoragePersist,
    enforceLruQuota: enforceLruQuota,
    WorkerBridge: WorkerBridge,
    onLogout: onLogout
  };
});
