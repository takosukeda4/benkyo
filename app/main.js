// 星の書斎：起動・画面の切り替え・今日の流れ
import { $, esc, today, fmtDate, fmtShort, diffDays, parseYmd, examLabel, toast, ymd } from './util.js';
import { D, loadCore, loadItems, planDay, phaseOf, newCandidates, warmImages } from './data.js';
import { initStore, st, save, setSetting, dueIds, newToday, streakInfo, studied, storageOK, local, replaceState, merge } from './store.js';
import { view, icon, ui, sheet } from './ui.js';
import { startQuiz, summaryHtml } from './quiz.js';
import { openLesson } from './lesson.js';
import { renderB, bSummary } from './pmb.js';
import { openMock, mockAvailable } from './mock.js';
import { skySvg, catStats, totals } from './sky.js';
import { canSpeak, speakParts, stop } from './speech.js';
import { CREDIT, useRec, peekVoice, voiceFor, sayLines, warmVoice } from './voice.js';
import { syncConf, syncReady, syncNow, createGist, initAutoSync } from './sync.js';

// ---------- 今日の中身 ----------
function newTarget(d = today()) {
  const p = planDay(d);
  if (!p) return 0;
  const n = st.settings.newQ > 0 && p.newQ > 0 ? st.settings.newQ : p.newQ;
  return Math.max(0, n - newToday(d));
}
function lessonsToday(d = today()) { return (planDay(d)?.lessons || []).filter((l) => !st.lessons[l]); }
function mockToday(d = today()) {
  // 計画の模試の日から 7 日のうちに、まだ解いていない回
  const m = D.plan.days.filter((x) => x.mock && x.date <= d && diffDays(x.date, d) <= 7 && !st.mock[x.mock]).pop();
  return m ? m.mock : null;
}
function menu(d = today()) {
  const due = dueIds(d).filter((id) => D.items.has(id));
  const les = lessonsToday(d);
  const nt = newTarget(d);
  const cands = nt ? newCandidates(planDay(d)?.cats, d) : [];
  const nNew = Math.min(nt, cands.length);
  const mk = mockToday(d);
  const b = bSummary(d);
  return { due, les, nNew, cands, mk, b };
}

// 「はじめる」：復習 → レッスン → 新しい問題 → 模試 → 科目B の順に、まだのものへ
function nextStep() {
  const d = today();
  const m = menu(d);
  if (m.due.length) return startQuiz({ list: m.due.map((id) => ({ id, type: 'review' })), title: '復習', onDone: (r) => interlude(r) });
  if (m.les.length) return openLesson(m.les[0], { onDone: (r) => (r.quit ? go('#/today') : interlude(null, `レッスンをおえました`)) });
  if (m.nNew) return startQuiz({ list: m.cands.slice(0, m.nNew).map((id) => ({ id, type: 'new' })), title: '新しい問題', onDone: (r) => interlude(r) });
  if (m.mk && mockAvailable(m.mk)) return openMock(m.mk);
  if (m.b && !m.b.done) { location.hash = '#/b'; return; }
  return allDone();
}
ui.next = nextStep;

