import { nextRandom } from './rng.ts';
import type { Slot } from './types.ts';

/** Asalto a una capital a ras de suelo: tiempo real (segundos), sobre una cuadrícula de calles y manzanas. */
export type Squad = { id: number; side: Slot; kind: 'rifle' | 'tank' | 'sniper' | 'vip'; x: number; y: number; hp: number; path: number[]; idle: number; firingAt: number;
  /** De 0 a 100; a cero, el pelotón huye hasta el segundo `flee`. */
  morale?: number; flee?: number;
  /** Persona retenida hasta que llegue un pelotón amigo. */
  held?: boolean };
/** Qué decide el asalto: los tres puntos, aguantar en el palacio o sacar a una persona de la ciudad. */
export type Goal = 'points' | 'palace' | 'vip';
export type ControlPoint = { x: number; y: number; name: string; owner: Slot; progress: number };
export type Tactical = {
  country: string; attacker: Slot; defender: Slot; w: number; h: number;
  /** Altura en plantas de cada casilla; 0 es calle. */
  heights: number[]; squads: Squad[]; points: ControlPoint[]; elapsed: number; limit: number; winner: Slot | null; closing: number;
  /** Asalto a una base lunar en vez de a una capital. */
  moon?: boolean; site?: string;
  /** De noche se ve y se dispara a menos distancia. */
  night: boolean;
  /** Segundo del asalto en que cada bando vuelve a tener cada apoyo, y cuánto tarda en recargar. */
  ready: [Record<Support, number>, Record<Support, number>]; reload: [number, number];
  shells: { x: number; y: number; at: number; side: Slot }[]; smokes: { x: number; y: number; until: number }[];
  /** Casillas que eran edificio y ahora son escombro, y plantas perdidas en total. */
  rubble: number[]; lost: number;
  goal: Goal; /** Segundos seguidos en el palacio. */ hold: number; rain: boolean;
  mines: { x: number; y: number; side: Slot }[]; landings: { x: number; y: number; at: number; side: Slot }[]; drops: [number, number];
};
export type Support = 'barrage' | 'smoke' | 'heli' | 'mine';
export const SUPPORT: Record<Support, { name: string; cooldown: number; radius: number }> = { barrage: { name: 'Artillería', cooldown: 40, radius: 2.2 }, smoke: { name: 'Humo', cooldown: 30, radius: 2.5 }, heli: { name: 'Helicóptero', cooldown: 60, radius: 1.2 }, mine: { name: 'Mina', cooldown: 15, radius: 0.7 } };
export const HOLD_SECONDS = 40, MAX_MINES = 5, FLEE_SECONDS = 7;
const LANDING_DELAY = 5, RAIN_RANGE = 0.8, MAX_ALIVE = 14;
const SHELL_DELAY = 3, SMOKE_SECONDS = 15, NIGHT_RANGE = 0.65;
/** Campos añadidos después, también para asaltos guardados a medias. */
export const freshSupport = (): Pick<Tactical, 'night' | 'ready' | 'reload' | 'shells' | 'smokes' | 'rubble' | 'lost' | 'goal' | 'hold' | 'rain' | 'mines' | 'landings' | 'drops'> => ({ goal: 'points', hold: 0, rain: false, mines: [], landings: [], drops: [2, 2], night: false, ready: [{ barrage: 10, smoke: 0, heli: 25, mine: 0 }, { barrage: 10, smoke: 0, heli: 25, mine: 0 }], reload: [1, 1], shells: [], smokes: [], rubble: [], lost: 0 });
const HP = { rifle: 100, tank: 220, sniper: 60, vip: 90 }, SPEED = { rifle: 1.1, tank: 1.7, sniper: 1, vip: 1.3 }, RANGE = { rifle: 4.5, tank: 6, sniper: 8.5, vip: 0 }, DAMAGE = { rifle: 7, tank: 15, sniper: 11, vip: 0 };
export const SQUAD_HP = HP;
const CAPTURE_SECONDS = 12;
const MAX_SQUADS = 10;

