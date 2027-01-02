import { randomUUID } from 'node:crypto';
import { facts, isLab, MODES, viewFor, winChance, type Game, type GameState, type ModeId, type Slot } from '@worldwar/sim';

/**
 * Uso del juego por personas: qué abren, qué ordenan, qué se les rechaza y cuándo lo dejan. No lleva nombres, correos, IP, países,
 * códigos de partida ni textos escritos por nadie, y la partida guardada no apunta a su registro. Cada vez que se abre una
 * partida nace un registro nuevo: retomarla otro día es otra sesión.
 */
export const KEEP_DAYS = 90;
export const PANELS = ['map', 'assault', 'country', 'army', 'research', 'design', 'space', 'defense', 'world', 'spies', 'economy', 'planet', 'trade', 'mind', 'match'] as const;
export const DEVICES = ['desktop', 'tablet', 'mobile'] as const, ENGINES = ['WebGPU', 'WebGL2'] as const;
/** Preguntas del final. Todas cerradas: así no puede acabar ningún nombre en el registro. */
export const SURVEY = { clear: 5, hard: 5, length: 3, again: 3 } as const;
/** Tramos de fotogramas por segundo: menos de 20, 30, 45 y 55, y el resto. */
export const FPS_STEPS = [20, 30, 45, 55] as const;

type Survey = Record<keyof typeof SURVEY, number>;
type Count = Record<string, number>;
export type Seat = {
  device: string | null; engine: string | null; fps: number[]; panels: Record<string, { opens: number; seconds: number }>; last: string | null;
  orders: Count; rejects: Count; drops: number; survey: Survey | null;
};
export type Usage = {
  v: 1; mode: ModeId; rules: string[]; way: 'duo' | 'solo' | 'console'; resumed: boolean;
  minutes: number; paused: number; pauses: number; fromHour: number; hours: number;
  /** Motivo del final, o null si la sesión se cortó sin acabar la partida. */
  end: string | null; winner: Slot | null;
  /** Termómetro de victoria de la plaza 0 al pasar por cada día de juego, solo en Conquista. */
  chance: number[]; seats: [Seat | null, Seat | null];
};

const HOUR = 3_600_000, blank = (): Seat => ({ device: null, engine: null, fps: [0, 0, 0, 0, 0], panels: {}, last: null, orders: {}, rejects: {}, drops: 0, survey: null });
const among = <T extends string>(list: readonly T[], x: unknown): T | null => (list as readonly unknown[]).includes(x) ? x as T : null;
const bounded = (x: unknown, max: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0);
const add = (c: Count, k: string) => { c[k] = (c[k] ?? 0) + 1; };
const hoursOf = (s: GameState) => Math.round((s.now - s.startedAt) / HOUR);

export class UsageLog {
  readonly id = randomUUID();
  readonly data: Usage;
  private clock = 0; private still = 0; private stopped = false;
  constructor(s: GameState, resumed: boolean) {
    const seat = (k: Slot) => (s.players[k] && !s.robots[k] ? blank() : null);
    this.data = { v: 1, mode: s.mode, rules: [...s.rules], way: s.robots.includes('console') ? 'console' : isLab(s) ? 'solo' : 'duo', resumed, minutes: 0, paused: 0, pauses: 0, fromHour: hoursOf(s), hours: hoursOf(s), end: null, winner: null, chance: [], seats: [seat(0), seat(1)] };
  }
  /** Si juega el ordenador por los dos lados no hay nada que aprender de las personas. */
  static worth = (s: GameState): boolean => s.players.some(p => p && !s.robots[p.slot] && !s.minds[p.slot]);

  tick(ms: number, g: Game): void {
    const s = g.state, d = this.data;
    if (s.phase !== 'playing') return;
    const still = s.speed === 0 && !s.tactical && !s.turn;
    this.clock += ms; if (still) this.still += ms;
    if (still && !this.stopped) d.pauses++;
    this.stopped = still;
    d.minutes = Math.round(this.clock / 6000) / 10; d.paused = Math.round(this.still / 6000) / 10; d.hours = hoursOf(s);
    // En una sesión retomada, los días anteriores no se conocen: la lista empieza donde empieza la sesión
    if (s.mode === 'conquest' && d.chance.length < 60 && d.hours >= d.fromHour + 24 * (d.chance.length + 1)) d.chance.push(Math.round(winChance(facts(viewFor(g, 0))) * 1000) / 1000);
  }
  /** Cuenta una orden. Solo entran tipos que el motor conoce: lo que llega de la red no se escribe tal cual. */
  order(slot: Slot, type: string, error: string | null): void {
    const seat = this.data.seats[slot];
    if (!seat || error === 'Orden desconocida' || !/^[a-zA-Z]{2,20}$/.test(type)) return;
    add(error ? seat.rejects : seat.orders, type);
  }
  drop(slot: Slot): void { const seat = this.data.seats[slot]; if (seat && this.data.end === null) seat.drops++; }
  finish(s: GameState): void { this.data.end = s.result?.reason ?? null; this.data.winner = s.result?.winner ?? null; this.data.hours = hoursOf(s); }
  /** Lo que mide el navegador cada medio minuto. Devuelve si había algo válido. */
  report(slot: Slot, m: unknown): boolean {
    const seat = this.data.seats[slot];
    if (!seat || typeof m !== 'object' || m === null) return false;
    const o = m as Record<string, unknown>;
    if (o.survey !== undefined) return this.answer(seat, o.survey);
    seat.device = among(DEVICES, o.device) ?? seat.device; seat.engine = among(ENGINES, o.engine) ?? seat.engine; seat.last = among(PANELS, o.last) ?? seat.last;
    if (typeof o.fps === 'number' && o.fps > 0) { const i = FPS_STEPS.findIndex(n => (o.fps as number) < n); seat.fps[i < 0 ? 4 : i]!++; }
    if (typeof o.panels === 'object' && o.panels !== null) for (const p of PANELS) {
      const x = (o.panels as Record<string, unknown>)[p];
      if (!Array.isArray(x)) continue;
      const t = (seat.panels[p] ??= { opens: 0, seconds: 0 }); t.opens += bounded(x[0], 60); t.seconds += bounded(x[1], 60);
    }
    return true;
  }
  private answer(seat: Seat, x: unknown): boolean {
    if (this.data.end === null || typeof x !== 'object' || x === null) return false;
    const o = x as Record<string, unknown>, out = {} as Survey;
    for (const [k, max] of Object.entries(SURVEY) as [keyof Survey, number][]) { const n = o[k]; if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > max) return false; out[k] = n; }
    seat.survey = out; return true;
  }
}

