import { HOUR, powerOf, type Command, type Game } from '../engine.ts';
import { distanceKm, type LatLon } from '../geo.ts';
import { modeOf, type ModeId } from '../modes.ts';
import { nextRandom } from '../rng.ts';
import { empireSlot } from '../rules.ts';
import type { GameState, Player, Slot } from '../types.ts';
import { viewFor } from '../view.ts';
import { speak } from './voice.ts';
import { choicesOf, facts, TOPICS, TRAIT_NAMES, type Aim, type Choice, type Topic } from './choices.ts';

export type Brain = {
  name: string; about: string; style: string; level: 1 | 2 | 3;
  /** Horas de juego entre una reflexión y otra, decisiones por vez, ruido al puntuar y tolerancia al riesgo. */
  every: number; moves: number; noise: number; bold: number;
  weights: Record<Aim, number>;
  /** Cambia sus propios valores según lo que le funciona. */
  learns?: true;
};
const even: Record<Aim, number> = { expansion: 1, aggression: 1, security: 1, economy: 1, science: 1, space: 0.8, influence: 0.9, intrigue: 0.8 };
export const BRAINS = {
  recluta: { name: 'Recluta', about: 'Piensa despacio y duda mucho. Para aprender a jugar.', style: 'Valora todo por igual, pero sus cuentas tienen mucho ruido.', level: 1, every: 3, moves: 1, noise: 0.7, bold: 0.35, weights: even },
  estratega: { name: 'Estratega', about: 'Equilibrada. Crece, se protege y ataca cuando le salen las cuentas.', style: 'Pesos parejos, poco ruido y riesgo medido.', level: 3, every: 1, moves: 3, noise: 0.05, bold: 0.5, weights: { ...even, expansion: 1.3, economy: 1.2 } },
  conquistadora: { name: 'Conquistadora', about: 'Todo al ejército. Va a por tu capital en cuanto puede.', style: 'Prima la expansión y la agresión, y acepta riesgos.', level: 3, every: 1, moves: 3, noise: 0.08, bold: 0.8, weights: { ...even, expansion: 1.8, aggression: 1.7, science: 0.6, influence: 0.4, space: 0.3, intrigue: 0.5 } },
  cientifica: { name: 'Científica', about: 'Laboratorios, satélites y otros mundos. Ataca solo si la molestas.', style: 'Prima la ciencia y el espacio. Evita el riesgo.', level: 2, every: 1, moves: 3, noise: 0.06, bold: 0.35, weights: { ...even, science: 1.9, space: 1.8, aggression: 0.35, expansion: 0.9, security: 1.6 } },
  diplomatica: { name: 'Diplomática', about: 'Compra amistades, abre embajadas y gana aliados.', style: 'Prima la influencia y la economía.', level: 2, every: 1, moves: 3, noise: 0.06, bold: 0.4, weights: { ...even, influence: 2, economy: 1.4, aggression: 0.3, expansion: 0.7, intrigue: 1 } },
  sombra: { name: 'Sombra', about: 'Agentes, robos, sabotajes y ciberataques.', style: 'Prima la intriga. Golpea sin dar la cara.', level: 3, every: 1, moves: 3, noise: 0.08, bold: 0.65, weights: { ...even, intrigue: 2.2, aggression: 1.1, science: 1.1, influence: 0.9 } },
  aprendiz: { name: 'Aprendiz', about: 'Empieza sin preferencias y las cambia según lo que le funciona.', style: 'Seis horas después de cada decisión compara qué ha pasado y ajusta sus pesos.', level: 2, every: 1, moves: 3, noise: 0.15, bold: 0.5, weights: even, learns: true },
  azar: { name: 'Al azar', about: 'Elige sin mirar. Sirve de referencia para medir a las demás.', style: 'Cualquier jugada posible, todas con la misma probabilidad.', level: 1, every: 2, moves: 2, noise: 0, bold: 1, weights: even },
} satisfies Record<string, Brain>;
export type BrainId = keyof typeof BRAINS;
/** 'console': decide un programa conectado desde fuera. */
export type MindKind = BrainId | 'console' | 'custom';
export const MAX_WEIGHT = 2.6;
/** Inteligencia diseñada por quien juega: la Estratega con otros valores. */
export const customBrain = (label: string, weights: Record<Aim, number>, bold: number): Brain => ({ ...BRAINS.estratega, name: label, about: 'Diseñada por quien juega.', style: 'Sus pesos salen de los mandos del diseñador.', weights, bold });
export const brainOf = (k: MindKind): Brain | null => (k === 'console' ? null : k === 'custom' ? customBrain('Propia', even, 0.5) : BRAINS[k]);
const brainIn = (m: Mind): Brain => (m.kind === 'custom' ? customBrain(m.label, m.weights, m.bold ?? 0.5) : BRAINS[m.kind as BrainId]);

