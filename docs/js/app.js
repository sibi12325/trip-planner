import * as E from './estimate.js?v=20261225w';
import { CARRIERS } from './flights.js?v=20261225w';
import { flightLinks, stayLinks } from './links.js?v=20261225w';
import * as B from './board.js?v=20261225w';
import { statusText, officialLinks, searchLink } from './entry.js?v=20261225w';
import * as T from './telemetry.js?v=20261225w';
import { cleanState } from './clean.js?v=20261225w';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const aud = (n) => '$' + Math.round(n).toLocaleString('en-AU');
const range = (lo, hi) => `${aud(lo)} to ${aud(hi)}`;

let AIRPORTS = {};
let COUNTRIES = {};
let RATES = null;
let INDEX = [];
let VISA_INDEX = null;
const VISA = {};
function visaFor(pp) {
  if (VISA[pp] !== undefined) return VISA[pp];
  VISA[pp] = null;
  fetch(`data/visa/${pp}.json?v=${iso(today)}`).then((r) => r.json()).then((j) => { VISA[pp] = j; render(); }).catch(() => { VISA[pp] = false; render(); });
  return null;
}

const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = E.parseDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const defaultDepart = iso(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 42)));

const DEFAULTS = () => ({
  from: 'PER', to: null, people: 1, depart: defaultDepart, returnDate: addDays(defaultDepart, 7), oneWay: false, nights: 7,
  cabin: 'economy', style: 'mid', time: 'any', passport: 'AU',
  f: { excludeAirlines: [], maxStops: '', noBudget: false, maxHours: '', bags: 1, sort: 'recommended' },
  s: { types: [], areas: [], maxNight: '', sort: 'cheapest' },
  d: { food: 'auto', activities: true, transport: true },
  x: { insurance: true, transfers: true, esim: true, perthParking: false },
  pick: { flight: null, stay: null },
  touched: {},
});

let state = DEFAULTS();
const live = { flight: null, stay: null }; // live prices were removed; kept so totals code stays simple

// ---------- data ----------
async function loadData() {
  const a = await fetch('data/airports.json?v=20261225w').then((r) => r.json());
  COUNTRIES = a.countries;
  a.airports.forEach(([iata, name, city, country, lat, lon, large]) => {
    AIRPORTS[iata] = { iata, name, city, country, lat, lon, large: !!large };
  });
  try {
    const v = await fetch('data/visa/index.json?v=' + iso(today)).then((x) => x.json());
    VISA_INDEX = v;
  } catch { /* the Important info section says it couldn't load */ }
  try {
    const r = await fetch('data/rates.json?v=' + iso(today)).then((x) => x.json());
    if (r && r.rates && Object.keys(r.rates).length) RATES = r;
  } catch { /* rates are optional */ }

  const cityRows = E.CITIES.map((c) => ({
    kind: 'city', key: 'c:' + c.city, label: `${c.city}, ${countryName(c.country)}`, sub: `Fly into ${c.iata}`,
    search: `${c.city} ${countryName(c.country)} ${c.iata}`.toLowerCase(), ref: c,
  }));
  const apRows = Object.values(AIRPORTS).map((p) => ({
    kind: 'airport', key: 'a:' + p.iata, label: `${p.city || p.name} (${p.iata})`, sub: `${p.name}, ${countryName(p.country)}`,
    search: `${p.iata} ${p.city} ${p.name} ${countryName(p.country)}`.toLowerCase(), ref: p,
  }));
  INDEX = [...cityRows, ...apRows];
}

const countryName = (cc) => (COUNTRIES[cc] ? COUNTRIES[cc][0] : cc);

function suggest(q, citiesFirst = true, limit = 8) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const row of INDEX) {
    if (!citiesFirst && row.kind === 'city') continue;
    let s = -1;
    if (row.kind === 'airport' && row.ref.iata.toLowerCase() === q) s = 0;
    else if (row.label.toLowerCase().startsWith(q)) s = row.kind === 'city' ? 1 : 2;
    else if (row.search.includes(q)) s = row.kind === 'city' ? 3 : 4 + (row.ref.large ? 0 : 1);
    if (s >= 0) scored.push([s, row]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].label.length - b[1].label.length);
  return scored.slice(0, limit).map((x) => x[1]);
}

function destination() {
  const t = state.to;
  if (!t) return null;
  if (t.kind === 'city') {
    const c = E.CITIES.find((x) => x.city === t.name);
    const ap = c && AIRPORTS[c.iata];
    if (!c || !ap) return null;
    return { ...ap, city: c.city, acc: c.acc, daily: c.daily, cur: c.cur, areas: c.areas, curated: true };
  }
  const ap = AIRPORTS[t.iata];
  if (!ap) return null;
  const c = E.CITIES.find((x) => x.iata === ap.iata && x.city.toLowerCase().startsWith((ap.city || '').toLowerCase().slice(0, 4)));
  if (c) return { ...ap, city: c.city, acc: c.acc, daily: c.daily, cur: c.cur, areas: c.areas, curated: true };
  return { ...ap, city: (ap.city || ap.name).replace(/\s*\(.*\)$/, ''), areas: null, curated: false };
}

