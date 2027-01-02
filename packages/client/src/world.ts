import '@babylonjs/core/Materials/Textures/Loaders/index';
import '@babylonjs/core/Materials/standardMaterial';
import '@babylonjs/core/Culling/ray';
import { Atmosphere } from '@babylonjs/addons/atmosphere/atmosphere';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { Scene } from '@babylonjs/core/scene';
import { prefs } from './prefs.ts';
import {
  BODIES, EARTH_RADIUS, hasView, length, MOON_RADIUS, normalize, sub, SUN_RADIUS, toVector, type Basis, type Celestial, type CountryShape, type Vec3,
} from '@worldwar/sim';
import { EarthDetailPlugin, SunsetPlugin } from './earthDetail.ts';
import { Aurora } from './aurora.ts';
import { EclipsePlugin } from './eclipse.ts';
import { Ground } from './ground.ts';
import { NightLightsPlugin } from './nightLights.ts';

const SKY_GROUP = 0;
const WORLD_GROUP = 1;
const CLOUD_ALTITUDE = 9_000;
const BORDER_ALTITUDE = 4_000;
const OWNER_ALTITUDE = 2_500;
const OWNER_SIZE = 4096;
/** Más allá, la Tierra es un punto y el cálculo de su atmósfera pierde precisión. */
const ATMOSPHERE_RANGE = 5e9;
const PLANET_SIZE: Record<string, number> = { mercury: 2_439_700, venus: 6_051_800, mars: 3_389_500, jupiter: 69_911_000, saturn: 58_232_000, uranus: 25_362_000, neptune: 24_622_000 };
/** Cuerpos sin gravedad bastante para ser redondos: proporción real de sus ejes y rugosidad del contorno. */
const IRREGULAR: Record<string, [number, number, number, number]> = { phobos: [1.18, 0.82, 1, 0.05], deimos: [1.2, 0.82, 0.98, 0.04], encke: [1.5, 0.78, 0.9, 0.09], eros: [2.04, 0.66, 0.66, 0.1], bennu: [1, 0.92, 1, 0.03], apophis: [1.45, 0.8, 0.85, 0.07], psyche: [1.25, 0.77, 1.04, 0.07], vesta: [1.09, 0.85, 1.06, 0.015], miranda: [1.01, 0.99, 1, 0.006] };
/** Tamaño aparente (radio / distancia) a partir del cual se carga la textura y se dibuja el cuerpo. */
const SEEN = 0.0006;
const SATURN_RINGS = [74_500_000, 140_220_000] as const;
const SUN_INTENSITY = Math.PI;

const vec = (v: Vec3) => new Vector3(v.x, v.y, v.z);

/** Esfera equirrectangular con el convenio de ejes de sim. `sky` refleja la textura para verla desde dentro. */
function globe(name: string, scene: Scene, radius: number, segments: number, sky = false): Mesh {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const cols = segments * 2;
  for (let i = 0; i <= segments; i++) {
    const lat = -90 + (180 * i) / segments;
    for (let j = 0; j <= cols; j++) {
      const lon = -180 + (360 * j) / cols;
      const n = toVector({ lat, lon });
      positions.push(n.x * radius, n.y * radius, n.z * radius);
      normals.push(n.x, n.y, n.z);
      uvs.push(sky ? 0.5 - lon / 360 : 0.5 + lon / 360, i / segments);
      if (i < segments && j < cols) {
        const a = i * (cols + 1) + j, b = a + cols + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const data = new VertexData();
  Object.assign(data, { positions, normals, uvs, indices });
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.rotationQuaternion = new Quaternion();
  mesh.isPickable = false;
  mesh.renderingGroupId = WORLD_GROUP;
  return mesh;
}

/** Ruido fractal en el espacio: sin costuras ni deformación en los polos. */
const lattice = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function fbm(x: number, y: number, z: number, octaves: number): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t: number) => t * t * (3 - 2 * t), a = e(x - i), b = e(y - j), c = e(z - k), m = (p: number, q: number, t: number) => p + (q - p) * t;
    const plane = (w: number) => m(m(lattice(i, j, w), lattice(i + 1, j, w), a), m(lattice(i, j + 1, w), lattice(i + 1, j + 1, w), a), b);
    sum += m(plane(k), plane(k + 1), c) * amp; total += amp; amp *= 0.5; x = x * 2.03 + 17; y = y * 2.03 + 31; z = z * 2.03 + 47;
  }
  return sum / total;
}

