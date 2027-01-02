import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import type { ThinEngine } from '@babylonjs/core/Engines/thinEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import type { LatLon } from '@worldwar/sim';
import { choose, key, Manifest, slot, TILE, tilesOf, type Grid, type Patch, type TileId } from './groundGrid.ts';

const PARALLEL = 6, UPLOADS_PER_FRAME = 2, KEPT = 24, RETRY_MS = 15_000;
/** Huecos de la textura. En el móvil la pantalla es estrecha y la memoria, poca: 29 MB por capa en vez de 58. */
export const GRID: Grid = { cols: Math.min(screen.width, screen.height) < 600 ? 4 : 8, rows: 4 };
const url = (path: string) => `${import.meta.env.BASE_URL}ground/${path}`;
/** Una textura con las teselas de un trozo del planeta. Cada tesela va siempre al mismo hueco, según su posición. */
type Layer = { texture: RawTexture; patch: Patch | null; /** Tesela de cada hueco; '' si está vacío. */ filled: string[]; readonly info: Vector4 };

/**
 * Detalle del suelo según la vista. Hay dos capas: al cambiar de nivel se llena la otra encima, y la anterior sigue debajo hasta
 * que queda tapada. Donde falta una tesela se ve la textura global.
 */
export class Ground {
  readonly grid = GRID;
  /** La de abajo y la de encima. */
  readonly layers: [Layer, Layer];
  ready = false;
  private manifest: Manifest | null = null;
  private readonly loading = new Map<string, Promise<ImageBitmap>>();
  private readonly kept = new Map<string, ImageBitmap>();
  private readonly failed = new Map<string, number>();
  private arrived: { id: TileId; pixels: Uint8Array }[] = [];
  private readonly wanted = new Set<string>();
  private readonly pen: OffscreenCanvasRenderingContext2D;

  constructor(private readonly scene: Scene) {
    const layer = (): Layer => ({ texture: this.blank(1, 1), patch: null, filled: [], info: new Vector4(0, 0, 32, 0) });
    this.layers = [layer(), layer()];
    this.pen = new OffscreenCanvas(TILE, TILE).getContext('2d', { willReadFrequently: true })!;
  }
  /** Lee qué teselas hay. Sin ellas el juego sigue con la textura global. */
  async open(): Promise<boolean> {
    const r = await fetch(url('index.json')).catch(() => null);
    if (!r?.ok) return false;
    const m = await r.json() as { tile: number; levels: Record<string, string> };
    if (m.tile !== TILE) return false;
    this.manifest = new Manifest(m.levels); return this.ready = true;
  }
  /** Teselas que faltan por llegar a la vista actual. */
  get pending(): number { return this.wanted.size + this.arrived.length; }

  private blank(w: number, h: number): RawTexture {
    const t = RawTexture.CreateRGBATexture(null, w, h, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; return t;
  }
  update(at: LatLon, altitude: number, fov: number, view: { w: number; h: number }): void {
    if (!this.manifest) return;
    const next = choose(at, altitude, fov, view, this.grid);
    if (!next) { for (const l of this.layers) l.info.w = 0; this.wanted.clear(); return; }
    let top = this.layers[1];
    if (top.patch?.z !== next.z) {
      this.layers.reverse(); top = this.layers[1];
      // Textura nueva en vez de vaciar la vieja hueco a hueco: lo hace la tarjeta gráfica
      top.texture.dispose(); top.texture = this.blank(this.grid.cols * TILE, this.grid.rows * TILE); top.filled = Array<string>(this.grid.cols * this.grid.rows).fill(''); top.patch = null;
    }
    for (const l of this.layers) l.info.w = l.patch || l === top ? 1 : 0;
    if (top.patch?.x0 !== next.x0 || top.patch.y0 !== next.y0) {
      top.patch = next; top.info.set(next.x0, next.y0, 2 ** next.z, 1);
      for (const t of tilesOf(next, this.grid)) { const n = this.index(t); if (top.filled[n] && top.filled[n] !== key(t)) { this.write(top, t, EMPTY); top.filled[n] = ''; } }
    }
    this.request(top); this.place(top);
  }
  private index(t: TileId): number { const { i, j } = slot(t, this.grid); return j * this.grid.cols + i; }
  private write(l: Layer, t: TileId, pixels: Uint8Array): void {
    const { i, j } = slot(t, this.grid);
    // Lo tienen los dos motores, pero falta en el tipo común
    (this.scene.getEngine() as ThinEngine).updateTextureData(l.texture.getInternalTexture()!, pixels, i * TILE, j * TILE, TILE, TILE);
  }
  private request(top: Layer): void {
    this.wanted.clear();
    const now = performance.now();
    for (const t of tilesOf(top.patch!, this.grid)) {
      const k = key(t), from = top.filled[this.index(t)] === k ? null : this.manifest!.source(t);
      if (!from || this.arrived.some(a => key(a.id) === k)) continue;
      const file = key(from.tile);
      if (now - (this.failed.get(file) ?? -Infinity) < RETRY_MS) continue;
      this.wanted.add(k);
      const bitmap = this.kept.get(file);
      if (bitmap) {
        // Dibujar y leer cuesta un par de milisegundos: como mucho lo que se vaya a subir en este fotograma
        if (this.arrived.length >= UPLOADS_PER_FRAME) continue;
        this.kept.delete(file); this.kept.set(file, bitmap); // la más reciente, al final
        const size = bitmap.width * from.size;
        this.pen.drawImage(bitmap, from.x * bitmap.width, from.y * bitmap.height, size, size, 0, 0, TILE, TILE);
        this.arrived.push({ id: t, pixels: new Uint8Array(this.pen.getImageData(0, 0, TILE, TILE).data.buffer) });
        this.wanted.delete(k);
      } else if (!this.loading.has(file) && this.loading.size < PARALLEL) this.fetch(file);
    }
  }
  private fetch(file: string): void {
    const job = fetch(url(`${file}.webp`)).then(r => { if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.blob(); }).then(createImageBitmap);
    this.loading.set(file, job);
    job.then(b => { this.kept.set(file, b); for (const [k, old] of this.kept) { if (this.kept.size <= KEPT) break; old.close(); this.kept.delete(k); } }, () => this.failed.set(file, performance.now())).finally(() => this.loading.delete(file));
  }
  private place(top: Layer): void {
    const here = new Set(tilesOf(top.patch!, this.grid).map(key));
    this.arrived = this.arrived.filter(a => here.has(key(a.id)));
    for (const a of this.arrived.splice(0, UPLOADS_PER_FRAME)) { this.write(top, a.id, a.pixels); top.filled[this.index(a.id)] = key(a.id); }
  }
}
const EMPTY = new Uint8Array(TILE * TILE * 4);
