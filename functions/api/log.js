// POST /api/log  {uid, kind: 'search' | 'error' | 'live' | 'board', input, output, error}
// Stored as plain text through bound parameters only, never built into SQL.
import { json, clip, okUid, cors, readJson, fail, limited, tooMany } from './_common.js';

const KINDS = ['search', 'error', 'live', 'board'];

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestPost({ request, env }) {
  const { body: b, error } = await readJson(request, 20000);
  if (error) return fail(request, error);
  if (!okUid(b.uid) || !KINDS.includes(b.kind)) return fail(request, [400, 'bad request']);
  if (await limited(request, env, 'log', 300, 600)) return tooMany(request);
  await env.DB.prepare('INSERT INTO events (uid, kind, input, output, error, ua) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(b.uid, b.kind, clip(b.input, 6000), clip(b.output, 6000), clip(b.error, 2000), clip(request.headers.get('User-Agent'), 300))
    .run();
  // Keep 90 days of logs. Clean up now and then.
  if (Math.random() < 0.02) await env.DB.prepare("DELETE FROM events WHERE ts < datetime('now', '-90 days')").run();
  return json(request, { ok: true });
}
