// 小さな道具
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const br = (s) => esc(s).replace(/\\n|\n/g, '<br>');
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
export const nowSec = () => Math.floor(Date.now() / 1000);
export const KANA = ['ア', 'イ', 'ウ', 'エ'];
export const WD = '日月火水木金土';
export const fmtDate = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）`; };
export const fmtShort = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };

// 開発用: ?date=2027-01-23 で「今日」を差し替える
const devDate = new URLSearchParams(location.search).get('date');
export const today = () => (devDate && /^\d{4}-\d\d-\d\d$/.test(devDate) ? devDate : ymd());

export function examLabel(id) {
  if (!id) return '';
  if (id === 'R00S') return '見本';
  if (id === 'weak80') return '苦手80問';
  const m = /^R(\d\d)([HA])$/.exec(id);
  return m ? `令和${Number(m[1])}年度 ${m[2] === 'H' ? '春期' : '秋期'}` : id;
}

export function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

let toastTimer;
export function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
