import { html, nothing, svg, type TemplateResult } from 'lit-html';
import { BRAINS, breed, FAIR_HOMES, fighterName, fitness, interval, MAX_WEIGHT, MODES, TRAIT_NAMES, type Aim, type BrainId, type Fighter, type Genome, type MatchResult, type MatchSetup, type ModeId, type Slot } from '@worldwar/sim';
import { app, toast } from './app.ts';
import { myFighter, saveDesign } from './mindPanel.ts';

// ───────── Partidas en segundo plano ─────────
type Job = { sides: [Fighter, Fighter]; setup: MatchSetup; ok: (r: MatchResult) => void; fail: (e: Error) => void };
const CREW = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
let workers: { w: Worker; job: Job | null }[] = [], waiting: Job[] = [];
function feed(): void {
  for (const x of workers) if (!x.job && waiting.length) { x.job = waiting.shift()!; x.w.postMessage({ id: 0, sides: x.job.sides, setup: x.job.setup }); }
}
function play(sides: [Fighter, Fighter], setup: MatchSetup): Promise<MatchResult> {
  if (!workers.length) workers = Array.from({ length: CREW }, () => {
    const x = { w: new Worker(new URL('./lab.worker.ts', import.meta.url), { type: 'module' }), job: null as Job | null };
    x.w.onmessage = (e: MessageEvent<{ result?: MatchResult; error?: string }>) => { const j = x.job!; x.job = null; if (e.data.result) j.ok(e.data.result); else j.fail(new Error(e.data.error)); feed(); };
    x.w.onerror = e => { const j = x.job; x.job = null; j?.fail(new Error(e.message)); };
    return x;
  });
  return new Promise((ok, fail) => { waiting.push({ sides, setup, ok, fail }); feed(); });
}
/** Corta todo lo que esté en marcha. */
function halt(): void { for (const x of workers) x.w.terminate(); workers = []; waiting = []; }

// ───────── Estado ─────────
type Cell = { won: number; lost: number; even: number };
type Gen = { best: number; mean: number; champion: Genome };
const st = {
  tab: 'league' as 'league' | 'breed', names: new Set<string>(['estratega', 'conquistadora', 'sombra']), mode: 'conquest' as ModeId, rounds: 4, hours: 160, run: 0, busy: false, done: 0, total: 0, error: '',
  table: new Map<string, Cell>(), entries: [] as Fighter[],
  foe: 'mix' as BrainId | 'mix', gens: 6, line: [] as Gen[], exam: null as { won: number; lost: number; even: number } | null, stage: '',
};
const pct = (n: number) => `${Math.round(n * 100)} %`, key = (a: number, b: number) => `${a}-${b}`;
export function closeLab(): void { st.run++; st.busy = false; halt(); }
async function task(f: (alive: () => boolean) => Promise<void>): Promise<void> {
  const run = ++st.run; Object.assign(st, { busy: true, done: 0, total: 0, error: '', stage: '' }); app.render();
  try { await f(() => st.run === run); } catch (e) { if (st.run === run) { st.error = e instanceof Error ? e.message : String(e); halt(); } }
  if (st.run === run) { st.busy = false; app.render(); }
}
const tickDone = () => { st.done++; app.render(); };

