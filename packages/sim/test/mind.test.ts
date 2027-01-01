import { describe, expect, it } from 'vitest';
import { BRAINS, choicesOf, consult, facts, freshMind, Game, HOUR, isLab, note, think, TOPICS, viewFor, type BrainId, type Decision, type GameState, type ModeId } from '../src/index.ts';
import { grid, hours, lobby, nations, newGame, ok } from './helpers.ts';

/** Partida entera entre dos inteligencias; devuelve sus decisiones. */
function play(a: BrainId, b: BrainId, h: number, mode: ModeId = 'conquest', homes = ['DEU', 'TUR']): { g: Game; log: Decision[] } {
  const g = lobby(), log: Decision[] = []; g.addPlayer('A'); g.addPlayer('B'); ok(g, 0, { type: 'mode', mode }); g.state.minds = [freshMind(a), freshMind(b)];
  for (const k of [0, 1] as const) ok(g, k, { type: 'profile', home: homes[k], ready: true });
  for (let i = 0; g.state.phase === 'playing' && g.state.now - g.state.startedAt < h * HOUR && i < 9000; i++) { for (const k of [0, 1] as const) log.push(...think(g, k).decisions); g.tick(g.state.tactical ? 5 : 15, 1); }
  return { g, log };
}
describe('inteligencias', () => {
  it('se sientan solas en la sala, cambian y se levantan', () => {
    const g = lobby(); g.addPlayer('Ana'); expect(g.command(0, { type: 'robot', brain: 'estratega' })).toMatch(/Elige antes/); ok(g, 0, { type: 'profile', home: 'ESP' });
    expect(g.command(0, { type: 'robot', brain: 'constructor' })).toMatch(/no válida/); ok(g, 0, { type: 'robot', brain: 'estratega' }); expect(g.state.players[1]).toMatchObject({ name: 'Estratega', ready: true }); expect(isLab(g.state)).toBe(true);
    ok(g, 0, { type: 'robot', brain: 'sombra', home: 'JPN' }); expect(g.state.players[1]).toMatchObject({ name: 'Sombra', home: 'JPN', ready: true }); ok(g, 0, { type: 'mode', mode: 'keys' }); expect(g.state.players[1]!.ready).toBe(true);
    ok(g, 0, { type: 'robot', brain: null }); expect(g.state.players[1]).toBeNull(); ok(g, 0, { type: 'robot', brain: 'recluta' }); ok(g, 0, { type: 'profile', ready: true }); expect(g.state.phase).toBe('playing'); expect(g.command(0, { type: 'robot', brain: null })).toMatch(/empezado/);
  });
  it('no desalojan a una persona', () => { const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'profile', home: 'ESP' }); expect(g.command(0, { type: 'robot', brain: 'azar' })).toMatch(/persona/); });
  it('explican cada decisión con sus opciones y miden el efecto', () => {
    const { g, log } = play('estratega', 'conquistadora', 20); expect(log.length).toBeGreaterThan(30);
    for (const d of log) { expect(d.text && d.reason).toBeTruthy(); expect(Object.keys(TOPICS)).toContain(d.topic); expect(d.options.length).toBeLessThanOrEqual(5); expect(d.options[0]!.id).toBe(d.picked); expect(JSON.stringify(d)).not.toMatch(/undefined|NaN|null,"text"/); }
    expect(log.filter(d => d.error).length / log.length).toBeLessThan(0.1); expect(g.state.minds[0]!.tally.made).toBeGreaterThan(10);
    const late = think(g, 0); hours(g, 7); expect([...late.effects, ...think(g, 0).effects].length).toBeGreaterThan(0);
  });
  it('solo usan lo que ven: la niebla también las ciega', () => {
    const g = newGame('ESP', 'FRA'), v = viewFor(g, 0), seen = JSON.stringify(choicesOf(v, g)); g.spawn(1, 'armor', 'IND'); g.player(1).stock.money += 5000; expect(JSON.stringify(choicesOf(viewFor(g, 0), g))).toBe(seen);
  });
  it('la misma semilla da la misma partida, y se puede guardar a mitad', () => {
    const a = play('estratega', 'sombra', 12), b = play('estratega', 'sombra', 12); expect(JSON.stringify(a.g.state)).toBe(JSON.stringify(b.g.state));
    const copy = new Game({ nations, grid }, JSON.parse(JSON.stringify(a.g.state)) as GameState); for (const g of [a.g, copy]) { hours(g, 1); think(g, 0); } expect(copy.state.minds).toEqual(a.g.state.minds);
  });
  it('una inteligencia con criterio gana a una que elige al azar', () => { const { g } = play('conquistadora', 'azar', 160); expect(g.state.result?.winner ?? (g.player(0).productionShare > g.player(1).productionShare ? 0 : 1)).toBe(0); });
  it('la aprendiz cambia de opinión; las demás, no', () => { const { g } = play('aprendiz', 'estratega', 40); expect(g.state.minds[0]!.weights).not.toEqual(BRAINS.aprendiz.weights); expect(g.state.minds[1]!.weights).toEqual(BRAINS.estratega.weights); });
  it('por turnos dan sus órdenes y terminan el turno', () => { const { g, log } = play('estratega', 'diplomatica', 30, 'turns'); expect(g.state.turn!.n).toBeGreaterThanOrEqual(4); expect(log.length).toBeGreaterThan(20); });
  it.each(['coldwar', 'spacerace', 'defense', 'empire', 'shadows', 'keys'] as ModeId[])('juegan al modo %s sin tropezar', mode => { const { log } = play('cientifica', 'sombra', 48, mode); expect(log.length).toBeGreaterThan(40); expect(log.filter(d => d.error).length / log.length).toBeLessThan(0.12); });
  it('la IA por consola no piensa aquí, pero deja constancia', () => {
    const g = newGame(); ok(g, 0, { type: 'autopilot', brain: 'console', label: '  Mi   IA ' }); expect(g.state.minds[0]).toMatchObject({ kind: 'console', label: 'Mi IA' }); expect(think(g, 0).decisions).toEqual([]);
    const d = note(g, 0, { topic: 'war', brain: 'Mi IA', text: 'x', reason: 'y', options: [], total: 0, picked: '', error: null, facts: facts(viewFor(g, 0)) }); expect(d.n).toBe(1); ok(g, 0, { type: 'autopilot', brain: null }); expect(isLab(g.state)).toBe(false);
  });
});

