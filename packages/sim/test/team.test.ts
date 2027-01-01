import { describe, expect, it } from 'vitest';
import { BOSSES, CANNON, crown, freshMind, Game, HOUR, LOCK, PERKS, spawnThreat, viewFor, wavesOf, type Boss, type Slot } from '../src/index.ts';
import { grid, hours, lobby, mine, nations, newGame, ok } from './helpers.ts';

const team = (rules: string[] = []) => { const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'mode', mode: 'defense', rules }); ok(g, 0, { type: 'profile', home: 'ESP', ready: true }); ok(g, 1, { type: 'profile', home: 'JPN', ready: true }); g.state.nextThreat = 1e6; return g; };
/** Nave nodriza lejos de todo, para medir solo lo que se prueba. */
const boss = (g: Game, kind: Boss) => { const t = spawnThreat(g, 'mothership', 1); Object.assign(t, { lat: -60, lon: -150, target: { lat: -60, lon: -150, country: 'ARG' } }); crown(g, t, kind); return t; };
const code = (g: Game, id: string) => { const l = g.state.threats.find(t => t.id === id)!.lock!; return l.glyphs.map(x => l.table[x]).join(''); };

describe('defensa en equipo', () => {
  it('cada persona ve una mitad del código y juntas abren el escudo', () => {
    const g = team(), t = boss(g, 'mirror'), v = ([0, 1] as const).map(k => viewFor(g, k).threats[0]!), r = t.lock!.reader, w = (1 - r) as Slot; expect(JSON.stringify(v)).not.toContain('"lock"');
    expect(v[r]!.lockView).toMatchObject({ size: 4, table: null }); expect(v[w]!.lockView!.glyphs).toBeNull(); const joined = v[r]!.lockView!.glyphs!.map(x => v[w]!.lockView!.table![x]).join(''); expect(joined).toBe(code(g, t.id)); expect(new Set(t.lock!.table).size).toBe(8);
    expect(g.command(0, { type: 'unlock', threat: t.id, code: '12' })).toMatch(/cifras/); ok(g, 0, { type: 'unlock', threat: t.id, code: joined === '1111' ? '2222' : '0000' }); expect(g.command(1, { type: 'unlock', threat: t.id, code: joined })).toMatch(/alerta/); g.state.now += LOCK.retry * HOUR; ok(g, 1, { type: 'unlock', threat: t.id, code: joined }); expect(viewFor(g, 0).threats[0]!.lockView).toBeUndefined();
  });
  it('con una inteligencia al lado, comparte su mitad; entre dos máquinas no hay código', () => {
    const g = lobby(); g.addPlayer('Ana'); ok(g, 0, { type: 'profile', home: 'ESP' }); ok(g, 0, { type: 'mode', mode: 'defense' }); ok(g, 0, { type: 'robot', brain: 'estratega' }); ok(g, 0, { type: 'profile', ready: true }); const t = boss(g, 'tide'), l = viewFor(g, 0).threats[0]!.lockView!; expect(l.glyphs && l.table).toBeTruthy(); ok(g, 0, { type: 'key', threat: t.id }); expect(g.state.team.ready).toBeGreaterThan(g.state.now);
    g.state.robots = ['estratega', 'sombra'] as never; expect(boss(g, 'hive').lock).toBeUndefined();
  });
  it('el cañón necesita las dos llaves, a tiempo y contra lo mismo', () => {
    const g = team(), t = boss(g, 'tide'), u = boss(g, 'tide'); delete t.lock; const hp = t.hp; ok(g, 0, { type: 'key', threat: t.id }); expect(t.hp).toBe(hp); expect(viewFor(g, 1).team.keys[0]!.threat).toBe(t.id); expect(g.command(1, { type: 'key', threat: u.id })).toMatch(/otro objetivo/);
    hours(g, CANNON.window + 0.5); ok(g, 1, { type: 'key', threat: t.id }); expect(g.state.team.ready).toBe(0); ok(g, 0, { type: 'key', threat: t.id }); expect(hp - t.hp).toBeCloseTo(CANNON.damage); expect(g.command(0, { type: 'key', threat: t.id })).toMatch(/recargando/); expect(newGame().command(0, { type: 'key', threat: 'x' })).toMatch(/cooperativos/);
  });
  it('los jefes tienen su carácter', () => {
    const g = team(), hive = boss(g, 'hive'); hours(g, 6.5); expect(g.state.threats.filter(t => t.kind === 'drone')).toHaveLength(1); g.state.threats = []; expect(hive.name).toBe(BOSSES.hive.name);
    const tide = boss(g, 'tide'); tide.hp = 500; hours(g, 3); expect(tide.hp).toBeGreaterThan(540); g.state.threats = [];
    const m = boss(g, 'mirror'); delete m.lock; for (const [who, n] of [[0, 3], [1, 3]] as const) { const was = m.hp; for (let i = 0; i < n; i++) m.incoming.push({ owner: who, damage: 100, at: g.state.now }); hours(g, 0.1); expect(was - m.hp).toBeCloseTo(300, 0); } m.dealt = [600, 0]; const was = m.hp; m.incoming.push({ owner: 0, damage: 100, at: g.state.now }); hours(g, 0.1); expect(was - m.hp).toBeCloseTo(30, 0);
  });
  it('las mejoras se votan y, sin acuerdo, decide la suerte', () => {
    const g = team(); g.state.wave = 1; g.state.nextThreat = 0; hours(g, 0.2); const list = g.state.team.offer!.list; expect(new Set(list).size).toBe(3); expect(g.command(0, { type: 'perk', perk: 'nada' })).toMatch(/disponible/); ok(g, 0, { type: 'perk', perk: list[0] }); expect(viewFor(g, 1).team.offer).toMatchObject({ mine: null, theirs: true }); ok(g, 1, { type: 'perk', perk: list[1] }); hours(g, 0.2); expect(g.state.team.offer).toBeNull(); expect(list.slice(0, 2)).toContain(g.state.team.perks[0]);
    for (const id of Object.keys(PERKS)) { const x = team(), n = mine(x, 0, 'impactor').length; x.state.integrity = 50; x.state.team.offer = { list: [id], votes: [id, id], until: 1e15 }; const money = x.player(0).stock.money, wait = x.state.nextThreat; hours(x, 0.05); if (id === 'repair') expect(x.state.integrity).toBe(62); if (id === 'arsenal') expect(mine(x, 0, 'impactor').length).toBe(n + 2); if (id === 'funds') expect(x.player(0).stock.money).toBeGreaterThan(money + 1400); if (id === 'shield') expect(x.state.sentinel.done).toBe(6); if (id === 'radar') expect(x.state.nextThreat).toBeGreaterThan(wait + 9); }
  });
  it('sin fin: siguen llegando oleadas después de la décima', () => {
    const g = team(['endless']); expect(wavesOf(g.state)).toBe(Infinity); g.state.wave = 10; g.state.nextThreat = 0; hours(g, 0.2); expect(g.state.phase).toBe('playing'); expect(g.state.wave).toBe(11); expect(g.state.threats.some(t => t.boss)).toBe(true); expect(wavesOf({ mode: 'loot', rules: ['endless'] })).toBe(6);
  });
  it('una partida guardada antes sigue funcionando', () => { const g = team(), s = JSON.parse(JSON.stringify(g.state)); delete s.team; const h = new Game({ nations, grid }, s); expect(viewFor(h, 0).team.offer).toBeNull(); void freshMind; });
});
