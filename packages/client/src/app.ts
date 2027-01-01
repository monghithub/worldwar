import { BRANCHES, RESOURCES, specialtyOf, type Command, type Cost, type LatLon, type Nation, type Resource, type Slot, type View, type Support } from '@worldwar/sim';
import nationList from '../../sim/data/countries.json';
import { FlagStudio } from './cloth.ts';
import type { Session } from './net.ts';

export const nations = nationList as unknown as Nation[];
export const nation = Object.fromEntries(nations.map(n => [n.id, n])) as Record<string, Nation>;
export const specialty = Object.fromEntries(nations.map(n => [n.id, specialtyOf(n.id, n.continent)]));
export const playable = nations.filter(n => n.playable).sort((a, b) => a.name.localeCompare(b.name, 'es'));
export const flags = new FlagStudio();

export type Panel = 'army' | 'country' | 'research' | 'design' | 'space' | 'defense' | 'world' | 'spies' | 'economy' | 'planet' | 'trade' | 'mind' | 'match';
export type MenuItem = { label: string; run: () => void };

/** Estado de la interfaz. Lo demás llega del servidor en `view`. */
export const app = {
  session: null as Session | null,
  view: null as View | null,
  panel: null as Panel | null,
  country: null as string | null,
  selected: new Set<string>(),
  menu: null as { x: number; y: number; items: MenuItem[] } | null,
  /** Esperando un clic en el mapa: escanear una zona o elegir punto de aterrizaje. */
  picking: null as { text: string; body: 'earth' | 'moon'; done: (p: LatLon) => void } | null,
  toasts: [] as { id: number; text: string; level: string; lat?: number; lon?: number; until: number }[],
  focusOn: (_: LatLon) => {},
  focusBody: (_: string) => {},
  /** Pinta otro reparto del mundo: la repetición al terminar. */
  paintMap: (_: Record<string, Slot>) => {},
  /** Apoyo que se está apuntando en un asalto; con argumento, lo cambia. */
  aim: (_?: Support | null): Support | null => null,
  assaultPoint: (_x: number, _y: number) => {},
  render: () => {},
};

export const send = (type: string, data: Record<string, unknown> = {}) => app.session?.send({ type, ...data } as Command);
export const number = (v: number) => Math.round(v).toLocaleString('es-ES');
export const hoursText = (h: number) => { const m = Math.max(0, Math.round(h * 60)); return m < 60 ? `${m} min` : h < 48 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${Math.floor(h / 24)} d ${Math.round(h % 24)} h`; };
export const costText = (c: Cost) => (Object.entries(c) as [Resource, number][]).map(([r, v]) => `${number(v)} ${RESOURCES[r].name.toLowerCase()}`).join(' · ');
export const colorOf = (v: View, s: Slot) => (s === v.you ? v.me.color : (v.rival?.color ?? '#888888'));
export const nameOf = (v: View, s: Slot) => (s === v.you ? v.me.name : (v.rival?.name ?? 'Rival'));
export const branchName = (id: string) => BRANCHES[specialty[id]!.branch];
export const resourceName = (id: string) => RESOURCES[specialty[id]!.resource].name;

let toastId = 0;
export function toast(text: string, level = 'info', at?: { lat?: number; lon?: number }): void {
  if (app.toasts.some(t => t.text === text && t.until - performance.now() > 5000)) return;
  app.toasts.push({ id: ++toastId, text, level, ...(at?.lat !== undefined ? { lat: at.lat, lon: at.lon! } : {}), until: performance.now() + 7000 });
  if (app.toasts.length > 5) app.toasts.shift();
  app.render();
}
