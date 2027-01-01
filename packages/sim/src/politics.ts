import { anchorPrice } from './bourse.ts';
import { RESOURCES, type Cost, type Resource, type UnitKind } from './catalog.ts';
import { HOUR, own, type Command, type Game } from './engine.ts';
import { modeOf } from './modes.ts';
import { hasRule } from './rules.ts';
import { paceOf } from './rules.ts';
import { nextRandom } from './rng.ts';
import { insight, stationOf } from './spaceops.ts';
import type { Affairs, Bid, Player, Slot, WorldState } from './types.ts';

// ───────── Mercado ─────────
export const MARKET: Partial<Record<Resource, { price: number; lot: number }>> = { food: { price: 3, lot: 50 }, energy: { price: 4, lot: 50 }, metals: { price: 4, lot: 50 }, rare: { price: 14, lot: 10 }, uranium: { price: 30, lot: 5 }, helium3: { price: 60, lot: 2 } };
const SLIP = 1.06, FEE = 0.1;
export const buyPrice = (w: WorldState, r: Resource) => Math.ceil(w.market[r]! * MARKET[r]!.lot * (1 + FEE));
export const sellPrice = (w: WorldState, r: Resource) => Math.floor(w.market[r]! * MARKET[r]!.lot * (1 - FEE));

// ───────── Dilemas ─────────
type Outcome = { label: string; hint: string; stock?: Cost; science?: number; unrest?: number; ruin?: number; attitude?: number; units?: UnitKind[] };
/** La segunda opción es la que se aplica si nadie decide. */
export const DILEMMAS: Record<string, { title: string; text: string; options: [Outcome, Outcome] }> = {
  volcano: { title: 'Erupción en {c}', text: 'El volcán despierta y la ceniza cubre los campos.', options: [{ label: 'Evacuar', hint: '−300 dinero, −60 alimentos', stock: { money: -300, food: -60 } }, { label: 'Esperar', hint: '{c} pierde un 15 %', ruin: 0.15, unrest: 10 }] },
  strike: { title: 'Huelga general en {c}', text: 'Los sindicatos piden que la guerra no la paguen ellos.', options: [{ label: 'Negociar', hint: '−250 dinero, menos descontento', stock: { money: -250 }, unrest: -15 }, { label: 'Ignorarla', hint: '+25 de descontento', unrest: 25 }] },
  oil: { title: 'Yacimiento en {c}', text: 'Una prospección encuentra una bolsa enorme de gas.', options: [{ label: 'Explotarlo ya', hint: '+350 energía, +10 de descontento', stock: { energy: 350 }, unrest: 10 }, { label: 'Vender la concesión', hint: '+300 dinero', stock: { money: 300 } }] },
  pandemic: { title: 'Brote en {c}', text: 'Un virus nuevo llena los hospitales.', options: [{ label: 'Cerrar fronteras', hint: '−350 dinero, +50 ciencia', stock: { money: -350 }, science: 50 }, { label: 'Seguir como si nada', hint: '{c} pierde un 10 %, +15 de descontento', ruin: 0.1, unrest: 15 }] },
  genius: { title: 'Una física prodigio en {c}', text: 'Con 19 años ha resuelto un problema de 1950. Medio mundo la quiere.', options: [{ label: 'Darle un laboratorio', hint: '−200 dinero, +140 ciencia', stock: { money: -200 }, science: 140 }, { label: 'Dejarla marchar', hint: '+4 de simpatía mundial', attitude: 4 }] },
  deserters: { title: 'Desertores piden asilo en {c}', text: 'Llegan con sus blindados y muchas ganas de cambiar de uniforme.', options: [{ label: 'Acogerlos', hint: '+2 blindados, el mundo desconfía', units: ['armor', 'armor'], attitude: -6 }, { label: 'Devolverlos', hint: 'El mundo lo agradece', attitude: 5 }] },
  olympics: { title: '{c}, sede olímpica', text: 'El comité ofrece los Juegos a mitad de la guerra.', options: [{ label: 'Organizarlos', hint: '−400 dinero, +10 de simpatía mundial, menos descontento', stock: { money: -400 }, attitude: 10, unrest: -20 }, { label: 'Renunciar', hint: '+5 de descontento', unrest: 5 }] },
  blackout: { title: 'Apagón en {c}', text: 'Un fallo en cadena deja a oscuras medio país.', options: [{ label: 'Reparar a fondo', hint: '−120 metales, +20 ciencia', stock: { metals: -120 }, science: 20 }, { label: 'Un apaño', hint: '−200 energía', stock: { energy: -200 } }] },
  whistle: { title: 'Filtración de documentos', text: 'Un periodista tiene pruebas de vuestras operaciones secretas.', options: [{ label: 'Asumirlo en público', hint: '−6 de simpatía mundial', attitude: -6 }, { label: 'Negarlo todo', hint: '+20 de descontento', unrest: 20 }] },
  meteorite: { title: 'Meteorito en {c}', text: 'Del tamaño de una lavadora y lleno de iridio.', options: [{ label: 'Al laboratorio', hint: '+90 ciencia', science: 90 }, { label: 'A la fundición', hint: '+60 tierras raras', stock: { rare: 60 } }] },
  harvest: { title: 'Cosecha récord en {c}', text: 'Los silos no dan abasto.', options: [{ label: 'Enviarla a quien pasa hambre', hint: '+6 de simpatía mundial', attitude: 6 }, { label: 'Almacenarla', hint: '+250 alimentos', stock: { food: 250 } }] },
  hackers: { title: 'Secuestro digital', text: 'Un grupo cifra los ordenadores de Hacienda y pide rescate.', options: [{ label: 'Pagar', hint: '−300 dinero', stock: { money: -300 } }, { label: 'No pagar', hint: '−450 dinero, +40 ciencia', stock: { money: -450 }, science: 40 }] },
};
const DILEMMA_H = 6;

