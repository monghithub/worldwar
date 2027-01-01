import type { FlagSpec } from '@worldwar/sim';
import { prefs } from './prefs.ts';
import { flagKey, paintFlag } from './flagArt.ts';

const NX = 21, NY = 16, WIDTH = 4 / 3, HEIGHT = 1;
const STEP = 1 / 60, ITERATIONS = 4;

/** Paño simulado: masas unidas por hilos que no estiran, con gravedad y viento racheado (integración de Verlet). */
class Cloth {
  readonly pos = new Float32Array(NX * NY * 3);
  private readonly prev: Float32Array;
  private readonly ends: Int32Array;
  private readonly rest: Float32Array;
  private readonly stiff: Float32Array;
  /** Cuánto cede cada extremo del hilo: nada si está cosido al mástil. */
  private readonly give: Float32Array;
  private time = Math.random() * 100;
  private left = 0;

  constructor() {
    const links: [number, number, number, number][] = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = (j * NX + i) * 3;
      this.pos[k] = (i / (NX - 1)) * WIDTH; this.pos[k + 1] = (0.5 - j / (NY - 1)) * HEIGHT; this.pos[k + 2] = 0.03 * Math.sin(i * 0.6);
      const link = (di: number, dj: number, stiff: number) => {
        if (i + di >= NX || i + di < 0 || j + dj >= NY) return;
        links.push([k, ((j + dj) * NX + i + di) * 3, Math.hypot((di / (NX - 1)) * WIDTH, (dj / (NY - 1)) * HEIGHT), stiff]);
      };
      link(1, 0, 1); link(0, 1, 1); link(1, 1, 0.35); link(-1, 1, 0.35); link(2, 0, 0.12); link(0, 2, 0.12);
    }
    this.ends = new Int32Array(links.flatMap(l => [l[0], l[1]])); this.rest = new Float32Array(links.map(l => l[2])); this.stiff = new Float32Array(links.map(l => l[3]));
    this.give = new Float32Array(links.flatMap(([a, b]) => { const pa = a % (NX * 3) === 0, pb = b % (NX * 3) === 0; return pa && pb ? [0, 0] : pa ? [0, 1] : pb ? [1, 0] : [0.5, 0.5]; }));
    this.prev = this.pos.slice();
    for (let i = 0; i < 120; i++) this.step();
  }

  advance(dt: number): void { this.left = Math.min(this.left + dt, 0.05); while (this.left >= STEP) { this.step(); this.left -= STEP; } }

  private step(): void {
    const { pos, prev } = this, t = (this.time += STEP);
    const gust = 5.4 + 1.5 * Math.sin(t * 0.7) + 0.9 * Math.sin(t * 1.9 + 1);
    for (let j = 0; j < NY; j++) for (let i = 1; i < NX; i++) {
      const k = (j * NX + i) * 3, l = k - 3, r = i < NX - 1 ? k + 3 : k, u = j > 0 ? k - NX * 3 : k, d = j < NY - 1 ? k + NX * 3 : k;
      const ax = pos[r]! - pos[l]!, ay = pos[r + 1]! - pos[l + 1]!, az = pos[r + 2]! - pos[l + 2]!, bx = pos[u]! - pos[d]!, by = pos[u + 1]! - pos[d + 1]!, bz = pos[u + 2]! - pos[d + 2]!;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= len; ny /= len; nz /= len;
      const vx = (pos[k]! - prev[k]!) / STEP, vy = (pos[k + 1]! - prev[k + 1]!) / STEP, vz = (pos[k + 2]! - prev[k + 2]!) / STEP;
      // Remolinos que viajan con el viento a lo largo del paño
      const phase = pos[k]! * 5.5 - t * 7.5, swirl = 1.9 * Math.sin(phase + pos[k + 1]! * 1.6) + 0.9 * Math.sin(phase * 1.9 + pos[k + 1]! * 3.1 + 2);
      const wx = gust - vx, wy = 0.35 * Math.sin(phase * 0.6) - vy, wz = swirl - vz, push = (wx * nx + wy * ny + wz * nz) * 5.5;
      const fx = nx * push + wx * 0.55, fy = ny * push + wy * 0.3 - 5.5, fz = nz * push + wz * 0.3;
      const x = pos[k]!, y = pos[k + 1]!, z = pos[k + 2]!, h = STEP * STEP;
      pos[k] = x + (x - prev[k]!) * 0.988 + fx * h; pos[k + 1] = y + (y - prev[k + 1]!) * 0.988 + fy * h; pos[k + 2] = z + (z - prev[k + 2]!) * 0.988 + fz * h;
      prev[k] = x; prev[k + 1] = y; prev[k + 2] = z;
    }
    const { ends, give, rest: rests, stiff: stiffs } = this;
    for (let n = 0; n < ITERATIONS; n++) for (let l = 0; l < rests.length; l++) {
      const a = ends[2 * l]!, b = ends[2 * l + 1]!, rest = rests[l]!, stiff = stiffs[l]!;
      const dx = pos[b]! - pos[a]!, dy = pos[b + 1]! - pos[a + 1]!, dz = pos[b + 2]! - pos[a + 2]!, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const q = ((d - rest) / d) * stiff, qa = q * give[2 * l]!, qb = q * give[2 * l + 1]!;
      pos[a]! += dx * qa; pos[a + 1]! += dy * qa; pos[a + 2]! += dz * qa;
      pos[b]! -= dx * qb; pos[b + 1]! -= dy * qb; pos[b + 2]! -= dz * qb;
    }
  }

  normals(out: Float32Array): void {
    const p = this.pos;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = (j * NX + i) * 3, l = i > 0 ? k - 3 : k, r = i < NX - 1 ? k + 3 : k, u = j > 0 ? k - NX * 3 : k, d = j < NY - 1 ? k + NX * 3 : k;
      const ax = p[r]! - p[l]!, ay = p[r + 1]! - p[l + 1]!, az = p[r + 2]! - p[l + 2]!, bx = p[u]! - p[d]!, by = p[u + 1]! - p[d + 1]!, bz = p[u + 2]! - p[d + 2]!;
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, len = Math.hypot(nx, ny, nz) || 1;
      out[k] = nx / len; out[k + 1] = ny / len; out[k + 2] = nz / len;
    }
  }
}

