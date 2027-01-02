// Pantalla táctil y guía. Uso: mobile.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const ctx = await b.newContext({ ...devices['Pixel 7'] }), p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
const shot = n => p.screenshot({ path: `${out}/movil-${n}.png` });
await p.addInitScript(() => localStorage.setItem('worldwar.name', 'Ana')); await p.goto(`${url}/?e2e&ligero`); await p.waitForSelector('.ways'); await p.waitForSelector('#loading', { state: 'hidden' }); await shot('inicio');
await p.tap('.ways button:has-text("Individual")'); await p.tap('text=Crear partida'); await p.waitForSelector('.lobby'); await p.evaluate(() => ww.send('profile', { home: 'ESP' })); await p.waitForFunction(() => ww.app.view.me.home === 'ESP'); await shot('sala');
await p.evaluate(() => ww.send('robot', { brain: 'recluta', home: 'JPN' })); await p.waitForFunction(() => ww.app.view.rival?.ready); await p.evaluate(() => ww.send('profile', { ready: true })); await p.waitForFunction(() => ww.app.view.phase === 'playing'); await p.evaluate(() => ww.send('speed', { speed: 0 })); await p.waitForTimeout(2500); await p.evaluate(() => { ww.app.panel = null; ww.app.render(); }); await p.waitForSelector('[data-hint]', { timeout: 5000 });
const count = await p.$$eval('.tabsbar [data-tab]', x => x.length); assert.ok(count < 9, `menú corto: ${count}`); assert.equal(await p.getAttribute('[data-hint]', 'data-tab'), 'country'); await shot('mapa');

// Los mandos principales caben en la pantalla
const wide = await p.evaluate(() => [...document.querySelectorAll('.top, .tabsbar, .view, .left, .panel')].filter(x => { const r = x.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map(x => x.className)); assert.deepEqual(wide, []);
// Mantener pulsado abre las órdenes; un toque corto no
const cdp = await ctx.newCDPSession(p); await p.evaluate(() => { const u = Object.values(ww.app.view.units).filter(u => u.owner === ww.app.view.you); ww.app.selected = new Set(u.map(x => x.id)); ww.app.panel = null; const o = ww.orbit; o.pan = o.flight = null; o.focus = 'earth'; o.at = { lat: 46.5, lon: 2.5 }; o.altitude = 2.5e6; ww.app.render(); }); await p.waitForTimeout(600);
const touch = async ms => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 206, y: 330 }] }); await p.waitForTimeout(ms); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(300); };
await touch(700); assert.ok(await p.evaluate(() => !!ww.app.menu), 'pulsación larga abre el menú'); await shot('ordenes'); await p.evaluate(() => { ww.app.menu = null; ww.app.render(); }); await touch(80); assert.ok(!(await p.evaluate(() => !!ww.app.menu)));

// La guía señala la pestaña y luego el botón de cada paso
await p.evaluate(() => { ww.app.panel = 'country'; ww.app.country = 'ESP'; ww.app.render(); }); await p.waitForFunction(() => document.querySelector('.panel [data-hint]')); await p.tap('.ask'); await p.waitForSelector('.about'); await shot('panel');
await p.evaluate(() => ww.send('speed', { speed: 1 })); await p.evaluate(() => document.querySelector('.panel [data-hint]').click()); await p.waitForFunction(() => document.querySelector('[data-hint]')?.dataset.tab === 'research', null, { timeout: 8000 }); await p.evaluate(() => { ww.app.panel = 'research'; ww.app.render(); }); await p.waitForFunction(() => document.querySelector('.panel [data-hint]')); await shot('estudios');
await p.tap('.tabsbar >> text=/^Más/'); await p.waitForFunction(() => document.querySelectorAll('.tabsbar [data-tab]').length === 13, null, { timeout: 8000 }); // el repintado llega en el fotograma siguiente
// Al volver a la pestaña, un resumen; y un suceso grave detiene la partida individual
await p.evaluate(() => { ww.app.panel = null; ww.app.render(); ww.send('speed', { speed: 30 }); Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(5000);
await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 70000; Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); Date.now = real; }); await p.waitForSelector('.news'); await shot('resumen'); await p.tap('.news >> text=Seguir');
await p.evaluate(() => ww.send('speed', { speed: 1 })); await p.waitForFunction(() => ww.app.view.speed === 1); await p.evaluate(() => { const v = structuredClone(ww.app.view); v.events.push({ id: 1e9, at: v.now, level: 'bad', text: 'Japón invade tu capital' }); ww.app.session.onView(v); }); await p.waitForFunction(() => ww.app.view.speed === 0, null, { timeout: 5000 });
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK móvil'); await b.close(); process.exit(errors.length ? 1 : 0);
