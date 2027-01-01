import { BUILDINGS, RESOURCES, RULES, SITE_MODULES, TECHS, UNITS, type Building, type Cost, type EffectKey, type Resource, type SiteModuleKind, type UnitKind } from '../catalog.ts';
import { BODIES } from '../bodies.ts';
import { AUCTION_RESERVE, LOTS, type LotKind } from '../bourse.ts';
import { garrisonMax, HOUR, powerOf, statsOf, type Command } from '../engine.ts';
import { CYBER_COST, EMBASSY_COST, isDown, MAX_EMBASSIES } from '../tradecraft.ts';
import { CONTINENTS, continentsOf, EYE, HIDE_COST, inEye, inTheater, suspects } from '../arena.ts';
import { distanceKm } from '../geo.ts';
import { atWar, KEYS, modeOf } from '../modes.ts';
import { AGENT_COST, MAX_AGENTS, opBlocked, OPS, visibleChance, type OpKind } from '../spies.ts';
import { buyPrice, DILEMMAS, MARKET, sellPrice } from '../politics.ts';
import { DEFENDERS, SENTINEL_COST, SENTINEL_STEPS } from '../threats.ts';
import { whyNot } from '../spaceops.ts';
import { DOCTRINES } from '../warfare.ts';
import { CLAUSES, clauseAgainst, lotText, offerText, type Lot } from '../deals.ts';
import type { NavGrid } from '../nav.ts';
import type { LatLon } from '../geo.ts';
import type { Nation, Slot } from '../types.ts';
import type { UnitView, View } from '../view.ts';

/** Lo que una jugada puede aportar. Cada inteligencia valora estos rasgos de forma distinta. */
export const TRAIT_NAMES = { expansion: 'Expansión', aggression: 'Agresión', security: 'Seguridad', economy: 'Economía', science: 'Ciencia', space: 'Espacio', influence: 'Influencia', intrigue: 'Intriga' } as const;
export type Aim = keyof typeof TRAIT_NAMES;
export const TOPICS = { war: 'Guerra', build: 'Producción', study: 'Estudios', diplomacy: 'Diplomacia', world: 'Mundo y mercado', space: 'Espacio', spy: 'Espionaje', defense: 'Defensa', tactics: 'Asalto' } as const;
export type Topic = keyof typeof TOPICS;
/** Una jugada posible: qué es, en qué se apoya, qué aporta, qué riesgo tiene y qué órdenes la ejecutan. */
export type Choice = { id: string; topic: Topic; text: string; why: string; gain: Partial<Record<Aim, number>>; risk: number; orders: Command[] };
export type Atlas = { nations: readonly Nation[]; nation: Record<string, Nation>; nav: NavGrid };

const AIMS: Partial<Record<EffectKey, Partial<Record<Aim, number>>>> = {
  production: { economy: 3 }, money: { economy: 1.6 }, food: { economy: 0.5 }, energy: { economy: 0.7 }, metals: { economy: 0.8 }, rare: { economy: 0.6 }, uranium: { economy: 0.3 }, helium3: { space: 0.6 }, science: { science: 2.5 }, buildSpeed: { economy: 1.5, expansion: 0.4 },
  landAttack: { expansion: 1.6, aggression: 1 }, landArmor: { expansion: 1, security: 1 }, landSpeed: { expansion: 1 }, airAttack: { aggression: 1 }, airArmor: { security: 0.5 }, airSpeed: { aggression: 0.3 }, airRange: { aggression: 0.5 }, seaAttack: { aggression: 0.7 }, seaArmor: { security: 0.4 }, seaSpeed: { expansion: 0.3 },
  missileDamage: { aggression: 1.3 }, missileRange: { aggression: 0.8 }, interception: { security: 1.8 }, vision: { intrigue: 0.8, security: 0.5 }, order: { influence: 0.8, security: 0.4 }, diplomacy: { influence: 2 }, spaceSpeed: { space: 1.5 }, siteOutput: { space: 1.5 }, siteDefense: { space: 0.6, security: 0.4 },
};
const KEYTECH: Record<string, Partial<Record<Aim, number>>> = { rocketry: { space: 0.5, aggression: 0.4 }, orbital: { space: 1.4, intrigue: 0.3 }, probes: { space: 0.9 }, crewed: { space: 0.8 }, station: { space: 0.8 }, lunarBase: { space: 1.2 }, asteroidMining: { space: 0.7, economy: 0.4 }, planetaryDefense: { security: 0.9, space: 0.3 }, fusion: { space: 0.8, economy: 0.8 }, jets: { aggression: 0.4 }, warhead: { aggression: 0.5 } };
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1), km = (n: number) => `${Math.round(n / 10) * 10} km`, pct = (n: number) => `${Math.round(n * 100)} %`;
const afford = (v: View, c: Cost, spare = 0) => (Object.entries(c) as [Resource, number][]).every(([r, n]) => v.me.stock[r] >= n + (r === 'money' ? spare : 0));
const wealth = (v: View, c: Cost) => (c.money ?? 0) / Math.max(1, v.me.stock.money);

/** Fuerza en tierra de un grupo. */
export const landForce = (v: View, us: readonly UnitView[]) => us.reduce((t, u) => t + (u.owner === v.you ? statsOf(v.me, u.kind, u.design) : UNITS[u.kind]).attack.land * u.size, 0);
export const mineOf = (v: View) => Object.values(v.units).filter(u => u.owner === v.you);
const domain = (u: UnitView) => UNITS[u.kind].domain;

function studies(v: View): Choice[] {
  const me = v.me;
  if (me.research && me.researchQueue.length) return [];
  return Object.entries(TECHS).filter(([id, t]) => !me.techs[id] && me.research?.id !== id && !me.researchQueue.includes(id) && t.needs.every(n => me.techs[n] || me.research?.id === n)).map(([id, t]) => {
    const gain: Partial<Record<Aim, number>> = { science: 0.15 }, k = 1 / Math.sqrt(t.cost / 150);
    for (const [e, n] of Object.entries(t.effects) as [EffectKey, number][]) for (const [a, w] of Object.entries(AIMS[e] ?? {}) as [Aim, number][]) gain[a] = (gain[a] ?? 0) + w * n * 2.4 * k;
    for (const [a, w] of Object.entries(KEYTECH[id] ?? {}) as [Aim, number][]) gain[a] = (gain[a] ?? 0) + w * k;
    return { id: `study:${id}`, topic: 'study', text: `Estudiar ${t.name}`, why: `${t.about} Cuesta ${t.cost} de ciencia: ${me.science > 0 ? `${Math.ceil(t.cost / me.science)} horas` : 'sin laboratorios, no avanza'}.`, gain, risk: 0, orders: [{ type: 'research', tech: id }] };
  });
}

