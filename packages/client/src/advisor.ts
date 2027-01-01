import { BODIES, buyPrice, DILEMMAS, hoursLeft, isCoop, MILESTONES, modeOf, TECHS, unitType, type Resource, type View } from '@worldwar/sim';
import { app, nation, nations } from './app.ts';

export type Advice = { text: string; go: string; run: () => void };
const panel = (p: typeof app.panel, country?: string) => () => { app.panel = p; if (country) { app.country = country; app.focusOn(nation[country]!.capital); } app.render(); };

/** Estado Mayor: como mucho tres consejos, del más urgente al menos. */
export function advice(v: View): Advice[] {
  const out: Advice[] = [], me = v.me, now = app.session!.gameTime, home = v.countries[me.home]!, mode = modeOf(v), units = Object.values(v.units).filter(u => u.owner === v.you);
  const add = (when: unknown, text: string, go: string, run: () => void) => { if (when && out.length < 3) out.push({ text, go, run }); };
  const owned = nations.filter(n => v.countries[n.id]!.owner === v.you), has = (k: string) => units.some(u => u.kind === k);
  const rock = v.threats.filter(t => t.kind === 'asteroid').sort((a, b) => a.at - b.at)[0];

  add(home.owner !== v.you, 'Tu capital está en manos enemigas. Recupérala antes de que se agote el plazo.', 'Ir', panel('country', me.home));
  add(home.owner === v.you && home.occupation, 'Están ocupando tu país de origen.', 'Ir', panel('country', me.home));
  add(rock && v.countries[rock.target.country]!.owner === v.you, `Un asteroide va hacia ti y faltan ${rock ? Math.ceil(hoursLeft(rock as never, now)) : 0} horas.`, 'Defender', panel('defense'));
  add(isCoop({ state: v } as never) && v.threats.length > 0 && !has('impactor'), 'Hay amenazas y no tienes impactadores. Construye un puerto espacial y después impactadores.', 'Construir', panel('country', me.home));
  add(v.storm && now < v.storm.from && !me.shelter && Object.values(v.satellites).some(s => s.owner === v.you), 'Se acerca una tormenta solar y tienes satélites en órbita.', 'Proteger', panel('defense'));
  add(!me.research && !me.researchQueue.length, 'Tus laboratorios están parados.', 'Elegir estudio', panel('research'));
  add(!me.doctrine, 'Elige una doctrina militar: la primera es gratis.', 'Elegir', panel('army'));
  add(!home.queue?.length && me.stock.money > 700, 'Tienes dinero y las fábricas paradas.', 'Construir', panel('country', me.home));
  const low = (['food', 'energy', 'metals'] as Resource[]).find(r => me.stock[r] + me.income[r] * 12 < 0);
  add(low, low ? `Te quedas sin ${({ food: 'alimentos', energy: 'energía', metals: 'metales' } as Record<string, string>)[low]}. El mercado vende un lote por ${buyPrice(v.world, low)}.` : '', 'Mercado', panel('world'));
  const angry = owned.find(n => (v.countries[n.id]!.unrest ?? 0) > 70);
  add(angry, `${angry?.name} está a punto de rebelarse. Envía tropas o ayuda.`, 'Ir', panel('country', angry?.id));
  add(v.world.assembly && !v.world.assembly.bids[v.you], 'La ONU vota y aún no has enviado tu oferta.', 'Votar', panel('world'));
  const friend = nations.find(n => { const c = v.countries[n.id]!; return c.owner === -1 && c.ally === -1 && c.attitude >= 60; });
  add(friend, `${friend?.name} aceptaría una alianza.`, 'Ir', panel('country', friend?.id));
  const near = nation[me.home]!.neighbors.map(id => nation[id]!).filter(n => n && v.countries[n.id]!.owner === -1 && v.countries[n.id]!.ally !== v.you).sort((a, b) => (v.countries[a.id]!.garrison ?? 999) - (v.countries[b.id]!.garrison ?? 999))[0];
  add(owned.length < 3 && near && !isCoop({ state: v } as never), `${near?.name} es el vecino más fácil: guarnición de ${near ? Math.round(v.countries[near.id]!.garrison ?? 0) : 0}. Selecciona tus tropas e inváde${near ? 'lo' : ''}.`, 'Ir', panel('country', near?.id));
  add(mode.points && v.mode === 'keys' && !owned.some(n => n.id === 'EGY'), 'Las llaves dan puntos cada hora. Mira cuál tienes más cerca.', 'Ver llaves', panel('match'));
  add(!me.techs.orbital, `«${TECHS.orbital!.name}» abre el espacio: satélites, misiones y defensa contra asteroides.`, 'Estudios', panel('research'));
  add(me.techs.orbital && me.milestones.sputnik === undefined, `Primer hito espacial: ${MILESTONES.sputnik!.about}`, 'Espacio', panel('space'));
  add(me.techs.probes && Object.keys(me.campaign).length === 0, `Una sonda abre la expedición de cada mundo. ${BODIES.europa!.name} guarda una sorpresa.`, 'Espacio', panel('space'));
  add(units.filter(u => unitType(u.kind).domain !== 'static' && !u.route && !u.carrier).length > 12, 'Mucha tropa a la espera. Ponla a trabajar.', 'Ejército', panel('army'));
  return out.filter(a => !(me.affairs.dilemma && DILEMMAS[me.affairs.dilemma.id] === undefined));
}
