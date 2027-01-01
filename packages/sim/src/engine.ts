import {
  BUILDINGS, MAX_MODULES, MODULES, RESOURCES, RULES, SITE_MODULES, STRAITS, TECHS, UNITS, unitType,
  type Building, type Cost, type Domain, type EffectKey, type Effects, type Resource, type SiteModuleKind, type UnitKind, type UnitType,
} from './catalog.ts';
import { COLOR, parseFlag } from './flags.ts';
import { distanceKm, type LatLon, dot, normalize, toVector } from './geo.ts';
import { makeRoute, routeKm, routePosition, type GridData, NavGrid } from './nav.ts';
import { atWar, BALANCED_POWER, KEYS, modeOf, MODES, type ModeId } from './modes.ts';
import { checkMilestones } from './milestones.ts';
import { nextRandom } from './rng.ts';
import { BODIES } from './bodies.ts';
import { satelliteGroundPoint, stationPoint } from './space.ts';
import { dealObjectives, freshAffairs, freshWorld, law, politics, stepPolitics } from './politics.ts';
import { freshNetwork, phone, spyCommand, stepSpies } from './spies.ts';
import { detonate, jump, rankArmor, rankAttack, setDoctrine, stepWarfare, stormy, winterSpeed } from './warfare.ts';
import { freshHistory, record } from './history.ts';
import { economyCommand, overdue, stepEconomy } from './economy.ts';
import { defend, stepThreats, stormOn } from './threats.ts';
import { arrive, crewReturn, launchMission, stepSpace } from './spaceops.ts';
import { specialtyOf, type Specialty } from './specialties.ts';
import { DRIVER_INCOME, endMoonAssault, frontierCommand, stepFrontier } from './frontier.ts';
import { applyDaily, empireSlot, FREE_TO_WIN, hasRule, isOccupied, parseRules, settleDaily, setUpEmpire, TURN, turnHours, PACES, type Pace } from './rules.ts';
import { freshPlanet, heatLoss, planetCommand, sickness, stepPlanet } from './planet.ts';
import { freshPilot, pilotCommand, stepPilot } from './pilot.ts';
import { freshTeam, teamCommand } from './team.ts';
import { breach, clauseAgainst, dealCommand, freshTable, stepDeals } from './deals.ts';
import { colonyYield, deepCommand, freshDeep, huntEnds, stepDeep } from './deep.ts';
import { bourseCommand, freshBourse, stepBourse } from './bourse.ts';
import { EDGES } from './rules.ts';
import { arenaCommand, arenaTaken, freshArena, inTheater, setUpArena, stepArena } from './arena.ts';
import { fieldCommand, flank, freshField, memory, recordBlow, stepField, supplyForce } from './field.ts';
import { autopilot, seatRobot } from './mind/mind.ts';
import { isDown, tradecraft } from './tradecraft.ts';
import { blight, freshPerils, moonIncome, perilCommand, stepPerils } from './perils.ts';
import { besieger, command as commandOf, generalCommand, generalFalls, stepGenerals } from './generals.ts';
import { celestialAt } from './celestial.ts';
import { callSupport, createTactical, freshSupport, orderSquads, setGoal, stepTactical } from './tactical.ts';
import type { CountryState, Design, GameEvent, EndReason, GameState, Job, Nation, Player, Project, Site, Slot, Unit } from './types.ts';

export const HOUR = 3_600_000;
const MAX_STEP_H = 0.05;
const RES = Object.keys(RESOURCES) as Resource[];
const zeros = () => Object.fromEntries(RES.map(r => [r, 0])) as Record<Resource, number>;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export type UnitStats = { domain: Domain; speed: number; hp: number; attack: { land: number; air: number; sea: number }; range: number; vision: number; fuel: number; capacity: number; stealth: boolean };
export type Command = { type: string } & Record<string, unknown>;

/** Potencia económica: crece con la raíz del PIB para que ningún país lo decida todo. */
export const powerOf = (n: Nation) => 0.4 + Math.sqrt(n.gdp / 100_000);
export const garrisonMax = (n: Nation, c: Pick<CountryState, 'buildings'>, home: boolean, balanced = false) =>
  (home ? (balanced ? 480 : Math.max(420, 40 + powerOf(n) * 45)) : 40 + powerOf(n) * 45) * (1 + 0.5 * (c.buildings.fort ?? 0));
export const occupationHours = (n: Nation) => clamp(2 + (Math.log10(Math.max(100, n.area)) - 2) * 1.6, 2, 12);

/** Las mejoras que no salen de un laboratorio comparten mecánica con los estudios, pero no se combinan ni se listan. */
export const isStudy = (id: string) => !/^(doctrine|budget|ice|mars|contact|trophy)$|^(wonder|bloc|relic):/.test(id);
export function effectOf(p: Pick<Player, 'techs' | 'projects'>, key: EffectKey): number {
  let v = 0;
  for (const id in p.techs) v += (TECHS[id] ?? p.projects[id])?.effects[key] ?? 0;
  return v;
}
export function statsOf(p: Pick<Player, 'techs' | 'projects' | 'designs'>, kind: UnitKind, design?: string): UnitStats {
  const t = unitType(kind);
  const s: UnitStats = { domain: t.domain, speed: t.speed, hp: t.hp, attack: { ...t.attack }, range: t.range, vision: t.vision, fuel: t.fuel, capacity: t.capacity, stealth: !!t.stealth };
  const mods = design ? (p.designs[design]?.modules ?? []).map(m => MODULES[m]!) : [];
  const sum = (k: 'speed' | 'hp' | 'attack' | 'range' | 'vision' | 'fuel' | 'capacity') => 1 + mods.reduce((a, m) => a + (m[k] ?? 0), 0);
  const e = (k: EffectKey) => 1 + effectOf(p, k);
  const [atk, arm, spd] = t.domain === 'land' ? [e('landAttack'), e('landArmor'), e('landSpeed')] : t.domain === 'air' ? [e('airAttack'), e('airArmor'), e('airSpeed')]
    : t.domain === 'sea' ? [e('seaAttack'), e('seaArmor'), e('seaSpeed')] : [e('missileDamage'), 1, 1];
  s.speed *= sum('speed') * spd; s.hp *= sum('hp') * arm; s.range *= sum('range') * (t.domain === 'static' ? e('missileRange') : 1);
  s.vision *= sum('vision') * e('vision'); s.fuel *= sum('fuel') * e('airRange'); s.capacity = Math.floor(s.capacity * sum('capacity'));
  for (const d of ['land', 'air', 'sea'] as const) s.attack[d] *= sum('attack') * atk;
  s.stealth ||= mods.some(m => m.stealth);
  return s;
}
export function designCost(kind: UnitKind, modules: string[]): Cost {
  const cost: Cost = { ...unitType(kind).cost };
  for (const m of modules) for (const [r, v] of Object.entries(MODULES[m]!.cost) as [Resource, number][]) cost[r] = (cost[r] ?? 0) + v;
  return cost;
}
export const canAfford = (stock: Record<Resource, number>, cost: Cost) => (Object.entries(cost) as [Resource, number][]).every(([r, v]) => stock[r] >= v);

/** Un proyecto conjunto combina dos estudios terminados de ramas distintas en una tecnología nueva. */
export function projectFrom(p: Pick<Player, 'techs' | 'projects'>, a: string, b: string, name: string): Project | string {
  if ([a, b].some(x => !isStudy(x))) return 'Una doctrina o una obra no es un estudio';
  if (a === b || !Object.hasOwn(p.techs, a) || !Object.hasOwn(p.techs, b)) return 'Elige dos estudios terminados distintos';
  const ta = TECHS[a] ?? p.projects[a]!, tb = TECHS[b] ?? p.projects[b]!;
  const ba = TECHS[a]?.branch, bb = TECHS[b]?.branch;
  if (ba && ba === bb) return 'Los dos estudios deben ser de ramas distintas';
  const id = `x:${[a, b].sort().join('+')}`;
  if (p.projects[id]) return 'Ese proyecto ya existe';
  const level = Math.max(p.projects[a]?.level ?? 0, p.projects[b]?.level ?? 0) + 1;
  if (level > 3) return 'No se puede llevar más lejos esa línea de investigación';
  const effects: Effects = {};
  for (const t of [ta, tb]) for (const [k, v] of Object.entries(t.effects) as [EffectKey, number][]) effects[k] = Math.round(((effects[k] ?? 0) + v * 0.6) * 100) / 100;
  return { id, name, from: [a, b], level, cost: Math.round((ta.cost + tb.cost) * (0.7 + 0.3 * level)), effects };
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\p{C}<>]/gu, '').trim().slice(0, max) : '');
export const point = (m: Command): LatLon | null => (typeof m.lat === 'number' && typeof m.lon === 'number' && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180 ? { lat: m.lat, lon: m.lon } : null);
export const own = <T>(o: Record<string, T>, k: unknown): T | undefined => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined);

export const TRUCE = 'No estáis en guerra: no puedes atacar a tu rival';
const peace = (): Pick<GameState, 'threats' | 'nextThreat' | 'wave' | 'storm' | 'craters' | 'sentinel' | 'defended' | 'integrity'> => ({ threats: [], nextThreat: 36, wave: 0, storm: null, craters: [], sentinel: { done: 0, given: [0, 0] }, defended: [0, 0], integrity: 100 });
/** Completa partidas guardadas por versiones anteriores. */
function migrate(s: GameState): GameState {
  s.mode ??= 'conquest'; s.balanced ??= false; s.pace ??= 'normal'; s.tension ??= 0;
  for (const p of s.players) if (p) { p.score ??= 0; p.milestones ??= {}; p.campaign ??= {}; p.cargo ??= {}; p.flights ??= 0; p.insight ??= 0; p.shelter ??= false; if (!p.affairs) { p.affairs = freshAffairs(); } p.network = { ...freshNetwork(), ...p.network }; p.shares ??= {}; p.cartel ??= null; p.materials ??= {}; p.wantsPact ??= false; p.doctrine ??= null; p.deadHand ??= false; p.budget ??= { id: 'balanced', since: 0 }; p.debt ??= null; p.routes ??= []; p.generals ??= []; p.ark ??= { parts: 0, next: 0 }; }
  s.rules ??= []; s.turn ??= null; s.swap ??= false; s.occupied ??= []; s.daily ??= null; s.planet ??= freshPlanet(); s.deep ??= freshDeep(); s.perils ??= freshPerils(); s.defector ??= null; s.bourse ??= freshBourse(); s.field ??= freshField(); s.arena ??= freshArena(); s.edge ??= [1, 1]; s.pilot ??= freshPilot(); s.team ??= freshTeam(); s.table ??= freshTable(); s.rewinds ??= 0; s.robots ??= [null, null]; s.minds ??= [null, null]; s.nextDefector ??= 30;
  s.ice ??= -1; s.history.log ??= []; s.mars ??= { stage: 0, by: [0, 0], next: 0 }; for (const x of Object.values(s.sites)) x.modules.driver ??= 0;
  if (s.tactical) { s.tactical = { ...freshSupport(), ...s.tactical }; for (const r of s.tactical.ready) { r.heli ??= 0; r.mine ??= 0; } }
  s.convoys ??= {}; s.wonders ??= {};
  s.fronts ??= []; s.doom ??= 0; s.history ??= freshHistory();
  s.calls ??= []; s.pings ??= []; s.pact ??= null;
  s.world ??= freshWorld();
  for (const [k, v] of Object.entries(peace())) (s as unknown as Record<string, unknown>)[k] ??= v;
  return s;
}