function building(v: View, a: Atlas): Choice[] {
  const me = v.me, units = mineOf(v), count = (k: UnitKind) => units.filter(u => u.kind === k).reduce((t, u) => t + u.size, 0), out: Choice[] = [];
  const places = a.nations.filter(n => v.countries[n.id]!.owner === v.you && (v.countries[n.id]!.queue?.length ?? 9) < 2).sort((x, y) => Number(y.id === me.home) - Number(x.id === me.home) || powerOf(y) - powerOf(x)).slice(0, 3);
  const army = units.filter(u => domain(u) === 'land').reduce((t, u) => t + u.size, 0), war = atWar(v as never), coop = modeOf(v).war === 'never', rocks = v.threats.length, alarm = v.threats.length > 0 || coop;
  const foes = Object.values(v.units).filter(u => u.owner !== v.you), planes = foes.filter(u => domain(u) === 'air').length, thin = 1 / (1 + army * 0.07), near = war ? foes.filter(u => domain(u) === 'land' && distanceKm(u.pos, a.nation[me.home]!.capital) < 1800).reduce((t, u) => t + UNITS[u.kind].attack.land * u.size, 0) : 0, press = Math.min(1, near / (1 + landForce(v, units))), sats = Object.values(v.satellites).filter(s => s.owner === v.you).length + count('satellite');
  const alert = press > 0.2 ? ` Hay una fuerza enemiga de ${Math.round(near)} a menos de 1.800 km de tu capital.` : '';
  const U: Partial<Record<UnitKind, [Partial<Record<Aim, number>>, string]>> = {
    infantry: [{ expansion: 0.55 * thin, security: 0.45 * thin + 0.45 * press }, `Tienes ${army} unidades de tierra; la infantería ocupa y mantiene el orden.${alert}`], armor: [{ expansion: 0.95 * thin, aggression: 0.5 * thin, security: 0.3 * thin + 0.9 * press }, `Tienes ${army} unidades de tierra; los blindados rompen guarniciones.${alert}`],
    antiair: [{ security: (planes ? 0.8 : 0.2) / (1 + count('antiair')) }, `Aviones enemigos a la vista: ${planes}.`], fighter: [{ security: (planes ? 0.6 : 0.2) / (1 + count('fighter')), aggression: 0.25 / (1 + count('fighter')) }, `Aviones enemigos a la vista: ${planes}.`],
    bomber: [{ aggression: 0.7 / (1 + count('bomber')) }, 'Castiga guarniciones a gran distancia.'], ballistic: [{ aggression: (war ? 0.6 : 0.1) / (1 + count('ballistic') * 0.6), security: rocks ? 0.3 : 0 }, 'Un golpe a distancia, de un solo uso.'],
    sealift: [{ expansion: 0.35 / (1 + count('sealift') * 2) }, 'Permite conquistar al otro lado del mar.'], destroyer: [{ security: 0.3 / (1 + count('destroyer')), aggression: 0.25 / (1 + count('destroyer')) }, 'Protege las rutas y puede bloquear estrechos.'],
    satellite: [{ space: 0.9 / (1 + sats * 0.5), intrigue: 0.4 / (1 + sats) }, `Satélites propios: ${sats}.`], probe: [{ space: 0.75 / (1 + count('probe')), science: 0.3 }, 'Cada mundo explorado da ciencia y abre una expedición.'], capsule: [{ space: (me.flights ? 0.35 : 1) / (1 + count('capsule')) }, me.flights ? 'Más tripulación para la estación.' : 'Todavía no has puesto a nadie en órbita.'],
    stationCore: [{ space: Object.values(v.sites).some(s => s.owner === v.you && s.body === 'orbit') ? 0 : 0.9 / (1 + count('stationCore') * 9) }, 'Una estación propia en órbita.'], lander: [{ space: 1.1 / (1 + count('lander') + Object.values(v.sites).filter(s => s.owner === v.you && s.body === 'moon').length) }, 'Una base en la Luna.'],
    miner: [{ space: 0.6 / (1 + count('miner')), economy: 0.5 / (1 + count('miner')) }, 'Trae metales y tierras raras de los asteroides.'], colonyShip: [{ space: 1.2 / (1 + count('colonyShip') * 3) }, 'Una colonia más allá de la Luna.'], impactor: [{ security: alarm ? 1.3 / (1 + count('impactor') * 0.6) : 0.05 }, `Amenazas detectadas: ${rocks}.`],
  };
  for (const n of places) {
    const c = v.countries[n.id]!, has = c.buildings ?? {}, home = n.id === me.home, k = home ? 1 : 0.75, queued = (x: string) => (c.queue ?? []).some(j => j.item === x);
    for (const [id, [gain, why]] of Object.entries(U) as [UnitKind, [Partial<Record<Aim, number>>, string]][]) {
      const t = UNITS[id], tech = 'tech' in t ? t.tech : undefined, needs = 'needs' in t ? (t.needs as Building) : undefined;
      if ((tech && !me.techs[tech]) || (needs && !has[needs]) || !afford(v, t.cost, 60) || (v.rules.includes('grounded') && t.domain === 'air') || !Object.values(gain).some(x => x > 0.04)) continue;
      out.push({ id: `unit:${id}:${n.id}`, topic: 'build', text: `Fabricar ${low(t.name)} en ${n.name}`, why, gain: scaled(gain, k), risk: 0.25 * wealth(v, t.cost), orders: [{ type: 'build', country: n.id, what: 'unit', item: id }] });
    }
    const danger = v.rival && war ? 1 : 0.4, B: Record<Building, [Partial<Record<Aim, number>>, string]> = {
      factory: [{ economy: 1.15 / (1 + (has.factory ?? 0) * 0.45) * Math.min(1.3, powerOf(n) / 5) }, `Produce un 30 % más y permite blindados. Nivel actual: ${has.factory ?? 0}.`], university: [{ science: 1.1 / (1 + (has.university ?? 0) * 0.4) }, `Tienes ${Math.round(me.science)} de ciencia por hora.`],
      radar: [{ intrigue: 0.3, security: 0.25 * danger }, 'Ver antes al enemigo.'], airDefense: [{ security: ((v.missiles && Object.values(v.missiles).some(x => x.owner !== v.you) ? 0.9 : 0.3) * danger) / (1 + (has.airDefense ?? 0)) }, 'Intercepta misiles.'], fort: [{ security: (0.55 * danger) / (1 + (has.fort ?? 0)) }, `La guarnición resiste un 50 % más. Nivel actual: ${has.fort ?? 0}.`],
      airbase: [{ aggression: 0.2, security: 0.15 }, 'Permite aviación.'], port: [{ expansion: 0.2, economy: 0.1 }, 'Permite barcos.'], spaceport: [{ space: 1.5, security: alarm ? 0.9 : 0 }, 'Sin él no hay satélites, naves ni impactadores.'],
    };
    for (const [id, [gain, why]] of Object.entries(B) as [Building, [Partial<Record<Aim, number>>, string]][]) {
      const t = BUILDINGS[id];
      if ((has[id] ?? 0) >= t.max || queued(id) || (t.tech && !me.techs[t.tech]) || (t.coastal && !n.port) || !afford(v, t.cost, 60) || (id === 'spaceport' && a.nations.some(x => v.countries[x.id]!.owner === v.you && v.countries[x.id]!.buildings?.spaceport))) continue;
      out.push({ id: `build:${id}:${n.id}`, topic: 'build', text: `Construir ${low(t.name)} en ${n.name}`, why, gain: scaled(gain, k), risk: 0.25 * wealth(v, t.cost), orders: [{ type: 'build', country: n.id, what: 'building', item: id }] });
    }
  }
  return out;
}
const scaled = (g: Partial<Record<Aim, number>>, k: number) => Object.fromEntries(Object.entries(g).map(([a, x]) => [a, x * k])) as Partial<Record<Aim, number>>;

/** Guarnición que conoce el jugador, o la que cabe suponer. */
const guard = (v: View, n: Nation) => v.countries[n.id]!.garrison ?? garrisonMax(n, { buildings: {} }, v.rival?.home === n.id, v.balanced) * (v.rules.includes('armed') ? 2 : 1);