// ---------- state in the address bar, so a trip can be shared ----------
function saveHash() {
  const s = { ...state };
  history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(s)));
}
// Anything from a link, a board or a pin goes through cleanState, which keeps only known fields of the right type.
function merged(s) {
  return cleanState(s, DEFAULTS());
}
function loadHash() {
  if (location.hash.length < 3) return;
  try {
    state = merged(JSON.parse(decodeURIComponent(location.hash.slice(1))));
  } catch { /* ignore a broken link */ }
  if (!state.oneWay && state.returnDate) state.nights = E.nightsBetween(state.depart, state.returnDate);
}
// Reopen a trip from the board with everything the way it was pinned.
function applyState(s) {
  state = merged(JSON.parse(JSON.stringify(s || {})));
  if (!state.oneWay && state.returnDate) state.nights = E.nightsBetween(state.depart, state.returnDate);
  openFolds.clear();
  lastDest = '';
  syncForm();
  render();
  window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' });
}
function pinData(r) {
  const { touched, ...rest } = state;
  const st = JSON.parse(JSON.stringify(state));
  return {
    id: B.pinId(rest), city: r.dest.city, country: countryName(r.dest.country), cc: r.dest.country, iata: r.dest.iata,
    from: r.origin.city || r.origin.iata, lat: r.dest.lat, lon: r.dest.lon, people: r.people, nights: r.nights,
    depart: state.depart, ret: state.oneWay ? '' : state.returnDate, style: state.style,
    total: { low: r.tot.low, high: r.tot.high, mid: r.tot.mid, suggested: r.tot.suggested }, state: st,
  };
}
let lastR = null;
// Work out a pinned trip's budget again, for the board's side-by-side view.
function summarize(s) {
  const keep = state;
  try {
    state = merged(JSON.parse(JSON.stringify(s || {})));
    if (!state.oneWay && state.returnDate) state.nights = E.nightsBetween(state.depart, state.returnDate);
    const r = compute(state, false);
    if (!r) return null;
    const f = r.flight;
    return {
      parts: r.parts, tot: r.tot, people: r.people, nights: r.nights, days: r.days,
      flight: f ? `${f.airline}, ${f.stops ? `${f.stops} stop${f.stops > 1 ? 's' : ''}` : 'nonstop'}` : '',
      stay: r.nights && r.stay ? `${r.stay.name.replace(/\s*\(.*\)$/, '')} in ${r.stay.area}` : 'No nights',
    };
  } catch (e) {
    T.logError(e, { where: 'summarize' });
    return null;
  } finally {
    state = keep;
  }
}

// ---------- compute ----------
function compute(st = state, useLive = true) {
  const dest = destination();
  if (!dest) return null;
  const origin = AIRPORTS[st.from] || AIRPORTS.PER;
  const trip = {
    depart: st.depart, returnDate: st.oneWay ? null : st.returnDate, people: Math.max(1, Number(st.people) || 1),
    cabin: st.cabin, bags: Number(st.f.bags) || 0,
  };
  const nights = st.oneWay ? Math.max(0, Number(st.nights) || 0) : E.nightsBetween(st.depart, st.returnDate);
  const days = nights + 1;
  const style = st.style;
  const people = trip.people;

  const fo = E.flightOptions(trip, origin, dest, COUNTRIES, today);
  let flights = E.filterFlights(fo.options, st.f, trip);
  const filteredOut = flights.length === 0;
  if (filteredOut) flights = fo.options;
  flights = E.sortFlights(flights, st.f.sort, trip, style);
  const recFlight = E.sortFlights(flights, 'recommended', trip, style)[0];
  const flight = flights.find((o) => o.id === st.pick.flight) || recFlight;
  const fc = E.flightGroupCost(flight, trip);

  const idx = E.costIndex(dest, COUNTRIES);
  const areas = dest.areas || E.genericAreas();
  let stays = E.filterStays(E.stayOptions(idx, areas, people, nights), st.s);
  const staysOut = stays.length === 0;
  if (staysOut) stays = E.stayOptions(idx, areas, people, nights);
  const recStay = E.pickStay(stays, style, people);
  const stay = stays.find((s) => s.id === st.pick.stay) || recStay;

  const food = st.d.food === 'auto' ? style : st.d.food;
  const daily = E.dailyCost(idx, { ...st.d, food, activityLevel: style }, people, days);
  const extras = E.extrasCost(idx, st.x, people, days, fo.domestic);

  const liveF = useLive && live.flight && live.flight.key === liveKey(st) ? live.flight.perPerson * people : null;
  const liveS = useLive && live.stay && live.stay.key === liveKey(st) ? live.stay.total : null;
  const parts = {
    flights: liveF ?? fc.total,
    stay: nights ? (liveS ?? stay.total) : 0,
    daily: daily.total,
    extras: extras.total,
  };
  const tot = E.totals(parts, { flights: liveF != null, stay: liveS != null });
  return { dest, origin, trip, nights, days, style, people, fo, flights, flight, recFlight, fc, filteredOut, idx, areas, stays, stay, recStay, staysOut, daily, extras, parts, tot, liveF, liveS };
}

const liveKey = (st) => [st.from, st.to && (st.to.iata || st.to.name), st.depart, st.oneWay ? '' : st.returnDate, st.people, st.cabin].join('|');

// ---------- render ----------
function searchInput() {
  const { touched, pick, ...rest } = state;
  return { ...rest, pick };
}

function searchOutput(r) {
  return {
    total: r.tot, parts: r.parts, nights: r.nights, region: r.fo.region, km: r.fo.km,
    flight: r.flight && { airline: r.flight.airline, stops: r.flight.stops, via: r.flight.via, perPerson: r.fc.perPerson },
    stay: r.stay && { type: r.stay.type, area: r.stay.area, perNight: r.stay.perNight, total: r.stay.total },
    filteredOut: r.filteredOut, staysOut: r.staysOut, live: { flight: r.liveF != null, stay: r.liveS != null },
  };
}

function render() {
  try {
    renderInner();
  } catch (e) {
    T.logError(e, { where: 'render', input: searchInput() });
    $('#results').innerHTML = '<div class="card warn">Oops, something broke while I was adding this up. It’s been logged so I can fix it. Try tweaking the search, or tap Feedback and tell me what you did.</div>';
  }
}

