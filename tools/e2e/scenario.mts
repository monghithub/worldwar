// Guarda en $WORLDWAR_DB una partida avanzada (código ESCENA) para probar espacio, misiles, combate y asalto.
import { Store } from '../../packages/server/src/store.ts';
import { hours, learn, mine, newGame, ok, rich } from '../../packages/sim/test/helpers.ts';
import { beginMoonAssault, crown, leaveClue, offerPerks, setGoal, spawnThreat, TECHS } from '../../packages/sim/src/index.ts';

export const TOKENS = ['a'.repeat(32), 'b'.repeat(32)] as [string, string];
const g = newGame('ESP', 'FRA');
// Sin sucesos al azar mientras se prepara: las amenazas que hacen falta se ponen a mano
const calm = () => { g.state.nextThreat = 1e9; g.state.storm = null; Object.assign(g.state.perils, { nextSeed: 1e9, nextBeast: 1e9, doomAt: 1e9 }); Object.assign(g.state.bourse, { nextAuction: 1e9, nextContract: 1e9 }); g.state.planet.nextPlague = g.state.planet.nextFeud = 1e9; }; calm();
for (const s of [0, 1] as const) { rich(g, s); learn(g, s, ...Object.keys(TECHS)); }
g.player(0).color = '#f2b632';
for (const id of ['PRT', 'MAR', 'DZA', 'ITA']) Object.assign(g.state.countries[id]!, { owner: 0, unrest: 20, since: g.state.now });
for (const id of ['BEL', 'CHE', 'DEU']) Object.assign(g.state.countries[id]!, { owner: 1, unrest: 20, since: g.state.now });
Object.assign(g.state.countries.GRC!, { ally: 0 });
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'lander', 'ESP').id, body: 'moon', lat: 12, lon: 5 });
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'colonyShip', 'ESP').id, body: 'mars', lat: 10, lon: 0 });
hours(g, 110);
ok(g, 0, { type: 'launchSatellite', unit: g.spawn(0, 'satellite', 'ESP').id, inclination: 60 });
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'lander', 'ESP').id, body: 'moon', lat: -20, lon: -30 });
ok(g, 0, { type: 'blockade', units: [g.spawn(0, 'destroyer', 'ESP').id], strait: 'gibraltar' });
for (let i = 0; i < 5; i++) g.spawn(0, 'ballistic', 'ESP');
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'stationCore', 'ESP').id, body: 'orbit' }); hours(g, 3);
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'capsule', 'ESP').id, body: 'orbit' });
ok(g, 0, { type: 'mission', unit: g.spawn(0, 'probe', 'ESP').id, body: 'europa' });
for (const k of ['probe', 'miner', 'colonyShip'] as const) g.spawn(0, k, 'ESP');
g.spawn(0, 'bomber', 'ESP'); g.spawn(0, 'submarine', 'ESP'); g.spawn(1, 'antiair', 'FRA');
hours(g, 12);
for (let i = 0; i < 6; i++) { const u = g.spawn(0, i % 2 ? 'armor' : 'infantry', 'ESP'); u.pos = { lat: 48.3 - i * 0.2, lon: 1.6 + i * 0.25 }; u.order = { kind: 'invade', country: 'FRA' }; }
g.state.countries.FRA!.garrison = 420;
Object.assign(spawnThreat(g, 'asteroid', 3, 9), { lat: 41, lon: 15, name: 'Némesis' }); Object.assign(spawnThreat(g, 'mothership', 1), { lat: 36, lon: -8 }); Object.assign(spawnThreat(g, 'drone', 1), { lat: 47, lon: 9 });
g.state.craters.push({ lat: 30, lon: 2, km: 600, at: g.state.now - 10 * 3_600_000 }); g.state.storm = { from: g.state.now + 5 * 3_600_000, until: g.state.now + 15 * 3_600_000, hit: false };
g.spawn(0, 'impactor', 'ESP');
for (const u of mine(g, 0, 'armor')) u.xp = 14;
g.state.deep.nextSignal = 0.01; g.tick(1); g.state.deep.signal!.heard[0] = 3;
g.state.perils.seed = { DZA: 0.7, MAR: 0.3 }; g.state.perils.nextBeast = 0.01; g.tick(1); g.state.perils.beast!.route = { points: [{ lat: 39.5, lon: 11.5 }, { lat: 34, lon: 20 }], times: [g.state.now, g.state.now + 1e8] }; g.state.perils.moons.push({ owner: 0, name: 'Ícaro', comp: 'iron', size: 2 }); for (const t of g.state.threats) if (t.kind === 'asteroid') t.known = [true, false];
g.state.planet.feud = { a: 'POL', b: 'UKR', until: g.state.now + 1e7, help: [{ POL: 400 }, {}] }; g.state.planet.plague = { name: 'fiebre de Kéops', sick: { EGY: 1, LBY: 0.8, SDN: 0.5, TUN: 0.4, ISR: 0.3 }, until: g.state.now + 1e8, cure: [47, 30], vaccine: -1, fate: null, immune: [false, false] }; g.state.planet.games = { host: 'GRC', until: g.state.now + 2e7, bids: [null, 300] };
g.state.fronts.push({ id: 'w1', lat: 47, lon: -14, km: 800, speed: 40, drift: 1, until: g.state.now + 1e8 });
g.state.craters.push({ lat: 52.5, lon: 31, km: 450, at: g.state.now - 1_200_000, nuclear: true }); g.state.doom = 2;
for (let i = 0; i < 3; i++) ok(g, 0, { type: 'recruit' });
for (let i = 0; i < 5; i++) ok(g, 0, { type: 'wonder', wonder: 'sahara' });
for (let i = 0; i < 3; i++) ok(g, 0, { type: 'wonder', wonder: 'collider' });
for (const c of ['TUR', 'GBR']) { g.state.countries[c]!.attitude[0] = 20; ok(g, 0, { type: 'openRoute', country: c }); }
for (const t of ['lion', 'medic']) ok(g, 0, { type: 'hireGeneral', trait: t });
ok(g, 0, { type: 'assignGeneral', general: g.player(0).generals[0]!.id, unit: mine(g, 0, 'armor')[0]!.id });
g.state.countries.PRT!.ruin = 0.35; ok(g, 0, { type: 'borrow' }); hours(g, 0.6);
g.player(0).network.agents[0]!.country = 'FRA'; g.player(0).network.agents[1]!.country = 'DEU'; { const spy = g.player(1); spy.network.agents.push({ id: 'topo', name: 'Cuervo', skill: 3, cover: 80, country: 'FRA', arriveAt: 0, op: null, lair: 'KEN' }); for (let i = 0; i < 4; i++) leaveClue(g, spy, spy.network.agents.at(-1)!); g.state.defector = { name: 'Aiko Mori', country: 'CHE', until: g.state.now + 12 * 3_600_000 }; g.player(0).network.embassies = ['ITA', 'EGY']; g.player(0).network.outages.push({ country: 'ESP', kind: 'industry', until: g.state.now + 3 * 3_600_000 }); }
g.state.bourse.auction = { lot: 'painting', until: g.state.now + 4 * 3_600_000, bids: [null, 300] }; g.player(0).shares = { BRA: 2, IND: 1 }; g.player(0).materials = { iridium: 3, basalt: 1.4, ice: 1 }; g.state.bourse.contracts = [{ id: 'k1', kind: 'supply', country: 'EGY', resource: 'food', amount: 120, reward: 410, until: g.state.now + 20 * 3_600_000, hold: [0, 0] }, { id: 'k2', kind: 'fleet', country: 'TUR', reward: 390, until: g.state.now + 15 * 3_600_000, hold: [1.2, 0] }];
g.player(0).network.wiretapUntil = g.state.now + 9 * 3_600_000;
ok(g, 1, { type: 'say', text: 'Ese asteroide es cosa tuya, ¿no?' });
g.player(0).affairs.dilemma = { id: 'genius', country: 'ITA', until: g.state.now + 5 * 3_600_000 };
g.state.world.assembly = { kind: 'embargo', until: g.state.now + 6 * 3_600_000, target: 1, bids: [null, null] };
g.state.field.battles = [{ name: 'Batalla de Lyon', lat: 45.7, lon: 4.8, at: g.state.now, losses: [180, 420], winner: 0 }, { name: 'Segunda batalla de Argel', lat: 36, lon: 4, at: g.state.now, losses: [500, 120], winner: 1 }]; g.state.field.rebels = { ITA: 46 }; g.state.countries.ITA!.unrest = 70;
{ const t = mine(g, 0, 'armor')[0]!; t.supply = 22; t.flankedUntil = g.state.now + 3_600_000; }
g.state.speed = 1;
const store = new Store(process.env.WORLDWAR_DB!);
g.state.nextThreat = 20; g.state.pact = null; // los Juegos siguen, pero sin tregua: la prueba de asalto necesita misiles
store.save('ESCENA', { state: g.state, tokens: TOKENS });
if (mine(g, 0, 'ballistic').length !== 5) throw new Error('El escenario ha perdido los misiles');
console.log('escenario guardado:', mine(g, 0).length, 'unidades propias');

