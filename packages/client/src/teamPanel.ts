import { html, nothing, type TemplateResult } from 'lit-html';
import { BOSSES, CANNON, SIGNS, hasRule, HOUR, isCoopMode, LOCK, PERKS, type View } from '@worldwar/sim';
import { app, hoursText, send } from './app.ts';

const codes: Record<string, string> = {};
const sign = (i: number) => html`<b class="glyph" title=${SIGNS[i]![1]}>${SIGNS[i]![0]}</b>`;
/** Jefe y escudo de una nave nodriza. */
export function bossInfo(v: View, t: View['threats'][number]): TemplateResult | typeof nothing {
  const l = t.lockView, boss = t.boss && BOSSES[t.boss], now = app.session!.gameTime, mate = v.rival?.name ?? 'tu aliado';
  return html`${boss ? html`<p class="dim">${boss.about}</p>` : nothing}${l ? html`<div class="alert"><b>Escudo cifrado: solo recibe el ${Math.round(LOCK.damage * 100)} % del daño</b>
    <p>${l.glyphs && l.table ? `${mate} comparte su mitad contigo. Cambia cada signo por su cifra.` : l.glyphs ? `Tú ves los signos y ${mate}, la tabla. Díselos.` : `Tú ves la tabla y ${mate}, los signos. Pídeselos.`}</p>
    ${l.glyphs ? html`<p class="glyphs" aria-label="Signos del escudo">${l.glyphs.map(sign)}</p>` : nothing}
    ${l.table ? html`<ul class="cipher" aria-label="Tabla de cifras">${l.table.map((d, i) => html`<li>${sign(i)} ${d}</li>`)}</ul>` : nothing}
    <form class="send" @submit=${(e: Event) => { e.preventDefault(); send('unlock', { threat: t.id, code: codes[t.id] ?? '' }); codes[t.id] = ''; (e.target as HTMLFormElement).reset(); }}><input aria-label="Código" inputmode="numeric" autocomplete="off" maxlength=${l.size} placeholder=${`${l.size} cifras`} @input=${(e: Event) => { codes[t.id] = (e.target as HTMLInputElement).value.trim(); }} /><button ?disabled=${now < l.wait}>${now < l.wait ? `En alerta ${hoursText((l.wait - now) / HOUR)}` : 'Introducir código'}</button></form></div>` : nothing}`;
}
/** Mejoras a elegir y cañón de dos llaves. */
export function teamPanel(v: View): TemplateResult | typeof nothing {
  if (!isCoopMode(v)) return nothing;
  const { offer: o, perks, keys, ready } = v.team, now = app.session!.gameTime, mate = v.rival?.name ?? 'tu aliado', mine = keys[v.you], theirs = keys[1 - v.you], count = (id: string) => perks.filter(x => x === id).length;
  return html`${o ? html`<h3>Elegid una mejora</h3><p class="dim">Quedan ${hoursText(Math.max(0, o.until - now) / HOUR)}. ${o.theirs ? `${mate} ya ha votado.` : ''} Si no coincidís, decide la suerte.</p><div class="cards perks">${o.list.map(id => html`<button aria-pressed=${o.mine === id} @click=${() => send('perk', { perk: id })}><b>${PERKS[id]!.name}</b><small>${PERKS[id]!.about}</small></button>`)}</div>` : nothing}
    <h3>Cañón orbital</h3><p class="dim">Hace ${CANNON.damage} de daño. Solo dispara si los dos giráis la llave contra el mismo objetivo en menos de una hora.</p>
    ${now < ready ? html`<p>Recargando: ${hoursText((ready - now) / HOUR)}.</p>` : !v.threats.length ? html`<p class="dim">Sin objetivos.</p>` : html`${theirs ? html`<p class="good">${mate} espera tu llave contra ${v.threats.find(t => t.id === theirs.threat)?.name ?? 'un objetivo'}.</p>` : nothing}<div class="actions">${v.threats.map(t => html`<button class=${theirs?.threat === t.id ? 'primary' : ''} aria-pressed=${mine?.threat === t.id} @click=${() => send('key', { threat: t.id })}>${t.name}</button>`)}</div>`}
    ${perks.length ? html`<p class="dim">Mejoras: ${[...new Set(perks)].map(id => `${PERKS[id]!.name}${count(id) > 1 ? ` ×${count(id)}` : ''}`).join(', ')}.</p>` : nothing}`;
}

// ───────── Mejor marca ─────────
type Mark = { waves: number; integrity: number };
const KEY = 'worldwar.defense';
let saved = '', before: Mark | null = null;
/** Nota final de la defensa, con la mejor marca de este navegador. */
export function defenseNote(v: View): TemplateResult | typeof nothing {
  if (v.mode !== 'defense') return nothing;
  const endless = hasRule(v, 'endless'), key = endless ? `${KEY}.endless` : KEY, now: Mark = { waves: v.wave, integrity: v.integrity };
  if (saved !== v.code) { saved = v.code; try { before = JSON.parse(localStorage.getItem(key) ?? 'null') as Mark | null; } catch { before = null; } if (better(now, before)) localStorage.setItem(key, JSON.stringify(now)); }
  const say = (m: Mark) => endless ? `${m.waves} oleadas` : `${m.waves} oleadas con ${m.integrity} % de integridad`;
  return html`<p><b>Vuestra marca:</b> ${say(now)}. ${before && !better(now, before) ? `La mejor de este navegador es ${say(before)}.` : before ? `Supera la anterior: ${say(before)}.` : 'Es la primera que se guarda.'}</p>`;
}
const better = (a: Mark, b: Mark | null) => !b || a.waves > b.waves || (a.waves === b.waves && a.integrity > b.integrity);