/** Datos fijos del planeta: países y malla de rutas. */
export type World = { nations: Nation[]; grid: GridData | NavGrid };
export class Game {
  readonly nations: Nation[];
  readonly nation: Record<string, Nation>;
  readonly specialty: Record<string, Specialty>;
  readonly nav: NavGrid;
  state: GameState;
  private economyIn = 0;
  private readonly statCache = new Map<string, UnitStats>();

  constructor(data: World, state: GameState | { code: string; now: number; seed: number }) {
    this.nations = data.nations;
    this.nation = Object.fromEntries(data.nations.map(n => [n.id, n]));
    this.specialty = Object.fromEntries(data.nations.map(n => [n.id, specialtyOf(n.id, n.continent)]));
    this.nav = data.grid instanceof NavGrid ? data.grid : new NavGrid(data.grid);
    this.state = 'version' in state ? migrate(state) : this.fresh(state);
  }

  fresh({ code, now, seed }: { code: string; now: number; seed: number }): GameState {
    const s: GameState = { version: 1, code, phase: 'lobby', mode: 'conquest', balanced: false, pace: 'normal', tension: 0, ...peace(), world: freshWorld(), calls: [], pings: [], pact: null, fronts: [], doom: 0, history: freshHistory(), convoys: {}, wonders: {}, rules: [], turn: null, swap: false, occupied: [], daily: null, planet: freshPlanet(), deep: freshDeep(), perils: freshPerils(), bourse: freshBourse(), field: freshField(), arena: freshArena(), edge: [1, 1], rewinds: 0, pilot: freshPilot(), team: freshTeam(), table: freshTable(), robots: [null, null], minds: [null, null], defector: null, nextDefector: 30, ice: -1, mars: { stage: 0, by: [0, 0], next: 0 }, now, startedAt: now, speed: 1, seq: 0, random: seed | 0, players: [null, null], countries: {}, units: {}, missiles: {}, satellites: {}, scans: [], sites: {}, missions: {}, events: [], tactical: null, result: null };
    for (const n of this.nations) {
      const mood = () => Math.round(nextRandom(s) * 30 - 15);
      s.countries[n.id] = { owner: -1, ally: -1, since: now, garrison: garrisonMax(n, { buildings: {} }, false), unrest: 0, occupation: null, buildings: {}, queue: [], attitude: [mood(), mood()], cooldown: [0, 0], underAttackAt: 0 };
    }
    return s;
  }

  // ───────────────────────── Sala de espera ─────────────────────────

  addPlayer(name: string): Slot | null {
    const s = this.state, slot = s.players[0] === null ? 0 : s.players[1] === null ? 1 : null;
    if (slot === null || s.phase !== 'lobby') return null;
    s.players[slot] = {
      slot, name: text(name, 24) || `Jugador ${slot + 1}`, color: slot === 0 ? '#3d8bff' : '#ff5a4d', home: '', flag: { kind: 'country', iso: '' }, ready: false, connected: true,
      stock: { ...RULES.startStock }, income: zeros(), science: 0, productionShare: 0, techs: {}, research: null, researchQueue: [], projects: {}, designs: {}, speedVote: 1,
      stats: { built: 0, lost: 0, killed: 0, conquered: 0, launched: 0, studied: 0 }, capitalHold: 0, score: 0, milestones: {}, campaign: {}, cargo: {}, flights: 0, insight: 0, shelter: false, affairs: freshAffairs(), network: freshNetwork(), shares: {}, cartel: null, materials: {}, wantsPact: false, doctrine: null, deadHand: false, budget: { id: 'balanced', since: 0 }, debt: null, routes: [], generals: [], ark: { parts: 0, next: 0 },
    };
    if (s.daily) settleDaily(this, s.players[slot]!);
    return slot;
  }

  profile(p: Player, m: Command): string | null {
    const rival = this.state.players[1 - p.slot as Slot];
    if (m.name !== undefined) { const n = text(m.name, 24); if (!n) return 'Escribe un nombre'; p.name = n; }
    if (m.color !== undefined) {
      if (typeof m.color !== 'string' || !COLOR.test(m.color)) return 'Color no válido';
      if (rival && colorDistance(rival.color, m.color) < 60) return 'Demasiado parecido al color de tu rival';
      p.color = m.color.toLowerCase();
    }
    if (m.home !== undefined) {
      const n = own(this.nation, m.home);
      if (!n?.playable) return 'País no válido';
      if (this.state.daily && n.id !== p.home) return 'En el reto del día los países ya están asignados';
      if (rival?.home === n.id) return 'Tu rival ya ha elegido ese país';
      const wasDefault = p.flag.kind === 'country' && (p.flag.iso === '' || p.flag.iso === this.nation[p.home]?.iso);
      p.home = n.id;
      if (wasDefault) p.flag = { kind: 'country', iso: n.iso };
    }
    if (m.flag !== undefined) { const f = parseFlag(m.flag); if (!f) return 'Bandera no válida'; p.flag = f; }
    if (m.ready !== undefined) {
      if (m.ready === true && !p.home) return 'Elige tu país de origen';
      p.ready = m.ready === true;
    }
    if (this.state.players.every(q => q?.ready)) this.start();
    return null;
  }

  start(): void {
    const s = this.state;
    const mode = modeOf(s);
    s.phase = 'playing';
    s.nextThreat = mode.threats?.first ?? 1e9;
    dealObjectives(this);
    for (const p of s.players as Player[]) {
      const n = this.nation[p.home]!, c = s.countries[n.id]!;
      Object.assign(c, { owner: p.slot, ally: -1, unrest: 0, since: s.now - RULES.assimilationHours * HOUR });
      c.buildings = { factory: 1, university: 1, airbase: 1, radar: 1, fort: 1, ...(n.port ? { port: 1 } : {}) };
      c.garrison = this.garrison(n);
      for (const r of RES) p.stock[r] = RULES.startStock[r] * mode.stock;
      for (const t of mode.techs ?? []) p.techs[t] = true;
      for (let i = 0; i < (mode.extraUnits ?? 0); i++) this.spawn(p.slot, 'armor', n.id);
      for (const kind of ['infantry', 'infantry', 'armor', 'fighter', n.port ? 'sealift' : 'airlift'] as UnitKind[]) this.spawn(p.slot, kind, n.id);
    }
    if (mode.turns) s.turn = { n: 0, left: 0, wait: TURN.seconds, ready: [false, false] };
    if (s.mode === 'empire') setUpEmpire(this);
    setUpArena(this);
    if (hasRule(s, 'grounded')) for (const u of Object.values(s.units)) if (u.kind === 'fighter') { delete s.units[u.id]; this.spawn(u.owner, 'infantry', this.player(u.owner).home); }
    if (hasRule(s, 'armed')) for (const n of this.nations) s.countries[n.id]!.garrison = this.garrison(n);
    this.emit(-1, 'info', `${mode.name}. ${mode.goal}`);
    this.economy();
  }

  // ───────────────────────── Utilidades ─────────────────────────

  id(prefix: string): string { return `${prefix}${++this.state.seq}`; }
  player(slot: Slot): Player { return this.state.players[slot]!; }

  emit(to: GameEvent['to'], level: GameEvent['level'], message: string, at?: LatLon): void {
    const s = this.state;
    if (to === -1 && !/^(El Diario|La ONU vota)/.test(message)) s.world.wire.push(message);
    s.events.push({ id: ++s.seq, at: s.now, to, level, text: message, ...(at ? { lat: at.lat, lon: at.lon } : {}) });
    if (to === -1 && s.phase !== 'lobby' && s.now > s.startedAt && !/^(El Diario|La ONU vota|Victoria)/.test(message)) { const { log } = s.history; log.push({ h: (s.now - s.startedAt) / HOUR, text: message }); if (log.length > 400) s.history.log = log.filter((_, i) => i % 2 === 0); }
    if (s.events.length > 120) s.events.splice(0, s.events.length - 120);
  }

  stats(u: Pick<Unit, 'owner' | 'kind' | 'design'>): UnitStats {
    const quick = (this.quick[u.owner] ??= {}), name = u.design ?? u.kind, known = quick[name];
    if (known) return known;
    const p = this.player(u.owner), key = `${u.owner}|${u.kind}|${u.design ?? ''}|${Object.keys(p.techs).length}|${p.doctrine?.id ?? ''}|${p.budget.id}`;
    let v = this.statCache.get(key);
    if (!v) this.statCache.set(key, (v = statsOf(p, u.kind, u.design)));
    return (quick[name] = v);
  }

  /** Países con dueño al empezar el paso: evita recorrer los 211 en cada cálculo. */
  held: Nation[] = [];
  /** Tras cambiar mejoras de golpe, las cifras guardadas dejan de valer. */
  refresh(): void { this.statCache.clear(); this.quick = [null, null]; }
  /** Cifras ya resueltas de cada jugador. Se vacían en cada orden y en cada paso, por si han cambiado las mejoras. */
  private quick: [Record<string, UnitStats> | null, Record<string, UnitStats> | null] = [null, null];
  spawn(owner: Slot, kind: UnitKind, countryId: string, design?: string): Unit {
    this.quick = [null, null];
    const n = this.nation[countryId]!, t = unitType(kind), jitter = () => (nextRandom(this.state) - 0.5) * 0.7;
    let pos: LatLon = t.domain === 'sea' && n.port ? n.port : n.capital;
    const near = { lat: clamp(pos.lat + jitter(), -89, 89), lon: pos.lon + jitter() };
    if (t.domain === 'static' || t.domain === 'air' || this.nav.passable(this.nav.cellAt(near), t.domain === 'sea' ? 'sea' : 'land')) pos = near;
    const st = this.stats({ owner, kind, design });
    const u: Unit = { id: this.id('u'), owner, kind, ...(design ? { design } : {}), size: 1, hp: st.hp, fuel: st.fuel, pos: { lat: pos.lat, lon: pos.lon }, route: null, order: null, carrier: null, fightingUntil: 0, replanAt: 0 };
    this.state.units[u.id] = u;
    return u;
  }

  countryAt(p: LatLon): string | null { const i = this.nav.countryIndexAt(p); return i < 0 ? null : this.nations[i]!.id; }
  /** Guarnición máxima de un país según quién lo controla. */
  garrison(n: Nation): number {
    const c = this.state.countries[n.id]!, home = c.owner !== -1 && this.player(c.owner).home === n.id;
    return garrisonMax(n, c, home, this.state.balanced) * (hasRule(this.state, 'armed') ? 2 : 1);
  }
  friendly(slot: Slot, id: string): boolean { const c = this.state.countries[id]!; return c.owner === slot || (c.owner === -1 && c.ally === slot); }

