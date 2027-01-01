import type { Cost, Effects, Resource, UnitKind } from './catalog.ts';
import { RESOURCES } from './catalog.ts';
import { effectOf, HOUR, own, point, type Command, type Game } from './engine.ts';
import { alongGreatCircle, distanceKm, type LatLon } from './geo.ts';
import { lootWave, LOOT, openVault } from './arena.ts';
import { modeOf } from './modes.ts';
import { COMPOSITION, pickComposition, plantSeed } from './perils.ts';
import { hasRule, type Pace } from './rules.ts';
import { nextRandom } from './rng.ts';
import { insight } from './spaceops.ts';
import { crown, deal, offerPerks, stepTeam, type Boss } from './team.ts';
import type { Player, Slot, Threat } from './types.ts';

/** Armas contra amenazas del espacio: daño y horas que tardan en llegar. */
export const DEFENDERS: Partial<Record<UnitKind, { damage: number; hours: number }>> = { impactor: { damage: 150, hours: 4 }, ballistic: { damage: 50, hours: 1 }, hypersonic: { damage: 80, hours: 0.7 } };
export const WAVES = 10;
/** Dureza de las oleadas según el ritmo del mundo elegido en la sala. */
export const WAVE_SCALE: Record<Pace, number> = { calm: 0.7, normal: 1, wild: 2 };
/** Oleadas del modo cooperativo en curso. */
export const wavesOf = (s: Pick<Game['state'], 'mode' | 'rules'>) => (s.mode === 'loot' ? LOOT.waves : s.mode === 'defense' && hasRule(s, 'endless') ? Infinity : WAVES);
/** Los misiles solo alcanzan un asteroide cuando ya está cerca. */
export const MISSILE_WINDOW_H = 12;
export const STORM = { warning: 12, hours: 10 };
export const SENTINEL_COST: Cost = { money: 500, metals: 90, energy: 50, rare: 12 };
export const SENTINEL_STEPS = 24;
const NAKED_EYE_H = 14, LEAD_H = 48;
const NAMES = ['Némesis', 'Tifón', 'Hidra', 'Caronte II', 'Lilith', 'Ragnar', 'Sombra', 'Medusa', 'Ícaro', 'Fenrir', 'Kali', 'Quimera'];
const ALIEN: Effects = { airAttack: 0.2, airSpeed: 0.15, spaceSpeed: 0.3, science: 0.15 };
export const blastKm = (size: number) => 200 + size * 260;
export const isCoop = (g: Pick<Game, 'state'>) => modeOf(g.state).war === 'never';
/** Horas que faltan para el impacto. */
export const hoursLeft = (t: Threat, now: number) => (t.at - now) / HOUR;
/** ¿Ha detectado ya el jugador esta amenaza? */
export function detected(g: Game, slot: Slot, t: Threat): boolean {
  if (t.kind !== 'asteroid' || isCoop(g) || hoursLeft(t, g.state.now) < NAKED_EYE_H) return true;
  const mine = (x: { owner: Slot }) => x.owner === slot;
  return Object.values(g.state.satellites).some(mine) || Object.values(g.state.sites).some(mine);
}

