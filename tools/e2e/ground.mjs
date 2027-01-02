// Teselas del suelo: niveles, costuras, antimeridiano y altura mínima, con la GPU real. Uso: ground.mjs <url> <carpeta> [webgl]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, mode] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [], tag = mode === 'webgl' ? 'webgl' : 'webgpu';
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 600)));
let files = 0; p.on('response', r => { if (/\/ground\/\d/.test(r.url())) files++; });
await p.goto(`${url}/?e2e${mode === 'webgl' ? '&webgl' : ''}`); await p.waitForSelector('body[data-ready]', { timeout: 20000 }).catch(() => { console.log('ERRORES', errors.join('\n')); process.exit(1); }); await p.waitForFunction(() => ww.world.ground.ready); await p.addStyleTag({ content: '#ui, #overlay { display: none !important; }' });
const settle = () => p.waitForFunction(() => ww.world.ground.layers[1].patch && ww.world.ground.pending === 0, null, { timeout: 20000 });
const at = async (name, lat, lon, altitude, z) => {
  await p.evaluate(([lat, lon, altitude]) => { const o = ww.orbit; o.pan = o.flight = null; o.focus = 'earth'; o.at = { lat, lon }; o.altitude = altitude; }, [lat, lon, altitude]); await p.waitForTimeout(150); await settle(); await p.waitForTimeout(300);
  const fps = await p.evaluate(async () => { const e = ww.engine, s = e.frameId, t = performance.now(); await new Promise(r => setTimeout(r, 700)); return Math.round(((e.frameId - s) * 1000) / (performance.now() - t)); });
  const now = await p.evaluate(() => ({ z: ww.world.ground.layers[1].patch.z, filled: ww.world.ground.layers[1].filled.filter(Boolean).length })); assert.equal(now.z, z, name); assert.ok(now.filled > 0, name);
  console.log(`${tag} ${name}: nivel ${now.z}, ${now.filled} teselas, ${fps} fps`); await p.screenshot({ path: `${out}/suelo-${tag}-${name}.png` });
};
await at('iberia', 40, -4, 2.2e6, 5); await at('gibraltar-alto', 36.2, -5.6, 1e6, 6); await at('gibraltar', 36.2, -5.6, 4.5e5, 7); await at('gibraltar-bajo', 36.2, -5.6, 1.5e5, 7); await at('nilo', 30.3, 31.1, 4.5e5, 7); await at('noruega', 62, 7, 4.5e5, 7); await at('fiyi', -17.2, 179.95, 4.5e5, 7);
// Arrastrando sin parar no se pierde ninguna tesela y la textura se reutiliza
await p.evaluate(async () => { const o = ww.orbit; for (let i = 0; i < 90; i++) { o.at = { lat: 45 - i * 0.05, lon: i * 0.15 }; o.altitude = 4.5e5; await new Promise(requestAnimationFrame); } }); await settle(); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/suelo-${tag}-arrastre.png` });
// La rueda baja hasta 150 km y no más
await p.mouse.move(640, 360); for (let i = 0; i < 12; i++) await p.mouse.wheel(0, -900); await p.waitForTimeout(200); assert.equal(await p.evaluate(() => ww.orbit.altitude), 150000);
console.log(errors.length ? `ERRORES ${[...new Set(errors)].join('\n')}` : `OK suelo ${tag}, ${files} descargas`); await b.close(); process.exit(errors.length ? 1 : 0);