export function createTactical(rng: { random: number }, country: string, attacker: Slot, attack: { rifles: number; tanks: number }, defense: { rifles: number; tanks: number }, moon = false): Tactical {
  const w = 30, h = 20, heights: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const street = x < 2 || x >= w - 2 || y < 1 || y >= h - 1 || x % 5 === 2 || y % 4 === 1;
    const core = 1 - Math.hypot((x - w * 0.6) / w, (y - h / 2) / h);
    heights.push(street || nextRandom(rng) < (moon ? 0.5 : 0.12) ? 0 : moon ? (nextRandom(rng) < 0.55 ? 1 : 2) : Math.round(2 + nextRandom(rng) * 10 * core * core));
  }
  const defender = (1 - attacker) as Slot;
  const points: ControlPoint[] = [
    { x: 12, y: 5, name: moon ? 'Esclusa' : 'Ministerio', owner: defender, progress: 0 },
    { x: 17, y: 13, name: moon ? 'Reactor' : 'Estación central', owner: defender, progress: 0 },
    { x: 22, y: 9, name: moon ? 'Centro de mando' : 'Palacio de Gobierno', owner: defender, progress: 0 },
  ];
  for (const p of points) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) heights[(p.y + dy) * w + p.x + dx] = 0;
  const squads: Squad[] = [];
  const add = (side: Slot, kind: Squad['kind'], x: number, y: number) => squads.push({ id: squads.length, side, kind, x, y, hp: HP[kind], path: [], idle: 0, firingAt: -9 });
  const place = (side: Slot, n: { rifles: number; tanks: number }) => {
    const tanks = Math.min(4, n.tanks), rifles = Math.min(MAX_SQUADS - tanks, Math.max(1, n.rifles));
    for (let i = 0; i < tanks + rifles; i++) {
      const kind = i < tanks ? 'tank' : (i - tanks) % 4 === 3 ? 'sniper' : 'rifle';
      if (side === attacker) add(side, kind, i % 2, 2 + Math.floor(i * 1.6));
      else { const p = points[i % 3]!; add(side, kind, p.x + ((i >> 1) % 3) - 1, p.y + (Math.floor(i / 3) % 3) - 1); }
    }
  };
  place(attacker, attack); place(defender, defense);
  return { country, attacker, defender, w, h, heights, squads, points, elapsed: 0, limit: 240, winner: null, closing: 0, ...freshSupport(), ...(moon ? { moon } : {}) };
}

/** Elige qué hay que conseguir. La persona retenida es del atacante y espera en el palacio. */
export function setGoal(t: Tactical, goal: Goal): void {
  t.goal = goal; const at = t.points[2]!;
  if (goal === 'vip') t.squads.push({ id: t.squads.length, side: t.attacker, kind: 'vip', x: at.x, y: at.y, hp: HP.vip, path: [], idle: 0, firingAt: -9, held: true });
}
/** Lo que ve cada bando: las minas del otro no. */
export const tacticalFor = (t: Tactical, side: Slot): Tactical => ({ ...t, mines: t.mines.filter(m => m.side === side) });

function findPath(t: Tactical, from: Squad, tx: number, ty: number): number[] {
  const start = Math.round(from.y) * t.w + Math.round(from.x), goal = ty * t.w + tx;
  if (start === goal) return [];
  const prev = new Map<number, number>([[start, -1]]), queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!, x = c % t.w, y = Math.floor(c / t.w);
    if (c === goal) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy, n = ny * t.w + nx;
      if (nx < 0 || ny < 0 || nx >= t.w || ny >= t.h || t.heights[n]! > 0 || prev.has(n)) continue;
      prev.set(n, c); queue.push(n);
    }
  }
  const path: number[] = [];
  if (!prev.has(goal)) return path;
  for (let c = goal; c !== start; c = prev.get(c)!) path.push(c);
  return path.reverse();
}

function sees(t: Tactical, a: Squad, b: Squad): boolean {
  const n = Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) * 3);
  for (let i = 1; i < n; i++) {
    const x = Math.round(a.x + ((b.x - a.x) * i) / n), y = Math.round(a.y + ((b.y - a.y) * i) / n);
    if (t.heights[y * t.w + x]! > 0 || t.smokes.some(m => Math.hypot(m.x - x, m.y - y) < SUPPORT.smoke.radius)) return false;
  }
  return true;
}
const inCover = (t: Tactical, s: Squad) => s.path.length === 0 && s.kind !== 'tank'
  && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (t.heights[(Math.round(s.y) + dy!) * t.w + Math.round(s.x) + dx!] ?? 0) > 0);

export function orderSquads(t: Tactical, side: Slot, ids: number[], x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= t.w || y >= t.h || t.heights[y * t.w + x]! > 0) return false;
  const squads = t.squads.filter(s => s.side === side && s.hp > 0 && !s.held && !((s.flee ?? 0) > t.elapsed) && ids.includes(s.id));
  // Cada pelotón ocupa una casilla libre distinta alrededor del destino
  const cells: [number, number][] = [];
  for (let r = 0; cells.length < squads.length && r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const cx = x + dx, cy = y + dy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) === r && cx >= 0 && cy >= 0 && cx < t.w && cy < t.h && t.heights[cy * t.w + cx] === 0) cells.push([cx, cy]);
  }
  squads.forEach((s, i) => { const [cx, cy] = cells[i] ?? [x, y]; s.path = findPath(t, s, cx, cy); s.idle = 0; });
  return true;
}

