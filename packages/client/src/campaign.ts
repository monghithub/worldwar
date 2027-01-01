import { html, nothing, type TemplateResult } from 'lit-html';
import { BRAINS, MODES, outcomeOf, type BrainId, type ModeId, type View } from '@worldwar/sim';
import { nation, send } from './app.ts';

type Mission = { id: string; title: string; text: string; home: string; rival: string; brain: BrainId; mode: ModeId; rules?: string[]; swap?: true; edge: [number, number]; /** Horas de juego para dos y tres estrellas. */ par: [number, number] };
export const MISSIONS: Mission[] = [
  { id: 'step', title: 'El primer paso', text: 'Un mando novato gobierna el país de al lado. Toma su capital y consérvala un día entero.', home: 'ESP', rival: 'PRT', brain: 'recluta', mode: 'conquest', edge: [1.5, 0.75], par: [120, 85] },
  { id: 'canal', title: 'El paso de los barcos', text: 'Quien controla los estrechos controla el comercio. Suez ya es tuyo: ve a por los demás.', home: 'EGY', rival: 'TUR', brain: 'recluta', mode: 'keys', edge: [1.5, 1], par: [90, 60] },
  { id: 'iron', title: 'Telón de acero', text: 'Nadie quiere disparar primero. Gana la voluntad del mundo antes que tu vecina más encantadora.', home: 'DEU', rival: 'POL', brain: 'diplomatica', mode: 'coldwar', edge: [1, 1], par: [60, 48] },
  { id: 'night', title: 'Noche de agentes', text: 'Londres y París, una red contra otra. Los ejércitos no sirven de nada.', home: 'GBR', rival: 'FRA', brain: 'sombra', mode: 'shadows', edge: [1, 1], par: [32, 25] },
  { id: 'moon', title: 'Objetivo: la Luna', text: 'Dos programas espaciales y un solo primer puesto.', home: 'USA', rival: 'RUS', brain: 'cientifica', mode: 'spacerace', edge: [1, 1], par: [170, 140] },
  { id: 'eye', title: 'El ojo', text: 'La tormenta se cierra y solo queda sitio para uno.', home: 'ITA', rival: 'TUR', brain: 'estratega', mode: 'siege', edge: [1, 1], par: [86, 70] },
  { id: 'rebels', title: 'Seis banderas', text: 'Diez países ocupados y un solo foco de resistencia: tú.', home: 'GRC', rival: 'TUR', brain: 'estratega', mode: 'empire', swap: true, edge: [1.5, 1], par: [115, 65] },
  { id: 'last', title: 'La isla', text: 'La Conquistadora, con el doble de industria, al otro lado del estrecho. Nadie vendrá a ayudarte.', home: 'JPN', rival: 'KOR', brain: 'conquistadora', mode: 'conquest', edge: [1, 2], par: [150, 110] },
];
const load = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? '') as T; } catch { return d; } };
const stars = () => load<Record<string, number>>('worldwar.stars', {}), runs = () => load<Record<string, string>>('worldwar.missions', {});
const show = (n: number) => `${'★'.repeat(n)}${'☆'.repeat(3 - n)}`;

/** Monta la partida de una misión en una sala recién creada y la empieza. */
export function launch(code: string, id: string): void {
  const m = MISSIONS.find(x => x.id === id)!;
  localStorage.setItem('worldwar.missions', JSON.stringify(Object.fromEntries([...Object.entries(runs()), [code, id]].slice(-40))));
  send('mode', { mode: m.mode, rules: m.rules ?? [], swap: !!m.swap, balanced: false, pace: 'normal' }); send('profile', { home: m.home });
  m.edge.forEach((value, slot) => send('edge', { slot, value })); send('robot', { brain: m.brain, home: m.rival }); send('profile', { ready: true });
}
/** Al terminar una partida de la campaña, apunta las estrellas y devuelve el resultado. */
export function missionResult(v: View): { mission: Mission; stars: number } | null {
  const mission = MISSIONS.find(x => x.id === runs()[v.code]), r = v.result;
  if (!mission || !r) return null;
  const how = outcomeOf(r.reason), h = (r.at - v.startedAt) / 3_600_000, won = how === 'both' || (how === 'win' && r.winner === v.you), n = !won ? 0 : Math.min(v.rewinds ? 2 : 3, h <= mission.par[1] ? 3 : h <= mission.par[0] ? 2 : 1), best = stars();
  if (n > (best[mission.id] ?? 0)) localStorage.setItem('worldwar.stars', JSON.stringify({ ...best, [mission.id]: n }));
  return { mission, stars: n };
}
export function missionNote(v: View): TemplateResult | typeof nothing {
  const r = missionResult(v); if (!r) return nothing;
  return html`<p class="mission"><b>${r.mission.title}:</b> ${r.stars ? html`misión superada <span class="stars">${show(r.stars)}</span>${v.rewinds ? '. Con vueltas atrás, como mucho dos estrellas' : ''}` : 'misión fallida'}.</p>`;
}
export function campaign(play: (id: string) => void, busy: boolean): TemplateResult {
  const best = stars();
  return html`<ol class="missions">${MISSIONS.map((m, i) => { const open = i === 0 || best[MISSIONS[i - 1]!.id] !== undefined; return html`<li><button ?disabled=${!open || busy} @click=${() => play(m.id)}><b>${i + 1}. ${m.title}</b><span class="stars">${open ? show(best[m.id] ?? 0) : 'Bloqueada'}</span><small>${open ? html`${m.text} <br />${nation[m.home]!.name} contra ${nation[m.rival]!.name} (${BRAINS[m.brain].name}). ${MODES[m.mode].name}. Tres estrellas antes de ${m.par[1]} horas de juego, dos antes de ${m.par[0]}.` : `Supera antes «${MISSIONS[i - 1]!.title}».`}</small></button></li>`; })}</ol>`;
}
export const missionOf = (code: string) => MISSIONS.find(x => x.id === runs()[code]) ?? null;
