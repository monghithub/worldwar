import type { Cost, Effects } from './catalog.ts';
import { HOUR, own, powerOf, type Command, type Game } from './engine.ts';
import { grantEffect, revokeEffect } from './frontier.ts';
import { distanceKm } from './geo.ts';
import { atWar } from './modes.ts';
import { makeRoute, routeKm, routePosition } from './nav.ts';
import type { Nation, Player, Slot } from './types.ts';

// ───────── Megaproyectos ─────────
export const WONDER_PHASES = 5;
/** `sites`: basta con controlar o tener como aliados todos los países de uno de los grupos. */
export const WONDERS: Record<string, { name: string; about: string; tech: string; where: string; sites: string[][]; phase: Cost; effects: Effects }> = {
  elevator: { name: 'Ascensor espacial', about: 'Un cable de 36.000 km sobre el ecuador.', tech: 'orbital', where: 'un país del ecuador', sites: [['ECU'], ['COL'], ['BRA'], ['GAB'], ['KEN'], ['UGA'], ['COG'], ['COD'], ['IDN'], ['SOM']], phase: { money: 900, metals: 200, rare: 60 }, effects: { spaceSpeed: 0.5, siteOutput: 0.3, buildSpeed: 0.1 } },
  sahara: { name: 'Red solar del Sáhara', about: 'Un mar de espejos que alimenta dos continentes.', tech: 'superconductors', where: 'un país del Sáhara', sites: [['DZA'], ['LBY'], ['EGY'], ['MRT'], ['MLI'], ['NER'], ['TCD'], ['SDN']], phase: { money: 700, metals: 220, rare: 30 }, effects: { energy: 0.7 } },
  seeds: { name: 'Banco mundial de semillas', about: 'Todas las cosechas del mundo bajo el hielo.', tech: 'biotech', where: 'un país ártico', sites: [['NOR'], ['CAN'], ['RUS'], ['ISL'], ['SWE'], ['FIN'], ['GRL']], phase: { money: 600, food: 200, energy: 80 }, effects: { food: 0.6, diplomacy: 0.3, order: 0.3 } },
  collider: { name: 'Gran colisionador', about: 'Cien kilómetros de anillo para preguntar de qué está hecho todo.', tech: 'superconductors', where: 'cualquier país tuyo', sites: [[]], phase: { money: 800, energy: 220, rare: 50 }, effects: { science: 0.35 } },
  telescope: { name: 'Telescopio gigante', about: 'El cielo más limpio del planeta.', tech: 'microchips', where: 'Chile, Australia o Sudáfrica', sites: [['CHL'], ['AUS'], ['ZAF']], phase: { money: 650, metals: 120, rare: 70 }, effects: { science: 0.15, vision: 0.25, interception: 0.15 } },
  tunnel: { name: 'Túnel intercontinental', about: 'Dos continentes a media hora en tren.', tech: 'automation', where: 'España y Marruecos, Rusia y EE. UU., Turquía y Grecia o Egipto y Arabia Saudí', sites: [['ESP', 'MAR'], ['RUS', 'USA'], ['TUR', 'GRC'], ['EGY', 'SAU']], phase: { money: 850, metals: 280 }, effects: { money: 0.3, landSpeed: 0.2 } },
};
/** País donde el jugador podría levantarlo, o null. */
export function wonderSite(g: { friendly: (s: Slot, id: string) => boolean }, p: Player, id: string): string | null {
  const ok = WONDERS[id]!.sites.find(s => s.every(c => g.friendly(p.slot, c)));
  return ok ? (ok[0] ?? p.home) : null;
}
function grant(g: Game, slot: Slot, id: string): void {
  const p = g.player(slot), w = WONDERS[id]!, key = `wonder:${id}`;
  grantEffect(g, p, key, w.name, w.effects);
}
function revoke(g: Game, slot: Slot, id: string): void { revokeEffect(g, g.player(slot), `wonder:${id}`); }

// ───────── Presupuesto ─────────
export const BUDGETS: Record<string, { name: string; about: string; effects: Effects }> = {
  balanced: { name: 'Equilibrado', about: 'Sin ventajas ni sacrificios.', effects: {} },
  war: { name: 'Movilización', about: 'Las fábricas, al servicio del frente.', effects: { buildSpeed: 0.35, landArmor: 0.05, money: -0.15, order: -0.4 } },
  science: { name: 'Ciencia', about: 'Batas blancas antes que uniformes.', effects: { science: 0.3, production: -0.08 } },
  welfare: { name: 'Bienestar', about: 'Un pueblo contento aguanta más.', effects: { order: 0.9, food: 0.15, diplomacy: 0.2, production: -0.08 } },
};
const BUDGET_COOLDOWN_H = 12;

