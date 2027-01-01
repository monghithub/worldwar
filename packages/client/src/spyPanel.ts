import { html, nothing, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { AGENT_COST, atWar, CYBER, CYBER_COST, EMBASSY_COST, FIREWALL_COST, fits, isCoop, LAIR_COST, MAX_EMBASSIES, MAX_FIREWALL, RAID_COST, SLEEP_HOURS, type Clue, type CyberKind, type Dossier, MAX_AGENTS, opBlocked, OPS, PACT_HOURS, RESOURCES, TECHS, visibleChance, type Agent, type OpKind, type Resource, type View, CONTINENTS } from '@worldwar/sim';
import { app, colorOf, hoursText, nameOf, nation, number, playable, send } from './app.ts';

const HOUR = 3_600_000, left = (t: number) => hoursText((t - app.session!.gameTime) / HOUR);
const ask = <T>(v: View, f: (g: { state: never }) => T) => f({ state: { ...v, players: v.you === 0 ? [v.me, v.rival] : [v.rival, v.me] } as never });

function agent(v: View, a: Agent): TemplateResult {
  const travelling = a.arriveAt > app.session!.gameTime, options = (Object.keys(OPS) as OpKind[]).filter(k => !ask(v, g => opBlocked(g, v.me, a, k)));
  return html`<li><div class="title"><div><b>${a.name}</b> <small>${'★'.repeat(a.skill)}${'☆'.repeat(5 - a.skill)}</small><p class="dim">${nation[a.country]!.name}${travelling ? `, llega en ${left(a.arriveAt)}` : a.op ? `. ${OPS[a.op.kind].name}: ${left(a.op.doneAt)}` : a.country === v.me.home ? ', en contraespionaje' : ', a la espera'}${a.asleep ? a.asleep > app.session!.gameTime ? `. Durmiente, listo en ${left(a.asleep)}` : '. Durmiente, listo para un golpe' : ''}. Cobertura ${Math.round(a.cover)} %</p><p class="dim">Escondite: ${a.lair ? nation[a.lair]!.name : 'aún sin usar'}${a.traces ? `. Ha dejado ${a.traces} ${a.traces === 1 ? 'pista' : 'pistas'}` : ''}</p></div></div>
    ${a.op ? nothing : html`<div class="actions">${options.map(k => html`<button title=${OPS[k].about} @click=${() => send('operate', { agent: a.id, op: k })}>${OPS[k].name} <small>${Math.round(visibleChance(a, k) * 100)} %</small></button>`)}${!travelling && !a.asleep && v.countries[a.country]!.owner === v.rival!.slot ? html`<button title=${`Tras ${SLEEP_HOURS} horas sin hacer nada, su siguiente operación es casi segura y no deja pistas`} @click=${() => send('sleep', { agent: a.id })}>Dejar durmiente</button>` : nothing}${a.traces ? html`<button title="Borra las pistas que tenga el rival" ?disabled=${v.me.stock.money < LAIR_COST} @click=${() => send('moveLair', { agent: a.id })}>Mudar el escondite: ${LAIR_COST}</button>` : nothing}</div>
      <label>Destinar a<select @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('assign', { agent: a.id, country: s.value }); s.value = ''; }}><option value="">Elegir país</option><optgroup label="Destacados">${v.defector ? html`<option value=${v.defector.country}>${nation[v.defector.country]!.name}, desertor</option>` : nothing}<option value=${v.rival!.home}>${nation[v.rival!.home]!.name}, origen de ${v.rival!.name}</option><option value=${v.me.home}>${nation[v.me.home]!.name}, contraespionaje</option></optgroup><optgroup label="Del rival">${playable.filter(n => { const c = v.countries[n.id]!; return n.id !== v.rival!.home && (c.owner === v.rival!.slot || c.ally === v.rival!.slot); }).map(n => html`<option value=${n.id}>${n.name}</option>`)}</optgroup><optgroup label="Tuyos">${playable.filter(n => n.id !== v.me.home && v.countries[n.id]!.owner === v.you).map(n => html`<option value=${n.id}>${n.name}</option>`)}</optgroup></select></label>`}</li>`;
}

