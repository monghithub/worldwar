import { html, nothing, type TemplateResult } from 'lit-html';
import { live } from 'lit-html/directives/live.js';
import { EDGES, empireSlot, PACES, MAX_RULES, RULE_CARDS, FLAG_EMBLEMS, FLAG_LAYOUTS, BRAINS, type BrainId, MODES, modeOf, type FlagSpec, type ModeId, type View } from '@worldwar/sim';
import { app, branchName, nameOf, nation, number, playable, resourceName, send } from './app.ts';
import { ladder, newCode, openGames, pastGames, type Rank, type Result } from './net.ts';
import { campaign, launch } from './campaign.ts';
import { openLab, openObservatory } from './lab.ts';
import { forgetGame, keptGames } from './games.ts';
import { guideCard, WAYS, type Way } from './guides.ts';
import { openReport, usageNotice } from './usage.ts';
import { canManage, canRead, openPlayers, pending, refreshAdmin } from './players.ts';
import { brainOptions, brainOrder, designer } from './mindPanel.ts';
import { flagCanvas } from './ui.ts';

const COLORS = ['#3d8bff', '#ff5a4d', '#2fbf71', '#f2b632', '#a56bff', '#ff8a3d', '#22c1c3', '#e85d9e'];
const way = (w?: Way): Way => { if (w) sessionStorage.setItem('worldwar.way', w); return (sessionStorage.getItem('worldwar.way') as Way | null) ?? 'duo'; };
const picks = { rival: 'estratega' as string, mine: 'cientifica' as string, asked: '' };
type FlagTab = 'home' | 'country' | 'custom';
type Custom = Extract<FlagSpec, { kind: 'custom' }>;
const local = {
  name: localStorage.getItem('worldwar.name') ?? '', code: new URLSearchParams(location.search).get('partida') ?? '', busy: false, error: '',
  open: [] as { code: string; host: string }[], results: [] as Result[], ranks: [] as Rank[], tab: 'home' as FlagTab, countrySearch: '', flagSearch: '',
  custom: { kind: 'custom', layout: 'vertical3', colors: ['#1b3a6b', '#ffffff', '#c8102e'], emblem: 'star', emblemColor: '#f2b632' } as Custom,
};
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export async function refreshOpen(): Promise<void> { [local.open, local.results, local.ranks] = await Promise.all([openGames().catch(() => []), pastGames().catch(() => []), ladder().catch(() => [])]); await refreshAdmin(); app.render(); }

/** Marcador entre los dos jugadores de la última partida. */
function record(): TemplateResult | typeof nothing {
  const last = local.results[0]!, pair = [last.a, last.b], duels = local.results.filter(r => pair.includes(r.a) && pair.includes(r.b)), won = (n: string) => duels.filter(r => (r.outcome === 'a' && r.a === n) || (r.outcome === 'b' && r.b === n)).length;
  return last.a === last.b ? nothing : html`<p class="versus"><b>${last.a}</b> ${won(last.a)} – ${won(last.b)} <b>${last.b}</b></p>`;
}

