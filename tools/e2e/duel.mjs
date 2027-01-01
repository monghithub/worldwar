// Dos navegadores reales, de la sala a la partida, usando la interfaz. Uso: duel.mjs <url> <carpeta>
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, out] = process.argv.slice(2);
const b = await chromium.launch(launchOptions);
const errors = [];
const open = async (path = '/?e2e&ligero') => {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(url + path);
  await p.waitForSelector('body[data-ready]', { timeout: 40000 });
  return p;
};
const view = (p, f) => p.evaluate(`(${f})(ww.app.view)`);

// P1: una crea la partida y la otra entra por la lista; P6: el enlace lleva el código
const a = await open(), c = await open();
await a.fill('input[name=name]', 'Ana');
await a.screenshot({ path: `${out}/1_bienvenida.png` });
await a.click('text=Crear partida');
await a.waitForSelector('.lobby');
const code = new URL(a.url()).searchParams.get('partida');
assert.match(await a.textContent('.lobby .link'), new RegExp(`partida=${code}`));
await c.fill('input[name=name]', 'Berto');
await c.click('text=Jugar contra Ana', { timeout: 8000 });
await c.waitForSelector('.lobby');

// P3: país, color y bandera (la propia por defecto, la de otro país, y el editor)
await a.fill('input[type=search]', 'espa');
await a.click('.countries li button:has-text("España")');
await a.waitForFunction(() => ww.app.view.me.flag.iso === 'es');
await c.fill('input[type=search]', 'jap');
await c.click('.countries li button:has-text("Japón")');
await c.click('[role=tab]:has-text("Otro país")');
await c.click('.flaggrid button[title="Brasil"]');
await c.waitForFunction(() => ww.app.view.me.flag.iso === 'br');
await a.click('[role=tab]:has-text("Diseñar")');
await a.selectOption('.editor select >> nth=0', 'nordic');
await a.selectOption('.editor select >> nth=1', 'star');
await c.waitForFunction(() => ww.app.view.rival.flag.layout === 'nordic');
await a.click('button[aria-label="Color #2fbf71"]');
await a.waitForTimeout(700);
await a.screenshot({ path: `${out}/2_sala.png` });
await a.click('.modes button:has-text("Siete llaves"), .modes button:has-text("siete llaves")');
await c.waitForFunction(() => ww.app.view.mode === 'keys');
await a.click('text=Listo para empezar');
await c.click('text=Listo para empezar');
await Promise.all([a, c].map(p => p.waitForFunction(() => ww.app.view.phase === 'playing')));

// Mover con el ratón y comprobar que el rival no lo ve
await a.waitForTimeout(1800);
await a.click('.tabsbar >> text=Ejército');
await a.click('.panel .rows button:has-text("Infantería")');
await a.mouse.click(720, 470, { button: 'right' });
await a.waitForTimeout(400);
if (await a.locator('#ui > menu').count()) await a.click('#ui > menu >> text=Mover aquí');
await a.waitForFunction(() => Object.values(ww.app.view.units).some(u => u.route), null, { timeout: 4000 });
assert.ok(await view(c, 'v => Object.values(v.units).every(u => u.owner === 1)'), 'niebla de guerra');

// T4/E2: producir desde la ficha del país; estudio
await a.click('.tabsbar >> text=Países');
await a.click('.shop button:has-text("Infantería")');
await a.waitForSelector('.jobs li');
await a.click('.tabsbar >> text=Estudios');
await a.click('.tech.ready >> nth=0');
await a.waitForSelector('.tech.doing');
await a.screenshot({ path: `${out}/3_estudios.png` });
await a.click('.tabsbar >> text=Países');
await a.waitForTimeout(400);
await a.screenshot({ path: `${out}/4_partida.png` });

// P7: velocidad por acuerdo
await a.click('.speeds button:has-text("×10")');
await c.waitForSelector('.speeds .asked');
await c.click('.speeds button:has-text("×10")');
await a.waitForFunction(() => ww.app.view.speed === 10);
await a.waitForTimeout(1500);
const clocks = await Promise.all([a, c].map(p => p.evaluate(() => ww.now() - Date.now() * 600)));
assert.ok(Math.abs(clocks[0] - clocks[1]) < 600 * 150, `relojes a ${Math.round(Math.abs(clocks[0] - clocks[1]) / 600)} ms reales`);

// P2: recargar conserva el bando
await c.reload();
await c.waitForFunction(() => window.ww?.app.view?.phase === 'playing', null, { timeout: 40000 });
assert.equal(await view(c, 'v => v.me.name'), 'Berto');

// P4: rendirse y resumen
await c.waitForSelector('body[data-ready]', { timeout: 40000 });
await c.click('.tabsbar >> text=Partida'); await c.click('text=Rendirse'); await c.click('text=Rendirme');
await a.waitForSelector('.ended >> text=Victoria');
await a.waitForTimeout(500);
await a.screenshot({ path: `${out}/5_final.png` });
assert.deepEqual(errors, []);
console.log('OK duelo por la interfaz');
await b.close();
