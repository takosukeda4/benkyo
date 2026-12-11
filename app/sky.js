// 星図：分類ごとの星座。定着（box 3 以上）した問題が星として灯る
import { D } from './data.js';
import { st } from './store.js';
import { rng, hashStr, esc, today } from './util.js';

// 縦長（スマホ）と横長（PC）の 2 つの並べ方。どちらも 1 枚の夜空に収める
const MODES = {
  tall: { W: 1000, H: 1640, rows: [4, 3, 4, 3, 4, 3, 2], top: 140, step: 218, gap: 240, R: 66 },
  wide: { W: 1680, H: 1050, rows: [6, 6, 6, 5], top: 140, step: 238, gap: 270, R: 82 },
};
let W = 1000, H = 1420;
let layoutCache = null;
const isWide = () => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 900px) and (min-aspect-ratio: 5/4)').matches;

function centers(m) {
  const out = [];
  const r = rng(7);
  m.rows.forEach((n, row) => {
    const y = m.top + row * m.step;
    const x0 = m.W / 2 - ((n - 1) * m.gap) / 2 + (row % 2 && n === m.rows[0] ? m.gap / 4 : 0);
    for (let i = 0; i < n; i++) out.push([x0 + i * m.gap + (r() - 0.5) * 60, y + (r() - 0.5) * 50]);
  });
  return out;
}

// 星座の形（主な星）と、問題の数だけの星の場所
function figure(cat, cx, cy, slots, R = 82) {
  const r = rng(hashStr(cat));
  const m = 5 + Math.floor(r() * 3);
  const main = [];
  let a = r() * Math.PI * 2;
  let x = cx + (r() - 0.5) * 50, y = cy + (r() - 0.5) * 30;
  for (let i = 0; i < m; i++) {
    main.push([x, y]);
    for (let tries = 0; tries < 20; tries++) {
      const na = a + (r() - 0.5) * 2.4;
      const len = (34 + r() * 26) * (R / 82);
      const nx = x + Math.cos(na) * len, ny = y + Math.sin(na) * len * 0.8;
      if (Math.hypot(nx - cx, ny - cy) < R && main.every(([px, py]) => Math.hypot(px - nx, py - ny) > 26 * (R / 82))) { a = na; x = nx; y = ny; break; }
      if (tries === 19) { a += 1.2; }
    }
  }
  const edges = main.slice(1).map((_, i) => [i, i + 1]);
  if (m >= 6) edges.push([1 + Math.floor(r() * 2), m - 1 - Math.floor(r() * 2)].sort((p, q) => p - q));
  const pts = main.map(([px, py]) => [px, py, 1]);
  let guard = 0;
  while (pts.length < slots && guard < slots * 60) {
    guard++;
    const ang = r() * Math.PI * 2, rad = 16 + Math.sqrt(r()) * R;
    const px = cx + Math.cos(ang) * rad * 1.08, py = cy + Math.sin(ang) * rad * 0.9;
    const md = slots > 60 ? (R < 80 ? 5.5 : 6.5) : 8.5;
    if (pts.every(([qx, qy]) => Math.hypot(qx - px, qy - py) > md)) pts.push([px, py, 0]);
  }
  return { pts, edges: edges.filter(([p, q]) => p !== q) };
}

function layout(mode) {
  const m = MODES[mode];
  W = m.W; H = m.H;
  const cats = D.syllabus.categories;
  const key = mode + cats.map((c) => (D.byCat[c.id] || []).length).join(',');
  if (layoutCache && layoutCache.key === key) return layoutCache;
  const cs = centers(m);
  const cons = cats.map((c, i) => {
    const n = (D.byCat[c.id] || []).length;
    const slots = Math.max(n, 7);
    return { cat: c, cx: cs[i][0], cy: cs[i][1], n, R: m.R, ...figure(c.id, cs[i][0], cs[i][1], slots, m.R) };
  });
  const r = rng(42);
  const bg = Array.from({ length: 260 }, () => [r() * W, r() * H, r() < 0.12 ? 1.4 : r() < 0.5 ? 0.9 : 0.6, r()]);
  layoutCache = { key, cons, bg };
  return layoutCache;
}

export function catStats(cat) {
  const ids = D.byCat[cat] || [];
  let lit = 0, seen = 0, ok = 0, tried = 0, litToday = 0;
  const d = today();
  for (const id of ids) {
    const it = st.items[id];
    if (!it) continue;
    tried++; seen += it.seen || 0; ok += it.ok || 0;
    if (it.box >= 3) { lit++; if (it.lit === d) litToday++; }
  }
  return { total: ids.length, lit, tried, seen, ok, rate: seen ? Math.round((ok / seen) * 100) : null, litToday };
}
export function totals() {
  let lit = 0, total = 0;
  for (const c of D.syllabus.categories) { const s = catStats(c.id); lit += s.lit; total += s.total; }
  return { lit, total };
}

