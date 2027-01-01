import type { Cost, Effects } from './catalog.ts';
import { HOUR, powerOf, type Command, type Game } from './engine.ts';
import { grantEffect, revokeEffect } from './frontier.ts';
import { modeOf } from './modes.ts';
import { paceOf } from './rules.ts';
import { nextRandom } from './rng.ts';
import type { GameState, Nation, Player, Slot } from './types.ts';

export type Planet = {
  blocs: Record<string, Slot | -1>;
  feud: { a: string; b: string; until: number; help: [Record<string, number>, Record<string, number>] } | null; nextFeud: number;
  plague: { name: string; sick: Record<string, number>; until: number; cure: [number, number]; vaccine: Slot | -1; fate: 'open' | 'sold' | null; immune: [boolean, boolean] } | null; nextPlague: number;
  heat: number; warned: number;
  games: { host: string; until: number; bids: [number | null, number | null] } | null; nextGames: number; medals: [number, number];
};
export const freshPlanet = (): Planet => ({ blocs: {}, feud: null, nextFeud: 20, plague: null, nextPlague: 55, heat: 1.3, warned: 0, games: null, nextGames: 32, medals: [0, 0] });

// ───────── Bloques regionales ─────────
export const BLOC_SHARE = 0.6;
export const BLOCS: Record<string, { name: string; members: string[]; effects: Effects }> = {
  nordic: { name: 'Países nórdicos', members: ['NOR', 'SWE', 'FIN', 'DNK', 'ISL'], effects: { order: 0.5, science: 0.1 } },
  westEurope: { name: 'Europa occidental', members: ['FRA', 'DEU', 'NLD', 'BEL', 'GBR', 'ITA', 'AUT', 'CHE'], effects: { money: 0.2, diplomacy: 0.1 } },
  eastEurope: { name: 'Europa del Este', members: ['POL', 'UKR', 'ROU', 'HUN', 'CZE', 'SVK', 'BGR', 'BLR'], effects: { landArmor: 0.12, food: 0.15 } },
  mediterranean: { name: 'Mediterráneo', members: ['ESP', 'PRT', 'MAR', 'DZA', 'TUN', 'LBY', 'EGY', 'GRC', 'TUR'], effects: { seaSpeed: 0.2, food: 0.15 } },
  gulf: { name: 'Golfo Pérsico', members: ['SAU', 'ARE', 'QAT', 'KWT', 'OMN', 'BHR', 'IRQ', 'IRN'], effects: { energy: 0.5 } },
  steppe: { name: 'Asia central', members: ['KAZ', 'UZB', 'TKM', 'KGZ', 'TJK', 'MNG', 'AFG'], effects: { uranium: 0.4, landSpeed: 0.15 } },
  southAsia: { name: 'Sur de Asia', members: ['IND', 'PAK', 'BGD', 'LKA', 'NPL', 'BTN', 'MMR'], effects: { production: 0.08 } },
  eastAsia: { name: 'Extremo Oriente', members: ['CHN', 'JPN', 'KOR', 'PRK', 'TWN'], effects: { buildSpeed: 0.25, rare: 0.15 } },
  southeastAsia: { name: 'Sudeste asiático', members: ['IDN', 'MYS', 'SGP', 'THA', 'VNM', 'PHL', 'KHM', 'LAO'], effects: { money: 0.12, seaAttack: 0.12 } },
  westAfrica: { name: 'África occidental', members: ['NGA', 'GHA', 'CIV', 'SEN', 'MLI', 'BFA', 'NER'], effects: { rare: 0.25, food: 0.1 } },
  southAfrica: { name: 'África austral', members: ['ZAF', 'NAM', 'BWA', 'ZWE', 'ZMB', 'MOZ', 'AGO'], effects: { metals: 0.25, rare: 0.15 } },
  southAmerica: { name: 'Sudamérica', members: ['BRA', 'ARG', 'CHL', 'URY', 'PRY', 'BOL', 'PER', 'COL'], effects: { food: 0.3, metals: 0.1 } },
  centralAmerica: { name: 'México, Centroamérica y Caribe', members: ['MEX', 'GTM', 'CUB', 'PAN', 'HND', 'NIC', 'CRI', 'DOM'], effects: { seaSpeed: 0.1, money: 0.1 } },
  oceania: { name: 'Oceanía', members: ['AUS', 'NZL', 'PNG', 'FJI'], effects: { uranium: 0.2, vision: 0.15 } },
};
export const blocNeed = (id: string) => Math.ceil(BLOCS[id]!.members.length * BLOC_SHARE);
export const blocCount = (friendly: (id: string) => boolean, id: string) => BLOCS[id]!.members.filter(friendly).length;
function blocs(g: Game): void {
  const q = g.state.planet;
  for (const [id, b] of Object.entries(BLOCS)) {
    const has = ([0, 1] as const).map(k => blocCount(c => g.friendly(k, c), id)), need = blocNeed(id), now: Slot | -1 = has[0]! >= need ? 0 : has[1]! >= need ? 1 : -1, was = q.blocs[id] ?? -1;
    if (now === was) continue;
    if (was !== -1) revokeEffect(g, g.player(was), `bloc:${id}`);
    if (now === -1) delete q.blocs[id]; else { q.blocs[id] = now; grantEffect(g, g.player(now), `bloc:${id}`, b.name, b.effects); g.emit(-1, 'info', `${g.player(now).name} domina un bloque regional: ${b.name}`); }
    if (now === -1 && was !== -1) g.emit(was, 'bad', `Pierdes el bloque regional: ${b.name}`);
  }
}

