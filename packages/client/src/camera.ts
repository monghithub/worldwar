import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import {
  add, alongGreatCircle, cross, dot, length, normalize, scale, sub, toLatLon, toVector,
  type Basis, type Celestial, type LatLon, type Vec3,
} from '@worldwar/sim';

/** Identificador de un cuerpo de `Celestial.bodies`. */
export type Focus = string;
/** Más cerca no hay detalle. En la Tierra baja a CLOSE_ALTITUDE cuando hay teselas del suelo (ground.ts). */
export const CLOSE_ALTITUDE = 150_000;
export const MIN_ALTITUDE: Record<string, number> = { earth: 500_000, moon: 120_000 };
const MAX_ALTITUDE = 1.2e13;
import { prefs } from './prefs.ts';

const FLIGHT_MS = 6000;
const PAN_MS = 1100;
const FLIGHT_SHARPNESS = 5;
const EARTH_BASIS: Basis = { x: { x: 1, y: 0, z: 0 }, y: { x: 0, y: 1, z: 0 }, z: { x: 0, y: 0, z: 1 } };

type View = { position: Vec3; rotation: Quaternion };
export type ScreenPoint = { x: number; y: number };

const vec = (v: Vec3) => new Vector3(v.x, v.y, v.z);
const fromBasis = (b: Basis, v: Vec3) => add(add(scale(b.x, v.x), scale(b.y, v.y)), scale(b.z, v.z));
const toBasis = (b: Basis, v: Vec3): Vec3 => ({ x: dot(v, b.x), y: dot(v, b.y), z: dot(v, b.z) });

/** Cámara orbital en 64 bits alrededor de cualquier cuerpo, con vuelo continuo entre ellos. */
export class OrbitCamera {
  readonly camera: TargetCamera;
  focus: Focus = 'earth';
  altitude = 19_000_000;
  position: Vec3 = { x: 0, y: 0, z: 0 };

  private readonly rotation = new Quaternion();
  /** Punto de la superficie que queda debajo. */
  at: LatLon = { lat: 25, lon: 15 };
  private sky!: Celestial;
  private flight: { from: View; start: number } | null = null;
  private pan: { at: LatLon; altitude: number; toAt: LatLon; toAltitude: number; start: number } | null = null;
  private axes: Basis = EARTH_BASIS;
  enabled = true;
  /** Vuelo lento alrededor del cuerpo, en grados por segundo. */
  drift = 0;
  private driftAt = 0;

  constructor(scene: Scene, private readonly canvas: HTMLCanvasElement) {
    this.camera = new TargetCamera('orbit', Vector3.Zero(), scene);
    this.camera.fov = 0.7;
    this.camera.minZ = 1000;
    this.camera.maxZ = 0; // plano lejano infinito: el Sol está a 150 millones de km
    this.camera.rotationQuaternion = this.rotation;
    this.bindInput();
  }

  flyTo(focus: Focus, at: LatLon, altitude: number): void {
    if (focus === this.focus && !this.flight) { this.pan = { at: this.at, altitude: this.altitude, toAt: at, toAltitude: altitude, start: performance.now() }; return; }
    this.pan = null;
    this.flight = { from: { position: this.position, rotation: this.rotation.clone() }, start: performance.now() };
    this.focus = focus;
    this.at = at;
    this.altitude = altitude;
  }

  update(sky: Celestial): void {
    this.sky = sky;
    this.size = { w: this.canvas.clientWidth, h: this.canvas.clientHeight };
    if (this.pan) {
      const p = this.pan, t = Math.min(1, (performance.now() - p.start) / (prefs.still ? 1 : PAN_MS)), e = t * t * (3 - 2 * t);
      this.at = alongGreatCircle(p.at, p.toAt, e);
      this.altitude = p.altitude * (p.toAltitude / p.altitude) ** e;
      if (t >= 1) this.pan = null;
    }
    const t0 = performance.now(), dt = Math.min(0.1, (t0 - this.driftAt) / 1000); this.driftAt = t0;
    if (this.drift && !this.pan && !this.flight) this.at = { lat: this.at.lat, lon: ((this.at.lon + this.drift * dt + 540) % 360) - 180 };
    const goal = this.orbitView();
    let { position, rotation } = goal;
    if (this.flight) {
      const t = Math.min(1, (performance.now() - this.flight.start) / (prefs.still ? 1 : FLIGHT_MS));
      // Arranca y frena despacio junto a los cuerpos y cruza rápido el vacío
      const k = FLIGHT_SHARPNESS;
      const s = t >= 1 ? 1 : 0.5 * (1 + Math.sinh(k * (2 * t - 1)) / Math.sinh(k));
      position = add(this.flight.from.position, scale(sub(goal.position, this.flight.from.position), s));
      rotation = Quaternion.Slerp(this.flight.from.rotation, goal.rotation, t * t * (3 - 2 * t));
      if (t >= 1) this.flight = null;
    }
    this.position = position;
    // Junto a un asteroide de 300 m el plano cercano normal lo cortaría
    this.camera.minZ = Math.min(1000, this.altitude * 0.05);
    this.camera.position.copyFrom(vec(position));
    this.rotation.copyFrom(rotation);
    const local = (x: number, y: number, z: number): Vec3 => {
      const v = new Vector3(x, y, z).applyRotationQuaternion(rotation);
      return { x: v.x, y: v.y, z: v.z };
    };
    this.axes = { x: local(1, 0, 0), y: local(0, 1, 0), z: local(0, 0, 1) };
  }

