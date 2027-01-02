import { html, nothing, type TemplateResult } from 'lit-html';
import { skyEvents, type SkyEvent } from '@worldwar/sim';
import { closeLab, laboratory } from './laboratory.ts';
import { app, toast } from './app.ts';
import { closePlayers, managing, playersWindow } from './players.ts';
import { closeReport, reading, reportWindow } from './usage.ts';

/** Vistas sin interfaz de juego: la cámara de fotos y el observatorio. Solo cambian lo que se ve en este navegador. */
type Watch = { at: number; since: number; rate: number; event: SkyEvent };
export const scene = {
  lab: false, photo: false, symbols: false, drift: false,
  watch: null as Watch | null,
  focus: (_: SkyEvent) => {}, save: async (_: string) => {}, home: () => {},
};
const SPAN = 3.5 * 3_600_000, clock = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }), short = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
let events: SkyEvent[] | null = null;
export const watching = () => scene.watch !== null;
export const bare = () => scene.photo || scene.lab || managing() || reading() || watching();
export function openLab(): void { scene.lab = true; app.render(); }
/** Instante que enseña el observatorio. */
export function watchTime(): number { const w = scene.watch!; return Math.min(w.event.at + SPAN, w.at + (performance.now() - w.since) * w.rate); }
const seek = (at: number, rate = scene.watch!.rate) => { scene.watch = { ...scene.watch!, at, rate, since: performance.now() }; app.render(); };
const choose = (event: SkyEvent) => { scene.watch = { event, at: event.at - (event.kind === 'season' ? 0 : 1.6 * 3_600_000), since: performance.now(), rate: event.kind === 'season' ? 1800 : 600 }; scene.focus(event); app.render(); };
export function openObservatory(): void { events ??= skyEvents(Date.now()); choose(events[0]!); }
export function togglePhoto(): void { scene.photo = !scene.photo; scene.symbols = scene.drift = false; app.render(); }
export function closeBare(): void { const was = watching(); if (scene.lab) closeLab(); if (managing()) closePlayers(); if (reading()) closeReport(); scene.lab = scene.photo = scene.drift = false; scene.watch = null; if (was) scene.home(); app.render(); }
addEventListener('keydown', e => { if (e.key === 'Escape' && bare()) closeBare(); });
setInterval(() => { if (watching()) app.render(); }, 200);

const caption = () => (scene.watch ? `${scene.watch.event.title}, ${clock.format(watchTime())} UTC` : app.view ? `WorldWar, ${clock.format(app.session!.gameTime)}` : 'WorldWar');
const save = () => void scene.save(caption()).catch(() => toast('No se ha podido guardar la imagen', 'bad'));
const check = (k: 'symbols' | 'drift', text: string) => html`<label class="check"><input type="checkbox" .checked=${scene[k]} @change=${(e: Event) => { scene[k] = (e.target as HTMLInputElement).checked; app.render(); }} /> ${text}</label>`;

export function bareBar(): TemplateResult {
  const w = scene.watch;
  if (managing()) return playersWindow();
  if (reading()) return reportWindow();
  if (scene.lab) return laboratory(closeBare);
  if (!w) return html`<div class="bare photo" role="toolbar" aria-label="Cámara de fotos"><button class="primary" @click=${save}>Guardar imagen</button>${app.view ? check('symbols', 'Con símbolos') : nothing}${check('drift', 'Vuelo lento')}<button @click=${closeBare}>Volver</button></div>`;
  const t = watchTime();
  return html`<aside class="bare events"><h2>Observatorio</h2><p class="dim">Fenómenos reales, calculados con las posiciones del Sol, la Tierra y la Luna. La partida no se entera.</p>
      <ul>${events!.map(e => html`<li><button aria-pressed=${e === w.event} @click=${() => choose(e)}><b>${e.title}</b><small>${short.format(e.at)}</small></button></li>`)}</ul></aside>
    <div class="bare timeline"><p><b>${clock.format(t)} UTC</b> ${w.event.text}</p>
      <input type="range" aria-label="Instante" min=${w.event.at - SPAN} max=${w.event.at + SPAN} step="60000" .value=${String(t)} @input=${(e: Event) => seek(Number((e.target as HTMLInputElement).value), 0)} />
      <div>${([[0, 'Parar'], [60, '1 min/s'], [600, '10 min/s'], [1800, '30 min/s']] as const).map(([r, name]) => html`<button aria-pressed=${w.rate === r} @click=${() => seek(t >= w.event.at + SPAN ? w.event.at - SPAN : t, r)}>${name}</button>`)}<button @click=${() => seek(w.event.at, 0)}>Ir al máximo</button><button @click=${save}>Guardar imagen</button><button class="primary" @click=${closeBare}>Volver</button></div></div>`;
}
