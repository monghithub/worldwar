import { html, nothing, type TemplateResult } from 'lit-html';
import { BRAINS, brainOf, customBrain, EFFECT_HOURS, facts, flip, MODES, winChance, MAX_WEIGHT, TOPICS, TRAIT_NAMES, type Aim, type Brain, type Decision, type Fighter, type Slot, type Topic, type View } from '@worldwar/sim';
import { app, colorOf, nameOf, number, send } from './app.ts';
import { decisionsUrl } from './net.ts';

const filter = { slot: -1 as Slot | -1, topic: '' as Topic | '', refused: false, shown: 30 };
const FACTS: Record<string, string> = { hora: 'Hora', dinero: 'Dinero', ingresos: 'Ingresos por hora', ciencia: 'Ciencia por hora', produccion: 'Producción propia, %', produccionRival: 'Producción rival, %', paises: 'Países propios', paisesRival: 'Países del rival', fuerza: 'Fuerza en tierra', enemigosVistos: 'Enemigos a la vista', puntos: 'Puntos', puntosRival: 'Puntos del rival' };
const AIMS = Object.keys(TRAIT_NAMES) as Aim[], dec = (n: number, k = 2) => n.toFixed(k).replace('.', ',');
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${number(Math.abs(n)) === '0' && n ? dec(Math.abs(n), 1) : Number.isInteger(n) ? number(Math.abs(n)) : dec(Math.abs(n), 1)}`;

export const brainOptions = (chosen: string | null) => html`${Object.entries(BRAINS).map(([id, b]) => html`<option value=${id} ?selected=${id === chosen}>${b.name}</option>`)}<option value="custom" ?selected=${chosen === 'custom'}>La que yo diseñe</option>`;

// ───────── Diseñador ─────────
type Design = { label: string; bold: number; weights: Record<Aim, number> };
const blank = (): Design => ({ label: 'Mi inteligencia', bold: 0.5, weights: { ...BRAINS.estratega.weights } });
const design: Design = (() => { try { const d = JSON.parse(localStorage.getItem('worldwar.brain') ?? '') as Design; return d?.weights && AIMS.every(a => typeof d.weights[a] === 'number') ? d : blank(); } catch { return blank(); } })();
export const myFighter = (): Fighter => ({ label: design.label, weights: { ...design.weights }, bold: design.bold });
export function saveDesign(d: Design): void { Object.assign(design, { label: d.label, bold: d.bold, weights: { ...d.weights } }); localStorage.setItem('worldwar.brain', JSON.stringify(design)); }
/** Orden que sienta a una inteligencia, con sus pesos si es la diseñada. */
export const brainOrder = (id: string | null) => (id === 'custom' ? { brain: 'custom', label: design.label, bold: design.bold, weights: design.weights } : { brain: id });
/** Mandos de la inteligencia propia. `changed` se llama al soltar cada uno. */
export function designer(changed: () => void): TemplateResult {
  const save = () => { localStorage.setItem('worldwar.brain', JSON.stringify(design)); changed(); app.render(); }, value = (e: Event) => Number((e.target as HTMLInputElement).value);
  return html`<fieldset class="designer"><label>Nombre<input maxlength="20" .value=${design.label} @change=${(e: Event) => { design.label = (e.target as HTMLInputElement).value; save(); }} /></label>
    ${AIMS.map(a => html`<label><span>${TRAIT_NAMES[a]}</span><input type="range" min="0" max=${MAX_WEIGHT} step="0.1" .value=${String(design.weights[a])} @input=${(e: Event) => { design.weights[a] = value(e); app.render(); }} @change=${save} /><b>${dec(design.weights[a], 1)}</b></label>`)}
    <label><span>Atrevimiento</span><input type="range" min="0" max="1" step="0.05" .value=${String(design.bold)} @input=${(e: Event) => { design.bold = value(e); app.render(); }} @change=${save} /><b>${Math.round(design.bold * 100)} %</b></label></fieldset>`;
}

// ───────── Mapa de prioridades ─────────
const BIN_H = 6;
/** Filas: temas. Columnas: tramos de seis horas. Más claro, más decisiones. */
function priorities(list: readonly Decision[]): TemplateResult | typeof nothing {
  const last = Math.max(0, ...list.map(d => d.facts.hora ?? 0)), size = Math.max(1, Math.ceil((last + 1) / BIN_H / 24)) * BIN_H, cols = Math.ceil((last + 1) / size);
  if (list.length < 8 || cols < 2) return nothing;
  const grid = new Map<string, number>(); for (const d of list) { const k = `${d.topic}${Math.floor((d.facts.hora ?? 0) / size)}`; grid.set(k, (grid.get(k) ?? 0) + 1); }
  const max = Math.max(...grid.values()), rows = (Object.keys(TOPICS) as Topic[]).filter(t => list.some(d => d.topic === t)), cells = Array.from({ length: cols }, (_, i) => i);
  return html`<table class="heat"><caption>A qué dedica sus decisiones. Cada columna son ${size} horas; cuanto más claro, más decisiones.</caption><tbody>${rows.map(t => html`<tr><th>${TOPICS[t]}</th>${cells.map(i => { const n = grid.get(`${t}${i}`) ?? 0; return html`<td title=${`${TOPICS[t]}, horas ${i * size} a ${(i + 1) * size}: ${n}`} style=${n ? `background:rgb(108 166 242 / ${Math.round(20 + 80 * n / max)}%)` : ''}><span>${n}</span></td>`; })}</tr>`)}</tbody></table>`;
}

// ───────── Volver atrás ─────────
const hourOf = (v: View, t: number) => Math.round((t - v.startedAt) / 3_600_000);
function past(v: View): TemplateResult | typeof nothing {
  const points = app.session!.points; if (!points.length) return nothing;
  return html`<h3>Volver atrás</h3><p class="dim">Repite desde un momento guardado y prueba otra cosa. Lo que vino después se descarta.${v.rewinds ? ` Has vuelto ${v.rewinds} ${v.rewinds === 1 ? 'vez' : 'veces'}.` : ''}</p>
    <label>Momento<select @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) app.session!.rewind(Number(s.value)); s.value = ''; }}><option value="">Elegir hora</option>${points.slice().reverse().map(t => html`<option value=${t}>Hora ${hourOf(v, t)}</option>`)}</select></label>`;
}

// ───────── Consejo ─────────
function council(v: View): TemplateResult | typeof nothing {
  if (v.phase !== 'playing') return nothing;
  const s = app.session!, a = s.advice;
  return html`<h3>¿Qué harían en tu lugar?</h3><button @click=${() => s.consult()}>${a ? 'Preguntar otra vez' : 'Preguntar a las inteligencias'}</button>
    ${a ? html`<p class="dim">Respuesta de la hora ${Math.floor((a.at - v.startedAt) / 3_600_000)}.</p><ul class="bodies">${a.list.map(x => html`<li><b>${BRAINS[x.brain].name}:</b> ${x.text}<p class="dim">${x.reason}</p><button @click=${() => { for (const o of x.orders) { const { type, ...data } = o; send(type, data); } s.consult(); }}>Hacerle caso</button></li>`)}</ul>` : nothing}`;
}

function profile(v: View, slot: Slot): TemplateResult | typeof nothing {
  const m = v.minds[slot]; if (!m) return nothing;
  const b: Brain | null = m.kind === 'custom' ? customBrain(m.label, m.weights, 0.5) : brainOf(m.kind), t = m.tally, total = t.made + t.refused;
  return html`<section class="mind"><h3><span style=${`color:${colorOf(v, slot)}`}>${nameOf(v, slot)}</span>: ${m.label}</h3>
    <p>${b ? `${b.about} ${b.style}` : 'Decide un programa externo conectado por consola. El juego solo le enseña lo que vería una persona en su lugar.'}</p>
    ${b ? html`<table class="weights"><caption>${b.learns ? 'Qué valora ahora. La marca es su punto de partida.' : 'Qué valora'}</caption><tbody>${AIMS.map(a => html`<tr><th>${TRAIT_NAMES[a]}</th><td><span class="track"><i style=${`width:${Math.min(100, m.weights[a] / MAX_WEIGHT * 100)}%`}></i>${b.learns ? html`<u style=${`left:${b.weights[a] / MAX_WEIGHT * 100}%`}></u>` : nothing}</span></td><td>${dec(m.weights[a])}</td></tr>`)}</tbody></table>` : nothing}
    <p>${number(total)} ${total === 1 ? 'decisión' : 'decisiones'}${t.refused ? `, ${number(t.refused)} ${t.refused === 1 ? 'rechazada' : 'rechazadas'} por las reglas` : ''}${t.waits ? `. ${number(t.waits)} ${t.waits === 1 ? 'vez' : 'veces'} prefirió esperar` : ''}.</p>
    <p class="dim">${(Object.entries(t.byTopic) as [Topic, number][]).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${TOPICS[k]} ${n}`).join(' · ')}</p>${priorities(app.session!.decisions.filter(d => d.slot === slot))}</section>`;
}