  /** Punto de repostaje más próximo: territorio propio o aliado, o un portaaviones. */
  nearestBase(slot: Slot, p: LatLon): { pos: LatLon; km: number } | null {
    let best: { pos: LatLon; km: number } | null = null;
    const consider = (pos: LatLon, slack: number) => { const km = Math.max(0, distanceKm(p, pos) - slack); if (!best || km < best.km) best = { pos, km }; };
    for (const n of this.nations) if (this.friendly(slot, n.id)) consider(n.capital, RULES.refuelKm);
    for (const u of Object.values(this.state.units)) if (u.owner === slot && u.kind === 'carrier') consider(u.pos, 200);
    return best;
  }
  blockadesAgainst(slot: Slot): string[] {
    const units = Object.values(this.state.units), out: string[] = [];
    for (const [id, st] of Object.entries(STRAITS)) {
      const near = (u: Unit) => distanceKm(u.pos, st) < RULES.blockadeKm && this.stats(u).domain === 'sea' && this.stats(u).attack.sea > 0;
      if (units.some(u => u.owner !== slot && u.order?.kind === 'blockade' && u.order.strait === id && !u.route && near(u))
        && !units.some(u => u.owner === slot && near(u))) out.push(id);
    }
    return out;
  }
  blockades(slot: Slot): string[] { return this.blockadesAgainst((1 - slot) as Slot); }

  /** Fija el trayecto; devuelve el motivo si no es posible. */
  /** Ruta marítima que esquiva los estrechos cerrados a ese jugador. */
  seaPath(slot: Slot, from: LatLon, to: LatLon): LatLon[] | null {
    const shut = this.blockadesAgainst(slot).map(b => STRAITS[b]!);
    return this.nav.findPath(from, to, 'sea', c => { const p = this.nav.center(c); return shut.some(x => distanceKm(p, x) < RULES.blockadeKm); });
  }
  route(u: Unit, to: LatLon): string | null {
    const st = this.stats(u);
    if (st.domain === 'static') return 'Esa unidad no se desplaza';
    let points: LatLon[] | null;
    if (st.domain === 'air') {
      const base = this.nearestBase(u.owner, to), km = distanceKm(u.pos, to);
      if (!base || km + base.km > u.fuel) return `Fuera de alcance: necesita ${Math.round(km + (base?.km ?? 0))} km entre ida y regreso y le quedan ${Math.round(u.fuel)}`;
      points = [u.pos, to];
    } else {
      const shut = st.domain === 'sea' ? this.blockadesAgainst(u.owner).map(b => STRAITS[b]!) : [];
      const blocked = shut.length ? (c: number) => { const p = this.nav.center(c); return shut.some(x => distanceKm(p, x) < RULES.blockadeKm); } : undefined;
      points = this.nav.findPath(u.pos, to, st.domain === 'sea' ? 'sea' : 'land', blocked);
      if (!points) return st.domain === 'sea' ? 'No hay ruta marítima hasta ahí' : 'No hay ruta por tierra: usa un transporte';
    }
    u.route = routeKm(points) < 0.5 ? null : makeRoute(points, this.state.now, st.speed * (st.domain === 'land' ? Math.min(winterSpeed(u.pos, this.state.now, hasRule(this.state, 'winter')), winterSpeed(to, this.state.now, hasRule(this.state, 'winter'))) : 1));
    return null;
  }

  pay(p: Player, cost: Cost): boolean {
    if (!canAfford(p.stock, cost)) return false;
    for (const [r, v] of Object.entries(cost) as [Resource, number][]) p.stock[r] -= v;
    return true;
  }

  // ───────────────────────── Órdenes de los jugadores ─────────────────────────

  /** Aplica una orden. Devuelve null si se acepta o el motivo del rechazo. Los datos de red no son de fiar. */
  command(slot: Slot, m: Command): string | null {
    this.quick = [null, null];
    const s = this.state, p = s.players[slot];
    if (!p) return 'No estás en la partida';
    if (m.type === 'profile') return s.phase === 'lobby' ? this.profile(p, m) : 'La partida ya ha empezado';
    if (m.type === 'mode') {
      if (s.phase !== 'lobby') return 'La partida ya ha empezado';
      if (typeof m.mode !== 'string' || !Object.hasOwn(MODES, m.mode)) return 'Modo no válido';
      const balanced = typeof m.balanced === 'boolean' ? m.balanced : s.balanced, pace = m.pace === undefined ? s.pace : own(PACES, m.pace) ? (m.pace as Pace) : null;
      if (!pace) return 'Ritmo no válido';
      // Un cambio de reglas exige que los dos vuelvan a confirmar
      const rules = m.rules === undefined ? s.rules : parseRules(m.rules), swap = typeof m.swap === 'boolean' ? m.swap : s.swap;
      if (!rules) return 'Modificadores no válidos';
      if (m.mode !== s.mode || balanced !== s.balanced || pace !== s.pace || swap !== s.swap || rules.join() !== s.rules.join()) for (const q of s.players) if (q) q.ready = !!s.robots[q.slot] && s.robots[q.slot] !== 'console';
      s.mode = m.mode as ModeId; s.balanced = balanced; s.pace = pace; s.rules = rules; s.swap = swap; s.daily = null;
      return null;
    }
    if (m.type === 'daily') {
      if (s.phase !== 'lobby') return 'La partida ya ha empezado';
      applyDaily(this); for (const q of s.players) if (q && s.robots[q.slot] && s.robots[q.slot] !== 'console') q.ready = true; return null;
    }
    if (m.type === 'edge') {
      if (s.phase !== 'lobby') return 'La partida ya ha empezado';
      if ((m.slot !== 0 && m.slot !== 1) || !(EDGES as readonly unknown[]).includes(m.value)) return 'Ventaja no válida';
      if (s.edge[m.slot] !== m.value) for (const q of s.players) if (q) q.ready = !!s.robots[q.slot] && s.robots[q.slot] !== 'console';
      s.edge[m.slot] = m.value as number; return null;
    }
    if (m.type === 'robot') return seatRobot(this, slot, m);
    if (m.type === 'autopilot') return autopilot(this, slot, m);
    if (m.type === 'speed') {
      if (!(RULES.speeds as readonly unknown[]).includes(m.speed)) return 'Velocidad no válida';
      if (s.turn && (m.speed as number) > 1) return 'En este modo el ritmo lo marcan los turnos';
      p.speedVote = m.speed as number;
      return null;
    }
    if (m.type === 'endTurn') {
      if (!s.turn || s.phase !== 'playing') return 'Esta partida no va por turnos';
      if (s.turn.left > 0) return 'El turno ya está en marcha';
      s.turn.ready[slot] = m.on !== false; return null;
    }
    if (s.phase !== 'playing') return 'La partida no está en curso';
    if (m.type === 'surrender') { this.finish((1 - slot) as Slot, 'surrender'); return null; }
    if (m.type === 'squads') {
      if (!s.tactical) return 'No hay ningún asalto en curso';
      return Array.isArray(m.ids) && Number.isInteger(m.x) && Number.isInteger(m.y) && orderSquads(s.tactical, slot, m.ids as number[], m.x as number, m.y as number) ? null : 'Ahí hay un edificio';
    }
    if (m.type === 'support') return s.tactical ? callSupport(s.tactical, slot, String(m.kind), m.x as number, m.y as number) : 'No hay ningún asalto en curso';
    if (s.tactical) return 'Hay un asalto en curso';
    switch (m.type) {
      case 'move': case 'attack': case 'invade': case 'blockade': case 'retreat': case 'stop': return this.pledged(p, m, () => this.orderUnits(slot, m));
      case 'merge': return this.merge(slot, m);
      case 'split': return this.split(slot, m);
      case 'board': return this.board(slot, m);
      case 'unload': return this.unload(slot, m);
      case 'build': return this.build(p, m);
      case 'cancel': return this.cancel(p, m);
      case 'research': return this.study(p, m);
      case 'project': return this.project(p, m);
      case 'design': return this.design(p, m);
      case 'aid': case 'pressure': case 'ally': return this.diplomacy(p, m);
      case 'launchMissile': return this.pledged(p, m, () => this.launchMissile(p, m));
      case 'launchSatellite': return this.launchSatellite(p, m);
      case 'scan': return this.scan(p, m);
      case 'mission': return launchMission(this, p, m);
      case 'crewReturn': return crewReturn(this, p);
      case 'siteBuild': return this.siteBuild(p, m);
      case 'shelter': case 'contribute': case 'gift': case 'deflect': return defend(this, p, m);
      case 'trade': case 'decide': case 'bid': case 'plant': return politics(this, p, m);
      case 'recruit': case 'assign': case 'operate': case 'prisoner': return spyCommand(this, p, m);
      case 'raid': case 'moveLair': case 'sleep': case 'cyber': case 'firewall': case 'embassy': return tradecraft(this, p, m);
      case 'fulfil': case 'sealedBid': case 'buyShare': case 'sellShare': case 'cartel': case 'forge': return bourseCommand(this, p, m);
      case 'hide': case 'vault': return arenaCommand(this, p, m);
      case 'arm': case 'sweep': case 'evacuate': return fieldCommand(this, p, m);
      case 'say': case 'ping': case 'pact': case 'breakPact': return phone(this, p, m);
      case 'wonder': case 'budget': case 'borrow': case 'repay': case 'openRoute': case 'closeRoute': case 'rebuild': return economyCommand(this, p, m);
      case 'driverFire': case 'terraform': case 'ark': return frontierCommand(this, p, m);
      case 'backFeud': case 'cure': case 'vaccine': case 'buyVaccine': case 'plantTrees': case 'athletes': return planetCommand(this, p, m);
      case 'perk': case 'unlock': case 'key': return teamCommand(this, p, m);
      case 'propose': case 'withdraw': case 'accept': case 'decline': case 'guard': return dealCommand(this, p, m);
      case 'land': case 'sling': case 'roverStart': case 'roverMove': case 'telescope': case 'transit': return pilotCommand(this, p, m);
      case 'listen': case 'decode': case 'contact': case 'hunt': case 'rescue': case 'supply': case 'autonomy': case 'annexColony': return deepCommand(this, p, m);
      case 'inspect': case 'capture': case 'burn': case 'harvest': case 'pledge': return perilCommand(this, p, m);
      case 'hireGeneral': case 'assignGeneral': return generalCommand(this, p, m);
      case 'doctrine': return setDoctrine(this, p, m);
      case 'deadHand': p.deadHand = m.on === true; return null;
      case 'drop': {
        const to = point(m), planes = this.units(slot, m).filter(u => u.kind === 'airlift' && this.cargo(u.id).some(x => x.kind === 'infantry'));
        if (!to) return 'Punto no válido';
        if (!planes.length) return 'Necesitas un transporte aéreo con infantería a bordo';
        const into = this.countryAt(to);
        if (into && this.state.countries[into]!.owner === 1 - slot && !atWar(s)) return TRUCE;
        let error: string | null = null;
        for (const u of planes) { const e = this.route(u, to); if (e) error = e; else u.order = { kind: 'drop' }; }
        return planes.some(u => u.order?.kind === 'drop') ? null : error;
      }
      default: return 'Orden desconocida';
    }
  }

  units(slot: Slot, m: Command): Unit[] {
    const ids = Array.isArray(m.units) ? [...new Set(m.units)].slice(0, 60) : [];
    return ids.map(id => own(this.state.units, id)).filter((u): u is Unit => !!u && u.owner === slot);
  }

