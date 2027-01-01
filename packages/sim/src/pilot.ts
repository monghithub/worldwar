import { BODIES } from './bodies.ts';
import type { Cost } from './catalog.ts';
import { canAfford, HOUR, own, type Command, type Game } from './engine.ts';
import { nextRandom } from './rng.ts';
import { insight, stationOf } from './spaceops.ts';
import type { GameState, Mission, Player, Site, Slot } from './types.ts';

/**
 * Maniobras a los mandos. El navegador dibuja y el servidor repite lo mismo con estas funciones:
 * lo que llega por la red son mandos, nunca resultados.
 */
type Rover = { seed: number; x: number; y: number; battery: number; at: number; found: number[]; seen: number[] };
type Star = { seed: number; lock: number };
export type Medal = { land?: number; sling?: number; samples?: number };
export type Pilot = { log: [Record<string, Medal>, Record<string, Medal>]; rovers: Record<string, Rover>; rest: Record<string, number>; stars: [Star | null, Star | null]; starAt: [number, number]; planets: [string[], string[]] };
export const freshPilot = (): Pilot => ({ log: [{}, {}], rovers: {}, rest: {}, stars: [null, null], starAt: [0, 0], planets: [[], []] });
const hash = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h | 0; };
const seedOf = (s: Pick<GameState, 'code' | 'startedAt'>, id: string) => hash(`${s.code}${s.startedAt}${id}`);