export type Scored = { id: string; text: string; why: string; score: number; parts: { aim: Aim; value: number }[]; risk: number };
export type Decision = {
  n: number; slot: Slot; at: number; topic: Topic; brain: string; text: string; reason: string;
  /** Las mejores opciones, de mayor a menor, y cuántas había en total. */
  options: Scored[]; total: number; picked: string;
  /** null: la orden se aceptó. */
  error: string | null; facts: Record<string, number>;
  /** Lugar del mundo al que se refiere. */
  place?: LatLon;
  /** Cambios seis horas después. */
  effect?: Record<string, number>;
  /** Milisegundos que tardó en decidir una IA externa. */
  ms?: number;
};
export type Mind = {
  kind: MindKind; label: string; weights: Record<Aim, number>; /** Solo en las diseñadas. */ bold?: number; n: number; nextAt: number; assaultAt: number; turn: number;
  /** Última vez que habló y cómo le iba. */
  voice?: { at: number; lands: number; mood: string | null };
  /** Jugadas rechazadas o recientes que conviene no repetir hasta cierta hora. */
  rest: Record<string, number>;
  open: { n: number; at: number; aims: Partial<Record<Aim, number>>; facts: Record<string, number> }[];
  tally: { made: number; refused: number; waits: number; byTopic: Partial<Record<Topic, number>> };
};
export const freshMind = (kind: MindKind, label = ''): Mind => ({ kind, label: label || (kind === 'console' ? 'IA por consola' : brainOf(kind)!.name), weights: { ...(brainOf(kind)?.weights ?? even) }, n: 0, nextAt: 0, assaultAt: 0, turn: -1, rest: {}, open: [], tally: { made: 0, refused: 0, waits: 0, byTopic: {} } });
export const EFFECT_HOURS = 6;
const WAIT = 0.32;

/** Cada modo premia cosas distintas: la misma personalidad se adapta al objetivo. */
const FOCUS: Record<ModeId, Partial<Record<Aim, number>>> = {
  conquest: {}, blitz: { expansion: 1.4, aggression: 1.2, science: 0.7 }, keys: { expansion: 1.5 }, coldwar: { influence: 1.8, space: 1.5, science: 1.3, aggression: 0.2, expansion: 0.6 }, spacerace: { space: 2.4, science: 1.6 },
  hidden: { aggression: 1.5, intrigue: 1.5, expansion: 1.2 }, siege: { expansion: 1.5, aggression: 1.2 }, tour: { expansion: 1.6 }, loot: { security: 2.2, economy: 1.2, space: 1.3 },
  defense: { security: 2.2, economy: 1.2, space: 1.3, aggression: 0.1 }, turns: { expansion: 1.2 }, empire: {}, shadows: { intrigue: 2.4, economy: 1.2, expansion: 0.6 },
};
function focus(s: Pick<GameState, 'mode' | 'swap'>, slot: Slot): Partial<Record<Aim, number>> {
  if (s.mode === 'empire') return empireSlot(s) === slot ? { security: 2, influence: 0.6 } : { expansion: 1.6, intrigue: 1.6, aggression: 1.3 };
  return FOCUS[s.mode];
}

/** Puntúa una jugada con los valores de una inteligencia y guarda de dónde sale cada punto. */
export function score(c: Choice, weights: Record<Aim, number>, bold: number, bias: Partial<Record<Aim, number>>): Scored {
  const parts = (Object.entries(c.gain) as [Aim, number][]).map(([aim, g]) => ({ aim, value: g * weights[aim] * (bias[aim] ?? 1) })).filter(p => Math.abs(p.value) > 0.005).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)), risk = c.risk * (1.3 - bold);
  return { id: c.id, text: c.text, why: c.why, parts, risk, score: parts.reduce((t, p) => t + p.value, 0) - risk };
}
const num = (n: number) => n.toFixed(2).replace('.', ',');
function explain(best: Scored, next: Scored | undefined, kind: MindKind): string {
  if (kind === 'azar') return 'Elegida al azar entre las posibles.';
  const top = best.parts.slice(0, 2).map(p => `${TRAIT_NAMES[p.aim].toLowerCase()} ${num(p.value)}`).join(' y ').replace(/ y (?=i)/, ' e ');
  return `${best.why} Pesa sobre todo por ${top || 'descarte'}${best.risk > 0.05 ? `, menos ${num(best.risk)} de riesgo` : ''}.${next ? ` Supera a «${next.text}» por ${num(best.score - next.score)}.` : ''}`;
}

