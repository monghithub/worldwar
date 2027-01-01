import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Access, account, parseList } from '../src/access.ts';

const dir = mkdtempSync(join(tmpdir(), 'ww-')), admins = join(dir, 'admins.txt'), file = join(dir, 'jugadores.json'), key = 'k'.repeat(32);
const ANA = 'ana@ejemplo.com', BERTO = 'berto@gmail.com', CLARA = 'clara@ejemplo.com';
const as = (email?: string, k: string | undefined = key) => ({ headers: { ...(email && { 'x-auth-request-email': email }), ...(k && { 'x-worldwar-clave': k }) } });
beforeEach(() => { rmSync(file, { force: true }); writeFileSync(admins, `${ANA}\n`); });
afterAll(() => rmSync(dir, { recursive: true }));
const open = () => new Access(admins, file, key);

describe('quién puede entrar', () => {
  it('lee la lista y reconoce las variantes de Gmail', () => {
    expect(parseList('# nota\n Ana@Ejemplo.com # casa\n\nsin-arroba\n')).toEqual([ANA]);
    expect(account('B.er.to+juegos@googlemail.com')).toBe(BERTO); expect(account('a.b@ejemplo.com')).toBe('a.b@ejemplo.com');
  });
  it('exige la clave del proxy y estar dado de alta', () => {
    const a = open(), ok = (r: ReturnType<typeof as>) => a.allowed(a.who(r));
    expect(ok(as('Ana@ejemplo.com'))).toBe(true);
    for (const r of [as(BERTO), as(), as(ANA, 'x'.repeat(32)), as(ANA, ''), { headers: {} }]) expect(ok(r)).toBe(false);
  });
  it('alta, baja y permanencia al reiniciar', () => {
    const a = open(); expect(a.add('Ber.to@gmail.com', ANA)).toBeNull(); expect(a.allowed(BERTO)).toBe(true); expect(a.isAdmin(BERTO)).toBe(false);
    expect(a.add(BERTO, ANA)).toMatch(/ya puede/); expect(a.add('<b>@x', ANA)).toMatch(/válido/);
    expect(open().allowed(BERTO)).toBe(true); expect(a.remove(BERTO)).toBeNull(); expect(a.remove(ANA)).toMatch(/no está/); expect(open().allowed(BERTO)).toBe(false);
  });
  it('apunta una vez cada solicitud, con límite, y el alta la borra', () => {
    const a = open(); a.ask(BERTO); a.ask(BERTO); expect(a.list().asks).toHaveLength(1);
    a.add(BERTO, ANA); expect(a.list().asks).toHaveLength(0);
    for (let i = 0; i < 60; i++) a.ask(`u${i}@ejemplo.com`); expect(a.list().asks).toHaveLength(50);
  });
  it('no arranca con clave corta, sin administradores o con la lista dañada', () => {
    expect(() => new Access(admins, file, '')).toThrow(); expect(() => new Access(admins, file, key, key)).toThrow(); writeFileSync(file, '{mal'); expect(open).toThrow(); rmSync(file); writeFileSync(admins, '#\n'); expect(open).toThrow();
  });
});

it('por HTTP: filtra antes del juego y solo administra quien debe', async () => {
  const other = 'c'.repeat(32), a = new Access(admins, file, key, other), server = a.server(), app = express(); let reached = 0;
  app.use((_q, _r, next) => { reached++; next(); }); a.routes(app); app.get('/', (_q, r) => { r.send('juego'); });
  server.on('request', app); server.on('upgrade', (_q, s) => { reached++; s.write('HTTP/1.1 101 x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`, origin = `http://${host}`;
  const call = (method: string, path: string, email: string, body?: object, from = origin) => fetch(`${origin}${path}`, { method, headers: { ...as(email).headers, Origin: from, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }).then(r => r.status);
  let dropped: Promise<void> = Promise.resolve();
  const socket = (email: string, from?: string) => new Promise<number>((res, rej) => request(origin, { headers: { ...as(email).headers, ...(from && { Origin: from }), Connection: 'Upgrade', Upgrade: 'websocket' } }, r => { r.resume(); res(r.statusCode!); }).on('upgrade', (_r, s) => { dropped = new Promise(ok => s.on('close', () => ok())); s.on('error', () => {}); s.resume(); res(101); }).on('error', rej).end());

  expect([await call('GET', '/', BERTO), await call('GET', '/api/players', BERTO), await socket(BERTO), reached]).toEqual([403, 403, 403, 0]);
  expect(a.list().asks.map(x => x.email)).toEqual([BERTO]);
  expect(await call('POST', '/api/players', ANA, { email: BERTO }, 'https://otra.ejemplo.com')).toBe(403);
  expect(await call('POST', '/api/players', ANA, { email: 'nada' })).toBe(400);
  expect(await call('POST', '/api/players', ANA, { email: BERTO })).toBe(200);
  expect([await call('GET', '/', BERTO), await call('GET', '/api/players', BERTO), await call('POST', '/api/players', BERTO, { email: CLARA }), await socket(BERTO)]).toEqual([200, 403, 403, 101]);
  // Otra web del dominio no puede abrir la conexión ni crear partidas con la sesión de quien juega
  expect([await socket(BERTO, 'https://otra.ejemplo.com'), await socket(BERTO, 'null'), await socket(BERTO, origin), await call('POST', '/matchmake/joinOrCreate/battle', BERTO, {}, 'https://otra.ejemplo.com')]).toEqual([403, 403, 101, 403]); expect(a.list().asks).toEqual([]);
  expect(await call('DELETE', '/api/players', ANA, { email: BERTO })).toBe(200); await dropped;
  expect(await call('GET', '/', BERTO)).toBe(403); expect(JSON.parse(readFileSync(file, 'utf8')).players).toEqual([]);
  // La consola del servidor: su clave vale para la lista y para nada más
  const remote = (method: string, path: string, k: string, body?: object, who = CLARA) => fetch(`${origin}${path}`, { method, headers: { 'X-WorldWar-Consola': k, 'X-Consola-Quien': who, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) }).then(r => r.status);
  expect([await remote('GET', '/api/players', other), await remote('GET', '/', other), await remote('GET', '/api/playersx', other), await remote('GET', '/api/players', key), await remote('GET', '/api/players', ''), await remote('GET', '/api/players', other, undefined, '')]).toEqual([200, 403, 403, 403, 403, 403]);
  expect(await remote('POST', '/api/players', other, { email: BERTO })).toBe(200); expect(a.list().players[0]).toMatchObject({ email: BERTO, by: CLARA }); expect(await call('GET', '/', CLARA)).toBe(403);
  server.closeAllConnections(); server.close();
});
