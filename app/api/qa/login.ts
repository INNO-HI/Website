// POST /api/qa/login — checks the team password and sets a signed, HttpOnly session cookie (30 days).
const COOKIE = 'innohi_qa';
const MAX_AGE = 60 * 60 * 24 * 30;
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
const redisCfg = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});
async function redis(cmd: (string | number)[]): Promise<unknown> {
  const { url, token } = redisCfg();
  if (!url || !token) return null;
  const r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) return null;
  return ((await r.json()) as { result: unknown }).result;
}
const go = (to: string, cookie?: string) =>
  new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });

export async function POST(req: Request) {
  const pw = process.env.QA_PASSWORD;
  if (!pw) return go('/qa/');
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  const key = 'qa:fail:' + ip;
  if (Number(await redis(['GET', key])) >= 10) return go('/qa/?e=lock');

  let given = '';
  try { given = String((await req.formData()).get('password') || ''); } catch { /* empty */ }
  const ok = same(await hmac('pw', given), await hmac('pw', pw));
  if (!ok) {
    await redis(['INCR', key]);
    await redis(['EXPIRE', key, 900]);
    await new Promise((r) => setTimeout(r, 600));
    return go('/qa/?e=1');
  }
  await redis(['DEL', key]);
  const exp = String(Date.now() + MAX_AGE * 1000);
  const sig = await hmac('qa:' + exp, (process.env.QA_SECRET || '') + '|' + pw);
  return go('/qa/', `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${MAX_AGE}`);
}
