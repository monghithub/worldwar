import { describe, expect, it } from 'vitest';
import { DEFENDERS, detected, distanceKm, hoursLeft, SENTINEL_STEPS, spawnThreat, TECHS, viewFor, WAVES, type Game, type Slot, type UnitKind } from '../src/index.ts';
import { hours, learn, lobby, mine, newGame, ok, rich } from './helpers.ts';

const coop = () => { const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'mode', mode: 'defense' }); ok(g, 0, { type: 'profile', home: 'ESP', ready: true }); ok(g, 1, { type: 'profile', home: 'JPN', ready: true }); return g; };
const calm = () => { const g = newGame(); g.state.nextThreat = 1e6; return g; };
const rock = (g: Game, size: number, at: { lat: number; lon: number }, lead = 20) => Object.assign(spawnThreat(g, 'asteroid', size, lead), at);

/** Aliado sensato: gasta en impactadores, cazas y Centinela y dispara a lo más urgente. */
function defender(g: Game, slot: Slot): void {
  const p = g.player(slot), c = g.state.countries[p.home]!, has = (k: UnitKind) => mine(g, slot, k).length + c.queue.filter(j => j.item === k).length;
  const order = (what: string, item: string) => g.command(slot, { type: 'build', country: p.home, what, item });
  if (!c.buildings.spaceport && !c.queue.some(j => j.item === 'spaceport')) order('building', 'spaceport');
  else if (!c.buildings.factory && c.queue.length < 2) order('building', 'factory');
  else if (has('impactor') < 4) order('unit', 'impactor');
  else if (has('fighter') < 6) order('unit', 'fighter');
  else if (c.queue.length < 2) { if ((c.buildings.airDefense ?? 0) < 3) order('building', 'airDefense'); g.command(slot, { type: 'contribute' }); }
  if (!p.research) for (const t of ['automation', 'microchips', 'jets', 'guided', 'nuclear', 'superconductors', 'ai', 'stealth', 'sixthGen']) if (!p.techs[t]) { g.command(slot, { type: 'study', tech: t }); break; }
  if (g.state.storm && !p.shelter) g.command(slot, { type: 'shelter', on: true });
  const rocks = g.state.threats.filter(t => t.kind === 'asteroid' && t.hp > t.incoming.reduce((a, x) => a + x.damage, 0)).sort((a, b) => a.at - b.at);
  for (const u of mine(g, slot, 'impactor')) if (rocks[0]) g.command(slot, { type: 'deflect', unit: u.id, threat: rocks[0].id });
  const alien = g.state.threats.find(t => t.kind !== 'asteroid');
  if (alien) { const f = mine(g, slot, 'fighter').filter(u => !u.route && distanceKm(u.pos, alien) > 250); if (f.length) g.command(slot, { type: 'move', units: f.map(u => u.id), lat: alien.target.lat, lon: alien.target.lon }); }
}