// ───────── Explicación por contraste ─────────
function turned(d: Decision): TemplateResult | typeof nothing {
  const f = d.brain === BRAINS.azar.name ? null : flip(d); if (!f) return nothing;
  const change = Math.round(Math.abs(f.factor - 1) * 100), aim = TRAIT_NAMES[f.aim].toLowerCase();
  return html`<h4>Qué habría cambiado su decisión</h4><p>${change < 1 ? html`Casi un empate: con un poco ${f.factor > 1 ? 'más' : 'menos'} de ${aim} habría elegido «${f.text}».` : html`Si valorase ${aim} un ${change} % ${f.factor > 1 ? 'más' : 'menos'}, habría elegido «${f.text}».`}</p>`;
}

// ───────── Termómetro ─────────
const fits = (v: View) => v.mode === 'conquest' || v.mode === 'blitz';
function thermometer(v: View): TemplateResult | typeof nothing {
  if (!fits(v) || !v.rival || v.phase !== 'playing') return nothing;
  const p = winChance(facts(v)), W = 250, H = 70, line = app.session!.decisions.filter(d => d.facts.hora !== undefined).map(d => ({ h: d.facts.hora!, p: d.slot === v.you ? winChance(d.facts) : 1 - winChance(d.facts) })).sort((a, b) => a.h - b.h), by = new Map(line.map(x => [Math.floor(x.h / 3), x])), pts = [...by.values()], top = Math.max(1, pts.at(-1)?.h ?? 1);
  return html`<h3>Termómetro</h3><p><b>${Math.round(p * 100)} %</b> de opciones de ganar para ${v.me.name}, según lo que se ve ahora.</p>
    ${pts.length > 2 ? html`<svg class="thermo" viewBox="0 0 ${W} ${H}" role="img" aria-label="Opciones de ganar durante la partida"><line x1="0" x2=${W} y1=${H / 2} y2=${H / 2}></line><path style=${`stroke:${v.me.color}`} d=${pts.map((x, i) => `${i ? 'L' : 'M'}${(x.h / top * W).toFixed(1)} ${((1 - x.p) * (H - 4) + 2).toFixed(1)}`).join('')}></path></svg>` : nothing}
    <p class="dim">Estimado con 207 partidas entre inteligencias, a partir de producción, países, ejército y ciencia. En las primeras horas acierta poco más que una moneda; pasadas 72, casi nueve de cada diez veces.</p>`;
}

