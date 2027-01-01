// Misiles, escaneo y asalto a la capital con dos navegadores sobre la partida ESCENA. Uso: assault.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, mode] = process.argv.slice(2), tag = mode ?? 'webgpu';
const b = await chromium.launch(launchOptions), errors = [];
const open = async t => {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addInitScript(k => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.ESCENA', k); }, t);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 500)); });
  await p.goto(`${url}/?e2e&partida=ESCENA${mode === 'webgl' ? '&webgl' : ''}`);
  await p.waitForSelector('body[data-ready]', { timeout: 40000 });
  return p;
};
const a = await open('a'.repeat(32));
await a.waitForTimeout(1500);
const fps = p => p.evaluate(async () => { const { engine } = ww, s = engine.frameId, t = performance.now(); await new Promise(r => setTimeout(r, 1200)); return Math.round(((engine.frameId - s) * 1000) / (performance.now() - t)); });
const look = (focus, lat, lon, alt, panel = 'null') => `{ const o = ww.orbit; o.pan = o.flight = null; o.focus = '${focus}'; o.at = { lat: ${lat}, lon: ${lon} }; o.altitude = ${alt}; ww.app.panel = ${panel}; ww.app.render(); }`;
// I3, C6 y C7 con los dos conectados
const c = await open('b'.repeat(32));
await a.waitForFunction(() => ww.app.view.speed === 1);
await a.evaluate(look('earth', 46, 3, 3.4e6));
await a.evaluate(() => { const m = Object.values(ww.app.view.units).filter(u => u.kind === 'ballistic'); for (const x of m) ww.send('launchMissile', { unit: x.id, lat: 52.5, lon: 13.4 }); ww.send('scan', { lat: 52, lon: 12 }); });
await a.waitForTimeout(3000);
assert.ok(await a.evaluate(() => Object.keys(ww.app.view.missiles).length > 0), 'misiles en vuelo');
await a.screenshot({ path: `${out}/misiles.png` });
await a.evaluate(() => ww.send('speed', { speed: 10 })); await c.evaluate(() => ww.send('speed', { speed: 10 }));
await a.waitForFunction(() => ww.app.view.tactical, null, { timeout: 25000 }).catch(async e => { console.log(await a.evaluate(() => { const v = ww.app.view; return JSON.stringify({ speed: v.speed, votes: [v.me.speedVote, v.rival.speedVote], online: ww.app.session.online, now: new Date(v.now), fra: v.countries.FRA, events: v.events.slice(-6).map(x => x.text) }); }), errors); throw e; });
await a.waitForTimeout(2500);
console.log('asalto      ', await fps(a), 'fps');
await a.screenshot({ path: `${out}/asalto_1.png` });
await a.evaluate(() => ww.send('support', { kind: 'smoke', x: 9, y: 6 })); await a.waitForTimeout(700); await a.screenshot({ path: `${out}/asalto_humo.png` });
await a.click('text=Ir a Ministerio');
await a.waitForTimeout(11000);
await a.screenshot({ path: `${out}/asalto_2.png` });
await c.screenshot({ path: `${out}/asalto_defensa.png` });
if (await a.evaluate(() => ww.app.view.tactical?.winner === null)) { await a.evaluate(() => ww.send('support', { kind: 'barrage', x: 17, y: 11 })); await a.waitForTimeout(3600); await a.screenshot({ path: `${out}/asalto_artilleria.png` }); assert.ok(await a.evaluate(() => !ww.app.view.tactical || ww.app.view.tactical.lost > 0), 'edificios derribados'); }
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'sin errores', await a.evaluate(() => ww.world.engineName));
await b.close();
process.exit(errors.length ? 1 : 0);
