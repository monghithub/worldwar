import { describe, expect, it } from 'vitest';
import { callSupport, createTactical, stepTactical, traitPower, type Game, type Tactical } from '../src/index.ts';
import { hours, mine, newGame, ok, rich } from './helpers.ts';
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; return g; };
const hire = (g: Game, trait: string, unit: string) => { ok(g, 0, { type: 'hireGeneral', trait }); const x = g.player(0).generals.at(-1)!; ok(g, 0, { type: 'assignGeneral', general: x.id, unit }); return x; };
const city = (rifles = 4): Tactical => createTactical({ random: 7 }, 'FRA', 0, { rifles, tanks: 1 }, { rifles: 4, tanks: 0 });
const run = (t: Tactical, s: number) => { for (let i = 0; i < s * 10; i++) stepTactical(t, 0.1); };

describe('generales', () => {
  it('un león pega más y una roca aguanta más', () => {
    const duel = (trait?: string) => { const g = quiet(), x = g.spawn(0, 'armor', 'ESP'), y = g.spawn(1, 'armor', 'ESP'); y.pos = { ...x.pos }; for (const u of [...mine(g, 0), ...mine(g, 1)]) if (u !== x && u !== y) delete g.state.units[u.id]; if (trait) hire(g, trait, x.id); hours(g, 1); return [x.hp, y.hp] as const; };
    const base = duel(); expect(duel('lion')[1]).toBeLessThan(base[1]); expect(duel('rock')[0]).toBeGreaterThan(base[0]);
  });
  it('tope, coste creciente, mando único y ascenso', () => {
    const g = quiet(), [a, b] = mine(g, 0, 'armor').concat(mine(g, 0, 'infantry')), x = hire(g, 'medic', a!.id); a!.hp *= 0.5; const hp = a!.hp; hours(g, 3); expect(a!.hp).toBeGreaterThan(hp);
    ok(g, 0, { type: 'hireGeneral', trait: 'idol' }); const y = g.player(0).generals[1]!; expect(y.name).not.toBe(x.name); expect(g.command(0, { type: 'assignGeneral', general: y.id, unit: a!.id })).toMatch(/ya tiene/); ok(g, 0, { type: 'assignGeneral', general: y.id, unit: b!.id });
    ok(g, 0, { type: 'hireGeneral', trait: 'lion' }); expect(g.command(0, { type: 'hireGeneral', trait: 'lion' })).toMatch(/Como mucho/); const was = traitPower(x); a!.fightingUntil = g.state.now + 1e9; hours(g, 13); expect(traitPower(x)).toBeGreaterThan(was); expect(g.command(0, { type: 'hireGeneral', trait: 'constructor' })).toMatch(/válido/);
  });
  it('si cae su unidad, muere o queda herido', () => {
    let dead = 0, hurt = 0; for (let i = 0; i < 30; i++) { const g = quiet(); g.state.random = i * 977; const u = g.spawn(0, 'armor', 'ESP'), x = hire(g, 'lion', u.id); g.destroy(u, 1); if (!g.player(0).generals.length) dead++; else { hurt++; expect(x.unit).toBeNull(); expect(g.command(0, { type: 'assignGeneral', general: x.id, unit: mine(g, 0, 'armor')[0]!.id })).toMatch(/heridas/); } } expect(dead).toBeGreaterThan(3); expect(hurt).toBeGreaterThan(8);
  });
});
describe('asalto', () => {
  it('la artillería avisa, hiere a todos, derriba edificios y tarda en volver', () => {
    const t = city(); expect(callSupport(t, 0, 'barrage', 17, 11)).toMatch(/listo en/); t.elapsed = 10; expect(callSupport(t, 0, 'barrage', 17, 11)).toBeNull(); const total = t.heights.reduce((a, b) => a + b, 0); run(t, 2); expect(t.lost).toBe(0); run(t, 1.5);
    expect(t.lost).toBeGreaterThan(5); expect(t.heights.reduce((a, b) => a + b, 0)).toBe(total - t.lost); for (const c of t.rubble) expect(t.heights[c]).toBe(0); expect(callSupport(t, 0, 'barrage', 17, 11)).toMatch(/listo/); for (const k of ['toString', '', 'nuke']) expect(callSupport(t, 1, k, 3, 3)).toMatch(/válido/); expect(callSupport(t, 1, 'smoke', 99, 3)).toMatch(/válido/);
  });
  it('humo y noche protegen del fuego', () => {
    const facing = (prep: (t: Tactical) => void, gap = 3) => { const t = city(); t.squads = [{ ...t.squads.find(s => s.kind === 'rifle')!, side: 0, x: 2, y: 9, path: [] }, { ...t.squads.find(s => s.kind === 'rifle')!, id: 99, side: 1, x: 2, y: 9 + gap, path: [] }]; prep(t); run(t, 2); return t.squads[1]!.hp; };
    expect(facing(() => {})).toBeLessThan(100); expect(facing(t => { callSupport(t, 1, 'smoke', 2, 10); })).toBe(100); expect(facing(() => {}, 4)).toBeLessThan(100); expect(facing(t => { t.night = true; }, 4)).toBe(100);
  });
  it('hay francotiradores y el país queda marcado por los daños', () => {
    expect(city(5).squads.some(s => s.kind === 'sniper')).toBe(true); const g = quiet(); g.beginTactical(g.nation.JPN!, 0, mine(g, 0, 'armor'), mine(g, 1, 'infantry')); const t = g.state.tactical!; expect(typeof t.night).toBe('boolean'); t.lost = 60; t.winner = 1; g.endTactical(); expect(g.state.countries.JPN!.ruin).toBeCloseTo(0.2);
  });
});
