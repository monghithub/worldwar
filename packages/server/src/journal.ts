import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Decision, Slot } from '@worldwar/sim';

export type Effect = { slot: Slot; n: number; effect: Record<string, number> };
const KEEP = 300;
/** Diario de decisiones de una partida: las últimas en memoria y todas en un fichero JSONL, una por línea. */
export class DecisionLog {
  static dir = '';
  private readonly last: Decision[] = [];
  private readonly file: string;
  constructor(code: string) {
    mkdirSync(DecisionLog.dir, { recursive: true });
    this.file = DecisionLog.path(code);
    if (existsSync(this.file)) for (const line of readFileSync(this.file, 'utf8').split('\n').filter(Boolean).slice(-KEEP * 3)) try { const x = JSON.parse(line) as Decision | Effect | { rewind: number }; if ('rewind' in x) this.cut(x.rewind); else this.keep(x); } catch { /* línea a medias por un corte */ }
  }
  static path(code: string): string { return join(DecisionLog.dir, `${code}.jsonl`); }
  private keep(x: Decision | Effect): void {
    if ('text' in x) { this.last.push(x); if (this.last.length > KEEP) this.last.shift(); return; }
    const d = this.last.find(q => q.slot === x.slot && q.n === x.n); if (d) d.effect = x.effect;
  }
  add(items: (Decision | Effect)[]): void {
    if (!items.length) return;
    for (const x of items) this.keep(x);
    appendFileSync(this.file, items.map(x => JSON.stringify(x)).join('\n') + '\n');
  }
  /** La partida ha vuelto a un momento anterior: lo que vino después deja de contar. */
  rewind(to: number): void { this.cut(to); appendFileSync(this.file, `${JSON.stringify({ rewind: to })}\n`); }
  private cut(to: number): void { this.last.splice(0, this.last.length, ...this.last.filter(d => d.at <= to)); }
  get recent(): readonly Decision[] { return this.last; }
}

const text = (x: unknown, max: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1000) / 1000 : 0);
/** Lo que cuenta una IA externa viene de la red: se recorta y se valida antes de guardarlo. */
export function parseReport(m: unknown): { topic: string; text: string; reason: string; picked: string; total: number; ms: number; options: { id: string; text: string; why: string; score: number; parts: []; risk: number }[] } | null {
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>, title = text(o.text, 160);
  if (!title) return null;
  return { topic: text(o.topic, 12), text: title, reason: text(o.reason, 700), picked: text(o.picked, 60), total: Math.max(0, Math.floor(num(o.total))), ms: Math.max(0, num(o.ms)), options: (Array.isArray(o.options) ? o.options : []).slice(0, 6).filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null).map(x => ({ id: text(x.id, 60), text: text(x.text, 120), why: text(x.why, 240), score: num(x.score), parts: [], risk: num(x.risk) })) };
}
