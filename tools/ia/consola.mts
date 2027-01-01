// Sienta en una partida a una IA externa que decide desde la consola.
// La IA recibe un texto por la entrada estándar y contesta con JSON por la salida. Nada de lo que llega del juego pasa por el shell.
// Uso: npm run ia -- <CÓDIGO> --orden "<programa>" [--nombre X] [--pais FRA] [--url http://localhost:2567] [--cada 30] [--ver]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Client } from '@colyseus/sdk';
import { applyDelta, BRAINS, choicesOf, facts, NavGrid, type GridData, modeOf, score, TOPICS, type Atlas, type Choice, type Delta, type Nation, type Topic, type View } from '../../packages/sim/src/index.ts';

const args = process.argv.slice(2), opt = (k: string, d = '') => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1] ?? d; };
const code = args[0] && !args[0].startsWith('--') ? args[0].toUpperCase() : '', order = opt('orden'), url = opt('url', 'http://localhost:2567'), every = Math.max(1, Number(opt('cada', '30')) || 30) * 1000, label = (opt('nombre') || order.split(/\s+/)[0]!.split('/').pop() || 'IA').slice(0, 24);
if (!/^[A-Z0-9]{4,12}$/.test(code) || !order) {
  console.log(`Uso: npm run ia -- <CÓDIGO> --orden "<programa que lee texto y contesta JSON>" [opciones]

  --nombre X   nombre en la partida      --pais FRA   país de origen (código de tres letras)
  --cada 30    segundos entre consultas  --url        servidor (http://localhost:2567)
  --ver        muestra el texto completo que recibe la IA

Ejemplos:
  npm run ia -- ABCDE --orden "claude -p"
  npm run ia -- ABCDE --orden "ollama run llama3.2"
  npm run ia -- ABCDE --orden "node tools/ia/ejemplo.mjs"`);
  process.exit(1);
}
const data = (f: string): unknown => JSON.parse(readFileSync(new URL(`../../packages/sim/data/${f}.json`, import.meta.url), 'utf8')), nations = data('countries') as Nation[], atlas: Atlas = { nations, nav: new NavGrid(data('grid') as GridData), nation: Object.fromEntries(nations.map(n => [n.id, n])) };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), dir = new URL('../../data/consola/', import.meta.url), file = new URL(`${code}.token`, dir);
// La ficha permite volver a la misma plaza si se corta el programa
let token: string; try { token = readFileSync(file, 'utf8'); } catch { token = crypto.randomUUID(); mkdirSync(dir, { recursive: true }); writeFileSync(file, token, { mode: 0o600 }); }

let view = null as View | null, rejected: string[] = [];
const room = await new Client(url).joinOrCreate('battle', { code, token, name: label });
room.onMessage('delta', (d: Delta) => { view = applyDelta(view, d); }); room.onMessage('rejected', (e: string) => rejected.push(e)); room.onMessage('minds', () => undefined);
room.onLeave(() => { console.log('Conexión cerrada.'); process.exit(view?.phase === 'ended' ? 0 : 1); });
while (!view) await wait(50);
const now = () => view as View;
const send = async (m: object): Promise<string | null> => { rejected = []; room.send('command', m); await wait(350); return rejected[0] ?? null; };

await send({ type: 'autopilot', brain: 'console', label });
if (now().phase === 'lobby') {
  const taken = now().rival?.home, home = opt('pais').toUpperCase() || ['FRA', 'JPN', 'BRA', 'EGY', 'IND'].find(c => c !== taken)!;
  for (const color of ['#e0793c', '#3ca7e0', '#9be03c']) if (await send({ type: 'profile', color }) === null) break;
  const e = await send({ type: 'profile', home }); if (e) { console.error(`${e}: ${home}`); process.exit(1); }
  console.log(`${label} está en la sala ${code} con ${atlas.nation[home]!.name}. Empezará cuando tu rival confirme.`);
}

