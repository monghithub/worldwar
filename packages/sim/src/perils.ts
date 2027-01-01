import type { Cost, Resource } from './catalog.ts';
import { HOUR, own, powerOf, type Command, type Game } from './engine.ts';
import { grantEffect } from './frontier.ts';
import { distanceKm, type LatLon } from './geo.ts';
import { makeRoute, routePosition } from './nav.ts';
import { paceOf } from './rules.ts';
import { nextRandom } from './rng.ts';
import { insight } from './spaceops.ts';
import { detected, hoursLeft, hurt, isCoop, spawnThreat } from './threats.ts';
import type { GameState, Player, Route, Slot, Threat, Unit } from './types.ts';
import { modeOf } from './modes.ts';

export type Composition = 'iron' | 'rubble' | 'ice' | 'glow';
export type Perils = {
  /** País y crecimiento (0..1) de la planta alienígena. */
  seed: Record<string, number>; nextSeed: number;
  beast: { hp: number; maxHp: number; route: Route; prey: string; until: number; dealt: [number, number] } | null; nextBeast: number;
  /** El gran impacto: lo que ha respondido cada uno, en secreto hasta que vence el plazo. */
  doom: { threat: string; until: number; pledge: [boolean | null, boolean | null] } | null; doomAt: number;
  moons: { owner: Slot; name: string; comp: Composition; size: number }[];
};
export const freshPerils = (): Perils => ({ seed: {}, nextSeed: 64, beast: null, nextBeast: 44, doom: null, doomAt: 84, moons: [] });

// ───────── Composición y captura ─────────
export const COMPOSITION: Record<Composition, { name: string; about: string; missile: number; impactor: number; push: number; income: Cost }> = {
  iron: { name: 'hierro', about: 'Macizo: las explosiones le hacen la mitad. Se deja empujar.', missile: 0.5, impactor: 0.8, push: 1.4, income: { metals: 9 } },
  rubble: { name: 'escombros', about: 'Un montón de grava: se deshace con facilidad, pero no hay forma de empujarlo.', missile: 1.3, impactor: 1.3, push: 0.25, income: { rare: 2.5 } },
  ice: { name: 'hielo', about: 'El calor lo vaporiza: los misiles le hacen el doble.', missile: 2, impactor: 0.8, push: 1, income: { food: 15 } },
  glow: { name: 'roca radiactiva', about: 'Los impactadores funcionan mejor. Si cae, el planeta se calienta.', missile: 0.8, impactor: 1.4, push: 1, income: { uranium: 1.5 } },
};
export const INSPECT_COST: Cost = { money: 120 }, CAPTURE_MAX = 2, MOONS_MAX = 3;
export const pickComposition = (s: GameState): Composition => (['iron', 'rubble', 'ice', 'glow'] as const)[Math.floor(nextRandom(s) * 4)]!;
export const moonIncome = (q: Perils, slot: Slot): Cost => { const out: Cost = {}; for (const m of q.moons) if (m.owner === slot) for (const [r, v] of Object.entries(COMPOSITION[m.comp].income) as [Resource, number][]) out[r] = (out[r] ?? 0) + v * m.size; return out; };

// ───────── La semilla ─────────
export const BURN_COST: Cost = { money: 120, energy: 40 }, HARVEST_MIN = 0.45;
export const blight = (s: GameState, id: string) => 0.55 * (s.perils.seed[id] ?? 0);
export function plantSeed(g: Game, id: string): void {
  const q = g.state.perils;
  if (q.seed[id] !== undefined) return;
  q.seed[id] = 0.12; g.emit(-1, 'bad', `Algo que no es de este mundo ha germinado en ${g.nation[id]!.name}`, g.nation[id]!.capital);
}
function grow(g: Game, dt: number): void {
  const s = g.state, q = s.perils;
  for (const [id, v] of Object.entries(q.seed)) {
    q.seed[id] = Math.min(1, v + 0.025 * dt);
    if (v < 0.6 || nextRandom(s) > 0.06 * dt) continue;
    const near = g.nation[id]!.neighbors.filter(n => q.seed[n] === undefined && g.nation[n]?.playable), to = near[Math.floor(nextRandom(s) * near.length)];
    if (to) { q.seed[to] = 0.1; g.emit(-1, 'bad', `La planta alienígena cruza la frontera: ${g.nation[to]!.name}`, g.nation[to]!.capital); }
  }
}