// ───────── Deuda ─────────
export const LOAN = 1000, LOAN_DEBT = 1150, MAX_DEBT = 4000, LOAN_TERM_H = 48;
export const overdue = (p: Pick<Player, 'debt'>, now: number) => !!p.debt && now > p.debt.since + LOAN_TERM_H * HOUR;

// ───────── Rutas comerciales ─────────
export const MAX_ROUTES = 3, ROUTE_COST = 120;
const SHIP_KMH = 650, RAID_KM = 220, REFIT_H = 6;
export const cargoValue = (n: Nation, km: number) => Math.round((50 + powerOf(n) * 22) * (0.6 + Math.min(2, km / 6000)));

function sail(g: Game, r: Player['routes'][number], slot: Slot): void {
  const s = g.state, a = g.nation[r.from]!, b = g.nation[r.to]!, shut = g.blockadesAgainst(slot);
  r.next = s.now + REFIT_H * HOUR;
  const points = shut.length ? g.seaPath(slot, a.port!, b.port!) : g.nav.findPath(a.port!, b.port!, 'sea');
  if (!points) return;
  const id = g.id('c'), value = cargoValue(b, routeKm(points));
  s.convoys[id] = { id, owner: slot, to: r.to, value, route: makeRoute(points, s.now, SHIP_KMH) };
  r.ship = id;
}

export function stepEconomy(g: Game, dt: number): void {
  const s = g.state;
  for (const p of s.players as Player[]) {
    if (p.debt) {
      p.debt.amount *= 1 + 0.008 * dt;
      if (overdue(p, s.now)) { const pay = Math.min(p.debt.amount, Math.max(0, p.stock.money) * 0.05 * dt + 30 * dt, p.stock.money); p.stock.money -= pay; p.debt.amount -= pay; if (p.debt.amount < 1) { p.debt = null; g.emit(p.slot, 'good', 'Deuda saldada'); } }
      if (p.debt && !p.debt.warned && overdue(p, s.now)) { p.debt.warned = true; for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[p.slot] = Math.max(-100, c.attitude[p.slot] - 15); g.emit(p.slot, 'bad', 'Has dejado vencer la deuda: los acreedores embargan parte de tus ingresos y los neutrales desconfían'); }
    }
    for (const r of [...p.routes]) {
      const c = s.countries[r.to]!, from = s.countries[r.from]!;
      if (from.owner !== p.slot || c.owner === 1 - p.slot || c.ally === 1 - p.slot) { p.routes = p.routes.filter(x => x !== r); g.emit(p.slot, 'bad', `Ruta comercial perdida: ${g.nation[r.to]!.name}`); continue; }
      if (!r.ship && s.now >= r.next) sail(g, r, p.slot);
    }
  }
  const hunters = atWar(s) ? Object.values(s.units).filter(u => !u.carrier && g.stats(u).domain === 'sea' && g.stats(u).attack.sea > 0) : [];
  for (const c of Object.values(s.convoys)) {
    const p = g.player(c.owner), r = p.routes.find(x => x.ship === c.id), pos = routePosition(c.route, s.now), n = g.nation[c.to]!;
    const wolf = hunters.find(u => u.owner !== c.owner && distanceKm(u.pos, pos) < RAID_KM);
    if (wolf) {
      delete s.convoys[c.id]; if (r) { delete r.ship; r.next = s.now + 2 * REFIT_H * HOUR; }
      const prize = Math.round(c.value * 0.5); g.player(wolf.owner).stock.money += prize; wolf.xp = (wolf.xp ?? 0) + 1;
      g.emit(c.owner, 'bad', `Han hundido un mercante rumbo a ${n.name}`, pos); g.emit(wolf.owner, 'good', `Mercante hundido: +${prize} de dinero`, pos);
      continue;
    }
    if (s.now < c.route.times.at(-1)!) continue;
    delete s.convoys[c.id]; if (r) { delete r.ship; r.trips++; }
    p.stock.money += c.value;
    const t = s.countries[c.to]!; if (t.owner === -1) t.attitude[c.owner] = Math.min(100, t.attitude[c.owner] + 3);
  }
  // Quien conquista el lugar se queda con la obra
  for (const [id, w] of Object.entries(s.wonders)) if (w.owner !== -1 && w.country) {
    const now = s.countries[w.country]!.owner;
    if (now !== -1 && now !== w.owner) { revoke(g, w.owner, id); grant(g, now, id); g.emit(-1, 'bad', `${g.player(now).name} se apodera de: ${WONDERS[id]!.name}`, g.nation[w.country]!.capital); w.owner = now; g.economy(); }
  }
}

export const rebuildCost = (n: Nation, ruin: number): Cost => { const k = Math.min(0.25, ruin) * (1 + Math.sqrt(powerOf(n))); return { money: Math.ceil(500 * k), metals: Math.ceil(160 * k) }; };

