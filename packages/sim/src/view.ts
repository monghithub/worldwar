import type { Game } from './engine.ts';
import type { Convoy, CountryState, GameEvent, GameState, Mission, Missile, Player, Satellite, Scan, Site, Slot, Threat, Unit } from './types.ts';
import { modeOf } from './modes.ts';
import { worldFor } from './politics.ts';
import { looksReal } from './spies.ts';
import type { History } from './history.ts';
import { signalFor, tracks, type Deep, type SignalView } from './deep.ts';
import { lockFor, teamFor, type LockView, type TeamView } from './team.ts';
import { pilotFor, type PilotView } from './pilot.ts';
import { perilsFor, threatFor } from './perils.ts';
import { embassyReport } from './tradecraft.ts';
import type { Resource } from './catalog.ts';
import { fieldFor } from './field.ts';
import { mindsFor } from './mind/mind.ts';
import { arenaFor } from './arena.ts';
import { bourseFor } from './bourse.ts';
import { planetFor } from './planet.ts';
import { tacticalFor } from './tactical.ts';
import { TURN } from './rules.ts';
import { detected } from './threats.ts';
import { distanceKm } from './geo.ts';
import { routePosition } from './nav.ts';

export type PublicPlayer = Pick<Player, 'slot' | 'name' | 'color' | 'home' | 'flag' | 'ready' | 'connected' | 'speedVote' | 'capitalHold' | 'productionShare' | 'stats' | 'score' | 'milestones' | 'wantsPact'>;
/** Los campos de detalle solo viajan si el país está a la vista. */
export type CountryView = Pick<CountryState, 'owner' | 'ally' | 'occupation' | 'since'> & Partial<Pick<CountryState, 'ruin' | 'garrison' | 'unrest' | 'buildings' | 'queue'>> & { attitude: number; cooldown: number };
export type UnitView = Omit<Unit, 'replanAt'>;

export type Head = Pick<GameState, 'code' | 'phase' | 'now' | 'startedAt' | 'speed' | 'mode' | 'balanced' | 'pace' | 'tension' | 'tactical' | 'result' | 'storm' | 'craters' | 'sentinel' | 'wave' | 'integrity' | 'nextThreat' | 'world' | 'calls' | 'pings' | 'pact' | 'fronts' | 'doom' | 'wonders' | 'ice' | 'mars' | 'rules' | 'swap' | 'occupied' | 'daily' | 'turn' | 'planet' | 'perils'> & { deep: { comet: Slot | -1; free: Deep['free']; signal: SignalView | null } } & {
  /** Piezas del arca rival: una obra así no se esconde. */
  rivalArk: number; pilot: PilotView; team: TeamView; table: GameState['table']; edge: [number, number]; rewinds: number; arena: ReturnType<typeof arenaFor>; robots: GameState['robots']; minds: ReturnType<typeof mindsFor>; field: ReturnType<typeof fieldFor>; bourse: ReturnType<typeof bourseFor>; cartels: (Resource | null)[]; defector: GameState['defector']; /** Cómo ve cada país con embajada mía al rival. */ reports: Record<string, number>;
  /** Solo al terminar. */
  history: Pick<History, 'samples' | 'moves' | 'log'> | null; rivalObjectives: Player['affairs']['objectives'] | null;
  /** Comunicaciones pinchadas del rival. */
  intel: (Pick<Player, 'stock' | 'income' | 'research' | 'science'> & { until: number }) | null;
  threats: (Omit<Threat, 'warned' | 'lock'> & { lockView?: LockView })[];
  you: Slot; me: Player; rival: PublicPlayer | null; events: GameEvent[]; scans: Scan[]; blockades: { mine: string[]; theirs: string[] };
};
export type Collections = {
  countries: Record<string, CountryView>; units: Record<string, UnitView>; missiles: Record<string, Missile>;
  satellites: Record<string, Satellite>; sites: Record<string, Site>; missions: Record<string, Mission>; convoys: Record<string, Convoy>;
};
export type View = Head & Collections;
export const COLLECTIONS = ['countries', 'units', 'missiles', 'satellites', 'sites', 'missions', 'convoys'] as const;

