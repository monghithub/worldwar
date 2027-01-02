import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Request } from 'express';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Access } from './access.ts';
import { BattleRoom, CODE, openRooms } from './BattleRoom.ts';
import { DecisionLog } from './journal.ts';
import { statics } from './statics.ts';
import { Store } from './store.ts';
import { summarize, type Bots } from './usage.ts';
import bots from './bots.json' with { type: 'json' };

const port = Number(process.env.PORT ?? 2567);
const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const client = path('../../client/dist');
BattleRoom.store = new Store(process.env.WORLDWAR_DB ?? path('../../../data/worldwar.db'));
DecisionLog.dir = process.env.WORLDWAR_LOGS ?? (process.env.WORLDWAR_DB ? `${process.env.WORLDWAR_DB}.decisiones` : path('../../../data/decisiones'));

// En producción se entra con Google y solo quien esté dado de alta (docs/despliegue.md). En local no hay lista.
const { WORLDWAR_ADMINS: admins, WORLDWAR_JUGADORES: players = '/data/jugadores.json', WORLDWAR_CLAVE: key = '', WORLDWAR_CLAVE_CONSOLA: consoleKey = '' } = process.env;
const access = admins ? new Access(admins, players, key, consoleKey) : null;

setInterval(() => BattleRoom.store.forget(), 6 * 3_600_000).unref();
/** El informe de uso es para administradores; en local, para quien está en el propio equipo. */
const mayRead = (req: Request) => (access ? access.isAdmin(access.who(req)) : /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress ?? ''));

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ ...(access && { server: access.server() }), pingInterval: 5000, maxPayload: 8192 }),
  // En producción un único proceso sirve juego, texturas y WebSocket
  express: app => {
    app.get('/api/me', (req, res) => { const email = access?.who(req) ?? null; res.set('Cache-Control', 'no-store').json({ email, admin: access?.isAdmin(email) ?? false, reports: mayRead(req) }); });
    access?.routes(app);
    app.get('/api/open', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json([...openRooms.values()].map(r => r.waiting).filter(Boolean)); });
    app.get('/api/results', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json(BattleRoom.store.results()); });
    app.get('/api/ladder', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json(BattleRoom.store.ladder()); });
    app.get('/api/usage', (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (!mayRead(req)) { res.status(403).json({ error: 'Solo para administradores' }); return; }
      const list = BattleRoom.store.usage();
      if (req.query.raw === undefined) res.json(summarize(list, bots as Bots));
      else res.type('application/x-ndjson').attachment('uso.jsonl').send(list.map(u => `${JSON.stringify(u)}\n`).join(''));
    });
    app.get('/api/decisions/:code', (req, res) => {
      const code = String(req.params.code), room = openRooms.get(code);
      res.set('Access-Control-Allow-Origin', '*');
      if (!CODE.test(code) || !existsSync(DecisionLog.path(code)) || (room && !room.analysable)) { res.status(404).json({ error: 'No hay decisiones de esa partida' }); return; }
      res.type('application/x-ndjson').attachment(`decisiones-${code}.jsonl`).send(readFileSync(DecisionLog.path(code)));
    });
    if (existsSync(client)) app.use(statics(client));
  },
});
server.define('battle', BattleRoom).filterBy(['code']);
await server.listen(port);
console.log(`WorldWar en http://localhost:${port}`);