const measure = (g: Game, slot: Slot): Record<string, number> => facts(viewFor(g, slot));
const change = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(['produccion', 'produccionRival', 'paises', 'paisesRival', 'ciencia', 'fuerza', 'puntos'].map(k => [k, Math.round(((b[k] ?? 0) - (a[k] ?? 0)) * 10) / 10]).filter(([, v]) => v !== 0));

function placeOf(g: Game, orders: readonly Command[]): { place?: LatLon } {
  for (const o of [...orders].reverse()) {
    const n = typeof o.country === 'string' ? g.nation[o.country] : undefined, t = typeof o.threat === 'string' ? g.state.threats.find(x => x.id === o.threat)?.target : undefined;
    if (n) return { place: { lat: n.capital.lat, lon: n.capital.lon } };
    if (t) return { place: { lat: t.lat, lon: t.lon } };
    if (o.type !== 'mission' && typeof o.lat === 'number' && typeof o.lon === 'number') return { place: { lat: o.lat, lon: o.lon } };
  }
  return {};
}
function apply(g: Game, slot: Slot, orders: Command[]): string | null { let e: string | null = null; for (const o of orders) { e = g.command(slot, o); if (e) return e; } return e; }

/** Anota una decisión, sea de una inteligencia propia o de una IA externa. */
export function note(g: Game, slot: Slot, d: Omit<Decision, 'n' | 'slot' | 'at'>, aims: Partial<Record<Aim, number>> = {}): Decision {
  const m = g.state.minds[slot]!, full: Decision = { ...d, n: ++m.n, slot, at: g.state.now };
  m.tally.byTopic[d.topic] = (m.tally.byTopic[d.topic] ?? 0) + 1;
  if (d.error) m.tally.refused++; else m.tally.made++;
  if (!d.error && !g.state.tactical) { m.open.push({ n: full.n, at: g.state.now, aims, facts: d.facts }); if (m.open.length > 60) m.open.shift(); }
  return full;
}
export type Thoughts = { decisions: Decision[]; effects: { slot: Slot; n: number; effect: Record<string, number> }[] };

/** Revisa qué ha pasado seis horas después de cada decisión. La aprendiz saca conclusiones. */
function review(g: Game, slot: Slot, m: Mind, out: Thoughts): void {
  const due = m.open.filter(o => g.state.now - o.at >= EFFECT_HOURS * HOUR);
  if (!due.length) return;
  const now = measure(g, slot); m.open = m.open.filter(o => !due.includes(o));
  for (const o of due) {
    const effect = change(o.facts, now); out.effects.push({ slot, n: o.n, effect });
    if (m.kind === 'console' || !brainIn(m).learns) continue;
    const luck = Math.max(-1, Math.min(1, ((effect.produccion ?? 0) - (effect.produccionRival ?? 0)) * 0.5 + ((effect.paises ?? 0) - (effect.paisesRival ?? 0)) * 0.35 + (effect.puntos ?? 0) * 0.05 + (effect.ciencia ?? 0) * 0.02));
    for (const [aim, share] of Object.entries(o.aims) as [Aim, number][]) m.weights[aim] = Math.max(0.2, Math.min(MAX_WEIGHT, m.weights[aim] * (1 + 0.07 * luck * Math.max(0, Math.min(1, share)))));
  }
}

