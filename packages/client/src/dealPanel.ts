import { html, nothing, type TemplateResult } from 'lit-html';
import { CLAUSES, DEAL, HOUR, isCoopMode, offerText, RESOURCES, WAGERS, type Clause, type Resource, type View, type WagerOn } from '@worldwar/sim';
import { app, hoursText, nation, number, send } from './app.ts';

type Tab = 'treaty' | 'swap' | 'wager';
let tab: Tab = 'swap', bond = 300, stake = 200, on: WagerOn = 'land';
const clauses = new Set<Clause>(['missiles']), swap = { give: 'money' as Resource, gave: 200, want: 'metals' as Resource, got: 50 };
const left = (t: number) => hoursText(Math.max(0, t - app.session!.gameTime) / HOUR), val = (e: Event) => Math.round(Number((e.target as HTMLInputElement).value));
const amount = (label: string, v: number, set: (n: number) => void, min = 1) => html`<label>${label}<input type="number" min=${min} max=${DEAL.maxStake} .value=${String(v)} @change=${(e: Event) => set(val(e))} /></label>`;
const pick = (label: string, v: Resource, set: (r: Resource) => void) => html`<label>${label}<select @change=${(e: Event) => set((e.target as HTMLSelectElement).value as Resource)}>${(Object.keys(RESOURCES) as Resource[]).map(r => html`<option value=${r} ?selected=${r === v}>${RESOURCES[r].name}</option>`)}</select></label>`;
const offer = () => tab === 'treaty' ? { kind: tab, clauses: [...clauses], bond } : tab === 'wager' ? { kind: tab, on, stake } : { kind: tab, give: { resource: swap.give, amount: swap.gave }, want: { resource: swap.want, amount: swap.got } };

/** Mesa de negociación con el otro bando. */
export function dealPanel(v: View): TemplateResult | typeof nothing {
  if (isCoopMode(v) || !v.rival) return nothing;
  const t = v.table, r = v.rival, his = t.offers[1 - v.you], mine = t.offers[v.you], guards = ([0, 1] as const).filter(k => t.guard[k]);
  return html`<h3>Mesa de negociación con ${r.name}</h3>
    ${his ? html`<div class="alert"><b>${r.name} propone ${offerText(his)}</b><p class="dim">Caduca en ${left(his.until)}.${his.kind === 'swap' ? '' : ' Cada parte pone la misma cantidad.'}</p><div class="actions"><button class="primary" @click=${() => send('accept')}>Aceptar</button><button @click=${() => send('decline')}>Rechazar</button></div></div>` : nothing}
    ${t.treaty ? html`<p class="good">Tratado en vigor, quedan ${left(t.treaty.until)}. Fianza: ${number(t.treaty.bond)} cada parte.</p><ul class="terms">${t.treaty.clauses.map(c => html`<li><b>${CLAUSES[c].name}.</b> ${CLAUSES[c].about}</li>`)}</ul><p class="dim">Se puede incumplir: la otra parte cobra las dos fianzas y pierdes ${DEAL.breach} de simpatía en todos los neutrales.</p>` : nothing}
    ${t.wager ? html`<p>Apuesta de ${number(t.wager.stake)}: ${WAGERS[t.wager.on].name.toLowerCase()}. Quedan ${left(t.wager.until)}.</p>` : nothing}
    ${guards.map(k => html`<p>${k === v.you ? 'Proteges' : `${r.name} protege`} a ${nation[t.guard[k]!.country]!.name} ${left(t.guard[k]!.until)} más.</p>`)}
    ${mine ? html`<p>Has propuesto ${offerText(mine)}. Caduca en ${left(mine.until)}. <button @click=${() => send('withdraw')}>Retirar</button></p>` : html`
      <div class="tabs" role="tablist">${([['swap', 'Trueque'], ['treaty', 'Tratado'], ['wager', 'Apuesta']] as const).map(([id, name]) => html`<button role="tab" aria-selected=${tab === id} @click=${() => { tab = id; app.render(); }}>${name}</button>`)}</div>
      <form class="deal" @submit=${(e: Event) => { e.preventDefault(); send('propose', { offer: offer() }); }}>
        ${tab === 'swap' ? html`<div class="pair">${amount('Das', swap.gave, n => { swap.gave = n; })}${pick('de', swap.give, x => { swap.give = x; })}</div><div class="pair">${amount('Recibes', swap.got, n => { swap.got = n; })}${pick('de', swap.want, x => { swap.want = x; })}</div>`
        : tab === 'treaty' ? html`${(Object.keys(CLAUSES) as Clause[]).map(c => html`<label class="term"><input type="checkbox" .checked=${clauses.has(c)} @change=${(e: Event) => { if ((e.target as HTMLInputElement).checked) clauses.add(c); else clauses.delete(c); }} /><span><b>${CLAUSES[c].name}</b><small>${CLAUSES[c].about}</small></span></label>`)}${amount('Fianza de cada parte', bond, n => { bond = n; }, DEAL.minBond)}`
        : html`<label>Durante ${DEAL.wagerH} horas<select @change=${(e: Event) => { on = (e.target as HTMLSelectElement).value as WagerOn; }}>${(Object.keys(WAGERS) as WagerOn[]).map(w => html`<option value=${w} ?selected=${w === on}>${WAGERS[w].name}</option>`)}</select></label>${amount('Cada parte pone', stake, n => { stake = n; }, DEAL.minBond)}`}
        <button ?disabled=${(tab === 'treaty' && !!t.treaty) || (tab === 'wager' && !!t.wager)}>Proponer</button></form>`}`;
}
/** Anunciar que se protege a un país neutral, desde su ficha. */
export function guardButton(v: View, id: string): TemplateResult | typeof nothing {
  if (isCoopMode(v) || v.countries[id]!.owner !== -1 || v.countries[id]!.ally === 1 - v.you) return nothing;
  const wait = v.table.rest[v.you] - app.session!.gameTime, g = v.table.guard[v.you];
  return g?.country === id ? html`<p class="good">Lo proteges ${left(g.until)} más.</p>` : html`<button ?disabled=${wait > 0} title=${`Si sigue neutral tras ${DEAL.guardH} horas, ganas ${DEAL.guard} de simpatía en su continente. Si lo conquista tu rival, la pierdes en todo el mundo.`} @click=${() => send('guard', { country: id })}>${wait > 0 ? `Proteger (en ${hoursText(wait / HOUR)})` : 'Anunciar que lo proteges'}</button>`;
}
