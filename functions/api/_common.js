// Shared bits for the API: CORS, safe JSON in and out, and a small rate limiter.
const ALLOWED = ['https://sibi12325.github.io'];

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export function cors(request) {
  const origin = request.headers.get('Origin') || '';
  const h = { ...BASE_HEADERS };
  if (ALLOWED.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, GET, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '600';
    h.Vary = 'Origin';
  }
  return h;
}

export const json = (request, body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...cors(request), ...extra } });

export const clip = (v, n) => {
  if (v === undefined || v === null) return null;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? s.slice(0, n) : s;
};

export const okUid = (u) => typeof u === 'string' && /^[a-z0-9-]{8,40}$/.test(u);

// Writes only come from this site (or the old GitHub Pages copy). Browsers always send Origin on a
// cross-site POST, so another website can't make a visitor's browser post here.
export function sameSite(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // scripts and curl send none; the rate limit still applies to them
  if (ALLOWED.includes(origin)) return true;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

// Read a JSON body with a hard size cap. Content-Length can be left off or faked,
// so count the bytes as they arrive and stop at the cap.
export async function readJson(request, max) {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return { error: [415, 'send JSON'] };
  if (!sameSite(request)) return { error: [403, 'not allowed'] };
  if (Number(request.headers.get('Content-Length') || 0) > max) return { error: [413, 'too big'] };
  if (!request.body) return { error: [400, 'bad json'] };
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { try { await reader.cancel(); } catch { /* fine */ } return { error: [413, 'too big'] }; }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { buf.set(c, at); at += c.byteLength; }
  try {
    const body = JSON.parse(new TextDecoder().decode(buf));
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: [400, 'bad json'] };
    return { body };
  } catch { return { error: [400, 'bad json'] }; }
}

export const fail = (request, [status, error]) => json(request, { ok: false, error }, status);

// Fixed-window rate limit kept in D1. The key is a hash of the visitor's IP, the action and the day,
// so no raw IP is stored. Old windows are cleared out now and then.
async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function limited(request, env, action, max, windowSec) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Math.floor(Date.now() / 1000);
  const win = now - (now % windowSec);
  const key = await sha(`${action}|${ip}|${new Date().toISOString().slice(0, 10)}`);
  try {
    const row = await env.DB.prepare(
      'INSERT INTO hits (k, win, n) VALUES (?, ?, 1) ON CONFLICT (k, win) DO UPDATE SET n = n + 1 RETURNING n',
    ).bind(key, win).first();
    if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM hits WHERE win < ?').bind(now - 86400).run();
    return !!row && row.n > max;
  } catch {
    return false; // never lock everyone out because the limiter itself broke
  }
}

export const tooMany = (request) => json(request, { ok: false, error: 'slow down' }, 429, { 'Retry-After': '600' });
