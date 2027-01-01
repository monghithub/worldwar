// Juego individual, IA contra IA e IA por consola, desde la portada hasta el análisis. Uso: solo.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const open = async way => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  await p.addInitScript(() => localStorage.setItem('worldwar.name', 'Ana')); await p.goto(`${url}/?e2e&ligero`);
  await p.click(`.ways button:has-text("${way}")`); if (way === 'Individual') await p.screenshot({ path: `${out}/portada.png` });
  if (way === 'Campaña') { await p.screenshot({ path: `${out}/campana-misiones.png` }); await p.click('.missions button'); } else await p.click('text=Crear partida'); await p.waitForFunction(() => ww.app.view); return p;
};
const ready = async p => { await p.click('text=Listo para empezar'); await p.waitForFunction(() => ww.app.view.phase === 'playing'); };

const a = await open('Individual');
await a.waitForSelector('text=Cómo se gana'); await a.evaluate(() => ww.send('profile', { home: 'ESP' }));
await a.waitForFunction(() => ww.app.view.rival?.ready); assert.equal(await a.evaluate(() => ww.app.view.rival.name), 'Estratega');
await a.selectOption('.seat select', 'conquistadora'); await a.waitForFunction(() => ww.app.view.rival?.name === 'Conquistadora'); await a.screenshot({ path: `${out}/sala-individual.png` });
await ready(a); await a.evaluate(() => ww.send('speed', { speed: 30 })); await a.waitForFunction(() => ww.app.view.speed === 30, null, { timeout: 5000 });
await a.waitForFunction(() => ww.app.session.decisions.filter(d => d.effect).length > 2, null, { timeout: 40000 }); await a.evaluate(() => ww.send('speed', { speed: 0 }));
await a.keyboard.press('i'); await a.waitForSelector('.decisions summary'); await a.click('.decisions li:nth-child(4) summary'); await a.screenshot({ path: `${out}/analisis.png` });
await a.click('text=Preguntar a las inteligencias'); await a.waitForSelector('text=Hacerle caso'); await a.waitForTimeout(300); await a.screenshot({ path: `${out}/consejo.png` }); assert.ok(await a.evaluate(() => { const b = [...document.querySelectorAll('.decisions button')].find(x => x.textContent === 'Ver en el mapa'); b?.click(); return !!b; }));
const log = await fetch(`${url}/api/decisions/${await a.evaluate(() => ww.app.view.code)}`); assert.equal(log.status, 200); assert.ok((await log.text()).split('\n').filter(Boolean).every(l => JSON.parse(l)));
await a.evaluate(() => ww.send('speed', { speed: 30 })); await a.waitForFunction(() => ww.app.session.points.length > 1 && ww.app.view.now > ww.app.session.points.at(-1) + 3.6e6, null, { timeout: 25000 }); await a.evaluate(() => ww.send('speed', { speed: 0 })); await a.waitForTimeout(300);
await a.evaluate(() => { document.querySelector('.thermo')?.scrollIntoView(); }); await a.waitForSelector('text=de opciones de ganar'); await a.click('text=Adivina qué eligió'); await a.click('.quiz li:nth-child(1) button'); await a.waitForSelector('.quiz .right'); await a.evaluate(() => document.querySelector('.quiz').scrollIntoView()); await a.screenshot({ path: `${out}/adivina.png` }); await a.click('text=Ver las decisiones');
const mark = await a.evaluate(() => ({ now: ww.app.view.now, to: ww.app.session.points.at(-1) })); await a.evaluate(t => ww.app.session.rewind(t), mark.to); await a.waitForFunction(t => ww.app.view.now === t && ww.app.view.rewinds === 1, mark.to); assert.ok(mark.to < mark.now); assert.ok(await a.evaluate(t => ww.app.session.decisions.every(d => d.at <= t), mark.to), 'las decisiones posteriores se olvidan');
await a.evaluate(() => { document.querySelector('.panel').scrollTop = 1e5; }); const code1 = await a.evaluate(() => ww.app.view.code); await a.goto(`${url}/?e2e&ligero`); await a.evaluate(c => sessionStorage.removeItem(`worldwar.token.${c}`), code1); await a.click('text=Continuar'); await a.waitForFunction(c => ww.app.view?.code === c && ww.app.view.phase === 'playing', code1); await a.context().close();
const q = await open('Campaña'); await q.waitForFunction(() => ww.app.view.phase === 'playing'); assert.equal(await q.evaluate(() => ww.app.view.rival.name + ww.app.view.edge), 'Recluta1.5,0.75'); await q.waitForFunction(() => ww.app.view.calls.length > 0, null, { timeout: 15000 }); await q.evaluate(() => ww.send('surrender')); await q.waitForSelector('text=misión fallida'); await q.screenshot({ path: `${out}/mision.png` }); await q.context().close();