const ships = (v: View) => mineOf(v).filter(u => UNITS[u.kind].capacity > 0), cargoOf = (v: View, ship: string) => mineOf(v).filter(u => u.carrier === ship);
const count = (us: readonly UnitView[]) => `${us.length} ${us.length === 1 ? 'unidad' : 'unidades'}`;
function war(v: View, a: Atlas): Choice[] {
  const me = v.me, out: Choice[] = [], home = a.nation[me.home]!, open = atWar(v as never), coop = modeOf(v).war === 'never', all = mineOf(v).filter(u => !u.carrier), land = all.filter(u => domain(u) === 'land' && u.kind !== 'decoy');
  const idle = land.filter(u => !u.route && !u.order), fit = idle.filter(u => u.hp > statsOf(me, u.kind, u.design).hp * u.size * 0.55 && (u.supply ?? 100) > 30), tired = idle.filter(u => !fit.includes(u)), foes = Object.values(v.units).filter(u => u.owner !== v.you && !u.carrier);
  const near = open ? foes.filter(u => domain(u) === 'land' && distanceKm(u.pos, home.capital) < 700) : [], siege = v.countries[me.home]!.occupation || v.countries[me.home]!.owner !== v.you;
  if ((near.length || siege) && land.length) {
    // Solo vuelve lo necesario, empezando por lo más cercano: una patrulla no puede paralizar todas las campañas
    const mineAgain = v.countries[me.home]!.owner === v.you, hostile = near.reduce((t, u) => t + UNITS[u.kind].attack.land * u.size, 0), close = land.filter(u => distanceKm(u.pos, home.capital) <= 250), homeward = land.filter(u => u.route && !u.order && distanceKm(u.route.points.at(-1)!, home.capital) < 100), back: UnitView[] = [];
    for (const u of land.filter(x => !close.includes(x) && !homeward.includes(x)).sort((x, y) => distanceKm(x.pos, home.capital) - distanceKm(y.pos, home.capital))) if (!mineAgain || landForce(v, [...close, ...homeward, ...back]) < hostile * 1.3) back.push(u);
    if (back.length) out.push({ id: 'war:home', topic: 'war', text: mineAgain ? `Volver con ${count(back)} a defender ${home.capital.name}` : `Recuperar ${home.capital.name}`, why: `${near.length === 1 ? 'Hay una unidad enemiga' : `Hay ${near.length} unidades enemigas`} a menos de 700 km de la capital${siege ? ', que está ocupada o perdida' : ''}, con una fuerza de ${Math.round(hostile)}.`, gain: { security: siege ? 3 : 0.6 + Math.min(1.6, hostile / 120) }, risk: 0.1, orders: [mineAgain ? { type: 'move', units: back.map(u => u.id), lat: home.capital.lat, lon: home.capital.lon } : { type: 'invade', units: back.map(u => u.id), country: home.id }] });
  }
  if (tired.length && tired.some(u => distanceKm(u.pos, home.capital) > 250)) out.push({ id: 'war:rest', topic: 'war', text: `Replegar ${tired.length} ${tired.length === 1 ? 'unidad dañada' : 'unidades dañadas'}`, why: 'En territorio propio se reparan y recuperan suministros.', gain: { security: 0.45 }, risk: 0, orders: [{ type: 'retreat', units: tired.map(u => u.id) }] });
  if (fit.length && !coop) {
    const ar = v.arena, seen = v.mode === 'tour' ? continentsOf(v, v.you, a.nations) : null, doubt = ar.hideout ? suspects(a.nations, v.countries, (1 - v.you) as Slot, ar.file) : [];
    /** Valor añadido de un país por las reglas del modo. */
    const prize = (n: Nation): number => (seen && Object.hasOwn(CONTINENTS, n.continent) && !seen.has(n.continent) ? 1.6 : 0) + (ar.eye ? (distanceKm(ar.eye, n.capital) < EYE.end * 1.3 ? 0.8 : inEye(ar.eye, n.capital) ? 0.1 : -0.3) : 0) + (doubt.includes(n) ? 2 / doubt.length : 0);
    const from = fit[0]!.pos, aimed = new Set(land.flatMap(u => u.order && 'country' in u.order ? [u.order.country] : []));
    const all = a.nations.filter(n => { const c = v.countries[n.id]!; return c.owner !== v.you && c.ally !== v.you && (c.owner === -1 || open); }).map(n => ({ n, d: distanceKm(from, n.capital), g: guard(v, n), c: v.countries[n.id]! })).filter(t => t.d < 6000 * (1 + prize(t.n)) && inTheater(v, a.nation, [me.home, v.rival?.home], t.n.id)).sort((x, y) => x.d / (1 + powerOf(x.n)) / (1 + 2 * prize(x.n)) - y.d / (1 + powerOf(y.n)) / (1 + 2 * prize(y.n)));
    const byLand = all.filter(t => !aimed.has(t.n.id) || t.c.owner !== -1).slice(0, 40).filter(t => a.nav.linked(from, t.n.capital, 'land')).slice(0, 10), near = (p: LatLon) => fit.filter(u => a.nav.linked(u.pos, p, 'land')).sort((x, y) => distanceKm(x.pos, p) - distanceKm(y.pos, p));
    for (const t of byLand) {
      // Contra un neutral basta con parte de las tropas; contra el rival van todas
      const rivals = t.c.owner !== -1, group: UnitView[] = []; for (const u of near(t.n.capital)) if (rivals || landForce(v, group) < t.g * 0.35) group.push(u);
      const force = landForce(v, group), ids = group.map(u => u.id), hostile = foes.filter(u => domain(u) === 'land' && distanceKm(u.pos, t.n.capital) < 400).reduce((s, u) => s + UNITS[u.kind].attack.land * u.size, 0);
      const odds = rivals ? Math.min(0.95, force / (force + hostile * 1.3 + t.g * 0.25)) : Math.min(0.97, 0.55 + (force / t.g) * 1.3), worth = powerOf(t.n) / 5, capital = v.rival?.home === t.n.id, key = v.mode === 'keys' && KEYS[t.n.id], far = 1 / (1 + t.d / 2600), freed = v.mode === 'empire' && v.occupied.includes(t.n.id);
      out.push({ id: `war:${t.n.id}`, topic: 'war', text: `Invadir ${t.n.name} con ${count(group)}`, why: `Guarnición ${t.c.garrison === undefined ? 'estimada' : 'vista'} de ${Math.round(t.g)}, fuerza propia de ${Math.round(force)}, a ${km(t.d)}. Opciones: ${pct(odds)}.${capital ? ' Es la capital de tu rival.' : ''}${doubt.includes(t.n) ? ` Ahí puede esconderse su Gobierno: encajan ${doubt.length}.` : ''}${seen && prize(t.n) > 1 ? ' Es un continente nuevo.' : ''}${key ? ` Es una llave: ${key}.` : ''}`,
        gain: { expansion: prize(t.n) * (0.4 + 0.6 * far) + (0.35 + worth) * far * 1.3 + (key ? 0.9 * far : 0) + (freed ? 0.8 : 0), economy: worth * far * 0.5, ...(rivals ? { aggression: (0.7 + (capital ? 1.6 : 0)) * far * 1.5 * odds } : { influence: -0.25 }) }, risk: (1 - odds) * 1.5, orders: [{ type: 'invade', units: ids, country: t.n.id }] });
    }
    // Al otro lado del mar: embarcar y poner rumbo en la misma orden
    for (const ship of ships(v).filter(u => UNITS[u.kind].capacity > 0 && !u.route && !u.order && !cargoOf(v, u.id).length).slice(0, 2)) {
      const room = UNITS[ship.kind].capacity, load: UnitView[] = []; let used = 0; for (const u of fit) if (distanceKm(u.pos, ship.pos) <= 240 && used + u.size <= room) { load.push(u); used += u.size; }
      if (!load.length) {
        const march = fit.filter(u => a.nav.linked(u.pos, ship.pos, 'land') || distanceKm(u.pos, ship.pos) < 900).slice(0, room), shore = a.nav.nearest(ship.pos, 'land', 8);
        if (march.length && shore && byLand.length < 3) out.push({ id: `sea:gather:${ship.id}`, topic: 'war', text: `Reunir ${count(march)} junto al ${low(UNITS[ship.kind].name)}`, why: 'Quedan pocos objetivos por tierra: hay que cruzar el mar.', gain: { expansion: 0.6 }, risk: 0.05, orders: [{ type: 'move', units: march.map(u => u.id), lat: shore.lat, lon: shore.lon }] });
        continue;
      }
      const force = landForce(v, load), air = domain(ship) === 'air';
      for (const t of all.filter(x => (air || x.n.port) && !aimed.has(x.n.id) && distanceKm(ship.pos, air ? x.n.capital : x.n.port!) < (air ? 3000 : 4000) && !a.nav.linked(from, x.n.capital, 'land')).slice(0, 4)) {
        const to = air ? t.n.capital : t.n.port!, d = distanceKm(ship.pos, to), rivals = t.c.owner !== -1, odds = Math.min(0.9, (rivals ? 0.25 : 0.5) + (force / t.g) * (rivals ? 0.5 : 1.2)), worth = powerOf(t.n) / 5, far = 1 / (1 + d / 2600), key = v.mode === 'keys' && KEYS[t.n.id];
        out.push({ id: `sea:${t.n.id}`, topic: 'war', text: `Embarcar ${count(load)} hacia ${t.n.name}`, why: `No hay paso por tierra. Viaje de ${km(d)} en ${low(UNITS[ship.kind].name)}; guarnición ${t.c.garrison === undefined ? 'estimada' : 'vista'} de ${Math.round(t.g)}.${key ? ` Es una llave: ${key}.` : ''}`, gain: { expansion: prize(t.n) * (0.4 + 0.6 * far) + (0.3 + worth) * far * 1.2 + (key ? 0.9 * far : 0), economy: worth * far * 0.4, ...(rivals ? { aggression: 1.4 * far } : {}) }, risk: (1 - odds) * 1.5, orders: [{ type: 'board', transport: ship.id, units: load.map(u => u.id) }, { type: 'move', units: [ship.id], lat: to.lat, lon: to.lon }] });
      }
    }
  }
  const eye = v.arena.eye, lost = eye ? idle.filter(u => !inEye(eye, u.pos)) : [];
  if (eye && lost.length) { const to = a.nations.filter(n => v.countries[n.id]!.owner === v.you && inEye({ ...eye, radius: eye.radius * 0.8 }, n.capital)).sort((x, y) => distanceKm(lost[0]!.pos, x.capital) - distanceKm(lost[0]!.pos, y.capital))[0]; if (to) out.push({ id: 'eye:in', topic: 'war', text: `Meter ${count(lost)} en el ojo, en ${to.name}`, why: 'Fuera del ojo las tropas se consumen.', gain: { security: 1.1 }, risk: 0, orders: [{ type: 'move', units: lost.map(u => u.id), lat: to.capital.lat, lon: to.capital.lon }] }); }
  // Transportes cargados que ya han llegado
  for (const ship of ships(v)) {
    const cargo = cargoOf(v, ship.id); if (ship.route || !cargo.length) continue;
    const t = a.nations.filter(n => { const c = v.countries[n.id]!; return c.owner !== v.you && c.ally !== v.you && (c.owner === -1 || open) && Math.min(distanceKm(ship.pos, n.capital), n.port ? distanceKm(ship.pos, n.port) : 1e9) < 500; }).sort((x, y) => distanceKm(ship.pos, x.port ?? x.capital) - distanceKm(ship.pos, y.port ?? y.capital))[0];
    out.push({ id: `sea:land:${ship.id}`, topic: 'war', text: t ? `Desembarcar ${count(cargo)} en ${t.name}` : `Desembarcar ${count(cargo)}`, why: t ? 'El transporte ha llegado a su costa.' : 'El transporte se ha detenido sin un objetivo cerca.', gain: { expansion: t ? 2 : 0.8 }, risk: 0.1, orders: [{ type: 'unload', units: [ship.id] }, ...(t ? [{ type: 'invade', units: cargo.map(u => u.id), country: t.id }] : [])] });
  }
  if (open) for (const u of all.filter(x => x.kind === 'ballistic' || x.kind === 'hypersonic').slice(0, 1)) {
    const reach = UNITS[u.kind].range, prey = foes.filter(f => domain(f) !== 'static' && distanceKm(f.pos, u.pos) < reach).sort((x, y) => y.size - x.size)[0], cap = v.rival && a.nation[v.rival.home]!;
    if (prey) out.push({ id: `war:strike:${prey.id}`, topic: 'war', text: `Lanzar un misil contra ${low(UNITS[prey.kind].name)} enemigo`, why: `Está a ${km(distanceKm(prey.pos, u.pos))} y dentro del alcance.`, gain: { aggression: 0.55 + prey.size * 0.1, security: 0.2 }, risk: 0.2, orders: [{ type: 'launchMissile', unit: u.id, target: prey.id }] });
    if (cap && v.countries[cap.id]!.owner !== v.you && distanceKm(cap.capital, u.pos) < reach) out.push({ id: `war:strike:${cap.id}`, topic: 'war', text: `Lanzar un misil contra ${cap.capital.name}`, why: 'Reduce la guarnición de la capital enemiga.', gain: { aggression: 0.75 }, risk: 0.3, orders: [{ type: 'launchMissile', unit: u.id, lat: cap.capital.lat, lon: cap.capital.lon }] });
  }
  if (v.rival?.wantsPact && !me.wantsPact && open) { const weaker = me.productionShare < v.rival.productionShare; out.push({ id: 'war:pact', topic: 'diplomacy', text: 'Firmar la tregua que propone el rival', why: `Produces un ${(me.productionShare * 100).toFixed(1)} % del mundo y tu rival un ${(v.rival.productionShare * 100).toFixed(1)} %.`, gain: { security: weaker ? 1 : 0.25, influence: 0.3 }, risk: weaker ? 0 : 0.5, orders: [{ type: 'pact', on: true }] }); }
  if (v.rival && open && !v.rival.wantsPact && !me.wantsPact && !v.pact && v.now - v.startedAt > 24 * HOUR && me.productionShare < v.rival.productionShare * 0.6) out.push({ id: 'war:offer', topic: 'diplomacy', text: 'Proponer una tregua al rival', why: `Produces ${(v.rival.productionShare / Math.max(1e-6, me.productionShare)).toFixed(1).replace('.', ',')} veces menos que tu rival: cada hora de paz te conviene más a ti.`, gain: { security: 0.7, influence: 0.3 }, risk: 0, orders: [{ type: 'pact', on: true }] });
  return out;
}

