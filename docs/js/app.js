import * as E from './estimate.js?v=20261225b';
import { CARRIERS } from './flights.js?v=20261225b';
import { flightLinks, stayLinks, infoLinks } from './links.js?v=20261225b';
import * as Live from './live.js?v=20261225b';
import * as T from './telemetry.js?v=20261225c';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const aud = (n) => '$' + Math.round(n).toLocaleString('en-AU');
const range = (lo, hi) => `${aud(lo)} to ${aud(hi)}`;

let AIRPORTS = {};
let COUNTRIES = {};
let RATES = null;
let INDEX = [];

const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = E.parseDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const defaultDepart = iso(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 42)));

const DEFAULTS = () => ({
  from: 'PER', to: null, people: 1, depart: defaultDepart, returnDate: addDays(defaultDepart, 7), oneWay: false, nights: 7,
  cabin: 'economy', style: 'mid', time: 'any',
  f: { excludeAirlines: [], maxStops: '', noBudget: false, maxHours: '', bags: 1, sort: 'recommended' },
  s: { types: [], areas: [], maxNight: '', sort: 'cheapest' },
  d: { food: 'auto', activities: true, transport: true },
  x: { insurance: true, transfers: true, esim: true, perthParking: false },
  pick: { flight: null, stay: null },
  touched: {},
});

let state = DEFAULTS();
let live = { flight: null, stay: null };

// ---------- data ----------
async function loadData() {
  const a = await fetch('data/airports.json?v=20261225c').then((r) => r.json());
  COUNTRIES = a.countries;
  a.airports.forEach(([iata, name, city, country, lat, lon, large]) => {
    AIRPORTS[iata] = { iata, name, city, country, lat, lon, large: !!large };
  });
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
function loadHash() {
  if (location.hash.length < 3) return;
  try {
    const s = JSON.parse(decodeURIComponent(location.hash.slice(1)));
    const d = DEFAULTS();
    state = { ...d, ...s, f: { ...d.f, ...s.f }, s: { ...d.s, ...s.s }, d: { ...d.d, ...s.d }, x: { ...d.x, ...s.x }, pick: { ...d.pick, ...s.pick } };
  } catch { /* ignore a broken link */ }
  if (!state.oneWay && state.returnDate) state.nights = E.nightsBetween(state.depart, state.returnDate);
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
    $('#results').innerHTML = '<div class="card warn">Something went wrong working out this trip. It has been logged. Try changing the search, or use Feedback to tell me what you did.</div>';
  }
}

function renderInner() {
  saveHash();
  const r = compute();
  const out = $('#results');
  if (!r) {
    out.innerHTML = `<div class="card empty"><h2>Where to?</h2><p>Type a destination above. You'll get an estimated total straight away, then you can fine-tune flights, stays and daily costs.</p>
      <div class="chips">${['Bali', 'Tokyo', 'Singapore', 'London', 'Sydney', 'Bangkok', 'Paris', 'Auckland'].map((c) => `<button class="chip" data-quick="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
    return;
  }
  out.innerHTML = summaryHTML(r) + flightsHTML(r) + stayHTML(r) + dailyHTML(r) + extrasHTML(r) + liveHTML(r);
  T.logSearch(searchInput(), searchOutput(r));
}

