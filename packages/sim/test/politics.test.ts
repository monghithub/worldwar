import { describe, expect, it } from 'vitest';
import { buyPrice, DILEMMAS, LAWS, OBJECTIVES, sellPrice, viewFor, type Game, type LawKind } from '../src/index.ts';
import { hours, newGame, ok, rich } from './helpers.ts';

const H = 3_600_000;
const open = (g: Game, kind: LawKind, target?: 0 | 1) => { g.state.world.assembly = { kind, until: g.state.now + H, bids: [null, null], ...(target === undefined ? {} : { target }) }; };

describe('mundo vivo', () => {
  it('mercado: comprar encarece para los dos y no se gana dinero dando vueltas', () => {
    const g = newGame(); rich(g, 0); const w = g.state.world, p0 = buyPrice(w, 'metals'), money = g.player(0).stock.money;
    for (let i = 0; i < 10; i++) ok(g, 0, { type: 'trade', resource: 'metals', side: 'buy' }); expect(buyPrice(w, 'metals')).toBeGreaterThan(p0 * 1.5);
    for (let i = 0; i < 10; i++) ok(g, 0, { type: 'trade', resource: 'metals', side: 'sell' }); expect(g.player(0).stock.money).toBeLessThan(money);
    w.market.rare = 50; hours(g, 48); expect(w.market.rare).toBeLessThan(30); expect(sellPrice(w, 'rare')).toBeLessThan(buyPrice(w, 'rare'));
    for (const resource of ['money', 'constructor', 7]) expect(g.command(0, { type: 'trade', resource, side: 'buy' })).toMatch(/vende/);
  });
  it('dilemas: llegan, se deciden y si no, se aplica la segunda opción', () => {
    const g = newGame(); hours(g, 11); const d = g.player(0).affairs.dilemma!; expect(DILEMMAS[d.id]).toBeDefined(); expect(viewFor(g, 1).rival).not.toHaveProperty('affairs');
    g.player(0).affairs.dilemma = { id: 'strike', country: 'ESP', until: g.state.now + H }; hours(g, 2); expect(g.player(0).affairs.dilemma?.id).not.toBe('strike'); expect(g.state.countries.ESP!.unrest).toBeGreaterThan(5);
    g.player(1).affairs.dilemma = { id: 'volcano', country: 'JPN', until: g.state.now + H }; g.player(1).stock.money = 10; expect(g.command(1, { type: 'decide', choice: 0 })).toMatch(/suficiente/); ok(g, 1, { type: 'decide', choice: 1 }); expect(g.state.countries.JPN!.ruin).toBeCloseTo(0.15);
  });
  it('ONU: pujas selladas, ambos pagan y gana la mayor', () => {
    const g = newGame(); open(g, 'embargo', 1); const before = g.player(1).income.money, cash = g.player(1).stock.money;
    ok(g, 0, { type: 'bid', yes: true, amount: 500 }); ok(g, 1, { type: 'bid', yes: false, amount: 400 }); expect(g.player(1).stock.money).toBeCloseTo(cash - 400);
    expect(viewFor(g, 1).world.assembly!.bids[0]).toBeNull(); expect(viewFor(g, 1).world.assembly!.bids[1]).toEqual({ yes: false, amount: 400 }); expect(g.command(0, { type: 'bid', yes: true, amount: 1 })).toMatch(/Ya/);
    hours(g, 1.1); expect(g.player(1).income.money).toBeLessThan(before * 0.8); expect(g.player(0).affairs.votes).toBe(1); hours(g, 25); expect(g.state.world.laws).toHaveLength(0); expect(g.player(1).income.money).toBeGreaterThan(before * 0.9);
  });
  it('todas las resoluciones se aplican sin romper nada', () => {
    for (const k of Object.keys(LAWS) as LawKind[]) { const g = newGame(); open(g, k, 0); ok(g, 0, { type: 'bid', yes: true, amount: 10 }); hours(g, 3); expect(g.state.world.assembly, k).toBeNull(); if (k === 'truce') expect(g.command(0, { type: 'launchMissile', unit: g.spawn(0, 'ballistic', 'ESP').id, lat: 36, lon: 138 })).toMatch(/ONU/); }
  });
  it('objetivos secretos: tres distintos, con premio y una sola vez', () => {
    const g = newGame(), p = g.player(0); expect(new Set(p.affairs.objectives.map(o => o.id)).size).toBe(3); for (const o of p.affairs.objectives) expect(OBJECTIVES[o.id]).toBeDefined();
    p.affairs.objectives = [{ id: 'hoard', done: false }]; p.stock.money = 9000; const m = p.stock.metals; hours(g, 0.3); expect(p.affairs.objectives[0]!.done).toBe(true); const after = p.stock.metals; expect(after).toBeGreaterThan(m + 119); hours(g, 0.3); expect(p.stock.metals).toBeLessThan(after + 10);
  });
  it('diario: la noticia falsa engaña al rival un día y luego se rectifica', () => {
    const g = newGame(); ok(g, 0, { type: 'plant', text: 'Japón estudia rendirse esta semana' }); expect(g.command(0, { type: 'plant', text: 'Otra noticia cualquiera' })).toMatch(/Ya/); hours(g, 24.2);
    const seen = (s: 0 | 1) => viewFor(g, s).world.papers.at(-1)!.news.find(n => n.text.includes('rendirse'))!; expect(seen(0).fake).toBe(0); expect(seen(1)).toEqual({ text: 'Japón estudia rendirse esta semana' });
    hours(g, 24); expect(viewFor(g, 1).world.papers.at(-1)!.news.some(n => n.text.startsWith('Fe de erratas'))).toBe(true);
  });
});