// ───────── Aterrizaje ─────────
/** Gravedad en la superficie, m/s², y densidad del aire (0 a 1). En los gigantes se acopla a una plataforma flotante. */
const SURFACE: Record<string, [number, number]> = {
  moon: [1.62, 0], mercury: [3.7, 0], venus: [8.87, 1], mars: [3.71, 0.15], jupiter: [24.8, 1], saturn: [10.4, 1], uranus: [8.87, 1], neptune: [11.2, 1], io: [1.8, 0], europa: [1.31, 0], ganymede: [1.43, 0], callisto: [1.24, 0], titan: [1.35, 1], enceladus: [0.113, 0], triton: [0.78, 0], pluto: [0.62, 0], ceres: [0.28, 0],
};
export const FIELD = 400, LAND_STEP = 0.05, LAND_TICKS = 2400, LEGS = 3;
export const MAIN = 1, LEFT = 2, RIGHT = 4;
export type Craft = { x: number; y: number; vx: number; vy: number; tilt: number; fuel: number; t: number };
export type Ground = { heights: number[]; wide: [number, number]; narrow: [number, number]; g: number; real: number; air: number; gust: number; start: Craft };
const CELL = FIELD / 40;
export function groundOf(seed: number, body: string): Ground {
  const r = { random: seed }, rnd = () => nextRandom(r), [real, air] = SURFACE[body] ?? [Math.round((BODIES[body]?.radius ?? 2000) * 0.036) / 100, 0], heights: number[] = [];
  let h = 20 + rnd() * 25; for (let i = 0; i <= 40; i++) { heights.push(h); h = Math.max(4, Math.min(75, h + (rnd() - 0.5) * 26)); }
  const a = 3 + Math.floor(rnd() * 12), b = 22 + Math.floor(rnd() * 13), swap = rnd() < 0.5, w = swap ? b : a, n = swap ? a : b;
  for (let i = w; i <= w + 4; i++) heights[i] = heights[w]!; for (let i = n; i <= n + 2; i++) heights[i] = heights[n]!;
  const side = rnd() < 0.5 ? 1 : -1, g = 1.7 * (real / 1.62) ** 0.3;
  // La gravedad va suavizada para que Encélado y Júpiter se puedan jugar; se conserva el orden entre mundos
  return { heights, wide: [w * CELL, (w + 4) * CELL], narrow: [n * CELL, (n + 2) * CELL], g, real, air, gust: rnd() * 6.28, start: { x: side > 0 ? 40 : FIELD - 40, y: 250, vx: side * 9, vy: -4, tilt: 0, fuel: 14 + 16 * (1.7 / g) ** 0.7, t: 0 } };
}
export function heightAt(g: Ground, x: number): number { const k = Math.max(0, Math.min(39.999, x / CELL)), i = Math.floor(k); return g.heights[i]! + (g.heights[i + 1]! - g.heights[i]!) * (k - i); }
/** Un paso de 0,05 s. Devuelve true si toca el suelo o se sale del campo. */
export function fly(c: Craft, g: Ground, mask: number): boolean {
  const d = LAND_STEP, turn = (mask & RIGHT ? 1 : 0) - (mask & LEFT ? 1 : 0);
  c.tilt = Math.max(-1.3, Math.min(1.3, c.tilt + turn * 1.7 * d)); c.t += d;
  let ax = 0, ay = -g.g;
  if (mask & MAIN && c.fuel > 0) { const T = g.g * 2.7; ax += Math.sin(c.tilt) * T; ay += Math.cos(c.tilt) * T; c.fuel = Math.max(0, c.fuel - d); }
  if (g.air) { const k = 0.0045 * g.air, wind = 7 * g.air * Math.sin(c.t * 0.45 + g.gust), rx = c.vx - wind, v = Math.hypot(rx, c.vy); ax -= k * v * rx * 2; ay -= k * v * c.vy; }
  c.vx += ax * d; c.vy += ay * d; c.x += c.vx * d; c.y += c.vy * d;
  return c.x < 0 || c.x > FIELD || c.y > 400 || c.y - LEGS <= heightAt(g, c.x);
}
/** 0 accidente, 1 brusco, 2 bueno, 3 perfecto. */
export function gradeOf(c: Craft, g: Ground): 0 | 1 | 2 | 3 {
  const on = (p: [number, number]) => c.x >= p[0] && c.x <= p[1], narrow = on(g.narrow), vy = Math.abs(c.vy), vx = Math.abs(c.vx), a = Math.abs(c.tilt);
  if ((!narrow && !on(g.wide)) || c.y - LEGS > heightAt(g, c.x) || vy > 5 || vx > 2.8 || a > 0.35) return 0;
  const soft = vy <= 2.6 && vx <= 1.3;
  return narrow ? (soft ? 3 : 2) : soft ? 2 : 1;
}
/** Repite un descenso a partir de los mandos grabados: [mandos, pasos] seguidos. */
export function replay(g: Ground, tape: readonly (readonly [number, number])[]): { craft: Craft; grade: 0 | 1 | 2 | 3 } {
  const c = { ...g.start }; let left = LAND_TICKS;
  for (const [mask, n] of tape) for (let i = 0; i < n; i++) if (left-- <= 0) return { craft: c, grade: 0 }; else if (fly(c, g, mask)) return { craft: c, grade: gradeOf(c, g) };
  // Si la cinta se acaba en el aire, cae a plomo
  while (left-- > 0) if (fly(c, g, 0)) return { craft: c, grade: gradeOf(c, g) };
  return { craft: c, grade: 0 };
}
export const canLand = (m: Pick<Mission, 'kind' | 'body' | 'grade'>) => (m.kind === 'found' || m.kind === 'reinforce') && m.grade === undefined && BODIES[m.body]!.kind !== 'orbit' && BODIES[m.body]!.kind !== 'star';
export const missionGround = (s: Pick<GameState, 'code' | 'startedAt'>, m: Pick<Mission, 'id' | 'body'>) => groundOf(seedOf(s, m.id), m.body);
export const LANDING = [{ name: 'Accidente', hp: 60, k: 0.5 }, { name: 'Brusco', hp: 100, k: 1 }, { name: 'Bueno', hp: 130, k: 1.25 }, { name: 'Perfecto', hp: 160, k: 1.5 }] as const;