function pickTarget(g: Game): LatLon & { country: string } {
  const s = g.state, held = nextRandom(s) < 0.6, pool = g.nations.filter(n => n.playable && (!held || s.countries[n.id]!.owner !== -1));
  const n = pool[Math.floor(nextRandom(s) * pool.length)]!;
  return { lat: n.capital.lat, lon: n.capital.lon, country: n.id };
}
export function spawnThreat(g: Game, kind: Threat['kind'], size: number, lead = LEAD_H): Threat {
  const s = g.state, id = g.id('t'), to = pickTarget(g), name = kind === 'asteroid' ? NAMES[Math.floor(nextRandom(s) * NAMES.length)]! : kind === 'drone' ? 'Cosechador' : 'Nave nodriza';
  const hp = kind === 'asteroid' ? size * 110 : kind === 'drone' ? 150 : 1300 * size;
  // Los invasores aparecen sobre el océano más vacío que toque y vuelan hacia su objetivo
  const from = kind === 'asteroid' ? to : { lat: nextRandom(s) * 100 - 50, lon: nextRandom(s) * 360 - 180 };
  const t: Threat = { id, kind, name, size, hp, maxHp: hp, bornAt: s.now, at: kind === 'asteroid' ? s.now + lead * HOUR : 0, lat: from.lat, lon: from.lon, target: to, dwell: 0, dealt: [0, 0], incoming: [], warned: [false, false] };
  if (kind === 'asteroid') t.comp = pickComposition(s);
  s.threats.push(t);
  return t;
}
function warn(g: Game, t: Threat): void {
  for (const k of [0, 1] as const) {
    if (t.warned[k] || !detected(g, k, t)) continue;
    t.warned[k] = true;
    const where = g.nation[g.countryAt(t) ?? t.target.country]?.name ?? 'el océano';
    g.emit(k, 'bad', t.kind === 'asteroid' ? `El asteroide ${t.name} caerá en ${where} dentro de ${Math.round(hoursLeft(t, g.state.now))} horas` : `${t.name}: un objeto desconocido desciende sobre la Tierra`, t);
  }
}

function wave(g: Game, n: number): void {
  const hard = WAVE_SCALE[g.state.pace], many = (q: number, kind: Threat['kind'], size = 1) => { const k = Math.max(1, Math.round(q * hard)); for (let i = 0; i < k; i++) spawnThreat(g, kind, size, 30 + i * 5); }, boss = (size: number, kind: Boss) => crown(g, spawnThreat(g, 'mothership', size * hard), kind);
  const any = () => (['hive', 'mirror', 'tide'] as const)[Math.floor(nextRandom(g.state) * 3)]!;
  if (n > WAVES) { const k = n - WAVES; boss(1 + k * 0.15, any()); if (k % 3 === 0) boss(1 + k * 0.1, any()); many(Math.min(6, 2 + Math.floor(k / 2)), 'drone'); many(Math.min(5, 1 + Math.floor(k / 2)), 'asteroid', Math.min(5, 3 + k / 4)); if (k % 2) storm(g); }
  else
  switch (n) {
    case 1: many(1, 'asteroid', 1); break;
    case 2: storm(g); many(1, 'asteroid', 1); break;
    case 3: many(3, 'drone'); break;
    case 4: many(2, 'asteroid', 2); break;
    case 5: many(4, 'drone'); many(1, 'asteroid', 2); break;
    case 6: boss(1, 'hive'); break;
    case 7: storm(g); many(2, 'asteroid', 3); break;
    case 8: many(4, 'drone'); many(2, 'asteroid', 3); break;
    case 9: boss(1, 'mirror'); many(4, 'drone'); break;
    default: boss(2, 'tide'); many(2, 'asteroid', 4);
  }
  g.emit(-1, 'bad', `Oleada ${n}${Number.isFinite(wavesOf(g.state)) ? ` de ${wavesOf(g.state)}` : ''}`);
  offerPerks(g, n);
}
function storm(g: Game): void {
  const s = g.state, from = s.now + STORM.warning * HOUR;
  s.storm = { from, until: from + STORM.hours * HOUR, hit: false };
  g.emit(-1, 'bad', `Erupción solar: la tormenta llega en ${STORM.warning} horas. Pon tu red en modo seguro o arriésgate`);
}
export const stormOn = (s: Game['state']) => s.storm !== null && s.now >= s.storm.from;