export const CLUES: Record<Clue['k'], (x: Clue['v']) => string> = {
  north: x => x ? 'Está en el hemisferio norte' : 'Está en el hemisferio sur', east: x => x ? 'Su capital queda al este de Greenwich' : 'Su capital queda al oeste de Greenwich', port: x => x ? 'Tiene puerto de mar' : 'No tiene salida al mar',
  continent: x => `Continente: ${CONTINENTS[String(x)] ?? x}`, people: x => x ? 'Tiene más de 30 millones de habitantes' : 'Tiene menos de 30 millones de habitantes', area: x => x ? 'Mide más de 400.000 km²' : 'Mide menos de 400.000 km²', border: x => `Hace frontera con ${nation[String(x)]?.name}`,
};
function dossier(v: View, d: Dossier, i: number): TemplateResult {
  const list = playable.filter(n => n.id !== v.me.home && n.id !== v.rival!.home && fits(n, d));
  return html`<li><b>Agente enemigo ${i + 1}</b><ul class="clues">${d.clues.map(c => html`<li>${CLUES[c.k](c.v)}</li>`)}</ul>
    <label>${list.length === 1 ? 'Encaja un país' : `Encajan ${list.length} países`}<select ?disabled=${v.me.stock.money < RAID_COST} @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('raid', { agent: d.agent, country: s.value }); s.value = ''; }}><option value="">Registrar un escondite: ${RAID_COST}</option>${list.map(n => html`<option value=${n.id}>${n.name}</option>`)}</select></label></li>`;
}
function cyber(v: View): TemplateResult {
  const n = v.me.network, wait = (n.cyberAt - app.session!.gameTime) / HOUR, targets = playable.filter(x => v.countries[x.id]!.owner === v.rival!.slot);
  return html`<h3>Ciberguerra</h3>${n.outages.length ? html`<p class="bad">${n.outages.map(o => html`${nation[o.country]!.name}: ${o.kind === 'radar' ? 'radares' : 'industria'} sin servicio, ${left(o.until)}. `)}</p>` : nothing}
    <ul class="bodies">${(Object.keys(CYBER) as CyberKind[]).map(k => html`<li><b>${CYBER[k].name}</b><p class="dim">${CYBER[k].about}</p><label>${wait > 0 ? `Equipo listo en ${hoursText(wait)}` : 'Atacar'}<select ?disabled=${wait > 0 || v.me.stock.money < CYBER_COST} @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('cyber', { kind: k, country: s.value }); s.value = ''; }}><option value="">Elegir país: ${CYBER_COST}</option>${targets.map(x => html`<option value=${x.id}>${x.name}</option>`)}</select></label>
      <button ?disabled=${Math.floor(n.firewall[k]) >= MAX_FIREWALL || v.me.stock.money < FIREWALL_COST} title="Baja con el tiempo. Cada ataque sufrido también lo refuerza" @click=${() => send('firewall', { kind: k })}>Reforzar tu cortafuegos (${Math.floor(n.firewall[k])} de ${MAX_FIREWALL}): ${FIREWALL_COST}</button></li>`)}</ul>`;
}