export function economyCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state;
  switch (m.type) {
    case 'wonder': {
      const id = String(m.wonder), w = own(WONDERS, id);
      if (!w) return 'Proyecto no válido';
      const st = (s.wonders[id] ??= { done: [0, 0], owner: -1 });
      if (st.owner !== -1) return `Ya lo ha terminado ${g.player(st.owner).name}`;
      if (!p.techs[w.tech]) return 'Te falta un estudio';
      const site = wonderSite(g, p, id);
      if (!site) return `Hace falta ${w.where}`;
      if (!g.pay(p, w.phase)) return 'No tienes recursos suficientes';
      const n = ++st.done[p.slot], foe = g.player((1 - p.slot) as Slot);
      if (n < WONDER_PHASES) { if (n === 1 || n === WONDER_PHASES - 1) g.emit(foe.slot, 'info', `${p.name} ${n === 1 ? 'empieza' : 'está a punto de acabar'}: ${w.name}`); return null; }
      st.owner = p.slot; st.country = site; grant(g, p.slot, id);
      const back = st.done[foe.slot]; if (back) { for (const [r, v] of Object.entries(w.phase)) foe.stock[r as keyof typeof foe.stock] += v! * back * 0.5; g.emit(foe.slot, 'info', `Recuperas la mitad de lo invertido en ${w.name}`); }
      g.emit(-1, 'good', `${p.name} inaugura: ${w.name}`, g.nation[site]!.capital); g.economy();
      return null;
    }
    case 'budget': {
      const id = String(m.budget), b = own(BUDGETS, id);
      if (!b) return 'Presupuesto no válido';
      if (p.budget.id === id) return 'Ya es tu presupuesto';
      if (s.now < p.budget.since + BUDGET_COOLDOWN_H * HOUR) return `El presupuesto solo se revisa cada ${BUDGET_COOLDOWN_H} horas`;
      p.budget = { id, since: s.now }; grantEffect(g, p, 'budget', b.name, b.effects); g.economy();
      return null;
    }
    case 'borrow':
      if ((p.debt?.amount ?? 0) + LOAN_DEBT > MAX_DEBT) return 'Nadie te presta más';
      if (overdue(p, s.now)) return 'Antes salda lo que debes';
      p.stock.money += LOAN; p.debt = { amount: (p.debt?.amount ?? 0) + LOAN_DEBT, since: p.debt?.since ?? s.now };
      return null;
    case 'repay': {
      if (!p.debt) return 'No debes nada';
      const pay = Math.min(p.debt.amount, p.stock.money, 1000);
      if (pay < 1) return 'No tienes dinero';
      p.stock.money -= pay; p.debt.amount -= pay; if (p.debt.amount < 1) p.debt = null;
      return null;
    }
    case 'openRoute': {
      const n = own(g.nation, m.country), c = n && s.countries[n.id]!;
      if (!n || !c || !n.port) return 'Ese país no tiene puerto';
      if (c.owner !== -1 || c.ally === 1 - p.slot) return 'Solo se comercia con neutrales o con tus aliados';
      if (c.attitude[p.slot] < -20) return 'Ese país no quiere tratos contigo';
      if (p.routes.length >= MAX_ROUTES) return `Como mucho ${MAX_ROUTES} rutas`;
      if (p.routes.some(r => r.to === n.id)) return 'Ya comercias con ese país';
      const ports = g.nations.filter(x => x.port && s.countries[x.id]!.owner === p.slot).sort((a, b) => distanceKm(a.port!, n.port!) - distanceKm(b.port!, n.port!));
      if (!ports[0]) return 'No tienes ningún puerto';
      if (!g.nav.findPath(ports[0].port!, n.port, 'sea')) return 'No hay ruta marítima hasta ahí';
      if (!g.pay(p, { money: ROUTE_COST })) return `Cuesta ${ROUTE_COST} de dinero`;
      p.routes.push({ from: ports[0].id, to: n.id, next: s.now, trips: 0 });
      return null;
    }
    case 'closeRoute': p.routes = p.routes.filter(r => r.to !== m.country); return null;
    case 'rebuild': {
      const n = own(g.nation, m.country), c = n && s.countries[n.id]!;
      if (!n || !c || c.owner !== p.slot) return 'Ese país no es tuyo';
      if (!c.ruin) return 'No hay nada que reconstruir';
      if (!g.pay(p, rebuildCost(n, c.ruin))) return 'No tienes recursos suficientes';
      c.ruin -= 0.25; if (c.ruin <= 0) delete c.ruin; g.economy();
      return null;
    }
    default: return 'Orden desconocida';
  }
}
