import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanState } from '../docs/js/clean.js';

const D = {
  from: 'PER', to: null, people: 1, depart: '2027-02-05', returnDate: '2027-02-12', oneWay: false, nights: 7,
  cabin: 'economy', style: 'mid', time: 'any', passport: 'AU',
  f: { excludeAirlines: [], maxStops: '', noBudget: false, maxHours: '', bags: 1, sort: 'recommended' },
  s: { types: [], areas: [], maxNight: '', sort: 'cheapest' },
  d: { food: 'auto', activities: true, transport: true },
  x: { insurance: true, transfers: true, esim: true, perthParking: false },
  pick: { flight: null, stay: null }, touched: {},
};

test('a normal trip comes through unchanged', () => {
  const s = { ...D, to: { kind: 'city', name: 'Bali' }, people: 3, cabin: 'business', style: 'comfort', passport: 'NZ',
    f: { ...D.f, excludeAirlines: ['JQ', 'D7'], maxStops: '0', maxHours: '15', bags: 2, sort: 'fastest' },
    s: { ...D.s, types: ['hostelDorm'], areas: ['Seminyak', 'Kuta and Legian'], sort: 'priciest' },
    d: { food: 'budget', activities: false, transport: true },
    pick: { flight: 'QF||0', stay: 'budgetHotel|Sanur' }, touched: { style: 1, dates: 1 } };
  assert.deepEqual(cleanState(JSON.parse(JSON.stringify(s)), D), s);
});

test('script payloads and junk are dropped, not passed on', () => {
  const P = '"><img src=x onerror=alert(1)>';
  const out = cleanState({ from: P, to: { kind: 'city', name: P }, people: P, cabin: P, style: P, passport: P,
    f: { excludeAirlines: [P, 'QF'], sort: P }, s: { areas: [P] }, pick: { flight: P }, extra: P, __proto__: { polluted: 1 } }, D);
  assert.equal(JSON.stringify(out).includes('<'), false);
  assert.equal(out.to, null);
  assert.equal(out.from, 'PER');
  assert.deepEqual(out.f.excludeAirlines, ['QF']);
  assert.equal(out.extra, undefined);
  assert.equal({}.polluted, undefined);
});

test('other languages still work for place names', () => {
  assert.equal(cleanState({ to: { kind: 'city', name: 'São Paulo' } }, D).to.name, 'São Paulo');
  assert.equal(cleanState({ to: { kind: 'city', name: '東京' } }, D).to.name, '東京');
});
