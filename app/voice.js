// 録音の声（VOICEVOX:春日部つむぎ）：content/voice/<回>.json と content/voice/<回>/<問>-<部分>.mp3
// mp3 は fetch で取って Blob の URL で鳴らす（<audio> の Range 要求で iOS が鳴らないことがあるため）。
// service worker は mp3 を hoshi-voice に取っておく。増えすぎたら古い問の声から消す（目安 100 MB）。
import { st, local } from './store.js';
import { speakParts, stop, curToken, sharedAudio } from './speech.js';
import { loadLesson } from './data.js';

const BASE = 'content/voice/';
export const VOICE_CACHE = 'hoshi-voice';
export const CREDIT = 'VOICEVOX:春日部つむぎ';
const LIMIT = 100 * 1024 * 1024;
const KEEP = 85 * 1024 * 1024; // 消すときはここまで減らす

// 設定：'tsumugi'（録音・初期値）／'device'（この端末の読み上げ）
export const useRec = () => (st?.settings?.voice || 'tsumugi') !== 'device';

// ---------- 声のデータ（回ごとの JSON） ----------
const books = new Map(); // 回 → Promise<items|null>
const got = new Map(); // 回 → items|null（読み終えたもの）
function loadBook(exam) {
  if (!exam) return Promise.resolve(null);
  if (books.has(exam)) return books.get(exam);
  const p = (async () => {
    try {
      const r = await fetch(`${BASE}${exam}.json`, { cache: 'no-cache' });
      if (!r.ok) { if (r.status === 404) got.set(exam, null); else books.delete(exam); return null; }
      const j = await r.json();
      const items = j && typeof j === 'object' && j.items && typeof j.items === 'object' ? j.items : null;
      got.set(exam, items);
      return items;
    } catch {
      books.delete(exam); // 圏外など：あとでもう一度
      return null;
    }
  })();
  books.set(exam, p);
  return p;
}

const str = (s) => (typeof s === 'string' ? s.trim() : '');
// その問の声。形がおかしいときは null（元の文を端末で読む）
function pick(items, it) {
  if (!items || !it) return null;
  const n = Number(it.no);
  const keys = [String(it.no), String(n), String(n).padStart(2, '0')];
  const k = keys.find((x) => items[x] && typeof items[x] === 'object');
  if (!k) return null;
  const v = items[k];
  if (!str(v.ans) || !Array.isArray(v.body) || !v.body.every((s) => typeof s === 'string')) return null;
  if (v.why != null && !Array.isArray(v.why)) return null;
  const url = (part) => `${BASE}${it.exam}/${k}-${part}.mp3`;
  return {
    ans: str(v.ans), one: str(v.one), key: str(v.key),
    body: v.body.map(str),
    why: (v.why || []).map(str),
    url,
    credit: CREDIT,
    id: `${it.exam}/${k}`,
  };
}

// すぐ分かるとき：声 / null（無い）/ undefined（まだ読んでいる）
export function peekVoice(it) {
  if (!useRec() || !it) return null;
  if (!got.has(it.exam)) { loadBook(it.exam); return undefined; }
  return pick(got.get(it.exam), it);
}
export async function voiceFor(it) {
  if (!useRec() || !it) return null;
  return pick(await loadBook(it.exam), it);
}
// 問を出したときに呼んでおく（答えたあとのタップで待たずに済むように）
export const prepVoice = (it) => { if (useRec() && it) loadBook(it.exam); };

// その問の mp3 を、鳴らす順に
export function clipList(v) {
  if (!v) return [];
  const out = [v.url('a')];
  if (v.one) out.push(v.url('o'));
  v.body.forEach((s, i) => { if (s) out.push(v.url('b' + i)); });
  v.why.forEach((s, i) => { if (s) out.push(v.url('w' + i)); });
  if (v.key) out.push(v.url('k'));
  return out;
}

