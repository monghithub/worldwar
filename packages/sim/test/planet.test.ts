import { describe, expect, it } from 'vitest';
import { atWar, blocNeed, BLOCS, effectOf, FEUD_H, viewFor, type Game } from '../src/index.ts';
import { hours, newGame, ok, rich } from './helpers.ts';
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; Object.assign(g.state.planet, { nextFeud: 1e9, nextPlague: 1e9, nextGames: 1e9 }); Object.assign(g.state.perils, { nextSeed: 1e9, nextBeast: 1e9, doomAt: 1e9 }); for (const p of g.state.players) p!.affairs.nextDilemma = 1e9; return g; };
const soon = (g: Game, k: 'nextFeud' | 'nextPlague' | 'nextGames') => { g.state.planet[k] = 0.01; hours(g, 0.1); };

describe('planeta', () => {
  it('bloques: los miembros existen, la mayoría da la ventaja y se pierde con ella', () => {
    const g = quiet(); for (const b of Object.values(BLOCS)) for (const c of b.members) expect(g.nation[c]?.playable, c).toBe(true); const ids = BLOCS.gulf!.members.slice(0, blocNeed('gulf'));
    for (const c of ids) g.state.countries[c]!.ally = 0; hours(g, 0.3); expect(g.state.planet.blocs.gulf).toBe(0); expect(effectOf(g.player(0), 'energy')).toBeCloseTo(0.5); g.state.countries[ids[0]!]!.ally = -1; hours(g, 0.3); expect(g.state.planet.blocs.gulf).toBeUndefined(); expect(effectOf(g.player(0), 'energy')).toBe(0);
  });
  it('guerra entre vecinos: la ayuda inclina la balanza y el rival no la ve', () => {
    let won = 0; for (let i = 0; i < 12; i++) { const g = quiet(); g.state.random = i * 7919; soon(g, 'nextFeud'); const f = g.state.planet.feud!; expect(g.nation[f.a]!.neighbors).toContain(f.b); const was = g.state.countries[f.b]!.attitude[0]; for (let k = 0; k < 8; k++) ok(g, 0, { type: 'backFeud', country: f.b }); expect(viewFor(g, 1).planet.feud!.help[0]).toEqual({}); expect(g.command(0, { type: 'backFeud', country: 'ESP' })).toMatch(/guerra/); hours(g, FEUD_H + 0.1); expect(g.state.planet.feud).toBeNull(); if (g.state.countries[f.b]!.attitude[0] > was + 20) won++; }
    expect(won).toBeGreaterThan(8);
  });
  it('pandemia: se extiende, resta producción y la vacuna se regala o se vende', () => {
    for (const share of [true, false]) {
      const g = quiet(); soon(g, 'nextPlague'); const x = g.state.planet.plague!; hours(g, 30); expect(Object.keys(x.sick).length).toBeGreaterThan(3); x.sick.JPN = 1; x.sick.ESP = 1; g.economy(); const sick = g.player(1).income.money, mood = g.state.countries.FRA!.attitude[0];
      for (let i = 0; i < 9 && x.vaccine === -1; i++) ok(g, 0, { type: 'cure' }); expect(x.vaccine).toBe(0); expect(g.command(1, { type: 'vaccine', share: true })).toMatch(/No tienes/); ok(g, 0, { type: 'vaccine', share });
      if (share) { expect(g.state.countries.FRA!.attitude[0]).toBe(Math.min(100, mood + 14)); expect(g.player(1).income.money).toBeGreaterThan(sick * 1.3); } else { expect(g.player(1).income.money).toBeCloseTo(sick); ok(g, 1, { type: 'buyVaccine' }); expect(g.player(1).income.money).toBeGreaterThan(sick * 1.3); expect(g.command(1, { type: 'buyVaccine' })).toMatch(/No hay/); }
    }
  });
  it('clima: las fábricas calientan, los árboles enfrían y a partir de 2 °C falta comida', () => {
    const g = quiet(); g.economy(); const food = g.player(0).income.food; g.state.planet.heat = 3; g.economy(); expect(g.player(0).income.food).toBeLessThan(food); ok(g, 0, { type: 'plantTrees' }); expect(g.state.planet.heat).toBeCloseTo(2.94);
    const run = (f: number) => { const h = quiet(); for (const c of ['ESP', 'JPN']) h.state.countries[c]!.buildings.factory = f; hours(h, 40); return h.state.planet.heat; }; expect(run(5)).toBeGreaterThan(run(1)); g.state.planet.heat = 1; expect(g.command(0, { type: 'plantTrees' })).toMatch(/sano/);
  });
  it('Juegos: apuesta secreta, medallas, prestigio y tregua', () => {
    const g = quiet(); soon(g, 'nextGames'); expect(g.command(0, { type: 'athletes', amount: 1e9 })).toMatch(/Entre/); expect(g.command(0, { type: 'athletes', amount: NaN })).toMatch(/Entre/); ok(g, 0, { type: 'athletes', amount: 2500 }); ok(g, 1, { type: 'athletes', amount: 50 }); expect(viewFor(g, 1).planet.games!.bids).toEqual([null, 50]); const m = g.state.countries.FRA!.attitude.slice(); hours(g, 8.1);
    expect(g.state.planet.medals[0]).toBeGreaterThan(g.state.planet.medals[1]); expect(g.state.countries.FRA!.attitude[0]! - m[0]!).toBe(10); expect(g.state.countries.FRA!.attitude[1]! - m[1]!).toBe(3); expect(atWar(g.state)).toBe(false); hours(g, 12.1); expect(atWar(g.state)).toBe(true);
  });
});
