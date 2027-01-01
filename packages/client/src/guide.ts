import { html, nothing, type TemplateResult } from 'lit-html';
import { unitType, type View } from '@worldwar/sim';
import { app, nation, type Panel } from './app.ts';

/** Primeros pasos: cada tarea se marca sola mirando la partida. */
const STEPS: { text: string; go: string; panel: Panel; /** Controles del panel que toca pulsar, por orden: selector y texto. */ spot: [string, RegExp?][]; done: (v: View) => boolean }[] = [
  { text: 'Produce tropas en tu país: infantería para conquistar, blindados para romper defensas.', go: 'Producir', panel: 'country', spot: [['.shop button', /Infantería/]], done: v => v.me.stats.built > 0 || v.countries[v.me.home]!.queue?.some(j => j.what === 'unit') === true },
  { text: 'Elige un estudio. Los laboratorios no deben parar nunca.', go: 'Estudiar', panel: 'research', spot: [['.tech']], done: v => !!v.me.research || v.me.stats.studied > 0 },
  { text: 'Conquista a un vecino: elige tus tropas, clic derecho sobre su país e «Invadir».', go: 'Ver tropas', panel: 'army', spot: [['.rows button', /Infantería|Blindados/]], done: v => v.me.stats.conquered > 0 },
  { text: 'Construye una fábrica: es lo que más sube tus ingresos.', go: 'Construir', panel: 'country', spot: [['.shop button', /Fábrica/], ['[role=tab]', /Edificios/]], done: v => Object.values(v.countries).some(c => c.owner === v.you && (c.queue ?? []).some(j => j.item === 'factory')) || (v.countries[v.me.home]!.buildings?.factory ?? 0) > 1 },
  { text: 'Nombra un general y ponlo al frente de una unidad.', go: 'Nombrar', panel: 'army', spot: [['[data-step=general]']], done: v => v.me.generals.length > 0 },
  { text: 'Abre una ruta comercial o ajusta el presupuesto.', go: 'Economía', panel: 'economy', spot: [['[data-step=route]']], done: v => v.me.budget.id !== 'balanced' || Object.values(v.convoys).some(c => c.owner === v.you) },
  { text: 'Gana amigos: un país neutral con mucha simpatía acaba siendo aliado.', go: 'Mundo', panel: 'world', spot: [], done: v => Object.values(v.countries).some(c => c.owner === -1 && c.ally === v.you) },
  { text: 'Pon un satélite en órbita: verás al rival y los asteroides a tiempo.', go: 'Espacio', panel: 'space', spot: [], done: v => Object.values(v.satellites).some(s => s.owner === v.you) },
];
const KEY = 'worldwar.guide';
let hidden = localStorage.getItem(KEY) === 'off';
const latched = new Map<string, Set<number>>();
export const showGuide = () => { hidden = false; localStorage.removeItem(KEY); app.panel = null; app.render(); };

/** Primer paso sin cumplir, o -1. Lo cumplido una vez queda cumplido. */
function step(v: View): number {
  const done = latched.get(v.code) ?? new Set<number>(); latched.set(v.code, done);
  STEPS.forEach((s, i) => { if (!done.has(i) && s.done(v)) done.add(i); });
  return STEPS.findIndex((_, k) => !done.has(k));
}

export function guide(v: View): TemplateResult | typeof nothing {
  if (hidden) return nothing;
  const i = step(v), done = latched.get(v.code)!;
  if (i < 0) return nothing;
  const s = STEPS[i]!;
  return html`<aside class="staff guide" aria-label="Primeros pasos"><header><b>Primeros pasos, ${done.size} de ${STEPS.length}</b><button @click=${() => { hidden = true; localStorage.setItem(KEY, 'off'); app.render(); }}>Ocultar</button></header><div class="bar"><i style=${`width:${(done.size / STEPS.length) * 100}%`}></i></div>
    <p>${s.text}</p><button class="primary" @click=${() => { if (s.panel === 'country') { app.country = v.me.home; app.focusOn(nation[v.me.home]!.capital); } if (s.panel === 'army') app.selected = new Set(Object.values(v.units).filter(u => u.owner === v.you && !u.carrier && unitType(u.kind).domain === 'land').map(u => u.id)); app.panel = s.panel; app.render(); }}>${s.go}</button></aside>`;
}

/** Resalta lo siguiente que hay que pulsar: la pestaña o, con el panel abierto, el botón. */
let marked: Element | null = null;
setInterval(() => {
  const v = app.view, s = v?.phase === 'playing' && !hidden ? STEPS[step(v)] : undefined;
  const inside = () => { for (const [q, t] of s!.spot) { const e = [...document.querySelectorAll<HTMLButtonElement>(`.panel :is(${q})`)].find(b => !b.disabled && (!t || t.test(b.textContent!))); if (e) return e; } return null; };
  const at = !s ? null : app.panel === s.panel ? inside() : document.querySelector(`.tabsbar [data-tab=${s.panel}]`);
  if (at === marked) return;
  marked?.removeAttribute('data-hint'); at?.setAttribute('data-hint', ''); marked = at;
}, 400);
