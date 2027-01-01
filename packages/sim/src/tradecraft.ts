import { TECHS } from './catalog.ts';
import { HOUR, own, type Command, type Game } from './engine.ts';
import { distanceKm } from './geo.ts';
import { modeOf } from './modes.ts';
import { nextRandom } from './rng.ts';
import { paceOf } from './rules.ts';
import type { Agent, GameState, Nation, Network, Player, Slot } from './types.ts';

// ───────── La caza del agente ─────────
export type ClueKind = 'north' | 'east' | 'port' | 'continent' | 'people' | 'area' | 'border';
export type Clue = { k: ClueKind; v: string | boolean };
/** Lo que se sabe de un agente del rival. `no`: países ya registrados en vano. */
export type Dossier = { agent: string; clues: Clue[]; no: string[] };
export const RAID_COST = 150, LAIR_COST = 200;
const KINDS: ClueKind[] = ['north', 'east', 'port', 'continent', 'people', 'area', 'border'];
const read = (n: Nation, k: ClueKind): string | boolean => k === 'north' ? n.capital.lat >= 0 : k === 'east' ? n.capital.lon >= 0 : k === 'port' ? !!n.port : k === 'continent' ? n.continent : k === 'people' ? n.population >= 3e7 : n.area >= 4e5;
/** ¿Encaja un país con todas las pistas? */
export const fits = (n: Nation, d: Dossier) => !d.no.includes(n.id) && d.clues.every(c => c.k === 'border' ? n.neighbors.includes(String(c.v)) : read(n, c.k) === c.v);

function newLair(g: Game, a: Agent): string {
  const pool = g.nations.filter(n => n.playable && n.id !== a.lair && !g.state.players.some(p => p?.home === n.id));
  return (a.lair = pool[Math.floor(nextRandom(g.state) * pool.length)]!.id);
}
/** Añade una pista cierta sobre un país; false si ya no queda ninguna que dar. */
export function newClue(g: Game, d: Dossier, place: Nation): boolean {
  const free = KINDS.filter(k => !d.clues.some(c => c.k === k) && (k !== 'border' || (d.clues.length >= 3 && place.neighbors.length > 0)));
  if (!free.length) return false;
  const k = free[Math.floor(nextRandom(g.state) * free.length)]!;
  d.clues.push({ k, v: k === 'border' ? place.neighbors[Math.floor(nextRandom(g.state) * place.neighbors.length)]! : read(place, k) });
  return true;
}
/** Cada operación deja un hilo del que tirar: una pista sobre el país donde el agente tiene su escondite. */
export function leaveClue(g: Game, p: Player, a: Agent): void {
  const foe = g.player((1 - p.slot) as Slot), lair = g.nation[a.lair ?? newLair(g, a)]!;
  let d = foe.network.files.find(x => x.agent === a.id);
  if (!d) foe.network.files.push((d = { agent: a.id, clues: [], no: [] }));
  if (!newClue(g, d, lair)) return;
  a.traces = d.clues.length;
  g.emit(foe.slot, 'info', 'Tu contraespionaje tiene una pista nueva sobre un agente enemigo');
}

// ───────── Ciberataques ─────────
export type CyberKind = 'industry' | 'radar';
export const CYBER: Record<CyberKind, { name: string; about: string }> = {
  industry: { name: 'Apagar la industria', about: 'El país produce una cuarta parte y no construye nada.' },
  radar: { name: 'Cegar los radares', about: 'Los radares del país dejan de ver.' },
};
export const CYBER_COST = 180, FIREWALL_COST = 220, MAX_FIREWALL = 4, OUTAGE_HOURS = 5, CYBER_COOLDOWN_H = 3;
export const isDown = (p: Pick<Player, 'network'>, country: string, kind: CyberKind, now: number) => p.network.outages.some(o => o.country === country && o.kind === kind && o.until > now);

