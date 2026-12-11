// 問題を解く（復習・新しい問題・おつかれモード・分類の練習）
import { view, icon, zoomImage } from './ui.js';
import { D, imgUrl, cropUrl } from './data.js';
import { st, answer, markDay } from './store.js';
import { esc, br, KANA, $ } from './util.js';
import { canSpeak, speakParts, stop } from './speech.js';
import { openVideo, buildScript, videoBtn } from './video.js';
import { peekVoice, voiceFor, prepVoice, sayLines, useRec, unlockAudio } from './voice.js';

let q = null;
const TAG = { review: '復習', new: '新しい問題', retry: 'もう一度', practice: '練習' };

// list: [{id, type}]
export function startQuiz({ list, title = '問題', onDone, tired = false, record = true }) {
  q = { list: list.filter((x) => D.items.has(x.id)), i: 0, results: [], title, onDone, tired, record, retried: new Set(), litBefore: new Set(Object.keys(st.items).filter((k) => st.items[k].box >= 3)) };
  if (!q.list.length) { onDone?.({ n: 0, ok: 0, lit: 0 }); return; }
  renderQ();
}

function expHtml(it) {
  const e = it.exp;
  if (!e) return `<div class="exp pending"><p class="one">正解は ${KANA[it.ans]}${labelOnly(it) ? '' : `「${br(it.choices[it.ans] || '')}」`}</p><p class="mist">解説は準備中です。書き足されると、ここに出ます。</p><p class="src">${esc(it.src)}</p></div>`;
  return `<div class="exp">
    <p class="one">${br(e.one)}</p>
    ${e.body ? `<p class="body">${br(e.body)}</p>` : ''}
    ${Array.isArray(e.why) && e.why.length ? `<ul class="why">${e.why.map((w, i) => `<li class="${i === it.ans ? 'r' : ''}"><b>${KANA[i]}</b><span>${br(w)}</span></li>`).join('')}</ul>` : ''}
    ${e.key ? `<div class="key"><span class="lbl">${icon.star}覚えること</span><p>${br(e.key)}</p></div>` : ''}
    ${it.check ? '<p class="note">この問題の解説は確かめ中です。正解は IPA の発表どおりです。</p>' : ''}
  </div>`;
}

// 図の出し方（SCHEMA の figCrop）：figOnly は fig を主に／figCrop があれば文字の下に／どちらでもなければ文字だけ。
// fig はいつでも「元の問題を画像で見る」から拡大で開ける
export function questionBody(it) {
  const fig = imgUrl(it), crop = cropUrl(it);
  const figBtn = (src, alt) => `<button class="fig" data-act="zoom" data-src="${esc(src)}" aria-label="${alt}を拡大する"><img src="${esc(src)}" alt="${alt}"><span class="zhint">${icon.zoom}拡大</span></button>`;
  if (it.figOnly && fig) return `${figBtn(fig, '問題の画像')}<h2 class="qtext small">問題は図のとおり</h2><details class="qalt"><summary>問題文を文字で読む</summary><p>${br(it.q)}</p></details>`;
  return `<h2 class="qtext">${br(it.q)}</h2>${crop ? figBtn(crop, '問題の図') : ''}${fig ? `<button class="linkbtn" data-act="zoom" data-src="${esc(fig)}">${icon.zoom}元の問題を画像で見る</button>` : ''}`;
}

// 選択肢が「ア」「イ」だけ（中身は図の中）のときは 2×2 の大きなボタンにする
export const labelOnly = (it) => it.choices.every((c, i) => !String(c || '').trim() || String(c).trim() === KANA[i]);

function renderQ() {
  const cur = q.list[q.i];
  const it = D.items.get(cur.id);
  prepVoice(it); // 声のデータを先に読んでおく
  const cat = D.catMap[it.cat];
  const pct = Math.round((q.i / q.list.length) * 100);
  const v = view(`
  <div class="qtop">
    <button class="iconbtn" data-act="quit" aria-label="ここでやめる">${icon.close}</button>
    <div class="prog" aria-hidden="true"><i style="width:${pct}%"></i></div>
    <span class="cnt">${q.i + 1} / ${q.list.length}</span>
  </div>
  <article class="qcard${it.figOnly ? ' figonly' : ''}">
    <div class="qmeta"><span class="tag t-${cur.type}">${TAG[cur.type] || ''}</span><span class="catname">${esc(cat?.name || it.cat)}</span><span class="qno">${esc(it.exam === 'R00S' ? '見本' : '')} 問${it.no}</span></div>
    ${questionBody(it)}
    <p class="src">${esc(it.src)}</p>
  </article>
  <div class="choices${labelOnly(it) ? ' grid2' : ''}" role="group" aria-label="選択肢">
    ${it.choices.map((c, i) => `<button class="ch" data-i="${i}" aria-label="${KANA[i]}"><b>${KANA[i]}</b><span>${labelOnly(it) ? '' : br(c)}</span></button>`).join('')}
  </div>
  <section class="fb" hidden aria-live="polite"></section>
  <div class="qnext" hidden><button class="btn primary big" data-act="next">次へ</button></div>`, { tab: null, cls: 'quiz', focus: false });
  v.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('ch') && !b.disabled) choose(Number(b.dataset.i));
    else if (b.dataset.act === 'zoom') zoomImage(b.dataset.src, '問題の画像');
    else if (b.dataset.act === 'next') { stop(); q.i += 1; if (q.i < q.list.length) renderQ(); else finish(); }
    else if (b.dataset.act === 'quit') finish(true);
    else if (b.dataset.act === 'speak') speakExp(it, b);
    else if (b.dataset.act === 'video') playVideo(it);
  };
  v.querySelector('.qtext')?.setAttribute('tabindex', '-1');
  v.querySelector('.qtext')?.focus({ preventScroll: true });
}

