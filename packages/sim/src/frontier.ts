import { celestialAt } from './celestial.ts';
import type { Cost, Effects } from './catalog.ts';
import { HOUR, own, point, TRUCE, type Command, type Game } from './engine.ts';
import { toLatLon } from './geo.ts';
import { atWar, isCoopMode } from './modes.ts';
import { stationOf } from './spaceops.ts';
import { createTactical } from './tactical.ts';
import type { Player, Site, Slot } from './types.ts';

/** Concede o retira una mejora permanente con la misma mecánica que un estudio. */
export function grantEffect(g: Game, p: Player, key: string, name: string, effects: Effects): void { p.projects[key] = { id: key, name, from: [key, key], level: 0, cost: 400, effects }; p.techs[key] = true; g.refresh(); }
export function revokeEffect(g: Game, p: Player, key: string): void { delete p.techs[key]; delete p.projects[key]; g.refresh(); }

// ───────── Hielo del polo sur lunar ─────────
export const POLE_LAT = -80;
export const ICE_EFFECTS: Effects = { spaceSpeed: 0.3, siteOutput: 0.2 };
export const polar = (sites: Record<string, Site>, slot: Slot) => Object.values(sites).filter(x => x.body === 'moon' && x.owner === slot && x.lat <= POLE_LAT).length;

// ───────── Impulsor de masas ─────────
export const DRIVER_INCOME = 24, DRIVER_COOLDOWN_H = 18, DRIVER_SHOT: Cost = { energy: 200, metals: 100 }, DRIVER_FLIGHT_H = 3;

// ───────── Marte ─────────
export const MARS_STAGES: { name: string; about: string }[] = [
  { name: 'Espejos orbitales', about: 'El hielo de los polos empieza a sublimarse.' },
  { name: 'Atmósfera densa', about: 'Ya no hace falta traje de presión.' },
  { name: 'Lagos y mares', about: 'El agua vuelve a Hellas y a las llanuras del norte.' },
  { name: 'Primeros bosques', about: 'Líquenes, tundra y, al final, árboles.' },
];
export const MARS_COST: Cost = { money: 1000, energy: 250, helium3: 30 }, MARS_PAUSE_H = 8;

// ───────── Arca interestelar ─────────
export const ARK_PARTS = ['Casco', 'Motor de fusión', 'Anillo habitable', 'Banco genético', 'Escudo de hielo', 'Diez mil voluntarios'];
export const ARK_COST: Cost = { money: 1400, metals: 300, rare: 80, helium3: 50 }, ARK_PAUSE_H = 6, ARK_WORLDS = 3;
/** Qué le falta a un jugador para seguir con el arca; null si nada. La interfaz usa la misma función. */
export function arkMissing(p: Player, sites: Record<string, Site>): string | null {
  const mine = Object.values(sites).filter(x => x.owner === p.slot), worlds = new Set(mine.filter(x => x.body !== 'orbit').map(x => x.body)).size;
  if (!p.techs.fusion) return 'Antes hay que dominar la fusión nuclear';
  if (!mine.some(x => x.body === 'orbit')) return 'El arca se monta junto a una estación orbital';
  return worlds < ARK_WORLDS ? `Hacen falta bases en ${ARK_WORLDS} mundos: tienes ${worlds}` : null;
}

// ───────── Asalto a una base lunar ─────────
export function beginMoonAssault(g: Game, by: Slot, site: Site, strength: number): void {
  const bonus = Math.round((g.siteDefense(site) - site.hp) / 120);
  const t = createTactical(g.state, '', by, { rifles: Math.max(3, Math.round(strength / 28)), tanks: 0 }, { rifles: 2 + Math.min(3, Math.round(site.hp / 70)) + bonus * 2, tanks: 0 }, true);
  t.site = site.id; g.state.tactical = t;
  g.emit(-1, 'bad', `Comienza el asalto a ${site.name}`);
}
export function endMoonAssault(g: Game, t: NonNullable<Game['state']['tactical']>): void {
  const x = g.state.sites[t.site!], alive = t.squads.filter(q => q.side === t.winner && q.hp > 0).reduce((a, q) => a + q.hp, 0);
  if (!x) return;
  if (t.winner === t.attacker) {
    x.owner = t.attacker; x.hp = Math.max(40, Math.round(alive * 0.5)); x.queue = []; x.modules.defense = 0;
    g.emit(t.attacker, 'good', `Has tomado: ${x.name}`); g.emit(t.defender, 'bad', `Has perdido: ${x.name}`);
  } else {
    x.hp = Math.max(25, x.hp * 0.6);
    g.emit(t.attacker, 'bad', `Asalto fracasado: ${x.name}`); g.emit(t.defender, 'good', `Asalto rechazado: ${x.name}`);
  }
  g.economy();
}

