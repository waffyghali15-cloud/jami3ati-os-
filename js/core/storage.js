/* ============================================================================
   التخزين الموحّد: IndexedDB (بيانات + ملفات PDF + مرفقات) + عزل الحسابات + Supabase
============================================================================ */
var IDB = {
  db: null,
  init: function () {
    return new Promise(function (resolve) {
      if (!window.indexedDB) { resolve(null); return; }
      var req = indexedDB.open('Jami3atiProDB', 2);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('pdfs')) db.createObjectStore('pdfs');
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
      };
      req.onsuccess = function (e) {
        var db = e.target.result;
        if (typeof OSKernel !== 'undefined' && OSKernel.attachVersionChangeGuard) {
          OSKernel.attachVersionChangeGuard(db);
        } else {
          db.onversionchange = function () { try { db.close(); } catch (err) {} IDB.db = null; };
        }
        IDB.db = db;
        resolve(IDB.db);
      };
      req.onerror = function () { resolve(null); };
    });
  },
  get: function (key, store) {
    store = store || 'kv';
    return new Promise(function (resolve) {
      if (!IDB.db) {
        if (store !== 'kv') { resolve(null); return; }
        try { resolve(JSON.parse(localStorage.getItem(key))); } catch (e) { resolve(null); }
        return;
      }
      var req = IDB.db.transaction(store, 'readonly').objectStore(store).get(key);
      req.onsuccess = function () { resolve(req.result === undefined ? null : req.result); };
      req.onerror = function () { resolve(null); };
    });
  },
  set: function (key, val, store) {
    store = store || 'kv';
    return new Promise(function (resolve) {
      if (!IDB.db) {
        if (store !== 'kv') { resolve(false); return; }
        try { localStorage.setItem(key, JSON.stringify(val)); resolve(true); } catch (e) { resolve(false); }
        return;
      }
      var tx = IDB.db.transaction(store, 'readwrite');
      tx.objectStore(store).put(val, key);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  },
  del: function (key, store) {
    store = store || 'kv';
    return new Promise(function (resolve) {
      if (!IDB.db) { resolve(true); return; }
      var tx = IDB.db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = function () { resolve(true); };
      tx.onerror = function () { resolve(false); };
    });
  }
};

var STATE = {
  user: null,
  data: null,
  syncState: 'idle'
};

function currentUserKey() {
  try { return (STATE.user && (STATE.user.id || STATE.user.email)) || 'guest'; }
  catch (e) { return 'guest'; }
}

function lsGet(k, def) {
  try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }
  catch (e) { return def; }
}

function lsSet(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
}

function userLsGet(prefix, def) { return lsGet(prefix + '_' + currentUserKey(), def); }
function userLsSet(prefix, val) { lsSet(prefix + '_' + currentUserKey(), val); }

function emptyUserData() {
  return {
    lectures: [],
    subjectMeta: {},
    exams: [],
    weekly: [],
    results: [],
    myQuestions: [],
    cards: [],
    chats: [],
    activeChatId: null,
    memoryNotes: [],
    activity: {},
    life: null,
    xp: 0,
    dayXp: {},
    hw: [],
    gpa: [],
    badges: {},
    goal: 100,
    revN: 0,
    attendance: {},
    studyLog: [],
    errorLog: [],
    comparisons: [],
    teacherMemory: null,
    updatedAt: Date.now()
  };
}

function getData() {
  if (!STATE.data) STATE.data = emptyUserData();
  var d = STATE.data;
  if (d.xp == null) { d.xp = 0; d.dayXp = {}; d.hw = []; d.gpa = []; d.badges = {}; d.goal = 100; d.revN = 0; }
  if (!d.cards) d.cards = [];
  if (!d.subjectMeta) d.subjectMeta = {};
  if (!d.activity) d.activity = {};
  if (!d.attendance || typeof d.attendance !== 'object') d.attendance = {};
  if (!Array.isArray(d.studyLog)) d.studyLog = [];
  if (!Array.isArray(d.errorLog)) d.errorLog = [];
  if (!Array.isArray(d.comparisons)) d.comparisons = [];
  if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(d);
  return d;
}

var _syncTimer = null;
var _syncDirty = false;
var _remoteDirtyBound = false;
function _bindRemoteDirty() {
  if (_remoteDirtyBound || typeof OSKernel === 'undefined' || !OSKernel.onRemoteDirty) return;
  _remoteDirtyBound = true;
  OSKernel.onRemoteDirty(function () {
    if (!STATE.user || !STATE.user.id) return;
    IDB.get('jmt_data_' + STATE.user.id, 'kv').then(function (fresh) {
      if (!fresh) return;
      if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(fresh);
      STATE.data = Object.assign(emptyUserData(), fresh);
      if (typeof render === 'function') render();
    }).catch(function () {});
  });
}
function persistData() {
  if (!STATE.user || !STATE.data) return Promise.resolve(false);
  _bindRemoteDirty();
  if (typeof OSKernel !== 'undefined' && OSKernel.migrateDataSchema) OSKernel.migrateDataSchema(STATE.data);
  STATE.data.updatedAt = Date.now();
  var key = 'jmt_data_' + STATE.user.id;
  var writeOp = function () { return IDB.set(key, STATE.data, 'kv'); };
  var lockedWrite = (typeof OSKernel !== 'undefined' && OSKernel.withIdbWriteLock)
    ? OSKernel.withIdbWriteLock(writeOp)
    : writeOp();
  return lockedWrite.then(function () {
    if (typeof OSKernel !== 'undefined' && OSKernel.broadcastDirty) {
      OSKernel.broadcastDirty(STATE.data.updatedAt, STATE.user.id);
    }
    scheduleCloudSync();
    return true;
  });
}

/* حذف الصور الثقيلة غير الضرورية من حمولة Supabase لتفادي فشل المزامنة مع بقائها محلياً */
function buildCloudPayload(data) {
  var copy = Object.assign({}, data);
  copy.lectures = (data.lectures || []).map(function (l) {
    var lc = Object.assign({}, l);
    if (lc.img && lc.img.length > 180000) lc.img = null;
    return lc;
  });
  return copy;
}

function flushCloudSyncNow() {
  if (!sb || !STATE.user || STATE.user.localOnly || !_syncDirty || !STATE.data) return;
  if (typeof SyncEngine === 'undefined') return;
  clearTimeout(_syncTimer);
  _syncDirty = false;
  STATE.syncState = 'syncing';
  SyncEngine.pushAll(STATE.user, buildCloudPayload(STATE.data)).then(function (r) {
    STATE.syncState = (r && r.ok) ? 'synced' : 'offline';
  }).catch(function () { STATE.syncState = 'offline'; });
}

function scheduleCloudSync() {
  if (!sb || !STATE.user || STATE.user.localOnly) return;
  clearTimeout(_syncTimer);
  _syncDirty = true;
  STATE.syncState = 'syncing';
  _syncTimer = setTimeout(flushCloudSyncNow, 900);
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushCloudSyncNow();
  });
  window.addEventListener('pagehide', flushCloudSyncNow);
}
function pullFromCloud(userId) {
  return (sb && typeof SyncEngine !== 'undefined') ? SyncEngine.pullAll(userId) : Promise.resolve(null);
}
