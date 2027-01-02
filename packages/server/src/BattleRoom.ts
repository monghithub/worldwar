import { readFileSync } from 'node:fs';
import { Room, ServerError, type Client } from '@colyseus/core';
import { consult, facts, isLab, note, think, TOPICS, DeltaEncoder, Game, NavGrid, RULES, viewFor, type Command, type Decision, type GameState, type GridData, type Nation, type Slot, type Topic } from '@worldwar/sim';
import { DecisionLog, parseReport, type Effect } from './journal.ts';
import type { Store } from './store.ts';
import { Timeline } from './timeline.ts';
import { UsageLog } from './usage.ts';

const data = (f: string) => JSON.parse(readFileSync(new URL(`../../sim/data/${f}.json`, import.meta.url), 'utf8')) as unknown;
const nations = data('countries') as Nation[];
const grid = new NavGrid(data('grid') as GridData);

const TICK_MS = 100;
const VIEW_MS = 500;
const TACTICAL_VIEW_MS = 200;
const SAVE_MS = 15_000;
export const CODE = /^[A-Z0-9]{4,12}$/;

type JoinOptions = { code?: unknown; token?: unknown; name?: unknown };

/** Salas abiertas en este proceso, para anunciar las que esperan rival. */
export const openRooms = new Map<string, BattleRoom>();
/** Cada partida abierta ocupa memoria y procesador: por encima de esto no se abren más. */
const MAX_ROOMS = 30;

/** Partida 1 contra 1. El servidor es la única autoridad y cada jugador recibe solo lo que puede ver. */
export class BattleRoom extends Room {
  static store: Store;
  // Más de dos plazas para que quien se cayó pueda volver antes de que caduque su conexión anterior; onJoin limita a dos jugadores
  override maxClients = 6;
  override maxMessagesPerSecond = 40;

  private game!: Game;
  private tokens: [string | null, string | null] = [null, null];
  private seats: [Client | null, Client | null] = [null, null];
  private encoders: [DeltaEncoder, DeltaEncoder] = [new DeltaEncoder(), new DeltaEncoder()];
  private viewIn = 0;
  private saveIn = SAVE_MS;
  private resumeSpeed = 1;
  /** Última fase vista por el reloj. Una rendición cambia la fase entre dos pasos, así que no basta con comparar dentro de uno. */
  private phase: GameState['phase'] = 'lobby';
  private droppedAt = 0;
  private code = '';
  private log: DecisionLog | null = null;
  private usage: UsageLog | null = null;
  private readonly timeline = new Timeline();
  private readonly advisedAt: [number, number] = [0, 0];

  override onCreate(o: JoinOptions): void {
    if (typeof o.code !== 'string' || !CODE.test(o.code)) throw new ServerError(400, 'Código de partida no válido');
    if (openRooms.has(o.code)) throw new ServerError(409, 'Esa partida ya está abierta: vuelve a intentarlo');
    if (openRooms.size >= MAX_ROOMS) throw new ServerError(503, 'Hay demasiadas partidas abiertas: prueba dentro de un rato');
    this.code = o.code;
    const saved = BattleRoom.store.load(o.code);
    const now = new Date().setUTCHours(9, 0, 0, 0); // a las 9:00 UTC hay luz en Europa, África y buena parte de Asia
    this.game = new Game({ nations, grid }, saved?.state ?? { code: o.code, now, seed: Math.floor(Math.random() * 2 ** 31) });
    if (saved) {
      this.tokens = saved.tokens;
      this.resumeSpeed = this.game.state.speed || 1;
      this.game.state.speed = 0;
      for (const p of this.game.state.players) if (p) p.connected = this.automatic(p.slot);
    }
    this.phase = this.game.state.phase;
    openRooms.set(this.code, this);
    this.setPatchRate(null);
    this.onMessage('command', (client: Client, m: unknown) => this.receive(client, m));
    this.onMessage('report', (client: Client, m: unknown) => this.report(client, m));
    this.onMessage('rewind', (client: Client, m: unknown) => this.rewind(client, m));
    this.onMessage('consult', (client: Client) => this.advise(client));
    this.onMessage('usage', (client: Client, m: unknown) => { const slot = this.seats.indexOf(client) as Slot | -1; if (slot !== -1 && this.usage?.report(slot, m) && this.game.state.phase === 'ended') this.track(); });
    this.onMessage('minds', (client: Client) => this.sendLog(client));
    // Reloj propio: el de la sala lo adelantan también otros temporizadores de Colyseus y su delta no es fiable
    let last = performance.now();
    this.setTimestep(() => { const t = performance.now(); this.update(t - last); last = t; }, TICK_MS);
  }

