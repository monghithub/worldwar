import { EARTH_RADIUS, type LatLon } from '@worldwar/sim';

/** Cuentas de la pirámide de teselas del suelo (tools/tiles/build_ground.py). Nivel z: 2^z columnas por 2^(z-1) filas, desde 180° O y 90° N. */
export const TILE = 675, LEVELS = [5, 6, 7] as const;
export type Level = (typeof LEVELS)[number];
/** Trozo del planeta que cabe en la textura de detalle. `x0` puede salirse del mapa: la longitud da la vuelta. */
export type Patch = { z: Level; x0: number; y0: number };
export type Grid = { cols: number; rows: number };
export type TileId = { z: Level; x: number; y: number };
const wrap = (x: number, z: Level) => ((x % 2 ** z) + 2 ** z) % 2 ** z;
/** Metros por píxel de tesela, de norte a sur. */
export const texel = (z: Level) => (2 * Math.PI * EARTH_RADIUS) / (TILE * 2 ** z);

/** Qué trozo y a qué nivel, para una cámara que mira hacia abajo. null si la textura global ya basta. */
export function choose(at: LatLon, altitude: number, fov: number, screen: { w: number; h: number }, grid: Grid): Patch | null {
  const pixel = (2 * Math.tan(fov / 2) * altitude) / screen.h, flat = Math.max(0.05, Math.cos((at.lat * Math.PI) / 180));
  const sharp = LEVELS.filter(z => texel(z) >= pixel * 0.75);
  if (!sharp.length) return null;
  // Cerca de los polos las teselas se estrechan: si no caben a lo ancho, se baja un nivel
  const fits = (z: Level) => (screen.w * pixel) / (texel(z) * TILE * flat) + 1 <= grid.cols && (screen.h * pixel) / (texel(z) * TILE) + 1 <= grid.rows;
  const z = sharp.findLast(fits) ?? sharp[0]!, n = 2 ** z;
  const x = ((at.lon + 180) / 360) * n, y = ((90 - at.lat) / 180) * (n / 2);
  return { z, x0: Math.round(x - grid.cols / 2), y0: Math.max(0, Math.min(n / 2 - grid.rows, Math.round(y - grid.rows / 2))) };
}
/** Teselas del trozo, de la más centrada a la más apartada. */
export function tilesOf(p: Patch, g: Grid): TileId[] {
  const out: (TileId & { far: number })[] = [];
  for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) out.push({ z: p.z, x: wrap(p.x0 + i, p.z), y: p.y0 + j, far: Math.hypot(i + 0.5 - g.cols / 2, j + 0.5 - g.rows / 2) });
  return out.sort((a, b) => a.far - b.far).map(({ z, x, y }) => ({ z, x, y }));
}
export const key = (t: TileId) => `${t.z}/${t.x}-${t.y}`;
/** Hueco de la textura donde va una tesela. Al desplazarse la vista, las que siguen dentro no se mueven de sitio. */
export const slot = (t: TileId, g: Grid) => ({ i: t.x % g.cols, j: t.y % g.rows });

/** Qué teselas existen: un bit por tesela, por filas. */
export class Manifest {
  private readonly bits: Record<number, Uint8Array>;
  constructor(levels: Record<string, string>) { this.bits = Object.fromEntries(Object.entries(levels).map(([z, s]) => [z, Uint8Array.from(atob(s), c => c.charCodeAt(0))])); }
  has(t: TileId): boolean { const n = t.y * 2 ** t.z + t.x; return !!((this.bits[t.z]?.[n >> 3] ?? 0) & (1 << (n & 7))); }
  /** La tesela o la de un nivel anterior que la cubre, con la parte que toca. null si ahí basta la textura global. */
  source(t: TileId): { tile: TileId; x: number; y: number; size: number } | null {
    for (let z = t.z as number, k = 1; z >= LEVELS[0]; z--, k *= 2) {
      const tile = { z: z as Level, x: Math.floor(t.x / k), y: Math.floor(t.y / k) };
      if (this.has(tile)) return { tile, x: (t.x % k) / k, y: (t.y % k) / k, size: 1 / k };
    }
    return null;
  }
}
