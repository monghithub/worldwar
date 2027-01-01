// Mesa de negociación con dos personas sobre la partida MANDOS. Uso: deals.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const open = async t => { const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } }); await ctx.addInitScript(k => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.MANDOS', k); }, t.repeat(32)); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300))); await p.goto(`${url}/?e2e&ligero&partida=MANDOS`); await p.waitForFunction(() => window.ww?.app.view?.phase === 'playing'); return p; };
const a = await open('a'), c = await open('b');
await a.click('.phone'); await a.click('text=Abrir la mesa de negociación'); await a.click('.phone'); await a.waitForSelector('.deal'); await a.screenshot({ path: `${out}/trato-trueque.png` });
const metals = await a.evaluate(() => ww.app.view.me.stock.metals); await a.click('.deal button'); await a.waitForSelector('text=Has propuesto'); await c.click('[data-tab=trade]'); await c.waitForSelector('text=propone 200 de dinero a cambio de 50 de metales'); await c.screenshot({ path: `${out}/trato-oferta.png` }); await c.click('text=/^Aceptar$/'); await a.waitForFunction(m => ww.app.view.me.stock.metals > m + 45, metals);
await c.click('[role=tab]:has-text("Tratado")'); await c.click('text=Capitales a salvo'); await c.screenshot({ path: `${out}/trato-tratado.png` }); await c.click('.deal button'); await a.click('text=/^Aceptar$/'); await c.waitForSelector('text=Tratado en vigor'); assert.deepEqual(await c.evaluate(() => [...ww.app.view.table.treaty.clauses].sort()), ['capitals', 'missiles']);
await a.click('[role=tab]:has-text("Apuesta")'); await a.click('.deal button'); await c.click('text=/^Rechazar$/'); await a.waitForSelector('text=rechaza tu propuesta');
await a.evaluate(() => { ww.app.country = 'PRT'; ww.app.panel = 'country'; ww.app.render(); }); await a.click('text=Anunciar que lo proteges'); await a.waitForSelector('text=Lo proteges'); await a.screenshot({ path: `${out}/trato-proteger.png` });
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK tratos'); await b.close(); process.exit(errors.length ? 1 : 0);