const VERTEX = `#version 300 es
in vec3 position; in vec3 normal; in vec2 uv; out vec3 vn; out vec2 vuv; out vec3 vp;
void main() { vn = normal; vuv = uv; vp = position;
  float w = 1.0 - position.z * 0.22;
  gl_Position = vec4((position.x - 0.7) * 1.28, position.y * 1.36 + 0.15, -position.z * 0.3, w); }`;
const FRAGMENT = `#version 300 es
precision highp float; in vec3 vn; in vec2 vuv; in vec3 vp; uniform sampler2D cloth; out vec4 color;
void main() {
  vec3 n = normalize(vn); if (!gl_FrontFacing) n = -n; if (n.z < 0.0) n = -n;
  // Trama del tejido
  vec2 w = vuv * vec2(420.0, 315.0); float fade = clamp(1.5 - max(fwidth(w.x), fwidth(w.y)), 0.0, 1.0);
  n = normalize(n + vec3(sin(w.x * 3.14159), sin(w.y * 3.14159), 0.0) * 0.05 * fade);
  vec3 L = normalize(vec3(-0.45, 0.65, 0.75)), H = normalize(L + vec3(0.0, 0.0, 1.0));
  vec3 base = pow(texture(cloth, vuv).rgb, vec3(2.2));
  float lit = max(dot(n, L), 0.0), through = max(dot(-n, L), 0.0) * 0.35 + 0.10;
  float sheen = pow(max(dot(n, H), 0.0), 26.0) * 0.12 + pow(1.0 - n.z, 3.0) * 0.06;
  float hem = smoothstep(0.0, 0.012, vuv.x) * 0.25 + 0.75;
  vec3 c = base * hem * (0.26 * (0.6 + 0.4 * n.y) + 1.02 * lit + through) + sheen;
  color = vec4(pow(c, vec3(1.0 / 2.2)), 1.0); }`;

