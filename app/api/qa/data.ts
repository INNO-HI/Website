// /api/qa/data — shared QA issues and project info, stored in Upstash Redis (Vercel Marketplace).
// GET  → { items: {id: doc}, projects: {key: doc} }
// POST { col, id, doc } to save, { col, id, del: true } to delete.
const COOKIE = 'innohi_qa';
const COLS: Record<string, string> = { items: 'qa:items', projects: 'qa:projects' };
const enc = new TextEncoder();

async function hmac(msg: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, enc.encode(msg));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function hasSession(req: Request): Promise<boolean> {
  const pw = process.env.QA_PASSWORD;
  if (!pw) return false;
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)'));
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  return same(await hmac('qa:' + exp, (process.env.QA_SECRET || '') + '|' + pw), sig);
}
const redisCfg = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});
async function redis(cmd: (string | number)[]): Promise<unknown> {
  const { url, token } = redisCfg();
  const r = await fetch(url!, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return ((await r.json()) as { result: unknown }).result;
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const toObj = (flat: unknown) => {
  const a = Array.isArray(flat) ? (flat as string[]) : [];
  const o: Record<string, unknown> = {};
  for (let i = 0; i + 1 < a.length; i += 2) { try { o[a[i]] = JSON.parse(a[i + 1]); } catch { /* skip */ } }
  return o;
};

export async function GET(req: Request) {
  if (!(await hasSession(req))) return json({ error: 'unauthorized' }, 401);
  if (!redisCfg().url) return json({ error: 'storage-not-configured' }, 503);
  try {
    const [items, projects] = await Promise.all([redis(['HGETALL', COLS.items]), redis(['HGETALL', COLS.projects])]);
    return json({ items: toObj(items), projects: toObj(projects) });
  } catch { return json({ error: 'storage-error' }, 502); }
}

export async function POST(req: Request) {
  if (!(await hasSession(req))) return json({ error: 'unauthorized' }, 401);
  if (!(req.headers.get('content-type') || '').includes('application/json')) return json({ error: 'bad-request' }, 400);
  if (!redisCfg().url) return json({ error: 'storage-not-configured' }, 503);
  let b: { col?: string; id?: string; doc?: unknown; del?: boolean };
  try { b = await req.json(); } catch { return json({ error: 'bad-request' }, 400); }
  const key = COLS[b.col || ''];
  if (!key || typeof b.id !== 'string' || !/^[\w-]{1,100}$/.test(b.id)) return json({ error: 'bad-request' }, 400);
  try {
    if (b.del) { await redis(['HDEL', key, b.id]); return json({ ok: true }); }
    if (!b.doc || typeof b.doc !== 'object' || Array.isArray(b.doc)) return json({ error: 'bad-request' }, 400);
    const s = JSON.stringify(b.doc);
    if (s.length > 50000) return json({ error: 'too-large' }, 413);
    await redis(['HSET', key, b.id, s]);
    return json({ ok: true });
  } catch { return json({ error: 'storage-error' }, 502); }
}
