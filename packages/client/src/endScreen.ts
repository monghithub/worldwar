import { defenseNote } from './teamPanel.ts';
import { html, nothing, svg, type TemplateResult } from 'lit-html';
import { METRICS, modeOf, OBJECTIVES, ownersAt, type View, outcomeOf } from '@worldwar/sim';
import { app, colorOf, hoursText, nameOf, number } from './app.ts';
import { chronicle } from './chronicle.ts';
import { missionNote } from './campaign.ts';
import { mindPanel } from './mindPanel.ts';
import { flagCanvas } from './ui.ts';
import { survey } from './usage.ts';

const W = 300, H = 92, HOUR = 3_600_000;
const fmt = (k: number, x: number) => ('pct' in METRICS[k]! ? `${(x * 100).toFixed(1).replace('.', ',')} %` : number(x));
let at = -1, playing = false;
/** Recoloca el mapa en una hora de la partida. */
function seek(v: View, h: number): void { at = h; app.paintMap(ownersAt(v.history!, h)); app.render(); }
function play(v: View): void {
  playing = !playing; app.render();
  const end = v.history!.samples.at(-1)!.h; if (at >= end) at = 0;
  const step = () => { if (!playing) return; seek(v, Math.min(end, at + end / 360)); if (at >= end) { playing = false; app.render(); } else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

function chart(v: View, k: number): TemplateResult {
  const s = v.history!.samples, end = Math.max(1, s.at(-1)!.h), me = v.you, foe = (1 - me) as 0 | 1, top = Math.max(1e-6, ...s.flatMap(x => [x.v[0][k]!, x.v[1][k]!])) * 1.08;
  const x = (h: number) => (h / end) * W, y = (q: number) => H - (q / top) * H, path = (p: 0 | 1) => s.map((m, i) => `${i ? 'L' : 'M'}${x(m.h).toFixed(1)} ${y(m.v[p][k]!).toFixed(1)}`).join('');
  const now = s.reduce((a, b) => (Math.abs(b.h - at) < Math.abs(a.h - at) ? b : a));
  const hover = (e: PointerEvent) => { const r = (e.currentTarget as Element).getBoundingClientRect(); playing = false; seek(v, Math.max(0, Math.min(end, ((e.clientX - r.left) / r.width) * end))); };
  return html`<figure><figcaption>${METRICS[k]!.name}</figcaption>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label=${`${METRICS[k]!.name}: ${nameOf(v, me)} ${fmt(k, s.at(-1)!.v[me][k]!)}, ${nameOf(v, foe)} ${fmt(k, s.at(-1)!.v[foe][k]!)}`} @pointermove=${hover} @pointerdown=${hover}>
      ${svg`<line x1="0" x2=${W} y1=${H - 0.5} y2=${H - 0.5} class="axis"/><path d=${path(foe)} stroke=${colorOf(v, foe)} stroke-dasharray="5 4"/><path d=${path(me)} stroke=${colorOf(v, me)}/><line x1=${x(now.h)} x2=${x(now.h)} y1="0" y2=${H} class="cursor"/>`}</svg>
    <p>${([me, foe] as const).map(p => html`<span><i style=${`background:${colorOf(v, p)}`}></i>${fmt(k, now.v[p][k]!)}</span>`)}</p></figure>`;
}

export function ended(v: View): TemplateResult {
  const r = v.result!, shared = outcomeOf(r.reason) !== 'win', won = outcomeOf(r.reason) === 'both' || (!shared && r.winner === v.you);
  const why = { capital: 'conservó la capital enemiga', production: 'domina la producción mundial', surrender: 'el rival se rindió', points: `alcanzó el objetivo de ${modeOf(v).name}`, time: 'iba por delante al acabar el tiempo', defended: 'la Tierra ha resistido', fallen: 'la Tierra ha caído', ark: 'su arca interestelar ha zarpado hacia Próxima Centauri', government: 'encontró el escondite del Gobierno enemigo', eye: 'dominaba el ojo de la tormenta', tour: 'mantuvo su bandera en los seis continentes', shared: 'los dos repartieron el botín', robbed: 'se quedó con todo el botín mientras el otro repartía', greed: 'los dos quisieron quedarse el botín y se quedaron sin nada', winter: 'la ceniza tapa el Sol y no queda nada que ganar' }[r.reason];
  const s = [v.me, v.rival!], row = (t: string, k: 'conquered' | 'killed' | 'lost' | 'built' | 'studied' | 'launched') => html`<tr><th>${t}</th>${s.map(p => html`<td>${p.stats[k]}</td>`)}</tr>`, h = v.history, end = h?.samples.at(-1)?.h ?? 0;
  if (h && at < 0) at = end;
  const goals = [v.me.affairs.objectives, v.rivalObjectives ?? []];
  return html`<div class="ended"><div>${flagCanvas(won || shared ? v.me.flag : v.rival!.flag, 'small')}<h1>${won ? 'Victoria' : 'Derrota'}</h1><p>${shared ? 'Entre los dos' : nameOf(v, r.winner)}: ${why}, tras ${hoursText((r.at - v.startedAt) / HOUR)} de campaña.</p>${missionNote(v)}${defenseNote(v)}${survey()}
    ${h && h.samples.length > 1 ? html`<div class="replay"><button @click=${() => play(v)}>${playing ? 'Pausa' : 'Repetir en el mapa'}</button><input type="range" aria-label="Hora de la partida" min="0" max=${end} step="any" .value=${String(at)} @input=${(e: Event) => { playing = false; seek(v, Number((e.target as HTMLInputElement).value)); }} /><small>${hoursText(at)}</small></div>
      <p class="legend"><span><i style=${`background:${v.me.color}`}></i>${v.me.name}</span><span><i class="dashed" style=${`color:${v.rival!.color}`}></i>${v.rival!.name}</span></p>
      <div class="charts">${METRICS.map((_, k) => chart(v, k))}</div>` : nothing}
    <table><thead><tr><th></th>${s.map(p => html`<th>${p.name}</th>`)}</tr></thead><tbody>${row('Países conquistados', 'conquered')}${row('Unidades destruidas', 'killed')}${row('Unidades perdidas', 'lost')}${row('Unidades construidas', 'built')}${row('Estudios', 'studied')}${row('Lanzamientos', 'launched')}
      <tr><th>Objetivos secretos</th>${goals.map(g => html`<td class="goals">${g.map(o => html`<div class=${o.done ? 'good' : 'dim'}>${OBJECTIVES[o.id]!.title}</div>`)}</td>`)}</tr></tbody></table>
    ${h ? chronicle(v) : nothing}
    ${v.minds.some(Boolean) ? html`<details class="minds"><summary>Cómo han pensado las inteligencias</summary>${mindPanel(v)}</details>` : nothing}
    <button class="primary" @click=${() => { location.href = location.pathname; }}>Nueva partida</button></div></div>`;
}