// ───────── Adivina ─────────
const quiz = { on: false, d: null as Decision | null, options: [] as { id: string; text: string; why: string }[], answer: '', right: 0, asked: 0, seen: new Set<string>() };
const tag = (d: Decision) => `${d.slot}:${d.n}`;
const askable = () => app.session!.decisions.filter(d => d.options.length >= 3 && !quiz.seen.has(tag(d)) && d.brain !== BRAINS.azar.name);
function ask(): void {
  const list = askable(), d = list[Math.floor(Math.random() * list.length)] ?? null; quiz.d = d; quiz.answer = '';
  if (d) { quiz.seen.add(tag(d)); const rest = d.options.filter(o => o.id !== d.picked).slice(0, 3), won = d.options.find(o => o.id === d.picked) ?? d.options[0]!; quiz.options = [won, ...rest].map(o => ({ o, k: Math.random() })).sort((a, b) => a.k - b.k).map(x => x.o); }
  app.render();
}
function guess(v: View): TemplateResult {
  const d = quiz.d, stop = () => { quiz.on = false; app.render(); };
  if (!d) return html`<h3>Adivina qué eligió</h3><p>No quedan decisiones por preguntar. Vuelve dentro de un rato.</p><button @click=${stop}>Ver las decisiones</button>`;
  const show = ['dinero', 'produccion', 'produccionRival', 'paises', 'paisesRival', 'fuerza', 'enemigosVistos'];
  return html`<h3>Adivina qué eligió</h3><p><span style=${`color:${colorOf(v, d.slot)}`}>${d.brain}</span>, hora ${d.facts.hora ?? 0}, tema ${TOPICS[d.topic].toLowerCase()}. Aciertos: ${quiz.right} de ${quiz.asked}.</p>
    <dl class="seen">${show.filter(k => d.facts[k] !== undefined).map(k => html`<dt>${FACTS[k]}</dt><dd>${number(d.facts[k]!)}</dd>`)}</dl>
    <ul class="quiz">${quiz.options.map(o => html`<li><button ?disabled=${!!quiz.answer} class=${quiz.answer ? (o.id === d.picked ? 'right' : o.id === quiz.answer ? 'wrong' : '') : ''} @click=${() => { quiz.answer = o.id; quiz.asked++; if (o.id === d.picked) quiz.right++; app.render(); }}><b>${o.text}</b><small>${o.why}</small></button></li>`)}</ul>
    ${quiz.answer ? html`<p role="status"><b>${quiz.answer === d.picked ? 'Acierto.' : 'No.'}</b> ${d.reason}</p>${turned(d)}<button class="primary" @click=${ask}>Otra</button>` : nothing} <button @click=${stop}>Ver las decisiones</button>`;
}

