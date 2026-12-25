import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../docs/js/estimate.js';
import { flightLinks, stayLinks } from '../docs/js/links.js';

const data = JSON.parse(fs.readFileSync(new URL('../docs/data/airports.json', import.meta.url)));
const A = Object.fromEntries(data.airports.map((a) => [a[0], { iata: a[0], name: a[1], city: a[2], country: a[3], lat: a[4], lon: a[5], large: !!a[6] }]));
const today = new Date('2026-12-25T00:00:00Z');
const trip = { depart: '2027-03-10', returnDate: '2027-03-17', people: 2, cabin: 'economy', bags: 1 };

test('distance Perth to Sydney is about 3,280 km', () => {
  const d = E.distanceKm(A.PER.lat, A.PER.lon, A.SYD.lat, A.SYD.lon);
  assert.ok(d > 3200 && d < 3350, String(d));
});

test('every curated city flies into a known airport', () => {
  for (const c of E.CITIES) assert.ok(A[c.iata], `${c.city} -> ${c.iata}`);
});

test('nonstop Perth routes appear, long detours are dropped', () => {
  const bali = E.flightOptions(trip, A.PER, A.DPS, data.countries, today);
  assert.ok(bali.options.some((o) => o.stops === 0));
  const broome = E.flightOptions(trip, A.PER, A.BME, data.countries, today);
  assert.ok(broome.options.every((o) => o.stops === 0), 'no flying east to come back west');
});

test('fares grow with distance and peak season', () => {
  const cheap = (dest, t = trip) => Math.min(...E.flightOptions(t, A.PER, A[dest], data.countries, today).options.map((o) => o.farePP));
  assert.ok(cheap('DPS') < cheap('HND'));
  assert.ok(cheap('HND') < cheap('LHR'));
  const xmas = { ...trip, depart: '2027-12-20', returnDate: '2027-12-30' };
  assert.ok(cheap('LHR', xmas) > cheap('LHR'));
});

test('budget airline bag fees are added per bag', () => {
  const opts = E.flightOptions(trip, A.PER, A.DPS, data.countries, today).options;
  const jq = opts.find((o) => o.carrier === 'JQ');
  assert.ok(jq.bagFeePerBag > 0);
  const none = E.flightGroupCost(jq, { ...trip, bags: 0 }).perPerson;
  const two = E.flightGroupCost(jq, { ...trip, bags: 2 }).perPerson;
  assert.equal(two - none, jq.bagFeePerBag * 2);
});

test('flight filters: airline, stops, budget airlines', () => {
  const opts = E.flightOptions(trip, A.PER, A.DPS, data.countries, today).options;
  const f = E.filterFlights(opts, { excludeAirlines: ['JQ'], maxStops: '0', noBudget: true }, trip);
  assert.ok(f.length > 0);
  assert.ok(f.every((o) => o.carrier !== 'JQ' && o.stops === 0 && !o.lcc));
});

test('stays: group size changes rooms and the pick', () => {
  const idx = { acc: 1, daily: 1 };
  assert.equal(E.stayCost('midHotel', idx, 1, 3, 1).units, 2);
  assert.equal(E.stayCost('hostelDorm', idx, 1, 3, 1).units, 3);
  const list = E.stayOptions(idx, E.genericAreas(), 4, 5);
  assert.equal(E.pickStay(list, 'mid', 4).type, 'entirePlace');
  const noAirbnb = E.filterStays(list, { types: ['midHotel', 'budgetHotel'] });
  assert.ok(['midHotel', 'budgetHotel'].includes(E.pickStay(noAirbnb, 'mid', 4).type));
});

test('totals give a range around the likely total and a buffer', () => {
  const t = E.totals({ flights: 1000, stay: 1000, daily: 500, extras: 100 });
  assert.ok(t.low < t.mid && t.mid < t.high);
  assert.ok(t.suggested >= t.mid * 1.09);
  const live = E.totals({ flights: 1000, stay: 0, daily: 0, extras: 0 }, { flights: true });
  assert.equal(live.low, 1000);
});

test('unknown places fall back to country prices', () => {
  const i = E.costIndex({ country: 'JP' }, data.countries);
  assert.equal(i.source, 'country');
  const j = E.costIndex({ country: 'ZZ' }, { ZZ: ['Nowhere', 'AF'] });
  assert.equal(j.source, 'continent');
});

