import type { Building, Cost, Effects, Resource, SiteModuleKind, UnitKind } from './catalog.ts';
import type { FlagSpec } from './flags.ts';
import type { LatLon } from './geo.ts';
import type { LawKind } from './politics.ts';
import type { OpKind } from './spies.ts';
import type { History } from './history.ts';
import type { General } from './generals.ts';
import type { Composition, Perils } from './perils.ts';
import type { Mind, MindKind } from './mind/mind.ts';
import type { Arena } from './arena.ts';
import type { Field } from './field.ts';
import type { Bourse, Material } from './bourse.ts';
import type { CyberKind, Defector, Dossier } from './tradecraft.ts';
import type { Pace } from './rules.ts';
import type { Deep } from './deep.ts';
import type { Pilot } from './pilot.ts';
import type { Table } from './deals.ts';
import type { Boss, Lock, Team } from './team.ts';
import type { Planet } from './planet.ts';
import type { ModeId } from './modes.ts';
import type { Tactical } from './tactical.ts';

export type Slot = 0 | 1;
export type Nation = {
  id: string; iso: string; name: string; continent: string; population: number; gdp: number; area: number;
  playable: boolean; capital: LatLon & { name: string }; port: LatLon | null; neighbors: string[];
};
/** Trayecto por tramos de círculo máximo. times[i] = instante de juego (ms) en points[i]. */
export type Route = { points: LatLon[]; times: number[] };

export type UnitOrder =
  | { kind: 'move' } | { kind: 'retreat' } | { kind: 'drop' }
  | { kind: 'attack'; unit?: string; country?: string }
  | { kind: 'invade'; country: string }
  | { kind: 'blockade'; strait: string }
  | { kind: 'board'; transport: string };

export type Unit = {
  id: string; owner: Slot; kind: UnitKind; design?: string; size: number; hp: number; fuel: number;
  pos: LatLon; route: Route | null; order: UnitOrder | null; carrier: string | null; fightingUntil: number; replanAt: number; /** Horas de combate acumuladas. */ xp?: number; /** De 0 a 100; sin valor, al completo. */ supply?: number; /** Instante hasta el que está entre dos fuegos. */ flankedUntil?: number;
};
export type Design = { id: string; name: string; base: UnitKind; modules: string[] };
export type Project = { id: string; name: string; from: [string, string]; level: number; cost: number; effects: Effects };

export type Job = { id: string; what: 'building' | 'unit' | 'module'; item: string; design?: string; hoursLeft: number; hours: number };
export type CountryState = {
  owner: Slot | -1; ally: Slot | -1; since: number; garrison: number; unrest: number;
  /** Parte destruida del país (0 a 1); se reconstruye con el tiempo. */
  ruin?: number;
  occupation: { by: Slot; progress: number; hours: number } | null;
  buildings: Partial<Record<Building, number>>; queue: Job[]; attitude: [number, number]; cooldown: [number, number]; underAttackAt: number;
};
export type Missile = { id: string; owner: Slot; kind: UnitKind; design?: string; from: LatLon; to: LatLon; targetUnit?: string; departAt: number; arriveAt: number };
export type Satellite = { id: string; owner: Slot; launchedAt: number; inclination: number; node: number; scanReadyAt: number };
/** Amenaza para el planeta. Los asteroides llevan hora de impacto; los invasores se mueven y cambian de objetivo. */
export type Threat = {
  id: string; kind: 'asteroid' | 'drone' | 'mothership'; name: string; size: number; hp: number; maxHp: number; bornAt: number; at: number; lat: number; lon: number;
  target: LatLon & { country: string }; dwell: number; dealt: [number, number]; warned: [boolean, boolean];
  incoming: { owner: Slot; damage: number; at: number; push?: LatLon; missile?: boolean }[];
  comp?: Composition; known?: [boolean, boolean];
  /** Solo en los jefes de oleada. */
  boss?: Boss; lock?: Lock; hurtAt?: number; brood?: number;
};
export type Agent = { id: string; name: string; skill: number; cover: number; country: string; arriveAt: number; op: { kind: OpKind; doneAt: number } | null;
  /** País de su escondite, pistas que ha dejado y, si es durmiente, desde cuándo está listo. */
  lair?: string; traces?: number; asleep?: number };
/** Red de espionaje. `doubles`: agentes del rival que trabajan para este jugador. */
export type Network = { agents: Agent[]; prisoners: Agent[]; doubles: string[]; wiretapUntil: number;
  files: Dossier[]; firewall: Record<CyberKind, number>; outages: { country: string; kind: CyberKind; until: number }[]; cyberAt: number; embassies: string[] };