/** Deforma una esfera con sus ejes reales y unos bultos suaves, y recalcula las normales. */
function sculpt(mesh: Mesh, [a, b, c, rough]: [number, number, number, number]): void {
  const p = mesh.getVerticesData('position')!, normals: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const r = Math.hypot(p[i]!, p[i + 1]!, p[i + 2]!), x = p[i]! / r, y = p[i + 1]! / r, z = p[i + 2]! / r;
    const bump = 1 + rough * (Math.sin(3.1 * x + 1.3) * Math.cos(2.7 * y - 0.4) + Math.sin(4.3 * z + 2.1 * x) * 0.7 + Math.sin(7.9 * y + 5.2 * z) * 0.35 + Math.sin(11 * x - 9 * z) * 0.2);
    p[i] = x * r * a * bump; p[i + 1] = y * r * b * bump; p[i + 2] = z * r * c * bump;
  }
  VertexData.ComputeNormals(p, mesh.getIndices()!, normals);
  // El signo depende del orden de los triángulos: se orienta hacia fuera
  const out = normals[0]! * p[0]! + normals[1]! * p[1]! + normals[2]! * p[2]! < 0 ? -1 : 1;
  mesh.setVerticesData('position', p); mesh.setVerticesData('normal', normals.map(n => n * out));
}

