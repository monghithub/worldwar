import { html, nothing, type TemplateResult } from 'lit-html';
import { modeOf, type View } from '@worldwar/sim';
import { app, type Panel } from './app.ts';
import { prefs } from './prefs.ts';

/** Tarjeta de cada panel: para qué sirve, por dónde empezar y qué error evitar. */
export const ABOUT: Record<Panel, { use: string; first: string; avoid: string }> = {
  country: { use: 'Ver un país y dar órdenes en él: producir, construir, ayudarlo o invadirlo.', first: 'En el tuyo, una fábrica y tres o cuatro unidades. Después mira a tus vecinos: los de guarnición pequeña caen antes.', avoid: 'Dejar la producción parada mientras ahorras: el dinero guardado no da nada.' },
  army: { use: 'Elegir unidades, moverlas, juntarlas, dividirlas y darles un general.', first: 'Elige varias y haz clic derecho en el mapa (o mantén pulsado): mover, atacar o invadir.', avoid: 'Atacar una guarnición con menos fuerza que ella, o dejar la capital vacía.' },
  research: { use: 'Estudiar tecnologías. Cada país es mejor en una rama.', first: '«Semiconductores avanzados» sube la ciencia y es la base de muchos otros. Elige siempre el siguiente antes de que acabe el actual.', avoid: 'Quedarte sin estudio en curso: la ciencia de esas horas se pierde.' },
  design: { use: 'Crear versiones propias de tus unidades con módulos.', first: 'Un blindado con más coraza o una infantería más rápida. Luego aparece en la lista de producción.', avoid: 'Cargar todos los módulos: cada uno encarece la unidad.' },
  space: { use: 'Satélites, sondas, bases en otros mundos y maniobras a mano.', first: 'Investiga lanzadores orbitales, construye un puerto espacial y lanza un satélite.', avoid: 'Enviar colonos lejos sin batería de defensa: una base sin proteger se puede asaltar.' },
  defense: { use: 'Asteroides, invasiones y tormentas solares: lo que llega de fuera del planeta.', first: 'Con un satélite o un radar se ve venir antes. Pulsa la amenaza para saber cómo pararla.', avoid: 'Confiar en que lo pare tu rival: el impacto puede caer en tu país.' },
  world: { use: 'Diario, mercado, asamblea de la ONU y lo que piensan de ti los países.', first: 'Vende lo que te sobra y compra lo que te falta. Ayuda al mismo país hasta que sea tu aliado.', avoid: 'Repartir la ayuda entre muchos: la simpatía solo sirve cuando llega a alianza.' },
  spies: { use: 'Agentes, sabotajes, robos, ciberataques y contraespionaje.', first: 'Recluta a alguien e infíltralo en la capital rival. Lo primero útil es ver sus recursos.', avoid: 'Encadenar operaciones arriesgadas: cada fallo puede costarte a esa persona.' },
  economy: { use: 'Presupuesto, rutas comerciales, préstamos y reconstrucción.', first: 'Abre una ruta comercial y elige el presupuesto según lo que te falte.', avoid: 'Dejar vencer un préstamo: se cobra a la fuerza y pierdes simpatía en todos los países neutrales.' },
  trade: { use: 'Contratos, subastas, bolsa de países, cárteles y fragua de materiales.', first: 'Acepta el contrato que pida algo que ya te sobra.', avoid: 'Pujar más de lo que tienes cuando se cierra: la puja no cuenta.' },
  planet: { use: 'Clima, epidemias, guerras entre vecinos y otros sucesos del planeta.', first: 'Mira si algo toca a tus países antes de gastar.', avoid: 'Ignorar una epidemia cercana: cruza fronteras.' },
  mind: { use: 'Ver cómo piensan las inteligencias, pedirles consejo y volver atrás.', first: 'Pregunta qué harían en tu lugar. Con una IA enfrente, abre sus decisiones y mira las opciones que descartó.', avoid: 'Tomar el termómetro por una certeza: al principio acierta poco más que una moneda.' },
  match: { use: 'Reglas del modo, objetivos secretos, marcador y rendición.', first: 'Lee «Cómo se gana» y tus tres objetivos secretos.', avoid: 'Jugar a conquistar en un modo que se gana de otra forma.' },
};
let shown = false;
export const aboutCard = (p: Panel): TemplateResult => html`<button class="ask" aria-expanded=${shown} aria-label="Para qué sirve este panel" @click=${() => { shown = !shown; app.render(); }}>?</button>${shown ? html`<div class="about"><p><b>Para qué sirve.</b> ${ABOUT[p].use}</p><p><b>Por dónde empezar.</b> ${ABOUT[p].first}</p><p><b>Error habitual.</b> ${ABOUT[p].avoid}</p></div>` : nothing}`;