/** Borrasca que cruza el mapa. */
export type Front = { id: string; lat: number; lon: number; km: number; speed: number; drift: number; until: number };
/** Mercante en el mar: lo ve todo el mundo. */
export type Convoy = { id: string; owner: Slot; to: string; value: number; route: Route };
export type Bid = { yes: boolean; amount: number };
/** Asuntos del mundo compartidos: mercado, ONU y prensa. */
export type WorldState = {
  market: Partial<Record<Resource, number>>; assembly: { kind: LawKind; until: number; target?: Slot; bids: [Bid | null, Bid | null] } | null; nextAssembly: number;
  laws: { kind: LawKind; until: number; target?: Slot }[]; wire: string[]; papers: { day: number; at: number; news: { text: string; fake?: Slot }[] }[]; nextPaper: number;
};
/** Asuntos propios de cada jugador; el rival no los ve. */
export type Affairs = { dilemma: { id: string; country: string; until: number } | null; nextDilemma: number; seen: string[]; objectives: { id: string; done: boolean }[]; trades: number; votes: number; planted: string | null };
export type Scan = { owner: Slot; lat: number; lon: number; km: number; until: number };
export type Site = { id: string; owner: Slot; body: string; name: string; lat: number; lon: number; hp: number; modules: Record<SiteModuleKind, number>; queue: Job[]; foundedAt: number; crew?: number; crewSince?: number; firedAt?: number; mood?: number; autonomy?: true };
export type Mission = { id: string; owner: Slot; kind: 'found' | 'reinforce' | 'assault' | 'probe' | 'mine' | 'flight' | 'crew' | 'hunt'; body: string; site?: string; lat: number; lon: number; strength: number; from: LatLon; departAt: number; arriveAt: number; /** Nota del aterrizaje manual y provecho del sobrevuelo. */ grade?: 0 | 1 | 2 | 3; slung?: number; escort?: number; /** Fin del oxígeno tras una avería; 0 si ya la rescataron. */ trouble?: number };

export type GameEvent = { id: number; at: number; to: Slot | -1; level: 'info' | 'good' | 'bad'; text: string; lat?: number; lon?: number };
export type Stats = { built: number; lost: number; killed: number; conquered: number; launched: number; studied: number };

export type Player = {
  slot: Slot; name: string; color: string; home: string; flag: FlagSpec; ready: boolean; connected: boolean;
  stock: Record<Resource, number>; income: Record<Resource, number>; science: number; productionShare: number;
  techs: Record<string, true>; research: { id: string; done: number } | null; researchQueue: string[];
  projects: Record<string, Project>; designs: Record<string, Design>; speedVote: number; stats: Stats;
  /** Horas de juego que lleva reteniendo la capital enemiga. */
  capitalHold: number;
  /** Puntos del modo de juego. */
  score: number;
  /** Hitos espaciales logrados → instante de juego. */
  milestones: Record<string, number>;
  /** Expediciones: cuerpo → paso completado (1 sonda, 2 desembarco, 3 objetivo). */
  campaign: Record<string, number>;
  /** Cargamentos traídos de cada asteroide. */
  cargo: Record<string, number>;
  /** Vuelos tripulados completados y ciencia pendiente de aplicar. */
  flights: number; insight: number;
  /** Red en modo seguro ante una tormenta solar. */
  shelter: boolean;
  affairs: Affairs;
  network: Network;
  shares: Record<string, number>; cartel: Resource | null; materials: Partial<Record<Material, number>>;
  wantsPact: boolean;
  ark: { parts: number; next: number; lost?: boolean };
  generals: General[];
  budget: { id: string; since: number };
  debt: { amount: number; since: number; warned?: boolean } | null;
  routes: { from: string; to: string; next: number; trips: number; ship?: string }[];
  doctrine: { id: string; since: number } | null;
  /** Respuesta nuclear automática. */
  deadHand: boolean;
};

export type EndReason = 'ark' | 'capital' | 'production' | 'surrender' | 'points' | 'time' | 'defended' | 'fallen' | 'winter' | 'government' | 'eye' | 'tour' | 'shared' | 'robbed' | 'greed';
export type GameState = {
  version: 1; code: string; phase: 'lobby' | 'playing' | 'ended'; mode: ModeId; balanced: boolean; pace: Pace; tension: number;
  world: WorldState;
  /** Modificadores elegidos en la sala, turno en curso, bandos intercambiados, países ocupados y fecha del reto. */
  rules: string[]; turn: { n: number; left: number; wait: number; ready: [boolean, boolean] } | null; swap: boolean; occupied: string[]; daily: string | null;
  planet: Planet; deep: Deep; perils: Perils; bourse: Bourse; /** Ventaja económica de cada lado. */ edge: [number, number]; /** Veces que se ha vuelto atrás. */ rewinds: number; pilot: Pilot; /** Defensa en equipo. */ team: Team; /** Tratos entre los dos bandos. */ table: Table; field: Field; arena: Arena; /** Plazas que no ocupa una persona e inteligencia que decide en cada una. */ robots: [MindKind | null, MindKind | null]; minds: [Mind | null, Mind | null]; defector: Defector | null; nextDefector: number;
  ice: Slot | -1; mars: { stage: number; by: [number, number]; next: number };
  convoys: Record<string, Convoy>; wonders: Record<string, { done: [number, number]; owner: Slot | -1; country?: string }>;
  history: History;
  fronts: Front[]; doom: number;
  calls: { id: number; from: Slot; at: number; text: string }[]; pings: { id: number; from: Slot; lat: number; lon: number; at: number }[]; pact: { until: number } | null;
  threats: Threat[]; nextThreat: number; wave: number; storm: { from: number; until: number; hit: boolean } | null; craters: { lat: number; lon: number; km: number; at: number; nuclear?: boolean }[];
  /** Escudo común, daño evitado por cada uno e integridad de la Tierra en el modo cooperativo. */
  sentinel: { done: number; given: [number, number] }; defended: [number, number]; integrity: number; now: number; startedAt: number; speed: number;
  seq: number; random: number; players: [Player | null, Player | null];
  countries: Record<string, CountryState>; units: Record<string, Unit>; missiles: Record<string, Missile>;
  satellites: Record<string, Satellite>; scans: Scan[]; sites: Record<string, Site>; missions: Record<string, Mission>;
  events: GameEvent[]; tactical: Tactical | null;
  result: { winner: Slot; reason: EndReason; at: number } | null;
};
export type { Cost };
