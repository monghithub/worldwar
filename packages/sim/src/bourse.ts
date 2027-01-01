import { RESOURCES, TECHS, type Effects, type Resource } from './catalog.ts';
import { BODIES } from './bodies.ts';
import { HOUR, own, powerOf, type Command, type Game } from './engine.ts';
import { grantEffect } from './frontier.ts';
import { distanceKm } from './geo.ts';
import { modeOf } from './modes.ts';
import { sickness } from './planet.ts';
import { MARKET } from './politics.ts';
import { nextRandom } from './rng.ts';
import { paceOf } from './rules.ts';
import { defectorGift } from './tradecraft.ts';
import type { GameState, Nation, Player, Slot } from './types.ts';

// ───────── Contratos ─────────
export type Contract = { id: string; kind: 'supply' | 'fleet' | 'air'; country: string; resource?: Resource; amount?: number; reward: number; until: number; /** Horas que lleva cada jugador con sus fuerzas allí. */ hold: [number, number] };
export const CONTRACT_HOLD_H = 3, CONTRACT_KM = { fleet: 600, air: 500 }, MAX_CONTRACTS = 3;

// ───────── Subastas ─────────
export type LotKind = 'submarine' | 'armor' | 'painting' | 'plans' | 'vault';
export const LOTS: Record<LotKind, { name: string; about: string }> = {
  submarine: { name: 'Dos submarinos de segunda mano', about: 'Pintura fresca, pasado dudoso. Entrega inmediata.' },
  armor: { name: 'Una columna de blindados', about: 'Cuatro blindados de un ejército que ya no existe.' },
  painting: { name: 'Un cuadro robado hace un siglo', about: 'Quien lo devuelva a su museo gana 8 de simpatía en todos los países neutrales.' },
  plans: { name: 'Planos sin firma', about: 'Un estudio completo, el más caro que puedas entender.' },
  vault: { name: 'Una caja fuerte cerrada', about: 'Dentro hay entre 200 y 1.500 de dinero. Nadie sabe cuánto.' },
};
export type Auction = { lot: LotKind; until: number; bids: [number | null, number | null] };
export const AUCTION_RESERVE = 50;

// ───────── Bolsa ─────────
export const MAX_SHARES = 12, MAX_PER_COUNTRY = 5, SALE_FEE = 0.06, DIVIDEND = 0.008;
const hash = (id: string) => [...id].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 997, 7);
/** Lo que vale una participación: el tamaño del país, su salud y el humor de los mercados. */
export function sharePrice(s: Pick<GameState, 'now' | 'countries' | 'planet'>, n: Nation): number {
  const c = s.countries[n.id]!, feud = s.planet.feud && (s.planet.feud.a === n.id || s.planet.feud.b === n.id);
  return Math.round((60 + 45 * Math.sqrt(powerOf(n))) * (1 - (c.ruin ?? 0)) * (1 - sickness(s as GameState, n.id)) * (feud ? 0.55 : 1) * (1 + 0.15 * Math.sin(s.now / HOUR / 9 + hash(n.id))));
}
export const holdings = (p: Pick<Player, 'shares'>) => Object.values(p.shares).reduce((t, x) => t + x, 0);

// ───────── Cárteles ─────────
export const CARTEL_SHARE = 0.35, CARTEL_PRICE = 2.5;
/** Parte de la producción mundial de un recurso en manos de un jugador y sus aliados. */
export function supplyShare(g: Pick<Game, 'nations' | 'specialty' | 'friendly'>, slot: Slot, r: Resource): number {
  let mine = 0, all = 0;
  for (const n of g.nations) if (n.playable && g.specialty[n.id]!.resource === r) { const w = powerOf(n); all += w; if (g.friendly(slot, n.id)) mine += w; }
  return all ? mine / all : 0;
}
/** Precio hacia el que tiende un recurso: los cárteles lo empujan hacia arriba. */
export const anchorPrice = (s: GameState, r: Resource, base: number) => s.players.some(p => p?.cartel === r) ? base * CARTEL_PRICE : base;