// ───────── Desertor, durmientes y embajadas ─────────
export type Defector = { name: string; country: string; until: number };
export const SLEEP_HOURS = 12, EMBASSY_COST = 220, MAX_EMBASSIES = 4, EMBASSY_KM = 2500;
const SCIENTISTS = ['Irene Vidal', 'Tomasz Nowak', 'Aiko Mori', 'Leila Haddad', 'Mateo Rojas', 'Ingrid Solberg', 'Kofi Mensah', 'Priya Nair'];
/** Estudio que se lleva quien saca al desertor: de los que ya puede entender, el más caro. */
export function defectorGift(p: Player): string | null {
  return Object.keys(TECHS).filter(t => !p.techs[t] && TECHS[t]!.needs.every(x => p.techs[x])).sort((a, b) => TECHS[b]!.cost - TECHS[a]!.cost)[0] ?? null;
}
export function takeDefector(g: Game, p: Player, a: Agent): void {
  const d = g.state.defector!, t = defectorGift(p), at = g.nation[d.country]!.capital;
  g.state.defector = null; a.skill = Math.min(5, a.skill + 1); if (g.state.mode === 'shadows') p.score += 25;
  if (t) { p.techs[t] = true; if (p.research?.id === t) p.research = null; p.researchQueue = p.researchQueue.filter(x => x !== t); } else p.stock.money += 800;
  g.emit(-1, 'info', `${d.name} ya trabaja para ${p.name}`, at); g.emit(p.slot, 'good', t ? `${d.name} trae consigo un estudio completo: ${TECHS[t]!.name}` : `${d.name} trae patentes por valor de 800`, at);
}
const near = (g: Pick<Game, 'nation'>, p: Player, country: string) => p.network.embassies.some(e => distanceKm(g.nation[e]!.capital, g.nation[country]!.capital) < EMBASSY_KM);

export function tradecraft(g: Game, p: Player, m: Command): string | null {
  const s = g.state, n = p.network, foe = g.player((1 - p.slot) as Slot), a = n.agents.find(x => x.id === m.agent), to = own(g.nation, m.country);
  if (modeOf(s).war === 'never') return 'No se espía a un aliado';
  switch (m.type) {
    case 'raid': {
      const d = n.files.find(x => x.agent === m.agent), x = foe.network.agents.find(y => y.id === m.agent);
      if (!d || !x) return 'No hay pistas de ese agente';
      if (!to?.playable || d.no.includes(to.id)) return 'País no válido';
      if (!g.pay(p, { money: RAID_COST })) return `Cuesta ${RAID_COST} de dinero`;
      const c = s.countries[to.id]!;
      if (x.lair !== to.id) { d.no.push(to.id); if (c.owner === -1) c.attitude[p.slot] = Math.max(-100, c.attitude[p.slot] - 20); g.emit(p.slot, 'bad', `Registro en ${to.name}: el piso estaba vacío y el Gobierno protesta`, to.capital); g.emit(foe.slot, 'info', `Alguien busca a uno de tus agentes en ${to.name}`, to.capital); return null; }
      n.files = n.files.filter(y => y !== d); foe.network.agents = foe.network.agents.filter(y => y !== x); x.op = null; delete x.asleep; n.prisoners.push(x); if (s.mode === 'shadows') p.score += 20;
      g.emit(p.slot, 'good', `${x.name}, agente de ${foe.name}, detenido en su escondite de ${to.name}`, to.capital); g.emit(foe.slot, 'bad', `Han encontrado el escondite de ${x.name} en ${to.name}`, to.capital);
      return null;
    }
    case 'moveLair':
      if (!a) return 'Agente no válido';
      if (!g.pay(p, { money: LAIR_COST })) return `Cuesta ${LAIR_COST} de dinero`;
      newLair(g, a); a.traces = 0; foe.network.files = foe.network.files.filter(x => x.agent !== a.id);
      return null;
    case 'sleep':
      if (!a) return 'Agente no válido';
      if (a.op || a.arriveAt > s.now) return 'Ahora está ocupado';
      if (a.asleep) return 'Ya está infiltrado';
      if (s.countries[a.country]!.owner !== foe.slot) return 'Solo en países del rival';
      a.asleep = s.now + SLEEP_HOURS * HOUR;
      return null;
    case 'cyber': {
      const k = m.kind as CyberKind;
      if (!Object.hasOwn(CYBER, String(k))) return 'Ataque no válido';
      if (!to || s.countries[to.id]!.owner !== foe.slot) return 'Solo en países del rival';
      if (n.cyberAt > s.now) return 'El equipo aún borra su rastro';
      if (isDown(foe, to.id, k, s.now)) return 'Ya está apagado';
      if (!g.pay(p, { money: CYBER_COST })) return `Cuesta ${CYBER_COST} de dinero`;
      n.cyberAt = s.now + CYBER_COOLDOWN_H * HOUR;
      const wall = foe.network.firewall[k], won = nextRandom(s) < 0.9 - 0.2 * wall;
      // Cada intento enseña cómo entras
      foe.network.firewall[k] = Math.min(MAX_FIREWALL, wall + 1);
      if (won) foe.network.outages.push({ country: to.id, kind: k, until: s.now + OUTAGE_HOURS * HOUR });
      g.emit(p.slot, won ? 'good' : 'bad', won ? `${CYBER[k].name} en ${to.name}: dentro durante ${OUTAGE_HOURS} horas` : `El cortafuegos de ${to.name} ha aguantado`, to.capital);
      g.emit(foe.slot, won ? 'bad' : 'info', won ? `Ciberataque en ${to.name}: ${k === 'radar' ? 'los radares no responden' : 'las fábricas se han parado'}` : `Ciberataque frenado en ${to.name}`, to.capital);
      g.economy();
      return null;
    }
    case 'firewall': {
      const k = m.kind as CyberKind;
      if (!Object.hasOwn(CYBER, String(k))) return 'Defensa no válida';
      if (n.firewall[k] >= MAX_FIREWALL) return 'No se puede reforzar más';
      if (!g.pay(p, { money: FIREWALL_COST })) return `Cuesta ${FIREWALL_COST} de dinero`;
      n.firewall[k] = Math.min(MAX_FIREWALL, Math.floor(n.firewall[k]) + 1);
      return null;
    }
    case 'embassy': {
      if (!to?.playable) return 'País no válido';
      const c = s.countries[to.id]!;
      if (n.embassies.includes(to.id)) { n.embassies = n.embassies.filter(x => x !== to.id); return null; }
      if (c.owner !== -1) return 'Solo en países neutrales';
      if (c.ally === foe.slot || c.attitude[p.slot] < 0) return 'Ese Gobierno no quiere recibiros';
      if (n.embassies.length >= MAX_EMBASSIES) return `Como mucho ${MAX_EMBASSIES} embajadas`;
      if (!g.pay(p, { money: EMBASSY_COST })) return `Cuesta ${EMBASSY_COST} de dinero`;
      n.embassies.push(to.id);
      return null;
    }
    default: return 'Orden desconocida';
  }
}

