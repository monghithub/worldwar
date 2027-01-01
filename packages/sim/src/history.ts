import type { Game } from './engine.ts';
import { HOUR } from './engine.ts';
import type { Player, Slot } from './types.ts';

/** Muestra periódica: producción (0-1), unidades, estudios y países de cada jugador. */
export type Sample = { h: number; v: [number[], number[]] };
/** Quién controla cada país desde cada momento, para repetir la partida sobre el mapa. */
export type Move = { h: number; id: string; owner: Slot | -1 };
export type History = { samples: Sample[]; moves: Move[]; owners: Record<string, Slot>; next: number; every: number; /** Sucesos públicos, para la crónica final. */ log: { h: number; text: string }[] };
export const METRICS = [{ name: 'Producción mundial', pct: true }, { name: 'Unidades militares' }, { name: 'Estudios terminados' }, { name: 'Países controlados' }] as const;
const MAX_SAMPLES = 240;
export const freshHistory = (): History => ({ samples: [], moves: [], owners: {}, next: 0, every: 1, log: [] });

export function record(g: Game, force = false): void {
  const s = g.state, h = (s.now - s.startedAt) / HOUR, x = s.history;
  for (const n of g.nations) {
    const o = s.countries[n.id]!.owner, was = x.owners[n.id] ?? -1;
    if (o === was) continue;
    x.moves.push({ h, id: n.id, owner: o });
    if (o === -1) delete x.owners[n.id]; else x.owners[n.id] = o;
  }
  if (!force && h < x.next) return;
  x.next = h + x.every;
  const army = [0, 0], land = [0, 0];
  for (const u of Object.values(s.units)) if (g.stats(u).domain !== 'static') army[u.owner]! += u.size;
  for (const o of Object.values(x.owners)) land[o]!++;
  const v = (s.players as Player[]).map(p => [p.productionShare, army[p.slot]!, p.stats.studied, land[p.slot]!]) as Sample['v'];
  x.samples.push({ h, v });
  // Partidas largas: la mitad de detalle antes que crecer sin límite
  if (x.samples.length > MAX_SAMPLES) { x.samples = x.samples.filter((_, i) => i % 2 === 0); x.every *= 2; }
}
/** Dueños en una hora concreta de la partida. */
export function ownersAt(x: Pick<History, 'moves'>, h: number): Record<string, Slot> {
  const out: Record<string, Slot> = {};
  for (const m of x.moves) { if (m.h > h) break; if (m.owner === -1) delete out[m.id]; else out[m.id] = m.owner; }
  return out;
}
