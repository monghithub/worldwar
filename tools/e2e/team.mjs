// Defensa en equipo con dos personas sobre la partida EQUIPO. Uso: team.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const open = async t => { const ctx = await b.newContext({ viewport: { width: 1200, height: 1000 } }); await ctx.addInitScript(k => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.EQUIPO', k); }, t.repeat(32)); const p = await ctx.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300))); await p.goto(`${url}/?e2e&ligero&partida=EQUIPO`); await p.waitForFunction(() => window.ww?.app.view?.phase === 'playing'); await p.click('.score'); await p.waitForSelector('text=Escudo cifrado'); return p; };
const a = await open('a'), c = await open('b'), half = p => p.evaluate(() => { const l = ww.app.view.threats.find(t => t.lockView).lockView; return { g: l.glyphs, t: l.table }; });
await a.screenshot({ path: `${out}/equipo-a.png` }); await c.screenshot({ path: `${out}/equipo-b.png` });
const [x, y] = [await half(a), await half(c)]; assert.ok(!x.g !== !y.g && !x.t !== !y.t, 'cada persona ve una mitad'); const g = x.g ?? y.g, t = x.t ?? y.t;
await a.fill('[aria-label="Código"]', g.map(i => t[i]).join('')); await a.click('text=Introducir código'); await c.waitForSelector('text=Escudo cifrado', { state: 'detached' });
await a.click('.perks button:nth-child(1)'); await c.waitForSelector('text=ya ha votado'); await c.click('.perks button:nth-child(1)'); await c.waitForFunction(() => ww.app.view.team.perks.length === 2 || ww.app.view.team.offer.mine);
const name = await a.evaluate(() => ww.app.view.threats[0].name), hp = await a.evaluate(() => ww.app.view.threats[0].hp); await a.click(`.panel .actions button:text-is("${name}")`); await c.waitForSelector('text=espera tu llave'); await c.screenshot({ path: `${out}/equipo-llave.png` }); await c.click(`.panel .actions button:text-is("${name}")`); await a.waitForSelector('text=/Recargando/'); assert.ok(await a.evaluate(() => ww.app.view.threats[0].hp) < hp - 400);
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK equipo'); await b.close(); process.exit(errors.length ? 1 : 0);
