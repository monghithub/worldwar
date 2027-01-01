import { describe, expect, it } from 'vitest';
import { callSupport, createTactical, FLEE_SECONDS, HOLD_SECONDS, MAX_MINES, orderSquads, setGoal, stepTactical, tacticalFor, type Squad, type Tactical } from '../src/index.ts';
const city = (moon = false): Tactical => createTactical({ random: 7 }, 'FRA', 0, { rifles: 4, tanks: 1 }, { rifles: 4, tanks: 0 }, moon);
const run = (t: Tactical, s: number) => { for (let i = 0; i < s * 10; i++) stepTactical(t, 0.1); };
const only = (t: Tactical, ...list: Partial<Squad>[]) => { const base = t.squads.find(s => s.kind === 'rifle')!; t.squads = list.map((s, id) => ({ ...base, id, path: [], ...s })); };

describe('combate urbano, segunda ronda', () => {
  it('helicóptero: dos viajes, en la calle, y nunca en la Luna', () => {
    const t = city(); only(t, { side: 0, x: 0, y: 9 }, { side: 1, x: 29, y: 9 }); expect(callSupport(t, 0, 'heli', 2, 9)).toMatch(/listo en/); run(t, 26); const block = t.heights.findIndex(h => h > 0); expect(callSupport(t, 0, 'heli', block % t.w, Math.floor(block / t.w))).toMatch(/calle/); expect(callSupport(t, 0, 'heli', 2, 9)).toBeNull(); run(t, 6); expect(t.squads.filter(s => s.side === 0)).toHaveLength(3); t.ready[0].heli = 0; expect(callSupport(t, 0, 'heli', 2, 5)).toBeNull(); t.ready[0].heli = 0; expect(callSupport(t, 0, 'heli', 2, 5)).toMatch(/quedan/);
    const m = city(true); m.elapsed = 99; expect(callSupport(m, 0, 'heli', 2, 9)).toMatch(/aire/);
  });
  it('minas: solo las ve quien las pone y estallan al pisarlas', () => {
    const t = city(); only(t, { side: 0, x: 0, y: 9 }, { side: 1, x: 29, y: 9 }); expect(callSupport(t, 1, 'mine', 2, 9)).toMatch(/cerca/); expect(callSupport(t, 1, 'mine', 7, 9)).toBeNull(); expect(tacticalFor(t, 0).mines).toHaveLength(0); expect(tacticalFor(t, 1).mines).toHaveLength(1); orderSquads(t, 0, [0], 7, 9); run(t, 12); expect(t.mines).toHaveLength(0); expect(t.squads[0]!.hp).toBeLessThan(60);
    t.mines = Array.from({ length: MAX_MINES }, () => ({ x: 20, y: 9, side: 1 as const })); t.elapsed += 30; expect(callSupport(t, 1, 'mine', 17, 9)).toMatch(/Como mucho/);
  });
  it('moral: el pelotón castigado huye, no obedece y después vuelve', () => {
    const t = city(); only(t, { side: 0, x: 7, y: 9, morale: 3 }, { side: 1, x: 10, y: 9 }, { side: 1, x: 29, y: 9 }); run(t, 1); const s = t.squads[0]!; expect(s.flee).toBeGreaterThan(t.elapsed); orderSquads(t, 0, [0], 12, 9); run(t, 3); expect(s.x).toBeLessThan(6); run(t, FLEE_SECONDS); orderSquads(t, 0, [0], 7, 9); expect(s.path.length).toBeGreaterThan(0);
  });
  it('lluvia: se ve a menos distancia', () => {
    const hurt = (rain: boolean) => { const t = city(); t.rain = rain; only(t, { side: 0, x: 2, y: 9 }, { side: 1, x: 6, y: 9 }); run(t, 1); return 100 - t.squads[1]!.hp; }; expect(hurt(false)).toBeGreaterThan(0); expect(hurt(true)).toBe(0);
  });
  it('objetivos: aguantar en el palacio o sacar a la persona retenida', () => {
    const p = city(), at = p.points[2]!; setGoal(p, 'palace'); only(p, { side: 0, x: at.x, y: at.y }, { side: 1, x: 2, y: 1 }); run(p, 13 + HOLD_SECONDS - 5); expect(p.winner).toBeNull(); run(p, 8); expect(p.winner).toBe(0);
    for (const dead of [false, true]) { const t = city(); only(t, { side: 0, x: 2, y: 9 }, { side: 1, x: 29, y: 1 }); setGoal(t, 'vip'); const v = t.squads.at(-1)!; orderSquads(t, 0, [v.id], 2, 9); expect(v.path).toHaveLength(0); run(t, 1); expect(v.held).toBe(true); Object.assign(t.squads[0]!, { x: v.x, y: v.y }); run(t, 1); expect(v.held).toBe(false); if (dead) v.hp = 0; else orderSquads(t, 0, [v.id], 0, 9); run(t, 35); expect(t.winner).toBe(dead ? 1 : 0); }
  });
});