// ───────── Liga ─────────
const fighter = (id: string): Fighter => (id === 'custom' ? myFighter() : { brain: id as BrainId });
const league = () => task(async alive => {
  const list = [...st.names].map(fighter), base = Math.floor(Math.random() * 1e6), jobs: Promise<void>[] = []; st.table = new Map(); st.entries = list;
  for (let r = 0; r < st.rounds; r++) for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
    // Cada ronda cambia de países y se alternan los lados
    const [a, b] = r % 2 ? [y, x] : [x, y]; st.total++;
    jobs.push(play([list[a]!, list[b]!], { mode: st.mode, seed: base + jobs.length * 7919, homes: FAIR_HOMES[(r + x + y) % FAIR_HOMES.length]!, hours: st.hours }).then(res => {
      if (!alive()) return;
      for (const [i, j, slot] of [[a, b, 0], [b, a, 1]] as [number, number, Slot][]) { const c = st.table.get(key(i, j)) ?? { won: 0, lost: 0, even: 0 }; if (res.winner === null) c.even++; else if (res.winner === slot) c.won++; else c.lost++; st.table.set(key(i, j), c); }
      tickDone();
    }));
  }
  app.render(); await Promise.all(jobs);
});
function standings(): TemplateResult | typeof nothing {
  if (!st.table.size) return nothing;
  const sum = (i: number) => st.entries.reduce((t, _, j) => { const c = st.table.get(key(i, j)); if (c) { t.won += c.won; t.lost += c.lost; t.even += c.even; } return t; }, { won: 0, lost: 0, even: 0 });
  const order = st.entries.map((_, i) => ({ i, ...sum(i) })).sort((a, b) => b.won - a.won || a.lost - b.lost);
  return html`<div class="wide"><table class="league"><thead><tr><th>Inteligencia</th><th>Gana</th><th>Pierde</th><th>Sin decidir</th><th>Victorias</th>${order.map(o => html`<th>${fighterName(st.entries[o.i]!)}</th>`)}</tr></thead>
    <tbody>${order.map(o => { const n = o.won + o.lost + o.even, [lo, hi] = interval(o.won, n); return html`<tr><th>${fighterName(st.entries[o.i]!)}</th><td>${o.won}</td><td>${o.lost}</td><td>${o.even}</td><td title="Intervalo de confianza del 95 %"><b>${n ? pct(o.won / n) : ''}</b> <small>entre ${pct(lo)} y ${pct(hi)}</small></td>${order.map(p => { const c = st.table.get(key(o.i, p.i)), m = c ? c.won + c.lost + c.even : 0; return html`<td class="vs" style=${c ? `background:rgb(${c.won >= c.lost ? '70 150 110' : '170 80 70'} / ${Math.round(Math.abs(c.won - c.lost) / m * 70)}%)` : ''}>${c ? `${c.won}-${c.lost}` : ''}</td>`; })}</tr>`; })}</tbody></table></div>
    <p class="dim">Cada casilla cuenta victorias y derrotas de la fila contra la columna. Con pocas partidas el intervalo es ancho: si dos se solapan, no se puede decir cuál es mejor.</p>`;
}

