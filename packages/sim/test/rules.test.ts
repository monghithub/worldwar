import { describe, expect, it } from 'vitest';
import { applyDelta, BODIES, BUILDINGS, DeltaEncoder, distanceKm, Game, MODULES, projectFrom, satelliteGroundPoint, STRAITS, TECHS, travelHours, UNITS, unitType, viewFor, type UnitKind, type View } from '../src/index.ts';
import { grid, hours, learn, lobby, mine, nations, newGame, ok, rich, START } from './helpers.ts';

const at = (id: string) => nations.find(n => n.id === id)!;

describe('catálogo', () => {
  it('todas las referencias existen y el árbol no tiene ciclos', () => {
    for (const [id, t] of Object.entries(TECHS)) {
      expect(Object.keys(t.effects).length, id).toBeGreaterThan(0);
      const visit = (x: string, trail: string[]): void => { expect(TECHS[x], x).toBeDefined(); expect(trail).not.toContain(x); for (const n of TECHS[x]!.needs) visit(n, [...trail, x]); };
      visit(id, []);
    }
    for (const k of Object.keys(UNITS) as UnitKind[]) { const t = unitType(k).tech; if (t) expect(TECHS[t], k).toBeDefined(); }
    for (const x of [...Object.values(MODULES), ...Object.values(BODIES)]) expect(TECHS[x.tech], x.name).toBeDefined();
    for (const b of Object.values(BUILDINGS)) if (b.tech) expect(TECHS[b.tech]).toBeDefined();
  });
  it('cada país tiene especialidad de recurso y de estudios', () => {
    const g = lobby();
    for (const n of nations) { expect(g.specialty[n.id]!.resource).toBeTruthy(); expect(g.specialty[n.id]!.branch).toBeTruthy(); }
    expect(g.specialty.SAU!.resource).toBe('energy');
    expect(g.specialty.KAZ!.resource).toBe('uranium');
    expect(g.specialty.JPN!.branch).toBe('electronics');
  });
});

describe('navegación', () => {
  it('un barco va de Barcelona a Bombay por Suez, y rodea África si está cerrado', () => {
    const a = at('ESP').port!, b = at('IND').port!;
    const km = (p: ReturnType<typeof grid.findPath>) => p!.slice(1).reduce((s, q, i) => s + distanceKm(p![i]!, q), 0);
    const short = km(grid.findPath(a, b, 'sea'));
    const long = km(grid.findPath(a, b, 'sea', c => distanceKm(grid.center(c), STRAITS.suez!) < 160));
    expect(short).toBeLessThan(13_500);
    expect(long).toBeGreaterThan(short * 1.4);
  });
  it('por tierra se llega de Madrid a Pekín pero no de Madrid a Londres', () => {
    expect(grid.findPath(at('ESP').capital, at('CHN').capital, 'land')).not.toBeNull();
    expect(grid.findPath(at('ESP').capital, at('GBR').capital, 'land')).toBeNull();
  });
  it('todos los puertos están conectados por mar', () => {
    for (const n of nations.filter((n, i) => n.port && i % 12 === 0)) expect(grid.findPath(at('ESP').port!, n.port!, 'sea'), n.id).not.toBeNull();
  });
});

