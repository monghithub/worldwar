import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BODIES, BUILDINGS, MODES, RESOURCES, RULE_CARDS, TECHS, UNITS, viewFor, type Command, type Slot } from '../src/index.ts';
import { lobby, nations, rich } from './helpers.ts';

/** Todas las órdenes que entiende el motor, leídas del código para que las nuevas entren solas. */
const src = new URL('../src/', import.meta.url);
const TYPES = [...new Set(readdirSync(src).filter(f => f.endsWith('.ts')).flatMap(f => [...readFileSync(new URL(f, src), 'utf8').matchAll(/case '(\w+)'/g)].map(m => m[1]!)))].filter(t => !['surrender', 'mode', 'daily'].includes(t));

/** Reparte los modos entre varios ficheros para que se ejecuten a la vez. */
export const fuzz = (part: number, parts: number) => describe('órdenes al azar', () => {
  for (const mode of Object.keys(MODES).filter((_, i) => i % parts === part)) it(`${mode}: ninguna orden ni ningún suceso tumba la partida`, () => {
    let seed = 7 + mode.length * 31 + mode.charCodeAt(1); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T,>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
    const g = lobby(); g.addPlayer('Ana'); g.addPlayer('Berto');
    g.command(0, { type: 'mode', mode, rules: [pick(Object.keys(RULE_CARDS))] }); for (const k of [0, 1] as const) g.command(k, { type: 'profile', home: k ? 'JPN' : 'ESP', ready: true });
    expect(g.state.phase).toBe('playing'); for (const k of [0, 1] as const) for (const t of Object.keys(TECHS)) if (rnd() < 0.8) g.player(k).techs[t] = true;
    const words = ['yes', 'no', 'keep', 'publish', 'answer', 'supply', 'land', '__proto__', 'constructor', ''], kinds = Object.keys(UNITS), playable = nations.filter(n => n.playable).map(n => n.id); let done = 0;
    for (let i = 0; i < 700 && g.state.phase === 'playing'; i++) {
      const slot = (rnd() < 0.5 ? 0 : 1) as Slot, s = g.state, mine = Object.values(s.units).filter(u => u.owner === slot), any = () => pick([pick(words), rnd() * 200 - 100, NaN, null, true, -1, pick(playable), pick(kinds)]);
      if (i % 25 === 0) { rich(g, 0); rich(g, 1); if (mine.length < 40) try { g.spawn(slot, pick(kinds) as never, g.player(slot).home); } catch { /* unidad que no cabe en ese país */ } }
      const country = rnd() < 0.4 ? g.player(slot).home : pick(playable), ids = mine.length ? [pick(mine).id, pick(mine).id] : [];
      const m: Command = { type: pick(TYPES), agent: pick([...g.player(slot).network.agents.map(a => a.id), ...g.player((1 - slot) as Slot).network.agents.map(a => a.id), 'x']), contract: pick([...s.bourse.contracts.map(c => c.id), 'x']), relic: pick(['keel', 'garden', 'nada']), op: pick(['extract', 'sabotage', 'steal', 'riot', 'embezzle', 'wiretap', 'nada']), unit: ids[0], units: ids, carrier: ids[1], country, id: any(), target: pick([pick(playable), any()]), home: country, lat: rnd() * 180 - 90, lon: rnd() * 360 - 180, body: pick(Object.keys(BODIES)), site: pick([...Object.keys(s.sites), 'x']), mission: pick([...Object.keys(s.missions), 'x']), tech: pick(Object.keys(TECHS)), item: pick([...kinds, ...Object.keys(BUILDINGS)]), what: pick(['unit', 'building']), threat: s.threats.length ? pick(s.threats).id : 'x', module: pick(['mine', 'lab', 'habitat', 'defense', 'driver']),
        resource: pick(Object.keys(RESOURCES)), amount: pick([100, 500, NaN, -5, 1e9]), choice: pick([0, 1, ...words]), kind: any(), yes: rnd() < 0.5, on: rnd() < 0.5, share: rnd() < 0.5, text: 'hola', name: 'nombre', speed: pick([0, 1, 3, 10, 30]), x: rnd() * 30, y: rnd() * 30, glyph: 'ship' };
      if (rnd() < 0.15) (m as Record<string, unknown>)[pick(Object.keys(m).filter(k => k !== 'type'))] = any();
      if (m.type === 'speed' || m.type === 'pact') continue;
      let e: string | null; try { e = g.command(slot, m); } catch (x) { throw new Error(`${JSON.stringify(m)}\n${(x as Error).stack}`); } if (e === null) done++;
      if (i % 5 === 0) { s.speed = 1; g.tick(s.tactical ? 20 : 20 + rnd() * 20, 1); }
      if (i % 50 === 0) { viewFor(g, 0); const copy = JSON.stringify(g.state); expect(copy).not.toMatch(/"(money|hp|food|unrest|garrison)":null/); }
    }
    for (const p of g.state.players) for (const [r, v] of Object.entries(p!.stock)) expect(Number.isFinite(v), r).toBe(true); expect(done).toBeGreaterThan(30);
  });
});
