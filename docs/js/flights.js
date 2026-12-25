// Airline and route knowledge used for flight estimates.
// Typical carriers only: schedules change, so the app always says to check the live links.

// lcc: low-cost carrier (checked bags cost extra). mult: price level vs an average full-service fare.
export const CARRIERS = {
  QF: { name: 'Qantas', mult: 1.06 },
  VA: { name: 'Virgin Australia', mult: 1.0 },
  JQ: { name: 'Jetstar', mult: 0.74, lcc: true },
  SQ: { name: 'Singapore Airlines', mult: 1.06 },
  TR: { name: 'Scoot', mult: 0.72, lcc: true },
  MH: { name: 'Malaysia Airlines', mult: 0.92 },
  D7: { name: 'AirAsia', mult: 0.7, lcc: true },
  OD: { name: 'Batik Air', mult: 0.82 },
  GA: { name: 'Garuda Indonesia', mult: 0.93 },
  TG: { name: 'Thai Airways', mult: 0.94 },
  CX: { name: 'Cathay Pacific', mult: 1.05 },
  VN: { name: 'Vietnam Airlines', mult: 0.9 },
  VJ: { name: 'VietJet', mult: 0.7, lcc: true },
  EK: { name: 'Emirates', mult: 1.05 },
  QR: { name: 'Qatar Airways', mult: 1.03 },
  EY: { name: 'Etihad', mult: 0.98 },
  TK: { name: 'Turkish Airlines', mult: 0.95 },
  BA: { name: 'British Airways', mult: 1.05 },
  NZ: { name: 'Air New Zealand', mult: 1.03 },
  FJ: { name: 'Fiji Airways', mult: 0.98 },
  SB: { name: 'Aircalin', mult: 1.0 },
  UA: { name: 'United', mult: 1.0 },
  AA: { name: 'American Airlines', mult: 1.0 },
  DL: { name: 'Delta', mult: 1.02 },
  AC: { name: 'Air Canada', mult: 1.0 },
  HA: { name: 'Hawaiian Airlines', mult: 0.95 },
  JL: { name: 'Japan Airlines', mult: 1.05 },
  NH: { name: 'ANA', mult: 1.05 },
  KE: { name: 'Korean Air', mult: 1.0 },
  CZ: { name: 'China Southern', mult: 0.85 },
  UL: { name: 'SriLankan Airlines', mult: 0.88 },
  AI: { name: 'Air India', mult: 0.88 },
  '6E': { name: 'IndiGo', mult: 0.72, lcc: true },
  MK: { name: 'Air Mauritius', mult: 0.95 },
  SA: { name: 'South African Airways', mult: 0.95 },
  LA: { name: 'LATAM', mult: 1.0 },
};

// Standard economy checked bag allowance, from each airline's own baggage page (checked 25 Dec 2026).
// Keys: default, domestic, or a region (NAM, SAM, AF). null means the airline gives no single figure there.
export const BAGS = {
  QF: { default: '30kg', domestic: '23kg', NAM: '1 × 32kg', SAM: '1 × 32kg' },
  VA: { default: '23kg' },
  SQ: { default: '30kg', NAM: '2 × 23kg' },
  QR: { default: '25kg', NAM: null, SAM: null, AF: null },
  EK: { default: '30kg', NAM: '2 × 23kg', SAM: '2 × 23kg' },
  MH: { default: '20kg' },
  CX: { default: '23kg' },
  TG: { default: '23kg' },
};

export function bagWeight(code, region, domestic) {
  const b = BAGS[code];
  if (!b) return null;
  if (domestic && 'domestic' in b) return b.domestic;
  if (region in b) return b[region];
  return b.default;
}

// Nonstop routes from Perth that usually run (some are seasonal). Domestic and international.
export const PER_NONSTOP = {
  SYD: ['QF', 'VA', 'JQ'], MEL: ['QF', 'VA', 'JQ'], BNE: ['QF', 'VA', 'JQ'], ADL: ['QF', 'VA', 'JQ'],
  CBR: ['QF', 'VA'], DRW: ['QF', 'VA'], OOL: ['JQ', 'VA'], CNS: ['VA', 'JQ'], BME: ['QF', 'VA'],
  KTA: ['QF', 'VA'], LEA: ['QF'],
  SIN: ['SQ', 'QF', 'TR'], KUL: ['MH', 'D7', 'OD'], DPS: ['JQ', 'VA', 'QF', 'D7', 'GA'], CGK: ['GA'],
  BKK: ['TG'], HKT: ['JQ', 'TG', 'D7'], SGN: ['VJ'], HKG: ['CX'],
  DXB: ['EK'], DOH: ['QR'], AUH: ['EY'],
  LHR: ['QF'], CDG: ['QF'], FCO: ['QF'],
  AKL: ['NZ'], JNB: ['QF', 'SA'], MRU: ['MK'],
};

