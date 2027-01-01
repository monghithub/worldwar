import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { dot, EARTH_RADIUS, normalize, offset, scale, toVector, type LatLon, type Vec3 } from '@worldwar/sim';

/** Polos geomagnéticos (dipolo, hacia 2027). */
const POLES: LatLon[] = [{ lat: 80.9, lon: -72.9 }, { lat: -80.9, lon: 107.1 }];
const N = 240, CURTAINS = 4, KM_DEG = 111.2;
const noise = (a: number, t: number, k: number) => Math.sin(a * 3 + t * 0.21 + k) * 0.5 + Math.sin(a * 7 - t * 0.33 + k * 2.1) * 0.3 + Math.sin(a * 17 + t * 0.5 + k * 3.7) * 0.2;

/** Cortinas de luz entre 100 y 320 km de altura, solo donde es de noche. */
export class Aurora {
  private readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly veil: DynamicTexture;
  private next = 0;
  private level = 0;

  constructor(scene: Scene, group: number) {
    const rows = POLES.length * (CURTAINS + 1), count = rows * (N + 1) * 2, uvs: number[] = [], indices: number[] = [];
    this.positions = new Float32Array(count * 3); this.colors = new Float32Array(count * 4);
    for (let r = 0; r < rows; r++) for (let i = 0; i <= N; i++) {
      const flat = r % (CURTAINS + 1) === 0, u = (i / N) * 9 + r * 0.37;
      // Mitad izquierda de la textura: cortina; mitad derecha: resplandor difuso. Por eso v reparte y u corre a lo largo
      uvs.push(u, flat ? 0.52 : 0.02, u, flat ? 0.98 : 0.48);
      if (i < N) { const a = (r * (N + 1) + i) * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const data = new VertexData(); Object.assign(data, { positions: this.positions, colors: this.colors, uvs, indices });
    this.mesh = new Mesh('aurora', scene); data.applyToMesh(this.mesh, true);
    this.veil = new DynamicTexture('auroraVeil', { width: 512, height: 256 }, scene, true); this.paint();
    const m = new StandardMaterial('aurora', scene);
    m.disableLighting = true; m.backFaceCulling = false; m.emissiveTexture = this.veil; m.emissiveColor = Color3.Black(); m.specularColor = Color3.Black(); m.alphaMode = Constants.ALPHA_ADD; m.alpha = 0.99; m.disableDepthWrite = true;
    this.veil.level = 5;
    this.mesh.material = m; this.mesh.isPickable = false; this.mesh.renderingGroupId = group; this.mesh.alphaIndex = 8; this.mesh.alwaysSelectAsActiveMesh = true; this.mesh.hasVertexAlpha = false;
  }

  private paint(): void {
    const x = this.veil.getContext() as unknown as CanvasRenderingContext2D, img = x.createImageData(512, 256), d = img.data;
    for (let i = 0; i < 512; i++) {
      const a = (i / 512) * Math.PI * 2, ray = 0.45 + 0.25 * Math.sin(a * 23 + Math.sin(a * 5) * 3) + 0.18 * Math.sin(a * 61 + Math.sin(a * 9) * 2) + 0.12 * Math.sin(a * 117);
      for (let j = 0; j < 256; j++) {
        // La textura se carga invertida: j = 255 es v = 0
        const v = 1 - j / 255, k = (j * 512 + i) * 4; let r = 0, g = 0, b = 0;
        if (v < 0.5) { const h = v * 2, low = Math.min(1, h * 12), glow = low * Math.exp(-h * 3.2) * Math.max(0.08, ray); r = glow * (20 + 190 * Math.max(0, h - 0.25)); g = glow * 255 * Math.max(0, 1 - h * 1.15); b = glow * (90 + 120 * h); }
        else { const h = Math.abs((v - 0.75) * 4), glow = Math.max(0, 1 - h * h) ** 1.5 * (0.35 + ray * 0.65); g = glow * 92; b = glow * 50; r = glow * 14; }
        const grain = 0.8 + 0.4 * Math.random(); r *= grain; g *= grain; b *= grain;
        d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0); this.veil.update();
  }

  /** `storm`: 0 en calma, 1 en plena tormenta solar, cuando los óvalos se ensanchan hacia el ecuador. */
  update(sun: Vec3, storm: number, still: boolean, visible: boolean): void {
    this.mesh.setEnabled(visible); if (!visible) return;
    const t = performance.now() / 1000; if (t < this.next) return;
    this.next = t + (still ? 2 : 0.1); this.level += (storm - this.level) * 0.08;
    const s = normalize(sun), e = this.level, p = this.positions, c = this.colors, clock = still ? 0 : t; let o = 0;
    for (const pole of POLES) for (let r = 0; r <= CURTAINS; r++) for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, flat = r === 0, ring = 22 + 9 * e, ripple = flat ? 0 : noise(a, clock, r) * (1 + 1.1 * e) + Math.sin(a * 41 + clock * 0.4 + r) * 0.16;
      const near = flat ? ring - 3.2 - 3 * e : ring - 2 + r * 1.05 + ripple, far = flat ? ring + 3.2 + 3 * e : near + 0.75 + 0.5 * e;
      for (const [deg, km] of flat ? [[near, 105], [far, 105]] as const : [[near, 100], [far, 250 + 110 * e]] as const) {
        const u = toVector(offset(pole, deg * KM_DEG, a)), q = scale(u, EARTH_RADIUS + km * 1000), k = o * 3, w = o * 4;
        p[k] = q.x; p[k + 1] = q.y; p[k + 2] = q.z;
        const night = Math.max(0, Math.min(1, (0.02 - dot(u, s)) / 0.2)), pulse = flat ? 1 : Math.max(0.12, 0.6 + noise(a * 1.7, clock * 1.6, r * 1.9) * 0.9), v = night * pulse * (0.3 + 0.7 * e) * (flat ? 0.6 : 1.7);
        c[w] = v * (1 + e); c[w + 1] = v; c[w + 2] = v; c[w + 3] = 1; o++;
      }
    }
    this.mesh.updateVerticesData('position', p); this.mesh.updateVerticesData('color', c);
  }
}