function nextLabel() {
  const m = menu();
  if (m.due.length) return `次：復習 ${m.due.length} 問`;
  if (m.les.length) return `次：レッスン「${D.lessonMeta[m.les[0]]?.title || m.les[0]}」`;
  if (m.nNew) return `次：新しい問題 ${m.nNew} 問`;
  if (m.mk && mockAvailable(m.mk)) return `次：模試 ${examLabel(m.mk)}`;
  if (m.b && !m.b.done) return '次：科目B の課題';
  return null;
}
function interlude(r, title) {
  if (r && r.quit && r.n === 0) return go('#/today');
  const nl = nextLabel();
  const v = view(r ? summaryHtml(r, nl || '今日の分はおわりです') : `<section class="card summary"><h1>${esc(title)}</h1><p class="mist">${nl ? 'この調子で、次へ進みましょう。' : '今日の分はおわりです。'}</p></section>${nl ? `<button class="btn primary big" data-act="flow">${esc(nl)}</button>` : '<button class="btn primary big" data-act="flow">今日のまとめへ</button>'}<a class="btn ghost wide" href="#/today">今日の画面へ</a>`);
  v.onclick = (e) => { if (e.target.closest('[data-act="flow"]')) nextStep(); };
}
function allDone() {
  const tt = totals();
  const prevLes = D.syllabus.lessons.find((l) => !st.lessons[l.id] && D.plan.days.some((x) => x.date < today() && x.lessons.includes(l.id)));
  const v = view(`<section class="card summary done">
    <div class="moon">${icon.moon}</div>
    <h1>今日の分はおわりました</h1>
    <p class="mist">灯った星は ${tt.lit} つ。ゆっくり休んでください。</p>
  </section>
  <a class="btn primary big" href="#/sky">星図を見る</a>
  <button class="btn wide" data-act="more">もう少し解く（10 問）</button>
  ${prevLes ? `<button class="btn ghost wide" data-act="les" data-id="${prevLes.id}">まだのレッスン「${esc(prevLes.title)}」</button>` : ''}
  <a class="btn ghost wide" href="#/today">今日の画面へ</a>`);
  v.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'more') extra();
    if (b.dataset.act === 'les') openLesson(b.dataset.id, { onDone: () => go('#/today') });
  };
}
function extra(cat = null) {
  const d = today();
  const cats = cat ? [cat] : planDay(d)?.cats?.length ? planDay(d).cats : ['*'];
  let ids = newCandidates(cats, d);
  if (cat) ids = ids.filter((id) => D.items.get(id)?.cat === cat);
  const list = ids.slice(0, 10).map((id) => ({ id, type: 'new' }));
  if (list.length < 10) {
    // 解いたことのある問題から、弱いものを
    const pool = (cat ? D.byCat[cat] || [] : [...D.items.keys()]).filter((id) => st.items[id] && !list.some((x) => x.id === id));
    pool.sort((a, b) => st.items[a].box - st.items[b].box || st.items[a].due.localeCompare(st.items[b].due));
    list.push(...pool.slice(0, 10 - list.length).map((id) => ({ id, type: 'practice' })));
  }
  if (!list.length) { toast('いま解ける問題はありません'); return; }
  // 練習でも、まだ解いていない問題の答えは記録する（新しい問題として星に向かう）
  startQuiz({ list, title: '練習', onDone: (r) => interlude(r) });
}

// 今日のメニューに入る問とレッスンの声（つむぎの録音）を、空いた時間に取っておく
function warmToday() {
  try {
    const d = today();
    const m = menu(d);
    const tiredN = st.settings.tiredQ || 3;
    const ids = [...m.due, ...m.cands.slice(0, Math.max(m.nNew, tiredN))];
    warmVoice([...new Set(ids)].map((id) => D.items.get(id)), m.les);
  } catch { /* */ }
}

