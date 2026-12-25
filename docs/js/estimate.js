// Cost estimates. Pure functions, no network, unit tested in tests/.
import { CARRIERS, PER_NONSTOP, ROUTINGS, GATEWAYS, HUB_AIRPORTS, regionOf, bagWeight } from './flights.js?v=20261225i';
import { CITIES, COUNTRY_INDEX, CONTINENT_INDEX } from './cities.js?v=20261225i';

export const RANGE = {
  flights: [0.8, 1.3],
  stay: [0.8, 1.35],
  daily: [0.8, 1.25],
  extras: [0.9, 1.15],
};

// ---------- geometry and dates ----------
export function distanceKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export function nightsBetween(a, b) {
  const da = parseDate(a);
  const db = parseDate(b);
  if (!da || !db) return 0;
  return Math.max(0, Math.round((db - da) / 86400000));
}

// Australian peak periods push fares up (school holidays, Christmas, northern summer).
export function seasonFactor(dateStr) {
  const d = parseDate(dateStr);
  if (!d) return 1;
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if ((m === 12 && day >= 12) || (m === 1 && day <= 25)) return 1.3;
  if ((m === 6 && day >= 25) || (m === 7 && day <= 20)) return 1.2;
  if ((m === 9 && day >= 20) || (m === 10 && day <= 10)) return 1.1;
  if (m === 4 && day <= 25) return 1.1;
  if ([2, 3, 5, 8, 11].includes(m)) return 0.94;
  return 1;
}

