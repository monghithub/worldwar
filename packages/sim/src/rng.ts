/** Aleatorio determinista cuyo estado se guarda con la partida (mulberry32). */
export function nextRandom(s: { random: number }): number {
  s.random = (s.random + 0x6d2b79f5) | 0;
  let t = Math.imul(s.random ^ (s.random >>> 15), 1 | s.random);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