export function stepThreats(g: Game, dt: number): void {
  const s = g.state, plan = modeOf(s).threats, coop = isCoop(g);
  if (plan && (s.nextThreat -= dt) <= 0 && (!coop || s.wave < wavesOf(s))) {
    s.nextThreat += plan.every / (hasRule(s, 'meteors') && !coop ? 3 : 1); s.wave++;
    if (coop) wave(g, s.wave);
    else if (nextRandom(s) < 0.3) storm(g);
    else spawnThreat(g, 'asteroid', 1 + Math.floor(nextRandom(s) * Math.min(4, 1 + s.wave * 0.5)));
  }
  if (s.storm) stepStorm(g);
  for (const c of Object.values(s.countries)) if (c.ruin) { c.ruin -= 0.008 * dt; if (c.ruin <= 0) delete c.ruin; }
  s.craters = s.craters.filter(c => s.now - c.at < 96 * HOUR);
  for (const t of [...s.threats]) {
    warn(g, t);
    for (const shot of t.incoming) if (s.now >= shot.at) land(g, t, shot);
    t.incoming = t.incoming.filter(x => s.now < x.at);
    if (t.kind === 'asteroid') for (const x of Object.values(s.sites)) if (x.modules.defense && hoursLeft(t, s.now) < 30) deal(g, t, x.owner, 3 * x.modules.defense * dt);
    if (s.sentinel.done >= SENTINEL_STEPS) { deal(g, t, 0, 4.5 * dt); deal(g, t, 1, 4.5 * dt); }
    if (t.kind !== 'asteroid' && t.hp > 0) raid(g, t, dt);
    if (t.hp <= 0) { destroyed(g, t); continue; }
    if (t.kind === 'asteroid' && s.now >= t.at) impact(g, t);
  }
  if (!coop) return;
  stepTeam(g, dt, x => spawnThreat(x, 'drone', 1));
  for (const p of s.players as Player[]) p.score = s.defended[p.slot];
  if (s.integrity <= 0) { s.integrity = 0; g.finish(0, 'fallen'); }
  else if (s.wave >= wavesOf(s) && !s.threats.length) { if (s.mode === 'loot') openVault(g); else g.finish(0, 'defended'); }
  if (s.arena.until === null) lootWave(g);
}

function land(g: Game, t: Threat, shot: Threat['incoming'][number]): void {
  const s = g.state, comp = t.comp && COMPOSITION[t.comp];
  if (shot.push && t.kind === 'asteroid') {
    const km = distanceKm(t, shot.push), moved = alongGreatCircle(t, shot.push, Math.min(1, (4000 * (comp?.push ?? 1)) / t.size / Math.max(1, km)));
    t.lat = moved.lat; t.lon = moved.lon;
    const id = g.countryAt(t), owner = id ? s.countries[id]!.owner : -1, where = id ? g.nation[id]!.name : 'el océano';
    g.emit(-1, 'info', `${g.player(shot.owner).name} ha desviado ${t.name}: ahora caerá en ${where}`, t);
    if (owner === 1 - shot.owner) g.provoke(20);
    t.dealt[shot.owner] += 1;
    return;
  }
  deal(g, t, shot.owner, shot.damage * (comp ? (shot.missile ? comp.missile : comp.impactor) : 1));
}

/** Invasores: vuelan a un país, lo arrasan unas horas y pasan al siguiente. */
function raid(g: Game, t: Threat, dt: number): void {
  const s = g.state, big = t.kind === 'mothership', km = distanceKm(t, t.target), step = (big ? 500 : 1000) * dt;
  if (km > 1) { const p = alongGreatCircle(t, t.target, Math.min(1, step / km)); t.lat = p.lat; t.lon = p.lon; }
  if (km < 120) {
    const c = s.countries[t.target.country]!;
    c.ruin = Math.min(0.8, (c.ruin ?? 0) + (big ? 0.05 : 0.02) * dt);
    c.garrison = Math.max(1, c.garrison * (1 - 0.05 * dt));
    if (isCoop(g)) s.integrity -= (big ? 0.5 : 0.18) * dt;
    if ((t.dwell += dt) > 8) { t.dwell = 0; t.target = pickTarget(g); }
  }
  const range = big ? 700 : 350;
  let back = (big ? 45 * t.size : 14) * dt;
  for (const n of g.held) { const c = s.countries[n.id]!; if (c.owner !== -1 && c.buildings.airDefense && distanceKm(n.capital, t) < 900) deal(g, t, c.owner, 14 * c.buildings.airDefense * dt); }
  for (const u of Object.values(s.units)) {
    if (u.carrier) continue;
    const st = g.stats(u), d = distanceKm(u.pos, t);
    if (st.attack.air > 0 && d < Math.max(450, st.range)) { deal(g, t, u.owner, st.attack.air * 0.5 * dt); u.fightingUntil = s.now + 0.3 * HOUR; }
    if (d < range && back > 0) { const k = Math.min(back, 20 * dt); back -= k; hurt(g, u.id, k); }
  }
}
export function hurt(g: Game, id: string, amount: number): void {
  const u = g.state.units[id];
  if (!u) return;
  u.hp -= amount;
  if (u.hp > 0) return;
  delete g.state.units[id];
  for (const x of Object.values(g.state.units)) if (x.carrier === id) delete g.state.units[x.id];
  g.player(u.owner).stats.lost++;
  g.emit(u.owner, 'bad', `Destruida en combate: ${g.label(u)}`, u.pos);
}

