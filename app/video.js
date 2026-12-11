// 動画モード：解説を短い動画のように、ひとかたまりずつ大きな字と声で流す
// 場面（scene）は「答え・解説・選択肢・覚えどころ」。場面の中の一歩（step）が、画面に出す 1 かたまりと読み上げる 1 文
import { icon, zoomImage } from './ui.js';
import { imgUrl, cropUrl, loadSvg } from './data.js';
import { st, setSetting } from './store.js';
import { esc, br, KANA } from './util.js';
import { canSpeak, hasJaVoice, speakParts, stop, sentences, sharedAudio } from './speech.js';
import { getClip, preloadClips, unlockAudio } from './voice.js';

const SPEEDS = [1, 1.25, 1.5];
let muted = false; // 消音はこの起動のあいだだけ覚える

const plain = (s) => String(s || '').replace(/\\n|\n/g, ' ').trim();

// ---------- 台本：問題の解説 → 場面 → かたまり ----------
// かたまり（chunk）= { head, caption, say, audio }
//   head    : 字幕の上に出す飾り（正解の印・ア〜エと ○× など。HTML）
//   caption : 画面に大きく出す字幕（いつも出す）
//   say     : 読み上げる文。いまは字幕と同じ（答え・選択肢・覚えどころは見出しの言葉を前に付ける）
//   audio   : 録音した声（mp3）の URL。声のデータ v（voice.js）があるときだけ入る
// 声の順：audio があればそれ → 無い・読めないときは端末の読み上げ → それも無ければ時間で進む
// v があるときは、字幕も声もその文（元気なお姉さんの話し言葉）にする。場面・head・図は同じ
export function buildScript(it, v = null) {
  const e = it.exp;
  if (!e) return [];
  const onlyLabel = it.choices.every((c, i) => !String(c || '').trim() || String(c).trim() === KANA[i]);
  const ansText = onlyLabel ? '' : plain(it.choices[it.ans]);
  const A = KANA[it.ans];
  const scenes = [];

  const ansHead = `<div class="v-ans"><span class="v-badge">正解</span><b class="v-kana">${A}</b></div>`;
  const ans = v
    ? [{ head: ansHead, caption: v.ans, say: v.ans, audio: v.url('a') }]
    : [{ head: ansHead, caption: ansText, say: `正解は、${A}。${ansText}` }];
  if (v ? v.one : e.one) ans.push({ head: `<p class="v-sub">正解 ${A}</p>`, caption: v ? v.one : plain(e.one), say: v ? v.one : plain(e.one), audio: v ? v.url('o') : undefined });
  scenes.push({ label: '答え', chunks: ans });

  const body = v ? v.body.map((s, k) => ({ caption: s, say: s, audio: v.url('b' + k) })).filter((c) => c.caption) : sentences(e.body).map((s) => ({ caption: s, say: s }));
  if (body.length) {
    const fig = it.figCrop ? { src: cropUrl(it), alt: '問題の図' } : it.figOnly && it.fig ? { src: imgUrl(it), alt: '問題の画像' } : null;
    scenes.push({ label: '解説', fig, chunks: body });
  }

  const why = v && v.why.some((w) => w) ? v.why : Array.isArray(e.why) ? e.why : [];
  if (why.some((w) => w)) {
    const chunks = [];
    why.forEach((w, i) => {
      if (!w || i >= it.choices.length) return;
      const ok = i === it.ans;
      const txt = v ? w : plain(w).replace(/^(正しい|誤り|正解|不正解)[。．.、]\s*/, '');
      const ch = onlyLabel ? '' : plain(it.choices[i]);
      chunks.push({
        head: `<div class="v-ch ${ok ? 'ok' : 'ng'}"><b class="v-kana">${KANA[i]}</b><span class="v-mark" aria-hidden="true">${ok ? '○' : '×'}</span><span class="v-judge">${ok ? '正しい' : '誤り'}</span></div>${ch ? `<p class="v-choice">${br(ch)}</p>` : ''}`,
        caption: txt,
        say: v ? w : `${KANA[i]}は、${ok ? '正しい' : '誤り'}。${txt}`,
        audio: v ? v.url('w' + i) : undefined,
      });
    });
    scenes.push({ label: '選択肢', chunks });
  }

  const keyHead = `<p class="v-lbl">${icon.star}覚えどころ</p>`;
  // 録音の文は「覚えどころ！」で始まるので、見出しと二重にならないよう字幕からは外す（声はそのまま）
  if (v && v.key) scenes.push({ label: '覚えどころ', chunks: [{ head: keyHead, caption: v.key.replace(/^覚えどころ[！!。、:：\s]*/, '') || v.key, say: v.key, audio: v.url('k'), key: true }] });
  else if (e.key) scenes.push({ label: '覚えどころ', chunks: [{ head: keyHead, caption: plain(e.key), say: `覚えどころ。${plain(e.key)}`, key: true }] });
  return scenes;
}