// ───────── Fragua ─────────
export type Material = 'iridium' | 'ice' | 'organics' | 'basalt';
export const MATERIALS: Record<Material, { name: string; from: string }> = {
  iridium: { name: 'Iridio', from: 'asteroides metálicos como Eros, Apofis, Vesta o Psique' },
  ice: { name: 'Hielo antiguo', from: 'lunas heladas, Ceres, Plutón y el cometa Encke' },
  organics: { name: 'Compuestos orgánicos', from: 'Titán, Bennu, Eris y los planetas gigantes' },
  basalt: { name: 'Basalto fundido', from: 'la Luna, Marte, Mercurio, Venus e Ío' },
};
const OF: Record<Material, string[]> = { iridium: ['eros', 'apophis', 'vesta', 'psyche'], organics: ['titan', 'bennu', 'eris', 'jupiter', 'saturn', 'uranus', 'neptune'], basalt: ['moon', 'mercury', 'venus', 'mars', 'phobos', 'deimos', 'io'], ice: [] };
export const materialOf = (body: string): Material | null => !BODIES[body] || body === 'orbit' ? null : (Object.keys(OF) as Material[]).find(k => OF[k].includes(body)) ?? 'ice';
export const SITE_MATERIAL_H = 20;
export const RELICS: Record<string, { name: string; about: string; needs: Partial<Record<Material, number>>; effects: Effects }> = {
  keel: { name: 'Quilla de iridio', about: 'Ningún torpedo la abre a la primera.', needs: { iridium: 3, basalt: 1 }, effects: { seaArmor: 0.25, seaAttack: 0.1 } },
  shield: { name: 'Escudo de hielo antiguo', about: 'Una capa de cuatro mil millones de años frena metralla y calor.', needs: { ice: 3, iridium: 1 }, effects: { interception: 0.15, siteDefense: 0.3 } },
  heart: { name: 'Corazón de metano', about: 'Un reactor que no se apaga nunca.', needs: { organics: 3, ice: 1 }, effects: { energy: 0.4, production: 0.06 } },
  lens: { name: 'Lente de basalto', about: 'Pulida en gravedad cero. Ve lo que otros no.', needs: { basalt: 3, ice: 1 }, effects: { vision: 0.3, missileRange: 0.15 } },
  garden: { name: 'Jardín de otro mundo', about: 'Crece en cualquier suelo, y a la gente le gusta pasear por él.', needs: { organics: 2, ice: 2 }, effects: { food: 0.5, order: 0.25 } },
};
export const FORGE_COST = { money: 300, energy: 200 };
export const addMaterial = (p: Player, body: string, k = 1) => { const m = materialOf(body); if (m) p.materials[m] = (p.materials[m] ?? 0) + k; };

export type Bourse = { contracts: Contract[]; nextContract: number; auction: Auction | null; nextAuction: number };
export const freshBourse = (): Bourse => ({ contracts: [], nextContract: 6, auction: null, nextAuction: 16 });
/** Las pujas son secretas: del rival solo se sabe si ha presentado sobre. */
export const bourseFor = (b: Bourse, slot: Slot): Bourse & { sealed: boolean } => ({ ...b, nextContract: 0, nextAuction: 0, auction: b.auction && { ...b.auction, bids: b.auction.bids.map((x, i) => i === slot ? x : null) as Auction['bids'] }, sealed: b.auction?.bids[1 - slot] != null, contracts: b.contracts.map(c => ({ ...c, hold: c.hold.map(h => Math.round(h * 10) / 10) as [number, number] })) });