function assumptions(r) {
  const t = state.touched;
  const a = [];
  if (!t.people) a.push(`${r.people} traveller`);
  if (!t.dates) a.push(state.oneWay ? `${r.nights} nights` : `${fmtDate(state.depart)} to ${fmtDate(state.returnDate)} (${r.nights} nights)`);
  if (!t.style) a.push('mid-range style');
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
  return `<section class="card summary" id="summary">
    <div class="eyebrow">Estimated total, ${esc(r.origin.city || r.origin.iata)} to ${esc(r.dest.city)}, ${r.people} traveller${r.people > 1 ? 's' : ''}</div>
    <div class="big">${range(r.tot.low, r.tot.high)}</div>
    ${pp}
    <div class="sub">Most likely about <b>${aud(r.tot.mid)}</b>. Suggested budget: <b>${aud(r.tot.suggested)}</b> (10% buffer).</div>
    ${as.length ? `<div class="assume">Assumed: ${esc(as.join(', '))}. Change any of these above.</div>` : ''}
    <div class="bars">${parts.map(([n, v, k, isLive]) => {
      const [lo, hi] = isLive ? [v, v] : E.rangeOf(v, k);
      return `<div class="bar-row"><div class="bar-label">${esc(n)}${isLive ? ' <span class="badge live">live</span>' : ''}</div><div class="bar"><span style="width:${(v / max) * 100}%"></span></div><div class="bar-val">${v ? (isLive ? aud(v) : range(lo, hi)) : '$0'}</div></div>`;
    }).join('')}</div>
    <div class="styles"><div class="label">Same trip by style</div>${styles}</div>
    <div class="row-actions"><button class="btn" id="share">Copy link to this trip</button><button class="btn ghost" id="resetPicks">Back to recommended picks</button></div>
    <p class="fine">All numbers are estimates in AUD from typical prices, not live fares or room rates${r.liveF != null || r.liveS != null ? ', except the parts marked live' : ''}. Use the links in each section to see real prices.</p>
  </section>`;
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
  const nonstopExists = r.fo.options.some((o) => o.stops === 0);
  const fl = flightLinks({ from: r.origin.iata, to: r.dest.iata, depart: state.depart, returnDate: state.oneWay ? null : state.returnDate, people: r.people, cabin: state.cabin, nonstop: f.maxStops === '0' });
  const list = r.flights.slice(0, 12).map((o) => {
    const c = E.flightGroupCost(o, r.trip);
    const [lo, hi] = E.rangeOf(c.perPerson, 'flights');
    const isPick = o.id === r.flight.id;
    const isRec = o.id === r.recFlight.id;
    const route = o.stops === 0 ? 'Nonstop' : `${o.stops} stop${o.stops > 1 ? 's' : ''} via ${esc(o.viaName)}`;
    const bag = o.lcc ? (r.trip.bags ? `includes ${aud(o.bagFeePerBag * r.trip.bags)} for ${r.trip.bags} checked bag${r.trip.bags > 1 ? 's' : ''}` : 'carry-on only') : 'checked bag usually included';
    return `<label class="opt ${isPick ? 'on' : ''}"><input type="radio" name="flight" value="${esc(o.id)}" ${isPick ? 'checked' : ''}>
      <div class="opt-main"><div class="opt-title">${esc(o.airline)} ${o.lcc ? '<span class="badge">budget airline</span>' : ''} ${isRec ? '<span class="badge rec">recommended</span>' : ''}</div>
      <div class="opt-sub">${route} · about ${o.hours} h each way · ${bag}</div></div>
      <div class="opt-price"><b>${range(lo, hi)}</b><span>per person${r.trip.returnDate ? ', return' : ', one way'}</span></div></label>`;
  }).join('');
  return `<section class="card" id="flights"><div class="sec-head"><h2>Flights</h2><div class="sec-total">${aud(r.parts.flights)} for ${r.people}</div></div>
    ${r.filteredOut ? '<p class="warn">No estimate matches your flight filters, so all options are shown. Loosen a filter to narrow them again.</p>' : ''}
    <div class="filters">
      <label>Stops ${sel('f.maxStops', f.maxStops, [['', 'Any'], ['0', 'Nonstop only'], ['1', 'Up to 1 stop']])}</label>
      <label>Checked bags each ${sel('f.bags', f.bags, [['0', 'None (carry-on only)'], ['1', '1 bag'], ['2', '2 bags']])}</label>
      <label>Cabin ${sel('cabin', state.cabin, [['economy', 'Economy'], ['premium', 'Premium economy'], ['business', 'Business'], ['first', 'First']])}</label>
      <label>Max travel time ${sel('f.maxHours', f.maxHours, [['', 'Any'], ['6', '6 h'], ['10', '10 h'], ['15', '15 h'], ['20', '20 h'], ['25', '25 h'], ['30', '30 h']])}</label>
      <label>Departure time ${sel('time', state.time, [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['overnight', 'Overnight / red-eye']])}</label>
      <label>Sort ${sel('f.sort', f.sort, [['recommended', 'Best value'], ['cheapest', 'Cheapest'], ['fastest', 'Fastest']])}</label>
      <label class="check"><input type="checkbox" data-set="f.noBudget" ${f.noBudget ? 'checked' : ''}> Leave out budget airlines</label>
    </div>
    <div class="label">Airlines (tap to leave one out)</div>
    <div class="chips">${chips('excludeAirlines', airlines, f.excludeAirlines, 'x')}</div>
    ${!nonstopExists && f.maxStops !== '0' ? '' : ''}
    <div class="opts">${list}</div>
    <p class="fine">Prices are estimates from distance, season (Australian school holidays and Christmas cost more), how far ahead you book, cabin and the airline's usual price level. Airlines shown are ones that typically fly this way, and schedules change. ${state.time !== 'any' ? 'Departure times aren\'t known for estimates, so pick your time on the sites below. ' : ''}</p>
    <div class="links">${fl.map((l) => `<a class="btn link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} ↗</a>`).join('')}</div>
  </section>`;
}

function stayHTML(r) {
  const s = state.s;
  if (!r.nights) {
    return `<section class="card" id="stay"><div class="sec-head"><h2>Stay</h2><div class="sec-total">$0</div></div><p>No nights in this trip. Set a return date${state.oneWay ? ' or a number of nights' : ''} to add accommodation.</p></section>`;
  }
  const types = Object.entries(E.STAY_TYPES).map(([k, v]) => [k, v.name.replace(' (Airbnb-style apartment or house)', ' (Airbnb-style)').replace(' in a home (Airbnb-style)', ' (Airbnb-style)')]);
  const areas = r.areas.map((a) => [a[0], a[0]]);
  let list = [...r.stays];
  if (s.sort === 'cheapest') list.sort((a, b) => a.total - b.total);
  else list.sort((a, b) => b.total - a.total);
  const pickFirst = list.filter((x) => x.id === r.stay.id);
  list = [...pickFirst, ...list.filter((x) => x.id !== r.stay.id)].slice(0, 14);
  const rows = list.map((o) => {
    const [lo, hi] = E.rangeOf(o.total, 'stay');
    const isPick = o.id === r.stay.id;
    const isRec = o.id === r.recStay.id;
    const units = o.type === 'entirePlace' ? `${E.bedroomsFor(r.people)} bedroom${E.bedroomsFor(r.people) > 1 ? 's' : ''}` : o.type === 'hostelDorm' ? `${o.units} bed${o.units > 1 ? 's' : ''}` : `${o.units} room${o.units > 1 ? 's' : ''}`;
    return `<label class="opt ${isPick ? 'on' : ''}"><input type="radio" name="stay" value="${esc(o.id)}" ${isPick ? 'checked' : ''}>
      <div class="opt-main"><div class="opt-title">${esc(o.name)} ${isRec ? '<span class="badge rec">recommended</span>' : ''}</div>
      <div class="opt-sub">${esc(o.area)}${o.areaNote ? ' · ' + esc(o.areaNote) : ''} · ${units} · about ${aud(o.perNight)} a night${o.fees ? ` + ${aud(o.fees)} cleaning` : ''}</div></div>
      <div class="opt-price"><b>${range(lo, hi)}</b><span>total for ${r.nights} nights</span></div></label>`;
  }).join('');
  const links = stayLinks({
    city: r.dest.city, countryName: countryName(r.dest.country), area: r.stay.area, checkin: state.depart,
    checkout: state.oneWay ? addDays(state.depart, r.nights) : state.returnDate, people: r.people, rooms: r.stay.units,
    type: r.stay.type, group: r.stay.group, maxNight: s.maxNight ? Number(s.maxNight) / (r.stay.units || 1) : null, bedrooms: E.bedroomsFor(r.people), nights: r.nights,
  });
  const src = r.idx.source === 'city' ? '' : ` ${esc(r.dest.city)} isn't in the detailed list, so these use typical prices for ${esc(countryName(r.dest.country))}.`;
  return `<section class="card" id="stay"><div class="sec-head"><h2>Stay</h2><div class="sec-total">${aud(r.parts.stay)}</div></div>
    ${r.staysOut ? '<p class="warn">Nothing matches your stay filters, so all options are shown.</p>' : ''}
    <div class="label">Types (none ticked means all)</div><div class="chips">${chips('types', types, s.types)}</div>
    <div class="label">Areas</div><div class="chips">${chips('areas', areas, s.areas)}</div>
    <div class="filters">
      <label>Max per night (whole group) <input type="number" min="0" step="10" data-set="s.maxNight" value="${esc(s.maxNight)}" placeholder="No limit"></label>
      <label>Sort ${sel('s.sort', s.sort, [['cheapest', 'Cheapest first'], ['priciest', 'Priciest first']])}</label>
    </div>
    <div class="opts">${rows}</div>
    <p class="fine">Typical prices for the area and type, including Airbnb-style service fees.${src} Hotels assume 2 people a room.</p>
    <div class="links">${links.map((l) => `<a class="btn link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} ↗</a>`).join('')}</div>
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
  return `<section class="card" id="daily"><div class="sec-head"><h2>Food and daily costs</h2><div class="sec-total">${aud(r.parts.daily)}</div></div>
    <div class="filters">
      <label>Eating ${sel('d.food', food, [['auto', 'Match trip style'], ['budget', 'Cheap eats and street food'], ['mid', 'Casual restaurants'], ['comfort', 'Nice restaurants']])}</label>
      <label class="check"><input type="checkbox" data-set="d.transport" ${state.d.transport ? 'checked' : ''}> Local transport</label>
      <label class="check"><input type="checkbox" data-set="d.activities" ${state.d.activities ? 'checked' : ''}> Activities and entry fees</label>
    </div>
    <table class="tbl"><tr><th>Per person, per day</th><th>Estimate</th></tr>
      <tr><td>Food and drinks</td><td>${aud(d.food)}</td></tr>
      ${state.d.transport ? `<tr><td>Local transport</td><td>${aud(d.transport)}</td></tr>` : ''}
      ${state.d.activities ? `<tr><td>Activities and entry fees</td><td>${aud(d.activities)}</td></tr>` : ''}
      <tr><td>Other small costs</td><td>${aud(d.misc)}</td></tr>
      <tr class="tot"><td>Daily total${esc(localCurrency(r, d.perPersonDay))}</td><td>${aud(d.perPersonDay)}</td></tr>
    </table>
    <p class="fine">${r.people} traveller${r.people > 1 ? 's' : ''} × ${r.days} days. Based on the destination's price level${r.idx.source === 'city' ? '' : ` (typical for ${esc(countryName(r.dest.country))})`}.${RATES && r.dest.cur && r.dest.cur !== 'AUD' && RATES.rates[r.dest.cur] ? ` Exchange rate from ${esc(RATES.source || 'Frankfurter')}, ${esc(RATES.date)}.` : ''}</p>
  </section>`;
}