// ───────── Asistencia gravitatoria ─────────
type Wanderer = { r: number; w: number; a: number; mu: number; size: number };
export type Flyby = { moons: Wanderer[]; mu: number; drift: number };
export const SLING_CUT = 0.4, SLING_SAVE = 0.4;
export function flybyOf(seed: number): Flyby {
  const r = { random: seed }, rnd = () => nextRandom(r);
  return { mu: 0.9 + rnd() * 0.5, drift: 0.55 + rnd() * 0.3, moons: [0, 1].map(i => ({ r: 2.3 + i * 1.3 + rnd() * 0.6, w: (rnd() < 0.5 ? 1 : -1) * (0.5 - i * 0.15), a: rnd() * 6.283, mu: 0.07 + rnd() * 0.1, size: 0.16 })) };
}
/** Sobrevuelo en el sistema del planeta. `aim` va de −1 a 1. `gain`: variación de la velocidad alrededor del Sol. */
export function sling(f: Flyby, aim: number): { path: [number, number][]; gain: number; crash: boolean } {
  let x = aim * 4, y = -7, vx = 0, vy = 1.1; const d = 0.02, path: [number, number][] = [[x, y]], before = Math.hypot(vx + f.drift, vy);
  for (let i = 1; i <= 1100; i++) {
    const t = i * d; let ax = 0, ay = 0, hit = false;
    for (const [px, py, mu, size] of [[0, 0, f.mu, 0.5], ...f.moons.map(m => [m.r * Math.cos(m.a + m.w * t), m.r * Math.sin(m.a + m.w * t), m.mu, m.size])] as [number, number, number, number][]) { const dx = px - x, dy = py - y, q = dx * dx + dy * dy, e = Math.sqrt(q); if (e < size) hit = true; ax += (mu * dx) / (q * e); ay += (mu * dy) / (q * e); }
    vx += ax * d; vy += ay * d; x += vx * d; y += vy * d;
    if (i % 5 === 0) path.push([x, y]);
    if (hit) return { path, gain: -1, crash: true };
    if (Math.hypot(x, y) > 9) break;
  }
  return { path, gain: Math.hypot(vx + f.drift, vy) - before, crash: false };
}
const tops = new WeakMap<Flyby, number>();
export function bestGain(f: Flyby): number { let t = tops.get(f); if (t === undefined) tops.set(f, (t = Math.max(0.01, ...Array.from({ length: 201 }, (_, i) => sling(f, i / 100 - 1).gain)))); return t; }
export const missionFlyby = (s: Pick<GameState, 'code' | 'startedAt'>, m: Pick<Mission, 'id'>) => flybyOf(seedOf(s, `s${m.id}`));
export const canSling = (m: Pick<Mission, 'body' | 'kind' | 'slung'>) => m.slung === undefined && m.kind !== 'hunt' && !['moon', 'orbit', 'star'].includes(BODIES[m.body]!.kind);