// One-stop routings by destination region: [carrier, hub]. `only` limits a routing to some airports.
const R = (c, via, only) => ({ c, via, only: only || null });
export const ROUTINGS = {
  AU: [R('QF', 'SYD'), R('QF', 'MEL'), R('VA', 'MEL'), R('VA', 'BNE'), R('JQ', 'MEL'), R('JQ', 'SYD')],
  NZ: [R('QF', 'SYD'), R('VA', 'MEL'), R('JQ', 'MEL'), R('NZ', 'AKL'), R('QF', 'MEL')],
  PAC: [R('FJ', 'SYD'), R('QF', 'SYD'), R('VA', 'BNE'), R('JQ', 'SYD'), R('NZ', 'AKL'), R('SB', 'SYD', ['NOU'])],
  SEA: [R('SQ', 'SIN'), R('TR', 'SIN'), R('MH', 'KUL'), R('D7', 'KUL'), R('OD', 'KUL'), R('TG', 'BKK'),
    R('VN', 'SGN'), R('VJ', 'SGN'), R('GA', 'CGK'), R('CX', 'HKG'), R('QF', 'SIN')],
  NEA: [R('SQ', 'SIN'), R('TR', 'SIN'), R('MH', 'KUL'), R('D7', 'KUL'), R('CX', 'HKG'), R('TG', 'BKK'),
    R('VN', 'SGN'), R('VJ', 'SGN'), R('QF', 'SYD'), R('JL', 'MEL', ['NRT', 'HND', 'KIX', 'ITM']),
    R('NH', 'SYD', ['NRT', 'HND']), R('KE', 'SYD', ['ICN', 'PUS', 'CJU']), R('CZ', 'CAN'), R('OD', 'KUL')],
  SAS: [R('SQ', 'SIN'), R('TR', 'SIN'), R('MH', 'KUL'), R('OD', 'KUL'), R('TG', 'BKK'), R('UL', 'SIN', ['CMB']),
    R('AI', 'MEL', ['DEL', 'BOM', 'BLR', 'MAA', 'COK', 'GOI', 'JAI']), R('6E', 'SIN'), R('EK', 'DXB'), R('QR', 'DOH')],
  ME: [R('EK', 'DXB'), R('QR', 'DOH'), R('EY', 'AUH'), R('SQ', 'SIN'), R('TK', 'SIN'), R('MH', 'KUL')],
  EU: [R('QF', 'SIN'), R('EK', 'DXB'), R('QR', 'DOH'), R('EY', 'AUH'), R('SQ', 'SIN'), R('CX', 'HKG'),
    R('MH', 'KUL'), R('TG', 'BKK'), R('TK', 'SIN'), R('TR', 'SIN', ['ATH', 'BER']), R('BA', 'SIN'), R('VN', 'SGN')],
  AF: [R('EK', 'DXB'), R('QR', 'DOH'), R('EY', 'AUH'), R('QF', 'JNB'), R('SA', 'JNB'), R('MK', 'MRU'), R('SQ', 'SIN')],
  NAM: [R('QF', 'SYD'), R('UA', 'SYD'), R('AA', 'BNE'), R('DL', 'SYD'), R('NZ', 'AKL'), R('FJ', 'SYD'),
    R('AC', 'BNE'), R('HA', 'SYD', ['HNL']), R('JQ', 'SYD', ['HNL']), R('SQ', 'SIN'), R('CX', 'HKG')],
  SAM: [R('LA', 'MEL'), R('QF', 'SYD'), R('NZ', 'AKL'), R('EK', 'DXB')],
};

// Airports the long-haul routings above reach without an extra connection.
export const GATEWAYS = {
  NAM: ['LAX', 'SFO', 'HNL', 'DFW', 'IAH', 'YVR', 'JFK', 'SEA'],
  SAM: ['SCL', 'EZE', 'GRU'],
  PAC: ['NAN', 'NOU', 'VLI', 'RAR', 'APW', 'TBU', 'POM', 'PPT'],
};

export const HUB_AIRPORTS = {
  SYD: [-33.946, 151.177], MEL: [-37.673, 144.843], BNE: [-27.384, 153.117], AKL: [-37.008, 174.792],
  SIN: [1.35, 103.994], KUL: [2.746, 101.71], BKK: [13.681, 100.747], SGN: [10.819, 106.652],
  CGK: [-6.126, 106.656], HKG: [22.309, 113.915], CAN: [23.392, 113.299], DXB: [25.253, 55.364],
  DOH: [25.273, 51.608], AUH: [24.433, 54.651], JNB: [-26.134, 28.242], MRU: [-20.43, 57.684],
};

const SEA = ['SG', 'MY', 'ID', 'TH', 'VN', 'PH', 'KH', 'LA', 'MM', 'BN', 'TL'];
const NEA = ['JP', 'KR', 'CN', 'HK', 'MO', 'TW', 'MN', 'KP'];
const SAS = ['IN', 'LK', 'NP', 'BD', 'PK', 'MV', 'BT', 'AF'];
const ME = ['AE', 'QA', 'SA', 'OM', 'KW', 'BH', 'JO', 'IL', 'LB', 'TR', 'IR', 'IQ', 'SY', 'YE', 'PS', 'GE', 'AM', 'AZ'];

export function regionOf(country, continent) {
  if (country === 'AU') return 'AU';
  if (country === 'NZ') return 'NZ';
  if (SEA.includes(country)) return 'SEA';
  if (NEA.includes(country)) return 'NEA';
  if (SAS.includes(country)) return 'SAS';
  if (ME.includes(country)) return 'ME';
  switch (continent) {
    case 'OC': return 'PAC';
    case 'EU': return 'EU';
    case 'AF': return 'AF';
    case 'NA': return 'NAM';
    case 'SA': return 'SAM';
    case 'AS': return 'NEA';
    default: return 'EU';
  }
}
