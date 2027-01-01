// Vistas de la Tierra con la GPU real, con y sin WebGPU. Uso: earth.mjs <url> <carpeta> <etiqueta> [webgl]
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, tag, mode] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [], ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.ESCENA', 'a'.repeat(32)); });
const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 600)));
await p.goto(`${url}/?e2e&partida=ESCENA${mode === 'webgl' ? '&webgl' : ''}`); await p.waitForSelector('body[data-ready]', { timeout: 40000 }); await p.addStyleTag({ content: '#ui, #overlay { display: none !important; }' });
const at = async (name, set) => { await p.evaluate(set); await p.waitForTimeout(1500); const fps = await p.evaluate(async () => { const e = ww.engine, s = e.frameId, t = performance.now(); await new Promise(r => setTimeout(r, 800)); return Math.round(((e.frameId - s) * 1000) / (performance.now() - t)); }); console.log(name, fps, 'fps'); await p.screenshot({ path: `${out}/tierra-${tag}-${name}.png` }); };
const look = (lat, off, alt) => `{ const o = ww.orbit, s = ww.orbit.sky.sun, L = Math.hypot(s.x, s.y, s.z), lon = Math.atan2(s.z, s.x) * 180 / Math.PI; o.pan = o.flight = null; o.focus = 'earth'; o.at = { lat: ${lat}, lon: ((lon + ${off} + 540) % 360) - 180 }; o.altitude = ${alt}; ww.app.panel = null; }`;
await at('cerca', look(36, 20, 6e5)); await at('media', look(20, 35, 2.5e6)); await at('brillo', look(-10, 12, 7e6)); await at('ocaso', look(15, 84, 3.5e6)); await at('sombra', look(14, 62, 9e5)); await at('mar', look(-16, 24, 2.6e6)); await at('global', look(15, 50, 1.6e7));
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK tierra'); await b.close(); process.exit(errors.length ? 1 : 0);
