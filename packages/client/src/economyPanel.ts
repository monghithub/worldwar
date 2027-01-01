import { html, nothing, type TemplateResult } from 'lit-html';
import { BUDGETS, canAfford, EFFECT_NAMES, LOAN, LOAN_TERM_H, MAX_ROUTES, overdue, rebuildCost, ROUTE_COST, TECHS, WONDER_PHASES, WONDERS, wonderSite, type EffectKey, type Effects, type View } from '@worldwar/sim';
import { app, costText, hoursText, nameOf, nation, number, playable, send } from './app.ts';

const HOUR = 3_600_000;
export const effects = (e: Effects) => (Object.entries(e) as [EffectKey, number][]).map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} % ${EFFECT_NAMES[k]}`).join(', ') || 'Sin cambios';
const go = (id: string) => () => { app.country = id; app.focusOn(nation[id]!.capital); };

export function economyPanel(v: View): TemplateResult {
  const me = v.me, now = app.session!.gameTime, late = overdue(me, now), g = { friendly: (s: 0 | 1, id: string) => { const c = v.countries[id]!; return c.owner === s || (c.owner === -1 && c.ally === s); } };
  const ruined = playable.filter(n => { const c = v.countries[n.id]!; return c.owner === v.you && c.ruin; });
  const partners = playable.filter(n => { const c = v.countries[n.id]!; return n.port && c.owner === -1 && c.ally !== 1 - v.you && c.attitude >= -20 && !me.routes.some(r => r.to === n.id); });
  return html`<h2>Economía</h2>
    <h3>Presupuesto</h3><div class="actions">${Object.entries(BUDGETS).map(([id, b]) => html`<button aria-pressed=${me.budget.id === id} title=${`${b.about} ${effects(b.effects)}`} @click=${() => send('budget', { budget: id })}>${b.name}</button>`)}</div><p class="dim">${BUDGETS[me.budget.id]!.about} ${effects(BUDGETS[me.budget.id]!.effects)}.</p>
    ${ruined.length ? html`<h3>Reconstrucción</h3><ul class="rows">${ruined.map(n => { const c = v.countries[n.id]!, cost = rebuildCost(n, c.ruin!); return html`<li><div><b>${n.name}</b><small class="down">${Math.round(c.ruin! * 100)} % destruido</small><button ?disabled=${!canAfford(me.stock, cost)} @click=${() => send('rebuild', { country: n.id })}>Reconstruir: ${costText(cost)}</button></div></li>`; })}</ul>` : nothing}
    <h3>Rutas comerciales ${me.routes.length} de ${MAX_ROUTES}</h3><ul class="rows">${me.routes.map(r => { const ship = r.ship ? v.convoys[r.ship] : undefined; return html`<li><div><b>${nation[r.from]!.name} → ${nation[r.to]!.name}</b><small>${ship ? `llega en ${hoursText((ship.route.times.at(-1)! - now) / HOUR)}: +${number(ship.value)}` : 'cargando en puerto'}</small><span class="inline">${r.trips} viajes <button @click=${go(r.to)}>Ver</button> <button @click=${() => send('closeRoute', { country: r.to })}>Cerrar</button></span></div></li>`; })}</ul>
    ${me.routes.length < MAX_ROUTES ? html`<label>Abrir ruta: ${ROUTE_COST} de dinero<select data-step="route" @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('openRoute', { country: s.value }); s.value = ''; }}><option value="">Elegir país con puerto</option>${partners.map(n => html`<option value=${n.id}>${n.name}</option>`)}</select></label>` : nothing}
    <p class="dim">Los mercantes pagan al llegar y mejoran la relación. Un buque de guerra enemigo cerca los hunde.</p>
    <h3>Deuda</h3>${me.debt ? html`<p class=${late ? 'down' : ''}>Debes ${number(me.debt.amount)}. ${late ? 'Ha vencido: te embargan parte de los ingresos.' : `Vence en ${hoursText((me.debt.since + LOAN_TERM_H * HOUR - now) / HOUR)}.`}</p>` : html`<p class="dim">No debes nada.</p>`}
    <div class="actions"><button @click=${() => send('borrow')}>Pedir ${number(LOAN)}</button><button ?disabled=${!me.debt} @click=${() => send('repay')}>Devolver hasta 1.000</button></div>
    <h3>Megaproyectos</h3><p class="dim">Solo puede haber uno de cada en el mundo. Si conquistan el lugar, cambia de manos.</p>
    <ul class="bodies">${Object.entries(WONDERS).map(([id, w]) => { const s = v.wonders[id], mine = s?.done[v.you] ?? 0, foe = s?.done[(1 - v.you) as 0 | 1] ?? 0, site = wonderSite(g, me, id), tech = me.techs[w.tech], owner = s?.owner ?? -1;
      return html`<li><b>${w.name}</b>${owner !== -1 ? html` <small class=${owner === v.you ? 'good' : 'down'}>de ${nameOf(v, owner)}, en ${nation[s!.country!]!.name}</small>` : nothing}<p class="dim">${w.about} ${effects(w.effects)}.</p>
        ${owner === -1 ? html`<div class="phases" role="img" aria-label=${`Tú ${mine} de ${WONDER_PHASES}, rival ${foe}`}>${Array.from({ length: WONDER_PHASES }, (_, i) => html`<i class=${i < mine ? 'on' : ''}></i>`)}${foe ? html`<small>rival: ${foe} de ${WONDER_PHASES}</small>` : nothing}</div>
          ${!tech ? html`<small>Requiere estudiar ${TECHS[w.tech]!.name}</small>` : !site ? html`<small>Hace falta ${w.where}</small>` : html`<button ?disabled=${!canAfford(me.stock, w.phase)} @click=${() => send('wonder', { wonder: id })}>Pagar fase ${mine + 1}: ${costText(w.phase)}</button>`}` : nothing}</li>`; })}</ul>`;
}
