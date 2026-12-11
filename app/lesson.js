// レッスン：カードを横にめくる・読み上げ・最後に確かめの問題
import { view, icon, ui } from './ui.js';
import { D, loadLesson, loadSvg } from './data.js';
import { st, save, markDay } from './store.js';
import { esc, br, KANA, today, reduceMotion } from './util.js';
import { canSpeak, speakParts, stop } from './speech.js';
import { openVideo, buildLessonScript, videoBtn } from './video.js';
import { peekLessonVoice, lessonVoiceFor, prepLessonVoice, sayLines, unlockAudio, useRec } from './voice.js';

// lesson が無いとき（準備中）は syllabus の見出しと覚えることで 1 枚だけ作る
function fallback(id) {
  const m = D.lessonMeta[id] || { title: id, keys: [] };
  return { id, title: m.title, goal: 'このレッスンは準備中です。いまは覚えることだけ眺めておきましょう。', cards: [{ head: m.title, text: `このレッスンで覚えること：${(m.keys || []).join('、')}。問題を解きながら、少しずつ形にしていきます。` }], check: [], keys: m.keys || [], placeholder: true };
}

export async function openLesson(id, { onDone, listen = false } = {}) {
  if (listen && useRec()) unlockAudio(); // 「聞くだけ」のタップの中で（iOS）
  prepLessonVoice(); // 声のデータ（つむぎの録音）を先に読み始める
  view('<p class="loading">レッスンを開いています…</p>', { cls: 'lesson' });
  const L = (await loadLesson(id)) || fallback(id);
  // 声のデータ：すぐ分かればそれ、まだなら少しだけ待つ（あとで届いたらそれを使う）
  let lv = peekLessonVoice(id, L);
  const lvP = lessonVoiceFor(id, L).then((x) => (lv = x), () => (lv = null));
  if (lv === undefined) await Promise.race([lvP, new Promise((r) => setTimeout(r, 1500))]);
  const cards = L.cards || [];
  const checks = L.check || [];
  const total = cards.length + 1;
  const done = !!st.lessons[id];
  const v = view(`
  <div class="qtop">
    <button class="iconbtn" data-act="quit" aria-label="レッスンを閉じる">${icon.close}</button>
    <div class="ltitle"><span class="mist">${esc(id)}</span> ${esc(L.title)}</div>
    ${canSpeak || lv ? `<button class="iconbtn speak" data-act="listen" aria-label="読み上げ">${icon.speak}</button>` : ''}
  </div>
  ${L.goal ? `<p class="goal">${esc(L.goal)}</p>` : ''}
  ${cards.length ? videoBtn('wide') : ''}
  <div class="deck" tabindex="0" aria-label="レッスンのカード。左右にめくれます">
    ${cards.map((c, i) => `<section class="lcard" data-i="${i}" aria-label="${i + 1} 枚目">
      <h2>${esc(c.head)}</h2>
      ${c.svg ? `<div class="lsvg" data-svg="${esc(c.svg)}"><div class="svgph"></div></div>` : ''}
      <p class="ltext">${br(c.text)}</p>
    </section>`).join('')}
    <section class="lcard last" data-i="${cards.length}" aria-label="確かめ">
      <h2>確かめ</h2>
      ${checks.length ? checks.map((c, k) => `<div class="lcheck" data-k="${k}">
        <p class="qtext">${br(c.q)}</p>
        <div class="choices">${c.choices.map((ch, i) => `<button class="ch" data-k="${k}" data-i="${i}"><b>${KANA[i]}</b><span>${br(ch)}</span></button>`).join('')}</div>
        <div class="fb" hidden></div>
      </div>`).join('') : '<p class="mist">確かめの問題はまだありません。</p>'}
      ${L.keys?.length ? `<div class="key"><span class="lbl">${icon.star}覚えること</span><ul>${L.keys.map((k) => `<li>${esc(k)}</li>`).join('')}</ul></div>` : ''}
      <button class="btn primary big" data-act="done">${done ? 'もう一度おわる' : 'レッスンをおえる'}</button>
    </section>
  </div>
  <div class="deck-nav">
    <button class="iconbtn" data-act="prev" aria-label="前のカード">${icon.left}</button>
    <div class="dots">${Array.from({ length: total }, (_, i) => `<i data-d="${i}"></i>`).join('')}</div>
    <button class="iconbtn" data-act="nextc" aria-label="次のカード">${icon.right}</button>
  </div>`, { cls: 'lesson' });

  const deck = v.querySelector('.deck');
  const dots = [...v.querySelectorAll('.dots i')];
  let idx = 0;
  const setIdx = (i) => { idx = i; dots.forEach((d, k) => d.classList.toggle('on', k === i)); };
  setIdx(0);
  const goCard = (i) => { i = Math.max(0, Math.min(total - 1, i)); deck.scrollTo({ left: i * deck.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' }); setIdx(i); };
  // めくり終わってから位置を読む（途中の位置で数え直さない）
  let settle = null;
  deck.addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(() => { const i = Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth)); if (i !== idx) setIdx(i); }, 120); }, { passive: true });
  deck.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') goCard(idx + 1); if (e.key === 'ArrowLeft') goCard(idx - 1); });

  // SVG はインラインで入れる（Web フォントを効かせるため）
  v.querySelectorAll('.lsvg').forEach(async (box) => {
    const svg = await loadSvg(box.dataset.svg);
    box.innerHTML = svg || '<div class="svgph empty">図を読み込めませんでした</div>';
  });

  let listened = 0;
  const listenBtn = v.querySelector('[data-act="listen"]');
  const startListen = () => {
    listenBtn?.classList.add('on');
    const from = idx >= cards.length ? 0 : idx;
    const fin = (full) => { listenBtn?.classList.remove('on'); if (full && listen) { markDay('m', 1); } };
    if (lv) {
      // つむぎの録音：今のカードから、文ごとにそのカードへ送る。覚えどころは最後のカードで
      const lines = [];
      for (let ci = from; ci < cards.length; ci++) {
        lv.cards[ci].forEach((x, k) => lines.push({ text: x.say, url: x.url, onStart: () => { if (idx !== ci) goCard(ci); if (k === 0) listened += 1; } }));
      }
      lv.keys.forEach((x) => lines.push({ text: x.say, url: x.url, onStart: () => { if (idx !== cards.length) goCard(cards.length); } }));
      sayLines(lines, { onEnd: fin });
      return;
    }
    const parts = cards.slice(from).map((c, k) => ({ text: `${c.head}。${c.say || c.text}`, onStart: () => { goCard(from + k); listened += 1; } }));
    if (L.keys?.length) parts.push({ text: `覚えること。${L.keys.join('。')}`, onStart: () => goCard(cards.length) });
    speakParts(parts, { onEnd: fin });
  };

  // 動画：声のデータがあれば録音で。まだ読んでいるときは少しだけ待つ
  let opening = 0;
  const playVideo = () => {
    const open = (x) => openVideo(buildLessonScript(L, x), { title: `${id}　${L.title}`, credit: x?.credit || '', kind: 'レッスン', onClose: () => v.querySelector('.vbtn')?.focus({ preventScroll: true }) });
    const my = ++opening;
    if (lv !== undefined) { open(lv); return; }
    unlockAudio(); // タップの中で
    Promise.race([lvP, new Promise((r) => setTimeout(() => r(null), 2500))]).then((x) => { if (my === opening && deck.isConnected) open(x || null); });
  };

  v.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'quit') { stop(); if (listen && listened > 0) markDay('m', 1); onDone ? onDone({ quit: true }) : history.back(); }
    else if (a === 'prev') goCard(idx - 1);
    else if (a === 'nextc') goCard(idx + 1);
    else if (a === 'video') { stop(); listenBtn?.classList.remove('on'); playVideo(); }
    else if (a === 'listen') { if (b.classList.contains('on')) { stop(); b.classList.remove('on'); } else startListen(); }
    else if (b.classList.contains('ch') && !b.disabled) {
      const k = Number(b.dataset.k), i = Number(b.dataset.i);
      const c = checks[k];
      const box = b.closest('.lcheck');
      box.querySelectorAll('.ch').forEach((x, j) => { x.disabled = true; if (j === c.ans) x.classList.add('right'); if (j === i && i !== c.ans) x.classList.add('wrong'); });
      const fb = box.querySelector('.fb');
      fb.hidden = false;
      fb.innerHTML = `<div class="verdict ${i === c.ans ? 'ok' : 'ng'}">${i === c.ans ? `${icon.star}<span>正解です</span>` : `<span>正解は <b>${KANA[c.ans]}</b></span>`}</div>${c.exp ? `<p class="body">${br(c.exp)}</p>` : ''}`;
    } else if (a === 'done') {
      stop();
      const first = !st.lessons[id];
      st.lessons[id] = today();
      save();
      if (first || !(st.days[today()]?.l)) markDay('l', 1);
      if (listen && listened > 0) markDay('m', 1);
      onDone ? onDone({ done: true, id }) : (location.hash = '#/today');
    }
  };
  ui.cleanup = () => stop();
  if (listen && (canSpeak || lv)) setTimeout(startListen, 300);
}

