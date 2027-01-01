import { describe, expect, it } from 'vitest';
import { celestialAt, FREE_PRICE, GLYPHS, moodOf, signalCells, viewFor, WRONG_H, type Game, type Site, type Slot } from '../src/index.ts';
import { hours, learn, mine, newGame, ok, rich, START } from './helpers.ts';
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; Object.assign(g.state.planet, { nextFeud: 1e9, nextPlague: 1e9, nextGames: 1e9 }); Object.assign(g.state.perils, { nextSeed: 1e9, nextBeast: 1e9, doomAt: 1e9 }); for (const p of g.state.players) p!.affairs.nextDilemma = 1e9; return g; };
const base = (g: Game, slot: Slot, body = 'mars', modules = {}): Site => { const id = g.id('b'); return (g.state.sites[id] = { id, owner: slot, body, name: `Base ${body}`, lat: 0, lon: 0, hp: 100, modules: { habitat: 1, mine: 1, lab: 0, defense: 0, driver: 0, ...modules }, queue: [], foundedAt: g.state.now }); };
const fly = (g: Game, slot: Slot, kind: 'probe' | 'miner' | 'capsule', body: string) => { ok(g, slot, { type: 'mission', unit: g.spawn(slot, kind, g.player(slot).home).id, body }); return Object.values(g.state.missions).at(-1)!; };

