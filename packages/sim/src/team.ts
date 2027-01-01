import { HOUR, own, type Command, type Game } from './engine.ts';
import { modeOf } from './modes.ts';
import { nextRandom } from './rng.ts';
import { insight } from './spaceops.ts';
import { fundSentinel } from './threats.ts';
import type { Player, Slot, Threat } from './types.ts';

// ───────── Defensa en equipo: lo que solo sale bien entre dos ─────────
/** Signos del escudo alienígena. Se pueden decir en voz alta. */
export const SIGNS = [['Ψ', 'psi'], ['Ω', 'omega'], ['Δ', 'delta'], ['Σ', 'sigma'], ['Φ', 'fi'], ['Λ', 'lambda'], ['Θ', 'zeta'], ['Ξ', 'xi']] as const;
/** Escudo de una nave nodriza: una persona ve los signos y la otra la tabla. */
export type Lock = { glyphs: number[]; /** Cifra de cada signo. */ table: number[]; /** Quién ve los signos. */ reader: Slot; /** Hasta cuándo no admite otro intento. */ wait: number };
export const LOCK = { damage: 0.35, retry: 2 };
export const BOSSES = {
  hive: { name: 'Colmena', about: 'Suelta un cosechador cada 6 horas. Derríbala pronto.' },
  mirror: { name: 'Espejo', about: 'Aprende de quien más daño le hace y resiste sus golpes. Repartíos el fuego.' },
  tide: { name: 'Marea', about: 'Se repara si pasa una hora sin recibir daño. No le deis tregua.' },
} as const;
export type Boss = keyof typeof BOSSES;
export const PERKS: Record<string, { name: string; about: string; /** Se puede elegir más de una vez. */ again?: true }> = {
  shield: { name: 'Piezas de regalo', about: 'Seis piezas para el escudo Centinela.', again: true },
  repair: { name: 'Gran reconstrucción', about: 'La Tierra recupera 12 puntos de integridad.', again: true },
  arsenal: { name: 'Arsenal', about: 'Dos impactadores para cada uno.', again: true },
  funds: { name: 'Fondo mundial', about: '1.500 de dinero y 200 de metales para cada uno.', again: true },
  focus: { name: 'Puntería', about: 'Todo vuestro daño contra amenazas sube un 20 %.' },
  coolant: { name: 'Refrigeración', about: 'El cañón orbital se recarga en la mitad de tiempo.' },
  lens: { name: 'Lente', about: 'Los códigos de los escudos tienen tres signos en vez de cuatro.' },
  radar: { name: 'Aviso temprano', about: 'La próxima oleada tarda 10 horas más en llegar.', again: true },
};
export const CANNON = { damage: 500, window: 1, recharge: 24 };
export const OFFER_H = 16;
export type Team = { perks: string[]; offer: { list: string[]; votes: [string | null, string | null]; until: number } | null; /** Llaves giradas del cañón. */ keys: [{ threat: string; at: number } | null, { threat: string; at: number } | null]; ready: number };
export const freshTeam = (): Team => ({ perks: [], offer: null, keys: [null, null], ready: 0 });
const coop = (g: Pick<Game, 'state'>) => modeOf(g.state).war === 'never';
const has = (g: Game, perk: string) => g.state.team.perks.includes(perk);
const robot = (g: Game, slot: Slot) => !!g.state.robots[slot];

/** Prepara una nave nodriza como jefe de oleada. */
export function crown(g: Game, t: Threat, boss: Boss): void {
  const s = g.state, pick = (n: number) => Math.floor(nextRandom(s) * n), digits = [1, 2, 3, 4, 5, 6, 7, 8, 9], table = SIGNS.map(() => digits.splice(pick(digits.length), 1)[0]!);
  t.boss = boss; t.name = BOSSES[boss].name; t.hurtAt = s.now; t.brood = s.now + 6 * HOUR;
  // Entre dos máquinas nadie puede leer el código: se juega sin él
  if (robot(g, 0) && robot(g, 1)) return;
  t.lock = { glyphs: Array.from({ length: has(g, 'lens') ? 3 : 4 }, () => pick(SIGNS.length)), table, reader: pick(2) as Slot, wait: 0 };
}
/** Daño de un jugador a una amenaza, con escudos, jefes y mejoras. Lo apunta a su favor. */
export function deal(g: Game, t: Threat, slot: Slot, amount: number): void {
  const other = t.dealt[1 - slot]!, k = (has(g, 'focus') ? 1.2 : 1) * (t.lock ? LOCK.damage : 1) * (t.boss === 'mirror' && t.dealt[slot] > other + 200 ? 0.3 : 1), d = Math.min(t.hp, amount * k);
  if (d <= 0) return;
  t.hp -= d; t.dealt[slot] += d; if (t.boss) t.hurtAt = g.state.now;
}
/** Lo que un jugador sabe del escudo. Con una máquina al lado, ella comparte su mitad. */
export type LockView = { size: number; wait: number; glyphs: number[] | null; table: number[] | null };
export function lockFor(g: Game, slot: Slot, t: Threat): LockView | undefined {
  const l = t.lock; if (!l) return undefined;
  const all = robot(g, (1 - slot) as Slot);
  return { size: l.glyphs.length, wait: l.wait, glyphs: all || l.reader === slot ? l.glyphs : null, table: all || l.reader !== slot ? l.table : null };
}
export type TeamView = Omit<Team, 'offer'> & { offer: { list: string[]; mine: string | null; theirs: boolean; until: number } | null };
export const teamFor = (g: Game, slot: Slot): TeamView => { const t = g.state.team, o = t.offer; return { ...t, offer: o && { list: o.list, mine: o.votes[slot], theirs: o.votes[1 - slot] !== null, until: o.until } }; };

