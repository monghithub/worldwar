import { html, nothing, type TemplateResult } from 'lit-html';
import { ARK_COST, ARK_PARTS, arkMissing, canAfford, isCoop, MARS_COST, MARS_STAGES, polar, type View } from '@worldwar/sim';
import { app, costText, hoursText, nameOf, send } from './app.ts';

const HOUR = 3_600_000;
const steps = (n: number, done: number, label: string) => html`<div class="phases" role="img" aria-label=${label}>${Array.from({ length: n }, (_, i) => html`<i class=${i < done ? 'on' : ''}></i>`)}</div>`;

/** Grandes obras fuera de la Tierra: hielo lunar, Marte y el arca. */
export function frontier(v: View): TemplateResult {
  const now = app.session!.gameTime, foe = (1 - v.you) as 0 | 1, { mars } = v, next = MARS_STAGES[mars.stage], onMars = Object.values(v.sites).some(s => s.owner === v.you && s.body === 'mars');
  const ark = v.me.ark, no = arkMissing(v.me, v.sites), ice = [polar(v.sites, v.you), polar(v.sites, foe)];
  const arkWait = ark.next - now, marsWait = mars.next - now;
  return html`<h3>Hielo del polo sur lunar</h3><p class="dim">${v.ice === -1 ? 'Nadie lo controla.' : `Lo controla ${v.ice === v.you ? 'tu bando' : nameOf(v, v.ice)}: viajes un 30 % más rápidos y un 20 % más de producción espacial.`} Bases por debajo de 80° sur: tú ${ice[0]}, rival ${ice[1]}.</p>
    <h3>Marte vivo</h3>${steps(MARS_STAGES.length, mars.stage, `Etapa ${mars.stage} de ${MARS_STAGES.length}`)}
    ${next ? html`<p class="dim">Siguiente etapa: ${next.name.toLowerCase()}. ${next.about} Cada etapa que pagues mejora tu producción.</p>${onMars ? html`<button ?disabled=${marsWait > 0 || !canAfford(v.me.stock, MARS_COST)} @click=${() => send('terraform')}>${marsWait > 0 ? `Marte reacciona: ${hoursText(marsWait / HOUR)}` : `Pagar la etapa: ${costText(MARS_COST)}`}</button>` : html`<small>Necesitas una base en Marte.</small>`}` : html`<p class="good">Marte vuelve a tener ríos. Etapas: tú ${mars.by[v.you]}, rival ${mars.by[foe]}.</p>`}
    ${isCoop({ state: v } as never) ? nothing : html`<h3>Arca interestelar</h3><p class="dim">Diez mil personas rumbo a Próxima Centauri. Quien la termina gana la partida; si pierde su estación orbital, pierde la mitad.</p>
      ${steps(ARK_PARTS.length, ark.parts, `${ark.parts} de ${ARK_PARTS.length} piezas`)}${v.rivalArk ? html`<p class="down">${v.rival!.name} lleva ${v.rivalArk} de ${ARK_PARTS.length} piezas.</p>` : nothing}
      ${no ? html`<small>${no}.</small>` : html`<button ?disabled=${arkWait > 0 || !canAfford(v.me.stock, ARK_COST)} @click=${() => send('ark')}>${arkWait > 0 ? `Montando: ${hoursText(arkWait / HOUR)}` : `${ARK_PARTS[ark.parts]}: ${costText(ARK_COST)}`}</button>`}`}`;
}
