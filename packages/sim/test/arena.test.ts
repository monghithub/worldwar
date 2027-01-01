import { describe, expect, it } from 'vitest';
import { CONTINENTS, EYE, eyeRadius, freshMind, HIDE_COOLDOWN_H, HOUR, LOOT, outcomeOf, suspects, think, TOUR_HOURS, viewFor, type Command, type Game, type ModeId, type Slot } from '../src/index.ts';
import { hours, lobby, nations, ok, rich } from './helpers.ts';

function start(mode: ModeId, rules: string[] = [], homes = ['ESP', 'JPN']): Game {
  const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto'); ok(g, 0, { type: 'mode', mode, rules });
  for (const k of [0, 1] as const) ok(g, k, { type: 'profile', home: homes[k], ready: true });
  g.state.nextThreat = 1e9; for (const k of [0, 1] as const) rich(g, k); return g;
}
const give = (g: Game, slot: Slot, ...ids: string[]) => { for (const id of ids) Object.assign(g.state.countries[id]!, { owner: slot, ally: -1, unrest: 0, since: g.state.now }); };
const take = (g: Game, by: Slot, id: string) => g.take(g.nation[id]!, g.state.countries[id]!, by);

describe('modos con reglas propias', () => {
  it('capital oculta: el escondite es secreto y mudarse borra las pistas', () => {
    const g = start('hidden'); give(g, 1, 'KOR', 'PHL'); expect(viewFor(g, 1).arena.hideout).toBe('JPN'); ok(g, 1, { type: 'hide', country: 'KOR' }); expect(JSON.stringify(viewFor(g, 0).arena)).not.toContain('KOR');
    expect(g.command(1, { type: 'hide', country: 'PHL' })).toMatch(/mudarse/); expect(g.command(0, { type: 'hide', country: 'FRA' })).toMatch(/no es tuyo/);
    take(g, 0, 'JPN'); expect(g.state.phase).toBe('playing'); const d = viewFor(g, 0).arena.file; expect(d.clues.length).toBe(1); expect(d.no).toContain('JPN'); expect(suspects(nations, g.state.countries, 1, d).map(n => n.id)).toContain('KOR');
    g.state.now += HIDE_COOLDOWN_H * HOUR; ok(g, 1, { type: 'hide', country: 'PHL' }); expect(viewFor(g, 0).arena.file.clues).toEqual([]);
    take(g, 0, 'PHL'); expect(g.state.result).toMatchObject({ winner: 0, reason: 'government' });
  });
  it('capital oculta: una revuelta obliga a huir y las filtraciones llegan a los dos', () => {
    const g = start('hidden'); give(g, 1, 'KOR'); ok(g, 1, { type: 'hide', country: 'KOR' }); g.state.countries.KOR!.owner = -1; hours(g, 0.1); expect(viewFor(g, 1).arena.hideout).toBe('JPN'); hours(g, 21); for (const k of [0, 1] as const) expect(viewFor(g, k).arena.file.clues.length).toBe(1);
  });
  it('cerco: se cierra, arruina lo de fuera y gana quien domina dentro', () => {
    const g = start('siege'), e = g.state.arena.eye!; expect([eyeRadius(0), eyeRadius(EYE.calm), eyeRadius(EYE.hours)]).toEqual([EYE.start, EYE.start, EYE.end]);
    const centre = nations.find(n => n.capital.lat === e.lat && n.capital.lon === e.lon)!; give(g, 1, centre.id); g.state.startedAt -= (EYE.hours - 2) * HOUR; hours(g, 1); const far = nations.find(n => n.id === 'NZL')!; expect(g.state.countries[far.id]!.ruin).toBeGreaterThan(0); expect(g.player(1).score).toBeGreaterThan(g.player(0).score); hours(g, 1.5); expect(g.state.result).toMatchObject({ winner: 1, reason: 'eye' });
  });
  it('vuelta al mundo: seis continentes durante doce horas seguidas', () => {
    const g = start('tour'); give(g, 0, 'DZA', 'IND', 'CAN', 'BRA'); hours(g, 2); expect(g.player(0).score).toBe(5); give(g, 0, 'NZL'); hours(g, 6); expect(g.state.arena.tour[0]).toBeGreaterThan(5); g.state.countries.NZL!.owner = -1; hours(g, 0.5); expect(g.state.arena.tour[0]).toBe(0);
    give(g, 0, 'NZL'); for (let i = 0; i < TOUR_HOURS + 1 && g.state.phase === 'playing'; i++) { for (const id of ['DZA', 'IND', 'CAN', 'BRA', 'NZL']) g.state.countries[id]!.unrest = 0; hours(g, 1); } expect(g.state.result).toMatchObject({ winner: 0, reason: 'tour' }); expect(Object.keys(CONTINENTS)).toHaveLength(6);
  });
  it.each([['share', 'share', 'shared', 0], ['take', 'share', 'robbed', 0], ['share', 'take', 'robbed', 1], ['take', 'take', 'greed', 0], ['take', null, 'robbed', 0]] as const)('botín: %s y %s acaba en %s', (x, y, reason, winner) => {
    const g = start('loot'); expect(g.command(0, { type: 'vault', deal: x })).toMatch(/cerrada/); g.state.wave = LOOT.waves; hours(g, 0.3); expect(g.state.arena.pot).toBe(LOOT.waves * LOOT.perWave);
    ok(g, 0, { type: 'vault', deal: x } as Command); expect(viewFor(g, 1).arena).toMatchObject({ rivalDecided: true, rivalDeal: null }); expect(JSON.stringify(viewFor(g, 1).arena)).not.toContain(`"${x}"`); if (y) ok(g, 1, { type: 'vault', deal: y } as Command); hours(g, y ? 0.1 : 13);
    expect(g.state.result).toMatchObject({ reason, winner }); expect(outcomeOf(reason)).toBe(reason === 'shared' ? 'both' : reason === 'greed' ? 'none' : 'win');
  });
  it('guerra continental: lo de fuera no se toca', () => {
    const g = start('conquest', ['continent'], ['ESP', 'DEU']), us = Object.values(g.state.units).filter(u => u.owner === 0 && u.kind === 'infantry').map(u => u.id); expect(g.command(0, { type: 'invade', units: us, country: 'MAR' })).toMatch(/fuera de la guerra/); ok(g, 0, { type: 'invade', units: us, country: 'FRA' });
  });
  it.each(['hidden', 'siege', 'tour', 'loot'] as ModeId[])('las inteligencias saben jugar a %s hasta el final', mode => {
    const g = start(mode, [], ['DEU', 'TUR']); g.state.nextThreat = 16; g.state.minds = [freshMind('conquistadora'), freshMind('diplomatica')]; let bad = 0, n = 0;
    for (let i = 0; g.state.phase === 'playing' && i < 9000; i++) { for (const k of [0, 1] as const) for (const d of think(g, k).decisions) { n++; if (d.error) bad++; } g.tick(g.state.tactical ? 5 : 20, 1); if (g.state.now - g.state.startedAt > (mode === 'tour' ? 110 : 200) * HOUR) break; }
    expect(n).toBeGreaterThan(50); expect(bad / n).toBeLessThan(0.12); if (mode !== 'tour') expect(g.state.phase).toBe('ended');
  }, 40_000);
});