// ───────── Asamblea ─────────
export type LawKind = 'embargo' | 'truce' | 'science' | 'neutrals' | 'rebuild' | 'green';
export const LAWS: Record<LawKind, { title: string; about: string; hours: number }> = {
  embargo: { title: 'Embargo a la mayor potencia', about: 'Quien más produce ingresa un 30 % menos durante 24 horas.', hours: 24 },
  truce: { title: 'Moratoria de misiles', about: 'Nadie puede lanzar misiles contra países ni unidades durante 24 horas.', hours: 24 },
  science: { title: 'Año Internacional de la Ciencia', about: 'Todos investigan un 50 % más deprisa durante 24 horas.', hours: 24 },
  neutrals: { title: 'Cascos azules', about: 'Los países neutrales refuerzan su guarnición un 50 %.', hours: 0 },
  rebuild: { title: 'Fondo de reconstrucción', about: 'La potencia que menos produce recibe 900 de dinero y 150 de metales.', hours: 0 },
  green: { title: 'Acuerdo climático', about: 'La energía rinde un 30 % menos y los alimentos un 40 % más durante 24 horas.', hours: 24 },
};
const ASSEMBLY_EVERY_H = 30, ASSEMBLY_OPEN_H = 8;
export const law = (g: Pick<Game, 'state'>, k: LawKind, slot?: Slot) => g.state.world.laws.some(l => l.kind === k && l.until > g.state.now && (slot === undefined || l.target === undefined || l.target === slot));