function diplomacy(v: View, a: Atlas): Choice[] {
  const now = v.now, me = v.me, out: Choice[] = [], money = me.stock.money, coop = modeOf(v).war === 'never';
  for (const n of a.nations) {
    const c = v.countries[n.id]!, w = Math.min(1.6, powerOf(n) / 5);
    if (!n.playable) continue;
    if (c.owner === v.you && (c.unrest ?? 0) > 45 && money > 260 && me.stock.food > 40) out.push({ id: `calm:${n.id}`, topic: 'diplomacy', text: `Enviar ayuda a ${n.name}`, why: `El descontento es del ${Math.round(c.unrest!)} %. Al 100 % se pierde el país.`, gain: { security: c.unrest! / 90, expansion: 0.25 }, risk: 0.05, orders: [{ type: 'aid', country: n.id }] });
    if (c.owner !== -1 || c.ally !== -1) continue;
    if (c.attitude > RULES.allyAttitude) { out.push({ id: `ally:${n.id}`, topic: 'diplomacy', text: `Aliarse con ${n.name}`, why: `Su simpatía es de ${c.attitude}. Una alianza aporta parte de su producción y territorio amigo.`, gain: { influence: 0.8 + w, economy: 0.4 * w, expansion: 0.25 * w }, risk: 0, orders: [{ type: 'ally', country: n.id }] }); continue; }
    const price = Math.round(150 + powerOf(n) * 60);
    if (c.attitude >= 15 && c.cooldown <= now && money > price + 250) out.push({ id: `aid:${n.id}`, topic: 'diplomacy', text: `Enviar ayuda a ${n.name}`, why: `Su simpatía es de ${c.attitude} y hace falta ${RULES.allyAttitude} para aliarse.`, gain: { influence: (0.25 + 0.5 * w) * (c.attitude / 45) }, risk: 0.5 * (price / money), orders: [{ type: 'aid', country: n.id }] });
  }
  const best = out.filter(c => c.id.startsWith('aid:')).sort((x, y) => (y.gain.influence ?? 0) - (x.gain.influence ?? 0)).slice(0, 5);
  const list = [...out.filter(c => !c.id.startsWith('aid:')), ...best];
  if (!coop && me.network.embassies.length < MAX_EMBASSIES && money > EMBASSY_COST + 400) { const n = a.nations.filter(x => x.playable && v.countries[x.id]!.owner === -1 && v.countries[x.id]!.ally === -1 && v.countries[x.id]!.attitude > 5 && !me.network.embassies.includes(x.id)).sort((x, y) => powerOf(y) - powerOf(x))[0]; if (n) list.push({ id: `embassy:${n.id}`, topic: 'diplomacy', text: `Abrir embajada en ${n.name}`, why: 'Mejora la relación sola, hora tras hora, y cuenta cómo ven a tu rival.', gain: { influence: 0.55, intrigue: 0.2 }, risk: 0.1, orders: [{ type: 'embassy', country: n.id }] }); }
  return list;
}