// ───────── Guerras entre neutrales ─────────
export const HELP_COST = 200, FEUD_H = 16;
function feud(g: Game): void {
  const s = g.state, q = s.planet, f = q.feud, free = (id: string) => s.countries[id]!.owner === -1;
  if (!f) {
    const a = g.nations.filter(n => n.playable && free(n.id) && s.countries[n.id]!.ally === -1 && n.neighbors.some(free)), x = a[Math.floor(nextRandom(s) * a.length)], b = x && x.neighbors.filter(id => free(id) && g.nation[id]!.playable && s.countries[id]!.ally === -1).sort((i, j) => Math.abs(powerOf(g.nation[i]!) - powerOf(x)) - Math.abs(powerOf(g.nation[j]!) - powerOf(x)))[0];
    if (!x || !b) { q.nextFeud = 6; return; }
    q.feud = { a: x.id, b, until: s.now + FEUD_H * HOUR, help: [{}, {}] };
    g.emit(-1, 'bad', `Guerra entre vecinos: ${x.name} contra ${g.nation[b]!.name}`, x.capital); return;
  }
  const given = (id: string) => (f.help[0][id] ?? 0) + (f.help[1][id] ?? 0), power = (id: string) => (powerOf(g.nation[id]!) + 1) * (0.7 + nextRandom(s) * 0.6) * (1 + given(id) / 900);
  q.feud = null; q.nextFeud = 24 + nextRandom(s) * 16;
  if (!free(f.a) || !free(f.b)) { g.emit(-1, 'info', `La conquista pone fin a la guerra entre ${g.nation[f.a]!.name} y ${g.nation[f.b]!.name}`); return; }
  const [win, lose] = power(f.a) >= power(f.b) ? [f.a, f.b] : [f.b, f.a], w = s.countries[win]!, l = s.countries[lose]!;
  l.garrison *= 0.5; l.ruin = Math.min(0.9, (l.ruin ?? 0) + 0.15);
  for (const k of [0, 1] as const) {
    const pro = f.help[k][win] ?? 0, con = f.help[k][lose] ?? 0;
    if (pro) { w.attitude[k] = Math.min(100, w.attitude[k] + 25 + pro / 20); l.attitude[k] = Math.max(-100, l.attitude[k] - 20); g.emit(k, 'good', `${g.nation[win]!.name} no olvidará tu ayuda`, g.nation[win]!.capital); }
    if (con) { l.attitude[k] = Math.min(100, l.attitude[k] + 15); w.attitude[k] = Math.max(-100, w.attitude[k] - 20); }
  }
  g.emit(-1, 'info', `${g.nation[win]!.name} vence a ${g.nation[lose]!.name}`, g.nation[win]!.capital);
}

// ───────── Pandemia ─────────
export const CURE_COST: Cost = { money: 180, rare: 8 }, VACCINE_PRICE = 700, CURE_GOAL = 100;
export const curePower = (p: Pick<Player, 'science'>) => 12 + Math.min(23, p.science / 5);
const PLAGUES = ['gripe del desierto', 'fiebre de Kéops', 'virus Ártico', 'tos de los puertos', 'mal de altura', 'fiebre escarlatina B'];
/** Parte de la producción que se pierde en un país por la enfermedad. */
export function sickness(s: GameState, id: string): number {
  const q = s.planet.plague, o = s.countries[id]!.owner;
  return !q || (o !== -1 && q.immune[o]) ? 0 : 0.35 * (q.sick[id] ?? 0);
}
function plague(g: Game, dt: number): void {
  const s = g.state, q = s.planet, x = q.plague;
  if (!x) return;
  const safe = (id: string) => { const o = s.countries[id]!.owner; return o !== -1 && x.immune[o]; };
  for (const [id, v] of Object.entries(x.sick)) {
    if (safe(id)) { delete x.sick[id]; continue; }
    x.sick[id] = Math.min(1, v + 0.06 * dt);
    const near = g.nation[id]!.neighbors, to = nextRandom(s) < 0.85 && near.length ? near[Math.floor(nextRandom(s) * near.length)]! : g.nations[Math.floor(nextRandom(s) * g.nations.length)]!.id;
    if (v > 0.25 && nextRandom(s) < 0.13 * dt && x.sick[to] === undefined && !safe(to) && g.nation[to]?.playable) x.sick[to] = 0.05;
  }
  if (s.now >= x.until || !Object.keys(x.sick).length) { q.plague = null; q.nextPlague = 90 + nextRandom(s) * 40; g.emit(-1, 'good', `La ${x.name} remite`); }
}