export function leadFactor(dateStr, today = new Date()) {
  const d = parseDate(dateStr);
  if (!d) return 1;
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const days = Math.round((d - t) / 86400000);
  if (days < 7) return 1.45;
  if (days < 21) return 1.25;
  if (days < 45) return 1.1;
  if (days <= 200) return 0.96;
  if (days <= 300) return 1.0;
  return 1.05;
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Keep leave date, return date and nights in step. d: {depart, returnDate, nights, oneWay}.
export function syncDates(d, field, value) {
  const out = { ...d };
  if (field === 'depart' && value) {
    out.depart = value;
    if (!out.oneWay) out.returnDate = addDays(value, Math.max(0, Number(out.nights) || 0));
  }
  if (field === 'ret' && value) {
    out.returnDate = value < out.depart ? out.depart : value;
    out.nights = nightsBetween(out.depart, out.returnDate);
  }
  if (field === 'nights') {
    out.nights = Math.max(0, Math.min(120, Math.round(Number(value) || 0)));
    if (!out.oneWay) out.returnDate = addDays(out.depart, out.nights);
  }
  if (field === 'oneway') {
    out.oneWay = !!value;
    if (!out.oneWay) out.returnDate = addDays(out.depart, Math.max(0, Number(out.nights) || 0));
  }
  return out;
}

const CABIN = { economy: 1, premium: 1.8, business: 3.6, first: 6 };

// Typical return economy fare per person in AUD for a distance, before season and carrier.
export function baseReturnFare(km, domestic, smallAirport) {
  let f = domestic ? 150 + 0.13 * km : 250 + 0.11 * km;
  if (smallAirport) f *= domestic ? 1.35 : 1.15;
  return f;
}

function bagFee(km, domestic) {
  if (domestic) return 30;
  return km < 6000 ? 50 : 75;
}

// ---------- places ----------
export function costIndex(dest, countries) {
  if (dest.city && dest.acc) return { acc: dest.acc, daily: dest.daily, source: 'city' };
  const c = COUNTRY_INDEX[dest.country];
  if (c) return { acc: c[0], daily: c[1], source: 'country' };
  const cont = (countries && countries[dest.country] && countries[dest.country][1]) || 'EU';
  const k = CONTINENT_INDEX[cont] || [0.8, 0.75];
  return { acc: k[0], daily: k[1], source: 'continent' };
}

export function genericAreas() {
  return [
    ['City centre', 1.2, 'walk to the main sights'],
    ['Inner suburbs near transport', 1.0, 'a short ride in'],
    ['Outer suburbs or airport area', 0.78, 'cheapest, more travel each day'],
  ];
}

// ---------- flights ----------
// origin, dest: {iata, lat, lon, country, large}
export function flightOptions(trip, origin, dest, countries, today = new Date()) {
  const cont = (countries && countries[dest.country] && countries[dest.country][1]) || 'EU';
  const region = regionOf(dest.country, cont);
  const domestic = origin.country === dest.country;
  const km = distanceKm(origin.lat, origin.lon, dest.lat, dest.lon);
  const small = !dest.large;
  const base = baseReturnFare(km, domestic, small);
  const fromPerth = origin.iata === 'PER';
  const season = seasonFactor(trip.depart);
  const lead = leadFactor(trip.depart, today);
  const cabin = CABIN[trip.cabin] || 1;
  const oneWay = !trip.returnDate;
  const legs = oneWay ? 1 : 2;
  const opts = [];
  const seen = new Set();

  const add = (code, via, stops, force) => {
    const carrier = CARRIERS[code];
    if (!carrier) return;
    const key = `${code}|${via || ''}|${stops}`;
    if (seen.has(key)) return;
    seen.add(key);
    let flyKm = km;
    if (via && HUB_AIRPORTS[via]) {
      const [hl, ho] = HUB_AIRPORTS[via];
      flyKm = distanceKm(origin.lat, origin.lon, hl, ho) + distanceKm(hl, ho, dest.lat, dest.lon);
    }
    if (stops === 2) flyKm *= 1.12;
    const detour = Math.max(1, flyKm / Math.max(km, 1));
    if (stops > 0 && detour > 1.7 && !force) return;
    let fare = base * carrier.mult * season * lead * cabin;
    fare *= stops === 0 ? 1.1 : stops === 2 ? 0.95 : 1;
    fare *= 1 + Math.min(0.25, (detour - 1) * 0.3);
    if (oneWay) fare *= 0.6;
    const hours = flyKm / 820 + 0.4 * (stops + 1) + (stops === 0 ? 0 : stops === 1 ? 2.5 : 5.5);
    const viaName = via ? (stops === 2 ? `${via} + 1 more` : via) : '';
    opts.push({
      id: key,
      carrier: code,
      airline: carrier.name,
      lcc: !!carrier.lcc,
      via: via || null,
      viaName,
      stops,
      hours: Math.round(hours * 2) / 2,
      farePP: Math.round(fare),
      bagFeePerBag: carrier.lcc && cabin === 1 ? bagFee(km, domestic) * legs : 0,
      bagKg: carrier.lcc ? null : bagWeight(code, region, domestic),
      km: Math.round(flyKm),
      domestic,
    });
  };

  if (fromPerth && PER_NONSTOP[dest.iata]) {
    PER_NONSTOP[dest.iata].forEach((c) => add(c, null, 0));
  }
  const gateways = GATEWAYS[region];
  const extraStop = (gateways && !gateways.includes(dest.iata)) || (!dest.large && !domestic) ? 1 : 0;
  (ROUTINGS[region] || ROUTINGS.EU).forEach((r) => {
    if (r.only && !r.only.includes(dest.iata)) return;
    if (r.via === dest.iata || r.via === origin.iata) return;
    add(r.c, r.via, 1 + extraStop);
  });
  if (!opts.length) {
    const r0 = (ROUTINGS[region] || ROUTINGS.EU).find((r) => r.via !== dest.iata) || { c: 'QF', via: 'SYD' };
    add(r0.c, r0.via, 1 + extraStop, true);
  }
  return { options: opts, km: Math.round(km), region, domestic };
}

// Price for the whole group, with the bags they asked for.
export function flightGroupCost(opt, trip) {
  const people = trip.people || 1;
  const bags = trip.bags || 0;
  const perPerson = opt.farePP + opt.bagFeePerBag * bags;
  return { perPerson, total: perPerson * people };
}

export function filterFlights(options, f, trip) {
  return options.filter((o) => {
    if (f.excludeAirlines && f.excludeAirlines.includes(o.carrier)) return false;
    if (f.maxStops != null && f.maxStops !== '' && o.stops > Number(f.maxStops)) return false;
    if (f.noBudget && o.lcc) return false;
    if (f.maxHours && o.hours > Number(f.maxHours)) return false;
    if (f.avoidVia && o.via && f.avoidVia.includes(o.via)) return false;
    if (f.maxPrice && flightGroupCost(o, trip).perPerson > Number(f.maxPrice)) return false;
    return true;
  });
}

// Best value: price plus a cost for each hour and stop. Style changes how much time matters.
export function flightScore(o, trip, style) {
  const price = flightGroupCost(o, trip).perPerson;
  const hourCost = style === 'budget' ? 8 : style === 'comfort' ? 60 : 25;
  const stopCost = style === 'budget' ? 20 : style === 'comfort' ? 250 : 80;
  const lccCost = style === 'comfort' && o.lcc ? 300 : 0;
  return price + hourCost * o.hours + stopCost * o.stops + lccCost;
}

export function sortFlights(list, sort, trip, style) {
  const by = {
    recommended: (o) => flightScore(o, trip, style),
    cheapest: (o) => flightGroupCost(o, trip).perPerson,
    fastest: (o) => o.hours,
  }[sort] || ((o) => flightScore(o, trip, style));
  return [...list].sort((a, b) => by(a) - by(b));
}

// ---------- accommodation ----------
// ref: Sydney-level price per night in AUD, e: how strongly it follows the city's price level.
export const STAY_TYPES = {
  hostelDorm: { name: 'Hostel dorm bed', ref: 50, e: 0.85, per: 'bed', group: 'hostel' },
  hostelPrivate: { name: 'Hostel private room', ref: 130, e: 0.85, per: 'room', group: 'hostel' },
  privateRoom: { name: 'Private room in a home (Airbnb-style)', ref: 95, e: 0.9, per: 'room', group: 'airbnb' },
  budgetHotel: { name: 'Budget hotel (2 to 3 star)', ref: 150, e: 0.9, per: 'room', group: 'hotel' },
  midHotel: { name: 'Mid-range hotel (3 to 4 star)', ref: 240, e: 0.9, per: 'room', group: 'hotel' },
  upscaleHotel: { name: 'Upscale hotel (4 to 5 star)', ref: 450, e: 0.95, per: 'room', group: 'hotel' },
  entirePlace: { name: 'Entire place (Airbnb-style apartment or house)', ref: 200, e: 0.9, per: 'place', group: 'airbnb' },
};

export function unitsNeeded(type, people) {
  const t = STAY_TYPES[type];
  if (t.per === 'bed') return people;
  if (t.per === 'room') return Math.ceil(people / 2);
  return 1;
}

export function bedroomsFor(people) {
  return Math.max(1, Math.ceil(people / 2));
}

export function stayCost(type, idx, areaMult, people, nights) {
  const t = STAY_TYPES[type];
  const level = Math.pow(idx.acc, t.e);
  let perNight = t.ref * level * areaMult;
  let units = unitsNeeded(type, people);
  let fees = 0;
  if (type === 'entirePlace') {
    const br = bedroomsFor(people);
    perNight *= 1 + 0.45 * (br - 1);
    units = 1;
    fees = Math.round(70 * level * (1 + 0.3 * (br - 1)));
  }
  if (t.group === 'airbnb') perNight *= 1.12; // service fees
  const night = Math.round(perNight * units);
  const total = night * nights + fees;
  return { type, name: t.name, group: t.group, perUnit: Math.round(perNight), units, perNight: night, fees, total };
}

export function stayOptions(idx, areas, people, nights) {
  const out = [];
  for (const area of areas) {
    for (const type of Object.keys(STAY_TYPES)) {
      const c = stayCost(type, idx, area[1], people, nights);
      out.push({ ...c, id: `${type}|${area[0]}`, area: area[0], areaNote: area[2], areaMult: area[1] });
    }
  }
  return out;
}

export function filterStays(list, f) {
  return list.filter((s) => {
    if (f.types && f.types.length && !f.types.includes(s.type)) return false;
    if (f.areas && f.areas.length && !f.areas.includes(s.area)) return false;
    if (f.maxNight && s.perNight > Number(f.maxNight)) return false;
    return true;
  });
}

export function recommendedStayType(style, people) {
  if (style === 'budget') return people === 1 ? 'hostelDorm' : people === 2 ? 'hostelPrivate' : 'entirePlace';
  if (style === 'comfort') return people <= 2 ? 'upscaleHotel' : 'entirePlace';
  return people === 1 ? 'budgetHotel' : people === 2 ? 'midHotel' : 'entirePlace';
}

// Pick the stay for the style: preferred type first, in the most typical area allowed.
const STAY_PREFS = {
  budget: ['hostelDorm', 'hostelPrivate', 'privateRoom', 'budgetHotel', 'entirePlace', 'midHotel', 'upscaleHotel'],
  mid: ['entirePlace', 'midHotel', 'budgetHotel', 'privateRoom', 'hostelPrivate', 'upscaleHotel', 'hostelDorm'],
  comfort: ['upscaleHotel', 'entirePlace', 'midHotel', 'budgetHotel', 'privateRoom', 'hostelPrivate', 'hostelDorm'],
};

export function pickStay(list, style, people) {
  if (!list.length) return null;
  const order = [recommendedStayType(style, people), ...(STAY_PREFS[style] || STAY_PREFS.mid)];
  const typical = (s) => Math.abs(s.areaMult - 1);
  for (const type of order) {
    const same = list.filter((s) => s.type === type).sort((x, y) => typical(x) - typical(y));
    if (same.length) return same[0];
  }
  return list[0];
}

// ---------- food and daily ----------
export const FOOD = { budget: 45, mid: 85, comfort: 170 };
export const ACTIVITIES = { budget: 15, mid: 35, comfort: 75 };

export function dailyCost(idx, d, people, days) {
  const level = Math.pow(idx.daily, 0.9);
  const food = (d.food === 'custom' ? Number(d.foodCustom) || 0 : FOOD[d.food || 'mid'] * level);
  const transport = d.transport === false ? 0 : 15 * level;
  const activities = d.activities === false ? 0 : ACTIVITIES[d.activityLevel || d.food || 'mid'] * level;
  const misc = 8 * level;
  const perPersonDay = food + transport + activities + misc;
  return {
    food: Math.round(food), transport: Math.round(transport), activities: Math.round(activities), misc: Math.round(misc),
    perPersonDay: Math.round(perPersonDay),
    total: Math.round(perPersonDay * people * days),
  };
}

// ---------- extras ----------
export function extrasCost(idx, x, people, days, domestic) {
  const level = Math.pow(idx.daily, 0.9);
  const items = [];
  if (x.insurance) items.push({ key: 'insurance', name: 'Travel insurance', total: Math.round(people * Math.max(domestic ? 30 : 60, days * (domestic ? 3 : 6))) });
  if (x.transfers) {
    const cars = Math.ceil(people / 4);
    items.push({ key: 'transfers', name: 'Airport transfers (both ways)', total: Math.round(2 * cars * 55 * level) });
  }
  if (x.esim && !domestic) items.push({ key: 'esim', name: 'eSIM or travel SIM', total: 25 * people });
  if (x.perthParking) items.push({ key: 'perthParking', name: 'Getting to Perth Airport and back', total: Math.round(Math.ceil(people / 4) * 70) });
  const total = items.reduce((s, i) => s + i.total, 0);
  return { items, total };
}

// ---------- totals ----------
export function rangeOf(value, kind) {
  const [lo, hi] = RANGE[kind];
  return [value * lo, value * hi];
}

export function roundTo(n, step = 10) {
  return Math.round(n / step) * step;
}

// parts: {flights, stay, daily, extras} for the whole group. live: parts that use a live price (no range).
export function totals(parts, live = {}) {
  let low = 0;
  let high = 0;
  let mid = 0;
  for (const k of ['flights', 'stay', 'daily', 'extras']) {
    const v = parts[k] || 0;
    const [l, h] = live[k] ? [v, v * 1.05] : rangeOf(v, k);
    low += l;
    high += h;
    mid += v;
  }
  return { low: roundTo(low, 10), high: roundTo(high, 10), mid: roundTo(mid, 10), suggested: roundTo(mid * 1.1, 50) };
}

export function findCity(name) {
  if (!name) return null;
  const n = name.toLowerCase();
  return CITIES.find((c) => c.city.toLowerCase() === n) || null;
}

export { CITIES };
