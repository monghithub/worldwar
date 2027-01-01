import { describe, expect, it } from 'vitest';
import { bestGain, curveOf, fly, gradeOf, groundOf, HOUR, LANDING, LEFT, MAIN, heightAt, missionFlyby, missionGround, replay, RIGHT, ROVER_W, sling, terrainOf, viewFor, type Game, type Ground, type Mission } from '../src/index.ts';
import { hours, newGame, ok } from './helpers.ts';

/** Piloto sencillo: frena, se centra sobre la plataforma y baja despacio. Devuelve los mandos grabados. */
function autopilot(g: Ground, pad: [number, number]): [number, number][] {
  const c = { ...g.start }, tape: [number, number][] = [], x = (pad[0] + pad[1]) / 2, top = Math.max(...g.heights) + 12;
  for (let i = 0; i < 2400; i++) {
    const alt = c.y - 3 - heightAt(g, c.x), far = x - c.x, err = Math.max(-16, Math.min(16, far * 0.16)) - c.vx, want = alt < 14 && Math.abs(far) < 15 ? Math.max(-0.2, Math.min(0.2, -c.vx * 0.15)) : Math.max(-0.7, Math.min(0.7, err * 0.14));
    const sink = Math.abs(far) > (pad[1] - pad[0]) * 0.45 && c.y < top ? 1.5 : -Math.max(1.6, Math.min(14, Math.sqrt(Math.max(0, alt)) * 1.15));
    const m = (c.vy < sink || (Math.abs(err) > 3 && c.vy < 2) ? MAIN : 0) | (c.tilt < want - 0.05 ? RIGHT : c.tilt > want + 0.05 ? LEFT : 0), last = tape.at(-1);
    if (last?.[0] === m) last[1]++; else tape.push([m, 1]);
    if (fly(c, g, m)) break;
  }
  return tape;
}
const mission = (g: Game, body: string, kind: Mission['kind'] = 'found'): Mission => { const id = g.id('n'), m: Mission = { id, owner: 0, kind, body, lat: 0, lon: 0, strength: 50, from: { lat: 0, lon: 0 }, departAt: g.state.now, arriveAt: g.state.now + 10 * HOUR }; return (g.state.missions[id] = m); };
const base = (g: Game, body: string) => { const id = g.id('b'); g.state.sites[id] = { id, owner: 0, body, name: 'Base', lat: 0, lon: 0, hp: 100, modules: { habitat: 1, mine: 1, lab: 0, defense: 0, driver: 0 }, queue: [], foundedAt: g.state.now }; return id; };

