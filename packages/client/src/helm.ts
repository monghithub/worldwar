import { html, nothing, type TemplateResult } from 'lit-html';
import { ref } from 'lit-html/directives/ref.js';
import {
  BATTERY, bestGain, BODIES, canAfford, canLand, canRove, canSling, FIELD, fly, gradeOf, heightAt, LAND_STEP, LANDING, LEFT, LEGS, MAIN, missionFlyby, missionGround, PERIOD, RIGHT, ROVER_COST, ROVER_H, ROVER_W, SAMPLES, sling, SLING_CUT, SLING_SAVE,
  type Craft, type Flyby, type Ground, type Site, type View,
} from '@worldwar/sim';
import { app, costText, hoursText, send } from './app.ts';

/** Puesto de mando: las maniobras espaciales que se hacen a mano. */
type Landing = { kind: 'land'; mission: string; body: string; ground: Ground; craft: Craft; tape: [number, number][]; state: 'ready' | 'flying' | 'done'; grade: number };
type Sling = { kind: 'sling'; mission: string; body: string; flyby: Flyby; aim: number; shown: number; done: { gain: number; crash: boolean } | null };
let open: Landing | Sling | { kind: 'rover'; site: string } | { kind: 'star'; period: number } | null = null;
const keys = new Set<number>(), KEYMAP: Record<string, number> = { ArrowUp: MAIN, w: MAIN, ' ': MAIN, ArrowLeft: LEFT, a: LEFT, ArrowRight: RIGHT, d: RIGHT };
export const atHelm = () => open !== null;
const close = () => { open = null; keys.clear(); app.render(); }, HOUR = 3_600_000;
let canvas: HTMLCanvasElement | null = null, last = 0, debt = 0;
const mount = ref(e => { canvas = (e as HTMLCanvasElement | undefined) ?? null; });

addEventListener('keydown', e => {
  if (!open) return;
  if (e.key === 'Escape') { close(); return; }
  if (open.kind === 'land') { const k = KEYMAP[e.key]; if (k && open.state !== 'done') { e.preventDefault(); keys.add(k); begin(open); } }
  if (open.kind === 'rover') { const d = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); send('roverMove', { site: open.site, dx: d[0], dy: d[1] }); } }
}, { capture: true });
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) keys.delete(k); }); addEventListener('blur', () => keys.clear());
function begin(x: Landing): void { if (x.state === 'ready') { x.state = 'flying'; debt = 0; last = performance.now(); app.render(); } }

// ───────── Bucle ─────────
function frame(): void {
  requestAnimationFrame(frame); const x = open; if (!x || !canvas) { last = performance.now(); return; }
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  const c = canvas, dpr = devicePixelRatio, w = c.clientWidth, h = c.clientHeight, g = c.getContext('2d')!; if (!w) return;
  if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); } g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (x.kind === 'land') {
    let mask = 0; for (const k of keys) mask |= k;
    if (x.state === 'flying') for (debt += dt; debt >= LAND_STEP; debt -= LAND_STEP) {
      const t = x.tape.at(-1); if (t && t[0] === mask) t[1]++; else x.tape.push([mask, 1]);
      if (fly(x.craft, x.ground, mask)) { x.state = 'done'; x.grade = gradeOf(x.craft, x.ground); send('land', { mission: x.mission, tape: x.tape }); app.render(); break; }
    }
    drawLanding(g, w, h, x, x.state === 'flying' ? mask : 0);
  } else if (x.kind === 'sling') { if (x.done && x.shown < 1) x.shown = Math.min(1, x.shown + dt / 2.5); drawSling(g, w, h, x); }
  else if (x.kind === 'star') drawStar(g, w, h, x.period);
}
requestAnimationFrame(frame);

