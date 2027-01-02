// Ventana «Jugadores». Uso: players.mjs <url> <carpeta>, con WORLDWAR_ADMINS, WORLDWAR_JUGADORES y WORLDWAR_CLAVE en el servidor
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const [url, dir] = process.argv.slice(2), b = await chromium.launch(launchOptions), errors = [];
const headers = email => ({ 'X-Auth-Request-Email': email, 'X-WorldWar-Clave': process.env.WORLDWAR_CLAVE });
const wait = process.env.CI ? 90000 : 20000, must = (ok, text) => { if (!ok) throw new Error(text); };
const visit = email => fetch(url, { headers: headers(email) }).then(r => r.status);
const page = async (email, viewport = { width: 1280, height: 800 }) => { const c = await b.newContext({ viewport, extraHTTPHeaders: headers(email) }), p = await c.newPage(); p.setDefaultTimeout(wait + 10000); p.on('pageerror', e => errors.push(e.stack)); await p.goto(`${url}/?e2e&ligero`); await p.waitForSelector('.welcome form', { timeout: wait }); return p; };
try {
  must(await visit('berto@gmail.com') === 403, 'entra quien no está dado de alta');
  const ana = await page('ana@ejemplo.com');
  await ana.click('button:has-text("Jugadores")'); await ana.waitForSelector('.asks li'); await ana.screenshot({ path: `${dir}/jugadores-solicitud.png` });
  await ana.click('.asks button:has-text("Aceptar")'); await ana.waitForSelector('.allowed li:has-text("berto@gmail.com")'); must(await visit('berto@gmail.com') === 200, 'el alta no se aplica');
  await ana.fill('.people input', 'clara@ejemplo.com'); await ana.click('.people form button'); await ana.waitForSelector('.allowed li:has-text("clara@ejemplo.com")'); await ana.screenshot({ path: `${dir}/jugadores.png` });
  const berto = await page('berto@gmail.com'); await berto.waitForTimeout(800); must(!(await berto.locator('button:has-text("Jugadores")').count()), 'el botón lo ve quien no administra'); await berto.close();
  await ana.click('.allowed li:has-text("berto@gmail.com") button'); await ana.click('button:has-text("Sí, quitar")'); await ana.waitForSelector('.allowed li:has-text("berto@gmail.com")', { state: 'detached' }); must(await visit('berto@gmail.com') === 403, 'la baja no se aplica'); await ana.close();
  const phone = await page('ana@ejemplo.com', { width: 412, height: 860 }); await phone.click('button:has-text("Jugadores")'); await phone.waitForSelector('.allowed li'); await phone.screenshot({ path: `${dir}/jugadores-movil.png` });
  must(!errors.length, errors.join('\n')); console.log('OK jugadores: solicitud, alta, permisos, baja, móvil');
} catch (e) { console.log('FALLO jugadores', e.message, errors.join('\n')); process.exitCode = 1; }
await b.close();
