import { describe, expect, it } from 'vitest';
import { Game, KEYS, MODES, type ModeId } from '../src/index.ts';
import { grid, hours, learn, lobby, mine, nations, newGame, ok, rich } from './helpers.ts';

const start = (mode: ModeId, a = 'ESP', b = 'JPN', balanced = false) => {
  const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto');
  ok(g, 0, { type: 'mode', mode, balanced });
  ok(g, 0, { type: 'profile', home: a, ready: true }); ok(g, 1, { type: 'profile', home: b, ready: true });
  return g;
};

describe('modos de juego', () => {
  it('cambiar de modo quita el «listo» y no se puede cambiar en marcha', () => {
    const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto');
    ok(g, 0, { type: 'profile', home: 'ESP', ready: true }); ok(g, 1, { type: 'mode', mode: 'blitz' });
    expect(g.player(0).ready).toBe(false); expect(g.command(0, { type: 'mode', mode: 'constructor' })).toMatch(/válido/);
    expect(start('blitz').command(0, { type: 'mode', mode: 'conquest' })).toMatch(/empezado/);
  });
  it('con economías igualadas, Malta rinde como Estados Unidos', () => {
    const g = start('conquest', 'MLT', 'USA', true);
    expect(g.player(0).income.money).toBeCloseTo(g.player(1).income.money, -1);
    expect(g.state.countries.MLT!.garrison).toBe(g.state.countries.USA!.garrison);
  });
  it('relámpago: ritmo acelerado y final por tiempo', () => {
    const g = start('blitz'); expect(g.player(0).income.money).toBeGreaterThan(newGame().player(0).income.money * 2);
    hours(g, 49); expect(g.state.result).toMatchObject({ reason: 'time', winner: 1 });
  });
  it('siete llaves: puntúan por hora a su dueño', () => {
    for (const id in KEYS) expect(nations.some(n => n.id === id && n.playable), id).toBe(true);
    const g = start('keys'); Object.assign(g.state.countries.EGY!, { owner: 0, since: g.state.now - 1e9 }); Object.assign(g.state.countries.PAN!, { owner: 0, since: g.state.now - 1e9 });
    hours(g, 10); expect(Math.abs(g.player(0).score - 20)).toBeLessThan(1); hours(g, 70); expect(g.state.result).toMatchObject({ reason: 'points', winner: 0 });
  });
  it('guerra fría: no hay ataques hasta que la tensión llega a 100', () => {
    const g = start('coldwar', 'ESP', 'FRA'), a = mine(g, 0, 'armor')[0]!, b = mine(g, 1, 'armor')[0]!;
    expect(g.command(0, { type: 'invade', units: [a.id], country: 'FRA' })).toMatch(/guerra/);
    b.pos = { ...a.pos }; hours(g, 2); expect(b.hp).toBe(190);
    Object.assign(g.state.countries.PRT!, { ally: 0 }); hours(g, 4); expect(g.player(0).score).toBeGreaterThan(g.player(1).score);
    g.provoke(60); hours(g, 5); expect(g.state.tension).toBeLessThan(60); g.provoke(60); expect(g.state.tension).toBe(100);
    hours(g, 1); expect(b.hp).toBeLessThan(190); ok(g, 0, { type: 'invade', units: [a.id], country: 'FRA' });
  });
  it('carrera espacial: el primero se lleva los puntos y el segundo la mitad', () => {
    const g = start('spacerace'); rich(g, 0); learn(g, 0, 'orbital'); learn(g, 1, 'orbital');
    ok(g, 0, { type: 'launchSatellite', unit: g.spawn(0, 'satellite', 'ESP').id, inclination: 50 }); hours(g, 1);
    ok(g, 1, { type: 'launchSatellite', unit: g.spawn(1, 'satellite', 'JPN').id, inclination: 50 }); hours(g, 1);
    expect([g.player(0).score, g.player(1).score]).toEqual([2, 1]);
  });
  it('carga partidas guardadas antes de que hubiera modos', () => {
    const old = JSON.parse(JSON.stringify(newGame().state)); delete old.mode; delete old.tension; delete old.balanced; for (const p of old.players) { delete p.score; delete p.milestones; }
    const g = new Game({ nations, grid }, old); hours(g, 2); expect(g.state.mode).toBe('conquest'); expect(MODES[g.state.mode].hold).toBe(24);
  });
});