function renderInner() {
  saveHash();
  const r = compute();
  const out = $('#results');
  if (!r) {
    out.innerHTML = `<div class="card empty anim">${SUITCASE}<h2>Where to next?</h2><p>Type in a place and I'll scribble down a rough total for the whole trip. Then fiddle with the flights, the beds and the food money.</p>
      <div class="chips">${['Bali', 'Tokyo', 'Singapore', 'London', 'Sydney', 'Bangkok', 'Paris', 'Auckland'].map((c) => `<button class="chip" data-quick="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
    out.classList.add('enter');
    setRoute(null);
    return;
  }
  const destKey = r.dest.iata + '|' + r.dest.city;
  const fresh = destKey !== lastDest;
  out.classList.toggle('enter', fresh);
  lastR = r;
  out.innerHTML = summaryHTML(r) + flightsHTML(r) + stayHTML(r) + dailyHTML(r) + extrasHTML(r) + infoHTML(r);
  let i = 0;
  out.querySelectorAll('.anim').forEach((el) => el.style.setProperty('--i', i++));
  if (fresh) { lastDest = destKey; setRoute(r); }
  countUp(r.tot, fresh);
  T.logSearch(searchInput(), searchOutput(r));
}

// ---------- journal touches ----------
const SUITCASE = `<svg viewBox="0 0 160 130" aria-hidden="true">
  <path class="s" d="M58 30 C 58 18, 62 14, 80 14 C 98 14, 102 18, 102 30"/>
  <path class="s" d="M66 30 C 66 22, 70 21, 80 21 C 90 21, 94 22, 94 30"/>
  <path class="s" d="M24 34 C 60 30, 100 31, 136 33 C 139 60, 139 88, 136 114 C 100 117, 60 116, 25 113 C 21 88, 21 60, 24 34 Z"/>
  <path class="s" d="M24 58 C 60 56, 100 57, 137 58"/>
  <path class="s" d="M50 34 C 51 60, 50 90, 50 114 M110 34 C 111 60, 110 90, 111 114"/>
  <path class="s" d="M36 114 C 36 120, 42 121, 42 116 M118 116 C 118 121, 124 120, 124 114"/>
  <circle class="sticker" cx="80" cy="84" r="13"/>
  <path class="s" d="M74 84 l 4 4 l 8 -9" style="stroke:#a2432a"/>
  <rect class="sticker2" x="114" y="70" width="18" height="12" rx="2" transform="rotate(8 123 76)"/>
  <path class="s" d="M140 20 c 6 -4, 10 -2, 12 2 M146 30 c 4 -2, 7 -1, 8 2" style="stroke-width:1.6"/>
</svg>`;

let lastDest = '';
let shown = { low: 0, high: 0, mid: 0, suggested: 0 };
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The big total counts from what was on screen to the new numbers.
function countUp(tot, fresh) {
  const from = fresh ? { low: 0, high: 0, mid: 0, suggested: 0 } : { ...shown };
  shown = { low: tot.low, high: tot.high, mid: tot.mid, suggested: tot.suggested };
  const els = {
    big: $('#summary .big'), mid: $('#summary [data-n="mid"]'), sug: $('#summary [data-n="suggested"]'),
  };
  const paint = (k) => {
    if (els.big) els.big.textContent = range(k.low, k.high);
    if (els.mid) els.mid.textContent = aud(k.mid);
    if (els.sug) els.sug.textContent = aud(k.suggested);
  };
  if (reduced() || (from.low === tot.low && from.high === tot.high)) { paint(tot); return; }
  const t0 = performance.now();
  const dur = fresh ? 900 : 450;
  const step = (now) => {
    const p = Math.max(0, Math.min(1, (now - t0) / dur));
    const e = 1 - Math.pow(1 - p, 3);
    const k = {};
    for (const key of ['low', 'high', 'mid', 'suggested']) k[key] = from[key] + (tot[key] - from[key]) * e;
    if (p < 1) { paint(k); requestAnimationFrame(step); } else paint(tot);
  };
  requestAnimationFrame(step);
}

// The dashed flight path in the header draws itself when a new destination is picked.
function setRoute(r) {
  const svg = $('#route');
  if (!svg) return;
  const plane = $('#plane');
  const motion = $('#planeMotion');
  $('#routeFrom').textContent = r ? r.origin.iata : (state.from || 'PER');
  $('#routeTo').textContent = r ? r.dest.iata : '?';
  $('#routeEndDot').setAttribute('opacity', r ? '1' : '.35');
  if (!r) { plane.setAttribute('opacity', '0'); return; }
  plane.setAttribute('opacity', '1');
  if (reduced() || !motion || !motion.beginElement) {
    plane.setAttribute('transform', 'translate(338 46) rotate(30)');
    return;
  }
  plane.removeAttribute('transform');
  svg.classList.remove('fly');
  void svg.getBoundingClientRect();
  svg.classList.add('fly');
  try { motion.beginElement(); } catch { /* old browsers just skip the plane */ }
}

const openFolds = new Set();
const showAll = { flights: false, stay: false };
const more = (key, n, total) => (total > n ? `<button class="btn ghost small more" data-more="${key}">${showAll[key] ? 'Show fewer' : `Show ${total - n} more`}</button>` : '');
let justTapped = null;
function fold(key, label, count, body) {
  return `<details class="fold" data-fold="${key}" ${openFolds.has(key) ? 'open' : ''}><summary>${label}${count ? ` <span class="on-count">(${count} on)</span>` : ''}</summary><div class="fold-body">${body}</div></details>`;
}