// ---------- 台本：レッスンのカード ----------
// v（voice.js の peekLessonVoice）があれば、場面はカードごとのまま、字幕・声・audio はその文にする
const KEYHEAD = () => `<p class="v-lbl">${icon.star}覚えどころ</p>`;
export function buildLessonScript(L, v = null) {
  const cards = L.cards || [];
  if (v && v.cards?.length === cards.length) {
    const scenes = cards.map((c, ci) => ({
      label: c.head,
      svg: c.svg || '',
      chunks: v.cards[ci].map((x) => ({ caption: x.cap, say: x.say, audio: x.url })),
    })).filter((s) => s.chunks.length);
    // 1 つめは「覚えどころ！」で始まるので、見出しと二重にならないよう字幕からは外す（声はそのまま）
    if (v.keys.length) scenes.push({ label: '覚えどころ', chunks: v.keys.map((x) => ({ head: KEYHEAD(), caption: x.cap.replace(/^覚えどころ[！!。、:：\s]*/, '') || x.cap, say: x.say, audio: x.url, key: true })) });
    return scenes;
  }
  const scenes = cards.map((c) => ({
    label: c.head,
    svg: c.svg || '',
    chunks: sentences(c.text).map((s, k) => ({ caption: s, say: k === 0 ? `${c.head}。${s}` : s })),
  })).filter((s) => s.chunks.length);
  if (L.keys?.length) scenes.push({ label: '覚えどころ', chunks: L.keys.map((k) => ({ head: KEYHEAD(), caption: plain(k), say: plain(k), key: true })) });
  return scenes;
}

// 録音の声は 1 つの <audio>（speech.js）を使い回し、mp3 は Blob の URL で鳴らす（voice.js）
const badAudio = new Set(); // 読めなかった URL は、この起動のあいだ読み上げに回す