export function spyPanel(v: View): TemplateResult {
  const n = v.me.network, coop = ask(v, g => isCoop(g)), i = v.intel;
  if (coop) return html`<h2>Inteligencia</h2><p class="dim">Sois aliados: aquí no hay a quién espiar.</p>`;
  return html`<h2>Inteligencia</h2>
    ${i ? html`<div class="alert"><b>Comunicaciones pinchadas</b> <small>${left(i.until)} más</small><dl>${(Object.keys(RESOURCES) as Resource[]).map(r => html`<dt>${RESOURCES[r].name}</dt><dd>${number(i.stock[r])} <small>${i.income[r] >= 0 ? '+' : '−'}${number(Math.abs(i.income[r]))}</small></dd>`)}</dl><p class="dim">${i.research ? `Estudia ${TECHS[i.research.id]?.name ?? 'un proyecto propio'}.` : 'No estudia nada.'} Las rutas de sus unidades se ven en el mapa.</p></div>` : nothing}
    ${v.defector ? html`<div class="alert"><b>${v.defector.name} quiere cambiar de bando</b><p>Se esconde en ${nation[v.defector.country]!.name}, ${left(v.defector.until)} más. Destina allí a un agente y sácalo antes que tu rival: trae un estudio completo.</p></div>` : nothing}
    <h3>Agentes ${n.agents.length} de ${MAX_AGENTS}</h3><ul class="bodies">${n.agents.map(a => agent(v, a))}</ul>
    ${n.agents.length < MAX_AGENTS ? html`<button ?disabled=${v.me.stock.money < AGENT_COST} @click=${() => send('recruit')}>Reclutar: ${AGENT_COST} de dinero</button>` : nothing}
    <p class="dim">Un agente a la espera en tu propio país vigila: baja las opciones del enemigo y ayuda a capturarlo.</p>
    ${n.prisoners.length ? html`<h3>Prisioneros</h3><ul class="bodies">${n.prisoners.map(a => html`<li><b>${a.name}</b><div class="actions"><button @click=${() => send('prisoner', { agent: a.id, action: 'turn' })} title="Vuelve a casa como si hubiera escapado y trabaja para ti">Convertir en doble: 250</button><button @click=${() => send('prisoner', { agent: a.id, action: 'swap' })}>Canjear</button><button @click=${() => send('prisoner', { agent: a.id, action: 'expel' })}>Expulsar: +200</button></div></li>`)}</ul>` : nothing}
    ${n.files.length ? html`<h3>La caza</h3><p class="dim">Cada operación contra ti deja una pista del país donde se esconde quien la hizo. Registrar el país equivocado disgusta a su Gobierno.</p><ul class="bodies">${n.files.map((d, k) => dossier(v, d, k))}</ul>` : nothing}
    ${cyber(v)}
    <h3>Embajadas ${n.embassies.length} de ${MAX_EMBASSIES}</h3><p class="dim">Se abren desde la ficha de un país neutral.</p>${n.embassies.length ? html`<dl>${n.embassies.map(e => html`<dt>${nation[e]!.name}</dt><dd>Contigo ${v.countries[e]!.attitude}, con ${v.rival!.name} ${v.reports[e] ?? 0}</dd>`)}</dl>` : nothing}
    ${n.doubles.length ? html`<p>Agentes dobles a tu servicio: ${n.doubles.length}</p>` : nothing}`;
}

// ───────── Teléfono rojo ─────────
let open = false, read = 0, text = '';
const QUICK = ['Buena jugada', '¿Tregua?', 'No te acerques más', 'Te vas a arrepentir', '¿Me ayudas con esto?'];
const say = (t: string) => { if (t.trim()) send('say', { text: t }); };
export function phone(v: View): TemplateResult {
  const last = v.calls.at(-1)?.id ?? 0, unread = v.calls.filter(c => c.from !== v.you && c.id > read).length, pact = v.pact && v.pact.until > app.session!.gameTime ? v.pact : null, coop = ask(v, g => isCoop(g));
  if (open) read = last;
  return html`<button class="phone" aria-expanded=${open} @click=${() => { open = !open; app.render(); }}>${coop ? 'Radio' : 'Teléfono rojo'}${unread ? html` <small class="count">${unread}</small>` : nothing}</button>
    ${open ? html`<section class="calls" aria-label="Conversación"><ol ${ref(e => { if (e) requestAnimationFrame(() => { e.scrollTop = e.scrollHeight; }); })}>${v.calls.length ? v.calls.map(c => html`<li><b style=${`color:${colorOf(v, c.from)}`}>${nameOf(v, c.from)}</b> ${c.text}</li>`) : html`<li class="dim">Nadie ha hablado aún.</li>`}</ol>
      <div class="actions">${QUICK.map(q => html`<button @click=${() => say(q)}>${q}</button>`)}</div>
      <form class="send plant" @submit=${(e: Event) => { e.preventDefault(); say(text); text = ''; app.render(); }}><input aria-label="Mensaje" maxlength="160" autocomplete="off" .value=${text} @input=${(e: Event) => { text = (e.target as HTMLInputElement).value; }} /><button>Enviar</button></form>
      ${coop ? nothing : html`<button @click=${() => { app.panel = 'trade'; app.render(); }}>Abrir la mesa de negociación</button>`}
      ${coop ? nothing : pact ? html`<p class="dim">Pacto de no agresión: quedan ${left(pact.until)}.</p><button class="danger" title="Pierdes 25 de simpatía con todos los neutrales" @click=${() => send('breakPact')}>Romper el pacto</button>` : atWar(v) ? html`<button aria-pressed=${v.me.wantsPact} @click=${() => send('pact', { on: !v.me.wantsPact })}>${v.rival!.wantsPact ? `Firmar la tregua de ${PACT_HOURS} h que propone ${v.rival!.name}` : v.me.wantsPact ? 'Retirar la propuesta de pacto' : `Proponer un pacto de ${PACT_HOURS} h`}</button>` : nothing}</section>` : nothing}`;
}
