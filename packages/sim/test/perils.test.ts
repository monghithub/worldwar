import { describe, expect, it } from 'vitest';
import { beastAt, COMPOSITION, DOOM_H, effectOf, spawnThreat, viewFor, type Composition, type Game } from '../src/index.ts';
import { hours, newGame, ok, rich } from './helpers.ts';
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; Object.assign(g.state.planet, { nextFeud: 1e9, nextPlague: 1e9, nextGames: 1e9 }); Object.assign(g.state.perils, { nextSeed: 1e9, nextBeast: 1e9, doomAt: 1e9 }); for (const p of g.state.players) p!.affairs.nextDilemma = 1e9; return g; };
const rock = (g: Game, comp: Composition, size = 2, lead = 20) => { const t = spawnThreat(g, 'asteroid', size, lead); t.comp = comp; g.state.satellites.z = { id: 'z', owner: 0, launchedAt: g.state.now, inclination: 50, lon: 0, scanReadyAt: 0 } as never; return t; };

describe('defensa planetaria, segunda ronda', () => {
  it('composición: oculta hasta inspeccionar, y cambia el daño de cada arma', () => {
    const hurt = (comp: Composition, kind: 'impactor' | 'ballistic') => { const g = quiet(), t = rock(g, comp, 4, 10); ok(g, 0, { type: 'deflect', unit: g.spawn(0, kind, 'ESP').id, threat: t.id }); hours(g, 4.2); return t.maxHp - t.hp; }; expect(hurt('ice', 'ballistic')).toBeCloseTo(hurt('iron', 'ballistic') * 4); expect(hurt('glow', 'impactor')).toBeGreaterThan(hurt('ice', 'impactor'));
    const g = quiet(), t = rock(g, 'ice'); expect(viewFor(g, 0).threats[0]!.comp).toBeUndefined(); ok(g, 0, { type: 'inspect', threat: t.id }); expect(viewFor(g, 0).threats[0]!.comp).toBe('ice'); hours(g, 7); expect(viewFor(g, 1).threats[0]!.comp).toBeUndefined();
  });
  it('captura: hace falta conocerlo, una nave minera y tiempo; después rinde cada hora', () => {
    const g = quiet(), t = rock(g, 'iron'), u = g.spawn(0, 'miner', 'ESP'), c = { type: 'capture', threat: t.id, unit: u.id }; expect(g.command(0, c)).toMatch(/inspeccion/); ok(g, 0, { type: 'inspect', threat: t.id }); const was = g.player(0).income.metals; ok(g, 0, c); expect(g.state.threats).toHaveLength(0); expect(g.player(0).income.metals - was).toBeCloseTo(COMPOSITION.iron.income.metals! * 2);
    const big = rock(g, 'iron', 4); ok(g, 0, { type: 'inspect', threat: big.id }); expect(g.command(0, { type: 'capture', threat: big.id, unit: g.spawn(0, 'miner', 'ESP').id })).toMatch(/grande/);
  });
  it('semilla: crece, cruza fronteras, resta producción; se quema o se cosecha', () => {
    const g = quiet(); g.economy(); const was = g.player(0).income.money; g.state.perils.seed.ESP = 0.9; g.economy(); expect(g.player(0).income.money).toBeLessThan(was); ok(g, 0, { type: 'harvest', country: 'ESP' }); expect(g.state.perils.seed.ESP).toBeCloseTo(0.6); expect(g.command(1, { type: 'harvest', country: 'ESP' })).toMatch(/tus países/); hours(g, 50); expect(Object.keys(g.state.perils.seed).length).toBeGreaterThan(1);
    for (const id of Object.keys(g.state.perils.seed)) for (let i = 0; i < 3; i++) g.command(0, { type: 'burn', country: id }); expect(g.state.perils.seed).toEqual({}); expect(g.command(0, { type: 'burn', country: '__proto__' })).toMatch(/nada/);
  });
  it('gran impacto: las respuestas son secretas y el resultado depende de las dos', () => {
    for (const [a, b] of [[true, true], [true, false], [false, null]] as const) {
      const g = quiet(); g.state.perils.doomAt = 0.01; hours(g, 0.1); ok(g, 0, { type: 'pledge', yes: a }); if (b !== null) ok(g, 1, { type: 'pledge', yes: b }); expect(viewFor(g, 1).perils.doom!.pledge[0]).toBeNull(); const m = g.state.countries.FRA!.attitude.slice(); hours(g, DOOM_H + 0.1); expect(g.state.perils.doom).toBeNull(); const d = g.state.countries.FRA!.attitude.map((x, k) => Math.round(x - m[k]!));
      expect(g.state.threats).toHaveLength(a || b ? 0 : 1); expect(d).toEqual(a && b ? [10, 10] : a ? [22, 0] : [0, 0]);
    }
  });
  it('leviatán: nada por el mar, golpea puertos y quien más lo hiere se lleva el trofeo', () => {
    const g = quiet(); g.state.perils.nextBeast = 0.01; hours(g, 0.1); const b = g.state.perils.beast!; for (let i = 0; i < 20; i++) { hours(g, 1); const q = g.state.perils.beast; if (q) expect(g.nav.passable(g.nav.cellAt(beastAt(q, g.state.now)), 'sea') || g.nav.nearest(beastAt(q, g.state.now), 'sea', 2) !== null).toBe(true); }
    b.hp = 60; for (let i = 0; i < 6; i++) { const u = g.spawn(1, 'destroyer', 'JPN'); u.pos = { ...beastAt(b, g.state.now) }; } hours(g, 1.5); expect(g.state.perils.beast).toBeNull(); expect(effectOf(g.player(1), 'seaAttack')).toBeGreaterThan(0.1);
  });
});
