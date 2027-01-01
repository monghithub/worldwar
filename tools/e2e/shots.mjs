// Vistas avanzadas con la GPU real sobre la partida ESCENA (ver scenario.mts). Uso: shots.mjs <url> <carpeta> [webgl]
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, mode] = process.argv.slice(2), tag = mode ?? 'webgpu';
const b = await chromium.launch(launchOptions), errors = [];
const open = async (t, code = 'ESCENA') => {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(([k, c]) => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem(`worldwar.token.${c}`, k); }, [t, code]);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 500)); });
  await p.goto(`${url}/?e2e&partida=${code}${mode === 'webgl' ? '&webgl' : ''}`);
  await p.waitForSelector('body[data-ready]', { timeout: 40000 });
  return p;
};
const a = await open('a'.repeat(32));
await a.waitForTimeout(1500);
const fps = p => p.evaluate(async () => { const { engine } = ww, s = engine.frameId, t = performance.now(); await new Promise(r => setTimeout(r, 600)); return Math.round(((engine.frameId - s) * 1000) / (performance.now() - t)); });
const only = process.env.ONLY?.split(',');
const shot = async (name, set, wait = 300) => { if (only && !only.includes(name)) return; await a.evaluate(set); await a.waitForTimeout(wait); console.log(name.padEnd(12), await fps(a), 'fps'); await a.screenshot({ path: `${out}/${tag}_${name}.png` }); };
const look = (focus, lat, lon, alt, panel = 'null') => `{ const o = ww.orbit; o.pan = o.flight = null; o.focus = '${focus}'; o.at = { lat: ${lat}, lon: ${lon} }; o.altitude = ${alt}; ww.app.panel = ${panel}; ww.app.render(); }`;
// La partida está en pausa mientras falte el rival
await shot('mundo', look('earth', 32, 8, 13e6));
await shot('europa', look('earth', 44, 3, 3.2e6, "'army'"));
await shot('amenazas', look('earth', 38, 8, 6.5e6, "'defense'"));
await shot('peligros', look('earth', 38, 8, 5e6, "'defense'") + "document.querySelector('.panel').scrollTop = 620;");
await shot('politica', look('earth', 38, 8, 6.5e6, "'world'"));
await shot('espias', look('earth', 44, 6, 5e6, "'spies'"));
if (!only || only.includes('caza')) { await a.evaluate(look('earth', 44, 6, 5e6, "'spies'")); await a.waitForTimeout(600); await a.evaluate(() => [...document.querySelectorAll('h3')].find(h => h.textContent === 'La caza').scrollIntoView()); await a.waitForTimeout(300); await a.screenshot({ path: `${out}/${tag}_caza.png`, clip: { x: 0, y: 100, width: 400, height: 750 } }); }
await shot('negocios', look('earth', 38, 8, 6.5e6, "'trade'"));
await shot('fragua', look('earth', 38, 8, 6.5e6, "'trade'") + "setTimeout(() => { document.querySelector('.panel').scrollTop = 900; }, 150);");
await shot('campana', look('earth', 42, 4, 3.4e6, "'country'") + "ww.app.country = 'ITA'; ww.app.render();");
await shot('economia', look('earth', 38, 8, 6.5e6, "'economy'"));
await shot('planeta', look('earth', 38, 18, 6.5e6, "'planet'"));
await shot('senal', look('earth', 20, 0, 13e6, "'space'") + "document.querySelector('.signal')?.scrollIntoView({ block: 'center' })");
await shot('cometa', "ww.app.panel = null; ww.app.render(); ww.app.focusBody('encke')", 6800);
await shot('cometa_lejos', "ww.orbit.altitude = 2e6");
await shot('buscador', "ww.app.panel = null; ww.app.render(); document.querySelector('.view button:nth-of-type(5)').click(); setTimeout(() => { const i = document.querySelector('.finder input'); i.value = 'mar'; i.dispatchEvent(new Event('input')); }, 120);");
await shot('ajustes', "document.querySelector('.finder')?.click(); setTimeout(() => document.querySelector('.view button:nth-of-type(6)').click(), 120);");
await shot('diseno', look('earth', 44, 3, 5e6, "'design'"));
await shot('luna', look('moon', 5, -5, 3.6e6, "'space'"));
await shot('luna_boton', "ww.app.panel = null; ww.app.render(); ww.app.focusBody('moon')", 6500);
await shot('marte', look('mars', 10, 20, 8e6));
await shot('jupiter', look('jupiter', 10, 0, 1.8e8));
await shot('saturno', look('saturn', 22, 0, 2.6e8));
await shot('jupiter_lunas', look('jupiter', 20, 0, 3.2e9));
for (const [id, k] of [['io', 2.7], ['europa', 2.7], ['titan', 2.7], ['enceladus', 2.7], ['triton', 2.7], ['pluto', 2.7], ['ceres', 2.7], ['eros', 4], ['apophis', 4]]) await shot(id, `{ const o = ww.orbit; ww.app.panel = 'space'; ww.app.render(); o.focus='${id}'; ww.app.focusBody('${id}'); o.pan && (o.pan.start = 0); o.flight && (o.flight.start = 0); }`, 600);
await shot('sistema', "ww.app.focusBody('system')", 6800);
await shot('consejos', look('earth', 38, 8, 9e6));
// Una sola escena 3D cada vez: varias a la vez se quitan la GPU
const engineName = await a.evaluate(() => ww.world.engineName);
await a.close();
if (!only || only.includes('final')) {
  const f = await open('a'.repeat(32), 'FINAL'); await f.evaluate(look('earth', 5, -20, 1.6e7)); await f.waitForSelector('.charts'); await f.locator('input[type=range]').fill('40'); await f.waitForTimeout(500); await f.evaluate(() => { const d = document.querySelector('.chronicle'); d.open = true; d.scrollIntoView(); }); await f.screenshot({ path: `${out}/${tag}_cronica.png` }); await f.evaluate(() => { const d = document.querySelector('.chronicle'); d.open = false; d.closest('.ended > div').scrollTop = 0; }); await f.screenshot({ path: `${out}/${tag}_final.png` });
  for (const c of b.contexts()) await c.close();
}
if (!only || only.includes('noche')) {
  const f = await open('a'.repeat(32), 'NOCHE'); await f.waitForFunction(() => ww.app.view.tactical); await open('b'.repeat(32), 'NOCHE'); await f.bringToFront();
  await f.evaluate(() => { ww.send('support', { kind: 'smoke', x: 9, y: 9 }); ww.send('support', { kind: 'barrage', x: 14, y: 11 }); }); await f.waitForTimeout(3700); await f.screenshot({ path: `${out}/${tag}_noche.png` });
  for (const c of b.contexts()) await c.close();
}
if (!only || only.includes('lunar')) {
  const f = await open('a'.repeat(32), 'LUNAR'); await f.waitForFunction(() => ww.app.view.tactical); await f.waitForTimeout(2500); await f.screenshot({ path: `${out}/${tag}_lunar.png` });
  for (const c of b.contexts()) await c.close();
}
if (!only || only.includes('verde')) {
  const f = await open('a'.repeat(32), 'VERDE'); await f.evaluate(look('mars', 15, -70, 8e6)); await f.waitForTimeout(3500); console.log('marte vivo', await f.evaluate(async () => { const s = ww.engine.frameId, t = performance.now(); await new Promise(r => setTimeout(r, 1500)); return Math.round(((ww.engine.frameId - s) * 1000) / (performance.now() - t)); }), 'fps'); await f.screenshot({ path: `${out}/${tag}_verde.png` });
}
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'sin errores', engineName);
await b.close();
process.exit(errors.length ? 1 : 0);