describe('sala (P1, P3)', () => {
  it('no permite repetir país ni un color casi igual, y valida la bandera', () => {
    const g = lobby();
    g.addPlayer('Ana'); g.addPlayer('  <b>Berto</b> ');
    expect(g.player(1).name).toBe('bBerto/b');
    expect(g.addPlayer('Tercero')).toBeNull();
    ok(g, 0, { type: 'profile', home: 'FRA' });
    expect(g.player(0).flag).toEqual({ kind: 'country', iso: 'fr' });
    expect(g.command(1, { type: 'profile', home: 'FRA' })).toMatch(/ya ha elegido/);
    expect(g.command(1, { type: 'profile', color: g.player(0).color })).toMatch(/parecido/);
    expect(g.command(1, { type: 'profile', ready: true })).toMatch(/país/);
    expect(g.command(1, { type: 'profile', flag: { kind: 'custom', layout: 'x', colors: [], emblem: 'none', emblemColor: '#ffffff' } })).toMatch(/Bandera/);
    ok(g, 1, { type: 'profile', flag: { kind: 'custom', layout: 'nordic', colors: ['#112233', '#ffffff', '#cc0000'], emblem: 'star', emblemColor: '#ffcc00' } });
    ok(g, 1, { type: 'profile', home: 'NOR', ready: true });
    expect(g.player(1).flag.kind).toBe('custom'); // elegir país no pisa la bandera propia
    ok(g, 0, { type: 'profile', ready: true });
    expect(g.state.phase).toBe('playing');
  });
  it('cualquier país elegible permite empezar', () => {
    for (const n of nations.filter(n => n.playable && n.id !== 'JPN')) { const g = newGame(n.id, 'JPN'); expect(g.player(0).income.money, n.id).toBeGreaterThan(60); }
  });
});

describe('economía y construcción (T1–T5, E2)', () => {
  it('los países producen su especialidad y las fábricas ayudan', () => {
    const g = newGame('SAU');
    const before = g.player(0).income.energy;
    expect(before).toBeGreaterThan(g.player(0).income.food * 2);
    rich(g, 0); ok(g, 0, { type: 'build', country: 'SAU', what: 'building', item: 'factory' });
    hours(g, 10);
    expect(g.state.countries.SAU!.buildings.factory).toBe(2);
    expect(g.player(0).income.energy).toBeGreaterThan(before);
  });
  it('cobra, encola y entrega; cancelar devuelve lo no gastado', () => {
    const g = newGame(), n = mine(g, 0).length, money = g.player(0).stock.money;
    ok(g, 0, { type: 'build', country: 'ESP', what: 'unit', item: 'infantry' });
    expect(g.player(0).stock.money).toBe(money - 120);
    ok(g, 0, { type: 'build', country: 'ESP', what: 'unit', item: 'infantry' });
    ok(g, 0, { type: 'cancel', job: g.state.countries.ESP!.queue[1]!.id });
    expect(g.player(0).stock.money).toBe(money - 120);
    hours(g, 4);
    expect(mine(g, 0)).toHaveLength(n + 1);
    expect(g.command(0, { type: 'build', country: 'JPN', what: 'unit', item: 'infantry' })).toMatch(/no es tuyo/);
    expect(g.command(0, { type: 'build', country: 'ESP', what: 'unit', item: 'bomber' })).toMatch(/investigar/);
  });
  it('un país ocupado y abandonado se rebela; con tropas se pacifica', () => {
    const run = (troops: boolean) => {
      const g = newGame();
      Object.assign(g.state.countries.PRT!, { owner: 0, unrest: 45, since: g.state.now });
      if (troops) g.spawn(0, 'infantry', 'PRT');
      hours(g, 70);
      return g.state.countries.PRT!;
    };
    expect(run(false).owner).toBe(-1);
    expect(run(true)).toMatchObject({ owner: 0, unrest: 0 });
  });
});