/** Una reflexión completa: mira su vista, puntúa las jugadas de cada tema y ordena las mejores. */
export function think(g: Game, slot: Slot): Thoughts {
  const s = g.state, m = s.minds[slot], out: Thoughts = { decisions: [], effects: [] };
  if (!m || s.phase !== 'playing') return out;
  review(g, slot, m, out);
  if (m.kind === 'console') return out;
  const brain = brainIn(m), t = s.tactical;
  if (t) { if (t.winner !== null || Math.abs(t.elapsed - m.assaultAt) < 5) return out; m.assaultAt = t.elapsed; }
  else if (s.turn) { if (s.turn.left > 0 || m.turn === s.turn.n) return out; m.turn = s.turn.n; }
  else if (s.now < m.nextAt) return out;
  if (!t) speak(g, slot, m);
  m.nextAt = s.now + brain.every * HOUR;
  for (const [k, until] of Object.entries(m.rest)) if (until <= s.now) delete m.rest[k];
  // Con las arcas llenas se encargan más cosas a la vez
  const spare = t || brain.level === 1 ? 0 : Math.min(3, Math.floor(s.players[slot]!.stock.money / 1500)), moves = s.turn && !t ? brain.moves * 3 : t ? 2 : brain.moves + spare, used = new Map<Topic, number>();
  for (let i = 0; i < moves; i++) {
    // Cada jugada cambia el tablero, así que se vuelve a mirar
    const view = viewFor(g, slot), all = choicesOf(view, g).filter(c => !(m.rest[c.id]! > s.now) && (used.get(c.topic) ?? 0) < (s.turn || t ? 3 : c.topic === 'build' ? 1 + spare : c.topic === 'war' && spare ? 2 : 1)), bias = focus(s, slot);
    if (!all.length || (s.phase as string) !== 'playing') break;
    const ranked = all.map(c => { const x = score(c, m.weights, brain.bold, bias); if (brain.noise) x.score += (nextRandom(s) - 0.5) * 2 * brain.noise; if (m.kind === 'azar') x.score = nextRandom(s); return { c, x }; }).sort((a, b) => b.x.score - a.x.score), best = ranked[0]!;
    if (m.kind !== 'azar' && best.x.score < WAIT) { m.tally.waits++; break; }
    const same = ranked.filter(r => r.c.topic === best.c.topic), error = apply(g, slot, best.c.orders);
    used.set(best.c.topic, (used.get(best.c.topic) ?? 0) + 1);
    // Lo rechazado no se reintenta en un buen rato; lo demás, tras un descanso corto
    m.rest[best.c.id] = s.now + (error ? 10 : best.c.topic === 'build' || best.c.topic === 'tactics' ? 0 : 3) * HOUR;
    const sum = best.x.parts.reduce((q, p) => q + Math.max(0, p.value), 0) || 1;
    out.decisions.push(note(g, slot, { topic: best.c.topic, brain: m.label, text: best.c.text, reason: explain(best.x, same[1]?.x, m.kind), options: same.slice(0, 5).map(r => r.x), total: same.length, picked: best.c.id, error, facts: facts(view), ...placeOf(g, best.c.orders) }, Object.fromEntries(best.x.parts.map(p => [p.aim, p.value / sum]))));
    if (error && i < moves * 2) { used.set(best.c.topic, 0); }
  }
  if (s.turn && !t && s.turn.left <= 0) g.command(slot, { type: 'endTurn', on: true });
  return out;
}

export type Advice = { brain: BrainId; text: string; reason: string; topic: Topic; score: number; orders: Command[] };
/** Qué haría cada inteligencia del juego en el lugar de ese jugador, sin ruido ni azar. */
export function consult(g: Game, slot: Slot): Advice[] {
  const s = g.state; if (s.phase !== 'playing') return [];
  const all = choicesOf(viewFor(g, slot), g), bias = focus(s, slot);
  return (Object.keys(BRAINS) as BrainId[]).filter(id => id !== 'azar' && id !== 'recluta' && id !== 'aprendiz').flatMap(id => {
    const b: Brain = BRAINS[id], ranked = all.map(c => ({ c, x: score(c, b.weights, b.bold, bias) })).sort((p, q) => q.x.score - p.x.score), best = ranked[0];
    return best ? [{ brain: id, text: best.c.text, reason: explain(best.x, ranked[1]?.x, id), topic: best.c.topic, score: best.x.score, orders: best.c.orders }] : [];
  });
}