/** Lo que un jugador puede saber. Es la única salida de datos hacia su navegador. */
export function viewFor(g: Game, slot: Slot): View {
  const s = g.state, me = s.players[slot]!, r = s.players[1 - slot as Slot];
  const over = s.phase === 'ended', tapped = !!me.network && me.network.wiretapUntil > s.now;
  const countries: Collections['countries'] = {}, units: Collections['units'] = {}, missiles: Collections['missiles'] = {}, satellites: Collections['satellites'] = {}, sites: Collections['sites'] = {}, missions: Collections['missions'] = {}, convoys = s.convoys;
  for (const n of g.nations) {
    const c = s.countries[n.id]!, mine = c.owner === slot;
    const v: CountryView = { owner: c.owner, ally: c.ally, occupation: c.occupation, since: c.since, attitude: Math.round(c.attitude[slot]), cooldown: c.cooldown[slot] };
    if (s.phase !== 'lobby' && (mine || over || g.seesPoint(slot, n.capital))) { v.garrison = Math.round(c.garrison); v.unrest = Math.round(c.unrest); v.buildings = c.buildings; }
    if (c.ruin) v.ruin = Math.ceil(c.ruin * 50) / 50;
    if (mine) v.queue = c.queue;
    countries[n.id] = v;
  }
  for (const u of Object.values(s.units)) if (over || g.sees(slot, u)) {
    const { replanAt: _, ...v } = u;
    if (v.xp) v.xp = Math.floor(v.xp);
    if (v.supply !== undefined) { if (u.owner === slot || over) v.supply = Math.round(v.supply); else delete v.supply; }
    // Del rival se ve dónde está y hacia dónde va ahora, no su destino ni sus órdenes ni su carga
    if (u.owner !== slot && !over && looksReal(g, slot, u)) { v.kind = 'armor'; v.hp = 190 * u.size; }
    units[u.id] = u.owner === slot || over ? v : { ...v, order: tapped ? v.order : null, fuel: 0, route: v.route && nextLeg(v.route, s.now) };
  }
  for (const m of Object.values(s.missiles)) missiles[m.id] = m; // un lanzamiento lo detecta todo el mundo
  for (const x of Object.values(s.satellites)) satellites[x.id] = x.owner === slot ? x : { ...x, scanReadyAt: 0 };
  const orbit = over || Object.values(s.satellites).some(x => x.owner === slot) || Object.values(s.sites).some(x => x.owner === slot);
  for (const x of Object.values(s.sites)) if (x.owner === slot || orbit || x.body !== 'moon') sites[x.id] = x.owner === slot ? x : { ...x, queue: [] };
  const traffic = tracks(s, slot);
  for (const m of Object.values(s.missions)) if (m.owner === slot || over) missions[m.id] = m; else if (m.trouble || traffic) { const { escort: _, ...x } = m; missions[m.id] = { ...x, site: '', strength: 0 }; }
  return {
    code: s.code, phase: s.phase, now: s.now, startedAt: s.startedAt, speed: s.turn && s.speed ? (s.turn.left > 0 ? TURN.speed : 0) : s.speed, mode: s.mode, balanced: s.balanced, pace: s.pace, tension: Math.round(s.tension), tactical: s.tactical && tacticalFor(s.tactical, slot), result: s.result, you: slot, me,
    rival: r ? { slot: r.slot, name: r.name, color: r.color, home: r.home, flag: r.flag, ready: r.ready, connected: r.connected, speedVote: r.speedVote, capitalHold: r.capitalHold, productionShare: r.productionShare, score: r.score, milestones: r.milestones, wantsPact: r.wantsPact, stats: over ? r.stats : { ...r.stats, built: 0, studied: 0, launched: 0 } } : null,
    events: s.events.filter(e => e.to === -1 || e.to === slot).slice(-40), scans: s.scans.filter(x => x.owner === slot),
    blockades: { mine: s.phase === 'lobby' ? [] : g.blockades(slot), theirs: s.phase === 'lobby' ? [] : g.blockades((1 - slot) as Slot) },
    intel: tapped && r ? { until: me.network.wiretapUntil, stock: r.stock, income: r.income, research: r.research, science: r.science } : null, calls: s.calls, pings: s.pings, doom: s.doom, wonders: s.wonders, ice: s.ice, mars: s.mars, planet: planetFor(s.planet, slot), perils: perilsFor(s.perils, slot), deep: { comet: s.deep.comet, free: s.deep.free, signal: signalFor(g, g.player(slot)) }, rules: s.rules, swap: s.swap, occupied: s.occupied, daily: s.daily, turn: s.turn && { ...s.turn, left: Math.round(s.turn.left * 10) / 10, wait: Math.ceil(s.turn.wait) }, rivalArk: r?.ark.parts ?? 0, field: fieldFor(g, slot), arena: arenaFor(s, slot), team: teamFor(g, slot), table: s.table, pilot: pilotFor(g, slot), edge: s.edge, rewinds: s.rewinds, robots: s.robots, minds: mindsFor(s), bourse: bourseFor(s.bourse, slot), cartels: s.players.map(p => p?.cartel ?? null), defector: s.defector, reports: me.network && s.phase !== 'lobby' ? embassyReport(s, me) : {}, fronts: s.fronts.map(f => ({ ...f, lat: Math.round(f.lat * 20) / 20, lon: Math.round(f.lon * 20) / 20 })), pact: s.pact,
    history: over ? { samples: s.history.samples, moves: s.history.moves, log: s.history.log } : null, rivalObjectives: over && r ? r.affairs.objectives : null,
    world: worldFor(s.world, slot, over),
    threats: s.threats.filter(t => detected(g, slot, t)).map(t => { const { warned: _, lock: __, ...x } = t, k = lockFor(g, slot, t); return { ...threatFor(x as Threat, slot), ...(k ? { lockView: k } : {}) }; }), storm: s.storm, craters: s.craters, sentinel: s.sentinel, wave: s.wave, integrity: Math.ceil(s.integrity),
    nextThreat: modeOf(s).war === 'never' && s.phase === 'playing' ? Math.ceil(s.nextThreat * 4) / 4 : 0,
    countries, units, missiles, satellites, sites, missions, convoys,
  };
}

