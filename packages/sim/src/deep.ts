import { BODIES } from './bodies.ts';
import type { Cost } from './catalog.ts';
import { HOUR, own, TRUCE, type Command, type Game } from './engine.ts';
import { grantEffect } from './frontier.ts';
import { atWar } from './modes.ts';
import { paceOf } from './rules.ts';
import { nextRandom } from './rng.ts';
import { insight } from './spaceops.ts';
import type { GameState, Mission, Player, Site, Slot } from './types.ts';

export type Deep = {
  signal: { id: string; order: number[]; heard: [number, number]; wrong: [number, number]; solver: Slot | -1; choice: 'answer' | 'keep' | 'publish' | null } | null; nextSignal: number;
  /** Primer jugador que fotografía el cometa; -1 mientras nadie llegue. */
  comet: Slot | -1;
  free: { body: string; name: string; modules: Site['modules']; at: number }[];
};
export const freshDeep = (): Deep => ({ signal: null, nextSignal: 36, comet: -1, free: [] });

// ───────── Contacto ─────────
export const GLYPH = 9, LISTEN_COST: Cost = { money: 160, rare: 6 }, LISTEN_CELLS = 6, WORLD_CELLS = 9, WRONG_H = 5;
/** Las cinco imágenes posibles; el juego enseña los nombres y solo los puntos recibidos. */
export const GLYPHS: Record<string, { name: string; art: string[] }> = {
  greeting: { name: 'Un saludo', art: ['....#....', '...###...', '....#....', '.#..#..#.', '.#######.', '....#....', '....#....', '...#.#...', '..#...#..'] },
  system: { name: 'Su sistema solar', art: ['..#####..', '.#.....#.', '#..###..#', '#.#...#.#', '#.#.#.#.#', '#.#...#.#', '#..###..#', '.#.....#.', '..#####..'] },
  ship: { name: 'El plano de una nave', art: ['....#....', '...###...', '...#.#...', '...###...', '..##.##..', '..#####..', '.#.###.#.', '#..#.#..#', '...#.#...'] },
  warning: { name: 'Una advertencia', art: ['....#....', '...#.#...', '...#.#...', '..#.#.#..', '..#.#.#..', '.#..#..#.', '.#.....#.', '#...#...#', '#########'] },
  life: { name: 'Su código genético', art: ['#.......#', '.#.....#.', '..#####..', '...#.#...', '....#....', '...#.#...', '..#####..', '.#.....#.', '#.......#'] },
};
const CELLS = GLYPH * GLYPH;
export const signalCells = (p: Player, heard: number) => Math.min(CELLS, 9 + Object.values(p.campaign).filter(x => x > 0).length * WORLD_CELLS + heard * LISTEN_CELLS);
export type SignalView = { cells: Record<number, 0 | 1>; lock: number; solver: Slot | -1; choice: string | null; answer: string | null };
/** Lo que oye un jugador: la solución no sale del servidor hasta que alguien la encuentra. */
export function signalFor(g: Game, p: Player): SignalView | null {
  const x = g.state.deep.signal;
  if (!x) return null;
  const art = GLYPHS[x.id]!.art.join(''), n = x.solver !== -1 ? CELLS : signalCells(p, x.heard[p.slot]);
  return { cells: Object.fromEntries(x.order.slice(0, n).map(i => [i, art[i] === '#' ? 1 : 0])), lock: x.wrong[p.slot], solver: x.solver, choice: x.choice, answer: x.solver === -1 ? null : x.id };
}

// ───────── Corsarios ─────────
export const HUNT_H = 2, ESCORTABLE = new Set<Mission['kind']>(['found', 'reinforce', 'assault', 'probe', 'mine', 'crew', 'flight']);
export function huntEnds(g: Game, m: Mission): void {
  const s = g.state, x = s.missions[m.site!], foe = (1 - m.owner) as Slot, p = g.player(m.owner), back = (hp: number) => { const u = g.spawn(m.owner, 'corsair', p.home); u.hp = Math.max(1, Math.min(u.hp, hp)); };
  if (!x) { back(m.strength); g.emit(m.owner, 'info', 'La presa ya había llegado: el corsario vuelve'); return; }
  const mine = m.strength * (0.7 + nextRandom(s) * 0.6), guard = (x.escort ?? 0) + (x.kind === 'assault' ? x.strength * 0.5 : 0);
  if (mine <= guard) {
    x.escort = Math.max(0, (x.escort ?? 0) - m.strength * 0.5);
    g.emit(m.owner, 'bad', `Tu corsario ha caído ante la escolta rumbo a ${BODIES[x.body]!.name}`); g.emit(foe, 'good', `La escolta repele a un corsario rumbo a ${BODIES[x.body]!.name}`); return;
  }
  delete s.missions[x.id];
  const prize: Cost = x.kind === 'mine' ? BODIES[x.body]!.cargo! : { metals: 90, rare: 25, energy: 60 };
  for (const [r, v] of Object.entries(prize)) p.stock[r as keyof Player['stock']] += v;
  p.stats.killed++; back(Math.max(20, m.strength - guard * 0.5));
  g.emit(m.owner, 'good', `Abordaje: te quedas la carga que iba a ${BODIES[x.body]!.name}`); g.emit(foe, 'bad', `Un corsario ha capturado tu misión a ${BODIES[x.body]!.name}`);
}

