// Server-side gate for the internal QA sheet (/qa) and its API (/api/qa/*).
// Nothing under /qa is served until the visitor holds a valid signed session cookie.
export const config = { matcher: ['/qa', '/qa/:path*', '/api/qa/:path*'] };

const COOKIE = 'innohi_qa';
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

const next = () => new Response(null, { headers: { 'x-middleware-next': '1' } });
const NO = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };

export default async function middleware(req: Request) {
  const url = new URL(req.url);
  const p = url.pathname;
  if (p === '/api/qa/login' || p === '/api/qa/logout') return next();
  if (p === '/qa') return new Response(null, { status: 308, headers: { location: '/qa/' + url.search } });
  if (await hasSession(req)) return next();
  if (p.startsWith('/api/')) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json', ...NO } });
  }
  if (p === '/qa/' || p === '/qa/index.html') {
    return new Response(loginPage(url.searchParams.get('e'), !process.env.QA_PASSWORD), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...NO } });
  }
  return new Response('Unauthorized', { status: 401, headers: { 'content-type': 'text/plain', ...NO } });
}

function loginPage(e: string | null, unset: boolean): string {
  const msg = unset ? '아직 비밀번호가 설정되지 않았습니다. 관리자에게 문의해 주세요.'
    : e === 'lock' ? '시도가 너무 많습니다. 15분 뒤 다시 시도해 주세요.'
    : e ? '비밀번호가 맞지 않습니다.' : '';
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>이노하이 QA 관리 시트</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.min.css">
<style>*{box-sizing:border-box;margin:0}body{min-height:100vh;display:grid;place-items:center;background:#f7f8fa;font:15px/1.5 Pretendard,"Apple SD Gothic Neo",system-ui,sans-serif;color:#191f28;padding:24px}
form{width:min(360px,100%);background:#fff;border-radius:24px;padding:32px 28px;box-shadow:0 1px 2px rgba(17,24,39,.04),0 16px 40px -18px rgba(17,24,39,.22)}
h1{font-size:22px;font-weight:800;letter-spacing:-.03em}p{color:#6b7684;font-size:13.5px;margin-top:4px}
input{width:100%;margin-top:22px;padding:13px 14px;border:0;border-radius:12px;background:#f2f4f6;font:inherit;outline:none}input:focus{box-shadow:0 0 0 2px #3182f6}
button{width:100%;margin-top:10px;padding:13px;border:0;border-radius:12px;background:#191f28;color:#fff;font:inherit;font-weight:700;cursor:pointer}
.e{color:#e5484d;font-size:13px;margin-top:10px;min-height:1em}</style></head>
<body><form method="post" action="/api/qa/login"><h1>이노하이 QA 관리 시트</h1><p>팀 비밀번호를 입력해 주세요.</p>
<input type="password" name="password" autocomplete="current-password" required autofocus aria-label="비밀번호"${unset ? ' disabled' : ''}>
<button type="submit"${unset ? ' disabled' : ''}>들어가기</button><div class="e" role="alert">${msg}</div></form></body></html>`;
}