// Partida terminada (código FINAL) para ver gráficas, repetición y salón de la fama
const e = newGame('BRA', 'IND'); e.state.nextThreat = 1e9;
const plan: [number, string[]][] = [[0, ['ARG', 'URY', 'BOL', 'PER', 'COL', 'VEN', 'MEX', 'NGA', 'ZAF']], [1, ['PAK', 'BGD', 'NPL', 'THA', 'IRN', 'VNM', 'IDN']]];
for (let i = 0; i < 9; i++) { for (const [slot, ids] of plan) { const id = ids[i]; if (id) { Object.assign(e.state.countries[id]!, { owner: slot, since: e.state.now, garrison: 900, unrest: 0 }); e.spawn(slot, 'armor', e.player(slot).home); } } rich(e, 0); hours(e, 7); }
for (const s of [0, 1] as const) e.player(s).stats.studied = 6 + s * 3;
ok(e, 1, { type: 'surrender' });
store.save('FINAL', { state: e.state, tokens: TOKENS }); store.finish('FINAL', e.state);

// Asalto nocturno en marcha (código NOCHE)
const k = newGame('ESP', 'FRA'); k.state.nextThreat = 1e9;
for (let i = 0; i < 4; i++) k.spawn(0, 'armor', 'ESP');
k.beginTactical(k.nation.FRA!, 0, mine(k, 0).filter(u => ['armor', 'infantry'].includes(u.kind)), mine(k, 1).filter(u => u.kind === 'infantry'));
k.state.tactical!.night = true; k.state.tactical!.ready[0].barrage = 0;
{ const t = k.state.tactical!; t.goal = 'points'; t.squads = t.squads.filter(q => q.kind !== 'vip'); setGoal(t, 'vip'); t.rain = true; t.elapsed = 30; t.mines.push({ x: 12, y: 9, side: 0 }); t.landings.push({ x: 12, y: 13, at: 36, side: 0 }); t.squads.find(q => q.side === 0)!.flee = 60; }
store.save('NOCHE', { state: k.state, tokens: TOKENS });