type Flag = { cloth: Cloth; texture: WebGLTexture; frame: HTMLCanvasElement; ctx: CanvasRenderingContext2D; used: number; drawn: number };

/** Dibuja todas las banderas con un único contexto WebGL y deja cada una en su propio lienzo reutilizable. */
export class FlagStudio {
  private readonly canvas = document.createElement('canvas');
  private readonly gl: WebGL2RenderingContext;
  private readonly flags = new Map<string, Flag>();
  private readonly normal = new Float32Array(NX * NY * 3);
  private readonly buffers: { pos: WebGLBuffer; nor: WebGLBuffer };
  private readonly count: number;

  constructor() {
    this.canvas.width = 480; this.canvas.height = 420;
    const gl = (this.gl = this.canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true })!);
    const program = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s); }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'shader de bandera');
    gl.useProgram(program);
    const attribute = (name: string, size: number, data: Float32Array | null) => {
      const b = gl.createBuffer(), at = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
      return b;
    };
    const uv = new Float32Array(NX * NY * 2), index: number[] = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      uv.set([i / (NX - 1), j / (NY - 1)], (j * NX + i) * 2);
      if (i < NX - 1 && j < NY - 1) { const a = j * NX + i; index.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1); }
    }
    this.buffers = { pos: attribute('position', 3, null), nor: attribute('normal', 3, null) };
    attribute('uv', 2, uv);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW);
    this.count = index.length;
    gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Fotograma actual de una bandera ondeando. El mástil queda en el borde izquierdo. */
  frame(spec: FlagSpec): HTMLCanvasElement {
    const key = flagKey(spec), now = performance.now();
    let f = this.flags.get(key);
    if (!f) {
      const gl = this.gl, texture = gl.createTexture(), frame = document.createElement('canvas');
      frame.width = this.canvas.width; frame.height = this.canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 205, 212, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      this.flags.set(key, (f = { cloth: new Cloth(), texture, frame, ctx: frame.getContext('2d')!, used: now, drawn: 0 }));
      void paintFlag(spec).then(c => {
        gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      });
      // El editor crea una bandera por cada cambio: se sueltan las que ya no se usan
      for (const [k, old] of this.flags) if (k !== key && now - old.used > 5000) { gl.deleteTexture(old.texture); this.flags.delete(k); }
    }
    f.used = now;
    if (now - f.drawn < (prefs.still ? 2000 : 15)) return f.frame;
    f.cloth.advance(f.drawn ? (now - f.drawn) / 1000 : STEP);
    f.drawn = now;
    const gl = this.gl;
    f.cloth.normals(this.normal);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.pos); gl.bufferData(gl.ARRAY_BUFFER, f.cloth.pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.nor); gl.bufferData(gl.ARRAY_BUFFER, this.normal, gl.DYNAMIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, f.texture);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    const { ctx, frame } = f, w = frame.width, h = frame.height;
    ctx.clearRect(0, 0, w, h);
    const pole = ctx.createLinearGradient(w * 0.03, 0, w * 0.055, 0);
    pole.addColorStop(0, '#6f7780'); pole.addColorStop(0.4, '#f2f5f8'); pole.addColorStop(1, '#5a626b');
    ctx.fillStyle = pole; ctx.fillRect(w * 0.03, h * 0.05, w * 0.025, h * 0.95);
    ctx.beginPath(); ctx.arc(w * 0.0425, h * 0.045, w * 0.022, 0, 7); ctx.fillStyle = '#d6b45a'; ctx.fill();
    ctx.drawImage(this.canvas, 0, 0);
    return frame;
  }
}
