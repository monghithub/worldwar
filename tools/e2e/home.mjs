// Pantalla de inicio. Uso: home.mjs <url> <carpeta>
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const b = await chromium.launch(launchOptions), p = await b.newPage({ viewport: { width: 1440, height: 860 } }), errors = [];
p.on('pageerror', e => errors.push(e.stack)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
p.setDefaultTimeout(process.env.CI ? 100000 : 30000); await p.goto(`${process.argv[2]}/`);
const ok = await p.waitForSelector('.results li', { timeout: process.env.CI ? 90000 : 15000 }).then(() => true, () => false);
await p.screenshot({ path: `${process.argv[3]}/inicio.png` });
console.log(ok ? 'OK inicio' : 'FALLO inicio', errors.join('\n')); await b.close(); process.exit(ok && !errors.length ? 0 : 1);