export function welcome(join: (code: string, name: string) => Promise<void>): TemplateResult {
  const go = async (code: string, mission?: string) => {
    const name = local.name.trim();
    if (!name) { local.error = 'Escribe tu nombre para empezar'; app.render(); return; }
    if (!/^[A-Z0-9]{4,12}$/.test(code)) { local.error = 'El código tiene entre 4 y 12 letras o números'; app.render(); return; }
    localStorage.setItem('worldwar.name', name);
    local.busy = true; local.error = ''; app.render();
    try { await join(code, name); if (mission) launch(code, mission); } catch (e) { local.error = e instanceof Error && e.message ? e.message : 'No se pudo conectar con el servidor'; }
    local.busy = false; app.render();
  };
  const invited = !!new URLSearchParams(location.search).get('partida'), w = WAYS[way()], choosing = !invited && !local.code;
  return html`<main class="welcome">
    <h1>WorldWar</h1>
    <p class="dim">Un planeta a escala real. Conquista, espía, explora el sistema solar.</p>
    ${choosing ? html`<div class="ways" role="radiogroup" aria-label="Cómo quieres jugar">${(Object.keys(WAYS) as Way[]).map(id => html`<button role="radio" aria-checked=${way() === id} @click=${() => { way(id); app.render(); }}><b>${WAYS[id].name}</b><small>${WAYS[id].about}</small></button>`)}</div>
      <div class="way"><p><b>Cómo se juega.</b> ${w.how}</p><p><b>Cómo se gana.</b> ${w.end}</p></div>` : nothing}
    ${!invited && !local.code && keptGames().length ? html`<h2>Seguir jugando</h2><ul class="open">${keptGames().slice(0, 4).map(k => html`<li><span>${nation[k.home]?.name} contra ${k.rival} <small class="dim">${MODES[k.mode].name}, hora ${k.hour}</small></span><span><button @click=${() => go(k.code)} ?disabled=${local.busy}>Continuar</button> <button @click=${() => { forgetGame(k.code); app.render(); }}>Quitar</button></span></li>`)}</ul>` : nothing}
    ${choosing && way() === 'campaign' ? campaign(id => void go(newCode(), id), local.busy) : nothing}
    <form @submit=${(e: Event) => { e.preventDefault(); void go(local.code ? local.code : newCode()); }}>
      <label>Tu nombre<input name="name" maxlength="24" autocomplete="nickname" .value=${live(local.name)} @input=${(e: InputEvent) => { local.name = (e.target as HTMLInputElement).value; }} autofocus /></label>
      <label>Código de partida <span class="dim">(vacío para crear una nueva)</span><input name="code" maxlength="12" autocomplete="off" .value=${live(local.code)} @input=${(e: InputEvent) => { local.code = (e.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, ''); app.render(); }} /></label>
      <button class="primary" ?disabled=${local.busy} ?hidden=${choosing && way() === 'campaign'}>${local.busy ? 'Conectando…' : local.code ? (invited ? 'Aceptar la invitación' : 'Entrar en la partida') : 'Crear partida'}</button>${choosing ? html` <button type="button" @click=${openObservatory}>Observatorio</button> <button type="button" @click=${openLab}>Laboratorio de IA</button>${canManage() ? html` <button type="button" @click=${openPlayers}>Jugadores${pending() ? html` <b class="badge" aria-label="${pending()} solicitudes">${pending()}</b>` : nothing}</button>` : nothing}${canRead() ? html` <button type="button" @click=${openReport}>Informe</button>` : nothing}` : nothing}
      ${local.error ? html`<p class="error" role="alert">${local.error}</p>` : nothing}
    </form>
    ${local.open.length ? html`<h2>Esperando rival</h2><ul class="open">${local.open.map(g => html`<li><span>${g.host}</span><button @click=${() => go(g.code)} ?disabled=${local.busy}>Jugar contra ${g.host}</button></li>`)}</ul>` : nothing}
    ${local.ranks.length && (way() === 'solo' || way() === 'watch') ? html`<h2>Clasificación de inteligencias</h2><table class="ranks"><thead><tr><th></th><th>Elo</th><th>Ganadas</th></tr></thead><tbody>${local.ranks.slice(0, 12).map(r => html`<tr><td>${r.name}</td><td>${r.elo}</td><td>${r.won} de ${r.played}</td></tr>`)}</tbody></table>` : nothing}
    ${local.results.length ? html`<h2>Salón de la fama</h2>${record()}<ul class="results">${local.results.map(r => html`<li><span><b>${r.outcome === 'b' ? r.b : r.outcome === 'a' ? r.a : `${r.a} y ${r.b}`}</b> ${r.outcome === 'both' ? 'salvaron la Tierra' : r.outcome === 'none' ? 'perdieron juntos' : html`venció a ${r.outcome === 'a' ? r.b : r.a}`}</span><small>${r.daily ? `Reto del ${new Date(r.daily).toLocaleDateString('es-ES')}, ` : ''}${MODES[r.mode as ModeId]?.name ?? r.mode}, ${Math.round(r.hours)} h de campaña, ${new Date(r.endedAt).toLocaleDateString('es-ES')}</small></li>`)}</ul>` : nothing}
  </main>`;
}

