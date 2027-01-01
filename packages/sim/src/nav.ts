import { alongGreatCircle, distanceKm, EARTH_RADIUS, type LatLon } from './geo.ts';
import type { Route } from './types.ts';

export type GridData = { width: number; height: number; sea: number; rle: number[]; both: number[] };
type Surface = 'land' | 'sea';
const RAD = Math.PI / 180, EARTH_KM = EARTH_RADIUS / 1000;
const NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]] as const;

/** Malla de 0,5° con el país de cada celda. Los barcos rodean continentes y los ejércitos no cruzan el mar. */
export class NavGrid {
  readonly w: number; readonly h: number;
  private readonly cells: Uint8Array;
  private readonly both: Set<number>;
  private readonly sea: number;
  private readonly cost: Float64Array; private readonly from: Int32Array; private readonly mark: Int32Array;
  private round = 0;

  constructor(data: GridData) {
    this.w = data.width; this.h = data.height; this.sea = data.sea;
    this.both = new Set(data.both);
    const n = this.w * this.h;
    this.cells = new Uint8Array(n);
    for (let i = 0, k = 0; i < data.rle.length; i += 2) { this.cells.fill(data.rle[i]!, k, k + data.rle[i + 1]!); k += data.rle[i + 1]!; }
    this.cost = new Float64Array(n); this.from = new Int32Array(n); this.mark = new Int32Array(n);
  }

  cellAt({ lat, lon }: LatLon): number {
    const r = Math.min(this.h - 1, Math.max(0, Math.floor(((90 - lat) / 180) * this.h)));
    const c = ((Math.floor(((lon + 180) / 360) * this.w) % this.w) + this.w) % this.w;
    return r * this.w + c;
  }
  center(cell: number): LatLon {
    return { lat: 90 - ((Math.floor(cell / this.w) + 0.5) / this.h) * 180, lon: (((cell % this.w) + 0.5) / this.w) * 360 - 180 };
  }
  /** Índice del país en la lista de naciones, o -1 en el mar. */
  countryIndexAt(p: LatLon): number { const v = this.cells[this.cellAt(p)]!; return v === this.sea ? -1 : v; }
  passable(cell: number, s: Surface): boolean { return this.both.has(cell) || (this.cells[cell] === this.sea) === (s === 'sea'); }

  /** Celda transitable más próxima a p, dentro de un radio en celdas. */
  nearest(p: LatLon, s: Surface, radius = 6): LatLon | null {
    const start = this.cellAt(p);
    if (this.passable(start, s)) return p;
    const r0 = Math.floor(start / this.w), c0 = start % this.w;
    let best: LatLon | null = null, bestKm = Infinity;
    for (let dr = -radius; dr <= radius; dr++) for (let dc = -radius; dc <= radius; dc++) {
      const r = r0 + dr;
      if (r < 0 || r >= this.h) continue;
      const cell = r * this.w + ((c0 + dc + this.w) % this.w);
      if (!this.passable(cell, s)) continue;
      const q = this.center(cell), km = distanceKm(p, q);
      if (km < bestKm) { best = q; bestKm = km; }
    }
    return best;
  }

  private clear(a: LatLon, b: LatLon, s: Surface, blocked: (c: number) => boolean): boolean {
    const steps = Math.ceil(distanceKm(a, b) / 18);
    for (let i = 1; i < steps; i++) {
      const c = this.cellAt(alongGreatCircle(a, b, i / steps));
      if (!this.passable(c, s) || blocked(c)) return false;
    }
    return true;
  }

  /** Vectores unitarios del centro de cada celda y distancia a las vecinas de cada fila, para no repetir trigonometría. */
  private vectors: Float64Array | null = null;
  private steps: Float64Array | null = null;
  private readonly zones: Partial<Record<Surface, Int32Array>> = {};
  private prepare(): { v: Float64Array; km: Float64Array } {
    if (this.vectors && this.steps) return { v: this.vectors, km: this.steps };
    const v = (this.vectors = new Float64Array(this.w * this.h * 3)), km = (this.steps = new Float64Array(this.h * NEIGHBORS.length));
    for (let c = 0; c < this.w * this.h; c++) { const { lat, lon } = this.center(c), a = lat * RAD, b = lon * RAD, k = Math.cos(a); v[3 * c] = k * Math.cos(b); v[3 * c + 1] = k * Math.sin(b); v[3 * c + 2] = Math.sin(a); }
    for (let r = 0; r < this.h; r++) NEIGHBORS.forEach(([dr, dc], i) => { if (r + dr >= 0 && r + dr < this.h) km[r * NEIGHBORS.length + i] = distanceKm(this.center(r * this.w + 1), this.center((r + dr) * this.w + 1 + dc)); });
    return { v, km };
  }
  /** Número de la masa de tierra o de agua de cada celda: entre dos distintas no hay camino y no hace falta buscarlo. */
  private zone(s: Surface): Int32Array {
    let z = this.zones[s];
    if (z) return z;
    z = this.zones[s] = new Int32Array(this.w * this.h); let label = 0; const stack: number[] = [];
    for (let i = 0; i < z.length; i++) {
      if (z[i] || !this.passable(i, s)) continue;
      z[i] = ++label; stack.push(i);
      while (stack.length) {
        const c = stack.pop()!, col = c % this.w, row = c - col;
        for (const n of [c - this.w, c + this.w, row + ((col + 1) % this.w), row + ((col - 1 + this.w) % this.w)]) if (n >= 0 && n < z.length && !z[n] && this.passable(n, s)) { z[n] = label; stack.push(n); }
      }
    }
    return z;
  }