// ───────── Rover ─────────
export const ROVER_W = 9, ROVER_H = 7, ROVER_COST: Cost = { money: 200, metals: 30 }, BATTERY = 14, CHARGE_H = 0.5, SAMPLES = 3, ROVER_REST_H = 24;
const around = (i: number) => { const x = i % ROVER_W, y = Math.floor(i / ROVER_W); return ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).filter(([a, b]) => x + a >= 0 && x + a < ROVER_W && y + b >= 0 && y + b < ROVER_H).map(([a, b]) => i + a + b * ROVER_W); };
/** Terreno: '.' firme, '~' arena (gasta el doble), '#' roca. Las muestras siempre se pueden alcanzar. */
export function terrainOf(seed: number): { cells: string[]; samples: number[] } {
  const r = { random: seed }, rnd = () => nextRandom(r), start = Math.floor(ROVER_H / 2) * ROVER_W + 4;
  for (;;) {
    const cells = Array.from({ length: ROVER_W * ROVER_H }, (_, i) => { const k = rnd(); return i === start ? '.' : k < 0.22 ? '#' : k < 0.42 ? '~' : '.'; }), open = new Set([start]), queue = [start];
    for (const i of queue) for (const j of around(i)) if (cells[j] !== '#' && !open.has(j)) { open.add(j); queue.push(j); }
    const spots = queue.filter(i => Math.abs((i % ROVER_W) - 4) + Math.abs(Math.floor(i / ROVER_W) - 3) >= 3);
    if (spots.length < 12) continue;
    const samples: number[] = []; while (samples.length < SAMPLES) { const i = spots[Math.floor(rnd() * spots.length)]!; if (!samples.includes(i)) samples.push(i); }
    return { cells, samples };
  }
}
export const canRove = (x: Pick<Site, 'body'>) => { const k = BODIES[x.body]!.kind; return k !== 'orbit' && k !== 'star' && !['venus', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(x.body); };
const charged = (r: Rover, now: number) => Math.min(BATTERY, r.battery + Math.floor((now - r.at) / HOUR / CHARGE_H));
const reveal = (r: Rover) => { const i = r.y * ROVER_W + r.x; r.seen = [...new Set([...r.seen, i, ...around(i)])].sort((a, b) => a - b); };

// ───────── Exoplanetas ─────────
export const CURVE = 260, PERIOD: [number, number] = [20, 70], CLOSE = 0.012, STAR_REST_H = 10, STAR_LOCK_H = 4;
const STARS = ['TOI-700', 'Kepler-186', 'K2-18', 'LHS 1140', 'Wolf 1061', 'Gliese 667', 'HD 40307', 'Tau Ceti', 'Teegarden', 'Ross 128'];
const starOf = (seed: number) => { const r = { random: seed }, rnd = () => nextRandom(r); return { period: PERIOD[0] + 3 + rnd() * (PERIOD[1] - PERIOD[0] - 6), phase: rnd(), depth: 15 + rnd() * 6, rnd }; };
/** Brillo de la estrella en diezmilésimas de diferencia con su media: un planeta la oscurece en cada vuelta. */
export function curveOf(seed: number): number[] {
  const { period, phase, depth, rnd } = starOf(seed);
  return Array.from({ length: CURVE }, (_, i) => { const k = (i / period + phase) % 1, noise = (rnd() + rnd() + rnd() - 1.5) * 13; return Math.round(noise - (k < 0.055 ? depth : 0)); });
}
export const hasTelescope = (g: Pick<Game, 'state'>, slot: Slot) => !!g.state.players[slot]!.techs.probes || Object.values(g.state.satellites).some(x => x.owner === slot) || !!stationOf(g, slot);

// ───────── Órdenes ─────────
const medal = (g: Game, p: Player, body: string, key: keyof Medal, value: number, top: number): void => {
  const log = g.state.pilot.log[p.slot], old = log[body]?.[key] ?? 0; if (value <= old) return;
  (log[body] ??= {})[key] = value; if (value >= top && old < top) { insight(p, 60); g.emit(p.slot, 'good', `Medalla en ${BODIES[body]!.name}: +60 de ciencia`); }
};
export function pilotCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, x = s.pilot;
  if (m.type === 'land' || m.type === 'sling') {
    const q = own(s.missions, m.mission); if (!q || q.owner !== p.slot) return 'Misión no válida';
    const name = BODIES[q.body]!.name;
    if (m.type === 'land') {
      if (!canLand(q)) return 'Esta misión no se puede pilotar';
      const tape = m.tape; if (!Array.isArray(tape) || tape.length > 1200 || !tape.every(t => Array.isArray(t) && t.length === 2 && Number.isInteger(t[0]) && t[0] >= 0 && t[0] < 8 && Number.isInteger(t[1]) && t[1] > 0 && t[1] <= LAND_TICKS)) return 'Mandos no válidos';
      q.grade = replay(missionGround(s, q), tape as [number, number][]).grade; medal(g, p, q.body, 'land', q.grade, 3);
      g.emit(p.slot, q.grade ? 'good' : 'bad', `Aterrizaje en ${name}: ${LANDING[q.grade].name.toLowerCase()}`); return null;
    }
    if (!canSling(q)) return 'Esta misión no admite un sobrevuelo';
    if (typeof m.aim !== 'number' || !(Math.abs(m.aim) <= 1)) return 'Rumbo no válido';
    const f = missionFlyby(s, q), r = sling(f, m.aim), left = q.arriveAt - s.now, k = r.crash ? -0.375 : Math.max(-0.25, r.gain / bestGain(f));
    q.slung = Math.round(Math.max(0, k) * 100) / 100; q.arriveAt = s.now + left * (1 - SLING_SAVE * k); if (!r.crash) medal(g, p, q.body, 'sling', q.slung, 0.9);
    g.emit(p.slot, k > 0 ? 'good' : 'bad', r.crash ? `Sobrevuelo demasiado cercano: la nave corrige a mano y tarda un ${Math.round(-k * SLING_SAVE * 100)} % más` : `Sobrevuelo de camino a ${name}: ${k > 0 ? `${Math.round(k * SLING_SAVE * 100)} % menos de viaje` : 'la nave pierde velocidad'}`);
    return null;
  }
  if (m.type === 'roverStart' || m.type === 'roverMove') {
    const t = own(s.sites, m.site); if (!t || t.owner !== p.slot || !canRove(t)) return 'Base no válida';
    const r = x.rovers[t.id];
    if (m.type === 'roverStart') {
      if (r) return 'Ya hay un rover explorando'; if ((x.rest[t.id] ?? 0) > s.now) return 'El equipo está analizando las últimas muestras';
      if (!canAfford(p.stock, ROVER_COST)) return 'Faltan recursos';
      for (const [k, v] of Object.entries(ROVER_COST)) p.stock[k as keyof Cost] -= v;
      const fresh: Rover = { seed: hash(`${s.code}${t.id}${s.now}`), x: 4, y: Math.floor(ROVER_H / 2), battery: BATTERY, at: s.now, found: [], seen: [] }; reveal(fresh); x.rovers[t.id] = fresh; return null;
    }
    if (!r) return 'No hay ningún rover'; const dx = m.dx, dy = m.dy;
    if (typeof dx !== 'number' || typeof dy !== 'number' || Math.abs(dx) + Math.abs(dy) !== 1 || !Number.isInteger(dx)) return 'Dirección no válida';
    const nx = r.x + dx, ny = r.y + dy; if (nx < 0 || ny < 0 || nx >= ROVER_W || ny >= ROVER_H) return 'Hasta ahí no llega la señal';
    const land = terrainOf(r.seed), i = ny * ROVER_W + nx, cell = land.cells[i]!; if (cell === '#') return 'Una roca corta el paso';
    const have = charged(r, s.now), cost = cell === '~' ? 2 : 1; if (have < cost) return 'Batería agotada: el sol la recarga con el tiempo';
    if (have !== r.battery) r.at = have === BATTERY ? s.now : r.at + (have - r.battery) * CHARGE_H * HOUR;
    r.battery = have - cost; r.x = nx; r.y = ny; reveal(r); const hit = land.samples.indexOf(i);
    if (hit !== -1 && !r.found.includes(hit)) {
      r.found.push(hit); const body = BODIES[t.body]!; insight(p, 45); p.stock[body.yields] += 40; g.emit(p.slot, 'good', `El rover de ${t.name} recoge una muestra: +45 de ciencia`); medal(g, p, t.body, 'samples', r.found.length, SAMPLES);
      if (r.found.length === SAMPLES) { delete x.rovers[t.id]; x.rest[t.id] = s.now + ROVER_REST_H * HOUR; }
    }
    return null;
  }
  const star = x.stars[p.slot];
  if (m.type === 'telescope') {
    if (!hasTelescope(g, p.slot)) return 'Hace falta un satélite, una estación o «Sondas interplanetarias»'; if (star) return 'Ya estás observando una estrella'; if (x.starAt[p.slot] > s.now) return 'El telescopio se está reorientando';
    x.stars[p.slot] = { seed: Math.floor(nextRandom(s) * 2 ** 31), lock: 0 }; return null;
  }
  if (!star) return 'No hay ninguna estrella en observación'; if (star.lock > s.now) return 'El equipo está revisando sus cálculos';
  if (typeof m.period !== 'number' || !Number.isFinite(m.period)) return 'Periodo no válido';
  const { period } = starOf(star.seed);
  if (Math.abs(m.period / period - 1) > CLOSE) { star.lock = s.now + STAR_LOCK_H * HOUR; g.emit(p.slot, 'bad', `El periodo no encaja: nuevas medidas en ${STAR_LOCK_H} horas`); return null; }
  const name = `${STARS[Math.abs(star.seed) % STARS.length]!} ${'bcdefgh'[x.planets[p.slot].length % 7]}`; x.planets[p.slot].push(name); x.stars[p.slot] = null; x.starAt[p.slot] = s.now + STAR_REST_H * HOUR; insight(p, 130);
  g.emit(p.slot, 'good', `Exoplaneta confirmado, ${name}: +130 de ciencia`); return null;
}
/** Limpia lo que se queda sin dueño. */
export function stepPilot(g: Game): void { const x = g.state.pilot; for (const id in x.rovers) if (!g.state.sites[id]) delete x.rovers[id]; }