describe('investigación y diseño', () => {
  it('respeta requisitos, cola y especialidad', () => {
    const g = newGame('JPN', 'ESP');
    expect(g.command(0, { type: 'research', tech: 'ai' })).toMatch(/Antes/);
    ok(g, 0, { type: 'research', tech: 'microchips' }); ok(g, 0, { type: 'research', tech: 'aesa' });
    expect(g.branchBonus(0, 'electronics')).toBeGreaterThan(g.branchBonus(0, 'naval'));
    hours(g, 16);
    expect(g.player(0).techs.microchips).toBe(true);
    expect(g.player(0).research?.id).toBe('aesa');
  });
  it('dos estudios de ramas distintas dan una tecnología nueva, encadenable hasta nivel 3', () => {
    const g = newGame(); learn(g, 0, 'jets', 'microchips', 'mechanized', 'composite', 'logistics', 'shipyards');
    expect(g.command(0, { type: 'project', name: 'X', a: 'mechanized', b: 'composite' })).toMatch(/ramas/);
    ok(g, 0, { type: 'project', name: 'Halcón', a: 'jets', b: 'microchips' });
    const id = g.player(0).research!.id;
    expect(g.player(0).projects[id]!.effects.airSpeed).toBeCloseTo(0.06);
    const speed = g.stats({ owner: 0, kind: 'fighter' }).speed;
    g.player(0).science = 1e6; hours(g, 0.1);
    expect(g.player(0).techs[id]).toBe(true);
    expect(g.stats({ owner: 0, kind: 'fighter' }).speed).toBeGreaterThan(speed);
    let last = id;
    for (const [i, t] of ['mechanized', 'logistics'].entries()) { const x = projectFrom(g.player(0), last, t, 'n'); if (typeof x === 'string') throw new Error(x); expect(x.level).toBe(i + 2); g.player(0).projects[x.id] = x; g.player(0).techs[x.id] = true; last = x.id; }
    expect(projectFrom(g.player(0), last, 'shipyards', 'n')).toMatch(/más lejos/);
  });
  it('un diseño propio mejora y encarece la unidad', () => {
    const g = newGame(); rich(g, 0);
    const d = { type: 'design', name: 'Toro', base: 'armor', modules: ['armorPlates'] };
    expect(g.command(0, d)).toMatch(/investigar/);
    learn(g, 0, 'composite', 'guided'); ok(g, 0, d);
    expect(g.command(0, { ...d, modules: ['tanks'] })).toMatch(/incompatible/);
    const design = Object.keys(g.player(0).designs)[0]!;
    ok(g, 0, { type: 'build', country: 'ESP', what: 'unit', design }); hours(g, 8);
    const u = mine(g, 0, 'armor').find(x => x.design === design)!;
    expect(u.hp).toBeGreaterThan(g.stats({ owner: 0, kind: 'armor' }).hp * 1.3);
  });
});

describe('ejército (E1–E5)', () => {
  it('mueve por tierra, agrupa y divide', () => {
    const g = newGame(), [a, b] = mine(g, 0, 'infantry');
    ok(g, 0, { type: 'merge', units: [a!.id, b!.id] });
    expect(a!.size).toBe(2);
    ok(g, 0, { type: 'split', units: [a!.id] });
    expect(mine(g, 0, 'infantry').map(u => u.size)).toEqual([1, 1]);
    expect(mine(g, 0, 'infantry').reduce((t, u) => t + u.hp, 0)).toBeCloseTo(200);
    ok(g, 0, { type: 'move', units: [a!.id], lat: 48.85, lon: 2.35 }); hours(g, 28);
    expect(distanceKm(a!.pos, at('FRA').capital)).toBeLessThan(30);
    expect(g.command(0, { type: 'move', units: [a!.id], lat: 51.5, lon: -0.1 })).toMatch(/transporte/);
    expect(g.command(1, { type: 'move', units: [a!.id], lat: 0, lon: 0 })).toMatch(/Selecciona/);
  });
  it('transporta tropas por mar: embarcar en la costa, navegar y desembarcar', () => {
    const g = newGame(), ship = mine(g, 0, 'sealift')[0]!, inf = mine(g, 0, 'infantry');
    ok(g, 0, { type: 'board', units: inf.map(u => u.id), transport: ship.id }); hours(g, 8);
    expect(g.cargo(ship.id)).toHaveLength(2);
    ok(g, 0, { type: 'move', units: [ship.id], ...at('DZA').port! }); hours(g, 20);
    ok(g, 0, { type: 'unload', units: [ship.id] });
    expect(nations[grid.countryIndexAt(inf[0]!.pos)]!.id).toBe('DZA');
  });
  it('hundir el transporte hunde la carga', () => {
    const g = newGame(), ship = mine(g, 0, 'sealift')[0]!, inf = mine(g, 0, 'infantry')[0]!;
    inf.carrier = ship.id; ship.pos = { lat: 30, lon: -40 }; ship.hp = 5;
    const sub = g.spawn(1, 'submarine', 'JPN'); sub.pos = { lat: 30.2, lon: -40 };
    hours(g, 1);
    expect(g.state.units[ship.id]).toBeUndefined(); expect(g.state.units[inf.id]).toBeUndefined();
  });
  it('un avión no puede ir más allá de su regreso, salvo con un portaaviones', () => {
    const g = newGame(), f = mine(g, 0, 'fighter')[0]!, mid = { lat: 38, lon: -35 };
    expect(g.command(0, { type: 'move', units: [f.id], ...mid })).toMatch(/alcance/);
    g.spawn(0, 'carrier', 'ESP').pos = mid;
    ok(g, 0, { type: 'move', units: [f.id], ...mid }); hours(g, 6);
    expect(distanceKm(f.pos, mid)).toBeLessThan(60);
    expect(f.fuel).toBeGreaterThan(3000);
  });
  it('un avión en espera lejos de casa regresa antes de quedarse seco', () => {
    const g = newGame(), f = mine(g, 0, 'fighter')[0]!;
    ok(g, 0, { type: 'move', units: [f.id], lat: 36, lon: -16 }); hours(g, 24);
    expect(g.state.units[f.id]).toBeDefined(); expect(f.fuel).toBeGreaterThan(3000);
  });
});

