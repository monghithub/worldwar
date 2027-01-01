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

describe('defensa cooperativa', () => {
  it('cooperativo: comparten visión y no se atacan; sin defenderse pierden los dos', () => {
    const g = coop(); expect(viewFor(g, 0).units[mine(g, 1)[0]!.id]).toBeDefined(); expect(g.command(0, { type: 'invade', units: [mine(g, 0, 'armor')[0]!.id], country: 'JPN' })).toMatch(/guerra/);
    for (let i = 0; i < 60 && g.state.phase === 'playing'; i++) hours(g, 10); expect(g.state.result?.reason).toBe('fallen');
  });
  it('cooperativo: dos aliados que se defienden con sensatez aguantan las diez oleadas', () => {
    const g = coop(); for (let i = 0; i < 900 && g.state.phase === 'playing'; i++) { defender(g, 0); defender(g, 1); hours(g, 0.5); }
    if (process.env.VERBOSE) process.stderr.write(JSON.stringify([g.state.result, 'integridad', g.state.integrity, 'oleada', g.state.wave, g.state.defended, 'horas', (g.state.now - g.state.startedAt) / 3.6e6]) + "\n");
    expect(g.state.result?.reason).toBe('defended'); expect(g.state.wave).toBe(WAVES);
  });
});
