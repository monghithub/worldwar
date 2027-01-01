// Comprueba qué GPU ve Chrome sin ventana. Uso: node tools/e2e/gpu.mjs
import { chromium } from 'playwright-core';
import { launchOptions } from './browser.mjs';
const b = await chromium.launch(launchOptions);
const p = await b.newPage();
await p.goto('http://localhost:1/').catch(() => {});
await p.goto('chrome://gpu').catch(() => {});
await p.waitForTimeout(1500);
const pg = await b.newPage();
await pg.route('http://localhost/**', r => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
await pg.goto('http://localhost/');
console.log(await pg.evaluate(async () => {
  const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  const gl = document.createElement('canvas').getContext('webgl2');
  const e = gl?.getExtension('WEBGL_debug_renderer_info');
  return { webgpu: a ? { vendor: a.info.vendor, arch: a.info.architecture, desc: a.info.description, fallback: a.info.isFallbackAdapter, maxTex: a.limits.maxTextureDimension2D } : null,
    webgl2: gl && e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null };
}));
await b.close();