// 解説を動画モードで流す（タップの中で呼ぶ）。閉じたら文字の解説にもどる
// 声のデータ（つむぎの録音）があればその文と mp3 で。まだ読んでいるときは少しだけ待つ
let opening = 0;
function playVideo(it) {
  $('#view .verdict .speak')?.classList.remove('on');
  const open = (v) => openVideo(buildScript(it, v), { title: `${it.exam === 'R00S' ? '見本 ' : ''}問${it.no}　解説`, credit: v?.credit || '', onClose: () => $('#view .vbtn')?.focus({ preventScroll: true }) });
  const v = peekVoice(it);
  if (v !== undefined) { open(v); return; }
  unlockAudio(); // タップの中で
  const my = ++opening;
  Promise.race([voiceFor(it), new Promise((r) => setTimeout(() => r(null), 2500))]).then((x) => { if (my === opening && q && q.list[q.i]?.id === it.id) open(x); });
}

function speakExp(it, btn) {
  if (btn.classList.contains('on')) { stop(); btn.classList.remove('on'); return; }
  btn.classList.add('on');
  const e = it.exp || {};
  const v = it.exp ? peekVoice(it) : null;
  if (v) {
    // つむぎの録音：答え → ひとこと → 解説 → 覚えどころ（端末の読み上げと同じ並び）
    const lines = [{ text: v.ans, url: v.url('a') }];
    if (v.one) lines.push({ text: v.one, url: v.url('o') });
    v.body.forEach((s, k) => { if (s) lines.push({ text: s, url: v.url('b' + k) }); });
    if (v.key) lines.push({ text: v.key, url: v.url('k') });
    sayLines(lines, { onEnd: () => btn.classList.remove('on') });
    return;
  }
  speakParts([{ text: `正解は${KANA[it.ans]}。${it.choices[it.ans] || ''}。` }, { text: e.one || (it.exp ? '' : '解説は準備中です。') }, { text: e.body }, { text: e.key ? `覚えること。${e.key}` : '' }], { onEnd: () => btn.classList.remove('on') });
}

function choose(i) {
  const cur = q.list[q.i];
  const it = D.items.get(cur.id);
  const ok = i === it.ans;
  const v = $('#view');
  v.querySelectorAll('.ch').forEach((b, k) => {
    b.disabled = true;
    if (k === it.ans) b.classList.add('right');
    if (k === i && !ok) b.classList.add('wrong');
    if (k === i) b.setAttribute('aria-pressed', 'true');
  });
  if (cur.type !== 'retry' && q.record) answer(it.id, ok);
  q.results.push({ id: it.id, ok, type: cur.type });
  if (!ok && cur.type !== 'retry' && !q.retried.has(it.id) && !q.tired) {
    q.retried.add(it.id);
    q.list.push({ id: it.id, type: 'retry' });
  }
  const fb = v.querySelector('.fb');
  fb.hidden = false;
  fb.innerHTML = `<div class="verdict ${ok ? 'ok' : 'ng'}">${ok ? `${icon.star}<span>正解です</span>` : `<span>ちがいました。正解は <b>${KANA[it.ans]}</b></span>`}${canSpeak || (useRec() && peekVoice(it)) ? `<button class="iconbtn speak" data-act="speak" aria-label="解説を読み上げる">${icon.speak}</button>` : ''}</div>${it.exp ? videoBtn() : ''}${expHtml(it)}${!ok && cur.type !== 'retry' && !q.tired ? '<p class="note">この問題は最後にもう一度出ます。</p>' : ''}`;
  v.querySelector('.qnext').hidden = false;
  if (navigator.vibrate && !ok && navigator.userActivation?.hasBeenActive !== false) { try { navigator.vibrate(30); } catch { /* */ } }
  if (st.settings.vAuto && it.exp) { playVideo(it); return; }
  setTimeout(() => fb.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 60);
}

function finish(quit = false) {
  const scored = q.results.filter((r) => r.type !== 'retry');
  const n = scored.length, ok = scored.filter((r) => r.ok).length;
  const lit = Object.keys(st.items).filter((k) => st.items[k].box >= 3 && !q.litBefore.has(k)).length;
  if (q.tired && n > 0) markDay('tired', 1);
  const done = q.onDone;
  const res = { n, ok, lit, quit };
  q = null;
  done?.(res);
}

// 終わったあとの一言
export function summaryHtml({ n, ok, lit }, nextLabel) {
  const msg = n === 0 ? '今日はここまでにしましょう。' : ok === n ? 'すべて正解でした。' : ok / n >= 0.6 ? 'よく覚えています。' : '間違えた問題は、明日また出てきます。';
  return `<section class="card summary">
    <h1>${n ? `${n} 問 解きました` : 'おつかれさまでした'}</h1>
    ${n ? `<p class="big-num"><b>${ok}</b><span> / ${n} 正解</span></p>` : ''}
    ${lit ? `<p class="lit-msg">${icon.star}星が ${lit} つ灯りました</p>` : ''}
    <p class="mist">${msg}</p>
  </section>
  ${nextLabel ? `<button class="btn primary big" data-act="flow">${esc(nextLabel)}</button>` : ''}
  <a class="btn ghost wide" href="#/today">今日の画面へ</a>`;
}

