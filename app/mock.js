// 模試：80 問を 150 分で通して解き、点数と分類ごとの弱点を出す
import { view, icon, zoomImage, ui } from './ui.js';
import { D } from './data.js';
import { st, save, local, applyAnswer, markDay } from './store.js';
import { esc, br, KANA, today, examLabel, nowSec, fmtDate } from './util.js';
import { labelOnly, questionBody } from './quiz.js';

const LIMIT = 150 * 60000;

function weakIds() {
  const seen = Object.entries(st.items).filter(([id]) => D.items.has(id));
  const score = ([, it]) => (it.ok || 0) / Math.max(1, it.seen || 1) + it.box * 0.15 + (it.last ? 0.3 : 0);
  return seen.sort((a, b) => score(a) - score(b)).slice(0, 80).map(([id]) => id).sort();
}
export function mockIds(id) {
  if (id === 'weak80') return weakIds();
  return [...D.items.values()].filter((it) => it.exam === id).sort((a, b) => a.no - b.no).map((it) => it.id);
}
export const mockAvailable = (id) => mockIds(id).length > 0;

export function openMock(id) {
  let run = local.get('mockRun');
  if (!run || run.id !== id) {
    const ids = mockIds(id);
    if (!ids.length) return intro(id);
    return intro(id, ids.length);
  }
  renderRun(run);
}

function intro(id, n = 0) {
  const r = st.mock[id];
  view(`<header class="phead"><h1>模試　${esc(examLabel(id))}</h1></header>
  <section class="card">
    ${n ? `<p>${n} 問を 150 分で通して解きます。途中で正誤は出ません。最後にまとめて採点し、分類ごとの弱点を出します。</p>
    <p class="mist small">途中でアプリを閉じても、続きから再開できます。時間は開始からの経過で数えます。</p>
    <button class="btn primary big" data-act="begin">はじめる</button>` : `<p>この回の問題データがまだありません。データが届くと、ここから解けます。</p>${D.real ? '' : '<button class="btn" data-act="sample">見本の問題で流れを試す</button>'}`}
  </section>
  ${r ? resultHtml(id, r) : ''}
  <a class="btn ghost wide" href="#/today">今日の画面へ</a>`, { tab: null });
  document.getElementById('view').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'begin') { const run = { id, ids: mockIds(id), ans: {}, i: 0, start: Date.now() }; local.set('mockRun', run); renderRun(run); }
    if (b.dataset.act === 'sample') { const run = { id: 'R00S', ids: [...D.items.keys()], ans: {}, i: 0, start: Date.now() }; local.set('mockRun', run); renderRun(run); }
  };
}

const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

function renderRun(run) {
  const id = run.ids[run.i];
  const it = D.items.get(id);
  if (!it) { run.i = 0; }
  const answered = Object.keys(run.ans).length;
  const v = view(`
  <div class="qtop mock">
    <button class="iconbtn" data-act="leave" aria-label="中断して戻る">${icon.close}</button>
    <span class="cnt">問 ${run.i + 1} / ${run.ids.length}</span>
    <b class="clock" id="mclock">--:--:--</b>
  </div>
  <article class="qcard${it.figOnly ? ' figonly' : ''}">
    <div class="qmeta"><span class="tag t-mock">模試</span><span class="catname">${esc(D.catMap[it.cat]?.name || '')}</span></div>
    ${questionBody(it)}
    <p class="src">${esc(it.src)}</p>
  </article>
  <div class="choices${labelOnly(it) ? ' grid2' : ''}">${it.choices.map((c, i) => `<button class="ch${run.ans[id] === i ? ' picked' : ''}" data-i="${i}" aria-label="${KANA[i]}" aria-pressed="${run.ans[id] === i}"><b>${KANA[i]}</b><span>${labelOnly(it) ? '' : br(c)}</span></button>`).join('')}</div>
  <div class="row gap mocknav">
    <button class="btn" data-act="prev" ${run.i === 0 ? 'disabled' : ''}>${icon.left}前へ</button>
    <button class="btn" data-act="grid">一覧（${answered}/${run.ids.length}）</button>
    <button class="btn" data-act="next" ${run.i === run.ids.length - 1 ? 'disabled' : ''}>次へ${icon.right}</button>
  </div>
  <button class="btn primary wide" data-act="submit">採点する</button>`, { cls: 'quiz', focus: false });

  const clock = () => {
    const el = document.getElementById('mclock'); if (!el) return;
    const left = LIMIT - (Date.now() - run.start);
    el.textContent = fmt(left);
    el.classList.toggle('over', left < 10 * 60000);
    if (left <= 0) { clearInterval(iv); grade(run, true); }
  };
  clock();
  const iv = setInterval(clock, 1000);
  ui.cleanup = () => clearInterval(iv);

  v.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const a = b.dataset.act;
    if (b.classList.contains('ch')) {
      run.ans[id] = Number(b.dataset.i); local.set('mockRun', run);
      v.querySelectorAll('.ch').forEach((x, k) => { x.classList.toggle('picked', k === run.ans[id]); x.setAttribute('aria-pressed', String(k === run.ans[id])); });
      if (run.i < run.ids.length - 1) setTimeout(() => { run.i += 1; local.set('mockRun', run); renderRun(run); }, 220);
      else v.querySelector('[data-act="grid"]').textContent = `一覧（${Object.keys(run.ans).length}/${run.ids.length}）`;
    } else if (a === 'prev' || a === 'next') { run.i += a === 'next' ? 1 : -1; local.set('mockRun', run); renderRun(run); }
    else if (a === 'zoom') zoomImage(b.dataset.src);
    else if (a === 'leave') { location.hash = '#/today'; }
    else if (a === 'grid') grid(run);
    else if (a === 'submit') {
      const left = run.ids.length - Object.keys(run.ans).length;
      if (!left || confirm(`まだ ${left} 問 答えていません。採点しますか。`)) grade(run);
    }
  };
}

