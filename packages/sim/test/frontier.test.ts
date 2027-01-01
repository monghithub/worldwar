import { describe, expect, it } from 'vitest';
import { ARK_PARTS, effectOf, MARS_STAGES, viewFor, type Game, type Site, type Slot } from '../src/index.ts';
import { hours, learn, lobby, mine, newGame, ok, rich } from './helpers.ts';
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; for (const p of g.state.players) p!.affairs.nextDilemma = 1e9; return g; };
const base = (g: Game, owner: Slot, body: string, lat = 0): Site => { const id = g.id('b'); return (g.state.sites[id] = { id, owner, body, name: `Base ${body}`, lat, lon: 0, hp: 100, modules: { habitat: 1, mine: 1, lab: 0, defense: 0, driver: 0 }, queue: [], foundedAt: g.state.now }); };

describe('frontera espacial', () => {
  it('el hielo lo tiene quien más bases polares mantiene, y cambia de manos', () => {
    const g = quiet(); base(g, 0, 'moon', -60); hours(g, 0.1); expect(g.state.ice).toBe(-1); base(g, 0, 'moon', -85); hours(g, 0.1); expect(g.state.ice).toBe(0); expect(effectOf(g.player(0), 'spaceSpeed')).toBeCloseTo(0.3);
    base(g, 1, 'moon', -88); hours(g, 0.1); expect(g.state.ice).toBe(0); base(g, 1, 'moon', -82); hours(g, 0.1); expect(g.state.ice).toBe(1); expect(effectOf(g.player(0), 'spaceSpeed')).toBe(0); expect(effectOf(g.player(1), 'spaceSpeed')).toBeCloseTo(0.3);
  });
  it('impulsor de masas: solo en la Luna, da metal y dispara con recarga', () => {
    const g = quiet(), x = base(g, 0, 'moon'), m = base(g, 0, 'mars'); expect(g.command(0, { type: 'siteBuild', site: x.id, module: 'driver' })).toMatch(/estudio|investigar/i); learn(g, 0, 'superconductors'); expect(g.command(0, { type: 'siteBuild', site: m.id, module: 'driver' })).toMatch(/Luna/);
    g.economy(); const inc = g.player(0).income.metals; ok(g, 0, { type: 'siteBuild', site: x.id, module: 'driver' }); hours(g, 12); g.economy(); expect(x.modules.driver).toBe(1); expect(g.player(0).income.metals).toBeGreaterThan(inc + 20);
    const at = g.nation.JPN!.capital, shot = { type: 'driverFire', site: x.id, lat: at.lat, lon: at.lon }; ok(g, 0, shot); expect(Object.values(g.state.missiles)).toHaveLength(1); expect(g.command(0, shot)).toMatch(/Recargando/); hours(g, 4); expect(Object.values(g.state.missiles)).toHaveLength(0);
  });
  it('Marte: cuatro etapas con pausa entre ellas; cada una premia a quien la paga', () => {
    const g = quiet(); expect(g.command(0, { type: 'terraform' })).toMatch(/Marte/); base(g, 0, 'mars'); base(g, 1, 'mars'); ok(g, 0, { type: 'terraform' }); expect(g.command(1, { type: 'terraform' })).toMatch(/reaccionando/);
    for (const s of [1, 0, 0] as const) { hours(g, 8.1); ok(g, s, { type: 'terraform' }); } expect(g.state.mars).toMatchObject({ stage: MARS_STAGES.length, by: [3, 1] }); expect(effectOf(g.player(0), 'production')).toBeGreaterThan(effectOf(g.player(1), 'production')); hours(g, 9); expect(g.command(0, { type: 'terraform' })).toMatch(/vivo/);
  });
  it('arca: exige estación y tres mundos, se puede frenar y al acabarla se gana', () => {
    const g = quiet(); learn(g, 0, 'fusion'); expect(g.command(0, { type: 'ark' })).toMatch(/estación/); const st = base(g, 0, 'orbit'); base(g, 0, 'moon'); base(g, 0, 'mars'); expect(g.command(0, { type: 'ark' })).toMatch(/3 mundos/); base(g, 0, 'titan');
    for (let i = 0; i < 4; i++) { ok(g, 0, { type: 'ark' }); hours(g, 6.1); } expect(viewFor(g, 1).rivalArk).toBe(4); st.owner = 1; hours(g, 0.1); expect(g.player(0).ark.parts).toBe(2); hours(g, 1); expect(g.player(0).ark.parts).toBe(2); st.owner = 0;
    for (let i = 2; i < ARK_PARTS.length; i++) { ok(g, 0, { type: 'ark' }); hours(g, 6.1); } expect(g.state.result).toMatchObject({ winner: 0, reason: 'ark' });
    const c = lobby(); c.addPlayer('Ana'); c.addPlayer('Berto'); ok(c, 0, { type: 'mode', mode: 'defense' }); ok(c, 0, { type: 'profile', home: 'ESP', ready: true }); ok(c, 1, { type: 'profile', home: 'JPN', ready: true }); expect(c.command(0, { type: 'ark' })).toMatch(/defender/);
  });
  it('asalto lunar: se combate en la base y el ganador se la queda', () => {
    for (const win of [0, 1] as const) {
      const g = quiet(), x = base(g, 1, 'moon'); learn(g, 0, 'lunarBase', 'marines'); ok(g, 0, { type: 'mission', unit: g.spawn(0, 'spaceMarines', 'ESP').id, body: 'moon', site: x.id, lat: 0, lon: 0 }); for (let i = 0; i < 400 && !g.state.tactical; i++) hours(g, 0.5);
      const t = g.state.tactical!; expect(t).toMatchObject({ moon: true, site: x.id, attacker: 0 }); expect(t.squads.every(s => s.kind !== 'tank')).toBe(true); for (const s of t.squads) if (s.side !== win) s.hp = 0; g.tick(6); expect(g.state.tactical).toBeNull(); expect(x.owner).toBe(win); expect(mine(g, 0, 'spaceMarines')).toHaveLength(0);
    }
  });
});