function world(v: View): Choice[] {
  const me = v.me, s = me.stock, w = v.world, out: Choice[] = [], d = me.affairs.dilemma, now = v.now;
  if (d && DILEMMAS[d.id]) DILEMMAS[d.id]!.options.forEach((o, i) => {
    const st = Object.values(o.stock ?? {}).reduce((t, x) => t + (x ?? 0), 0);
    if (i === 0 && (Object.entries(o.stock ?? {}) as [Resource, number][]).some(([r, x]) => x < 0 && s[r] < -x)) return;
    out.push({ id: `decide:${i}`, topic: 'world', text: `${DILEMMAS[d.id]!.title.replace('{c}', v.countries[d.country] ? '' : '').replace(/ en $/, '')}: ${low(o.label)}`, why: o.hint, gain: { economy: 0.3 + st / 900, science: (o.science ?? 0) / 180, influence: (o.attitude ?? 0) / 10, security: -(o.unrest ?? 0) / 25 - (o.ruin ?? 0) * 2, expansion: (o.units?.length ?? 0) * 0.3 }, risk: 0, orders: [{ type: 'decide', choice: i }] });
  });
  const as = w.assembly;
  if (as && !as.bids[v.you]) for (const yes of [true, false]) {
    const amount = Math.min(300, Math.floor(s.money * 0.08)), hurts = as.target === v.you, helps = as.target !== undefined && !hurts;
    out.push({ id: `bid:${yes}`, topic: 'world', text: `Votar ${yes ? 'a favor' : 'en contra'} en la ONU con ${amount}`, why: hurts ? 'La propuesta te perjudica a ti.' : helps ? 'La propuesta perjudica a tu rival.' : 'La propuesta afecta a los dos por igual.', gain: { influence: 0.35 + (yes === helps ? 0.25 : 0) + (hurts && !yes ? 0.4 : 0) - (hurts && yes ? 1 : 0) }, risk: 0.1, orders: [{ type: 'bid', yes, amount }] });
  }
  for (const r of Object.keys(MARKET) as Resource[]) {
    const lot = MARKET[r]!.lot, hours = me.income[r] < 0 ? s[r] / -me.income[r] : 99;
    if ((s[r] < lot * 0.8 || hours < 10) && s.money > buyPrice(w, r) + 150) out.push({ id: `buy:${r}`, topic: 'world', text: `Comprar ${lot} de ${low(RESOURCES[r].name)}`, why: `Quedan ${Math.round(s[r])}${hours < 99 ? ` y se acaban en ${Math.round(hours)} horas` : ''}. El lote cuesta ${buyPrice(w, r)}.`, gain: { economy: hours < 10 ? 1 : 0.5, security: 0.2 }, risk: 0.3 * (buyPrice(w, r) / s.money), orders: [{ type: 'trade', resource: r, side: 'buy' }] });
    if (s[r] > lot * 8 && s.money < 2500) out.push({ id: `sell:${r}`, topic: 'world', text: `Vender ${lot} de ${low(RESOURCES[r].name)}`, why: `Sobran: tienes ${Math.round(s[r])}. El lote se paga a ${sellPrice(w, r)}.`, gain: { economy: 0.35 + sellPrice(w, r) / 1200 }, risk: 0, orders: [{ type: 'trade', resource: r, side: 'sell' }] });
  }
  const au = v.bourse.auction;
  if (au && au.bids[v.you] === null) { const worth: Record<LotKind, [number, Partial<Record<Aim, number>>]> = { submarine: [700, { aggression: 0.5 }], armor: [900, { expansion: 0.9 }], painting: [600, { influence: 0.9 }], plans: [800, { science: 1 }], vault: [850, { economy: 0.6 }] }, [value, gain] = worth[au.lot]; for (const k of [0.5, 1]) { const amount = Math.floor(Math.min(s.money * 0.6, value * k)); if (amount >= AUCTION_RESERVE) out.push({ id: `auction:${k}`, topic: 'world', text: `Pujar ${amount} por ${low(LOTS[au.lot].name)}`, why: `Se calcula que vale ${value}. Gana la puja alta y paga la segunda${k === 1 ? ', así que conviene ofrecer lo que vale' : ''}.`, gain: scaled(gain, k === 1 ? 1 : 0.7), risk: 0.3 * (amount / s.money), orders: [{ type: 'sealedBid', amount }] }); } }
  for (const c of v.bourse.contracts) if (c.kind === 'supply' && s[c.resource!] > c.amount! * 1.3) out.push({ id: `contract:${c.id}`, topic: 'world', text: `Cumplir un contrato por ${c.reward}`, why: `Piden ${c.amount} de ${low(RESOURCES[c.resource!].name)} y tienes ${Math.round(s[c.resource!])}.`, gain: { economy: 0.9, influence: 0.3 }, risk: 0, orders: [{ type: 'fulfil', contract: c.id }] });
  if (!me.doctrine) for (const [id, x] of Object.entries(DOCTRINES)) out.push({ id: `doctrine:${id}`, topic: 'world', text: `Adoptar la doctrina ${low(x.name)}`, why: `${x.about} La primera es gratis.`, gain: ({ blitz: { expansion: 1, aggression: 0.6 }, depth: { security: 1.1 }, air: { aggression: 0.7 }, sea: { aggression: 0.5 }, hearts: { influence: 1.1 }, industry: { economy: 1.1 } } as Record<string, Partial<Record<Aim, number>>>)[id] ?? {}, risk: 0, orders: [{ type: 'doctrine', doctrine: id }] });
  if (s.money < 150 && me.income.money > 20 && !me.debt) out.push({ id: 'borrow', topic: 'world', text: 'Pedir un préstamo de 1.000', why: `Quedan ${Math.round(s.money)} de dinero e ingresas ${Math.round(me.income.money)} por hora.`, gain: { economy: 0.6, expansion: 0.2 }, risk: 0.35, orders: [{ type: 'borrow' }] });
  if (me.debt && s.money > me.debt.amount + 400 && now > me.debt.since + 20 * HOUR) out.push({ id: 'repay', topic: 'world', text: 'Devolver el préstamo', why: `Debes ${Math.round(me.debt.amount)} y los intereses corren.`, gain: { economy: 0.6 }, risk: 0, orders: [{ type: 'repay' }] });
  return out;
}

