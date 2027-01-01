import { describe, expect, it } from 'vitest';
import { distanceKm, DOCTRINES, DOOM_LIMIT, effectOf, projectFrom, rankOf, statsOf, viewFor, winter, type Game } from '../src/index.ts';
import { hours, learn, mine, newGame, ok, rich } from './helpers.ts';

const nuke = (g: Game, by: 0 | 1, at: { lat: number; lon: number }) => { const u = g.spawn(by, 'nuke', by ? 'JPN' : 'ESP'); ok(g, by, { type: 'launchMissile', unit: u.id, lat: at.lat, lon: at.lon }); return u; };
const quiet = () => { const g = newGame(); rich(g, 0); rich(g, 1); g.state.nextThreat = 1e9; return g; };
/** Sin defensas: el resultado no depende del azar de la interceptación. */
const disarm = (g: Game) => { for (const u of mine(g, 1)) if (['antiair', 'destroyer'].includes(u.kind)) delete g.state.units[u.id]; g.state.countries.JPN!.buildings.airDefense = 0; };

describe('guerra moderna', () => {
  it('combatir da galones, y los galones se notan', () => {
    const g = quiet(), a = g.spawn(0, 'armor', 'ESP'), b = g.spawn(0, 'armor', 'ESP'); a.fightingUntil = g.state.now + 1e9; hours(g, 5); expect(rankOf(a)).toBe(1); expect(rankOf(b)).toBe(0);
    const duel = (xp: number) => { const h = quiet(), x = h.spawn(0, 'armor', 'ESP'), y = h.spawn(1, 'armor', 'ESP'); x.xp = xp; y.pos = { ...x.pos }; for (const u of [...mine(h, 0), ...mine(h, 1)]) if (u !== x && u !== y) delete h.state.units[u.id]; hours(h, 1); return [x.hp, y.hp] as const; };
    const green = duel(0), vet = duel(40); expect(vet[0]).toBeGreaterThan(green[0]); expect(vet[1]).toBeLessThan(green[1]);
  });
  it('doctrina: la primera es gratis, cambia las cifras y no se combina en proyectos', () => {
    const g = quiet(), p = g.player(0), before = statsOf(p, 'armor').speed, cash = p.stock.money; ok(g, 0, { type: 'doctrine', doctrine: 'blitz' }); expect(statsOf(p, 'armor').speed).toBeGreaterThan(before * 1.3); expect(p.stock.money).toBe(cash);
    expect(g.stats(mine(g, 0, 'armor')[0]!).speed).toBeCloseTo(statsOf(p, 'armor').speed); expect(g.command(0, { type: 'doctrine', doctrine: 'air' })).toMatch(/espera/); hours(g, 25); ok(g, 0, { type: 'doctrine', doctrine: 'air' });
    expect(effectOf(p, 'landSpeed')).toBe(0); expect(g.stats(mine(g, 0, 'armor')[0]!).speed).toBeCloseTo(before); learn(g, 0, 'jets'); expect(projectFrom(p, 'doctrine', 'jets', 'x')).toMatch(/doctrina/);
    for (const d of ['constructor', '', 5]) expect(g.command(0, { type: 'doctrine', doctrine: d })).toMatch(/válida/); expect(Object.keys(DOCTRINES)).toHaveLength(6);
  });
  it('invierno real: enero frena en Moscú, no en Madrid ni en Buenos Aires; julio, al revés', () => {
    const jan = Date.UTC(2027, 0, 20), jul = Date.UTC(2027, 6, 20), moscow = { lat: 55.7, lon: 37.6 }, ushuaia = { lat: -54.8, lon: -68.3 };
    expect(winter(moscow, jan)).toBeGreaterThan(0.95); expect(winter(moscow, jul)).toBe(0); expect(winter(ushuaia, jul)).toBeGreaterThan(0.9); expect(winter({ lat: 40, lon: -3 }, jan)).toBe(0);
  });
  it('borrascas: aparecen, se mueven, caducan y gastan combustible', () => {
    const g = quiet(); hours(g, 80); expect(g.state.fronts.length).toBeGreaterThan(0); expect(g.state.fronts.length).toBeLessThanOrEqual(5);
    const fuel = (bad: boolean) => { const h = quiet(), f = mine(h, 0, 'fighter')[0]!; ok(h, 0, { type: 'move', units: [f.id], lat: 43, lon: -3 }); h.state.fronts = bad ? [{ id: 'w', lat: 42, lon: -3, km: 900, speed: 0, drift: 0, until: h.state.now + 1e9 }] : []; hours(h, 0.2); return f.fuel; };
    expect(fuel(true)).toBeLessThan(fuel(false));
  });
  it('paracaidistas: saltan, invaden y el avión vuelve', () => {
    const g = quiet(), t = g.spawn(0, 'airlift', 'ESP'), u = g.spawn(0, 'infantry', 'ESP'); u.carrier = t.id; u.pos = t.pos; const at = g.nation.DZA!.capital;
    expect(g.command(0, { type: 'drop', units: [mine(g, 0, 'fighter')[0]!.id], ...{ lat: at.lat, lon: at.lon } })).toMatch(/infantería/);
    ok(g, 0, { type: 'drop', units: [t.id], lat: at.lat, lon: at.lon }); hours(g, 3); expect(u.carrier).toBeNull(); expect(distanceKm(u.pos, at)).toBeLessThan(200); expect(u.order).toEqual({ kind: 'invade', country: 'DZA' }); hours(g, 4); expect(distanceKm(t.pos, at)).toBeGreaterThan(300);
  });
  it('nuclear: arrasa, el mundo se aparta y la mano muerta contesta', () => {
    const g = quiet(); disarm(g); const a = g.state.countries.FRA!.attitude[0]; g.spawn(1, 'nuke', 'JPN'); ok(g, 1, { type: 'deadHand', on: true });
    nuke(g, 0, g.nation.JPN!.capital); hours(g, 0.7); expect(g.state.countries.JPN!.ruin).toBeGreaterThan(0.5); expect(g.state.countries.FRA!.attitude[0]).toBeLessThan(a - 40); expect(g.state.doom).toBe(1);
    expect(Object.values(g.state.missiles).some(m => m.owner === 1 && m.kind === 'nuke')).toBe(true); expect(mine(g, 1, 'nuke')).toHaveLength(0);
  });
  it('demasiadas detonaciones: invierno nuclear y pierden los dos', () => {
    const g = quiet(); disarm(g); for (let i = 0; i < DOOM_LIMIT; i++) nuke(g, 0, { lat: 30, lon: 142 + i }); hours(g, 3); expect(g.state.result?.reason).toBe('winter'); expect(viewFor(g, 0).doom).toBe(DOOM_LIMIT);
  });
});
