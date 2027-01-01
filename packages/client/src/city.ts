import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { SQUAD_HP, SUPPORT, type Squad, type Support, type Tactical, type View } from '@worldwar/sim';
import { app, colorOf, flags, send } from './app.ts';
import { play } from './sound.ts';
import type { Overlay } from './overlay.ts';

const CELL = 20, FLOOR = 3.3;
/** Casillas de ciudad decorativa alrededor de la zona de combate. */
const SPRAWL = 16;
const hash = (a: number) => { const s = Math.sin(a * 127.1) * 43758.5453; return s - Math.floor(s); };
type Puppet = { node: TransformNode; x: number; y: number; angle: number };

/** Escena 3D del asalto a una capital. Las manzanas salen de la cuadrícula del servidor. */
export class City {
  readonly scene: Scene;
  readonly selected = new Set<number>();
  private readonly camera: ArcRotateCamera;
  private readonly puppets = new Map<number, Puppet>();
  private readonly materials: Record<string, StandardMaterial> = {};
  private readonly shadows: ShadowGenerator;
  private readonly abort = new AbortController();
  private box: Overlay['box'] = null;
  private t: Tactical;
  private blocks: Mesh | null = null;
  private facade: StandardMaterial | null = null;
  private built = -1;
  private readonly clouds: { mesh: Mesh; x: number; y: number }[] = [];
  private readonly flashes: { x: number; y: number; at: number }[] = [];
  private pending: Tactical['shells'] = [];
  /** Apoyo elegido a la espera de un clic en el mapa. */
  aim: Support | null = null;

  constructor(engine: AbstractEngine, private readonly canvas: HTMLCanvasElement, private readonly overlay: Overlay, v: View) {
    const t = (this.t = v.tactical!), scene = (this.scene = new Scene(engine));
    const sky = t.night ? new Color3(0.035, 0.05, 0.09) : new Color3(0.62, 0.7, 0.78);
    scene.clearColor = Color4.FromColor3(sky); scene.fogMode = Scene.FOGMODE_LINEAR; scene.fogColor = sky; scene.fogStart = 450; scene.fogEnd = 1500;
    this.camera = new ArcRotateCamera('city', v.you === t.attacker ? Math.PI * 1.12 : Math.PI * 0.12, 0.9, 290, this.world(t.w / 2, t.h / 2), scene);
    Object.assign(this.camera, { minZ: 1, maxZ: 9000, lowerRadiusLimit: 90, upperRadiusLimit: 650, upperBetaLimit: 1.35, wheelDeltaPercentage: 0.02, panningSensibility: 12 });
    this.camera.attachControl(true, false, 1);

    const ambient = new HemisphericLight('ambient', Vector3.Up(), scene); ambient.intensity = 0.65; ambient.groundColor = new Color3(0.35, 0.33, 0.32); if (t.night) { ambient.intensity = 0.2; ambient.diffuse = new Color3(0.6, 0.72, 1); }
    const sun = new DirectionalLight('sun', new Vector3(-0.55, -0.9, 0.45), scene); sun.position = new Vector3(300, 450, -250); sun.intensity = 1.15; sun.diffuse = new Color3(1, 0.94, 0.84); if (t.night) { sun.intensity = 0.22; sun.diffuse = new Color3(0.6, 0.72, 1); }
    this.shadows = new ShadowGenerator(2048, sun); this.shadows.usePercentageCloserFiltering = true; this.shadows.bias = 0.002; this.shadows.normalBias = 0.5;

    if (t.moon) {
      scene.clearColor = new Color4(0, 0, 0, 1); scene.fogMode = Scene.FOGMODE_NONE;
      ambient.intensity = 0.13; ambient.diffuse = new Color3(0.7, 0.8, 1); ambient.groundColor = new Color3(0.2, 0.2, 0.22); sun.intensity = 1.7; sun.diffuse = new Color3(1, 0.98, 0.95); sun.direction = new Vector3(-0.8, -0.42, 0.35); sun.position = new Vector3(600, 420, -150);
      this.camera.beta = 1.12; this.regolith(); this.sky();
    } else this.ground();
    this.buildings(); this.bind(v);
  }