describe('combate y conquista (C1–C7, P4)', () => {
  it('las unidades enemigas en alcance combaten y retirarse reduce el daño', () => {
    const run = (retreat: boolean) => {
      const g = newGame(), t = g.spawn(0, 'armor', 'ESP'), foe = g.spawn(1, 'armor', 'JPN');
      t.pos = { lat: 48, lon: 12 }; foe.pos = { lat: 48.2, lon: 12 };
      if (retreat) ok(g, 0, { type: 'retreat', units: [t.id] });
      hours(g, 2); return { t, foe };
    };
    const fight = run(false), flee = run(true);
    expect(fight.foe.hp).toBeLessThan(190); expect(fight.t.hp).toBeLessThan(flee.t.hp); expect(flee.foe.hp).toBe(190);
  });
  it('perseguir un objetivo móvil', () => {
    const g = newGame(), f = mine(g, 0, 'fighter')[0]!, foe = g.spawn(1, 'airlift', 'JPN');
    foe.pos = { lat: 43, lon: -3 }; foe.fuel = 1e5;
    ok(g, 0, { type: 'attack', units: [f.id], unit: foe.id }); hours(g, 5);
    expect(g.state.units[foe.id]).toBeUndefined(); expect(g.player(0).stats.killed).toBe(1);
  });
  it('invadir Portugal: combate, ocupación y producción; si te vas, se detiene', () => {
    const g = newGame(); for (let i = 0; i < 5; i++) g.spawn(0, 'armor', 'ESP');
    const ids = mine(g, 0).filter(u => unitType(u.kind).domain === 'land').map(u => u.id), c = g.state.countries.PRT!;
    ok(g, 0, { type: 'invade', units: ids, country: 'PRT' });
    for (let i = 0; i < 60 && !(c.occupation && c.occupation.progress > 0.3); i++) hours(g, 0.25);
    expect(c.occupation!.by).toBe(0);
    const p = c.occupation!.progress;
    for (const id of ids) if (g.state.units[id]) Object.assign(g.state.units[id]!, { pos: at('ESP').capital, route: null, order: null });
    hours(g, 0.5); expect(c.occupation!.progress).toBeLessThan(p);
    ok(g, 0, { type: 'invade', units: ids.filter(i => g.state.units[i]), country: 'PRT' }); hours(g, 24);
    expect(c.owner).toBe(0); expect(g.player(0).stats.conquered).toBe(1);
  });
  it('un misil golpea y las defensas interceptan parte', () => {
    const hits = (defense: number) => { let n = 0; for (let i = 0; i < 30; i++) {
      const g = newGame('ESP', 'FRA'); g.state.random = i * 7919; learn(g, 0, 'rocketry'); g.state.countries.FRA!.buildings.airDefense = defense;
      const m = g.spawn(0, 'ballistic', 'ESP'), before = g.state.countries.FRA!.garrison;
      ok(g, 0, { type: 'launchMissile', unit: m.id, ...at('FRA').capital }); hours(g, 1);
      if (g.state.countries.FRA!.garrison < before - 50) n++;
    } return n; };
    expect(hits(0)).toBe(30); const d = hits(2); expect(d).toBeGreaterThan(5); expect(d).toBeLessThan(25);
  });
  it('un bloqueo naval cierra Gibraltar al rival y daña su comercio', () => {
    const g = newGame('ESP', 'ITA'), d = g.spawn(0, 'destroyer', 'ESP'), money = g.player(1).income.money;
    ok(g, 0, { type: 'blockade', units: [d.id], strait: 'gibraltar' }); hours(g, 30);
    expect(g.blockades(0)).toEqual(['gibraltar']);
    expect(g.player(1).income.money).toBeLessThan(money);
    const ship = mine(g, 1, 'sealift')[0]!; ok(g, 1, { type: 'move', units: [ship.id], lat: 40, lon: -30 });
    expect(Math.min(...ship.route!.points.map(p => p.lat))).toBeLessThan(-30); // solo le queda Suez y rodear África
  });
  it('tomar la capital: asalto en tierra, 24 h de control y victoria', () => {
    const g = newGame('ESP', 'FRA'); for (let i = 0; i < 14; i++) g.spawn(0, 'armor', 'ESP');
    const ids = mine(g, 0).filter(u => unitType(u.kind).domain === 'land').map(u => u.id);
    ok(g, 0, { type: 'invade', units: ids, country: 'FRA' });
    for (let i = 0; i < 200 && !g.state.tactical; i++) hours(g, 0.25);
    const t = g.state.tactical!; expect(t).not.toBeNull();
    const frozen = g.state.now;
    ok(g, 0, { type: 'squads', ids: t.squads.filter(s => s.side === 0).map(s => s.id), x: 12, y: 5 });
    for (let i = 0; i < 300 && g.state.tactical; i++) g.tick(1);
    expect(g.state.now - frozen).toBeLessThan(3_600_000 * 2);
    expect(g.state.countries.FRA!.owner).toBe(0);
    hours(g, 23); expect(g.state.phase).toBe('playing');
    hours(g, 2); expect(g.state.result).toMatchObject({ winner: 0, reason: 'capital' });
  });
  it('rendirse da la victoria al rival', () => {
    const g = newGame(); ok(g, 0, { type: 'surrender' });
    expect(g.state.result).toMatchObject({ winner: 1, reason: 'surrender' });
    expect(g.command(0, { type: 'move', units: [], lat: 0, lon: 0 })).toMatch(/curso/);
  });
});

