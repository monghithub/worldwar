import { BUILDINGS, TECHS, type Building } from './catalog.ts';
import { HOUR, own, point, type Command, type Game } from './engine.ts';
import { distanceKm } from './geo.ts';
import { leakHideout } from './arena.ts';
import { modeOf } from './modes.ts';
import { breach } from './deals.ts';
import { nextRandom } from './rng.ts';
import { freshTradecraft, leaveClue, stepTradecraft, takeDefector } from './tradecraft.ts';
import type { Agent, Network, Player, Slot, Unit } from './types.ts';

export type OpKind = 'sabotage' | 'steal' | 'riot' | 'embezzle' | 'wiretap' | 'extract';
export const OPS: Record<OpKind, { name: string; about: string; base: number; where: 'rival' | 'home' | 'sphere' | 'defector' }> = {
  extract: { name: 'Sacar al desertor', about: 'Quien antes termine se queda con su trabajo.', base: 0.95, where: 'defector' },
  sabotage: { name: 'Sabotear', about: 'Destruye una construcción del país.', base: 0.5, where: 'rival' },
  steal: { name: 'Robar un estudio', about: 'Copia una tecnología que el rival tenga y tú no. Solo en su país de origen.', base: 0.35, where: 'home' },
  riot: { name: 'Incitar una revuelta', about: '+40 de descontento en un país ocupado, o rompe la alianza de un neutral con tu rival.', base: 0.5, where: 'sphere' },
  embezzle: { name: 'Desviar fondos', about: 'Te llevas un 12 % de su dinero. Solo en su país de origen.', base: 0.45, where: 'home' },
  wiretap: { name: 'Pinchar las comunicaciones', about: 'Durante 24 horas ves sus reservas, su estudio en curso y las órdenes de sus unidades.', base: 0.6, where: 'home' },
};
export const AGENT_COST = 350, MAX_AGENTS = 4, OP_HOURS = 4, TRAVEL_HOURS = 3, PACT_HOURS = 24;
const NAMES = ['Alba', 'Mirlo', 'Cometa', 'Quarz', 'Sable', 'Niebla', 'Ónice', 'Vesper', 'Lince', 'Ámbar', 'Delta', 'Nómada', 'Cuervo', 'Zafiro', 'Ártico', 'Mistral'];
export const freshNetwork = (): Network => ({ agents: [], prisoners: [], doubles: [], wiretapUntil: 0, ...freshTradecraft() });

const idleAt = (p: Player, country: string, now: number) => p.network.agents.filter(a => a.country === country && !a.op && a.arriveAt <= now);
/** Lo que sabe quien ordena la misión: no incluye el contraespionaje, que es una incógnita. */
export const visibleChance = (a: Agent, k: OpKind) => a.asleep || k === 'extract' ? 0.95 : Math.max(0.05, Math.min(0.95, OPS[k].base + a.skill * 0.06 + (a.cover - 60) * 0.003));

/** ¿Puede hacer esa operación donde está? null si puede. */
export function opBlocked(g: Pick<Game, 'state'>, p: Player, a: Agent, k: OpKind): string | null {
  const c = g.state.countries[a.country]!, foe = (1 - p.slot) as Slot, home = g.state.players[foe]!.home, o = OPS[k];
  if (a.arriveAt > g.state.now) return 'Aún está de viaje';
  if (a.op) return 'Está en una operación';
  if (o.where === 'defector') return g.state.defector?.country === a.country ? null : 'Ahí no se esconde nadie';
  if (a.asleep && a.asleep > g.state.now) return 'Aún se está infiltrando';
  if (o.where === 'home') return a.country === home && c.owner === foe ? null : 'Solo en el país de origen del rival';
  if (o.where === 'sphere') return a.country !== home && (c.owner === foe || (c.owner === -1 && c.ally === foe)) ? null : 'Solo en países ocupados o aliados del rival';
  return c.owner === foe ? null : 'Solo en países del rival';
}