// ───────── Objetivos secretos ─────────
type Objective = { title: string; done: (g: Game, p: Player) => boolean; war?: true };
const held = (g: Game, p: Player, f: (id: string) => boolean) => g.nations.filter(n => g.state.countries[n.id]!.owner === p.slot && f(n.id)).length;
const allies = (g: Game, p: Player) => g.nations.filter(n => { const c = g.state.countries[n.id]!; return c.owner === -1 && c.ally === p.slot; });
const army = (g: Game, p: Player, k: UnitKind) => Object.values(g.state.units).filter(u => u.owner === p.slot && u.kind === k).reduce((t, u) => t + u.size, 0);
const on = (g: Game, c: string) => (id: string) => g.nation[id]!.continent === c;
export const OBJECTIVES: Record<string, Objective> = {
  diplomat: { title: 'Ten 4 aliados a la vez', done: (g, p) => allies(g, p).length >= 4 },
  threeContinents: { title: 'Ten aliados en 3 continentes', done: (g, p) => new Set(allies(g, p).map(n => n.continent)).size >= 3 },
  africa: { title: 'Controla 3 países de África', done: (g, p) => held(g, p, on(g, 'Africa')) >= 3 },
  america: { title: 'Controla 2 países de Sudamérica', done: (g, p) => held(g, p, on(g, 'South America')) >= 2 },
  asia: { title: 'Controla 4 países de Asia', done: (g, p) => held(g, p, on(g, 'Asia')) >= 4 },
  explorer: { title: 'Explora 3 mundos con sondas', done: (_, p) => Object.keys(p.campaign).length >= 3 },
  scholar: { title: 'Termina 12 estudios', done: (_, p) => p.stats.studied >= 12 },
  hoard: { title: 'Reúne 8.000 de dinero', done: (_, p) => p.stock.money >= 8000 },
  airForce: { title: 'Ten 8 cazas a la vez', done: (g, p) => army(g, p, 'fighter') >= 8 },
  deep: { title: 'Ten 4 submarinos a la vez', done: (g, p) => army(g, p, 'submarine') >= 4 },
  crew: { title: 'Ten astronautas en tu estación', done: (g, p) => (stationOf(g, p.slot)?.crew ?? 0) > 0 },
  moon: { title: 'Ten 2 bases en la Luna', done: (g, p) => Object.values(g.state.sites).filter(x => x.owner === p.slot && x.body === 'moon').length >= 2 },
  hunter: { title: 'Destruye 8 unidades enemigas', war: true, done: (_, p) => p.stats.killed >= 8 },
  guardian: { title: 'Aporta 6 veces al escudo Centinela', done: (g, p) => g.state.sentinel.given[p.slot] >= 6 },
  trader: { title: 'Haz 20 operaciones en el mercado', done: (_, p) => p.affairs.trades >= 20 },
  voice: { title: 'Gana 2 votaciones en la ONU', done: (_, p) => p.affairs.votes >= 2 },
};
const PRIZE: Cost = { money: 700, rare: 40, metals: 120 };
const PRIZE_SCIENCE = 100;

export const freshWorld = (): WorldState => ({ market: Object.fromEntries(Object.entries(MARKET).map(([r, m]) => [r, m.price])), assembly: null, nextAssembly: 24, laws: [], wire: [], papers: [], nextPaper: 24 });
export const freshAffairs = (): Affairs => ({ dilemma: null, nextDilemma: 10, seen: [], objectives: [], trades: 0, votes: 0, planted: null });

export function dealObjectives(g: Game): void {
  const war = modeOf(g.state).war !== 'never';
  for (const p of g.state.players as Player[]) {
    const pool = Object.keys(OBJECTIVES).filter(k => war || !OBJECTIVES[k]!.war);
    while (p.affairs.objectives.length < 3) p.affairs.objectives.push({ id: pool.splice(Math.floor(nextRandom(g.state) * pool.length), 1)[0]!, done: false });
  }
}

function resolve(g: Game, p: Player, choice: 0 | 1): void {
  const d = p.affairs.dilemma!, n = g.nation[d.country]!, c = g.state.countries[n.id]!, o = DILEMMAS[d.id]!.options[choice];
  p.affairs.dilemma = null;
  for (const [r, v] of Object.entries(o.stock ?? {}) as [Resource, number][]) p.stock[r] = Math.max(0, p.stock[r] + v);
  if (o.science) insight(p, o.science);
  if (c.owner === p.slot) { c.unrest = Math.max(0, Math.min(100, c.unrest + (o.unrest ?? 0))); if (o.ruin) c.ruin = Math.min(0.85, (c.ruin ?? 0) + o.ruin); }
  if (o.attitude) for (const x of Object.values(g.state.countries)) if (x.owner === -1) x.attitude[p.slot] = Math.max(-100, Math.min(100, x.attitude[p.slot] + o.attitude));
  for (const k of o.units ?? []) g.spawn(p.slot, k, c.owner === p.slot ? n.id : p.home);
  g.economy();
}

