import { BUILDINGS, type Building } from './catalog.ts';
import { HOUR, own, type Command, type Game } from './engine.ts';
import { distanceKm, type LatLon } from './geo.ts';
import { atWar, modeOf } from './modes.ts';
import { nextRandom } from './rng.ts';
import type { GameState, Player, Slot, Unit } from './types.ts';

export type Battle = { name: string; lat: number; lon: number; at: number; losses: [number, number]; winner: Slot };
type Clash = { lat: number; lon: number; from: number; last: number; losses: [number, number] };
export type Field = {
  /** Partisanos por país ocupado, de 0 a 100. */
  rebels: Record<string, number>;
  /** Combates en curso y campos de batalla con nombre. */
  clashes: Clash[]; battles: Battle[];
  airlifts: [number, number];
};
export const freshField = (): Field => ({ rebels: {}, clashes: [], battles: [], airlifts: [0, 0] });

// ───────── Suministro ─────────
export const SUPPLY_KM = 700, CONVOY_KM = 350;
export const supplyOf = (u: Pick<Unit, 'supply'>) => u.supply ?? 100;
/** Por debajo de la mitad, la unidad pega cada vez menos; a cero, a la mitad de fuerza. */
export const supplyForce = (u: Pick<Unit, 'supply'>) => 0.5 + 0.5 * Math.min(1, supplyOf(u) / 50);
export function supplied(g: Game, u: Unit, depots: readonly LatLon[], carriers: readonly Unit[]): boolean {
  const land = g.countryAt(u.pos);
  return (!!land && g.friendly(u.owner, land)) || depots.some(p => distanceKm(p, u.pos) < SUPPLY_KM) || carriers.some(c => c.owner === u.owner && distanceKm(c.pos, u.pos) < CONVOY_KM);
}
function feed(g: Game, dt: number): void {
  const s = g.state, units = Object.values(s.units), carriers = units.filter(u => !u.carrier && (u.kind === 'sealift' || u.kind === 'airlift'));
  for (const k of [0, 1] as const) {
    const depots = g.nations.filter(n => g.friendly(k, n.id)).flatMap(n => n.port ? [n.capital, n.port] : [n.capital]);
    for (const u of units) {
      if (u.owner !== k || u.carrier || g.stats(u).domain !== 'land') continue;
      const was = supplyOf(u);
      if (supplied(g, u, depots, carriers)) { if (u.supply !== undefined && (u.supply += 20 * dt) >= 100) delete u.supply; continue; }
      u.supply = Math.max(0, was - 4 * dt);
      if (was >= 30 && u.supply < 30) g.emit(k, 'bad', `Sin suministros: ${g.label(u)}. Acerca un transporte o abre una ruta`, u.pos);
      if (u.supply === 0) u.hp = Math.max(1, u.hp - g.stats(u).hp * u.size * 0.01 * dt);
    }
  }
}

// ───────── Flanqueo ─────────
const RAD = Math.PI / 180;
export const bearing = (a: LatLon, b: LatLon) => Math.atan2(Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD), Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD));
/** Ventaja por atacar desde lados distintos: nada hasta 90°, un 35 % con el enemigo entre dos fuegos. */
export function flank(target: LatLon, from: readonly LatLon[]): number {
  let widest = 0;
  const dirs = from.filter(p => distanceKm(p, target) > 5).map(p => bearing(target, p));
  for (let i = 0; i < dirs.length; i++) for (let j = i + 1; j < dirs.length; j++) { const d = Math.abs(dirs[i]! - dirs[j]!); widest = Math.max(widest, Math.min(d, 2 * Math.PI - d)); }
  return 0.35 * Math.max(0, Math.min(1, (widest / Math.PI - 0.5) / 0.4));
}

