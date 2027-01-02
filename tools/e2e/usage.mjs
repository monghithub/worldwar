// Registro de uso: aviso en la sala, encuesta al terminar e informe. Uso: usage.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [], wait = process.env.CI ? 90000 : 20000;
const p = await (await b.newContext({ viewport: { width: 1280, height: 860 } })).newPage(); p.setDefaultTimeout(wait);
p.on('pageerror', e => errors.push(e.stack)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
await p.addInitScript(() => localStorage.setItem('worldwar.name', 'Maricarmen')); await p.goto(`${url}/?e2e&ligero`);
await p.click('.ways button:has-text("Individual")'); await p.click('text=Crear partida'); await p.waitForFunction(() => ww.app.view);
await p.click('.notice summary'); await p.locator('.notice').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${out}/uso-aviso.png` });
await p.evaluate(() => ww.send('profile', { home: 'ESP' })); await p.waitForFunction(() => ww.app.view.rival?.ready); await p.click('text=Listo para empezar'); await p.waitForFunction(() => ww.app.view.phase === 'playing');
await p.keyboard.press('i'); await p.evaluate(() => ww.send('move', { units: [], lat: 0, lon: 0 })); await p.waitForTimeout(4000);
await p.evaluate(() => ww.send('surrender')); await p.waitForSelector('.survey'); await p.screenshot({ path: `${out}/uso-encuesta.png` });
for (const text of ['Bastante', 'Difícil', 'Bien', 'Sí']) await p.click(`.survey button:text-is("${text}")`);
await p.click('text=Enviar respuestas'); await p.waitForSelector('text=Tus respuestas están guardadas');
const code = await p.evaluate(() => ww.app.view.code), raw = async () => (await fetch(`${url}/api/usage?raw`)).text();
let text = ''; for (let i = 0; i < 40 && !text.includes('"clear":4'); i++) { await p.waitForTimeout(250); text = await raw(); }
assert.equal((await (await fetch(`${url}/api/results`)).json()).length, 1, 'la rendición llega al salón de la fama');
const [u] = text.trim().split('\n').map(l => JSON.parse(l));
assert.equal(u.end, 'surrender'); assert.deepEqual(u.seats[0].survey, { clear: 4, hard: 4, length: 2, again: 3 }); assert.equal(u.seats[0].rejects.move, 1); assert.ok(u.seats[0].panels.mind.seconds >= 2, 'el panel abierto cuenta'); assert.equal(u.seats[1], null);
for (const secret of [code, 'Maricarmen', 'ESP']) assert.ok(!text.includes(secret), `el registro contiene ${secret}`);
await p.goto(`${url}/?e2e&ligero`); await p.click('button:text-is("Informe")'); await p.waitForSelector('.report table'); await p.screenshot({ path: `${out}/uso-informe.png` });
await p.setViewportSize({ width: 412, height: 860 }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/uso-informe-movil.png` });
console.log(errors.length ? `ERRORES ${errors.join('\n')}` : 'OK uso: aviso, encuesta, registro sin nombres, informe'); await b.close(); process.exit(errors.length ? 1 : 0);
