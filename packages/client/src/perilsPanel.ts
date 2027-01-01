import { html, nothing, type TemplateResult } from 'lit-html';
import { beastAt, BURN_COST, canAfford, CAPTURE_MAX, COMPOSITION, DOOM_COST, HARVEST_MIN, hoursLeft, INSPECT_COST, moonIncome, type View } from '@worldwar/sim';
import { app, costText, hoursText, nation, send } from './app.ts';

const HOUR = 3_600_000;
const bar = (x: number, kind = '') => html`<div class="bar ${kind}"><i style=${`width:${Math.max(0, Math.min(1, x)) * 100}%`}></i></div>`;

/** La decisión secreta del gran impacto, visible desde cualquier panel. */
export function doomCard(v: View): TemplateResult | typeof nothing {
  const d = v.perils.doom;
  if (!d || d.pledge[v.you] !== null) return nothing;
  return html`<section class="dilemma doom" aria-label="El gran impacto"><h3>Segador: ¿pagas la misión?</h3><p>${v.rival?.name ?? 'El rival'} responde a lo mismo y no verás su respuesta. Con que pague uno, se salva la Tierra. Si pagáis los dos, recuperáis la mitad. Si no paga nadie, cae.</p>
    <div><button class="primary" ?disabled=${!canAfford(v.me.stock, DOOM_COST)} @click=${() => send('pledge', { yes: true })}><b>Pagar</b><small>${costText(DOOM_COST)}</small></button><button @click=${() => send('pledge', { yes: false })}><b>No pagar</b><small>El mundo no sabrá que te lo preguntaron</small></button></div><small class="dim">Quedan ${hoursText((d.until - app.session!.gameTime) / HOUR)}. Callar cuenta como no pagar.</small></section>`;
}
export function rock(v: View, t: View['threats'][number]): TemplateResult | typeof nothing {
  if (t.kind !== 'asteroid') return nothing;
  const c = t.comp && COMPOSITION[t.comp], miner = Object.values(v.units).find(u => u.owner === v.you && u.kind === 'miner'), time = hoursLeft(t as never, app.session!.gameTime) >= 6;
  return c ? html`<p>Es de <b>${c.name}</b>. ${c.about}</p>${t.size <= CAPTURE_MAX ? html`<button ?disabled=${!miner || !time} @click=${() => send('capture', { threat: t.id, unit: miner!.id })}>${miner ? 'Capturarlo y dejarlo en órbita' : 'Para capturarlo hace falta una nave minera'}</button>` : nothing}`
    : html`<button ?disabled=${!canAfford(v.me.stock, INSPECT_COST)} @click=${() => send('inspect', { threat: t.id })}>Inspeccionar: ${costText(INSPECT_COST)}</button>`;
}
export function perils(v: View): TemplateResult {
  const q = v.perils, now = app.session!.gameTime, seeds = Object.entries(q.seed), moons = q.moons.filter(m => m.owner === v.you);
  return html`${q.beast ? html`<h3>Leviatán</h3><p class="dim">Nada hacia ${nation[q.beast.prey]!.name}. Lo hieren los barcos y aviones con ataque naval a menos de 450 km. Se sumerge en ${hoursText((q.beast.until - now) / HOUR)}.</p>${bar(q.beast.hp / q.beast.maxHp, 'warn')}<p>Daño causado: tú ${q.beast.dealt[v.you]}, rival ${q.beast.dealt[1 - v.you]}</p><button @click=${() => app.focusOn(beastAt(q.beast!, now))}>Ver</button>` : nothing}
    ${seeds.length ? html`<h3>La semilla</h3><p class="dim">Quita hasta un 55 % de la producción y salta de país en país. En uno tuyo también puedes cosecharla.</p><ul class="rows">${seeds.map(([id, k]) => html`<li><div><b>${nation[id]!.name}</b>${bar(k, 'warn')}<span class="inline"><button @click=${() => app.focusOn(nation[id]!.capital)}>Ver</button><button ?disabled=${!canAfford(v.me.stock, BURN_COST)} @click=${() => send('burn', { country: id })}>Quemar: ${costText(BURN_COST)}</button>${v.countries[id]!.owner === v.you ? html`<button ?disabled=${k < HARVEST_MIN} @click=${() => send('harvest', { country: id })}>Cosechar</button>` : nothing}</span></div></li>`)}</ul>` : nothing}
    ${moons.length ? html`<h3>Asteroides en órbita</h3><p>${moons.map(m => `${m.name}, de ${COMPOSITION[m.comp].name}`).join('; ')}. Rinden cada hora ${costText(moonIncome(q, v.you))}.</p>` : nothing}`;
}
