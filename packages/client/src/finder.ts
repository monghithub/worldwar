import { html, nothing, type TemplateResult } from 'lit-html';
import { BODIES, hasView, TECHS, UNITS, type UnitKind, type View } from '@worldwar/sim';
import { app, nation, type Panel } from './app.ts';

type Hit = { kind: string; name: string; run: () => void };
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let open = false, text = '', index = 0;
const show = (panel: Panel) => () => { app.panel = panel; };
let panels: Hit[] = [];
/** La interfaz registra sus paneles para no repetir aquí la lista. */
export const registerPanels = (list: readonly (readonly [Panel, string, ...unknown[]])[]) => { panels = list.map(([id, name]) => ({ kind: 'Panel', name, run: show(id) })); };

function all(v: View): Hit[] {
  const flash = (id: string) => () => requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>('.panel b')].find(b => b.textContent === id)?.closest('button, li')?.scrollIntoView({ block: 'center' }));
  return [...panels,
    ...Object.values(nation).filter(n => v.countries[n.id]).map(n => ({ kind: 'País', name: n.name, run: () => { app.country = n.id; app.panel = 'country'; app.focusOn(n.capital); } })),
    ...Object.entries(BODIES).filter(([id]) => hasView(id)).map(([id, b]) => ({ kind: 'Mundo', name: b.name, run: () => { app.panel = 'space'; app.focusBody(id); } })),
    ...Object.entries(TECHS).map(([id, t]) => ({ kind: v.me.techs[id] ? 'Estudio hecho' : 'Estudio', name: t.name, run: () => { app.panel = 'research'; flash(t.name)(); } })),
    ...(Object.keys(UNITS) as UnitKind[]).map(k => ({ kind: 'Unidad', name: UNITS[k].name, run: () => { app.country = v.me.home; app.panel = 'country'; flash(UNITS[k].name)(); } })),
  ];
}
const find = (v: View): Hit[] => { const q = plain(text.trim()); if (!q) return panels; return all(v).map(h => ({ h, i: plain(h.name).indexOf(q) })).filter(x => x.i >= 0).sort((a, b) => Number(a.i > 0) - Number(b.i > 0) || a.h.name.length - b.h.name.length).slice(0, 9).map(x => x.h); };
export function toggleFinder(on = !open): void { open = on; text = ''; index = 0; app.render(); if (on) requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.finder input')?.focus()); }
const go = (h: Hit | undefined) => { if (!h) return; toggleFinder(false); h.run(); app.render(); };

export function finder(v: View): TemplateResult | typeof nothing {
  if (!open) return nothing;
  const hits = find(v); index = Math.min(index, Math.max(0, hits.length - 1));
  const key = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Escape') toggleFinder(false); else if (e.key === 'Enter') go(hits[index]); else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); index = (index + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % Math.max(1, hits.length); app.render(); } };
  return html`<div class="help finder" role="dialog" aria-label="Buscador" @click=${(e: Event) => { if (e.target === e.currentTarget) toggleFinder(false); }}><div><input role="combobox" aria-expanded="true" aria-controls="hits" placeholder="País, mundo, estudio, unidad o panel" .value=${text} @input=${(e: Event) => { text = (e.target as HTMLInputElement).value; index = 0; app.render(); }} @keydown=${key} />
    <ul id="hits" role="listbox">${hits.map((h, i) => html`<li role="option" aria-selected=${i === index}><button tabindex="-1" @click=${() => go(h)}><span>${h.name}</span><small>${h.kind}</small></button></li>`)}</ul>${hits.length ? nothing : html`<p class="dim">Nada con ese nombre.</p>`}</div></div>`;
}