// ───────── Batallas ─────────
const CLASH_KM = 450, BATTLE_MIN = 260, MAX_BATTLES = 14;
export const MEMORY_KM = 400, MEMORY_BONUS = 0.12;
export function recordBlow(g: Game, at: LatLon, victim: Slot, damage: number): void {
  const f = g.state.field;
  let c = f.clashes.find(x => distanceKm(x, at) < CLASH_KM);
  if (!c) f.clashes.push((c = { lat: at.lat, lon: at.lon, from: g.state.now, last: 0, losses: [0, 0] }));
  c.last = g.state.now; c.losses[victim] += damage;
}
/** Quien ganó aquí pelea con más ánimo. */
export const memory = (s: GameState, u: Pick<Unit, 'owner' | 'pos'>) => s.field.battles.some(b => b.winner === u.owner && distanceKm(b, u.pos) < MEMORY_KM) ? MEMORY_BONUS : 0;
const ORDINAL = ['', 'Segunda ', 'Tercera ', 'Cuarta ', 'Quinta '];
function history(g: Game): void {
  const s = g.state, f = s.field;
  for (const c of [...f.clashes]) {
    if (s.now - c.last < 3 * HOUR) continue;
    f.clashes = f.clashes.filter(x => x !== c);
    if (c.losses[0] + c.losses[1] < BATTLE_MIN) continue;
    let near = g.nations[0]!; let km = Infinity;
    for (const n of g.nations) { const d = distanceKm(n.capital, c); if (d < km) { km = d; near = n; } }
    const place = km < 900 ? near.capital.name : g.countryAt(c) ? g.nation[g.countryAt(c)!]!.name : 'alta mar', again = f.battles.filter(b => b.name.endsWith(` de ${place}`)).length, winner = (c.losses[0] <= c.losses[1] ? 0 : 1) as Slot;
    const name = `${ORDINAL[Math.min(4, again)]}${again ? 'batalla' : 'Batalla'} de ${place}`;
    f.battles.push({ name, lat: c.lat, lon: c.lon, at: s.now, losses: [Math.round(c.losses[0]), Math.round(c.losses[1])], winner }); if (f.battles.length > MAX_BATTLES) f.battles.shift();
    for (const x of Object.values(s.countries)) if (x.owner === winner) x.unrest = Math.max(0, x.unrest - 8);
    g.emit(-1, 'info', `${name}: vence ${g.player(winner).name}. El lugar ya tiene su monumento`, c);
  }
}

// ───────── Guerrilla ─────────
export const ARM_COST = 220, SWEEP_COST = 160, REBEL_MAX = 100;
function guerrilla(g: Game, dt: number): void {
  const s = g.state, f = s.field, units = Object.values(s.units).filter(u => !u.carrier);
  for (const n of g.held) {
    const c = s.countries[n.id]!;
    if (c.owner === -1 || g.player(c.owner).home === n.id) { delete f.rebels[n.id]; continue; }
    const was = f.rebels[n.id] ?? 0;
    if (!was && c.unrest < 55) continue;
    const here = units.filter(u => u.owner === c.owner && g.stats(u).domain === 'land' && g.countryAt(u.pos) === n.id), troops = here.reduce((t, u) => t + u.size, 0);
    const now = Math.max(0, Math.min(REBEL_MAX, was + ((c.unrest - 45) / 15 - 0.9 * Math.min(4, troops)) * dt));
    if (now <= 0) { delete f.rebels[n.id]; continue; }
    f.rebels[n.id] = now;
    if (was < 25 && now >= 25) g.emit(c.owner, 'bad', `Partisanos en los montes de ${n.name}`, n.capital);
    if (now < 25 || nextRandom(s) > (now / 900) * dt) continue;
    const built = (Object.keys(c.buildings) as Building[]).filter(b => c.buildings[b]), b = built[Math.floor(nextRandom(s) * built.length)];
    if (here.length && nextRandom(s) < 0.5) { const u = here[Math.floor(nextRandom(s) * here.length)]!; u.hp = Math.max(1, u.hp * 0.8); g.emit(c.owner, 'bad', `Emboscada en ${n.name}: ${g.label(u)}`, u.pos); }
    else if (b) { c.buildings[b]!--; g.emit(c.owner, 'bad', `Los partisanos vuelan en ${n.name}: ${BUILDINGS[b].name}`, n.capital); g.economy(); }
    else { c.ruin = Math.min(0.8, (c.ruin ?? 0) + 0.08); g.emit(c.owner, 'bad', `Los partisanos cortan la luz en ${n.name}`, n.capital); }
    f.rebels[n.id] = now * 0.8;
  }
  for (const id of Object.keys(f.rebels)) if (s.countries[id]!.owner === -1) delete f.rebels[id];
}