/** Tras cada dos oleadas se ofrecen tres mejoras. */
export function offerPerks(g: Game, wave: number): void {
  const s = g.state; if (wave % 2 || !coop(g)) return;
  const pool = Object.keys(PERKS).filter(k => PERKS[k]!.again || !s.team.perks.includes(k)), list: string[] = [];
  while (list.length < 3) list.push(pool.splice(Math.floor(nextRandom(s) * pool.length), 1)[0]!);
  s.team.offer = { list, votes: [null, null], until: s.now + OFFER_H * HOUR };
  g.emit(-1, 'good', 'Podéis elegir una mejora para el equipo');
}
function settle(g: Game): void {
  const s = g.state, o = s.team.offer!, [a, b] = o.votes, id = a && b && a !== b ? (nextRandom(s) < 0.5 ? a : b) : a ?? b ?? o.list[0]!;
  s.team.offer = null; s.team.perks.push(id);
  for (const p of s.players as Player[]) {
    if (id === 'arsenal') { g.spawn(p.slot, 'impactor', p.home); g.spawn(p.slot, 'impactor', p.home); }
    if (id === 'funds') { p.stock.money += 1500; p.stock.metals += 200; }
  }
  if (id === 'shield') fundSentinel(g, 6);
  if (id === 'repair') s.integrity = Math.min(100, s.integrity + 12);
  if (id === 'radar') s.nextThreat += 10;
  g.emit(-1, 'good', `Mejora del equipo: ${PERKS[id]!.name}${a && b && a !== b ? '. No había acuerdo y ha decidido la suerte' : ''}`);
}
export function stepTeam(g: Game, dt: number, spawn: (g: Game) => Threat): void {
  const s = g.state, o = s.team.offer;
  if (o && (o.votes.every(Boolean) || s.now >= o.until || (robot(g, 0) && robot(g, 1)))) settle(g);
  for (const k of [0, 1] as const) if (s.team.keys[k] && s.now - s.team.keys[k]!.at > CANNON.window * HOUR) s.team.keys[k] = null;
  for (const t of [...s.threats]) {
    if (t.boss === 'tide' && s.now - (t.hurtAt ?? 0) > HOUR) t.hp = Math.min(t.maxHp, t.hp + 25 * dt);
    if (t.boss === 'hive' && s.now >= (t.brood ?? Infinity) && s.threats.length < 12) { t.brood = s.now + 6 * HOUR; const d = spawn(g); d.lat = t.lat; d.lon = t.lon; g.emit(-1, 'bad', 'La Colmena suelta un cosechador', t); }
  }
}
export function teamCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, other = (1 - p.slot) as Slot;
  if (!coop(g)) return 'Solo en los modos cooperativos';
  if (m.type === 'perk') {
    const o = s.team.offer, id = String(m.perk);
    if (!o || !o.list.includes(id)) return 'Esa mejora no está disponible';
    o.votes[p.slot] = id; if (robot(g, other)) o.votes[other] = id;
    return null;
  }
  const t = own(Object.fromEntries(s.threats.map(x => [x.id, x])), m.threat);
  if (!t) return 'Amenaza no válida';
  if (m.type === 'unlock') {
    const l = t.lock; if (!l) return 'No tiene escudo';
    if (s.now < l.wait) return 'El escudo está en alerta: espera un poco';
    if (typeof m.code !== 'string' || m.code.length !== l.glyphs.length) return `El código tiene ${l.glyphs.length} cifras`;
    if (m.code !== l.glyphs.map(x => l.table[x]).join('')) { l.wait = s.now + LOCK.retry * HOUR; g.emit(-1, 'bad', `Código equivocado: ${t.name} bloquea los intentos ${LOCK.retry} horas`, t); return null; }
    delete t.lock; insight(p, 30); insight(g.player(other), 30);
    g.emit(-1, 'good', `El escudo de ${t.name} ha caído: ahora recibe todo el daño`, t);
    return null;
  }
  // Cañón orbital: dos llaves contra el mismo objetivo
  if (s.now < s.team.ready) return 'El cañón se está recargando';
  s.team.keys[p.slot] = { threat: t.id, at: s.now }; if (robot(g, other)) s.team.keys[other] = { threat: t.id, at: s.now };
  const mate = s.team.keys[other];
  if (!mate || s.now - mate.at > CANNON.window * HOUR) { g.emit(other, 'info', `${p.name} ha girado su llave del cañón contra ${t.name}. Tienes una hora`, t); return null; }
  if (mate.threat !== t.id) return 'Tu llave apunta a otro objetivo que la de tu aliado';
  s.team.keys = [null, null]; s.team.ready = s.now + CANNON.recharge * (has(g, 'coolant') ? 0.5 : 1) * HOUR;
  deal(g, t, 0, CANNON.damage / 2); deal(g, t, 1, CANNON.damage / 2);
  g.emit(-1, 'good', `Las dos llaves giran: el cañón orbital alcanza a ${t.name}`, t);
  return null;
}
