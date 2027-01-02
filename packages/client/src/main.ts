import { keepGame } from './games.ts';
import { Engine } from '@babylonjs/core/Engines/engine';
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine';
import '@babylonjs/core/Engines/WebGPU/Extensions/index';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import { celestialAt, countryAt, dot, sub, toLatLon, unitType, type CountryShape, type LatLon, type UnitView } from '@worldwar/sim';
import { app, colorOf, nation, number, send, toast, type MenuItem } from './app.ts';
import { CLOSE_ALTITUDE, MIN_ALTITUDE, OrbitCamera } from './camera.ts';
import { City } from './city.ts';
import { refreshOpen } from './lobby.ts';
import { bare, scene as lab, watching, watchTime } from './lab.ts';
import { watchFrames } from './prefs.ts';
import { Session } from './net.ts';
import './keys.ts';
import { ambience } from './sound.ts';
import { Overlay } from './overlay.ts';
import { animateFlags, startUi } from './ui.ts';
import { watchUsage } from './usage.ts';
import { World } from './world.ts';

let lastFault = '';
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const params = new URLSearchParams(location.search);

async function createEngine(): Promise<AbstractEngine> {
  const options = { useLargeWorldRendering: true, antialias: false, stencil: false } as const;
  if (!params.has('webgl') && (await WebGPUEngine.IsSupportedAsync)) {
    const e = new WebGPUEngine(canvas, { ...options, powerPreference: 'high-performance' });
    await e.initAsync();
    return e;
  }
  return new Engine(canvas, false, options);
}

const engine = await createEngine();
engine.useReverseDepthBuffer = true;
if (!params.has('e2e')) watchFrames(engine);
else if (params.has('ligero')) engine.setHardwareScalingLevel(5); // pruebas de interfaz: la nitidez no importa
const world = new World(engine);
const orbit = new OrbitCamera(world.scene, canvas);
world.enablePostProcessing();
const overlay = new Overlay(document.querySelector('#overlay')!, orbit);
const shapes = (await fetch(`${import.meta.env.BASE_URL}tiles/countries.json`).then(r => { if (!r.ok) throw new Error(`countries.json: ${r.status}`); return r.json(); })) as CountryShape[];
world.showBorders(shapes);
void world.ground.open().then(ok => { if (ok) MIN_ALTITUDE.earth = CLOSE_ALTITUDE; });

/** Antes de entrar en una partida se enseña la Tierra con Europa y África de día. */
const NOON = new Date().setUTCHours(11, 0, 0, 0);
const now = () => (watching() ? watchTime() : app.view ? app.session!.gameTime : NOON);
let city: City | null = null;