  orderUnits(slot: Slot, m: Command): string | null {
    const units = this.units(slot, m).filter(u => !u.carrier && this.stats(u).domain !== 'static');
    if (!units.length) return 'Selecciona alguna unidad';
    let error: string | null = null, done = 0;
    const apply = (u: Unit, to: LatLon, order: Unit['order']) => { const e = this.route(u, to); if (e) error = e; else { u.order = order; u.replanAt = this.state.now + 0.5 * HOUR; done++; } };
    if (m.type === 'stop') { for (const u of units) { u.route = null; u.order = null; } return null; }
    if (m.type === 'retreat') {
      for (const u of units) { const b = this.retreatPoint(u); if (b) apply(u, b, { kind: 'retreat' }); else error = 'No hay adónde retirarse'; }
      return done ? null : error;
    }
    if (m.type === 'blockade') {
      const st = own(STRAITS, m.strait);
      if (!st) return 'Estrecho no válido';
      if (!atWar(this.state)) return TRUCE;
      for (const u of units) { if (this.stats(u).attack.sea > 0 && this.stats(u).domain === 'sea') apply(u, st, { kind: 'blockade', strait: m.strait as string }); else error = 'Solo los buques de guerra pueden bloquear un estrecho'; }
      return done ? null : error;
    }
    if (m.type === 'invade') {
      const n = own(this.nation, m.country);
      if (!n) return 'País no válido';
      if (this.state.countries[n.id]!.owner === 1 - slot && !atWar(this.state)) return TRUCE;
      if (this.state.countries[n.id]!.owner === slot) return 'Ese país ya es tuyo';
      if (!this.theater(n.id)) return 'La carta Guerra continental deja ese país fuera de la guerra';
      for (const u of units) { if (this.stats(u).domain === 'land') apply(u, n.capital, { kind: 'invade', country: n.id }); else error = 'Solo invaden las unidades terrestres'; }
      return done ? null : error;
    }
    if (m.type === 'attack') {
      const n = own(this.nation, m.country), t = own(this.state.units, m.unit);
      if (n) {
        if (this.state.countries[n.id]!.owner === slot) return 'Ese país es tuyo';
        if (!this.theater(n.id)) return 'La carta Guerra continental deja ese país fuera de la guerra';
        if (this.state.countries[n.id]!.owner !== -1 && !atWar(this.state)) return TRUCE;
        for (const u of units) { if (this.stats(u).attack.land > 0) apply(u, n.capital, { kind: 'attack', country: n.id }); else error = 'Esa unidad no puede atacar objetivos en tierra'; }
        return done ? null : error;
      }
      if (!t || t.owner === slot || !this.sees(slot, t)) return 'Objetivo no válido';
      if (!atWar(this.state)) return TRUCE;
      const d = this.stats(t).domain;
      for (const u of units) { if (this.stats(u).attack[d === 'static' ? 'land' : d] > 0) apply(u, this.approach(u, t), { kind: 'attack', unit: t.id }); else error = 'Esa unidad no puede atacar a ese objetivo'; }
      return done ? null : error;
    }
    const to = point(m);
    if (!to) return 'Destino no válido';
    units.forEach((u, i) => {
      // Una formación se abre un poco para que no queden todas en el mismo punto
      const k = units.length > 1 ? 0.35 : 0, a = i * 2.4, r = k * Math.sqrt(i);
      const spread = { lat: clamp(to.lat + r * Math.sin(a), -89, 89), lon: ((to.lon + (r * Math.cos(a)) / Math.max(0.2, Math.cos((to.lat * Math.PI) / 180)) + 540) % 360) - 180 };
      apply(u, spread, { kind: 'move' });
    });
    return done ? null : error;
  }

  /** Un barco no llega hasta un blindado tierra adentro: se acerca hasta donde puede. */
  approach(u: Unit, t: Unit): LatLon {
    const d = this.stats(u).domain;
    return d === 'air' ? t.pos : (this.nav.nearest(t.pos, d === 'sea' ? 'sea' : 'land', 8) ?? t.pos);
  }
  retreatPoint(u: Unit): LatLon | null {
    const d = this.stats(u).domain;
    let best: LatLon | null = null, km = Infinity;
    for (const n of this.nations) {
      const p = d === 'sea' ? n.port : n.capital;
      if (!p || !this.friendly(u.owner, n.id)) continue;
      const k = distanceKm(u.pos, p);
      if (k < km) { km = k; best = p; }
    }
    return best;
  }

  merge(slot: Slot, m: Command): string | null {
    const units = this.units(slot, m).filter(u => !u.carrier);
    const [a, ...rest] = units;
    if (!a || !rest.length) return 'Selecciona al menos dos unidades';
    if (this.stats(a).domain === 'static') return 'Esas unidades no se agrupan';
    if (rest.some(u => u.kind !== a.kind || u.design !== a.design)) return 'Solo se agrupan unidades del mismo modelo';
    if (rest.some(u => distanceKm(u.pos, a.pos) > 150)) return 'Están demasiado lejos entre sí';
    if (units.some(u => this.cargo(u.id).length)) return 'Descarga antes los transportes';
    if (units.reduce((t, u) => t + u.size, 0) > RULES.maxStack) return `Un grupo admite ${RULES.maxStack} como máximo`;
    const boss = this.player(slot).generals.find(x => rest.some(u => u.id === x.unit));
    if (boss) boss.unit = this.player(slot).generals.some(x => x.unit === a.id) ? null : a.id;
    for (const u of rest) { a.xp = ((a.xp ?? 0) * a.size + (u.xp ?? 0) * u.size) / (a.size + u.size); a.fuel = (a.fuel * a.size + u.fuel * u.size) / (a.size + u.size); a.size += u.size; a.hp += u.hp; delete this.state.units[u.id]; }
    return null;
  }
  split(slot: Slot, m: Command): string | null {
    const u = this.units(slot, m)[0];
    if (!u || u.size < 2) return 'Ese grupo no se puede dividir';
    if (u.carrier || this.cargo(u.id).length) return 'Descarga antes';
    const half = Math.floor(u.size / 2), hp = (u.hp * half) / u.size, id = this.id('u');
    this.state.units[id] = { ...u, id, size: half, hp, pos: { ...u.pos, lat: clamp(u.pos.lat + 0.15, -89, 89) }, route: null, order: null };
    u.size -= half; u.hp -= hp;
    return null;
  }

  cargo(id: string): Unit[] { return Object.values(this.state.units).filter(u => u.carrier === id); }
  room(t: Unit): number { return this.stats(t).capacity * t.size - this.cargo(t.id).reduce((n, u) => n + u.size, 0); }

  board(slot: Slot, m: Command): string | null {
    const t = own(this.state.units, m.transport);
    if (!t || t.owner !== slot || !this.stats(t).capacity) return 'Transporte no válido';
    const units = this.units(slot, m).filter(u => !u.carrier && this.stats(u).domain === 'land');
    if (!units.length) return 'Selecciona unidades terrestres';
    let free = this.room(t), done = 0, error: string | null = 'No queda sitio en el transporte';
    for (const u of units) {
      if (u.size > free) continue;
      if (distanceKm(u.pos, t.pos) <= 250) { u.carrier = t.id; u.route = null; u.order = null; free -= u.size; done++; continue; }
      const e = this.route(u, this.nav.nearest(t.pos, 'land', 8) ?? t.pos);
      if (e) error = e; else { u.order = { kind: 'board', transport: t.id }; free -= u.size; done++; }
    }
    return done ? null : error;
  }
  unload(slot: Slot, m: Command): string | null {
    let done = 0;
    for (const t of this.units(slot, m)) {
      const cargo = this.cargo(t.id);
      if (!cargo.length) continue;
      const land = this.nav.nearest(t.pos, 'land', 5);
      if (!land || distanceKm(land, t.pos) > 250) return 'No hay tierra cerca para desembarcar';
      cargo.forEach((u, i) => {
        u.carrier = null;
        const q = { lat: land.lat + ((i % 3) - 1) * 0.12, lon: land.lon + (Math.floor(i / 3) - 0.5) * 0.12 };
        u.pos = this.nav.passable(this.nav.cellAt(q), 'land') ? q : { lat: land.lat, lon: land.lon };
        done++;
      });
    }
    return done ? null : 'No hay tropas a bordo';
  }

  build(p: Player, m: Command): string | null {
    const n = own(this.nation, m.country), c = n && this.state.countries[n.id]!;
    if (!n || !c || c.owner !== p.slot) return 'Ese país no es tuyo';
    if (c.queue.length >= 6) return 'La cola de producción está llena';
    if (m.what === 'building') {
      const b = own(BUILDINGS, m.item), id = m.item as Building;
      if (!b) return 'Edificio no válido';
      if (b.tech && !p.techs[b.tech]) return `Antes hay que investigar «${TECHS[b.tech]!.name}»`;
      if (b.coastal && !n.port) return 'Ese país no tiene salida al mar';
      if ((c.buildings[id] ?? 0) + c.queue.filter(j => j.item === id).length >= b.max) return 'Ya tiene el máximo de ese edificio';
      if (!this.pay(p, b.cost)) return 'No tienes recursos suficientes';
      c.queue.push({ id: this.id('j'), what: 'building', item: id, hours: b.hours, hoursLeft: b.hours });
      return null;
    }
    if (hasRule(this.state, 'grounded') && Object.hasOwn(UNITS, String(m.item)) && unitType(m.item as UnitKind).domain === 'air') return 'Cielo cerrado: en esta partida no se construyen aviones';
    const design = m.design === undefined ? undefined : own(p.designs, m.design);
    if (m.design !== undefined && !design) return 'Diseño no válido';
    const kind = (design?.base ?? m.item) as UnitKind;
    if (!own(UNITS as Record<string, UnitType>, kind)) return 'Unidad no válida';
    const t = unitType(kind);
    if (t.tech && !p.techs[t.tech]) return `Antes hay que investigar «${TECHS[t.tech]!.name}»`;
    if (t.needs && !c.buildings[t.needs]) return `Hace falta: ${BUILDINGS[t.needs].name}`;
    if (!this.pay(p, designCost(kind, design?.modules ?? []))) return 'No tienes recursos suficientes';
    const hours = t.hours * (1 + 0.15 * (design?.modules.length ?? 0));
    c.queue.push({ id: this.id('j'), what: 'unit', item: kind, ...(design ? { design: design.id } : {}), hours, hoursLeft: hours });
    return null;
  }
  jobCost(j: Job, p: Player): Cost {
    return j.what === 'building' ? BUILDINGS[j.item as Building].cost : j.what === 'module' ? SITE_MODULES[j.item as SiteModuleKind].cost : designCost(j.item as UnitKind, j.design ? p.designs[j.design]!.modules : []);
  }
  cancel(p: Player, m: Command): string | null {
    const queue = [...Object.values(this.state.countries), ...Object.values(this.state.sites)].find(c => c.owner === p.slot && c.queue.some(j => j.id === m.job))?.queue;
    const j = queue?.find(x => x.id === m.job);
    if (!queue || !j) return 'Ese trabajo ya no existe';
    queue.splice(queue.indexOf(j), 1);
    for (const [r, v] of Object.entries(this.jobCost(j, p)) as [Resource, number][]) p.stock[r] += v * (j.hoursLeft / j.hours);
    return null;
  }