export type RoverView = { x: number; y: number; battery: number; found: number; cells: Record<number, string>; near: number };
export type PilotView = { log: Record<string, Medal>; rovers: Record<string, RoverView>; rest: Record<string, number>; star: { curve: number[]; lock: number } | null; starAt: number; scope: boolean; planets: string[] };
/** Solo lo propio, y del terreno y la estrella solo lo ya medido. */
export function pilotFor(g: Game, slot: Slot): PilotView {
  const s = g.state, x = s.pilot, star = x.stars[slot], rovers: Record<string, RoverView> = {};
  for (const [id, r] of Object.entries(x.rovers)) if (s.sites[id]?.owner === slot) {
    const t = terrainOf(r.seed), left = t.samples.filter((_, i) => !r.found.includes(i));
    rovers[id] = { x: r.x, y: r.y, battery: charged(r, s.now), found: r.found.length, cells: Object.fromEntries(r.seen.map(i => [i, t.cells[i]!])), near: Math.min(...left.map(i => Math.abs((i % ROVER_W) - r.x) + Math.abs(Math.floor(i / ROVER_W) - r.y))) };
  }
  return { log: x.log[slot], rovers, rest: Object.fromEntries(Object.entries(x.rest).filter(([id]) => s.sites[id]?.owner === slot)), star: star && { curve: curveOf(star.seed), lock: star.lock }, starAt: x.starAt[slot], scope: hasTelescope(g, slot), planets: x.planets[slot] };
}
