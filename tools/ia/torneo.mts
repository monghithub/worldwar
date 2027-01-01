// Partidas completas entre inteligencias, sin navegador ni servidor.
// Uso: npm run torneo -- estratega conquistadora [más…] [--partidas 2] [--modo conquest] [--horas 240] [--guardar]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Store } from '../../packages/server/src/store.ts';
import { BRAINS, FAIR_HOMES, MODES, NavGrid, playMatch, type BrainId, type Decision, type GridData, type ModeId, type Nation, type Slot } from '../../packages/sim/src/index.ts';

const args = process.argv.slice(2), opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1] ?? d; };
const valued = new Set(['--partidas', '--modo', '--horas']), names = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1] ?? '')) as BrainId[];
const mode = opt('modo', 'conquest') as ModeId, rounds = Number(opt('partidas', '2')), limit = Number(opt('horas', '240'));
if (names.length < 2 || names.some(n => !Object.hasOwn(BRAINS, n)) || !Object.hasOwn(MODES, mode) || !(rounds > 0) || !(limit > 0)) {
  console.log(`Uso: npm run torneo -- <inteligencia> <inteligencia> [más…] [--partidas 2] [--modo ${Object.keys(MODES).join('|')}] [--horas 240] [--guardar] [--clasificar]\nInteligencias: ${Object.keys(BRAINS).join(', ')}`); process.exit(1);
}
const read = (f: string) => JSON.parse(readFileSync(new URL(`../../packages/sim/data/${f}.json`, import.meta.url), 'utf8')) as unknown, nations = read('countries') as Nation[], grid = new NavGrid(read('grid') as GridData);
const store = args.includes('--clasificar') ? new Store(process.env.WORLDWAR_DB ?? fileURLToPath(new URL('../../data/worldwar.db', import.meta.url))) : null;
type Row = { won: number; lost: number; even: number; share: number; lands: number; made: number; refused: number };
const table = new Map<string, Row>(names.map(n => [n, { won: 0, lost: 0, even: 0, share: 0, lands: 0, made: 0, refused: 0 }]));

function match(a: BrainId, b: BrainId, i: number): void {
  const homes = FAIR_HOMES[i % FAIR_HOMES.length]!, t0 = performance.now(); let log: Decision[] = [];
  const r = playMatch({ nations, grid }, [{ brain: a }, { brain: b }], { mode, seed: 1000 + i * 7919, homes, hours: limit }, args.includes('--guardar') ? (_, seen) => { log = seen; } : undefined), ids = [a, b] as const;
  for (const k of [0, 1] as const) { const t = table.get(ids[k])!; if (r.winner === null) t.even++; else if (r.winner === k) t.won++; else t.lost++; t.share += r.share[k]; t.lands += r.lands[k]; t.made += r.made[k]; t.refused += r.refused[k]; }
  const side = (k: Slot) => `${BRAINS[ids[k]].name} (${homes[k]}) ${(r.share[k] * 100).toFixed(1)} %, ${r.lands[k]} países`;
  console.log(`${side(0)} | ${side(1)} | ${r.how === 'both' ? `ganan los dos (${r.reason})` : r.how === 'none' ? `pierden los dos (${r.reason})` : r.winner === null ? 'sin decidir' : `gana ${BRAINS[ids[r.winner]].name} por ${r.reason}`} a las ${Math.round(r.hours)} h | ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  if (store && r.winner !== null) store.duel(`T${Date.now()}-${i}`, { mode, a: BRAINS[a].name, b: BRAINS[b].name, outcome: r.winner === 0 ? 'a' : 'b' });
  if (args.includes('--guardar')) { mkdirSync('data/torneos', { recursive: true }); writeFileSync(`data/torneos/${a}-${b}-${mode}-${i}.jsonl`, log.map(d => JSON.stringify(d) + '\n').join('')); }
}
let i = 0;
for (let r = 0; r < rounds; r++) for (let x = 0; x < names.length; x++) for (let y = x + 1; y < names.length; y++) { const [a, b] = r % 2 ? [names[y]!, names[x]!] : [names[x]!, names[y]!]; match(a, b, i); i++; }
const n = ((names.length - 1) * rounds);
console.log(`\n${'Inteligencia'.padEnd(16)}${['Gana', 'Pierde', 'Sin decidir', 'Producción', 'Países', 'Decisiones', 'Rechazadas'].map(t => t.padStart(13)).join('')}`);
for (const [id, t] of [...table].sort((p, q) => q[1].won - p[1].won || q[1].share - p[1].share)) console.log(BRAINS[id as BrainId].name.padEnd(16) + [t.won, t.lost, t.even, `${((t.share / n) * 100).toFixed(1)} %`, (t.lands / n).toFixed(1), Math.round(t.made / n), `${Math.round((t.refused / Math.max(1, t.made + t.refused)) * 100)} %`].map(v => String(v).padStart(13)).join(''));
