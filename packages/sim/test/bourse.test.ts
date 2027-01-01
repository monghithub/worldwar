import { describe, expect, it } from 'vitest';
import { addMaterial, bourseFor, CARTEL_SHARE, HOUR, isStudy, MARKET, materialOf, sharePrice, supplyShare, viewFor, type Contract, type Game, type LotKind } from '../src/index.ts';
import { hours, newGame, ok, rich } from './helpers.ts';

const put = (g: Game, c: Partial<Contract>): Contract => { const k = { id: 'k1', kind: 'supply', country: 'ITA', resource: 'food', amount: 100, reward: 400, until: g.state.now + 24 * HOUR, hold: [0, 0], ...c } as Contract; g.state.bourse.contracts = [k]; return k; };
const sell = (g: Game, lot: LotKind, bids: [number | null, number | null]) => { g.state.bourse.auction = { lot, until: g.state.now + 0.5 * HOUR, bids: [null, null] }; bids.forEach((b, k) => { if (b !== null) ok(g, k as 0 | 1, { type: 'sealedBid', amount: b }); }); };
describe('negocios', () => {
  it('contratos: cobra el primero que lo cumple', () => {
    const g = newGame(); rich(g, 0); rich(g, 1); put(g, {}); const m = g.player(0).stock.money, f = g.player(0).stock.food; ok(g, 0, { type: 'fulfil', contract: 'k1' }); expect(g.player(0).stock).toMatchObject({ money: m + 400, food: f - 100 }); expect(g.command(1, { type: 'fulfil', contract: 'k1' })).toMatch(/ya no existe/);
    put(g, { kind: 'fleet' }); const d = g.spawn(1, 'destroyer', 'JPN'); d.pos = g.nation.ITA!.port!; const before = g.player(1).stock.money; hours(g, 3.2); expect(g.state.bourse.contracts.some(c => c.id === 'k1')).toBe(false); expect(g.player(1).stock.money).toBeGreaterThan(before + 390);
  });
  it('subasta: gana la puja alta, paga la segunda y el sobre es secreto', () => {
    const g = newGame(); rich(g, 0); rich(g, 1); sell(g, 'armor', [900, 300]); expect(viewFor(g, 1).bourse).toMatchObject({ sealed: true, auction: { bids: [null, 300] } }); expect(JSON.stringify(bourseFor(g.state.bourse, 1))).not.toContain('900');
    const income = g.player(0).income.money, m = g.player(0).stock.money, n = Object.keys(g.state.units).length; hours(g, 0.6); expect(m - g.player(0).stock.money + income * 0.6).toBeGreaterThan(290); expect(m - g.player(0).stock.money).toBeLessThan(310); expect(Object.keys(g.state.units).length).toBe(n + 4);
    sell(g, 'vault', [null, null]); hours(g, 0.6); expect(g.state.bourse.auction).toBeNull(); expect(g.command(0, { type: 'sealedBid', amount: 100 })).toMatch(/ninguna/);
  });
  it('bolsa: rinde, baja con la ruina y se pierde si conquistan el país', () => {
    const g = newGame(); rich(g, 0); ok(g, 0, { type: 'buyShare', country: 'BRA' }); expect(g.command(0, { type: 'buyShare', country: 'JPN' })).toMatch(/neutrales/); const p = sharePrice(g.state, g.nation.BRA!); g.state.countries.BRA!.ruin = 0.5; expect(sharePrice(g.state, g.nation.BRA!)).toBeLessThan(p * 0.6);
    g.state.countries.BRA!.owner = 1; hours(g, 0.1); expect(g.player(0).shares).toEqual({}); ok(g, 0, { type: 'buyShare', country: 'IND' }); const m = g.player(0).stock.money; ok(g, 0, { type: 'sellShare', country: 'IND' }); expect(g.player(0).stock.money).toBeGreaterThan(m);
  });
  it('cártel: hace falta cuota, encarece el recurso y se rompe si la pierdes', () => {
    const g = newGame(); expect(g.command(0, { type: 'cartel', resource: 'rare' })).toMatch(/Necesitas/); const list = g.nations.filter(n => n.playable && g.specialty[n.id]!.resource === 'rare' && n.id !== 'JPN'); for (const n of list) { g.state.countries[n.id]!.owner = 0; g.state.countries[n.id]!.since = 0; } expect(supplyShare(g, 0, 'rare')).toBeGreaterThan(CARTEL_SHARE);
    ok(g, 0, { type: 'cartel', resource: 'rare' }); hours(g, 20); expect(g.state.world.market.rare!).toBeGreaterThan(MARKET.rare!.price * 1.4); for (const n of list) g.state.countries[n.id]!.owner = -1; hours(g, 0.1); expect(g.player(0).cartel).toBeNull();
  });
  it('fragua: los materiales salen de cada mundo y la pieza mejora para siempre', () => {
    const g = newGame(); rich(g, 0); const p = g.player(0); expect([materialOf('psyche'), materialOf('titan'), materialOf('moon'), materialOf('europa'), materialOf('orbit'), materialOf('nada')]).toEqual(['iridium', 'organics', 'basalt', 'ice', null, null]);
    expect(g.command(0, { type: 'forge', relic: 'lens' })).toMatch(/materiales/); addMaterial(p, 'moon', 3); addMaterial(p, 'europa', 1); ok(g, 0, { type: 'forge', relic: 'lens' }); expect(p.techs['relic:lens']).toBe(true); expect(isStudy('relic:lens')).toBe(false); expect(Math.floor(p.materials.basalt!)).toBe(0); expect(g.command(0, { type: 'forge', relic: 'lens' })).toMatch(/Ya la tienes/);
  });
});