export function spyCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, n = p.network, foe = g.player((1 - p.slot) as Slot);
  switch (m.type) {
    case 'recruit': {
      if (n.agents.length >= MAX_AGENTS) return `Como mucho puedes tener ${MAX_AGENTS} agentes`;
      if (!g.pay(p, { money: AGENT_COST })) return `Cuesta ${AGENT_COST} de dinero`;
      const used = new Set([...n.agents, ...foe.network.agents].map(a => a.name)), free = NAMES.filter(x => !used.has(x));
      n.agents.push({ id: g.id('a'), name: free[Math.floor(nextRandom(s) * free.length)]!, skill: 1 + Math.floor(nextRandom(s) * 3), cover: 100, country: p.home, arriveAt: s.now, op: null, traces: 0 });
      return null;
    }
    case 'assign': {
      const a = n.agents.find(x => x.id === m.agent), to = own(g.nation, m.country);
      if (!a || !to) return 'Destino no válido';
      if (a.op) return 'Está en una operación';
      delete a.asleep; a.country = to.id; a.arriveAt = s.now + TRAVEL_HOURS * HOUR;
      return null;
    }
    case 'operate': {
      const a = n.agents.find(x => x.id === m.agent), k = m.op as OpKind;
      if (!a) return 'Agente no válido';
      if (!Object.hasOwn(OPS, String(k))) return 'Operación no válida';
      if (modeOf(s).war === 'never') return 'No se espía a un aliado';
      const no = opBlocked(g, p, a, k);
      if (no) return no;
      a.op = { kind: k, doneAt: s.now + OP_HOURS * HOUR };
      return null;
    }
    case 'prisoner': {
      const i = n.prisoners.findIndex(x => x.id === m.agent), a = n.prisoners[i];
      if (!a) return 'No tienes a ese agente';
      if (m.action === 'swap') {
        const back = foe.network.prisoners.shift();
        if (!back) return 'El rival no retiene a ninguno de los tuyos';
        n.prisoners.splice(i, 1); release(g, foe, a); release(g, p, back);
        g.emit(-1, 'info', `Intercambio de espías al amanecer: ${a.name} por ${back.name}`);
        return null;
      }
      if (m.action === 'turn') {
        if (!g.pay(p, { money: 250 })) return 'Cuesta 250 de dinero';
        n.prisoners.splice(i, 1); n.doubles.push(a.id); if (g.state.mode === 'shadows') p.score += 20; release(g, foe, a);
        g.emit(foe.slot, 'good', `${a.name} ha conseguido escapar y vuelve a casa`);
        return null;
      }
      if (m.action !== 'expel') return 'Acción no válida';
      n.prisoners.splice(i, 1); p.stock.money += 200;
      g.emit(foe.slot, 'bad', `${p.name} expulsa a tu agente ${a.name} ante las cámaras`);
      return null;
    }
    default: return 'Orden desconocida';
  }
}
function release(g: Game, p: Player, a: Agent): void { a.op = null; a.country = p.home; a.arriveAt = g.state.now; a.cover = 50; p.network.agents.push(a); }

export function stepSpies(g: Game, dt: number): void {
  const s = g.state;
  stepTradecraft(g, dt);
  for (const p of s.players as Player[]) for (const a of [...p.network.agents]) {
    if (!a.op) { a.cover = Math.min(100, a.cover + 2 * dt); continue; }
    if (s.now >= a.op.doneAt) { const k = a.op.kind; a.op = null; perform(g, p, a, k); }
  }
}