describe('sistema solar, segunda ronda', () => {
  it('señal: los dibujos son válidos, la solución no viaja al cliente y cada decisión tiene efecto', () => {
    for (const x of Object.values(GLYPHS)) { expect(x.art).toHaveLength(9); for (const r of x.art) expect(r).toMatch(/^[.#]{9}$/); } expect(new Set(Object.values(GLYPHS).map(x => x.art.join())).size).toBe(5);
    for (const choice of ['keep', 'publish', 'answer']) {
      const g = quiet(); g.state.deep.nextSignal = 0.01; hours(g, 0.1); const x = g.state.deep.signal!, v = viewFor(g, 0); expect(v.deep.signal).toMatchObject({ answer: null }); expect(JSON.stringify(v)).not.toContain('"heard"'); expect(Object.keys(v.deep.signal!.cells)).toHaveLength(9); ok(g, 0, { type: 'listen' }); g.player(0).campaign.mars = 1; expect(signalCells(g.player(0), 1)).toBe(24); expect(Object.keys(viewFor(g, 1).deep.signal!.cells)).toHaveLength(9);
      ok(g, 0, { type: 'decode', glyph: Object.keys(GLYPHS).find(k => k !== x.id)! }); expect(g.command(0, { type: 'decode', glyph: x.id })).toMatch(/lingüistas/); hours(g, WRONG_H + 0.1); ok(g, 0, { type: 'decode', glyph: x.id }); expect(g.command(1, { type: 'contact', choice })).toMatch(/No tienes/); const sci = g.player(0).science, mood = g.state.countries.FRA!.attitude[0]; ok(g, 0, { type: 'contact', choice }); g.economy();
      if (choice === 'keep') expect(g.player(0).science).toBeGreaterThan(sci * 1.1); if (choice === 'publish') expect(g.state.countries.FRA!.attitude[0]).toBe(mood + 15); if (choice === 'answer') expect(!!g.player(0).techs.contact || g.state.nextThreat <= 1).toBe(true); expect(g.command(0, { type: 'contact', choice })).toMatch(/No tienes/);
    }
  });
  it('corsarios: solo con satélite se ve al rival; capturan, y la escolta los frena', () => {
    const run = (escort: boolean) => {
      const g = quiet(); learn(g, 1, 'asteroidMining'); const m = fly(g, 1, 'miner', 'eros'), u = g.spawn(0, 'corsair', 'ESP'); expect(viewFor(g, 0).missions[m.id]).toBeUndefined(); expect(g.command(0, { type: 'hunt', unit: u.id, mission: m.id })).toMatch(/alcance/);
      g.state.satellites.z = { id: 'z', owner: 0, launchedAt: g.state.now, inclination: 50, lon: 0, scanReadyAt: 0 } as never; expect(viewFor(g, 0).missions[m.id]).toMatchObject({ strength: 0 }); if (escort) for (let i = 0; i < 3; i++) ok(g, 1, { type: 'hunt', unit: g.spawn(1, 'corsair', 'JPN').id, mission: m.id }); ok(g, 0, { type: 'hunt', unit: u.id, mission: m.id }); const r = g.player(0).stock.rare; hours(g, 2.1); return { g, m, got: g.player(0).stock.rare - r };
    };
    const a = run(false); expect(a.g.state.missions[a.m.id]).toBeUndefined(); expect(a.got).toBeGreaterThan(200); expect(mine(a.g, 0, 'corsair')).toHaveLength(1); const b = run(true); expect(b.g.state.missions[b.m.id]).toBeDefined(); expect(mine(b.g, 0, 'corsair')).toHaveLength(0);
  });
  it('rescate: sin ayuda se pierde la tripulación; el rival puede salvarla', () => {
    const g = quiet(); learn(g, 0, 'crewed'); const m = fly(g, 0, 'capsule', 'orbit'); m.trouble = g.state.now + 3.6e6; expect(viewFor(g, 1).missions[m.id]).toBeDefined(); const was = g.state.countries.FRA!.attitude.slice(); ok(g, 1, { type: 'rescue', mission: m.id }); expect(g.state.countries.FRA!.attitude[1]! - was[1]!).toBe(12); hours(g, 13); expect(g.player(0).flights).toBe(1);
    const n = fly(g, 0, 'capsule', 'orbit'); n.trouble = g.state.now + 3.6e6; hours(g, 1.1); expect(g.state.missions[n.id]).toBeUndefined(); expect(g.player(0).flights).toBe(1);
  });
  it('cometa: Encke pasa de verdad junto al Sol en febrero de 2027 y la primera sonda se lleva el premio', () => {
    const far = (t: number) => { const { sun, bodies } = celestialAt(t), p = bodies.encke!.pos; return Math.hypot(p.x - sun.x, p.y - sun.y, p.z - sun.z); }; let best = START; for (let t = START; t < START + 90 * 864e5; t += 864e5) if (far(t) < far(best)) best = t; expect(new Date(best).toISOString().slice(0, 7)).toBe('2027-02');
    const g = quiet(); learn(g, 0, 'probes', 'asteroidMining'); learn(g, 1, 'probes'); fly(g, 0, 'probe', 'encke').arriveAt = g.state.now + 1; const money = g.player(0).stock.money; hours(g, 0.1); expect(g.state.deep.comet).toBe(0); expect(g.player(0).stock.money).toBeGreaterThan(money + 400); fly(g, 1, 'probe', 'encke').arriveAt = g.state.now + 1; hours(g, 0.1); expect(g.state.deep.comet).toBe(0);
  });
  it('colonias: se cansan, rinden según su ánimo, se independizan y se pueden incorporar', () => {
    const g = quiet(), x = base(g, 0); hours(g, 4); expect(moodOf(x)).toBeCloseTo(59, 0); x.mood = 50; g.economy(); const mid = g.player(0).income.metals; ok(g, 0, { type: 'supply', site: x.id }); expect(g.player(0).income.metals).toBeGreaterThan(mid); x.mood = 0.1; learn(g, 1, 'terraforming'); hours(g, 1); expect(g.state.sites[x.id]).toBeUndefined(); const f = g.state.deep.free[0]!; expect(g.command(0, { type: 'annexColony', body: 'mars', at: f.at })).toMatch(/sabes/); const money = g.player(1).stock.money; ok(g, 1, { type: 'annexColony', body: 'mars', at: f.at }); expect(money - g.player(1).stock.money).toBe(FREE_PRICE); expect(Object.values(g.state.sites)[0]).toMatchObject({ owner: 1, body: 'mars' });
    const y = base(g, 0, 'venus'); ok(g, 0, { type: 'autonomy', site: y.id }); hours(g, 20); expect(moodOf(y)).toBe(70);
  });
});
