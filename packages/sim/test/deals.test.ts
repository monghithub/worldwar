import { describe, expect, it } from 'vitest';
import { breach, DEAL, freshMind, Game, HOUR, isLab, think, viewFor, type BrainId, type GameState } from '../src/index.ts';
import { grid, hours, lobby, mine, nations, newGame, ok, rich } from './helpers.ts';

const game = () => { const g = newGame(); g.state.nextThreat = 1e9; rich(g, 0); rich(g, 1); return g; };
const love = (g: Game, slot: 0 | 1) => Object.values(g.state.countries).filter(c => c.owner === -1).reduce((t, c) => t + c.attitude[slot], 0);
const swap = (a: number, b: number) => ({ kind: 'swap', give: { resource: 'food', amount: a }, want: { resource: 'metals', amount: b } });

describe('mesa de negociación', () => {
  it('el trueque cambia los recursos a la vez o no los cambia', () => {
    const g = game(), a = g.player(0).stock, b = g.player(1).stock, was = [a.food, a.metals, b.food, b.metals]; expect(g.command(1, { type: 'accept' })).toMatch(/ninguna/); ok(g, 0, { type: 'propose', offer: swap(100, 30) }); expect(viewFor(g, 1).table.offers[0]).toMatchObject({ kind: 'swap' }); ok(g, 1, { type: 'accept' });
    expect([a.food, a.metals, b.food, b.metals]).toEqual([was[0]! - 100, was[1]! + 30, was[2]! + 100, was[3]! - 30]); ok(g, 0, { type: 'propose', offer: swap(100, 30) }); a.food = 5; const m = b.metals; ok(g, 1, { type: 'accept' }); expect(b.metals).toBe(m); expect(g.state.table.offers[0]).toBeNull();
    for (const offer of [null, {}, swap(-1, 5), swap(1.5, 5), { kind: 'swap', give: { resource: '__proto__', amount: 1 }, want: { resource: 'food', amount: 1 } }, { kind: 'treaty', clauses: [], bond: 200 }, { kind: 'treaty', clauses: ['x'], bond: 200 }, { kind: 'treaty', clauses: ['spies'], bond: 1 }, { kind: 'wager', on: 'toString', stake: 200 }]) expect(g.command(0, { type: 'propose', offer })).toBeTruthy();
    ok(g, 1, { type: 'propose', offer: { kind: 'wager', on: 'land', stake: 100 } }); hours(g, DEAL.offerH + 0.5); expect(g.state.table.offers[1]).toBeNull();
  });
  it('un tratado cumplido devuelve las fianzas; roto, las cobra la otra parte', () => {
    const g = game(), sign = () => { ok(g, 0, { type: 'propose', offer: { kind: 'treaty', clauses: ['capitals', 'missiles'], bond: 500 } }); ok(g, 1, { type: 'accept' }); }, m0 = g.player(0).stock.money; sign(); expect(g.player(0).stock.money).toBe(m0 - 500); g.state.table.treaty!.until = g.state.now; const before = g.player(1).stock.money; hours(g, 0.05); expect(g.state.table.treaty).toBeNull(); expect(g.player(1).stock.money).toBeGreaterThan(before + 499);
    sign(); const sad = love(g, 0), rival = g.player(1).stock.money; const tank = mine(g, 0, 'armor')[0]!; tank.pos = { ...g.nation[g.player(1).home]!.capital }; ok(g, 0, { type: 'invade', units: [tank.id], country: g.player(1).home }); expect(g.state.table.treaty).toBeNull(); expect(g.player(1).stock.money).toBe(rival + 1000); expect(love(g, 0)).toBeLessThan(sad);
    sign(); breach(g, 0, 'spies'); expect(g.state.table.treaty).not.toBeNull(); const u = g.spawn(0, 'ballistic', g.player(0).home), cap = g.nation[g.player(1).home]!.capital; u.pos = { lat: cap.lat + 3, lon: cap.lon }; ok(g, 0, { type: 'launchMissile', unit: u.id, lat: cap.lat, lon: cap.lon }); expect(g.state.table.treaty).toBeNull();
  });
  it('la apuesta se la lleva quien más avanza', () => { const g = game(); ok(g, 1, { type: 'propose', offer: { kind: 'wager', on: 'studies', stake: 200 } }); ok(g, 0, { type: 'accept' }); g.player(0).stats.studied += 2; g.state.table.wager!.until = g.state.now; const m = g.player(0).stock.money; hours(g, 0.05); expect(g.player(0).stock.money).toBeGreaterThan(m + 399); });
  it('proteger a un país da simpatía si sigue neutral y la quita si cae', () => {
    const g = game(), set = () => { g.state.table.rest = [0, 0]; ok(g, 0, { type: 'guard', country: 'PRT' }); }; expect(g.command(0, { type: 'guard', country: g.player(1).home })).toMatch(/neutral/); set(); expect(g.command(0, { type: 'guard', country: 'PRT' })).toMatch(/espera/); let was = love(g, 0); g.state.table.guard[0]!.until = g.state.now; hours(g, 0.05); expect(love(g, 0)).toBeGreaterThan(was); set(); was = love(g, 0); g.state.countries.PRT!.owner = 1; hours(g, 0.05); expect(love(g, 0)).toBeLessThan(was); expect(g.state.table.guard[0]).toBeNull();
  });
  it('las inteligencias contestan y explican por qué', () => {
    const reply = (brain: BrainId, offer: object) => { const g = lobby(); g.addPlayer('Ana'); ok(g, 0, { type: 'profile', home: 'ESP' }); ok(g, 0, { type: 'robot', brain, home: 'ITA' }); ok(g, 0, { type: 'profile', ready: true }); expect(isLab(g.state)).toBe(true); g.state.nextThreat = 1e9; rich(g, 0); rich(g, 1); ok(g, 0, { type: 'propose', offer }); const log = []; for (let i = 0; i < 44 && g.state.table.offers[0]; i++) { log.push(...think(g, 1).decisions); g.tick(15, 1); } return log.find(d => /^(Aceptar|Rechazar)/.test(d.text)); };
    for (const b of ['estratega', 'conquistadora', 'cientifica', 'diplomatica', 'sombra'] as const) { expect(reply(b, swap(100, 10))?.text, b).toMatch(/^Aceptar/); const no = reply(b, swap(10, 100)); expect(no?.text, b).toMatch(/^Rechazar/); expect(no!.reason).toMatch(/mercado/); }
  });
  it('en cooperativo no se negocia y las partidas antiguas siguen', () => { const g = game(), s = JSON.parse(JSON.stringify(g.state)) as Partial<GameState>; delete s.table; expect(viewFor(new Game({ nations, grid }, s as GameState), 0).table.treaty).toBeNull(); g.state.mode = 'defense'; expect(g.command(0, { type: 'propose', offer: swap(1, 1) })).toMatch(/aliados/); void freshMind; void HOUR; });
});
