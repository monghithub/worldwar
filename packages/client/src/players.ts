import { html, nothing, type TemplateResult } from 'lit-html';
import { app } from './app.ts';
import { changePlayers, me, playerBook, type PlayerBook } from './net.ts';

/** Ventana «Jugadores»: altas y bajas. Solo la ven los administradores, y el servidor comprueba el permiso en cada petición. */
const st = { admin: false, reports: false, open: false, busy: false, text: '', error: '', done: '', sure: '', book: null as PlayerBook | null };
const day = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
export const managing = () => st.open;
export const canManage = () => st.admin;
export const canRead = () => st.reports;
export const pending = () => st.book?.asks.length ?? 0;

export async function refreshAdmin(): Promise<void> {
  try { const who = await me(); st.admin = who.admin; st.reports = who.reports; if (st.admin) st.book = await playerBook(); } catch (e) { if (st.open) st.error = e instanceof Error ? e.message : 'No se ha podido leer la lista'; }
}
export function openPlayers(): void { Object.assign(st, { open: true, error: '', done: '', sure: '' }); app.render(); void refreshAdmin().then(() => app.render()); }
export function closePlayers(): void { st.open = false; app.render(); }
setInterval(() => { if (st.open && !st.busy) void refreshAdmin().then(() => app.render()); }, 5000);

async function act(what: 'add' | 'remove' | 'dismiss', email: string, done: string): Promise<void> {
  if (st.busy) return;
  Object.assign(st, { busy: true, error: '', done: '', sure: '' }); app.render();
  try { st.book = await changePlayers(what, email); st.done = done; if (what === 'add') st.text = ''; } catch (e) { st.error = e instanceof Error ? e.message : 'No se ha podido guardar'; }
  st.busy = false; app.render();
}

export function playersWindow(): TemplateResult {
  const b = st.book, add = (email: string) => void act('add', email, `${email} ya puede entrar.`);
  return html`<main class="laboratory people"><header><h1>Jugadores</h1><button @click=${closePlayers}>Volver</button></header>
    <p>Solo estas cuentas de Google pueden entrar en el juego. Los cambios se aplican al momento.</p>
    <form @submit=${(e: Event) => { e.preventDefault(); add(st.text.trim().toLowerCase()); }}><label>Correo de Google<input name="email" type="email" required maxlength="254" autocomplete="off" .value=${st.text} @input=${(e: InputEvent) => { st.text = (e.target as HTMLInputElement).value; }} /></label><button class="primary" ?disabled=${st.busy}>Dar de alta</button></form>
    <p role="status">${st.done}</p>${st.error ? html`<p class="error" role="alert">${st.error}</p>` : nothing}
    ${!b ? html`<p class="dim">Cargando la lista…</p>` : html`
      ${b.asks.length ? html`<h2>Han intentado entrar</h2><ul class="asks">${b.asks.map(a => html`<li><span><b>${a.email}</b><small class="dim">${day.format(a.at)}</small></span><span><button class="primary" ?disabled=${st.busy} @click=${() => add(a.email)}>Aceptar</button> <button ?disabled=${st.busy} @click=${() => void act('dismiss', a.email, `Solicitud de ${a.email} descartada.`)}>Descartar</button></span></li>`)}</ul>` : nothing}
      <h2>Pueden entrar</h2><ul class="allowed">
        ${b.admins.map(e => html`<li><span><b>${e}</b><small class="dim">Administra el juego. Se cambia en el servidor.</small></span></li>`)}
        ${b.players.map(p => html`<li><span><b>${p.email}</b><small class="dim">Alta de ${p.by}, ${day.format(p.at)}</small></span>
          ${st.sure === p.email ? html`<span><button class="danger" ?disabled=${st.busy} @click=${() => void act('remove', p.email, `${p.email} ya no puede entrar.`)}>Sí, quitar</button> <button @click=${() => { st.sure = ''; app.render(); }}>Cancelar</button><small class="dim">Si está jugando, se corta su conexión.</small></span>` : html`<button ?disabled=${st.busy} @click=${() => { st.sure = p.email; app.render(); }}>Quitar</button>`}</li>`)}</ul>`}</main>`;
}
