// Maniobras a mano sobre la partida MANDOS. Uso: helm.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [], ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.MANDOS', 'a'.repeat(32)); });
const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
await p.goto(`${url}/?e2e&ligero&partida=MANDOS`); await p.waitForFunction(() => window.ww?.app.view?.phase === 'playing'); await p.keyboard.press('t'); await p.waitForSelector('text=Pilotar el aterrizaje');
const shot = n => p.screenshot({ path: `${out}/mandos-${n}.png` }), close = () => p.click('.helm header button');

await p.click('text=Pilotar el aterrizaje >> nth=0'); await p.waitForTimeout(400); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(1800); await shot('luna'); await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(300); await p.keyboard.up('ArrowLeft');
await p.waitForSelector('.helm [role=status]', { timeout: 60000 }); const said = await p.textContent('.helm [role=status] b'); await p.waitForFunction(() => ww.app.view.missions.n1.grade !== undefined); assert.equal(`${['Accidente', 'Brusco', 'Bueno', 'Perfecto'][await p.evaluate(() => ww.app.view.missions.n1.grade)]}.`, said, 'cliente y servidor dan la misma nota'); await close();
assert.equal(await p.evaluate(() => ww.app.panel), 'space', 'los mandos no activan los atajos');

await p.click('text=Pilotar el aterrizaje'); await p.waitForTimeout(300); await shot('titan'); await close();
await p.click('text=Asistencia gravitatoria'); await p.waitForTimeout(300); await p.click('text=Comprometer el rumbo'); await p.waitForSelector('text=/el resto del viaje|evita el choque|lado equivocado/', { timeout: 8000 }); await shot('sobrevuelo'); assert.ok(await p.evaluate(() => ww.app.view.missions.n2.slung !== undefined)); await close();
await p.click('text=Observar una estrella'); await p.waitForSelector('text=Anunciar el descubrimiento'); await p.waitForTimeout(300); await shot('estrella'); await p.click('text=Anunciar el descubrimiento'); await p.waitForSelector('text=/Nuevas medidas|Exoplaneta confirmado/'); await close();
await p.evaluate(() => [...document.querySelectorAll('.atlas button')].find(x => x.textContent.startsWith('Marte')).click()); await p.click('text=Sacar el rover'); await p.waitForSelector('.rover .me'); const k = await p.evaluate(() => { const r = ww.app.view.pilot.rovers.b1; return [['ArrowUp', -9], ['ArrowDown', 9], ['ArrowLeft', -1], ['ArrowRight', 1]].find(([, d]) => r.cells[r.y * 9 + r.x + d] !== '#')[0]; }); await p.keyboard.press(k); await p.waitForFunction(() => ww.app.view.pilot.rovers.b1.battery < 14); await p.waitForTimeout(300); await shot('rover'); await p.keyboard.press('Escape'); await p.waitForSelector('.helm', { state: 'detached' });
await p.evaluate(() => [...document.querySelectorAll('h3')].find(x => x.textContent === 'Telescopio').scrollIntoView()); await p.waitForTimeout(300); await shot('cuaderno');
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : `OK mandos (${said})`); await b.close(); process.exit(errors.length ? 1 : 0);
