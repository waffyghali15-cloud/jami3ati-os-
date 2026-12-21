import { IDB } from './idb.js';
import { iso } from './utils.js';

export const STATE = {
  user: null,
  data: null,
  syncState: 'idle',
  aiBusy: false,
  tab: 'home',
};

export function emptyUserData() {
  return {
    lectures: [],
    exams: [],
    weekly: [],
    results: [],
    myQuestions: [],
    cards: [],
    chats: [],
    memoryNotes: [],
    activity: {},
    life: null,
    lastLec: null,
    updatedAt: Date.now(),
  };
}

export function getData() {
  return STATE.data || emptyUserData();
}

export function bumpActivity(k = 1) {
  const d = getData();
  if (!d.activity) d.activity = {};
  const today = iso();
  d.activity[today] = (d.activity[today] || 0) + k;
}

export function splitPages(t) {
  const ps = String(t || '').split(/\n+/).filter((x) => x.trim());
  const out = [];
  let cur = '';
  ps.forEach((p) => {
    if (cur.length + p.length > 1800 && cur) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + p;
  });
  if (cur) out.push(cur);
  return out.map((x, i) => ({ n: i + 1, text: x, src: 'manual' }));
}

export function lecPages(l) {
  if (!l.pages) l.pages = splitPages(l.text || '');
  return l.pages;
}

export function lecText(l) {
  return lecPages(l).map((p) => p.text).join('\n\n');
}

export function knownSubjects() {
  const d = getData();
  const s = new Set();
  d.lectures.forEach((l) => l.subject && s.add(l.subject));
  d.exams.forEach((e) => e.subject && s.add(e.subject));
  d.weekly.forEach((w) => w.subject && s.add(w.subject));
  return Array.from(s);
}

export function subStats() {
  const g = {};
  getData().results.forEach((r) => {
    (g[r.subject] = g[r.subject] || []).push(r.pct);
  });
  return Object.keys(g).map((s) => ({
    s,
    pct: Math.round(g[s].reduce((a, b) => a + b, 0) / g[s].length),
    n: g[s].length,
  }));
}

let onPersistHook = null;
export function registerSyncHook(fn) {
  onPersistHook = fn;
}

export async function persistData() {
  if (!STATE.user) return false;
  STATE.data.updatedAt = Date.now();
  await IDB.set(`jmt_os_data_${STATE.user.id}`, STATE.data);
  if (onPersistHook) onPersistHook();
  return true;
}
