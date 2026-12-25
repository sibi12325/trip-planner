// Entry rules: what a passport needs for a destination, plus official pages to check.
// Visa status comes from Passport Index data (docs/data/visa/XX.json, refreshed daily).
// Every link here points at a government's own site. Rules change, so the app always
// says to check the official page before booking.

export const STATUS = {
  F: { label: 'No visa needed', tone: 'ok' },
  A: { label: 'Visa on arrival', tone: 'ok' },
  T: { label: 'Online travel authorisation needed before you fly', tone: 'warn' },
  E: { label: 'E-visa needed before you fly', tone: 'warn' },
  V: { label: 'Visa needed before you go', tone: 'bad' },
  X: { label: 'Entry not allowed on this passport right now', tone: 'bad' },
};

export function statusText(row) {
  if (!row) return null;
  const [code, days] = row;
  const s = STATUS[code];
  if (!s) return null;
  if (code === 'F') return { ...s, label: days ? `No visa needed for up to ${days} days` : s.label };
  if (code === 'A') return { ...s, label: days ? `Visa on arrival, up to ${days} days` : s.label };
  if ((code === 'T' || code === 'E') && days) return { ...s, label: `${s.label} (stays up to ${days} days)` };
  return s;
}

const SCHENGEN = ['AT', 'BE', 'BG', 'CH', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'];
const FAKE = 'Only use the official site. Copycat sites charge extra fees.';

// kind: visa (visa or travel authorisation), form (arrival card or declaration), fee, info
const OFFICIAL = {
  AU: [
    { kind: 'visa', name: 'Visitor visas and eVisitor (Home Affairs)', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/evisitor-651' },
    { kind: 'form', name: 'Incoming Passenger Card (Australian Border Force)', url: 'https://www.abf.gov.au/entering-and-leaving-australia/crossing-the-border/at-the-border/incoming-passenger-card-(ipc)-faqs' },
  ],
  NZ: [
    { kind: 'visa', name: 'NZeTA (Immigration New Zealand)', url: 'https://www.immigration.govt.nz/new-zealand-visas/visas/visa/nzeTA', note: 'Most visitors who don’t need a visa need this. Australian citizens don’t.' },
    { kind: 'form', name: 'New Zealand Traveller Declaration', url: 'https://travellerdeclaration.govt.nz/', note: FAKE },
  ],
  SG: [{ kind: 'form', name: 'SG Arrival Card (ICA)', url: 'https://www.ica.gov.sg/enter-transit-depart/entering-singapore/sg-arrival-card/faq', note: 'Filled in online before you arrive. It’s free.' }],
  MY: [{ kind: 'form', name: 'Malaysia Digital Arrival Card (Immigration Malaysia)', url: 'https://www.imi.gov.my/index.php/en/pengumuman/url-bagi-portal-malaysia-digital-arrival-card-dan-infografik-2/', note: FAKE }],
  ID: [
    { kind: 'visa', name: 'Indonesia e-Visa and e-VOA (Immigration)', url: 'https://evisa.imigrasi.go.id/web/home' },
    { kind: 'form', name: 'All Indonesia arrival declaration (Immigration)', url: 'https://www.imigrasi.go.id/siaran_pers/penumpang-yang-tiba-di-tiga-bandara-internasional-dan-pelabuhan-di-batam-wajib-deklarasi-kedatangan-melalui-aplikasi-all-indones' },
    { kind: 'fee', name: 'Bali tourist levy (Bali government)', url: 'https://lovebali.baliprov.go.id/home', note: 'Bali charges foreign visitors a levy. Check the amount there.', only: ['DPS'] },
  ],
  TH: [{ kind: 'form', name: 'Thailand Digital Arrival Card (Thai government)', url: 'https://www.thailand.go.th/guide-book-detail/thailand-digital-arrival-card--tdac---3-2-2', note: FAKE }],
  VN: [{ kind: 'visa', name: 'Vietnam e-visa (Immigration Department)', url: 'https://evisa.immigration.gov.vn/', note: FAKE }],
  PH: [{ kind: 'form', name: 'eTravel registration (Philippine government)', url: 'https://etravel.gov.ph/', note: 'Free. ' + FAKE }],
  KH: [{ kind: 'form', name: 'Cambodia e-Arrival card (official notice)', url: 'https://mail.akp.gov.kh/post/detail/329102', note: 'The notice names www.arrival.gov.kh as the only official site.' }],
  KR: [{ kind: 'form', name: 'K-ETA and e-Arrival card: beware of fakes (Korea Immigration)', url: 'https://www.immigration.go.kr/bbs/immigration_eng/229/604164/artclView.do', note: 'Check whether your passport needs a K-ETA right now. Some are exempt for a limited time.' }],
  JP: [
    { kind: 'visa', name: 'Visa exemptions (Ministry of Foreign Affairs)', url: 'https://www.mofa.go.jp/j_info/visit/visa/short/novisa.html' },
    { kind: 'form', name: 'Visit Japan Web (Digital Agency)', url: 'https://www.digital.go.jp/en/services/visit_japan_web-en/', note: 'You can do your immigration and customs forms online before you land.' },
  ],
  CN: [{ kind: 'form', name: 'Online arrival card (National Immigration Administration)', url: 'https://en.nia.gov.cn/n147418/n147463/c191530/content.html', note: FAKE }],
  HK: [{ kind: 'visa', name: 'Visit visa requirements (Immigration Department)', url: 'https://www.immd.gov.hk/eng/services/visas/visit-visa-entry-permit.html' }],
  IN: [{ kind: 'visa', name: 'Indian e-Visa (Government of India)', url: 'https://indianvisaonline.gov.in/evisa/', note: FAKE }],
  LK: [{ kind: 'visa', name: 'Sri Lanka ETA (Department of Immigration)', url: 'https://www.eta.gov.lk/slvisa/' }],
  TR: [{ kind: 'visa', name: 'Türkiye e-Visa (Ministry of Foreign Affairs)', url: 'https://www.evisa.gov.tr/en/tour/', note: FAKE }],
  AE: [{ kind: 'visa', name: 'Do you need a visa for the UAE? (UAE government)', url: 'https://u.ae/en/information-and-services/visa-and-emirates-id/Visa-information/do-you-need-an-entry-permit-or-a-visa-to-enter-the-UAE' }],
  KE: [{ kind: 'visa', name: 'Kenya eTA (Government of Kenya)', url: 'https://etakenya.go.ke/', note: FAKE }],
  GB: [{ kind: 'visa', name: 'UK Electronic Travel Authorisation (GOV.UK)', url: 'https://www.gov.uk/eta', note: 'Lots of visitors who don’t need a visa need an ETA. ' + FAKE }],
  US: [{ kind: 'visa', name: 'ESTA (US Customs and Border Protection)', url: 'https://www.cbp.gov/travel/international-visitors/esta', note: 'Visa Waiver visitors need an approved ESTA before they fly. ' + FAKE }],
  CA: [{ kind: 'visa', name: 'Canada eTA (Government of Canada)', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/eta.html', note: 'Visa-exempt visitors flying in need one. ' + FAKE }],
};
const EU = [
  { kind: 'info', name: 'EU Entry/Exit System and ETIAS (European Commission)', url: 'https://home-affairs.ec.europa.eu/policies/schengen/smart-borders/european-travel-information-authorisation-system_en', note: 'Border checks in the Schengen area now record fingerprints and a photo. ETIAS, a pre-travel authorisation, is on the way. Check here whether it’s needed yet.' },
];

export function officialLinks(cc, iata) {
  const list = (OFFICIAL[cc] || []).filter((l) => !l.only || l.only.includes(iata));
  if (SCHENGEN.includes(cc)) list.push(...EU);
  return list;
}

export function searchLink(countryName) {
  return `https://www.google.com/search?q=${encodeURIComponent(`${countryName} official government visa entry requirements`)}`;
}