// ---------- おつかれモード ----------
function tired() {
  const n = st.settings.tiredQ || D.plan.tired.minQ || 3;
  const close = sheet(`<h2 class="h3">${icon.moon} おつかれモード</h2>
    <p class="mist">${esc(D.plan.tired.text)}。どちらでも今日の 1 日に数えます。</p>
    <button class="btn primary big" data-t="q">${n} 問だけ解く</button>
    ${canSpeak || useRec() ? '<button class="btn big" data-t="listen">聞くだけ（読み上げ）</button>' : ''}`, {
    onClick: (e, cl) => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      cl();
      if (b.dataset.t === 'q') {
        const d = today();
        const due = dueIds(d).filter((id) => D.items.has(id)).map((id) => ({ id, type: 'review' }));
        const nw = newCandidates(planDay(d)?.cats || ['*'], d).map((id) => ({ id, type: 'new' }));
        const list = [...due, ...nw].slice(0, n);
        startQuiz({ list, tired: true, title: 'おつかれモード', onDone: (r) => tiredDone(r) });
      } else listenMenu();
    },
  });
  return close;
}
function tiredDone(r) {
  const v = view(`<section class="card summary"><div class="moon">${icon.moon}</div><h1>今日はこれで十分です</h1>
  ${r.n ? `<p class="big-num"><b>${r.ok}</b><span> / ${r.n} 正解</span></p>` : ''}
  <p class="mist">1 日として数えました。ゆっくり休んでください。</p></section>
  <a class="btn primary big" href="#/sky">星図を眺める</a><a class="btn ghost wide" href="#/today">今日の画面へ</a>`);
  return v;
}
async function listenMenu() {
  const d = today();
  const p = planDay(d);
  const cand = [...(p?.lessons || []), ...Object.entries(st.lessons).sort((a, b) => (a[1] < b[1] ? 1 : -1)).map(([k]) => k)];
  const lid = cand[0] || D.syllabus.lessons.find((l) => !st.lessons[l.id])?.id;
  const recent = Object.entries(st.items).filter(([id]) => D.items.get(id)?.exp?.key).sort((a, b) => (a[1].last - b[1].last) || (b[1].t - a[1].t)).slice(0, 12);
  recent.forEach(([id]) => voiceFor(D.items.get(id))); // つむぎの声のデータを先に読んでおく
  const v = view(`<header class="phead"><h1>聞くだけ</h1><p class="mist">目を閉じて聞いても大丈夫です。速さは設定で変えられます。</p></header>
  ${lid ? `<button class="btn primary big" data-l="${lid}">${icon.speak}レッスン「${esc(D.lessonMeta[lid]?.title || lid)}」を聞く</button>` : ''}
  <button class="btn big" data-k="1" ${recent.length ? '' : 'disabled'}>${icon.speak}覚えることを聞く（${recent.length} 個）</button>
  <ol class="keylist">${recent.map(([id]) => `<li>${esc(D.items.get(id).exp.key)}</li>`).join('')}</ol>
  <a class="btn ghost wide" href="#/today">今日の画面へ</a>`, { cls: 'listen' });
  v.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.l) openLesson(b.dataset.l, { listen: true, onDone: () => tiredDone({ n: 0 }) });
    if (b.dataset.k) {
      if (b.classList.contains('on')) { stop(); b.classList.remove('on'); return; }
      b.classList.add('on');
      const lis = [...v.querySelectorAll('.keylist li')];
      // 声のデータがある問はつむぎの録音（覚えどころ → ひとこと）、無い問は端末の読み上げ
      const lines = recent.flatMap(([id], i) => {
        const it = D.items.get(id);
        const onStart = () => { lis.forEach((x, k) => x.classList.toggle('on', k === i)); };
        const vv = peekVoice(it);
        if (vv?.key) return [{ text: vv.key, url: vv.url('k'), onStart }, ...(vv.one ? [{ text: vv.one, url: vv.url('o') }] : [])];
        return [{ text: `${it.exp.key}。${it.exp.one || ''}`, onStart }];
      });
      sayLines(lines, { onEnd: (full) => { b.classList.remove('on'); if (full) { const dd = (st.days[d] = st.days[d] || {}); dd.m = (dd.m || 0) + 1; dd.tired = 1; save(); tiredDone({ n: 0 }); } } });
    }
  };
}