  private world(x: number, y: number, h = 0): Vector3 { return new Vector3((x + 0.5) * CELL, h, (y + 0.5) * CELL); }
  private paint(name: string, color: string, dark = 1): StandardMaterial {
    return (this.materials[name] ??= (() => { const m = new StandardMaterial(name, this.scene); m.diffuseColor = Color3.FromHexString(color).scale(dark); m.specularColor = new Color3(0.08, 0.08, 0.08); return m; })());
  }

  /** Plantas de una casilla; fuera del tablero continúa la misma trama de calles. */
  private floors(x: number, y: number): number {
    const { t } = this;
    if (x >= 0 && y >= 0 && x < t.w && y < t.h) return t.heights[y * t.w + x]!;
    const r = hash(x * 31 + y * 57 + 7), m = (a: number, n: number) => ((a % n) + n) % n;
    return m(x, 5) === 2 || m(y, 4) === 1 || x === -1 || x === t.w || y === -1 || y === t.h || r < 0.1 ? 0 : Math.round(1 + r * 5);
  }

  /** Suelo lunar con cráteres pintados y plazas presurizadas. */
  private regolith(): void {
    const { t, scene } = this, size = 2048, span = 90 * CELL, map = new DynamicTexture('regolith', { width: size, height: size }, scene, true), x = map.getContext() as unknown as CanvasRenderingContext2D, px = size / 90, ox = (90 - t.w) / 2, oy = (90 - t.h) / 2;
    x.fillStyle = '#8b8a88'; x.fillRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) { const r = 1 + Math.pow(hash(i + 0.5), 9) * 120 + hash(i * 3) * 5, a = hash(i * 7 + 1) * size, b = hash(i * 11 + 2) * size, g = x.createRadialGradient(a - r * 0.25, b + r * 0.1, r * 0.2, a, b, r); g.addColorStop(0, 'rgb(60 60 62 / 50%)'); g.addColorStop(0.72, 'rgb(90 89 88 / 35%)'); g.addColorStop(0.88, 'rgb(205 203 198 / 45%)'); g.addColorStop(1, 'rgb(139 138 136 / 0%)'); x.fillStyle = g; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
    for (let i = 0; i < 9000; i++) { x.fillStyle = hash(i) > 0.5 ? 'rgb(40 40 40 / 18%)' : 'rgb(230 230 225 / 12%)'; x.fillRect(hash(i * 2 + 0.1) * size, hash(i * 5 + 0.2) * size, 2, 2); }
    for (const p of t.points) { x.fillStyle = '#5d6672'; x.fillRect((ox + p.x - 1) * px, (oy + p.y - 1) * px, 3 * px, 3 * px); x.strokeStyle = '#f2b632'; x.lineWidth = 3; x.strokeRect((ox + p.x - 1) * px + 3, (oy + p.y - 1) * px + 3, 3 * px - 6, 3 * px - 6); }
    map.update(); map.vScale = -1; map.wrapU = map.wrapV = Texture.WRAP_ADDRESSMODE; map.anisotropicFilteringLevel = 8;
    const m = new StandardMaterial('regolith', scene), g = CreateGround('regolith', { width: span, height: span }, scene); m.diffuseTexture = map; m.specularColor = Color3.Black();
    g.position.set((t.w * CELL) / 2, 0, (t.h * CELL) / 2); g.material = m; g.receiveShadows = true;
  }
  /** La Tierra a su tamaño aparente aumentado y las estrellas del cielo real. */
  private sky(): void {
    const { scene, t } = this, base = `${import.meta.env.BASE_URL}tiles/`, earth = CreateSphere('earth', { diameter: 420, segments: 32 }, scene), day = new Texture(`${base}earth_day.webp`, scene), m = new StandardMaterial('earth', scene);
    m.emissiveTexture = day; m.disableLighting = true; earth.material = m; earth.rotation.set(Math.PI, 0.6, 0.35); earth.position = new Vector3((t.w * CELL) / 2 + (this.camera.alpha > 1.6 ? 1 : -1) * 2300, 640, 900);
    const stars = CreateSphere('stars', { diameter: 7000, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene), n = new StandardMaterial('stars', scene); n.emissiveTexture = new Texture(`${base}stars.webp`, scene); n.disableLighting = true; stars.material = n; stars.infiniteDistance = true;
  }
  private readonly domes: Mesh[] = [];
  /** Cúpulas, depósitos y rocas según la altura de cada casilla. */
  private outpost(): void {
    const { t, scene } = this; for (const d of this.domes) d.dispose(); this.domes.length = 0; this.built = t.lost;
    const add = (m: Mesh, mat: StandardMaterial, x: number, h: number, z: number) => { m.position.set(x, h, z); m.material = mat; m.receiveShadows = true; this.shadows.addShadowCaster(m); this.domes.push(m); return m; };
    const shell = this.paint('shell', '#dfe3e8'), glass = this.paint('glass', '#6fa9d8'), rock = this.paint('rock', '#77756f'), tank = this.paint('tankWhite', '#c9ccd1'); glass.emissiveColor = new Color3(0.12, 0.2, 0.28);
    t.heights.forEach((v, c) => {
      const x = (c % t.w + 0.5) * CELL, z = (Math.floor(c / t.w) + 0.5) * CELL, r = hash(c);
      if (v >= 2) {
        if (r < 0.6) { add(CreateSphere('dome', { diameter: 18, segments: 10 }, scene), r < 0.3 ? glass : shell, x, 0.5, z); add(CreateCylinder('rim', { diameter: 19, height: 2.5, tessellation: 20 }, scene), shell, x, 1.2, z); }
        else { const m = add(CreateCylinder('module', { diameter: 8, height: 18, tessellation: 16 }, scene), tank, x, 4, z); m.rotation.z = Math.PI / 2; m.rotation.y = r > 0.8 ? 0 : Math.PI / 2; }
      } else if (v === 1) { const m = add(CreateSphere('rock', { diameter: 11 + r * 6, segments: 3 }, scene), rock, x, 1.5, z); m.scaling.set(1, 0.6 + r * 0.5, 0.85); m.rotation.y = r * 6; }
    });
    for (const c of t.rubble) for (let k = 0; k < 5; k++) { const m = add(CreateBox('scrap', { width: 2 + hash(c + k) * 3, height: 0.8, depth: 2 }, scene), shell, (c % t.w) * CELL + 3 + hash(c * 7 + k) * 14, 0.5, Math.floor(c / t.w) * CELL + 3 + hash(c * 13 + k) * 14); m.rotation.y = k; }
  }

  private ground(): void {
    const { t, scene } = this, px = 32, W = t.w + 2 * SPRAWL, H = t.h + 2 * SPRAWL, map = new DynamicTexture('streets', { width: W * px, height: H * px }, scene, true), x = map.getContext() as unknown as CanvasRenderingContext2D;
    x.fillStyle = '#4b4d50'; x.fillRect(0, 0, W * px, H * px); x.translate(SPRAWL * px, SPRAWL * px);
    for (let j = -SPRAWL; j < t.h + SPRAWL; j++) for (let i = -SPRAWL; i < t.w + SPRAWL; i++) {
      const street = this.floors(i, j) === 0;
      if (!street) { x.fillStyle = '#8f8c86'; x.fillRect(i * px, j * px, px, px); continue; }
      const open = (a: number, b: number) => this.floors(a, b) === 0;
      x.fillStyle = 'rgb(225 220 200 / 55%)';
      const h = open(i - 1, j) && open(i + 1, j), w = open(i, j - 1) && open(i, j + 1);
      if (h && !w) x.fillRect(i * px + 4, j * px + px / 2 - 1, px / 2, 2);
      if (w && !h) x.fillRect(i * px + px / 2 - 1, j * px + 4, 2, px / 2);
    }
    if (t.night) for (let j = -SPRAWL; j < t.h + SPRAWL; j++) for (let i = -SPRAWL; i < t.w + SPRAWL; i++) if (this.floors(i, j) === 0 && (i + j) % 3 === 0) {
      const cx = (i + 0.5) * px, cy = (j + 0.5) * px, g = x.createRadialGradient(cx, cy, 1, cx, cy, px * 1.3); g.addColorStop(0, 'rgb(255 214 140 / 85%)'); g.addColorStop(1, 'rgb(255 180 90 / 0%)'); x.fillStyle = g; x.fillRect(cx - px * 1.3, cy - px * 1.3, px * 2.6, px * 2.6);
    }
    for (const p of t.points) { x.fillStyle = '#a39d90'; x.fillRect((p.x - 1) * px, (p.y - 1) * px, 3 * px, 3 * px); x.strokeStyle = '#7c766b'; x.lineWidth = 2; for (let k = 0; k <= 6; k++) { x.beginPath(); x.moveTo((p.x - 1) * px + k * 16, (p.y - 1) * px); x.lineTo((p.x - 1) * px + k * 16, (p.y + 2) * px); x.moveTo((p.x - 1) * px, (p.y - 1) * px + k * 16); x.lineTo((p.x + 2) * px, (p.y - 1) * px + k * 16); x.stroke(); } }
    map.update();
    const m = new StandardMaterial('streets', scene); m.diffuseTexture = map; m.specularColor = Color3.Black(); if (t.night) { m.emissiveTexture = map; map.level = 0.55; m.diffuseColor = new Color3(0.5, 0.5, 0.5); }
    const g = CreateGround('streets', { width: W * CELL, height: H * CELL }, scene);
    // El lienzo crece hacia abajo y el suelo hacia +Z: se invierte V para que coincidan
    map.wrapU = map.wrapV = Texture.WRAP_ADDRESSMODE;
    map.vScale = -1;
    g.position.set((t.w * CELL) / 2, 0, (t.h * CELL) / 2); g.material = m; g.receiveShadows = true;
    const far = CreateGround('far', { width: 6000, height: 6000 }, scene); far.position.set((t.w * CELL) / 2, -0.3, (t.h * CELL) / 2); far.material = this.paint('far', '#6b7060');
  }

  private buildings(): void {
    if (this.t.moon) { this.outpost(); return; }
    const { t, scene } = this, positions: number[] = [], normals: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = [];
    const quad = (p: number[][], n: number[], uv: number[][], c: number[]) => {
      const k = positions.length / 3;
      p.forEach((q, i) => { positions.push(...q); normals.push(...n); uvs.push(...uv[i]!); colors.push(...c, 1); });
      indices.push(k, k + 2, k + 1, k, k + 3, k + 2);
    };
    const block = (x0: number, z0: number, x1: number, z1: number, h: number, tint: number[], base = 0) => {
      const f = (h - base) / FLOOR / 4, wx = Math.round((x1 - x0) / 4.5) / 4, wz = Math.round((z1 - z0) / 4.5) / 4, roof = [[0.01, 0.01], [0.012, 0.01], [0.012, 0.012], [0.01, 0.012]];
      quad([[x0, base, z0], [x0, h, z0], [x1, h, z0], [x1, base, z0]], [0, 0, -1], [[0, 0], [0, f], [wx, f], [wx, 0]], tint);
      quad([[x1, base, z1], [x1, h, z1], [x0, h, z1], [x0, base, z1]], [0, 0, 1], [[0, 0], [0, f], [wx, f], [wx, 0]], tint);
      quad([[x1, base, z0], [x1, h, z0], [x1, h, z1], [x1, base, z1]], [1, 0, 0], [[0, 0], [0, f], [wz, f], [wz, 0]], tint);
      quad([[x0, base, z1], [x0, h, z1], [x0, h, z0], [x0, base, z0]], [-1, 0, 0], [[0, 0], [0, f], [wz, f], [wz, 0]], tint);
      quad([[x0, h, z0], [x0, h, z1], [x1, h, z1], [x1, h, z0]], [0, 1, 0], roof, tint.map(c => c * 0.8));
    };
    const palette = [[0.86, 0.78, 0.66], [0.78, 0.7, 0.62], [0.82, 0.8, 0.76], [0.7, 0.55, 0.45], [0.9, 0.86, 0.78], [0.62, 0.66, 0.7]];
    for (let gy = -SPRAWL; gy < t.h + SPRAWL; gy++) for (let gx = -SPRAWL; gx < t.w + SPRAWL; gx++) {
      const floors = this.floors(gx, gy), i = gy * 97 + gx;
      if (!floors) continue;
      const x = gx * CELL, z = gy * CELL, r = hash(i), h = floors * FLOOR + 1, tint = palette[Math.floor(r * palette.length)]!, inset = 0.8 + hash(i + 99);
      block(x + inset, z + inset, x + CELL - inset, z + CELL - inset, h, tint);
      block(x + 4 + r * 5, z + 4, x + 9 + r * 5, z + 9, h + 2.4, [0.6, 0.6, 0.6], h); // caseta de ascensor
    }
    for (const c of t.rubble) for (let k = 0; k < 7; k++) {
      const x = (c % t.w) * CELL + 2 + hash(c * 7 + k) * 14, z = Math.floor(c / t.w) * CELL + 2 + hash(c * 13 + k) * 14, w = 1.5 + hash(c + k * 31) * 3.5;
      block(x, z, x + w, z + w * 0.8, 0.5 + hash(c * 3 + k) * 2, [0.45, 0.42, 0.4]);
    }
    this.built = t.lost; this.blocks?.dispose();
    const data = new VertexData(), mesh = (this.blocks = new Mesh('buildings', scene));
    Object.assign(data, { positions, normals, uvs, colors, indices }); data.applyToMesh(mesh);
    mesh.receiveShadows = true; this.shadows.addShadowCaster(mesh);
    if (this.facade) { mesh.material = this.facade; return; }
    const map = new DynamicTexture('facade', { width: 256, height: 256 }, scene, true), c = map.getContext() as unknown as CanvasRenderingContext2D;
    map.wrapU = map.wrapV = Texture.WRAP_ADDRESSMODE;
    c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      c.fillStyle = '#d5d2cc'; c.fillRect(i * 64, j * 64 + 60, 64, 4);
      const g = c.createLinearGradient(0, j * 64 + 14, 0, j * 64 + 50), k = hash(i * 7 + j); g.addColorStop(0, k > 0.6 ? '#6f8597' : '#3c4a57'); g.addColorStop(1, '#222b34');
      c.fillStyle = '#f4f1ea'; c.fillRect(i * 64 + 14, j * 64 + 11, 36, 42); c.fillStyle = g; c.fillRect(i * 64 + 17, j * 64 + 14, 30, 36);
      c.fillStyle = '#e8e4da'; c.fillRect(i * 64 + 31, j * 64 + 14, 2, 36);
    }
    c.fillStyle = '#fff'; c.fillRect(0, 248, 10, 8); // esquina lisa para las cubiertas
    map.update();
    const m = (this.facade = new StandardMaterial('facade', scene)); m.diffuseTexture = map; m.specularColor = new Color3(0.06, 0.06, 0.06); mesh.material = m;
    if (t.night) {
      const lit = new DynamicTexture('lit', { width: 256, height: 256 }, scene, true), l = lit.getContext() as unknown as CanvasRenderingContext2D;
      l.fillStyle = '#000'; l.fillRect(0, 0, 256, 256); for (let i = 0; i < 16; i++) if (hash(i * 5 + 3) > 0.62) { l.fillStyle = hash(i) > 0.5 ? '#ffd9a0' : '#e9c27c'; l.fillRect((i % 4) * 64 + 17, Math.floor(i / 4) * 64 + 14, 30, 36); }
      lit.wrapU = lit.wrapV = Texture.WRAP_ADDRESSMODE; lit.update(); m.emissiveTexture = lit; lit.level = 0.95;
    }
  }

