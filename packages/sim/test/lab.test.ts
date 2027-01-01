import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { breed, BRAINS, fitness, flip, interval, NavGrid, playMatch, winChance, type GridData, type MatchResult, type Nation, type Scored } from '../src/index.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8')) as unknown, world = { nations: read('countries') as Nation[], grid: new NavGrid(read('grid') as GridData) };
const option = (id: string, score: number, parts: Scored['parts']): Scored => ({ id, text: id, why: '', score, parts, risk: 0 });
describe('laboratorio', () => {
  it('el mismo montaje da siempre la misma partida, y otra semilla no', () => {
    const play = (seed: number) => playMatch(world, [{ brain: 'estratega' }, { label: 'Mía', weights: { ...BRAINS.sombra.weights }, bold: 0.6 }], { mode: 'conquest', seed, homes: ['ESP', 'POL'], hours: 30 }), a = play(5);
    expect(play(5)).toEqual(a); expect(play(6)).not.toEqual(a); expect(a.made[0]).toBeGreaterThan(10);
  });
  it('el contraste encuentra el cambio mínimo y ese cambio invierte el orden', () => {
    const a = option('a', 1, [{ aim: 'aggression', value: 0.8 }, { aim: 'economy', value: 0.2 }]), b = option('b', 0.9, [{ aim: 'science', value: 0.9 }]), f = flip({ options: [a, b], picked: 'a' })!;
    expect(f).toMatchObject({ aim: 'science', text: 'b' }); expect(f.factor).toBeCloseTo(1.111); // 0,9 × 1,111 = 1; bajar la agresión exige un cambio mayor
    expect(flip({ options: [a], picked: 'a' })).toBeNull();
  });
  it('las crías heredan de sus padres y respetan los límites', () => {
    const a = { weights: { ...BRAINS.sombra.weights }, bold: 1 }, b = { weights: { ...BRAINS.cientifica.weights }, bold: 0 };
    const same = breed(a, a, 2.6, () => 0.3, 0); expect(same).toEqual(a);
    for (let i = 0; i < 200; i++) { const c = breed(a, b, 2.6); for (const v of Object.values(c.weights)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(2.6); } expect(c.bold).toBeLessThanOrEqual(1); }
  });
  it('nota, intervalo y termómetro', () => {
    const r = { how: 'win', winner: 1, share: [0.1, 0.3] } as MatchResult; expect([fitness(r, 0), fitness(r, 1)]).toEqual([0, 1]); expect(fitness({ ...r, how: null, winner: null }, 1)).toBeCloseTo(0.625);
    const [lo, hi] = interval(5, 10); expect(lo).toBeCloseTo(0.237, 2); expect(hi).toBeCloseTo(0.763, 2);
    const f = { hora: 80, produccion: 12, produccionRival: 3, paises: 15, paisesRival: 3, fuerza: 300, ciencia: 20 }; expect(winChance(f)).toBeGreaterThan(0.85); expect(winChance({ ...f, produccion: 3, produccionRival: 12, paises: 3, paisesRival: 15, fuerza: 60 })).toBeLessThan(0.15);
  });
});
