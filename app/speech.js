// 読み上げ（Web Speech API・日本語）
import { st } from './store.js';

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
let voice = null;
function pickVoice() {
  if (!canSpeak) return;
  const vs = speechSynthesis.getVoices().filter((v) => /^ja/i.test(v.lang));
  voice = vs.find((v) => /Nanami|Google|Kyoko|Haruka|O-ren/i.test(v.name)) || vs[0] || null;
}
if (canSpeak) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }

// 日本語の声があるか（無ければ動画モードは時間で進める）
export function hasJaVoice() { if (canSpeak && !voice) pickVoice(); return !!voice; }

// 文に分ける（。！？と改行）。「…。」の閉じかっこは前の文に付け、短すぎるかけらも前にまぜる
export function sentences(t) {
  const out = [];
  for (let s of String(t || '').split(/\x5Cn|\n|(?<=[。！？!?])/)) {
    s = s.trim();
    if (!s) continue;
    const close = /^[」』）)】〕]+/.exec(s);
    if (close && out.length) { out[out.length - 1] += close[0]; s = s.slice(close[0].length).trim(); if (!s) continue; }
    if (out.length && s.length <= 3 && !/[。！？!?]$/.test(out[out.length - 1])) out[out.length - 1] += s;
    else out.push(s);
  }
  return out.filter((s) => s !== '。');
}

// 1 回に読む長さ：長い文は途中で切れる端末があるので、読点で 80 字までに分ける
const MAXLEN = 80;
function chunks(s) {
  if (s.length <= MAXLEN) return [s];
  const out = [];
  let cur = '';
  for (const p of s.split(/(?<=[、，,])/)) {
    if (cur && (cur + p).length > MAXLEN) { out.push(cur); cur = ''; }
    cur += p;
  }
  if (cur) out.push(cur);
  return out;
}

// 録音の声は 1 つの <audio> を使い回す（iOS はタップの中で一度鳴らすと、あとも鳴らせる）
let audioEl = null;
export const sharedAudio = () => { if (!audioEl) { audioEl = new Audio(); audioEl.preload = 'auto'; } return audioEl; };

let token = 0;
export const curToken = () => token;
// 読み上げも録音も止める
export function stop() {
  token += 1;
  if (canSpeak) speechSynthesis.cancel();
  if (audioEl) { audioEl.onended = audioEl.onerror = null; try { audioEl.pause(); } catch { /* */ } }
}

// parts: [{text, onStart}] を順に読む。止めたら onEnd は呼ばない。読めない端末や、ひとつも読めなかったとき（許可が無いなど）は onEnd(false)
// opts.rate で速さを変えられる（無ければ設定の速さ）。opts.keep は止めずに続ける（録音の合間に読むとき）
export function speakParts(parts, { onEnd, rate, keep } = {}) {
  if (!canSpeak) { onEnd?.(false); return; }
  if (!keep) stop();
  const my = token;
  const queue = [];
  parts.forEach((p, i) => sentences(p.text).flatMap(chunks).forEach((s, j) => queue.push({ s, first: j === 0, i, p })));
  let k = 0, said = 0;
  const next = () => {
    if (my !== token) return;
    if (k >= queue.length) { onEnd?.(said > 0 || !queue.length); return; }
    const q = queue[k++];
    if (q.first) q.p.onStart?.(q.i);
    const u = new SpeechSynthesisUtterance(q.s);
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = Math.min(2, Math.max(0.5, Number(rate) || Number(st?.settings?.rate) || 1));
    u.onend = () => { said += 1; next(); };
    u.onerror = () => { if (my === token) next(); };
    speechSynthesis.speak(u);
  };
  next();
}
export const speak = (text, opts) => speakParts([{ text }], opts);
