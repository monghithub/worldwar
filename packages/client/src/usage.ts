import { html, nothing, type TemplateResult } from 'lit-html';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { app } from './app.ts';
import { watching } from './lab.ts';
import { usageReport, usageUrl, type Report } from './net.ts';

/** Lo que este navegador apunta mientras se juega. El servidor lo valida y añade órdenes y rechazos (packages/server/src/usage.ts). */
const REPORT_S = 30;
let panels: Record<string, [opens: number, seconds: number]> = {}, last = '', frames: number[] = [], seconds = 0, flush = () => {};
const device = () => (!matchMedia('(pointer: coarse)').matches ? 'desktop' : Math.min(screen.width, screen.height) < 600 ? 'mobile' : 'tablet');

export function watchUsage(engine: AbstractEngine): void {
  flush = () => {
    if (!seconds) return;
    app.session?.usage({ device: device(), engine: engine.isWebGPU ? 'WebGPU' : 'WebGL2', fps: frames.length ? frames.reduce((a, b) => a + b, 0) / frames.length : 0, last, panels });
    panels = {}; frames = []; seconds = 0;
  };
  setInterval(() => {
    const v = app.view;
    if (v?.phase !== 'playing') { flush(); last = ''; return; }
    if (document.hidden || watching()) return;
    const now = v.tactical ? 'assault' : app.panel ?? 'map', p = (panels[now] ??= [0, 0]);
    if (now !== last) { p[0]++; last = now; }
    p[1]++; frames.push(engine.getFps());
    if (++seconds >= REPORT_S) flush();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}

export const usageNotice = (): TemplateResult => html`<details class="notice"><summary>Esta partida apunta datos de uso para mejorar el juego</summary>
  <p><b>Se guarda:</b> cuánto dura, qué paneles se abren, qué tipos de orden se dan o se rechazan, pausas, cortes, fluidez, tipo de dispositivo y la encuesta del final, si la contestas.</p>
  <p><b>No se guarda ahí:</b> tu nombre, tu correo, tu IP, tu país, el código de la partida ni los mensajes. Se borra a los 90 días y solo lo ve quien administra el juego.</p></details>`;

// ───────── Encuesta ─────────
const ASK = [
  { id: 'clear', text: '¿Has entendido qué tenías que hacer?', options: ['Nada', 'Poco', 'A medias', 'Bastante', 'Todo'] },
  { id: 'hard', text: '¿Cómo ha sido de difícil?', options: ['Muy fácil', 'Fácil', 'Justa', 'Difícil', 'Muy difícil'] },
  { id: 'length', text: '¿Y la duración?', options: ['Corta', 'Bien', 'Larga'] },
  { id: 'again', text: '¿Jugarías otra?', options: ['No', 'Quizá', 'Sí'] },
] as const;
const answers: Record<string, number> = {}; let sent = false;
export function survey(): TemplateResult | typeof nothing {
  const v = app.view!;
  if (v.minds[v.you]) return nothing;
  if (sent) return html`<p class="good" role="status">Gracias. Tus respuestas están guardadas, sin tu nombre.</p>`;
  return html`<section class="survey"><h2>Cuatro preguntas rápidas</h2>${ASK.map(q => html`<div role="radiogroup" aria-label=${q.text}><span>${q.text}</span><div>${q.options.map((o, i) => html`<button role="radio" aria-checked=${answers[q.id] === i + 1} @click=${() => { answers[q.id] = i + 1; app.render(); }}>${o}</button>`)}</div></div>`)}
    <button class="primary" ?disabled=${ASK.some(q => !answers[q.id])} @click=${() => { flush(); if (app.session?.usage({ survey: { ...answers } })) sent = true; else app.session?.onError('Sin conexión: vuelve a intentarlo'); app.render(); }}>Enviar respuestas</button></section>`;
}

// ───────── Informe ─────────
const st = { open: false, error: '', data: null as Report | null };
export const reading = () => st.open;
export const closeReport = () => { st.open = false; app.render(); };
export function openReport(): void { st.open = true; st.error = ''; app.render(); usageReport().then(d => { st.data = d; }, e => { st.error = e instanceof Error ? e.message : 'No se ha podido leer el informe'; }).finally(() => app.render()); }

const NAMES: Record<string, string> = { map: 'Mapa, sin panel', assault: 'Asalto', country: 'País', army: 'Ejército', research: 'Estudios', design: 'Diseño', space: 'Espacio', defense: 'Defensa', world: 'Mundo', spies: 'Espías', economy: 'Economía', planet: 'Planeta', trade: 'Negocios', mind: 'Análisis', match: 'Partida', desktop: 'Ordenador', tablet: 'Tableta', mobile: 'Móvil' };
const n = (x: number | null, d = 0) => (x === null ? '–' : x.toLocaleString('es-ES', { maximumFractionDigits: d })), pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)} %`);
const table = (head: string[], rows: (string | number)[][]) => html`<div class="scroll"><table><thead><tr>${head.map(h => html`<th>${h}</th>`)}</tr></thead><tbody>${rows.map(r => html`<tr>${r.map((c, i) => (i ? html`<td>${c}</td>` : html`<th>${c}</th>`))}</tr>`)}</tbody></table></div>`;
export function reportWindow(): TemplateResult {
  const d = st.data, s = d?.survey;
  return html`<main class="laboratory report"><header><h1>Informe de uso</h1><button @click=${closeReport}>Volver</button></header>
    <p>Partidas con alguna persona en los últimos 90 días. Retomar una partida otro día cuenta como otra sesión.</p>
    ${st.error ? html`<p class="error" role="alert">${st.error}</p>` : !d ? html`<p class="dim">Cargando…</p>` : !d.sessions ? html`<p>Todavía no hay ninguna partida registrada.</p>` : html`
      <p><b>${d.sessions}</b> sesiones, <b>${d.finished}</b> terminadas. Duración mediana de ${n(d.minutes, 1)} minutos, con ${pct(d.paused)} del tiempo en pausa y ${d.drops} cortes de conexión.${d.people < 10 ? html` <b>Son pocas partidas: sirve para ver problemas, no para sacar medias.</b>` : nothing}</p>
      <h2>Modos</h2><p class="dim">Horas de juego hasta el final, solo en partidas jugadas de una sentada y sin rendición. «IA» es la mediana entre inteligencias.</p>
      ${table(['Modo', 'Sesiones', 'Terminadas', 'Minutos', 'Horas', 'Horas IA'], d.modes.map(m => [m.name, m.sessions, m.finished, n(m.minutes, 1), n(m.hours), n(m.bots?.hours ?? null)]))}
      <h2>Encuesta</h2>${s!.answers ? table(['Respuestas', 'Claridad (de 5)', 'Dificultad (de 5)', 'Duración (1 corta, 3 larga)', 'Repetiría (de 3)'], [[s!.answers, n(s!.clear, 1), n(s!.hard, 1), n(s!.length, 1), n(s!.again, 1)]]) : html`<p class="dim">Nadie la ha contestado todavía.</p>`}
      <h2>Paneles</h2><p class="dim">«Al dejarlo» cuenta dónde estaba cada persona en las sesiones sin terminar.</p>
      ${table(['Panel', 'Personas', 'Minutos de media', 'Al dejarlo'], d.panels.map(p => [NAMES[p.id] ?? p.id, `${p.people} de ${d.people}`, n(p.minutes, 1), p.last]))}
      <h2>Órdenes más rechazadas</h2>${table(['Orden', 'Aceptadas', 'Rechazadas', 'Rechazo'], d.orders.filter(o => o.refused).slice(0, 15).map(o => [o.type, o.done, o.refused, pct(o.refused / (o.done + o.refused))]))}
      <h2>Fluidez</h2>${table(['Dispositivo', 'Personas', 'Tiempo por debajo de 30 fps'], d.devices.map(x => [NAMES[x.device] ?? x.device, x.people, pct(x.slow)]))}
      <h2>Termómetro de victoria</h2><p>${d.forecast.games ? `En ${d.forecast.games} partidas de Conquista acierta quién gana el ${pct(d.forecast.right)} de las veces. Error de Brier: ${n(d.forecast.brier, 3)} (0 es perfecto y 0,25 es no saber nada; entre inteligencias fue 0,143).` : 'Falta alguna partida de Conquista terminada para comprobarlo.'}</p>
      <p><a href=${usageUrl} download>Descargar los datos</a></p>`}</main>`;
}