  /** Plaza que lleva el propio servidor: siempre está conectada. */
  private automatic(slot: Slot): boolean { const r = this.game.state.robots[slot]; return !!r && r !== 'console'; }
  /** Las decisiones solo se enseñan si juega alguna inteligencia; entre dos personas, cada una ve las de su propio piloto. */
  private readable(slot: Slot, of: Slot): boolean { return slot === of || isLab(this.game.state); }
  private sendLog(client: Client): void {
    const slot = this.seats.indexOf(client) as Slot | -1;
    if (slot !== -1 && this.log) client.send('minds', { all: this.log.recent.filter(d => this.readable(slot, d.slot)), points: this.alone ? this.timeline.times : [] });
  }
  private publish(items: (Decision | Effect)[]): void {
    if (!items.length) return;
    (this.log ??= new DecisionLog(this.code)).add(items);
    for (const slot of [0, 1] as const) { const add = items.filter(x => this.readable(slot, x.slot)); if (add.length) this.seats[slot]?.send('minds', { add }); }
  }
  /** Solo juega una persona, o ninguna: se puede volver atrás sin perjudicar a nadie. */
  private get alone(): boolean { const s = this.game.state; return isLab(s) && s.players.filter(p => p && !s.robots[p.slot]).length <= 1; }
  private rewind(client: Client, m: unknown): void {
    const at = (m as { at?: unknown } | null)?.at, old = this.game.state;
    if (!this.seats.includes(client) || typeof at !== 'number' || !Number.isFinite(at)) return;
    if (!this.alone) { client.send('rejected', 'Solo se puede volver atrás jugando contra una inteligencia'); return; }
    const back = this.timeline.back(at);
    if (!back) { client.send('rejected', 'Ese momento ya no está guardado'); return; }
    // La numeración de avisos sigue adelante para que el cliente no los confunda con los ya vistos
    back.seq = Math.max(back.seq, old.seq); back.rewinds = old.rewinds + 1; back.speed = 0;
    for (const p of back.players) if (p) { p.connected = old.players[p.slot]!.connected; p.speedVote = 0; }
    this.game = new Game({ nations, grid }, back);
    (this.log ??= new DecisionLog(this.code)).rewind(back.now);
    // Primero el diario recortado: cuando llega el estado antiguo ya no quedan decisiones futuras
    for (const c of this.seats) if (c) this.sendLog(c);
    this.save(); this.push();
  }
  /** Consejo de todas las inteligencias. Cuesta unos milisegundos, así que se limita a una consulta por segundo. */
  private advise(client: Client): void {
    const slot = this.seats.indexOf(client) as Slot | -1, now = Date.now();
    if (slot === -1 || now - this.advisedAt[slot] < 1000) return;
    this.advisedAt[slot] = now; client.send('advice', { at: this.game.state.now, list: consult(this.game, slot) });
  }
  /** Una IA externa cuenta qué ha decidido y por qué. */
  private report(client: Client, m: unknown): void {
    const slot = this.seats.indexOf(client) as Slot | -1, r = parseReport(m), s = this.game.state;
    if (slot === -1 || !r || s.minds[slot]?.kind !== 'console' || s.phase !== 'playing') return;
    const error = typeof (m as { error?: unknown }).error === 'string' ? String((m as { error: string }).error).slice(0, 160) : null;
    this.publish([note(this.game, slot, { ...r, topic: Object.hasOwn(TOPICS, r.topic) ? r.topic as Topic : 'world', brain: s.minds[slot]!.label, error, facts: facts(viewFor(this.game, slot)) })]);
  }

  override onJoin(client: Client, o: JoinOptions): void {
    if (typeof o.token !== 'string' || !/^[\w-]{16,64}$/.test(o.token)) throw new ServerError(400, 'Identificación no válida');
    let slot = this.tokens.indexOf(o.token) as Slot | -1;
    if (slot === -1) {
      const added = this.game.addPlayer(typeof o.name === 'string' ? o.name : '');
      if (added === null) throw new ServerError(403, 'La partida ya tiene dos jugadores');
      slot = added;
      this.tokens[slot] = o.token;
    }
    const old = this.seats[slot];
    this.seats[slot] = client;
    old?.leave(4001);
    this.encoders[slot] = new DeltaEncoder();
    this.game.player(slot).connected = true;
    const s = this.game.state;
    if (s.phase === 'playing' && s.players.every(p => p?.connected)) {
      s.speed = this.resumeSpeed;
      for (const p of s.players) p!.speedVote = s.speed;
    }
    if (s.minds.some(Boolean)) this.log ??= new DecisionLog(this.code);
    this.push();
  }

