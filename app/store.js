// 学習記録の保存・間隔反復・まぜ合わせ（同期）
import { today, ymd, addDays, parseYmd, nowSec } from './util.js';

const KEY = 'hoshi.progress.v1';
let ls = null;
try { ls = window.localStorage; ls.setItem('__t', '1'); ls.removeItem('__t'); } catch { ls = null; }
export const storageOK = !!ls;
const memory = {};
function rd(k) { try { const v = ls ? ls.getItem(k) : memory[k]; return v == null ? null : JSON.parse(v); } catch { return null; } }
function wr(k, v) { const s = JSON.stringify(v); try { if (ls) ls.setItem(k, s); else memory[k] = s; } catch { memory[k] = s; } }
function rm(k) { try { if (ls) ls.removeItem(k); } catch { /* */ } delete memory[k]; }

// 端末の中だけに置くもの（token・gist の id・タイマー・模試の途中）
export const local = {
  get: (k, d = null) => { const v = rd('hoshi.local.' + k); return v == null ? d : v; },
  set: (k, v) => wr('hoshi.local.' + k, v),
  del: (k) => rm('hoshi.local.' + k),
};

export let st = null;
let defaults = {};
const listeners = new Set();
export const onSave = (f) => listeners.add(f);

export function blank() {
  return { v: 1, items: {}, lessons: {}, days: {}, pm: {}, mock: {}, settings: { ...defaults, t: 0 } };
}
export function initStore(defs) {
  defaults = defs;
  st = rd(KEY) || blank();
  for (const k of ['items', 'lessons', 'days', 'pm', 'mock']) st[k] = st[k] || {};
  st.settings = { ...defaults, ...(st.settings || {}) };
  return st;
}
export function save() { wr(KEY, st); listeners.forEach((f) => f()); }
export function replaceState(s) { st = s; wr(KEY, st); }
export function setSetting(k, v) { st.settings[k] = v; st.settings.t = nowSec(); save(); }

// ---- 間隔反復（SCHEMA の決まり） ----
export const INTERVAL = [0, 1, 3, 7, 14, 28];
export function applyAnswer(s, id, ok, t = nowSec(), day = today()) {
  const it = { box: 0, due: day, seen: 0, last: 0, ok: 0, t: 0, ...(s.items[id] || {}) };
  const wasLit = it.box >= 3;
  if (!it.f) it.f = day;
  it.seen += 1;
  if (ok) it.ok = (it.ok || 0) + 1;
  it.last = ok ? 1 : 0;
  it.t = t;
  it.box = ok ? Math.min(5, it.box + 1) : 1;
  let due = addDays(day, INTERVAL[it.box]);
  const cap = addDays(s.settings.examA, -2);
  if (due > cap && cap > day) due = cap;
  it.due = due;
  if (!wasLit && it.box >= 3) it.lit = day;
  s.items[id] = it;
  const dd = (s.days[day] = s.days[day] || {});
  dd.q = (dd.q || 0) + 1;
  if (ok) dd.c = (dd.c || 0) + 1;
  return it;
}
export function answer(id, ok) { const it = applyAnswer(st, id, ok); save(); return it; }

export function markDay(field, n = 1, day = today()) {
  const dd = (st.days[day] = st.days[day] || {});
  dd[field] = Math.max(dd[field] || 0, 0) + n;
  save();
}
export const studied = (dd) => !!dd && ((dd.q || 0) > 0 || (dd.l || 0) > 0 || (dd.m || 0) > 0 || (dd.b || 0) > 0 || (dd.x || 0) > 0);

export const dueIds = (d = today()) => Object.entries(st.items).filter(([, it]) => it.due <= d).sort((a, b) => (a[1].due < b[1].due ? -1 : a[1].due > b[1].due ? 1 : a[1].box - b[1].box)).map(([id]) => id);
export const newToday = (d = today()) => Object.values(st.items).filter((it) => it.f === d).length;

// ---- 連続記録（休みの札：週に 2 枚。月曜はじまり） ----
const weekKey = (s) => { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
export function streakInfo(d = today()) {
  const dates = Object.keys(st.days).filter((k) => studied(st.days[k])).sort();
  const total = dates.length;
  if (!total) return { streak: 0, total: 0, rests: [], ticketsLeft: 2, todayDone: false };
  const first = dates[0];
  const todayDone = studied(st.days[d]);
  const used = {};
  const rests = [];
  let pending = [];
  let streak = 0;
  let cur = todayDone ? d : addDays(d, -1);
  while (cur >= first) {
    if (studied(st.days[cur])) { streak += 1; rests.push(...pending); pending = []; }
    else {
      const w = weekKey(cur);
      if ((used[w] || 0) < 2) { used[w] = (used[w] || 0) + 1; pending.push(cur); } else break;
    }
    cur = addDays(cur, -1);
  }
  // 連続をつながなかった札（途切れた先の休み）は使ったことにしない
  const wk = weekKey(d);
  const ticketsLeft = 2 - rests.filter((x) => weekKey(x) === wk).length;
  return { streak, total, rests, ticketsLeft: Math.max(0, ticketsLeft), todayDone };
}

// ---- まぜ合わせ（同期） ----
const byT = (a = {}, b = {}) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) if (!o[k] || (v && (v.t || 0) > (o[k].t || 0))) o[k] = v; return o; };
export function merge(a, b) {
  const out = { v: 1, items: byT(a.items, b.items), pm: byT(a.pm, b.pm), mock: byT(a.mock, b.mock), lessons: { ...(a.lessons || {}) }, days: {}, settings: {} };
  for (const [k, v] of Object.entries(b.lessons || {})) if (!out.lessons[k] || v > out.lessons[k]) out.lessons[k] = v;
  for (const src of [a.days || {}, b.days || {}]) {
    for (const [d, v] of Object.entries(src)) {
      const o = (out.days[d] = out.days[d] || {});
      for (const [f, n] of Object.entries(v || {})) o[f] = Math.max(o[f] || 0, Number(n) || 0);
    }
  }
  const sa = a.settings || {}, sb = b.settings || {};
  out.settings = { ...defaults, ...((sb.t || 0) > (sa.t || 0) ? sb : sa) };
  return out;
}
// VRChat から届いた答え [id, 0|1, UNIX秒] を items に畳む。items の t より新しいものだけ（何度畳んでも同じ結果）
export function foldLog(s, log = []) {
  const rows = (log || []).filter((r) => Array.isArray(r) && r.length >= 3).slice().sort((x, y) => x[2] - y[2]);
  let n = 0;
  for (const [id, ok, t] of rows) {
    const it = s.items[id];
    if (!it || t > (it.t || 0)) { applyAnswer(s, String(id), Number(ok) === 1, Number(t), ymd(new Date(Number(t) * 1000))); n += 1; }
  }
  return n;
}