function card(v: View, d: Decision): TemplateResult {
  const top = Math.max(0.01, ...d.options.map(o => Math.abs(o.score))), effect = d.effect && Object.entries(d.effect);
  return html`<li><details><summary><small>${Math.floor(d.facts.hora ?? 0)} h · ${TOPICS[d.topic]} · <span style=${`color:${colorOf(v, d.slot)}`}>${nameOf(v, d.slot)}</span></small><b>${d.text}</b>${d.error ? html`<span class="down">Rechazada: ${d.error}</span>` : nothing}</summary>
    <p>${d.reason}</p>${d.place ? html`<button @click=${() => app.focusOn(d.place!)}>Ver en el mapa</button>` : nothing} ${app.session!.points.some(t => t <= d.at) ? html`<button @click=${() => app.session!.rewind(d.at)}>Volver a la hora ${hourOf(v, app.session!.points.findLast(t => t <= d.at)!)}</button>` : nothing}
    ${d.options.length ? html`<h4>${d.total > d.options.length ? `Las ${d.options.length} mejores de ${d.total} opciones` : 'Opciones'}</h4><ol class="options">${d.options.map(o => html`<li class=${o.id === d.picked ? 'picked' : ''}><span>${o.text}${o.id === d.picked ? ' (elegida)' : ''}</span><b>${dec(o.score)}</b><span class="track"><i style=${`width:${Math.max(0, o.score) / top * 100}%`}></i></span>
      <small>${o.parts.length ? o.parts.map(p => `${TRAIT_NAMES[p.aim].toLowerCase()} ${signed(Math.round(p.value * 100) / 100 || 0) === '0' ? '0' : `${p.value < 0 ? '−' : ''}${dec(Math.abs(p.value))}`}`).join(', ') + (o.risk > 0.005 ? `, riesgo −${dec(o.risk)}` : '') : o.why}</small></li>`)}</ol>` : nothing}
    ${turned(d)}<h4>Lo que veía</h4><dl>${Object.entries(d.facts).filter(([k]) => FACTS[k]).map(([k, n]) => html`<dt>${FACTS[k]}</dt><dd>${n % 1 ? dec(n, 1) : number(n)}</dd>`)}</dl>
    ${d.ms ? html`<p class="dim">Tardó ${dec(d.ms / 1000, 1)} segundos en decidir.</p>` : nothing}
    ${effect ? html`<h4>${EFFECT_HOURS} horas después</h4><p>${effect.length ? effect.map(([k, n]) => `${FACTS[k] ?? k}: ${signed(n)}`).join('. ') : 'Sin cambios en las cifras principales'}.</p>` : nothing}</details></li>`;
}