// ───────── Sentar a una inteligencia ─────────
/** Lee una inteligencia pedida por la red: una de las del juego o una diseñada con sus pesos. */
function mindFrom(m: Command): Mind | null {
  if (isKind(m.brain)) return freshMind(m.brain);
  if (m.brain !== 'custom' || typeof m.weights !== 'object' || m.weights === null) return null;
  const w = m.weights as Record<string, unknown>, ok = (x: unknown, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max;
  if (!(Object.keys(TRAIT_NAMES) as Aim[]).every(a => ok(w[a], MAX_WEIGHT)) || !ok(m.bold, 1)) return null;
  const label = typeof m.label === 'string' ? m.label.replace(/\s+/g, ' ').trim().slice(0, 20) : '', mind = freshMind('custom', label || 'Propia');
  for (const a of Object.keys(TRAIT_NAMES) as Aim[]) mind.weights[a] = w[a] as number;
  mind.bold = m.bold; return mind;
}
const isKind = (x: unknown): x is BrainId => typeof x === 'string' && Object.hasOwn(BRAINS, x);
export function robotHome(g: Game, human: Player): string {
  const s = g.state, me = g.nation[human.home], pool = g.nations.filter(n => n.playable && n.id !== human.home && powerOf(n) > 2);
  // Un rival parecido en tamaño, ni pegado ni en las antípodas
  const list = me ? pool.map(n => ({ n, v: Math.abs(powerOf(n) - powerOf(me)) + Math.abs(distanceKm(n.capital, me.capital) - 2500) / 1500 })).sort((a, b) => a.v - b.v).slice(0, 8).map(x => x.n) : pool;
  return list[Math.floor(nextRandom(s) * list.length)]!.id;
}
/** Ocupa la plaza libre con una inteligencia, la cambia o la retira (`brain: null`). Solo en la sala. */
export function seatRobot(g: Game, slot: Slot, m: Command): string | null {
  const s = g.state, other = (1 - slot) as Slot, sitting = s.players[other];
  if (s.phase !== 'lobby') return 'La partida ya ha empezado';
  if (sitting && !s.robots[other]) return 'La otra plaza ya la ocupa una persona';
  if (s.robots[other] === 'console') return 'La plaza la ocupa una IA por consola';
  if (m.brain === null) { s.players[other] = null; s.robots[other] = null; s.minds[other] = null; return null; }
  const mind = mindFrom(m); if (!mind) return 'Inteligencia no válida';
  if (!s.players[slot]!.home && !s.daily) return 'Elige antes tu país de origen';
  const wanted = typeof m.home === 'string' ? m.home : sitting?.home || robotHome(g, s.players[slot]!);
  if (!sitting) { g.addPlayer(mind.label); }
  const p = s.players[other]!; s.robots[other] = mind.kind; s.minds[other] = mind; p.name = mind.label;
  if (!s.daily) { const e = g.command(other, { type: 'profile', home: wanted }); if (e) { if (!sitting) { s.players[other] = null; s.robots[other] = null; s.minds[other] = null; } return e; } }
  return g.command(other, { type: 'profile', ready: true });
}
/** Deja que una inteligencia lleve la propia plaza, o se identifica como IA externa (`console`). */
export function autopilot(g: Game, slot: Slot, m: Command): string | null {
  const s = g.state;
  if (s.phase === 'ended') return 'La partida ha terminado';
  if (m.brain === null) { if (s.robots[slot] === 'console') s.robots[slot] = null; s.minds[slot] = null; return null; }
  if (m.brain === 'console') { s.minds[slot] = freshMind('console', typeof m.label === 'string' ? m.label.replace(/\s+/g, ' ').trim().slice(0, 40) : ''); s.robots[slot] = 'console'; return null; }
  const mind = mindFrom(m); if (!mind) return 'Inteligencia no válida';
  s.minds[slot] = { ...mind, nextAt: s.now };
  return null;
}
/** Lo que se enseña de cada inteligencia en la partida. */
export type MindView = { kind: MindKind; label: string; weights: Record<Aim, number>; tally: Mind['tally'] } | null;
export const mindsFor = (s: GameState): [MindView, MindView] => s.minds.map(m => m && { kind: m.kind, label: m.label, weights: Object.fromEntries(Object.entries(m.weights).map(([k, v]) => [k, Math.round(v * 100) / 100])) as Record<Aim, number>, tally: m.tally }) as [MindView, MindView];
/** ¿Juega una sola persona (o ninguna)? Entonces se pueden ver las decisiones de las inteligencias. */
export const isLab = (s: Pick<GameState, 'robots'>) => s.robots.some(Boolean);