// ---------- 画面：今日 ----------
function countdown(label, date, win) {
  const n = diffDays(today(), date);
  return `<div class="cd"><span class="lbl">${label}</span><b>${n > 0 ? n : n === 0 ? '今日' : '—'}</b>${n > 0 ? '<span class="u">日</span>' : ''}<span class="sub">${esc(fmtShort(date))}${win ? `（期間 ${esc(fmtShort(win[0]))}〜${esc(fmtShort(win[1]))}）` : ''}</span></div>`;
}
function renderToday() {
  const d = today();
  const p = planDay(d);
  const m = menu(d);
  const si = streakInfo(d);
  const tt = totals();
  const ph = p ? phaseOf(p.phase) : null;
  const note = p?.note || ph?.goal || '';
  const rows = [];
  rows.push({ k: '復習', v: m.due.length ? `${m.due.length} 問` : 'なし', done: !m.due.length && (st.days[d]?.q || 0) > 0, off: !m.due.length });
  const les = p?.lessons || [];
  if (les.length) rows.push({ k: 'レッスン', v: les.map((l) => `${D.lessonMeta[l]?.title || l}`).join('・'), done: !m.les.length });
  if (p?.newQ) rows.push({ k: '新しい問題', v: m.nNew ? `${m.nNew} 問　<span class="mist">${esc(p.cats.includes('*') ? '全分野' : p.cats.map((c) => D.catMap[c]?.name || c).join('・'))}</span>` : (newToday(d) ? `${newToday(d)} 問 解きました` : 'いま出せる問題がありません'), done: !m.nNew && newToday(d) > 0, raw: true });
  if (p?.mock) rows.push({ k: '模試', v: examLabel(p.mock), done: !!st.mock[p.mock] });
  else if (m.mk) rows.push({ k: '模試', v: `${examLabel(m.mk)}（まだ）`, done: false });
  if (m.b) rows.push({ k: '科目B', v: m.b.label, done: m.b.done });
  if (p?.exam) rows.unshift({ k: '受験', v: `科目${p.exam}`, done: false });
  const allDoneNow = !nextLabel();
  const started = (st.days[d] && studied(st.days[d]));
  const hr = new Date().getHours();
  const hello = hr < 5 ? 'こんばんは' : hr < 11 ? 'おはようございます' : hr < 18 ? 'こんにちは' : 'こんばんは';
  const v = view(`
  <header class="today-head">
    <p class="date">${esc(fmtDate(d))}<span class="mist">　${esc(hello)}</span></p>
    <div class="cds">${countdown('科目A まで', st.settings.examA, D.plan.windowA)}${countdown('科目B まで', st.settings.examB, D.plan.windowB)}</div>
  </header>
  ${note ? `<p class="note-line">${ph ? `<span class="phase">${esc(ph.name)}</span>` : ''}${esc(note)}</p>` : ''}
  <section class="card menu" aria-label="今日のメニュー">
    <h1 class="h3">今日のメニュー</h1>
    <ul>${rows.map((r) => `<li class="${r.done ? 'done' : ''}${r.off ? ' off' : ''}"><span class="k">${r.k}</span><span class="v">${r.raw ? r.v : esc(r.v)}</span><span class="ck" aria-label="${r.done ? 'おわり' : ''}">${r.done ? icon.check : ''}</span></li>`).join('')}</ul>
  </section>
  <button class="btn primary huge" data-act="start">${allDoneNow ? `${icon.check}今日の分はおわりました` : started ? 'つづける' : 'はじめる'}</button>
  ${allDoneNow ? '' : `<p class="nextl mist">${esc(nextLabel() || '')}</p>`}
  <button class="btn tired wide" data-act="tired">${icon.moon}おつかれモード<span class="mist">（${st.settings.tiredQ || 3} 問か、聞くだけ）</span></button>
  <a class="card skyprev" href="#/sky" aria-label="星図を見る">
    <div class="mini">${skySvg({ mini: true })}</div>
    <div class="txt"><b>${tt.lit}</b><span> / ${tt.total} の星が灯っています</span><br><span class="mist small">${si.total ? `勉強した日 ${si.total} 日・連続 ${si.streak} 日` : '最初の星を灯しにいきましょう'}</span></div>
  </a>
  ${!D.real ? '<p class="mist small center">いまは見本の 3 問で動いています。過去問のデータが届くと自動で切り替わります。</p>' : ''}
  `, { tab: 'today' });
  v.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'start') nextStep();
    if (b.dataset.act === 'tired') tired();
  };
}

