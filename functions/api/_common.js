const ALLOWED = ['https://sibi12325.github.io'];

export function cors(request) {
  const origin = request.headers.get('Origin') || '';
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (ALLOWED.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, GET, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h.Vary = 'Origin';
  }
  return h;
}

export const json = (request, body, status = 200) => new Response(JSON.stringify(body), { status, headers: cors(request) });

export const clip = (v, n) => {
  if (v === undefined || v === null) return null;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? s.slice(0, n) : s;
};

export const okUid = (u) => typeof u === 'string' && /^[a-z0-9-]{8,40}$/.test(u);