export function stepTradecraft(g: Game, dt: number): void {
  const s = g.state;
  if (modeOf(s).war === 'never') return;
  for (const p of s.players as Player[]) {
    const n = p.network, foe = (1 - p.slot) as Slot, outages = n.outages.filter(o => o.until > s.now);
    if (outages.length !== n.outages.length) { n.outages = outages; g.economy(); }
    if (n.files.length) { const live = (s.players[foe] as Player).network.agents; n.files = n.files.filter(d => live.some(a => a.id === d.agent)); }
    for (const k of Object.keys(n.firewall) as CyberKind[]) n.firewall[k] = Math.max(0, n.firewall[k] - dt / 24);
    for (const e of [...n.embassies]) {
      const c = s.countries[e]!;
      if (c.owner !== -1 || c.ally === foe || c.attitude[p.slot] < -10) { n.embassies = n.embassies.filter(x => x !== e); g.emit(p.slot, 'bad', `Cierra tu embajada en ${g.nation[e]!.name}`, g.nation[e]!.capital); continue; }
      if (c.attitude[p.slot] < 70) c.attitude[p.slot] = Math.min(70, c.attitude[p.slot] + 1.2 * dt);
    }
    if (n.embassies.length) for (const a of n.agents) if (!a.op && near(g, p, a.country)) a.cover = Math.min(100, a.cover + 3 * dt);
    // Si el país cambia de manos, ya no hay nada que vigilar
    for (const a of n.agents) if (a.asleep && s.countries[a.country]!.owner !== foe) delete a.asleep;
  }
  if (s.defector) { if (s.now > s.defector.until) { g.emit(-1, 'info', `Nadie ha ido a buscar a ${s.defector.name}, que desaparece`); s.defector = null; } return; }
  if ((s.nextDefector -= dt * paceOf(s)) > 0) return;
  s.nextDefector = 40 + nextRandom(s) * 30;
  const pool = g.nations.filter(n => n.playable && s.countries[n.id]!.owner === -1);
  if (!pool.length) return;
  const at = pool[Math.floor(nextRandom(s) * pool.length)]!, name = SCIENTISTS[Math.floor(nextRandom(s) * SCIENTISTS.length)]!;
  s.defector = { name, country: at.id, until: s.now + 20 * HOUR };
  g.emit(-1, 'info', `Una eminencia quiere cambiar de bando: ${name} se esconde en ${at.name}. Quien envíe antes a un agente se queda con su trabajo`, at.capital);
}
/** Informe de la embajada: cómo ve ese país al rival. */
export const embassyReport = (s: GameState, p: Player): Record<string, number> => Object.fromEntries(p.network.embassies.map(e => [e, Math.round(s.countries[e]!.attitude[(1 - p.slot) as Slot])]));
export const freshTradecraft = (): Pick<Network, 'files' | 'firewall' | 'outages' | 'cyberAt' | 'embassies'> => ({ files: [], firewall: { industry: 0, radar: 0 }, outages: [], cyberAt: 0, embassies: [] });
