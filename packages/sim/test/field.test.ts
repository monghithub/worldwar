import { describe, expect, it } from 'vitest';
import { flank, HOUR, memory, recordBlow, supplyForce, supplyOf, viewFor } from '../src/index.ts';
import { hours, mine, newGame, ok, rich } from './helpers.ts';

describe('ejército, segunda ronda', () => {
  it('suministro: lejos de casa se agota y un transporte lo mantiene', () => {
    const g = newGame(), a = g.spawn(0, 'armor', 'ESP'), b = g.spawn(0, 'armor', 'ESP'), home = g.spawn(0, 'armor', 'ESP'); a.pos = { lat: 55, lon: 60 }; b.pos = { lat: 20, lon: 78 }; const ship = g.spawn(0, 'sealift', 'ESP'); ship.pos = { lat: 19, lon: 77 };
    hours(g, 20); expect(supplyOf(a)).toBeLessThan(25); expect(supplyForce(a)).toBeLessThan(0.8); expect(supplyOf(b)).toBe(100); expect(supplyOf(home)).toBe(100); expect(viewFor(g, 0).units[a.id]!.supply).toBeLessThan(25); a.pos = { ...g.nation.ESP!.capital }; hours(g, 6); expect(a.supply).toBeUndefined();
  });
  it('flanqueo: solo cuenta atacar desde lados distintos', () => {
    const t = { lat: 45, lon: 5 }; expect(flank(t, [{ lat: 46, lon: 5 }])).toBe(0); expect(flank(t, [{ lat: 46, lon: 5 }, { lat: 46, lon: 5.4 }])).toBe(0); expect(flank(t, [{ lat: 46, lon: 5 }, { lat: 44, lon: 5 }])).toBeCloseTo(0.35, 2);
    const g = newGame('ESP', 'FRA'), foe = g.spawn(1, 'armor', 'FRA'); for (const u of Object.values(g.state.units)) if (u !== foe) u.pos = { lat: -40, lon: 170 }; foe.pos = { lat: 47, lon: 3 }; for (const lat of [47.3, 46.7]) { const u = g.spawn(0, 'armor', 'ESP'); u.pos = { lat, lon: 3 }; } hours(g, 0.1); expect(foe.flankedUntil).toBeGreaterThan(g.state.now);
  });
  it('batallas: las grandes reciben nombre y dan ánimo a quien venció', () => {
    const g = newGame(), at = { lat: 48.7, lon: 2.5 }; recordBlow(g, at, 1, 400); recordBlow(g, at, 0, 90); g.state.field.clashes[0]!.last = g.state.now - 4 * HOUR; hours(g, 0.1); expect(g.state.field.battles[0]).toMatchObject({ name: 'Batalla de París', winner: 0 }); const u = mine(g, 0)[0]!; u.pos = at; expect(memory(g.state, u)).toBeGreaterThan(0); expect(memory(g.state, { owner: 1, pos: at })).toBe(0);
    recordBlow(g, at, 0, 400); g.state.field.clashes[0]!.last = g.state.now - 4 * HOUR; hours(g, 0.1); expect(g.state.field.battles[1]!.name).toBe('Segunda batalla de París'); recordBlow(g, at, 0, 20); g.state.field.clashes[0]!.last = 0; hours(g, 0.1); expect(g.state.field.battles).toHaveLength(2);
  });
  it('guerrilla: crece con el malestar, el rival la arma en secreto y las batidas la reducen', () => {
    const g = newGame(); rich(g, 0); rich(g, 1); const c = g.state.countries.PHL!; Object.assign(c, { owner: 1, unrest: 80, since: g.state.now }); expect(g.command(0, { type: 'arm', country: 'JPN' })).toMatch(/ocupados/); ok(g, 0, { type: 'arm', country: 'PHL' }); hours(g, 1); expect(g.state.field.rebels.PHL).toBeGreaterThan(30);
    expect(viewFor(g, 1).field.rebels.PHL).toBeGreaterThan(30); expect(viewFor(g, 0).field.rebels.PHL).toBeUndefined(); expect(g.state.events.some(e => e.to === 1 && e.text.includes(g.player(0).name))).toBe(false); ok(g, 1, { type: 'sweep', country: 'PHL' }); expect(g.state.field.rebels.PHL ?? 0).toBeLessThan(5);
  });
  it('puente aéreo: saca a las tropas si hay un avión cerca', () => {
    const g = newGame(); rich(g, 0); const u = g.spawn(0, 'armor', 'ESP'); u.pos = { ...g.nation.FRA!.capital }; expect(g.command(0, { type: 'evacuate', country: 'FRA' })).toMatch(/transporte/); const p = g.spawn(0, 'airlift', 'ESP'); p.pos = { lat: 48, lon: 3 }; ok(g, 0, { type: 'evacuate', country: 'FRA' }); expect(g.countryAt(u.pos)).toBe('ESP'); expect(g.command(0, { type: 'evacuate', country: 'FRA' })).toMatch(/repostando/);
  });
});