function space(v: View): Choice[] {
  const me = v.me, out: Choice[] = [], us = mineOf(v), go = (u: UnitView, body: string, gain: Partial<Record<Aim, number>>, why: string, extra: object = {}) => { if (whyNot(me, u.kind, body) === null) out.push({ id: `go:${u.kind}:${body}`, topic: 'space', text: `Enviar ${low(UNITS[u.kind].name)} a ${BODIES[body]!.name}`, why, gain, risk: 0.05, orders: [{ type: 'mission', unit: u.id, body, ...extra }] }); };
  const first = (k: UnitKind) => us.find(u => u.kind === k), sat = first('satellite'), sites = Object.values(v.sites), own = sites.filter(x => x.owner === v.you);
  if (sat) for (const inclination of [55, 97]) out.push({ id: `sat:${inclination}`, topic: 'space', text: `Lanzar un satélite a ${inclination === 97 ? 'órbita polar' : 'órbita media'}`, why: inclination === 97 ? 'Pasa por todo el planeta.' : 'Vigila las zonas más pobladas.', gain: { space: 1, intrigue: inclination === 97 ? 0.35 : 0.3 }, risk: 0, orders: [{ type: 'launchSatellite', unit: sat.id, inclination }] });
  const probe = first('probe'), onWay = (b: string) => Object.values(v.missions).some(m => m.owner === v.you && m.body === b);
  if (probe) for (const b of ['moon', 'mars', 'venus', 'mercury', 'europa', 'ceres', 'titan', 'bennu']) if (BODIES[b] && !me.campaign[b] && !onWay(b)) go(probe, b, { space: b === 'mars' || b === 'moon' ? 1 : 0.85, science: 0.4 }, 'Explorarlo da 90 de ciencia y abre su expedición.');
  const cap = first('capsule'); if (cap) go(cap, 'orbit', { space: 1, science: 0.3 }, 'Un vuelo tripulado es un hito y da ciencia.');
  const core = first('stationCore'); if (core && !own.some(x => x.body === 'orbit')) go(core, 'orbit', { space: 1.1 }, 'La estación da ciencia cada hora.');
  const lander = first('lander'); if (lander) for (const [lat, lon, name] of [[-84, 20, 'polo sur'], [8, 15, 'ecuador']] as const) { if (whyNot(me, 'lander', 'moon') === null && !onWay('moon')) out.push({ id: `moon:${lat}`, topic: 'space', text: `Fundar una base lunar en el ${name}`, why: lat < -80 ? 'En el polo hay hielo, que acelera todo lo espacial.' : 'Terreno llano y cerca de la Tierra.', gain: { space: lat < -80 ? 1.3 : 1.1, economy: 0.3 }, risk: 0.05, orders: [{ type: 'mission', unit: lander.id, body: 'moon', lat: lat + own.length * 1.5, lon }] }); }
  const miner = first('miner'); if (miner) for (const b of ['eros', 'bennu', 'apophis']) if (!onWay(b)) go(miner, b, { space: 0.9, economy: 0.6 }, 'Vuelve cargada de materiales.');
  const ship = first('colonyShip'); if (ship) for (const b of ['mars', 'ceres', 'europa']) if (!sites.some(x => x.body === b) && !onWay(b)) go(ship, b, { space: 1.2, economy: 0.2 }, 'Una base más allá de la Luna.');
  for (const x of own) if (x.queue.length === 0) for (const m of ['habitat', 'lab', 'mine'] as SiteModuleKind[]) if (x.modules[m] < SITE_MODULES[m].max && (m === 'habitat' || x.modules[m] < x.modules.habitat) && afford(v, SITE_MODULES[m].cost, 200)) out.push({ id: `site:${x.id}:${m}`, topic: 'space', text: `Ampliar ${BODIES[x.body]!.name}: ${low(SITE_MODULES[m].name)}`, why: `${SITE_MODULES[m].about} Nivel actual: ${x.modules[m]}.`, gain: m === 'lab' ? { space: 0.4, science: 0.7 } : m === 'mine' ? { space: 0.4, economy: 0.6 } : { space: 0.6 }, risk: 0.3 * wealth(v, SITE_MODULES[m].cost), orders: [{ type: 'siteBuild', site: x.id, module: m }] });
  return out;
}

function spying(v: View, a: Atlas): Choice[] {
  const me = v.me, n = me.network, out: Choice[] = [], money = me.stock.money, now = v.now, foe = v.rival;
  if (!foe || modeOf(v).war === 'never') return out;
  if (n.agents.length < MAX_AGENTS && money > AGENT_COST + 300) out.push({ id: 'recruit', topic: 'spy', text: 'Reclutar a un agente', why: `Tienes ${n.agents.length} de ${MAX_AGENTS}.`, gain: { intrigue: 0.9 / (1 + n.agents.length * 0.5) }, risk: 0.3 * (AGENT_COST / money), orders: [{ type: 'recruit' }] });
  const ctx = { state: { ...v, players: v.you === 0 ? [me, foe] : [foe, me] } as never };
  for (const g of n.agents) {
    if (g.op || g.arriveAt > now) continue;
    if (v.defector && g.country !== v.defector.country) out.push({ id: `send:${g.id}:defector`, topic: 'spy', text: `Mandar a ${g.name} a por ${v.defector.name}`, why: 'Quien llegue antes se lleva un estudio completo.', gain: { intrigue: 0.6, science: 0.8 }, risk: 0.1, orders: [{ type: 'assign', agent: g.id, country: v.defector.country }] });
    if (g.country === me.home && n.agents.length > 1 && g.cover > 55 || (g.country === me.home && n.agents.length === 1)) out.push({ id: `send:${g.id}`, topic: 'spy', text: `Infiltrar a ${g.name} en ${a.nation[foe.home]!.name}`, why: `Cobertura ${Math.round(g.cover)} %, destreza ${g.skill} de 5.`, gain: { intrigue: 0.7 }, risk: 0.2, orders: [{ type: 'assign', agent: g.id, country: foe.home }] });
    for (const k of Object.keys(OPS) as OpKind[]) if (opBlocked(ctx, me, g, k) === null) { const p = visibleChance(g, k); out.push({ id: `op:${g.id}:${k}`, topic: 'spy', text: `${g.name}: ${low(OPS[k].name)}`, why: `${OPS[k].about} Opciones: ${pct(p)}.`, gain: scaled(({ sabotage: { intrigue: 0.6, aggression: 0.5 }, steal: { intrigue: 0.6, science: 1 }, riot: { intrigue: 0.6, aggression: 0.5 }, embezzle: { intrigue: 0.6, economy: 0.7 }, wiretap: { intrigue: v.intel ? 0 : 0.8 }, extract: { intrigue: 0.8, science: 1.4 } } as Record<OpKind, Partial<Record<Aim, number>>>)[k], 0.5 + p * 0.6), risk: (1 - p) * 0.6, orders: [{ type: 'operate', agent: g.id, op: k }] }); }
  }
  if (money > CYBER_COST + 500 && n.cyberAt <= now && v.countries[foe.home]!.owner === foe.slot && !isDown({ network: { outages: [] } } as never, foe.home, 'industry', now)) out.push({ id: 'cyber:industry', topic: 'spy', text: `Ciberataque a la industria de ${a.nation[foe.home]!.name}`, why: 'Cinco horas sin fábricas. Cada intento enseña al rival a defenderse.', gain: { intrigue: 0.5, aggression: 0.5 }, risk: 0.35, orders: [{ type: 'cyber', kind: 'industry', country: foe.home }] });
  return out;
}

