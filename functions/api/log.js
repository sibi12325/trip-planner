// POST /api/log  {uid, kind: 'search' | 'error' | 'live' | 'board', input, output, error}
import { json, clip, okUid, cors } from './_common.js';

const KINDS = ['search', 'error', 'live', 'board'];

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestPost({ request, env }) {
  if (Number(request.headers.get('Content-Length') || 0) > 20000) return json(request, { ok: false, error: 'too big' }, 413);
  let b;
  try { b = await request.json(); } catch { return json(request, { ok: false, error: 'bad json' }, 400); }
  if (!okUid(b.uid) || !KINDS.includes(b.kind)) return json(request, { ok: false, error: 'bad request' }, 400);
  await env.DB.prepare('INSERT INTO events (uid, kind, input, output, error, ua) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(b.uid, b.kind, clip(b.input, 6000), clip(b.output, 6000), clip(b.error, 2000), clip(request.headers.get('User-Agent'), 300))
    .run();
  // Keep 90 days of logs. Clean up now and then.
  if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM events WHERE ts < datetime('now', '-90 days')").run();
  return json(request, { ok: true });
}