// ---------- レッスンの声：content/voice/L.json の items[<Lxx>] = {cards:[[文,…],…], keys:[文,…]} ----------
// 文 = 字幕も声も同じ文字列か [字幕, 声の文]。mp3 は content/voice/L/<Lxx>-c<カード>_<文>.mp3 と <Lxx>-k<覚え>.mp3
// cards・keys の数がレッスンと合わないときや形がおかしいときは null（元の文を端末で読む）
const LBOOK = 'L';
const sent = (s) => {
  if (typeof s === 'string') return str(s) ? { cap: str(s), say: str(s) } : null;
  if (Array.isArray(s) && s.length === 2 && str(s[0]) && str(s[1])) return { cap: str(s[0]), say: str(s[1]) };
  return null;
};
function pickLesson(items, id, L) {
  if (!items || !id || !L || L.placeholder) return null;
  const v = items[id];
  const cards = Array.isArray(L.cards) ? L.cards : [], keys = Array.isArray(L.keys) ? L.keys : [];
  if (!v || typeof v !== 'object' || !cards.length) return null;
  if (!Array.isArray(v.cards) || v.cards.length !== cards.length) return null;
  if (!Array.isArray(v.keys) || v.keys.length !== keys.length) return null;
  const vc = v.cards.map((c) => (Array.isArray(c) && c.length ? c.map(sent) : null));
  if (vc.some((c) => !c || c.some((x) => !x))) return null;
  const vk = v.keys.map(sent);
  if (vk.some((x) => !x)) return null;
  const url = (part) => `${BASE}${LBOOK}/${id}-${part}.mp3`;
  return {
    cards: vc.map((c, ci) => c.map((x, k) => ({ ...x, url: url(`c${ci}_${k}`) }))),
    keys: vk.map((x, k) => ({ ...x, url: url('k' + k) })),
    credit: CREDIT,
    id: `${LBOOK}/${id}`,
  };
}
// すぐ分かるとき：声 / null（無い）/ undefined（まだ読んでいる）
export function peekLessonVoice(id, L) {
  if (!useRec()) return null;
  if (!got.has(LBOOK)) { loadBook(LBOOK); return undefined; }
  return pickLesson(got.get(LBOOK), id, L);
}
export async function lessonVoiceFor(id, L) {
  if (!useRec()) return null;
  return pickLesson(await loadBook(LBOOK), id, L);
}
// レッスンを開いたときに呼んでおく
export const prepLessonVoice = () => { if (useRec()) loadBook(LBOOK); };
// そのレッスンの mp3 を、鳴らす順に
export const lessonClips = (lv) => (lv ? [...lv.cards.flat(), ...lv.keys].map((x) => x.url) : []);

// ---------- mp3 → Blob の URL ----------
const clips = new Map(); // URL → Promise<blob URL>
const MAXCLIPS = 48;
export function getClip(url) {
  if (clips.has(url)) { const p = clips.get(url); clips.delete(url); clips.set(url, p); return p; }
  const p = (async () => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ' ' + r.status);
    const buf = await r.arrayBuffer();
    if (!buf.byteLength) throw new Error(url + ' empty');
    noteSize(url, buf.byteLength);
    return URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
  })();
  p.catch(() => { if (clips.get(url) === p) clips.delete(url); });
  clips.set(url, p);
  while (clips.size > MAXCLIPS) {
    const [old, op] = clips.entries().next().value;
    clips.delete(old);
    op.then((u) => URL.revokeObjectURL(u), () => {});
  }
  return p;
}
// 順に先読み（前のが終わってから次）
export async function preloadClips(urls, alive = () => true) {
  for (const u of urls) { if (!alive()) return; try { await getClip(u); } catch { /* 鳴らすときに読み上げへ回す */ } }
}

// ---------- iOS：タップの中で <audio> を一度鳴らして、あとから鳴らせるようにする ----------
let silent = '';
function silentUrl() {
  if (silent) return silent;
  const n = 400, b = new DataView(new ArrayBuffer(44 + n));
  const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true);
  w(36, 'data'); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  silent = URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
  return silent;
}
export function unlockAudio() {
  const a = sharedAudio();
  try {
    a.onended = a.onerror = null;
    a.muted = false;
    a.src = silentUrl();
    a.play()?.catch?.(() => {});
  } catch { /* */ }
}

// ---------- 何文かを順に鳴らす（判定の横の読み上げ・聞くだけ） ----------
// lines: [{text, url, onStart}]。url が鳴らせないときは text を端末で読む。止めたら onEnd は呼ばない
export function sayLines(lines, { onEnd, rate } = {}) {
  unlockAudio(); // タップの中
  stop();
  const my = curToken();
  const a = sharedAudio();
  const r = Math.min(2, Math.max(0.5, Number(rate) || Number(st?.settings?.rate) || 1));
  const list = lines.filter((l) => l && (l.url || str(l.text)));
  preloadClips(list.map((l) => l.url).filter(Boolean), () => my === curToken());
  let k = 0, said = 0;
  const next = () => {
    if (my !== curToken()) return;
    if (k >= list.length) { onEnd?.(said > 0 || !list.length); return; }
    const l = list[k++];
    l.onStart?.();
    const bySpeech = () => {
      if (my !== curToken()) return;
      if (!str(l.text)) { next(); return; }
      speakParts([{ text: l.text }], { keep: true, onEnd: (ok) => { if (ok !== false) said += 1; next(); } });
    };
    if (!l.url) { bySpeech(); return; }
    getClip(l.url).then((src) => {
      if (my !== curToken()) return;
      let done = false;
      const fin = (ok) => { if (done || my !== curToken()) return; done = true; a.onended = a.onerror = null; if (ok) { said += 1; next(); } else bySpeech(); };
      a.onended = () => fin(true);
      a.onerror = () => fin(false);
      a.muted = false;
      a.src = src;
      a.defaultPlaybackRate = r; a.playbackRate = r;
      a.play()?.catch?.((e) => { if (e?.name !== 'AbortError') fin(false); });
    }, bySpeech);
  };
  next();
}