// ───────── Bucle de dibujo ─────────
world.scene.onBeforeRenderObservable.add(() => {
  const sky = celestialAt(now());
  orbit.update(sky);
  orbit.drift = lab.drift ? 1.2 : 0;
  world.update(sky, orbit.position, watching() ? 0 : stormLevel(), now());
  if (orbit.focus === 'earth') world.ground.update(orbit.at, orbit.altitude, orbit.camera.fov, { w: engine.getRenderWidth(), h: engine.getRenderHeight() });
  if (app.view?.mars.stage) void world.terraform(app.view.mars.stage);
  // Un símbolo que falle no debe dejar sin planeta a quien juega
  try { if (bare() && !lab.symbols) overlay.begin(); else overlay.draw(sky, app.view, now()); } catch (e) { if (String(e) !== lastFault) console.error(lastFault = String(e), e); }
});
{ const sky = celestialAt(now()); orbit.update(sky); world.update(sky, orbit.position, 0, now()); }
engine.runRenderLoop(() => {
  const v = app.view;
  if (v?.tactical && !city) { city = new City(engine, canvas, overlay, v); orbit.enabled = false; }
  else if (!v?.tactical && city) { city.dispose(); city = null; orbit.enabled = true; }
  if (city && v) city.render(v); else world.scene.render();
  animateFlags();
});
const stormLevel = () => { const s = app.view?.storm, t = now(); return !s ? 0 : Math.max(0, Math.min(1, (t - s.from + 2 * 3.6e6) / 3.6e6, (s.until + 3 * 3.6e6 - t) / 3.6e6)); };
/** Junta el planeta, los símbolos y un pie, y lo descarga. La imagen se copia justo después de dibujar: antes o después, el lienzo puede estar vacío. */
lab.save = caption => new Promise((ok, fail) => engine.onEndFrameObservable.addOnce(() => {
  try {
    const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = canvas.width; c.height = canvas.height;
    x.drawImage(canvas, 0, 0); x.drawImage(document.querySelector<HTMLCanvasElement>('#overlay')!, 0, 0, c.width, c.height);
    const size = Math.max(13, c.height / 55); x.font = `${size}px system-ui, sans-serif`; x.fillStyle = 'rgb(232 238 247 / 85%)'; x.shadowColor = '#000'; x.shadowBlur = 6; x.fillText(caption, size, c.height - size);
    c.toBlob(b => { if (!b) { fail(new Error('imagen vacía')); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `worldwar-${new Date(now()).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); ok(); }, 'image/png');
  } catch (e) { fail(e); }
}));
lab.focus = e => { if (e.kind === 'lunar') { app.focusBody('moon'); return; } orbit.flyTo('earth', { lat: e.lat, lon: e.lon }, e.kind === 'solar' ? 9e6 : 1.5e7); };
lab.home = () => orbit.flyTo('earth', app.view ? nation[app.view.me.home]!.capital : { lat: 25, lon: 15 }, app.view ? 6e6 : 1.9e7);
addEventListener('resize', () => engine.resize());
setInterval(() => {
  const altitude = document.querySelector('#altitude'), stats = document.querySelector('#stats');
  ambience(orbit.altitude);
  if (altitude) altitude.textContent = `${number(orbit.altitude / 1000)} km de altura`;
  if (stats) stats.textContent = `${world.engineName} · ${Math.round(engine.getFps())} fps`;
}, 250);

// ───────── Conexión ─────────
let owners = '', chosen: string | null = null;
let lights = '';
/** Luz eléctrica de un país, con lo que este jugador puede saber: su propia energía, la ruina y las revueltas a la vista. */
const power = (v: NonNullable<typeof app.view>, c: NonNullable<typeof app.view>['countries'][string]) => {
  const dry = c.owner === v.you && v.me.stock.energy < 1 && v.me.income.energy < 0;
  return Math.round(Math.max(0, (dry ? 0.06 : 1) * (1 - Math.min(0.95, (c.ruin ?? 0) * 1.4)) * ((c.unrest ?? 0) > 50 ? 0.45 : 1) * (c.occupation ? 0.5 : 1)) * 10) / 10;
};
function onView(v: NonNullable<typeof app.view>): void {
  keepGame(v);
  const first = !app.view || app.view.phase === 'lobby';
  app.view = v;
  const key = Object.entries(v.countries).filter(([, c]) => c.owner !== -1 || c.ally !== -1).map(([id, c]) => `${id}${c.owner}${c.ally}`).join() + v.me.color + v.rival?.color + v.phase;
  if (key !== owners) {
    owners = key;
    world.paintOwners(shapes, id => {
      const c = v.countries[id];
      if (!c || v.phase === 'lobby') return null;
      return c.owner !== -1 ? `${colorOf(v, c.owner)}78` : c.ally !== -1 ? `${colorOf(v, c.ally)}30` : null;
    });
  }
  const dark = Object.entries(v.countries).map(([id, c]) => [id, power(v, c)] as const).filter(([, k]) => k < 1), lit = v.phase === 'playing' ? dark.map(d => d.join()).join() : '';
  if (lit !== lights) { lights = lit; const at = Object.fromEntries(dark); world.paintLights(shapes, id => (lit ? at[id] ?? 1 : 1)); }
  if (first && v.phase === 'playing') { app.panel = 'country'; app.country = v.me.home; orbit.flyTo('earth', nation[v.me.home]!.capital, 6e6); }
  app.render();
}
async function join(code: string, name: string): Promise<void> {
  app.session = await Session.join(code, name, { onView, onError: m => toast(m, 'bad') });
  const url = new URL(location.href); url.searchParams.set('partida', code); history.replaceState(null, '', url);
}

const draw = () => { const v = app.view, id = v?.phase === 'playing' && app.panel === 'country' ? app.country : null; if (id !== chosen) { chosen = id; world.select(shapes.find(s => s.id === id) ?? null); } };
setInterval(draw, 100);

app.paintMap = at => { const v = app.view!; world.paintOwners(shapes, id => (at[id] === undefined ? null : `${colorOf(v, at[id])}90`)); };
app.focusOn = p => orbit.flyTo('earth', { lat: p.lat, lon: p.lon }, orbit.focus === 'earth' ? Math.min(orbit.altitude, 4e6) : 4e6);
app.aim = k => { if (city && k !== undefined) city.aim = k; return city?.aim ?? null; };
app.assaultPoint = (x, y) => city?.order(x, y);
app.focusBody = body => {
  if (body === 'system') { orbit.flyTo('earth', { lat: 75, lon: 0 }, 1.1e12); return; }
  if (body === 'earth') { orbit.flyTo('earth', { lat: 25, lon: 15 }, 1.7e7); return; }
  const sky = celestialAt(now()), { pos, basis, radius } = sky.bodies[body]!, s = sub(sky.sun, pos);
  // Se llega por el lado iluminado, algo ladeado para que el relieve proyecte sombra
  const noon = toLatLon({ x: dot(s, basis.x), y: dot(s, basis.y), z: dot(s, basis.z) });
  orbit.flyTo(body, { lat: noon.lat / 2 + 10, lon: ((noon.lon + 35 + 540) % 360) - 180 }, radius * (body === 'saturn' ? 5 : body === 'eros' ? 4 : 2.7));
};

// ───────── Ratón ─────────
const playing = () => !city && app.view?.phase === 'playing';
const picked = () => [...app.selected].map(id => app.view!.units[id]).filter((u): u is UnitView => !!u && u.owner === app.view!.you);
let down = { x: 0, y: 0 };
// Con el dedo, mantener pulsado es el clic derecho. iOS no lanza `contextmenu` y Android sí: se usa siempre el nuestro
let press = 0, pressed = -Infinity;
const fingers = new Set<number>(), lift = (e: PointerEvent) => { fingers.delete(e.pointerId); clearTimeout(press); };
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  fingers.add(e.pointerId); clearTimeout(press); if (fingers.size > 1) return;
  const { clientX, clientY } = e;
  press = window.setTimeout(() => { pressed = performance.now(); navigator.vibrate?.(15); canvas.dispatchEvent(new MouseEvent('contextmenu', { clientX, clientY, bubbles: true, cancelable: true })); }, 480);
}, { capture: true });
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) clearTimeout(press); });
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('contextmenu', e => { if (e.isTrusted && (e as PointerEvent).pointerType === 'touch') { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true });
// Al levantar el dedo llega un clic que cerraría el menú recién abierto
canvas.addEventListener('click', e => { if (performance.now() - pressed < 1500) { pressed = -Infinity; e.stopImmediatePropagation(); } }, { capture: true });
canvas.addEventListener('pointerdown', e => {
  down = { x: e.clientX, y: e.clientY };
  if (app.menu) { app.menu = null; app.render(); }
  if (playing() && e.button === 0 && e.shiftKey) { overlay.box = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY }; canvas.setPointerCapture(e.pointerId); }
});
canvas.addEventListener('pointermove', e => { overlay.hover = { x: e.clientX, y: e.clientY }; if (overlay.box) { overlay.box.x1 = e.clientX; overlay.box.y1 = e.clientY; } });
canvas.addEventListener('pointerup', () => {
  if (!overlay.box) return;
  const v = app.view!, found = overlay.inBox().filter(u => u.owner === v.you);
  overlay.box = null;
  if (found.length) { app.selected = new Set(found.map(u => u.id)); app.panel = 'army'; app.render(); }
});
canvas.addEventListener('click', e => {
  if (!playing() || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const v = app.view!, at = { x: e.clientX, y: e.clientY };
  if (app.picking) {
    const p = orbit.focus === app.picking.body ? orbit.pick(at) : null;
    if (p) { const { done } = app.picking; app.picking = null; done(p); app.render(); }
    return;
  }
  if (e.altKey) { const p = orbit.focus === 'earth' ? orbit.pick(at) : null; if (p) send('ping', p); return; }
  const mine = overlay.at(at).filter(u => u.owner === v.you);
  if (mine.length) {
    if (!e.shiftKey && !e.ctrlKey) app.selected.clear();
    for (const u of mine) app.selected.add(u.id);
    app.panel = 'army'; app.render(); return;
  }
  const p = orbit.focus === 'earth' ? orbit.pick(at) : null, c = p && countryAt(shapes, p);
  if (c && nation[c.id]) { app.country = c.id; app.panel = 'country'; app.render(); }
});
canvas.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (!playing() || orbit.focus !== 'earth') return;
  if (app.picking) { app.picking = null; app.render(); return; }
  const v = app.view!, at = { x: e.clientX, y: e.clientY }, p = orbit.pick(at), units = picked().filter(u => !u.carrier && unitType(u.kind).domain !== 'static');
  const missile = picked().find(u => u.kind === 'ballistic' || u.kind === 'hypersonic' || u.kind === 'nuke');
  if (!p || (!units.length && !missile)) return;
  const under = overlay.at(at), foe = under.find(u => u.owner !== v.you), ids = units.map(u => u.id), items: MenuItem[] = [];
  const land = units.filter(u => unitType(u.kind).domain === 'land').map(u => u.id), strike = units.filter(u => unitType(u.kind).attack.land > 0).map(u => u.id);
  const transport = under.find(u => u.owner === v.you && unitType(u.kind).capacity > 0 && !app.selected.has(u.id));
  const c = countryAt(shapes, p), state = c && v.countries[c.id];
  if (foe) items.push({ label: 'Atacar esta unidad', run: () => send('attack', { units: ids, unit: foe.id }) });
  if (transport && land.length) items.push({ label: 'Embarcar aquí', run: () => send('board', { units: land, transport: transport.id }) });
  const planes = units.filter(u => u.kind === 'airlift' && Object.values(v.units).some(x => x.carrier === u.id && x.kind === 'infantry')).map(u => u.id);
  if (planes.length) items.push({ label: 'Saltar en paracaídas', run: () => send('drop', { units: planes, lat: p.lat, lon: p.lon }) });
  if (missile) items.push({ label: missile.kind === 'nuke' ? 'Lanzar el misil estratégico aquí' : 'Lanzar misil aquí', run: () => send('launchMissile', foe ? { unit: missile.id, target: foe.id } : { unit: missile.id, ...p }) });
  if (c && state && nation[c.id] && state.owner !== v.you) {
    if (land.length) items.push({ label: `Invadir ${c.name}`, run: () => send('invade', { units: land, country: c.id }) });
    if (strike.length) items.push({ label: `Bombardear ${c.name}`, run: () => send('attack', { units: strike, country: c.id }) });
  }
  const move = (to: LatLon) => send('move', { units: ids, lat: to.lat, lon: to.lon });
  if (!items.length) { move(p); return; }
  if (ids.length) items.push({ label: 'Mover aquí', run: () => move(p) });
  app.menu = { ...at, items }; app.render();
});
addEventListener('keydown', e => { if (e.key === 'Escape') { app.menu = null; app.picking = null; app.selected.clear(); app.render(); } });

// Solo para las pruebas automáticas de tools/e2e
if (params.has('e2e')) Object.assign(window, { ww: { orbit, world, engine, now, app, send, city: () => city } });

startUi(join);
watchUsage(engine);
void refreshOpen();
setInterval(() => { if (!app.view) void refreshOpen(); }, 4000);
const code = params.get('partida'), name = localStorage.getItem('worldwar.name');
if (code && name && sessionStorage.getItem(`worldwar.token.${code}`)) await join(code, name).catch(() => {});
await world.scene.whenReadyAsync();
document.body.dataset.ready = 'true';
document.querySelector('#loading')!.remove();
