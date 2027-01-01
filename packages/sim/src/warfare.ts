import type { Cost, Effects } from './catalog.ts';
import { HOUR, type Command, type Game } from './engine.ts';
import { alongGreatCircle, distanceKm, type LatLon } from './geo.ts';
import { hasRule } from './rules.ts';
import { nextRandom } from './rng.ts';
import type { Front, Player, Slot, Unit } from './types.ts';

// ───────── Veteranía ─────────
const RANKS = [4, 12, 28];
export const rankOf = (u: Pick<Unit, 'xp'>) => RANKS.filter(x => (u.xp ?? 0) >= x).length;
export const rankAttack = (u: Pick<Unit, 'xp'>) => 1 + 0.12 * rankOf(u);
export const rankArmor = (u: Pick<Unit, 'xp'>) => 1 - 0.1 * rankOf(u);

// ───────── Doctrinas ─────────
export const DOCTRINES: Record<string, { name: string; about: string; effects: Effects }> = {
  blitz: { name: 'Guerra de movimientos', about: 'Blindados rápidos que no esperan a nadie.', effects: { landSpeed: 0.35, landAttack: 0.15, landArmor: -0.1 } },
  depth: { name: 'Defensa en profundidad', about: 'Ceder terreno, desgastar y contraatacar.', effects: { landArmor: 0.25, interception: 0.25, landSpeed: -0.1 } },
  air: { name: 'Superioridad aérea', about: 'Quien manda en el cielo manda debajo.', effects: { airAttack: 0.25, airRange: 0.2, seaAttack: -0.1 } },
  sea: { name: 'Dominio naval', about: 'El comercio viaja por mar. Las invasiones, también.', effects: { seaAttack: 0.25, seaSpeed: 0.2, airAttack: -0.1 } },
  hearts: { name: 'Corazones y mentes', about: 'Ocupar es fácil; que no te odien, no.', effects: { order: 1, diplomacy: 0.3, landAttack: -0.1 } },
  industry: { name: 'Economía de guerra', about: 'Ganar por agotamiento del contrario.', effects: { production: 0.08, buildSpeed: 0.2, airAttack: -0.05, landAttack: -0.05 } },
};
export const DOCTRINE_COST: Cost = { money: 600 }, DOCTRINE_COOLDOWN_H = 24;
/** La doctrina se guarda como un proyecto propio: así sus efectos cuentan igual que los de un estudio. */
export function setDoctrine(g: Game, p: Player, m: Command): string | null {
  const id = String(m.doctrine), d = Object.hasOwn(DOCTRINES, id) ? DOCTRINES[id]! : null;
  if (!d) return 'Doctrina no válida';
  if (p.doctrine?.id === id) return 'Ya es tu doctrina';
  // La primera es gratis
  if (p.doctrine) {
    if (g.state.now < p.doctrine.since + DOCTRINE_COOLDOWN_H * HOUR) return `Un ejército no cambia de doctrina cada día: espera ${DOCTRINE_COOLDOWN_H} horas`;
    if (!g.pay(p, DOCTRINE_COST)) return `Cuesta ${DOCTRINE_COST.money} de dinero`;
  }
  p.doctrine = { id, since: g.state.now };
  p.projects.doctrine = { id: 'doctrine', name: d.name, from: ['doctrine', 'doctrine'], level: 0, cost: 0, effects: d.effects };
  p.techs.doctrine = true;
  g.economy();
  return null;
}

// ───────── Tiempo ─────────
/** Invierno según la fecha real: de 0 a 1 por encima de 40° de latitud. */
export function winter(p: LatLon, now: number): number {
  const d = new Date(now), day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000;
  const north = Math.cos(((day - 20) / 365.25) * 2 * Math.PI), cold = p.lat >= 0 ? north : -north;
  return Math.max(0, cold) * Math.max(0, Math.min(1, (Math.abs(p.lat) - 40) / 15));
}
export const winterSpeed = (p: LatLon, now: number, eternal = false) => 1 - 0.45 * (eternal ? Math.max(winter(p, now), Math.min(1, Math.max(0, (Math.abs(p.lat) - 30) / 12))) : winter(p, now));
const inFront = (fronts: readonly Front[], p: LatLon) => fronts.some(f => distanceKm(f, p) < f.km);
export const stormy = (g: Pick<Game, 'state'>, p: LatLon) => inFront(g.state.fronts, p);

function stepWeather(g: Game, dt: number): void {
  const s = g.state;
  for (const f of s.fronts) { const p = alongGreatCircle(f, { lat: f.lat + f.drift, lon: f.lon + 20 }, Math.min(1, (f.speed * dt) / 1800)); f.lat = Math.max(-68, Math.min(68, p.lat)); f.lon = p.lon; }
  s.fronts = s.fronts.filter(f => f.until > s.now);
  const wild = hasRule(s, 'storms') ? 3 : 1;
  if (s.fronts.length < 5 * wild && nextRandom(s) < 0.09 * wild * dt) {
    const north = nextRandom(s) < 0.6 ? 1 : -1;
    s.fronts.push({ id: g.id('w'), lat: north * (32 + nextRandom(s) * 26), lon: nextRandom(s) * 360 - 180, km: 450 + nextRandom(s) * 500, speed: 25 + nextRandom(s) * 35, drift: (nextRandom(s) - 0.4) * 4 * north, until: s.now + (30 + nextRandom(s) * 50) * HOUR });
  }
  for (const u of Object.values(s.units)) {
    if (u.carrier || !u.route) continue;
    const d = g.stats(u).domain;
    if ((d === 'air' || d === 'sea') && inFront(s.fronts, u.pos)) { if (d === 'air') u.fuel -= 250 * dt; else u.hp = Math.max(1, u.hp - u.size * 1.5 * dt); }
  }
}