  /** Tamaño del lienzo, leído una vez por fotograma: pedirlo en cada punto obliga al navegador a rehacer la maquetación. */
  private size = { w: 1, h: 1 };

  /** Proyección en doble precisión; null si queda detrás de la cámara. */
  project(world: Vec3): ScreenPoint | null {
    const v = toBasis(this.axes, sub(world, this.position));
    if (v.z <= 0) return null;
    const f = this.size.h / 2 / Math.tan(this.camera.fov / 2);
    return { x: this.size.w / 2 + (v.x / v.z) * f, y: this.size.h / 2 - (v.y / v.z) * f };
  }

  /** ¿Tapa este punto la Tierra o el cuerpo que se está viendo? `self`: el cuerpo al que pertenece el punto. */
  hidden(world: Vec3, self = ''): boolean {
    const d = sub(world, this.position), dd = dot(d, d);
    return ['earth', this.focus].some((id, i) => {
      if (id === self || (i && id === 'earth')) return false;
      const { pos, radius } = this.sky.bodies[id]!, from = sub(this.position, pos), t = -dot(from, d) / dd;
      return t > 0 && t < 1 && length(add(from, scale(d, t))) < radius * 0.9999;
    });
  }

  /** Punto del cuerpo enfocado bajo el cursor. */
  pick(p: ScreenPoint): LatLon | null {
    const { pos, basis, radius } = this.sky.bodies[this.focus]!;
    const f = this.size.h / 2 / Math.tan(this.camera.fov / 2);
    const dir = normalize(fromBasis(this.axes, { x: p.x - this.size.w / 2, y: this.size.h / 2 - p.y, z: f }));
    const from = sub(this.position, pos), b = dot(from, dir);
    const disc = b * b - dot(from, from) + radius ** 2;
    const t = -b - Math.sqrt(disc);
    return disc < 0 || t < 0 ? null : toLatLon(toBasis(basis, add(from, scale(dir, t))));
  }

  /** Posición en el mundo de un punto de la superficie de un cuerpo. */
  surface(body: string, at: LatLon, altitude = 0): Vec3 {
    const { pos, basis, radius } = this.sky.bodies[body]!;
    return add(pos, scale(fromBasis(basis, toVector(at)), radius + altitude));
  }

  private orbitView(): View {
    const { pos, basis, radius } = this.sky.bodies[this.focus]!;
    const up = fromBasis(basis, toVector(this.at));
    const position = add(pos, scale(up, radius + this.altitude));
    const forward = scale(up, -1);
    const right = normalize(cross(basis.y, forward));
    return { position, rotation: Quaternion.RotationQuaternionFromAxis(vec(right), vec(cross(forward, right)), vec(forward)) };
  }

  private bindInput(): void {
    const c = this.canvas;
    const pointers = new Map<number, ScreenPoint>();
    c.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.shiftKey || !this.enabled) return;
      this.pan = null;
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    c.addEventListener('pointermove', e => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const before = Math.hypot(last.x - other.x, last.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 0 && after > 0) this.zoom(before / after);
      } else {
        // El punto agarrado sigue al cursor; lejos del planeta se limita el giro
        const perPixel = Math.min(0.35, ((2 * Math.tan(this.camera.fov / 2) * this.altitude) / c.clientHeight / this.sky.bodies[this.focus]!.radius) * (180 / Math.PI));
        const lat = Math.max(-85, Math.min(85, this.at.lat + (e.clientY - last.y) * perPixel));
        const turn = ((e.clientX - last.x) * perPixel) / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
        this.at = { lat, lon: ((this.at.lon - turn + 540) % 360) - 180 };
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const release = (e: PointerEvent) => pointers.delete(e.pointerId);
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', release);
    c.addEventListener('wheel', e => { e.preventDefault(); if (this.enabled) this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  }

  /** Distancia del punto a la cámara. */
  distance(world: Vec3): number { return length(sub(world, this.position)); }

  private zoom(factor: number): void {
    this.pan = null;
    this.altitude = Math.max(MIN_ALTITUDE[this.focus] ?? this.sky.bodies[this.focus]!.radius * 0.3, Math.min(MAX_ALTITUDE, this.altitude * factor));
  }
}