export function skySvg({ mini = false } = {}) {
  const mode = !mini && isWide() ? 'wide' : 'tall';
  const { cons, bg } = layout(mode);
  const parts = [];
  parts.push(`<svg class="sky ${mode}${mini ? ' mini' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="星図" xmlns="http://www.w3.org/2000/svg">
<defs>
 <radialGradient id="skyg" cx="50%" cy="35%" r="85%"><stop offset="0" stop-color="#1b2850"/><stop offset=".55" stop-color="#111a2e"/><stop offset="1" stop-color="#0a1020"/></radialGradient>
 <linearGradient id="milky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9a6ff" stop-opacity="0"/><stop offset=".45" stop-color="#b9a6ff" stop-opacity=".10"/><stop offset=".55" stop-color="#7cc4ff" stop-opacity=".09"/><stop offset="1" stop-color="#7cc4ff" stop-opacity="0"/></linearGradient>
 <radialGradient id="halo"><stop offset="0" stop-color="#ffe08a" stop-opacity=".55"/><stop offset=".35" stop-color="#ffe08a" stop-opacity=".16"/><stop offset="1" stop-color="#ffe08a" stop-opacity="0"/></radialGradient>
 <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="40"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#skyg)"/>
<g filter="url(#soft)" transform="scale(${(W / 1000).toFixed(3)} ${(H / 1420).toFixed(3)})"><path d="M-80 1180 C 220 900, 420 760, 560 600 S 900 260, 1080 140 L 1080 360 C 900 470, 700 640, 560 820 S 200 1240, -80 1420 Z" fill="url(#milky)"/></g>
<g class="bgstars">`);
  for (const [x, y, rr, t] of bg) parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr}" fill="#eef2f8" opacity="${(0.25 + t * 0.45).toFixed(2)}"${t > 0.86 ? ` class="tw" style="animation-delay:${(t * 9).toFixed(1)}s"` : ''}/>`);
  parts.push('</g>');
  const d = today();
  for (const c of cons) {
    const s = catStats(c.cat.id);
    const ids = D.byCat[c.cat.id] || [];
    // 灯った順（灯った日が早い順）に、主な星から埋める
    const litIds = ids.filter((id) => (st.items[id]?.box || 0) >= 3).sort((a, b) => ((st.items[a].lit || '') < (st.items[b].lit || '') ? -1 : 1));
    const nLit = Math.min(litIds.length, c.pts.length);
    const todayFrom = litIds.findIndex((id) => st.items[id].lit === d);
    parts.push(`<g class="con${nLit ? ' haslit' : ''}" data-cat="${c.cat.id}" tabindex="0" role="button" aria-label="${esc(c.cat.star)}（${esc(c.cat.name)}）定着 ${s.lit} / ${s.total}">`);
    parts.push(`<circle cx="${c.cx.toFixed(0)}" cy="${c.cy.toFixed(0)}" r="${c.R + 16}" fill="transparent" class="hit"/>`);
    for (const [p, q] of c.edges) {
      const on = p < nLit && q < nLit;
      const [x1, y1] = c.pts[p], [x2, y2] = c.pts[q];
      parts.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${on ? 'ln on' : 'ln'}"/>`);
    }
    c.pts.forEach(([x, y, main], i) => {
      const on = i < nLit;
      const isNew = on && todayFrom >= 0 && i >= todayFrom;
      if (on) parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${main ? 16 : 9}" fill="url(#halo)"${isNew ? ' class="newhalo"' : ''}/>`);
      const real = i < Math.max(c.n, 0) || main;
      parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on ? (main ? 4.6 : 2.6) : main ? 3 : 1.5}" class="${on ? 'st on' + (isNew ? ' new' : '') : real ? 'st' : 'st ghost'}"${on ? ` style="animation-delay:${((i * 1.7) % 6).toFixed(1)}s"` : ''}/>`);
    });
    if (!mini) {
      parts.push(`<text x="${c.cx.toFixed(0)}" y="${(c.cy + c.R + 32).toFixed(0)}" class="cname${s.lit ? ' lit' : ''}">${esc(c.cat.star)}</text>`);
      parts.push(`<text x="${c.cx.toFixed(0)}" y="${(c.cy + c.R + 56).toFixed(0)}" class="ccount">${s.total ? `${s.lit} / ${s.total}` : ''}</text>`);
    }
    parts.push('</g>');
  }
  parts.push('</svg>');
  return parts.join('');
}