function assumptions(r) {
  const t = state.touched;
  const a = [];
  if (!t.people) a.push(`${r.people} traveller`);
  if (!t.dates) a.push(state.oneWay ? `${r.nights} nights` : `${fmtDate(state.depart)} to ${fmtDate(state.returnDate)} (${r.nights} nights)`);
  if (!t.style) a.push('mid-range');
  return a;
}

const fmtDate = (s) => { const d = E.parseDate(s); return d ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''; };

function summaryHTML(r) {
  const parts = [
    ['Flights', r.parts.flights, 'flights', r.liveF != null],
    [r.nights ? `Stay (${r.nights} night${r.nights > 1 ? 's' : ''})` : 'Stay', r.parts.stay, 'stay', r.liveS != null],
    [`Food and daily (${r.days} day${r.days > 1 ? 's' : ''})`, r.parts.daily, 'daily', false],
    ['Extras', r.parts.extras, 'extras', false],
  ];
  const max = Math.max(...parts.map((p) => p[1]), 1);
  const styles = ['budget', 'mid', 'comfort'].map((s) => {
    const alt = compute({ ...state, style: s, pick: { flight: null, stay: null }, d: { ...state.d, food: 'auto' } }, false);
    return `<button class="style-pill ${state.style === s ? 'on' : ''}" data-style="${s}"><span>${{ budget: 'Budget', mid: 'Mid-range', comfort: 'Comfort' }[s]}</span><b>${aud(alt.tot.mid)}</b></button>`;
  }).join('');
  const as = assumptions(r);
  const pp = r.people > 1 ? `<div class="pp">${range(r.tot.low / r.people, r.tot.high / r.people)} per person</div>` : '';
  return `<section class="card summary anim" id="summary"><div class="summary-grid"><div>
    <div class="eyebrow">${esc(r.origin.city || r.origin.iata)} to ${esc(r.dest.city)}, ${r.people} traveller${r.people > 1 ? 's' : ''}, all in</div>
    <div class="big">${range(shown.low, shown.high)}</div>
    ${pp}
    <div class="sub">Probably around <b data-n="mid">${aud(shown.mid)}</b>.</div>
    <div class="stamp">Budget for<b data-n="suggested">${aud(shown.suggested)}</b>10% extra, just in case</div>
    ${as.length ? `<div class="assume">I guessed ${esc(as.join(', '))}. Change any of it up top.</div>` : ''}
    </div><div>
    <div class="bars">${parts.map(([n, v, k, isLive]) => {
      const [lo, hi] = isLive ? [v, v] : E.rangeOf(v, k);
      return `<div class="bar-row"><div class="bar-label">${esc(n)}${isLive ? ' <span class="badge live">live</span>' : ''}</div><div class="bar"><span style="width:${(v / max) * 100}%"></span></div><div class="bar-val">${v ? (isLive ? aud(v) : range(lo, hi)) : '$0'}</div></div>`;
    }).join('')}</div>
    <div class="styles"><div class="label">Same trip, different vibe</div>${styles}</div>
    </div></div>
    <div class="row-actions">${(() => { const { touched, ...rest } = state; const on = B.isPinned(B.pinId(rest)); return `<button class="btn primary pinbtn" id="pinTrip">${on ? 'On your board' : 'Pin to my board'}</button>`; })()}<button class="btn" id="share">Copy link for the group chat</button><button class="btn ghost" id="resetPicks">Reset to my picks</button></div>
    <p class="fine">These are my best guesses from typical prices, not live fares or room rates. Tap the links in each section for the real numbers.</p>
  </section>`;
}

function flightFilterCount() {
  const f = state.f;
  return [f.maxStops !== '', String(f.bags) !== '1', state.cabin !== 'economy', !!f.maxHours, state.time !== 'any', f.noBudget, f.sort !== 'recommended'].filter(Boolean).length + f.excludeAirlines.length;
}
function stayFilterCount() {
  const s = state.s;
  return s.types.length + s.areas.length + (s.maxNight ? 1 : 0) + (s.sort !== 'cheapest' ? 1 : 0);
}

function chips(name, items, selected, cls = '') {
  return items.map(([val, label]) => `<button class="chip ${cls} ${selected.includes(val) ? 'on' : ''}" data-chip="${name}" data-val="${esc(val)}">${esc(label)}</button>`).join('');
}