  override onLeave(client: Client): void {
    const slot = this.seats.indexOf(client) as Slot | -1;
    if (slot === -1) return; // conexión ya sustituida por otra del mismo jugador
    this.seats[slot] = null;
    const s = this.game.state, p = this.game.player(slot);
    p.connected = false;
    if (s.phase === 'lobby') {
      s.players[slot] = null; this.tokens[slot] = null; s.robots[slot] = null; s.minds[slot] = null;
      // Sin nadie que mire, la inteligencia también se levanta
      const other = (1 - slot) as Slot; if (this.automatic(other)) { s.players[other] = null; s.robots[other] = null; s.minds[other] = null; }
    }
    else if (s.phase === 'playing') {
      this.usage?.drop(slot);
      if (s.speed > 0) this.resumeSpeed = s.speed;
      s.speed = 0;
      this.droppedAt = Date.now();
      for (const q of s.players) q!.speedVote = 0;
    }
    this.save();
    this.push();
  }

  override onDispose(): void {
    if (openRooms.get(this.code) !== this) return; // sala rechazada en onCreate
    this.save();
    openRooms.delete(this.code);
  }

  /** ¿Se pueden descargar las decisiones? Entre dos personas, solo al terminar. */
  get analysable(): boolean { return isLab(this.game.state) || this.game.state.phase === 'ended'; }

  get waiting(): { code: string; host: string } | null {
    const s = this.game.state, [host] = s.players.filter(p => p?.connected);
    return s.phase === 'lobby' && host && s.players.includes(null) ? { code: this.code, host: host.name } : null;
  }

  private receive(client: Client, m: unknown): void {
    const slot = this.seats.indexOf(client) as Slot | -1;
    if (slot === -1 || typeof m !== 'object' || m === null || typeof (m as Command).type !== 'string') return;
    const error = this.game.command(slot, m as Command);
    this.usage?.order(slot, (m as Command).type, error);
    if (error) client.send('rejected', error);
    else {
      if ((m as Command).type === 'speed') this.agreeSpeed(client);
      this.viewIn = Math.min(this.viewIn, 50);
    }
  }

  /** Cambiar la velocidad exige acuerdo; si falta el rival, hay que esperar un minuto antes de seguir sin él. */
  private agreeSpeed(client: Client): void {
    const s = this.game.state, people = s.players.filter(p => p && p.connected && !s.robots[p.slot]), here = people.length ? people : s.players.filter(p => p?.connected);
    if (s.phase !== 'playing') return;
    if (here.length === 2) { if (here[0]!.speedVote === here[1]!.speedVote) s.speed = here[0]!.speedVote; return; }
    // Contra una inteligencia manda quien juega; si la IA por consola se ha caído, tampoco se la espera
    if (here.length === 1 && isLab(s)) { s.speed = here[0]!.speedVote; return; }
    const wait = RULES.reconnectGraceSeconds - (Date.now() - this.droppedAt) / 1000;
    if (wait > 0) { here[0]!.speedVote = 0; client.send('rejected', `Esperando a tu rival: podrás seguir sin él en ${Math.ceil(wait)} s`); return; }
    s.speed = here[0]!.speedVote;
  }

  private update(ms: number): void {
    const s = this.game.state;
    this.game.tick(Math.min(ms, 1000) / 1000);
    // Una partida guardada abre registro cuando vuelve alguien, no al cargarse
    if (!this.usage && s.phase === 'playing' && this.seats.some(Boolean) && UsageLog.worth(s)) this.usage = new UsageLog(s, s.now - s.startedAt > 60_000);
    if (this.seats.some(Boolean)) this.usage?.tick(ms, this.game);
    if (s.phase === 'playing' && (s.speed > 0 || s.tactical)) for (const slot of [0, 1] as const) if (s.minds[slot]) { const t = think(this.game, slot); this.publish([...t.decisions, ...t.effects]); }
    if (this.alone && this.timeline.take(s)) for (const c of this.seats) c?.send('minds', { points: this.timeline.times });
    if (s.phase !== this.phase) { this.phase = s.phase; this.save(); if (s.phase === 'ended') { BattleRoom.store.finish(this.code, s); this.usage?.finish(s); this.track(); } }
    if ((this.viewIn -= ms) <= 0) { this.viewIn = s.tactical ? TACTICAL_VIEW_MS : VIEW_MS; this.push(); }
    if ((this.saveIn -= ms) <= 0) { this.saveIn = SAVE_MS; this.save(); }
  }

  private push(): void {
    for (const slot of [0, 1] as const) {
      const client = this.seats[slot];
      if (client && this.game.state.players[slot]) client.send('delta', this.encoders[slot].encode(viewFor(this.game, slot)));
    }
  }

  /** El registro de uso es secundario: si falla, la partida sigue. */
  private track(): void { if (this.usage) try { BattleRoom.store.track(this.usage.id, this.usage.data); } catch (e) { console.error('No se ha podido guardar el uso:', e); } }
  private save(): void {
    if (this.game.state.phase !== 'lobby') BattleRoom.store.save(this.code, { state: this.game.state, tokens: this.tokens });
    this.track();
  }
}
