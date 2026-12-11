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

// 長い文は途中で切れる端末があるので、句点で分けて順に読む
const split = (t) => String(t || '').replace(/\\n|\n/g, '。').split(/(?<=[。！？!?])/).map((s) => s.trim()).filter((s) => s && s !== '。');

let token = 0;
export function stop() { token += 1; if (canSpeak) speechSynthesis.cancel(); }

// parts: [{text, onStart}] を順に読む。止めたら false で終わる
export function speakParts(parts, { onEnd } = {}) {
  if (!canSpeak) { onEnd?.(false); return; }
  stop();
  const my = token;
  const queue = [];
  parts.forEach((p, i) => split(p.text).forEach((s, j) => queue.push({ s, first: j === 0, i, p })));
  let k = 0;
  const next = () => {
    if (my !== token) return;
    if (k >= queue.length) { onEnd?.(true); return; }
    const q = queue[k++];
    if (q.first) q.p.onStart?.(q.i);
    const u = new SpeechSynthesisUtterance(q.s);
    u.lang = 'ja-JP';
    if (voice) u.voice = voice;
    u.rate = Number(st?.settings?.rate) || 1;
    u.onend = next;
    u.onerror = () => { if (my === token) next(); };
    speechSynthesis.speak(u);
  };
  next();
}
export const speak = (text, opts) => speakParts([{ text }], opts);