// ───────── Clima ─────────
export const PLANT_COST: Cost = { money: 300, food: 40 };
/** Lo que el calentamiento quita a las cosechas. */
export const heatLoss = (heat: number) => Math.min(0.6, Math.max(0, heat - 2) * 0.3);
function climate(g: Game, dt: number): void {
  const s = g.state, q = s.planet; let smoke = 0;
  for (const n of g.held) { const c = s.countries[n.id]!; if (c.owner === -1) continue; // pudo sublevarse en este mismo paso
    smoke += (c.buildings.factory ?? 0) * (g.player(c.owner as Slot).techs.fusion ? 0.2 : 1) + (c.ruin ?? 0) * 2; }
  q.heat = Math.max(1, q.heat + (smoke * 0.00045 - 0.0015) * dt);
  const level = q.heat >= 3 ? 3 : q.heat >= 2.5 ? 2 : q.heat >= 2 ? 1 : 0;
  if (level > q.warned) g.emit(-1, 'bad', ['', 'El planeta ha superado los 2 grados: las cosechas empiezan a fallar', 'Dos grados y medio más: sequías en medio mundo', 'Tres grados más: el mar entra en las ciudades costeras'][level]!);
  q.warned = level;
}

// ───────── Juegos Mundiales ─────────
export const GAMES_H = 8, GAMES_TRUCE_H = 12;
function games(g: Game): void {
  const s = g.state, q = s.planet, x = q.games;
  if (!x) {
    const pool = g.nations.filter(n => n.playable && s.countries[n.id]!.owner === -1 && powerOf(n) > 1), n = pool[Math.floor(nextRandom(s) * pool.length)];
    if (!n) { q.nextGames = 12; return; }
    q.games = { host: n.id, until: s.now + GAMES_H * HOUR, bids: [null, null] };
    g.emit(-1, 'info', `${n.name} acoge los Juegos Mundiales. Preparad a vuestros deportistas: ${GAMES_H} horas`, n.capital); return;
  }
  q.games = null; q.nextGames = 60 + nextRandom(s) * 20;
  const medals = x.bids.map(b => Math.round(3 + Math.sqrt(b ?? 0) * (0.9 + nextRandom(s) * 0.5))) as [number, number], [a, b] = medals, best: Slot | -1 = a > b ? 0 : b > a ? 1 : -1;
  for (const c of Object.values(s.countries)) if (c.owner === -1) for (const k of [0, 1] as const) c.attitude[k] = Math.min(100, c.attitude[k] + (k === best ? 10 : x.bids[k] ? 3 : 0));
  for (const k of [0, 1] as const) { q.medals[k] += medals[k]; if (x.bids[k]) { const c = s.countries[x.host]!; c.attitude[k] = Math.min(100, c.attitude[k] + 20); } }
  g.emit(-1, 'good', `Medallero: ${g.player(0).name} ${a}, ${g.player(1).name} ${b}${best === -1 ? '' : `. El mundo aplaude a ${g.player(best).name}`}`, g.nation[x.host]!.capital);
  if (modeOf(s).war === 'always') { s.pact = { until: Math.max(s.pact?.until ?? 0, s.now + GAMES_TRUCE_H * HOUR) }; g.emit(-1, 'info', `Tregua olímpica: ${GAMES_TRUCE_H} horas sin combates`); }
}