type Past = { text: string; result: string }; const past: Past[] = []; let plan = '';
const PER_TOPIC = 6, MODEL = BRAINS.estratega;
/** Opinión de la Estratega: la IA no la ve, pero queda anotada para poder comparar. */
const judge = (c: Choice) => score(c, MODEL.weights, MODEL.bold, {});
function offer(v: View): Choice[] { const all = choicesOf(v, atlas); return (Object.keys(TOPICS) as Topic[]).flatMap(t => all.filter(c => c.topic === t).sort((a, b) => judge(b).score - judge(a).score).slice(0, PER_TOPIC)); }
function prompt(v: View, list: Choice[], max: number): string {
  const mode = modeOf(v), f = facts(v);
  return `Juegas a WorldWar, un juego de estrategia por ordenador para dos jugadores sobre un mapa de la Tierra. Diriges ${atlas.nation[v.me.home]!.name} contra ${v.rival ? atlas.nation[v.rival.home]!.name : 'nadie'}.
Modo: ${mode.name}. Objetivo: ${mode.goal}

SITUACIÓN
${Object.entries(f).map(([k, x]) => `- ${k}: ${x}`).join('\n')}
- recursos: ${Object.entries(v.me.stock).map(([k, x]) => `${k} ${Math.round(x)}`).join(', ')}

${plan ? `TU PLAN ANTERIOR\n${plan}\n\n` : ''}${past.length ? `TUS ÚLTIMAS DECISIONES\n${past.slice(-6).map(p => `- ${p.text}: ${p.result}`).join('\n')}\n\n` : ''}JUGADAS POSIBLES
${list.map((c, i) => `${i + 1}. [${TOPICS[c.topic]}] ${c.text}. ${c.why}`).join('\n')}

Elige entre 0 y ${max} jugadas. Contesta solo con JSON, sin nada más:
{"choices":[{"option":1,"reason":"por qué, en una o dos frases"}],"plan":"qué quieres conseguir en las próximas horas"}
`;
}
function ask(text: string): Promise<string> {
  return new Promise((done, fail) => {
    const p = spawn(order, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] }), limit = setTimeout(() => { p.kill(); fail(new Error('ha tardado más de 3 minutos')); }, 180_000); let out = '';
    p.stdout.on('data', (d: Buffer) => { if (out.length < 200_000) out += d.toString(); });
    p.on('error', e => { clearTimeout(limit); fail(e); }); p.on('close', c => { clearTimeout(limit); if (c) fail(new Error(`ha terminado con código ${c}`)); else done(out); });
    p.stdin.on('error', () => undefined); p.stdin.end(text);
  });
}
/** Busca el primer objeto JSON completo: muchas IA lo envuelven en explicaciones. */
function parse(out: string, n: number, max: number): { picks: { i: number; reason: string }[]; plan: string } {
  for (let a = out.indexOf('{'); a !== -1; a = out.indexOf('{', a + 1)) for (let b = out.lastIndexOf('}'); b > a; b = out.lastIndexOf('}', b - 1)) {
    let o: { choices?: unknown; plan?: unknown }; try { o = JSON.parse(out.slice(a, b + 1)) as typeof o; } catch { continue; }
    if (!Array.isArray(o.choices)) break;
    const seen = new Set<number>(), picks = (o.choices as { option?: unknown; reason?: unknown }[]).map(c => ({ i: Number(c?.option) - 1, reason: typeof c?.reason === 'string' ? c.reason : 'Sin explicación.' })).filter(c => Number.isInteger(c.i) && c.i >= 0 && c.i < n && !seen.has(c.i) && !!seen.add(c.i)).slice(0, max);
    return { picks, plan: typeof o.plan === 'string' ? o.plan.slice(0, 600) : '' };
  }
  throw new Error('no ha contestado con el JSON pedido');
}
async function play(c: Choice, list: Choice[], reason: string, ms: number): Promise<void> {
  let error: string | null = null; for (const o of c.orders) { error = await send(o); if (error) break; }
  const same = list.filter(x => x.topic === c.topic).map(judge).sort((a, b) => b.score - a.score), best = same[0]!;
  const note = c.topic === 'tactics' ? '' : best.id === c.id ? ' (La Estratega haría lo mismo.)' : ` (La Estratega preferiría «${best.text}».)`;
  room.send('report', { topic: c.topic, text: c.text, reason: reason.slice(0, 480) + note, picked: c.id, total: list.length, ms, error, options: same.slice(0, 5).map(({ id, text, why, score: s, risk }) => ({ id, text, why, score: s, risk })) });
  past.push({ text: c.text, result: error ? `rechazada, ${error}` : 'hecha' });
  console.log(`  ${error ? '✗' : '✓'} ${c.text}\n    ${reason}${error ? `\n    Rechazada: ${error}` : ''}`);
}

await send({ type: 'profile', ready: true });
let turn = -1, asked = 0, fails = 0;
for (;;) {
  const v = now();
  if (v.phase === 'ended') { console.log(v.result?.winner === v.you ? 'Ha ganado la IA.' : v.result?.winner === null ? 'Partida sin ganador.' : 'Ha perdido la IA.'); await room.leave(); process.exit(0); }
  // Un asalto dura segundos: lo dirige la Estratega, que no tarda en pensar
  if (v.phase === 'playing' && v.tactical) { const list = offer(v), best = list.map(c => ({ c, s: judge(c).score })).sort((a, b) => b.s - a.s)[0]; if (best && best.s > 0.3) await play(best.c, list, 'Los asaltos van demasiado rápido para consultarte: los dirige la Estratega.', 0); await wait(5000); continue; }
  if (v.phase !== 'playing' || (v.turn ? v.turn.left > 0 || turn === v.turn.n : v.speed === 0 || Date.now() - asked < every)) { await wait(300); continue; }
  const list = offer(v), max = v.turn ? 6 : 3, text = prompt(v, list, max), t0 = Date.now(); asked = t0;
  if (args.includes('--ver')) console.log(text);
  console.log(`Hora ${Math.round((v.now - v.startedAt) / 3.6e6)}: ${list.length} jugadas posibles. Consultando…`);
  try {
    const a = parse(await ask(text), list.length, max), ms = Date.now() - t0; if (a.plan) plan = a.plan; fails = 0;
    console.log(`  ${(ms / 1000).toFixed(1)} s. Plan: ${plan || 'ninguno'}`);
    for (const p of a.picks) await play(list[p.i]!, list, p.reason, ms);
  } catch (e) { console.error(`  La IA ${(e as Error).message}.`); if (++fails >= 5) { console.error('Cinco fallos seguidos: lo dejo.'); await room.leave(); process.exit(1); } }
  if (v.turn) { turn = v.turn.n; await send({ type: 'endTurn', on: true }); }
}
