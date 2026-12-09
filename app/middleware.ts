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
    : e ? '비밀번호가 맞지 않습니다. 다시 확인해 주세요.' : '';
  const dis = unset || e === 'lock' ? ' disabled' : '';
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>이노하이 QA 관리 시트 · 로그인</title><link rel="icon" href="/favicon.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.min.css">
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{min-height:100vh;display:grid;place-items:center;background:#fbfbfd;font:15px/1.5 Pretendard,"Apple SD Gothic Neo",system-ui,sans-serif;color:#191f28;padding:24px;overflow:hidden;-webkit-font-smoothing:antialiased}
.bg{position:fixed;inset:0;z-index:-2;overflow:hidden}
.bg i{position:absolute;width:52vmax;height:52vmax;border-radius:50%;filter:blur(70px);opacity:.55;animation:drift 18s ease-in-out infinite alternate}
.bg i:nth-child(1){background:#ffc78a;left:-14vmax;top:-18vmax}
.bg i:nth-child(2){background:#9fe0bd;right:-16vmax;top:6vmax;animation-delay:-6s;animation-duration:22s}
.bg i:nth-child(3){background:#a9c6ff;left:18vmax;bottom:-26vmax;animation-delay:-12s;animation-duration:20s}
@keyframes drift{0%{transform:translate(0,0) scale(1)}50%{transform:translate(6vmax,4vmax) scale(1.08)}100%{transform:translate(-4vmax,-3vmax) scale(.96)}}
.grid{position:fixed;inset:0;z-index:-1;background-image:radial-gradient(rgba(25,31,40,.07) 1px,transparent 1px);background-size:22px 22px;-webkit-mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%);mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%)}
.wrap{position:relative;width:min(400px,100%)}
.chip{position:absolute;z-index:0;font-size:12.5px;font-weight:700;padding:8px 13px;border-radius:999px;background:rgba(255,255,255,.75);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 10px 30px -12px rgba(25,31,40,.28),0 0 0 1px rgba(255,255,255,.8);white-space:nowrap;animation:float 6s ease-in-out infinite;display:flex;align-items:center;gap:7px}
.chip b{width:8px;height:8px;border-radius:50%;background:var(--c)}
.c1{--c:#f08a1c;left:-118px;top:40px}
.c2{--c:#3182f6;right:-128px;top:120px;animation-delay:-2s}
.c3{--c:#00a35a;left:-96px;bottom:70px;animation-delay:-4s}
@keyframes float{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-10px) rotate(2deg)}}
@media(max-width:720px){.chip{display:none}}
form{position:relative;z-index:1;background:rgba(255,255,255,.78);backdrop-filter:blur(22px) saturate(1.4);-webkit-backdrop-filter:blur(22px) saturate(1.4);border-radius:30px;padding:36px 30px 28px;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 0 0 1px rgba(25,31,40,.05),0 30px 70px -30px rgba(25,31,40,.35);animation:rise .9s cubic-bezier(.16,1,.3,1) both}
@keyframes rise{from{opacity:0;transform:translateY(24px) scale(.97);filter:blur(8px)}to{opacity:1;transform:none;filter:blur(0)}}
.logo{display:block;height:20px;width:auto;margin-bottom:26px;opacity:.9}
.badge{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:700;color:#3182f6;background:#e8f3ff;padding:5px 10px;border-radius:999px}
.badge svg{width:12px;height:12px}
h1{font-size:28px;font-weight:800;letter-spacing:-.04em;line-height:1.2;margin-top:12px}
h1 span{background:linear-gradient(90deg,#f08a1c,#00a35a 50%,#3182f6);-webkit-background-clip:text;background-clip:text;color:transparent}
.sub{color:#6b7684;font-size:14px;margin-top:8px}
.field{position:relative;margin-top:26px}
input{width:100%;padding:15px 48px 15px 16px;border:0;border-radius:14px;background:#f2f4f6;font:inherit;font-size:16px;outline:none;transition:box-shadow .2s,background .2s;letter-spacing:.02em}
input:focus{background:#fff;box-shadow:0 0 0 2px #3182f6,0 8px 24px -12px rgba(49,130,246,.5)}
input::placeholder{color:#b0b8c1;letter-spacing:0}
.eye{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:36px;height:36px;border:0;border-radius:10px;background:transparent;color:#8b95a1;cursor:pointer;display:grid;place-items:center}
.eye:hover{background:rgba(25,31,40,.06);color:#191f28}
.eye svg{width:20px;height:20px}
.caps{font-size:12px;color:#f08a1c;margin-top:8px;display:none}
.caps.on{display:block}
button.go{position:relative;width:100%;margin-top:12px;padding:15px;border:0;border-radius:14px;background:#191f28;color:#fff;font:inherit;font-weight:700;font-size:15px;cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:8px;transition:transform .2s,box-shadow .2s}
button.go:hover{transform:translateY(-1px);box-shadow:0 14px 30px -14px rgba(25,31,40,.6)}
button.go::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(255,255,255,.22) 50%,transparent 65%);transform:translateX(-100%);animation:shine 3.2s ease-in-out infinite 1.2s}
@keyframes shine{60%,100%{transform:translateX(100%)}}
button.go svg{width:16px;height:16px;transition:transform .2s}
button.go:hover svg{transform:translateX(3px)}
button.go.wait span,button.go.wait svg{opacity:0}
button.go.wait::before{content:"";position:absolute;width:18px;height:18px;border-radius:50%;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;animation:spin .7s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
button:disabled,input:disabled{opacity:.5;cursor:not-allowed}
.e{display:flex;align-items:center;gap:6px;color:#e5484d;font-size:13px;font-weight:600;margin-top:12px}
.e:empty{display:none}
form.shake{animation:rise .9s cubic-bezier(.16,1,.3,1) both,shake .45s .35s}
@keyframes shake{20%{transform:translateX(-8px)}40%{transform:translateX(7px)}60%{transform:translateX(-5px)}80%{transform:translateX(3px)}}
.foot{display:flex;justify-content:space-between;align-items:center;margin-top:22px;padding-top:18px;border-top:1px solid rgba(25,31,40,.06);font-size:12.5px;color:#8b95a1}
.foot a{color:#6b7684;text-decoration:none;font-weight:600}
.foot a:hover{color:#191f28}
.lock{display:inline-flex;align-items:center;gap:5px}
.lock svg{width:13px;height:13px}
@media(prefers-reduced-motion:reduce){.bg i,.chip,form,form.shake,button.go::after{animation:none}}
</style></head>
<body><div class="bg" aria-hidden="true"><i></i><i></i><i></i></div><div class="grid" aria-hidden="true"></div>
<div class="wrap">
<span class="chip c1" aria-hidden="true"><b></b>이슈 등록됨</span>
<span class="chip c2" aria-hidden="true"><b></b>진행 중</span>
<span class="chip c3" aria-hidden="true"><b></b>재검증 통과</span>
<form method="post" action="/api/qa/login" class="${e ? 'shake' : ''}" id="f">
<img class="logo" src="/innohi-logo-dark.png" alt="INNO-HI">
<span class="badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>팀 전용</span>
<h1><span>QA</span> 관리 시트</h1>
<p class="sub">이노하이 팀이 함께 쓰는 공간이에요.<br>팀 비밀번호로 들어와 주세요.</p>
<div class="field"><input type="password" name="password" id="pw" placeholder="팀 비밀번호" autocomplete="current-password" required autofocus aria-label="팀 비밀번호" aria-describedby="err"${dis}>
<button class="eye" type="button" id="eye" aria-label="비밀번호 보기"${dis}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button></div>
<div class="caps" id="caps">Caps Lock이 켜져 있어요.</div>
<button class="go" type="submit" id="go"${dis}><span>들어가기</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
<div class="e" id="err" role="alert">${msg}</div>
<div class="foot"><span class="lock"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>30일간 로그인 유지</span><a href="/">innohi.ai.kr →</a></div>
</form></div>
<script>
(function(){var pw=document.getElementById('pw'),eye=document.getElementById('eye'),f=document.getElementById('f'),go=document.getElementById('go'),caps=document.getElementById('caps');
eye.addEventListener('click',function(){var v=pw.type==='password';pw.type=v?'text':'password';eye.setAttribute('aria-label',v?'비밀번호 숨기기':'비밀번호 보기');pw.focus()});
pw.addEventListener('keyup',function(ev){caps.classList.toggle('on',!!(ev.getModifierState&&ev.getModifierState('CapsLock')))});
f.addEventListener('submit',function(){go.classList.add('wait');go.setAttribute('aria-busy','true')});
})();
</script></body></html>`;
}