// ───────── Rescate ─────────
export const RESCUE_COST: Cost = { money: 250, energy: 60 }, TROUBLE_H = 6;

// ───────── Colonias ─────────
export const SUPPLY_COST: Cost = { money: 200, food: 80 }, FREE_PRICE = 700;
export const isColony = (x: Pick<Site, 'body'>) => x.body !== 'orbit';
export const moodOf = (x: Site) => x.mood ?? 60;
/** Una colonia contenta rinde más; una autónoma entrega menos, pero no se levanta. */
export const colonyYield = (x: Site) => (!isColony(x) ? 1 : (moodOf(x) >= 75 ? 1.25 : moodOf(x) < 30 ? 0.7 : 1) * (x.autonomy ? 0.75 : 1));

export function stepDeep(g: Game, dt: number): void {
  const s = g.state, q = s.deep;
  if (!q.signal && (q.nextSignal -= dt * paceOf(s)) <= 0) {
    const ids = Object.keys(GLYPHS), order = Array.from({ length: CELLS }, (_, i) => i);
    for (let i = CELLS - 1; i > 0; i--) { const j = Math.floor(nextRandom(s) * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    q.signal = { id: ids[Math.floor(nextRandom(s) * ids.length)]!, order, heard: [0, 0], wrong: [0, 0], solver: -1, choice: null };
    g.emit(-1, 'info', 'Los radiotelescopios captan una señal que no viene de la Tierra');
  }
  for (const m of Object.values(s.missions)) {
    if (m.kind !== 'flight' && m.kind !== 'crew') continue;
    if (m.trouble === undefined) {
      // El primer vuelo de cada nación siempre sale bien
      if (g.player(m.owner).flights > 0 && m.arriveAt - s.now > HOUR && nextRandom(s) < 0.02 * dt) { m.trouble = s.now + TROUBLE_H * HOUR; m.arriveAt += TROUBLE_H * HOUR; g.emit(-1, 'bad', `Avería en la cápsula de ${g.player(m.owner).name}: quedan ${TROUBLE_H} horas de oxígeno`); }
    } else if (m.trouble && s.now >= m.trouble) {
      delete s.missions[m.id];
      for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[m.owner] = Math.max(-100, c.attitude[m.owner] - 6);
      g.emit(-1, 'bad', `Nadie llegó a tiempo: el mundo llora a la tripulación de ${g.player(m.owner).name}`);
    }
  }
  for (const x of Object.values(s.sites)) {
    if (!isColony(x) || x.autonomy) continue;
    const size = x.modules.mine + x.modules.lab + x.modules.driver, before = moodOf(x);
    x.mood = Math.max(0, Math.min(100, before - (0.25 + Math.max(0, size - x.modules.habitat) * 0.15) * dt));
    if (before >= 25 && x.mood < 25) g.emit(x.owner, 'bad', `${x.name} pide provisiones o autonomía: habla de independencia`);
    if (x.mood > 0) continue;
    delete s.sites[x.id]; q.free.push({ body: x.body, name: x.name, modules: x.modules, at: s.now });
    g.emit(-1, 'bad', `${x.name} se declara independiente de ${g.player(x.owner).name}`); g.economy();
  }
}

/** Una sonda ha llegado al cometa: la primera se lleva la foto del siglo. */
export function cometPhoto(g: Game, p: Player): void {
  const q = g.state.deep;
  if (q.comet !== -1) return;
  q.comet = p.slot; insight(p, 150); p.stock.money += 500;
  for (const c of Object.values(g.state.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 6);
  g.emit(-1, 'good', `La foto del siglo: ${p.name} retrata el núcleo del cometa Encke`);
}

export function deepCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, q = s.deep, x = q.signal;
  switch (m.type) {
    case 'listen':
      if (!x || x.solver !== -1) return 'No hay ninguna señal que escuchar';
      if (signalCells(p, x.heard[p.slot]) >= CELLS) return 'Ya tienes la señal completa';
      if (!g.pay(p, LISTEN_COST)) return 'No tienes recursos suficientes';
      x.heard[p.slot]++; return null;
    case 'decode':
      if (!x || x.solver !== -1) return 'No hay ninguna señal por descifrar';
      if (!own(GLYPHS, m.glyph)) return 'Interpretación no válida';
      if (s.now < x.wrong[p.slot]) return 'Tus lingüistas aún revisan el último error';
      if (m.glyph !== x.id) { x.wrong[p.slot] = s.now + WRONG_H * HOUR; g.emit(p.slot, 'bad', `No era eso. Tus lingüistas necesitan ${WRONG_H} horas`); return null; }
      x.solver = p.slot; insight(p, 120); g.emit(-1, 'good', `${p.name} descifra la señal: ${GLYPHS[x.id]!.name.toLowerCase()}`); return null;
    case 'contact': {
      if (!x || x.solver !== p.slot || x.choice) return 'No tienes esa decisión en tus manos';
      const foe = s.players[1 - p.slot]!;
      if (m.choice === 'keep') { grantEffect(g, p, 'contact', 'Archivo de la señal', { science: 0.15 }); g.emit(p.slot, 'good', 'El archivo de la señal queda bajo llave: +15 % de ciencia'); }
      else if (m.choice === 'publish') { insight(foe, 100); for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 15); g.emit(-1, 'good', `${p.name} publica la señal: no estamos solos`); }
      else if (m.choice === 'answer') {
        if (nextRandom(s) < 0.6) { grantEffect(g, p, 'contact', 'Regalo de las estrellas', { production: 0.12, spaceSpeed: 0.3 }); g.emit(-1, 'good', `Llega respuesta para ${p.name}: un regalo`); }
        else { s.nextThreat = Math.min(s.nextThreat, 1); g.emit(-1, 'bad', 'Alguien ha oído la respuesta. Y no parece amistoso'); }
      } else return 'Decisión no válida';
      x.choice = m.choice; return null;
    }
    case 'hunt': {
      const u = own(s.units, m.unit), t = own(s.missions, m.mission);
      if (!u || u.owner !== p.slot || u.kind !== 'corsair') return 'Hace falta un corsario espacial';
      if (!t || !ESCORTABLE.has(t.kind) || (t.owner !== p.slot && !tracks(s, p.slot))) return 'Esa misión no está a tu alcance';
      if (t.owner === p.slot) { t.escort = (t.escort ?? 0) + u.hp; delete s.units[u.id]; return null; }
      if (!atWar(s)) return TRUCE;
      if (t.arriveAt - s.now < HUNT_H * HOUR) return 'Está a punto de llegar: no hay tiempo';
      const id = g.id('n');
      s.missions[id] = { id, owner: p.slot, kind: 'hunt', body: t.body, site: t.id, lat: 0, lon: 0, strength: u.hp, from: u.pos, departAt: s.now, arriveAt: s.now + HUNT_H * HOUR };
      delete s.units[u.id]; return null;
    }
    case 'rescue': {
      const t = own(s.missions, m.mission);
      if (!t?.trouble) return 'Nadie ha pedido ayuda';
      if (!g.pay(p, RESCUE_COST)) return 'No tienes recursos suficientes';
      t.trouble = 0;
      if (t.owner === p.slot) { g.emit(p.slot, 'good', 'La tripulación está a salvo y sigue su viaje'); return null; }
      for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 12);
      g.emit(-1, 'good', `${p.name} rescata a la tripulación de ${g.player(t.owner).name}. El mundo lo celebra`); return null;
    }
    case 'supply': case 'autonomy': {
      const b = own(s.sites, m.site);
      if (!b || b.owner !== p.slot || !isColony(b)) return 'Esa colonia no es tuya';
      if (b.autonomy) return 'Ya es autónoma';
      if (m.type === 'autonomy') { b.autonomy = true; b.mood = 70; g.emit(p.slot, 'info', `${b.name} ya se gobierna sola`); }
      else { if (!g.pay(p, SUPPLY_COST)) return 'No tienes recursos suficientes'; b.mood = Math.min(100, moodOf(b) + 35); }
      g.economy(); return null;
    }
    case 'annexColony': {
      const i = q.free.findIndex(f => f.body === m.body && f.at === m.at), f = q.free[i];
      if (!f) return 'Esa colonia ya no existe';
      if (!p.techs[BODIES[f.body]!.tech]) return 'Aún no sabes llegar hasta allí';
      if (f.body !== 'moon' && Object.values(s.sites).some(y => y.body === f.body)) { q.free.splice(i, 1); return 'Otra base ocupa ya ese mundo'; }
      if (!g.pay(p, { money: FREE_PRICE })) return `Cuesta ${FREE_PRICE} de dinero`;
      const id = g.id('b'); q.free.splice(i, 1);
      s.sites[id] = { id, owner: p.slot, body: f.body, name: f.name, lat: 10, lon: 20, hp: 100, modules: f.modules, queue: [], foundedAt: s.now, mood: 70 };
      g.emit(-1, 'info', `${f.name} se une a ${p.name}`); g.economy(); return null;
    }
    default: return 'Orden desconocida';
  }
}
/** Hace falta un satélite o una estación propia para seguir el tráfico del rival. */
export const tracks = (s: GameState, slot: Slot) => Object.values(s.satellites).some(x => x.owner === slot) || Object.values(s.sites).some(x => x.owner === slot && x.body === 'orbit');