  private puppet(s: Squad, color: string): Puppet {
    const node = new TransformNode(`squad${s.id}`, this.scene), team = this.paint(`team${s.side}`, color), dark = this.paint(`dark${s.side}`, color, 0.45), metal = this.paint('metal', '#2c2f31');
    const add = (m: Mesh, mat: StandardMaterial, x: number, y: number, z: number) => { m.parent = node; m.position.set(x, y, z); m.material = mat; m.receiveShadows = true; this.shadows.addShadowCaster(m); return m; };
    if (s.kind === 'tank') {
      add(CreateBox('hull', { width: 5.2, height: 1.6, depth: 9 }, this.scene), dark, 0, 1.7, 0);
      for (const x of [-2.6, 2.6]) add(CreateBox('track', { width: 1.2, height: 1.6, depth: 9.6 }, this.scene), metal, x, 0.9, 0);
      add(CreateBox('turret', { width: 3.6, height: 1.3, depth: 4.4 }, this.scene), team, 0, 3.1, -0.4);
      add(CreateCylinder('gun', { diameter: 0.45, height: 6 }, this.scene), metal, 0, 3.2, 4.4).rotation.x = Math.PI / 2;
    } else if (s.kind === 'vip') {
      add(CreateCapsule('vip', { radius: 0.7, height: 2.8, tessellation: 10 }, this.scene), this.paint('vip', '#ffd75e'), 0, 1.4, 0);
    } else if (s.kind === 'sniper') {
      add(CreateCapsule('soldier', { radius: 0.55, height: 2.2, tessellation: 8 }, this.scene), dark, 0, 1.1, 0);
      add(CreateBox('rifle', { width: 0.2, height: 0.2, depth: 3.6 }, this.scene), metal, 0.4, 1.7, 1.4);
    } else for (const [x, z] of [[0, 2.2], [-2, 0], [2, 0.3], [-1, -2], [1.4, -2.2]] as const) {
      add(CreateCapsule('soldier', { radius: 0.55, height: 2.6, tessellation: 8 }, this.scene), team, x, 1.3, z);
      add(CreateBox('rifle', { width: 0.18, height: 0.18, depth: 1.8 }, this.scene), metal, x + 0.5, 1.6, z + 0.6);
    }
    return { node, x: s.x, y: s.y, angle: s.side === this.t.attacker ? Math.PI / 2 : -Math.PI / 2 };
  }

