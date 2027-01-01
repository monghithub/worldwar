/** Ajustes de este navegador: nitidez, tamaño del texto y movimiento. */
export type Prefs = { sharp: 'auto' | 'high' | 'medium' | 'low'; text: number; still: boolean; /** Parar la partida individual en los sucesos graves. */ halt: boolean };
const KEY = 'worldwar.prefs', DEFAULT: Prefs = { sharp: 'auto', text: 1, halt: true, still: matchMedia('(prefers-reduced-motion: reduce)').matches };
const read = (): Prefs => { try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) }; } catch { return { ...DEFAULT }; } };
export const prefs = read();
/** Píxeles de pantalla por píxel dibujado. */
const LEVELS = { high: 1, medium: 1.35, low: 1.8 } as const;
type Scaler = { setHardwareScalingLevel(n: number): void; getHardwareScalingLevel(): number; getFps(): number };
let engine: Scaler | null = null, slow = 0;
export const sharpness = () => (engine ? Math.round(100 / engine.getHardwareScalingLevel()) : 100);

function apply(): void {
  engine?.setHardwareScalingLevel(prefs.sharp === 'auto' ? 1 : LEVELS[prefs.sharp]); slow = 0;
  document.documentElement.style.setProperty('--text', String(prefs.text));
}
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]): void { prefs[k] = v; localStorage.setItem(KEY, JSON.stringify(prefs)); apply(); }

/** En automático baja un escalón tras seis segundos seguidos por debajo de 38 fps. No vuelve a subir, para no oscilar. */
export function watchFrames(e: Scaler): void {
  engine = e; apply();
  setInterval(() => {
    if (prefs.sharp !== 'auto' || document.hidden) { slow = 0; return; }
    slow = e.getFps() < 38 ? slow + 1 : 0;
    const next = Object.values(LEVELS).find(n => n > e.getHardwareScalingLevel());
    if (slow >= 6 && next) { e.setHardwareScalingLevel(next); slow = 0; }
  }, 1000);
}
