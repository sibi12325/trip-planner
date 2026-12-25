// Pin boards. No accounts: a board code opens and edits a board on any device,
// and a share id opens it read-only. Boards are deleted 7 days after their last change.
//   GET  /api/board?code=ABCD-2345     -> { ok, code, share, pins, updated, expires }
//   GET  /api/board?share=k3j9x2m8qp   -> { ok, share, pins, updated, expires, readonly: true }
//   POST /api/board { code?, op: 'add', pin }        (no code: makes a new board)
//   POST /api/board { code, op: 'remove', id }
import { json, cors, readJson, fail, limited, tooMany } from './_common.js';
import { cleanState } from '../../docs/js/clean.js';

// Same defaults as the page, used only to fill gaps when a pin's saved trip is cleaned.
const STATE_DEFAULTS = {
  from: 'PER', to: null, people: 1, depart: '2027-01-01', returnDate: '2027-01-08', oneWay: false, nights: 7,
  cabin: 'economy', style: 'mid', time: 'any', passport: 'AU',
  f: { excludeAirlines: [], maxStops: '', noBudget: false, maxHours: '', bags: 1, sort: 'recommended' },
  s: { types: [], areas: [], maxNight: '', sort: 'cheapest' },
  d: { food: 'auto', activities: true, transport: true },
  x: { insurance: true, transfers: true, esim: true, perthParking: false },
  pick: { flight: null, stay: null }, touched: {},
};

const WEEK = 7 * 24 * 60 * 60 * 1000;
const MAX_PINS = 60;
const MAX_PIN_CHARS = 9000;
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const okCode = (c) => typeof c === 'string' && /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(c);
const okShare = (s) => typeof s === 'string' && /^[a-z0-9]{10}$/.test(s);
const okId = (s) => typeof s === 'string' && /^[a-z0-9]{4,24}$/.test(s);

