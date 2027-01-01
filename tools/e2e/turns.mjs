// Sala con modificadores y partida por turnos con dos navegadores. Uso: turns.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const open = async name => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await p.addInitScript(n => localStorage.setItem('worldwar.name', n), name); await p.goto(`${url}/?e2e&ligero&partida=TURNOS`); await p.click('text=/Aceptar la invitación|Entrar en la partida/'); await p.waitForSelector('.lobby'); return p;
};
const a = await open('Ana');
await a.click('text=Reto del día'); await a.waitForFunction(() => ww.app.view.daily);
await a.click('button:has-text("Ajedrez planetario")'); await a.waitForFunction(() => ww.app.view.mode === 'turns' && !ww.app.view.daily);
// El reto deja puestos sus dos modificadores y la lista abierta
const card = await a.evaluate(() => ['storms', 'winter', 'genius'].find(r => !ww.app.view.rules.includes(r))), names = { storms: 'Mar de tormentas', winter: 'Invierno eterno', genius: 'Ciencia desatada' };
await a.click(`.cards button:has-text("${names[card]}")`, { timeout: 8000 }); await a.waitForFunction(() => ww.app.view.rules.length === 3);
const c = await open('Berto'); await a.screenshot({ path: `${out}/sala.png` });
await a.evaluate(() => ww.send('profile', { home: 'ESP' })); await c.evaluate(() => ww.send('profile', { home: 'JPN' }));
for (const p of [a, c]) { await p.waitForFunction(() => ww.app.view.me.home); await p.evaluate(() => ww.send('profile', { ready: true })); }
for (const p of [a, c]) await p.waitForFunction(() => ww.app.view.phase === 'playing');
const clock = p => p.evaluate(() => (ww.app.view.now - ww.app.view.startedAt) / 3.6e6);
assert.equal(await clock(a), 0); await a.click('text=Terminar turno 1'); await a.waitForSelector('text=Esperando al rival'); await a.screenshot({ path: `${out}/turno.png` });
await c.click('text=Terminar turno 1'); await a.waitForFunction(() => ww.app.view.turn.n === 1 && ww.app.view.turn.left === 0, null, { timeout: 25000 });
const h = await clock(a); assert.ok(Math.abs(h - 6) < 0.1, `un turno son 6 h, han pasado ${h}`);
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK turnos'); await b.close(); process.exit(errors.length ? 1 : 0);