// ---------- 取っておく声の帳簿と、古い声の掃除 ----------
// local 'voice' = { "<回>/<問>": [最後に使った秒, バイト数] }
const idOf = (url) => { const m = /voice\/([^/]+)\/([^/-]+)-[^/]+\.mp3$/.exec(url); return m ? `${m[1]}/${m[2]}` : ''; };
let book = null, saveT = 0;
const ledger = () => (book = book || local.get('voice', {}) || {});
const nowSec = () => Math.floor(Date.now() / 1000);
function noteSize(url, n) {
  const id = idOf(url); if (!id) return;
  const L = ledger();
  const e = L[id] || [0, 0, {}];
  if (!e[2] || typeof e[2] !== 'object') e[2] = {};
  const part = url.slice(url.lastIndexOf('-') + 1);
  e[2][part] = n;
  e[1] = Object.values(e[2]).reduce((s, x) => s + x, 0);
  e[0] = nowSec();
  L[id] = e;
  clearTimeout(saveT);
  saveT = setTimeout(() => { local.set('voice', L); trim(); }, 1500);
}
let trimming = false;
async function trim(keepIds = new Set()) {
  if (trimming || !('caches' in self)) return;
  const L = ledger();
  let total = Object.values(L).reduce((s, e) => s + (e[1] || 0), 0);
  if (total <= LIMIT) return;
  trimming = true;
  try {
    const old = Object.keys(L).filter((id) => !keepIds.has(id)).sort((x, y) => L[x][0] - L[y][0]);
    const drop = new Set();
    for (const id of old) { if (total <= KEEP) break; total -= L[id][1] || 0; drop.add(id); }
    const c = await caches.open(VOICE_CACHE);
    for (const req of await c.keys()) if (drop.has(idOf(req.url))) await c.delete(req);
    for (const [u, p] of [...clips]) if (drop.has(idOf(u))) { clips.delete(u); p.then((x) => URL.revokeObjectURL(x), () => {}); }
    drop.forEach((id) => delete L[id]);
    local.set('voice', L);
  } catch { /* */ }
  trimming = false;
}

// 今日のメニューに入る問とレッスンの声を、空いた時間に取っておく（圏外でも聞けるように）
// items: 問、lessons: レッスンの id（先に取る）
export function warmVoice(items, lessons = []) {
  if (!useRec() || !navigator.serviceWorker?.controller || !navigator.onLine || navigator.connection?.saveData || !('caches' in self)) return;
  const list = [...(lessons || []).filter(Boolean).map((lesson) => ({ lesson })), ...(items || []).filter(Boolean).slice(0, 80)];
  if (!list.length) return;
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 300));
  const keep = new Set();
  let i = 0, c = null;
  const step = async () => {
    if (!useRec() || !navigator.onLine) return;
    try {
      c = c || await caches.open(VOICE_CACHE);
      const it = list[i++];
      if (!it) { trim(keep); return; }
      let v = null, urls = [];
      if (it.lesson) { v = await lessonVoiceFor(it.lesson, await loadLesson(it.lesson)); urls = lessonClips(v); }
      else { v = await voiceFor(it); urls = clipList(v); }
      if (v) {
        keep.add(v.id);
        for (const u of urls) {
          if (await c.match(u)) continue;
          const r = await fetch(u); // service worker が hoshi-voice にしまう
          if (!r.ok) break;
          noteSize(u, (await r.arrayBuffer()).byteLength);
        }
        const L = ledger(); if (L[v.id]) L[v.id][0] = Math.max(L[v.id][0], nowSec());
      }
    } catch { return; }
    idle(step);
  };
  setTimeout(() => idle(step), 6000);
}
