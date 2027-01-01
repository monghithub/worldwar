import { MODES, type ModeId, type View } from '@worldwar/sim';

/** Partidas empezadas en este navegador, para seguirlas desde la portada. */
export type Kept = { code: string; mode: ModeId; home: string; rival: string; rivalHome: string; hour: number; at: number };
const KEY = 'worldwar.games', MAX = 12, EVERY_MS = 20_000;
let last = 0, phase = '';
export function keptGames(): Kept[] { try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Kept[]).filter(k => Object.hasOwn(MODES, k.mode)); } catch { return []; } }
export const forgetGame = (code: string) => localStorage.setItem(KEY, JSON.stringify(keptGames().filter(k => k.code !== code)));
export function keepGame(v: View): void {
  const now = Date.now(); if (v.phase === 'lobby' || (phase === v.phase && now - last < EVERY_MS)) return;
  last = now; phase = v.phase; const rest = keptGames().filter(k => k.code !== v.code);
  if (v.phase === 'playing' && v.rival) rest.unshift({ code: v.code, mode: v.mode, home: v.me.home, rival: v.rival.name, rivalHome: v.rival.home, hour: Math.floor((v.now - v.startedAt) / 3_600_000), at: now });
  localStorage.setItem(KEY, JSON.stringify(rest.slice(0, MAX)));
}
