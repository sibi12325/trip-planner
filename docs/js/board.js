// "Pin to my board": save trips to a corkboard, look at them on a map or a clipboard list,
// reopen them, and share the board with a read-only link. No sign-in: a board code
// (kept in this browser) opens the board on any device. Boards live on the server and get
// wiped 7 days after their last change.
import * as T from './telemetry.js?v=20261225w';

const KEY = 'tripPlanner.board';
const CACHE = 'tripPlanner.boardPins';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const aud = (n) => '$' + Math.round(n || 0).toLocaleString('en-AU');
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const online = T.enabled; // the /api endpoints only exist on the Cloudflare site

let hooks = null;
let me = load();             // { code, share } for this device's board
let pins = loadCache();      // this device's pins
let shared = null;           // { share, pins, expires } when looking at someone else's board
let view = 'list';
let mapState = { x: 0, y: 0, z: 1 };
let picked = null;
const chosen = new Set(); // trips ticked to compare (not saved)
let comparing = false;
let world = null;

function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* blocked */ } }
function loadCache() { try { return JSON.parse(localStorage.getItem(CACHE) || '[]'); } catch { return []; } }
function saveCache() { try { localStorage.setItem(CACHE, JSON.stringify(pins)); } catch { /* full */ } }

async function api(method, body, query = '') {
  if (!online) throw new Error('offline');
  const r = await fetch('/api/board' + query, {
    method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) { const e = new Error(j.error || 'failed'); e.status = r.status; throw e; }
  return j;
}

function took(j) {
  me = { code: j.code, share: j.share, expires: j.expires };
  pins = j.pins || [];
  save();
  saveCache();
  badge();
}

function forget() {
  me = null; pins = []; save(); saveCache(); badge();
}

// ---------- pinning ----------
export function pinId(state) {
  const s = JSON.stringify(state);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 't' + (h >>> 0).toString(36);
}

export const isPinned = (id) => pins.some((p) => p.id === id);

async function send(op, extra) {
  if (!online) return null;
  try {
    const j = await api('POST', { code: me && me.code, op, ...extra });
    took(j);
    return j;
  } catch (e) {
    if (e.status === 404 && me) {
      // The board expired. Start a fresh one if this was a pin.
      forget();
      if (op === 'add') return send(op, extra);
    }
    throw e;
  }
}

export async function pin(data, fromEl) {
  if (isPinned(data.id)) { open(); return 'already'; }
  const p = { ...data, done: false, at: Date.now() };
  pins = [...pins.filter((x) => x.id !== p.id), p];
  saveCache();
  dropAnimation(fromEl);
  badge(true);
  T.log('board', { input: { op: 'pin', city: p.city, iata: p.iata } });
  try { await send('add', { pin: p }); } catch (e) {
    T.logError(e, { where: 'board.pin' });
    toast('Pinned here, but I couldn’t save it online. Check your connection.');
  }
  return 'pinned';
}

async function unpin(id) {
  pins = pins.filter((p) => p.id !== id);
  saveCache();
  badge();
  draw();
  T.log('board', { input: { op: 'unpin' } });
  try { if (me) await send('remove', { id }); } catch (e) { T.logError(e, { where: 'board.unpin' }); }
}

// ---------- animation ----------
const PIN_SVG = `<svg viewBox="0 0 24 32" aria-hidden="true"><ellipse cx="12" cy="30" rx="5" ry="1.6" class="pin-shadow"/><path d="M12 15 L12 30" class="pin-needle"/><circle cx="12" cy="9" r="7.5" class="pin-head"/><circle cx="9.5" cy="6.5" r="2.2" class="pin-shine"/></svg>`;

function dropAnimation(fromEl) {
  const card = fromEl && fromEl.closest('.summary');
  if (!card || reduced()) return;
  const pinEl = document.createElement('div');
  pinEl.className = 'pin-drop';
  pinEl.innerHTML = PIN_SVG;
  const cr = card.getBoundingClientRect(), br = fromEl.getBoundingClientRect();
  pinEl.style.left = `${br.left - cr.left + br.width / 2}px`;
  pinEl.style.top = `${br.top - cr.top - 30}px`;
  card.appendChild(pinEl);
  card.classList.remove('pinned-wobble');
  void card.offsetWidth;
  card.classList.add('pinned-wobble');
  setTimeout(() => {
    const btn = $('#boardOpen');
    if (!btn) return;
    const a = fromEl.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const note = document.createElement('div');
    note.className = 'pin-fly';
    note.style.left = `${a.left + a.width / 2 - 15}px`;
    note.style.top = `${a.top - 30}px`;
    note.innerHTML = PIN_SVG;
    document.body.appendChild(note);
    requestAnimationFrame(() => {
      note.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top - a.top + 20}px) scale(.5) rotate(-12deg)`;
      note.style.opacity = '0.2';
    });
    setTimeout(() => { note.remove(); pinEl.remove(); }, 800);
  }, 900);
}

function badge(bump) {
  const n = $('#boardCount');
  if (!n) return;
  n.textContent = pins.length || '';
  n.hidden = !pins.length;
  if (bump && !reduced()) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
}

function toast(msg) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.hidden = true; }, 3500);
}

// ---------- board view ----------
const fmt = (s) => {
  if (!s) return '';
  const d = new Date(s + 'T00:00:00Z');
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};
const when = (p) => (p.ret ? `${fmt(p.depart)} to ${fmt(p.ret)}` : `${fmt(p.depart)}, one way`);
const styleName = { budget: 'budget', mid: 'mid-range', comfort: 'comfort' };
const meta = (p) => [when(p), p.nights ? `${p.nights} night${p.nights > 1 ? 's' : ''}` : '', `${p.people} ${p.people > 1 ? 'people' : 'person'}`, styleName[p.style] || ''].filter(Boolean).join(' · ');
const expiryText = (exp) => {
  if (!exp) return 'Pinned trips stay for 7 days after the board’s last change, then they’re wiped.';
  const d = new Date(exp).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  return `Kept until ${d} unless it changes again. Every change gives it another 7 days.`;
};

function list() { return shared ? shared.pins : pins; }

export async function open(opts = {}) {
  const el = $('#board');
  el.hidden = false;
  document.body.classList.add('board-open');
  if (!opts.keepView && !shared) view = view || 'list';
  draw();
  if (!reduced()) {
    // Animate only the first paint. Leaving the class on made every redraw (a tick, a tab) replay the fade-in, which flashed the dark cover through.
    el.classList.remove('board-in'); void el.offsetWidth; el.classList.add('board-in');
    clearTimeout(open.t); open.t = setTimeout(() => el.classList.remove('board-in'), 600);
  }
  el.scrollTop = 0;
  if (!shared && me && online && !opts.noRefresh) {
    try { took(await api('GET', null, `?code=${encodeURIComponent(me.code)}`)); draw(); } catch (e) {
      if (e.status === 404) { forget(); draw(); toast('Your old board was wiped after 7 quiet days. Pin a trip to start a new one.'); }
    }
  }
  T.log('board', { input: { op: shared ? 'open-shared' : 'open', pins: list().length } });
}

function close() {
  comparing = false;
  $('#board').hidden = true;
  document.body.classList.remove('board-open');
  if (shared) {
    shared = null;
    const u = new URL(location.href);
    u.searchParams.delete('board');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
}

function draw() {
  const el = $('#board');
  if (!el || el.hidden) return;
  const items = list().slice().sort((a, b) => b.at - a.at);
  const totalMid = items.reduce((s, p) => s + ((p.total && p.total.mid) || 0), 0);
  const head = shared
    ? `<h2>A board someone shared</h2><p class="bsub">Have a look, open any trip, or pin the ones you like to your own board.</p>`
    : `<h2>My board</h2><p class="bsub">${items.length ? `${items.length} trip${items.length > 1 ? 's' : ''} pinned, about ${aud(totalMid)} all up.` : 'Nothing pinned yet.'}</p>`;
  const tools = shared
    ? `<div class="btools">${items.length ? '<button class="btn small" data-b="pinall">Pin all to my board</button>' : ''}</div>`
    : `<div class="btools">
        ${me ? `<span class="code" title="Open this board on another device with this code">Board code <b>${esc(me.code)}</b></span><button class="btn small ghost" data-b="copycode">Copy code</button><button class="btn small" data-b="share">Share board</button>` : ''}
        <button class="btn small ghost" data-b="entercode">${me ? 'Use a different code' : 'Got a board code?'}</button>
      </div>
      <form class="codeform" id="codeForm" hidden><input id="codeIn" placeholder="ABCD-2345" maxlength="9" autocomplete="off" spellcheck="false" aria-label="Board code"><button class="btn small primary">Open</button><span class="fine" id="codeMsg"></span></form>`;
  el.innerHTML = `<div class="wrap board-wrap">
    <div class="bhead"><button class="btn ghost small back" data-b="close">← Back to planning</button></div>
    <div class="cork">
      <div class="note-card">${head}${tools}</div>
      <div class="tabs" role="tablist"><button role="tab" class="tab ${view === 'map' ? 'on' : ''}" data-view="map" aria-selected="${view === 'map'}">World map</button><button role="tab" class="tab ${view === 'list' ? 'on' : ''}" data-view="list" aria-selected="${view === 'list'}">Clipboard</button></div>
      ${items.length ? (view === 'map' ? mapHTML(items) : clipHTML(items)) : emptyHTML()}
      <p class="fine bnote">${esc(shared ? expiryText(shared.expires) : expiryText(me && me.expires))} No sign-in, so keep the code somewhere if you want it on another device.</p>
    </div>
  </div>`;
  if (view === 'map' && items.length) drawMap(items);
}

const emptyHTML = () => `<div class="clip empty-clip"><div class="clip-top"></div><div class="paper"><p>${shared ? 'This board is empty.' : 'Plan a trip, then tap <b>Pin to my board</b>. It’ll land here with its budget.'}</p></div></div>`;

function clipHTML(items) {
  if (comparing) return compareHTML(items.filter((p) => chosen.has(p.id)));
  const n = chosen.size;
  const bar = items.length > 1
    ? `<div class="cmp-bar">${n >= 2 ? `<button class="btn small primary" data-b="compare">Compare ${n} trips</button><button class="btn tiny ghost" data-b="clearpick">Clear</button>` : `<span class="fine">Tick two or three trips to compare them side by side.</span>`}</div>`
    : '';
  return `<div class="clip"><div class="clip-top" aria-hidden="true"></div><div class="paper">
    <div class="paper-head"><span>${items.length > 1 ? 'Compare' : ''}</span><span>Trip</span><span>Budget</span></div>
    <ul class="trips">${items.map((p) => `<li class="${chosen.has(p.id) ? 'picked-row' : ''}">
      ${items.length > 1 ? `<label class="tick"><input type="checkbox" data-pick="${esc(p.id)}" ${chosen.has(p.id) ? 'checked' : ''} ${!chosen.has(p.id) && n >= 3 ? 'disabled' : ''} aria-label="Compare ${esc(p.city)}"><span></span></label>` : '<span></span>'}
      <button class="trip-open" data-openpin="${esc(p.id)}"><b>${esc(p.city)}</b><small>${esc(p.country)}</small><span class="m">${esc(meta(p))}</span></button>
      <div class="tb"><b>${aud(p.total && p.total.mid)}</b><small>${aud(p.total && p.total.low)} to ${aud(p.total && p.total.high)}</small>
        ${shared ? `<button class="btn tiny" data-copypin="${esc(p.id)}">${isPinned(p.id) ? 'On my board' : 'Pin to mine'}</button>` : `<button class="x" data-unpin="${esc(p.id)}" aria-label="Unpin ${esc(p.city)}">×</button>`}</div>
    </li>`).join('')}</ul>${bar}</div></div>`;
}

// ---------- compare ----------
const PARTS = [['flights', 'Flights'], ['stay', 'Stay'], ['daily', 'Food and daily'], ['extras', 'Extras']];
function compareHTML(items) {
  const rows = items.map((p) => ({ p, s: hooks.summarize(p.state) })).filter((x) => x.s);
  if (rows.length < 2) { comparing = false; return clipHTML(list().slice().sort((a, b) => b.at - a.at)); }
  const max = Math.max(...rows.flatMap((x) => PARTS.map(([k]) => x.s.parts[k])), 1);
  const cheapest = (fn) => { const v = rows.map(fn); const m = Math.min(...v); return v.map((x) => x === m && v.filter((y) => y === m).length < v.length); };
  const cell = (val, best, k) => `<td class="${best ? 'best' : ''}"><b>${aud(val)}</b>${k ? `<span class="cbar"><i style="width:${Math.max(3, (val / max) * 100).toFixed(0)}%"></i></span>` : ''}</td>`;
  const body = PARTS.map(([k, label]) => {
    const best = cheapest((x) => x.s.parts[k]);
    return `<tr><th>${label}</th>${rows.map((x, i) => cell(x.s.parts[k], best[i], k)).join('')}</tr>`;
  }).join('');
  const bestTot = cheapest((x) => x.s.tot.mid);
  const bestDay = cheapest((x) => x.s.tot.mid / x.s.people / x.s.days);
  // what makes the biggest difference between the cheapest and the dearest
  const sorted = rows.slice().sort((a, b) => a.s.tot.mid - b.s.tot.mid);
  const lo = sorted[0], hi = sorted[sorted.length - 1];
  const gap = hi.s.tot.mid - lo.s.tot.mid;
  const biggest = PARTS.map(([k, l]) => [l.toLowerCase(), hi.s.parts[k] - lo.s.parts[k]]).sort((a, b) => b[1] - a[1])[0];
  // Two trips to the same city need telling apart: "Tokyo (budget)" vs "Tokyo (mid-range)".
  const tag = (x) => {
    const same = rows.filter((y) => y.p.city === x.p.city);
    if (same.length < 2) return x.p.city;
    const st = styleName[x.p.style] || '';
    const bits = same.filter((y) => y.p.style === x.p.style).length > 1 ? [st, `${x.s.nights} night${x.s.nights === 1 ? '' : 's'}`].filter(Boolean) : [st];
    return `${x.p.city} (${bits.join(', ')})`;
  };
  const note = gap < 50
    ? `These come out about the same, so pick on vibe.`
    : `${tag(lo)} is about ${aud(Math.round(gap / 10) * 10)} cheaper than ${tag(hi)}${biggest[1] > 0 ? `, mostly on ${biggest[0]}` : ''}.`;
  return `<div class="clip cmp"><div class="clip-top" aria-hidden="true"></div><div class="paper">
    <div class="cmp-head"><h3>Side by side</h3><button class="btn tiny ghost" data-b="endcompare">Back to the list</button></div>
    <div class="cmp-scroll"><table class="cmp-table">
      <thead><tr><th></th>${rows.map((x) => `<th scope="col"><button class="trip-open" data-openpin="${esc(x.p.id)}"><b>${esc(x.p.city)}</b><span class="m">${esc(x.s.nights)} night${x.s.nights === 1 ? '' : 's'} · ${x.s.people} ${x.s.people > 1 ? 'people' : 'person'} · ${esc(styleName[x.p.style] || '')}</span></button></th>`).join('')}</tr></thead>
      <tbody>${body}
        <tr class="tot"><th>All in</th>${rows.map((x, i) => `<td class="${bestTot[i] ? 'best' : ''}"><b>${aud(x.s.tot.mid)}</b><small>${aud(x.s.tot.low)} to ${aud(x.s.tot.high)}</small></td>`).join('')}</tr>
        <tr class="sub"><th>Per person, per day</th>${rows.map((x, i) => `<td class="${bestDay[i] ? 'best' : ''}"><b>${aud(x.s.tot.mid / x.s.people / x.s.days)}</b></td>`).join('')}</tr>
        <tr class="sub"><th>Flying with</th>${rows.map((x) => `<td><small>${esc(x.s.flight)}</small></td>`).join('')}</tr>
        <tr class="sub"><th>Sleeping in</th>${rows.map((x) => `<td><small>${esc(x.s.stay)}</small></td>`).join('')}</tr>
      </tbody></table></div>
    <p class="cmp-note">${esc(note)}</p>
  </div></div>`;
}

function mapHTML(items) {
  const p = items.find((x) => x.id === picked);
  return `<div class="mapcard"><div class="map-tools"><button class="btn tiny ghost" data-zoom="1" aria-label="Zoom in">+</button><button class="btn tiny ghost" data-zoom="-1" aria-label="Zoom out">−</button><button class="btn tiny ghost" data-zoom="0">Whole world</button></div>
    <svg id="worldMap" class="world" viewBox="0 0 1000 500" role="img" aria-label="World map with pinned trips"><g id="mapG"><path id="land" class="land" d=""/><g id="mapPins"></g></g></svg>
    <div class="map-pick">${p ? `<div class="picked"><div><b>${esc(p.city)}</b>, ${esc(p.country)}<span class="m">${esc(meta(p))}</span></div><div class="tb"><b>${aud(p.total && p.total.mid)}</b><small>${aud(p.total && p.total.low)} to ${aud(p.total && p.total.high)}</small></div>
      <div class="row-actions"><button class="btn small primary" data-openpin="${esc(p.id)}">Open this trip</button>${shared ? `<button class="btn small" data-copypin="${esc(p.id)}">${isPinned(p.id) ? 'On my board' : 'Pin to mine'}</button>` : `<button class="btn small ghost" data-unpin="${esc(p.id)}">Unpin</button>`}</div></div>`
      : '<p class="fine">Tap a pin to see the trip.</p>'}</div>
    <p class="fine">Map outline from Natural Earth.</p></div>`;
}

async function drawMap(items) {
  if (!world) {
    try { world = await fetch('data/world.json?v=20261225w').then((r) => r.json()); } catch { world = { w: 1000, h: 394, top: 84, d: '' }; }
  }
  const svg = $('#worldMap');
  if (!svg) return;
  const W = world.w, H = world.h, S = W / 360;
  $('#land').setAttribute('d', world.d);
  fitMap(items, W, H);
  const xy = (p) => [(p.lon + 180) * S, (world.top - p.lat) * S];
  // spread pins that sit on top of each other
  const seen = {};
  $('#mapPins').innerHTML = items.map((p) => {
    let [x, y] = xy(p);
    const k = `${Math.round(x / 6)}:${Math.round(y / 6)}`;
    const n = (seen[k] = (seen[k] || 0) + 1) - 1;
    x += n * 7 * pinScale(); y -= n * 2 * pinScale();
    return `<g class="mpin ${p.id === picked ? 'on' : ''} " data-pickpin="${esc(p.id)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" tabindex="0" role="button" aria-label="${esc(p.city)}, about ${aud(p.total && p.total.mid)}">
      <g class="pb"><ellipse cx="2" cy="1" rx="4" ry="1.5" class="shadow"/><line x1="0" y1="0" x2="0" y2="-14" class="needle"/><circle cx="0" cy="-17" r="7" class="head"/><circle cx="-2.2" cy="-19.4" r="2" class="shine"/><text x="10" y="-15" class="lbl">${esc(p.city)}</text><text x="10" y="-2" class="lblv">${aud(p.total && p.total.mid)}</text></g></g>`;
  }).join('');
}

function fitMap(items, W, H) {
  const svg = $('#worldMap');
  if (!svg) return;
  let vb;
  if (mapState.z === 1 && !mapState.manual) {
    // frame the pins, with room around them
    const S = W / 360;
    const xs = items.map((p) => (p.lon + 180) * S), ys = items.map((p) => (world.top - p.lat) * S);
    let x0 = Math.min(...xs) - 80, x1 = Math.max(...xs) + 120, y0 = Math.min(...ys) - 70, y1 = Math.max(...ys) + 50;
    let w = Math.max(x1 - x0, 260), h = Math.max(y1 - y0, 150);
    const aspect = svg.clientWidth && svg.clientHeight ? svg.clientWidth / svg.clientHeight : 2;
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    w = Math.min(w, W); h = Math.min(h, H);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    vb = [Math.max(0, Math.min(W - w, cx - w / 2)), Math.max(0, Math.min(H - h, cy - h / 2)), w, h];
    mapState.vb = vb;
  } else vb = mapState.vb || [0, 0, W, H];
  setVB(svg, vb);
}

// how many map units one screen pixel covers, so pins and labels stay the same size when zooming
function pinScale() {
  const svg = $('#worldMap');
  const vb = mapState.vb;
  return svg && vb && svg.clientWidth ? vb[2] / svg.clientWidth : 1;
}
function setVB(svg, vb) {
  svg.setAttribute('viewBox', vb.map((v) => v.toFixed(1)).join(' '));
  svg.style.setProperty('--s', svg.clientWidth ? (vb[2] / svg.clientWidth).toFixed(4) : '1');
}

function zoom(dir) {
  if (!world) return;
  const W = world.w, H = world.h;
  let [x, y, w, h] = mapState.vb || [0, 0, W, H];
  if (dir === 0) { mapState = { z: 1, manual: true, vb: [0, 0, W, H] }; }
  else {
    const f = dir > 0 ? 0.6 : 1 / 0.6;
    const nw = Math.min(W, Math.max(80, w * f)), nh = Math.min(H, Math.max(40, h * f));
    x = Math.max(0, Math.min(W - nw, x + (w - nw) / 2)); y = Math.max(0, Math.min(H - nh, y + (h - nh) / 2));
    mapState = { z: 2, manual: true, vb: [x, y, nw, nh] };
  }
  fitMap(list(), W, H);
}

function bindDrag() {
  let start = null;
  document.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest && e.target.closest('#worldMap');
    if (!svg || e.target.closest('.mpin') || !mapState.vb) return;
    start = { x: e.clientX, y: e.clientY, vb: mapState.vb.slice(), k: mapState.vb[2] / svg.clientWidth };
    svg.setPointerCapture && svg.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove', (e) => {
    if (!start || !world) return;
    const [x, y, w, h] = start.vb;
    const nx = Math.max(0, Math.min(world.w - w, x - (e.clientX - start.x) * start.k));
    const ny = Math.max(0, Math.min(world.h - h, y - (e.clientY - start.y) * start.k));
    mapState = { z: 2, manual: true, vb: [nx, ny, w, h] };
    const svg = $('#worldMap');
    if (svg) setVB(svg, mapState.vb);
  });
  document.addEventListener('pointerup', () => { start = null; });
}

async function share() {
  if (!me) return;
  const url = `${location.origin}${location.pathname}?board=${me.share}`;
  T.log('board', { input: { op: 'share' } });
  if (navigator.share) { try { await navigator.share({ title: 'My trip board', text: 'Here’s my trip board', url }); return; } catch { /* closed */ } }
  try { await navigator.clipboard.writeText(url); toast('Link copied. Anyone with it can look, but only you can change your board.'); } catch { prompt('Copy this link', url); }
}

async function useCode(code) {
  const msg = $('#codeMsg');
  code = code.trim().toUpperCase().replace(/\s+/g, '');
  if (/^[A-Z0-9]{8}$/.test(code)) code = code.slice(0, 4) + '-' + code.slice(4);
  if (!/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(code)) { msg.textContent = 'That doesn’t look like a board code.'; return; }
  msg.textContent = 'Looking…';
  try {
    took(await api('GET', null, `?code=${encodeURIComponent(code)}`));
    T.log('board', { input: { op: 'use-code' } });
    draw();
    toast('Switched to that board on this device.');
  } catch (e) {
    msg.textContent = e.status === 404 ? 'Can’t find that one. Boards get wiped after 7 quiet days.' : 'Couldn’t reach the server. Try again in a sec.';
  }
}

async function copyPin(id, all) {
  const src = (shared ? shared.pins : []).filter((p) => (all ? !isPinned(p.id) : p.id === id));
  for (const p of src) {
    if (isPinned(p.id)) continue;
    const { done, ...rest } = p;
    pins = [...pins, { ...rest, done: false, at: Date.now() }];
    saveCache();
    try { await send('add', { pin: { ...rest, done: false, at: Date.now() } }); } catch (e) { T.logError(e, { where: 'board.copy' }); }
  }
  badge(true);
  T.log('board', { input: { op: all ? 'copy-all' : 'copy', n: src.length } });
  toast(src.length ? `Pinned ${src.length > 1 ? `${src.length} trips` : 'it'} to your board.` : 'Those are already on your board.');
  draw();
}

function bind() {
  const el = $('#board');
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button, [data-pickpin]');
    if (!t) return;
    const d = t.dataset;
    if (d.b === 'close') return close();
    if (d.view) { view = d.view; picked = null; comparing = false; mapState = { z: 1 }; return draw(); }
    if (d.openpin) {
      const p = list().find((x) => x.id === d.openpin);
      if (p) { T.log('board', { input: { op: 'reopen' } }); close(); hooks.applyState(p.state); }
      return;
    }
    if (d.unpin) { if (picked === d.unpin) picked = null; chosen.delete(d.unpin); return unpin(d.unpin); }
    if (d.pickpin) { picked = d.pickpin; const keep = mapState; draw(); mapState = keep; return; }
    if (d.zoom !== undefined) return zoom(Number(d.zoom));
    if (d.copypin) return copyPin(d.copypin, false);
    if (d.b === 'pinall') return copyPin(null, true);
    if (d.b === 'compare') { comparing = true; T.log('board', { input: { op: 'compare', n: chosen.size } }); draw(); $('#board').scrollTop = 0; return; }
    if (d.b === 'endcompare') { comparing = false; return draw(); }
    if (d.b === 'clearpick') { chosen.clear(); return draw(); }
    if (d.b === 'share') return share();
    if (d.b === 'copycode') { try { await navigator.clipboard.writeText(me.code); toast('Code copied.'); } catch { prompt('Your board code', me.code); } return; }
    if (d.b === 'entercode') { const f = $('#codeForm'); f.hidden = !f.hidden; if (!f.hidden) $('#codeIn').focus(); return; }
  });
  el.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('[data-pickpin]');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); picked = g.dataset.pickpin; const keep = mapState; draw(); mapState = keep; }
  });
  el.addEventListener('change', (e) => {
    const id = e.target.dataset && e.target.dataset.pick;
    if (!id) return;
    if (e.target.checked && chosen.size < 3) chosen.add(id); else chosen.delete(id);
    draw();
  });
  el.addEventListener('submit', (e) => { if (e.target.id === 'codeForm') { e.preventDefault(); useCode($('#codeIn').value); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.hidden) close(); });
  $('#boardOpen').addEventListener('click', () => (el.hidden ? open() : close()));
  bindDrag();
}

export async function init(h) {
  hooks = h;
  bind();
  badge();
  const share = new URLSearchParams(location.search).get('board');
  if (share && /^[a-z0-9]{10}$/.test(share)) {
    if (me && me.share === share) { open(); return; }
    try {
      const j = await api('GET', null, `?share=${share}`);
      shared = { share, pins: j.pins || [], expires: j.expires };
      chosen.clear();
      open({ noRefresh: true });
    } catch (e) {
      toast(e.status === 404 ? 'That board’s gone. Boards get wiped 7 days after their last change.' : 'Couldn’t open that board right now.');
    }
  } else if (me && online) {
    // quietly refresh the count
    api('GET', null, `?code=${encodeURIComponent(me.code)}`).then(took).catch((e) => { if (e.status === 404) forget(); });
  }
}

export { WEEK };