const edge = (v: View, slot: 0 | 1) => html`<select @change=${(e: Event) => send('edge', { slot, value: Number((e.target as HTMLSelectElement).value) })}>${EDGES.map(x => html`<option value=${x} ?selected=${v.edge[slot] === x}>${x === 1 ? 'Normal' : `× ${String(x).replace('.', ',')}`}</option>`)}</select>`;
/** Quién se sienta enfrente: una persona, una inteligencia del juego o una IA por consola. */
function seat(v: View): TemplateResult {
  const w = way(), other = (1 - v.you) as 0 | 1, robot = v.robots[other], human = !!v.rival && !robot, mine = v.minds[v.you], auto = w === 'solo' || w === 'watch';
  const sit = (brain: string | null, home?: string) => send('robot', { ...brainOrder(brain), ...(home ? { home } : {}) });
  // Se sienta sola en cuanto hay país; una vez por partida y país, para no insistir si se rechaza
  const key = `${v.code}${v.me.home}${picks.rival}`;
  if (auto && !v.rival && v.me.home && picks.asked !== key) { picks.asked = key; queueMicrotask(() => { sit(picks.rival); if (w === 'watch' && !v.minds[v.you]) send('autopilot', brainOrder(picks.mine)); }); }
  const choose = (x: Way) => { way(x); picks.asked = ''; if (x === 'duo' || x === 'console') { if (robot && robot !== 'console') sit(null); } if (x !== 'watch' && mine) send('autopilot', { brain: null }); else if (x === 'watch' && !mine && v.rival) send('autopilot', brainOrder(picks.mine)); app.render(); };
  const brain = (id: string) => { if (id === 'custom') return designer(() => { if (robot === 'custom') sit('custom'); if (mine?.kind === 'custom') send('autopilot', brainOrder('custom')); }); const b = BRAINS[id as BrainId]; return html`<p><b>${'●'.repeat(b.level)}${'○'.repeat(3 - b.level)}</b> ${b.about} <small>${b.style}</small></p>`; };
  const order = `npm run ia -- ${v.code} --orden "claude -p"${location.hostname === 'localhost' ? '' : ` --url ${location.origin}`}`;
  return html`<article class="seat"><h2>Rival</h2>
    ${human && robot !== 'console' ? html`<p>Juegas contra <b>${v.rival!.name}</b>.</p>` : html`<div class="tabs">${(Object.keys(WAYS) as Way[]).filter(id => id !== 'campaign').map(id => html`<button aria-pressed=${w === id} @click=${() => choose(id)}>${WAYS[id].name}</button>`)}</div>`}
    ${auto && !human ? html`<label>Inteligencia rival<select @change=${(e: Event) => { picks.rival = (e.target as HTMLSelectElement).value; if (v.rival) sit(picks.rival); app.render(); }}>${brainOptions(robot ?? picks.rival)}</select></label>${brain(robot && robot !== 'console' ? robot : picks.rival)}
      <label>Su país<select ?disabled=${!v.rival || !!v.daily} @change=${(e: Event) => sit(picks.rival = robot ?? picks.rival, (e.target as HTMLSelectElement).value)}>${v.rival ? playable.filter(n => n.id !== v.me.home).map(n => html`<option value=${n.id} ?selected=${n.id === v.rival!.home}>${n.name}</option>`) : html`<option>Se elige al tener tú el tuyo</option>`}</select></label>` : nothing}
    ${w === 'watch' && !human ? html`<label>Inteligencia que lleva tu país<select @change=${(e: Event) => { picks.mine = (e.target as HTMLSelectElement).value; send('autopilot', brainOrder(picks.mine)); app.render(); }}>${brainOptions(mine?.kind ?? picks.mine)}</select></label>${brain(mine && mine.kind !== 'console' ? mine.kind : picks.mine)}` : nothing}
    ${w === 'console' ? robot === 'console' ? html`<p class="good">${v.rival?.name} está conectada por consola.</p>` : html`<p>Ejecuta esto en un terminal, en la carpeta del juego:</p><pre>${order}</pre><p><button @click=${() => navigator.clipboard?.writeText(order)}>Copiar la orden</button></p><p class="dim">Vale cualquier programa que lea texto y conteste JSON: <code>ollama run llama3.2</code> o el tuyo. Hay un ejemplo en tools/ia/ejemplo.mjs. Cada consulta gasta de tu cuenta con ese modelo; el modo Ajedrez planetario hace menos.</p>` : nothing}
  </article>`;
}