/** Pide un apoyo sobre una casilla. La artillería avisa a los dos bandos antes de caer. */
export function callSupport(t: Tactical, side: Slot, kind: string, x: number, y: number): string | null {
  const spec = Object.hasOwn(SUPPORT, kind) ? SUPPORT[kind as Support] : null;
  if (!spec || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= t.w || y >= t.h) return 'Objetivo no válido';
  if (t.winner !== null) return 'El asalto ha terminado';
  if (t.elapsed < t.ready[side][kind as Support]) return `${spec.name}: listo en ${Math.ceil(t.ready[side][kind as Support] - t.elapsed)} s`;
  if (kind === 'heli' || kind === 'mine') {
    if (t.heights[y * t.w + x]! > 0) return 'Tiene que ser en la calle';
    if (kind === 'heli' && t.moon) return 'Aquí no hay aire que sostenga un helicóptero';
    if (kind === 'heli' && !t.drops[side]) return 'No quedan helicópteros';
    if (kind === 'mine' && t.mines.filter(m => m.side === side).length >= MAX_MINES) return `Como mucho ${MAX_MINES} minas a la vez`;
    if (kind === 'mine' && t.squads.some(s => s.side !== side && s.hp > 0 && Math.hypot(s.x - x, s.y - y) < 3)) return 'El enemigo está demasiado cerca';
  }
  t.ready[side][kind as Support] = t.elapsed + spec.cooldown * t.reload[side];
  if (kind === 'heli') { t.drops[side]--; t.landings.push({ x, y, at: t.elapsed + LANDING_DELAY, side }); }
  else if (kind === 'mine') t.mines.push({ x, y, side });
  else if (kind === 'smoke') t.smokes.push({ x, y, until: t.elapsed + SMOKE_SECONDS }); else t.shells.push({ x, y, at: t.elapsed + SHELL_DELAY, side });
  return null;
}
function explode(t: Tactical, e: Tactical['shells'][number]): void {
  const r = SUPPORT.barrage.radius;
  for (const s of t.squads) { const d = Math.hypot(s.x - e.x, s.y - e.y); if (s.hp > 0 && d < r) s.hp = Math.max(0, s.hp - 95 * (1 - d / (r * 1.3))); }
  for (let y = Math.max(0, e.y - 2); y <= Math.min(t.h - 1, e.y + 2); y++) for (let x = Math.max(0, e.x - 2); x <= Math.min(t.w - 1, e.x + 2); x++) {
    const c = y * t.w + x, was = t.heights[c]!, d = Math.hypot(x - e.x, y - e.y);
    if (!was || d >= r) continue;
    const now = Math.max(0, was - Math.round(6 - d * 1.5)); t.heights[c] = now; t.lost += was - now;
    if (now === 0) t.rubble.push(c);
  }
}