// ───────── Informe ─────────
/** Partidas entre inteligencias de `tools/ia/referencia.mts`, para comparar. */
export type Bots = Record<string, { played: number; decided: number; hours: number | null }>;
const median = (xs: number[]): number | null => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i]! : Math.round((s[i - 1]! + s[i]!) * 5) / 10; };
const mean = (xs: number[]): number | null => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

export function summarize(list: readonly Usage[], bots: Bots) {
  const people = list.flatMap(u => u.seats.filter(x => x !== null).map(s => ({ u, s }))), whole = list.filter(u => !u.resumed && u.end !== null && u.end !== 'surrender');
  const sum = (pick: (s: Seat) => Count) => { const t: Count = {}; for (const { s } of people) for (const [k, n] of Object.entries(pick(s))) t[k] = (t[k] ?? 0) + n; return t; };
  const orders = sum(s => s.orders), rejects = sum(s => s.rejects), last: Count = {};
  for (const { u, s } of people) if (u.end === null && s.last) add(last, s.last);
  // Una muestra por día de juego; el error de Brier es 0 si acierta siempre y 0,25 si dice siempre el 50 %
  const forecast = list.filter(u => u.mode === 'conquest' && u.winner !== null).flatMap(u => u.chance.map(p => ({ p, won: u.winner === 0 ? 1 : 0 })));
  return {
    sessions: list.length, people: people.length, finished: list.filter(u => u.end !== null).length, minutes: median(list.map(u => u.minutes)), paused: mean(list.filter(u => u.minutes > 0).map(u => u.paused / u.minutes)),
    drops: people.reduce((t, { s }) => t + s.drops, 0),
    // La duración solo se compara en partidas jugadas de una sentada hasta el final: las inteligencias no se rinden
    modes: [...new Set(list.map(u => u.mode))].map(mode => { const all = list.filter(u => u.mode === mode), done = whole.filter(u => u.mode === mode); return { mode, name: MODES[mode]?.name ?? mode, sessions: all.length, finished: all.filter(u => u.end !== null).length, whole: done.length, minutes: median(done.map(u => u.minutes)), hours: median(done.map(u => u.hours)), bots: bots[mode] ?? null }; }).sort((a, b) => b.sessions - a.sessions),
    panels: PANELS.map(id => { const used = people.filter(({ s }) => s.panels[id]?.opens || s.panels[id]?.seconds); return { id, people: used.length, minutes: mean(used.map(({ s }) => s.panels[id]!.seconds / 60)), last: last[id] ?? 0 }; }).sort((a, b) => b.people - a.people || (b.minutes ?? 0) - (a.minutes ?? 0)),
    orders: [...new Set([...Object.keys(orders), ...Object.keys(rejects)])].map(type => ({ type, done: orders[type] ?? 0, refused: rejects[type] ?? 0 })).sort((a, b) => b.refused - a.refused || b.done - a.done),
    devices: DEVICES.map(device => { const on = people.filter(({ s }) => s.device === device), fps = on.reduce((t, { s }) => t.map((n, i) => n + s.fps[i]!), [0, 0, 0, 0, 0]), total = fps.reduce((a, b) => a + b, 0); return { device, people: on.length, slow: total ? (fps[0]! + fps[1]!) / total : null }; }).filter(d => d.people),
    survey: { answers: people.filter(({ s }) => s.survey).length, ...Object.fromEntries((Object.keys(SURVEY) as (keyof Survey)[]).map(k => [k, mean(people.flatMap(({ s }) => (s.survey ? [s.survey[k]] : [])))])) } as { answers: number } & Record<keyof Survey, number | null>,
    forecast: { games: list.filter(u => u.mode === 'conquest' && u.winner !== null && u.chance.length).length, samples: forecast.length, brier: mean(forecast.map(f => (f.p - f.won) ** 2)), right: mean(forecast.map(f => ((f.p >= 0.5 ? 1 : 0) === f.won ? 1 : 0))) },
  };
}
export type Report = ReturnType<typeof summarize>;