function perform(g: Game, p: Player, a: Agent, k: OpKind): void {
  const s = g.state, foe = g.player((1 - p.slot) as Slot), n = g.nation[a.country]!, c = s.countries[n.id]!, guards = idleAt(foe, n.id, s.now);
  // Un agente doble cuenta que todo ha ido bien y avisa a quien lo convirtió
  if (foe.network.doubles.includes(a.id)) {
    g.emit(p.slot, 'good', `${a.name}: misión cumplida en ${n.name}`);
    g.emit(foe.slot, 'info', `Tu agente doble ${a.name} ha simulado una operación: ${OPS[k].name.toLowerCase()} en ${n.name}`);
    return;
  }
  if (opBlocked(g, p, a, k)) { g.emit(p.slot, 'info', `${a.name}: la operación ya no tiene sentido en ${n.name}`); return; }
  if (k === 'extract') { takeDefector(g, p, a); return; }
  const sleeper = !!a.asleep; delete a.asleep;
  const chance = sleeper ? 0.95 : visibleChance(a, k) - guards.reduce((t, x) => t + 0.1 + x.skill * 0.05, 0);
  a.cover = Math.max(0, a.cover - 25);
  if (!sleeper) leaveClue(g, p, a);
  if (nextRandom(s) >= chance) {
    if (nextRandom(s) < 0.3 + 0.25 * guards.length) {
      p.network.agents = p.network.agents.filter(x => x !== a); foe.network.prisoners.push(a); if (s.mode === 'shadows') foe.score += 15;
      for (const x of guards) x.skill = Math.min(5, x.skill + 1);
      g.provoke(8);
      g.emit(p.slot, 'bad', `${a.name} ha caído en ${n.name}`); g.emit(foe.slot, 'good', `Has capturado a ${a.name}, agente de ${p.name}, en ${n.name}`, n.capital); breach(g, p.slot, 'spies');
    } else { g.emit(p.slot, 'bad', `${a.name} no lo consigue en ${n.name} y se esconde`); g.emit(foe.slot, 'info', `Actividad sospechosa en ${n.name}`, n.capital); }
    return;
  }
  a.skill = Math.min(5, a.skill + 1);
  if (s.mode === 'shadows') p.score += 10;
  if (s.mode === 'hidden') leakHideout(g, p.slot, `Informe de ${a.name}`);
  const tell = (mine: string, theirs?: string) => { g.emit(p.slot, 'good', `${a.name}: ${mine}`, n.capital); if (theirs) g.emit(foe.slot, 'bad', theirs, n.capital); };
  switch (k) {
    case 'sabotage': {
      const built = (Object.keys(c.buildings) as Building[]).filter(b => c.buildings[b]), b = built[Math.floor(nextRandom(s) * built.length)];
      if (b) { c.buildings[b]!--; tell(`destruido en ${n.name}: ${BUILDINGS[b].name}`, `Explosión en ${n.name}. Destruido: ${BUILDINGS[b].name}`); }
      else { c.ruin = Math.min(0.85, (c.ruin ?? 0) + 0.15); tell(`sabotaje en la red de ${n.name}`, `Sabotaje en ${n.name}`); }
      break;
    }
    case 'steal': {
      const pool = Object.keys(foe.techs).filter(t => TECHS[t] && !p.techs[t]), t = pool[Math.floor(nextRandom(s) * pool.length)];
      if (!t) { tell('no tenían nada que no sepamos'); break; }
      p.techs[t] = true; if (p.research?.id === t) p.research = null; p.researchQueue = p.researchQueue.filter(x => x !== t);
      tell(`planos copiados: ${TECHS[t]!.name}`); break;
    }
    case 'riot':
      if (c.owner === foe.slot) { c.unrest = Math.min(99, c.unrest + 40); tell(`las calles de ${n.capital.name} arden`, `Disturbios organizados en ${n.name}`); }
      else { c.ally = -1; c.attitude[foe.slot] = 10; tell(`${n.name} rompe su alianza con ${foe.name}`, `${n.name} ha roto vuestra alianza`); }
      break;
    case 'embezzle': { const cash = Math.round(Math.min(900, foe.stock.money * 0.12)); foe.stock.money -= cash; p.stock.money += cash; tell(`+${cash} de dinero en una cuenta discreta`, `Faltan ${cash} de dinero en Hacienda`); break; }
    case 'wiretap': p.network.wiretapUntil = s.now + 24 * HOUR; tell('escuchamos todo lo que dicen');
  }
  g.economy();
}

/** Un señuelo pasa por blindado hasta que el rival tiene una unidad cerca. */
export const looksReal = (g: Game, slot: Slot, u: Unit) => u.kind === 'decoy' && !Object.values(g.state.units).some(x => x.owner === slot && !x.carrier && distanceKm(x.pos, u.pos) < 150);

/** Teléfono rojo: mensajes, marcas en el mapa y pactos. */
export function phone(g: Game, p: Player, m: Command): string | null {
  const s = g.state, foe = g.player((1 - p.slot) as Slot);
  if (m.type === 'say') {
    const text = typeof m.text === 'string' ? m.text.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    if (!text) return 'Mensaje vacío';
    s.calls.push({ from: p.slot, at: s.now, text, id: ++s.seq }); if (s.calls.length > 40) s.calls.shift();
    return null;
  }
  if (m.type === 'ping') {
    const at = point(m);
    if (!at) return 'Punto no válido';
    s.pings = [...s.pings.filter(x => x.from !== p.slot), { from: p.slot, ...at, at: s.now, id: ++s.seq }];
    return null;
  }
  if (modeOf(s).war === 'never') return 'Ya sois aliados';
  if (m.type === 'pact') {
    if (s.pact && s.now < s.pact.until) return 'Ya hay un pacto en vigor';
    p.wantsPact = m.on !== false;
    if (p.wantsPact && foe.wantsPact) {
      p.wantsPact = foe.wantsPact = false; s.pact = { until: s.now + PACT_HOURS * HOUR };
      g.emit(-1, 'good', `${p.name} y ${foe.name} firman un pacto de no agresión de ${PACT_HOURS} horas`);
    } else if (p.wantsPact) g.emit(foe.slot, 'info', `${p.name} propone un pacto de no agresión de ${PACT_HOURS} horas`);
    return null;
  }
  if (!s.pact || s.now >= s.pact.until) return 'No hay ningún pacto en vigor';
  s.pact = null;
  for (const c of Object.values(s.countries)) if (c.owner === -1) { c.attitude[p.slot] = Math.max(-100, c.attitude[p.slot] - 25); if (c.ally === p.slot && c.attitude[p.slot] < 20) c.ally = -1; }
  g.emit(-1, 'bad', `${p.name} ha roto el pacto de no agresión. El mundo toma nota`);
  g.economy();
  return null;
}