  study(p: Player, m: Command): string | null {
    const id = m.tech as string, t = own(TECHS, id), x = own(p.projects, id);
    if (!t && !x) return 'Estudio no válido';
    if (p.techs[id]) return 'Ya lo has completado';
    if (p.research?.id === id || p.researchQueue.includes(id)) { p.researchQueue = p.researchQueue.filter(q => q !== id); if (p.research?.id === id) p.research = null; return null; }
    const pending = (q: string) => p.techs[q] || p.research?.id === q || p.researchQueue.includes(q);
    const missing = (t?.needs ?? []).filter(q => !pending(q));
    if (missing.length) return `Antes: ${missing.map(q => TECHS[q]!.name).join(', ')}`;
    if (p.researchQueue.length >= 5) return 'La cola de estudios está llena';
    if (p.research) p.researchQueue.push(id); else p.research = { id, done: 0 };
    return null;
  }
  project(p: Player, m: Command): string | null {
    const name = text(m.name, 32);
    if (!name) return 'Ponle nombre al proyecto';
    if (typeof m.a !== 'string' || typeof m.b !== 'string') return 'Elige dos estudios';
    const x = projectFrom(p, m.a, m.b, name);
    if (typeof x === 'string') return x;
    p.projects[x.id] = x;
    return this.study(p, { type: 'research', tech: x.id });
  }
  design(p: Player, m: Command): string | null {
    const name = text(m.name, 24), base = own(UNITS as Record<string, UnitType>, m.base);
    if (!name) return 'Ponle nombre al diseño';
    if (!base || base.domain === 'static') return 'Modelo base no válido';
    const mods = Array.isArray(m.modules) ? [...new Set(m.modules)] : [];
    if (!mods.length || mods.length > MAX_MODULES) return `Elige entre 1 y ${MAX_MODULES} módulos`;
    for (const id of mods) {
      const x = own(MODULES, id);
      if (!x || !x.domains.includes(base.domain) || (x.capacity && !base.capacity)) return 'Módulo incompatible';
      if (!p.techs[x.tech]) return `Antes hay que investigar «${TECHS[x.tech]!.name}»`;
    }
    if (Object.keys(p.designs).length >= 20) return 'Has llegado al máximo de diseños';
    const d: Design = { id: this.id('d'), name, base: m.base as UnitKind, modules: mods as string[] };
    p.designs[d.id] = d;
    return null;
  }

  diplomacy(p: Player, m: Command): string | null {
    const s = this.state, n = own(this.nation, m.country), c = n && s.countries[n.id]!, k = p.slot;
    if (!n || !c) return 'País no válido';
    if (c.owner === k) {
      if (m.type !== 'aid') return 'Ese país es tuyo';
      if (!this.pay(p, { money: 200, food: 20 })) return 'Cuesta 200 de dinero y 20 de alimentos';
      c.unrest = Math.max(0, c.unrest - 20);
      return null;
    }
    if (c.owner !== -1) return 'Lo controla tu rival';
    if (c.ally !== -1) return c.ally === k ? 'Ya es tu aliado' : 'Es aliado de tu rival';
    const bonus = 1 + effectOf(p, 'diplomacy');
    if (m.type === 'ally') {
      if (c.attitude[k] < RULES.allyAttitude) return `Hace falta una actitud de ${RULES.allyAttitude}; ahora es ${Math.round(c.attitude[k])}`;
      c.ally = k;
      s.world.wire.push(`${n.name} firma una alianza con ${p.name}`);
      this.emit(k, 'good', `${n.name} se alía contigo`, n.capital);
      this.emit((1 - k) as Slot, 'bad', `${n.name} se ha aliado con ${p.name}`, n.capital);
      return null;
    }
    if (s.now < c.cooldown[k]) return 'Hay que esperar unas horas entre gestiones';
    if (m.type === 'aid') {
      const money = Math.round(150 + powerOf(n) * 60);
      if (!this.pay(p, { money })) return `Cuesta ${money} de dinero`;
      c.attitude[k] = Math.min(100, c.attitude[k] + 18 * bonus);
    } else {
      const force = Object.values(s.units).filter(u => u.owner === k && !u.carrier && distanceKm(u.pos, n.capital) < 1200).reduce((t, u) => t + u.size, 0);
      if (force < 2) return 'Necesitas al menos 2 unidades a menos de 1.200 km';
      c.attitude[k] = Math.min(100, c.attitude[k] + Math.min(25, 5 + force * 2));
      this.provoke(4);
      for (const b of n.neighbors) { const q = s.countries[b]!; if (q.owner === -1) q.attitude[k] = Math.max(-100, q.attitude[k] - 5); }
    }
    c.cooldown[k] = s.now + 4 * HOUR;
    return null;
  }

  /** Ejecuta una orden y, si iba contra el tratado vigente, lo da por roto. */
  pledged(p: Player, m: Command, run: () => string | null): string | null {
    const foe = this.state.players[1 - p.slot], clause = foe && clauseAgainst(this.state, foe, m, x => { const at = point(x), id = at && this.countryAt(at); return id ? this.state.countries[id]!.owner : -1; }), error = run();
    if (!error && clause) breach(this, p.slot, clause);
    return error;
  }
  launchMissile(p: Player, m: Command): string | null {
    const u = own(this.state.units, m.unit);
    if (!u || u.owner !== p.slot || (u.kind !== 'ballistic' && u.kind !== 'hypersonic' && u.kind !== 'nuke')) return 'Misil no válido';
    const t = own(this.state.units, m.target), to = t ? t.pos : point(m);
    if (t && (t.owner === p.slot || !this.sees(p.slot, t))) return 'Objetivo no válido';
    if (!to) return 'Objetivo no válido';
    if (law(this, 'truce')) return 'La ONU ha prohibido los misiles';
    const hitting = this.countryAt(to);
    if (!atWar(this.state) && (t || (hitting && this.state.countries[hitting]!.owner !== -1))) return TRUCE;
    const st = this.stats(u), km = distanceKm(u.pos, to);
    if (km > st.range) return `Fuera de alcance: ${Math.round(km)} km de ${Math.round(st.range)}`;
    const id = this.id('m');
    this.state.missiles[id] = { id, owner: p.slot, kind: u.kind, from: u.pos, to: { lat: to.lat, lon: to.lon }, ...(t ? { targetUnit: t.id } : {}), departAt: this.state.now, arriveAt: this.state.now + (km / st.speed + 0.1) * HOUR };
    delete this.state.units[u.id];
    p.stats.launched++;
    if (u.kind === 'nuke') this.emit(-1, 'bad', `${p.name} ha lanzado un misil estratégico`, to);
    else this.emit((1 - p.slot) as Slot, 'bad', 'Lanzamiento de misil detectado', to);
    return null;
  }

  launchSatellite(p: Player, m: Command): string | null {
    const u = own(this.state.units, m.unit);
    if (!u || u.owner !== p.slot || u.kind !== 'satellite') return 'Satélite no válido';
    const inc = typeof m.inclination === 'number' ? clamp(Math.abs(m.inclination), Math.abs(u.pos.lat), 98) : NaN;
    if (!Number.isFinite(inc)) return 'Inclinación no válida';
    const id = this.id('s');
    this.state.satellites[id] = { id, owner: p.slot, launchedAt: this.state.now, inclination: inc, node: u.pos.lon, scanReadyAt: this.state.now };
    delete this.state.units[u.id];
    p.stats.launched++;
    this.emit(p.slot, 'good', 'Satélite en órbita', u.pos);
    return null;
  }
  scan(p: Player, m: Command): string | null {
    const s = this.state, to = point(m);
    if (!to) return 'Zona no válida';
    const sat = Object.values(s.satellites).find(x => x.owner === p.slot && s.now >= x.scanReadyAt);
    if (stormOn(s)) return 'La tormenta solar ciega los satélites';
    if (!sat) return Object.values(s.satellites).some(x => x.owner === p.slot) ? 'Tus satélites aún no están listos' : 'Necesitas un satélite en órbita';
    if (Math.abs(to.lat) > sat.inclination + 10) return 'La órbita de ese satélite no pasa por ahí';
    if (!this.pay(p, { energy: 30 })) return 'Cuesta 30 de energía';
    sat.scanReadyAt = s.now + 6 * HOUR;
    s.scans.push({ owner: p.slot, ...to, km: 1000, until: s.now + 4 * HOUR });
    return null;
  }

  siteBuild(p: Player, m: Command): string | null {
    const x = own(this.state.sites, m.site), b = own(SITE_MODULES as Record<string, (typeof SITE_MODULES)['mine']>, m.module), k = m.module as SiteModuleKind;
    if (!x || x.owner !== p.slot) return 'Esa base no es tuya';
    if (!b) return 'Módulo no válido';
    if (k === 'driver' && x.body !== 'moon') return 'El impulsor de masas solo funciona en la Luna';
    if (k === 'driver' && !p.techs.superconductors) return 'Antes hay que investigar los superconductores';
    if (x.queue.length >= 4) return 'La cola está llena';
    const have = x.modules[k] + x.queue.filter(j => j.item === k).length;
    if (have >= b.max) return 'Ya tiene el máximo';
    if (k !== 'habitat' && have >= x.modules.habitat) return 'Amplía antes el hábitat';
    if (!this.pay(p, b.cost)) return 'No tienes recursos suficientes';
    x.queue.push({ id: this.id('j'), what: 'module', item: k, hours: b.hours, hoursLeft: b.hours });
    return null;
  }

  // ───────────────────────── Niebla de guerra ─────────────────────────

  private eyes: [{ p: LatLon; km: number }[], { p: LatLon; km: number }[]] = [[], []];
  private eyesAt = -1;
  refreshEyes(): void {
    const s = this.state;
    if (this.eyesAt === s.now) return;
    this.eyesAt = s.now;
    for (const k of [0, 1] as const) {
      const list: { p: LatLon; km: number }[] = [], v = s.players[k] ? 1 + effectOf(this.player(k), 'vision') : 1;
      for (const n of this.nations) if (this.friendly(k, n.id)) list.push({ p: n.capital, km: 350 + 900 * v * (s.countries[n.id]!.owner === k && !isDown(this.player(k), n.id, 'radar', s.now) ? (s.countries[n.id]!.buildings.radar ?? 0) : 0) });
      for (const u of Object.values(s.units)) if (u.owner === k && !u.carrier) { const km = this.stats(u).vision; if (km) list.push({ p: u.pos, km }); }
      if (!stormOn(s)) for (const x of Object.values(s.satellites)) if (x.owner === k) list.push({ p: satelliteGroundPoint(x, s.now), km: 1100 * v });
      for (const x of Object.values(s.sites)) if (x.owner === k && x.body === 'orbit') list.push({ p: stationPoint(x.foundedAt, s.now, x.lon), km: 900 * v });
      for (const x of s.scans) if (x.owner === k) list.push({ p: x, km: x.km });
      this.eyes[k] = list;
    }
    // Aliados: comparten todo lo que ven
    if (modeOf(s).war === 'never') this.eyes = [[...this.eyes[0], ...this.eyes[1]], [...this.eyes[0], ...this.eyes[1]]];
  }
  seesPoint(slot: Slot, p: LatLon, factor = 1): boolean {
    if (hasRule(this.state, 'clear')) return true;
    this.refreshEyes();
    const c = this.countryAt(p);
    if (factor === 1 && c && this.friendly(slot, c)) return true;
    return this.eyes[slot].some(e => Math.abs(e.p.lat - p.lat) * 111 <= e.km * factor && distanceKm(e.p, p) <= e.km * factor);
  }
  sees(slot: Slot, u: Unit): boolean {
    return u.owner === slot || modeOf(this.state).war === 'never' || hasRule(this.state, 'clear') || (!u.carrier && (u.fightingUntil > this.state.now || this.seesPoint(slot, u.pos, this.stats(u).stealth ? 0.35 : 1)));
  }