export function lobby(v: View): TemplateResult {
  const { me, rival } = v, home = nation[me.home], q = plain(local.countrySearch), fq = plain(local.flagSearch);
  const setFlag = (f: FlagSpec) => send('profile', { flag: f });
  const setCustom = (c: Partial<Custom>) => { local.custom = { ...local.custom, ...c }; setFlag(local.custom); app.render(); };
  const tab = (id: FlagTab, text: string) => html`<button role="tab" aria-selected=${local.tab === id} ?disabled=${me.ready} @click=${() => {
    local.tab = id;
    if (id === 'home' && home) setFlag({ kind: 'country', iso: home.iso }); else if (id === 'custom') setFlag(local.custom);
    app.render();
  }}>${text}</button>`;
  const link = `${location.origin}/?partida=${v.code}`;
  return html`<main class="lobby">
    <header><h1>Prepara tu nación</h1><p class="dim">Partida <b>${v.code}</b> <button @click=${() => navigator.clipboard?.writeText(link).then(() => { local.error = 'Enlace copiado'; app.render(); })}>Copiar enlace de invitación</button> ${local.error === 'Enlace copiado' ? 'Copiado' : html`<span class="link">${link}</span>`}</p>${usageNotice()}</header>
    <section class="modes"><div role="radiogroup" aria-label="Modo de juego">${(Object.keys(MODES) as ModeId[]).map(id => html`<button role="radio" aria-checked=${v.mode === id} @click=${() => send('mode', { mode: id })}><b>${MODES[id].name}</b><small>${MODES[id].about}</small></button>`)}</div>
</section>
    <section class="cardrow">${guideCard(v.mode, v.robots.some(Boolean))}${seat(v)}</section>
    <section class="modes settings"><p><label class="check"><input type="checkbox" .checked=${live(v.balanced)} @change=${(e: Event) => send('mode', { mode: v.mode, balanced: (e.target as HTMLInputElement).checked })} /> Igualar las economías de partida</label>
        <label>Producción de ${v.me.name} ${edge(v, v.you)}</label>
        ${v.rival ? html`<label>Producción de ${v.rival.name} ${edge(v, (1 - v.you) as 0 | 1)}</label>` : nothing}
        <label>Sucesos <select @change=${(e: Event) => send('mode', { mode: v.mode, pace: (e.target as HTMLSelectElement).value })}>${Object.entries(PACES).map(([id, x]) => html`<option value=${id} ?selected=${v.pace === id}>${x.name}</option>`)}</select></label>
        ${v.mode === 'empire' ? html`<br />El Imperio es ${nameOf(v, empireSlot(v))}. <button @click=${() => send('mode', { mode: v.mode, swap: !v.swap })}>Cambiar los papeles</button>` : nothing}</p>
      <details ?open=${v.rules.length > 0}><summary>Modificadores: ${v.rules.length ? v.rules.map(r => RULE_CARDS[r]!.name).join(', ') : 'ninguno'}</summary>
        <div class="cards" role="group" aria-label=${`Hasta ${MAX_RULES} modificadores`}>${Object.entries(RULE_CARDS).map(([id, c]) => { const on = v.rules.includes(id); return html`<button aria-pressed=${on} ?disabled=${!on && v.rules.length >= MAX_RULES} @click=${() => send('mode', { mode: v.mode, rules: on ? v.rules.filter(r => r !== id) : [...v.rules, id] })}><b>${c.name}</b><small>${c.about}</small></button>`; })}</div></details>
      <p><button aria-pressed=${!!v.daily} @click=${() => send('daily')}>Reto del día</button> <small>${v.daily ? `Hoy toca ${MODES[v.mode].name} con ${v.rules.map(r => RULE_CARDS[r]!.name).join(' y ')}. Los países ya están repartidos; cambiar algo lo anula.` : 'Países, modo y modificadores iguales para todo el que juegue hoy.'}</small></p></section>
    <section class="me">
      <div class="preview">${flagCanvas(me.flag, 'big')}<h2 style=${`color:${me.color}`}>${me.name}</h2><p class="dim">${home ? home.name : 'Elige tu país de origen'}</p></div>
      <fieldset ?disabled=${me.ready}>
        <label>Nombre<input maxlength="24" .value=${me.name} @change=${(e: Event) => send('profile', { name: (e.target as HTMLInputElement).value })} /></label>
        <div class="field"><span>Color</span><div class="swatches">${COLORS.map(c => html`<button class="swatch" style=${`background:${c}`} aria-label=${`Color ${c}`} aria-pressed=${me.color === c} ?disabled=${rival?.color === c} @click=${() => send('profile', { color: c })}></button>`)}
          <input type="color" aria-label="Otro color" .value=${me.color} @change=${(e: Event) => send('profile', { color: (e.target as HTMLInputElement).value })} /></div></div>
        <div class="field"><span>Bandera</span><div role="tablist" class="tabs">${tab('home', 'La de mi país')}${tab('country', 'Otro país')}${tab('custom', 'Diseñar')}</div>
          ${local.tab === 'country' ? html`<input placeholder="Buscar bandera" .value=${live(local.flagSearch)} @input=${(e: Event) => { local.flagSearch = (e.target as HTMLInputElement).value; app.render(); }} />
            <div class="flaggrid">${playable.filter(n => plain(n.name).includes(fq)).map(n => html`<button title=${n.name} aria-pressed=${me.flag.kind === 'country' && me.flag.iso === n.iso} @click=${() => setFlag({ kind: 'country', iso: n.iso })}><img loading="lazy" alt=${n.name} src=${`${import.meta.env.BASE_URL}flags/${n.iso}.svg`} /></button>`)}</div>` : nothing}
          ${local.tab === 'custom' ? html`<div class="editor">
            <label>Forma<select .value=${local.custom.layout} @change=${(e: Event) => setCustom({ layout: (e.target as HTMLSelectElement).value as Custom['layout'] })}>${Object.entries(FLAG_LAYOUTS).map(([k, t]) => html`<option value=${k} ?selected=${k === local.custom.layout}>${t}</option>`)}</select></label>
            <label>Emblema<select @change=${(e: Event) => setCustom({ emblem: (e.target as HTMLSelectElement).value as Custom['emblem'] })}>${Object.entries(FLAG_EMBLEMS).map(([k, t]) => html`<option value=${k} ?selected=${k === local.custom.emblem}>${t}</option>`)}</select></label>
            <div class="colors">${local.custom.colors.map((c, i) => html`<label>Color ${i + 1}<input type="color" .value=${c} @input=${(e: Event) => { const colors = [...local.custom.colors] as Custom['colors']; colors[i] = (e.target as HTMLInputElement).value; setCustom({ colors }); }} /></label>`)}
              <label>Emblema<input type="color" .value=${local.custom.emblemColor} @input=${(e: Event) => setCustom({ emblemColor: (e.target as HTMLInputElement).value })} /></label></div></div>` : nothing}
        </div>
      </fieldset>
      <fieldset class="countries" ?disabled=${me.ready}>
        <label>País de origen<input type="search" placeholder="Buscar país" .value=${live(local.countrySearch)} @input=${(e: Event) => { local.countrySearch = (e.target as HTMLInputElement).value; app.render(); }} /></label>
        <ul>${playable.filter(n => plain(n.name).includes(q)).map(n => html`<li><button aria-pressed=${me.home === n.id} ?disabled=${rival?.home === n.id || !!v.daily} @click=${() => send('profile', { home: n.id })}>
          <img loading="lazy" alt="" src=${`${import.meta.env.BASE_URL}flags/${n.iso}.svg`} /><span><b>${n.name}</b><small>${resourceName(n.id)} · ${branchName(n.id)}${n.port ? '' : ' · sin mar'}</small></span></button></li>`)}</ul>
        ${home ? html`<p class="dim">${home.name}: capital ${home.capital.name}, ${number(home.population)} habitantes. Especialista en <b>${resourceName(home.id).toLowerCase()}</b> y en <b>${branchName(home.id).toLowerCase()}</b>.</p>` : nothing}
      </fieldset>
    </section>
    <footer>
      <div class="rival">${rival ? html`${flagCanvas(rival.flag, 'small')}<span><b style=${`color:${rival.color}`}>${rival.name}</b><small>${rival.home ? nation[rival.home]!.name : 'eligiendo país'} · ${rival.ready ? 'listo' : 'preparándose'}</small></span>` : html`<span class="dim">${{ duo: `Esperando rival. Pásale el enlace o el código ${v.code}.`, solo: 'Elige tu país y se sentará tu rival.', watch: 'Elige tu país y se sentarán las dos inteligencias.', campaign: 'Preparando la misión…', console: 'Esperando a que se conecte tu IA por consola.' }[way()]}</span>`}</div>
      <button class="primary" ?disabled=${!me.home} @click=${() => send('profile', { ready: !me.ready })}>${me.ready ? 'Cambiar algo' : 'Listo para empezar'}</button>
    </footer>
  </main>`;
}