/** Análisis: qué ha decidido cada inteligencia, entre qué opciones, por qué y con qué resultado. */
export function mindPanel(v: View): TemplateResult {
  const all = app.session!.decisions, both = !!v.minds[0] && !!v.minds[1], mine = v.minds[v.you];
  const list = all.filter(d => (filter.slot === -1 || d.slot === filter.slot) && (!filter.topic || d.topic === filter.topic) && (!filter.refused || d.error)).slice().reverse();
  const set = (c: Partial<typeof filter>) => { Object.assign(filter, { shown: 30 }, c); app.render(); };
  return html`<h2>Análisis</h2>
    ${v.phase === 'playing' ? html`<label>Mi país lo dirige<select @change=${(e: Event) => { const x = (e.target as HTMLSelectElement).value; send('autopilot', brainOrder(x || null)); }}><option value="" ?selected=${!mine}>Yo</option>${brainOptions(mine?.kind ?? null)}</select></label>${mine?.kind === 'custom' ? html`<details><summary>Cambiar sus valores</summary>${designer(() => send('autopilot', brainOrder('custom')))}</details>` : nothing}` : nothing}
    ${([1 - v.you, v.you] as Slot[]).map(s => profile(v, s))}
    ${thermometer(v)}${council(v)}${past(v)}
    ${v.minds.some(Boolean) ? nothing : html`<p>Aquí aparecen las decisiones de las inteligencias. Ahora no dirige ninguna: pon una al frente de tu país para ver cómo piensa.</p>`}
    ${quiz.on ? guess(v) : all.length ? html`<h3>Decisiones</h3>${askable().length ? html`<button @click=${() => { quiz.on = true; ask(); }}>Adivina qué eligió</button>` : nothing}<div class="filters">${both ? html`<select aria-label="De quién" @change=${(e: Event) => set({ slot: Number((e.target as HTMLSelectElement).value) as Slot | -1 })}><option value="-1">Las dos</option>${([0, 1] as const).map(s => html`<option value=${s} ?selected=${filter.slot === s}>${nameOf(v, s)}</option>`)}</select>` : nothing}
      <select aria-label="Tema" @change=${(e: Event) => set({ topic: (e.target as HTMLSelectElement).value as Topic | '' })}><option value="">Todos los temas</option>${(Object.keys(TOPICS) as Topic[]).map(t => html`<option value=${t} ?selected=${filter.topic === t}>${TOPICS[t]}</option>`)}</select>
      <label class="check"><input type="checkbox" .checked=${filter.refused} @change=${(e: Event) => set({ refused: (e.target as HTMLInputElement).checked })} /> Solo rechazadas</label></div>
      ${list.length ? html`<ul class="decisions">${list.slice(0, filter.shown).map(d => card(v, d))}</ul>` : html`<p>Ninguna con ese filtro.</p>`}
      ${list.length > filter.shown ? html`<button @click=${() => set({ shown: filter.shown + 30 })}>Ver más</button>` : nothing}
      <p><a href=${decisionsUrl(v.code)} download>Descargar todas las decisiones (JSONL)</a></p>` : nothing}`;
}
