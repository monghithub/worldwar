// Mira un modo en marcha: partida individual unos segundos a ×30 y captura del panel Partida. Uso: peek.mjs <url> <carpeta> <modo,modo…>
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out, modes] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
for (const mode of modes.split(',')) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await p.addInitScript(() => localStorage.setItem('worldwar.name', 'Ana')); await p.goto(`${url}/?e2e`); await p.click('.ways button:has-text("IA contra IA")'); await p.click('text=Crear partida'); await p.waitForFunction(() => ww.app.view);
  await p.evaluate(m => { ww.send('mode', { mode: m }); ww.send('profile', { home: 'ESP' }); }, mode); await p.waitForFunction(() => ww.app.view.rival?.ready && ww.app.view.minds.every(Boolean)); await p.screenshot({ path: `${out}/modo-${mode}-sala.png` });
  await p.click('text=Listo para empezar'); await p.waitForFunction(() => ww.app.view.phase === 'playing'); await p.evaluate(() => ww.send('speed', { speed: 30 })); await p.waitForTimeout(Number(process.env.SECONDS_IN ?? 14) * 1000);
  await p.evaluate(() => { ww.send('speed', { speed: 0 }); if (ww.app.view.phase === 'playing') { const e = ww.app.view.arena.eye; if (e) ww.app.focusOn(e); ww.app.panel = 'match'; ww.app.render(); } }); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/modo-${mode}.png` }); await c.close();
}
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK modos'); await b.close(); process.exit(errors.length ? 1 : 0);