describe('defensa planetaria', () => {
  it('quien tiene ojos en el espacio lo sabe antes', () => {
    const g = calm(), t = rock(g, 2, { lat: 0, lon: 0 }, 48);
    expect(detected(g, 0, t)).toBe(false); expect(viewFor(g, 0).threats).toHaveLength(0);
    learn(g, 0, 'orbital'); ok(g, 0, { type: 'launchSatellite', unit: g.spawn(0, 'satellite', 'ESP').id, inclination: 50 });
    expect(viewFor(g, 0).threats).toHaveLength(1); expect(detected(g, 1, t)).toBe(false); hours(g, 36); expect(detected(g, 1, t)).toBe(true);
  });
  it('un impacto arruina el país, baja su producción y se recupera con el tiempo', () => {
    const g = calm(), cap = g.nation.JPN!.capital, before = g.player(1).income.money; rock(g, 3, cap, 2); hours(g, 3);
    const c = g.state.countries.JPN!; expect(c.ruin).toBeGreaterThan(0.5); expect(g.player(1).income.money).toBeLessThan(before * 0.6); expect(g.state.craters).toHaveLength(1);
    const was = c.ruin!; hours(g, 20); expect(c.ruin).toBeLessThan(was);
  });
  it('los impactadores lo destruyen y se reparten los restos', () => {
    const g = calm(), t = rock(g, 2, { lat: 0, lon: 0 }, 13); rich(g, 0);
    const rare = g.player(0).stock.rare; for (let i = 0; i < 2; i++) ok(g, 0, { type: 'deflect', unit: g.spawn(0, 'impactor', 'ESP').id, threat: t.id });
    hours(g, 5); expect(g.state.threats).toHaveLength(0); expect(g.player(0).stock.rare).toBeGreaterThan(rare + 70); expect(g.state.craters).toHaveLength(0);
  });
  it('se puede desviar el impacto hacia el rival', () => {
    const g = calm(), t = rock(g, 1, g.nation.ESP!.capital, 13), to = g.nation.JPN!.capital, d = distanceKm(t, to);
    for (let i = 0; i < 3; i++) ok(g, 0, { type: 'deflect', unit: g.spawn(0, 'impactor', 'ESP').id, threat: t.id, push: true, lat: to.lat, lon: to.lon });
    hours(g, 5); expect(distanceKm(t, to)).toBeLessThan(d); expect(distanceKm(t, to)).toBeLessThan(50); hours(g, 20); expect(g.state.countries.JPN!.ruin).toBeGreaterThan(0.2);
  });
  it('los misiles solo llegan al final y los impactadores a tiempo', () => {
    const g = calm(), t = rock(g, 1, { lat: 0, lon: 0 }, 13); const m = g.spawn(0, 'ballistic', 'ESP');
    expect(g.command(0, { type: 'deflect', unit: m.id, threat: t.id })).toMatch(/últimas/); hours(g, 10); ok(g, 0, { type: 'deflect', unit: m.id, threat: t.id });
    expect(hoursLeft(t, g.state.now)).toBeLessThan(DEFENDERS.impactor!.hours); expect(g.command(0, { type: 'deflect', unit: g.spawn(0, 'impactor', 'ESP').id, threat: t.id })).toMatch(/tiempo/);
  });
  it('tormenta solar: protegerse cuesta producción, arriesgarse cuesta energía', () => {
    const g = calm(); g.state.storm = { from: g.state.now + 3_600_000, until: g.state.now + 2 * 3_600_000, hit: false };
    const m = g.player(0).income.money; ok(g, 0, { type: 'shelter', on: true }); expect(g.player(0).income.money).toBeLessThan(m);
    const e = [g.player(0).stock.energy, g.player(1).stock.energy]; hours(g, 3); expect(g.player(0).stock.energy).toBeGreaterThan(e[0]! * 0.9); expect(g.player(1).stock.energy).toBeLessThan(e[1]! * 0.9); expect(g.player(0).shelter).toBe(false);
  });
  it('Centinela se paga entre los dos y protege a ambos', () => {
    const g = calm(); rich(g, 0); rich(g, 1); for (let i = 0; i < SENTINEL_STEPS; i++) ok(g, i % 3 ? 0 : 1, { type: 'contribute' });
    expect(g.command(0, { type: 'contribute' })).toMatch(/funciona/); expect(g.state.countries.FRA!.attitude[0]).toBeGreaterThan(g.state.countries.FRA!.attitude[1]);
    rock(g, 1, { lat: 0, lon: 0 }); hours(g, 14); expect(g.state.threats).toHaveLength(0);
  });
  it('los envíos de recursos no crean ni destruyen nada', () => {
    const g = calm(); ok(g, 0, { type: 'gift', resource: 'money', amount: 500 }); expect(g.player(1).stock.money - g.player(0).stock.money).toBeCloseTo(1000, 0);
    for (const amount of [-5, NaN, 1e9]) expect(g.command(0, { type: 'gift', resource: 'money', amount })).not.toBeNull(); expect(g.command(0, { type: 'gift', resource: 'constructor', amount: 1 })).toMatch(/Recurso/);
  });
  it('la tecnología necesaria existe', () => expect(TECHS.planetaryDefense).toBeDefined());
});
