import { html, nothing, type TemplateResult } from 'lit-html';
import { blocCount, blocNeed, BLOCS, canAfford, CURE_COST, CURE_GOAL, curePower, EFFECT_NAMES, FEUD_H, heatLoss, HELP_COST, PLANT_COST, VACCINE_PRICE, type EffectKey, type View } from '@worldwar/sim';
import { app, colorOf, costText, hoursText, nameOf, nation, send } from './app.ts';

const HOUR = 3_600_000;
const bar = (x: number, kind = '') => html`<div class="bar ${kind}"><i style=${`width:${Math.max(0, Math.min(1, x)) * 100}%`}></i></div>`;
let athletes = 400;

export function planetPanel(v: View): TemplateResult {
  const q = v.planet, now = app.session!.gameTime, me = v.you, foe = (1 - me) as 0 | 1, until = (t: number) => hoursText(Math.max(0, t - now) / HOUR), { feud: f, plague: x, games: g } = q;
  const friendly = (s: 0 | 1) => (id: string) => { const c = v.countries[id]!; return c.owner === s || (c.owner === -1 && c.ally === s); };
  const see = (id: string) => () => { app.country = id; app.focusOn(nation[id]!.capital); };
  return html`<h2>Planeta</h2>
    ${g ? html`<h3>Juegos Mundiales en ${nation[g.host]!.name}</h3><p class="dim">Las inscripciones cierran en ${until(g.until)}. Gana prestigio quien más medallas logre, y empieza una tregua de 12 horas.</p>
      ${g.bids[me] === null ? html`<div class="bid"><input aria-label="Dinero para deportistas" type="number" min="50" max="3000" step="50" .value=${String(athletes)} @change=${(e: Event) => { athletes = Number((e.target as HTMLInputElement).value) || 0; }} /><button class="primary" @click=${() => send('athletes', { amount: athletes })}>Inscribir al equipo</button></div>` : html`<p>Tu equipo está inscrito con ${g.bids[me]} de dinero.</p>`}` : nothing}
    ${q.medals[0] + q.medals[1] ? html`<p class="dim">Medallero histórico: tú ${q.medals[me]}, rival ${q.medals[foe]}.</p>` : nothing}
    ${f ? html`<h3>Guerra entre vecinos</h3><p class="dim">Termina en ${until(f.until)}. El ganador recordará quién le ayudó; el perdedor, también.</p>${bar(1 - (f.until - now) / (FEUD_H * HOUR))}
      <ul class="rows">${[f.a, f.b].map(id => html`<li><div><b>${nation[id]!.name}</b>${f.help[me][id] ? html`<small>le has enviado ${f.help[me][id]}</small>` : nothing}<span class="inline"><button @click=${see(id)}>Ver</button><button ?disabled=${v.me.stock.money < HELP_COST} @click=${() => send('backFeud', { country: id })}>Enviar armas: ${HELP_COST}</button></span></div></li>`)}</ul>` : nothing}
    ${x ? html`<h3>Epidemia: ${x.name}</h3><p class="dim">${Object.keys(x.sick).length} países afectados. Cada uno pierde hasta un 35 % de su producción.${x.immune[me] ? ' Los tuyos están vacunados.' : ''}</p>
      ${x.vaccine === -1 ? html`<p>Vacuna: tú ${x.cure[me]} %, rival ${x.cure[foe]} %</p>${bar(x.cure[me] / CURE_GOAL)}<button ?disabled=${!canAfford(v.me.stock, CURE_COST)} @click=${() => send('cure')}>Investigar +${Math.round(curePower(v.me))} %: ${costText(CURE_COST)}</button>`
      : x.vaccine === me && !x.fate ? html`<p>La vacuna es tuya. ¿Qué haces con ella?</p><div class="actions"><button class="primary" @click=${() => send('vaccine', { share: true })}>Regalarla al mundo</button><button @click=${() => send('vaccine', { share: false })}>Venderla: +1.200</button></div>`
      : x.fate === 'sold' && !x.immune[me] ? html`<button ?disabled=${v.me.stock.money < VACCINE_PRICE} @click=${() => send('buyVaccine')}>Comprar la vacuna: ${VACCINE_PRICE} de dinero</button>` : html`<p class="dim">${nameOf(v, x.vaccine)} tiene la vacuna.</p>`}` : nothing}
    <h3>Clima</h3><p class=${q.heat >= 2 ? 'down' : ''}>+${q.heat.toFixed(2).replace('.', ',')} °C sobre la era preindustrial</p>${bar((q.heat - 1) / 2.5, q.heat >= 2 ? 'warn' : '')}<p class="dim">${heatLoss(q.heat) ? `Las cosechas de los dos pierden un ${Math.round(heatLoss(q.heat) * 100)} %.` : 'Por encima de 2 °C fallan las cosechas de los dos.'} Calientan las fábricas, los incendios y las bombas. La fusión limpia el 80 % del humo.</p>
    <button ?disabled=${!canAfford(v.me.stock, PLANT_COST)} @click=${() => send('plantTrees')}>Reforestar, −0,06 °C: ${costText(PLANT_COST)}</button>
    <h3>Bloques regionales</h3><ul class="bodies">${Object.entries(BLOCS).map(([id, b]) => { const need = blocNeed(id), mine = blocCount(friendly(me), id), his = blocCount(friendly(foe), id), o = q.blocs[id] ?? -1; return html`<li><div class="title"><b>${b.name}</b>${o === -1 ? html`<small>tú ${mine}, rival ${his}, hacen falta ${need}</small>` : html`<small style=${`color:${colorOf(v, o)}`}>${nameOf(v, o)}</small>`}</div>
      <p class="dim">${(Object.entries(b.effects) as [EffectKey, number][]).map(([k, n]) => `+${Math.round(n * 100)} % ${EFFECT_NAMES[k]}`).join(', ')}.</p>${mine && o === -1 ? bar(mine / need) : nothing}<small>${b.members.map(c => html`<button class="chip" style=${friendly(me)(c) ? `border-color:${v.me.color}` : ''} @click=${see(c)}>${nation[c]?.name}</button> `)}</small></li>`; })}</ul>`;
}
