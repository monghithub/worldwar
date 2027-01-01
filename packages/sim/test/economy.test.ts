import { describe, expect, it } from 'vitest';
import { LOAN_TERM_H, routePosition, WONDER_PHASES, WONDERS, type Game } from '../src/index.ts';
import { hours, learn, newGame, ok, rich } from './helpers.ts';
const quiet = (a = 'ESP', b = 'JPN') => { const g = newGame(a, b); g.state.nextThreat = 1e9; for (const p of g.state.players) p!.affairs.nextDilemma = 1e9; return g; };
const build = (g: Game, s: 0 | 1, id: string, n = WONDER_PHASES) => { for (let i = 0; i < n; i++) ok(g, s, { type: 'wonder', wonder: id }); };

describe('economía', () => {
  it('megaproyecto: lo gana el primero, el otro recupera la mitad y se puede conquistar', () => {
    const g = quiet(); rich(g, 0); rich(g, 1); learn(g, 0, 'superconductors'); learn(g, 1, 'superconductors'); build(g, 1, 'collider', 2); const cash = g.player(1).stock.money, sci = g.player(0).science;
    build(g, 0, 'collider'); expect(g.player(0).science).toBeGreaterThan(sci * 1.2); expect(g.player(1).stock.money).toBe(cash + 800); expect(g.command(1, { type: 'wonder', wonder: 'collider' })).toMatch(/terminado/);
    g.state.countries.ESP!.owner = 1; hours(g, 0.1); expect(g.player(1).techs['wonder:collider']).toBe(true); expect(g.player(0).techs['wonder:collider']).toBeUndefined();
  });
  it('exige lugar y estudio', () => {
    const g = quiet(); rich(g, 0); expect(g.command(0, { type: 'wonder', wonder: 'tunnel' })).toMatch(/estudio/); learn(g, 0, 'automation'); expect(g.command(0, { type: 'wonder', wonder: 'tunnel' })).toMatch(/Marruecos/);
    g.state.countries.MAR!.ally = 0; ok(g, 0, { type: 'wonder', wonder: 'tunnel' }); for (const w of Object.values(WONDERS)) for (const c of w.sites.flat()) expect(g.nation[c], c).toBeDefined(); expect(g.command(0, { type: 'wonder', wonder: 'constructor' })).toMatch(/válido/);
  });
  it('ruta comercial: paga al llegar y mejora la relación', () => {
    const g = quiet(); g.state.countries.ITA!.attitude[0] = 10; ok(g, 0, { type: 'openRoute', country: 'ITA' }); hours(g, 0.2); const c = Object.values(g.state.convoys)[0]!, was = g.state.countries.ITA!.attitude[0]; hours(g, 14);
    expect(g.player(0).routes[0]!.trips).toBeGreaterThan(0); expect(g.state.countries.ITA!.attitude[0]).toBeGreaterThan(was); expect(c.value).toBeGreaterThan(50); expect(g.command(0, { type: 'openRoute', country: 'CHE' })).toMatch(/puerto/);
  });
  it('un submarino enemigo hunde el mercante; con un pacto, no', () => {
    for (const pact of [false, true]) { const g = quiet(); g.state.countries.ITA!.attitude[0] = 10; if (pact) g.state.pact = { until: g.state.now + 1e9 }; ok(g, 0, { type: 'openRoute', country: 'ITA' }); hours(g, 0.1); const c = Object.values(g.state.convoys)[0]!; g.spawn(1, 'submarine', 'JPN').pos = routePosition(c.route, g.state.now); hours(g, 0.1); expect(!!g.state.convoys[c.id]).toBe(pact); }
  });
  it('préstamo: intereses, tope y consecuencias al vencer', () => {
    const g = quiet(), p = g.player(0), m = p.stock.money; ok(g, 0, { type: 'borrow' }); expect(p.stock.money).toBe(m + 1000); ok(g, 0, { type: 'borrow' }); ok(g, 0, { type: 'borrow' }); expect(g.command(0, { type: 'borrow' })).toMatch(/Nadie/);
    const a = g.state.countries.FRA!.attitude[0]; hours(g, LOAN_TERM_H + 1); expect(g.state.countries.FRA!.attitude[0]).toBeLessThan(a); rich(g, 0); for (let i = 0; i < 9 && p.debt; i++) ok(g, 0, { type: 'repay' }); expect(p.debt).toBeNull();
  });
  it('presupuesto y reconstrucción', () => {
    const g = quiet(), p = g.player(0), s = p.science; hours(g, 12.1); ok(g, 0, { type: 'budget', budget: 'science' }); expect(p.science).toBeGreaterThan(s * 1.2); expect(g.command(0, { type: 'budget', budget: 'war' })).toMatch(/cada/);
    expect(g.command(0, { type: 'rebuild', country: 'ESP' })).toMatch(/nada/); g.state.countries.ESP!.ruin = 0.4; rich(g, 0); ok(g, 0, { type: 'rebuild', country: 'ESP' }); expect(g.state.countries.ESP!.ruin).toBeCloseTo(0.15); ok(g, 0, { type: 'rebuild', country: 'ESP' }); expect(g.state.countries.ESP!.ruin).toBeUndefined();
  });
});