// Uniform random picks: bytes that would make some letters more likely than others are thrown away.
function rand(n, alpha) {
  const cap = 256 - (256 % alpha.length);
  let out = '';
  while (out.length < n) {
    const b = new Uint8Array(n * 2);
    crypto.getRandomValues(b);
    for (const x of b) if (x < cap && out.length < n) out += alpha[x % alpha.length];
  }
  return out;
}
const newCode = () => `${rand(4, ALPHA)}-${rand(4, ALPHA)}`;
const newShare = () => rand(10, 'abcdefghijkmnpqrstuvwxyz23456789');

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
// Names shown on the board: letters in any language, spaces and a little punctuation, nothing that can open a tag.
const str = (v, n) => (typeof v === 'string' && /^[\p{L}\p{M}\p{N} .,'’&()\/-]*$/u.test(v) ? v.trim().slice(0, n) : '');

// Keep only the fields the board shows, so a pin can't carry anything else.
function cleanPin(p) {
  if (!p || typeof p !== 'object' || !okId(p.id)) return null;
  const t = p.total || {};
  const pin = {
    id: p.id,
    city: str(p.city, 60),
    country: str(p.country, 60),
    cc: /^[A-Z]{2}$/.test(p.cc) ? p.cc : '',
    iata: /^[A-Z]{3}$/.test(p.iata) ? p.iata : '',
    from: str(p.from, 60),
    lat: num(p.lat, -90, 90),
    lon: num(p.lon, -180, 180),
    people: num(p.people, 1, 20),
    nights: num(p.nights, 0, 400),
    depart: /^\d{4}-\d{2}-\d{2}$/.test(p.depart) ? p.depart : '',
    ret: /^\d{4}-\d{2}-\d{2}$/.test(p.ret) ? p.ret : '',
    style: ['budget', 'mid', 'comfort'].includes(p.style) ? p.style : 'mid',
    total: { low: num(t.low, 0, 1e7), high: num(t.high, 0, 1e7), mid: num(t.mid, 0, 1e7), suggested: num(t.suggested, 0, 1e7) },
    state: p.state && typeof p.state === 'object' && !Array.isArray(p.state) ? cleanState(p.state, STATE_DEFAULTS) : null,
    done: !!p.done,
    at: num(p.at, 0, 1e14) || Date.now(),
  };
  if (pin.lat === null || pin.lon === null || !pin.city || !pin.state || !pin.state.to) return null;
  if (JSON.stringify(pin).length > MAX_PIN_CHARS) return null;
  return pin;
}

const parsePins = (t) => { try { const a = JSON.parse(t || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

async function sweep(env) {
  if (Math.random() < 0.1) await env.DB.prepare('DELETE FROM boards WHERE updated_at < ?').bind(Date.now() - WEEK).run();
}

const view = (row, owner) => {
  const out = { ok: true, share: row.share, pins: parsePins(row.pins), updated: row.updated_at, expires: row.updated_at + WEEK };
  if (owner) out.code = row.code; else out.readonly = true;
  return out;
};

export const onRequestOptions = ({ request }) => new Response(null, { status: 204, headers: cors(request) });

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const code = (u.searchParams.get('code') || '').toUpperCase();
  const share = u.searchParams.get('share') || '';
  if (await limited(request, env, 'board-get', 120, 600)) return tooMany(request);
  let row = null;
  if (okCode(code)) row = await env.DB.prepare('SELECT * FROM boards WHERE code = ?').bind(code).first();
  else if (okShare(share)) row = await env.DB.prepare('SELECT * FROM boards WHERE share = ?').bind(share).first();
  else return json(request, { ok: false, error: 'bad request' }, 400);
  await sweep(env);
  if (!row || row.updated_at < Date.now() - WEEK) {
    // Someone trying codes at random gets cut off quickly. 20 misses per IP per hour.
    if (await limited(request, env, 'board-miss', 20, 3600)) return tooMany(request);
    return json(request, { ok: false, error: 'not found' }, 404);
  }
  return json(request, view(row, okCode(code)));
}

export async function onRequestPost({ request, env }) {
  const { body: b, error } = await readJson(request, 20000);
  if (error) return fail(request, error);
  if (await limited(request, env, 'board-post', 120, 600)) return tooMany(request);
  if (b.code === undefined || b.code === null) { if (await limited(request, env, 'board-new', 20, 3600)) return tooMany(request); }
  const now = Date.now();
  await sweep(env);

  let row = null;
  if (b.code !== undefined && b.code !== null) {
    const code = String(b.code).toUpperCase();
    if (!okCode(code)) return json(request, { ok: false, error: 'bad code' }, 400);
    row = await env.DB.prepare('SELECT * FROM boards WHERE code = ?').bind(code).first();
    if (!row || row.updated_at < now - WEEK) {
      if (await limited(request, env, 'board-miss', 20, 3600)) return tooMany(request);
      return json(request, { ok: false, error: 'not found' }, 404);
    }
  }

  let pins = row ? parsePins(row.pins) : [];
  if (b.op === 'add') {
    const pin = cleanPin(b.pin);
    if (!pin) return json(request, { ok: false, error: 'bad pin' }, 400);
    pins = pins.filter((p) => p.id !== pin.id);
    pins.push(pin);
    if (pins.length > MAX_PINS) return json(request, { ok: false, error: 'board full' }, 409);
  } else if (b.op === 'remove' && row && okId(b.id)) {
    pins = pins.filter((p) => p.id !== b.id);
  } else {
    return json(request, { ok: false, error: 'bad request' }, 400);
  }

  const text = JSON.stringify(pins);
  if (row) {
    await env.DB.prepare('UPDATE boards SET pins = ?, updated_at = ? WHERE code = ?').bind(text, now, row.code).run();
    return json(request, view({ ...row, pins: text, updated_at: now }, true));
  }
  for (let tries = 0; tries < 5; tries++) {
    const fresh = { code: newCode(), share: newShare(), pins: text, created_at: now, updated_at: now };
    try {
      await env.DB.prepare('INSERT INTO boards (code, share, pins, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .bind(fresh.code, fresh.share, fresh.pins, fresh.created_at, fresh.updated_at).run();
      return json(request, view(fresh, true));
    } catch (e) {
      if (!/UNIQUE/i.test(String(e && e.message))) throw e;
    }
  }
  return json(request, { ok: false, error: 'try again' }, 503);
}
