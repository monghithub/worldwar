import { readFileSync } from 'node:fs';
import { Game, NavGrid, type Command, type Nation, type Slot, type Unit, type UnitKind } from '../src/index.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
export const nations = read('countries') as Nation[];
export const grid = new NavGrid(read('grid'));
export const START = Date.UTC(2027, 0, 1, 9);

export const lobby = () => new Game({ nations, grid }, { code: 'TEST', now: START, seed: 42 });
export function newGame(a = 'ESP', b = 'JPN'): Game {
  const g = lobby();
  g.addPlayer('Ana'); g.addPlayer('Berto');
  ok(g, 0, { type: 'profile', home: a, ready: true }); ok(g, 1, { type: 'profile', home: b, ready: true });
  return g;
}
export function ok(g: Game, slot: Slot, m: Command): void { const e = g.command(slot, m); if (e) throw new Error(`${m.type}: ${e}`); }
export const hours = (g: Game, h: number) => g.tick(h * 60, 1);
export const mine = (g: Game, slot: Slot, kind?: UnitKind): Unit[] => Object.values(g.state.units).filter(u => u.owner === slot && (!kind || u.kind === kind));
export const rich = (g: Game, slot: Slot) => { const s = g.player(slot).stock; for (const k in s) s[k as keyof typeof s] = 1e6; };
export const learn = (g: Game, slot: Slot, ...t: string[]) => { for (const x of t) g.player(slot).techs[x] = true; };