  private toScreen(p: Vector3): { x: number; y: number } | null {
    const e = this.scene.getEngine(), w = e.getRenderWidth(), h = e.getRenderHeight();
    const q = Vector3.Project(p, Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.camera.viewport.toGlobal(w, h));
    return Vector3.Dot(p.subtract(this.camera.position), this.camera.getForwardRay().direction) < 0 ? null : { x: (q.x / w) * this.canvas.clientWidth, y: (q.y / h) * this.canvas.clientHeight };
  }

  render(v: View): void {
    const t = (this.t = v.tactical ?? this.t), dt = Math.min(0.1, this.scene.getEngine().getDeltaTime() / 1000), ease = 1 - Math.exp(-dt * 6);
    for (const s of t.squads) {
      let p = this.puppets.get(s.id);
      if (s.hp <= 0) { if (p) { p.node.setEnabled(false); this.selected.delete(s.id); } continue; }
      if (!p) this.puppets.set(s.id, (p = this.puppet(s, colorOf(v, s.side))));
      const dx = s.x - p.x, dy = s.y - p.y;
      if (Math.hypot(dx, dy) > 0.03) { const a = Math.atan2(dx, dy); p.angle += Math.atan2(Math.sin(a - p.angle), Math.cos(a - p.angle)) * ease; }
      p.x += dx * ease; p.y += dy * ease;
      p.node.position.copyFrom(this.world(p.x, p.y)); p.node.rotation.y = p.angle;
    }
    if (t.lost !== this.built) this.buildings();
    for (const e of this.pending) if (!t.shells.some(q => q.at === e.at && q.x === e.x && q.y === e.y)) { this.flashes.push({ x: e.x, y: e.y, at: performance.now() }); play('blast'); }
    this.pending = t.shells; this.smoke(t);
    this.scene.render();
    this.symbols(v, t);
  }

