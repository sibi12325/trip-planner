// POST /api/feedback  {uid, message, state, recentLocal}
// Saves the note with that person's last 15 events from the last 2 days.
import { json, clip, okUid, cors } from './_common.js';

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestPost({ request, env }) {
  if (Number(request.headers.get('Content-Length') || 0) > 40000) return json(request, { ok: false, error: 'too big' }, 413);
  let b;
  try { b = await request.json(); } catch { return json(request, { ok: false, error: 'bad json' }, 400); }
  const msg = typeof b.message === 'string' ? b.message.trim() : '';
  if (!okUid(b.uid) || !msg) return json(request, { ok: false, error: 'bad request' }, 400);
  const { results } = await env.DB.prepare(
    "SELECT ts, kind, input, output, error FROM events WHERE uid = ? AND ts > datetime('now', '-2 days') ORDER BY id DESC LIMIT 15",
  ).bind(b.uid).all();
  const recent = { server: results || [], browser: Array.isArray(b.recentLocal) ? b.recentLocal.slice(-15) : [] };
  await env.DB.prepare('INSERT INTO feedback (uid, message, page_state, recent, ua) VALUES (?, ?, ?, ?, ?)')
    .bind(b.uid, clip(msg, 3000), clip(b.state, 8000), clip(recent, 60000), clip(request.headers.get('User-Agent'), 300))
    .run();
  return json(request, { ok: true });
}