export function stepFrontier(g: Game): void {
  const s = g.state, a = polar(s.sites, 0), b = polar(s.sites, 1), lead: Slot | -1 = a > b ? 0 : b > a ? 1 : a === 0 ? -1 : s.ice;
  if (lead !== s.ice) {
    if (s.ice !== -1) revokeEffect(g, g.player(s.ice), 'ice');
    s.ice = lead;
    if (lead !== -1) { grantEffect(g, g.player(lead), 'ice', 'Hielo del polo lunar', ICE_EFFECTS); g.emit(-1, 'info', `${g.player(lead).name} controla el hielo del polo sur lunar`); }
  }
  for (const p of s.players as Player[]) if (p.ark.parts > 0 && !stationOf(g, p.slot) && !p.ark.lost) {
    p.ark = { parts: Math.floor(p.ark.parts / 2), next: s.now, lost: true }; g.emit(-1, 'bad', `Sin estación orbital, ${p.name} pierde la mitad del arca`);
  }
}

export function frontierCommand(g: Game, p: Player, m: Command): string | null {
  const s = g.state;
  switch (m.type) {
    case 'driverFire': {
      const x = own(s.sites, m.site), to = point(m);
      if (!x || x.owner !== p.slot || !x.modules.driver) return 'No tienes un impulsor de masas ahí';
      if (!to) return 'Destino no válido';
      if (!atWar(s)) return TRUCE;
      if (s.now < (x.firedAt ?? 0) + DRIVER_COOLDOWN_H * HOUR) return `Recargando: un disparo cada ${DRIVER_COOLDOWN_H} horas`;
      if (!g.pay(p, DRIVER_SHOT)) return 'No tienes recursos suficientes';
      const id = g.id('m'); x.firedAt = s.now; p.stats.launched++;
      s.missiles[id] = { id, owner: p.slot, kind: 'hypersonic', from: toLatLon(celestialAt(s.now).moon), to, departAt: s.now, arriveAt: s.now + DRIVER_FLIGHT_H * HOUR };
      g.emit((1 - p.slot) as Slot, 'bad', 'La Luna ha disparado: proyectil en camino', to);
      return null;
    }
    case 'terraform': {
      if (!Object.values(s.sites).some(x => x.owner === p.slot && x.body === 'mars')) return 'Necesitas una base en Marte';
      const q = s.mars;
      if (q.stage >= MARS_STAGES.length) return 'Marte ya está vivo';
      if (s.now < q.next) return 'El planeta aún está reaccionando a la última etapa';
      if (!g.pay(p, MARS_COST)) return 'No tienes recursos suficientes';
      const st = MARS_STAGES[q.stage++]!; q.by[p.slot]++; q.next = s.now + MARS_PAUSE_H * HOUR;
      g.emit(-1, 'good', `Marte, ${st.name.toLowerCase()}: ${st.about} Obra de ${p.name}`);
      grantEffect(g, p, 'mars', 'Jardineros de Marte', { production: 0.03 * q.by[p.slot], diplomacy: 0.1 * q.by[p.slot], food: 0.06 * q.by[p.slot] });
      if (q.stage === MARS_STAGES.length) for (const c of Object.values(s.countries)) if (c.owner === -1) for (const k of [0, 1] as const) c.attitude[k] = Math.min(100, c.attitude[k] + 8 * q.by[k]);
      g.economy();
      return null;
    }
    case 'ark': {
      if (isCoopMode(s)) return 'En este modo toca defender la Tierra, no abandonarla';
      const no = arkMissing(p, s.sites);
      if (no) return no;
      if (s.now < p.ark.next) return 'La pieza anterior aún se está montando';
      if (!g.pay(p, ARK_COST)) return 'No tienes recursos suficientes';
      const part = ARK_PARTS[p.ark.parts]!; p.ark = { parts: p.ark.parts + 1, next: s.now + ARK_PAUSE_H * HOUR };
      if (p.ark.parts === ARK_PARTS.length) { g.finish(p.slot, 'ark'); return null; }
      g.emit(-1, 'info', `${p.name} monta el arca interestelar: ${part.toLowerCase()}, ${p.ark.parts} de ${ARK_PARTS.length}`);
      return null;
    }
    default: return 'Orden desconocida';
  }
}