const TINT: Record<string, string> = { moon: '#8c8c8c', mars: '#a8583a', io: '#c9b04a', titan: '#b98a3a', europa: '#b9c3c9', venus: '#c79a55', jupiter: '#b98e6a', saturn: '#c9b37e', uranus: '#8fc4cc', neptune: '#5272c4' };
function drawLanding(g: CanvasRenderingContext2D, w: number, h: number, x: Landing, mask: number): void {
  const { craft: c, ground } = x, k = Math.min(w / FIELD, h / 290), ox = (w - FIELD * k) / 2, X = (m: number) => ox + m * k, Y = (m: number) => h - 10 - m * k, tint = TINT[x.body] ?? '#9a9489';
  if (ground.air) { const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#05080d'); sky.addColorStop(1, tint); g.globalAlpha = 0.25 + ground.air * 0.35; g.fillStyle = sky; g.fillRect(0, 0, w, h); g.globalAlpha = 1; }
  else { g.fillStyle = '#cfd8e6'; for (let i = 0; i < 90; i++) { const a = Math.sin(i * 91.7) * 43758.5, b = Math.sin(i * 47.3) * 12543.1; g.globalAlpha = 0.25 + 0.5 * (a - Math.floor(a)); g.fillRect((a - Math.floor(a)) * w, (b - Math.floor(b)) * h * 0.8, 1.4, 1.4); } g.globalAlpha = 1; }
  g.beginPath(); g.moveTo(X(0), h); ground.heights.forEach((v, i) => g.lineTo(X((i * FIELD) / 40), Y(v))); g.lineTo(X(FIELD), h); g.closePath(); g.fillStyle = tint; g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; g.strokeStyle = tint; g.lineWidth = 2; g.stroke();
  for (const [p, color, name] of [[ground.wide, '#7fe3ff', 'Ancha'], [ground.narrow, '#ffd34d', 'Estrecha']] as const) { const y = Y(heightAt(ground, p[0] + 1)); g.strokeStyle = g.fillStyle = color; g.lineWidth = 4; g.beginPath(); g.moveTo(X(p[0]), y); g.lineTo(X(p[1]), y); g.stroke(); g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(name, X((p[0] + p[1]) / 2), y + 16); }
  const px = X(c.x), py = Y(c.y), s = Math.max(9, 4 * k);
  g.save(); g.translate(px, py); g.rotate(c.tilt);
  if (mask & MAIN && c.fuel > 0) { const f = s * (1.5 + Math.random() * 0.8), q = g.createLinearGradient(0, s * 0.5, 0, s * 0.5 + f); q.addColorStop(0, '#fff6d8'); q.addColorStop(0.4, '#ffb02e'); q.addColorStop(1, 'rgb(255 80 20 / 0%)'); g.fillStyle = q; g.beginPath(); g.moveTo(-s * 0.35, s * 0.5); g.lineTo(s * 0.35, s * 0.5); g.lineTo(0, s * 0.5 + f); g.fill(); }
  g.strokeStyle = '#dfe7f2'; g.lineWidth = 2; g.beginPath(); g.moveTo(-s * 0.5, s * 0.3); g.lineTo(-s * 0.95, s * 0.95); g.moveTo(s * 0.5, s * 0.3); g.lineTo(s * 0.95, s * 0.95); g.stroke();
  g.fillStyle = x.state === 'done' && !x.grade ? '#ff7a6b' : '#e8eef7'; g.beginPath(); g.moveTo(-s * 0.6, s * 0.45); g.lineTo(-s * 0.45, -s * 0.5); g.lineTo(0, -s * 0.85); g.lineTo(s * 0.45, -s * 0.5); g.lineTo(s * 0.6, s * 0.45); g.fill(); g.restore();
  const say = (t: string, ok: boolean, i: number) => { g.textAlign = 'left'; g.font = '14px system-ui, sans-serif'; g.fillStyle = ok ? '#a6f0c6' : '#ffb3a8'; g.fillText(t, 14, 24 + i * 20); }, n = (v: number) => v.toFixed(1).replace('.', ',');
  say(`${c.vy > 0 ? 'Subida' : 'Bajada'} ${n(Math.abs(c.vy))} m/s`, -c.vy <= 5, 0); say(`Lateral ${n(Math.abs(c.vx))} m/s`, Math.abs(c.vx) <= 2.8, 1); say(`Inclinación ${Math.round((Math.abs(c.tilt) * 180) / Math.PI)}°`, Math.abs(c.tilt) <= 0.35, 2); say(`Combustible ${n(c.fuel)} s`, c.fuel > 4, 3); say(`Altura ${Math.max(0, Math.round(c.y - LEGS - heightAt(ground, c.x)))} m`, true, 4);
}
function drawSling(g: CanvasRenderingContext2D, w: number, h: number, x: Sling): void {
  const k = h / 16, X = (v: number) => w / 2 + v * k, Y = (v: number) => h / 2 - v * k, run = sling(x.flyby, x.aim), n = Math.floor(run.path.length * (x.done ? SLING_CUT + (1 - SLING_CUT) * x.shown : SLING_CUT)), t = n * 0.1;
  g.strokeStyle = 'rgb(255 255 255 / 12%)'; for (const m of x.flyby.moons) { g.beginPath(); g.arc(X(0), Y(0), m.r * k, 0, 7); g.stroke(); }
  const ball = g.createRadialGradient(X(-0.15), Y(0.15), 1, X(0), Y(0), k * 0.55); ball.addColorStop(0, '#f3d9b0'); ball.addColorStop(1, '#8a5a3a'); g.fillStyle = ball; g.beginPath(); g.arc(X(0), Y(0), k * 0.5, 0, 7); g.fill();
  const clock = x.done ? t : 0; g.fillStyle = '#c9d3e0'; for (const m of x.flyby.moons) { g.beginPath(); g.arc(X(m.r * Math.cos(m.a + m.w * clock)), Y(m.r * Math.sin(m.a + m.w * clock)), k * 0.16, 0, 7); g.fill(); }
  g.strokeStyle = '#7fe3ff'; g.lineWidth = 2; g.beginPath(); run.path.slice(0, n).forEach(([a, b], i) => (i ? g.lineTo(X(a), Y(b)) : g.moveTo(X(a), Y(b)))); g.stroke();
  const e = run.path[Math.max(0, n - 1)]!; g.fillStyle = run.crash && x.shown >= 1 ? '#ff7a6b' : '#fff'; g.beginPath(); g.arc(X(e[0]), Y(e[1]), 4, 0, 7); g.fill();
  g.fillStyle = '#a9b6c9'; g.font = '13px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText('El planeta avanza hacia la derecha', 14, 22); g.strokeStyle = '#a9b6c9'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(14, 34); g.lineTo(74, 34); g.lineTo(67, 30); g.moveTo(74, 34); g.lineTo(67, 38); g.stroke();
}
function drawStar(g: CanvasRenderingContext2D, w: number, h: number, period: number): void {
  const s = app.view?.pilot.star; if (!s) return; const half = h / 2 - 12, dot = (x: number, y: number, v: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y - v * 2, 2, 0, 7); g.fill(); };
  g.font = '12px system-ui, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#a9b6c9'; g.fillText('Luz recibida a lo largo del tiempo', 8, 14); g.fillText('La misma luz, plegada con tu periodo', 8, half + 28);
  s.curve.forEach((v, i) => dot(8 + (i / s.curve.length) * (w - 16), half * 0.55, v, '#ffd34d'));
  // Media por tramos de la curva plegada: con el periodo bueno, los tránsitos caen juntos
  const bins = Array.from({ length: 40 }, () => ({ t: 0, n: 0 })); s.curve.forEach((v, i) => { const f = (i / period) % 1, b = bins[Math.floor(f * 40)]!; b.t += v; b.n++; dot(8 + f * (w - 16), half + 24 + half * 0.5, v, 'rgb(127 227 255 / 35%)'); });
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); bins.forEach((b, i) => { const x = 8 + ((i + 0.5) / 40) * (w - 16), y = half + 24 + half * 0.5 - (b.n ? b.t / b.n : 0) * 2; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
}

// ───────── Ventanas ─────────
const box = (title: string, body: TemplateResult) => html`<div class="helm" role="dialog" aria-label=${title}><div><header><h2>${title}</h2><button @click=${close}>Cerrar</button></header>${body}</div></div>`;
const hold = (mask: number, text: string) => html`<button @pointerdown=${(e: PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); keys.add(mask); if (open?.kind === 'land') begin(open); }} @pointerup=${() => keys.delete(mask)} @pointercancel=${() => keys.delete(mask)}>${text}</button>`;
export function helm(v: View): TemplateResult | typeof nothing {
  const x = open; if (!x) return nothing;
  if (x.kind === 'land') {
    const b = BODIES[x.body]!, base = LANDING[x.grade]!;
    return box(`Aterrizaje en ${x.body === 'moon' ? 'la Luna' : b.name}`, html`<canvas class="tall" ${mount}></canvas>${x.state === 'done' ? html`<p role="status"><b>${base.name}.</b> ${x.grade === 0 ? 'La carga llega dañada: la base empieza con 60 de resistencia.' : x.grade === 3 ? 'La base empieza con 160 de resistencia y la mina a nivel 2.' : `La base empieza con ${base.hp} de resistencia.`} Si son refuerzos, llega el ${Math.round(base.k * 100)} %.</p>`
      : html`<div class="actions">${hold(LEFT, 'Girar a la izquierda')}${hold(MAIN, 'Motor')}${hold(RIGHT, 'Girar a la derecha')}</div><p class="dim">Flechas o A, W y D. Toca una plataforma despacio y en vertical: menos de 5 m/s de bajada y de 2,8 de lado. La estrecha vale más. Gravedad real: ${b.radius && x.ground.real < 0.1 ? x.ground.real.toFixed(3).replace('.', ',') : x.ground.real.toFixed(2).replace('.', ',')} m/s²; aquí está suavizada. ${x.ground.air ? 'Hay viento.' : 'Sin aire que frene.'} Solo hay un intento; si no lo usas, aterriza el piloto automático.</p>`}`);
  }
  if (x.kind === 'sling') return box(`Sobrevuelo de camino a ${BODIES[x.body]!.name}`, html`<canvas class="tall" ${mount}></canvas>${x.done ? html`<p role="status">${x.shown < 1 ? 'Siguiendo la nave…' : x.done.crash ? 'Demasiado cerca. La nave evita el choque a mano y tarda un 15 % más.' : x.done.gain > 0 ? `El planeta empuja la nave: el resto del viaje se acorta un ${Math.round(x.done.gain * SLING_SAVE * 100)} %, sobre un máximo del ${SLING_SAVE * 100} %.` : 'Ha pasado por el lado equivocado y pierde velocidad.'}</p>`
    : html`<label>Rumbo<input type="range" min="-1" max="1" step="0.005" .value=${String(x.aim)} @input=${(e: Event) => { x.aim = Number((e.target as HTMLInputElement).value); }} /></label><p class="dim">Se gana velocidad pasando por detrás del planeta, cuanto más cerca mejor. Solo ves el primer tramo, y las lunas se mueven y también tiran. Un intento.</p><button class="primary" @click=${() => { const r = sling(x.flyby, x.aim); x.done = { crash: r.crash, gain: r.gain / bestGain(x.flyby) }; send('sling', { mission: x.mission, aim: x.aim }); app.render(); const wait = setInterval(() => { app.render(); if (x.shown >= 1 || open !== x) clearInterval(wait); }, 300); }}>Comprometer el rumbo</button>`}`);
  if (x.kind === 'rover') {
    const s = v.sites[x.site], r = v.pilot.rovers[x.site]; if (!s) return nothing;
    return box(`Rover en ${s.name}`, r ? html`<div class="rover" style=${`grid-template-columns:repeat(${ROVER_W},1fr)`}>${Array.from({ length: ROVER_W * ROVER_H }, (_, i) => { const c = r.cells[i], cx = i % ROVER_W, cy = Math.floor(i / ROVER_W), me = cx === r.x && cy === r.y, next = Math.abs(cx - r.x) + Math.abs(cy - r.y) === 1; return html`<button class=${`${c === '#' ? 'rock' : c === '~' ? 'sand' : c ? 'firm' : 'dark'}${me ? ' me' : ''}`} ?disabled=${!next || c === '#'} aria-label=${me ? 'Rover' : c === '#' ? 'Roca' : c === '~' ? 'Arena' : c ? 'Firme' : 'Sin explorar'} @click=${() => send('roverMove', { site: x.site, dx: cx - r.x, dy: cy - r.y })}>${me ? '●' : ''}</button>`; })}</div>
      <p><b>Detector: ${r.near} ${r.near === 1 ? 'casilla' : 'casillas'}</b> hasta la muestra más cercana, sin contar rodeos. Muestras: ${r.found} de ${SAMPLES}. Batería: ${r.battery} de ${BATTERY}.</p><p class="dim">Flechas o clic en una casilla vecina. La arena gasta el doble. El sol recarga un punto cada media hora de juego, así que puedes irte y volver.</p>`
      : html`<p>${(v.pilot.rest[x.site] ?? 0) > app.session!.gameTime ? `Muestras recogidas. El equipo vuelve a salir en ${hoursText((v.pilot.rest[x.site]! - app.session!.gameTime) / HOUR)}.` : 'Sin rover.'}</p>`);
  }
  const star = v.pilot.star, now = app.session!.gameTime;
  return box('Caza de exoplanetas', star ? html`<canvas class="tall" ${mount}></canvas><label>Periodo: ${x.period.toFixed(1).replace('.', ',')}<input type="range" min=${PERIOD[0]} max=${PERIOD[1]} step="0.1" .value=${String(x.period)} @input=${(e: Event) => { x.period = Number((e.target as HTMLInputElement).value); app.render(); }} /></label>
    <p class="dim">Un planeta tapa un poco su estrella en cada vuelta. Mueve el periodo hasta que los bajones caigan juntos y formen un solo valle en la curva de abajo. Así se encontró la mayoría de los planetas que conocemos.</p><button class="primary" ?disabled=${star.lock > now} @click=${() => send('transit', { period: x.period })}>${star.lock > now ? `Nuevas medidas en ${hoursText((star.lock - now) / HOUR)}` : 'Anunciar el descubrimiento'}</button>`
    : html`<p role="status">Exoplaneta confirmado: <b>${v.pilot.planets.at(-1) ?? ''}</b>. +130 de ciencia.</p>`);
}

// ───────── Accesos desde el panel Espacio ─────────
export function missionHelm(v: View, m: View['missions'][string]): TemplateResult | typeof nothing {
  if (m.owner !== v.you) return nothing; const key = { code: v.code, startedAt: v.startedAt };
  return html`${canLand(m) ? html`<button class="primary" @click=${() => { const ground = missionGround(key, m); open = { kind: 'land', mission: m.id, body: m.body, ground, craft: { ...ground.start }, tape: [], state: 'ready', grade: 0 }; app.render(); }}>Pilotar el aterrizaje</button>` : m.grade !== undefined ? html`<small>Aterrizaje: ${LANDING[m.grade]!.name.toLowerCase()}</small>` : nothing}
    ${canSling(m) ? html`<button @click=${() => { open = { kind: 'sling', mission: m.id, body: m.body, flyby: missionFlyby(key, m), aim: 0.8, shown: 0, done: null }; app.render(); }}>Asistencia gravitatoria</button>` : nothing}`;
}
export function siteHelm(v: View, s: Site): TemplateResult | typeof nothing {
  if (s.owner !== v.you || !canRove(s)) return nothing; const out = v.pilot.rovers[s.id], rest = (v.pilot.rest[s.id] ?? 0) - app.session!.gameTime, show = () => { open = { kind: 'rover', site: s.id }; app.render(); };
  return html`<div class="actions">${out ? html`<button class="primary" @click=${show}>Conducir el rover: batería ${out.battery} de ${BATTERY}</button>` : html`<button ?disabled=${rest > 0 || !canAfford(v.me.stock, ROVER_COST)} @click=${() => { send('roverStart', { site: s.id }); show(); }}>${rest > 0 ? `Rover listo en ${hoursText(rest / HOUR)}` : `Sacar el rover: ${costText(ROVER_COST)}`}</button>`}</div>`;
}
const MEDALS: [keyof View['pilot']['log'][string], string, number, (n: number) => string][] = [['land', 'Aterrizaje', 3, n => LANDING[n]!.name.toLowerCase()], ['sling', 'Sobrevuelo', 0.9, n => `${Math.round(n * 100)} %`], ['samples', 'Muestras', SAMPLES, n => `${n} de ${SAMPLES}`]];
export function logbook(v: View): TemplateResult {
  const p = v.pilot, now = app.session!.gameTime, worlds = Object.entries(p.log), won = worlds.reduce((t, [, m]) => t + MEDALS.filter(([k, , top]) => (m[k] ?? 0) >= top).length, 0), look = () => { open = { kind: 'star', period: 45 }; app.render(); };
  return html`<h3>Telescopio</h3>${p.star ? html`<button class="primary" @click=${look}>Analizar la estrella</button>` : html`<button ?disabled=${!p.scope || p.starAt > now} @click=${() => { send('telescope'); look(); }}>${p.starAt > now ? `Otra estrella en ${hoursText((p.starAt - now) / HOUR)}` : 'Observar una estrella'}</button>${p.scope ? nothing : html` <small>Con un satélite, una estación o sondas.</small>`}`}${p.planets.length ? html`<p class="dim">Exoplanetas: ${p.planets.join(', ')}.</p>` : nothing}
    ${worlds.length ? html`<h3>Cuaderno de misión</h3><p class="dim">${won} ${won === 1 ? 'medalla' : 'medallas'}. Cada una da 60 de ciencia.</p><table class="medals"><thead><tr><th>Mundo</th>${MEDALS.map(([, t]) => html`<th>${t}</th>`)}</tr></thead><tbody>${worlds.map(([id, m]) => html`<tr><th>${BODIES[id]!.name}</th>${MEDALS.map(([k, , top, say]) => html`<td class=${(m[k] ?? 0) >= top ? 'gold' : ''}>${m[k] === undefined ? '' : `${(m[k] ?? 0) >= top ? '★ ' : ''}${say(m[k]!)}`}</td>`)}</tr>`)}</tbody></table>` : nothing}`;
}