  // ───────────────────────── Avance del tiempo ─────────────────────────

  /** Avanza `seconds` reales. El asalto táctico corre en tiempo real y congela el mapa estratégico. */
  tick(seconds: number, speed = this.state.speed): void {
    const s = this.state;
    if (s.phase !== 'playing') return;
    if (s.tactical) {
      for (let left = seconds; left > 0; left -= 0.1) stepTactical(s.tactical, Math.min(0.1, left));
      if (s.tactical.closing > 4) this.endTactical();
      return;
    }
    let hours = s.turn ? turnHours(s, seconds) : (seconds * speed) / 60; // 1 minuto real = 1 hora de juego a velocidad 1
    while (hours > 1e-9 && s.phase === 'playing' && !s.tactical) { const dt = Math.min(MAX_STEP_H, hours); this.step(dt); hours -= dt; }
  }

  step(dt: number): void {
    this.quick = [null, null];
    const s = this.state;
    s.now += dt * HOUR;
    this.held = this.nations.filter(n => s.countries[n.id]!.owner !== -1);
    this.moveUnits(dt);
    this.combat(dt);
    this.conquest(dt);
    this.flights();
    stepSpace(this, dt);
    stepThreats(this, dt);
    stepPolitics(this, dt);
    stepSpies(this, dt);
    stepWarfare(this, dt);
    stepEconomy(this, dt);
    stepGenerals(this, dt);
    stepFrontier(this);
    stepPlanet(this, dt);
    stepDeep(this, dt);
    stepPilot(this);
    stepDeals(this);
    stepPerils(this, dt);
    stepBourse(this, dt);
    stepField(this, dt);
    stepArena(this, dt);
    if (s.phase !== 'playing') return;
    this.queues(dt);
    this.research(dt);
    if ((this.economyIn -= dt) <= 0) { this.economyIn += 0.25; this.economy(); record(this); this.points(0.25); if (s.phase !== 'playing') return; }
    for (const p of s.players as Player[]) for (const r of RES) p.stock[r] = Math.max(0, p.stock[r] + p.income[r] * dt);
    s.scans = s.scans.filter(x => x.until > s.now);
    this.victory(dt);
  }

  moveUnits(dt: number): void {
    const s = this.state;
    const shut = [this.blockadesAgainst(0), this.blockadesAgainst(1)];
    for (const u of Object.values(s.units)) {
      if (u.carrier) { const t = s.units[u.carrier]; if (t) u.pos = t.pos; else delete s.units[u.id]; continue; }
      const st = this.stats(u);
      if (st.domain === 'static') continue;
      const before = u.pos;
      if (u.route) {
        const end = u.route.times[u.route.times.length - 1]!;
        u.pos = routePosition(u.route, s.now);
        if (s.now >= end) { u.route = null; this.arrived(u); if (!s.units[u.id]) continue; }
        const wall = st.domain === 'sea' && shut[u.owner]!.find(b => distanceKm(u.pos, STRAITS[b]!) < RULES.blockadeKm && distanceKm(before, STRAITS[b]!) >= RULES.blockadeKm);
        if (wall) { u.pos = before; u.route = null; u.order = null; this.emit(u.owner, 'bad', `Paso bloqueado en ${STRAITS[wall]!.name}: ${this.label(u)}`, u.pos); }
      }
      if (st.domain === 'air') this.fly(u, st, before, dt);
      if (u.order?.kind === 'attack' && u.order.unit && s.now >= u.replanAt) this.pursue(u, st);
      if (u.order?.kind === 'board' && s.now >= u.replanAt) {
        const t = s.units[u.order.transport];
        if (!t) u.order = null;
        else if (distanceKm(u.pos, t.pos) <= 250 && this.room(t) >= u.size) { u.carrier = t.id; u.route = null; u.order = null; }
        else u.replanAt = s.now + 0.5 * HOUR;
      }
      // Reparación en territorio propio o aliado
      if (u.fightingUntil < s.now && u.hp < st.hp * u.size) {
        const c = st.domain === 'sea' ? this.retreatPoint(u) : null, land = this.countryAt(u.pos);
        if ((land && this.friendly(u.owner, land)) || (c && distanceKm(c, u.pos) < 250)) u.hp = Math.min(st.hp * u.size, u.hp + st.hp * u.size * 0.06 * dt);
      }
    }
  }

  fly(u: Unit, st: UnitStats, before: LatLon, dt: number): void {
    const s = this.state, land = this.countryAt(u.pos);
    const atBase = (land && this.friendly(u.owner, land)) || Object.values(s.units).some(x => x.owner === u.owner && x.kind === 'carrier' && distanceKm(x.pos, u.pos) < RULES.refuelKm);
    if (atBase && !u.route) { u.fuel = Math.min(st.fuel, u.fuel + st.fuel * 0.6 * dt); return; }
    // En el aire siempre se consume: esperar en vuelo gasta a media velocidad
    u.fuel -= u.route ? distanceKm(before, u.pos) : st.speed * 0.15 * dt;
    if (u.order?.kind === 'retreat') { if (u.fuel < -500) this.crash(u); return; }
    const base = this.nearestBase(u.owner, u.pos);
    if (!base || u.fuel <= 0) { this.crash(u); return; }
    if (!u.route && u.fuel < base.km + 400) {
      u.route = makeRoute([u.pos, base.pos], s.now, st.speed);
      u.order = { kind: 'retreat' };
      this.emit(u.owner, 'info', `Regresa a repostar: ${this.label(u)}`, u.pos);
    }
  }
  crash(u: Unit): void { this.emit(u.owner, 'bad', `Perdido por falta de combustible: ${this.label(u)}`, u.pos); this.destroy(u, null); }

  pursue(u: Unit, st: UnitStats): void {
    const o = u.order as { kind: 'attack'; unit: string }, t = this.state.units[o.unit];
    u.replanAt = this.state.now + 0.5 * HOUR;
    if (!t || !this.sees(u.owner, t)) { u.order = null; u.route = null; return; }
    if (distanceKm(u.pos, t.pos) < st.range * 0.8) { u.route = null; return; }
    if (this.route(u, this.approach(u, t))) { u.order = null; u.route = null; }
  }

  arrived(u: Unit): void {
    const o = u.order;
    if (o?.kind === 'drop') { jump(this, u); return; }
    if (o?.kind === 'move' || o?.kind === 'retreat') u.order = null;
    if (o?.kind === 'board' || o?.kind === 'invade' || o?.kind === 'attack' || o?.kind === 'blockade') return;
    if (this.stats(u).domain !== 'air' || o?.kind === 'move') this.emit(u.owner, 'info', `En su destino: ${this.label(u)}`, u.pos);
  }
  label(u: Pick<Unit, 'owner' | 'kind' | 'design' | 'size'>): string {
    const name = (u.design && this.player(u.owner).designs[u.design]?.name) || unitType(u.kind).name;
    return u.size > 1 ? `${name} ×${u.size}` : name;
  }

  destroy(u: Unit, killer: Slot | null): void {
    const s = this.state;
    for (const c of this.cargo(u.id)) this.destroy(c, killer);
    generalFalls(this, u);
    delete s.units[u.id];
    this.player(u.owner).stats.lost += u.size;
    if (killer !== null) this.player(killer).stats.killed += u.size;
  }

  combat(dt: number): void {
    const s = this.state, units = Object.values(s.units).filter(u => !u.carrier), damage = new Map<Unit, number>(), by = new Map<Unit, Slot>(), from = new Map<Unit, LatLon[]>();
    const sides: [Unit[], Unit[]] = [units.filter(u => u.owner === 0), units.filter(u => u.owner === 1)];
    if (atWar(s) && sides[0].length && sides[1].length) for (const u of units) {
      const st = this.stats(u);
      if (!st.range || u.order?.kind === 'retreat') continue;
      const wanted = u.order?.kind === 'attack' ? u.order.unit : undefined;
      let best: Unit | null = null, score = Infinity;
      for (const t of sides[1 - u.owner]!) {
        const d = this.stats(t).domain, km = distanceKm(u.pos, t.pos);
        if (km > st.range || !st.attack[d === 'static' ? 'land' : d] || !this.sees(u.owner, t)) continue;
        const v = t.id === wanted ? -1 : km;
        if (v < score) { best = t; score = v; }
      }
      if (!best) continue;
      const bd = this.stats(best).domain, land = this.countryAt(best.pos), c = land && s.countries[land];
      let hit = st.attack[bd === 'static' ? 'land' : bd] * u.size * (0.4 + 0.6 * Math.min(1, u.hp / (st.hp * u.size))) * dt * rankAttack(u) * rankArmor(best);
      if (st.domain === 'air' && stormy(this, u.pos)) hit *= 0.4;
      if (best.order?.kind === 'retreat') hit *= 0.6;
      hit *= supplyForce(u) * (1 + memory(s, u));
      if (st.domain !== 'air') { const l = from.get(best); if (l) l.push(u.pos); else from.set(best, [u.pos]); }
      hit *= (1 + commandOf(this, u, 'lion')) * (1 - commandOf(this, best, 'rock'));
      if (c && c.owner === best.owner && bd === 'land') hit *= 1 - 0.15 * (c.buildings.fort ?? 0);
      damage.set(best, (damage.get(best) ?? 0) + hit); by.set(best, u.owner);
      for (const x of [u, best]) { if (x.fightingUntil < s.now - 3 * HOUR) this.emit(x.owner, 'bad', `Combate: ${this.label(x)}`, x.pos); x.fightingUntil = s.now + 0.5 * HOUR; }
    }
    for (const [u, d] of damage) {
      const edge = flank(u.pos, from.get(u) ?? []);
      if (edge > 0.1) { if (!(u.flankedUntil! > s.now)) this.emit(by.get(u)!, 'good', `Entre dos fuegos: ${this.label(u)}`, u.pos); u.flankedUntil = s.now + 0.5 * HOUR; }
      recordBlow(this, u.pos, u.owner, d * (1 + edge)); this.hurt(u, d * (1 + edge), by.get(u)!);
    }
  }
  hurt(u: Unit, d: number, killer: Slot): void {
    u.hp -= d;
    const per = this.stats(u).hp, size = Math.max(0, Math.ceil(u.hp / per - 1e-6));
    if (u.hp <= 0) {
      this.emit(u.owner, 'bad', `Has perdido: ${this.label(u)}`, u.pos);
      this.emit(killer, 'good', `Has destruido: ${this.label(u)}`, u.pos);
      this.destroy(u, killer);
    } else if (size < u.size) { this.player(u.owner).stats.lost += u.size - size; this.player(killer).stats.killed += u.size - size; u.size = size; }
  }

