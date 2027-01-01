import type { EndReason, GameState, Player, Slot } from './types.ts';

/** Modos de juego, todos para dos personas. Lo que cambia entre ellos está aquí, en datos. */
export type Mode = {
  name: string; about: string; goal: string;
  /** Multiplicadores de ritmo. */
  income: number; build: number; science: number; stock: number;
  /** Horas de retención de la capital y parte de la producción mundial que dan la victoria; null si no cuentan. */
  hold: number | null; share: number | null;
  /** Puntos para ganar y cómo se llaman. */
  points?: { target: number; label: string };
  /** Horas de juego tras las que gana quien va por delante. */
  limit?: number;
  /** 'always': en guerra desde el principio. 'tension': solo si la tensión llega a 100. 'never': los jugadores son aliados. */
  war: 'always' | 'tension' | 'never';
  extraUnits?: number;
  /** Horas hasta la primera amenaza planetaria y entre una y otra. */
  threats?: { first: number; every: number };
  techs?: string[];
  /** El tiempo avanza a saltos, cuando los dos confirman. */
  turns?: true;
};
const base = { income: 1, build: 1, science: 1, stock: 1, hold: 24, share: 0.6, war: 'always', threats: { first: 36, every: 48 } } as const;
export const MODES = {
  conquest: { ...base, name: 'Conquista', about: 'La guerra completa, de las fronteras a la Luna. De una a tres horas.', goal: 'Conserva la capital enemiga 24 horas o controla el 60 % de la producción mundial.' },
  blitz: { ...base, name: 'Guerra relámpago', about: 'Todo va más deprisa y el reloj aprieta. Menos de una hora.', goal: 'Conserva la capital enemiga 6 horas. A las 48 horas gana quien más produce.', income: 2.5, build: 2.5, science: 2.5, stock: 2, hold: 6, share: 0.35, limit: 48, extraUnits: 3, threats: { first: 16, every: 20 } },
  keys: { ...base, name: 'Las siete llaves', about: 'Siete territorios estratégicos repartidos por el planeta puntúan cada hora.', goal: 'Llega a 150 puntos controlando las siete llaves: una por hora y llave.', income: 1.5, build: 1.5, science: 1.3, points: { target: 150, label: 'puntos' } },
  coldwar: { ...base, name: 'Guerra Fría', about: 'No podéis atacaros: competid por aliados, ciencia y espacio sin que estalle la guerra.', goal: 'Reúne 1.000 de influencia. Si la tensión llega a 100, empieza la guerra abierta.', income: 1.5, build: 1.5, science: 1.6, points: { target: 1000, label: 'influencia' }, war: 'tension' },
  spacerace: { ...base, name: 'Carrera espacial', about: 'Del primer satélite a otros mundos. Atacar al rival también es una forma de llegar antes.', goal: 'Suma 40 puntos en hitos espaciales. El primero en lograr cada hito se lleva todos sus puntos; el segundo, la mitad.', income: 2, build: 2, science: 3, stock: 2, points: { target: 40, label: 'puntos' } },
  defense: { ...base, name: 'Defensa de la Tierra', about: 'Los dos en el mismo bando contra diez oleadas llegadas del espacio.', goal: 'Aguantad diez oleadas sin que la integridad de la Tierra llegue a cero. Ganáis o perdéis juntos.', income: 2.5, build: 2.5, science: 2.5, stock: 2, hold: null, share: null, war: 'never', extraUnits: 1, threats: { first: 16, every: 20 }, techs: ['rocketry', 'orbital', 'planetaryDefense'] },
  turns: { ...base, name: 'Ajedrez planetario', about: 'El mundo espera quieto a que los dos deis vuestras órdenes. Luego pasan seis horas de golpe.', goal: 'Conserva la capital enemiga 24 horas o controla el 45 % de la producción mundial. Dos minutos por turno.', income: 1.6, build: 1.6, science: 1.6, stock: 1.5, share: 0.45, turns: true },
  empire: { ...base, name: 'Imperio y Resistencia', about: 'Uno gobierna diez países que lo detestan; el otro, uno solo y la simpatía del mundo.', goal: 'La Resistencia gana si libera seis de los diez países ocupados. El Imperio, si aguanta 120 horas.', income: 1.5, build: 1.5, science: 1.3, hold: 24, share: null, points: { target: 6, label: 'países liberados' }, limit: 120 },
  shadows: { ...base, name: 'Guerra de sombras', about: 'Los ejércitos solo son decorado. Ganan los agentes.', goal: 'Suma 100 puntos: 10 por operación cumplida, 15 por capturar a un agente y 20 por convertirlo.', income: 1.5, build: 1.2, science: 1.3, stock: 2, share: null, points: { target: 100, label: 'puntos' } },
  hidden: { ...base, name: 'La capital oculta', about: 'Cada Gobierno se esconde en uno de sus países. Encuentra el de tu rival antes de que encuentre el tuyo.', goal: 'Conquista el país donde se esconde el Gobierno enemigo. A las 160 horas gana quien más produce.', income: 1.5, build: 1.5, science: 1.3, hold: null, share: null, limit: 160, extraUnits: 1 },
  siege: { ...base, name: 'El cerco', about: 'Una tormenta se cierra sobre un punto del planeta y arruina todo lo que queda fuera.', goal: 'A las 84 horas gana quien más domine dentro del ojo. También vale conservar la capital enemiga 24 horas.', income: 2, build: 2, science: 1.6, stock: 1.5, share: null, extraUnits: 2, threats: { first: 30, every: 40 } },
  tour: { ...base, name: 'La vuelta al mundo', about: 'Hay que plantar la bandera en los seis continentes habitados a la vez.', goal: 'Mantén 12 horas seguidas al menos un país en cada continente. También vale conservar la capital enemiga 24 horas.', income: 2, build: 2, science: 1.6, stock: 2, share: null, extraUnits: 2 },
  loot: { ...base, name: 'Botín final', about: 'Salváis la Tierra entre los dos. Después, cada uno decide en secreto qué hacer con el botín.', goal: 'Aguantad seis oleadas. Al final, repartir o quedárselo todo: si los dos sois codiciosos, perdéis los dos.', income: 2.5, build: 2.5, science: 2.5, stock: 2, hold: null, share: null, war: 'never', extraUnits: 1, threats: { first: 16, every: 16 }, techs: ['rocketry', 'orbital', 'planetaryDefense'] },
} satisfies Record<string, Mode>;
export type ModeId = keyof typeof MODES;
export const modeOf = (s: Pick<GameState, 'mode'>): Mode => MODES[s.mode];

