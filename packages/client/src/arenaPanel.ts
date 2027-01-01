import { html, nothing, type TemplateResult } from 'lit-html';
import { CONTINENTS, continentsOf, EYE, HIDE_COST, HIDE_COOLDOWN_H, inEye, suspects, TOUR_HOURS, type View } from '@worldwar/sim';
import { app, colorOf, hoursText, nameOf, nation, nations, number, playable, send } from './app.ts';
import { CLUES } from './spyPanel.ts';

const HOUR = 3_600_000, left = (t: number) => hoursText((t - app.session!.gameTime) / HOUR), km = (n: number) => `${number(n)} km`;
const go = (id: string) => () => { app.country = id; app.focusOn(nation[id]!.capital); };
const meter = (k: number) => html`<div class="bar"><i style=${`width:${Math.min(100, k * 100)}%`}></i></div>`;

/** Lo propio de cada modo, dentro del panel Partida. */
export function arenaPanel(v: View): TemplateResult | typeof nothing {
  const a = v.arena, foe = (1 - v.you) as 0 | 1;
  if (a.hideout) {
    const mine = playable.filter(n => v.countries[n.id]!.owner === v.you && n.id !== a.hideout), wait = a.moveAt > app.session!.gameTime, list = suspects(nations, v.countries, foe, a.file);
    return html`<h3>Tu Gobierno</h3><p>Se esconde en <b>${nation[a.hideout]!.name}</b>. Solo lo sabes tú.</p>
      <label>Mudarlo por ${HIDE_COST}<select ?disabled=${wait || !mine.length || v.me.stock.money < HIDE_COST} @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('hide', { country: s.value }); s.value = ''; }}><option value="">${wait ? `Podrá mudarse en ${left(a.moveAt)}` : mine.length ? 'Elegir uno de tus países' : 'Necesitas otro país'}</option>${mine.map(n => html`<option value=${n.id}>${n.name}</option>`)}</select></label>
      <p class="dim">Al mudarse, las pistas que tenga tu rival dejan de valer. Una mudanza cada ${HIDE_COOLDOWN_H} horas.</p>
      <h3>El Gobierno enemigo</h3>${a.file.clues.length ? html`<ul class="clues">${a.file.clues.map(c => html`<li>${CLUES[c.k](c.v)}</li>`)}</ul>` : html`<p>Aún no tienes pistas. Las dan los países que le conquistes, las operaciones de tus agentes y las filtraciones.</p>`}
      <p>${list.length === 1 ? 'Solo encaja un país' : `Encajan ${list.length} de sus países`}: ${list.slice(0, 12).map(n => html`<button @click=${go(n.id)}>${n.name}</button> `)}</p><p class="dim">Próxima filtración en ${left(a.leakAt)}, para los dos.</p>`;
  }
  if (a.eye) {
    const h = (app.session!.gameTime - v.startedAt) / HOUR, home = nation[v.me.home]!;
    return html`<h3>El ojo de la tormenta</h3><p>Mide ${km(a.eye.radius)} de radio${h < EYE.calm ? ` y empezará a cerrarse en ${hoursText(EYE.calm - h)}` : ''}. Todo se decide en ${hoursText(EYE.hours - h)}.</p>${meter(h / EYE.hours)}
      <p class=${inEye(a.eye, home.capital) ? 'good' : 'down'}>${home.capital.name} está ${inEye(a.eye, home.capital) ? 'dentro' : 'fuera'}.</p><p><b style=${`color:${v.me.color}`}>${number(v.me.score * 10)}</b> · <b style=${`color:${v.rival?.color}`}>${number((v.rival?.score ?? 0) * 10)}</b> <small>peso económico de cada uno dentro del ojo</small></p>
      <button @click=${() => app.focusOn({ lat: a.eye!.lat, lon: a.eye!.lon })}>Ver el centro</button>`;
  }
  if (v.mode === 'tour') {
    const has = [0, 1].map(k => continentsOf(v, k as 0 | 1, nations)) as [Set<string>, Set<string>];
    return html`<h3>Continentes</h3><ul class="rows">${Object.entries(CONTINENTS).map(([id, name]) => html`<li><div><b>${name}</b><small>${([v.you, foe] as const).filter(k => has[k].has(id)).map(k => html`<span style=${`color:${colorOf(v, k)}`}>${nameOf(v, k)}</span> `)}${has[0].has(id) || has[1].has(id) ? nothing : 'nadie'}</small></div></li>`)}</ul>
      ${([v.you, foe] as const).filter(k => a.tour[k] > 0).map(k => html`<p><b style=${`color:${colorOf(v, k)}`}>${nameOf(v, k)}</b> tiene los seis: ${hoursText(a.tour[k])} de ${TOUR_HOURS} h</p>${meter(a.tour[k] / TOUR_HOURS)}`)}`;
  }
  if (v.mode === 'loot') return html`<h3>La cámara</h3><p>Botín acumulado: <b>${number(a.pot)}</b> millones. Crece con cada oleada, más cuanto mejor esté la Tierra.</p>`;
  return nothing;
}
/** Decisión final del modo Botín. */
export function vaultCard(v: View): TemplateResult | typeof nothing {
  const a = v.arena; if (a.until === null) return nothing;
  return html`<section class="dilemma" aria-label="El botín"><h3>${number(a.pot)} millones en la cámara</h3><p>La Tierra está a salvo. Decide en secreto. Si los dos repartís, ganáis los dos. Si solo uno se lo queda, gana esa persona. Si los dos queréis quedároslo, perdéis los dos.</p>
    ${a.deal ? html`<p><b>Has elegido ${a.deal === 'share' ? 'repartir' : 'quedártelo'}.</b> ${a.rivalDecided ? '' : `Falta ${v.rival!.name}.`}</p>` : html`<div><button @click=${() => send('vault', { deal: 'share' })}><b>Repartir</b><small>Confío en ${v.rival!.name}</small></button><button @click=${() => send('vault', { deal: 'take' })}><b>Quedármelo</b><small>Todo para mí, si no elige lo mismo</small></button></div>`}
    <small class="dim">Quedan ${left(a.until)}. ${a.rivalDecided ? 'Tu rival ya ha decidido. ' : ''}Podéis negociar por el teléfono rojo. Si no decides, repartes.</small></section>`;
}