function openAssembly(g: Game): void {
  const s = g.state, kinds = Object.keys(LAWS).filter(k => k !== 'truce' || modeOf(s).war !== 'never') as LawKind[], kind = kinds[Math.floor(nextRandom(s) * kinds.length)]!;
  const [a, b] = s.players as [Player, Player], top: Slot = a.productionShare >= b.productionShare ? 0 : 1;
  s.world.assembly = { kind, until: s.now + ASSEMBLY_OPEN_H * HOUR, bids: [null, null], ...(kind === 'embargo' ? { target: top } : kind === 'rebuild' ? { target: (1 - top) as Slot } : {}) };
  g.emit(-1, 'info', `La ONU vota: ${LAWS[kind].title}. Tenéis ${ASSEMBLY_OPEN_H} horas para mover hilos`);
}
function closeAssembly(g: Game): void {
  const s = g.state, a = s.world.assembly!, l = LAWS[a.kind]; let score = 0;
  s.world.assembly = null;
  for (const k of [0, 1] as const) { const b = a.bids[k]; if (b) score += b.yes ? b.amount : -b.amount; }
  const passed = score > 0;
  for (const k of [0, 1] as const) { const b = a.bids[k]; if (b && score !== 0 && b.yes === passed) g.player(k).affairs.votes++; }
  const spent = ([0, 1] as const).map(k => `${g.player(k).name} gastó ${a.bids[k]?.amount ?? 0}`).join(' y ');
  g.emit(-1, passed ? 'good' : 'info', `${l.title}: ${passed ? 'aprobado' : 'rechazado'}. ${spent}`);
  if (!passed) return;
  if (l.hours) s.world.laws.push({ kind: a.kind, until: s.now + l.hours * HOUR, ...(a.target !== undefined ? { target: a.target } : {}) });
  if (a.kind === 'neutrals') for (const c of Object.values(s.countries)) if (c.owner === -1) c.garrison *= 1.5;
  if (a.kind === 'rebuild') { const p = g.player(a.target!); p.stock.money += 900; p.stock.metals += 150; }
  g.economy();
}