function destroyed(g: Game, t: Threat): void {
  const s = g.state, total = t.dealt[0] + t.dealt[1] || 1;
  s.threats = s.threats.filter(x => x !== t);
  g.emit(-1, 'good', `${t.name}: amenaza destruida`, t);
  const fell = t.kind !== 'asteroid' && nextRandom(s) < (t.kind === 'mothership' ? 1 : 0.15) ? g.countryAt(t) : null;
  if (fell && g.nation[fell]!.playable) plantSeed(g, fell);
  for (const k of [0, 1] as const) {
    const part = t.dealt[k] / total, p = g.player(k);
    s.defended[k] += Math.round(t.dealt[k] / 10);
    if (part < 0.02) continue;
    const loot: Cost = t.kind === 'asteroid' ? { metals: 140 * t.size, rare: 40 * t.size, money: 250 * t.size } : t.kind === 'drone' ? { rare: 40, energy: 60 } : { rare: 250, helium3: 60, energy: 300 };
    for (const [r, v] of Object.entries(loot) as [Resource, number][]) p.stock[r] += v * part;
    if (t.kind !== 'asteroid') insight(p, (t.kind === 'drone' ? 25 : 250) * part);
    g.emit(k, 'good', `Tu parte de los restos de ${t.name}: ${(Object.entries(loot) as [Resource, number][]).map(([r, v]) => `+${Math.round(v * part)} ${RESOURCES[r].name.toLowerCase()}`).join(', ')}`);
    if (t.kind === 'mothership' && !p.techs.alien) { p.projects.alien = { id: 'alien', name: 'Ingeniería inversa', from: ['alien', 'alien'], level: 0, cost: 500, effects: ALIEN }; p.techs.alien = true; g.emit(k, 'good', 'Ingeniería inversa: la nave nodriza enseña a volar de otra manera'); }
  }
}

function impact(g: Game, t: Threat): void {
  const s = g.state, km = blastKm(t.size), id = g.countryAt(t);
  s.threats = s.threats.filter(x => x !== t);
  // Romperlo en parte también ayuda: cae menos roca
  const force = 0.3 + 0.7 * (t.hp / t.maxHp);
  for (const n of g.nations) {
    const d = distanceKm(n.capital, t), c = s.countries[n.id]!;
    if (d > km && n.id !== id) continue;
    const blow = force * Math.min(1, 0.25 + 0.16 * t.size) * (n.id === id ? 1 : 1 - d / km);
    c.ruin = Math.min(0.85, (c.ruin ?? 0) + blow); c.garrison = Math.max(1, c.garrison * (1 - blow));
  }
  for (const u of Object.values(s.units)) { const d = distanceKm(u.pos, t); if (d < km * 0.6 && !u.carrier) hurt(g, u.id, 160 * force * t.size * (1 - d / (km * 0.6))); }
  if (isCoop(g)) s.integrity -= force * (4 + 4.5 * t.size);
  if (t.comp === 'glow') s.planet.heat += 0.05 * t.size;
  s.craters.push({ lat: t.lat, lon: t.lon, km: km * force, at: s.now });
  g.emit(-1, 'bad', `Impacto de ${t.name} en ${id ? g.nation[id]!.name : 'el océano'}`, t);
  g.economy();
}

