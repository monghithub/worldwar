import type { Branch, Resource } from './catalog.ts';

export type Specialty = { resource: Resource; branch: Branch };

/** Especialidades orientativas según la economía e industria reales de cada país. */
const BY_HAND: Partial<Record<Resource, string>> = {
  money: 'USA GBR CHE SGP HKG LUX IRL NLD ARE MCO LIE BHS CYM PAN AND SMR VAT JEY GGY IMN BMU MAC MLT CYP LBN BHR',
  food: 'FRA ESP ITA BRA ARG NZL UKR THA IND URY PRY ETH VNM ECU GTM CRI CIV KEN DNK HUN ROU BGR GRC PRT MDA LKA MMR UGA HND NIC SLV DOM COL CUB KHM GHA PHL SRB LTU LVA BLR ISL FRO MAR TUN TUR',
  energy: 'SAU RUS IRN IRQ KWT QAT NOR VEN NGA DZA LBY AGO AZE TKM OMN BRN GNQ GAB TTO SDS SDN YEM SYR EGY MOZ TLS GUY IDN',
  metals: 'CHN DEU POL CZE SVK SWE FIN AUT BEL MEX CHL PER ZAF ZMB BOL COD GIN MRT MNG JAM BIH MKD ALB XKX KAS SVN NCL PRK SUR ZWE LSO TJK BWA',
  rare: 'JPN KOR TWN MYS EST ISR RWA BDI MDG GRL LAO HRV',
  uranium: 'KAZ AUS CAN NAM NER UZB KGZ',
};
const BRANCH_BY_HAND: Record<Branch, string> = {
  land: 'DEU POL TUR PAK PRK UKR SRB SYR ERI JOR EGY AUT CZE SVK BLR ARM',
  naval: 'GBR ESP NLD GRC NOR DNK PRT CHL IDN PHL PAN MLT CYP BHS HRV CUB LKA TTO ISL',
  aero: 'USA FRA BRA CAN SWE ITA MEX MAR ETH ARG CHE',
  missiles: 'RUS IRN YEM IND PSX LBN AZE DZA GEO',
  electronics: 'JPN KOR TWN SGP ISR EST IRL MYS VNM FIN HKG CRI TUN LTU LVA',
  energy: 'SAU KWT QAT IRQ VEN NGA LBY AGO OMN TKM KAZ ZAF AUS NAM NER BEL BGR HUN SVN BHR BRN CHN',
  social: 'NZL RWA BWA URY COL THA GHA KEN SEN AND LIE VAT MCO BTN CIV',
  space: 'LUX ARE GUY GUF UZB ROU',
};
const invert = <K extends string>(t: Record<K, string> | Partial<Record<K, string>>) =>
  new Map(Object.entries(t).flatMap(([k, ids]) => (ids as string).split(' ').map(id => [id, k as K] as const)));
const resources = invert(BY_HAND), branches = invert(BRANCH_BY_HAND);

const FALLBACK_RESOURCE: Record<string, Resource[]> = {
  Africa: ['metals', 'food', 'rare', 'energy'], Asia: ['metals', 'energy', 'food'], Europe: ['food', 'money', 'metals'],
  Oceania: ['food', 'metals'], 'North America': ['food', 'money'], 'South America': ['food', 'metals'], Antarctica: ['rare'],
};
const FALLBACK_BRANCH: Branch[] = ['social', 'land', 'naval', 'energy', 'electronics'];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function specialtyOf(id: string, continent: string): Specialty {
  const pool = FALLBACK_RESOURCE[continent] ?? ['food', 'metals'];
  return {
    resource: resources.get(id) ?? pool[hash(id) % pool.length]!,
    branch: branches.get(id) ?? FALLBACK_BRANCH[hash(id + continent) % FALLBACK_BRANCH.length]!,
  };
}
