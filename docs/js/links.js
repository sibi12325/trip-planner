// Pre-filled search links. These sites show the live prices.

const enc = encodeURIComponent;
const yymmdd = (d) => (d ? d.slice(2).replace(/-/g, '') : '');

const CABIN_SKY = { economy: 'economy', premium: 'premiumeconomy', business: 'business', first: 'first' };
const CABIN_WORD = { economy: '', premium: 'premium economy', business: 'business class', first: 'first class' };
const CABIN_KAYAK = { economy: '', premium: '/premium', business: '/business', first: '/first' };

export function flightLinks(t) {
  // t: {from, to, depart, returnDate, people, cabin, nonstop}
  const n = t.people || 1;
  const words = [
    t.nonstop ? 'Nonstop flights' : 'Flights',
    `to ${t.to} from ${t.from}`,
    t.depart ? `on ${t.depart}` : '',
    t.returnDate ? `through ${t.returnDate}` : 'one way',
    `for ${n} adult${n > 1 ? 's' : ''}`,
    CABIN_WORD[t.cabin] || '',
  ].filter(Boolean).join(' ');
  const google = `https://www.google.com/travel/flights?q=${enc(words)}&hl=en-AU&gl=AU&curr=AUD`;

  const sky = new URL(`https://www.skyscanner.com.au/transport/flights/${t.from.toLowerCase()}/${t.to.toLowerCase()}/${yymmdd(t.depart)}/${t.returnDate ? yymmdd(t.returnDate) + '/' : ''}`);
  sky.searchParams.set('adultsv2', n);
  sky.searchParams.set('cabinclass', CABIN_SKY[t.cabin] || 'economy');
  sky.searchParams.set('rtn', t.returnDate ? '1' : '0');
  sky.searchParams.set('preferdirects', t.nonstop ? 'true' : 'false');
  sky.searchParams.set('currency', 'AUD');

  const kayakPath = `https://www.kayak.com.au/flights/${t.from}-${t.to}/${t.depart || ''}${t.returnDate ? '/' + t.returnDate : ''}${CABIN_KAYAK[t.cabin] || ''}/${n}adults`;
  const kayak = `${kayakPath}?sort=bestflight_a${t.nonstop ? '&fs=stops=0' : ''}`;

  return [
    { name: 'Google Flights', url: google },
    { name: 'Skyscanner', url: sky.toString() },
    { name: 'Kayak', url: kayak },
  ];
}

const BOOKING_TYPE = { hotel: 'ht_id=204', hostel: 'ht_id=203', airbnb: 'ht_id=201' };
const BOOKING_CLASS = { budgetHotel: ['class=2', 'class=3'], midHotel: ['class=3', 'class=4'], upscaleHotel: ['class=4', 'class=5'] };

export function stayLinks(t) {
  // t: {city, country, area, checkin, checkout, people, rooms, type, group, maxNight, bedrooms}
  const place = t.area && !/^(City centre|Inner suburbs|Outer suburbs)/.test(t.area) ? `${t.area}, ${t.city}` : t.city;
  const nights = t.nights || 1;

  const b = new URL('https://www.booking.com/searchresults.en-gb.html');
  b.searchParams.set('ss', t.countryName ? `${place}, ${t.countryName}` : place);
  if (t.checkin) b.searchParams.set('checkin', t.checkin);
  if (t.checkout) b.searchParams.set('checkout', t.checkout);
  b.searchParams.set('group_adults', t.people || 1);
  b.searchParams.set('no_rooms', t.rooms || 1);
  b.searchParams.set('group_children', '0');
  b.searchParams.set('selected_currency', 'AUD');
  const nflt = [];
  if (t.group && BOOKING_TYPE[t.group]) nflt.push(BOOKING_TYPE[t.group]);
  if (t.type && BOOKING_CLASS[t.type]) nflt.push(...BOOKING_CLASS[t.type]);
  if (t.maxNight) nflt.push(`price=AUD-min-${Math.round(t.maxNight)}-1`);
  if (nflt.length) b.searchParams.set('nflt', nflt.join(';'));

  const slug = [place.replace(/,\s*/g, ', '), t.countryName].filter(Boolean).join(', ');
  const a = new URL(`https://www.airbnb.com.au/s/${enc(slug)}/homes`);
  if (t.checkin) a.searchParams.set('checkin', t.checkin);
  if (t.checkout) a.searchParams.set('checkout', t.checkout);
  a.searchParams.set('adults', t.people || 1);
  a.searchParams.set('currency', 'AUD');
  if (t.type === 'privateRoom') a.searchParams.append('room_types[]', 'Private room');
  else a.searchParams.append('room_types[]', 'Entire home/apt');
  if (t.type === 'entirePlace' && t.bedrooms > 1) a.searchParams.set('min_bedrooms', t.bedrooms);
  if (t.maxNight) a.searchParams.set('price_max', Math.round(t.maxNight));

  const hw = `https://www.google.com/travel/search?q=${enc(`${t.group === 'hostel' ? 'hostels' : 'hotels'} in ${place}`)}&hl=en-AU&gl=AU&curr=AUD`;

  const links = [
    { name: 'Booking.com', url: b.toString() },
    { name: 'Airbnb', url: a.toString() },
    { name: t.group === 'hostel' ? 'Google (hostels)' : 'Google Hotels', url: hw },
  ];
  void nights;
  return links;
}

export function infoLinks() {
  return [
    { name: 'Smartraveller advice', url: `https://www.smartraveller.gov.au/destinations` },
  ];
}
