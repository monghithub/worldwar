import { HOUR, own, powerOf, type Command, type Game } from './engine.ts';
import { distanceKm } from './geo.ts';
import type { LatLon } from './geo.ts';
import { nextRandom } from './rng.ts';
import { fits, newClue, type Dossier } from './tradecraft.ts';
import type { GameState, Nation, Player, Slot } from './types.ts';

/** Estado de los modos con reglas propias: capital oculta, cerco, vuelta al mundo y botín final. */
export type Arena = {
  /** País donde se esconde cada Gobierno, desde cuándo puede volver a mudarse y pistas que tiene cada jugador sobre el otro. */
  hideout: [string, string] | null; moveAt: [number, number]; files: [Dossier, Dossier]; leakAt: number;
  eye: { lat: number; lon: number; radius: number } | null;
  /** Horas seguidas con un país en cada continente. */
  tour: [number, number];
  pot: number; vault: [Deal | null, Deal | null]; until: number | null;
};
export type Deal = 'share' | 'take';
export const CONTINENTS: Record<string, string> = { Africa: 'África', Asia: 'Asia', Europe: 'Europa', 'North America': 'América del Norte', 'South America': 'América del Sur', Oceania: 'Oceanía' };
export const HIDE_COST = 250, HIDE_COOLDOWN_H = 12, LEAK_HOURS = 20;
export const EYE = { start: 9000, end: 1200, calm: 10, hours: 84 } as const;
export const TOUR_HOURS = 12;
export const LOOT = { waves: 6, perWave: 400, decide: 12 } as const;
const empty = (): Dossier => ({ agent: '', clues: [], no: [] });
export const freshArena = (): Arena => ({ hideout: null, moveAt: [0, 0], files: [empty(), empty()], leakAt: 0, eye: null, tour: [0, 0], pot: 0, vault: [null, null], until: null });
const owned = (g: Game, slot: Slot) => g.nations.filter(n => g.state.countries[n.id]!.owner === slot);

export function setUpArena(g: Game): void {
  const s = g.state, a = (s.arena = freshArena());
  if (s.mode === 'hidden') { a.hideout = [g.player(0).home, g.player(1).home]; a.leakAt = s.now + LEAK_HOURS * HOUR; }
  if (s.mode === 'siege') {
    // El ojo cae en tierra, a una distancia parecida de las dos capitales
    const p = g.nation[g.player(0).home]!.capital, q = g.nation[g.player(1).home]!.capital;
    const pool = g.nations.filter(n => n.playable && powerOf(n) > 1.5 && !s.players.some(x => x!.home === n.id)).map(n => ({ n, v: Math.abs(distanceKm(n.capital, p) - distanceKm(n.capital, q)) + Math.max(distanceKm(n.capital, p), distanceKm(n.capital, q)) * 0.25 })).sort((x, y) => x.v - y.v).slice(0, 12);
    const { capital } = pool[Math.floor(nextRandom(s) * pool.length)]!.n; a.eye = { lat: capital.lat, lon: capital.lon, radius: EYE.start };
  }
}
export const inEye = (e: NonNullable<Arena['eye']>, p: LatLon) => distanceKm(e, p) <= e.radius;
/** Radio del ojo tras `h` horas de partida: calma al principio y después se cierra a ritmo constante. */
export const eyeRadius = (h: number) => EYE.start - (EYE.start - EYE.end) * Math.max(0, Math.min(1, (h - EYE.calm) / (EYE.hours - 12 - EYE.calm)));
export const continentsOf = (s: { countries: Record<string, { owner: number }> }, slot: Slot, nations: readonly Nation[]) => new Set(nations.filter(n => s.countries[n.id]!.owner === slot && Object.hasOwn(CONTINENTS, n.continent)).map(n => n.continent));
/** Suma de peso económico de lo que domina un jugador dentro del ojo. */
export const eyeScore = (s: { countries: Record<string, { owner: number }> }, e: NonNullable<Arena['eye']>, slot: Slot, nations: readonly Nation[]) => nations.reduce((t, n) => t + (s.countries[n.id]!.owner === slot && inEye(e, n.capital) ? powerOf(n) : 0), 0);

/** Da al jugador una pista sobre el escondite del Gobierno rival. */
export function leakHideout(g: Game, to: Slot, how: string): void {
  const a = g.state.arena, foe = (1 - to) as Slot;
  if (!a.hideout) return;
  if (newClue(g, a.files[to], g.nation[a.hideout[foe]]!)) g.emit(to, 'good', `${how}: tienes una pista nueva sobre el Gobierno enemigo`);
}
/** Un país ha cambiado de manos. */
export function arenaTaken(g: Game, n: Nation, by: Slot, before: number): void {
  const s = g.state, a = s.arena, foe = (1 - by) as Slot;
  if (!a.hideout || before !== foe) return;
  if (a.hideout[foe] === n.id) { g.finish(by, 'government'); return; }
  if (!a.files[by].no.includes(n.id)) a.files[by].no.push(n.id);
  leakHideout(g, by, `Documentos hallados en ${n.capital.name}`);
}
function relocate(g: Game, slot: Slot, id: string): void { const a = g.state.arena; a.hideout![slot] = id; a.files[1 - slot] = empty(); }

