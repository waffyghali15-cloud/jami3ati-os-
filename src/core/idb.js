export const IDB = {
  db: null,
  init() {
    return new Promise((resolve) => {
      if (!window.indexedDB) { resolve(null); return; }
      const req = indexedDB.open('Jami3atiOS_DB', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = (e) => { IDB.db = e.target.result; resolve(IDB.db); };
      req.onerror = () => resolve(null);
    });
  },
  get(key) {
    return new Promise((resolve) => {
      if (!IDB.db) {
        try { resolve(JSON.parse(localStorage.getItem(key))); } catch { resolve(null); }
        return;
      }
      const req = IDB.db.transaction('kv', 'readonly').objectStore('kv').get(key);
      req.onsuccess = () => resolve(req.result === undefined ? null : req.result);
      req.onerror = () => resolve(null);
    });
  },
  set(key, val) {
    return new Promise((resolve) => {
      if (!IDB.db) {
        try { localStorage.setItem(key, JSON.stringify(val)); resolve(true); } catch { resolve(false); }
        return;
      }
      const tx = IDB.db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(val, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },
};