// Asalto a una base lunar (código LUNAR) y Marte ya transformado
const l = newGame('ESP', 'FRA'); l.state.nextThreat = 1e9; l.state.sites.b1 = { id: 'b1', owner: 1, body: 'moon', name: 'Base Shackleton', lat: -88, lon: 0, hp: 140, modules: { habitat: 2, mine: 1, lab: 0, defense: 1, driver: 1 }, queue: [], foundedAt: l.state.now };
beginMoonAssault(l, 0, l.state.sites.b1, 160); l.state.tactical!.ready[0].barrage = 0; store.save('LUNAR', { state: l.state, tokens: TOKENS });
g.state.mars = { stage: 4, by: [3, 1], next: 0 }; store.save('VERDE', { state: g.state, tokens: TOKENS });

// Maniobras a mano: dos naves en camino y una base en Marte
const h = newGame('ESP', 'FRA'); h.state.nextThreat = 1e9; h.player(0).techs.probes = h.player(0).techs.orbital = true as never;
for (const [id, body] of [['n1', 'moon'], ['n2', 'titan']] as const) h.state.missions[id] = { id, owner: 0, kind: 'found', body, lat: 0, lon: 0, strength: 50, from: { lat: 40, lon: -4 }, departAt: h.state.now, arriveAt: h.state.now + 30 * 3_600_000 };
h.state.sites.b1 = { id: 'b1', owner: 0, body: 'mars', name: 'Base Marte', lat: 0, lon: 0, hp: 100, modules: { habitat: 1, mine: 1, lab: 0, defense: 0, driver: 0 }, queue: [], foundedAt: h.state.now };
store.save('MANDOS', { state: h.state, tokens: TOKENS });

// Defensa en equipo: un jefe con escudo, una mejora por votar y el cañón cargado
const team = newGame('ESP', 'JPN'); team.state.mode = 'defense'; team.state.nextThreat = 20; team.state.wave = 6; team.state.integrity = 74;
const queen = spawnThreat(team, 'mothership', 1); Object.assign(queen, { lat: 46, lon: -12 }); crown(team, queen, 'mirror'); offerPerks(team, 6); team.state.team.perks.push('focus'); store.save('EQUIPO', { state: team.state, tokens: TOKENS });
