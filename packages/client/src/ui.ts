import { html, nothing, render, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import { live } from 'lit-html/directives/live.js';
import { EMBASSY_COST, MAX_EMBASSIES,
  ARM_COST, distanceKm, EVAC_COST, EVAC_KM, SWEEP_COST, supplyOf, isStudy, HOLD_SECONDS, DRIVER_COOLDOWN_H, DRIVER_SHOT, GENERAL_KM, generalCost, levelOf, MAX_GENERALS, SUPPORT, TRAITS, traitPower, type Support, DOCTRINES, DOCTRINE_COST, DOOM_LIMIT, rankOf, blastKm, BODIES, DEFENDERS, hoursLeft, isCoop, SENTINEL_COST, SENTINEL_STEPS, CRAFT, GROUPS, hasView, whyNot, BRANCHES, BUILDINGS, canAfford, designCost, EFFECT_NAMES, garrisonMax, MODULES, MAX_MODULES, KEYS, MILESTONES, modeOf, occupationHours, powerOf, projectFrom, RESOURCES, RULES, SITE_MODULES, statsOf, STRAITS, TECHS, UNITS, unitType, travelHours, effectOf,
  type Branch, type Building, type Effects, type EffectKey, type FlagSpec, type Job, type Resource, type SiteModuleKind, type UnitKind, type UnitView, type View, wavesOf, EYE } from '@worldwar/sim';
import { app, branchName, colorOf, costText, flags, hoursText, nameOf, nation, number, resourceName, send, toast, type Panel } from './app.ts';
import { lobby, welcome } from './lobby.ts';
import { advice } from './advisor.ts';
import { tradePanel } from './tradePanel.ts';
import { mindPanel } from './mindPanel.ts';
import { guideCard } from './guides.ts';
import { arenaPanel, vaultCard } from './arenaPanel.ts';
import { economyPanel } from './economyPanel.ts';
import { frontier } from './frontierPanel.ts';
import { planetPanel } from './planetPanel.ts';
import { colony, missions, signal } from './deepPanel.ts';
import { guardButton } from './dealPanel.ts';
import { bossInfo, teamPanel } from './teamPanel.ts';
import { doomCard, perils, rock as rockInfo } from './perilsPanel.ts';
import { finder, registerPanels, toggleFinder } from './finder.ts';
import { guide, showGuide } from './guide.ts';
import { ended } from './endScreen.ts';
import { bare, bareBar, openObservatory, togglePhoto } from './lab.ts';
import { aboutCard, grave, moreTabs, newsCard, tabs } from './about.ts';
import { helm, logbook, siteHelm } from './helm.ts';
import { helpBox, toggleHelp } from './keys.ts';
import { forEvent, play as sound } from './sound.ts';
import { phone, spyPanel } from './spyPanel.ts';
import { dilemma, worldPanel } from './worldPanel.ts';

const HOUR = 3_600_000;
const flagTargets = new Map<HTMLCanvasElement, FlagSpec>();
/** Lienzo con la bandera ondeando; se actualiza en cada fotograma mientras siga en pantalla. */
export const flagCanvas = (f: FlagSpec, size: 'big' | 'small' | 'tiny') => html`<canvas class=${`flag ${size}`} width=${size === 'big' ? 480 : 120} height=${size === 'big' ? 420 : 105} ${ref(e => { if (e) flagTargets.set(e as HTMLCanvasElement, f); })}></canvas>`;
export function animateFlags(): void {
  for (const [c, f] of flagTargets) {
    if (!c.isConnected) { flagTargets.delete(c); continue; }
    const x = c.getContext('2d')!; x.clearRect(0, 0, c.width, c.height); x.drawImage(flags.frame(f), 0, 0, c.width, c.height);
  }
}

const effects = (e: Effects) => (Object.entries(e) as [EffectKey, number][]).map(([k, v]) => `${v > 0 ? '+' : ''}${Math.round(v * 100)} % ${EFFECT_NAMES[k]}`).join(', ');
const bar = (v: number, cls = '') => html`<div class=${`bar ${cls}`}><i style=${`width:${Math.max(0, Math.min(1, v)) * 100}%`}></i></div>`;
export const unitName = (v: View, u: Pick<UnitView, 'kind' | 'design' | 'owner' | 'size'>) => `${(u.owner === v.you && u.design && v.me.designs[u.design]?.name) || unitType(u.kind).name}${u.size > 1 ? ` ×${u.size}` : ''}`;
const cargoOf = (v: View, id: string) => Object.values(v.units).filter(u => u.carrier === id);

function queue(jobs: Job[], v: View): TemplateResult | typeof nothing {
  if (!jobs.length) return nothing;
  const label = (j: Job) => j.what === 'building' ? BUILDINGS[j.item as Building].name : j.what === 'module' ? SITE_MODULES[j.item as SiteModuleKind].name : (j.design && v.me.designs[j.design]?.name) || unitType(j.item as UnitKind).name;
  return html`<h3>En producción</h3><ul class="jobs">${jobs.map((j, i) => html`<li><span>${label(j)} <small>${i ? 'en cola' : hoursText(j.hoursLeft)}</small></span>${i ? nothing : bar(1 - j.hoursLeft / j.hours)}<button aria-label="Cancelar" title="Cancelar y recuperar lo no gastado" @click=${() => send('cancel', { job: j.id })}>×</button></li>`)}</ul>`;
}
const buy = (v: View, label: string, about: string, cost: Record<string, number>, hours: number, locked: string | null, run: () => void, extra = '') => html`
  <li class=${locked ? 'locked' : ''}><button ?disabled=${!!locked || !canAfford(v.me.stock, cost)} @click=${run}><b>${label}</b> <small>${extra}${hoursText(hours)}</small><span>${about}</span><small>${locked ?? costText(cost)}</small></button></li>`;

let buildTab: 'units' | 'buildings' = 'units';
function countryPanel(v: View): TemplateResult {
  const id = app.country;
  if (!id) return html`<h2>Países</h2><p class="dim">Pulsa un país en el mapa para ver su ficha.</p>${ownedList(v)}`;
  const n = nation[id]!, c = v.countries[id]!, mine = c.owner === v.you, ally = c.owner === -1 && c.ally === v.you;
  const who = c.owner !== -1 ? html`<b style=${`color:${colorOf(v, c.owner)}`}>${nameOf(v, c.owner)}</b>` : c.ally !== -1 ? html`neutral, aliado de <b style=${`color:${colorOf(v, c.ally)}`}>${nameOf(v, c.ally)}</b>` : 'neutral';
  const near = [...app.selected].map(i => v.units[i]).filter((u): u is UnitView => !!u && u.owner === v.you), troops = near.filter(u => unitType(u.kind).domain === 'land').map(u => u.id), strike = near.filter(u => unitType(u.kind).attack.land > 0 && unitType(u.kind).domain !== 'static').map(u => u.id);
  const has = c.buildings ?? {}, aid = mine ? 200 : Math.round(150 + powerOf(n) * 60), wait = (c.cooldown - app.session!.gameTime) / HOUR;
  return html`<div class="title">${n.iso ? html`<img alt="" src=${`${import.meta.env.BASE_URL}flags/${n.iso}.svg`} />` : nothing}<div><h2>${n.name}</h2><p class="dim">${n.capital.name} · ${who}</p></div><button aria-label="Ver en el mapa" @click=${() => app.focusOn(n.capital)}>Ver</button></div>
    <dl><dt>Población</dt><dd>${number(n.population)}</dd><dt>Potencia económica</dt><dd>${powerOf(n).toFixed(1).replace('.', ',')}</dd><dt>Especialidad</dt><dd>${resourceName(id)}</dd><dt>Estudios</dt><dd>${branchName(id)}</dd>
      <dt>Guarnición</dt><dd>${c.garrison === undefined ? 'desconocida' : `${number(c.garrison)} de ${number((garrisonMax(n, { buildings: has }, v.me.home === id || v.rival?.home === id) * (v.rules.includes('armed') ? 2 : 1)))}`}</dd>
      ${c.unrest ? html`<dt>Descontento</dt><dd>${c.unrest} %</dd>` : nothing}
      ${c.ruin ? html`<dt>Destruido</dt><dd class="down">${Math.round(c.ruin * 100)} %</dd>` : nothing}
      ${mine ? nothing : html`<dt>Ocupación</dt><dd>${hoursText(occupationHours(n))}</dd>`}</dl>
    ${c.occupation ? html`<p>Ocupación de ${nameOf(v, c.occupation.by)}</p>${bar(c.occupation.progress, 'warn')}` : nothing}
    ${c.unrest ? bar(c.unrest / 100, 'warn') : nothing}
    ${Object.values(has).some(Boolean) ? html`<p class="dim">${(Object.entries(has) as [Building, number][]).filter(([, k]) => k).map(([b, k]) => `${BUILDINGS[b].name}${k > 1 ? ` ×${k}` : ''}`).join(' · ')}</p>` : nothing}
    ${c.owner === v.rival?.slot && v.rival.home !== id && !isCoop({ state: v } as never) ? html`<button title="Refuerza la guerrilla del país sin que tu rival sepa quién ha sido" ?disabled=${v.me.stock.money < ARM_COST} @click=${() => send('arm', { country: id })}>Armar a los partisanos: ${ARM_COST}</button>` : nothing}
    ${mine ? html`
      ${v.field.rebels[id] ? html`<p class="down">Partisanos: ${v.field.rebels[id]} de 100. Las tropas dentro del país los debilitan.</p>${bar(v.field.rebels[id]! / 100, 'warn')}<button title="Quita 45 partisanos y sube 8 el descontento" ?disabled=${v.me.stock.money < SWEEP_COST} @click=${() => send('sweep', { country: id })}>Hacer una batida: ${SWEEP_COST}</button>` : nothing}
      ${Object.values(v.units).some(u => u.owner === v.you && u.kind === 'airlift' && distanceKm(u.pos, n.capital) < EVAC_KM) ? html`<button title="Lleva a las tropas cercanas a tu país más próximo" ?disabled=${v.me.stock.money < EVAC_COST || v.field.airliftAt > app.session!.gameTime} @click=${() => send('evacuate', { country: id })}>Evacuar las tropas: ${EVAC_COST}</button>` : nothing}
      ${c.unrest ? html`<button ?disabled=${v.me.stock.money < 200} @click=${() => send('aid', { country: id })}>Calmar con ayuda: 200 dinero, 20 alimentos</button>` : nothing}
      ${queue(c.queue ?? [], v)}
      <div class="tabs" role="tablist"><button role="tab" aria-selected=${buildTab === 'units'} @click=${() => { buildTab = 'units'; app.render(); }}>Unidades</button><button role="tab" aria-selected=${buildTab === 'buildings'} @click=${() => { buildTab = 'buildings'; app.render(); }}>Edificios</button></div>
      <ul class="shop">${buildTab === 'units' ? html`${(Object.keys(UNITS) as UnitKind[]).map(k => { const t = unitType(k); return buy(v, t.name, t.about, t.cost, t.hours, t.tech && !v.me.techs[t.tech] ? `Requiere estudiar ${TECHS[t.tech]!.name}` : t.needs && !has[t.needs] ? `Requiere ${BUILDINGS[t.needs].name.toLowerCase()}` : null, () => send('build', { country: id, what: 'unit', item: k })); })}
        ${Object.values(v.me.designs).map(d => { const t = unitType(d.base); return buy(v, d.name, `${t.name} con ${d.modules.map(m => MODULES[m]!.name.toLowerCase()).join(', ')}`, designCost(d.base, d.modules), t.hours * (1 + 0.15 * d.modules.length), t.needs && !has[t.needs] ? `Requiere ${BUILDINGS[t.needs].name.toLowerCase()}` : null, () => send('build', { country: id, what: 'unit', design: d.id })); })}`
        : (Object.keys(BUILDINGS) as Building[]).map(k => { const b = BUILDINGS[k]; return buy(v, b.name, b.about, b.cost, b.hours, b.tech && !v.me.techs[b.tech] ? `Requiere estudiar ${TECHS[b.tech]!.name}` : b.coastal && !n.port ? 'Sin salida al mar' : (has[k] ?? 0) >= b.max ? 'Al máximo' : null, () => send('build', { country: id, what: 'building', item: k }), `${has[k] ?? 0}/${b.max} · `); })}</ul>`
    : html`<div class="actions">
      <button ?disabled=${!troops.length} title=${troops.length ? '' : 'Selecciona antes tropas terrestres'} @click=${() => send('invade', { units: troops, country: id })}>Invadir</button>
      <button ?disabled=${!strike.length} title=${strike.length ? '' : 'Selecciona antes unidades con ataque a tierra'} @click=${() => send('attack', { units: strike, country: id })}>Bombardear</button></div>
      ${c.owner === -1 && !ally ? html`<h3>Diplomacia</h3><p class="dim">Actitud hacia ti: ${c.attitude}. Con ${RULES.allyAttitude} aceptan una alianza: aportan el 40 % de su producción, visión y bases.</p>${bar((c.attitude + 100) / 200)}
        <div class="actions"><button ?disabled=${wait > 0 || v.me.stock.money < aid} @click=${() => send('aid', { country: id })}>Enviar ayuda: ${aid}</button><button ?disabled=${wait > 0} @click=${() => send('pressure', { country: id })}>Presionar</button>${isCoop({ state: v } as never) ? nothing : html`<button title="Mejora poco a poco la relación, protege a tus agentes de la zona y cuenta cómo ven a tu rival" ?disabled=${!v.me.network.embassies.includes(id) && (v.me.stock.money < EMBASSY_COST || c.attitude < 0 || v.me.network.embassies.length >= MAX_EMBASSIES)} @click=${() => send('embassy', { country: id })}>${v.me.network.embassies.includes(id) ? 'Cerrar la embajada' : `Abrir embajada: ${EMBASSY_COST}`}</button>`}<button ?disabled=${c.attitude < RULES.allyAttitude || c.ally !== -1} @click=${() => send('ally', { country: id })}>Aliarse</button></div>
        ${wait > 0 ? html`<p class="dim">Próxima gestión en ${hoursText(wait)}.</p>` : nothing}${guardButton(v, id)}` : nothing}`}`;
}
const ownedList = (v: View) => { const list = Object.entries(v.countries).filter(([, c]) => c.owner === v.you || (c.owner === -1 && c.ally === v.you)); return html`<ul class="rows">${list.map(([id, c]) => html`<li><button @click=${() => { app.country = id; app.focusOn(nation[id]!.capital); app.render(); }}><b>${nation[id]!.name}</b><small>${c.owner === v.you ? (c.queue?.length ? `${c.queue.length} en producción` : 'sin producción') : 'aliado'}${c.unrest ? ` · descontento ${c.unrest} %` : ''}</small></button></li>`)}</ul>`; };

const ORDER: Record<string, string> = { move: 'en ruta', retreat: 'retirándose', attack: 'atacando', invade: 'invadiendo', blockade: 'bloqueando', board: 'embarcando' };
const trait = (id: string, k: number) => `${id === 'idol' ? number(k) : `${Math.round(k * 100)} %`} ${TRAITS[id]!.about}`;
function armyPanel(v: View): TemplateResult {
  const mine = Object.values(v.units).filter(u => u.owner === v.you), chosen = mine.filter(u => app.selected.has(u.id)), ids = chosen.map(u => u.id);
  const pick = (us: UnitView[], add: boolean) => { if (!add) app.selected.clear(); for (const u of us) app.selected.add(u.id); app.render(); };
  const movable = chosen.filter(u => !u.carrier && unitType(u.kind).domain !== 'static').map(u => u.id), one = chosen.length === 1 ? chosen[0]! : null, st = one && statsOf(v.me, one.kind, one.design);
  const same = chosen.length > 1 && chosen.every(u => u.kind === chosen[0]!.kind && u.design === chosen[0]!.design);
  const transports = chosen.filter(u => cargoOf(v, u.id).length).map(u => u.id), ships = chosen.filter(u => unitType(u.kind).domain === 'sea' && unitType(u.kind).attack.sea > 0).map(u => u.id);
  const missile = chosen.find(u => u.kind === 'ballistic' || u.kind === 'hypersonic' || u.kind === 'nuke'), drop = chosen.filter(u => u.kind === 'airlift' && cargoOf(v, u.id).some(x => x.kind === 'infantry')).map(u => u.id), sat = chosen.find(u => u.kind === 'satellite'), craft = chosen.find(u => ['lander', 'spaceMarines', 'colonyShip'].includes(u.kind));
  const status = (u: UnitView) => u.carrier ? 'a bordo' : u.fightingUntil > app.session!.gameTime ? 'en combate' : u.order ? `${ORDER[u.order.kind]}${u.route ? `, ${hoursText((u.route.times.at(-1)! - app.session!.gameTime) / HOUR)}` : ''}` : 'en espera';
  return html`<h2>Ejército</h2>
    ${chosen.length ? html`<div class="chosen"><p><b>${one ? unitName(v, one) : `${chosen.reduce((t, u) => t + u.size, 0)} unidades`}</b> <small>${one ? status(one) : ''}</small></p>
      ${one && st ? html`${bar(one.hp / (st.hp * one.size))}${supplyOf(one) < 100 ? html`<p class=${supplyOf(one) < 30 ? 'down' : 'dim'}>Suministros: ${supplyOf(one)} %${supplyOf(one) < 50 ? '. Pega con menos fuerza' : ''}</p>` : nothing}<p class="dim">${one.kind in UNITS && st.domain !== 'static' ? `Velocidad ${number(st.speed)} km/h · alcance ${number(st.range)} km` : unitType(one.kind).about}${st.fuel ? ` · autonomía ${number(one.fuel)} km` : ''}${st.capacity ? ` · carga ${cargoOf(v, one.id).reduce((t, u) => t + u.size, 0)} de ${st.capacity * one.size}` : ''}</p>` : nothing}
      <div class="actions">
        ${movable.length ? html`<button @click=${() => send('stop', { units: movable })}>Parar</button><button @click=${() => send('retreat', { units: movable })}>Retirada</button>` : nothing}
        ${same ? html`<button @click=${() => send('merge', { units: ids })}>Agrupar</button>` : nothing}
        ${one && one.size > 1 ? html`<button @click=${() => send('split', { units: ids })}>Dividir</button>` : nothing}
        ${transports.length ? html`<button @click=${() => send('unload', { units: transports })}>Desembarcar</button>` : nothing}
        ${sat ? html`<button @click=${() => send('launchSatellite', { unit: sat.id, inclination: 65 })}>Lanzar a órbita</button><button @click=${() => send('launchSatellite', { unit: sat.id, inclination: 97 })}>Órbita polar</button>` : nothing}
        ${drop.length ? html`<button @click=${() => { app.picking = { text: 'Elige dónde saltan los paracaidistas', body: 'earth', done: p => send('drop', { units: drop, ...p }) }; app.render(); }}>Saltar en paracaídas</button>` : nothing}
        ${missile ? html`<button class=${missile.kind === 'nuke' ? 'danger' : ''} @click=${() => { app.picking = { text: 'Elige el objetivo del misil', body: 'earth', done: p => send('launchMissile', { unit: missile.id, ...p }) }; app.render(); }}>Lanzar misil</button>` : nothing}
        ${craft ? html`<button @click=${() => { app.panel = 'space'; app.render(); }}>Elegir destino</button>` : nothing}
        <button @click=${() => { app.selected.clear(); app.render(); }}>Quitar selección</button></div>
      ${ships.length ? html`<label>Bloquear un estrecho<select @change=${(e: Event) => { const s = e.target as HTMLSelectElement; if (s.value) send('blockade', { units: ships, strait: s.value }); s.value = ''; }}><option value="">Elegir</option>${Object.entries(STRAITS).map(([k, s]) => html`<option value=${k}>${s.name}</option>`)}</select></label>` : nothing}
      ${movable.length ? html`<p class="dim">Clic derecho en el mapa para dar una orden.</p>` : nothing}</div>` : html`<p class="dim">Pulsa una unidad en el mapa o en la lista. Mayúsculas y arrastrar selecciona varias.</p>`}
    <ul class="rows">${mine.sort((a, b) => a.kind.localeCompare(b.kind)).map(u => html`<li><button aria-pressed=${app.selected.has(u.id)} @click=${(e: MouseEvent) => { if (e.shiftKey && app.selected.has(u.id)) { app.selected.delete(u.id); app.render(); } else pick([u], e.shiftKey || e.ctrlKey); }} @dblclick=${() => app.focusOn(u.pos)}><b>${unitName(v, u)}${rankOf(u) ? html` <span class="rank" title="Veteranía">${'▲'.repeat(rankOf(u))}</span>` : nothing}</b><small>${status(u)}</small>${bar(u.hp / (statsOf(v.me, u.kind, u.design).hp * u.size))}</button></li>`)}</ul>
    <h3>Generales ${v.me.generals.length} de ${MAX_GENERALS}</h3><ul class="rows">${v.me.generals.map(x => { const at = x.unit ? v.units[x.unit] : undefined, rest = x.restUntil - app.session!.gameTime; return html`<li><div><b>${x.name}</b><small>${TRAITS[x.trait]!.name}, nivel ${levelOf(x)}. ${trait(x.trait, traitPower(x))}</small><span class="inline">${rest > 0 ? `herido, vuelve en ${hoursText(rest / HOUR)}` : at ? html`${unitName(v, at)} <button @click=${() => { app.selected = new Set([at.id]); app.focusOn(at.pos); app.render(); }}>Ver</button><button @click=${() => send('assignGeneral', { general: x.id, unit: null })}>Retirar del mando</button>` : one ? html`<button @click=${() => send('assignGeneral', { general: x.id, unit: one.id })}>Dar el mando de ${unitName(v, one)}</button>` : 'Selecciona una unidad para darle el mando'}</span></div></li>`; })}</ul>
    ${v.me.generals.length < MAX_GENERALS ? html`<p class="dim">Mejoran a tus unidades en ${GENERAL_KM} km. Contratar cuesta ${number(generalCost(v.me).money)}.</p><div class="actions">${Object.entries(TRAITS).map(([id, t]) => html`<button data-step="general" title=${trait(id, t.base)} ?disabled=${!canAfford(v.me.stock, generalCost(v.me))} @click=${() => send('hireGeneral', { trait: id })}>${t.name}</button>`)}</div>` : nothing}
    <h3>Doctrina</h3><p class="dim">${v.me.doctrine ? html`<b>${DOCTRINES[v.me.doctrine.id]!.name}</b>: ${effects(DOCTRINES[v.me.doctrine.id]!.effects)}` : 'Sin elegir. La primera es gratis.'}</p>
    <ul class="shop">${Object.entries(DOCTRINES).filter(([id]) => id !== v.me.doctrine?.id).map(([id, d]) => html`<li><button ?disabled=${!!v.me.doctrine && v.me.stock.money < DOCTRINE_COST.money!} @click=${() => send('doctrine', { doctrine: id })}><b>${d.name}</b><span>${d.about}</span><small>${effects(d.effects)}${v.me.doctrine ? `. Cambiar cuesta ${DOCTRINE_COST.money}` : ''}</small></button></li>`)}</ul>
    ${v.me.techs.warhead || v.doom ? html`<h3>Reloj del juicio final</h3>${bar(v.doom / DOOM_LIMIT, 'warn')}<p class="dim">${v.doom} de ${DOOM_LIMIT} detonaciones. Al llegar al final perdéis los dos.</p>` : nothing}
    ${v.me.techs.warhead ? html`<label class="check"><input type="checkbox" .checked=${live(v.me.deadHand)} @change=${(e: Event) => send('deadHand', { on: (e.target as HTMLInputElement).checked })} /> Mano muerta: si detonan en tu territorio, responder con todo</label>` : nothing}`;
}

const lab = { a: '', b: '', name: '' };
function researchPanel(v: View): TemplateResult {
  const p = v.me, doing = p.research && (TECHS[p.research.id] ?? p.projects[p.research.id]);
  const done = Object.keys(p.techs).filter(isStudy), title = (id: string) => (TECHS[id] ?? p.projects[id])!.name;
  const preview = lab.a && lab.b ? projectFrom(p, lab.a, lab.b, 'x') : null;
  const select = (k: 'a' | 'b') => html`<select aria-label=${k === 'a' ? 'Primer estudio' : 'Segundo estudio'} @change=${(e: Event) => { lab[k] = (e.target as HTMLSelectElement).value; app.render(); }}><option value="">Elige un estudio terminado</option>${done.map(id => html`<option value=${id} ?selected=${lab[k] === id}>${title(id)}</option>`)}</select>`;
  return html`<h2>Estudios <small>${number(p.science)} de ciencia por hora</small></h2>
    ${doing ? html`<p>Investigando <b>${doing.name}</b>, ${hoursText((doing.cost - p.research!.done) / Math.max(1, p.science))} como mucho</p>${bar(p.research!.done / doing.cost)}` : html`<p class="dim">Ningún estudio en marcha. Elige uno.</p>`}
    ${p.researchQueue.length ? html`<p class="dim">Después: ${p.researchQueue.map(title).join(', ')}</p>` : nothing}
    <div class="tree">${(Object.keys(BRANCHES) as Branch[]).map(b => html`<section><h3>${BRANCHES[b]}</h3>${Object.entries(TECHS).filter(([, t]) => t.branch === b).map(([id, t]) => {
      const state = p.techs[id] ? 'done' : p.research?.id === id ? 'doing' : p.researchQueue.includes(id) ? 'queued' : t.needs.every(q => p.techs[q] || p.research?.id === q || p.researchQueue.includes(q)) ? 'ready' : 'locked';
      return html`<button class=${`tech ${state}`} ?disabled=${state === 'done' || state === 'locked'} @click=${() => send('research', { tech: id })}><b>${t.name}</b><span>${t.about}</span><small>${effects(t.effects)}</small><small>${state === 'done' ? 'Completado' : state === 'doing' ? 'En curso (pulsa para dejarlo)' : state === 'queued' ? 'En cola (pulsa para quitarlo)' : state === 'locked' ? `Requiere ${t.needs.filter(q => !p.techs[q]).map(q => TECHS[q]!.name).join(' y ')}` : `${t.cost} de ciencia`}</small></button>`; })}</section>`)}</div>
    <h2>Proyectos conjuntos</h2><p class="dim">Combina dos estudios terminados de ramas distintas para crear una tecnología nueva. Los proyectos también se pueden combinar.</p>
    <form class="project" @submit=${(e: Event) => { e.preventDefault(); send('project', { a: lab.a, b: lab.b, name: lab.name }); lab.a = lab.b = lab.name = ''; app.render(); }}>${select('a')}${select('b')}
      <input placeholder="Nombre del proyecto" maxlength="32" .value=${live(lab.name)} @input=${(e: Event) => { lab.name = (e.target as HTMLInputElement).value; app.render(); }} />
      <button ?disabled=${!preview || typeof preview === 'string' || !lab.name.trim()}>Iniciar</button>${preview ? html`<p class="dim">${typeof preview === 'string' ? preview : `${effects(preview.effects)}. Cuesta ${preview.cost} de ciencia.`}</p>` : nothing}</form>
    <ul class="rows">${Object.values(p.projects).map(x => html`<li><button ?disabled=${!!p.techs[x.id]} @click=${() => send('research', { tech: x.id })}><b>${x.name}</b><small>${p.techs[x.id] ? 'completado' : p.research?.id === x.id ? 'en curso' : p.researchQueue.includes(x.id) ? 'en cola' : `${x.cost} de ciencia`}</small><span>${effects(x.effects)}</span></button></li>`)}</ul>`;
}

const draft = { base: 'armor' as UnitKind, modules: new Set<string>(), name: '' };
function designPanel(v: View): TemplateResult {
  const t = unitType(draft.base), p = v.me, trial = { ...p, designs: { x: { id: 'x', name: '', base: draft.base, modules: [...draft.modules] } } }, was = statsOf(p, draft.base), now = statsOf(trial, draft.base, 'x');
  const row = (label: string, a: number, b: number, unit = '') => (a || b ? html`<dt>${label}</dt><dd class=${b > a ? 'up' : b < a ? 'down' : ''}>${number(b)}${unit}${b !== a ? html` <small>(antes ${number(a)})</small>` : nothing}</dd>` : nothing);
  return html`<h2>Laboratorio de diseño</h2><p class="dim">Parte de un modelo y añade hasta ${MAX_MODULES} módulos. Los estudios desbloquean módulos.</p>
    <form @submit=${(e: Event) => { e.preventDefault(); send('design', { base: draft.base, name: draft.name, modules: [...draft.modules] }); draft.name = ''; draft.modules.clear(); app.render(); }}>
      <label>Modelo base<select @change=${(e: Event) => { draft.base = (e.target as HTMLSelectElement).value as UnitKind; draft.modules.clear(); app.render(); }}>${(Object.keys(UNITS) as UnitKind[]).filter(k => unitType(k).domain !== 'static').map(k => html`<option value=${k} ?selected=${k === draft.base}>${unitType(k).name}</option>`)}</select></label>
      <ul class="shop">${Object.entries(MODULES).filter(([, m]) => m.domains.includes(t.domain) && (!m.capacity || t.capacity)).map(([id, m]) => { const locked = !p.techs[m.tech]; return html`<li class=${locked ? 'locked' : ''}><button type="button" aria-pressed=${draft.modules.has(id)} ?disabled=${locked || (!draft.modules.has(id) && draft.modules.size >= MAX_MODULES)} @click=${() => { if (!draft.modules.delete(id)) draft.modules.add(id); app.render(); }}><b>${m.name}</b><span>${m.about}</span><small>${locked ? `Requiere estudiar ${TECHS[m.tech]!.name}` : `+${costText(m.cost)}`}</small></button></li>`; })}</ul>
      <dl>${row('Resistencia', was.hp, now.hp)}${row('Ataque a tierra', was.attack.land, now.attack.land)}${row('Ataque aéreo', was.attack.air, now.attack.air)}${row('Ataque naval', was.attack.sea, now.attack.sea)}${row('Velocidad', was.speed, now.speed, ' km/h')}${row('Alcance', was.range, now.range, ' km')}${row('Detección', was.vision, now.vision, ' km')}${row('Autonomía', was.fuel, now.fuel, ' km')}${row('Carga', was.capacity, now.capacity)}${now.stealth ? html`<dt>Sigilo</dt><dd class="up">sí</dd>` : nothing}<dt>Coste</dt><dd>${costText(designCost(draft.base, [...draft.modules]))}</dd></dl>
      <label>Nombre<input maxlength="24" .value=${live(draft.name)} @input=${(e: Event) => { draft.name = (e.target as HTMLInputElement).value; app.render(); }} /></label>
      <button class="primary" ?disabled=${!draft.name.trim() || !draft.modules.size}>Guardar diseño</button></form>
    <ul class="rows">${Object.values(p.designs).map(d => html`<li><div><b>${d.name}</b><small>${unitType(d.base).name}</small><span>${d.modules.map(m => MODULES[m]!.name).join(', ')}</span></div></li>`)}</ul>`;
}

/** Grupo del atlas abierto. */
let atlas: keyof typeof GROUPS = 'moon';
const STEPS = ['Sin explorar', 'Explorado: falta llegar', 'Falta el objetivo', 'Completada'];

function spacePanel(v: View): TemplateResult {
  const mine = Object.values(v.units).filter(u => u.owner === v.you && CRAFT[u.kind]), kinds = [...new Set(mine.map(u => u.kind))];
  const now = app.session!.gameTime, sats = Object.values(v.satellites).filter(s => s.owner === v.you), ready = sats.filter(s => s.scanReadyAt <= now).length;
  const own = (id: string) => Object.values(v.sites).filter(s => s.body === id), finished = Object.values(v.me.campaign).filter(x => x >= 3).length, total = Object.values(BODIES).filter(b => b.expedition).length;
  return html`<h2>Espacio</h2>
    <h3>Satélites</h3><p class="dim">${sats.length ? `${sats.length} en órbita, ${ready} listos para escanear.` : 'Ninguno. Investiga lanzadores orbitales, construye un puerto espacial y después un satélite.'}</p>
    ${sats.length ? html`<button ?disabled=${!ready || v.me.stock.energy < 30} @click=${() => { app.picking = { text: 'Elige la zona que quieres escanear', body: 'earth', done: p => send('scan', p) }; app.render(); }}>Escanear una zona: 30 de energía</button>` : nothing}
    <h3>Naves en tierra</h3><p class=${kinds.length ? '' : 'dim'}>${kinds.length ? kinds.map(k => `${mine.filter(u => u.kind === k).length} × ${unitType(k).name}`).join(', ') : 'Ninguna. Se construyen en un puerto espacial.'}</p>
    ${signal(v)}${missions(v)}${logbook(v)}
    ${v.me.techs.orbital ? frontier(v) : nothing}
    <h3>Atlas</h3><p class="dim">Expediciones completadas: ${finished} de ${total}. Cada una da una mejora permanente.</p>
    <div class="atlas" role="group" aria-label="Zona del sistema solar">${(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map(g => { const n = Object.entries(BODIES).filter(([id, b]) => b.group === g && own(id).some(s => s.owner === v.you)).length; return html`<button aria-pressed=${atlas === g} @click=${() => { atlas = g; app.render(); const first = Object.keys(BODIES).find(id => BODIES[id]!.group === g && hasView(id)); if (first) app.focusBody(first); else if (g === 'orbit') app.focusBody('earth'); }}>${GROUPS[g]}${n ? html` <small>${n}</small>` : nothing}</button>`; })}</div>
    <ul class="bodies">${Object.entries(BODIES).filter(([, b]) => b.group === atlas).map(([id]) => world(v, id, mine, kinds))}</ul>`;
}

/** Ficha de un mundo: expedición, bases y lo que se puede enviar ahora mismo. */
function world(v: View, id: string, mine: View['units'][string][], kinds: UnitKind[]): TemplateResult {
  const b = BODIES[id]!, now = app.session!.gameTime, sites = Object.values(v.sites).filter(s => s.body === id), step = v.me.campaign[id] ?? 0, e = b.expedition, home = sites.find(s => s.owner === v.you);
  const go = (kind: UnitKind, extra: Record<string, unknown>) => send('mission', { unit: (mine.find(u => u.kind === kind && app.selected.has(u.id)) ?? mine.find(u => u.kind === kind))!.id, body: id, ...extra });
  const launch = (kind: UnitKind) => {
    if (b.kind !== 'moon') { go(kind, { lat: 0, lon: 0 }); return; }
    if (kind === 'probe') { go(kind, { lat: 0, lon: 0 }); return; }
    app.focusBody('moon'); app.picking = { text: 'Elige dónde aterrizar en la Luna', body: 'moon', done: p => go(kind, p) }; app.render();
  };
  const offers = kinds.filter(k => k !== 'spaceMarines' && !whyNot(v.me, k, id) && !(k !== 'probe' && k !== 'miner' && k !== 'capsule' && b.kind !== 'moon' && home));
  const reinforce = kinds.filter(k => ['lander', 'colonyShip', 'spaceMarines'].includes(k) && !whyNot(v.me, k, id)), marines = kinds.includes('spaceMarines') && !whyNot(v.me, 'spaceMarines', id);
  return html`<li><div class="title"><div><b>${b.name}</b> <small>${b.lightYears ? `${b.lightYears.toLocaleString('es-ES')} años luz, ` : ''}${hoursText(travelHours(id, now, effectOf(v.me, 'spaceSpeed')))} de viaje</small></div>${hasView(id) ? html`<button @click=${() => app.focusBody(id)}>Ver</button>` : nothing}</div>
    <p class="dim">${b.about} ${b.output ? `Una base produce ${RESOURCES[b.yields].name.toLowerCase()}.` : ''} ${b.cargo ? `Cargamento: ${costText(b.cargo)}.` : ''}</p>
    ${e ? html`<p class=${step >= 3 ? 'good' : ''}><small>Expedición: ${STEPS[step]}</small>${step >= 3 ? html`<br /><b>${e.discovery}</b>. ${e.find}` : step === 2 ? html`<br />${e.goal}.` : nothing}</p>${step < 3 ? bar(step / 3) : nothing}` : nothing}
    ${sites.map(s => html`<div class="site"><p><b style=${`color:${colorOf(v, s.owner)}`}>${s.name}</b> <small>resistencia ${number(s.hp)}${s.modules.defense ? ` + ${s.modules.defense} baterías` : ''}${s.crew ? `, ${s.crew} astronautas` : ''}</small></p>${colony(v, s)}${siteHelm(v, s)}
      ${s.owner === v.you ? html`<div class="actions">${s.modules.driver ? html`<button class="danger" ?disabled=${now < (s.firedAt ?? 0) + DRIVER_COOLDOWN_H * HOUR || !canAfford(v.me.stock, DRIVER_SHOT)} title=${costText(DRIVER_SHOT)} @click=${() => { app.focusBody('earth'); app.picking = { text: 'Elige dónde cae el proyectil lunar', body: 'earth', done: p => send('driverFire', { site: s.id, ...p }) }; app.render(); }}>Disparar a la Tierra</button>` : nothing}${(Object.keys(SITE_MODULES) as SiteModuleKind[]).filter(k => k !== 'driver' || (b.kind === 'moon' && v.me.techs.superconductors)).map(k => html`<button title=${`${SITE_MODULES[k].about} ${costText(SITE_MODULES[k].cost)}`} ?disabled=${!canAfford(v.me.stock, SITE_MODULES[k].cost)} @click=${() => send('siteBuild', { site: s.id, module: k })}>${SITE_MODULES[k].name} ${s.modules[k]}/${SITE_MODULES[k].max}</button>`)}${reinforce.slice(0, 1).map(k => html`<button @click=${() => go(k, { site: s.id })}>Reforzar</button>`)}${s.crew ? html`<button title="Más tiempo en órbita da más ciencia, hasta 240 por pareja" @click=${() => send('crewReturn')}>Traer a la tripulación</button>` : nothing}</div>${queue(s.queue, v)}` : marines ? html`<button @click=${() => go('spaceMarines', { site: s.id })}>Asaltar</button>` : nothing}</div>`)}
    ${offers.length ? html`<div class="actions">${offers.map(k => html`<button class="primary" @click=${() => launch(k)}>${CRAFT[k]!.action}</button>`)}</div>` : !v.me.techs[b.tech] && !sites.length ? html`<small>Para instalarse: estudiar ${TECHS[b.tech]!.name}</small>` : nothing}</li>`;
}

const gift = { resource: 'money' as Resource, amount: 500 };
function defensePanel(v: View): TemplateResult {
  const now = app.session!.gameTime, coop = isCoop({ state: v } as never), arms = Object.values(v.units).filter(u => u.owner === v.you && DEFENDERS[u.kind]), by = (k: UnitKind) => arms.filter(u => u.kind === k);
  const given = v.sentinel.given, mineGiven = given[v.you], built = v.sentinel.done >= SENTINEL_STEPS, soon = v.storm && now < v.storm.from;
  return html`<h2>Defensa planetaria</h2>
    ${coop ? html`<p>Integridad de la Tierra: ${v.integrity} %</p>${bar(v.integrity / 100, v.integrity < 40 ? 'warn' : '')}<p class="dim">Oleada ${v.wave}${Number.isFinite(wavesOf(v)) ? ` de ${wavesOf(v)}` : ', sin fin'}${v.wave < wavesOf(v) ? `. La siguiente, en ${hoursText(v.nextThreat)}` : ''}.</p>` : nothing}
    ${v.storm ? html`<div class="alert"><b>${soon ? `Tormenta solar en ${hoursText((v.storm.from - now) / HOUR)}` : 'Tormenta solar en curso'}</b><p class="dim">En modo seguro produces un 30 % menos hasta que pase. Sin él puedes perder satélites y la mitad de la energía.</p>${soon ? html`<button aria-pressed=${v.me.shelter} @click=${() => send('shelter', { on: !v.me.shelter })}>${v.me.shelter ? 'Modo seguro activado' : 'Activar modo seguro'}</button>` : nothing}</div>` : nothing}
    <h3>Amenazas</h3>${v.threats.length ? html`<ul class="bodies">${v.threats.map(t => { const left = hoursLeft(t as never, now), rock = t.kind === 'asteroid', where = Object.values(nation).find(n => n.id === t.target.country)!.name, coming = t.incoming.length; return html`<li><div class="title"><div><b>${t.name}</b> <small>${rock ? `impacto en ${hoursText(left)}` : `hacia ${where}`}</small></div><button @click=${() => app.focusOn(t)}>Ver</button></div>
      ${bar(t.hp / t.maxHp, 'warn')}<p class="dim">${rock ? `Arrasará ${number(blastKm(t.size))} km alrededor.` : 'Los cazas, la antiaérea y la defensa aérea pueden derribarlo.'}${coming ? ` ${coming} ${coming > 1 ? 'armas' : 'arma'} en camino.` : ''}</p>${bossInfo(v, t)}${rockInfo(v, t)}
      <div class="actions">${(Object.keys(DEFENDERS) as UnitKind[]).filter(k => by(k).length).map(k => html`<button class=${k === 'impactor' ? 'primary' : ''} @click=${() => send('deflect', { unit: by(k)[0]!.id, threat: t.id })}>${unitType(k).name} (${by(k).length})</button>`)}${rock && by('impactor').length ? html`<button title="Mueve el punto de impacto hacia donde elijas" @click=${() => { app.focusOn(t); app.picking = { text: `Elige hacia dónde empujar ${t.name}`, body: 'earth', done: p => send('deflect', { unit: by('impactor')[0]!.id, threat: t.id, push: true, ...p }) }; app.render(); }}>Desviar</button>` : nothing}</div></li>`; })}</ul>` : html`<p class="dim">Nada a la vista. ${coop ? '' : 'Con satélites, estación o bases espaciales verás los asteroides 48 horas antes; sin ellos, solo 14.'}</p>`}
    ${arms.length ? nothing : html`<p class="dim">${v.me.techs.planetaryDefense ? 'No tienes impactadores. Se construyen en un puerto espacial.' : 'Estudia defensa planetaria para construir impactadores.'}</p>`}
    ${teamPanel(v)}${perils(v)}
    <h3>Escudo Centinela</h3>${built ? html`<p class="good">En funcionamiento: desgasta todo lo que se acerca a la Tierra.</p>` : html`<p class="dim">Protege a los dos por igual, lo pague quien lo pague. El mundo lo agradece a quien más aporta.</p>`}${bar(v.sentinel.done / SENTINEL_STEPS)}<p>Tú ${mineGiven}, ${v.rival?.name ?? 'rival'} ${v.sentinel.done - mineGiven}, de ${SENTINEL_STEPS}</p>
    ${built ? nothing : html`<button ?disabled=${!canAfford(v.me.stock, SENTINEL_COST)} title=${costText(SENTINEL_COST)} @click=${() => send('contribute')}>Aportar: ${costText(SENTINEL_COST)}</button>`}
    <h3>Enviar recursos</h3><form class="send" @submit=${(e: Event) => { e.preventDefault(); send('gift', { ...gift }); }}><select aria-label="Recurso" @change=${(e: Event) => { gift.resource = (e.target as HTMLSelectElement).value as Resource; }}>${(Object.keys(RESOURCES) as Resource[]).map(r => html`<option value=${r} ?selected=${gift.resource === r}>${RESOURCES[r].name}</option>`)}</select><input aria-label="Cantidad" type="number" min="1" .value=${live(String(gift.amount))} @change=${(e: Event) => { gift.amount = Number((e.target as HTMLInputElement).value); }} /><button>Enviar</button></form>`;
}

let surrendering = false;
function matchPanel(v: View): TemplateResult {
  const mode = modeOf(v), share = (p: { name: string; color: string; productionShare: number; capitalHold: number; score: number }) => html`<p><b style=${`color:${p.color}`}>${p.name}</b> <small>${(p.productionShare * 100).toFixed(1).replace('.', ',')} % de la producción mundial</small></p>${mode.share ? bar(p.productionShare / mode.share) : nothing}${mode.points ? html`<p>${number(p.score)} de ${number(mode.points.target)} ${mode.points.label}</p>${bar(p.score / mode.points.target)}` : nothing}${p.capitalHold && mode.hold ? html`<p>Capital enemiga: ${hoursText(p.capitalHold)} de ${mode.hold} h</p>${bar(p.capitalHold / mode.hold, 'warn')}` : nothing}`;
  return html`<h2>${mode.name}</h2><p>${mode.goal}</p><details class="howto"><summary>Cómo se juega y cómo se gana</summary>${guideCard(v.mode, v.robots.some(Boolean))}</details>${arenaPanel(v)}${mode.war === 'tension' ? html`<p>Tensión mundial: ${v.tension} de 100</p>${bar(v.tension / 100, 'warn')}` : nothing}
    <p class="dim">Partida ${v.code}. Se guarda sola. Para seguir otro día, entrad los dos con este código desde el mismo navegador.</p>
    ${share(v.me)}${v.rival ? share(v.rival) : nothing}
    ${v.mode === 'keys' ? html`<h3>Las siete llaves</h3><ul class="rows">${Object.entries(KEYS).map(([id, t]) => { const o = v.countries[id]!.owner; return html`<li><button @click=${() => { app.country = id; app.focusOn(nation[id]!.capital); }}><b>${t}</b><small>${nation[id]!.name}, ${o === -1 ? 'libre' : html`<b style=${`color:${colorOf(v, o)}`}>${nameOf(v, o)}</b>`}</small></button></li>`; })}</ul>` : nothing}
    <h3>Hitos espaciales</h3><ul class="milestones">${Object.entries(MILESTONES).map(([id, m]) => { const mine = v.me.milestones[id], theirs = v.rival?.milestones[id]; return html`<li class=${mine !== undefined ? 'good' : ''} title=${m.about}><b>${m.name}</b> <small>${m.points} puntos${mine !== undefined ? ', logrado' : ''}${theirs !== undefined ? html`, <span style=${`color:${v.rival!.color}`}>${v.rival!.name} también</span>` : nothing}</small></li>`; })}</ul>
    <h3>Avisos</h3><ul class="events">${[...v.events].reverse().map(e => html`<li class=${e.level}>${e.lat === undefined ? html`<span>${e.text}</span>` : html`<button @click=${() => app.focusOn({ lat: e.lat!, lon: e.lon! })}>${e.text}</button>`}</li>`)}</ul>
    ${surrendering ? html`<p>La victoria será de ${v.rival?.name}.</p><div class="actions"><button class="danger" @click=${() => { surrendering = false; send('surrender'); }}>Rendirme</button><button @click=${() => { surrendering = false; app.render(); }}>Seguir luchando</button></div>` : html`<button @click=${() => { surrendering = true; app.render(); }}>Rendirse</button>`}`;
}

const PANELS: [Panel, string, (v: View) => TemplateResult][] = [['country', 'Países', countryPanel], ['army', 'Ejército', armyPanel], ['research', 'Estudios', researchPanel], ['design', 'Diseño', designPanel], ['economy', 'Economía', economyPanel], ['trade', 'Negocios', tradePanel], ['space', 'Espacio', spacePanel], ['defense', 'Amenazas', defensePanel], ['world', 'Mundo', worldPanel], ['planet', 'Planeta', planetPanel], ['spies', 'Inteligencia', spyPanel], ['mind', 'Análisis', mindPanel], ['match', 'Partida', matchPanel]];
const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/** Marcador del modo de juego, siempre a la vista. */
function score(v: View): TemplateResult | typeof nothing {
  const mode = modeOf(v), r = v.rival, hours = mode.limit ? mode.limit - (app.session!.gameTime - v.startedAt) / HOUR : 0;
  const pair = (a: string, b: string, label: string) => html`<button class="score" title=${mode.goal} @click=${() => { app.panel = 'match'; app.render(); }}><span><b style=${`color:${v.me.color}`}>${a}</b> · <b style=${`color:${r?.color}`}>${b}</b></span><small>${label}</small></button>`;
  if (mode.war === 'never') return html`<button class="score" title=${mode.goal} @click=${() => { app.panel = 'defense'; app.render(); }}><b class=${v.integrity < 40 ? 'down' : ''}>${v.integrity} %</b><small>oleada ${v.wave}${Number.isFinite(wavesOf(v)) ? ` de ${wavesOf(v)}` : ''}</small></button>`;
  if (v.arena.eye) return pair(number(v.me.score * 10), number((r?.score ?? 0) * 10), `ojo de ${number(v.arena.eye.radius)} km, quedan ${hoursText(EYE.hours - (app.session!.gameTime - v.startedAt) / HOUR)}`);
  if (v.mode === 'tour') return pair(number(v.me.score), number(r?.score ?? 0), 'continentes de 6');
  if (v.arena.hideout) return html`<button class="score" title=${mode.goal} @click=${() => { app.panel = 'match'; app.render(); }}><b>${nation[v.arena.hideout]!.name}</b><small>tu escondite · ${v.arena.file.clues.length} ${v.arena.file.clues.length === 1 ? 'pista' : 'pistas'}</small></button>`;
  if (mode.points) return pair(number(v.me.score), number(r?.score ?? 0), v.mode === 'coldwar' ? `tensión ${v.tension}` : v.mode === 'empire' ? `libres de 6, quedan ${hoursText(hours)}` : `a ${mode.points.target}`);
  const pc = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} %`;
  return pair(pc(v.me.productionShare), pc(r?.productionShare ?? 0), mode.limit ? `quedan ${hoursText(hours)}` : 'producción');
}

/** Mando de las partidas por turnos. */
function turnBar(v: View): TemplateResult {
  const t = v.turn!, foe = (1 - v.you) as 0 | 1, mine = t.ready[v.you];
  if (t.left > 0) return html`<div class="turn"><b>Turno ${t.n}</b><span>en marcha</span></div>`;
  return html`<div class="turn"><button class=${mine ? '' : 'primary'} aria-pressed=${mine} @click=${() => send('endTurn', { on: !mine })}>${mine ? 'Esperando al rival' : `Terminar turno ${t.n + 1}`}</button><span class=${t.wait < 20 ? 'down' : ''}>${t.ready[foe] ? 'rival listo, ' : ''}${Math.floor(t.wait / 60)}:${String(t.wait % 60).padStart(2, '0')}</span></div>`;
}

/** Consejos del Estado Mayor; ocupan el hueco del panel cuando está cerrado. */
let quiet = localStorage.getItem('worldwar.quiet') === '1';
registerPanels(PANELS);
function staff(v: View): TemplateResult | typeof nothing {
  const list = advice(v);
  return list.length ? html`<aside class="staff" aria-label="Estado Mayor"><header><b>Estado Mayor</b><button aria-label="Ocultar consejos" @click=${() => { quiet = true; localStorage.setItem('worldwar.quiet', '1'); app.render(); }}>Ocultar</button></header><ul>${list.map(a => html`<li><span>${a.text}</span><button @click=${a.run}>${a.go}</button></li>`)}</ul></aside>` : nothing;
}

/** Quién dirige de verdad ese país, cuando no es una persona. */
const pilot = (v: View, s: 0 | 1) => v.minds[s] ? html`<button class="pilot" title="Ver sus decisiones" @click=${() => { app.panel = 'mind'; app.render(); }}>${v.minds[s]!.label === (s === v.you ? v.me : v.rival)?.name ? 'IA' : `IA ${v.minds[s]!.label}`}</button>` : nothing;

function hud(v: View): TemplateResult {
  const seen = tabs(v), panel = PANELS.find(p => p[0] === app.panel), speed = (n: number) => (n === 0 ? 'Pausa' : `×${n}`), rivalVote = v.rival?.speedVote;
  return html`<header class="top">
      <div class="side">${flagCanvas(v.me.flag, 'tiny')}<b style=${`color:${v.me.color}`}>${v.me.name}</b>${pilot(v, v.you)}</div>
      <dl class="stock">${(Object.keys(RESOURCES) as Resource[]).map(r => html`<div><dt>${RESOURCES[r].name}</dt><dd>${number(v.me.stock[r])} <small class=${v.me.income[r] < 0 ? 'down' : ''}>${v.me.income[r] < 0 ? '−' : '+'}${Math.abs(v.me.income[r]) < 10 ? Math.abs(v.me.income[r]).toFixed(1).replace('.', ',') : number(Math.abs(v.me.income[r]))}</small></dd></div>`)}</dl>
      ${score(v)}<div class="time"><b id="clock">${date.format(app.session!.gameTime)}</b>${v.turn ? turnBar(v) : html`<div class="speeds" role="group" aria-label="Velocidad">${RULES.speeds.map(n => html`<button aria-pressed=${v.speed === n} class=${v.me.speedVote === n && v.speed !== n ? 'voted' : rivalVote === n && v.speed !== n ? 'asked' : ''} title=${rivalVote === n && v.speed !== n ? `${v.rival!.name} propone ${speed(n)}` : 'Cambia cuando los dos elegís lo mismo'} @click=${() => send('speed', { speed: n })}>${speed(n)}</button>`)}</div>`}</div>
      ${v.rival ? html`<div class="side">${flagCanvas(v.rival.flag, 'tiny')}<b style=${`color:${v.rival.color}`}>${v.rival.name}</b>${v.rival.connected ? nothing : html`<small>desconectado</small>`}${pilot(v, (1 - v.you) as 0 | 1)}</div>` : nothing}
    </header>
    <nav class="tabsbar">${PANELS.filter(p => !seen || seen.has(p[0])).map(([id, t]) => html`<button data-tab=${id} aria-pressed=${app.panel === id} @click=${() => { app.panel = app.panel === id ? null : id; app.render(); }}>${t}${id === 'defense' && v.threats.length + Number(!!v.storm) ? html` <small class="count">${v.threats.length + Number(!!v.storm)}</small>` : nothing}</button>`)}${moreTabs(seen ? PANELS.length - seen.size : 0)}</nav>
    ${panel ? html`<aside class=${`panel ${panel[0]}`}>${aboutCard(panel[0])}${panel[2](v)}</aside>` : nothing}
    ${app.panel ? nothing : html`<div class="left">${guide(v)}${quiet ? nothing : staff(v)}</div>`}${finder(v)}${doomCard(v)}${vaultCard(v) === nothing ? dilemma(v) : vaultCard(v)}${phone(v)}${helpBox()}${helm(v)}${newsCard()}
    <div class="view"><button @click=${() => app.focusOn(nation[v.me.home]!.capital)}>Mi capital</button><button @click=${() => app.focusBody('earth')}>Tierra</button><button @click=${() => app.focusBody('moon')}>Luna</button><button @click=${() => app.focusBody('system')}>Sistema solar</button><button @click=${() => toggleFinder()}>Buscar</button><button @click=${toggleHelp}>Ayuda y ajustes</button><button @click=${togglePhoto}>Cámara</button><button @click=${openObservatory}>Observatorio</button>${quiet ? html`<button @click=${() => { quiet = false; localStorage.removeItem('worldwar.quiet'); app.panel = null; app.render(); }}>Consejos</button>` : nothing}<span id="altitude"></span></div>
    <div id="stats"></div>`;
}

function assault(v: View): TemplateResult {
  const t = v.tactical!, attack = t.attacker === v.you, where = t.site ? v.sites[t.site]?.name ?? 'la base lunar' : nation[t.country]!.capital.name, left = Math.max(0, t.limit - t.elapsed), held = t.points.filter(p => p.owner === t.attacker).length;
  return html`<header class="assault"><h2>${attack ? 'Asalto a' : 'Defensa de'} ${where}${t.night ? ', de noche' : ''}${t.rain ? ', bajo la lluvia' : ''}</h2>
      ${t.winner === null ? html`<p>${t.goal === 'palace' ? html`${attack ? 'Toma el Palacio de Gobierno y aguanta' : 'Que no aguanten en el Palacio de Gobierno'}: ${Math.floor(t.hold)} de ${HOLD_SECONDS} segundos` : t.goal === 'vip' ? html`${attack ? 'Libera a la persona retenida en el palacio y sácala por el lado izquierdo' : 'Que no saquen de la ciudad a la persona retenida'}` : html`${attack ? 'Toma los tres puntos' : 'Resiste hasta que acabe el tiempo'}: ${held} de 3 tomados`}, quedan ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</p>
      <div class="actions">${t.points.map(p => html`<button @click=${() => app.assaultPoint(p.x, p.y)}>Ir a ${p.name}</button>`)}</div>
      <div class="actions">${(Object.keys(SUPPORT) as Support[]).filter(k => k !== 'heli' || !t.moon).map(k => { const wait = Math.ceil(t.ready[v.you][k] - t.elapsed); return html`<button ?disabled=${wait > 0 || (k === 'heli' && !t.drops[v.you])} aria-pressed=${app.aim() === k} @click=${() => { app.aim(app.aim() === k ? null : k); app.render(); }}>${SUPPORT[k].name}${k === 'heli' ? ` (${t.drops[v.you]})` : ''}${wait > 0 ? ` en ${wait} s` : ''}</button>`; })}</div>` : html`<p><b>${t.winner === v.you ? 'Has ganado el combate' : 'Has perdido el combate'}</b></p>`}</header>
    <div class="picking hint">Pulsa un pelotón para elegirlo, o mayúsculas y arrastra. Clic derecho para enviarlo. Sin selección, la orden es para todos. La artillería daña también a los tuyos y derriba ${t.moon ? 'cúpulas' : 'edificios'}.</div>`;
}

let startGame: (code: string, name: string) => Promise<void> = async () => {};
const root = document.querySelector<HTMLElement>('#ui')!;
function draw(): void {
  const v = app.view, now = performance.now();
  app.toasts = app.toasts.filter(t => t.until > now);
  document.body.dataset.phase = v?.tactical ? 'tactical' : (v?.phase ?? 'welcome');
  if (bare() && !v?.tactical && v?.phase !== 'ended') { render(bareBar(), root); return; }
  render(html`${!v ? welcome(startGame) : v.phase === 'lobby' ? lobby(v) : v.phase === 'ended' ? ended(v) : v.tactical ? assault(v) : hud(v)}
    ${v && app.session && !app.session.online ? html`<div class="offline" role="status">Conexión perdida. Reintentando…</div>` : v?.phase === 'playing' && v.rival && !v.rival.connected && v.speed === 0 && !v.tactical ? html`<div class="offline" role="status">En pausa: ${v.rival.name} se ha desconectado. Tras un minuto puedes seguir eligiendo una velocidad.</div>` : nothing}
    ${app.picking ? html`<div class="picking" role="status">${app.picking.text} <button @click=${() => { app.picking = null; app.render(); }}>Cancelar</button></div>` : nothing}
    ${app.menu ? html`<menu style=${`left:${Math.min(app.menu.x, innerWidth - 240)}px;top:${Math.min(app.menu.y, innerHeight - 40 * app.menu.items.length - 16)}px`}>${app.menu.items.map(i => html`<li><button @click=${() => { app.menu = null; i.run(); app.render(); }}>${i.label}</button></li>`)}</menu>` : nothing}
    <div class="toasts" aria-live="polite">${app.toasts.map(t => html`<button class=${t.level} @click=${() => { if (t.lat !== undefined) app.focusOn({ lat: t.lat, lon: t.lon! }); app.toasts = app.toasts.filter(x => x !== t); app.render(); }}>${t.text}</button>`)}</div>`, root);
}

let queued = false;
export function startUi(join: typeof startGame): void {
  startGame = join;
  // Muchas llamadas por segundo, un solo repintado por fotograma
  app.render = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };
  let lastEvent = -1, lastCall = -1;
  const watch = () => {
    const v = app.view;
    if (v) for (const e of v.events) if (e.id > lastEvent) { if (lastEvent !== -1) { toast(e.text, e.level, e); forEvent(e.text, e.level); if (grave(v, e)) { send('speed', { speed: 0 }); toast('En pausa para que puedas responder. Se cambia en «Ayuda y ajustes».'); } } }
    if (v) { for (const c of v.calls) if (c.id > lastCall && c.from !== v.you && lastCall !== -1) { toast(`${nameOf(v, c.from)}: ${c.text}`, 'info'); sound('call'); } lastCall = Math.max(0, ...v.calls.map(c => c.id)); }
    if (v) lastEvent = Math.max(0, ...v.events.map(e => e.id));
    for (const id of app.selected) if (v && !v.units[id]) app.selected.delete(id);
    app.render();
  };
  root.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) sound('click'); });
  setInterval(watch, 250);
  draw();
}
