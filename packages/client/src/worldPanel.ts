import { html, nothing, type TemplateResult } from 'lit-html';
import { buyPrice, DILEMMAS, LAWS, MARKET, OBJECTIVES, RESOURCES, sellPrice, type Resource, type View } from '@worldwar/sim';
import { app, colorOf, hoursText, nameOf, nation, number, send } from './app.ts';

const HOUR = 3_600_000;
const until = (t: number) => hoursText((t - app.session!.gameTime) / HOUR);
const fill = (t: string, country: string) => t.replace('{c}', nation[country]!.name);

/** Tarjeta de decisión; se ve esté abierto el panel que esté. */
export function dilemma(v: View): TemplateResult | typeof nothing {
  const d = v.me.affairs.dilemma;
  if (!d) return nothing;
  const x = DILEMMAS[d.id]!;
  return html`<section class="dilemma" aria-label="Decisión pendiente"><h3>${fill(x.title, d.country)}</h3><p>${x.text}</p>
    <div>${x.options.map((o, i) => html`<button class=${i ? '' : 'primary'} @click=${() => send('decide', { choice: i })}><b>${o.label}</b><small>${fill(o.hint, d.country)}</small></button>`)}</div><small class="dim">Quedan ${until(d.until)}. Si no decides: ${x.options[1].label.toLowerCase()}.</small></section>`;
}

let offer = 200, headline = '';
export function worldPanel(v: View): TemplateResult {
  const w = v.world, a = w.assembly, mine = a?.bids[v.you], paper = w.papers.at(-1), target = (s?: 0 | 1) => (s === undefined ? nothing : html` Afecta a <b style=${`color:${colorOf(v, s)}`}>${nameOf(v, s)}</b>.`);
  return html`<h2>Mundo</h2>
    <article class="paper"><header><b>El Diario del Mundo</b><small>${paper ? `Día ${paper.day}` : 'Primera edición mañana'}</small></header>${paper ? html`<h3>${paper.news[0]!.text}</h3><ul>${paper.news.slice(1).map(n => html`<li>${n.text}${n.fake === v.you ? html` <em>(tuya)</em>` : nothing}</li>`)}</ul>` : html`<p>La redacción prepara la portada.</p>`}</article>
    ${v.me.affairs.planted ? html`<p class="dim">Colarás en la próxima edición: «${v.me.affairs.planted}»</p>` : html`<form class="send plant" @submit=${(e: Event) => { e.preventDefault(); send('plant', { text: headline }); headline = ''; app.render(); }}><input aria-label="Titular falso" maxlength="90" minlength="8" required placeholder="Titular falso para la próxima edición" .value=${headline} @input=${(e: Event) => { headline = (e.target as HTMLInputElement).value; }} /><button ?disabled=${v.me.stock.money < 150}>Filtrar: 150</button></form>`}
    <h3>Objetivos secretos</h3><ul class="milestones">${v.me.affairs.objectives.map(o => html`<li class=${o.done ? 'good' : ''}><b>${OBJECTIVES[o.id]!.title}</b>${o.done ? html` <small>cumplido</small>` : nothing}</li>`)}</ul>
    <h3>Asamblea de la ONU</h3>${a ? html`<p><b>${LAWS[a.kind].title}</b> <small>cierra en ${until(a.until)}</small></p><p class="dim">${LAWS[a.kind].about}${target(a.target)}</p>
      ${mine ? html`<p>Has ofrecido ${number(mine.amount)} ${mine.yes ? 'a favor' : 'en contra'}.</p>` : html`<div class="bid"><input aria-label="Dinero" type="number" min="0" step="50" .value=${String(offer)} @change=${(e: Event) => { offer = Math.max(0, Math.round(Number((e.target as HTMLInputElement).value) || 0)); }} /><button @click=${() => send('bid', { yes: true, amount: offer })}>A favor</button><button @click=${() => send('bid', { yes: false, amount: offer })}>En contra</button></div><p class="dim">La oferta es secreta y se paga siempre, ganes o pierdas.</p>`}` : html`<p class="dim">Próxima sesión en unas ${w.nextAssembly} h.</p>`}
    ${w.laws.length ? html`<ul class="rows">${w.laws.map(l => html`<li><div><b>${LAWS[l.kind].title}</b><small>${until(l.until)}</small></div></li>`)}</ul>` : nothing}
    <h3>Mercado mundial</h3><table class="market"><thead><tr><th>Lote</th><th>Precio</th><th></th><th></th></tr></thead><tbody>${(Object.entries(MARKET) as [Resource, { price: number; lot: number }][]).map(([r, m]) => { const k = w.market[r]! / m.price, buy = buyPrice(w, r), sell = sellPrice(w, r); return html`<tr><td>${m.lot} ${RESOURCES[r].name.toLowerCase()}</td><td class=${k > 1.08 ? 'down' : k < 0.92 ? 'up' : ''}>${Math.round(k * 100)} %</td><td><button ?disabled=${v.me.stock.money < buy} @click=${() => send('trade', { resource: r, side: 'buy' })}>Comprar ${number(buy)}</button></td><td><button ?disabled=${v.me.stock[r] < m.lot} @click=${() => send('trade', { resource: r, side: 'sell' })}>Vender ${number(sell)}</button></td></tr>`; })}</tbody></table>`;
}