// ---------- 再生 ----------
// ユーザーのタップの中で呼ぶ（iOS は最初の声にタップが要る）
export function openVideo(scenes, { title = '', onClose, credit = '', kind = '解説' } = {}) {
  scenes = scenes.filter((s) => s.chunks?.length);
  if (!scenes.length) return null;
  stop();
  const flat = [];
  scenes.forEach((s, si) => s.chunks.forEach((c, k) => flat.push({ ...c, si, k })));
  const starts = scenes.map((_, si) => flat.findIndex((x) => x.si === si));
  const back = document.activeElement;
  const audio = sharedAudio();

  const o = document.createElement('div');
  o.className = 'vplayer';
  o.setAttribute('role', 'dialog');
  o.setAttribute('aria-modal', 'true');
  o.setAttribute('aria-label', '動画で見る');
  o.innerHTML = `
  <div class="vtop">
    <button class="iconbtn" data-v="close" aria-label="閉じて${kind}にもどる">${icon.close}</button>
    <div class="vtitle">${esc(title)}</div>
    <button class="iconbtn" data-v="mute" aria-label="音を消す" aria-pressed="false">${icon.speak}</button>
  </div>
  <div class="vstage" aria-label="画面をタップで一時停止・再開"><div class="vinner"></div><div class="vpause" hidden><span>${icon.play}</span><small>タップで再開</small></div></div>
  <div class="vfoot">
    <div class="vbar" aria-hidden="true"><i class="fill"></i>${starts.slice(1).map((n) => `<b style="left:${(n / flat.length) * 100}%"></b>`).join('')}</div>
    <div class="vchips">${scenes.map((s, si) => `<button data-v="scene" data-si="${si}">${esc(s.label)}</button>`).join('')}</div>
    <div class="vctl">
      <button class="iconbtn" data-v="prev" aria-label="前の場面">${icon.left}</button>
      <button class="iconbtn vplay" data-v="toggle" aria-label="一時停止">${icon.pause}</button>
      <button class="iconbtn" data-v="next" aria-label="次の場面">${icon.right}</button>
      <button class="vspeed" data-v="speed" aria-label="速さ"></button>
    </div>
  </div>`;
  const inner = o.querySelector('.vinner');
  const pauseEl = o.querySelector('.vpause');
  const fill = o.querySelector('.vbar .fill');
  const chips = [...o.querySelectorAll('.vchips button')];
  const playBtn = o.querySelector('[data-v="toggle"]');
  const muteBtn = o.querySelector('[data-v="mute"]');
  const speedBtn = o.querySelector('[data-v="speed"]');

  let i = 0, playing = true, run = 0, timers = [], shownScene = -1, mode = 'timer';
  const speed = () => (SPEEDS.includes(Number(st.settings.vSpeed)) ? Number(st.settings.vSpeed) : 1);
  const voiceOn = () => !muted && canSpeak && hasJaVoice();
  const hasAudio = (c) => !!c?.audio && !badAudio.has(c.audio);
  const clear = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const quiet = () => { stop(); audio.onended = audio.onerror = null; try { audio.pause(); } catch { /* */ } };
  // 読む時間の目安（声が無いときはこの時間で進む）
  const estMs = (c) => Math.max(2200, 900 + plain(c.caption || c.say).length * 150) / speed();

  function paintCtl() {
    const sp = speed();
    speedBtn.textContent = `${sp.toFixed(sp === 1 ? 1 : 2)}×`;
    speedBtn.setAttribute('aria-label', `速さ ${sp} 倍`);
    const silent = muted || (!canSpeak || !hasJaVoice()) && !flat.some(hasAudio);
    muteBtn.innerHTML = silent ? icon.mute : icon.speak;
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.setAttribute('aria-label', muted ? '音を出す' : '音を消す');
    const on = playing && i < flat.length;
    playBtn.innerHTML = on ? icon.pause : icon.play;
    playBtn.setAttribute('aria-label', on ? '一時停止' : i < flat.length ? '再生' : 'もう一度');
    pauseEl.hidden = playing || i >= flat.length;
    o.dataset.mode = mode;
    o.dataset.state = i >= flat.length ? 'end' : playing ? 'play' : 'pause';
  }

  function render() {
    const done = i >= flat.length;
    fill.style.width = `${done ? 100 : (i / flat.length) * 100}%`;
    const si = done ? -1 : flat[i].si;
    chips.forEach((c, k) => { c.classList.toggle('on', k === si); c.classList.toggle('past', done || k < si); });
    if (si >= 0) { const ch = chips[si], box = ch.parentElement; box.scrollLeft = Math.max(0, ch.offsetLeft - box.clientWidth / 2 + ch.clientWidth / 2); }
    if (done) {
      shownScene = -1;
      inner.innerHTML = `<div class="vtext v-end"><p class="v-lbl">${icon.star}おわり</p><p class="v-big">${kind}はここまでです。</p><div class="vend-btns"><button class="btn" data-v="again">${icon.play}もう一度</button><button class="btn primary" data-v="close">${kind}にもどる</button></div>${credit && flat.some(hasAudio) ? `<p class="vcredit">声：${esc(credit)}</p>` : ''}</div>`;
      return;
    }
    const c = flat[i], sc = scenes[si];
    if (shownScene !== si) {
      shownScene = si;
      const figHtml = sc.fig ? `<button class="vfig" data-v="zoom" data-src="${esc(sc.fig.src)}" aria-label="${esc(sc.fig.alt)}を拡大する"><img src="${esc(sc.fig.src)}" alt="${esc(sc.fig.alt)}"></button>` : sc.svg ? '<div class="vfig vsvg"><div class="svgph"></div></div>' : '';
      inner.innerHTML = `<p class="vscene"><span>${esc(sc.label)}</span><span class="vcount"></span></p>${figHtml}<div class="vtext"></div>`;
      if (sc.svg) loadSvg(sc.svg).then((svg) => { const box = inner.querySelector('.vsvg'); if (box && shownScene === si) box.innerHTML = svg || ''; });
    }
    inner.querySelector('.vcount').textContent = sc.chunks.length > 1 ? `${c.k + 1} / ${sc.chunks.length}` : '';
    const t = document.createElement('div');
    t.className = 'vtext';
    t.setAttribute('aria-live', 'polite');
    t.innerHTML = `${c.head || ''}${c.caption ? `<p class="v-big${c.key ? ' v-key' : ''}">${br(c.caption)}</p>` : ''}`;
    inner.querySelector('.vtext').replaceWith(t);
    inner.parentElement.scrollTop = 0;
  }

  // 今のかたまりを流す。録音 → 端末の読み上げ → 時間 の順に試し、終わったら次へ
  function play() {
    clear();
    const my = ++run;
    if (i >= flat.length) return;
    const c = flat[i];
    const nextChunk = () => { if (my === run && playing) go(i + 1); };
    const afterVoice = () => { if (my !== run) return; clear(); later(nextChunk, 450 / speed()); };
    const bySpeech = () => {
      if (my !== run) return;
      clear();
      if (voiceOn()) {
        mode = 'voice';
        speakParts([{ text: c.say || c.caption }], { rate: (Number(st.settings.rate) || 1) * speed(), onEnd: (ok) => (ok === false ? (clear(), later(nextChunk, estMs(c))) : afterVoice()) });
        later(nextChunk, estMs(c) * 3 + 5000); // 終わりの知らせが来ない端末のための見張り
      } else { mode = 'timer'; later(nextChunk, estMs(c)); }
      paintCtl();
    };
    if (hasAudio(c)) {
      mode = 'audio';
      // 取れない（圏外でしまっていない）ときはこの回だけ読み上げへ。鳴らせない mp3 は、この起動のあいだ読み上げへ
      const fail = (bad) => { if (my !== run) return; if (bad) badAudio.add(c.audio); audio.onended = audio.onerror = null; bySpeech(); };
      getClip(c.audio).then((src) => {
        if (my !== run) return;
        audio.onended = afterVoice;
        audio.onerror = () => fail(true);
        audio.muted = muted;
        if (audio.src !== src) audio.src = src;
        try { audio.currentTime = 0; } catch { /* */ }
        audio.defaultPlaybackRate = speed();
        audio.playbackRate = speed();
        const p = audio.play();
        if (p?.catch) p.catch((err) => { if (err?.name !== 'AbortError') fail(false); });
        later(() => { if (my === run && audio.paused) fail(false); }, 4000); // 鳴らないまま黙っているとき
        later(nextChunk, Math.max(estMs(c) * 3, ((audio.duration || 0) * 1000) / speed()) + 6000);
      }, () => fail(false));
      paintCtl();
    } else bySpeech();
  }

  function go(n) {
    quiet();
    clear();
    i = Math.max(0, Math.min(flat.length, n));
    render();
    paintCtl();
    if (playing) play();
  }
  const pause = () => { if (!playing) return; playing = false; run += 1; clear(); quiet(); paintCtl(); };
  const resume = () => { if (i >= flat.length) { i = 0; render(); } playing = true; paintCtl(); play(); };
  const toggle = () => (playing && i < flat.length ? pause() : resume());
  const prevScene = () => { const cur = flat[Math.min(i, flat.length - 1)]; go(i < flat.length && cur.k > 0 ? starts[cur.si] : starts[Math.max(0, (i >= flat.length ? scenes.length : cur.si) - 1)]); };
  const nextScene = () => { const si = i < flat.length ? flat[i].si : scenes.length; go(si + 1 < scenes.length ? starts[si + 1] : flat.length); };

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    run += 1; clear(); quiet();
    removeEventListener('hashchange', close);
    document.removeEventListener('visibilitychange', onVis);
    removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('vopen');
    o.remove();
    try { back?.focus?.({ preventScroll: true }); } catch { /* */ }
    onClose?.();
  }
  const onVis = () => { if (document.visibilityState === 'hidden') pause(); };
  const onKey = (e) => {
    if (document.querySelector('.zoom')) return;
    if (e.key === 'Escape') close();
    else if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') nextScene();
    else if (e.key === 'ArrowLeft') prevScene();
  };

  o.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    const a = b?.dataset.v;
    if (!b) { if (e.target.closest('.vstage') && i < flat.length) toggle(); return; }
    if (a === 'close') close();
    else if (a === 'toggle') toggle();
    else if (a === 'prev') prevScene();
    else if (a === 'next') nextScene();
    else if (a === 'scene') go(starts[Number(b.dataset.si)]);
    else if (a === 'again') { playing = true; go(0); }
    else if (a === 'speed') {
      const s = SPEEDS[(SPEEDS.indexOf(speed()) + 1) % SPEEDS.length];
      setSetting('vSpeed', s);
      if (mode === 'audio') { audio.defaultPlaybackRate = s; audio.playbackRate = s; } else if (playing) { stop(); play(); }
      paintCtl();
    } else if (a === 'mute') {
      muted = !muted;
      if (mode === 'audio') audio.muted = muted; else if (playing) { stop(); play(); }
      paintCtl();
    } else if (a === 'zoom') { pause(); zoomImage(b.dataset.src, '問題の図'); }
  });
  addEventListener('hashchange', close);
  document.addEventListener('visibilitychange', onVis);
  addEventListener('keydown', onKey);
  document.documentElement.classList.add('vopen');
  document.body.append(o);
  playBtn.focus({ preventScroll: true });
  // 録音があるときは、タップの中で <audio> を一度鳴らしておき（iOS の許可）、mp3 を順に先読みする
  if (flat.some(hasAudio)) {
    unlockAudio();
    preloadClips(flat.filter(hasAudio).map((c) => c.audio), () => !closed);
  }
  go(0); // タップの中で最初のかたまりを鳴らし始める
  return { close };
}

// 解説の上に置く「▶ 動画で見る」
export const videoBtn = (cls = 'big') => `<button class="btn ${cls} vbtn" data-act="video">${icon.play}<span>動画で見る</span></button>`;