/** Territorios del modo Las siete llaves: cruces de rutas marítimas, aéreas y de materias primas. */
export const KEYS: Record<string, string> = {
  EGY: 'Canal de Suez', PAN: 'Canal de Panamá', SGP: 'Paso de Malaca', TUR: 'Bósforo', ISL: 'Paso del Atlántico Norte', ZAF: 'Cabo de Buena Esperanza', KAZ: 'Corazón de Asia',
};
/** Con economías igualadas, todos los países de origen valen lo mismo. */
export const BALANCED_POWER = 8;

export const atWar = (s: Pick<GameState, 'mode' | 'tension' | 'pact' | 'now'>) => { const w = modeOf(s).war; return !(s.pact && s.now < s.pact.until) && (w === 'always' || (w === 'tension' && s.tension >= 100)); };
/** Cómo se reparte el resultado: gana uno, ganan los dos o no gana nadie. */
export const outcomeOf = (r: EndReason): 'win' | 'both' | 'none' => (r === 'defended' || r === 'shared' ? 'both' : r === 'fallen' || r === 'winter' || r === 'greed' ? 'none' : 'win');
export const isCoopMode = (s: Pick<GameState, 'mode'>) => modeOf(s).war === 'never';
export const rivalOf = (s: GameState, slot: Slot): Player | null => s.players[1 - slot as Slot];
