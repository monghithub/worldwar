import { HOUR, type GameState } from '@worldwar/sim';

const EVERY_H = 6, KEEP = 40;
/** Puntos a los que se puede volver cuando solo juega una persona. Viven en memoria mientras la sala está abierta. */
export class Timeline {
  private points: { at: number; body: string }[] = [];
  /** Guarda un punto si toca. Devuelve true si lo ha guardado. */
  take(s: GameState): boolean {
    const last = this.points.at(-1);
    if (s.phase !== 'playing' || s.tactical || (last && s.now - last.at < EVERY_H * HOUR)) return false;
    this.points.push({ at: s.now, body: JSON.stringify(s) });
    // Al llenarse se aclara la primera mitad, para conservar siempre el principio
    if (this.points.length > KEEP) this.points = this.points.filter((_, i) => i === 0 || i > KEEP / 2 || i % 2 === 0);
    return true;
  }
  get times(): number[] { return this.points.map(p => p.at); }
  /** Estado del último punto anterior a ese instante; lo posterior se olvida. */
  back(to: number): GameState | null {
    const i = this.points.findLastIndex(p => p.at <= to);
    if (i === -1) return null;
    this.points.length = i + 1;
    return JSON.parse(this.points[i]!.body) as GameState;
  }
}