function sel(name, val, opts) {
  return `<select data-set="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}

function flightsHTML(r) {
  const f = state.f;
  const airlines = [...new Set(r.fo.options.map((o) => o.carrier))].map((c) => [c, CARRIERS[c].name]);
  const fl = flightLinks({ from: r.origin.iata, to: r.dest.iata, depart: state.depart, returnDate: state.oneWay ? null : state.returnDate, people: r.people, cabin: state.cabin, nonstop: f.maxStops === '0' });
  const fShown = showAll.flights ? 12 : 5;
  const list = r.flights.slice(0, fShown).map((o) => {
    const c = E.flightGroupCost(o, r.trip);
    const [lo, hi] = E.rangeOf(c.perPerson, 'flights');
    const isPick = o.id === r.flight.id;
    const isRec = o.id === r.recFlight.id;
    const route = o.stops === 0 ? 'Nonstop' : `${o.stops} stop${o.stops > 1 ? 's' : ''} via ${esc(o.viaName)}`;
    const bag = o.lcc
      ? (r.trip.bags ? `includes ${aud(o.bagFeePerBag * r.trip.bags)} for ${r.trip.bags} checked bag${r.trip.bags > 1 ? 's' : ''}` : 'carry-on only')
      : `checked bag included${o.bagKg ? `, ${o.bagKg}` : ''}`;
    return `<label class="opt anim ${isPick ? 'on' : ''}"><input type="radio" name="flight" value="${esc(o.id)}" ${isPick ? 'checked' : ''}>
      <div class="opt-main"><div class="opt-title">${esc(o.airline)} ${o.lcc ? '<span class="badge">budget airline</span>' : ''} ${isRec ? '<span class="badge rec">my pick</span>' : ''}</div>
      <div class="opt-sub">${route} · about ${o.hours} h each way · ${bag}</div></div>
      <div class="opt-price"><b>${range(lo, hi)}</b><span>per person${r.trip.returnDate ? ', return' : ', one way'}</span></div></label>`;
  }).join('');
  return `<section class="card anim" id="flights"><div class="sec-head"><h2>Flights</h2><div class="sec-total">${aud(r.parts.flights)} for ${r.people}</div></div>
    ${r.filteredOut ? '<p class="warn">Nothing matches those filters, so here’s everything. Loosen one up to narrow it down again.</p>' : ''}
    ${fold('flights', 'Filters', flightFilterCount(), `<div class="filters">
      <label>Stops ${sel('f.maxStops', f.maxStops, [['', 'Any'], ['0', 'Nonstop only'], ['1', 'Up to 1 stop']])}</label>
      <label>Checked bags (each) ${sel('f.bags', f.bags, [['0', 'None (carry-on only)'], ['1', '1 bag'], ['2', '2 bags']])}</label>
      <label>Cabin ${sel('cabin', state.cabin, [['economy', 'Economy'], ['premium', 'Premium economy'], ['business', 'Business'], ['first', 'First']])}</label>
      <label>Max travel time ${sel('f.maxHours', f.maxHours, [['', 'Any'], ['6', '6 h'], ['10', '10 h'], ['15', '15 h'], ['20', '20 h'], ['25', '25 h'], ['30', '30 h']])}</label>
      <label>Departure time ${sel('time', state.time, [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['overnight', 'Overnight / red-eye']])}</label>
      <label>Sort ${sel('f.sort', f.sort, [['recommended', 'Best value'], ['cheapest', 'Cheapest'], ['fastest', 'Fastest']])}</label>
      <label class="check"><input type="checkbox" data-set="f.noBudget" ${f.noBudget ? 'checked' : ''}> No budget airlines</label>
    </div>
    <div class="label">Airlines (tap to cross one out)</div>
    <div class="chips">${chips('excludeAirlines', airlines, f.excludeAirlines, 'x')}</div>`)}
    <div class="opts">${list}</div>${more('flights', 5, Math.min(12, r.flights.length))}
    <p class="fine">Worked out from distance, season (school holidays and Christmas cost more), how far ahead you book, cabin and each airline’s usual price level. Bag weights are each airline’s standard economy allowance. Tap a site below for today’s exact fares.${state.time !== 'any' ? ' Pick your departure time on those sites too.' : ''}</p>
    <div class="links">${fl.map((l) => `<a class="btn link ext" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}</div>
  </section>`;
}

function stayHTML(r) {
  const s = state.s;
  if (!r.nights) {
    return `<section class="card" id="stay"><div class="sec-head"><h2>Stay</h2><div class="sec-total">$0</div></div><p>No nights in this trip, so nowhere to sleep yet. Set a return date${state.oneWay ? ' or some nights' : ''} to add a place to stay.</p></section>`;
  }
  const types = Object.entries(E.STAY_TYPES).map(([k, v]) => [k, v.name.replace(' (Airbnb-style apartment or house)', ' (Airbnb-style)').replace(' in a home (Airbnb-style)', ' (Airbnb-style)')]);
  const areas = r.areas.map((a) => [a[0], a[0]]);
  let list = [...r.stays];
  if (s.sort === 'cheapest') list.sort((a, b) => a.total - b.total);
  else list.sort((a, b) => b.total - a.total);
  const pickFirst = list.filter((x) => x.id === r.stay.id);
  const sTotal = Math.min(16, list.length);
  list = [...pickFirst, ...list.filter((x) => x.id !== r.stay.id)].slice(0, showAll.stay ? 16 : 6);
  const rows = list.map((o) => {
    const [lo, hi] = E.rangeOf(o.total, 'stay');
    const isPick = o.id === r.stay.id;
    const isRec = o.id === r.recStay.id;
    const units = o.type === 'entirePlace' ? `${E.bedroomsFor(r.people)} bedroom${E.bedroomsFor(r.people) > 1 ? 's' : ''}` : o.type === 'hostelDorm' ? `${o.units} bed${o.units > 1 ? 's' : ''}` : `${o.units} room${o.units > 1 ? 's' : ''}`;
    return `<label class="opt anim ${isPick ? 'on' : ''}"><input type="radio" name="stay" value="${esc(o.id)}" ${isPick ? 'checked' : ''}>
      <div class="opt-main"><div class="opt-title">${esc(o.name)} ${isRec ? '<span class="badge rec">my pick</span>' : ''}</div>
      <div class="opt-sub">${esc(o.area)}${o.areaNote ? ' · ' + esc(o.areaNote) : ''} · ${units} · about ${aud(o.perNight)} a night${o.fees ? ` + ${aud(o.fees)} cleaning` : ''}</div></div>
      <div class="opt-price"><b>${range(lo, hi)}</b><span>total for ${r.nights} nights</span></div></label>`;
  }).join('');
  const links = stayLinks({
    city: r.dest.city, countryName: countryName(r.dest.country), area: r.stay.area, checkin: state.depart,
    checkout: state.oneWay ? addDays(state.depart, r.nights) : state.returnDate, people: r.people, rooms: r.stay.units,
    type: r.stay.type, group: r.stay.group, maxNight: s.maxNight ? Number(s.maxNight) / (r.stay.units || 1) : null, bedrooms: E.bedroomsFor(r.people), nights: r.nights,
  });
  const src = r.idx.source === 'city' ? '' : ` I don’t have notes on ${esc(r.dest.city)} yet, so these use typical prices for ${esc(countryName(r.dest.country))}.`;
  return `<section class="card anim" id="stay"><div class="sec-head"><h2>Stay</h2><div class="sec-total">${aud(r.parts.stay)}</div></div>
    ${r.staysOut ? '<p class="warn">Nothing matches those filters, so here’s everything.</p>' : ''}
    ${fold('stay', 'Filters', stayFilterCount(), `<div class="label">Kind of place (nothing ticked means all of them)</div><div class="chips">${chips('types', types, s.types)}</div>
    <div class="label">Areas</div><div class="chips">${chips('areas', areas, s.areas)}</div>
    <div class="filters">
      <label>Max per night (whole group) <input type="number" min="0" step="10" data-set="s.maxNight" value="${esc(s.maxNight)}" placeholder="No limit"></label>
      <label>Sort ${sel('s.sort', s.sort, [['cheapest', 'Cheapest first'], ['priciest', 'Priciest first']])}</label>
    </div>`)}
    <div class="opts">${rows}</div>${more('stay', 6, sTotal)}
    <p class="fine">Rough prices for that area and kind of place, Airbnb fees included. Hotels assume 2 people per room.${src}</p>
    <div class="links">${links.map((l) => `<a class="btn link ext" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}</div>
  </section>`;
}

function localCurrency(r, amountAud) {
  const cur = r.dest.cur;
  if (!cur || cur === 'AUD' || !RATES || !RATES.rates[cur]) return '';
  const v = amountAud * RATES.rates[cur];
  const fmt = v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v);
  return ` (about ${fmt.toLocaleString('en-AU')} ${cur})`;
}

function dailyHTML(r) {
  const d = r.daily;
  const food = state.d.food;
  return `<section class="card anim" id="daily"><div class="sec-head"><h2>Food and day-to-day</h2><div class="sec-total">${aud(r.parts.daily)}</div></div>
    <div class="filters">
      <label>Eating ${sel('d.food', food, [['auto', 'Match trip style'], ['budget', 'Cheap eats and street food'], ['mid', 'Casual restaurants'], ['comfort', 'Nice restaurants']])}</label>
      <label class="check"><input type="checkbox" data-set="d.transport" ${state.d.transport ? 'checked' : ''}> Local transport</label>
      <label class="check"><input type="checkbox" data-set="d.activities" ${state.d.activities ? 'checked' : ''}> Activities and entry fees</label>
    </div>
    <table class="tbl"><tr><th>Per person, per day</th><th>Rough cost</th></tr>
      <tr><td>Food and drinks</td><td>${aud(d.food)}</td></tr>
      ${state.d.transport ? `<tr><td>Local transport</td><td>${aud(d.transport)}</td></tr>` : ''}
      ${state.d.activities ? `<tr><td>Activities and entry fees</td><td>${aud(d.activities)}</td></tr>` : ''}
      <tr><td>Snacks, tips, random stuff</td><td>${aud(d.misc)}</td></tr>
      <tr class="tot"><td>Daily total${esc(localCurrency(r, d.perPersonDay))}</td><td>${aud(d.perPersonDay)}</td></tr>
    </table>
    <p class="fine">${r.people} traveller${r.people > 1 ? 's' : ''} × ${r.days} days, going by how pricey ${esc(r.dest.city)} is${r.idx.source === 'city' ? '' : ` (well, ${esc(countryName(r.dest.country))} in general)`}.${RATES && r.dest.cur && r.dest.cur !== 'AUD' && RATES.rates[r.dest.cur] ? ` Exchange rate from ${esc(fmtDate(RATES.date))}.` : ''}</p>
  </section>`;
}

function extrasHTML(r) {
  const x = state.x;
  const items = Object.fromEntries(r.extras.items.map((i) => [i.key, i.total]));
  const row = (k, label) => `<label class="check"><input type="checkbox" data-set="x.${k}" ${x[k] ? 'checked' : ''}> ${label}${items[k] ? ` <b>${aud(items[k])}</b>` : ''}</label>`;
  return `<section class="card anim" id="extras"><div class="sec-head"><h2>Extras</h2><div class="sec-total">${aud(r.parts.extras)}</div></div>
    <div class="filters col">
      ${row('insurance', 'Travel insurance')}
      ${row('transfers', 'Airport transfers at the destination')}
      ${r.fo.domestic ? '' : row('esim', 'eSIM or travel SIM')}
      ${row('perthParking', `Getting to and from ${esc(r.origin.city || r.origin.iata)} airport`)}
    </div>
    <p class="fine">Not counting visa fees. Entry rules are just below.</p>
  </section>`;
}

const KIND = { visa: 'Visa or permit', form: 'Arrival form', fee: 'Local fee', info: 'Heads up' };
function infoHTML(r) {
  const cc = r.dest.country;
  const pp = state.passport || 'AU';
  const opts = (VISA_INDEX ? VISA_INDEX.passports : ['AU'])
    .map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]))
    .map(([c, n]) => `<option value="${esc(c)}" ${c === pp ? 'selected' : ''}>${esc(n)}</option>`).join('');
  let visa;
  if (pp === cc) visa = `<p class="visa ok"><b>Your own passport’s country</b>, so no visa needed.</p>`;
  else {
    const data = visaFor(pp);
    if (data === null) visa = '<p class="fine">Looking up the visa rules…</p>';
    else if (data === false) visa = '<p class="fine">Couldn’t load the visa rules just now. The official pages below have them.</p>';
    else {
      const st = statusText(data.dest[cc]);
      visa = st
        ? `<p class="visa ${st.tone}"><b>${esc(st.label)}.</b> That’s for ${esc(countryName(cc))} with a passport from ${esc(countryName(pp))}.</p>
           ${r.nights > 0 && data.dest[cc] && data.dest[cc][1] && r.nights + 1 > data.dest[cc][1] ? `<p class="visa bad">This trip is ${r.nights + 1} days, which is longer than that, so you’d need a different visa.</p>` : ''}
           <p class="fine">Going by Passport Index data from ${esc(data.updated || 'recently')}. Rules change, so check the official page before you book.</p>`
        : `<p class="fine">I don’t have visa data for ${esc(countryName(cc))} on that passport. Check the official page.</p>`;
    }
  }
  const links = officialLinks(cc, r.dest.iata);
  const linkHTML = links.length
    ? `<ul class="official">${links.map((l) => `<li><span class="kind">${esc(KIND[l.kind] || 'Info')}</span><a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>${l.note ? `<small>${esc(l.note)}</small>` : ''}</li>`).join('')}</ul>`
    : `<p class="fine">I haven’t saved ${esc(countryName(cc))}’s official pages yet. <a href="${esc(searchLink(countryName(cc)))}" target="_blank" rel="noopener">Search for them</a> and stick to the government site.</p>`;
  return `<section class="card anim" id="info"><div class="sec-head"><h2>Important info</h2></div>
    <div class="filters"><label class="inline">Passport <select data-set="passport">${opts}</select></label></div>
    ${visa}
    <h3>Official pages</h3>${linkHTML}
    <h3>Before you go</h3>
    <ul class="essentials">
      <li><b>Passport:</b> check the expiry date. Lots of countries want 6 months left when you arrive and a blank page or two.</li>
      <li><b>Health:</b> see a GP or travel clinic 6 to 8 weeks out about vaccines and any medicine you’re bringing.</li>
      <li><b>Customs:</b> declare food, plants, medicine and big amounts of cash when you land, going and coming home.</li>
      <li><b>Money:</b> visa and entry fees aren’t in the total above.</li>
    </ul>
  </section>`;
}

// ---------- events ----------
function setPath(path, value) {
  const parts = path.split('.');
  let o = state;
  while (parts.length > 1) o = o[parts.shift()];
  o[parts[0]] = value;
}

function bind() {
  const form = $('#search');
  const to = $('#to');
  const from = $('#from');
  const sug = $('#sug');
  const fsug = $('#fsug');

  const showSug = (input, box, cities) => {
    const rows = suggest(input.value, cities);
    box.innerHTML = rows.map((row, i) => `<li data-i="${i}" class="${i === 0 ? 'act' : ''}"><b>${esc(row.label)}</b><span>${esc(row.sub)}</span></li>`).join('');
    box.hidden = !rows.length;
    box._rows = rows;
  };
  const choose = (row) => {
    if (!row) return;
    state.to = row.kind === 'city' ? { kind: 'city', name: row.ref.city } : { kind: 'airport', iata: row.ref.iata };
    state.pick = { flight: null, stay: null };
    state.s.areas = [];
    to.value = row.label;
    typing.to = false;
    sug.hidden = true;
    render();
  };
  const chooseFrom = (row) => {
    if (!row) return;
    state.from = row.ref.iata;
    from.value = `${row.ref.city || row.ref.name} (${row.ref.iata})`;
    fsug.hidden = true;
    typing.from = false;
    state.pick.flight = null;
    render();
  };
  to.addEventListener('input', () => { typing.to = true; showSug(to, sug, true); });
  from.addEventListener('input', () => { typing.from = true; showSug(from, fsug, false); });
  const keynav = (input, box, pick) => (e) => {
    if (box.hidden || !box._rows) return;
    const items = [...box.children];
    let i = items.findIndex((x) => x.classList.contains('act'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (i >= 0) items[i].classList.remove('act');
      i = (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[i].classList.add('act');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(box._rows[Math.max(0, i)]);
    } else if (e.key === 'Escape') box.hidden = true;
  };
  to.addEventListener('keydown', keynav(to, sug, choose));
  // Enter with the list closed still picks the best match (there's no Plan it button any more)
  to.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.defaultPrevented && sug.hidden && to.value.trim()) { e.preventDefault(); choose(suggest(to.value)[0]); } });
  from.addEventListener('keydown', keynav(from, fsug, chooseFrom));
  sug.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) choose(sug._rows[li.dataset.i]); });
  fsug.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) chooseFrom(fsug._rows[li.dataset.i]); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.ac')) { sug.hidden = true; fsug.hidden = true; } });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!sug.hidden && sug._rows) choose(sug._rows[0]); else if (to.value && !state.to) choose(suggest(to.value)[0]); });

  const onField = (e) => {
    const t = e.target;
    if (t.id === 'to' || t.id === 'from') return;
    if (e.type === 'input' && t.type === 'checkbox') return;
    if (e.type === 'input' && (t.type === 'number' || t.type === 'date') && t.value === '') return; // still typing
    if (t.id === 'people') { state.people = Math.max(1, Math.min(20, Number(t.value) || 1)); state.touched.people = 1; state.pick.stay = null; }
    const field = { depart: 'depart', ret: 'ret', nights: 'nights', oneway: 'oneway' }[t.id];
    if (field) {
      const v = t.type === 'checkbox' ? t.checked : t.value;
      Object.assign(state, E.syncDates({ depart: state.depart, returnDate: state.returnDate, nights: state.nights, oneWay: state.oneWay }, field, v));
      if (field !== 'oneway') state.touched.dates = 1;
    }
    if (t.id === 'style') { state.style = t.value; state.touched.style = 1; state.pick = { flight: null, stay: null }; }
    syncForm(t);
    render();
  };
  form.addEventListener('change', onField);
  form.addEventListener('input', onField);

  $('#results').addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'flight') { state.pick.flight = t.value; render(); return; }
    if (t.name === 'stay') { state.pick.stay = t.value; render(); return; }
    const path = t.dataset.set;
    if (!path) return;
    let v = t.type === 'checkbox' ? t.checked : t.value;
    if (path === 'cabin') { state.cabin = v; syncForm(); }
    else setPath(path, v);
    if (path.startsWith('f.')) state.pick.flight = null;
    if (path.startsWith('s.')) state.pick.stay = null;
    render();
  });

  $('#results').addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.dataset || !d.dataset.fold) return;
    if (d.open) openFolds.add(d.dataset.fold); else openFolds.delete(d.dataset.fold);
    // Unfold only when the person opened it. A redraw puts an open fold back with no animation, so it doesn't flicker.
    if (d.open && justTapped === d.dataset.fold) { d.classList.add('opening'); setTimeout(() => d.classList.remove('opening'), 400); }
    justTapped = null;
  }, true);
  $('#results').addEventListener('click', (e) => {
    const sm = e.target.closest && e.target.closest('details.fold > summary');
    justTapped = sm ? sm.parentElement.dataset.fold : null;
  }, true);
  $('#results').addEventListener('keydown', (e) => {
    const sm = e.target.closest && e.target.closest('details.fold > summary');
    if (sm && (e.key === 'Enter' || e.key === ' ')) justTapped = sm.parentElement.dataset.fold;
  }, true);

  $('#results').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.quick) { to.value = b.dataset.quick; choose(suggest(b.dataset.quick)[0]); return; }
    if (b.dataset.chip) {
      const list = b.dataset.chip === 'excludeAirlines' ? state.f.excludeAirlines : state.s[b.dataset.chip];
      const i = list.indexOf(b.dataset.val);
      if (i >= 0) list.splice(i, 1); else list.push(b.dataset.val);
      if (b.dataset.chip === 'excludeAirlines') state.pick.flight = null; else state.pick.stay = null;
      render();
      return;
    }
    if (b.dataset.style) { state.style = b.dataset.style; state.touched.style = 1; state.pick = { flight: null, stay: null }; state.d.food = 'auto'; syncForm(); render(); return; }
    if (b.id === 'pinTrip') {
      const r = lastR;
      if (!r) return;
      const res = await B.pin(pinData(r), b);
      if (res === 'pinned') { b.textContent = 'Pinned!'; setTimeout(() => { b.textContent = 'On your board'; }, 1400); }
      return;
    }
    if (b.id === 'share') {
      try { await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; } catch { prompt('Copy this link', location.href); }
      return;
    }
    if (b.dataset.more) { showAll[b.dataset.more] = !showAll[b.dataset.more]; render(); return; }
    if (b.id === 'resetPicks') { state.pick = { flight: null, stay: null }; render(); return; }
  });
}

function bindFeedback() {
  const dlg = $('#fbDialog');
  const open = $('#fbOpen');
  if (!T.enabled) { open.hidden = true; $('#logNote').hidden = true; return; }
  open.addEventListener('click', () => { $('#fbMsg').value = ''; $('#fbStatus').textContent = ''; dlg.showModal(); });
  $('#fbCancel').addEventListener('click', () => dlg.close());
  $('#fbForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#fbMsg').value.trim();
    if (!msg) { $('#fbStatus').textContent = 'Write a few words first.'; return; }
    $('#fbStatus').textContent = 'Sending…';
    let out = null;
    try { const r = compute(); out = r && searchOutput(r); } catch { /* still send */ }
    const ok = await T.sendFeedback(msg, { input: searchInput(), output: out, url: location.href.slice(0, 1500) });
    $('#fbStatus').textContent = ok ? 'Got it, thanks!' : "Didn't send. Check your connection and try again.";
    if (ok) setTimeout(() => dlg.close(), 900);
  });
}

const typing = { to: false, from: false }; // true while someone is typing a place
function syncForm(editing) {
  const put = (id, v) => { const el = $('#' + id); if (el !== editing) el.value = v; };
  put('people', state.people);
  put('depart', state.depart);
  put('ret', state.returnDate || '');
  $('#oneway').checked = state.oneWay;
  $('#retWrap').hidden = false;
  $('#retWrap').classList.toggle('off', !!state.oneWay);
  $('#ret').disabled = !!state.oneWay;
  put('nights', state.nights);
  $('#style').value = state.style;
  $('#depart').min = iso(today);
  $('#ret').min = state.depart;
  const o = AIRPORTS[state.from];
  if (o && !typing.from) $('#from').value = `${o.city || o.name} (${o.iata})`;
  if (state.to && !typing.to) {
    $('#to').value = state.to.kind === 'city' ? `${state.to.name}, ${countryName((E.CITIES.find((c) => c.city === state.to.name) || {}).country)}` : `${(AIRPORTS[state.to.iata] || {}).city || state.to.iata} (${state.to.iata})`;
  }
}

async function main() {
  try {
    await loadData();
  } catch (e) {
    T.logError(e, { where: 'loadData' });
    $('#results').innerHTML = '<div class="card warn">Couldn’t load the airport list. Give the page a refresh.</div>';
    return;
  }
  T.watchErrors();
  loadHash();
  bind();
  bindFeedback();
  syncForm();
  render();
  B.init({ applyState, summarize });
}

main();