// ---------- 画面：星図 ----------
function renderSky() {
  const tt = totals();
  const v = view(`<header class="phead sky-head"><h1>星図</h1><p class="mist">定着した問題（3 回続けて正解）が星になって灯ります。　<b class="star-c">${tt.lit}</b> / ${tt.total}</p></header>
  <div class="skywrap">${skySvg()}</div>
  <p class="mist small center">星座を押すと、その分類の正答率と定着の数が見られます。</p>`, { tab: 'sky', cls: 'skyview' });
  const open = (cat) => {
    const c = D.catMap[cat]; const s = catStats(cat);
    sheet(`<p class="mist small">${esc(D.syllabus.groups[c.group])}</p><h2 class="h3">${esc(c.star)}<span class="mist">　${esc(c.name)}</span></h2>
      <div class="stats3"><div><b>${s.lit}</b><span>定着 / ${s.total}</span></div><div><b>${s.rate == null ? '—' : s.rate + '%'}</b><span>正答率</span></div><div><b>${s.tried}</b><span>解いた問題</span></div></div>
      ${s.litToday ? `<p class="lit-msg">${icon.star}今日 ${s.litToday} つ灯りました</p>` : ''}
      <button class="btn primary wide" data-cat="${cat}">この分類を 10 問解く</button>`, { onClick: (e, cl) => { const b = e.target.closest('[data-cat]'); if (b) { cl(); extra(b.dataset.cat); } } });
  };
  // 画面の向きや幅が変わったら、縦長・横長の並べ方を描き直す
  const mq = matchMedia('(min-width: 900px) and (min-aspect-ratio: 5/4)');
  const redraw = () => { const w = v.querySelector('.skywrap'); if (w) w.innerHTML = skySvg(); };
  mq.addEventListener('change', redraw);
  ui.cleanup = () => mq.removeEventListener('change', redraw);
  v.onclick = (e) => { const g = e.target.closest('.con'); if (g) open(g.dataset.cat); };
  v.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.con')) { e.preventDefault(); open(e.target.closest('.con').dataset.cat); } };
}

