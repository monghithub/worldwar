import { describe, expect, it } from 'vitest';
import { BODIES, celestialAt, distanceTo, GROUPS, hasView, length, stationOf, sub, travelHours, TECHS, whyNot } from '../src/index.ts';
import { hours, learn, newGame, ok, rich, START } from './helpers.ts';

const DAY = 86_400_000, AU = 1.495978707e11;
const ready = () => { const g = newGame(); rich(g, 0); learn(g, 0, ...Object.keys(TECHS)); return g; };
const fly = (g: ReturnType<typeof ready>, kind: Parameters<typeof g.spawn>[1], body: string, extra = {}) => { ok(g, 0, { type: 'mission', unit: g.spawn(0, kind, 'ESP').id, body, ...extra }); hours(g, travelHours(body, g.state.now, 0) * 2 + 10); };

describe('sistema solar', () => {
  it('todos los mundos tienen grupo, tecnología y expedición con sentido', () => {
    for (const [id, b] of Object.entries(BODIES)) {
      expect(GROUPS[b.group as keyof typeof GROUPS], id).toBeDefined(); expect(TECHS[b.tech], id).toBeDefined();
      if (b.kind !== 'star' && b.kind !== 'orbit') expect(b.expedition, id).toBeDefined();
      if (b.noBase) expect('cargo' in b.expedition!.need, `${id} no admite bases`).toBe(true);
    }
  });
  it('las lunas orbitan a su distancia y miran siempre a su planeta', () => {
    for (const t of [START, START + 3 * DAY]) { const { bodies } = celestialAt(t);
      for (const [id, b] of Object.entries(BODIES)) if (b.parent) {
        const d = sub(bodies[b.parent]!.pos, bodies[id]!.pos), x = bodies[id]!.basis.x;
        expect(length(d) / 1000 / b.orbit![0], id).toBeCloseTo(1, 3);
        expect((d.x * x.x + d.y * x.y + d.z * x.z) / length(d), id).toBeGreaterThan(0.99);
      } }
  });
  it('las lunas no dan saltos: en una hora recorren el arco que toca', () => {
    for (const id of ['io', 'titan', 'triton', 'charon']) {
      const at = (t: number) => { const { bodies } = celestialAt(t), b = BODIES[id]!; const v = sub(bodies[id]!.pos, bodies[b.parent!]!.pos), s = celestialAt(t).starBasis; return [v.x * s.x.x + v.y * s.x.y + v.z * s.x.z, v.x * s.y.x + v.y * s.y.y + v.z * s.y.z, v.x * s.z.x + v.y * s.z.y + v.z * s.z.z] as const; };
      const a = at(START), b = at(START + 3_600_000), [r, days] = BODIES[id]!.orbit!, moved = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1000;
      expect(moved / ((2 * Math.PI * r) / (Math.abs(days) * 24)), id).toBeCloseTo(1, 1);
    }
  });
  it('Apofis roza la Tierra el 13 de abril de 2029', () => {
    let best = Infinity; for (let h = -240; h < 240; h += 6) best = Math.min(best, distanceTo('apophis', Date.UTC(2029, 3, 13, 21) + h * 3_600_000));
    expect(best).toBeLessThan(0.08 * AU);
  });
  it('asteroides y enanos quedan donde deben', () => {
    const { bodies, sun } = celestialAt(START), r = (id: string) => length(sub(bodies[id]!.pos, sun)) / AU;
    expect(r('ceres')).toBeGreaterThan(2.5); expect(r('ceres')).toBeLessThan(3); expect(r('pluto')).toBeGreaterThan(30); expect(r('eris')).toBeGreaterThan(90); expect(r('bennu')).toBeLessThan(1.4);
    for (const id of Object.keys(BODIES)) if (hasView(id)) { expect(Number.isFinite(bodies[id]!.pos.x), id).toBe(true); expect(length(bodies[id]!.basis.z), id).toBeCloseTo(1, 6); }
  });
  it('expedición completa: sonda, base y descubrimiento permanente', () => {
    const g = ready(), p = g.player(0), s = p.science;
    fly(g, 'probe', 'phobos'); expect(p.campaign.phobos).toBe(1); expect(whyNot(p, 'probe', 'phobos')).toMatch(/explorado/);
    fly(g, 'colonyShip', 'phobos'); expect(p.campaign.phobos).toBe(2);
    const site = Object.values(g.state.sites).find(x => x.body === 'phobos')!; ok(g, 0, { type: 'siteBuild', site: site.id, module: 'lab' }); hours(g, 20);
    expect(p.campaign.phobos).toBe(3); expect(p.techs['exp:phobos']).toBe(true); expect(p.science).toBeGreaterThan(s);
  });
  it('la nave minera vuelve con su cargamento', () => {
    const g = ready(); fly(g, 'probe', 'eros'); const before = g.player(0).stock.rare; fly(g, 'miner', 'eros');
    expect(g.player(0).stock.rare).toBeGreaterThanOrEqual(before + 220); expect(g.player(0).cargo.eros).toBe(1); expect(g.player(0).campaign.eros).toBe(2);
    expect(g.command(0, { type: 'mission', unit: g.spawn(0, 'colonyShip', 'ESP').id, body: 'eros' })).toMatch(/pequeño/);
  });
  it('tripulación: vuelo, acoplamiento, límite de plazas y regreso con ciencia', () => {
    const g = ready(), p = g.player(0);
    fly(g, 'capsule', 'orbit'); expect(p.flights).toBe(1);
    fly(g, 'stationCore', 'orbit'); expect(stationOf(g, 0)).toBeDefined(); const base = p.science;
    fly(g, 'capsule', 'orbit'); expect(stationOf(g, 0)!.crew).toBe(2); expect(p.science).toBeGreaterThan(base);
    expect(g.command(0, { type: 'mission', unit: g.spawn(0, 'capsule', 'ESP').id, body: 'orbit' })).toMatch(/hábitat/);
    p.research = null; p.researchQueue = []; p.insight = 0; ok(g, 0, { type: 'crewReturn' }); expect(p.insight).toBeGreaterThan(20); expect(stationOf(g, 0)!.crew).toBeUndefined();
  });
  it('sin comida, la tripulación vuelve sola', () => {
    const g = ready(); fly(g, 'stationCore', 'orbit'); fly(g, 'capsule', 'orbit'); g.player(0).stock.food = 0; g.player(0).income.food = -50; hours(g, 1); expect(stationOf(g, 0)!.crew).toBeUndefined();
  });
});