  /** A* con heurística de círculo máximo y posterior suavizado. null si no hay camino. */
  /** ¿Se puede ir de un punto a otro sin cambiar de medio? No calcula la ruta. */
  linked(a: LatLon, b: LatLon, s: Surface): boolean { const p = this.nearest(a, s), q = this.nearest(b, s), z = this.zone(s); return !!p && !!q && z[this.cellAt(p)] === z[this.cellAt(q)]; }
  findPath(from: LatLon, to: LatLon, s: Surface, blocked: (cell: number) => boolean = () => false): LatLon[] | null {
    const a = this.nearest(from, s), b = this.nearest(to, s);
    if (!a || !b) return null;
    if (this.clear(a, b, s, blocked)) return a === from ? [from, b] : [from, a, b];
    const start = this.cellAt(a), goal = this.cellAt(b), zone = this.zone(s);
    if (zone[start] !== zone[goal]) return null;
    const { v, km } = this.prepare(), gx = v[3 * goal]!, gy = v[3 * goal + 1]!, gz = v[3 * goal + 2]!, round = ++this.round;
    /** Distancia al destino por círculo máximo; a partir de la cuerda, que es exacta también a corta distancia. */
    const ahead = (c: number) => { const x = v[3 * c]! - gx, y = v[3 * c + 1]! - gy, z = v[3 * c + 2]! - gz; return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(x * x + y * y + z * z) / 2)); };
    // Montículo en dos listas paralelas: sin crear un objeto por casilla
    const keys: number[] = [], cells: number[] = [];
    const push = (f: number, c: number) => {
      let i = keys.length; keys.push(f); cells.push(c);
      while (i > 0) { const p = (i - 1) >> 1; if (keys[p]! <= f) break; keys[i] = keys[p]!; cells[i] = cells[p]!; i = p; }
      keys[i] = f; cells[i] = c;
    };
    const drop = () => {
      const f = keys.pop()!, c = cells.pop()!, n = keys.length;
      if (!n) return;
      let i = 0;
      for (;;) { let m = 2 * i + 1; if (m >= n) break; if (m + 1 < n && keys[m + 1]! < keys[m]!) m++; if (keys[m]! >= f) break; keys[i] = keys[m]!; cells[i] = cells[m]!; i = m; }
      keys[i] = f; cells[i] = c;
    };
    this.cost[start] = 0; this.from[start] = -1; this.mark[start] = round;
    push(ahead(start), start);
    let found = false;
    while (keys.length) {
      const f = keys[0]!, c = cells[0]!; drop();
      if (c === goal) { found = true; break; }
      const g = this.cost[c]!;
      if (f > g + ahead(c) + 1e-6) continue;
      const row = Math.floor(c / this.w), col = c % this.w;
      for (let i = 0; i < NEIGHBORS.length; i++) {
        const [dr, dc] = NEIGHBORS[i]!, r = row + dr;
        if (r < 0 || r >= this.h) continue;
        const n = r * this.w + ((col + dc + this.w) % this.w);
        if (zone[n] !== zone[start] || blocked(n)) continue;
        // Sin cortar esquinas
        if (dr && dc && !(zone[row * this.w + ((col + dc + this.w) % this.w)] || zone[r * this.w + col])) continue;
        const cost = g + km[row * NEIGHBORS.length + i]!;
        if (this.mark[n] === round && this.cost[n]! <= cost) continue;
        this.mark[n] = round; this.cost[n] = cost; this.from[n] = c;
        push(cost + ahead(n), n);
      }
    }
    if (!found) return null;
    const path: LatLon[] = [b];
    for (let c = this.from[goal]!; c !== -1 && c !== start; c = this.from[c]!) path.push(this.center(c));
    path.push(a);
    path.reverse();
    const smooth: LatLon[] = [path[0]!];
    for (let i = 0; i < path.length - 1;) {
      let j = Math.min(path.length - 1, i + 48);
      while (j > i + 1 && !this.clear(path[i]!, path[j]!, s, blocked)) j = i + ((j - i) >> 1);
      smooth.push(path[j]!); i = j;
    }
    return a === from ? smooth : [from, ...smooth];
  }
}

export function makeRoute(points: LatLon[], departAt: number, kmh: number): Route {
  const times = [departAt];
  for (let i = 1; i < points.length; i++) times.push(times[i - 1]! + (distanceKm(points[i - 1]!, points[i]!) / kmh) * 3_600_000);
  return { points, times };
}
export const routeKm = (points: LatLon[]) => points.slice(1).reduce((s, p, i) => s + distanceKm(points[i]!, p), 0);

export function routePosition(r: Route, t: number): LatLon {
  const n = r.times.length;
  if (t >= r.times[n - 1]!) return r.points[n - 1]!;
  let i = 1;
  while (i < n - 1 && t > r.times[i]!) i++;
  const span = r.times[i]! - r.times[i - 1]!;
  return alongGreatCircle(r.points[i - 1]!, r.points[i]!, span <= 0 ? 1 : Math.max(0, (t - r.times[i - 1]!) / span));
}