// ───────── Paracaidistas ─────────
/** El transporte suelta a la infantería donde esté; la antiaérea cercana se cobra su parte. */
export function jump(g: Game, t: Unit): void {
  const s = g.state, land = g.nav.nearest(t.pos, 'land', 4), id = g.countryAt(t.pos), c = id ? s.countries[id] : null;
  t.order = { kind: 'retreat' }; t.route = null;
  const home = g.nearestBase(t.owner, t.pos);
  if (home) g.route(t, home.pos);
  const troops = g.cargo(t.id).filter(u => u.kind === 'infantry');
  if (!troops.length) return;
  if (!land || distanceKm(land, t.pos) > 200) { g.emit(t.owner, 'bad', 'No hay tierra donde saltar: la misión vuelve a la base', t.pos); return; }
  let risk = 0.08;
  if (c && c.owner === 1 - t.owner) risk += 0.15 * (c.buildings.airDefense ?? 0);
  for (const u of Object.values(s.units)) if (u.owner !== t.owner && !u.carrier && u.kind === 'antiair' && distanceKm(u.pos, t.pos) < 300) risk += 0.15;
  if (stormy(g, t.pos)) risk += 0.25;
  troops.forEach((u, i) => {
    u.carrier = null; u.pos = { lat: land.lat + (i % 2) * 0.08, lon: land.lon + Math.floor(i / 2) * 0.08 };
    u.hp *= 1 - Math.min(0.7, risk * (0.6 + nextRandom(s) * 0.8));
    if (id && c && c.owner !== t.owner) u.order = { kind: 'invade', country: id };
  });
  g.emit(t.owner, 'good', `Salto completado${id ? ` en ${g.nation[id]!.name}` : ''}`, t.pos);
}

// ───────── Arma nuclear ─────────
/** Detonaciones que llevan a un invierno nuclear en el que pierden los dos. */
export const DOOM_LIMIT = 6;
export const NUKE_KM = 450;
export function detonate(g: Game, by: Slot, at: LatLon): void {
  const s = g.state, foe = (1 - by) as Slot, id = g.countryAt(at);
  // Mano muerta: si el golpe cae en su territorio, los silos se vacían antes de que llegue la onda
  const q = g.player(foe), target = g.nation[g.player(by).home]!.capital; let fired = 0;
  if (q.deadHand && s.countries[id ?? '']?.owner === foe)
    for (const u of Object.values(s.units)) if (u.owner === foe && u.kind === 'nuke' && !g.launchMissile(q, { type: 'launchMissile', unit: u.id, lat: target.lat, lon: target.lon })) fired++;
  if (fired) g.emit(-1, 'bad', `La mano muerta de ${q.name} responde: ${fired} ${fired > 1 ? 'cabezas' : 'cabeza'} en el aire`);
  for (const n of g.nations) {
    const d = distanceKm(n.capital, at), c = s.countries[n.id]!;
    if (d > NUKE_KM && n.id !== id) continue;
    const blow = n.id === id ? 0.6 : 0.5 * (1 - d / NUKE_KM);
    c.ruin = Math.min(0.9, (c.ruin ?? 0) + blow); c.garrison = Math.max(1, c.garrison * (1 - blow)); if (c.owner !== -1) c.unrest = Math.min(99, c.unrest + 30);
  }
  for (const u of Object.values(s.units)) { const d = distanceKm(u.pos, at); if (!u.carrier && d < NUKE_KM * 0.7) g.hurt(u, 500 * (1 - d / NUKE_KM), by); }
  for (const c of Object.values(s.countries)) if (c.owner === -1) { c.attitude[by] = Math.max(-100, c.attitude[by] - 45); if (c.ally === by && c.attitude[by] < 20) c.ally = -1; }
  s.craters.push({ lat: at.lat, lon: at.lon, km: NUKE_KM, at: s.now, nuclear: true });
  s.doom++; s.planet.heat += 0.2;
  g.emit(-1, 'bad', `Detonación nuclear en ${id ? g.nation[id]!.name : 'el océano'}. ${s.doom < DOOM_LIMIT ? `Faltan ${DOOM_LIMIT - s.doom} para el invierno nuclear` : 'El cielo se oscurece'}`, at);
  g.economy();
  if (s.doom >= DOOM_LIMIT) { g.finish(by, 'winter'); return; }
}

export function stepWarfare(g: Game, dt: number): void {
  for (const u of Object.values(g.state.units)) if (!u.carrier && u.fightingUntil > g.state.now && g.stats(u).domain !== 'static') {
    const was = rankOf(u); u.xp = (u.xp ?? 0) + dt;
    if (rankOf(u) > was) g.emit(u.owner, 'good', `${g.label(u)}: ascenso a ${['', 'veterana', 'élite', 'legendaria'][rankOf(u)]}`, u.pos);
  }
  stepWeather(g, dt);
}
