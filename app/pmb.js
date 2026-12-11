// 科目B：その日の課題・タイマー・自己採点のメモ
import { view, icon, ui } from './ui.js';
import { D, planDay } from './data.js';
import { st, save, local, markDay } from './store.js';
import { esc, today, examLabel, nowSec, fmtDate, toast } from './util.js';

const IPA = 'https://www.ipa.go.jp/shiken/mondai-kaiotu/';
const fieldOf = (id) => D.syllabus.fieldsB.find((f) => f.id === id);
const choice = () => (st.settings.choiceB || D.syllabus.defaultChoiceB).slice(0, 4);
const reserved = () => D.syllabus.exams.mock;

function pmExams() {
  // 新しい回から
  const order = [...D.syllabus.exams.drill, ...D.syllabus.exams.mock];
  if (D.pm) return D.pm.exams.map((e) => e.id).sort((a, b) => order.indexOf(b) - order.indexOf(a));
  return [...D.syllabus.exams.drill].reverse();
}
const pmExam = (id) => D.pm?.exams.find((e) => e.id === id) || null;
function itemNo(exId, field) {
  const ex = pmExam(exId);
  const it = ex?.items?.find((x) => x.field === field);
  return { no: it?.no ?? fieldOf(field)?.no, title: it?.title || '' };
}
// その分野で、まだ解いていない一番新しい回（模試用の 3 回は通しの日まで取っておく）
function pickExam(field, d) {
  const all = pmExams();
  const pool = all.filter((x) => !reserved().includes(x)).concat(all.filter((x) => reserved().includes(x)));
  return pool.find((x) => !Object.entries(st.pm).some(([k, r]) => k === `${x}-${field}` && r.d < d)) || pool[0];
}
const doneCount = (field, d) => Object.entries(st.pm).filter(([k, r]) => k.endsWith('-' + field) && r.d < d).length;
function rotPick(fields, n, d) {
  return fields.map((f, i) => ({ f, i, c: doneCount(f, d) })).sort((a, b) => a.c - b.c || a.i - b.i).slice(0, n).map((x) => x.f);
}

// 今日の課題 [{key, ex, field, no, title, set}]
export function tasksFor(d = today()) {
  const p = planDay(d);
  const b = p?.b;
  if (!b) return { kind: null, tasks: [] };
  let fields = [];
  let set = null;
  if (typeof b === 'object' && b.set) { set = b.set; fields = ['B1', ...choice()]; }
  else if (/^B\d+$/.test(b)) fields = [b];
  else if (b === 'F') fields = rotPick(choice(), 1, d);
  else if (b === 'F2') fields = rotPick(choice(), 2, d);
  else if (b === 'rot') fields = rotPick(['B1', ...choice()], 1, d);
  else return { kind: b, tasks: [] };
  const tasks = fields.map((f) => { const ex = set || pickExam(f, d); const { no, title } = itemNo(ex, f); return { key: `${ex}-${f}`, ex, field: f, no, title, set: !!set }; });
  return { kind: set ? 'set' : 'do', tasks, set };
}
export function bSummary(d = today()) {
  const t = tasksFor(d);
  const text = (typeof t.kind === 'string' && D.plan.b[t.kind]) || '';
  if (!t.tasks.length) return t.kind ? { label: D.plan.b[t.kind] || '', done: !!st.days[d]?.b, tasks: [] } : null;
  const done = t.tasks.every((x) => st.pm[x.key]?.d === d);
  const label = t.set ? `${examLabel(t.set)} を 150 分で通し` : t.tasks.map((x) => `${fieldOf(x.field)?.name}（${examLabel(x.ex)} 問${x.no}）`).join('・');
  return { label: label || text, done, tasks: t.tasks };
}

function links(ex) {
  const e = pmExam(ex);
  if (e) return `<div class="links">${e.qs ? `<a class="btn small" href="${esc(e.qs)}" target="_blank" rel="noopener">問題 PDF</a>` : ''}${e.ans ? `<a class="btn small ghost" href="${esc(e.ans)}" target="_blank" rel="noopener">解答例</a>` : ''}${e.cmnt ? `<a class="btn small ghost" href="${esc(e.cmnt)}" target="_blank" rel="noopener">採点講評</a>` : ''}</div>`;
  return `<div class="links"><a class="btn small" href="${IPA}" target="_blank" rel="noopener">IPA の過去問ページ</a><span class="mist small">${esc(examLabel(ex))} の「午後」を開いてください</span></div>`;
}

