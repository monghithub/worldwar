// Reparto del tiempo de CPU por función en la vista del mundo, partida ESCENA. Uso: profile.mjs <url>
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const b = await chromium.launch(launchOptions), ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
await ctx.addInitScript(k => { localStorage.setItem('worldwar.name', 'X'); sessionStorage.setItem('worldwar.token.ESCENA', k); }, 'a'.repeat(32));
const p = await ctx.newPage(); await p.goto(`${process.argv[2]}/?e2e&partida=ESCENA`); await p.waitForSelector('body[data-ready]', { timeout: 40000 }); await p.waitForTimeout(1500);
const c = await ctx.newCDPSession(p); await c.send('Profiler.enable');
for (const [name, lat, lon, alt] of [['mundo', 32, 8, 13e6], ['europa', 44, 3, 3.2e6]]) {
  await p.evaluate(([la, lo, al]) => { const o = ww.orbit; o.pan = o.flight = null; o.focus = 'earth'; o.at = { lat: la, lon: lo }; o.altitude = al; }, [lat, lon, alt]); await p.waitForTimeout(800);
  const f0 = await p.evaluate(() => ww.engine.frameId); await c.send('Profiler.start'); await p.waitForTimeout(4000);
  const { profile } = await c.send('Profiler.stop'), frames = await p.evaluate(() => ww.engine.frameId) - f0, self = new Map(), step = (profile.endTime - profile.startTime) / profile.samples.length / 1000, by = new Map(profile.nodes.map(n => [n.id, n]));
  for (const id of profile.samples) { const n = by.get(id).callFrame, k = `${n.functionName || '(anónima)'} ${n.url.split('/').pop()}:${n.lineNumber + 1}:${n.columnNumber}`; self.set(k, (self.get(k) ?? 0) + step); }
  console.log(`${name}: ${(frames / 4).toFixed(0)} fps, ms de CPU por fotograma:`); for (const [k, v] of [...self].sort((x, y) => y[1] - x[1]).slice(0, 9)) console.log(`  ${(v / frames).toFixed(2)}  ${k}`);
}
await b.close(); process.exit(0);
