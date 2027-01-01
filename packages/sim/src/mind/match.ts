import { Game, type World } from '../engine.ts';
import { outcomeOf, type ModeId } from '../modes.ts';
import type { Slot } from '../types.ts';
import { BRAINS, freshMind, think, type Brain, type BrainId, type Decision } from './mind.ts';
import type { Aim } from './choices.ts';

/** Quien juega una partida simulada: una inteligencia del juego o unos pesos sueltos. */
export type Fighter = { brain: BrainId } | { label: string; weights: Record<Aim, number>; bold: number };
export const fighterName = (f: Fighter) => ('brain' in f ? BRAINS[f.brain].name : f.label);
export type MatchSetup = { mode: ModeId; seed: number; homes: [string, string]; hours: number };
export type MatchResult = { winner: Slot | null; how: 'win' | 'both' | 'none' | null; reason: string | null; hours: number; share: [number, number]; lands: [number, number]; made: [number, number]; refused: [number, number] };
/** Parejas de países parecidos, para que el origen no decida la partida. */
export const FAIR_HOMES: [string, string][] = [['ESP', 'POL'], ['DEU', 'TUR'], ['BRA', 'ARG'], ['IND', 'THA'], ['ZAF', 'NGA'], ['CAN', 'MEX']];

/** Juega una partida entera entre dos inteligencias. El mismo montaje da siempre el mismo resultado. */
export function playMatch(world: World, sides: readonly [Fighter, Fighter], o: MatchSetup, watch?: (g: Game, seen: Decision[]) => void): MatchResult {
  const g = new Game(world, { code: 'TORNEO', now: Date.UTC(2027, 0, 1, 9), seed: o.seed }), s = g.state, log: Decision[] = [];
  for (const f of sides) g.addPlayer(fighterName(f));
  g.command(0, { type: 'mode', mode: o.mode });
  s.minds = sides.map(f => ('brain' in f ? freshMind(f.brain) : { ...freshMind('custom', f.label), weights: { ...f.weights }, bold: f.bold })) as typeof s.minds;
  for (const k of [0, 1] as const) { const e = g.command(k, { type: 'profile', home: o.homes[k], ready: true }); if (e) throw new Error(`${o.homes[k]}: ${e}`); }
  while (s.phase === 'playing' && (s.now - s.startedAt) / 3.6e6 < o.hours) {
    for (const k of [0, 1] as const) { const r = think(g, k); if (watch) { log.push(...r.decisions); for (const e of r.effects) { const d = log.findLast(x => x.slot === e.slot && x.n === e.n); if (d) d.effect = e.effect; } } }
    g.tick(s.tactical ? 5 : 15, 1); watch?.(g, log);
  }
  const how = s.result && outcomeOf(s.result.reason), both = <T>(f: (k: Slot) => T): [T, T] => [f(0), f(1)];
  return {
    how, winner: how === 'win' ? s.result!.winner as Slot : null, reason: s.result?.reason ?? null, hours: (s.now - s.startedAt) / 3.6e6, share: both(k => g.player(k).productionShare),
    lands: both(k => Object.values(s.countries).filter(c => c.owner === k).length), made: both(k => s.minds[k]!.tally.made), refused: both(k => s.minds[k]!.tally.refused),
  };
}

/** Qué valor tendría que pesar distinto para preferir otra opción. null si ningún cambio razonable lo consigue. */
export function flip(d: Pick<Decision, 'options' | 'picked'>): { aim: Aim; factor: number; text: string } | null {
  const p = d.options.find(o => o.id === d.picked); let best: { aim: Aim; factor: number; text: string } | null = null;
  if (!p) return null;
  for (const o of d.options) if (o !== p) for (const aim of new Set([...p.parts, ...o.parts].map(x => x.aim))) {
    const of = (x: typeof p) => x.parts.find(y => y.aim === aim)?.value ?? 0, gap = of(o) - of(p);
    if (Math.abs(gap) < 0.01) continue;
    const factor = 1 + (p.score - o.score) / gap;
    if (factor >= 0.1 && factor <= 4 && (!best || Math.abs(Math.log(factor)) < Math.abs(Math.log(best.factor)))) best = { aim, factor, text: o.text };
  }
  return best;
}

/** Peso aleatorio pequeño alrededor de un valor, con la campana de Box-Muller. */
const jitter = (rnd: () => number) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
export type Genome = { weights: Record<Aim, number>; bold: number };
export const MUTATION = 0.28;
/** Una cría: cada valor sale de uno de los padres y luego se altera un poco. */
export function breed(a: Genome, b: Genome, max: number, rnd: () => number = Math.random, size = MUTATION): Genome {
  const round = (n: number, top: number) => Math.round(Math.max(0, Math.min(top, n)) * 100) / 100;
  return { weights: Object.fromEntries((Object.keys(a.weights) as Aim[]).map(k => [k, round((rnd() < 0.5 ? a : b).weights[k] + jitter(rnd) * size, max)])) as Record<Aim, number>, bold: round((rnd() < 0.5 ? a : b).bold + jitter(rnd) * size * 0.35, 1) };
}
/** Nota de una partida para un bando: 1 si gana, 0 si pierde y, si no acaba, según el reparto de la producción. */
export function fitness(r: MatchResult, slot: Slot): number {
  if (r.how === 'win') return r.winner === slot ? 1 : 0;
  if (r.how === 'both') return 1; if (r.how === 'none') return 0;
  const a = r.share[slot], b = r.share[1 - slot]!; return 0.25 + 0.5 * (a / Math.max(1e-6, a + b));
}
/** Intervalo de confianza del 95 % de una proporción (Wilson). Con pocas partidas es muy ancho, y eso es lo que hay que ver. */
export function interval(won: number, played: number): [number, number] {
  if (!played) return [0, 1];
  const z = 1.96, p = won / played, d = 1 + z * z / played, c = (p + z * z / (2 * played)) / d, w = (z / d) * Math.sqrt(p * (1 - p) / played + z * z / (4 * played * played));
  return [Math.max(0, c - w), Math.min(1, c + w)];
}

/**
 * Termómetro: probabilidad de ganar con lo que se ve, en modo Conquista.
 * Regresión logística de `tools/ia/termometro_ajuste.py` con 207 partidas entre inteligencias.
 * Con 51 partidas apartadas acierta el 79 % de las veces: el 61 % en las doce primeras horas y el 87 % pasadas 72.
 */
const CHANCE = [-0.721, 2.115, 2.196, 0.322, 2.956, -0.758, -0.223] as const;
export function winChance(f: Record<string, number>): number {
  const v = (k: string) => f[k] ?? 0, h = Math.min(1, v('hora') / 100), share = Math.log((v('produccion') + 0.3) / (v('produccionRival') + 0.3)), lands = Math.log((v('paises') + 1) / (v('paisesRival') + 1));
  const x = [share * (1 - h), share * h, lands * (1 - h), lands * h, Math.log1p(v('fuerza')) * h - 5.5 * h, Math.log1p(v('ciencia')) - 3, 1];
  return 1 / (1 + Math.exp(-x.reduce((t, n, i) => t + n * CHANCE[i]!, 0)));
}
