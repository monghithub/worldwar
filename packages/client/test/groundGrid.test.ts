import { expect, it } from 'vitest';
import { choose, key, Manifest, slot, texel, TILE, tilesOf, type Grid, type Level } from '../src/groundGrid.ts';

const FOV = 0.7, SCREEN = { w: 1920, h: 1080 }, WIDE: Grid = { cols: 8, rows: 4 }, SLIM: Grid = { cols: 4, rows: 4 };
const pack = (z: number, on: [number, number][]) => { const b = new Uint8Array((2 ** z * 2 ** (z - 1)) / 8); for (const [x, y] of on) { const n = y * 2 ** z + x; b[n >> 3]! |= 1 << (n & 7); } return btoa(String.fromCharCode(...b)); };

it('sube de nivel al bajar y calla cuando basta la textura global', () => {
  const at = { lat: 40, lon: -4 }, z = (alt: number) => choose(at, alt, FOV, SCREEN, WIDE)?.z ?? null;
  expect([z(150e3), z(500e3), z(1.2e6), z(2.4e6), z(2e7)]).toEqual([7, 7, 6, 5, null]); expect(texel(7)).toBeCloseTo(463, 0);
});
it('el trozo cubre la pantalla en cualquier latitud y altura, también en el móvil', () => {
  for (const [screen, grid] of [[SCREEN, WIDE], [{ w: 412, h: 860 }, SLIM]] as const) for (let lat = -70; lat <= 70; lat += 7) for (const lon of [-179.9, -4, 0, 179.9]) for (const alt of [1.5e5, 3e5, 6e5, 1.2e6, 2e6]) {
    const p = choose({ lat, lon }, alt, FOV, screen, grid)!, px = (2 * Math.tan(FOV / 2) * alt) / screen.h, n = 2 ** p.z, size = texel(p.z) * TILE;
    const x = ((lon + 180) / 360) * n, y = ((90 - lat) / 180) * (n / 2), hw = (screen.w * px) / 2 / size / Math.cos((lat * Math.PI) / 180), hh = (screen.h * px) / 2 / size;
    if (p.z === 5) continue; // en el nivel más bajo puede faltar sitio: ahí se ve la textura global
    const where = `${lat},${lon} a ${alt}`; expect(x - hw, where).toBeGreaterThanOrEqual(p.x0); expect(x + hw, where).toBeLessThanOrEqual(p.x0 + grid.cols);
    if (y - hh > 0 && y + hh < n / 2) { expect(y - hh, where).toBeGreaterThanOrEqual(p.y0); expect(y + hh, where).toBeLessThanOrEqual(p.y0 + grid.rows); }
  }
});
it('cada tesela tiene su hueco, sin choques ni saltos al cruzar el antimeridiano o junto al polo', () => {
  for (const grid of [WIDE, SLIM]) for (const z of [5, 6, 7] as Level[]) for (const x0 of [-3, 0, 2 ** z - 2]) for (const y0 of [0, 3, 2 ** (z - 1) - 4]) {
    const t = tilesOf({ z, x0, y0 }, grid); expect(new Set(t.map(k => JSON.stringify(slot(k, grid)))).size).toBe(grid.cols * grid.rows); expect(t.every(k => k.x >= 0 && k.x < 2 ** z && k.y >= 0 && k.y < 2 ** (z - 1))).toBe(true);
    // Al moverse una columna, las que siguen dentro conservan el hueco: solo cambia una columna
    const next = new Set(tilesOf({ z, x0: x0 + 1, y0 }, grid).map(key)); expect(t.filter(k => !next.has(key(k)))).toHaveLength(grid.rows);
  }
});
it('usa la tesela del nivel anterior donde falta la fina', () => {
  const m = new Manifest({ 5: pack(5, [[3, 2]]), 6: pack(6, [[7, 5]]), 7: pack(7, [[15, 10]]) });
  expect(m.source({ z: 7, x: 15, y: 10 })).toEqual({ tile: { z: 7, x: 15, y: 10 }, x: 0, y: 0, size: 1 });
  expect(m.source({ z: 7, x: 15, y: 11 })).toEqual({ tile: { z: 6, x: 7, y: 5 }, x: 0.5, y: 0.5, size: 0.5 });
  expect(m.source({ z: 7, x: 13, y: 8 })).toEqual({ tile: { z: 5, x: 3, y: 2 }, x: 0.25, y: 0, size: 0.25 }); expect(m.source({ z: 7, x: 90, y: 8 })).toBeNull();
});
