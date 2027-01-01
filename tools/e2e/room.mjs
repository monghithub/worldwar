// Dos clientes contra un servidor real: sala, autoridad, niebla, velocidad, caída y partida guardada. Uso: room.mjs <url>
import assert from 'node:assert/strict';
import { Client } from '@colyseus/sdk';
import { applyDelta } from '../../packages/sim/src/view.ts';
const url = process.argv[2] ?? 'http://localhost:2567';
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what) => { for (let i = 0; i < 80; i++) { if (f()) return; await wait(50); } assert.fail('no ocurrió: ' + what); };
const token = () => crypto.randomUUID();
async function join(code, tok, name) {
  const room = await new Client(url).joinOrCreate('battle', { code, token: tok, name });
  room.reconnection.enabled = false;
  const p = { room, v: null, errors: [], cmd: m => room.send('command', m) };
  room.onMessage('delta', d => { p.v = applyDelta(p.v, d); });
  room.onMessage('rejected', e => p.errors.push(e));
  await until(() => p.v, 'primera vista');
  return p;
}
const open = async () => (await fetch(`${url}/api/open`)).json();

const ta = token(), tb = token();
const a = await join('PRUEBA', ta, 'Ana');
assert.deepEqual(await open(), [{ code: 'PRUEBA', host: 'Ana' }]);
let b = await join('PRUEBA', tb, 'Berto');
assert.equal(a.room.roomId, b.room.roomId, 'misma partida');
await assert.rejects(join('PRUEBA', token(), 'Colado'), /dos jugadores/);
assert.deepEqual(await open(), []);

a.cmd({ type: 'profile', home: 'ESP', color: '#ffcc00' }); b.cmd({ type: 'profile', home: 'ESP' });
await until(() => b.errors.length || a.v.me.home === 'ESP', 'país');
b.cmd({ type: 'profile', home: 'JPN', ready: true }); a.cmd({ type: 'profile', ready: true });
await until(() => a.v.phase === 'playing' && b.v.phase === 'playing', 'empieza');
assert.equal(b.v.rival.color, '#ffcc00');
assert.ok(b.errors.some(e => /ya ha elegido/.test(e)), 'país repetido rechazado');

const units = Object.values(a.v.units);
assert.ok(units.length >= 5 && units.every(u => u.owner === 0), 'A no ve las unidades de B');
const inf = units.find(u => u.kind === 'infantry').id;
b.cmd({ type: 'move', units: [inf], lat: 0, lon: 0 });
a.cmd({ type: 'move', units: [inf], lat: 43, lon: 1 });
await until(() => a.v.units[inf].route, 'A mueve');
await until(() => b.errors.some(e => /Selecciona/.test(e)), 'B no puede mover lo ajeno');

a.cmd({ type: 'speed', speed: 10 }); await wait(700);
assert.equal(a.v.speed, 1, 'no basta un voto');
b.cmd({ type: 'speed', speed: 10 });
await until(() => a.v.speed === 10, 'velocidad por acuerdo');
const t0 = performance.now(), g0 = a.v.now;
await wait(3000);
const rate = (a.v.now - g0) / (performance.now() - t0) / 60;
assert.ok(rate > 7.5 && rate < 12.5, `a ×10 el tiempo corre a ×${rate.toFixed(1)}`);

b.room.connection.close(3001);
await until(() => a.v.rival.connected === false && a.v.speed === 0, 'la caída pausa');
a.cmd({ type: 'speed', speed: 1 });
await until(() => a.errors.some(e => /Esperando a tu rival/.test(e)), 'hay que esperar');
b = await join('PRUEBA', tb, 'Otro');
assert.equal(b.v.you, 1); assert.equal(b.v.me.name, 'Berto');
await until(() => a.v.speed === 10 && a.v.rival.connected, 'se reanuda');

const now = a.v.now;
await Promise.all([a.room.leave(), b.room.leave()]);
await wait(400);
const a2 = await join('PRUEBA', ta, 'Ana');
assert.ok(a2.v.now >= now && a2.v.phase === 'playing' && a2.v.units[inf], 'la partida guardada continúa');
await assert.rejects(join('PRUEBA', token(), 'Intruso'), /dos jugadores/);
await assert.rejects(join('../x', token(), 'X'), /válido/);
await a2.room.leave();
console.log('OK sala: aforo, autoridad, niebla, velocidad, caída, guardado');
process.exit(0);