// ───────── Evacuación ─────────
export const EVAC_COST = 150, EVAC_KM = 400, EVAC_REACH = 4000, EVAC_COOLDOWN_H = 10;
export function fieldCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, n = own(g.nation, m.country), c = n && s.countries[n.id]!, foe = (1 - p.slot) as Slot;
  if (!n || !c) return 'País no válido';
  switch (m.type) {
    case 'arm':
      if (modeOf(s).war === 'never' || !atWar(s)) return 'No estáis en guerra';
      if (c.owner !== foe || g.player(foe).home === n.id) return 'Solo en países ocupados por tu rival';
      if (c.unrest < 20) return 'Ahí nadie quiere levantarse en armas';
      if (!g.pay(p, { money: ARM_COST })) return `Cuesta ${ARM_COST} de dinero`;
      s.field.rebels[n.id] = Math.min(REBEL_MAX, (s.field.rebels[n.id] ?? 0) + 30);
      g.emit(p.slot, 'good', `Las armas han llegado a los partisanos de ${n.name}`, n.capital);
      return null;
    case 'sweep':
      if (c.owner !== p.slot || !s.field.rebels[n.id]) return 'Ahí no hay partisanos';
      if (!g.pay(p, { money: SWEEP_COST })) return `Cuesta ${SWEEP_COST} de dinero`;
      s.field.rebels[n.id] = Math.max(0, s.field.rebels[n.id]! - 45); c.unrest = Math.min(99, c.unrest + 8);
      return null;
    case 'evacuate': {
      if (s.now < s.field.airlifts[p.slot]) return 'Los aviones aún están repostando';
      if (s.tactical?.country === n.id) return 'Se combate en las calles: ya no se puede aterrizar';
      const all = Object.values(s.units), plane = all.find(u => u.owner === p.slot && u.kind === 'airlift' && !u.carrier && distanceKm(u.pos, n.capital) < EVAC_KM);
      if (!plane) return `Hace falta un transporte aéreo a menos de ${EVAC_KM} km`;
      const troops = all.filter(u => u.owner === p.slot && !u.carrier && g.stats(u).domain === 'land' && distanceKm(u.pos, n.capital) < EVAC_KM);
      if (!troops.length) return 'No hay tropas que sacar';
      const to = g.nations.filter(x => x.id !== n.id && s.countries[x.id]!.owner === p.slot).map(x => ({ x, km: distanceKm(x.capital, n.capital) })).sort((a, b) => a.km - b.km)[0];
      if (!to || to.km > EVAC_REACH) return 'No hay a dónde llevarlas';
      if (!g.pay(p, { money: EVAC_COST })) return `Cuesta ${EVAC_COST} de dinero`;
      for (const u of troops) { u.pos = { lat: to.x.capital.lat + (nextRandom(s) - 0.5) * 0.4, lon: to.x.capital.lon + (nextRandom(s) - 0.5) * 0.4 }; u.route = null; u.order = null; u.hp *= 0.92; }
      s.field.airlifts[p.slot] = s.now + EVAC_COOLDOWN_H * HOUR;
      g.emit(p.slot, 'good', `Puente aéreo: ${troops.length === 1 ? 'una unidad evacuada' : `${troops.length} unidades evacuadas`} de ${n.name} a ${to.x.name}`, to.x.capital);
      return null;
    }
    default: return 'Orden desconocida';
  }
}

export function stepField(g: Game, dt: number): void {
  const s = g.state, slot = (t: number) => Math.floor(t / (HOUR / 4));
  history(g); guerrilla(g, dt);
  // El suministro se revisa cada cuarto de hora: recorre todos los países amigos
  if (slot(s.now) !== slot(s.now - dt * HOUR)) feed(g, 0.25);
}
/** Cada jugador conoce los partisanos de sus propios países. */
export const fieldFor = (g: Game, slot: Slot): { rebels: Record<string, number>; battles: Battle[]; airliftAt: number } => ({ rebels: Object.fromEntries(Object.entries(g.state.field.rebels).filter(([id]) => g.state.countries[id]!.owner === slot).map(([id, v]) => [id, Math.round(v)])), battles: g.state.field.battles, airliftAt: g.state.field.airlifts[slot] });
