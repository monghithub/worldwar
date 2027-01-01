/** Bandera: la de un país real (código ISO) o una diseñada con el editor. */
export type FlagSpec =
  | { kind: 'country'; iso: string }
  | { kind: 'custom'; layout: FlagLayout; colors: [string, string, string]; emblem: FlagEmblem; emblemColor: string };

export const FLAG_LAYOUTS = {
  horizontal3: 'Tres franjas horizontales', vertical3: 'Tres franjas verticales', horizontal2: 'Dos franjas horizontales',
  vertical2: 'Dos franjas verticales', spanish: 'Franja central ancha', nordic: 'Cruz nórdica', cross: 'Cruz centrada',
  saltire: 'Aspa', triangle: 'Triángulo al asta', canton: 'Cantón con franjas', diagonal: 'Banda diagonal', plain: 'Lisa',
} as const;
export type FlagLayout = keyof typeof FLAG_LAYOUTS;
export const FLAG_EMBLEMS = { none: 'Sin emblema', star: 'Estrella', disc: 'Disco', crescent: 'Media luna y estrella', ring: 'Corona de estrellas', sun: 'Sol', diamond: 'Rombo' } as const;
export type FlagEmblem = keyof typeof FLAG_EMBLEMS;

export const COLOR = /^#[0-9a-f]{6}$/i;

export function parseFlag(v: unknown): FlagSpec | null {
  if (typeof v !== 'object' || v === null) return null;
  const f = v as Record<string, unknown>;
  if (f.kind === 'country') return typeof f.iso === 'string' && /^[a-z]{2}$/.test(f.iso) ? { kind: 'country', iso: f.iso } : null;
  const c = f.colors;
  const ok = f.kind === 'custom' && typeof f.layout === 'string' && Object.hasOwn(FLAG_LAYOUTS, f.layout)
    && typeof f.emblem === 'string' && Object.hasOwn(FLAG_EMBLEMS, f.emblem) && Array.isArray(c) && c.length === 3
    && [...c, f.emblemColor].every(x => typeof x === 'string' && COLOR.test(x));
  return ok ? { kind: 'custom', layout: f.layout as FlagLayout, colors: [...c] as [string, string, string], emblem: f.emblem as FlagEmblem, emblemColor: f.emblemColor as string } : null;
}
