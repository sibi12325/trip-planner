// Optional live prices through the "Booking COM" API on RapidAPI (free tier, your own key).
// The key is kept in this browser's localStorage and is only sent to RapidAPI.
const HOST = 'booking-com15.p.rapidapi.com';
const KEY_NAME = 'tripPlanner.rapidKey';

export const getKey = () => localStorage.getItem(KEY_NAME) || '';
export const setKey = (k) => (k ? localStorage.setItem(KEY_NAME, k.trim()) : localStorage.removeItem(KEY_NAME));

async function call(path, params) {
  const key = getKey();
  if (!key) throw new Error('No API key saved.');
  const url = new URL(`https://${HOST}${path}`);
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && url.searchParams.set(k, v));
  let res;
  try {
    res = await fetch(url, { headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': HOST } });
  } catch (e) {
    throw new Error('Could not reach RapidAPI (network or browser blocked the request).');
  }
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  if (!res.ok) {
    const msg = (body && (body.message || body.error)) || text.slice(0, 200);
    if (res.status === 403) throw new Error(`RapidAPI refused the key. Check that you subscribed to the free plan of "Booking COM" (booking-com15). ${msg}`);
    if (res.status === 429) throw new Error('This key has used its free requests for now. Try again later.');
    throw new Error(`RapidAPI error ${res.status}: ${msg}`);
  }
  if (body && body.status === false) throw new Error(body.message ? String(body.message).slice(0, 200) : 'The API returned no results.');
  return body;
}

const money = (p) => {
  if (!p) return null;
  if (typeof p === 'number') return p;
  if (p.units !== undefined) return Number(p.units) + Number(p.nanos || 0) / 1e9;
  if (p.value !== undefined) return Number(p.value);
  return null;
};

export async function liveFlights(t) {
  // Find airport ids, then search. t: {from, to, depart, returnDate, people, cabin, nonstop}
  const id = async (code) => {
    const r = await call('/api/v1/flights/searchDestination', { query: code });
    const list = (r && r.data) || [];
    const hit = list.find((x) => (x.code || '').toUpperCase() === code.toUpperCase()) || list[0];
    if (!hit) throw new Error(`The API doesn't know the airport ${code}.`);
    return hit.id;
  };
  const [fromId, toId] = await Promise.all([id(t.from), id(t.to)]);
  const cabin = { economy: 'ECONOMY', premium: 'PREMIUM_ECONOMY', business: 'BUSINESS', first: 'FIRST' }[t.cabin] || 'ECONOMY';
  const r = await call('/api/v1/flights/searchFlights', {
    fromId, toId, departDate: t.depart, returnDate: t.returnDate || undefined,
    adults: t.people || 1, stops: t.nonstop ? '0' : 'none', sort: 'CHEAPEST', cabinClass: cabin, currency_code: 'AUD', pageNo: 1,
  });
  const offers = (r && r.data && (r.data.flightOffers || r.data.flightDeals)) || [];
  return offers.slice(0, 25).map((o) => {
    const segs = o.segments || [];
    const carriers = new Set();
    let stops = 0;
    segs.forEach((s) => {
      const legs = s.legs || [];
      stops = Math.max(stops, legs.length - 1);
      legs.forEach((l) => (l.carriersData || []).forEach((c) => carriers.add(c.name || c.code)));
    });
    const total = money(o.priceBreakdown && o.priceBreakdown.total);
    const first = segs[0] || {};
    return {
      airlines: [...carriers].join(', ') || 'Airline not given',
      stops,
      depart: first.departureTime || '',
      arrive: first.arrivalTime || '',
      total,
      perPerson: total ? total / (t.people || 1) : null,
      currency: (o.priceBreakdown && o.priceBreakdown.total && o.priceBreakdown.total.currencyCode) || 'AUD',
    };
  }).filter((x) => x.total);
}

export async function liveStays(t) {
  // t: {city, checkin, checkout, people, rooms}
  const d = await call('/api/v1/hotels/searchDestination', { query: t.city });
  const list = (d && d.data) || [];
  const dest = list.find((x) => x.search_type === 'city' || x.dest_type === 'city') || list[0];
  if (!dest) throw new Error(`The API found no place called ${t.city}.`);
  const r = await call('/api/v1/hotels/searchHotels', {
    dest_id: dest.dest_id, search_type: (dest.search_type || dest.dest_type || 'CITY').toUpperCase(),
    arrival_date: t.checkin, departure_date: t.checkout, adults: t.people || 1, room_qty: t.rooms || 1,
    page_number: 1, units: 'metric', currency_code: 'AUD', languagecode: 'en-us',
  });
  const hotels = (r && r.data && r.data.hotels) || [];
  return hotels.slice(0, 25).map((h) => {
    const p = h.property || h;
    const gross = money(p.priceBreakdown && p.priceBreakdown.grossPrice);
    return {
      name: p.name || 'Unnamed property',
      score: p.reviewScore || null,
      reviews: p.reviewCount || 0,
      stars: p.propertyClass || p.accuratePropertyClass || null,
      total: gross,
      currency: (p.priceBreakdown && p.priceBreakdown.grossPrice && p.priceBreakdown.grossPrice.currency) || p.currency || 'AUD',
    };
  }).filter((x) => x.total);
}