// ---------- 画面：記録 ----------
let calMonth = null;
function renderLog() {
  const d = today();
  const si = streakInfo(d);
  const rests = new Set(si.rests);
  calMonth = calMonth || d.slice(0, 7);
  const [y, mo] = calMonth.split('-').map(Number);
  const first = new Date(y, mo - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const nDays = new Date(y, mo, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="c empty"></span>');
  const plans = Object.fromEntries(D.plan.days.map((x) => [x.date, x]));
  for (let i = 1; i <= nDays; i++) {
    const ds = `${calMonth}-${String(i).padStart(2, '0')}`;
    const dd = st.days[ds];
    const on = studied(dd);
    const pl = plans[ds];
    const cls = ['c', on ? 'on' : '', rests.has(ds) ? 'rest' : '', ds === d ? 'today' : '', pl?.exam ? 'exam' : '', pl?.mock ? 'mockd' : ''].filter(Boolean).join(' ');
    const lvl = on ? Math.min(3, 1 + Math.floor(((dd.q || 0) + (dd.l || 0) * 10) / 15)) : 0;
    cells.push(`<span class="${cls}" data-l="${lvl}" title="${esc(ds)}${on ? ` ${dd.q || 0}問` : ''}${rests.has(ds) ? ' 休みの札' : ''}"><i>${i}</i>${on ? `<em>${icon.star}</em>` : rests.has(ds) ? '<em class="fuda">札</em>' : pl?.exam ? `<em class="ex">${pl.exam}</em>` : ''}</span>`);
  }
  let q = 0, ok = 0, lit = 0;
  for (const it of Object.values(st.items)) { q += it.seen || 0; ok += it.ok || 0; if (it.box >= 3) lit++; }
  const lesDone = Object.keys(st.lessons).length;
  const mocks = [...new Set([...D.syllabus.exams.mock, 'weak80'])];
  const v = view(`<header class="phead"><h1>記録</h1></header>
  <section class="card streak">
    <div class="stats3">
      <div><b>${si.total}</b><span>勉強した日</span></div>
      <div><b>${si.streak}</b><span>連続（日）</span></div>
      <div><b>${si.ticketsLeft}</b><span>今週の休みの札</span></div>
    </div>
    <p class="mist small">${si.todayDone ? '今日の分も数えました。' : si.total ? '今日は、3 問か聞くだけでも 1 日に数えます。' : '最初の 1 日を灯しましょう。'}休みの札は週に 2 枚。使っても連続は消えません。</p>
  </section>
  <section class="card cal">
    <div class="row between"><button class="iconbtn" data-m="-1" aria-label="前の月">${icon.left}</button><h2 class="h3">${y}年${mo}月</h2><button class="iconbtn" data-m="1" aria-label="次の月">${icon.right}</button></div>
    <div class="grid wk">${'月火水木金土日'.split('').map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="grid">${cells.join('')}</div>
    <p class="legend mist small"><span><em class="lg-on">${icon.star}</em>勉強した日</span><span><em class="fuda">札</em>休みの札</span><span><em class="ex">A</em>受験日</span></p>
  </section>
  <section class="card">
    <div class="stats3">
      <div><b>${q}</b><span>解いた回数</span></div>
      <div><b>${q ? Math.round((ok / q) * 100) + '%' : '—'}</b><span>正答率</span></div>
      <div><b>${lit}</b><span>定着</span></div>
    </div>
  </section>
  <section class="card">
    <h2 class="h3">模試</h2>
    <ul class="rows">${mocks.map((mid) => { const r = st.mock[mid]; const md = D.mockDates[mid]; return `<li><span>${esc(examLabel(mid))}<span class="mist small">　${md ? esc(fmtShort(md)) : ''}</span></span>${r ? `<b>${r.score} 点</b>` : ''}<a class="btn small ${md && md <= d ? '' : 'ghost'}" href="#/mock/${mid}">${r ? '結果' : md && md <= d ? '解く' : '見る'}</a></li>`; }).join('')}</ul>
  </section>
  <section class="card">
    <h2 class="h3">レッスン　<span class="mist">${lesDone} / ${D.syllabus.lessons.length}</span></h2>
    <ul class="lessons">${D.syllabus.lessons.map((l) => `<li><a href="#/lesson/${l.id}" class="${st.lessons[l.id] ? 'done' : ''}"><span class="mist">${l.id}</span>${esc(l.title)}${st.lessons[l.id] ? `<span class="ck">${icon.check}</span>` : ''}</a></li>`).join('')}</ul>
  </section>`, { tab: 'log' });
  v.onclick = (e) => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    const dt = parseYmd(calMonth + '-01'); dt.setMonth(dt.getMonth() + Number(b.dataset.m));
    calMonth = ymd(dt).slice(0, 7); renderLog();
  };
}

// ---------- 画面：設定 ----------
function renderSettings() {
  const s = st.settings;
  const sc = syncConf();
  const at = local.get('syncAt', 0);
  const err = local.get('syncErr', '');
  const fields = D.syllabus.fieldsB.filter((f) => !f.required);
  const ch = s.choiceB || D.syllabus.defaultChoiceB;
  const v = view(`<header class="phead"><h1>設定</h1></header>
  <form class="card form" id="fset">
    <h2 class="h3">受験日</h2>
    <div class="row2">
      <label class="field">科目A<input type="date" name="examA" value="${esc(s.examA)}" min="${D.plan.windowA[0]}" max="${D.plan.windowA[1]}"></label>
      <label class="field">科目B<input type="date" name="examB" value="${esc(s.examB)}" min="${D.plan.windowB[0]}" max="${D.plan.windowB[1]}"></label>
    </div>
    <p class="mist small">予約した日に合わせてください。復習の間隔は科目A の 2 日前までに収まります。</p>
    <h2 class="h3">1 日の量</h2>
    <label class="field">新しい問題の数<select name="newQ">${[0, 5, 10, 15, 20, 25, 30, 40].map((n) => `<option value="${n}" ${Number(s.newQ) === n ? 'selected' : ''}>${n ? n + ' 問' : '計画どおり'}</option>`).join('')}</select></label>
    <label class="field">おつかれモードの問題数<select name="tiredQ">${[1, 2, 3, 5].map((n) => `<option value="${n}" ${Number(s.tiredQ) === n ? 'selected' : ''}>${n} 問</option>`).join('')}</select></label>
    <label class="field">声<select name="voice"><option value="tsumugi" ${useRec() ? 'selected' : ''}>つむぎ（録音）</option><option value="device" ${useRec() ? '' : 'selected'}>この端末の読み上げ</option></select></label>
    <p class="mist small">録音がまだ無い問題は、この端末の読み上げで読みます。</p>
    <label class="field"><span>読み上げの速さ　<b id="rateV">${Number(s.rate).toFixed(1)}</b> 倍</span><input type="range" name="rate" min="0.6" max="1.8" step="0.1" value="${esc(s.rate)}"></label>
    ${canSpeak ? '<button type="button" class="btn small ghost" data-act="try">試しに聞く</button>' : '<p class="mist small">この端末では読み上げが使えません。</p>'}
    <h2 class="h3">動画で見る</h2>
    <label class="chk"><input type="checkbox" name="vAuto" ${s.vAuto ? 'checked' : ''}><span>答えたあと、解説を動画で始める</span></label>
    <p class="mist small">解説をひとかたまりずつ、大きな字と声で流します。解説の上の「動画で見る」からも始められます。</p>
    <h2 class="h3">科目B で選ぶ 4 分野</h2>
    <p class="mist small">情報セキュリティ（必須）のほかに 4 つ。</p>
    <div class="checks">${fields.map((f) => `<label class="chk"><input type="checkbox" name="choiceB" value="${f.id}" ${ch.includes(f.id) ? 'checked' : ''}><span>${esc(f.name)}</span></label>`).join('')}</div>
    <p class="mist small" id="chMsg"></p>
  </form>

  <section class="card form" id="sync">
    <h2 class="h3">同期（PC とスマホの記録をそろえる）</h2>
    <p class="small">GitHub の秘密の gist に記録（progress.json）を置き、両方の端末から読み書きします。token はこの端末の中だけに置きます。</p>
    <details class="howto"><summary>token の作り方</summary><ol class="small">
      <li>GitHub にログインし、Settings → Developer settings → Personal access tokens → <b>Fine-grained tokens</b> → Generate new token。</li>
      <li>名前は「星の書斎」など。期限は試験が終わるまで（例 120 日）。</li>
      <li>Repository access は「Public repositories」のままで構いません。</li>
      <li>Permissions の <b>Account permissions → Gists</b> を <b>Read and write</b> にします。ほかは付けません。</li>
      <li>Generate token で出た文字（github_pat_…）を下に貼ります。</li>
      <li>1 台目では「gist を作る」を押し、表示された gist の id をもう 1 台に貼ります。2 台目は token と id を貼って「今すぐそろえる」。</li>
    </ol></details>
    <label class="field">token<input type="password" name="token" autocomplete="off" value="${esc(sc.token)}" placeholder="github_pat_…"></label>
    <label class="field">gist の id<input type="text" name="gist" autocomplete="off" value="${esc(sc.gist)}" placeholder="例 3f2a…（32 文字）"></label>
    <div class="row gap wrap"><button class="btn primary" data-act="sync">今すぐそろえる</button><button class="btn" data-act="mkgist">gist を作る</button><button class="btn ghost" data-act="forget">この端末から消す</button></div>
    <p class="small ${err ? 'err' : 'mist'}" id="syncMsg">${err ? esc(err) : at ? `最後にそろえた時刻：${new Date(at * 1000).toLocaleString('ja-JP')}` : 'まだそろえていません。'}</p>
  </section>

  <section class="card form">
    <h2 class="h3">控え</h2>
    <div class="row gap wrap"><button class="btn" data-act="export">記録をファイルに書き出す</button><label class="btn ghost filebtn">ファイルから読み込む<input type="file" accept="application/json" data-act="import" hidden></label></div>
    ${storageOK ? '' : '<p class="err small">この端末では保存が使えません。閉じると記録が消えます。同期か書き出しを使ってください。</p>'}
  </section>
  <p class="mist small center">出典：IPA 応用情報技術者試験 過去問題（各問題に記載）。声：${esc(CREDIT)}。データは content/ を読みます。</p>`, { tab: 'settings' });

  const f = v.querySelector('#fset');
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'choiceB') {
      const picked = [...f.querySelectorAll('[name="choiceB"]:checked')].map((x) => x.value);
      if (picked.length > 4) { t.checked = false; $('#chMsg').textContent = '選べるのは 4 つまでです。'; return; }
      $('#chMsg').textContent = picked.length < 4 ? `あと ${4 - picked.length} つ選んでください。` : '';
      if (picked.length === 4) setSetting('choiceB', picked);
      return;
    }
    if (t.name === 'examA' || t.name === 'examB') { if (t.value) setSetting(t.name, t.value); }
    else if (t.name === 'newQ' || t.name === 'tiredQ') setSetting(t.name, Number(t.value));
    else if (t.name === 'rate') setSetting('rate', Number(t.value));
    else if (t.name === 'voice') { setSetting('voice', t.value === 'device' ? 'device' : 'tsumugi'); if (useRec()) warmToday(); }
    else if (t.name === 'vAuto') setSetting('vAuto', t.checked);
    toast('保存しました');
  });
  f.addEventListener('input', (e) => { if (e.target.name === 'rate') $('#rateV').textContent = Number(e.target.value).toFixed(1); });
  const keep = () => { local.set('token', v.querySelector('[name="token"]').value.trim()); local.set('gist', v.querySelector('[name="gist"]').value.trim().replace(/^.*\//, '')); };
  const msg = (t, bad) => { const m = $('#syncMsg'); m.textContent = t; m.className = 'small ' + (bad ? 'err' : 'mist'); };
  v.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT') return;
    const a = b.dataset.act;
    if (a === 'try') speakParts([{ text: '星の書斎へようこそ。今日も一つずつ、星を灯していきましょう。' }]);
    if (a === 'sync') {
      e.preventDefault(); keep();
      if (!syncReady()) return msg('token と gist の id を入れてください。', true);
      msg('そろえています…');
      try { await syncNow(); msg(`そろえました（${new Date().toLocaleTimeString('ja-JP')}）`); } catch (er) { msg(er.message, true); }
    }
    if (a === 'mkgist') {
      e.preventDefault(); keep();
      if (!syncConf().token) return msg('先に token を貼ってください。', true);
      msg('作っています…');
      try { const id = await createGist(); v.querySelector('[name="gist"]').value = id; msg(`作りました。もう 1 台にこの id を貼ってください：${id}`); } catch (er) { msg(er.message, true); }
    }
    if (a === 'forget') { local.del('token'); local.del('gist'); local.del('syncAt'); local.del('syncErr'); renderSettings(); toast('この端末から消しました'); }
    if (a === 'export') {
      const blob = new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const ael = document.createElement('a'); ael.href = url; ael.download = `hoshi-progress-${today()}.json`; ael.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  });
  v.querySelector('[data-act="import"]').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { const j = JSON.parse(await file.text()); replaceState(merge(st, j)); toast('読み込んで、記録をまぜました'); renderSettings(); } catch { toast('読み込めませんでした'); }
  });
}

