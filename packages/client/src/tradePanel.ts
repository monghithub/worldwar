import { html, nothing, type TemplateResult } from 'lit-html';
import { AUCTION_RESERVE, CARTEL_SHARE, CONTRACT_HOLD_H, CONTRACT_KM, DIVIDEND, FORGE_COST, holdings, LOTS, MARKET, MATERIALS, MAX_PER_COUNTRY, MAX_SHARES, RELICS, RESOURCES, sharePrice, supplyShare, type Contract, type Material, type Resource, type View } from '@worldwar/sim';
import { app, hoursText, nameOf, nation, number, playable, send, specialty } from './app.ts';
import { dealPanel } from './dealPanel.ts';
import { effects } from './economyPanel.ts';

const HOUR = 3_600_000, left = (t: number) => hoursText((t - app.session!.gameTime) / HOUR), low = (s: string) => s.toLowerCase();
let bid = 200;

function contract(v: View, c: Contract): TemplateResult {
  const n = nation[c.country]!, mine = c.hold[v.you], foe = c.hold[(1 - v.you) as 0 | 1], r = c.resource;
  return html`<li><b>${n.name}: +${number(c.reward)} de dinero</b> <small>${left(c.until)} más</small>
    <p>${c.kind === 'supply' ? `Necesita ${number(c.amount!)} de ${low(RESOURCES[r!].name)}.` : c.kind === 'fleet' ? `Quiere un buque a menos de ${CONTRACT_KM.fleet} km de su puerto durante ${CONTRACT_HOLD_H} horas.` : `Quiere un avión a menos de ${CONTRACT_KM.air} km de su capital durante ${CONTRACT_HOLD_H} horas.`}${c.kind !== 'supply' ? html` <small>Tú ${mine.toLocaleString('es-ES')} h, rival ${foe.toLocaleString('es-ES')} h</small>` : nothing}</p>
    <div class="actions">${c.kind === 'supply' ? html`<button ?disabled=${v.me.stock[r!] < c.amount!} @click=${() => send('fulfil', { contract: c.id })}>Entregar</button>` : nothing}<button @click=${() => { app.country = c.country; app.focusOn(n.capital); }}>Ver en el mapa</button></div></li>`;
}

export function tradePanel(v: View): TemplateResult {
  const me = v.me, b = v.bourse, a = b.auction, now = { now: app.session!.gameTime, countries: v.countries, planet: v.planet } as never, own = Object.entries(me.shares);
  const friendly = (s: 0 | 1, id: string) => { const c = v.countries[id]!; return c.owner === s || (c.owner === -1 && c.ally === s); };
  const shares = (Object.keys(MARKET) as Resource[]).map(r => [r, supplyShare({ nations: playable, specialty, friendly } as never, v.you, r)] as const).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]);
  return html`<h2>Negocios</h2>
    ${v.cartels.map((r, k) => r ? html`<p class=${k === v.you ? 'good' : 'down'}>Cártel de ${low(RESOURCES[r].name)}, dirigido por ${nameOf(v, k as 0 | 1)}: su precio se dispara.</p>` : nothing)}
    ${a ? html`<div class="alert"><b>Subasta: ${LOTS[a.lot].name}</b> <small>${left(a.until)} más</small><p>${LOTS[a.lot].about} Gana la puja más alta, pero paga lo que ofreció la otra.</p>
      <form class="send" @submit=${(e: Event) => { e.preventDefault(); send('sealedBid', { amount: bid }); }}><input type="number" aria-label="Tu puja" min=${AUCTION_RESERVE} max=${Math.floor(me.stock.money)} .value=${String(a.bids[v.you] ?? bid)} @input=${(e: Event) => { bid = Number((e.target as HTMLInputElement).value); }} /><button>${a.bids[v.you] === null ? 'Presentar sobre' : 'Cambiar la puja'}</button></form>
      <p class="dim">${a.bids[v.you] === null ? 'Aún no has pujado.' : `Tu sobre: ${number(a.bids[v.you]!)}.`} ${b.sealed ? 'Tu rival ya ha presentado el suyo.' : 'Tu rival no ha pujado.'}</p></div>` : nothing}
    ${dealPanel(v)}
    <h3>Contratos</h3><p class="dim">Los ve también tu rival. Cobra quien lo cumpla antes.</p>${b.contracts.length ? html`<ul class="bodies">${b.contracts.map(c => contract(v, c))}</ul>` : html`<p>Ahora no hay ninguno.</p>`}
    <h3>Bolsa: ${holdings(me)} de ${MAX_SHARES}</h3><p class="dim">Cada participación rinde un ${(DIVIDEND * 100).toLocaleString('es-ES')} % por hora. La guerra y las plagas hunden el precio; si conquistan el país, se pierde todo.</p>
    ${own.length ? html`<ul class="rows">${own.map(([id, k]) => html`<li><div><b>${nation[id]!.name}</b><small>${k} a ${number(sharePrice(now, nation[id]!))}</small><button @click=${() => send('sellShare', { country: id })}>Vender una</button></div></li>`)}</ul>` : nothing}
    <label>Comprar una participación<select ?disabled=${holdings(me) >= MAX_SHARES} @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('buyShare', { country: s.value }); s.value = ''; }}><option value="">Elegir país neutral</option>${playable.filter(n => v.countries[n.id]!.owner === -1 && (me.shares[n.id] ?? 0) < MAX_PER_COUNTRY).map(n => html`<option value=${n.id}>${n.name}: ${number(sharePrice(now, n))}</option>`)}</select></label>
    <h3>Cártel</h3><p class="dim">Con el ${CARTEL_SHARE * 100} % de la producción mundial de un recurso puedes cerrar el grifo: su precio sube dos veces y media y los neutrales te lo reprochan.</p>
    ${me.cartel ? html`<button @click=${() => send('cartel', { resource: '' })}>Abrir el grifo de ${low(RESOURCES[me.cartel].name)}</button>` : shares.length ? html`<div class="actions">${shares.map(([r, k]) => html`<button ?disabled=${k < CARTEL_SHARE} @click=${() => send('cartel', { resource: r })}>${RESOURCES[r].name} <small>${Math.round(k * 100)} %</small></button>`)}</div>` : html`<p>Ningún país tuyo está especializado en un recurso del mercado.</p>`}
    <h3>Fragua</h3><p class="dim">Las naves mineras traen dos unidades por viaje y cada base da una cada 20 horas.</p>
    <dl>${(Object.keys(MATERIALS) as Material[]).map(k => html`<dt title=${`Sale de ${MATERIALS[k].from}`}>${MATERIALS[k].name}</dt><dd>${Math.floor(me.materials[k] ?? 0)} <small>de ${MATERIALS[k].from}</small></dd>`)}</dl>
    <ul class="bodies">${Object.entries(RELICS).map(([id, r]) => { const done = me.techs[`relic:${id}`], can = Object.entries(r.needs).every(([k, n]) => Math.floor(me.materials[k as Material] ?? 0) >= n); return html`<li><b>${r.name}</b>${done ? html` <small class="good">forjada</small>` : nothing}<p class="dim">${r.about} ${effects(r.effects)}.</p>${done ? nothing : html`<button ?disabled=${!can || me.stock.money < FORGE_COST.money || me.stock.energy < FORGE_COST.energy} @click=${() => send('forge', { relic: id })}>Forjar: ${Object.entries(r.needs).map(([k, n]) => `${n} ${low(MATERIALS[k as Material].name)}`).join(', ')}</button>`}</li>`; })}</ul>`;
}
