// 画面の差し替えと共通の部品
import { $, esc } from './util.js';
import { stop } from './speech.js';

export const ui = {
  // 画面の外から呼ぶ流れ（main.js が入れる）
  next: () => {},
  cleanup: null,
};

export function view(html, { tab = null, focus = true, cls = '' } = {}) {
  if (ui.cleanup) { try { ui.cleanup(); } catch { /* */ } ui.cleanup = null; }
  stop();
  const v = $('#view');
  v.className = 'view ' + cls;
  v.innerHTML = html;
  document.body.dataset.tab = tab || '';
  document.querySelectorAll('.nav a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  window.scrollTo(0, 0);
  if (focus) { const h = v.querySelector('h1,h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } }
  return v;
}

export const icon = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.3" fill="currentColor"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>',
  speak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.6 5.9 6.4.6-4.8 4.3 1.4 6.3L12 16.6 6.4 19.9l1.4-6.3L3 9.3l6.4-.6z" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/></svg>',
  zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15 15l5 5M8 10.5h5M10.5 8v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
};

export function zoomImage(src, alt = '図') {
  const o = document.createElement('div');
  o.className = 'zoom';
  o.setAttribute('role', 'dialog');
  o.setAttribute('aria-label', '図の拡大');
  o.innerHTML = `<div class="zoom-bar"><button class="btn ghost" data-z="-">小さく</button><button class="btn ghost" data-z="+">大きく</button><button class="btn" data-z="x">${icon.close}<span>閉じる</span></button></div><div class="zoom-area"><img src="${esc(src)}" alt="${esc(alt)}"></div>`;
  let scale = 1;
  const img = o.querySelector('img');
  const apply = () => { img.style.width = `${scale * 100}%`; };
  const close = () => { o.remove(); removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  o.addEventListener('click', (e) => {
    const b = e.target.closest('[data-z]');
    if (!b) return;
    if (b.dataset.z === 'x') close();
    else { scale = Math.min(4, Math.max(1, scale + (b.dataset.z === '+' ? 0.5 : -0.5))); apply(); }
  });
  addEventListener('keydown', key);
  document.body.append(o);
  o.querySelector('[data-z="x"]').focus();
}

export function sheet(html, { onClick } = {}) {
  const o = document.createElement('div');
  o.className = 'sheet-wrap';
  o.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}<button class="btn ghost wide" data-close>閉じる</button></div>`;
  const close = () => o.remove();
  o.addEventListener('click', (e) => {
    if (e.target === o || e.target.closest('[data-close]')) return close();
    onClick?.(e, close);
  });
  document.body.append(o);
  (o.querySelector('button') || o).focus();
  return close;
}