export function stepArena(g: Game, dt: number): void {
  const s = g.state, a = s.arena, h = (s.now - s.startedAt) / HOUR;
  if (a.hideout) {
    for (const p of s.players as Player[]) if (s.countries[a.hideout[p.slot]]!.owner !== p.slot) {
      // Lo ha perdido por una revuelta, no por el rival: huye al país más fuerte que le quede
      const to = owned(g, p.slot).sort((x, y) => powerOf(y) - powerOf(x))[0];
      if (!to) { g.finish((1 - p.slot) as Slot, 'government'); return; }
      relocate(g, p.slot, to.id); g.emit(p.slot, 'bad', `Tu Gobierno huye y se refugia en ${to.name}`);
    }
    if (s.now >= a.leakAt) { a.leakAt = s.now + LEAK_HOURS * HOUR; for (const k of [0, 1] as const) leakHideout(g, k, 'Una filtración a la prensa'); }
  }
  if (a.eye) {
    a.eye.radius = eyeRadius(h);
    for (const n of g.nations) { const c = s.countries[n.id]!; if (inEye(a.eye, n.capital)) continue; c.ruin = Math.min(0.9, (c.ruin ?? 0) + 0.03 * dt); if (c.garrison > 0) c.garrison *= 1 - 0.06 * dt; }
    for (const u of Object.values(s.units)) if (!u.carrier && g.stats(u).domain === 'land' && !inEye(a.eye, u.pos)) { u.hp -= g.stats(u).hp * u.size * 0.035 * dt; if (u.hp <= 0) g.destroy(u, null); }
    for (const p of s.players as Player[]) p.score = Math.round(eyeScore(s, a.eye, p.slot, g.nations) * 10) / 10;
    if (h >= EYE.hours) { const [x, y] = [g.player(0), g.player(1)]; g.finish(x.score === y.score ? (x.productionShare >= y.productionShare ? 0 : 1) : x.score > y.score ? 0 : 1, 'eye'); }
  }
  if (s.mode === 'tour') for (const p of s.players as Player[]) {
    const n = continentsOf(s, p.slot, g.nations).size, all = n === Object.keys(CONTINENTS).length; p.score = n;
    if (all && a.tour[p.slot] === 0) g.emit(-1, 'bad', `${p.name} pisa los seis continentes. Si aguanta ${TOUR_HOURS} horas, gana`);
    a.tour[p.slot] = all ? a.tour[p.slot] + dt : 0;
    if (a.tour[p.slot] >= TOUR_HOURS) { g.finish(p.slot, 'tour'); return; }
  }
  if (a.until !== null && (a.vault.every(Boolean) || s.now >= a.until)) {
    const [x, y] = a.vault.map(d => d ?? 'share');
    if (x === y) g.finish(0, x === 'share' ? 'shared' : 'greed'); else g.finish(x === 'take' ? 0 : 1, 'robbed');
  }
}
/** Cada oleada rechazada engorda el botín. */
export function lootWave(g: Game): void { const s = g.state; if (s.mode !== 'loot') return; s.arena.pot = Math.round(s.wave * LOOT.perWave * (0.5 + s.integrity / 200)); }
/** La Tierra se ha salvado: toca decidir qué se hace con el botín. */
export function openVault(g: Game): void {
  const s = g.state; if (s.arena.until !== null) return;
  s.arena.until = s.now + LOOT.decide * HOUR; lootWave(g);
  g.emit(-1, 'good', `La Tierra se ha salvado. Hay ${s.arena.pot} millones en la cámara y ${LOOT.decide} horas para decidir en secreto qué hacer`);
}
export function arenaCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, a = s.arena;
  if (m.type === 'vault') {
    if (a.until === null) return 'La cámara está cerrada';
    if (a.vault[p.slot]) return 'Ya has decidido';
    if (m.deal !== 'share' && m.deal !== 'take') return 'Elige repartir o quedártelo';
    a.vault[p.slot] = m.deal; g.emit((1 - p.slot) as Slot, 'info', `${p.name} ya ha decidido qué hacer con el botín`); return null;
  }
  if (!a.hideout) return 'En este modo el Gobierno no se esconde';
  const n = own(g.nation, m.country);
  if (!n || s.countries[n.id]!.owner !== p.slot) return 'Ese país no es tuyo';
  if (a.hideout[p.slot] === n.id) return 'Tu Gobierno ya está ahí';
  if (s.now < a.moveAt[p.slot]) return 'El Gobierno acaba de mudarse';
  if (s.countries[n.id]!.occupation) return 'Ese país está siendo ocupado';
  if (!g.pay(p, { money: HIDE_COST })) return `Mudar el Gobierno cuesta ${HIDE_COST} de dinero`;
  relocate(g, p.slot, n.id); a.moveAt[p.slot] = s.now + HIDE_COOLDOWN_H * HOUR;
  g.emit(p.slot, 'good', `Tu Gobierno se esconde ahora en ${n.name}. Las pistas de tu rival ya no sirven`);
  return null;
}
/** Lo que cada jugador puede saber: ni el escondite ajeno ni lo que ha decidido el otro. */
export const arenaFor = (s: GameState, slot: Slot) => ({ hideout: s.arena.hideout?.[slot] ?? null, rivalHideout: s.phase === 'ended' ? s.arena.hideout?.[1 - slot] ?? null : null, moveAt: s.arena.moveAt[slot], file: s.arena.files[slot]!, leakAt: s.arena.leakAt, eye: s.arena.eye, tour: s.arena.tour, pot: s.arena.pot, until: s.arena.until, deal: s.arena.vault[slot], rivalDecided: !!s.arena.vault[1 - slot], rivalDeal: s.phase === 'ended' ? s.arena.vault[1 - slot] : null });
export const suspects = (nations: readonly Nation[], countries: Record<string, { owner: number }>, foe: Slot, d: Dossier) => nations.filter(n => countries[n.id]!.owner === foe && fits(n, d));

// ───────── Carta: guerra continental ─────────
/** Con la carta puesta, solo se combate en los continentes de las dos capitales. */
export const inTheater = (s: Pick<GameState, 'rules'>, nation: Record<string, Nation>, homes: readonly (string | undefined)[], id: string) => !s.rules.includes('continent') || homes.some(h => h && nation[h]?.continent === nation[id]!.continent);