/** Tramo corto por delante de una unidad enemiga: basta para animarla sin revelar su destino. */
function nextLeg(r: NonNullable<Unit['route']>, now: number): Unit['route'] {
  const ahead = Math.min(r.times[r.times.length - 1]!, now + 600_000);
  const a = routePosition(r, now), b = routePosition(r, ahead);
  return ahead <= now || distanceKm(a, b) < 0.01 ? null : { points: [a, b], times: [now, ahead] };
}

export type Delta = { head: Head; set: { [K in keyof Collections]?: Collections[K] }; gone: { [K in keyof Collections]?: string[] }; full: boolean };

/** Codifica solo lo que ha cambiado desde el último envío a ese jugador. */
export class DeltaEncoder {
  private readonly last = new Map<string, string>();
  encode(v: View): Delta {
    const { countries, units, missiles, satellites, sites, missions, convoys, ...head } = v;
    const all = { countries, units, missiles, satellites, sites, missions, convoys }, full = this.last.size === 0;
    const out: Delta = { head, set: {}, gone: {}, full };
    const seen = new Set<string>();
    for (const k of COLLECTIONS) for (const [id, x] of Object.entries(all[k])) {
      const key = `${k}/${id}`, json = JSON.stringify(x);
      seen.add(key);
      if (this.last.get(key) === json) continue;
      this.last.set(key, json);
      ((out.set as Record<string, Record<string, unknown>>)[k] ??= {})[id] = x;
    }
    for (const key of this.last.keys()) if (!seen.has(key)) {
      const [k, id] = key.split('/') as [keyof Collections, string];
      (out.gone[k] ??= []).push(id);
      this.last.delete(key);
    }
    return out;
  }
}
export function applyDelta(prev: View | null, d: Delta): View {
  const next = { ...d.head } as View;
  for (const k of COLLECTIONS) {
    const base: Record<string, unknown> = d.full || !prev ? {} : { ...prev[k] };
    for (const id of d.gone[k] ?? []) delete base[id];
    (next as unknown as Record<string, unknown>)[k] = Object.assign(base, d.set[k]);
  }
  return next;
}
