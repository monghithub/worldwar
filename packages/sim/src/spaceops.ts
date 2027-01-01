import { addMaterial } from './bourse.ts';
import { BODIES } from './bodies.ts';
import { RESOURCES, TECHS, type Cost, type Resource, type SiteModuleKind, type UnitKind } from './catalog.ts';
import { effectOf, HOUR, own, point, TRUCE, type Command, type Game } from './engine.ts';
import { LANDING } from './pilot.ts';
import { cometPhoto } from './deep.ts';
import { breach } from './deals.ts';
import { beginMoonAssault } from './frontier.ts';
import { distanceKm } from './geo.ts';
import { atWar } from './modes.ts';
import { nextRandom } from './rng.ts';
import { travelHours } from './space.ts';
import type { Mission, Player, Site, Slot } from './types.ts';

/** Naves que se envían a una misión y qué hacen. */
export const CRAFT: Partial<Record<UnitKind, { action: string }>> = {
  probe: { action: 'Enviar sonda' }, miner: { action: 'Enviar nave minera' }, capsule: { action: 'Lanzar tripulación' }, stationCore: { action: 'Poner en órbita' },
  lander: { action: 'Fundar una base' }, colonyShip: { action: 'Enviar colonos' }, spaceMarines: { action: 'Asaltar' },
};
const MOON_RATIO = 0.2727;
export const CREW_PER_HABITAT = 2;
const FLIGHT_HOURS = 12;

/** ¿Por qué no puede ir esta nave a ese cuerpo? null si puede. La interfaz usa la misma función para ofrecer destinos. */
export function whyNot(p: Player, kind: UnitKind, body: string): string | null {
  const b = BODIES[body];
  if (!b) return 'Destino no válido';
  const tech = kind === 'probe' ? 'probes' : kind === 'capsule' ? 'crewed' : kind === 'miner' ? 'asteroidMining' : b.tech;
  if (!p.techs[tech]) return `Antes hay que investigar «${TECHS[tech]!.name}»`;
  switch (kind) {
    case 'probe': return b.kind === 'star' || b.kind === 'orbit' ? 'Una sonda no llega ahí' : (p.campaign[body] ?? 0) > 0 ? 'Ya lo has explorado' : null;
    case 'miner': return b.cargo ? null : 'Las naves mineras trabajan en asteroides y planetas enanos';
    case 'capsule': case 'stationCore': return b.kind === 'orbit' ? null : 'Solo llega a la órbita terrestre';
    case 'lander': return b.kind === 'moon' ? null : 'Esa nave solo llega a la Luna';
    case 'spaceMarines': return b.kind === 'moon' || b.kind === 'orbit' ? null : 'Esa nave solo llega a la Luna y a la órbita terrestre';
    case 'colonyShip': return b.noBase ? 'Demasiado pequeño para una base' : b.kind === 'orbit' ? 'La estación se construye con su propio módulo' : null;
    default: return 'Nave no válida';
  }
}

export function launchMission(g: Game, p: Player, m: Command): string | null {
  const s = g.state, u = own(s.units, m.unit), body = own(BODIES, m.body), id = m.body as string, at = point(m), site = own(s.sites, m.site);
  if (!u || u.owner !== p.slot || !CRAFT[u.kind]) return 'Nave no válida';
  if (!body) return 'Destino no válido';
  const no = whyNot(p, u.kind, id);
  if (no) return no;
  const single = body.kind !== 'moon';
  let kind: Mission['kind'];
  if (u.kind === 'probe' || u.kind === 'miner') {
    kind = u.kind === 'probe' ? 'probe' : 'mine';
    if (kind === 'probe' && Object.values(s.missions).some(x => x.owner === p.slot && x.kind === 'probe' && x.body === id)) return 'Ya hay una sonda de camino';
  } else if (u.kind === 'capsule') {
    const st = stationOf(g, p.slot);
    if (st && (st.crew ?? 0) + 2 > st.modules.habitat * CREW_PER_HABITAT) return 'No hay sitio en la estación: amplía el hábitat o trae de vuelta a la tripulación';
    kind = st ? 'crew' : 'flight';
  } else if (site) {
    if (site.body !== id) return 'Esa base está en otro lugar';
    if (site.owner === p.slot) kind = 'reinforce';
    else if (u.kind !== 'spaceMarines') return 'Para atacar una base hace falta un asalto espacial';
    else if (!atWar(s)) return TRUCE;
    else kind = 'assault';
  } else {
    if (u.kind === 'spaceMarines') return 'Elige una base espacial como objetivo';
    if (!at && !single) return 'Elige dónde aterrizar';
    if (body.kind === 'orbit' ? stationOf(g, p.slot) : Object.values(s.sites).some(x => x.body === id && (single || distanceKm(x, at!) * MOON_RATIO < 100))) return body.kind === 'orbit' ? 'Ya tienes una estación en órbita' : 'Ese lugar ya está ocupado';
    kind = 'found';
  }
  const trip = travelHours(id, s.now, effectOf(p, 'spaceSpeed'));
  const hours = kind === 'mine' ? trip * 2 + 8 : kind === 'flight' ? FLIGHT_HOURS : trip;
  const dest = site ?? at ?? { lat: 0, lon: 0 }, mid = g.id('n');
  s.missions[mid] = { id: mid, owner: p.slot, kind, body: id, ...(site ? { site: site.id } : {}), lat: dest.lat, lon: dest.lon, strength: u.hp, from: u.pos, departAt: s.now, arriveAt: s.now + hours * HOUR };
  delete s.units[u.id];
  p.stats.launched++;
  g.emit(p.slot, 'info', `${LAUNCH[kind]}: ${body.name}, ${Math.round(hours)} horas de juego`);
  if (kind === 'assault') breach(g, p.slot, 'bases');
  return null;
}
const LAUNCH: Record<Mission['kind'], string> = { found: 'Nave en camino', reinforce: 'Refuerzos en camino', assault: 'Asalto en camino', probe: 'Sonda en camino', mine: 'Nave minera en camino', flight: 'Vuelo tripulado', crew: 'Tripulación en camino', hunt: 'Corsario en camino' };