// ───────── Menú que crece ─────────
const BASIC: Panel[] = ['country', 'army', 'research', 'economy', 'match'], FOCUS: Partial<Record<View['mode'], Panel[]>> = { coldwar: ['world', 'space'], spacerace: ['space'], shadows: ['spies'], hidden: ['spies'], defense: ['defense', 'space'], loot: ['defense', 'space'], empire: ['world', 'spies'] };
let all = localStorage.getItem('worldwar.tabs') === 'all', game = '';
const known = new Set<Panel>();
/** Pestañas a la vista: las básicas, las del modo y las que ya han hecho falta en esta partida. */
export function tabs(v: View): Set<Panel> | null {
  if (all) return null;
  if (game !== v.code) { game = v.code; known.clear(); for (const p of [...BASIC, ...(FOCUS[v.mode] ?? [])]) known.add(p); }
  if (v.threats.length || v.storm) known.add('defense');
  if (v.me.techs.orbital || Object.values(v.missions).some(m => m.owner === v.you) || Object.values(v.sites).some(s => s.owner === v.you)) known.add('space');
  if (v.minds.some(Boolean)) known.add('mind');
  if (v.me.network.agents.length) known.add('spies');
  if (v.table.offers[1 - v.you]) known.add('trade');
  if (app.panel) known.add(app.panel);
  return known;
}
export const moreTabs = (hidden: number) => html`<button @click=${() => { all = !all; if (all) localStorage.setItem('worldwar.tabs', 'all'); else { localStorage.removeItem('worldwar.tabs'); known.clear(); game = ''; } app.render(); }}>${all ? 'Menos' : `Más (${hidden})`}</button>`;

// ───────── Pausa y resumen ─────────
const GRAVE = /capital|invad|misil|nuclear|has perdido|asalt|impact|oxígeno|se levanta|rebel/i, GAP = 3 * 3_600_000;
let stopped = -Infinity, left: { at: number; real: number; id: number; lands: number; share: number } | null = null, news: { hours: number; list: View['events']; lands: number; share: number } | null = null;
const lands = (v: View) => Object.values(v.countries).filter(c => c.owner === v.you).length;
/** Solo cuando decide una persona y enfrente hay una inteligencia del juego: nadie más sufre la pausa. */
const alone = (v: View) => !v.minds[v.you] && !!v.minds[1 - v.you] && v.minds[1 - v.you]!.kind !== 'console' && modeOf(v).war !== 'never' && !modeOf(v).turns;
/** ¿Hay que parar por este suceso? */
export function grave(v: View, e: View['events'][number]): boolean {
  if (!prefs.halt || v.speed === 0 || e.level !== 'bad' || !GRAVE.test(e.text) || !alone(v) || e.at - stopped < GAP && e.at >= stopped) return false;
  stopped = e.at; return true;
}
document.addEventListener('visibilitychange', () => {
  const v = app.view; if (!v || v.phase !== 'playing') { left = null; return; }
  if (document.hidden) { left = { at: v.now, real: Date.now(), id: Math.max(0, ...v.events.map(e => e.id)), lands: lands(v), share: v.me.productionShare }; return; }
  const was = left; left = null; if (!was || Date.now() - was.real < 60_000) return;
  // Al volver, el primer estado tarda un momento en llegar
  setTimeout(() => { const w = app.view; if (w?.phase !== 'playing') return; const list = w.events.filter(e => e.id > was.id && e.level !== 'info'); if (w.now - was.at < 3_600_000) return; news = { hours: (w.now - was.at) / 3_600_000, list: list.slice(-8).reverse(), lands: lands(w) - was.lands, share: w.me.productionShare - was.share }; app.render(); }, 1200);
});
export function newsCard(): TemplateResult | typeof nothing {
  const n = news; if (!n) return nothing; const sign = (x: number, t: string) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${t}`;
  return html`<div class="help news" role="dialog" aria-label="Mientras no mirabas"><div><h2>Mientras no mirabas</h2><p>Han pasado ${Math.round(n.hours)} horas de juego. Países: ${sign(n.lands, String(Math.abs(n.lands)))}. Producción: ${sign(n.share, `${(Math.abs(n.share) * 100).toFixed(1).replace('.', ',')} puntos`)}.</p>
    ${n.list.length ? html`<ul class="rows">${n.list.map(e => html`<li><button @click=${() => { news = null; if (e.lat !== undefined) app.focusOn({ lat: e.lat, lon: e.lon! }); app.render(); }}><b class=${e.level === 'bad' ? 'down' : 'up'}>${e.text}</b></button></li>`)}</ul>` : html`<p class="dim">Nada grave.</p>`}<button class="primary" @click=${() => { news = null; app.render(); }}>Seguir</button></div></div>`;
}