describe('información (I1–I3)', () => {
  it('no filtra unidades ocultas, órdenes, destino ni recursos del rival', () => {
    const g = newGame(), foe = mine(g, 1, 'infantry')[0]!;
    expect(viewFor(g, 0).units[foe.id]).toBeUndefined();
    expect(JSON.stringify(viewFor(g, 0).rival)).not.toMatch(/stock|techs|designs/);
    expect(viewFor(g, 0).countries.JPN!.garrison).toBeUndefined();
    foe.pos = { lat: 41, lon: -3 }; ok(g, 1, { type: 'move', units: [foe.id], lat: 52, lon: 13 }); hours(g, 0.1);
    const seen = viewFor(g, 0).units[foe.id]!;
    expect(seen.order).toBeNull(); expect(distanceKm(seen.route!.points.at(-1)!, foe.pos)).toBeLessThan(30);
  });
  it('un submarino solo se detecta de cerca', () => {
    const g = newGame(), s = g.spawn(1, 'submarine', 'JPN'), d = g.spawn(0, 'destroyer', 'ESP');
    d.pos = { lat: 30, lon: -40 }; s.pos = { lat: 32.7, lon: -40 }; g.state.now++; expect(g.sees(0, s)).toBe(false);
    s.pos = { lat: 31, lon: -40 }; g.state.now++; expect(g.sees(0, s)).toBe(true);
  });
  it('un satélite vigila bajo su órbita y puede escanear', () => {
    const g = newGame(), u = g.spawn(0, 'satellite', 'ESP');
    expect(g.command(0, { type: 'scan', ...at('JPN').capital })).toMatch(/satélite/);
    ok(g, 0, { type: 'launchSatellite', unit: u.id, inclination: 60 });
    const sat = Object.values(g.state.satellites)[0]!;
    expect(satelliteGroundPoint(sat, sat.launchedAt)).toMatchObject({ lat: expect.closeTo(0, 5) });
    expect(viewFor(g, 0).units[mine(g, 1)[0]!.id]).toBeUndefined();
    ok(g, 0, { type: 'scan', ...at('JPN').capital }); hours(g, 0.1);
    expect(viewFor(g, 0).units[mine(g, 1)[0]!.id]).toBeDefined();
    expect(g.command(0, { type: 'scan', ...at('JPN').capital })).toMatch(/listos/);
  });
  it('los deltas reconstruyen exactamente la vista', () => {
    const g = newGame(), enc = new DeltaEncoder(); let v: View | null = null;
    ok(g, 0, { type: 'move', units: [mine(g, 0, 'infantry')[0]!.id], lat: 43, lon: 1 });
    for (let i = 0; i < 12; i++) { hours(g, 1); v = applyDelta(v, JSON.parse(JSON.stringify(enc.encode(viewFor(g, 0))))); }
    expect(v).toEqual(JSON.parse(JSON.stringify(viewFor(g, 0))));
  });
});

