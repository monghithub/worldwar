import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import express, { type Application, type Request, type Response } from 'express';

export type Player = { email: string; by: string; at: number };
export type Ask = { email: string; at: number };
type Book = { players: Player[]; asks: Ask[] };
type Headers = Pick<IncomingMessage, 'headers'>;
const MAX_ASKS = 50, MAX_PLAYERS = 500;

const clean = (s: unknown) => String(s ?? '').trim().toLowerCase();
const valid = (s: string) => s.length <= 254 && /^[^\s@<>"',;:]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s);
/** Gmail entrega en el mismo buzón con puntos, sin ellos o con «+algo»: aquí cuentan como la misma cuenta. */
export function account(email: string): string {
  const [name = '', domain = ''] = clean(email).split('@');
  return domain === 'gmail.com' || domain === 'googlemail.com' ? `${name.replace(/\+.*/, '').replaceAll('.', '')}@gmail.com` : `${name}@${domain}`;
}
/** Un correo por línea; `#` abre un comentario. */
export const parseList = (text: string): string[] => text.split('\n').map(l => clean(l.replace(/#.*/, ''))).filter(valid);
/** La sesión de Google vale para todo el dominio: una página de otra web no puede actuar en nombre de quien juega. */
export const foreign = ({ headers: { origin, host } }: Headers): boolean => !!origin && (!URL.canParse(origin) || new URL(origin).host !== host);
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/**
 * Quién puede entrar. El proxy identifica con Google y pone el correo; la clave demuestra que la petición viene de él y no de
 * otro contenedor de la misma red. Los administradores están en un fichero que el juego no puede escribir; a los jugadores los
 * dan de alta ellos desde la portada. Ante un fallo de lectura no entra nadie.
 */
export class Access {
  private book: Book = { players: [], asks: [] };
  private readonly admins: Map<string, string>;
  private readonly sockets = new Map<string, Set<Duplex>>();
  private readonly file: string;
  private readonly key: string;
  private readonly consoleKey: string;

  constructor(adminsFile: string, file: string, key: string, consoleKey = '') {
    this.file = file; this.key = key; this.consoleKey = consoleKey;
    if (key.length < 32) throw new Error('WORLDWAR_CLAVE necesita al menos 32 caracteres');
    if (consoleKey && (consoleKey.length < 32 || consoleKey === key)) throw new Error('WORLDWAR_CLAVE_CONSOLA necesita al menos 32 caracteres y ser distinta de WORLDWAR_CLAVE');
    this.admins = new Map(parseList(readFileSync(adminsFile, 'utf8')).map(e => [account(e), e]));
    if (!this.admins.size) throw new Error(`No hay ningún administrador en ${adminsFile}`);
    if (existsSync(file)) this.book = JSON.parse(readFileSync(file, 'utf8')) as Book;
  }

  /** Correo de quien pide, solo si la petición viene del proxy. */
  who({ headers }: Headers): string | null {
    const email = clean(headers['x-auth-request-email']);
    return same(String(headers['x-worldwar-clave'] ?? ''), this.key) && valid(email) ? email : null;
  }
  /**
   * Quién firma un cambio hecho desde la consola del servidor, o null si no viene de ella. Tiene su propia clave, solo sirve
   * para la API de jugadores, y es ella quien comprueba que la persona puede administrar.
   */
  fromConsole(req: Headers & Pick<IncomingMessage, 'url'>): string | null {
    const email = clean(req.headers['x-consola-quien']);
    return this.consoleKey && /^\/api\/players(\/|\?|$)/.test(req.url ?? '') && same(String(req.headers['x-worldwar-consola'] ?? ''), this.consoleKey) && valid(email) ? email : null;
  }
  isAdmin = (email: string | null): boolean => !!email && this.admins.has(account(email));
  allowed = (email: string | null): boolean => !!email && (this.isAdmin(email) || this.book.players.some(p => account(p.email) === account(email)));
  list = (): Book & { admins: string[] } => ({ admins: [...this.admins.values()], ...this.book });

  add(email: string, by: string, at = Date.now()): string | null {
    email = clean(email);
    if (!valid(email)) return 'Ese correo no es válido';
    if (this.allowed(email)) return 'Esa cuenta ya puede entrar';
    if (this.book.players.length >= MAX_PLAYERS) return `No caben más de ${MAX_PLAYERS} jugadores`;
    this.save({ players: [...this.book.players, { email, by, at }], asks: this.without(email) });
    return null;
  }
  /** Quita a un jugador y corta lo que tenga abierto. */
  remove(email: string): string | null {
    const id = account(email), players = this.book.players.filter(p => account(p.email) !== id);
    if (players.length === this.book.players.length) return 'Esa cuenta no está en la lista';
    this.save({ ...this.book, players });
    for (const s of this.sockets.get(id) ?? []) s.destroy();
    return null;
  }
  dismiss(email: string): void { this.save({ ...this.book, asks: this.without(email) }); }
  /** Alguien identificado que no está en la lista: queda apuntado una sola vez para que un administrador decida. */
  ask(email: string, at = Date.now()): void {
    if (this.book.asks.some(a => account(a.email) === account(email))) return;
    this.save({ ...this.book, asks: [{ email, at }, ...this.book.asks].slice(0, MAX_ASKS) });
  }
  track(email: string, socket: Duplex): void {
    const id = account(email), set = this.sockets.get(id) ?? new Set<Duplex>();
    this.sockets.set(id, set.add(socket)); socket.once('close', () => { set.delete(socket); if (!set.size) this.sockets.delete(id); });
  }
  private without = (email: string): Ask[] => this.book.asks.filter(a => account(a.email) !== account(email));
  /** Primero al disco: si falla, la lista en memoria no cambia. */
  private save(book: Book): void { writeFileSync(`${this.file}.tmp`, JSON.stringify(book), { mode: 0o600 }); renameSync(`${this.file}.tmp`, this.file); this.book = book; }

  /** Servidor HTTP que filtra antes que nadie: web, API, emparejamiento y WebSocket pasan todos por `emit`. */
  server(): Server {
    const server = createServer(), emit = server.emit.bind(server) as (event: string, ...args: unknown[]) => boolean;
    server.emit = ((event: string, ...args: unknown[]) => {
      if (event !== 'request' && event !== 'upgrade') return emit(event, ...args);
      if (event === 'request' && this.fromConsole(args[0] as IncomingMessage)) return emit(event, ...args);
      const req = args[0] as IncomingMessage, email = this.who(req), known = this.allowed(email);
      if (known && !((event === 'upgrade' || !/^(GET|HEAD)$/.test(req.method ?? '')) && foreign(req))) { if (event === 'upgrade') this.track(email!, args[1] as Duplex); return emit(event, ...args); }
      if (event === 'upgrade') (args[1] as Duplex).end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      else {
        if (email && !known) try { this.ask(email); } catch (e) { console.error('No se ha podido apuntar la solicitud:', e); }
        (args[1] as ServerResponse).writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          .end(email && !known ? `${email} todavía no puede entrar en WorldWar. Tu solicitud ha quedado apuntada: pide a quien administra el juego que la acepte.\n` : 'Acceso no permitido.\n');
      }
      return true;
    }) as Server['emit'];
    return server;
  }

  /** API de la ventana «Jugadores». El permiso se comprueba en cada petición, no solo al pintar el botón. */
  routes(app: Application): void {
    const admin = (req: Request, res: Response): string | null => {
      const remote = this.fromConsole(req), email = this.who(req); res.set('Cache-Control', 'no-store');
      if (remote) return remote;
      if (this.isAdmin(email)) return email;
      res.status(403).json({ error: 'Solo para administradores' }); return null;
    };
    const change = (act: (email: string, by: string) => string | null) => (req: Request, res: Response) => {
      const by = admin(req, res); if (!by) return;
      if (!this.fromConsole(req) && (!req.headers.origin || foreign(req))) { res.status(403).json({ error: 'Petición de otra página' }); return; }
      const error = act(clean((req.body as { email?: unknown } | undefined)?.email), by);
      if (error) res.status(400).json({ error }); else res.json(this.list());
    };
    const json = express.json({ limit: '1kb' });
    app.get('/api/players', (req, res) => { if (admin(req, res)) res.json(this.list()); });
    app.post('/api/players', json, change((email, by) => this.add(email, by)));
    app.delete('/api/players', json, change(email => this.remove(email)));
    app.delete('/api/players/asks', json, change(email => { this.dismiss(email); return null; }));
  }
}
