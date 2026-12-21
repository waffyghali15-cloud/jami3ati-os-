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
      req.onsuccess = function (e) { IDB.db = e.target.result; resolve(IDB.db); };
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
  return d;
}

var _syncTimer = null;
function persistData() {
  if (!STATE.user) return Promise.resolve(false);
  STATE.data.updatedAt = Date.now();
  var key = 'jmt_data_' + STATE.user.id;
  return IDB.set(key, STATE.data, 'kv').then(function () {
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

function scheduleCloudSync() {
  if (!sb || !STATE.user || STATE.user.localOnly) return;
  clearTimeout(_syncTimer);
  STATE.syncState = 'syncing';
  _syncTimer = setTimeout(function () {
    sb.from('user_data').upsert({
      user_id: STATE.user.id,
      profile: STATE.user,
      payload: buildCloudPayload(STATE.data),
      updated_at: new Date().toISOString()
    }).then(function (res) {
      STATE.syncState = res.error ? 'offline' : 'synced';
    }).catch(function () {
      STATE.syncState = 'offline';
    });
  }, 900);
}

function pullFromCloud(userId) {
  if (!sb) return Promise.resolve(null);
  return sb.from('user_data').select('profile,payload,updated_at').eq('user_id', userId).maybeSingle()
    .then(function (res) {
      if (res.error || !res.data) return null;
      return res.data;
    }).catch(function () { return null; });
}