// ───────── El leviatán ─────────
export const BEAST_HP = 900, BEAST_H = 48, BEAST_KM = 450, TROPHY = { seaAttack: 0.18, seaSpeed: 0.15 };
export const beastAt = (b: NonNullable<Perils['beast']>, now: number): LatLon => routePosition(b.route, now);
function swim(g: Game, from: LatLon | null): { route: Route; prey: string } | null {
  const s = g.state, ports = g.nations.filter(n => n.playable && n.port), held = ports.filter(n => s.countries[n.id]!.owner !== -1), some = () => { const pool = nextRandom(s) < 0.5 && held.length ? held : ports; return pool[Math.floor(nextRandom(s) * pool.length)]!; };
  const start = from ?? g.nav.nearest(some().port!, 'sea', 8);
  for (let i = 0; start && i < 3; i++) { const n = some(), to = g.nav.nearest(n.port!, 'sea', 8), path = to && g.nav.findPath(start, to, 'sea'); if (path && path.length > 1) return { route: makeRoute(path, s.now, 45), prey: n.id }; }
  return null;
}
function beast(g: Game, dt: number): void {
  const s = g.state, q = s.perils, b = q.beast;
  if (!b) {
    if ((q.nextBeast -= dt * paceOf(s)) > 0) return;
    const x = swim(g, null); q.nextBeast = 70 + nextRandom(s) * 30;
    if (x) { q.beast = { hp: BEAST_HP, maxHp: BEAST_HP, until: s.now + BEAST_H * HOUR, dealt: [0, 0], ...x }; g.emit(-1, 'bad', 'Los sonares captan algo enorme que sube desde el fondo', beastAt(q.beast, s.now)); }
    return;
  }
  const at = beastAt(b, s.now);
  if (s.now >= b.route.times.at(-1)!) {
    const c = s.countries[b.prey]!; c.ruin = Math.min(0.7, (c.ruin ?? 0) + 0.12); g.emit(-1, 'bad', `El leviatán destroza el puerto de ${g.nation[b.prey]!.name}`, at); g.economy();
    Object.assign(b, swim(g, at) ?? { route: { points: [at, at], times: [s.now, s.now + 6 * HOUR] } });
  }
  let bite = 34 * dt;
  for (const u of Object.values(s.units) as Unit[]) {
    if (u.carrier || b.hp <= 0) continue;
    const d = distanceKm(u.pos, at); if (d > BEAST_KM) continue;
    const st = g.stats(u); if (st.attack.sea <= 0) continue;
    const hit = Math.min(b.hp, st.attack.sea * 0.5 * u.size * dt); b.hp -= hit; b.dealt[u.owner] += hit; u.fightingUntil = s.now + 0.3 * HOUR;
    if (bite > 0 && d < 250 && st.domain === 'sea') { const k = Math.min(bite, 20 * dt); bite -= k; hurt(g, u.id, k); }
  }
  if (b.hp <= 0) {
    q.beast = null; const [x, y] = b.dealt, best: Slot = x >= y ? 0 : 1, total = x + y || 1;
    for (const k of [0, 1] as const) if (b.dealt[k]) { const part = b.dealt[k] / total, p = g.player(k); p.stock.money += 1200 * part; p.stock.food += 600 * part; insight(p, 120 * part); }
    grantEffect(g, g.player(best), 'trophy', 'Trofeo del leviatán', TROPHY); g.emit(-1, 'good', `${g.player(best).name} da caza al leviatán`, at);
  } else if (s.now >= b.until) { q.beast = null; g.emit(-1, 'info', 'El leviatán vuelve a las profundidades', at); }
}

// ───────── El gran impacto ─────────
export const DOOM_H = 12, DOOM_SIZE = 6, DOOM_COST: Cost = { money: 900, metals: 150, energy: 100 };
function doom(g: Game): void {
  const s = g.state, q = s.perils, d = q.doom;
  if (!d) {
    q.doomAt = 1e9; const t = spawnThreat(g, 'asteroid', DOOM_SIZE, 36); t.name = 'Segador'; t.warned = [true, true];
    q.doom = { threat: t.id, until: s.now + DOOM_H * HOUR, pledge: [null, null] };
    g.emit(-1, 'bad', `Segador, el mayor asteroide en un siglo, caerá en 36 horas. Hay ${DOOM_H} para pagar la misión que lo pare, y basta con que pague uno`, t); return;
  }
  q.doom = null; const t = s.threats.find(x => x.id === d.threat), paid = ([0, 1] as const).filter(k => d.pledge[k]);
  if (!t) { for (const k of paid) refund(g.player(k)); return; }
  if (!paid.length) { g.emit(-1, 'bad', 'Nadie ha pagado la misión. Segador sigue su curso', t); return; }
  s.threats = s.threats.filter(x => x !== t);
  for (const k of paid) { for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[k] = Math.min(100, c.attitude[k] + (paid.length === 1 ? 22 : 10)); insight(g.player(k), 120); if (paid.length === 2) { g.player(k).stock.money += 450; } }
  g.emit(-1, 'good', paid.length === 2 ? 'Los dos pagáis la misión: Segador se hace polvo y la factura queda en la mitad' : `${g.player(paid[0]!).name} paga a solas y salva el planeta. El mundo entero lo sabe`);
}
const refund = (p: Player) => { for (const [r, v] of Object.entries(DOOM_COST) as [Resource, number][]) p.stock[r] += v; };