  conquest(dt: number): void {
    const s = this.state, inside = new Map<string, Unit[]>(), bombing = new Map<string, Unit[]>();
    const push = (m: Map<string, Unit[]>, k: string, u: Unit) => { const l = m.get(k); if (l) l.push(u); else m.set(k, [u]); };
    for (const u of Object.values(s.units)) {
      if (u.carrier) continue;
      const st = this.stats(u), o = u.order;
      if (st.domain === 'land') { const c = this.countryAt(u.pos); if (c) push(inside, c, u); }
      if (o?.kind === 'attack' && o.country && distanceKm(u.pos, this.nation[o.country]!.capital) <= Math.max(300, st.range)) push(bombing, o.country, u);
    }
    for (const n of this.nations) {
      // La mayoría de países está en paz y con la guarnición completa: nada que calcular
      const calm = s.countries[n.id]!; if (calm.owner === -1 && !calm.occupation && !inside.has(n.id) && !bombing.has(n.id) && calm.garrison === this.garrison(n)) continue;
      const c = s.countries[n.id]!, here = inside.get(n.id) ?? [], truce = c.owner !== -1 && !atWar(s), bombers = truce ? [] : (bombing.get(n.id) ?? []).filter(u => c.owner !== u.owner);
      const invaders = truce ? [] : here.filter(u => u.kind !== 'decoy' && c.owner !== u.owner && (c.owner !== -1 || (u.order?.kind === 'invade' && u.order.country === n.id)));
      const isHome = c.owner !== -1 && this.player(c.owner).home === n.id, max = this.garrison(n);
      const attackers = [...new Set([...invaders, ...bombers])];
      if (!attackers.length) {
        c.garrison = Math.min(max, c.garrison + max * 0.025 * dt);
        if (c.occupation && (c.occupation.progress -= dt / c.occupation.hours) <= 0) c.occupation = null;
      } else {
        if (c.underAttackAt < s.now - 6 * HOUR) this.declare(n, c, attackers[0]!.owner);
        c.underAttackAt = s.now;
        if (c.garrison > 0) {
          let hit = 0;
          for (const u of attackers) { const st = this.stats(u); hit += (1 + commandOf(this, u, 'siege')) * st.attack.land * u.size * Math.min(1, u.hp / (st.hp * u.size) + 0.3) * dt; u.fightingUntil = s.now + 0.3 * HOUR; }
          const back = c.garrison * 0.07 * dt, total = attackers.reduce((t, u) => t + u.size, 0);
          c.garrison = Math.max(0, c.garrison - hit);
          for (const u of attackers) this.hurt(u, ((back * u.size) / total) * (this.stats(u).domain === 'land' ? 1 : 0.5), (1 - u.owner) as Slot);
        }
        const troops = invaders.filter(u => s.units[u.id]);
        if (c.garrison <= 0 && troops.length) {
          // La capital enemiga se decide a ras de suelo, con sus defensores dentro; en el resto hay que despejar antes el país
          if (isHome) { this.beginTactical(n, troops[0]!.owner, troops, here); return; }
          const owners = new Set(here.filter(u => s.units[u.id] && (u.owner === c.owner || troops.includes(u))).map(u => u.owner));
          if (owners.size === 1) {
            const by = troops[0]!.owner;
            if (c.occupation?.by !== by) c.occupation = { by, progress: 0, hours: occupationHours(n) };
            c.occupation.progress += dt / c.occupation.hours;
            if (c.occupation.progress >= 1) this.take(n, c, by);
          }
        }
      }
      if (c.owner !== -1) this.unrest(n, c, here, dt);
    }
  }

  declare(n: Nation, c: CountryState, by: Slot): void {
    this.emit(by, 'info', `Atacas ${n.name}`, n.capital);
    if (c.owner === -1) this.provoke(c.ally === (1 - by) ? 30 : 9);
    if (c.owner !== -1) this.emit(c.owner, 'bad', `${n.name} está siendo atacado`, n.capital);
    else {
      if (c.ally !== -1) this.emit(c.ally, 'bad', `Tu aliado ${n.name} está siendo atacado`, n.capital);
      if (c.ally === by) c.ally = -1;
      c.attitude[by] = -100;
      for (const b of n.neighbors) { const q = this.state.countries[b]!; if (q.owner === -1) q.attitude[by] = Math.max(-100, q.attitude[by] - 12); }
    }
  }
  take(n: Nation, c: CountryState, by: Slot): void {
    const before = c.owner;
    const isHome = this.player(by).home === n.id;
    Object.assign(c, { owner: by, ally: -1, since: this.state.now, occupation: null, queue: [], unrest: isHome ? 0 : RULES.occupiedUnrest });
    c.garrison = this.garrison(n) * 0.3;
    this.player(by).stats.conquered++;
    this.state.world.wire.push(`${this.player(by).name} entra en ${n.capital.name} y se hace con ${n.name}`);
    this.emit(by, 'good', `Has conquistado ${n.name}`, n.capital);
    this.emit((1 - by) as Slot, before === -1 ? 'info' : 'bad', before === -1 ? `${this.player(by).name} ha conquistado ${n.name}` : `Has perdido ${n.name}`, n.capital);
    for (const u of Object.values(this.state.units)) if (u.owner === by && u.order?.kind === 'invade' && u.order.country === n.id) { u.order = null; u.route = null; }
    // Lo que no puede huir queda capturado
    for (const u of Object.values(this.state.units)) if (u.owner !== by && this.stats(u).domain === 'static' && this.countryAt(u.pos) === n.id) this.destroy(u, by);
    arenaTaken(this, n, by, before);
    this.economy();
  }
  unrest(n: Nation, c: CountryState, here: Unit[], dt: number): void {
    const p = this.player(c.owner as Slot);
    if (p.home === n.id) { c.unrest = clamp(c.unrest - 1.2 * dt, 0, 60); return; } // en casa hay malestar, pero no revueltas
    const troops = here.filter(u => u.owner === c.owner).reduce((t, u) => t + u.size, 0);
    const settled = this.state.now - c.since > RULES.assimilationHours * HOUR;
    const occupied = isOccupied(this.state, n.id);
    c.unrest = clamp(c.unrest + ((occupied ? 1.6 : settled ? -0.6 : 0.9) - 2 * Math.min(3, troops) - 1.5 * effectOf(p, 'order')) * dt, 0, 100);
    if (c.unrest >= 100) {
      this.emit(c.owner as Slot, 'bad', `Revuelta en ${n.name}: has perdido el país`, n.capital);
      Object.assign(c, { owner: -1, ally: -1, unrest: 0, occupation: null, queue: [], since: this.state.now });
      c.garrison = this.garrison(n) * 0.5;
      c.attitude[p.slot] = -60;
      if (occupied) { const r = (1 - p.slot) as Slot; Object.assign(c, { owner: r, unrest: 10 }); this.emit(r, 'good', `${n.name} se levanta y se une a la Resistencia`, n.capital); }
      this.economy();
    }
  }

  beginTactical(n: Nation, by: Slot, troops: Unit[], here: Unit[]): void {
    const count = (list: Unit[]) => ({ tanks: list.filter(u => u.kind === 'armor').reduce((t, u) => t + u.size, 0), rifles: list.filter(u => u.kind !== 'armor').reduce((t, u) => t + u.size, 0) });
    const d = count(here.filter(u => u.owner !== by && u.kind !== 'decoy')), a = count(troops), forts = this.state.countries[n.id]!.buildings.fort ?? 0;
    this.state.tactical = createTactical(this.state, n.id, by, { rifles: a.rifles + 1, tanks: a.tanks }, { rifles: d.rifles + 3 + forts, tanks: d.tanks });
    const t = this.state.tactical;
    t.night = dot(toVector(n.capital), normalize(celestialAt(this.state.now).sun)) < -0.05;
    t.rain = this.state.fronts.some(f => distanceKm(f, n.capital) < f.km);
    { const k = nextRandom(this.state); setGoal(t, k < 0.4 ? 'points' : k < 0.7 ? 'palace' : 'vip'); }
    // Un general al mando agiliza los apoyos
    for (const s of [0, 1] as const) if (besieger(this, s, n.id)) t.reload[s] = 0.6;
    this.emit(-1, 'bad', `Comienza el asalto a ${n.capital.name}`, n.capital);
  }
  endTactical(): void {
    const s = this.state, t = s.tactical!;
    if (t.site) { s.tactical = null; endMoonAssault(this, t); return; }
    const n = this.nation[t.country]!, c = s.countries[n.id]!;
    s.tactical = null;
    const scar = Math.min(0.4, t.lost / 300); if (scar > 0.02) c.ruin = Math.min(0.9, (c.ruin ?? 0) + scar);
    if (t.winner === t.attacker) { this.take(n, c, t.attacker); this.emit(-1, 'bad', `${n.capital.name} ha caído`, n.capital); return; }
    c.garrison = this.garrison(n) * 0.4;
    for (const u of Object.values(s.units)) if (u.owner === t.attacker && this.stats(u).domain === 'land' && !u.carrier && this.countryAt(u.pos) === n.id) {
      u.hp *= 0.5; u.size = Math.max(1, Math.ceil(u.hp / this.stats(u).hp)); u.order = null;
      const b = this.retreatPoint(u);
      if (b && !this.route(u, b)) u.order = { kind: 'retreat' }; else u.route = null;
      // Sin salida por tierra se rinden: si no, el asalto se repetiría sin fin
      if (!u.route) this.destroy(u, t.defender);
    }
    this.emit(-1, 'info', `${n.capital.name} resiste el asalto`, n.capital);
  }

  flights(): void {
    const s = this.state;
    for (const m of Object.values(s.missiles)) if (s.now >= m.arriveAt) { delete s.missiles[m.id]; this.impact(m); }
    for (const m of Object.values(s.missions)) if (s.now >= m.arriveAt && !s.tactical && s.missions[m.id]) { delete s.missions[m.id]; if (m.kind === 'hunt') huntEnds(this, m); else arrive(this, m); }
  }
  impact(m: GameState['missiles'][string]): void {
    const s = this.state, foe = (1 - m.owner) as Slot, target = m.targetUnit ? s.units[m.targetUnit] : undefined;
    const at = target && distanceKm(target.pos, m.to) < 400 ? target.pos : m.to;
    let miss = 1;
    const shield = (chance: number) => { miss *= 1 - Math.min(0.9, chance); };
    const skill = (1 + effectOf(this.player(foe), 'interception')) * (m.kind === 'hypersonic' ? 0.35 : 1);
    for (const n of this.nations) { const c = s.countries[n.id]!; if (c.owner === foe && c.buildings.airDefense && distanceKm(n.capital, at) < 900) shield(0.25 * c.buildings.airDefense * skill); }
    for (const u of Object.values(s.units)) if (u.owner === foe && !u.carrier && (u.kind === 'antiair' || u.kind === 'destroyer') && distanceKm(u.pos, at) < 400) shield(0.15 * skill);
    if (nextRandom(s) > miss) { this.emit(foe, 'good', 'Misil interceptado', at); this.emit(m.owner, 'bad', 'Tu misil ha sido interceptado', at); return; }
    if (m.kind === 'nuke') { detonate(this, m.owner, at); return; }
    const power = statsOf(this.player(m.owner), m.kind, m.design).attack;
    for (const u of Object.values(s.units)) {
      const km = distanceKm(u.pos, at);
      if (u.owner === foe && !u.carrier && km < 120) this.hurt(u, (this.stats(u).domain === 'sea' ? power.sea : power.land) * (1 - km / 160), m.owner);
    }
    const id = this.countryAt(at), c = id ? s.countries[id]! : null;
    if (id && c && c.owner !== m.owner) {
      if (c.underAttackAt < s.now - 6 * HOUR) this.declare(this.nation[id]!, c, m.owner);
      c.underAttackAt = s.now;
      c.garrison = Math.max(1, c.garrison - power.land);
      const built = (Object.keys(c.buildings) as Building[]).filter(b => c.buildings[b]);
      if (built.length && distanceKm(this.nation[id]!.capital, at) < 300 && nextRandom(s) < 0.4) {
        const b = built[Math.floor(nextRandom(s) * built.length)]!;
        c.buildings[b]!--;
        if (c.owner !== -1) this.emit(c.owner, 'bad', `Un misil ha destruido: ${BUILDINGS[b].name}`, at);
      }
    }
    this.emit(m.owner, 'good', 'Impacto confirmado', at);
    this.emit(foe, 'bad', 'Impacto de misil', at);
  }
  siteDefense(x: Site): number { return x.hp + x.modules.defense * 120 * (1 + effectOf(this.player(x.owner), 'siteDefense')); }