// ---- タイマー（端末の中に開始時刻を置くので、画面を離れても続く） ----
const T0 = { acc: 0, at: null, lapAcc: 0, lapAt: null, lap: 1 };
const tget = () => ({ ...T0, ...local.get('timer', {}) });
const tset = (t) => local.set('timer', t);
const elapsed = (acc, at) => acc + (at ? Date.now() - at : 0);
const fmt = (ms) => { const neg = ms < 0; ms = Math.abs(ms); const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60; return `${neg ? '−' : ''}${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(ss).padStart(2, '0')}`; };

export function renderB() {
  const d = today();
  const p = planDay(d);
  const t = tasksFor(d);
  const hist = Object.entries(st.pm).sort((a, b) => (a[1].t < b[1].t ? 1 : -1)).slice(0, 12);
  const kindText = t.kind && D.plan.b[t.kind] ? D.plan.b[t.kind] : '';
  let body = '';
  if (t.tasks.length) {
    body = t.tasks.map((x) => {
      const r = st.pm[x.key];
      const f = fieldOf(x.field);
      return `<article class="card btask" data-key="${esc(x.key)}">
        <div class="row"><span class="tag t-b">${esc(f?.name || x.field)}${f?.required ? '（必須）' : ''}</span>${r?.d === d ? `<span class="done-mark">${icon.check}記録しました</span>` : ''}</div>
        <h3>${esc(examLabel(x.ex))} 午後 問${esc(x.no)}${x.title ? `「${esc(x.title)}」` : ''}</h3>
        ${links(x.ex)}
        <label class="field">自己採点（点）<input type="number" inputmode="numeric" min="0" max="100" step="1" name="score" value="${r?.score ?? ''}" placeholder="例 60"></label>
        <label class="field">メモ（できなかったところ・次に気をつけること）<textarea name="memo" rows="3" placeholder="例：設問2の字数が足りなかった">${esc(r?.memo || '')}</textarea></label>
        <button class="btn primary" data-act="save">記録する</button>
      </article>`;
    }).join('');
  } else if (t.kind === 'choose') {
    body = `<article class="card"><h3>${esc(kindText)}</h3><p>これまでの自己採点を見て、得点が安定している 4 分野を選びます。選び直しはいつでもできます。</p><a class="btn" href="#/settings">選ぶ 4 分野を決める</a></article>`;
  } else if (t.kind === 'review') {
    const last = [...D.plan.days].reverse().find((x) => x.date < d && x.b && typeof x.b === 'object');
    body = `<article class="card"><h3>${esc(kindText)}</h3>${last ? `<p>${esc(examLabel(last.b.set))} の解答例と採点講評を読みます。</p>${links(last.b.set)}` : '<p>前回の通しの解答例と採点講評を読みます。</p>' + links('')}
      <label class="field">気づいたこと<textarea name="rmemo" rows="3">${esc(st.pm[`review-${d}`]?.memo || '')}</textarea></label><button class="btn primary" data-act="rsave">読んだ</button></article>`;
  } else {
    body = `<article class="card"><p>今日の計画に科目B の課題はありません。解きたいときは、分野を選んで 1 問。</p>
      <div class="chips">${['B1', ...choice()].map((f) => `<button class="chip" data-act="adhoc" data-f="${f}">${esc(fieldOf(f)?.name)}</button>`).join('')}</div></article>`;
  }
  const tm = tget();
  const v = view(`
  <header class="phead"><h1>科目B</h1><p class="mist">${esc(fmtDate(d))}${kindText ? '　' + esc(kindText) : ''}</p></header>
  <section class="card timer" aria-label="タイマー">
    <div class="tm"><span class="lbl">全体 150 分</span><b id="tAll">--:--</b></div>
    <div class="tm"><span class="lbl">この問題 30 分（<span id="tLapN">${tm.lap}</span> 問目）</span><b id="tLap">--:--</b></div>
    <div class="row gap"><button class="btn primary" data-act="tstart">${tm.at ? '止める' : 'はじめる'}</button><button class="btn" data-act="tlap">次の問題へ</button><button class="btn ghost" data-act="treset">もどす</button></div>
  </section>
  <div id="btasks">${body}</div>
  ${hist.some(([k]) => !k.startsWith('review-')) ? `<section class="card"><h2 class="h3">これまでの記録</h2><ul class="hist">${hist.filter(([k]) => !k.startsWith('review-')).map(([k, r]) => { const [ex, f] = k.split('-'); return `<li><span>${esc(r.d.slice(5).replace('-', '/'))}</span><span>${esc(fieldOf(f)?.name || f)}</span><span class="mist">${esc(examLabel(ex))}</span><b>${r.score ?? '—'}${r.score != null ? '点' : ''}</b></li>`; }).join('')}</ul></section>` : ''}
  <p class="mist small">選ぶ 4 分野：${choice().map((f) => esc(fieldOf(f)?.name)).join('・')}（<a href="#/settings">変える</a>）</p>
  `, { tab: 'b' });

  const tick = () => {
    const s = tget();
    const all = 150 * 60000 - elapsed(s.acc, s.at);
    const lap = 30 * 60000 - elapsed(s.lapAcc, s.lapAt);
    const a = document.getElementById('tAll'), l = document.getElementById('tLap');
    if (!a) return;
    a.textContent = fmt(all); l.textContent = fmt(lap);
    a.classList.toggle('over', all < 0); l.classList.toggle('over', lap < 0);
  };
  tick();
  const iv = setInterval(tick, 1000);
  ui.cleanup = () => clearInterval(iv);

  v.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = b.dataset.act;
    const s = tget();
    if (a === 'tstart') {
      if (s.at) { s.acc = elapsed(s.acc, s.at); s.lapAcc = elapsed(s.lapAcc, s.lapAt); s.at = null; s.lapAt = null; b.textContent = 'はじめる'; }
      else { s.at = Date.now(); s.lapAt = Date.now(); b.textContent = '止める'; }
      tset(s); tick();
    } else if (a === 'tlap') { s.lapAcc = 0; s.lapAt = s.at ? Date.now() : null; s.lap += 1; tset(s); document.getElementById('tLapN').textContent = s.lap; tick(); }
    else if (a === 'treset') { tset({ ...T0 }); v.querySelector('[data-act="tstart"]').textContent = 'はじめる'; document.getElementById('tLapN').textContent = 1; tick(); }
    else if (a === 'save') {
      const card = b.closest('.btask');
      const key = card.dataset.key;
      const raw = card.querySelector('[name="score"]').value;
      const score = raw === '' ? null : Math.max(0, Math.min(100, Number(raw)));
      st.pm[key] = { d, score, memo: card.querySelector('[name="memo"]').value.trim(), min: Math.round(elapsed(s.lapAcc, s.lapAt) / 60000) || null, t: nowSec() };
      save();
      markDay('b', 1);
      toast('記録しました');
      renderB();
    } else if (a === 'rsave') {
      st.pm[`review-${d}`] = { d, memo: v.querySelector('[name="rmemo"]').value.trim(), t: nowSec() };
      save(); markDay('b', 1); toast('記録しました'); location.hash = '#/today';
    } else if (a === 'adhoc') {
      const f = b.dataset.f; const ex = pickExam(f, d); const { no, title } = itemNo(ex, f);
      const box = document.getElementById('btasks');
      box.innerHTML = `<article class="card btask" data-key="${esc(`${ex}-${f}`)}"><div class="row"><span class="tag t-b">${esc(fieldOf(f)?.name)}</span></div><h3>${esc(examLabel(ex))} 午後 問${esc(no)}${title ? `「${esc(title)}」` : ''}</h3>${links(ex)}
        <label class="field">自己採点（点）<input type="number" inputmode="numeric" min="0" max="100" name="score" placeholder="例 60"></label><label class="field">メモ<textarea name="memo" rows="3"></textarea></label><button class="btn primary" data-act="save">記録する</button></article>`;
    }
  };
  return p;
}
