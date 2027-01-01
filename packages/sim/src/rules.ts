import { HOUR, powerOf, type Game } from './engine.ts';
import type { ModeId } from './modes.ts';
import { nextRandom } from './rng.ts';
import type { GameState, Nation, Player, Slot } from './types.ts';

// ───────── Modificadores de partida ─────────
/** Frecuencia de los sucesos del mundo. */
export const PACES = { calm: { name: 'Mundo tranquilo', rate: 0.5 }, normal: { name: 'Mundo normal', rate: 1 }, wild: { name: 'Mundo desatado', rate: 1.9 } } as const;
export type Pace = keyof typeof PACES;
export const paceOf = (s: Pick<GameState, 'pace'>) => PACES[s.pace].rate;
export const MAX_RULES = 3;
/** Ventajas económicas que se pueden dar a un lado. */
export const EDGES = [0.5, 0.75, 1, 1.5, 2] as const;
export const RULE_CARDS: Record<string, { name: string; about: string }> = {
  winter: { name: 'Invierno eterno', about: 'Nieva a partir de los 30 grados de latitud, todo el año.' },
  storms: { name: 'Mar de tormentas', about: 'El triple de borrascas a la vez.' },
  grounded: { name: 'Cielo cerrado', about: 'Nadie puede construir aviones.' },
  market: { name: 'Mercado loco', about: 'Los precios saltan sin aviso.' },
  armed: { name: 'Mundo armado', about: 'Las guarniciones se duplican.' },
  clear: { name: 'Sin secretos', about: 'Los dos lo veis todo.' },
  meteors: { name: 'Lluvia de asteroides', about: 'Las amenazas llegan tres veces más a menudo.' },
  continent: { name: 'Guerra continental', about: 'Solo se combate en los continentes de las dos capitales.' },
  endless: { name: 'Defensa sin fin', about: 'Solo en Defensa de la Tierra: las oleadas no acaban y son cada vez más duras.' },
  genius: { name: 'Ciencia desatada', about: 'Los estudios avanzan al doble de velocidad.' },
};
export const hasRule = (s: Pick<GameState, 'rules'>, id: string) => s.rules.includes(id);
export const parseRules = (x: unknown): string[] | null => Array.isArray(x) && x.length <= MAX_RULES && x.every(r => typeof r === 'string' && Object.hasOwn(RULE_CARDS, r)) && new Set(x).size === x.length ? [...x as string[]] : null;

// ───────── Turnos ─────────
export const TURN = { hours: 6, seconds: 120, speed: 30 };
/** Avanza una partida por turnos. Devuelve las horas que toca simular ahora. */
export function turnHours(s: GameState, seconds: number): number {
  const t = s.turn!;
  if (s.speed === 0) return 0;
  if (t.left <= 1e-9) {
    t.wait = Math.max(0, t.wait - seconds);
    if (!t.ready.every(Boolean) && t.wait > 0) return 0;
    t.n++; t.left = TURN.hours; t.ready = [false, false];
  }
  const h = Math.min(t.left, (seconds * TURN.speed) / 60);
  t.left -= h; if (t.left <= 1e-9) { t.left = 0; t.wait = TURN.seconds; }
  return h;
}

// ───────── Imperio contra Resistencia ─────────
export const EMPIRE_SIZE = 10, FREE_TO_WIN = 6;
export const empireSlot = (s: Pick<GameState, 'swap'>): Slot => (s.swap ? 1 : 0);
/** Reparte el imperio por vecindad a partir de su capital, sin tocar el país de la resistencia. */
export function setUpEmpire(g: Game): void {
  const s = g.state, e = empireSlot(s), r = (1 - e) as Slot, emp = g.player(e), reb = g.player(r), list: string[] = [], seen = new Set([emp.home, reb.home]);
  for (let edge: Nation[] = [g.nation[emp.home]!]; edge.length && list.length < EMPIRE_SIZE;) {
    const next = edge.flatMap(n => n.neighbors).filter(id => !seen.has(id) && g.nation[id]?.playable && (seen.add(id), true)).map(id => g.nation[id]!).sort((a, b) => powerOf(b) - powerOf(a));
    for (const n of next) if (list.length < EMPIRE_SIZE) list.push(n.id);
    edge = next;
  }
  // Islas y países aislados completan el imperio con los más cercanos en importancia
  for (const n of [...g.nations].sort((a, b) => Math.abs(powerOf(a) - 2) - Math.abs(powerOf(b) - 2))) if (list.length < EMPIRE_SIZE && n.playable && !seen.has(n.id)) { seen.add(n.id); list.push(n.id); }
  for (const id of list) { const c = s.countries[id]!; Object.assign(c, { owner: e, ally: -1, unrest: 35, since: s.now - 1000 * HOUR }); c.attitude[r] = 40; }
  s.occupied = list;
  for (let i = 0; i < 4; i++) { g.spawn(e, 'armor', list[i % list.length]!); g.spawn(r, 'infantry', reb.home); }
  for (const n of g.nations) { const c = s.countries[n.id]!; if (c.owner === -1) { c.attitude[r] = Math.min(100, c.attitude[r] + 30); c.attitude[e] = Math.max(-100, c.attitude[e] - 20); } }
  reb.stock.money += 1500;
  g.emit(e, 'info', `Gobiernas ${EMPIRE_SIZE} países ocupados que no te quieren. Consérvalos ${120} horas`);
  g.emit(r, 'info', `Libera ${FREE_TO_WIN} de los ${EMPIRE_SIZE} países ocupados: por las armas o encendiendo la revuelta`);
}
/** ¿País ocupado por el imperio desde el principio? Su descontento crece y, si estalla, se une a la resistencia. */
export const isOccupied = (s: GameState, id: string) => s.mode === 'empire' && s.occupied.includes(id) && s.countries[id]!.owner === empireSlot(s);

// ───────── Reto del día ─────────
const DAILY_MODES: ModeId[] = ['conquest', 'blitz', 'keys', 'coldwar', 'spacerace', 'shadows', 'turns'];
export type Daily = { day: string; homes: [string, string]; mode: ModeId; rules: string[] };
export function dailyOf(now: number, nations: readonly Nation[]): Daily {
  const day = new Date(now).toISOString().slice(0, 10), rng = { random: [...day].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) | 0 }, pick = <T,>(l: readonly T[]): T => l[Math.floor(nextRandom(rng) * l.length)]!;
  for (let i = 0; i < 4; i++) nextRandom(rng);
  const pool = nations.filter(n => n.playable && powerOf(n) > 1), a = pick(pool), b = pick(pool.filter(n => n.continent !== a.continent && Math.abs(powerOf(n) - powerOf(a)) < 2.5).concat(a === pool[0] ? pool[1]! : pool[0]!)), cards = Object.keys(RULE_CARDS).filter(c => c !== 'endless'), one = pick(cards);
  return { day, homes: [a.id, b.id], mode: pick(DAILY_MODES), rules: [one, pick(cards.filter(c => c !== one))] };
}
export function applyDaily(g: Game): void {
  const s = g.state, d = dailyOf(s.now, g.nations); s.mode = d.mode; s.rules = d.rules; s.balanced = true; s.daily = d.day; s.swap = false;
  for (const p of s.players) if (p) settleDaily(g, p);
}
export function settleDaily(g: Game, p: Player): void { const n = g.nation[dailyOf(g.state.now, g.nations).homes[p.slot]]!; p.home = n.id; p.flag = { kind: 'country', iso: n.iso }; p.ready = false; }