  queues(dt: number): void {
    const s = this.state;
    for (const n of this.held) {
      const c = s.countries[n.id]!, j = c.queue[0];
      if (!j || c.owner === -1) continue;
      const p = this.player(c.owner);
      if (isDown(p, n.id, 'industry', s.now)) continue;
      if ((j.hoursLeft -= dt * modeOf(s).build * (1 + effectOf(p, 'buildSpeed')) * (1 - c.unrest / 200)) > 0) continue;
      c.queue.shift();
      if (j.what === 'building') { c.buildings[j.item as Building] = (c.buildings[j.item as Building] ?? 0) + 1; this.emit(p.slot, 'good', `Construido en ${n.name}: ${BUILDINGS[j.item as Building].name}`, n.capital); this.economy(); }
      else { const u = this.spawn(p.slot, j.item as UnitKind, n.id, j.design); p.stats.built++; this.emit(p.slot, 'good', `Listo en ${n.name}: ${this.label(u)}`, u.pos); }
    }
    for (const x of Object.values(s.sites)) {
      const j = x.queue[0];
      if (!j || (j.hoursLeft -= dt * modeOf(s).build * (1 + effectOf(this.player(x.owner), 'buildSpeed'))) > 0) continue;
      x.queue.shift(); x.modules[j.item as SiteModuleKind]++;
      this.emit(x.owner, 'good', `Construido en ${x.name}: ${SITE_MODULES[j.item as SiteModuleKind].name}`);
      this.economy();
    }
  }

  /** Bonificación por especialidad: los países que dominan una rama abaratan sus estudios. */
  branchBonus(slot: Slot, branch: string): number {
    let power = 0;
    for (const n of this.nations) if (this.friendly(slot, n.id) && this.specialty[n.id]!.branch === branch) power += this.effectivePower(slot, n);
    return Math.min(1, 0.12 * Math.sqrt(power) * 1.5);
  }
  research(dt: number): void {
    for (const p of this.state.players as Player[]) {
      if (!p.research) { const next = p.researchQueue.shift(); if (!next) continue; p.research = { id: next, done: 0 }; }
      const t = TECHS[p.research.id], x = p.projects[p.research.id], cost = t?.cost ?? x!.cost;
      p.research.done += p.science * (hasRule(this.state, 'genius') ? 2 : 1) * (1 + (t ? this.branchBonus(p.slot, t.branch) : 0)) * dt;
      if (p.research.done < cost) continue;
      p.techs[p.research.id] = true; p.stats.studied++; p.research = null;
      this.emit(p.slot, 'good', `Estudio completado: ${(t ?? x!).name}`);
      this.economy();
    }
  }

  theater(id: string): boolean { return inTheater(this.state, this.nation, this.state.players.map(p => p?.home), id); }
  effectivePower(slot: Slot, n: Nation): number {
    const base = powerOf(n);
    return this.state.players[slot]?.home === n.id ? (this.state.balanced ? BALANCED_POWER : Math.max(5, base)) : base;
  }
  /** Producción de un país por hora de juego. */
  outputOf(slot: Slot, n: Nation): Record<Resource, number> {
    const p = this.player(slot), c = this.state.countries[n.id]!, sp = this.specialty[n.id]!, out = zeros();
    const w = this.effectivePower(slot, n) * (c.owner === slot ? 1 - c.unrest / 125 : 0.4) * (1 + 0.3 * (c.buildings.factory ?? 0)) * (1 + effectOf(p, 'production')) * (1 - (c.ruin ?? 0)) * (1 - sickness(this.state, n.id)) * (1 - blight(this.state, n.id)) * (isDown(p, n.id, 'industry', this.state.now) ? 0.25 : 1) * (p.shelter ? 0.7 : 1);
    out.money = 14 * w; out.food = 1 * w; out.energy = 1.2 * w; out.metals = 1.2 * w; out.rare = 0.35 * w; out.uranium = 0.1 * w;
    out[sp.resource] += ({ money: 16, food: 4, energy: 4, metals: 4, rare: 2, uranium: 1.2, helium3: 0 } as const)[sp.resource] * w;
    const pace = modeOf(this.state).income;
    for (const r of RES) out[r] *= (1 + effectOf(p, r)) * pace;
    if (law(this, 'green')) { out.energy *= 0.7; out.food *= 1.4; }
    out.food *= (1 - 0.14 * this.state.doom) * (1 - heatLoss(this.state.planet.heat));
    return out;
  }

  economy(): void {
    const s = this.state, total = this.nations.reduce((t, n) => t + powerOf(n), 0);
    for (const p of s.players as Player[]) {
      const income = zeros(); let science = 4, power = 0;
      for (const n of this.nations) {
        if (!this.friendly(p.slot, n.id)) continue;
        const c = s.countries[n.id]!, out = this.outputOf(p.slot, n);
        for (const r of RES) income[r] += out[r] * s.edge[p.slot];
        if (c.owner === p.slot) { power += powerOf(n); science += 6 * (c.buildings.university ?? 0) * (1 - c.unrest / 125); }
      }
      for (const x of Object.values(s.sites)) if (x.owner === p.slot) { const b = BODIES[x.body]!; if (x.modules.driver) income.metals += DRIVER_INCOME; income[b.yields] += b.output * x.modules.mine * colonyYield(x) * (1 + effectOf(p, 'siteOutput')); science += x.body === 'orbit' ? 7 * Math.min(x.modules.lab, x.crew ?? 0) + 2 * (x.crew ?? 0) : 10 * x.modules.lab; }
      for (const [r, x] of Object.entries(moonIncome(s.perils, p.slot)) as [Resource, number][]) income[r] += x;
      if (s.world.laws.some(l => l.kind === 'embargo' && l.target === p.slot)) income.money *= 0.7;
      if (overdue(p, s.now)) income.money *= 0.8;
      income.money *= 1 - 0.08 * this.blockadesAgainst(p.slot).length;
      for (const u of Object.values(s.units)) if (u.owner === p.slot) { income.money -= 1.5 * u.size; income.food -= 0.1 * u.size; }
      p.income = income; p.science = science * (1 + effectOf(p, 'science')) * modeOf(s).science * s.edge[p.slot] * (law(this, 'science') ? 1.5 : 1); p.productionShare = power / total;
    }
  }

  victory(dt: number): void {
    const s = this.state, mode = modeOf(s);
    for (const p of s.players as Player[]) {
      const foe = this.player((1 - p.slot) as Slot), held = s.countries[foe.home]!.owner === p.slot, was = p.capitalHold;
      p.capitalHold = held ? p.capitalHold + dt : 0;
      const { hold, share } = mode;
      if (held && was === 0 && hold) this.emit(foe.slot, 'bad', `Tienes ${hold} horas para recuperar tu capital`, this.nation[foe.home]!.capital);
      if (hold && p.capitalHold >= hold) return this.finish(p.slot, 'capital');
      if (share && p.productionShare >= share) return this.finish(p.slot, 'production');
    }
  }
  /** Agresiones que calientan la Guerra Fría. */
  provoke(amount: number): void {
    const s = this.state;
    if (modeOf(s).war !== 'tension' || s.tension >= 100) return;
    s.tension += amount;
    if (s.tension < 100) return;
    s.tension = 100;
    this.emit(-1, 'bad', 'La tensión ha estallado: guerra abierta entre los dos bloques');
  }
  /** Puntos del modo de juego. Se llama cuatro veces por hora de juego. */
  points(dt: number): void {
    const s = this.state, mode = modeOf(s);
    if (s.tension > 0 && s.tension < 100) s.tension = Math.max(0, s.tension - 0.6 * dt);
    const lead = s.players as Player[];
    for (const p of lead) {
      const won = checkMilestones(this, p);
      if (s.mode === 'spacerace') p.score += won;
      if (s.mode === 'coldwar') p.score += won * 12 + this.influence(p.slot) * dt;
      if (s.mode === 'empire' && p.slot !== empireSlot(s)) p.score = s.occupied.filter(id => s.countries[id]!.owner !== empireSlot(s)).length;
      if (s.mode === 'keys') for (const id in KEYS) if (s.countries[id]!.owner === p.slot) p.score += dt;
    }
    const order = [...lead].sort((a, b) => b.score - a.score), best = order[0]!;
    if (mode.points && best.score >= mode.points.target && best.score > order[1]!.score) return this.finish(best.slot, 'points');
    if (mode.limit && (s.now - s.startedAt) / HOUR >= mode.limit) this.finish(s.mode === 'empire' ? empireSlot(s) : lead[0]!.productionShare >= lead[1]!.productionShare ? 0 : 1, 'time');
  }
  /** Influencia por hora en la Guerra Fría: aliados, ciencia y presencia en órbita. Ocupar convence menos que aliarse. */
  influence(slot: Slot): number {
    let v = Object.keys(this.player(slot).techs).length * 0.25;
    for (const n of this.nations) { const c = this.state.countries[n.id]!; if (c.owner === -1 && c.ally === slot) v += powerOf(n) * 0.9; else if (c.owner === slot && this.player(slot).home !== n.id) v += powerOf(n) * 0.35; }
    for (const x of Object.values(this.state.satellites)) if (x.owner === slot) v += 0.4;
    for (const x of Object.values(this.state.sites)) if (x.owner === slot) v += 2;
    return v;
  }
  finish(winner: Slot, reason: EndReason): void {
    record(this, true);
    this.state.phase = 'ended'; this.state.tactical = null; this.state.result = { winner, reason, at: this.state.now };
    this.emit(-1, 'info', reason === 'defended' ? 'La Tierra ha resistido' : reason === 'fallen' ? 'La Tierra ha caído' : reason === 'winter' ? 'Invierno nuclear: no queda nada que ganar' : reason === 'shared' ? 'Los dos reparten el botín' : reason === 'greed' ? 'Los dos quisieron quedarse el botín y la cámara se ha cerrado para siempre' : `Victoria de ${this.player(winner).name}`);
  }
}

export function colorDistance(a: string, b: string): number {
  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const x = rgb(a), y = rgb(b);
  return Math.hypot(...x.map((v, i) => v - y[i]!));
}
