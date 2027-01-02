import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Game, NavGrid, type GridData, type Nation } from '@worldwar/sim';
import { Store } from '../src/store.ts';
import { KEEP_DAYS, summarize, UsageLog, type Usage } from '../src/usage.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../../sim/data/${f}.json`, import.meta.url), 'utf8')) as unknown, world = { nations: read('countries') as Nation[], grid: new NavGrid(read('grid') as GridData) };
const start = () => {
  const g = new Game(world, { code: 'SECRETO9', now: Date.UTC(2027, 0, 1, 9), seed: 7 });
  g.addPlayer('Maricarmen'); g.addPlayer('Ruperto'); g.command(0, { type: 'profile', home: 'ESP', ready: true }); g.command(1, { type: 'profile', home: 'POL', ready: true }); return g;
};
const good = { clear: 4, hard: 3, length: 2, again: 3 };

it('cuenta lo que pasa y no lleva nada que identifique', () => {
  const g = start(), u = new UsageLog(g.state, false), run = (type: string, extra = {}) => u.order(0, type, g.command(0, { type, ...extra }));
  run('research', { tech: 'nada' }); run('say', { text: 'Hola Ruperto' }); run('Ruperto'); run('<b>x</b>');
  g.state.speed = 0; u.tick(60_000, g); u.tick(60_000, g); g.state.speed = 1; u.tick(60_000, g);
  u.report(0, { device: 'Maricarmen', engine: 'WebGPU', fps: 24, last: 'army', panels: { army: [2, 20], Ruperto: [1, 1], map: [1e9, -5], space: ['x', NaN] } });
  u.drop(1); expect(u.report(0, { survey: good })).toBe(false);
  g.command(1, { type: 'surrender' }); u.finish(g.state); u.drop(1);
  for (const bad of [{ ...good, clear: 6 }, { ...good, hard: 1.5 }, { clear: 3 }, null, 'Ruperto']) expect(u.report(0, { survey: bad })).toBe(false);
  expect(u.report(0, { survey: { ...good, nombre: 'Maricarmen' } })).toBe(true);
  const d = u.data, s = d.seats[0]!;
  expect(d).toMatchObject({ way: 'duo', minutes: 3, paused: 2, pauses: 1, end: 'surrender', winner: 0 });
  expect(s).toMatchObject({ device: null, engine: 'WebGPU', fps: [0, 1, 0, 0, 0], last: 'army', rejects: { research: 1 }, survey: good }); expect(s.panels.army).toEqual({ opens: 2, seconds: 20 }); expect(s.panels.map).toEqual({ opens: 60, seconds: 0 });
  expect(d.seats[1]!.drops).toBe(1);
  expect(JSON.stringify(d)).not.toMatch(/Maricarmen|Ruperto|Hola|SECRETO9|ESP|POL|<b>/);
});

it('no registra las partidas sin personas', () => {
  const g = start(); expect(UsageLog.worth(g.state)).toBe(true);
  g.command(0, { type: 'autopilot', brain: 'estratega' }); g.command(1, { type: 'autopilot', brain: 'estratega' }); expect(UsageLog.worth(g.state)).toBe(false);
});

it('se borra a los 90 días y se reescribe sin duplicarse', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ww-uso-')), file = join(dir, 'x.db'), now = Date.now(), day = 86_400_000, s = new Store(file), data = new UsageLog(start().state, false).data;
  s.track('viejo', data, now - (KEEP_DAYS + 1) * day); s.track('justo', data, now - KEEP_DAYS * day); s.track('hoy', data, now); s.track('hoy', { ...data, minutes: 9 }, now);
  expect(s.usage()).toHaveLength(3); s.forget(now); expect(s.usage().map(u => u.minutes)).toEqual([0, 9]);
  // Al arrancar también se borra lo caducado
  s.track('viejo', data, now - 200 * day); expect(new Store(file).usage()).toHaveLength(2); rmSync(dir, { recursive: true });
});

it('resume sin mezclar sesiones retomadas ni inventar medias', () => {
  const base = new UsageLog(start().state, false).data, seat = base.seats[0]!, make = (x: Partial<Usage>): Usage => ({ ...structuredClone(base), ...x });
  const list = [
    make({ minutes: 40, hours: 100, end: 'capital', winner: 0, chance: [0.6, 0.9], seats: [{ ...seat, survey: good, orders: { move: 3 }, rejects: { move: 1, build: 2 }, device: 'mobile', fps: [1, 1, 0, 0, 2], panels: { army: { opens: 1, seconds: 120 } } }, null] }),
    make({ minutes: 20, hours: 30, seats: [{ ...seat, last: 'spies' }, null] }), make({ minutes: 5, hours: 200, end: 'capital', winner: 1, resumed: true }), make({ minutes: 1, hours: 2, end: 'surrender', winner: 0 }),
  ];
  const r = summarize(list, { conquest: { played: 8, decided: 8, hours: 105 } });
  expect(r).toMatchObject({ sessions: 4, finished: 3, minutes: 12.5, people: 6, forecast: { games: 1, samples: 2, right: 1 }, survey: { answers: 1, clear: 4 } });
  expect(r.modes).toEqual([{ mode: 'conquest', name: 'Conquista', sessions: 4, finished: 3, whole: 1, minutes: 40, hours: 100, bots: { played: 8, decided: 8, hours: 105 } }]);
  expect(r.orders[0]).toEqual({ type: 'build', done: 0, refused: 2 }); expect(r.devices).toEqual([{ device: 'mobile', people: 1, slow: 0.5 }]);
  expect(r.panels.find(p => p.id === 'army')).toMatchObject({ people: 1, minutes: 2 }); expect(r.panels.find(p => p.id === 'spies')!.last).toBe(1);
  expect(summarize([], {})).toMatchObject({ sessions: 0, minutes: null, paused: null });
});