// ───────── Crianza ─────────
const HERD = 8, KEEP = 3, FOES: BrainId[] = ['estratega', 'conquistadora', 'sombra'], EXAM = 18;
const LIMIT = 96;
const evolve = () => task(async alive => {
  st.line = []; st.exam = null; const foes = st.foe === 'mix' ? FOES : [st.foe], mine = myFighter() as Genome & { label: string }, seedling: Genome = { weights: mine.weights, bold: mine.bold };
  let herd: Genome[] = [seedling, { weights: { ...BRAINS.estratega.weights }, bold: 0.5 }]; while (herd.length < HERD) herd.push(breed(herd[0]!, herd[1]!, MAX_WEIGHT, Math.random, 0.5));
  const games = Math.max(4, foes.length * 2); st.total = HERD * games * st.gens + EXAM;
  for (let n = 0; n < st.gens; n++) {
    st.stage = `Generación ${n + 1} de ${st.gens}`; const seed = Math.floor(Math.random() * 1e6);
    // Todas se miden con las mismas partidas; en cada generación son otras, para que no se aprendan unas concretas
    const marks = await Promise.all(herd.map(async g => { const r = await Promise.all(Array.from({ length: games }, async (_, i) => { const slot = (i % 2) as Slot, me: Fighter = { label: 'Cría', ...g }, foe: Fighter = { brain: foes[Math.floor(i / 2) % foes.length]! }; const x = await play(slot ? [foe, me] : [me, foe], { mode: 'conquest', seed: seed + i * 7919, homes: FAIR_HOMES[(n + i) % FAIR_HOMES.length]!, hours: LIMIT }); if (alive()) tickDone(); return fitness(x, slot); })); return r.reduce((a, b) => a + b, 0) / r.length; }));
    if (!alive()) return;
    const rank = herd.map((g, i) => ({ g, m: marks[i]! })).sort((a, b) => b.m - a.m), top = rank.slice(0, KEEP).map(x => x.g);
    st.line.push({ best: rank[0]!.m, mean: marks.reduce((a, b) => a + b, 0) / marks.length, champion: top[0]! });
    herd = [...top]; while (herd.length < HERD) herd.push(breed(top[Math.floor(Math.random() * KEEP)]!, top[Math.floor(Math.random() * KEEP)]!, MAX_WEIGHT));
  }
  // Examen con partidas que nadie ha visto: la nota de la crianza siempre es optimista
  st.stage = 'Examen final'; const exam = { won: 0, lost: 0, even: 0 }, champion: Fighter = { label: 'Campeona', ...st.line.at(-1)!.champion }, seed = Math.floor(Math.random() * 1e6) + 5e6;
  await Promise.all(Array.from({ length: EXAM }, async (_, i) => { const slot = (i % 2) as Slot, foe: Fighter = { brain: foes[Math.floor(i / 2) % foes.length]! }, r = await play(slot ? [foe, champion] : [champion, foe], { mode: 'conquest', seed: seed + i * 104729, homes: FAIR_HOMES[i % FAIR_HOMES.length]!, hours: 160 }); if (!alive()) return; if (r.winner === null) exam.even++; else if (r.winner === slot) exam.won++; else exam.lost++; tickDone(); }));
  if (alive()) { st.exam = exam; st.stage = ''; }
});
function progress(): TemplateResult | typeof nothing {
  if (!st.line.length) return nothing;
  const W = 360, H = 120, L = 34, x = (i: number) => L + (st.gens > 1 ? i / (st.gens - 1) : 0) * (W - L - 10), y = (v: number) => 8 + (1 - v) * (H - 26), path = (k: 'best' | 'mean') => st.line.map((g, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(g[k]).toFixed(1)}`).join(''), c = st.line.at(-1)!.champion;
  return html`<div class="two"><figure><figcaption>Nota media por generación. <b class="best">Mejor cría</b> y <b class="mean">media del grupo</b>.</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label=${`Nota de la mejor cría: ${st.line.map(g => pct(g.best)).join(', ')}`}>
      ${[0, 0.5, 1].map(v => svg`<line x1=${L} x2=${W - 10} y1=${y(v)} y2=${y(v)} class="grid"/><text x=${L - 5} y=${y(v) + 4} text-anchor="end">${v * 100}</text>`)}
      <path d=${path('mean')} class="mean"/><path d=${path('best')} class="best"/>${st.line.map((g, i) => svg`<circle cx=${x(i)} cy=${y(g.best)} r="4" class="best"><title>${`Generación ${i + 1}: mejor ${pct(g.best)}, media ${pct(g.mean)}`}</title></circle><text x=${x(i)} y=${H - 3} text-anchor="middle">${i + 1}</text>`)}</svg></figure>
    <table class="weights"><caption>Qué valora la campeona</caption><tbody>${(Object.keys(TRAIT_NAMES) as Aim[]).map(a => html`<tr><th>${TRAIT_NAMES[a]}</th><td><span class="track"><i style=${`width:${c.weights[a] / MAX_WEIGHT * 100}%`}></i></span></td><td>${c.weights[a].toFixed(2).replace('.', ',')}</td></tr>`)}<tr><th>Atrevimiento</th><td><span class="track"><i style=${`width:${c.bold * 100}%`}></i></span></td><td>${pct(c.bold)}</td></tr></tbody></table></div>
    ${st.exam ? (([lo, hi]) => html`<p><b>Examen final:</b> ${st.exam!.won} victorias, ${st.exam!.lost} derrotas y ${st.exam!.even} sin decidir en ${EXAM} partidas nuevas. Gana entre el ${pct(lo)} y el ${pct(hi)} con una confianza del 95 %.</p>`)(interval(st.exam.won, EXAM)) : nothing}
    ${st.busy ? nothing : html`<button class="primary" @click=${() => { saveDesign({ label: 'Campeona', ...c }); toast('Guardada como tu inteligencia. Elígela como rival con «La que yo diseñe».', 'good'); app.render(); }}>Guardar como mi inteligencia</button>`}`;
}

const pick = <T extends string | number>(label: string, value: T, list: readonly (readonly [T, string])[], set: (v: T) => void) => html`<label>${label}<select ?disabled=${st.busy} @change=${(e: Event) => { set(list[(e.target as HTMLSelectElement).selectedIndex]![0]); app.render(); }}>${list.map(([v, t]) => html`<option ?selected=${v === value}>${t}</option>`)}</select></label>`;
export function laboratory(close: () => void): TemplateResult {
  const names: [string, string][] = [...Object.entries(BRAINS).map(([id, b]) => [id, b.name] as [string, string]), ['custom', fighterName(myFighter())]], pairs = st.names.size * (st.names.size - 1) / 2 * st.rounds;
  return html`<main class="laboratory"><header><h1>Laboratorio</h1><button @click=${close}>Volver</button></header>
    <p>Partidas completas entre inteligencias, simuladas en este equipo con ${CREW} ${CREW === 1 ? 'proceso' : 'procesos'} a la vez. No pasan por el servidor ni cuentan para la clasificación.</p>
    <div class="tabs" role="tablist"><button role="tab" aria-selected=${st.tab === 'league'} ?disabled=${st.busy} @click=${() => { st.tab = 'league'; app.render(); }}>Torneo</button><button role="tab" aria-selected=${st.tab === 'breed'} ?disabled=${st.busy} @click=${() => { st.tab = 'breed'; app.render(); }}>Criar una inteligencia</button></div>
    ${st.tab === 'league' ? html`<fieldset class="entrants" ?disabled=${st.busy}><legend>Participantes</legend>${names.map(([id, n]) => html`<label class="check"><input type="checkbox" .checked=${st.names.has(id)} @change=${() => { st.names.has(id) ? st.names.delete(id) : st.names.add(id); app.render(); }} /> ${n}</label>`)}</fieldset>
      <div class="setup">${pick('Modo', st.mode, (Object.keys(MODES) as ModeId[]).filter(m => MODES[m].war !== 'never' && m !== 'turns' && m !== 'loot').map(m => [m, MODES[m].name] as const), v => { st.mode = v; })}${pick('Rondas', st.rounds, [2, 4, 8, 16, 32].map(n => [n, String(n)] as const), v => { st.rounds = v; })}${pick('Límite', st.hours, [96, 160, 240].map(n => [n, `${n} horas de juego`] as const), v => { st.hours = v; })}</div>`
    : html`<p>Ocho crías con pesos distintos juegan contra las inteligencias del juego. Las tres mejores pasan a la siguiente generación y tienen descendencia con pequeños cambios. Parte de tu inteligencia diseñada y de la Estratega.</p>
      <div class="setup">${pick('Entrena contra', st.foe, [['mix', 'Estratega, Conquistadora y Sombra'] as const, ...(Object.keys(BRAINS) as BrainId[]).map(b => [b, BRAINS[b].name] as const)], v => { st.foe = v; })}${pick('Generaciones', st.gens, [3, 6, 10, 20].map(n => [n, String(n)] as const), v => { st.gens = v; })}</div>`}
    <p>${st.busy ? html`<button @click=${() => { closeLab(); app.render(); }}>Parar</button> <progress max=${st.total} .value=${st.done}></progress> ${st.stage ? `${st.stage}. ` : ''}${st.done} de ${st.total} partidas` : html`<button class="primary" ?disabled=${st.tab === 'league' && st.names.size < 2} @click=${st.tab === 'league' ? league : evolve}>${st.tab === 'league' ? `Jugar ${pairs} partidas` : 'Empezar la crianza'}</button>`}</p>
    ${st.error ? html`<p class="down" role="alert">No se ha podido terminar: ${st.error}</p>` : nothing}
    ${st.tab === 'league' ? standings() : progress()}</main>`;
}