export function bourseCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state, n = own(g.nation, m.country);
  switch (m.type) {
    case 'fulfil': {
      const c = s.bourse.contracts.find(x => x.id === m.contract);
      if (!c || c.kind !== 'supply') return 'Ese contrato ya no existe';
      if (!g.pay(p, { [c.resource!]: c.amount! })) return 'No tienes suficiente';
      settle(g, c, p); return null;
    }
    case 'sealedBid': {
      const a = s.bourse.auction, v = Math.floor(Number(m.amount));
      if (!a) return 'No hay ninguna subasta';
      if (!Number.isFinite(v) || v < AUCTION_RESERVE || v > 1e6) return `La puja mínima es ${AUCTION_RESERVE}`;
      if (v > p.stock.money) return 'No tienes tanto dinero';
      a.bids[p.slot] = v; return null;
    }
    case 'buyShare': {
      if (!n?.playable || s.countries[n.id]!.owner !== -1) return 'Solo cotizan los países neutrales';
      if (holdings(p) >= MAX_SHARES) return `Como mucho ${MAX_SHARES} participaciones`;
      if ((p.shares[n.id] ?? 0) >= MAX_PER_COUNTRY) return `Como mucho ${MAX_PER_COUNTRY} de un mismo país`;
      if (!g.pay(p, { money: sharePrice(s, n) })) return 'No tienes dinero';
      p.shares[n.id] = (p.shares[n.id] ?? 0) + 1; return null;
    }
    case 'sellShare':
      if (!n || !p.shares[n.id]) return 'No tienes participaciones de ese país';
      if (--p.shares[n.id]! <= 0) delete p.shares[n.id];
      p.stock.money += sharePrice(s, n) * (1 - SALE_FEE); return null;
    case 'cartel': {
      if (!m.resource) { p.cartel = null; return null; }
      const r = m.resource as Resource;
      if (!Object.hasOwn(MARKET, String(r))) return 'Recurso no válido';
      if (supplyShare(g, p.slot, r) < CARTEL_SHARE) return `Necesitas el ${CARTEL_SHARE * 100} % de la producción mundial`;
      p.cartel = r; g.emit(-1, 'bad', `${p.name} cierra el grifo: cártel de ${RESOURCES[r].name.toLowerCase()}`); return null;
    }
    case 'forge': {
      const id = String(m.relic), r = own(RELICS, id);
      if (!r) return 'Pieza no válida';
      if (p.techs[`relic:${id}`]) return 'Ya la tienes';
      if (Object.entries(r.needs).some(([k, v]) => Math.floor(p.materials[k as Material] ?? 0) < v)) return 'Te faltan materiales';
      if (!g.pay(p, FORGE_COST)) return 'Te faltan dinero o energía para encender la fragua';
      for (const [k, v] of Object.entries(r.needs)) p.materials[k as Material]! -= v;
      grantEffect(g, p, `relic:${id}`, r.name, r.effects); g.emit(p.slot, 'good', `Sale de la fragua: ${r.name}`); g.emit((1 - p.slot) as Slot, 'info', `${p.name} ha forjado una pieza única: ${r.name}`); g.economy(); return null;
    }
    default: return 'Orden desconocida';
  }
}

function settle(g: Game, c: Contract, p: Player): void {
  const s = g.state, n = g.nation[c.country]!, at = s.countries[c.country]!;
  s.bourse.contracts = s.bourse.contracts.filter(x => x !== c); p.stock.money += c.reward;
  if (at.owner === -1) at.attitude[p.slot] = Math.min(100, at.attitude[p.slot] + 20);
  g.emit(p.slot, 'good', `Contrato cumplido en ${n.name}: +${c.reward} de dinero`, n.capital); g.emit((1 - p.slot) as Slot, 'info', `${p.name} cumple el contrato de ${n.name}`, n.capital);
}

function offer(g: Game): void {
  const s = g.state, kind = (['supply', 'supply', 'fleet', 'air'] as const)[Math.floor(nextRandom(s) * 4)]!;
  const pool = g.nations.filter(n => n.playable && s.countries[n.id]!.owner === -1 && (kind !== 'fleet' || n.port) && !s.bourse.contracts.some(c => c.country === n.id));
  const n = pool[Math.floor(nextRandom(s) * pool.length)];
  if (!n) return;
  const c: Contract = { id: g.id('k'), kind, country: n.id, reward: 250 + Math.round(nextRandom(s) * 12) * 20, until: s.now + 24 * HOUR, hold: [0, 0] };
  if (kind === 'supply') { const r = (['food', 'energy', 'metals'] as const)[Math.floor(nextRandom(s) * 3)]!; c.resource = r; c.amount = Math.ceil((c.reward * 0.55) / MARKET[r]!.price / 10) * 10; }
  s.bourse.contracts.push(c);
  g.emit(-1, 'info', `Contrato nuevo de ${n.name}: +${c.reward} de dinero`, n.capital);
}