describe('diplomacia (D1)', () => {
  it('la ayuda sube la actitud hasta la alianza; el aliado aporta y repostea', () => {
    const g = newGame(); rich(g, 0);
    expect(g.command(0, { type: 'ally', country: 'MAR' })).toMatch(/actitud/);
    for (let i = 0; i < 8 && g.state.countries.MAR!.attitude[0] < 60; i++) { ok(g, 0, { type: 'aid', country: 'MAR' }); expect(g.command(0, { type: 'aid', country: 'MAR' })).toMatch(/esperar/); hours(g, 4.1); }
    const food = g.player(0).income.food; ok(g, 0, { type: 'ally', country: 'MAR' }); hours(g, 0.5);
    expect(g.player(0).income.food).toBeGreaterThan(food); expect(g.friendly(0, 'MAR')).toBe(true);
    expect(g.command(1, { type: 'ally', country: 'MAR' })).toMatch(/rival/);
  });
  it('presionar exige fuerza cerca', () => {
    const g = newGame(); expect(g.command(1, { type: 'pressure', country: 'PRT' })).toMatch(/2 unidades/);
    ok(g, 0, { type: 'pressure', country: 'PRT' });
  });
});

describe('espacio (S1–S4, X1)', () => {
  it('funda una base lunar a los 3 días, la amplía y produce helio-3', () => {
    const g = newGame(); rich(g, 0); const u = g.spawn(0, 'lander', 'ESP'), m = { type: 'mission', unit: u.id, body: 'moon', lat: 0.7, lon: 23.4 };
    expect(g.command(0, m)).toMatch(/investigar/); learn(g, 0, 'lunarBase'); ok(g, 0, m);
    hours(g, 71); expect(Object.values(g.state.sites)).toHaveLength(0); hours(g, 2);
    const base = Object.values(g.state.sites)[0]!; expect(g.player(0).income.helium3).toBeGreaterThan(3);
    expect(g.command(0, { type: 'siteBuild', site: base.id, module: 'mine' })).toMatch(/hábitat/);
    ok(g, 0, { type: 'siteBuild', site: base.id, module: 'habitat' }); ok(g, 0, { type: 'siteBuild', site: base.id, module: 'defense' }); hours(g, 20);
    expect(base.modules).toMatchObject({ habitat: 2, defense: 1 });
    // El rival asalta dos veces: la primera cae ante los defensores, la segunda los vence
    const settle = (winner: 0 | 1) => { for (const s of g.state.tactical!.squads) if (s.side !== winner) s.hp = 0; g.tick(6); };
    learn(g, 1, 'marines', 'lunarBase');
    ok(g, 1, { type: 'mission', unit: g.spawn(1, 'spaceMarines', 'JPN').id, body: 'moon', site: base.id }); hours(g, 73);
    settle(0); expect(base.owner).toBe(0); expect(base.hp).toBeLessThan(100);
    ok(g, 1, { type: 'mission', unit: g.spawn(1, 'spaceMarines', 'JPN').id, body: 'moon', site: base.id }); hours(g, 73);
    settle(1); expect(base.owner).toBe(1);
  });
  it('viaja a los planetas según su distancia real y a las estrellas con curvatura', () => {
    expect(travelHours('mars', START, 0)).toBeGreaterThan(17); expect(travelHours('mars', START, 0)).toBeLessThan(55);
    expect(travelHours('neptune', START, 0)).toBeGreaterThan(165);
    expect(travelHours('proxima', START, 0)).toBeCloseTo(37.2, 0);
    const g = newGame(); learn(g, 0, 'terraforming'); const u = g.spawn(0, 'colonyShip', 'ESP');
    expect(g.command(0, { type: 'mission', unit: u.id, body: 'proxima', lat: 0, lon: 0 })).toMatch(/curvatura/);
    ok(g, 0, { type: 'mission', unit: u.id, body: 'mars', lat: 0, lon: 0 }); hours(g, 110);
    expect(Object.values(g.state.sites)[0]!.body).toBe('mars');
  });
});