function publish(g: Game): void {
  const s = g.state, w = s.world, day = Math.round((s.now - s.startedAt) / HOUR / 24), [a, b] = s.players as [Player, Player];
  const lead = a.productionShare >= b.productionShare ? a : b, pct = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} %`;
  const news: WorldState['papers'][number]['news'] = w.wire.slice(-5).reverse().map(text => ({ text }));
  const last = w.papers.at(-1);
  for (const n of last?.news ?? []) if (n.fake !== undefined) news.push({ text: `Fe de erratas: era falso que «${n.text}». La noticia salió de la oficina de ${g.player(n.fake).name}` });
  for (const p of [a, b]) if (p.affairs.planted) { news.splice(Math.min(1, news.length), 0, { text: p.affairs.planted, fake: p.slot }); p.affairs.planted = null; }
  news.push({ text: `${lead.name} encabeza la economía mundial con el ${pct(lead.productionShare)}` });
  w.papers.push({ day, at: s.now, news }); if (w.papers.length > 6) w.papers.shift();
  w.wire = [];
  g.emit(-1, 'info', `El Diario del Mundo, día ${day}: ${news[0]!.text}`);
}

export function stepPolitics(g: Game, dt: number): void {
  const s = g.state, w = s.world, slotOf = (t: number) => Math.floor(t / (HOUR / 4)), quarter = slotOf(s.now) !== slotOf(s.now - dt * HOUR);
  for (const [r, m] of Object.entries(MARKET) as [Resource, { price: number }][]) w.market[r] = w.market[r]! + (anchorPrice(s, r, m.price) - w.market[r]!) * Math.min(1, 0.03 * dt);
  if (hasRule(s, 'market') && nextRandom(s) < 0.25 * dt) { const ids = Object.keys(MARKET) as Resource[], r = ids[Math.floor(nextRandom(s) * ids.length)]!; w.market[r] = MARKET[r as keyof typeof MARKET]!.price * (0.35 + nextRandom(s) * 3.2); }
  const expired = w.laws.some(l => l.until <= s.now);
  if (expired) { w.laws = w.laws.filter(l => l.until > s.now); g.economy(); }
  if (w.assembly && s.now >= w.assembly.until) closeAssembly(g);
  if (!w.assembly && (w.nextAssembly -= dt) <= 0) { w.nextAssembly += ASSEMBLY_EVERY_H; openAssembly(g); }
  if ((w.nextPaper -= dt) <= 0) { w.nextPaper += 24; publish(g); }
  for (const p of s.players as Player[]) {
    const a = p.affairs;
    if (a.dilemma && s.now >= a.dilemma.until) { g.emit(p.slot, 'bad', 'El dilema se ha resuelto sin ti'); resolve(g, p, 1); }
    if (!a.dilemma && (a.nextDilemma -= dt * paceOf(g.state)) <= 0) {
      a.nextDilemma += 12 + nextRandom(s) * 10;
      const mine = g.nations.filter(n => s.countries[n.id]!.owner === p.slot), fresh = Object.keys(DILEMMAS).filter(k => !a.seen.includes(k)), n = mine[Math.floor(nextRandom(s) * mine.length)];
      if (n) {
        const id = fresh[Math.floor(nextRandom(s) * fresh.length)]!;
        a.dilemma = { id, country: n.id, until: s.now + DILEMMA_H * HOUR };
        a.seen.push(id); if (a.seen.length === Object.keys(DILEMMAS).length) a.seen = [id];
        g.emit(p.slot, 'info', `Hay que decidir: ${DILEMMAS[id]!.title.replace('{c}', n.name)}`, n.capital);
      }
    }
    // Recorrer el mundo entero por cada objetivo es caro: basta con mirarlo cada cuarto de hora
    if (quarter) for (const o of a.objectives) if (!o.done && OBJECTIVES[o.id]!.done(g, p)) {
      o.done = true;
      for (const [r, v] of Object.entries(PRIZE) as [Resource, number][]) p.stock[r] += v;
      insight(p, PRIZE_SCIENCE);
      g.emit(p.slot, 'good', `Objetivo secreto cumplido: ${OBJECTIVES[o.id]!.title}. +700 dinero, +120 metales, +40 tierras raras, +${PRIZE_SCIENCE} ciencia`);
    }
  }
}

export function politics(g: Game, p: Player, m: Command): string | null {
  const s = g.state, w = s.world;
  if (m.type === 'trade') {
    const r = m.resource as Resource, item = own(MARKET as Record<string, { lot: number; price: number }>, r);
    if (!item) return 'Eso no se vende';
    const clampPrice = (v: number) => Math.max(item.price * 0.3, Math.min(item.price * 5, v));
    if (m.side === 'buy') {
      if (!g.pay(p, { money: buyPrice(w, r) })) return 'No tienes dinero suficiente';
      p.stock[r] += item.lot; w.market[r] = clampPrice(w.market[r]! * SLIP);
    } else if (m.side === 'sell') {
      if (!g.pay(p, { [r]: item.lot })) return 'No tienes suficiente para vender';
      p.stock.money += sellPrice(w, r); w.market[r] = clampPrice(w.market[r]! / SLIP);
    } else return 'Operación no válida';
    p.affairs.trades++;
    return null;
  }
  if (m.type === 'decide') {
    const d = p.affairs.dilemma;
    if (!d) return 'No hay nada que decidir';
    if (m.choice !== 0 && m.choice !== 1) return 'Opción no válida';
    for (const [r, v] of Object.entries(DILEMMAS[d.id]!.options[m.choice].stock ?? {}) as [Resource, number][]) if (v < 0 && m.choice === 0 && p.stock[r] < -v) return `No tienes suficiente: ${RESOURCES[r].name.toLowerCase()}`;
    resolve(g, p, m.choice);
    return null;
  }
  if (m.type === 'bid') {
    const a = w.assembly, amount = m.amount;
    if (!a) return 'La asamblea no está reunida';
    if (a.bids[p.slot]) return 'Ya has enviado tu oferta';
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || typeof m.yes !== 'boolean') return 'Oferta no válida';
    if (!g.pay(p, { money: amount })) return 'No tienes dinero suficiente';
    a.bids[p.slot] = { yes: m.yes, amount };
    return null;
  }
  if (m.type === 'plant') {
    const text = typeof m.text === 'string' ? m.text.replace(/\s+/g, ' ').trim().slice(0, 90) : '';
    if (text.length < 8) return 'Escribe un titular de al menos 8 letras';
    if (p.affairs.planted) return 'Ya tienes un titular para la próxima edición';
    if (!g.pay(p, { money: 150 })) return 'Cuesta 150 de dinero';
    p.affairs.planted = text;
    return null;
  }
  return 'Orden desconocida';
}

/** Lo que ve un jugador: ni la oferta del rival ni qué noticias son falsas, salvo las propias. */
export function worldFor(w: WorldState, slot: Slot, over: boolean): WorldState {
  const bids = w.assembly?.bids.map((b, k) => (k === slot ? b : null)) as [Bid | null, Bid | null];
  return { ...w, wire: [], market: Object.fromEntries(Object.entries(w.market).map(([r, v]) => [r, Math.round(v! * 20) / 20])), assembly: w.assembly && { ...w.assembly, bids }, papers: w.papers.map(p => ({ ...p, news: p.news.map(n => (n.fake === undefined || n.fake === slot || over ? n : { text: n.text })) })), nextAssembly: Math.ceil(w.nextAssembly), nextPaper: Math.ceil(w.nextPaper) };
}