function award(g: Game, a: Auction): void {
  const s = g.state, valid = ([0, 1] as const).filter(k => a.bids[k] !== null && g.player(k).stock.money >= a.bids[k]!);
  const lot = LOTS[a.lot].name;
  if (!valid.length) { g.emit(-1, 'info', `Subasta desierta: ${lot}`); return; }
  const first = valid.length === 1 ? valid[0]! : a.bids[0]! === a.bids[1]! ? (nextRandom(s) < 0.5 ? 0 : 1) : a.bids[0]! > a.bids[1]! ? 0 : 1, price = valid.length === 1 ? AUCTION_RESERVE : a.bids[1 - first]!, p = g.player(first);
  p.stock.money -= price;
  g.emit(-1, 'info', `${p.name} gana la subasta por ${price}: ${lot}`);
  switch (a.lot) {
    case 'submarine': for (let i = 0; i < 2; i++) g.spawn(first, g.nation[p.home]!.port ? 'submarine' : 'armor', p.home); break;
    case 'armor': for (let i = 0; i < 4; i++) g.spawn(first, 'armor', p.home); break;
    case 'painting': for (const c of Object.values(s.countries)) if (c.owner === -1) c.attitude[first] = Math.min(100, c.attitude[first] + 8); break;
    case 'plans': { const t = defectorGift(p); if (t) { p.techs[t] = true; if (p.research?.id === t) p.research = null; p.researchQueue = p.researchQueue.filter(x => x !== t); g.emit(first, 'good', `Los planos son de: ${TECHS[t]!.name}`); } else p.stock.money += 800; break; }
    case 'vault': { const v = 200 + Math.round(nextRandom(s) * 130) * 10; p.stock.money += v; g.emit(first, v > price ? 'good' : 'bad', `La caja contenía ${v} de dinero`); }
  }
  g.economy();
}

export function stepBourse(g: Game, dt: number): void {
  const s = g.state, b = s.bourse;
  for (const c of [...b.contracts]) {
    if (s.now > c.until || s.countries[c.country]!.owner !== -1) { b.contracts = b.contracts.filter(x => x !== c); continue; }
    if (c.kind === 'supply') continue;
    const n = g.nation[c.country]!, at = c.kind === 'fleet' ? n.port! : n.capital, kind = c.kind === 'fleet' ? 'sea' : 'air';
    for (const k of [0, 1] as const) if (Object.values(s.units).some(u => u.owner === k && !u.carrier && g.stats(u).domain === kind && distanceKm(u.pos, at) < CONTRACT_KM[c.kind as 'fleet' | 'air'])) c.hold[k] += dt;
    const done = ([0, 1] as const).filter(k => c.hold[k] >= CONTRACT_HOLD_H).sort((x, y) => c.hold[y] - c.hold[x])[0];
    if (done !== undefined) settle(g, c, g.player(done));
  }
  if ((b.nextContract -= dt * paceOf(s)) <= 0) { b.nextContract = 7 + nextRandom(s) * 8; if (b.contracts.length < MAX_CONTRACTS) offer(g); }
  if (b.auction) { if (s.now > b.auction.until) { const a = b.auction; b.auction = null; award(g, a); } }
  else if ((b.nextAuction -= dt * paceOf(s)) <= 0) {
    b.nextAuction = 22 + nextRandom(s) * 16; const ids = (Object.keys(LOTS) as LotKind[]).filter(k => modeOf(s).war !== 'never' || (k !== 'submarine' && k !== 'armor'));
    b.auction = { lot: ids[Math.floor(nextRandom(s) * ids.length)]!, until: s.now + 5 * HOUR, bids: [null, null] };
    g.emit(-1, 'info', `Subasta a sobre cerrado: ${LOTS[b.auction.lot].name}. Cinco horas para pujar`);
  }
  for (const p of s.players as Player[]) {
    for (const [id, k] of Object.entries(p.shares)) {
      const n = g.nation[id]!, c = s.countries[id]!;
      if (c.owner !== -1) { delete p.shares[id]; g.emit(p.slot, 'bad', `${n.name} ha cambiado de manos: tus ${k} participaciones ya no valen nada`, n.capital); continue; }
      p.stock.money += sharePrice(s, n) * k * DIVIDEND * dt;
    }
    if (p.cartel) {
      if (supplyShare(g, p.slot, p.cartel) < CARTEL_SHARE) { g.emit(-1, 'info', `Se rompe el cártel de ${RESOURCES[p.cartel].name.toLowerCase()}`); p.cartel = null; }
      else for (const c of Object.values(s.countries)) if (c.owner === -1 && c.attitude[p.slot] > -40) c.attitude[p.slot] -= 0.25 * dt;
    }
  }
  for (const x of Object.values(s.sites)) addMaterial(g.player(x.owner), x.body, dt / SITE_MATERIAL_H);
}
