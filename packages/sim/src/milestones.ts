import { BODIES } from './bodies.ts';
import type { Game } from './engine.ts';
import type { Player, Site } from './types.ts';

/** Hitos espaciales. Se registran en todos los modos; en la carrera espacial dan puntos. */
export type Milestone = { name: string; points: number; about: string; done: (g: Game, p: Player) => boolean };
const sats = (g: Game, p: Player) => Object.values(g.state.satellites).filter(s => s.owner === p.slot).length;
const sites = (g: Game, p: Player, f: (s: Site) => boolean = () => true) => Object.values(g.state.sites).filter(s => s.owner === p.slot && f(s));
const kind = (k: string) => (s: Site) => BODIES[s.body]!.kind === k;
const OUTER = new Set(['jupiter', 'saturn', 'uranus', 'neptune', 'far']);

export const MILESTONES: Record<string, Milestone> = {
  sputnik: { name: 'Primer satélite', points: 2, about: 'Pon un satélite en órbita.', done: (g, p) => sats(g, p) >= 1 },
  constellation: { name: 'Constelación', points: 2, about: 'Mantén 3 satélites en órbita a la vez.', done: (g, p) => sats(g, p) >= 3 },
  astronaut: { name: 'Alguien en órbita', points: 3, about: 'Lanza un vuelo tripulado y tráelo de vuelta o acóplalo a tu estación.', done: (_, p) => p.flights > 0 },
  station: { name: 'Hogar en el cielo', points: 3, about: 'Ten 4 astronautas a la vez en tu estación orbital.', done: (g, p) => sites(g, p, s => s.body === 'orbit' && (s.crew ?? 0) >= 4).length > 0 },
  explorer: { name: 'Gran gira', points: 3, about: 'Explora 4 mundos con sondas.', done: (_, p) => Object.keys(p.campaign).length >= 4 },
  asteroid: { name: 'Fiebre del platino', points: 3, about: 'Trae un cargamento de un asteroide.', done: (_, p) => Object.keys(p.cargo).length > 0 },
  moonfall: { name: 'Alunizaje', points: 4, about: 'Funda una base en la Luna.', done: (g, p) => sites(g, p, s => s.body === 'moon').length >= 1 },
  moonCity: { name: 'Ciudad lunar', points: 3, about: 'Lleva el hábitat de una base lunar a nivel 3.', done: (g, p) => sites(g, p, s => s.body === 'moon' && s.modules.habitat >= 3).length >= 1 },
  moonScience: { name: 'Observatorio lunar', points: 2, about: 'Construye un laboratorio fuera de la Tierra.', done: (g, p) => sites(g, p, s => s.modules.lab >= 1).length >= 1 },
  fusion: { name: 'Energía de las estrellas', points: 3, about: 'Domina la fusión nuclear.', done: (_, p) => !!p.techs.fusion },
  planet: { name: 'Otro mundo', points: 6, about: 'Funda una base más allá de la Luna.', done: (g, p) => sites(g, p, s => !['moon', 'orbit', 'star'].includes(BODIES[s.body]!.kind)).length >= 1 },
  outer: { name: 'Más allá del cinturón', points: 5, about: 'Llega a Júpiter, Saturno, Urano o Neptuno.', done: (g, p) => sites(g, p, s => OUTER.has(BODIES[s.body]!.group)).length >= 1 },
  threeWorlds: { name: 'Especie multiplanetaria', points: 5, about: 'Mantén bases en 3 mundos distintos.', done: (g, p) => new Set(sites(g, p).map(s => s.body)).size >= 3 },
  discovery: { name: 'Descubrimiento', points: 4, about: 'Completa el objetivo singular de una expedición.', done: (_, p) => Object.values(p.campaign).some(x => x >= 3) },
  star: { name: 'Interestelar', points: 10, about: 'Funda una colonia en otra estrella.', done: (g, p) => sites(g, p, kind('star')).length >= 1 },
};

/** Registra los hitos recién logrados y devuelve los puntos ganados por el jugador. */
export function checkMilestones(g: Game, p: Player): number {
  let won = 0;
  const other = g.state.players[1 - p.slot as 0 | 1];
  for (const [id, m] of Object.entries(MILESTONES)) {
    if (p.milestones[id] !== undefined || !m.done(g, p)) continue;
    const first = other?.milestones[id] === undefined;
    p.milestones[id] = g.state.now;
    won += first ? m.points : m.points / 2;
    g.emit(p.slot, 'good', `Hito: ${m.name}${first ? ', el primero de la historia' : ''}`);
    if (first && other) g.emit(other.slot, 'info', `${p.name} se adelanta: ${m.name}`);
  }
  return won;
}