/** Decisiones que solo existen en algunos modos. */
function special(v: View, a: Atlas): Choice[] {
  const ar = v.arena, out: Choice[] = [], foe = v.rival;
  if (ar.until !== null && !ar.deal && foe) {
    out.push({ id: 'vault:share', topic: 'diplomacy', text: 'Repartir el botín', why: `Si ${foe.name} también reparte, ganáis los dos. Si no, lo pierdes todo.`, gain: { influence: 1.5 }, risk: 0.1, orders: [{ type: 'vault', deal: 'share' }] });
    out.push({ id: 'vault:take', topic: 'diplomacy', text: 'Quedarse el botín', why: `Ganas tú sola si ${foe.name} reparte. Si los dos hacéis lo mismo, nadie gana.`, gain: { aggression: 0.9, economy: 0.5 }, risk: 0.6, orders: [{ type: 'vault', deal: 'take' }] });
  }
  if (ar.hideout && foe && ar.moveAt <= v.now && v.me.stock.money > HIDE_COST + 150) {
    const mine = a.nations.filter(n => v.countries[n.id]!.owner === v.you && n.id !== ar.hideout), danger = (n: Nation) => Object.values(v.units).filter(u => u.owner !== v.you && distanceKm(u.pos, n.capital) < 800).length, now = danger(a.nation[ar.hideout]!), home = ar.hideout === v.me.home;
    for (const n of mine.sort((x, y) => danger(x) - danger(y) || distanceKm(y.capital, a.nation[foe.home]!.capital) - distanceKm(x.capital, a.nation[foe.home]!.capital)).slice(0, 4)) out.push({ id: `hide:${n.id}`, topic: 'diplomacy', text: `Esconder el Gobierno en ${n.name}`, why: `${home ? 'Ahora está en tu país de origen, el primer sitio donde mirará. ' : ''}Enemigos cerca del escondite: ${now}; cerca de ${n.name}: ${danger(n)}.`, gain: { security: (home ? 0.9 : 0.1) + Math.max(0, now - danger(n)) * 0.3 }, risk: 0.1, orders: [{ type: 'hide', country: n.id }] });
  }
  return out;
}

/** Cuánto vale un lote en dinero, a precio de mercado. */
const worth = (v: View, l: Lot) => l.amount * (l.resource === 'money' ? 1 : v.world.market[l.resource] ?? 1);
function dealing(v: View): Choice[] {
  const me = v.me, r = v.rival, t = v.table, out: Choice[] = []; if (!r || modeOf(v).war === 'never') return out;
  const o = t.offers[1 - v.you], ratio = me.productionShare / Math.max(1e-6, r.productionShare), compare = `Produces ${ratio.toFixed(1).replace('.', ',')} veces lo que tu rival`;
  if (o) {
    const yes = (why: string, gain: Choice['gain'], risk: number) => out.push({ id: `deal:yes:${o.until}`, topic: 'diplomacy', text: `Aceptar ${offerText(o)}`, why, gain, risk, orders: [{ type: 'accept' }] }), no = (why: string, k: number) => out.push({ id: `deal:no:${o.until}`, topic: 'diplomacy', text: `Rechazar ${offerText(o)}`, why, gain: { security: k, economy: k, influence: k }, risk: 0, orders: [{ type: 'decline' }] });
    const need = o.kind === 'swap' ? o.want : { resource: 'money' as const, amount: o.kind === 'treaty' ? o.bond : o.stake };
    if (me.stock[need.resource] < need.amount) no(`No tienes ${lotText(need)}.`, 1);
    else if (o.kind === 'swap') {
      const q = worth(v, o.give) / Math.max(1, worth(v, o.want)), short = me.stock[o.give.resource] < 60, left = me.stock[o.want.resource] - o.want.amount < 40, why = `A precio de mercado recibes ${q.toFixed(2).replace('.', ',')} por cada 1 que das${short ? ' y te falta lo que ofrece' : ''}${left ? ', pero te quedarías sin reservas' : ''}.`, good = q + (short ? 0.3 : 0) - (left ? 0.4 : 0);
      yes(why, { economy: Math.max(0, Math.min(2, 0.5 + (good - 1) * 2)), influence: 0.2 }, 0); no(why, good < 1 ? 0.7 : 0.1);
    } else if (o.kind === 'treaty') { const weak = ratio < 1; yes(`${compare}. ${weak ? 'Te conviene ganar tiempo.' : 'Un tratado te ata más a ti.'}`, { security: weak ? 0.6 + o.clauses.length * 0.2 : 0.35, influence: 0.3 }, weak ? 0 : 0.2); no(`${compare}.`, weak ? 0.1 : 0.35); }
    else { const mood = o.on === 'studies' ? (me.research ? 0.2 : -0.3) : ratio > 1 ? 0.3 : -0.2; yes(mood > 0 ? 'Crees llevar ventaja en lo que se apuesta.' : 'No llevas ventaja en lo que se apuesta.', { economy: 0.4 + mood, influence: 0.2 }, 0.3); no('Una apuesta a ciegas puede costar lo ahorrado.', 0.3 - mood / 2); }
  }
  const spare = (Object.keys(MARKET) as Resource[]).filter(x => me.stock[x] > 400).sort((a, b) => me.stock[b] - me.stock[a])[0], lack = (['metals', 'energy', 'food', 'rare'] as const).find(x => me.stock[x] < 25);
  if (t.offers[v.you] || v.now - t.last[v.you] < 18 * HOUR || v.now - v.startedAt < 12 * HOUR) return out;
  if (spare && lack && spare !== lack) { const give = { resource: spare, amount: 100 }, want = { resource: lack, amount: Math.max(5, Math.round((worth(v, give) * 0.9) / worth(v, { resource: lack, amount: 1 }))) }; out.push({ id: 'deal:swap', topic: 'diplomacy', text: `Proponer un trueque: ${lotText(give)} por ${lotText(want)}`, why: `Te sobra uno (${Math.round(me.stock[spare])}) y te falta el otro (${Math.round(me.stock[lack])}).`, gain: { economy: 0.7 }, risk: 0.1, orders: [{ type: 'propose', offer: { kind: 'swap', give, want } }] }); }
  if (!t.treaty && ratio < 0.75 && me.stock.money > 600) out.push({ id: 'deal:treaty', topic: 'diplomacy', text: 'Proponer un tratado: capitales a salvo y sin misiles', why: `${compare}: necesitas tiempo.`, gain: { security: 0.8, influence: 0.2 }, risk: 0.1, orders: [{ type: 'propose', offer: { kind: 'treaty', clauses: ['capitals', 'missiles'], bond: 300 } }] });
  return out;
}
/** Romper un tratado se puede, pero la jugada carga con lo que cuesta. */
function honor(v: View, a: Atlas, list: Choice[]): Choice[] {
  const t = v.table.treaty, r = v.rival; if (!t || !r) return list;
  const owner = (m: Command) => a.nations.find(n => Math.abs(n.capital.lat - Number(m.lat)) < 0.01 && Math.abs(n.capital.lon - Number(m.lon)) < 0.01 && v.countries[n.id]!.owner === r.slot) ? r.slot : -1;
  return list.map(c => { const k = c.orders.map(m => clauseAgainst(v, r, m, owner)).find(Boolean); return k ? { ...c, risk: c.risk + 0.5 + t.bond / 1500, why: `${c.why} Rompe el tratado (${CLAUSES[k].name.toLowerCase()}) y cuesta ${t.bond} de fianza.` } : c; });
}

