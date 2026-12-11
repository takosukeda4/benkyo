// content/ の読み込み（相対パス）。無いものは null にして見本で動く
import { st } from './store.js';
import { today } from './util.js';

const BASE = 'content/';
export const D = {
  syllabus: null, plan: null, real: false,
  exams: {}, examOrder: [], items: new Map(), byCat: {}, catMap: {}, lessonMeta: {},
  pm: null, lessons: {}, mockDates: {}, loaded: false,
};

async function getJSON(path, optional = false) {
  try {
    const r = await fetch(BASE + path, { cache: 'no-cache' });
    if (!r.ok) { if (optional) return null; throw new Error(path + ' ' + r.status); }
    const j = await r.json();
    return j;
  } catch (e) {
    if (optional) return null;
    throw e;
  }
}

export async function loadCore() {
  const [syllabus, plan] = await Promise.all([getJSON('syllabus.json'), getJSON('plan.json')]);
  D.syllabus = syllabus; D.plan = plan;
  for (const c of syllabus.categories) D.catMap[c.id] = c;
  for (const l of syllabus.lessons) D.lessonMeta[l.id] = l;
  for (const d of plan.days) if (d.mock) D.mockDates[d.mock] = d.date;
}

function indexIds(ix) {
  if (!ix) return [];
  const arr = Array.isArray(ix) ? ix : Array.isArray(ix.exams) ? ix.exams : Object.keys(ix).map((k) => ({ id: k, ...(typeof ix[k] === 'object' ? ix[k] : {}) }));
  return arr.map((e) => (typeof e === 'string' ? { id: e } : e)).filter((e) => e && e.id);
}

export async function loadItems() {
  const [ix, pm] = await Promise.all([getJSON('am/index.json', true), getJSON('pm/index.json', true)]);
  D.pm = pm && Array.isArray(pm.exams) ? pm : null;
  const known = [...D.syllabus.exams.drill, ...D.syllabus.exams.mock];
  let list = indexIds(ix);
  const files = await Promise.all(list.map((e) => getJSON(e.file ? `am/${e.file}` : `am/${e.id}.json`, true)));
  const got = files.filter((f) => f && Array.isArray(f.items) && f.items.length);
  if (got.length) D.real = true;
  else got.push(await getJSON('sample/R00S.json'));
  D.items.clear(); D.byCat = {}; D.exams = {};
  for (const f of got) {
    const ex = f.exam || {};
    D.exams[ex.id] = { ...ex, n: f.items.length };
    for (const it of f.items) {
      it.exam = ex.id;
      D.items.set(it.id, it);
      (D.byCat[it.cat] = D.byCat[it.cat] || []).push(it.id);
    }
  }
  // 新しい回を先に
  D.examOrder = Object.keys(D.exams).sort((a, b) => (known.indexOf(b) - known.indexOf(a)) || (a < b ? 1 : -1));
  for (const k of Object.keys(D.byCat)) D.byCat[k].sort();
  D.loaded = true;
}

export async function loadLesson(id) {
  if (D.lessons[id] !== undefined) return D.lessons[id];
  const j = await getJSON(`lessons/${id}.json`, true);
  D.lessons[id] = j && Array.isArray(j.cards) ? j : null;
  return D.lessons[id];
}

const svgCache = {};
export async function loadSvg(path) {
  if (!path) return '';
  if (svgCache[path] !== undefined) return svgCache[path];
  let txt = '';
  try {
    const r = await fetch(BASE + 'lessons/' + path);
    if (r.ok) txt = await r.text();
  } catch { /* 圏外 */ }
  if (txt.trim() === 'null') txt = '';
  // 自前の SVG だけを入れる。script と on* は落とす
  if (txt) {
    const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (svg) {
      doc.querySelectorAll('script,foreignObject').forEach((n) => n.remove());
      doc.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }));
      svg.removeAttribute('width'); svg.removeAttribute('height');
      svg.setAttribute('role', 'img');
      txt = new XMLSerializer().serializeToString(svg);
    } else txt = '';
  }
  svgCache[path] = txt;
  return txt;
}

const imgBase = (it) => BASE + (it.exam === 'R00S' ? 'sample/' : 'am/');
export const imgUrl = (it) => (it.fig ? imgBase(it) + it.fig : '');
export const cropUrl = (it) => (it.figCrop ? imgBase(it) + it.figCrop : '');

// 問題の中に出す画像（figOnly の fig と figCrop）を、通信できるうちに読んで service worker に取っておく
export function warmImages() {
  if (!navigator.serviceWorker?.controller || !navigator.onLine || localStorage.getItem('hoshi.local.warm') === JSON.stringify(D.items.size)) return;
  const urls = [];
  for (const it of D.items.values()) { if (it.figOnly && it.fig) urls.push(imgUrl(it)); if (it.figCrop) urls.push(cropUrl(it)); }
  let i = 0;
  const step = async () => {
    for (let k = 0; k < 6 && i < urls.length; k++, i++) { try { await fetch(urls[i]); } catch { return; } }
    if (i < urls.length) { if (window.requestIdleCallback) requestIdleCallback(step, { timeout: 2000 }); else setTimeout(step, 200); }
    else try { localStorage.setItem('hoshi.local.warm', JSON.stringify(D.items.size)); } catch { /* */ }
  };
  setTimeout(step, 4000);
}

// ---- 計画 ----
export const planDay = (d = today()) => D.plan.days.find((x) => x.date === d) || null;
export const phaseOf = (id) => D.plan.phases.find((p) => p.id === id);

export function eligibleExam(exId, d = today()) {
  if (!D.real) return true;
  if (D.syllabus.exams.drill.includes(exId)) return true;
  if (D.syllabus.exams.mock.includes(exId)) {
    const md = D.mockDates[exId];
    return !!st.mock[exId] || (md && md < d);
  }
  return false;
}
function coveredCats(d) {
  const s = new Set();
  for (const x of D.plan.days) if (x.date <= d) x.cats.forEach((c) => s.add(c));
  return s;
}
function roundRobin(list) {
  const groups = {};
  for (const it of list) (groups[it.cat] = groups[it.cat] || []).push(it);
  const keys = Object.keys(groups).sort();
  const out = [];
  for (let i = 0; out.length < list.length; i++) for (const k of keys) if (groups[k][i]) out.push(groups[k][i]);
  return out;
}
function orderPool(list) {
  const rank = (it) => D.examOrder.indexOf(it.exam);
  return roundRobin(list.slice().sort((a, b) => rank(a) - rank(b) || a.no - b.no));
}
// まだ解いていない問題を、今日の分類 → これまでの分類 の順で
export function newCandidates(cats, d = today()) {
  const pool = [...D.items.values()].filter((it) => !st.items[it.id] && eligibleExam(it.exam, d));
  const all = !cats || cats.includes('*');
  const set = new Set(cats || []);
  const primary = all ? pool : pool.filter((it) => set.has(it.cat));
  const out = orderPool(primary);
  if (!all) {
    const cov = coveredCats(d);
    out.push(...orderPool(pool.filter((it) => !set.has(it.cat) && cov.has(it.cat))));
    if (!D.real) out.push(...pool.filter((it) => !out.includes(it)));
  }
  return out.map((it) => it.id);
}
