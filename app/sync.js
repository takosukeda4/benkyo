// GitHub の秘密の gist（progress.json）で PC とスマホの記録をそろえる。token は端末の中だけ
import { st, local, merge, foldLog, replaceState, onSave } from './store.js';
import { D } from './data.js';
import { nowSec } from './util.js';

const API = 'https://api.github.com/gists';
const FILE = 'progress.json';
export const syncConf = () => ({ gist: local.get('gist', ''), token: local.get('token', '') });
export const syncReady = () => { const c = syncConf(); return !!(c.gist && c.token); };

async function api(method, url, body) {
  const { token } = syncConf();
  const r = await fetch(url, {
    method,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!r.ok) {
    const msg = r.status === 401 ? 'token が使えません（期限切れか貼り間違い）' : r.status === 404 ? 'gist が見つかりません（id か token の権限を確かめてください）' : r.status === 403 ? '権限が足りません（Gists の読み書きを付けてください）' : `GitHub ${r.status}`;
    throw new Error(msg);
  }
  return r.status === 204 ? null : r.json();
}

// gist に書く形（SCHEMA.md「同期の形」）
export function toRemote(s, log = []) {
  const lit = {};
  for (const [id, it] of Object.entries(s.items)) if (it.box >= 3) { const c = D.items.get(id)?.cat || id.split('-')[0]; lit[c] = (lit[c] || 0) + 1; }
  const cut = Math.floor(Date.now() / 1000) - 60 * 86400;
  return {
    v: 1, app: 'hoshi-no-shosai', updated: nowSec(),
    examA: s.settings.examA, examB: s.settings.examB,
    items: s.items, lessons: s.lessons, days: s.days, pm: s.pm, mock: s.mock,
    settings: s.settings, lit,
    log: (log || []).filter((r) => Array.isArray(r) && r[2] > cut),
  };
}

async function pull() {
  const { gist } = syncConf();
  const g = await api('GET', `${API}/${gist}`);
  const f = g.files && g.files[FILE];
  if (!f) return {};
  let txt = f.content;
  if (f.truncated && f.raw_url) txt = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  try { return JSON.parse(txt || '{}') || {}; } catch { return {}; }
}

export async function createGist() {
  const g = await api('POST', API, { description: '星の書斎 progress', public: false, files: { [FILE]: { content: JSON.stringify(toRemote(st), null, 0) } } });
  local.set('gist', g.id);
  local.set('syncAt', nowSec());
  return g.id;
}

let busy = null;
export function syncNow() {
  if (busy) return busy;
  busy = (async () => {
    try {
      let remote = await pull();
      let m = merge(st, remote);
      foldLog(m, remote.log);
      // 書く直前にもう一度読んで、その間に足された答えを拾う
      const again = await pull();
      if ((again.updated || 0) !== (remote.updated || 0) || (again.log || []).length !== (remote.log || []).length) {
        m = merge(m, again); foldLog(m, again.log); remote = again;
      }
      replaceState(m);
      const { gist } = syncConf();
      await api('PATCH', `${API}/${gist}`, { files: { [FILE]: { content: JSON.stringify(toRemote(m, remote.log)) } } });
      local.set('syncAt', nowSec());
      local.set('syncErr', '');
      return true;
    } catch (e) {
      local.set('syncErr', e.message || String(e));
      throw e;
    } finally { busy = null; }
  })();
  return busy;
}

// 変更のあと少し待ってから、開いたとき、圏内に戻ったときに自動でそろえる
let timer = null;
let suppress = false;
export function initAutoSync(onDone) {
  const run = () => { if (!syncReady() || !navigator.onLine) return; suppress = true; syncNow().then(() => onDone?.()).catch(() => {}).finally(() => { suppress = false; }); };
  onSave(() => { if (suppress || !syncReady()) return; clearTimeout(timer); timer = setTimeout(run, 15000); });
  addEventListener('online', run);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { const at = local.get('syncAt', 0); if (nowSec() - at > 300) run(); } });
  run();
}