function saturnRing(scene: Scene, map: Texture): Mesh {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [], n = 180;
  for (let i = 0; i <= n; i++) for (const k of [0, 1] as const) {
    const a = (i / n) * Math.PI * 2, r = SATURN_RINGS[k];
    positions.push(r * Math.cos(a), 0, r * Math.sin(a)); uvs.push(k, 0.5);
    if (i < n && k === 0) { const b = i * 2; indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const data = new VertexData(), mesh = new Mesh('ring', scene), m = new StandardMaterial('ring', scene);
  Object.assign(data, { positions, uvs, indices });
  data.applyToMesh(mesh);
  map.hasAlpha = true;
  m.disableLighting = true; m.backFaceCulling = false; m.emissiveTexture = map; m.opacityTexture = map;
  mesh.material = m; mesh.rotationQuaternion = new Quaternion(); mesh.isPickable = false; mesh.renderingGroupId = WORLD_GROUP;
  return mesh;
}

function orient(mesh: Mesh, b: Basis): void {
  Quaternion.RotationQuaternionFromAxisToRef(vec(b.x), vec(b.y), vec(b.z), mesh.rotationQuaternion!);
}

/** Parte los tramos largos para que la línea siga la curvatura. */
function ringPoints(ring: number[], altitude: number): Vector3[] {
  const out: Vector3[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const lon = ring[i]!, lat = ring[i + 1]!;
    if (i > 0) {
      const pLon = ring[i - 2]!, pLat = ring[i - 1]!;
      const steps = Math.ceil(Math.max(Math.abs(lon - pLon), Math.abs(lat - pLat)));
      for (let k = 1; k < steps; k++)
        out.push(vec(toVector({ lat: pLat + ((lat - pLat) * k) / steps, lon: pLon + ((lon - pLon) * k) / steps }, EARTH_RADIUS + altitude)));
    }
    out.push(vec(toVector({ lat, lon }, EARTH_RADIUS + altitude)));
  }
  return out;
}

export class World {
  readonly scene: Scene;
  private readonly sunLight: DirectionalLight;
  private readonly moon: Mesh;
  private readonly sun: Mesh;
  private readonly stars: Mesh;
  private readonly cityLights: NightLightsPlugin;
  private readonly grid: DynamicTexture;
  private readonly aurora: Aurora;
  private readonly shadows: { onEarth: EclipsePlugin[]; onMoon: EclipsePlugin };
  private readonly planets: Record<string, Mesh> = {};
  private readonly unloaded = new Set<string>();
  private readonly texture: (file: string, linear?: boolean) => Texture;
  private readonly ring: Mesh;
  private readonly owners: DynamicTexture;
  private atmosphere: Atmosphere | null = null;
  private readonly cover: Texture;
  private readonly detail: EarthDetailPlugin;
  private readonly sunset: SunsetPlugin;
  readonly ground: Ground;
  private readonly shell: Mesh;
  private borders: LinesMesh | null = null;
  private highlight: LinesMesh | null = null;

  constructor(private readonly engine: AbstractEngine) {
    const scene = (this.scene = new Scene(engine));
    scene.clearColor = new Color4(0, 0, 0, 1);
    scene.skipPointerMovePicking = true;
    scene.ambientColor = Color3.Black();

    this.sunLight = new DirectionalLight('sun', new Vector3(-1, 0, 0), scene);
    this.sunLight.intensity = SUN_INTENSITY;

    const texture = (file: string, linear = false) => {
      const t = new Texture(`${import.meta.env.BASE_URL}tiles/${file}.webp`, scene);
      t.gammaSpace = !linear;
      t.anisotropicFilteringLevel = 8;
      t.wrapV = Texture.CLAMP_ADDRESSMODE;
      return t;
    };

    this.texture = texture;

    // El orden importa: la atmósfera solo actúa por píxel en los materiales creados después de ella
    this.moon = globe('moon', scene, MOON_RADIUS, 192);
    const regolith = new PBRMaterial('regolith', scene);
    regolith.albedoTexture = texture('moon_color');
    regolith.bumpTexture = texture('moon_normal', true);
    // El mapa codifica (este, norte); la base tangente de Babylon va al revés
    regolith.invertNormalMapX = true;
    regolith.invertNormalMapY = true;
    regolith.albedoColor = new Color3(1.7, 1.7, 1.7); // el albedo real (0,12) queda demasiado oscuro junto a la Tierra
    regolith.metallic = 0;
    regolith.roughness = 1;
    regolith.environmentIntensity = 0; // la atmósfera se publica como luz de entorno y aquí no hay aire
    // Luz cenicienta: la que la Tierra refleja sobre la cara nocturna
    regolith.emissiveTexture = regolith.albedoTexture;
    regolith.emissiveColor = new Color3(0.05, 0.055, 0.065);
    this.moon.material = regolith;
    const onMoon = new EclipsePlugin(regolith, [0.16, 0.035, 0.014]);

    for (const [id, b] of Object.entries(BODIES)) {
      if (!hasView(id) || id === 'moon') continue;
      const mesh = (this.planets[id] = globe(id, scene, PLANET_SIZE[id] ?? b.radius! * 1000, 64));
      if (IRREGULAR[id]) sculpt(mesh, IRREGULAR[id]);
      const m = new PBRMaterial(id, scene);
      m.metallic = 0; m.roughness = 1; m.environmentIntensity = 0;
      m.emissiveColor = new Color3(0.02, 0.02, 0.02);
      mesh.material = m;
      // La textura se pide al acercarse: con casi 40 mundos no conviene descargarlas todas al entrar
      mesh.setEnabled(false); this.unloaded.add(id);
    }
    this.ring = saturnRing(scene, texture('saturn_ring'));

    if (Atmosphere.IsSupported(engine))
      this.atmosphere = new Atmosphere('atmosphere', scene, [this.sunLight], {
        isLinearSpaceLight: true,
        isLinearSpaceComposition: true,
        // La LUT solo cubre distancias cortas y deja manchas de bruma vista desde órbita
        isAerialPerspectiveLutEnabled: false,
        skyRenderingGroup: WORLD_GROUP,
        aerialPerspectiveRenderingGroup: WORLD_GROUP,
        globeAtmosphereRenderingGroup: WORLD_GROUP,
      });

    const earth = globe('earth', scene, EARTH_RADIUS, 256);
    const ground = new PBRMaterial('ground', scene);
    ground.albedoTexture = texture('earth_day');
    ground.metallicTexture = texture('earth_rough', true);
    ground.useRoughnessFromMetallicTextureAlpha = false;
    ground.useRoughnessFromMetallicTextureGreen = true;
    ground.useMetallnessFromMetallicTextureBlue = true;
    ground.emissiveTexture = texture('earth_night');
    ground.emissiveColor = new Color3(0.8, 0.8, 0.8);
    const cover = texture('clouds', true);
    cover.getAlphaFromRGB = true; this.cover = cover;
    this.detail = new EarthDetailPlugin(ground, cover, (this.ground = new Ground(scene)));
    this.cityLights = new NightLightsPlugin(ground);
    this.grid = new DynamicTexture('powerGrid', { width: 1024, height: 512 }, scene, false);
    this.cityLights.mask = this.grid; this.paintLights([], () => 1);
    ground.specularIntensity = 0.35;
    earth.material = ground;

    this.owners = new DynamicTexture('owners', { width: OWNER_SIZE, height: OWNER_SIZE / 2 }, scene, true);
    this.owners.update(); // hasta el primer volcado la escena no se considera cargada
    this.owners.hasAlpha = true;
    this.owners.anisotropicFilteringLevel = 8;
    const shell = globe('ownersShell', scene, EARTH_RADIUS + OWNER_ALTITUDE, 256), paint = new StandardMaterial('ownersPaint', scene);
    paint.disableLighting = true;
    paint.emissiveTexture = this.owners;
    paint.opacityTexture = this.owners;
    shell.material = paint;
    shell.alphaIndex = 1; this.shell = shell;

    const clouds = globe('clouds', scene, EARTH_RADIUS + CLOUD_ALTITUDE, 256);
    const vapour = new PBRMaterial('vapour', scene);
    vapour.albedoColor = new Color3(0.9, 0.9, 0.9);
    vapour.metallic = 0;
    vapour.roughness = 1;
    vapour.opacityTexture = cover;
    this.sunset = new SunsetPlugin(vapour);
    clouds.material = vapour;
    this.shadows = { onEarth: [new EclipsePlugin(ground, [0.004, 0.005, 0.009]), new EclipsePlugin(vapour, [0.004, 0.005, 0.009])], onMoon };
    this.aurora = new Aurora(scene, WORLD_GROUP);
    clouds.alphaIndex = 5;

    this.sun = globe('sunDisc', scene, SUN_RADIUS, 24);
    const glow = new StandardMaterial('glow', scene);
    glow.disableLighting = true;
    glow.emissiveColor = new Color3(30, 28, 25);
    this.sun.material = glow;

    this.stars = globe('stars', scene, 1e9, 48, true);
    this.stars.infiniteDistance = true;
    this.stars.renderingGroupId = SKY_GROUP;
    const night = new StandardMaterial('night', scene);
    night.disableLighting = true;
    night.disableDepthWrite = true;
    night.backFaceCulling = false;
    night.emissiveTexture = texture('stars');
    night.emissiveTexture.level = 0.6;
    this.stars.material = night;
  }

  /** El posproceso necesita que la cámara ya exista. */
  enablePostProcessing(): void {
    const p = new DefaultRenderingPipeline('final', true, this.scene, this.scene.cameras);
    p.samples = 4;
    p.bloomEnabled = true;
    p.bloomThreshold = 1.2;
    p.bloomWeight = 0.35;
    p.bloomScale = 0.5;
    p.imageProcessing.toneMappingEnabled = true;
    p.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    p.imageProcessing.exposure = 1.1;
  }

  /** `storm`: intensidad de la tormenta solar, de 0 a 1. */
  update(sky: Celestial, camera: Vec3, storm = 0, time = 0): void {
    this.aurora.update(sky.sun, storm, prefs.still, length(camera) < 2e8);
    const size = Math.asin(SUN_RADIUS / length(sky.sun)), cast = (p: EclipsePlugin, on: Vec3, radius: number, by: Vec3, r: number) => { const o = sub(by, on), s = normalize(sub(sky.sun, on)); p.occluder.set(o.x / radius, o.y / radius, o.z / radius, r / radius); p.sun.set(s.x, s.y, s.z, size); };
    for (const p of this.shadows.onEarth) cast(p, { x: 0, y: 0, z: 0 }, EARTH_RADIUS, sky.moon, MOON_RADIUS);
    // La atmósfera agranda un poco la sombra de la Tierra
    cast(this.shadows.onMoon, sky.moon, MOON_RADIUS, { x: 0, y: 0, z: 0 }, EARTH_RADIUS * 1.015);
    const toSun = normalize(sky.sun), altitude = length(camera) - EARTH_RADIUS;
    this.cityLights.toSun.copyFrom(vec(toSun));
    // Las nubes dan una vuelta en unos 40 días de juego, hacia el este, como los vientos de latitudes medias
    const drift = (time / 86_400_000 / 40) % 1; this.cover.uOffset = -drift;
    // De cerca las nubes son manchas sin detalle que taparían el suelo: se aclaran hasta una décima parte
    const veil = 0.1 + 0.9 * Math.max(0, Math.min(1, (altitude - 2e5) / 1e6)); this.sunset.veil.x = veil;
    // Y lo que flota sobre el suelo baja con la cámara, o la perspectiva lo separaría de su sitio
    const float = (m: Mesh | LinesMesh | null, built: number, least: number) => m?.scaling.setAll((EARTH_RADIUS + Math.max(least, Math.min(built, (altitude * built) / 1e6))) / (EARTH_RADIUS + built));
    float(this.shell, OWNER_ALTITUDE, 400); float(this.borders, BORDER_ALTITUDE, 800); float(this.highlight, BORDER_ALTITUDE * 2, 1200);
    this.detail.flow.set(-drift, prefs.still ? 0 : (performance.now() / 4000) % 1000, Math.max(0, Math.min(1, (1.1e7 - altitude) / 3e6)), veil);
    this.detail.sun.set(toSun.x, toSun.y, toSun.z, Math.max(0, Math.min(1, (4e6 - altitude) / 2.8e6)));
    this.sunset.sun.copyFrom(this.detail.sun);
    // Una sola luz solar: apunta según el cuerpo que se está viendo, porque cada planeta tiene el Sol en otra dirección
    let near = sky.bodies.earth!, best = Infinity;
    for (const b of Object.values(sky.bodies)) { const d = length(sub(b.pos, camera)) - b.radius; if (d < best) { best = d; near = b; } }
    this.sunLight.direction.copyFrom(vec(normalize(sub(near.pos, sky.sun))));
    this.atmosphere?.setEnabled(length(camera) < ATMOSPHERE_RANGE);
    for (const [id, mesh] of Object.entries(this.planets)) {
      const b = sky.bodies[id]!, seen = b.radius / length(sub(b.pos, camera)) > SEEN;
      mesh.setEnabled(seen);
      if (!seen) continue;
      if (this.unloaded.delete(id)) { const m = mesh.material as PBRMaterial; m.emissiveTexture = m.albedoTexture = this.texture(id); }
      mesh.position.copyFrom(vec(b.pos)); orient(mesh, b.basis);
    }
    this.ring.setEnabled(this.planets.saturn!.isEnabled());
    this.ring.position.copyFrom(this.planets.saturn!.position);
    this.ring.rotationQuaternion!.copyFrom(this.planets.saturn!.rotationQuaternion!);
    this.moon.position.copyFrom(vec(sky.moon));
    orient(this.moon, sky.moonBasis);
    this.sun.position.copyFrom(vec(sky.sun));
    orient(this.stars, sky.starBasis);
  }

  private marsStage = 0;
  /** Repinta Marte según la etapa de su transformación: hielo que mengua, mares en las cuencas reales y vegetación a su orilla. */
  async terraform(stage: number): Promise<void> {
    if (stage === this.marsStage || this.unloaded.has('mars')) return;
    this.marsStage = stage;
    const img = new Image(); img.src = `${import.meta.env.BASE_URL}tiles/mars.webp`; await img.decode();
    const w = 1536, h = 768, t = new DynamicTexture('marsAlive', { width: w, height: h }, this.scene, true), x = t.getContext() as unknown as CanvasRenderingContext2D;
    x.drawImage(img, 0, 0, w, h);
    const data = x.getImageData(0, 0, w, h), d = data.data;
    // Cuencas reales: [lat, lon, radio en grados, profundidad]
    const basins = [[-42, 70, 21, 1.3], [-50, -43, 13, 1], [13, 88, 15, 1], [25, 117, 20, 0.7], [47, -25, 30, 0.9], [-9, -62, 7, 0.8], [-10, -45, 7, 0.7]];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const lat = 90 - ((j + 0.5) * 180) / h, lon = ((i + 0.5) * 360) / w - 180, k = (j * w + i) * 4, c = Math.cos((lat * Math.PI) / 180), u = toVector({ lat, lon });
      const rough = (fbm(u.x * 5, u.y * 5, u.z * 5, 5) - 0.5) * 0.5 + (d[k]! - 150) / 1800;
      let deep = (lat - 48) / 30;
      for (const [a, o, r, p] of basins as [number, number, number, number][]) { const dl = ((lon - o + 540) % 360) - 180, q = 1 - Math.hypot(lat - a, dl * c) / r; if (q > 0) deep = Math.max(deep, q * p); }
      deep += rough - 0.12;
      const mix = (r: number, g: number, b: number, m: number) => { d[k] = d[k]! * (1 - m) + r * m; d[k + 1] = d[k + 1]! * (1 - m) + g * m; d[k + 2] = d[k + 2]! * (1 - m) + b * m; };
      if (stage >= 3 && deep > 0) { const q = Math.min(1, deep * 2.2); mix(28 - 14 * q, 92 - 42 * q, 128 - 20 * q, 0.93); }
      else if (stage >= 4 && Math.abs(lat) < 68) mix(62, 92, 44, Math.max(0, Math.min(0.8, 0.95 + deep * 1.5 + rough * 2)));
      if (stage < 3 && Math.abs(lat) + rough * 60 > 76 + stage * 4) mix(235, 238, 242, 0.8);
      if (stage >= 2) { const warp = fbm(u.x * 2 + 9, u.y * 2, u.z * 2, 2) * 2.5, cloud = fbm(u.x * 4 + warp, u.y * 9 - warp, u.z * 4 + warp, 5) - 0.54; if (cloud > 0) mix(240, 240, 240, Math.min(0.85, cloud * 5)); }
    }
    x.putImageData(data, 0, 0); t.update(); t.anisotropicFilteringLevel = 8;
    const m = this.planets.mars!.material as PBRMaterial; m.emissiveTexture = m.albedoTexture = t;
  }

  showBorders(countries: readonly CountryShape[]): void {
    this.borders = this.lines('borders', countries, new Color3(0.75, 0.85, 1), 0.13, BORDER_ALTITUDE);
  }

  /** Colorea cada país según su dueño. */
  paintOwners(countries: readonly CountryShape[], style: (id: string) => string | null): void {
    this.fill(this.owners, OWNER_SIZE, countries, style);
  }

  /** Atenúa las luces nocturnas de los países sin suministro: 1 es lo normal y 0, a oscuras. */
  paintLights(countries: readonly CountryShape[], level: (id: string) => number): void {
    this.fill(this.grid, 1024, countries, id => { const k = Math.round(level(id) * 255); return k >= 255 ? null : `rgb(${k} ${k} ${k})`; }, '#fff');
  }

  private fill(target: DynamicTexture, w: number, countries: readonly CountryShape[], style: (id: string) => string | null, ground?: string): void {
    const x = target.getContext() as unknown as CanvasRenderingContext2D, h = w / 2;
    x.clearRect(0, 0, w, h);
    if (ground) { x.fillStyle = ground; x.fillRect(0, 0, w, h); }
    for (const c of countries) {
      const fill = style(c.id);
      if (!fill) continue;
      x.fillStyle = fill;
      x.beginPath();
      for (const ring of c.polygons.flat()) for (let i = 0; i < ring.length; i += 2) {
        const px = ((ring[i]! + 180) / 360) * w, py = ((90 - ring[i + 1]!) / 180) * h;
        i ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      x.fill('evenodd');
    }
    target.update();
  }

  select(country: CountryShape | null): void {
    this.highlight?.dispose(false, true);
    this.highlight = country && this.lines('selected', [country], new Color3(1, 0.8, 0.25), 1, BORDER_ALTITUDE * 2);
  }

  private lines(name: string, countries: readonly CountryShape[], color: Color3, alpha: number, altitude: number): LinesMesh {
    const lines = countries.flatMap(c => c.polygons.flatMap(p => p.map(r => ringPoints(r, altitude))));
    const mesh = CreateLineSystem(name, { lines }, this.scene);
    mesh.color = color;
    mesh.alpha = alpha;
    mesh.isPickable = false;
    mesh.renderingGroupId = WORLD_GROUP;
    mesh.alphaIndex = 10;
    return mesh;
  }

  get engineName(): string { return this.engine.isWebGPU ? 'WebGPU' : 'WebGL2'; }
}
