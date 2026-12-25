// POST /api/feedback  {uid, message, state, recentLocal}
// Saves the note with that person's last 15 events from the last 2 days.
// Stored as plain text through bound parameters only, never built into SQL or shown as HTML.
import { json, clip, okUid, cors, readJson, fail, limited, tooMany } from './_common.js';

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestPost({ request, env }) {
  const { body: b, error } = await readJson(request, 40000);
  if (error) return fail(request, error);
  const msg = typeof b.message === 'string' ? b.message.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim() : '';
  if (!okUid(b.uid) || !msg) return fail(request, [400, 'bad request']);
  if (msg.length > 3000) return fail(request, [413, 'too long']);
  if (await limited(request, env, 'feedback', 8, 3600)) return tooMany(request);
  const { results } = await env.DB.prepare(
    "SELECT ts, kind, input, output, error FROM events WHERE uid = ? AND ts > datetime('now', '-2 days') ORDER BY id DESC LIMIT 15",
  ).bind(b.uid).all();
  const browser = Array.isArray(b.recentLocal) ? b.recentLocal.slice(-15).map((x) => clip(x, 2000)) : [];
  const recent = { server: results || [], browser };
  await env.DB.prepare('INSERT INTO feedback (uid, message, page_state, recent, ua) VALUES (?, ?, ?, ?, ?)')
    .bind(b.uid, msg, clip(b.state, 8000), clip(recent, 60000), clip(request.headers.get('User-Agent'), 300))
    .run();
  return json(request, { ok: true });
}
