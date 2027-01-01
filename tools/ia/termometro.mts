// Datos para el termómetro: cifras a la vista cada seis horas y quién acabó ganando. Uso: tsx termometro.mts <semilla> <partidas>
import { readFileSync } from 'node:fs';
import { BRAINS, facts, FAIR_HOMES, NavGrid, playMatch, viewFor, type BrainId } from '../../packages/sim/src/index.ts';
const read = (f: string) => JSON.parse(readFileSync(new URL(`../../packages/sim/data/${f}.json`, import.meta.url), 'utf8')), world = { nations: read('countries'), grid: new NavGrid(read('grid')) };
const base = Number(process.argv[2]), count = Number(process.argv[3]), ids = Object.keys(BRAINS) as BrainId[];
for (let i = 0; i < count; i++) {
  const n = base * 1000 + i, a = ids[(n * 7) % ids.length]!, b = ids[(n * 7 + 1 + (n * 3) % (ids.length - 1)) % ids.length]!, rows: { slot: number; f: Record<string, number> }[] = []; let next = 6;
  const r = playMatch(world, [{ brain: a }, { brain: b }], { mode: 'conquest', seed: 31 + n * 7919, homes: FAIR_HOMES[n % FAIR_HOMES.length]!, hours: 300 }, g => { const h = (g.state.now - g.state.startedAt) / 3.6e6; if (h < next || g.state.phase !== 'playing') return; next += 6; for (const k of [0, 1] as const) rows.push({ slot: k, f: facts(viewFor(g, k)) }); });
  if (r.winner !== null) for (const x of rows) console.log(JSON.stringify({ m: n, won: x.slot === r.winner ? 1 : 0, ...x.f }));
}
