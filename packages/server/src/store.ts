import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { outcomeOf, type GameState } from '@worldwar/sim';
import { KEEP_DAYS, type Usage } from './usage.ts';

export type Saved = { state: GameState; tokens: [string | null, string | null] };

export type Result = { endedAt: number; mode: string; a: string; b: string; homeA: string; homeB: string; outcome: 'a' | 'b' | 'both' | 'none'; reason: string; hours: number; daily: string | null };

/** Enfrentamiento para la clasificación de inteligencias; las personas cuentan como una sola. */
export type Duel = { mode: string; a: string; b: string; outcome: 'a' | 'b' };
export type Rank = { name: string; elo: number; played: number; won: number };
/** Elo clásico, partida a partida. */
export function ladder(duels: readonly Duel[]): Rank[] {
  const t = new Map<string, Rank>(), of = (name: string) => t.get(name) ?? t.set(name, { name, elo: 1000, played: 0, won: 0 }).get(name)!;
  for (const d of duels) {
    if (d.a === d.b) continue;
    const a = of(d.a), b = of(d.b), expected = 1 / (1 + 10 ** ((b.elo - a.elo) / 400)), move = 24 * ((d.outcome === 'a' ? 1 : 0) - expected);
    a.elo += move; b.elo -= move; a.played++; b.played++; (d.outcome === 'a' ? a : b).won++;
  }
  return [...t.values()].map(r => ({ ...r, elo: Math.round(r.elo) })).sort((x, y) => y.elo - x.elo);
}
const mindName = (s: GameState, k: 0 | 1) => { const m = s.minds[k]; return !m ? 'Persona' : m.kind === 'console' ? `${m.label} (consola)` : m.kind === 'custom' ? `${m.label} (diseñada)` : m.label; };

const DAY = 86_400_000;
/** Partidas guardadas. Los tokens identifican a cada jugador y nunca viajan al rival. */
export class Store {
  private readonly db: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS games (code TEXT PRIMARY KEY, saved_at INTEGER NOT NULL, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS results (code TEXT PRIMARY KEY, ended_at INTEGER NOT NULL, mode TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, home_a TEXT NOT NULL, home_b TEXT NOT NULL, outcome TEXT NOT NULL, reason TEXT NOT NULL, hours REAL NOT NULL); CREATE TABLE IF NOT EXISTS duels (code TEXT PRIMARY KEY, at INTEGER NOT NULL, mode TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, outcome TEXT NOT NULL)');
    // secure_delete: lo borrado se sobrescribe y no queda en las páginas libres del fichero
    this.db.exec('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS usage (id TEXT PRIMARY KEY, day INTEGER NOT NULL, body TEXT NOT NULL)');
    this.forget();
    // Columna añadida después; en bases ya creadas hay que sumarla
    if (!this.db.prepare('PRAGMA table_info(results)').all().some(c => (c as { name: string }).name === 'daily')) this.db.exec('ALTER TABLE results ADD COLUMN daily TEXT');
  }
  load(code: string): Saved | null {
    const row = this.db.prepare('SELECT body FROM games WHERE code = ?').get(code) as { body: string } | undefined;
    return row ? (JSON.parse(row.body) as Saved) : null;
  }
  /** Apunta una partida terminada. Repetirlo no la duplica. */
  finish(code: string, s: GameState): void {
    const [a, b] = s.players, r = s.result;
    if (!a || !b || !r) return;
    const outcome = outcomeOf(r.reason) !== 'win' ? outcomeOf(r.reason) as 'both' | 'none' : r.winner === 0 ? 'a' : 'b';
    this.db.prepare('INSERT OR IGNORE INTO results (code, ended_at, mode, a, b, home_a, home_b, outcome, reason, hours, daily) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(code, Date.now(), s.mode, a.name, b.name, a.home, b.home, outcome, r.reason, (r.at - s.startedAt) / 3_600_000, s.daily);
    // Con ventajas o vueltas atrás no cuenta para la clasificación
    if (s.minds.some(Boolean) && !s.rewinds && s.edge[0] === s.edge[1] && (outcome === 'a' || outcome === 'b')) this.duel(code, { mode: s.mode, a: mindName(s, 0), b: mindName(s, 1), outcome });
  }
  /** Apunta un resultado en la clasificación. */
  duel(code: string, d: Duel): void { this.db.prepare('INSERT OR IGNORE INTO duels VALUES (?, ?, ?, ?, ?, ?)').run(code, Date.now(), d.mode, d.a, d.b, d.outcome); }
  ladder(): Rank[] { return ladder(this.db.prepare('SELECT mode, a, b, outcome FROM duels ORDER BY at, code').all() as Duel[]); }
  results(limit = 12): Result[] { return this.db.prepare('SELECT ended_at AS endedAt, mode, a, b, home_a AS homeA, home_b AS homeB, outcome, reason, hours, daily FROM results ORDER BY ended_at DESC LIMIT ?').all(limit) as Result[]; }
  save(code: string, s: Saved): void {
    this.db.prepare('INSERT INTO games VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET saved_at = excluded.saved_at, body = excluded.body').run(code, Date.now(), JSON.stringify(s));
  }
  /** Uso de una sesión. Solo se apunta el día, no la hora, y se reescribe entero en cada guardado. */
  track(id: string, u: Usage, now = Date.now()): void {
    this.db.prepare('INSERT INTO usage VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body').run(id, Math.floor(now / DAY), JSON.stringify(u));
  }
  usage(): (Usage & { day: string })[] { return (this.db.prepare('SELECT day, body FROM usage ORDER BY day, id').all() as { day: number; body: string }[]).map(r => ({ day: new Date(r.day * DAY).toISOString().slice(0, 10), ...(JSON.parse(r.body) as Usage) })); }
  /** Borra los registros de uso con más de 90 días. */
  forget(now = Date.now()): void { this.db.prepare('DELETE FROM usage WHERE day < ?').run(Math.floor(now / DAY) - KEEP_DAYS); }
}
