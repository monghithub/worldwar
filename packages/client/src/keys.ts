import { html, nothing, type TemplateResult } from 'lit-html';
import { RULES } from '@worldwar/sim';
import { app, nation, send, type Panel } from './app.ts';
import { toggleFinder } from './finder.ts';
import { prefs, setPref, sharpness, type Prefs } from './prefs.ts';
import { bare, openObservatory, togglePhoto } from './lab.ts';
import { atHelm } from './helm.ts';
import { setVolume, volume } from './sound.ts';

const PANELS: Record<string, Panel> = { q: 'country', w: 'army', e: 'research', r: 'design', t: 'space', a: 'defense', s: 'world', d: 'spies', f: 'economy', z: 'planet', b: 'trade', i: 'mind', x: 'match' };
const groups = new Map<string, string[]>();
let help = false;
export const toggleHelp = () => { help = !help; app.render(); };
addEventListener('keydown', e => {
  const v = app.view, el = e.target as HTMLElement;
  if (atHelm()) return;
  if (bare()) { if (e.key.toLowerCase() === 'c' && v?.phase === 'playing') togglePhoto(); return; }
  if (v?.phase !== 'playing' || v.tactical || /INPUT|SELECT|TEXTAREA/.test(el.tagName) || e.altKey || e.metaKey) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); toggleFinder(); return; }
  const k = e.key.toLowerCase(), digit = /^Digit([1-9])$/.exec(e.code)?.[1];
  if (digit && (e.ctrlKey || e.shiftKey)) { e.preventDefault(); if (app.selected.size) groups.set(digit, [...app.selected]); return; }
  if (e.ctrlKey) return;
  if (digit) { const ids = (groups.get(digit) ?? []).filter(i => v.units[i]); if (ids.length) { app.selected = new Set(ids); app.panel = 'army'; app.focusOn(v.units[ids[0]!]!.pos); app.render(); } return; }
  if (PANELS[k]) { app.panel = app.panel === PANELS[k] ? null : PANELS[k]!; app.render(); return; }
  switch (k) {
    case '?': toggleHelp(); break;
    case 'escape': if (help) toggleHelp(); break;
    case ' ': if (el.tagName !== 'BUTTON') { e.preventDefault(); if (v.turn) send('endTurn', { on: !v.turn.ready[v.you] }); else send('speed', { speed: v.speed === 0 ? 1 : 0 }); } break;
    case '+': case '-': { const i = RULES.speeds.indexOf(v.me.speedVote as never), n = RULES.speeds[i + (k === '+' ? 1 : -1)]; if (n !== undefined) send('speed', { speed: n }); break; }
    case 'c': togglePhoto(); break;
    case 'o': openObservatory(); break;
    case 'h': app.focusOn(nation[v.me.home]!.capital); break;
    case 'm': app.focusBody('moon'); break;
    case 'g': app.focusBody('earth'); break;
    case 'j': app.focusBody('system'); break;
  }
});
const ROWS: [string, string][] = [['Ctrl+K', 'Buscar cualquier cosa'], ['Q W E R T', 'Países, Ejército, Estudios, Diseño, Espacio'], ['A S D F Z X', 'Amenazas, Mundo, Inteligencia, Economía, Planeta, Partida'], ['C O', 'Cámara de fotos, Observatorio'], ['B I', 'Negocios, Análisis de las IA'], ['Espacio', 'Pausa o marcha; por turnos, terminar el turno'], ['+ −', 'Proponer otra velocidad'], ['H G M J', 'Mi capital, Tierra, Luna, Sistema solar'], ['Ctrl 1–9', 'Guardar la selección como grupo'], ['1–9', 'Elegir ese grupo'], ['Mayús y arrastrar', 'Seleccionar varias unidades'], ['Alt y clic', 'Marcar un punto para los dos'], ['Clic derecho', 'Órdenes en el mapa'], ['Esc', 'Quitar la selección']];
export const helpBox = (): TemplateResult | typeof nothing => help ? html`<div class="help" role="dialog" aria-label="Ayuda"><div><h2>Atajos</h2><dl>${ROWS.map(([a, b]) => html`<dt><kbd>${a}</kbd></dt><dd>${b}</dd>`)}</dl><h2>Ajustes</h2><label>Nitidez<select @change=${(e: Event) => { setPref('sharp', (e.target as HTMLSelectElement).value as Prefs['sharp']); app.render(); }}>${([['auto', `Automática (ahora ${sharpness()} %)`], ['high', 'Alta'], ['medium', 'Media'], ['low', 'Baja']] as const).map(([k, t]) => html`<option value=${k} ?selected=${prefs.sharp === k}>${t}</option>`)}</select></label>
    <label>Tamaño del texto<select @change=${(e: Event) => { setPref('text', Number((e.target as HTMLSelectElement).value)); app.render(); }}>${([[1, 'Normal'], [1.12, 'Grande'], [1.25, 'Muy grande']] as const).map(([k, t]) => html`<option value=${k} ?selected=${prefs.text === k}>${t}</option>`)}</select></label>
    <label class="check"><input type="checkbox" .checked=${prefs.still} @change=${(e: Event) => { setPref('still', (e.target as HTMLInputElement).checked); app.render(); }} /> Menos movimiento</label>
    <label class="check"><input type="checkbox" .checked=${prefs.halt} @change=${(e: Event) => { setPref('halt', (e.target as HTMLInputElement).checked); app.render(); }} /> Parar en los sucesos graves al jugar contra una inteligencia</label>
    <label>Volumen<input type="range" min="0" max="1" step="0.05" .value=${String(volume())} @input=${(e: Event) => setVolume(Number((e.target as HTMLInputElement).value))} /></label><button class="primary" @click=${toggleHelp}>Cerrar</button></div></div>` : nothing;