test('links carry the search', () => {
  const f = flightLinks({ from: 'PER', to: 'DPS', depart: '2027-03-10', returnDate: '2027-03-17', people: 3, cabin: 'economy', nonstop: true });
  assert.match(f[0].url, /PER/);
  assert.match(f[1].url, /\/per\/dps\/270310\/270317\//);
  assert.match(f[1].url, /adultsv2=3/);
  const s = stayLinks({ city: 'Bali', countryName: 'Indonesia', area: 'Canggu', checkin: '2027-03-10', checkout: '2027-03-17', people: 3, rooms: 2, type: 'entirePlace', group: 'airbnb', bedrooms: 2 });
  assert.match(s[0].url, /group_adults=3/);
  assert.match(s[1].url, /min_bedrooms=2/);
});

test('changing nights moves the return date, and the other way round', () => {
  const d = { depart: '2027-02-05', returnDate: '2027-02-12', nights: 7, oneWay: false };
  const six = E.syncDates(d, 'nights', '6');
  assert.equal(six.nights, 6);
  assert.equal(six.returnDate, '2027-02-11');
  const back = E.syncDates(six, 'ret', '2027-02-15');
  assert.equal(back.nights, 10);
  const moved = E.syncDates(back, 'depart', '2027-03-01');
  assert.equal(moved.returnDate, '2027-03-11');
  const oneWay = E.syncDates({ ...d, oneWay: true }, 'nights', '4');
  assert.equal(oneWay.nights, 4);
  assert.equal(oneWay.returnDate, d.returnDate);
});

test('fewer nights means a smaller stay and daily total', () => {
  const idx = { acc: 0.45, daily: 0.35 };
  const stay = (n) => E.stayCost('midHotel', idx, 1, 2, n).total;
  const daily = (n) => E.dailyCost(idx, { food: 'mid' }, 2, n + 1).total;
  assert.ok(stay(6) < stay(7));
  assert.ok(daily(6) < daily(7));
});

test('full-service flights carry their standard bag weight', () => {
  const lhr = E.flightOptions(trip, A.PER, A.LHR, data.countries, today).options;
  assert.equal(lhr.find((o) => o.carrier === 'QF').bagKg, '30kg');
  const syd = E.flightOptions(trip, A.PER, A.SYD, data.countries, today).options;
  assert.equal(syd.find((o) => o.carrier === 'QF').bagKg, '23kg');
  assert.equal(syd.find((o) => o.carrier === 'JQ').bagKg, null);
  const lax = E.flightOptions(trip, A.PER, A.LAX, data.countries, today).options;
  assert.equal(lax.find((o) => o.carrier === 'QF').bagKg, '1 × 32kg');
});

test('entry info: visa wording and official links', async () => {
  const X = await import('../docs/js/entry.js');
  assert.equal(X.statusText(['F', 90]).label, 'No visa needed for up to 90 days');
  assert.equal(X.statusText(['T']).tone, 'warn');
  assert.equal(X.statusText(undefined), null);
  assert.ok(X.officialLinks('FR', 'CDG').some((l) => /europa\.eu/.test(l.url)));
  assert.ok(X.officialLinks('ID', 'DPS').some((l) => l.kind === 'fee'));
  assert.ok(!X.officialLinks('ID', 'CGK').some((l) => l.kind === 'fee'));
  for (const cc of ['AU', 'NZ', 'GB', 'US', 'JP', 'TH', 'SG']) {
    for (const l of X.officialLinks(cc, '')) assert.match(l.url, /^https:\/\/[^/]*(\.gov|gov\.|\.go\.|govt\.nz|europa\.eu|u\.ae|canada\.ca|etakenya)/, l.url);
  }
  const au = JSON.parse(fs.readFileSync(new URL('../docs/data/visa/AU.json', import.meta.url)));
  assert.ok(au.dest.JP && au.dest.GB, 'visa data for Australian passports');
});

test('board pin ids are stable', async () => {
  global.localStorage = { getItem: () => null, setItem: () => {} };
  global.location = { hostname: 'localhost' };
  const Bd = await import('../docs/js/board.js');
  const a = Bd.pinId({ to: 'Tokyo', people: 2 });
  assert.equal(a, Bd.pinId({ to: 'Tokyo', people: 2 }));
  assert.notEqual(a, Bd.pinId({ to: 'Tokyo', people: 3 }));
  assert.match(a, /^t[a-z0-9]{4,23}$/);
});
