import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
import express from 'express';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { statics } from '../src/statics.ts';

const dir = mkdtempSync(join(tmpdir(), 'ww-')), put = (f: string, s: string) => { writeFileSync(join(dir, f), s); writeFileSync(join(dir, `${f}.br`), brotliCompressSync(s)); };
let server: Server;
beforeAll(async () => {
  for (const d of ['assets', 'tiles']) mkdirSync(join(dir, d));
  put('index.html', '<p>hola</p>'); put('assets/a-1.js', 'let a = 1'); writeFileSync(join(dir, 'tiles/mar.webp'), 'foto');
  const app = express(); app.use(statics(dir)); await new Promise<void>(ok => { server = app.listen(0, '127.0.0.1', () => ok()); });
});
afterAll(() => { server.close(); rmSync(dir, { recursive: true }); });
const get = (path: string, encoding?: string) => new Promise<{ status?: number; h: Record<string, unknown>; body: Buffer }>((ok, no) => {
  request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path, headers: encoding ? { 'accept-encoding': encoding } : {} }, res => {
    const parts: Buffer[] = []; res.on('data', d => parts.push(d)).on('end', () => ok({ status: res.statusCode, h: res.headers, body: Buffer.concat(parts) }));
  }).on('error', no).end();
});

it('sirve la copia comprimida solo a quien la entiende', async () => {
  const br = await get('/assets/a-1.js?x=1', 'gzip, br'), plain = await get('/assets/a-1.js', 'gzip');
  expect(br.h).toMatchObject({ 'content-encoding': 'br', vary: 'Accept-Encoding' }); expect(br.h['content-type']).toMatch(/javascript/);
  expect(brotliDecompressSync(br.body).toString()).toBe('let a = 1');
  expect(plain.h['content-encoding']).toBeUndefined(); expect(plain.h.vary).toBe('Accept-Encoding'); expect(plain.body.toString()).toBe('let a = 1');
  const home = await get('/', 'br'); expect(home.h['content-type']).toMatch(/html/); expect(brotliDecompressSync(home.body).toString()).toBe('<p>hola</p>');
});
it('el navegador guarda lo que no cambia y pregunta siempre por la portada', async () => {
  expect((await get('/assets/a-1.js', 'br')).h['cache-control']).toMatch(/immutable/); expect((await get('/tiles/mar.webp', 'br')).h['cache-control']).toBe('private, max-age=86400');
  const home = (await get('/', 'br')).h; expect(home['cache-control']).toBe('private, no-cache'); expect(home['content-security-policy']).toMatch(/frame-ancestors 'none'/);
});
it('no sale de su carpeta', async () => { for (const p of ['/../package.json', '/%2e%2e/package.json', '/nada.js']) expect((await get(p, 'br')).status).toBeGreaterThanOrEqual(400); });
