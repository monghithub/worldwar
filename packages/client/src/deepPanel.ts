import { html, nothing, type TemplateResult } from 'lit-html';
import { BODIES, canAfford, FREE_PRICE, GLYPH, GLYPHS, HUNT_H, isColony, LISTEN_COST, moodOf, RESCUE_COST, SUPPLY_COST, type Site, type View } from '@worldwar/sim';
import { missionHelm } from './helm.ts';
import { app, colorOf, costText, hoursText, nameOf, send } from './app.ts';

const HOUR = 3_600_000;
const bar = (x: number, kind = '') => html`<div class="bar ${kind}"><i style=${`width:${Math.max(0, Math.min(1, x)) * 100}%`}></i></div>`;

/** La señal: puntos recibidos sobre una cuadrícula; los que faltan quedan en gris. */
export function signal(v: View): TemplateResult | typeof nothing {
  const x = v.deep.signal, now = app.session!.gameTime;
  if (!x) return nothing;
  const n = Object.keys(x.cells).length, all = GLYPH * GLYPH, solved = x.solver !== -1;
  return html`<h3>Señal desconocida</h3><svg class="signal" viewBox=${`0 0 ${GLYPH} ${GLYPH}`} role="img" aria-label=${`Señal recibida al ${Math.round((n / all) * 100)} %`}>${Array.from({ length: all }, (_, i) => svgCell(i, x.cells[i]))}</svg>
    ${!solved ? html`<p class="dim">Recibido: ${Math.round((n / all) * 100)} %. Cada mundo que exploras añade puntos. Si fallas, pierdes cinco horas.</p>
      <div class="actions"><button ?disabled=${n >= all || !canAfford(v.me.stock, LISTEN_COST)} @click=${() => send('listen')}>Escuchar mejor: ${costText(LISTEN_COST)}</button></div>
      <p>${x.lock > now ? `Tus lingüistas vuelven en ${hoursText((x.lock - now) / HOUR)}.` : '¿Qué crees que es?'}</p><div class="actions">${Object.entries(GLYPHS).map(([id, g]) => html`<button ?disabled=${x.lock > now} @click=${() => send('decode', { glyph: id })}>${g.name}</button>`)}</div>`
    : x.solver === v.you && !x.choice ? html`<p>La has descifrado: <b>${GLYPHS[x.answer!]!.name.toLowerCase()}</b>. ¿Qué haces?</p><div class="actions"><button class="primary" @click=${() => send('contact', { choice: 'answer' })}>Contestar: regalo o visita</button><button @click=${() => send('contact', { choice: 'keep' })}>Guardarla: +15 % de ciencia</button><button @click=${() => send('contact', { choice: 'publish' })}>Publicarla: +15 de simpatía</button></div>`
    : html`<p class="dim">${nameOf(v, x.solver as 0 | 1)} la descifró: ${GLYPHS[x.answer!]!.name.toLowerCase()}.${x.choice ? '' : ' Aún no ha decidido qué hacer.'}</p>`}`;
}
const svgCell = (i: number, c: 0 | 1 | undefined) => html`<svg x=${i % GLYPH} y=${Math.floor(i / GLYPH)} width="1" height="1"><rect x="0.06" y="0.06" width="0.88" height="0.88" rx="0.15" fill=${c === undefined ? '#2a3342' : c ? '#8be9c4' : '#0c1119'}></rect></svg>`;

const KIND: Record<View['missions'][string]['kind'], string> = { found: 'colonos', reinforce: 'refuerzos', assault: 'asalto', probe: 'sonda', mine: 'nave minera', flight: 'vuelo tripulado', crew: 'tripulación', hunt: 'corsario' };
export function missions(v: View): TemplateResult {
  const now = app.session!.gameTime, corsair = Object.values(v.units).find(u => u.owner === v.you && u.kind === 'corsair');
  return html`<ul class="rows">${Object.values(v.missions).map(m => { const mine = m.owner === v.you; return html`<li><div><b style=${`color:${colorOf(v, m.owner)}`}>${BODIES[m.body]!.name}, ${KIND[m.kind]}</b><small>${m.kind === 'mine' ? 'vuelve cargada en' : m.kind === 'flight' ? 'regresa en' : m.kind === 'hunt' ? 'alcanza a su presa en' : 'llega en'} ${hoursText((m.arriveAt - now) / HOUR)}${m.escort ? ', con escolta' : ''}</small>${bar((now - m.departAt) / (m.arriveAt - m.departAt))}
    ${m.trouble ? html`<p class="down">Avería: oxígeno para ${hoursText((m.trouble - now) / HOUR)}</p><button class="primary" ?disabled=${!canAfford(v.me.stock, RESCUE_COST)} @click=${() => send('rescue', { mission: m.id })}>Rescatar: ${costText(RESCUE_COST)}</button>` : nothing}
    ${missionHelm(v, m)}
    ${corsair && m.kind !== 'hunt' ? html`<button ?disabled=${!mine && m.arriveAt - now < HUNT_H * HOUR} @click=${() => send('hunt', { unit: corsair.id, mission: m.id })}>${mine ? 'Poner escolta' : 'Abordar'}</button>` : nothing}</div></li>`; })}</ul>
    ${v.deep.free.length ? html`<h3>Colonias independientes</h3><ul class="rows">${v.deep.free.map(f => html`<li><div><b>${f.name}</b><small>${BODIES[f.body]!.name}</small><button ?disabled=${v.me.stock.money < FREE_PRICE} @click=${() => send('annexColony', { body: f.body, at: f.at })}>Incorporar: ${FREE_PRICE} de dinero</button></div></li>`)}</ul>` : nothing}`;
}
export function colony(v: View, s: Site): TemplateResult | typeof nothing {
  if (s.owner !== v.you || !isColony(s)) return nothing;
  const mood = moodOf(s);
  return s.autonomy ? html`<p class="dim">Autónoma: entrega un 25 % menos y no se levantará.</p>` : html`<p class=${mood < 25 ? 'down' : 'dim'}>Ánimo de la colonia: ${Math.round(mood)} %${mood >= 75 ? ', rinde un 25 % más' : mood < 30 ? ', rinde un 30 % menos' : ''}</p>${bar(mood / 100, mood < 25 ? 'warn' : '')}
    <div class="actions"><button ?disabled=${!canAfford(v.me.stock, SUPPLY_COST)} @click=${() => send('supply', { site: s.id })}>Enviar provisiones: ${costText(SUPPLY_COST)}</button><button @click=${() => send('autonomy', { site: s.id })}>Dar autonomía</button></div>`;
}
