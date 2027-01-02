import { Client, type Room } from '@colyseus/sdk';
import type { Report } from '../../server/src/usage.ts';
import { applyDelta, type Advice, type Command, type Decision, type Delta, type Slot, type View } from '@worldwar/sim';

const endpoint = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:2567` : location.origin;
const key = (code: string) => `worldwar.token.${code}`;
const RETRY_MS = 2000;

export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
export const openGames = async (): Promise<{ code: string; host: string }[]> => { const r = await fetch(`${endpoint}/api/open`); return r.ok ? r.json() : []; };

export const decisionsUrl = (code: string) => `${endpoint}/api/decisions/${code}`;

export type Result = { endedAt: number; mode: string; a: string; b: string; outcome: 'a' | 'b' | 'both' | 'none'; hours: number; daily: string | null };
export const pastGames = async (): Promise<Result[]> => { const r = await fetch(`${endpoint}/api/results`); return r.ok ? r.json() : []; };

export type Rank = { name: string; elo: number; played: number; won: number };
export const ladder = async (): Promise<Rank[]> => { const r = await fetch(`${endpoint}/api/ladder`); return r.ok ? r.json() : []; };

/** Conexión de un jugador. Mantiene la última vista y se reconecta sola con su identificación. */
export class Session {
  view: View | null = null;
  online = false;
  /** Lo que han decidido las inteligencias, de lo más antiguo a lo más nuevo. */
  decisions: Decision[] = [];
  /** Momentos a los que se puede volver. */
  points: number[] = [];
  advice: { at: number; list: Advice[] } | null = null;
  onView: (v: View) => void = () => {};
  onError: (message: string) => void = () => {};
  private room: Room | null = null;
  private clockAt = 0;
  private clockNow = 0;
  private closed = false;

  private constructor(readonly code: string, private readonly token: string, private readonly name: string) {}

  /**
   * La identificación vive en la pestaña, para que dos ventanas del mismo navegador sean dos jugadores,
   * y una copia en el navegador permite retomar la partida otro día.
   */
  static async join(code: string, name: string, on: Pick<Session, 'onView' | 'onError'>): Promise<Session> {
    const tab = sessionStorage.getItem(key(code)), stored = localStorage.getItem(key(code));
    const open = async (token: string) => { const s = new Session(code, token, name); Object.assign(s, on); await s.connect(); sessionStorage.setItem(key(code), token); return s; };
    if (tab) return open(tab);
    try {
      const s = await open(newToken());
      if (!stored) localStorage.setItem(key(code), s.token);
      return s;
    } catch (e) {
      if (stored) return open(stored); // partida llena: es la nuestra, guardada en este navegador
      throw e;
    }
  }

  private async connect(): Promise<void> {
    const room = await new Client(endpoint).joinOrCreate('battle', { code: this.code, token: this.token, name: this.name });
    room.reconnection.enabled = false;
    this.room = room;
    room.onMessage('rejected', (m: string) => this.onError(m));
    room.onMessage('minds', (m: { all?: Decision[]; add?: (Decision | { slot: Slot; n: number; effect: Record<string, number> })[]; points?: number[] }) => {
      if (m.points) this.points = m.points;
      if (m.all) this.decisions = m.all;
      for (const x of m.add ?? []) if ('text' in x) this.decisions.push(x); else { const d = this.decisions.findLast(q => q.slot === x.slot && q.n === x.n); if (d) d.effect = x.effect; }
      if (this.decisions.length > 600) this.decisions.splice(0, this.decisions.length - 600);
      if (this.view) this.onView(this.view);
    });
    room.onMessage('advice', (m: { at: number; list: Advice[] }) => { this.advice = m; if (this.view) this.onView(this.view); });
    room.send('minds');
    room.onLeave(code => {
      this.online = false;
      if (this.closed) return;
      if (code === 4001) { this.onError('Has abierto esta partida en otra ventana'); return; }
      this.retry();
    });
    await new Promise<void>(done => room.onMessage('delta', (d: Delta) => {
      this.view = applyDelta(this.view, d);
      this.online = true;
      const now = performance.now(), guess = this.gameTime;
      // El reloj local se corrige con suavidad salvo que se haya desviado mucho
      this.clockNow = Math.abs(guess - this.view.now) > this.rate * 1500 + 1 ? this.view.now : guess + (this.view.now - guess) * 0.25;
      this.clockAt = now;
      this.onView(this.view); done();
    }));
  }
  private retry(): void { setTimeout(() => { if (!this.closed) this.connect().catch(() => this.retry()); }, RETRY_MS); }

  /** Milisegundos de juego por milisegundo real. */
  private get rate(): number { const v = this.view; return v && v.phase === 'playing' && !v.tactical ? v.speed * 60 : 0; }
  get gameTime(): number { return this.clockNow + (this.online ? (performance.now() - this.clockAt) * this.rate : 0); }

  send(c: Command): void { if (this.online) this.room?.send('command', c); else this.onError('Sin conexión: reintentando'); }
  /** Datos de uso. Devuelve si se han enviado. */
  usage(m: object): boolean { if (!this.online || !this.room) return false; this.room.send('usage', m); return true; }
  rewind(at: number): void { this.advice = null; if (this.online) this.room?.send('rewind', { at }); }
  consult(): void { if (this.online) this.room?.send('consult'); }
  leave(): void { this.closed = true; void this.room?.leave(); }
}

export type PlayerBook = { admins: string[]; players: { email: string; by: string; at: number }[]; asks: { email: string; at: number }[] };
export const me = async (): Promise<{ email: string | null; admin: boolean; reports: boolean }> => { const r = await fetch(`${endpoint}/api/me`); return r.ok ? r.json() : { email: null, admin: false, reports: false }; };
export type { Report };
export const usageUrl = `${endpoint}/api/usage?raw`;
export const usageReport = async (): Promise<Report> => { const r = await fetch(`${endpoint}/api/usage`); if (!r.ok) throw new Error(r.status === 403 ? 'Solo para administradores' : `El servidor ha respondido ${r.status}`); return r.json(); };
const book = async (r: Response): Promise<PlayerBook> => { const data = await r.json().catch(() => ({})); if (!r.ok) throw new Error(data.error ?? `El servidor ha respondido ${r.status}`); return data; };
export const playerBook = async (): Promise<PlayerBook> => book(await fetch(`${endpoint}/api/players`));
export const changePlayers = async (what: 'add' | 'remove' | 'dismiss', email: string): Promise<PlayerBook> => book(await fetch(`${endpoint}/api/players${what === 'dismiss' ? '/asks' : ''}`, { method: what === 'add' ? 'POST' : 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) }));