export function stepPlanet(g: Game, dt: number): void {
  const s = g.state, q = s.planet, beat = (t: number) => Math.floor(t / (HOUR / 4));
  if (beat(s.now) !== beat(s.now - dt * HOUR)) blocs(g);
  if (q.feud ? s.now >= q.feud.until : (q.nextFeud -= dt * paceOf(s)) <= 0) feud(g);
  if (q.plague) plague(g, dt);
  else if ((q.nextPlague -= dt * paceOf(s)) <= 0) {
    const pool = g.nations.filter(n => n.playable && s.countries[n.id]!.owner === -1 && n.neighbors.length > 2), n = pool[Math.floor(nextRandom(s) * pool.length)];
    if (n) { q.plague = { name: PLAGUES[Math.floor(nextRandom(s) * PLAGUES.length)]!, sick: { [n.id]: 0.3 }, until: s.now + 60 * HOUR, cure: [0, 0], vaccine: -1, fate: null, immune: [false, false] }; g.emit(-1, 'bad', `Brote en ${n.name}: ${q.plague.name}`, n.capital); }
  }
  climate(g, dt);
  // En partidas cortas no hay tiempo para deportes; aliados y Juegos no necesitan tregua
  if (q.games ? s.now >= q.games.until : s.mode !== 'blitz' && (q.nextGames -= dt * paceOf(s)) <= 0) games(g);
}

export function planetCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, q = s.planet;
  switch (m.type) {
    case 'backFeud': {
      const id = String(m.country);
      if (!q.feud || (id !== q.feud.a && id !== q.feud.b)) return 'Ese país no está en guerra con un vecino';
      if (!g.pay(p, { money: HELP_COST })) return `Cuesta ${HELP_COST} de dinero`;
      q.feud.help[p.slot][id] = (q.feud.help[p.slot][id] ?? 0) + HELP_COST;
      return null;
    }
    case 'cure': {
      const x = q.plague;
      if (!x) return 'No hay ninguna epidemia';
      if (x.vaccine !== -1) return 'La vacuna ya existe';
      if (!g.pay(p, CURE_COST)) return 'No tienes recursos suficientes';
      x.cure[p.slot] = Math.min(CURE_GOAL, x.cure[p.slot] + curePower(p));
      if (x.cure[p.slot] >= CURE_GOAL) { x.vaccine = p.slot; x.immune[p.slot] = true; g.emit(-1, 'good', `${p.name} consigue la vacuna contra la ${x.name}`); }
      return null;
    }
    case 'vaccine': {
      const x = q.plague;
      if (!x || x.vaccine !== p.slot || x.fate) return 'No tienes una vacuna que repartir';
      if (m.share === true) { for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 14); x.fate = 'open'; x.immune = [true, true]; x.sick = {}; g.emit(-1, 'good', `${p.name} regala la vacuna al mundo`); }
      else { x.fate = 'sold'; p.stock.money += 1200; g.emit(-1, 'info', `${p.name} pone precio a la vacuna`); }
      g.economy(); return null;
    }
    case 'buyVaccine': {
      const x = q.plague;
      if (!x || x.fate !== 'sold' || x.immune[p.slot]) return 'No hay vacunas en venta';
      if (!g.pay(p, { money: VACCINE_PRICE })) return `Cuesta ${VACCINE_PRICE} de dinero`;
      g.player((1 - p.slot) as Slot).stock.money += VACCINE_PRICE; x.immune[p.slot] = true; g.economy(); return null;
    }
    case 'plantTrees':
      if (q.heat <= 1.2) return 'El clima ya está sano';
      if (!g.pay(p, PLANT_COST)) return 'No tienes recursos suficientes';
      q.heat = Math.max(1, q.heat - 0.06);
      for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 1);
      return null;
    case 'athletes': {
      if (!q.games) return 'No hay Juegos a la vista';
      if (q.games.bids[p.slot] !== null) return 'Tu equipo ya está inscrito';
      const amount = m.amount;
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 50 || amount > 3000) return 'Entre 50 y 3.000 de dinero';
      if (!g.pay(p, { money: Math.round(amount) })) return 'No tienes dinero suficiente';
      q.games.bids[p.slot] = Math.round(amount); return null;
    }
    default: return 'Orden desconocida';
  }
}
/** Lo que ve cada jugador: ni la apuesta deportiva ni los envíos de armas del rival. */
export function planetFor(q: Planet, slot: Slot): Planet {
  const only = <T,>(l: [T, T], blank: T): [T, T] => l.map((x, k) => (k === slot ? x : blank)) as [T, T];
  return { ...q, heat: Math.round(q.heat * 100) / 100, nextFeud: 0, nextPlague: 0, nextGames: 0, feud: q.feud && { ...q.feud, help: only(q.feud.help, {}) }, games: q.games && { ...q.games, bids: only(q.games.bids, null) },
    plague: q.plague && { ...q.plague, cure: q.plague.cure.map(Math.round) as [number, number], sick: Object.fromEntries(Object.entries(q.plague.sick).map(([k, v]) => [k, Math.ceil(v * 10) / 10])) } };
}
export const blocsOf = (n: Nation) => Object.entries(BLOCS).filter(([, b]) => b.members.includes(n.id));