export function stepPerils(g: Game, dt: number): void {
  const s = g.state, q = s.perils;
  if (Object.keys(q.seed).length) grow(g, dt);
  else if (modeOf(s).threats && (q.nextSeed -= dt * paceOf(s)) <= 0) { const pool = g.nations.filter(n => n.playable && s.countries[n.id]!.owner === -1 && powerOf(n) > 0.5 && n.neighbors.length > 1); q.nextSeed = 90; if (pool.length) plantSeed(g, pool[Math.floor(nextRandom(s) * pool.length)]!.id); }
  beast(g, dt);
  if (q.doom ? s.now >= q.doom.until : !isCoop(g) && modeOf(s).threats && (q.doomAt -= dt * paceOf(s)) <= 0) doom(g);
}

export function perilCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, q = s.perils;
  switch (m.type) {
    case 'inspect': case 'capture': {
      const t = s.threats.find(x => x.id === m.threat);
      if (!t || t.kind !== 'asteroid' || !detected(g, p.slot, t)) return 'Asteroide no válido';
      if (m.type === 'inspect') {
        if (t.known?.[p.slot]) return 'Ya sabes de qué está hecho';
        if (!g.pay(p, INSPECT_COST)) return 'No tienes recursos suficientes';
        t.known ??= [false, false]; t.known[p.slot] = true; return null;
      }
      const u = own(s.units, m.unit);
      if (!u || u.owner !== p.slot || u.kind !== 'miner') return 'Hace falta una nave minera';
      if (!t.known?.[p.slot]) return 'Antes hay que inspeccionarlo';
      if (t.size > CAPTURE_MAX) return 'Demasiado grande para remolcarlo';
      if (hoursLeft(t, s.now) < 6) return 'Ya no da tiempo: hacen falta 6 horas';
      if (q.moons.filter(x => x.owner === p.slot).length >= MOONS_MAX) return `No puedes manejar más de ${MOONS_MAX} asteroides`;
      delete s.units[u.id]; s.threats = s.threats.filter(x => x !== t); q.moons.push({ owner: p.slot, name: t.name, comp: t.comp ?? 'iron', size: t.size }); s.defended[p.slot] += Math.round(t.maxHp / 10);
      g.emit(-1, 'good', `${p.name} deja ${t.name} en órbita: la Tierra tiene otra luna`); g.economy(); return null;
    }
    case 'burn': case 'harvest': {
      const id = String(m.country), v = own(q.seed, id);
      if (v === undefined) return 'Ahí no crece nada raro';
      if (m.type === 'burn') {
        if (!g.pay(p, BURN_COST)) return 'No tienes recursos suficientes';
        if ((q.seed[id] = v - 0.45) <= 0) { delete q.seed[id]; g.emit(-1, 'good', `${g.nation[id]!.name} queda limpio`, g.nation[id]!.capital); }
        const c = s.countries[id]!; if (c.owner === -1) c.attitude[p.slot] = Math.min(100, c.attitude[p.slot] + 12);
      } else {
        if (s.countries[id]!.owner !== p.slot) return 'Solo puedes cosechar en tus países';
        if (v < HARVEST_MIN) return 'Aún es pequeña: espera a que crezca';
        q.seed[id] = v - 0.3; p.stock.rare += 70; insight(p, 70); g.emit(p.slot, 'good', `Cosecha alienígena en ${g.nation[id]!.name}: +70 tierras raras, +70 ciencia`);
      }
      g.economy(); return null;
    }
    case 'pledge':
      if (!q.doom) return 'No hay nada que decidir';
      if (q.doom.pledge[p.slot] !== null) return 'Ya has respondido';
      if (m.yes === true && !g.pay(p, DOOM_COST)) return 'No tienes recursos suficientes';
      q.doom.pledge[p.slot] = m.yes === true; return null;
    default: return 'Orden desconocida';
  }
}
export const perilsFor = (q: Perils, slot: Slot): Perils => ({ ...q, seed: Object.fromEntries(Object.entries(q.seed).map(([k, v]) => [k, Math.ceil(v * 20) / 20])), nextSeed: 0, nextBeast: 0, doomAt: 0, beast: q.beast && { ...q.beast, hp: Math.ceil(q.beast.hp), dealt: q.beast.dealt.map(Math.round) as [number, number] }, doom: q.doom && { ...q.doom, pledge: q.doom.pledge.map((x, k) => (k === slot ? x : null)) as [boolean | null, boolean | null] } });
/** El jugador solo conoce la composición de lo que ha inspeccionado. */
export const threatFor = (t: Threat, slot: Slot): Threat => { const { comp, known, ...x } = t; return known?.[slot] ? { ...x, ...(comp ? { comp } : {}), known: [slot === 0, slot === 1] } : x; };