function defense(v: View): Choice[] {
  const me = v.me, out: Choice[] = [], us = mineOf(v), coop = modeOf(v).war === 'never';
  for (const t of v.threats) for (const k of Object.keys(DEFENDERS) as UnitKind[]) {
    const u = us.find(x => x.kind === k), away = (t.at - v.now) / HOUR, mine = v.countries[t.target.country]?.owner === v.you;
    if (!u || (t.kind === 'asteroid' && (away < DEFENDERS[k]!.hours || (k !== 'impactor' && away > 3)))) continue;
    out.push({ id: `deflect:${t.id}:${k}`, topic: 'defense', text: `Disparar ${low(UNITS[k].name)} contra ${t.name}`, why: `${t.kind === 'asteroid' ? `Impacta en ${Math.round(away)} horas` : 'Está atacando'} y le queda un ${pct(t.hp / t.maxHp)} de resistencia.`, gain: { security: mine || coop ? 1.8 : 0.3, influence: 0.25 }, risk: 0.05, orders: [{ type: 'deflect', unit: u.id, threat: t.id }] });
  }
  if (v.storm && v.now < v.storm.from && !me.shelter && (v.storm.from - v.now) / HOUR < 2 && Object.values(v.satellites).some(s => s.owner === v.you)) out.push({ id: 'shelter', topic: 'defense', text: 'Poner la red en modo seguro', why: 'La tormenta solar llega en menos de dos horas y hay satélites en órbita.', gain: { security: 0.9, space: 0.6 }, risk: 0, orders: [{ type: 'shelter', on: true }] });
  if (me.shelter && !v.storm) out.push({ id: 'unshelter', topic: 'defense', text: 'Quitar el modo seguro', why: 'La tormenta ya ha pasado.', gain: { economy: 1 }, risk: 0, orders: [{ type: 'shelter', on: false }] });
  if (v.sentinel.done < SENTINEL_STEPS && afford(v, SENTINEL_COST, coop ? 100 : 1500)) out.push({ id: 'sentinel', topic: 'defense', text: 'Pagar una pieza del escudo Centinela', why: `Van ${v.sentinel.done} de ${SENTINEL_STEPS}. Terminado, protege a todo el planeta.`, gain: { security: coop ? 1.1 : 0.25, influence: 0.25 }, risk: 0.3 * wealth(v, SENTINEL_COST), orders: [{ type: 'contribute' }] });
  return out;
}

/** Durante un asalto: a dónde van los pelotones y qué apoyo se pide. */
export function tacticalChoices(v: View): Choice[] {
  const t = v.tactical;
  if (!t || t.winner !== null) return [];
  const out: Choice[] = [], mine = t.squads.filter(s => s.side === v.you && s.hp > 0 && !s.held), foes = t.squads.filter(s => s.side !== v.you && s.hp > 0), attack = t.attacker === v.you;
  if (!mine.length) return out;
  const held = t.squads.find(s => s.held), vip = t.squads.find(s => s.kind === 'vip' && !s.held && s.side === v.you);
  const goals = held && attack ? [{ name: 'la persona retenida', x: Math.round(held.x), y: Math.round(held.y) }] : t.points.filter(p => (attack ? p.owner !== v.you : true)).filter(p => t.goal !== 'palace' || p === t.points[2]);
  for (const p of goals) { const close = mine.reduce((s, q) => s + Math.hypot(q.x - p.x, q.y - p.y), 0) / mine.length, enemies = foes.filter(f => Math.hypot(f.x - p.x, f.y - p.y) < 5).length; out.push({ id: `squads:${p.x}:${p.y}`, topic: 'tactics', text: `${attack ? 'Avanzar hacia' : 'Concentrarse en'} ${p.name}`, why: `Distancia media de ${close.toFixed(0)} casillas y ${enemies} ${enemies === 1 ? 'pelotón enemigo' : 'pelotones enemigos'} cerca.`, gain: { expansion: attack ? 1 - close / 60 : 0.2, security: attack ? 0 : 0.5 + enemies * 0.3 - close / 60 }, risk: attack ? Math.max(0, enemies - mine.length * 0.5) * 0.12 : 0.1, orders: [{ type: 'squads', ids: mine.filter(s => s.kind !== 'vip').map(s => s.id), x: p.x, y: p.y }] }); }
  if (vip) out.push({ id: 'vip', topic: 'tactics', text: 'Sacar a la persona liberada', why: 'Ganas en cuanto salga por el lado izquierdo.', gain: { expansion: 2 }, risk: 0.1, orders: [{ type: 'squads', ids: [vip.id], x: 0, y: Math.round(vip.y) }] });
  if (t.elapsed >= t.ready[v.you].barrage) { const best = foes.map(f => ({ f, n: foes.filter(o => Math.hypot(o.x - f.x, o.y - f.y) < 2.5).length, own: mine.filter(o => Math.hypot(o.x - f.x, o.y - f.y) < 3.5).length })).sort((x, y) => y.n - y.own * 1.5 - (x.n - x.own * 1.5))[0]; if (best && best.n > best.own) out.push({ id: 'barrage', topic: 'tactics', text: `Pedir artillería sobre ${best.n} ${best.n === 1 ? 'pelotón' : 'pelotones'}`, why: best.own ? `Hay ${best.own} propios cerca.` : 'No hay ningún pelotón propio cerca.', gain: { aggression: 0.6 + best.n * 0.3 }, risk: best.own * 0.5, orders: [{ type: 'support', kind: 'barrage', x: Math.round(best.f.x), y: Math.round(best.f.y) }] }); }
  if (!t.moon && t.drops[v.you] > 0 && t.elapsed >= t.ready[v.you].heli) { const s = mine.find(q => t.heights[Math.round(q.y) * t.w + Math.round(q.x)] === 0); if (s) out.push({ id: 'heli', topic: 'tactics', text: 'Pedir refuerzos en helicóptero', why: `Quedan ${mine.length} pelotones propios y ${foes.length} enemigos.`, gain: { expansion: 0.7, security: 0.7 }, risk: 0, orders: [{ type: 'support', kind: 'heli', x: Math.round(s.x), y: Math.round(s.y) }] }); }
  return out;
}

/** Todas las jugadas razonables que ve un jugador ahora mismo. Solo usa su propia vista: nada de trampas. */
export function choicesOf(v: View, a: Atlas): Choice[] {
  if (v.phase !== 'playing') return [];
  if (v.tactical) return tacticalChoices(v);
  return honor(v, a, [...dealing(v), ...special(v, a), ...defense(v), ...war(v, a), ...studies(v), ...building(v, a), ...diplomacy(v, a), ...world(v), ...space(v), ...spying(v, a)]);
}
/** Cifras con las que se decide, para acompañar cada decisión. */
export function facts(v: View): Record<string, number> {
  const own = Object.values(v.countries).filter(c => c.owner === v.you).length, foe = Object.values(v.countries).filter(c => c.owner === 1 - v.you).length, units = mineOf(v);
  return { hora: Math.round((v.now - v.startedAt) / HOUR), dinero: Math.round(v.me.stock.money), ingresos: Math.round(v.me.income.money), ciencia: Math.round(v.me.science), produccion: Math.round(v.me.productionShare * 1000) / 10, produccionRival: Math.round((v.rival?.productionShare ?? 0) * 1000) / 10, paises: own, paisesRival: foe, fuerza: Math.round(landForce(v, units)), enemigosVistos: Object.values(v.units).length - units.length, puntos: Math.round(v.me.score * 10) / 10, puntosRival: Math.round((v.rival?.score ?? 0) * 10) / 10 };
}
