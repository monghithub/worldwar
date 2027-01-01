import type { Resource } from './catalog.ts';
import { RESOURCES } from './catalog.ts';
import { HOUR, own, type Command, type Game } from './engine.ts';
import { modeOf } from './modes.ts';
import type { GameState, Player, Slot } from './types.ts';

// ───────── Mesa de negociación entre los dos bandos ─────────
/** Cláusulas de un tratado. Ninguna impide actuar: incumplirla cuesta la fianza y la reputación. */
export const CLAUSES = {
  missiles: { name: 'Sin misiles', about: 'No lanzar misiles contra países ni tropas del otro.' },
  capitals: { name: 'Capitales a salvo', about: 'No enviar tropas a invadir el país de origen del otro.' },
  spies: { name: 'Sin espías', about: 'Se incumple si capturan a uno de tus agentes.' },
  bases: { name: 'Espacio en paz', about: 'No enviar asaltos contra bases espaciales.' },
} as const;
export type Clause = keyof typeof CLAUSES;
export const WAGERS = { land: { name: 'Quién conquista más países' }, studies: { name: 'Quién termina más estudios' }, output: { name: 'Quién hace crecer más su parte de la producción mundial' } } as const;
export type WagerOn = keyof typeof WAGERS;
export const DEAL = { offerH: 12, treatyH: 48, wagerH: 24, guardH: 24, guardRest: 48, minBond: 100, maxStake: 5000, breach: 15, guard: 10 };
export type Lot = { resource: Resource; amount: number };
export type Offer = { kind: 'treaty'; clauses: Clause[]; bond: number } | { kind: 'swap'; give: Lot; want: Lot } | { kind: 'wager'; on: WagerOn; stake: number };
export type Table = {
  offers: [(Offer & { until: number }) | null, (Offer & { until: number }) | null];
  /** Última propuesta de cada lado, para no agobiar. */ last: [number, number];
  treaty: { clauses: Clause[]; bond: number; until: number } | null;
  wager: { on: WagerOn; stake: number; until: number; start: [number, number] } | null;
  /** País neutral que protege cada lado. */ guard: [{ country: string; until: number } | null, { country: string; until: number } | null]; rest: [number, number];
};
export const freshTable = (): Table => ({ offers: [null, null], last: [-1e15, -1e15], treaty: null, wager: null, guard: [null, null], rest: [0, 0] });

const lot = (x: unknown): Lot | null => { const l = x as Lot | null; return l && typeof l === 'object' && typeof l.resource === 'string' && Object.hasOwn(RESOURCES, l.resource) && Number.isInteger(l.amount) && l.amount > 0 && l.amount <= 1e6 ? { resource: l.resource, amount: l.amount } : null; };
const sum = (x: unknown, min: number) => Number.isInteger(x) && (x as number) >= min && (x as number) <= DEAL.maxStake;
function parse(x: unknown): Offer | string {
  const o = (x ?? {}) as Record<string, unknown>;
  if (o.kind === 'treaty') {
    const c = o.clauses; if (!Array.isArray(c) || !c.length || c.length > 4 || new Set(c).size !== c.length || !c.every(k => typeof k === 'string' && Object.hasOwn(CLAUSES, k))) return 'Elige al menos una cláusula';
    return sum(o.bond, DEAL.minBond) ? { kind: 'treaty', clauses: [...c] as Clause[], bond: o.bond as number } : `La fianza va de ${DEAL.minBond} a ${DEAL.maxStake}`;
  }
  if (o.kind === 'swap') { const give = lot(o.give), want = lot(o.want); return !give || !want ? 'Cantidad no válida' : give.resource === want.resource ? 'Elige dos recursos distintos' : { kind: 'swap', give, want }; }
  if (o.kind === 'wager') return typeof o.on !== 'string' || !Object.hasOwn(WAGERS, o.on) ? 'Apuesta no válida' : sum(o.stake, DEAL.minBond) ? { kind: 'wager', on: o.on as WagerOn, stake: o.stake as number } : `La apuesta va de ${DEAL.minBond} a ${DEAL.maxStake}`;
  return 'Propuesta no válida';
}
export const lotText = (l: Lot) => `${l.amount} de ${RESOURCES[l.resource].name.toLowerCase()}`;
/** La propuesta contada desde fuera: qué ofrece quien la hace. */
export const offerText = (o: Offer) => o.kind === 'treaty' ? `un tratado de ${DEAL.treatyH} horas (${o.clauses.map(c => CLAUSES[c].name.toLowerCase()).join(', ')}) con ${o.bond} de fianza` : o.kind === 'swap' ? `${lotText(o.give)} a cambio de ${lotText(o.want)}` : `apostar ${o.stake} a ver ${WAGERS[o.on].name.charAt(0).toLowerCase()}${WAGERS[o.on].name.slice(1)} en ${DEAL.wagerH} horas`;
const measure = (g: Game, on: WagerOn): [number, number] => ([0, 1] as const).map(k => on === 'studies' ? g.player(k).stats.studied : on === 'output' ? g.player(k).productionShare : Object.values(g.state.countries).filter(c => c.owner === k).length) as [number, number];
const shame = (g: Game, slot: Slot, n: number, only?: string) => { for (const [id, c] of Object.entries(g.state.countries)) if (c.owner === -1 && (!only || g.nation[id]!.continent === only)) c.attitude[slot] = Math.max(-100, Math.min(100, c.attitude[slot] + n)); };