function extrasHTML(r) {
  const x = state.x;
  const items = Object.fromEntries(r.extras.items.map((i) => [i.key, i.total]));
  const row = (k, label) => `<label class="check"><input type="checkbox" data-set="x.${k}" ${x[k] ? 'checked' : ''}> ${label}${items[k] ? ` <b>${aud(items[k])}</b>` : ''}</label>`;
  return `<section class="card" id="extras"><div class="sec-head"><h2>Extras</h2><div class="sec-total">${aud(r.parts.extras)}</div></div>
    <div class="filters col">
      ${row('insurance', 'Travel insurance')}
      ${row('transfers', 'Airport transfers at the destination')}
      ${r.fo.domestic ? '' : row('esim', 'eSIM or travel SIM')}
      ${row('perthParking', 'Getting to and from Perth Airport')}
    </div>
    <p class="fine">Visa fees aren't included. Check entry rules and travel advice before you book.</p>
    <div class="links">${infoLinks().map((l) => `<a class="btn link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)} ↗</a>`).join('')}</div>
  </section>`;
}

function liveHTML(r) {
  const has = !!Live.getKey();
  return `<section class="card" id="live"><details ${has ? 'open' : ''}><summary><h2>Live prices (optional)</h2></summary>
    <p>Paste your own free RapidAPI key to see some real flight and hotel prices from Booking.com inside this page. It's saved only in this browser and sent only to RapidAPI. Friends add their own.</p>
    <ol class="fine"><li>Make a free account at rapidapi.com.</li><li>Search for the "Booking COM" API (booking-com15) and subscribe to its free Basic plan.</li><li>Copy your key (X-RapidAPI-Key) and paste it here.</li></ol>
    <div class="filters">
      <label class="grow">RapidAPI key <input type="password" id="liveKey" value="${has ? '••••••••' : ''}" placeholder="Paste key" autocomplete="off"></label>
      <button class="btn" id="saveKey">${has ? 'Replace key' : 'Save key'}</button>
      ${has ? '<button class="btn ghost" id="forgetKey">Forget key</button>' : ''}
    </div>
    ${has ? `<div class="row-actions"><button class="btn" id="liveFlights">Get live flight prices</button>${r.nights ? '<button class="btn" id="liveStays">Get live hotel prices</button>' : ''}</div>` : ''}
    <div id="liveOut"></div>
    ${live.flight || live.stay ? '<button class="btn ghost" id="clearLive">Go back to estimates only</button>' : ''}
  </details></section>`;
}

// ---------- live calls ----------
function timeOk(dt) {
  if (state.time === 'any' || !dt) return true;
  const h = new Date(dt).getHours();
  return { morning: h >= 5 && h < 12, afternoon: h >= 12 && h < 17, evening: h >= 17 && h < 22, overnight: h >= 22 || h < 5 }[state.time];
}

async function runLive(kind) {
  const r = compute();
  const box = $('#liveOut');
  box.innerHTML = '<p class="fine">Asking for live prices…</p>';
  try {
    if (kind === 'flights') {
      let res = await Live.liveFlights({ from: r.origin.iata, to: r.dest.iata, depart: state.depart, returnDate: state.oneWay ? null : state.returnDate, people: r.people, cabin: state.cabin, nonstop: state.f.maxStops === '0' });
      const ex = state.f.excludeAirlines.map((c) => CARRIERS[c] && CARRIERS[c].name);
      res = res.filter((x) => !ex.some((n) => n && x.airlines.includes(n)) && timeOk(x.depart) && (state.f.maxStops === '' || x.stops <= Number(state.f.maxStops)));
      if (!res.length) { box.innerHTML = '<p class="warn">No live flights matched your filters.</p>'; return; }
      box.innerHTML = '<div class="opts">' + res.slice(0, 10).map((x, i) => `<div class="opt"><div class="opt-main"><div class="opt-title">${esc(x.airlines)}</div><div class="opt-sub">${x.stops ? x.stops + ' stop' + (x.stops > 1 ? 's' : '') : 'Nonstop'} · leaves ${esc(x.depart.replace('T', ' ').slice(0, 16))}</div></div><div class="opt-price"><b>${aud(x.perPerson)}</b><span>per person, live${x.currency !== 'AUD' ? ' ' + esc(x.currency) : ''}</span><button class="btn small" data-uselive="flight" data-i="${i}">Use in total</button></div></div>`).join('') + '</div><p class="fine">From Booking.com flights via RapidAPI. Baggage may not be included.</p>';
      box._res = res;
    } else {
      const res = await Live.liveStays({ city: r.dest.city, checkin: state.depart, checkout: state.oneWay ? addDays(state.depart, r.nights) : state.returnDate, people: r.people, rooms: Math.ceil(r.people / 2) });
      if (!res.length) { box.innerHTML = '<p class="warn">No live stays came back for these dates.</p>'; return; }
      box.innerHTML = '<div class="opts">' + res.slice(0, 10).map((x, i) => `<div class="opt"><div class="opt-main"><div class="opt-title">${esc(x.name)}</div><div class="opt-sub">${x.stars ? x.stars + ' star · ' : ''}${x.score ? 'rated ' + esc(x.score) + ' (' + esc(x.reviews) + ' reviews)' : 'no rating yet'}</div></div><div class="opt-price"><b>${aud(x.total)}</b><span>total, live${x.currency !== 'AUD' ? ' ' + esc(x.currency) : ''}</span><button class="btn small" data-uselive="stay" data-i="${i}">Use in total</button></div></div>`).join('') + '</div><p class="fine">From Booking.com via RapidAPI, for the whole stay.</p>';
      box._res = res;
    }
  } catch (e) {
    T.log('live', { input: { kind, ...searchInput() }, error: String(e.message || e) });
    box.innerHTML = `<p class="warn">${esc(e.message)}</p>`;
  }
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
    sug.hidden = true;
    render();
  };
  const chooseFrom = (row) => {
    if (!row) return;
    state.from = row.ref.iata;
    from.value = `${row.ref.city || row.ref.name} (${row.ref.iata})`;
    fsug.hidden = true;
    state.pick.flight = null;
    render();
  };
  to.addEventListener('input', () => showSug(to, sug, true));
  from.addEventListener('input', () => showSug(from, fsug, false));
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
    if (b.id === 'share') {
      try { await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; } catch { prompt('Copy this link', location.href); }
      return;
    }
    if (b.id === 'resetPicks') { state.pick = { flight: null, stay: null }; render(); return; }
    if (b.id === 'saveKey') { const k = $('#liveKey').value; if (k && !k.startsWith('•')) { Live.setKey(k); render(); $('#live details').open = true; } return; }
    if (b.id === 'forgetKey') { Live.setKey(''); live = { flight: null, stay: null }; render(); return; }
    if (b.id === 'liveFlights') { runLive('flights'); return; }
    if (b.id === 'liveStays') { runLive('stays'); return; }
    if (b.id === 'clearLive') { live = { flight: null, stay: null }; render(); return; }
    if (b.dataset.uselive) {
      const res = $('#liveOut')._res;
      const x = res && res[Number(b.dataset.i)];
      if (!x) return;
      if (b.dataset.uselive === 'flight') live.flight = { key: liveKey(state), perPerson: x.perPerson };
      else live.stay = { key: liveKey(state), total: x.total };
      render();
      $('#summary').scrollIntoView({ behavior: 'smooth' });
    }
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
    $('#fbStatus').textContent = ok ? 'Thanks, sent.' : 'Could not send. Check your connection and try again.';
    if (ok) setTimeout(() => dlg.close(), 900);
  });
}

function syncForm(editing) {
  const put = (id, v) => { const el = $('#' + id); if (el !== editing) el.value = v; };
  put('people', state.people);
  put('depart', state.depart);
  put('ret', state.returnDate || '');
  $('#oneway').checked = state.oneWay;
  $('#retWrap').hidden = state.oneWay;
  put('nights', state.nights);
  $('#style').value = state.style;
  $('#depart').min = iso(today);
  $('#ret').min = state.depart;
  const o = AIRPORTS[state.from];
  if (o && document.activeElement !== $('#from')) $('#from').value = `${o.city || o.name} (${o.iata})`;
  if (state.to && document.activeElement !== $('#to')) {
    $('#to').value = state.to.kind === 'city' ? `${state.to.name}, ${countryName((E.CITIES.find((c) => c.city === state.to.name) || {}).country)}` : `${(AIRPORTS[state.to.iata] || {}).city || state.to.iata} (${state.to.iata})`;
  }
}

async function main() {
  try {
    await loadData();
  } catch (e) {
    T.logError(e, { where: 'loadData' });
    $('#results').innerHTML = '<div class="card warn">Could not load airport data. Refresh the page to try again.</div>';
    return;
  }
  T.watchErrors();
  loadHash();
  bind();
  bindFeedback();
  syncForm();
  render();
}

main();
