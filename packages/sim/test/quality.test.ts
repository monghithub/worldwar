import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freshMind, Game, HOUR, think, viewFor, type GameState } from '../src/index.ts';
import { FILE, rules } from '../../../tools/dev/reglas.mts';
import { grid, lobby, nations, ok } from './helpers.ts';

/** Partida entre dos inteligencias hasta cierta hora, con guardado opcional a mitad. */
function play(h: number, reload = false): Game {
  let g = lobby(); g.addPlayer('A'); g.addPlayer('B'); g.state.minds = [freshMind('conquistadora'), freshMind('estratega')];
  for (const k of [0, 1] as const) ok(g, k, { type: 'profile', home: k ? 'TUR' : 'DEU', ready: true });
  for (let i = 0; g.state.phase === 'playing' && g.state.now - g.state.startedAt < h * HOUR; i++) { if (reload && i === 60) g = new Game({ nations, grid }, JSON.parse(JSON.stringify(g.state)) as GameState); for (const k of [0, 1] as const) think(g, k); g.tick(g.state.tactical ? 5 : 15, 1); }
  return g;
}
/** La hora de creación y el código cambian de una partida a otra. */
const shape = (g: Game) => { const t0 = g.state.startedAt; return JSON.stringify(g.state, (k, v: unknown) => (k === 'code' || k === 'daily' ? undefined : typeof v === 'number' && Math.abs(v - t0) < 1e10 && v > 1e11 ? Math.round(v - t0) : v)); };

describe('calidad', () => {
  it('docs/reglas.md está al día (npm run docs)', () => { expect(readFileSync(FILE, 'utf8')).toBe(rules()); expect(rules()).not.toMatch(/undefined|NaN|\[object/); });
  it('la misma partida sale siempre igual, también tras guardar y cargar', { timeout: 60000 }, () => {
    const a = play(30), b = play(30), c = play(30, true); expect(shape(b)).toBe(shape(a)); expect(shape(c)).toBe(shape(a));
  });
  it('presupuesto: el paso del motor y la vista no se disparan', { timeout: 60000 }, () => {
    const g = play(60), n = 40; g.state.minds = [null, null]; const t = performance.now(); for (let i = 0; i < n; i++) g.tick(0.25, 1); const step = (performance.now() - t) / n;
    const u = performance.now(); for (let i = 0; i < n; i++) viewFor(g, 0); const see = (performance.now() - u) / n, size = JSON.stringify(viewFor(g, 0)).length;
    console.log(`PRESUPUESTO paso ${step.toFixed(2)} ms · vista ${see.toFixed(2)} ms · ${Math.round(size / 1024)} KB`);
    // Holgado a propósito: la CI es más lenta. Un servidor da 4 pasos y 4 vistas por segundo a cada sala
    expect(step).toBeLessThan(40); expect(see).toBeLessThan(40); expect(size).toBeLessThan(400 * 1024);
  });
});
