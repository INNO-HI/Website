// GET /api/qa/logout — clears the session cookie.
const out = () =>
  new Response(null, { status: 303, headers: { location: '/qa/', 'cache-control': 'no-store', 'set-cookie': 'innohi_qa=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' } });
export function GET() { return out(); }
export function POST() { return out(); }