// ---------- 道順 ----------
export function go(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  const h = location.hash.replace(/^#\/?/, '') || 'today';
  const [name, arg] = h.split('/');
  if (name === 'today') return renderToday();
  if (name === 'sky') return renderSky();
  if (name === 'log') return renderLog();
  if (name === 'b') return renderB();
  if (name === 'settings') return renderSettings();
  if (name === 'lesson' && arg) return openLesson(arg, { onDone: () => go('#/log') });
  if (name === 'mock' && arg) return openMock(arg);
  return renderToday();
}

async function boot() {
  // service worker が付くのを少し待ってからデータを読む（無いファイルを静かに扱うため）
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (!navigator.serviceWorker.controller) {
        await Promise.race([new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true })), new Promise((r) => setTimeout(r, 2500))]);
      }
      void reg;
    } catch { /* 使えない端末 */ }
  }
  document.body.dataset.sw = navigator.serviceWorker?.controller ? 'on' : 'off';
  try {
    await loadCore();
  } catch {
    view('<section class="card"><h1>読み込めませんでした</h1><p>電波のある所で一度開くと、そのあとは圏外でも使えます。</p><button class="btn primary" onclick="location.reload()">もう一度</button></section>');
    return;
  }
  initStore({ examA: D.plan.examA, examB: D.plan.examB, newQ: 0, tiredQ: D.plan.tired.minQ || 3, rate: 1, vAuto: false, vSpeed: 1, voice: 'tsumugi', choiceB: D.syllabus.defaultChoiceB });
  await loadItems();
  addEventListener('hashchange', route);
  // 同じ画面へのリンク（流れの途中から「今日の画面へ」など）でも描き直す
  document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#/"]'); if (a && a.getAttribute('href') === (location.hash || '#/today')) { e.preventDefault(); route(); } });
  route();
  warmImages();
  warmToday();
  initAutoSync(() => { const h = location.hash; if (!h || h === '#/today' || h === '#/sky' || h === '#/log') route(); });
}
boot();

