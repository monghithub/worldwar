import { describe, expect, it } from 'vitest';
import { ownersAt, viewFor } from '../src/index.ts';
import { hours, newGame, ok } from './helpers.ts';

describe('historia de la partida', () => {
  it('guarda muestras y cambios de dueño, y solo se enseñan al final', () => {
    const g = newGame(); g.state.nextThreat = 1e9; hours(g, 5); g.state.countries.PRT!.owner = 0; g.state.countries.PRT!.since = g.state.now; hours(g, 5);
    expect(viewFor(g, 0).history).toBeNull(); expect(viewFor(g, 0).rivalObjectives).toBeNull(); ok(g, 1, { type: 'surrender' });
    const h = viewFor(g, 0).history!; expect(h.samples.length).toBeGreaterThanOrEqual(10); expect(h.samples.at(-1)!.v[0][3]).toBe(2);
    expect(ownersAt(h, 1)).toEqual({ ESP: 0, JPN: 1 }); expect(ownersAt(h, 99).PRT).toBe(0); expect(viewFor(g, 0).rivalObjectives).toHaveLength(3);
  });
  it('una partida larguísima no crece sin límite', () => { const g = newGame(); g.state.history.every = 0.25; for (let i = 0; i < 20; i++) hours(g, 10); expect(g.state.history.samples.length).toBeLessThanOrEqual(240); });
});
