import { describe, expect, it } from 'vitest';
import { CYBER_COOLDOWN_H, fits, HOUR, leaveClue, SLEEP_HOURS, viewFor, type Agent, type Game, type Slot } from '../src/index.ts';
import { hours, newGame, ok, rich } from './helpers.ts';

const plant = (g: Game, slot: Slot, country: string): Agent => { rich(g, slot); ok(g, slot, { type: 'recruit' }); const a = g.player(slot).network.agents.at(-1)!; a.country = country; return a; };
describe('espionaje, segunda ronda', () => {
  it('caza del agente: las pistas acotan el escondite y el registro lo captura', () => {
    const g = newGame(); rich(g, 1); const a = plant(g, 0, 'JPN'); expect(g.command(1, { type: 'raid', agent: a.id, country: 'FRA' })).toMatch(/pistas/);
    const left: number[] = []; for (let i = 0; i < 7; i++) { leaveClue(g, g.player(0), a); left.push(g.nations.filter(n => n.playable && fits(n, g.player(1).network.files[0]!)).length); }
    expect(left.at(-1)).toBeLessThan(left[0]!); expect(left.at(-1)).toBeLessThan(12); expect(fits(g.nation[a.lair!]!, g.player(1).network.files[0]!)).toBe(true);
    expect(JSON.stringify(viewFor(g, 1))).not.toContain('"lair"'); const wrong = g.nations.find(n => n.playable && n.id !== a.lair)!; ok(g, 1, { type: 'raid', agent: a.id, country: wrong.id }); expect(g.player(0).network.agents).toHaveLength(1); expect(g.command(1, { type: 'raid', agent: a.id, country: wrong.id })).toMatch(/no válido/);
    ok(g, 1, { type: 'raid', agent: a.id, country: a.lair }); expect(g.player(0).network.agents).toHaveLength(0); expect(g.player(1).network.prisoners).toHaveLength(1);
  });
  it('mudar el escondite borra las pistas', () => {
    const g = newGame(), a = plant(g, 0, 'JPN'); leaveClue(g, g.player(0), a); const old = a.lair; ok(g, 0, { type: 'moveLair', agent: a.id }); expect(a.lair).not.toBe(old); expect(g.player(1).network.files).toHaveLength(0);
  });
  it('desertor: se lo queda quien termina antes', () => {
    const g = newGame(), a = plant(g, 0, 'CHE'), b = plant(g, 1, 'CHE'); expect(g.command(0, { type: 'operate', agent: a.id, op: 'extract' })).not.toBeNull();
    g.state.defector = { name: 'X', country: 'CHE', until: g.state.now + 20 * HOUR }; const known = Object.keys(g.player(0).techs).length; ok(g, 0, { type: 'operate', agent: a.id, op: 'extract' }); hours(g, 1); ok(g, 1, { type: 'operate', agent: b.id, op: 'extract' }); hours(g, 5);
    expect(g.state.defector).toBeNull(); expect(Object.keys(g.player(0).techs)).toHaveLength(known + 1); expect(g.player(1).network.agents[0]!.op).toBeNull();
  });
  it('ciberataque: para la industria un rato y el cortafuegos aprende', () => {
    const g = newGame(); rich(g, 0); g.economy(); const before = g.player(1).income.money; let won = false;
    for (let seed = 1; !won && seed < 40; seed++) { g.state.random = seed * 7919; g.player(0).network.cyberAt = 0; g.player(1).network.firewall.industry = 0; ok(g, 0, { type: 'cyber', kind: 'industry', country: 'JPN' }); won = g.player(1).network.outages.length > 0; }
    expect(g.player(1).income.money).toBeLessThan(before); expect(g.player(1).network.firewall.industry).toBe(1); expect(g.command(0, { type: 'cyber', kind: 'radar', country: 'JPN' })).toMatch(/rastro/); hours(g, CYBER_COOLDOWN_H + 3); expect(g.player(1).network.outages).toHaveLength(0);
    expect(JSON.stringify(viewFor(g, 0).rival)).not.toContain('firewall');
  });
  it('durmiente: necesita tiempo, no deja pistas y solo sirve una vez', () => {
    const g = newGame(), a = plant(g, 0, 'JPN'); ok(g, 0, { type: 'sleep', agent: a.id }); expect(g.command(0, { type: 'operate', agent: a.id, op: 'embezzle' })).toMatch(/infiltrando/); hours(g, SLEEP_HOURS + 0.1); ok(g, 0, { type: 'operate', agent: a.id, op: 'embezzle' }); hours(g, 4.1); expect(a.asleep).toBeUndefined(); expect(g.player(1).network.files).toHaveLength(0);
  });
  it('embajada: mejora la relación, informa y cierra si el país toma partido', () => {
    const g = newGame(); rich(g, 0); const c = g.state.countries.ITA!; c.attitude = [5, 33]; ok(g, 0, { type: 'embassy', country: 'ITA' }); hours(g, 5); expect(c.attitude[0]).toBeGreaterThan(9); expect(viewFor(g, 0).reports.ITA).toBe(33); c.ally = 1; hours(g, 0.2); expect(g.player(0).network.embassies).toHaveLength(0);
  });
});