function stepStorm(g: Game): void {
  const s = g.state, st = s.storm!;
  if (s.now >= st.until) { s.storm = null; for (const p of s.players as Player[]) p.shelter = false; g.emit(-1, 'info', 'La tormenta solar ha pasado'); g.economy(); return; }
  if (st.hit || s.now < st.from) return;
  st.hit = true;
  for (const p of s.players as Player[]) {
    if (p.shelter) { g.emit(p.slot, 'good', 'La tormenta solar os encuentra en modo seguro: sin daños'); continue; }
    let lost = 0;
    for (const x of Object.values(s.satellites)) if (x.owner === p.slot && nextRandom(s) < 0.45) { delete s.satellites[x.id]; lost++; }
    p.stock.energy *= 0.5;
    g.emit(p.slot, 'bad', `La tormenta solar quema la red: la mitad de la energía perdida${lost ? ` y ${lost} satélites fuera de servicio` : ''}`);
    if (isCoop(g)) s.integrity -= 2;
  }
  g.economy();
}

/** Suma piezas al escudo Centinela y lo enciende cuando está completo. */
export function fundSentinel(g: Game, n: number): void {
  const s = g.state; if (s.sentinel.done >= SENTINEL_STEPS) return;
  s.sentinel.done = Math.min(SENTINEL_STEPS, s.sentinel.done + n); if (s.sentinel.done < SENTINEL_STEPS) return;
  const lead = s.sentinel.given[0] === s.sentinel.given[1] ? null : g.player(s.sentinel.given[0] > s.sentinel.given[1] ? 0 : 1);
  g.emit(-1, 'good', `El escudo Centinela protege la Tierra${lead ? `. El mundo se lo agradece sobre todo a ${lead.name}` : ''}`);
  if (lead) for (const c of Object.values(s.countries)) c.attitude[lead.slot] = Math.min(100, c.attitude[lead.slot] + 15);
}

/** Órdenes de defensa planetaria. */
export function defend(g: Game, p: Player, m: Command): string | null {
  const s = g.state;
  if (m.type === 'shelter') {
    if (!s.storm) return 'No se acerca ninguna tormenta solar';
    if (stormOn(s)) return 'La tormenta ya está aquí';
    p.shelter = m.on === true; g.economy();
    return null;
  }
  if (m.type === 'contribute') {
    if (s.sentinel.done >= SENTINEL_STEPS) return 'El escudo Centinela ya funciona';
    if (!g.pay(p, SENTINEL_COST)) return 'No tienes recursos suficientes';
    s.sentinel.given[p.slot]++; fundSentinel(g, 1);
    return null;
  }
  if (m.type === 'gift') {
    const r = m.resource as Resource, n = m.amount;
    if (!Object.hasOwn(RESOURCES, String(r))) return 'Recurso no válido';
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) return 'Cantidad no válida';
    const amount = Math.floor(n);
    if (p.stock[r] < amount) return 'No tienes tanto';
    const to = g.player((1 - p.slot) as Slot);
    p.stock[r] -= amount; to.stock[r] += amount;
    g.emit(to.slot, 'good', `${p.name} te envía ${amount} de ${RESOURCES[r].name.toLowerCase()}`);
    return null;
  }
  const u = own(s.units, m.unit), t = s.threats.find(x => x.id === m.threat), d = u && DEFENDERS[u.kind];
  if (!u || u.owner !== p.slot || !d) return 'Arma no válida';
  if (!t || !detected(g, p.slot, t)) return 'Amenaza no válida';
  const push = m.push ? point(m) : null, away = hoursLeft(t, s.now);
  if (m.push && (!push || u.kind !== 'impactor' || t.kind !== 'asteroid')) return 'Solo un impactador puede desviar un asteroide';
  if (t.kind === 'asteroid' && u.kind !== 'impactor' && away > MISSILE_WINDOW_H) return `Los misiles solo lo alcanzan en las últimas ${MISSILE_WINDOW_H} horas`;
  if (t.kind === 'asteroid' && away < d.hours) return 'Ya no llega a tiempo';
  t.incoming.push({ owner: p.slot, damage: d.damage * (1 + effectOf(p, 'missileDamage')), at: s.now + d.hours * HOUR, missile: u.kind !== 'impactor', ...(push ? { push } : {}) });
  delete s.units[u.id];
  p.stats.launched++;
  return null;
}
