// Lo que se ve: eclipses, observatorio, auroras, apagones y cámara de fotos. Uso: sky.mjs <url> <carpeta> [webgl]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, mode] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [], tag = mode ? `cielo-${mode}` : 'cielo';
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })).newPage();
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 500)));
await p.addInitScript(() => localStorage.setItem('worldwar.name', 'Ana')); await p.goto(`${url}/?e2e${mode ? `&${mode}` : ''}`); await p.waitForFunction(() => document.body.dataset.ready);
/** Brillo medio de una zona cuadrada del planeta. */
const light = (x, y, r = 12) => p.evaluate(([x, y, r]) => new Promise(ok => ww.engine.onEndFrameObservable.addOnce(() => { const c = document.createElement('canvas'), k = c.getContext('2d'), v = document.querySelector('#view'), f = v.width / v.clientWidth; c.width = c.height = r * 2; k.drawImage(v, (x - r) * f, (y - r) * f, r * 2 * f, r * 2 * f, 0, 0, r * 2, r * 2); const d = k.getImageData(0, 0, r * 2, r * 2).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; ok(s / (d.length / 4) / 3); })), [x, y, r]);
const see = async (title, n, name, shift = 0) => { await p.click(`.events button:has-text("${title}") >> nth=${n}`); await p.click('text=Ir al máximo'); if (shift) await p.evaluate(h => { const e = document.querySelector('.timeline input'); e.value = Number(e.value) + h * 3.6e6; e.dispatchEvent(new Event('input')); }, shift); await p.waitForFunction(() => !ww.orbit.flight && !ww.orbit.pan); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${tag}-${name}.png` }); };

await p.click('text=Observatorio'); await see('Eclipse total de Sol', 0, 'sol'); const dark = await light(720, 450); await p.evaluate(() => { const e = document.querySelector('.timeline input'); e.value = e.min; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(500); const day = await light(720, 450); assert.ok(dark < day * 0.5, `la sombra oscurece: ${dark} frente a ${day}`);
await see('Eclipse total de Luna', 0, 'luna'); await see('Solsticio de diciembre', 0, 'solsticio');
await p.click('text=Volver'); await p.waitForSelector('.welcome');

await p.click('.ways button:has-text("Individual")'); await p.click('text=Crear partida'); await p.waitForFunction(() => ww.app.view); await p.evaluate(() => ww.send('profile', { home: 'DEU' })); await p.waitForFunction(() => ww.app.view.rival?.ready); await p.click('text=Listo para empezar'); await p.waitForFunction(() => ww.app.view.phase === 'playing'); await p.evaluate(() => ww.send('speed', { speed: 0 }));
await p.keyboard.press('c'); await p.waitForSelector('text=Guardar imagen');
await p.evaluate(() => { const t = ww.app.session.gameTime; window.storm = setInterval(() => { ww.app.view.storm = { from: t - 9e6, until: t + 9e7, hit: true }; }, 20); ww.orbit.flyTo('earth', { lat: 62, lon: -150 }, 5e6); }); await p.waitForTimeout(9000); await p.screenshot({ path: `${out}/${tag}-aurora.png` });
// América del Norte de noche, con y sin suministro en Estados Unidos
await p.evaluate(() => { clearInterval(window.storm); ww.app.view.storm = null; ww.orbit.flyTo('earth', { lat: 38, lon: -100 }, 3.5e6); }); await p.waitForTimeout(3000); await p.screenshot({ path: `${out}/${tag}-luces.png` }); const on = await light(720, 450, 200);
await p.evaluate(async () => { const s = await (await fetch('/tiles/countries.json')).json(); ww.world.paintLights(s, id => (id === 'USA' ? 0.05 : 1)); }); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${tag}-apagon.png` }); const off = await light(720, 450, 200); assert.ok(off < on, `el apagón se nota: ${off} frente a ${on}`);
const [file] = await Promise.all([p.waitForEvent('download'), p.click('text=Guardar imagen')]); await file.saveAs(`${out}/${tag}-foto.png`); await p.keyboard.press('Escape'); await p.waitForSelector('.tabsbar');
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : `OK cielo (sombra ${dark.toFixed(0)}/${day.toFixed(0)}, luces ${off.toFixed(1)}/${on.toFixed(1)})`); await b.close(); process.exit(errors.length ? 1 : 0);
