// Duración de cada modo entre inteligencias, para compararla con la de las personas en el informe de uso.
// Uso: node --import tsx tools/ia/referencia.mts [partidas por modo]. Repetir si cambian las reglas. Un proceso por modo, seis a la vez.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { FAIR_HOMES, MODES, NavGrid, playMatch, type BrainId, type GridData, type ModeId, type Nation } from '../../packages/sim/src/index.ts';
const count = Number(process.argv[2] ?? 8), only = process.argv[3] as ModeId | undefined, LIMIT = 400;
// Las tres de juego más parecido al de una persona; las demás están muy especializadas
const ids: BrainId[] = ['estratega', 'conquistadora', 'aprendiz'];
if (only) {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`../../packages/sim/data/${f}.json`, import.meta.url), 'utf8')) as unknown, world = { nations: read('countries') as Nation[], grid: new NavGrid(read('grid') as GridData) }, hours: number[] = [];
  for (let i = 0; i < count; i++) {
    const r = playMatch(world, [{ brain: ids[i % 3]! }, { brain: ids[(i + 1 + (i >> 1) % 2) % 3]! }], { mode: only, seed: 500 + i * 7919, homes: FAIR_HOMES[i % FAIR_HOMES.length]!, hours: LIMIT });
    if (r.how) hours.push(Math.round(r.hours));
  }
  hours.sort((a, b) => a - b);
  console.log(JSON.stringify({ played: count, decided: hours.length, hours: hours.length ? hours[hours.length >> 1]! : null }));
} else {
  const run = promisify(execFile), modes = Object.keys(MODES) as ModeId[], out: Record<string, unknown> = Object.fromEntries(modes.map(m => [m, null])), queue = [...modes];
  await Promise.all(Array.from({ length: Math.min(6, Math.max(1, availableParallelism() - 2)) }, async () => {
    for (let m = queue.shift(); m; m = queue.shift()) { out[m] = JSON.parse((await run(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), String(count), m])).stdout); console.log(m, out[m]); }
  }));
  writeFileSync(new URL('../../packages/server/src/bots.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
}