describe('partida guardada (P5)', () => {
  it('continúa idéntica tras serializarse', () => {
    const g = newGame('ESP', 'FRA'); g.spawn(0, 'armor', 'ESP'); ok(g, 0, { type: 'invade', units: mine(g, 0, 'armor').map(u => u.id), country: 'FRA' }); hours(g, 5);
    const h = new Game({ nations, grid }, JSON.parse(JSON.stringify(g.state)));
    // La economía se recalcula cada cuarto de hora; se comparan entidades
    hours(g, 6); hours(h, 6);
    expect(h.state.countries.FRA!.garrison).toBeCloseTo(g.state.countries.FRA!.garrison, 3);
    expect(Object.keys(h.state.units)).toEqual(Object.keys(g.state.units));
  });
  it('soporta órdenes basura sin romperse', () => {
    const g = newGame(), junk = [undefined, null, '__proto__', 'constructor', NaN, -1, {}, [], ['__proto__'], 'ESP'];
    for (const type of ['move', 'attack', 'invade', 'blockade', 'retreat', 'stop', 'merge', 'split', 'board', 'unload', 'build', 'cancel', 'research', 'project', 'design', 'aid', 'ally', 'launchMissile', 'launchSatellite', 'scan', 'mission', 'siteBuild', 'squads', 'speed', 'profile', 'constructor'])
      for (const j of junk) for (const k of junk) g.command(0, { type, units: j, country: k, unit: j, item: k, what: j, design: k, tech: j, a: j, b: k, name: j, modules: k, base: j, site: j, body: k, lat: j, lon: k, transport: j, strait: k, job: j, target: k, speed: j, ids: j, x: k, y: j, module: k });
    hours(g, 1); expect(g.state.phase).toBe('playing');
  });
});
