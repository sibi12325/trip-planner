// Trip data arrives from places anyone can write to: a shared link's #hash, a shared board,
// a pinned trip. Before the app uses any of it, keep only the fields it knows, of the right
// type and length, and drop everything else. Used by the page and by the board API.

const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const int = (v, lo, hi, d) => {
  const n = typeof v === 'string' && /^\d{1,4}$/.test(v) ? Number(v) : v;
  return Number.isInteger(n) && n >= lo && n <= hi ? n : d;
};
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
// Place and airline names: letters (any language), spaces and a little punctuation, nothing that can open a tag.
const NAME = /^[\p{L}\p{M}\p{N} .,'’&()\/-]{1,60}$/u;
const name = (v) => (typeof v === 'string' && NAME.test(v.trim()) ? v.trim() : null);
const names = (v, max) => (Array.isArray(v) ? [...new Set(v.map(name).filter(Boolean))].slice(0, max) : []);
const ID = /^[A-Za-z0-9 _.:|()\/'’&,+-]{1,120}$/;
const id = (v) => (typeof v === 'string' && ID.test(v) ? v : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function cleanState(raw, defaults) {
  const s = obj(raw);
  const d = defaults;
  const f = obj(s.f), st = obj(s.s), dd = obj(s.d), x = obj(s.x), pk = obj(s.pick), tc = obj(s.touched);
  let to = null;
  const t = obj(s.to);
  if (t.kind === 'city' && name(t.name)) to = { kind: 'city', name: name(t.name) };
  else if (t.kind === 'airport' && /^[A-Z]{3}$/.test(t.iata || '')) to = { kind: 'airport', iata: t.iata };
  const depart = day(s.depart) || d.depart;
  const ret = day(s.returnDate);
  return {
    from: typeof s.from === 'string' && /^[A-Z]{3}$/.test(s.from) ? s.from : d.from,
    to,
    people: int(s.people, 1, 20, d.people),
    depart,
    returnDate: ret && ret >= depart ? ret : d.returnDate,
    oneWay: bool(s.oneWay, d.oneWay),
    nights: int(s.nights, 0, 365, d.nights),
    cabin: oneOf(s.cabin, ['economy', 'premium', 'business', 'first'], d.cabin),
    style: oneOf(s.style, ['budget', 'mid', 'comfort'], d.style),
    time: oneOf(s.time, ['any', 'morning', 'afternoon', 'evening', 'overnight'], d.time),
    passport: typeof s.passport === 'string' && /^[A-Z]{2}$/.test(s.passport) ? s.passport : d.passport,
    f: {
      excludeAirlines: names(f.excludeAirlines, 40),
      maxStops: oneOf(f.maxStops, ['', '0', '1'], d.f.maxStops),
      noBudget: bool(f.noBudget, d.f.noBudget),
      maxHours: oneOf(String(f.maxHours ?? ''), ['', '6', '10', '15', '20', '25', '30'], d.f.maxHours),
      bags: int(f.bags, 0, 2, d.f.bags),
      sort: oneOf(f.sort, ['recommended', 'cheapest', 'fastest'], d.f.sort),
    },
    s: {
      types: names(st.types, 20),
      areas: names(st.areas, 30),
      maxNight: st.maxNight === '' || st.maxNight === undefined ? d.s.maxNight : int(st.maxNight, 1, 100000, d.s.maxNight),
      sort: oneOf(st.sort, ['cheapest', 'priciest'], d.s.sort),
    },
    d: {
      food: oneOf(dd.food, ['auto', 'budget', 'mid', 'comfort'], d.d.food),
      activities: bool(dd.activities, d.d.activities),
      transport: bool(dd.transport, d.d.transport),
    },
    x: {
      insurance: bool(x.insurance, d.x.insurance),
      transfers: bool(x.transfers, d.x.transfers),
      esim: bool(x.esim, d.x.esim),
      perthParking: bool(x.perthParking, d.x.perthParking),
    },
    pick: { flight: id(pk.flight), stay: id(pk.stay) },
    touched: Object.fromEntries(['people', 'dates', 'style', 'nights'].filter((k) => tc[k]).map((k) => [k, 1])),
  };
}
