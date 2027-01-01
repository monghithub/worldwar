import { HOUR, own, type Command, type Game } from './engine.ts';
import { distanceKm } from './geo.ts';
import { nextRandom } from './rng.ts';
import type { Player, Slot, Unit } from './types.ts';

export type General = { id: string; name: string; trait: string; xp: number; unit: string | null; restUntil: number };
/** Cada nivel refuerza el rasgo; `base` es su valor en el nivel 1. */
export const TRAITS: Record<string, { name: string; about: string; base: number }> = {
  lion: { name: 'León', about: 'más daño en combate', base: 0.15 },
  rock: { name: 'Roca', about: 'menos daño recibido', base: 0.13 },
  siege: { name: 'Martillo', about: 'más daño a las guarniciones', base: 0.3 },
  medic: { name: 'Protector', about: 'recupera soldados cada hora', base: 0.02 },
  idol: { name: 'Ídolo', about: 'menos descontento cada hora donde está', base: 2 },
};
export const MAX_GENERALS = 3, GENERAL_KM = 250;
export const generalCost = (p: Pick<Player, 'generals'>) => ({ money: 500 * (p.generals.length + 1) });
export const levelOf = (x: Pick<General, 'xp'>) => (x.xp >= 40 ? 3 : x.xp >= 12 ? 2 : 1);
export const traitPower = (x: General) => TRAITS[x.trait]!.base * (1 + 0.4 * (levelOf(x) - 1));
const NAMES = ['Valeria Montes', 'Iván Roca', 'Aiko Tanabe', 'Samuel Okoro', 'Greta Lindqvist', 'Tariq Haddad', 'Lucía Ferreira', 'Marek Nowicki', 'Amara Diallo', 'Hugo Castell', 'Irina Sokol', 'Rafael Quiroga', 'Mei Huang', 'Jonas Brandt', 'Nadia Benali', 'Óscar Villar'];

/** Mejor general propio de ese rasgo que alcanza a la unidad; 0 si no hay. */
export function command(g: Game, u: Unit, trait: string): number {
  let best = 0;
  for (const x of g.player(u.owner).generals) {
    const at = x.trait === trait && x.unit ? g.state.units[x.unit] : undefined;
    if (at && (at === u || distanceKm(at.pos, u.pos) < GENERAL_KM)) best = Math.max(best, traitPower(x));
  }
  return best;
}
export function generalCommand(g: Game, p: Player, m: Command): string | null {
  if (m.type === 'hireGeneral') {
    const trait = String(m.trait);
    if (!own(TRAITS, trait)) return 'Rasgo no válido';
    if (p.generals.length >= MAX_GENERALS) return `Como mucho ${MAX_GENERALS} generales`;
    if (!g.pay(p, generalCost(p))) return 'No tienes dinero suficiente';
    const taken = new Set((g.state.players as Player[]).flatMap(q => q.generals.map(x => x.name))), free = NAMES.filter(n => !taken.has(n));
    p.generals.push({ id: g.id('g'), name: free[Math.floor(nextRandom(g.state) * free.length)]!, trait, xp: 0, unit: null, restUntil: 0 });
    return null;
  }
  const x = p.generals.find(q => q.id === m.general);
  if (!x) return 'Ese general no está a tus órdenes';
  if (m.unit === null) { x.unit = null; return null; }
  const u = own(g.state.units, m.unit);
  if (!u || u.owner !== p.slot || g.stats(u).domain === 'static') return 'Elige una unidad tuya que pueda moverse';
  if (g.state.now < x.restUntil) return 'Se está recuperando de sus heridas';
  if (p.generals.some(q => q !== x && q.unit === u.id)) return 'Esa unidad ya tiene general';
  x.unit = u.id;
  return null;
}
/** Al perder su unidad, un general puede caer con ella o salvarse herido. */
export function generalFalls(g: Game, u: Unit): void {
  const p = g.player(u.owner), x = p.generals.find(q => q.unit === u.id);
  if (!x) return;
  x.unit = null;
  if (nextRandom(g.state) < 0.4) { p.generals = p.generals.filter(q => q !== x); g.emit(-1, 'bad', `${x.name}, general de ${p.name}, ha caído en combate`, u.pos); return; }
  x.restUntil = g.state.now + 24 * HOUR;
  g.emit(p.slot, 'bad', `${x.name} ha escapado con heridas. Vuelve en 24 horas`, u.pos);
}
export function stepGenerals(g: Game, dt: number): void {
  const s = g.state;
  for (const p of s.players as Player[]) for (const x of p.generals) {
    const u = x.unit ? s.units[x.unit] : undefined;
    if (!u) { x.unit = null; continue; }
    if (u.fightingUntil > s.now) { const was = levelOf(x); x.xp += dt; if (levelOf(x) > was) g.emit(p.slot, 'good', `${x.name} asciende al nivel ${levelOf(x)}`, u.pos); }
    if (x.trait === 'medic') for (const v of Object.values(s.units)) if (v.owner === p.slot && distanceKm(v.pos, u.pos) < GENERAL_KM) v.hp = Math.min(v.size * g.stats(v).hp, v.hp + v.size * g.stats(v).hp * traitPower(x) * dt);
    if (x.trait === 'idol') { const id = g.countryAt(u.pos), c = id ? s.countries[id] : undefined; if (c && c.owner === p.slot) c.unrest = Math.max(0, c.unrest - traitPower(x) * dt); }
  }
}
export const besieger = (g: Game, slot: Slot, country: string) => g.player(slot).generals.some(x => x.unit && g.state.units[x.unit] && g.countryAt(g.state.units[x.unit]!.pos) === country);