export const stationOf = (g: Pick<Game, 'state'>, slot: Slot): Site | undefined => Object.values(g.state.sites).find(x => x.body === 'orbit' && x.owner === slot);
const gain = (p: Player, c: Cost, k = 1) => { for (const [r, v] of Object.entries(c) as [Resource, number][]) p.stock[r] += v * k; };
/** Conocimiento repentino: avanza el estudio en curso o se guarda para el siguiente. */
export function insight(p: Player, amount: number): void { if (p.research) p.research.done += amount; else p.insight += amount; }

export function arrive(g: Game, m: Mission): void {
  const s = g.state, body = BODIES[m.body]!, p = g.player(m.owner), home = g.nation[p.home]!.capital;
  switch (m.kind) {
    case 'probe': if (!p.campaign[m.body]) { p.campaign[m.body] = 1; insight(p, 90); if (m.body === 'encke') cometPhoto(g, p); g.emit(m.owner, 'good', `La sonda llega a ${body.name}: +90 de ciencia`); } return;
    case 'mine': {
      const k = 1 + effectOf(p, 'siteOutput');
      gain(p, body.cargo!, k); p.cargo[m.body] = (p.cargo[m.body] ?? 0) + 1; addMaterial(p, m.body, 2);
      g.emit(m.owner, 'good', `Cargamento de ${body.name}: ${(Object.entries(body.cargo!) as [Resource, number][]).map(([r, v]) => `+${Math.round(v * k)} ${RESOURCES[r].name.toLowerCase()}`).join(', ')}`);
      return;
    }
    case 'flight': p.flights++; insight(p, 80); g.emit(m.owner, 'good', `La cápsula ameriza tras ${FLIGHT_HOURS / 1.5} órbitas: +80 de ciencia`, home); return;
    case 'crew': {
      const st = stationOf(g, m.owner);
      p.flights++;
      if (!st) { insight(p, 40); g.emit(m.owner, 'info', 'Sin estación donde acoplarse, la tripulación vuelve a casa', home); return; }
      st.crew = (st.crew ?? 0) + 2; st.crewSince ??= s.now;
      g.emit(m.owner, 'good', `Acoplamiento completado: ${st.crew} astronautas en la estación`);
      g.economy(); return;
    }
  }
  const single = body.kind !== 'moon';
  const target = (m.site && s.sites[m.site]) || (body.kind === 'orbit' ? stationOf(g, m.owner) : Object.values(s.sites).find(x => x.body === m.body && (single || distanceKm(x, m) * MOON_RATIO < 100)));
  if (!target) {
    if (m.kind === 'assault') { g.emit(m.owner, 'info', 'El asalto no encontró la base enemiga'); return; }
    const id = g.id('b'), name = body.kind === 'orbit' ? 'Estación orbital' : body.kind === 'moon' ? `Base lunar ${id.slice(1)}` : `Base ${body.name}`;
    s.sites[id] = { id, owner: m.owner, body: m.body, name, lat: m.lat, lon: m.lon, hp: LANDING[m.grade ?? 1].hp, modules: { habitat: 1, mine: m.grade === 3 ? 2 : 1, lab: 0, defense: 0, driver: 0 }, queue: [], foundedAt: s.now };
    g.emit(m.owner, 'good', body.kind === 'orbit' ? 'La estación orbital está operativa' : `Base fundada en ${body.name}`);
    if (single) g.emit((1 - m.owner) as Slot, 'info', `${p.name} ${body.kind === 'orbit' ? 'tiene una estación orbital' : `ha colonizado ${body.name}`}`);
    g.economy();
    return;
  }
  if (target.owner === m.owner) { target.hp += m.strength * LANDING[m.grade ?? 1].k; g.emit(m.owner, 'good', `Reforzada: ${target.name}`); return; }
  if (m.kind !== 'assault') { g.emit(m.owner, 'bad', `${body.name} ya estaba ocupado: la misión se ha perdido`); return; }
  if (m.body === 'moon') { beginMoonAssault(g, m.owner, target, m.strength); return; }
  const foe = target.owner, defense = g.siteDefense(target);
  if (m.strength > defense) {
    target.owner = m.owner; target.hp = Math.max(30, m.strength - defense); target.queue = []; target.modules.defense = 0; delete target.crew; delete target.crewSince;
    g.emit(m.owner, 'good', `Has tomado: ${target.name}`); g.emit(foe, 'bad', `Has perdido: ${target.name}`);
    g.economy();
  } else {
    target.hp = Math.max(20, target.hp - m.strength * 0.5);
    g.emit(m.owner, 'bad', `Asalto fracasado: ${target.name}`); g.emit(foe, 'good', `Asalto rechazado: ${target.name}`);
  }
}