export function dealCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, t = s.table, other = (1 - p.slot) as Slot, foe = g.player(other);
  if (modeOf(s).war === 'never') return 'Ya sois aliados';
  if (m.type === 'guard') {
    const c = own(s.countries, m.country), n = g.nation[String(m.country)];
    if (!c || !n?.playable || c.owner !== -1) return 'Solo puedes proteger a un país neutral';
    if (c.ally === other) return 'Ya es aliado de tu rival';
    if (s.now < t.rest[p.slot]) return 'Aún no te creen: espera un poco';
    t.guard[p.slot] = { country: n.id, until: s.now + DEAL.guardH * HOUR }; t.rest[p.slot] = s.now + DEAL.guardRest * HOUR;
    g.emit(-1, 'info', `${p.name} anuncia que protege a ${n.name} durante ${DEAL.guardH} horas`, n.capital);
    return null;
  }
  if (m.type === 'propose') {
    const o = parse(m.offer); if (typeof o === 'string') return o;
    if (o.kind === 'treaty' && t.treaty) return 'Ya hay un tratado en vigor';
    if (o.kind === 'wager' && t.wager) return 'Ya hay una apuesta en marcha';
    const pay: Lot = o.kind === 'swap' ? o.give : { resource: 'money', amount: o.kind === 'treaty' ? o.bond : o.stake };
    if (p.stock[pay.resource] < pay.amount) return 'No tienes tanto';
    t.offers[p.slot] = { ...o, until: s.now + DEAL.offerH * HOUR }; t.last[p.slot] = s.now;
    g.emit(other, 'info', `${p.name} propone ${offerText(o)}`);
    return null;
  }
  if (m.type === 'withdraw') { if (!t.offers[p.slot]) return 'No has propuesto nada'; t.offers[p.slot] = null; return null; }
  const o = t.offers[other]; if (!o) return 'No hay ninguna propuesta';
  if (m.type === 'decline') { t.offers[other] = null; g.emit(other, 'info', `${p.name} rechaza tu propuesta`); return null; }
  const mine: Lot = o.kind === 'swap' ? o.want : { resource: 'money', amount: o.kind === 'treaty' ? o.bond : o.stake }, theirs: Lot = o.kind === 'swap' ? o.give : mine;
  if (o.kind === 'treaty' && t.treaty) return 'Ya hay un tratado en vigor';
  if (o.kind === 'wager' && t.wager) return 'Ya hay una apuesta en marcha';
  if (p.stock[mine.resource] < mine.amount) return 'No tienes tanto';
  t.offers[other] = null;
  if (foe.stock[theirs.resource] < theirs.amount) { g.emit(-1, 'info', `${foe.name} ya no puede cumplir su propuesta`); return null; }
  p.stock[mine.resource] -= mine.amount; foe.stock[theirs.resource] -= theirs.amount;
  if (o.kind === 'swap') { p.stock[theirs.resource] += theirs.amount; foe.stock[mine.resource] += mine.amount; }
  else if (o.kind === 'treaty') t.treaty = { clauses: o.clauses, bond: o.bond, until: s.now + DEAL.treatyH * HOUR };
  else t.wager = { on: o.on, stake: o.stake, until: s.now + DEAL.wagerH * HOUR, start: measure(g, o.on) };
  g.emit(-1, 'good', `${p.name} acepta: ${offerText(o)}`);
  return null;
}
/** Alguien ha incumplido una cláusula: paga la fianza a la otra parte y pierde reputación. */
export function breach(g: Game, slot: Slot, clause: Clause): void {
  const t = g.state.table.treaty; if (!t || !t.clauses.includes(clause) || g.state.now >= t.until) return;
  const p = g.player(slot), foe = g.player((1 - slot) as Slot); g.state.table.treaty = null;
  foe.stock.money += t.bond * 2; shame(g, slot, -DEAL.breach);
  g.emit(-1, 'bad', `${p.name} rompe el tratado (${CLAUSES[clause].name.toLowerCase()}): ${foe.name} cobra las dos fianzas y el mundo toma nota`);
}
/** Cláusula del tratado vigente que incumpliría una orden, si la hay. */
export function clauseAgainst(s: Pick<GameState, 'table'>, foe: { slot: Slot; home: string }, m: Command, owner: (at: Command) => number): Clause | null {
  const c = s.table.treaty?.clauses; if (!c) return null;
  if (m.type === 'invade' && m.country === foe.home && c.includes('capitals')) return 'capitals';
  if (m.type === 'launchMissile' && c.includes('missiles') && (m.target !== undefined || owner(m) === foe.slot)) return 'missiles';
  return null;
}
export function stepDeals(g: Game): void {
  const s = g.state, t = s.table; if (modeOf(s).war === 'never') return;
  for (const k of [0, 1] as const) {
    if (t.offers[k] && s.now >= t.offers[k]!.until) { t.offers[k] = null; g.emit(k, 'info', 'Tu propuesta ha caducado sin respuesta'); }
    const q = t.guard[k]; if (!q) continue;
    const n = g.nation[q.country]!, o = s.countries[q.country]!.owner;
    if (o === 1 - k) { t.guard[k] = null; shame(g, k, -DEAL.guard); g.emit(-1, 'bad', `${g.player(k).name} no ha podido proteger a ${n.name}: pierde credibilidad en todo el mundo`, n.capital); }
    else if (o === k) { t.guard[k] = null; shame(g, k, -DEAL.guard, n.continent); g.emit(-1, 'bad', `${g.player(k).name} ha ocupado ${n.name}, el país que decía proteger`, n.capital); }
    else if (s.now >= q.until) { t.guard[k] = null; shame(g, k, DEAL.guard, n.continent); g.emit(-1, 'good', `${n.name} sigue en paz: ${g.player(k).name} gana simpatía en su continente`, n.capital); }
  }
  if (t.treaty && s.now >= t.treaty.until) { for (const k of [0, 1] as const) g.player(k).stock.money += t.treaty.bond; t.treaty = null; g.emit(-1, 'good', 'El tratado termina sin incumplimientos: cada parte recupera su fianza'); }
  if (t.wager && s.now >= t.wager.until) {
    const w = t.wager, end = measure(g, w.on), d = end.map((x, i) => x - w.start[i]!) as [number, number]; t.wager = null;
    if (Math.abs(d[0] - d[1]) < 1e-9) { for (const k of [0, 1] as const) g.player(k).stock.money += w.stake; g.emit(-1, 'info', 'La apuesta acaba en empate: cada parte recupera lo suyo'); return; }
    const win = d[0] > d[1] ? 0 : 1; g.player(win).stock.money += w.stake * 2; g.emit(-1, 'info', `${g.player(win).name} gana la apuesta (${WAGERS[w.on].name.toLowerCase()}) y se lleva ${w.stake * 2} de dinero`);
  }
}