const m = await open('Individual'); await m.evaluate(() => ww.send('profile', { home: 'BRA' })); await m.waitForFunction(() => ww.app.view.rival?.ready); await m.selectOption('.seat select', 'custom'); await m.waitForFunction(() => ww.app.view.rival?.name === 'Mi inteligencia'); await m.fill('.designer input', 'Terremoto'); await m.press('.designer input', 'Tab'); await m.waitForFunction(() => ww.app.view.rival?.name === 'Terremoto'); await m.screenshot({ path: `${out}/disenador.png` }); await m.context().close();
const w = await open('IA contra IA'); await w.evaluate(() => ww.send('profile', { home: 'DEU' })); await w.waitForFunction(() => ww.app.view.rival?.ready && ww.app.view.minds.every(Boolean)); await ready(w); await w.evaluate(() => ww.send('speed', { speed: 30 }));
await w.waitForFunction(() => new Set(ww.app.session.decisions.map(d => d.slot)).size === 2, null, { timeout: 20000 }); await w.waitForTimeout(6000); await w.keyboard.press('i'); await w.waitForTimeout(600); await w.screenshot({ path: `${out}/prioridades.png` }); await w.context().close();

const l = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); l.on('pageerror', e => errors.push(e.message)); await l.goto(`${url}/?e2e&ligero`); await l.click('text=Laboratorio de IA');
await l.selectOption('.setup label:nth-child(2) select', { label: '2' }); await l.selectOption('.setup label:nth-child(3) select', { label: '96 horas de juego' }); await l.click('text=Jugar 6 partidas'); await l.waitForSelector('.league'); await l.waitForSelector('text=Jugar 6 partidas', { timeout: 60000 }); assert.equal(await l.evaluate(() => [...document.querySelectorAll('.league tbody tr')].reduce((t, r) => t + [1, 2, 3].reduce((n, i) => n + Number(r.children[i].textContent), 0), 0)), 12); await l.screenshot({ path: `${out}/laboratorio.png` });
if (process.env.CRIAR) { await l.click('text=Criar una inteligencia'); await l.selectOption('.setup label:nth-child(2) select', { label: '3' }); await l.click('text=Empezar la crianza'); await l.waitForSelector('text=Guardar como mi inteligencia', { timeout: 400000 }); await l.click('text=Guardar como mi inteligencia'); await l.screenshot({ path: `${out}/crianza.png` }); }
else { await l.click('text=Criar una inteligencia'); await l.click('text=Empezar la crianza'); await l.waitForSelector('text=Generación 1'); await l.click('text=Parar'); await l.waitForSelector('text=Empezar la crianza'); } await l.context().close();

const c = await open('Contra una IA por consola'); await c.evaluate(() => ww.send('profile', { home: 'ESP' })); const code = await c.evaluate(() => ww.app.view.code); await c.waitForSelector(`pre:has-text("${code}")`);
const ia = spawn('node', ['--import', 'tsx', 'tools/ia/consola.mts', code, '--orden', 'node tools/ia/ejemplo.mjs', '--nombre', 'Ejemplo', '--url', url, '--cada', '2'], { stdio: 'inherit' });
try {
  await c.waitForFunction(() => ww.app.view.rival?.ready, null, { timeout: 20000 }); await ready(c);
  await c.waitForFunction(() => ww.app.session.decisions.length >= 2, null, { timeout: 30000 }); await c.keyboard.press('i'); await c.click('.decisions li:nth-child(1) summary'); await c.screenshot({ path: `${out}/consola.png` });
  assert.ok((await c.evaluate(() => ww.app.session.decisions)).every(d => d.brain === 'Ejemplo' && d.reason));
} finally { ia.kill(); }
console.log(errors.length ? 'ERRORES ' + [...new Set(errors)].join('\n') : 'OK individual'); await b.close(); process.exit(errors.length ? 1 : 0);