describe('a los mandos', () => {
  it('se puede aterrizar en todos los mundos y la cinta da siempre la misma nota', () => {
    for (const body of ['moon', 'mars', 'enceladus', 'titan', 'jupiter', 'iapetus', 'ceres']) for (const seed of [11, 222, 3333]) { const g = groundOf(seed, body), tape = autopilot(g, g.narrow); expect(replay(g, tape).grade, `${body} ${seed}`).toBeGreaterThanOrEqual(2); expect(replay(g, tape)).toEqual(replay(g, tape)); }
    const g = groundOf(5, 'moon'); expect(replay(g, []).grade).toBe(0); expect(gradeOf({ ...g.start, x: g.wide[0] + 5 }, g)).toBe(0); // en el aire no hay nota
  });
  it('el servidor puntúa los mandos, una sola vez, y la base lo nota', () => {
    const g = newGame(), m = mission(g, 'mars'), tape = autopilot(missionGround(g.state, m), missionGround(g.state, m).narrow), sci = g.player(0).insight;
    expect(g.command(1, { type: 'land', mission: m.id, tape })).toMatch(/no válida/); for (const bad of [null, [[9, 1]], [[1, 0]], [[1, 1.5]], [[1]], Array(2000).fill([1, 1])]) expect(g.command(0, { type: 'land', mission: m.id, tape: bad })).toMatch(/Mandos/);
    ok(g, 0, { type: 'land', mission: m.id, tape }); expect(m.grade).toBe(3); expect(g.player(0).insight).toBe(sci + 60); expect(g.command(0, { type: 'land', mission: m.id, tape })).toMatch(/no se puede/);
    hours(g, 11); const s = Object.values(g.state.sites).find(x => x.body === 'mars')!; expect(s.hp).toBe(LANDING[3].hp); expect(s.modules.mine).toBe(2); expect(viewFor(g, 0).pilot.log.mars).toEqual({ land: 3 }); expect(viewFor(g, 1).pilot.log).toEqual({});
  });
  it('un buen sobrevuelo acorta el viaje y un choque lo alarga', () => {
    const g = newGame(), a = mission(g, 'titan'), f = missionFlyby(g.state, a), aims = Array.from({ length: 401 }, (_, i) => i / 200 - 1), best = aims.reduce((p, q) => (sling(f, q).gain > sling(f, p).gain ? q : p)), crash = aims.find(x => sling(f, x).crash)!;
    expect(bestGain(f)).toBeGreaterThan(0.1); ok(g, 0, { type: 'sling', mission: a.id, aim: best }); expect((a.arriveAt - g.state.now) / HOUR).toBeCloseTo(6, 0); expect(g.command(0, { type: 'sling', mission: a.id, aim: best })).toMatch(/no admite/);
    const b = mission(g, 'titan'), fb = missionFlyby(g.state, b), hit = aims.find(x => sling(fb, x).crash) ?? crash; ok(g, 0, { type: 'sling', mission: b.id, aim: hit }); expect((b.arriveAt - g.state.now) / HOUR).toBeCloseTo(11.5); expect(g.command(0, { type: 'sling', mission: mission(g, 'moon').id, aim: 0 })).toMatch(/no admite/);
  });
  it('el rover encuentra las tres muestras recargando por el camino, sin ver el mapa entero', () => {
    const g = newGame(), id = base(g, 'mars'); g.player(0).stock.money = 5000; ok(g, 0, { type: 'roverStart', site: id }); const t = terrainOf(g.state.pilot.rovers[id]!.seed); expect(JSON.stringify(viewFor(g, 0).pilot)).not.toContain('seed'); expect(Object.keys(viewFor(g, 0).pilot.rovers[id]!.cells)).toHaveLength(5); expect(viewFor(g, 1).pilot.rovers).toEqual({});
    const path = (from: number, to: number) => { const prev = new Map([[from, from]]), q = [from]; for (const i of q) for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) { const x = (i % ROVER_W) + dx, y = Math.floor(i / ROVER_W) + dy, j = y * ROVER_W + x; if (x < 0 || y < 0 || x >= ROVER_W || y > 6 || t.cells[j] === '#' || prev.has(j)) continue; prev.set(j, i); q.push(j); } const out = [to]; while (out[0] !== from) out.unshift(prev.get(out[0]!)!); return out; };
    let at = 3 * ROVER_W + 4, dry = 0; for (const s of t.samples) { if (!g.state.pilot.rovers[id]) break; for (const i of path(at, s).slice(1)) { const o = { type: 'roverMove', site: id, dx: (i % ROVER_W) - (at % ROVER_W), dy: Math.floor(i / ROVER_W) - Math.floor(at / ROVER_W) }; if (g.command(0, o)) { dry++; hours(g, 2); ok(g, 0, o); } at = i; } }
    expect(g.state.pilot.rovers[id]).toBeUndefined(); expect(viewFor(g, 0).pilot.log.mars).toEqual({ samples: 3 }); expect(dry).toBeLessThan(8); expect(g.command(0, { type: 'roverStart', site: id })).toMatch(/analizando/);
  });
  it('plegar la curva revela el planeta, y el periodo no se filtra', () => {
    const g = newGame(); expect(g.command(0, { type: 'telescope' })).toMatch(/Hace falta/); g.player(0).techs.probes = true as never;
    for (let k = 0; k < 6; k++) {
      ok(g, 0, { type: 'telescope' }); const v = viewFor(g, 0).pilot; expect(Object.keys(v.star!).sort()).toEqual(['curve', 'lock']); expect(v.star!.curve).toEqual(curveOf(g.state.pilot.stars[0]!.seed));
      let best = 0, low = 0; for (let P = 20; P <= 70; P += 0.1) { const b = Array.from({ length: 20 }, () => [0, 0]); v.star!.curve.forEach((y, i) => { const c = b[Math.floor(((i / P) % 1) * 20)]!; c[0]! += y; c[1]!++; }); const m = Math.min(...b.map(c => (c[1]! > 2 ? c[0]! / Math.sqrt(c[1]!) : 0))); if (m < low) { low = m; best = P; } }
      const e = g.command(0, { type: 'transit', period: best }); expect(e).toBeNull(); hours(g, 11); if (g.state.pilot.stars[0]) g.state.pilot.stars[0] = null;
    }
    expect(g.state.pilot.planets[0].length).toBeGreaterThanOrEqual(4); // el método funciona aunque el ruido engañe alguna vez
  });
});