describe('laboratorio de inteligencias', () => {
  const weights = { expansion: 2, aggression: 0, security: 1, economy: 1, science: 0.5, space: 0, influence: 0.3, intrigue: 0 };
  it('una inteligencia diseñada juega con sus pesos y se valida lo que llega', () => {
    const g = lobby(); g.addPlayer('Ana'); ok(g, 0, { type: 'profile', home: 'ESP' });
    for (const bad of [{}, { weights: { ...weights, space: 99 } }, { weights: { ...weights, space: 'x' } }, { weights, bold: 3 }, { weights: null, bold: 0.5 }]) expect(g.command(0, { type: 'robot', brain: 'custom', ...bad })).toMatch(/no válida/);
    ok(g, 0, { type: 'robot', brain: 'custom', label: 'Mi <b>IA</b> con un nombre larguísimo', weights, bold: 0.9 }); expect(g.state.minds[1]).toMatchObject({ kind: 'custom', weights, bold: 0.9 }); expect(g.state.players[1]!.name.length).toBeLessThanOrEqual(20);
    ok(g, 0, { type: 'profile', ready: true }); const { decisions } = think(g, 1); expect(decisions.length).toBeGreaterThan(0); expect(decisions.every(d => d.options.every(o => o.parts.every(p => !['aggression', 'space', 'intrigue'].includes(p.aim))))).toBe(true);
  });
  it('el consejo no cambia la partida y cada una opina según su carácter', () => {
    const g = newGame('DEU', 'TUR'), before = JSON.stringify(g.state), list = consult(g, 0); expect(JSON.stringify(g.state)).toBe(before); expect(list.length).toBeGreaterThanOrEqual(5); expect(new Set(list.map(a => a.text)).size).toBeGreaterThan(1);
    const go = list.find(a => a.orders.length === 1)!; ok(g, 0, go.orders[0]!);
  });
  it('las decisiones con lugar lo apuntan', () => { const { log } = play('conquistadora', 'estratega', 6); const war = log.find(d => d.topic === 'war' && /^Invadir/.test(d.text)); expect(war?.place).toMatchObject({ lat: expect.any(Number) as number }); });
});

describe('juego individual', () => {
  it('la ventaja económica se valida, multiplica y obliga a confirmar', () => {
    const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'profile', home: 'ESP', ready: true }); expect(g.command(0, { type: 'edge', slot: 0, value: 50 })).toMatch(/no válida/); expect(g.command(0, { type: 'edge', slot: 2, value: 1 })).toMatch(/no válida/);
    ok(g, 1, { type: 'edge', slot: 1, value: 2 }); expect(g.state.players[0]!.ready).toBe(false); ok(g, 0, { type: 'profile', ready: true }); ok(g, 1, { type: 'profile', home: 'JPN', ready: true }); const plain = newGame(); expect(g.player(1).income.metals / plain.player(1).income.metals).toBeCloseTo(2); expect(g.player(0).income).toEqual(plain.player(0).income); expect(g.command(0, { type: 'edge', slot: 0, value: 2 })).toMatch(/empezado/);
  });
  it('una inteligencia rival habla, pero no más de la cuenta, y un piloto calla', () => {
    const g = lobby(); g.addPlayer('Ana'); ok(g, 0, { type: 'profile', home: 'DEU' }); ok(g, 0, { type: 'robot', brain: 'conquistadora', home: 'TUR' }); g.state.minds[0] = freshMind('sombra'); ok(g, 0, { type: 'profile', ready: true });
    for (let i = 0; i < 40 * 4 && g.state.phase === 'playing'; i++) { for (const k of [0, 1] as const) think(g, k); g.tick(15, 1); } expect(g.state.calls.length).toBeGreaterThan(0); expect(g.state.calls.length).toBeLessThanOrEqual(5); expect(g.state.calls.every(c => c.from === 1)).toBe(true);
  });
});