function grid(run) {
  const v = document.getElementById('view');
  const g = document.createElement('div');
  g.className = 'sheet-wrap';
  g.innerHTML = `<div class="sheet"><h2 class="h3">一覧</h2><div class="mgrid">${run.ids.map((id, i) => `<button class="${run.ans[id] != null ? 'a' : ''}${i === run.i ? ' cur' : ''}" data-g="${i}">${i + 1}</button>`).join('')}</div><button class="btn ghost wide" data-close>閉じる</button></div>`;
  g.onclick = (e) => {
    const b = e.target.closest('button');
    if (e.target === g || b?.dataset.close != null) return g.remove();
    if (b?.dataset.g) { run.i = Number(b.dataset.g); local.set('mockRun', run); g.remove(); renderRun(run); }
  };
  v.append(g);
}

function grade(run, timeUp = false) {
  const t = nowSec();
  const byCat = {};
  let ok = 0;
  for (const id of run.ids) {
    const it = D.items.get(id); if (!it) continue;
    const a = run.ans[id];
    const good = a === it.ans;
    if (good) ok += 1;
    const c = (byCat[it.cat] = byCat[it.cat] || [0, 0]);
    c[1] += 1; if (good) c[0] += 1;
    if (a != null) applyAnswer(st, id, good, t);
  }
  const n = run.ids.length;
  const wrong = run.ids.filter((id) => run.ans[id] !== D.items.get(id)?.ans);
  st.mock[run.id] = { d: today(), ok, n, score: Math.round((ok / n) * 100), byCat, wrong, min: Math.round((Date.now() - run.start) / 60000), t };
  save();
  markDay('x', 1);
  local.del('mockRun');
  view(`<header class="phead"><h1>模試の結果</h1><p class="mist">${esc(examLabel(run.id))}${timeUp ? '　時間になりました' : ''}</p></header>
  ${resultHtml(run.id, st.mock[run.id], true)}
  <a class="btn primary big" href="#/today">今日の画面へ</a>`);
  document.getElementById('view').onclick = (e) => {
    const b = e.target.closest('[data-wrong]'); if (!b) return;
    b.nextElementSibling.hidden = !b.nextElementSibling.hidden;
  };
}

export function resultHtml(id, r, showWrong = false) {
  const cats = Object.entries(r.byCat || {}).map(([c, [ok, n]]) => ({ c, ok, n, p: Math.round((ok / n) * 100) })).sort((a, b) => a.p - b.p);
  const weak = cats.filter((x) => x.p < 60 && x.n >= 2).slice(0, 4);
  return `<section class="card result">
    <p class="big-num"><b>${r.score}</b><span> 点（${r.ok} / ${r.n}）</span></p>
    <p class="mist small">${esc(fmtDate(r.d))}・${r.min ?? '—'} 分・合格の目安は 60 点</p>
    ${weak.length ? `<p>弱いところ：${weak.map((x) => `<b>${esc(D.catMap[x.c]?.name || x.c)}</b>`).join('、')}</p>` : '<p>大きな弱点はありません。</p>'}
    <ul class="bars">${cats.map((x) => `<li><span>${esc(D.catMap[x.c]?.name || x.c)}</span><i style="--p:${x.p}%" class="${x.p < 60 ? 'low' : ''}"></i><b>${x.ok}/${x.n}</b></li>`).join('')}</ul>
  </section>
  ${showWrong && r.wrong?.length ? `<section class="card"><h2 class="h3">間違えた問題（${r.wrong.length}）</h2><p class="mist small">復習に入りました。明日から順に出てきます。</p>
  <ul class="wronglist">${r.wrong.map((wid) => { const it = D.items.get(wid); if (!it) return ''; return `<li><button class="rowbtn" data-wrong>問${it.no}　${esc(String(it.q).slice(0, 40))}…</button><div hidden class="exp"><p>正解 <b>${KANA[it.ans]}</b>　${br(it.exp?.one || '')}</p>${it.exp?.key ? `<p class="mist">${br(it.exp.key)}</p>` : ''}<p class="src">${esc(it.src)}</p></div></li>`; }).join('')}</ul></section>` : ''}`;
}
