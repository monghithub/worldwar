import { describe, expect, it } from 'vitest';
import { atWar, MAX_AGENTS, OPS, viewFor, visibleChance, type Agent, type Game, type OpKind } from '../src/index.ts';
import { hours, learn, mine, newGame, ok, rich } from './helpers.ts';

/** Agente en su sitio; `luck` fuerza el resultado probando semillas. */
const plant = (country: string) => { const g = newGame(); rich(g, 0); rich(g, 1); ok(g, 0, { type: 'recruit' }); const a = g.player(0).network.agents[0]!; ok(g, 0, { type: 'assign', agent: a.id, country }); hours(g, 3.1); return { g, a }; };
const run = (op: OpKind, want: boolean, country = 'JPN', prepare: (g: Game, a: Agent) => void = () => {}) => {
  for (let seed = 1; seed < 60; seed++) {
    const { g, a } = plant(country); prepare(g, a); g.state.random = seed * 7919; ok(g, 0, { type: 'operate', agent: a.id, op }); const before = a.skill; hours(g, 4.1);
    const won = a.skill > before; if (won === want) return { g, a };
  }
  throw new Error('no ha salido ese resultado');
};

describe('espionaje', () => {
  it('reclutar tiene tope y el rival no ve la red', () => {
    const g = newGame(); rich(g, 0); for (let i = 0; i < MAX_AGENTS; i++) ok(g, 0, { type: 'recruit' }); expect(g.command(0, { type: 'recruit' })).toMatch(/Como mucho/);
    expect(JSON.stringify(viewFor(g, 1))).not.toContain('"cover"');
  });
  it('robar un estudio, desviar fondos y pinchar', () => {
    const s = run('steal', true, 'JPN', g => learn(g, 1, 'quantum')); expect(s.g.player(0).techs.quantum).toBe(true);
    const e = run('embezzle', true); expect(e.g.player(0).stock.money).toBeGreaterThan(1e6);
    const w = run('wiretap', true); expect(viewFor(w.g, 0).intel!.stock.money).toBe(w.g.player(1).stock.money); expect(viewFor(w.g, 1).intel).toBeNull(); hours(w.g, 25); expect(viewFor(w.g, 0).intel).toBeNull();
  });
  it('sabotaje y revuelta donde toca', () => {
    const b = run('sabotage', true, 'JPN', g => { g.state.countries.JPN!.buildings.factory = 1; }); expect(Object.values(b.g.state.countries.JPN!.buildings).reduce((t, x) => t + x!, 0)).toBeLessThan(Object.values(newGame().state.countries.JPN!.buildings).reduce((t, x) => t + x!, 0) + 1);
    const r = run('riot', true, 'PHL', g => { g.state.countries.PHL!.ally = 1; }); expect(r.g.state.countries.PHL!.ally).toBe(-1);
    const { g, a } = plant('FRA'); for (const op of Object.keys(OPS)) expect(g.command(0, { type: 'operate', agent: a.id, op }), op).not.toBeNull();
  });
  it('captura, agente doble e intercambio', () => {
    const caught = () => { for (let seed = 1; seed < 200; seed++) { const { g, a } = plant('JPN'); g.state.random = seed * 104729; ok(g, 0, { type: 'operate', agent: a.id, op: 'steal' }); hours(g, 4.1); if (g.player(1).network.prisoners.length) return { g, a }; } throw new Error('nunca capturado'); };
    const { g, a } = caught(); expect(g.player(0).network.agents).toHaveLength(0);
    ok(g, 1, { type: 'prisoner', agent: a.id, action: 'turn' }); expect(g.player(0).network.agents).toHaveLength(1); expect(JSON.stringify(viewFor(g, 0))).not.toContain(`"doubles":["${a.id}"]`);
    const money = g.player(1).stock.money; ok(g, 0, { type: 'assign', agent: a.id, country: 'JPN' }); hours(g, 3.1); ok(g, 0, { type: 'operate', agent: a.id, op: 'embezzle' }); hours(g, 4.1);
    expect(g.player(1).stock.money).toBeGreaterThan(money); expect(g.state.events.some(e => e.to === 0 && e.text.includes('misión cumplida'))).toBe(true); expect(g.state.events.some(e => e.to === 1 && e.text.includes('agente doble'))).toBe(true);
  });
  it('la probabilidad visible crece con la destreza y cae sin cobertura', () => {
    const a = { skill: 1, cover: 100 } as Agent; expect(visibleChance({ ...a, skill: 5 }, 'steal')).toBeGreaterThan(visibleChance(a, 'steal')); expect(visibleChance({ ...a, cover: 0 }, 'steal')).toBeLessThan(visibleChance(a, 'steal'));
  });
  it('señuelos: el rival ve blindados hasta que se acerca', () => {
    const g = newGame('ESP', 'PRT'), d = g.spawn(0, 'decoy', 'ESP'); d.pos = { lat: 40.5, lon: -5 }; for (const u of mine(g, 1)) u.pos = { lat: 38.7, lon: -9 }; d.fightingUntil = g.state.now + 1e6;
    expect(viewFor(g, 1).units[d.id]!.kind).toBe('armor'); expect(viewFor(g, 0).units[d.id]!.kind).toBe('decoy'); mine(g, 1)[0]!.pos = { lat: 40.5, lon: -5.5 }; expect(viewFor(g, 1).units[d.id]!.kind).toBe('decoy');
  });
  it('pacto: lo firman los dos, detiene la guerra y romperlo se paga', () => {
    const g = newGame(); ok(g, 0, { type: 'pact' }); expect(atWar(g.state)).toBe(true); expect(viewFor(g, 1).rival!.wantsPact).toBe(true); ok(g, 1, { type: 'pact' }); expect(atWar(g.state)).toBe(false);
    expect(g.command(0, { type: 'invade', units: [mine(g, 0, 'armor')[0]!.id], country: 'JPN' })).toMatch(/guerra/); const was = g.state.countries.FRA!.attitude[0];
    ok(g, 0, { type: 'breakPact' }); expect(atWar(g.state)).toBe(true); expect(g.state.countries.FRA!.attitude[0]).toBe(was - 25); expect(g.command(1, { type: 'breakPact' })).toMatch(/ningún/);
    ok(g, 0, { type: 'pact' }); ok(g, 1, { type: 'pact' }); hours(g, 25); expect(atWar(g.state)).toBe(true);
  });
  it('mensajes y marcas llegan al otro, recortados', () => {
    const g = newGame(); ok(g, 0, { type: 'say', text: ' hola\n  Berto ' + 'x'.repeat(500) }); const c = viewFor(g, 1).calls[0]!; expect(c.text.startsWith('hola Berto')).toBe(true); expect(c.text.length).toBe(160); expect(g.command(0, { type: 'say', text: '   ' })).toMatch(/vacío/);
    ok(g, 0, { type: 'ping', lat: 10, lon: 10 }); expect(viewFor(g, 1).pings).toHaveLength(1);
  });
});
