import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { Access } from './access.ts';
import { BattleRoom, CODE, openRooms } from './BattleRoom.ts';
import { DecisionLog } from './journal.ts';
import { statics } from './statics.ts';
import { Store } from './store.ts';

const port = Number(process.env.PORT ?? 2567);
const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const client = path('../../client/dist');
BattleRoom.store = new Store(process.env.WORLDWAR_DB ?? path('../../../data/worldwar.db'));
DecisionLog.dir = process.env.WORLDWAR_LOGS ?? (process.env.WORLDWAR_DB ? `${process.env.WORLDWAR_DB}.decisiones` : path('../../../data/decisiones'));

// En producción se entra con Google y solo quien esté dado de alta (docs/despliegue.md). En local no hay lista.
const { WORLDWAR_ADMINS: admins, WORLDWAR_JUGADORES: players = '/data/jugadores.json', WORLDWAR_CLAVE: key = '', WORLDWAR_CLAVE_CONSOLA: consoleKey = '' } = process.env;
const access = admins ? new Access(admins, players, key, consoleKey) : null;

const server = new Server({
  greet: false,
  transport: new WebSocketTransport({ ...(access && { server: access.server() }), pingInterval: 5000, maxPayload: 8192 }),
  // En producción un único proceso sirve juego, texturas y WebSocket
  express: app => {
    app.get('/api/me', (req, res) => { const email = access?.who(req) ?? null; res.set('Cache-Control', 'no-store').json({ email, admin: access?.isAdmin(email) ?? false }); });
    access?.routes(app);
    app.get('/api/open', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json([...openRooms.values()].map(r => r.waiting).filter(Boolean)); });
    app.get('/api/results', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json(BattleRoom.store.results()); });
    app.get('/api/ladder', (_req, res) => { res.set('Access-Control-Allow-Origin', '*').json(BattleRoom.store.ladder()); });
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