  private puff(): StandardMaterial {
    return (this.materials.smoke ??= (() => {
      const m = new StandardMaterial('smoke', this.scene), map = new DynamicTexture('puff', { width: 128, height: 128 }, this.scene, false), x = map.getContext() as unknown as CanvasRenderingContext2D;
      x.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 14; i++) { const a = i * 2.4, d = Math.sqrt(i / 14) * 32, cx = 64 + Math.cos(a) * d, cy = 64 + Math.sin(a) * d, g = x.createRadialGradient(cx, cy, 1, cx, cy, 30); g.addColorStop(0, 'rgb(255 255 255 / 26%)'); g.addColorStop(1, 'rgb(255 255 255 / 0%)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
      map.hasAlpha = true; map.update();
      const c = this.t.night ? 0.3 : 0.82; m.opacityTexture = map; m.emissiveColor = new Color3(c, c, c * 1.03); m.disableLighting = true; m.backFaceCulling = false;
      return m;
    })());
  }
  private smoke(t: Tactical): void {
    for (const m of t.smokes) if (!this.clouds.some(c => c.x === m.x && c.y === m.y)) for (let k = 0; k < 26; k++) {
      const a = k * 2.4, r = Math.sqrt(k / 26) * 2.3, mesh = CreatePlane('smoke', { size: 46 + hash(k) * 26 }, this.scene);
      mesh.material = this.puff(); mesh.billboardMode = Mesh.BILLBOARDMODE_ALL; mesh.isPickable = false; mesh.rotation.z = k;
      mesh.position.copyFrom(this.world(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r, 8 + hash(k + 50) * 16)); this.clouds.push({ mesh, x: m.x, y: m.y });
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) { const c = this.clouds[i]!; if (!t.smokes.some(m => m.x === c.x && m.y === c.y)) { c.mesh.dispose(); this.clouds.splice(i, 1); } }
  }

  private symbols(v: View, t: Tactical): void {
    const ctx = this.overlay.begin(), living = t.squads.filter(s => s.hp > 0), at = (s: Squad, h: number) => { const p = this.puppets.get(s.id)!; return this.toScreen(this.world(p.x, p.y, h)); };
    for (const p of t.points) {
      const q = this.toScreen(this.world(p.x, p.y));
      if (!q) continue;
      ctx.drawImage(flags.frame(p.owner === v.you ? v.me.flag : v.rival!.flag), q.x - 4, q.y - 88, 100, 88);
      ctx.textAlign = 'center'; this.overlay.label(p.name, q.x, q.y + 16); ctx.textAlign = 'left';
      if (p.progress > 0) { ctx.strokeStyle = colorOf(v, (1 - p.owner) as 0 | 1); ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(q.x, q.y, 20, -Math.PI / 2, -Math.PI / 2 + p.progress * Math.PI * 2); ctx.stroke(); }
    }
    const ring = (x: number, y: number, r: number, color: string) => {
      ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath(); let pen = false;
      for (let i = 0; i <= 36; i++) { const a = (i * Math.PI) / 18, q = this.toScreen(this.world(x + r * Math.cos(a), y + r * Math.sin(a), 0.5)); if (q) pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = q !== null; }
      ctx.stroke();
    };
    for (const e of t.shells) { const left = Math.max(0, e.at - t.elapsed), q = this.toScreen(this.world(e.x, e.y)); ring(e.x, e.y, SUPPORT.barrage.radius, '#ff5a3c'); ring(e.x, e.y, (SUPPORT.barrage.radius * left) / 3, '#ffb39a'); if (q) this.overlay.label(`Artillería en ${Math.ceil(left)}`, q.x + 10, q.y); }
    for (const m of t.mines) { ring(m.x, m.y, 0.5, '#ffd24a'); }
    for (const l of t.landings) { const q = this.toScreen(this.world(l.x, l.y)); ring(l.x, l.y, 1.2, colorOf(v, l.side)); if (q) this.overlay.label(`Helicóptero en ${Math.ceil(l.at - t.elapsed)}`, q.x + 10, q.y); }
    if (this.aim && this.pointer) { const g = this.cell(this.pointer.x, this.pointer.y); if (g) ring(g.x, g.y, SUPPORT[this.aim].radius, '#ffffff'); }
    const now = performance.now();
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!, k = (now - f.at) / 1400, q = this.toScreen(this.world(f.x, f.y, 8 + k * 30)), e = this.toScreen(this.world(f.x + 2, f.y, 8));
      if (k > 1) { this.flashes.splice(i, 1); continue; }
      if (!q || !e) continue;
      const r = Math.max(30, Math.hypot(e.x - q.x, e.y - q.y)) * (0.6 + k), g = ctx.createRadialGradient(q.x, q.y, 1, q.x, q.y, r); g.addColorStop(0, `rgb(255 240 190 / ${(1 - k) * 100}%)`); g.addColorStop(0.35, `rgb(255 140 50 / ${(1 - k) * 80}%)`); g.addColorStop(1, 'rgb(60 50 45 / 0%)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fill();
    }
    for (const s of living) {
      const p = at(s, s.kind === 'tank' ? 7 : 5);
      if (!p) continue;
      if (t.elapsed - s.firingAt < 0.4 && Math.random() < 0.6) {
        // Trazadoras hacia el enemigo más próximo
        const foe = living.filter(o => o.side !== s.side).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0], q = foe && at(foe, 2), from = at(s, 2);
        if (q && from) { const k = Math.random() * 0.7; ctx.strokeStyle = '#ffe39a'; ctx.lineWidth = s.kind === 'tank' ? 3 : 1.5; ctx.beginPath(); ctx.moveTo(from.x + (q.x - from.x) * k, from.y + (q.y - from.y) * k); ctx.lineTo(from.x + (q.x - from.x) * (k + 0.25), from.y + (q.y - from.y) * (k + 0.25)); ctx.stroke(); }
      }
      if (s.kind === 'vip') this.overlay.label(s.held ? 'Persona retenida' : 'A salvo fuera de la ciudad', p.x + 16, p.y + 2);
      else if ((s.flee ?? 0) > t.elapsed) this.overlay.label('Huyen', p.x + 16, p.y + 2);
      if (this.selected.has(s.id)) { const g = at(s, 0)!; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(g.x, g.y, 18, 10, 0, 0, 7); ctx.stroke(); }
      ctx.fillStyle = 'rgb(0 0 0 / 65%)'; ctx.fillRect(p.x - 14, p.y - 6, 28, 5);
      ctx.fillStyle = colorOf(v, s.side); ctx.fillRect(p.x - 13, p.y - 5, (26 * s.hp) / SQUAD_HP[s.kind], 3);
    }
    if (t.rain) { const w = this.canvas.clientWidth, h = this.canvas.clientHeight, k = performance.now(); ctx.strokeStyle = 'rgb(200 215 235 / 26%)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 420; i++) { const x = (hash(i) * 1.2 * w + k * 0.06) % (w * 1.1), y = (hash(i + 900) * h + k * (0.9 + hash(i + 50) * 0.5)) % h; ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 15 + hash(i) * 12); } ctx.stroke(); }
    if (this.box) { const b = this.box; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  }

  private pointer: { x: number; y: number } | null = null;
  /** Casilla bajo un punto de la pantalla. */
  private cell(px: number, py: number): { x: number; y: number } | null {
    const c = this.canvas, e = this.scene.getEngine(), ray = this.scene.createPickingRay((px / c.clientWidth) * e.getRenderWidth(), (py / c.clientHeight) * e.getRenderHeight(), Matrix.Identity(), this.camera), k = -ray.origin.y / ray.direction.y;
    return k > 0 ? { x: Math.floor((ray.origin.x + ray.direction.x * k) / CELL), y: Math.floor((ray.origin.z + ray.direction.z * k) / CELL) } : null;
  }

  private bind(v: View): void {
    const c = this.canvas, o = { signal: this.abort.signal }, you = v.you;
    let down = { x: 0, y: 0 };
    const mine = () => this.t.squads.filter(s => s.side === you && s.hp > 0 && this.puppets.has(s.id));
    const screen = (s: Squad) => { const p = this.puppets.get(s.id)!; return this.toScreen(this.world(p.x, p.y, 2)); };
    c.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY };
      if (e.shiftKey && e.button === 0) { this.box = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY }; this.camera.detachControl(); }
    }, o);
    c.addEventListener('pointermove', e => { this.pointer = { x: e.clientX, y: e.clientY }; if (this.box) { this.box.x1 = e.clientX; this.box.y1 = e.clientY; } }, o);
    c.addEventListener('pointerup', e => {
      const b = this.box;
      if (b) {
        this.box = null; this.camera.attachControl(true, false, 1); this.selected.clear();
        for (const s of mine()) { const p = screen(s); if (p && p.x >= Math.min(b.x0, b.x1) && p.x <= Math.max(b.x0, b.x1) && p.y >= Math.min(b.y0, b.y1) && p.y <= Math.max(b.y0, b.y1)) this.selected.add(s.id); }
        return;
      }
      if (e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      if (this.aim) { const g = this.cell(e.clientX, e.clientY); if (g) send('support', { kind: this.aim, ...g }); this.aim = null; app.render(); return; }
      const hit = mine().map(s => ({ s, p: screen(s) })).filter(x => x.p && Math.hypot(x.p.x - e.clientX, x.p.y - e.clientY) < 24)[0];
      if (!e.ctrlKey) this.selected.clear();
      if (hit) this.selected.add(hit.s.id);
    }, o);
    c.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (this.aim) { this.aim = null; app.render(); return; }
      const g = this.cell(e.clientX, e.clientY);
      if (g) this.order(g.x, g.y);
    }, o);
  }

  /** Sin selección, la orden vale para todos los pelotones. */
  order(x: number, y: number): void {
    const all = this.t.squads.filter(s => s.side === app.view!.you && s.hp > 0).map(s => s.id);
    send('squads', { ids: this.selected.size ? [...this.selected] : all, x, y });
  }

  dispose(): void { this.abort.abort(); this.camera.detachControl(); this.scene.dispose(); }
}