/** Trae a la tripulación de vuelta: cuanto más tiempo en órbita, más se aprende. */
export function crewReturn(g: Game, p: Player): string | null {
  const st = stationOf(g, p.slot);
  if (!st?.crew) return 'No hay nadie en la estación';
  const hours = (g.state.now - st.crewSince!) / HOUR, science = Math.round(Math.min(240, 20 + hours * 2.5) * (st.crew / 2));
  insight(p, science);
  g.emit(p.slot, 'good', `${st.crew} astronautas vuelven tras ${Math.round(hours)} horas en órbita: +${science} de ciencia`, g.nation[p.home]!.capital);
  delete st.crew; delete st.crewSince;
  g.economy();
  return null;
}

/** Paso de expedición alcanzado en un cuerpo: 0 nada, 1 sonda, 2 desembarco, 3 objetivo singular. */
function reached(g: Game, p: Player, id: string): boolean {
  const e = BODIES[id]!.expedition!, step = p.campaign[id] ?? 0, sites = Object.values(g.state.sites).filter(x => x.owner === p.slot && x.body === id);
  if (step === 1) return sites.length > 0 || (p.cargo[id] ?? 0) > 0;
  if (step !== 2) return false;
  if ('cargo' in e.need) return (p.cargo[id] ?? 0) >= e.need.cargo;
  return sites.some(x => (Object.entries(e.need) as [SiteModuleKind, number][]).every(([k, n]) => x.modules[k] >= n));
}
export const STEP_REWARD: Cost = { money: 400, rare: 30 };
export function stepSpace(g: Game, dt: number): void {
  for (const p of g.state.players as Player[]) {
    if (p.insight > 0 && p.research) { p.research.done += p.insight; p.insight = 0; }
    for (const id in p.campaign) {
      if (!reached(g, p, id)) continue;
      const e = BODIES[id]!.expedition!, step = ++p.campaign[id]!;
      if (step === 2) { gain(p, STEP_REWARD); insight(p, 60); g.emit(p.slot, 'good', `Expedición a ${BODIES[id]!.name}: desembarco completado, +400 dinero, +30 tierras raras, +60 ciencia`); continue; }
      // El descubrimiento es una tecnología más: aplica sus efectos y se puede combinar en proyectos
      const key = `exp:${id}`;
      p.projects[key] = { id: key, name: e.discovery, from: [key, key], level: 0, cost: 400, effects: e.effects };
      p.techs[key] = true; p.stats.studied++;
      g.emit(p.slot, 'good', `${e.discovery}. ${e.find}`);
      g.economy();
    }
    const st = stationOf(g, p.slot);
    if (st?.crew) {
      p.stock.food = Math.max(0, p.stock.food - st.crew * 0.6 * dt);
      if (p.stock.food === 0) { g.emit(p.slot, 'bad', 'Sin alimentos para la estación: la tripulación regresa'); crewReturn(g, p); }
    }
  }
  // Basura espacial: de vez en cuando un satélite viejo se pierde
  for (const x of Object.values(g.state.satellites)) if ((g.state.now - x.launchedAt) / HOUR > 120 && nextRandom(g.state) < 0.0015 * dt) { delete g.state.satellites[x.id]; g.emit(x.owner, 'bad', 'Un fragmento de basura espacial ha destruido uno de tus satélites'); }
}
