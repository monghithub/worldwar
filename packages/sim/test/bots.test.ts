import { describe, expect, it } from 'vitest';
import { distanceKm, Game, garrisonMax, powerOf, TECHS, unitType, type Slot, type UnitKind } from '../src/index.ts';
import { hours, mine, nations, newGame } from './helpers.ts';

/** Jugador automático sencillo: produce, estudia, conquista vecinos débiles y acaba yendo a por la capital. */
function play(g: Game, slot: Slot): void {
  const s = g.state, p = g.player(slot), foe = g.player((1 - slot) as Slot), home = g.nation[p.home]!, c = s.countries[p.home]!;
  if (!p.research) for (const id of Object.keys(TECHS).sort((a, b) => TECHS[a]!.cost - TECHS[b]!.cost)) if (g.command(slot, { type: 'research', tech: id }) === null && p.research) break;
  if (c.owner === slot && c.queue.length < 3) {
    const want: UnitKind[] = p.stock.metals > 60 ? ['armor', 'infantry'] : ['infantry'];
    if ((c.buildings.factory ?? 0) < 3) g.command(slot, { type: 'build', country: home.id, what: 'building', item: 'factory' });
    if ((c.buildings.university ?? 0) < 3) g.command(slot, { type: 'build', country: home.id, what: 'building', item: 'university' });
    for (const k of want) g.command(slot, { type: 'build', country: home.id, what: 'unit', item: k });
  }
  const army = mine(g, slot).filter(u => unitType(u.kind).domain === 'land' && !u.carrier);
  const idle = army.filter(u => !u.route && !u.order && u.hp > g.stats(u).hp * u.size * 0.6);
  if (idle.length < 4) return;
  const force = idle.reduce((t, u) => t + g.stats(u).attack.land * u.size, 0), from = idle[0]!.pos;
  const target = nations.filter(n => s.countries[n.id]!.owner !== slot && s.countries[n.id]!.ally !== slot)
    .map(n => ({ n, km: distanceKm(from, n.capital), need: garrisonMax(n, s.countries[n.id]!, foe.home === n.id) / 5 }))
    .filter(x => x.km < 5000 && x.need < force).sort((a, b) => a.km / powerOf(a.n) ** 0.5 - b.km / powerOf(b.n) ** 0.5).slice(0, 8);
  for (const t of [...(s.now - s.startedAt > 60 * 3_600_000 ? [{ n: g.nation[foe.home]!, need: 0 }] : []), ...target]) if (t.need < force && g.command(slot, { type: 'invade', units: idle.map(u => u.id), country: t.n.id }) === null) return;
}

describe('partida completa entre bots', () => {
  for (const [a, b] of [['ESP', 'POL'], ['DEU', 'TUR']] as const) it(`${a} contra ${b} termina con un ganador en un tiempo razonable`, () => {
    const g = newGame(a, b); let h = 0, worst = 0;
    for (; h < 600 && g.state.phase === 'playing'; h++) {
      play(g, 0); play(g, 1);
      const t = performance.now(); if (g.state.tactical) g.tick(300); else hours(g, 1); worst = Math.max(worst, performance.now() - t);
    }
    const line = g.state.players.map(p => `${p!.home}: países ${Object.values(g.state.countries).filter(c => c.owner === p!.slot).length}, dinero/h ${Math.round(p!.income.money)}, estudios ${p!.stats.studied}, producción ${(p!.productionShare * 100).toFixed(1)} %, bajas ${p!.stats.lost}`).join(' | ');
    console.log(`${h} h de juego (${(h / 60).toFixed(1)} h reales a ×1) · ${g.state.result?.reason} · ${line} · peor hora simulada ${worst.toFixed(0)} ms`);
    expect(g.state.phase).toBe('ended');
    for (const p of g.state.players) for (const v of Object.values(p!.stock)) expect(Number.isFinite(v)).toBe(true);
  }, 40_000);
});
