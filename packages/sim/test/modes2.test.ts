import { describe, expect, it } from 'vitest';
import { dailyOf, EMPIRE_SIZE, MODES, RULE_CARDS, TURN, viewFor, type Game } from '../src/index.ts';
import { hours, lobby, mine, nations, ok, rich, START } from './helpers.ts';
function start(m: { mode: string; rules?: string[]; swap?: boolean }, a = 'ESP', b = 'JPN'): Game { const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'mode', ...m }); ok(g, 0, { type: 'profile', home: a, ready: true }); ok(g, 1, { type: 'profile', home: b, ready: true }); return g; }
const at = (g: Game) => (g.state.now - g.state.startedAt) / 3.6e6;

describe('modos, segunda ronda', () => {
  it('por turnos: el mundo espera a los dos, avanza seis horas y se para', () => {
    const g = start({ mode: 'turns' }); g.tick(30); expect(at(g)).toBe(0); expect(viewFor(g, 0).speed).toBe(0); ok(g, 0, { type: 'endTurn' }); g.tick(5); expect(at(g)).toBe(0); ok(g, 1, { type: 'endTurn' }); g.tick(1); expect(at(g)).toBeCloseTo(0.5); expect(viewFor(g, 0).speed).toBe(TURN.speed); expect(g.command(0, { type: 'endTurn' })).toMatch(/marcha/);
    for (let i = 0; i < 40; i++) g.tick(0.5); expect(at(g)).toBeCloseTo(TURN.hours); expect(g.state.turn).toMatchObject({ n: 1, left: 0, ready: [false, false] }); expect(g.command(0, { type: 'speed', speed: 10 })).toMatch(/turnos/);
    g.state.turn!.wait = 1; g.tick(2); g.tick(1); expect(at(g)).toBeGreaterThan(TURN.hours); g.state.speed = 0; const t = at(g); g.tick(50); expect(at(g)).toBe(t);
  });
  it('modificadores: se validan, obligan a confirmar y hacen lo que dicen', () => {
    for (const rules of [['winter', 'winter'], ['x'], ['winter', 'storms', 'armed', 'clear'], 'winter', ['toString']]) { const g = lobby(); g.addPlayer('Ana'); expect(g.command(0, { type: 'mode', mode: 'conquest', rules })).toMatch(/Modificadores/); }
    const g = start({ mode: 'conquest', rules: ['grounded', 'armed', 'clear'] }); rich(g, 0); expect(mine(g, 0, 'fighter')).toHaveLength(0); expect(g.command(0, { type: 'build', country: 'ESP', what: 'unit', item: 'fighter' })).toMatch(/Cielo/); expect(viewFor(g, 0).units[mine(g, 1)[0]!.id]).toBeDefined();
    const n = start({ mode: 'conquest' }); expect(g.state.countries.FRA!.garrison).toBeCloseTo(2 * n.state.countries.FRA!.garrison);
    const s = start({ mode: 'conquest', rules: ['storms', 'meteors', 'genius'] }); hours(s, 100); expect(s.state.fronts.length).toBeGreaterThan(5); expect(s.state.wave).toBeGreaterThan(n.state.wave); expect(Object.keys(RULE_CARDS)).toHaveLength(10);
    const w = (rules: string[]) => { const g = start({ mode: 'conquest', rules }), u = mine(g, 0, 'armor')[0]!; ok(g, 0, { type: 'move', units: [u.id], lat: 37.4, lon: -6 }); return u.route!.times.at(-1)! - g.state.now; }; expect(w(['winter'])).toBeGreaterThan(w([]) * 1.2);
  });
  it('imperio: diez países ocupados que se sublevan y se pasan a la Resistencia', () => {
    for (const swap of [false, true]) {
      const g = start({ mode: 'empire', swap }), e = swap ? 1 : 0, r = swap ? 0 : 1; expect(g.state.occupied).toHaveLength(EMPIRE_SIZE); expect(g.state.occupied.every(id => g.state.countries[id]!.owner === e)).toBe(true); g.state.nextThreat = 1e9;
      const id = g.state.occupied[9]!; for (const u of mine(g, e)) if (g.countryAt(u.pos) === id) delete g.state.units[u.id]; g.state.countries[id]!.unrest = 99; hours(g, 1.5); expect(g.state.countries[id]!.owner).toBe(r); hours(g, 0.3); expect(g.player(r).score).toBe(1);
      for (const x of g.state.occupied.slice(0, 5)) g.state.countries[x]!.owner = -1; hours(g, 0.5); expect(g.state.result).toMatchObject({ winner: r, reason: 'points' });
    }
    const g = start({ mode: 'empire' }); g.state.startedAt -= 120 * 3.6e6; hours(g, 0.5); expect(g.state.result).toMatchObject({ winner: 0, reason: 'time' });
  });
  it('sombras: las operaciones y las capturas puntúan', () => {
    const g = start({ mode: 'shadows' }); g.player(0).score = 95; hours(g, 0.3); expect(g.state.phase).toBe('playing'); g.player(0).score = 100; hours(g, 0.3); expect(g.state.result).toMatchObject({ winner: 0, reason: 'points' });
  });
  it('reto del día: igual para todos en la misma fecha, distinto al siguiente, y fija los países', () => {
    const day = 86_400_000, a = dailyOf(START, nations); expect(dailyOf(START + 3.6e6, nations)).toEqual(a); const all = Array.from({ length: 30 }, (_, i) => dailyOf(START + i * day, nations)); expect(new Set(all.map(d => d.homes.join())).size).toBeGreaterThan(25); for (const d of all) { expect(d.homes[0]).not.toBe(d.homes[1]); expect(MODES[d.mode]).toBeDefined(); expect(new Set(d.rules).size).toBe(2); }
    const g = lobby(); g.addPlayer('Ana'); ok(g, 0, { type: 'daily' }); g.addPlayer('Berto'); expect([g.player(0).home, g.player(1).home]).toEqual(a.homes); expect(g.command(0, { type: 'profile', home: 'AND' })).toMatch(/reto/); ok(g, 0, { type: 'profile', ready: true }); ok(g, 1, { type: 'profile', ready: true }); expect(g.state).toMatchObject({ phase: 'playing', mode: a.mode, daily: a.day });
  });
  it('ritmo de sucesos: se valida, obliga a confirmar y adelanta o atrasa el mundo', () => {
    const at = (pace: string) => { const g = start({ mode: 'conquest', pace } as never); hours(g, 15); return g.state.planet.feud !== null || g.state.planet.nextFeud > 20; }; expect(at('wild')).toBe(true); expect(at('calm')).toBe(false); const g = lobby(); g.addPlayer('Ana'); expect(g.command(0, { type: 'mode', mode: 'conquest', pace: 'toString' })).toMatch(/Ritmo/);
  });
  it('crónica: se guardan los sucesos públicos y solo viajan al terminar', () => {
    const g = start({ mode: 'conquest' }); hours(g, 25); expect(g.state.history.log.length).toBeGreaterThan(0); expect(viewFor(g, 0).history).toBeNull(); ok(g, 0, { type: 'surrender' }); expect(viewFor(g, 0).history!.log.length).toBeGreaterThan(0);
  });
});