export function stepTactical(t: Tactical, dt: number): void {
  if (t.winner !== null) { t.closing += dt; return; }
  t.elapsed += dt;
  for (const e of t.shells) if (t.elapsed >= e.at) explode(t, e);
  t.shells = t.shells.filter(e => t.elapsed < e.at); t.smokes = t.smokes.filter(m => t.elapsed < m.until);
  for (const l of t.landings) if (t.elapsed >= l.at) for (const d of [0, 1]) if (t.squads.filter(s => s.side === l.side && s.hp > 0).length < MAX_ALIVE) t.squads.push({ id: t.squads.length, side: l.side, kind: 'rifle', x: l.x + (t.heights[l.y * t.w + l.x + d] === 0 ? d : 0), y: l.y, hp: HP.rifle, path: [], idle: 0, firingAt: -9 });
  t.landings = t.landings.filter(l => t.elapsed < l.at);
  for (const m of [...t.mines]) if (t.squads.some(s => s.side !== m.side && s.hp > 0 && !s.held && Math.hypot(s.x - m.x, s.y - m.y) < SUPPORT.mine.radius)) { t.mines = t.mines.filter(x => x !== m); t.shells.push({ x: m.x, y: m.y, at: t.elapsed + 0.3, side: m.side }); }
  // Sin aire ni apenas gravedad se llega más lejos, a pie y de un disparo
  const sight = (t.night ? NIGHT_RANGE : 1) * (t.rain ? RAIN_RANGE : 1) * (t.moon ? 1.3 : 1), stride = t.moon ? 1.4 : 1;
  const alive = t.squads.filter(s => s.hp > 0), damage = new Map<Squad, number>();
  for (const s of alive) {
    if (s.held) { if (alive.some(o => o !== s && o.side === s.side && Math.hypot(o.x - s.x, o.y - s.y) <= 1.6)) { s.held = false; s.idle = 9; } continue; }
    const fleeing = (s.flee ?? 0) > t.elapsed;
    const target = fleeing ? undefined : alive.filter(o => !o.held && o.side !== s.side && Math.hypot(o.x - s.x, o.y - s.y) <= RANGE[s.kind] * sight && sees(t, s, o)).sort((a, b) => a.hp - b.hp)[0];
    if (target) {
      s.firingAt = t.elapsed;
      damage.set(target, (damage.get(target) ?? 0) + DAMAGE[s.kind] * (s.kind === 'sniper' && target.kind === 'tank' ? 0.15 : 1) * (inCover(t, target) ? 0.5 : 1) * dt);
    }
    if (s.path.length) {
      const c = s.path[0]!, x = c % t.w, y = Math.floor(c / t.w), d = Math.hypot(x - s.x, y - s.y), step = SPEED[s.kind] * stride * (s.kind === 'tank' && t.rain ? 0.75 : 1) * (fleeing ? 1.3 : target ? 0.5 : 1) * dt;
      if (d <= step) { s.x = x; s.y = y; s.path.shift(); } else { s.x += ((x - s.x) / d) * step; s.y += ((y - s.y) / d) * step; }
    } else if (s.kind === 'vip') {
      // Ya libre, si nadie le da órdenes sale de la ciudad por su cuenta
      if ((s.idle += dt) > 12) { s.path = findPath(t, s, 0, Math.min(t.h - 1, Math.round(s.y))); s.idle = 0; }
    } else if ((s.idle += dt) > 10 && s.side === t.attacker && !target) {
      // Un pelotón atacante sin órdenes avanza por iniciativa propia, así que un jugador ausente no bloquea la partida
      const held = t.squads.find(o => o.held), goal = held ?? (t.goal === 'palace' ? [t.points[2]!] : t.points).filter(p => 'owner' in p && p.owner !== s.side).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y))[0];
      if (goal && Math.hypot(goal.x - s.x, goal.y - s.y) > 1.5) s.path = findPath(t, s, goal.x, goal.y);
      s.idle = 0;
    }
  }
  for (const [s, d] of damage) s.hp = Math.max(0, s.hp - d);
  for (const s of alive) {
    if (s.kind === 'vip' || (s.flee ?? 0) > t.elapsed) continue;
    const fallen = alive.filter(o => o.hp <= 0 && o.side === s.side && o !== s && Math.hypot(o.x - s.x, o.y - s.y) < 4).length, shock = ((damage.get(s) ?? 0) / HP[s.kind]) * (s.kind === 'tank' ? 35 : 75) + fallen * 22;
    s.morale = Math.max(0, Math.min(100, (s.morale ?? 100) - shock + (damage.has(s) ? 0 : (inCover(t, s) ? 9 : 5) * dt)));
    if (s.morale > 0 || s.hp <= 0) continue;
    s.flee = t.elapsed + FLEE_SECONDS; s.morale = 45; s.path = findPath(t, s, s.side === t.attacker ? 0 : t.w - 1, Math.max(0, Math.min(t.h - 1, Math.round(s.y))));
  }
  for (const p of t.points) {
    const near = t.squads.filter(s => s.hp > 0 && Math.hypot(s.x - p.x, s.y - p.y) <= 1.6);
    const sides = new Set(near.map(s => s.side));
    if (sides.size === 1 && near[0]!.side !== p.owner) {
      p.progress += dt / CAPTURE_SECONDS;
      if (p.progress >= 1) { p.owner = near[0]!.side; p.progress = 0; }
    } else if (sides.size === 0) p.progress = Math.max(0, p.progress - dt / CAPTURE_SECONDS);
  }
  const has = (side: Slot) => t.squads.some(s => s.side === side && s.hp > 0 && s.kind !== 'vip'), vip = t.squads.find(s => s.kind === 'vip');
  t.hold = t.goal === 'palace' && t.points[2]!.owner === t.attacker ? t.hold + dt : 0;
  if (!has(t.attacker)) t.winner = t.defender;
  else if (vip && vip.hp <= 0) t.winner = t.defender;
  else if (!has(t.defender) || (t.goal === 'points' ? t.points.every(p => p.owner === t.attacker) : t.goal === 'palace' ? t.hold >= HOLD_SECONDS : vip && vip.x < 1.5)) t.winner = t.attacker;
  else if (t.elapsed >= t.limit) t.winner = t.defender;
}
