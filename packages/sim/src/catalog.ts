/** Catálogo del juego: todo el equilibrio está aquí, en datos. Tiempos en horas de juego, distancias en km. */

export const RESOURCES = {
  money: { name: 'Dinero' },
  food: { name: 'Alimentos' },
  energy: { name: 'Energía' },
  metals: { name: 'Metales' },
  rare: { name: 'Tierras raras' },
  uranium: { name: 'Uranio' },
  helium3: { name: 'Helio-3' },
} as const;
export type Resource = keyof typeof RESOURCES;
export type Cost = Partial<Record<Resource, number>>;

export const BRANCHES = {
  land: 'Ejército de tierra',
  naval: 'Armada',
  aero: 'Aeronáutica',
  missiles: 'Misiles y defensa',
  electronics: 'Electrónica y espionaje',
  energy: 'Energía e industria',
  social: 'Sociedad y medicina',
  space: 'Espacio',
} as const;
export type Branch = keyof typeof BRANCHES;

/** Efectos numéricos acumulables, como fracción (0.1 = +10 %). */
export type EffectKey =
  | 'production' | 'money' | 'food' | 'energy' | 'metals' | 'rare' | 'uranium' | 'helium3' | 'science'
  | 'landAttack' | 'landArmor' | 'landSpeed' | 'airAttack' | 'airArmor' | 'airSpeed' | 'airRange'
  | 'seaAttack' | 'seaArmor' | 'seaSpeed' | 'missileDamage' | 'missileRange' | 'interception'
  | 'vision' | 'order' | 'diplomacy' | 'buildSpeed' | 'spaceSpeed' | 'siteOutput' | 'siteDefense';
export type Effects = Partial<Record<EffectKey, number>>;

export const EFFECT_NAMES: Record<EffectKey, string> = {
  production: 'toda la producción', money: 'dinero', food: 'alimentos', energy: 'energía', metals: 'metales', rare: 'tierras raras',
  uranium: 'uranio', helium3: 'helio-3', science: 'ciencia', landAttack: 'ataque terrestre', landArmor: 'blindaje terrestre',
  landSpeed: 'velocidad terrestre', airAttack: 'ataque aéreo', airArmor: 'resistencia aérea', airSpeed: 'velocidad aérea',
  airRange: 'alcance aéreo', seaAttack: 'ataque naval', seaArmor: 'blindaje naval', seaSpeed: 'velocidad naval',
  missileDamage: 'daño de misiles', missileRange: 'alcance de misiles', interception: 'intercepción', vision: 'detección',
  order: 'orden público', diplomacy: 'diplomacia', buildSpeed: 'velocidad de construcción', spaceSpeed: 'velocidad espacial',
  siteOutput: 'producción espacial', siteDefense: 'defensa espacial',
};

export type Tech = { name: string; branch: Branch; cost: number; needs: string[]; effects: Effects; about: string };

export const TECHS: Record<string, Tech> = {
  mechanized: { name: 'Infantería mecanizada', branch: 'land', cost: 120, needs: [], effects: { landSpeed: 0.2, landAttack: 0.05 }, about: 'Tropas a bordo de vehículos blindados.' },
  composite: { name: 'Blindaje compuesto', branch: 'land', cost: 260, needs: ['mechanized'], effects: { landArmor: 0.2 }, about: 'Cerámica y acero en capas. Desbloquea el módulo de blindaje.' },
  drones: { name: 'Drones tácticos', branch: 'land', cost: 420, needs: ['mechanized', 'microchips'], effects: { landAttack: 0.2, vision: 0.05 }, about: 'Reconocimiento y ataque no tripulados. Desbloquea el módulo de enjambre.' },
  exoskeleton: { name: 'Exoesqueletos', branch: 'land', cost: 800, needs: ['composite', 'biotech'], effects: { landAttack: 0.2, landArmor: 0.15, landSpeed: 0.1 }, about: 'Fuerza y resistencia aumentadas.' },

  shipyards: { name: 'Astilleros modernos', branch: 'naval', cost: 140, needs: [], effects: { seaSpeed: 0.1, buildSpeed: 0.05 }, about: 'Desbloquea el submarino.' },
  carriers: { name: 'Grupos de portaaviones', branch: 'naval', cost: 380, needs: ['shipyards', 'jets'], effects: { seaArmor: 0.15 }, about: 'Desbloquea el portaaviones, una base aérea flotante.' },
  nuclearShips: { name: 'Propulsión nuclear naval', branch: 'naval', cost: 560, needs: ['shipyards', 'nuclear'], effects: { seaSpeed: 0.3 }, about: 'Desbloquea el reactor naval como módulo.' },
  railgun: { name: 'Cañón electromagnético', branch: 'naval', cost: 900, needs: ['carriers', 'superconductors'], effects: { seaAttack: 0.35 }, about: 'Proyectiles sin explosivo a siete veces la velocidad del sonido.' },

  jets: { name: 'Motores turbofán', branch: 'aero', cost: 140, needs: [], effects: { airSpeed: 0.1, airRange: 0.1 }, about: 'Desbloquea el bombardero.' },
  refuel: { name: 'Repostaje en vuelo', branch: 'aero', cost: 280, needs: ['jets'], effects: { airRange: 0.35 }, about: 'Desbloquea los depósitos auxiliares.' },
  stealth: { name: 'Tecnología furtiva', branch: 'aero', cost: 620, needs: ['refuel', 'microchips'], effects: { airArmor: 0.15 }, about: 'Desbloquea el módulo de sigilo.' },
  sixthGen: { name: 'Cazas de sexta generación', branch: 'aero', cost: 1000, needs: ['stealth', 'ai'], effects: { airAttack: 0.35, airSpeed: 0.15 }, about: 'Avión principal acompañado de drones autónomos.' },

  rocketry: { name: 'Cohetería', branch: 'missiles', cost: 180, needs: [], effects: { missileRange: 0.1 }, about: 'Desbloquea el misil balístico.' },
  interceptors: { name: 'Interceptores', branch: 'missiles', cost: 300, needs: ['rocketry'], effects: { interception: 0.25 }, about: 'Misiles que derriban misiles.' },
  guided: { name: 'Munición guiada', branch: 'missiles', cost: 340, needs: ['rocketry', 'microchips'], effects: { missileDamage: 0.2, landAttack: 0.05, airAttack: 0.05, seaAttack: 0.05 }, about: 'Desbloquea el módulo de munición guiada.' },
  warhead: { name: 'Cabezas estratégicas', branch: 'missiles', cost: 760, needs: ['nuclear', 'guided'], effects: { uranium: 0.1 }, about: 'Desbloquea el misil estratégico. Usarlo tiene un precio para todos.' },
  hypersonic: { name: 'Planeadores hipersónicos', branch: 'missiles', cost: 850, needs: ['guided', 'superconductors'], effects: { missileRange: 0.2 }, about: 'Desbloquea el misil hipersónico, muy difícil de interceptar.' },

  microchips: { name: 'Semiconductores avanzados', branch: 'electronics', cost: 160, needs: [], effects: { science: 0.1, rare: 0.1 }, about: 'La base de casi todo lo demás.' },
  aesa: { name: 'Radar de barrido electrónico', branch: 'electronics', cost: 300, needs: ['microchips'], effects: { vision: 0.25 }, about: 'Desbloquea el módulo de radar.' },
  ai: { name: 'Inteligencia artificial', branch: 'electronics', cost: 600, needs: ['microchips', 'superconductors'], effects: { science: 0.25, production: 0.05 }, about: 'Desbloquea el módulo de mando autónomo.' },
  quantum: { name: 'Computación cuántica', branch: 'electronics', cost: 1100, needs: ['ai'], effects: { science: 0.4, vision: 0.15 }, about: 'Criptografía y simulación a otra escala.' },

  automation: { name: 'Automatización industrial', branch: 'energy', cost: 150, needs: [], effects: { metals: 0.2, buildSpeed: 0.15 }, about: 'Fábricas que casi no paran.' },
  nuclear: { name: 'Reactores de fisión', branch: 'energy', cost: 320, needs: ['automation'], effects: { energy: 0.35, uranium: 0.2 }, about: 'Energía firme a cambio de uranio.' },
  superconductors: { name: 'Superconductores', branch: 'energy', cost: 480, needs: ['automation', 'microchips'], effects: { energy: 0.15, production: 0.05 }, about: 'Redes sin pérdidas e imanes potentes.' },
  fusion: { name: 'Fusión nuclear', branch: 'energy', cost: 1300, needs: ['nuclear', 'superconductors', 'lunarBase'], effects: { energy: 0.6, spaceSpeed: 0.5 }, about: 'Reactores de helio-3 lunar. Permite viajar a los planetas.' },

  logistics: { name: 'Logística global', branch: 'social', cost: 130, needs: [], effects: { money: 0.15, food: 0.1 }, about: 'Contenedores, puertos y aduanas digitales.' },
  governance: { name: 'Administración de territorios', branch: 'social', cost: 260, needs: ['logistics'], effects: { order: 0.5 }, about: 'Reduce las revueltas.' },
  biotech: { name: 'Biotecnología', branch: 'social', cost: 380, needs: ['logistics', 'microchips'], effects: { food: 0.35, landArmor: 0.05 }, about: 'Cultivos y medicina de campaña.' },
  softPower: { name: 'Poder blando', branch: 'social', cost: 420, needs: ['governance'], effects: { diplomacy: 0.5, money: 0.1 }, about: 'Las alianzas cuestan menos.' },

  orbital: { name: 'Lanzadores orbitales', branch: 'space', cost: 260, needs: ['rocketry'], effects: { vision: 0.05 }, about: 'Desbloquea el puerto espacial y los satélites.' },
  planetaryDefense: { name: 'Defensa planetaria', branch: 'space', cost: 280, needs: ['orbital'], effects: { interception: 0.1 }, about: 'Desbloquea el impactador, que destruye o desvía asteroides.' },
  crewed: { name: 'Vuelo tripulado', branch: 'space', cost: 240, needs: ['orbital'], effects: { science: 0.05 }, about: 'Desbloquea la cápsula: la primera persona en órbita.' },
  station: { name: 'Estaciones orbitales', branch: 'space', cost: 420, needs: ['crewed'], effects: { siteOutput: 0.05 }, about: 'Desbloquea la estación orbital.' },
  probes: { name: 'Sondas interplanetarias', branch: 'space', cost: 300, needs: ['orbital', 'microchips'], effects: { vision: 0.05 }, about: 'Desbloquea la sonda, que abre la expedición de cada mundo.' },
  asteroidMining: { name: 'Minería de asteroides', branch: 'space', cost: 520, needs: ['probes', 'automation'], effects: { metals: 0.1, rare: 0.1 }, about: 'Desbloquea la nave minera.' },
  lunarBase: { name: 'Hábitats lunares', branch: 'space', cost: 620, needs: ['orbital', 'automation'], effects: { siteOutput: 0.1 }, about: 'Desbloquea el módulo lunar y la base.' },
  marines: { name: 'Infantería espacial', branch: 'space', cost: 780, needs: ['lunarBase', 'mechanized'], effects: { siteDefense: 0.25 }, about: 'Desbloquea la fuerza de asalto lunar.' },
  terraforming: { name: 'Hábitats planetarios', branch: 'space', cost: 1200, needs: ['fusion', 'biotech'], effects: { siteOutput: 0.4 }, about: 'Desbloquea la nave colonial.' },
  warp: { name: 'Motor de curvatura', branch: 'space', cost: 2400, needs: ['terraforming', 'quantum'], effects: { spaceSpeed: 1 }, about: 'Ficción científica: 1.000 veces la velocidad de la luz. Permite viajar a otras estrellas.' },
};

export type Domain = 'land' | 'air' | 'sea' | 'static';
export type UnitType = {
  name: string; domain: Domain; symbol: string;
  speed: number; hp: number; attack: { land: number; air: number; sea: number };
  range: number; vision: number; fuel: number; capacity: number; stealth?: boolean;
  cost: Cost; hours: number; needs?: Building; tech?: string; about: string;
};
const NO_ATTACK = { land: 0, air: 0, sea: 0 };

export const UNITS = {
  infantry: { name: 'Infantería', domain: 'land', symbol: '✕', speed: 90, hp: 100, attack: { land: 13, air: 2, sea: 0 }, range: 60, vision: 200, fuel: 0, capacity: 0, cost: { money: 120, food: 30, metals: 10 }, hours: 3, about: 'Barata. Conquista y mantiene el orden.' },
  armor: { name: 'Blindados', domain: 'land', symbol: '⬬', speed: 110, hp: 190, attack: { land: 30, air: 0, sea: 0 }, range: 70, vision: 200, fuel: 0, capacity: 0, cost: { money: 260, energy: 30, metals: 60 }, hours: 5, needs: 'factory', about: 'Rompe guarniciones y frentes.' },
  antiair: { name: 'Antiaéreos', domain: 'land', symbol: '⌃', speed: 90, hp: 110, attack: { land: 3, air: 38, sea: 0 }, range: 180, vision: 350, fuel: 0, capacity: 0, cost: { money: 220, metals: 30, rare: 15 }, hours: 4, needs: 'factory', about: 'Protege frente a la aviación e intercepta misiles.' },
  fighter: { name: 'Caza', domain: 'air', symbol: '✈', speed: 1800, hp: 100, attack: { land: 8, air: 42, sea: 10 }, range: 200, vision: 500, fuel: 3600, capacity: 0, cost: { money: 320, energy: 40, metals: 30, rare: 20 }, hours: 5, needs: 'airbase', about: 'Domina el aire. Alcance limitado.' },
  bomber: { name: 'Bombardero', domain: 'air', symbol: '✈', speed: 950, hp: 130, attack: { land: 50, air: 0, sea: 38 }, range: 120, vision: 300, fuel: 9000, capacity: 0, cost: { money: 480, energy: 70, metals: 50, rare: 25 }, hours: 7, needs: 'airbase', tech: 'jets', about: 'Castiga tierra y mar a gran distancia.' },
  airlift: { name: 'Transporte aéreo', domain: 'air', symbol: '⇪', speed: 800, hp: 110, attack: NO_ATTACK, range: 0, vision: 200, fuel: 7000, capacity: 2, cost: { money: 300, energy: 50, metals: 40 }, hours: 5, needs: 'airbase', about: 'Lleva 2 unidades terrestres.' },
  destroyer: { name: 'Destructor', domain: 'sea', symbol: '⛴', speed: 65, hp: 240, attack: { land: 14, air: 24, sea: 28 }, range: 220, vision: 450, fuel: 0, capacity: 0, cost: { money: 420, energy: 50, metals: 90 }, hours: 8, needs: 'port', about: 'Escolta polivalente. Puede bloquear estrechos.' },
  submarine: { name: 'Submarino', domain: 'sea', symbol: '◒', speed: 60, hp: 150, attack: { land: 0, air: 0, sea: 55 }, range: 120, vision: 300, fuel: 0, capacity: 0, stealth: true, cost: { money: 460, energy: 60, metals: 70, uranium: 10 }, hours: 8, needs: 'port', tech: 'shipyards', about: 'Casi invisible. Hunde convoyes.' },
  sealift: { name: 'Transporte naval', domain: 'sea', symbol: '⇪', speed: 65, hp: 170, attack: NO_ATTACK, range: 0, vision: 250, fuel: 0, capacity: 6, cost: { money: 260, energy: 30, metals: 60 }, hours: 5, needs: 'port', about: 'Lleva 6 unidades terrestres.' },
  carrier: { name: 'Portaaviones', domain: 'sea', symbol: '⛴', speed: 60, hp: 520, attack: { land: 10, air: 30, sea: 15 }, range: 250, vision: 700, fuel: 0, capacity: 0, cost: { money: 1200, energy: 150, metals: 220, uranium: 40 }, hours: 16, needs: 'port', tech: 'carriers', about: 'La aviación reposta a su alrededor.' },
  ballistic: { name: 'Misil balístico', domain: 'static', symbol: '▲', speed: 18000, hp: 20, attack: { land: 170, air: 0, sea: 90 }, range: 4500, vision: 0, fuel: 0, capacity: 0, cost: { money: 300, energy: 40, metals: 30, rare: 10 }, hours: 4, needs: 'factory', tech: 'rocketry', about: 'Un solo uso. Se puede interceptar.' },
  nuke: { name: 'Misil estratégico', domain: 'static', symbol: '☢', speed: 22000, hp: 20, attack: { land: 400, air: 0, sea: 400 }, range: 14000, vision: 0, fuel: 0, capacity: 0, cost: { money: 1600, energy: 150, rare: 80, uranium: 120 }, hours: 14, needs: 'factory', tech: 'warhead', about: 'Arrasa una región. El mundo no lo olvida y cada detonación acerca el invierno nuclear.' },
  hypersonic: { name: 'Misil hipersónico', domain: 'static', symbol: '▲', speed: 24000, hp: 20, attack: { land: 240, air: 0, sea: 200 }, range: 9000, vision: 0, fuel: 0, capacity: 0, cost: { money: 650, energy: 60, metals: 40, rare: 50 }, hours: 6, needs: 'factory', tech: 'hypersonic', about: 'Un solo uso. Muy difícil de interceptar.' },
  satellite: { name: 'Satélite', domain: 'static', symbol: '✦', speed: 0, hp: 20, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 500, energy: 40, rare: 40 }, hours: 6, needs: 'spaceport', tech: 'orbital', about: 'Vigila lo que sobrevuela y permite escanear zonas.' },
  decoy: { name: 'Señuelo inflable', domain: 'land', symbol: '▭', speed: 45, hp: 6, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 70, metals: 5 }, hours: 1, about: 'El rival ve un blindado hasta que se acerca a menos de 150 km.' },
  impactor: { name: 'Impactador cinético', domain: 'static', symbol: '➹', speed: 0, hp: 20, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 450, energy: 60, metals: 70 }, hours: 5, needs: 'spaceport', tech: 'planetaryDefense', about: 'Rompe un asteroide o lo empuja hacia otro lugar.' },
  probe: { name: 'Sonda interplanetaria', domain: 'static', symbol: '✧', speed: 0, hp: 10, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 400, energy: 40, rare: 30 }, hours: 5, needs: 'spaceport', tech: 'probes', about: 'Explora un mundo y abre su expedición.' },
  capsule: { name: 'Cápsula tripulada', domain: 'static', symbol: '◉', speed: 0, hp: 20, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 600, energy: 80, food: 60, metals: 40 }, hours: 6, needs: 'spaceport', tech: 'crewed', about: 'Lleva 2 astronautas a la órbita o a tu estación.' },
  stationCore: { name: 'Módulo de estación', domain: 'static', symbol: '⌬', speed: 0, hp: 60, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 1100, energy: 120, metals: 140, rare: 40 }, hours: 10, needs: 'spaceport', tech: 'station', about: 'Núcleo de una estación orbital ampliable.' },
  miner: { name: 'Nave minera', domain: 'static', symbol: '⛏', speed: 0, hp: 40, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 700, energy: 120, metals: 80 }, hours: 8, needs: 'spaceport', tech: 'asteroidMining', about: 'Trae un cargamento de un asteroide y se consume en la reentrada.' },
  lander: { name: 'Módulo lunar', domain: 'static', symbol: '☾', speed: 0, hp: 60, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 1200, energy: 150, metals: 120, rare: 60 }, hours: 12, needs: 'spaceport', tech: 'lunarBase', about: 'Funda una base lunar o refuerza una propia.' },
  spaceMarines: { name: 'Asalto espacial', domain: 'static', symbol: '☄', speed: 0, hp: 160, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 1500, energy: 180, metals: 120, rare: 80 }, hours: 12, needs: 'spaceport', tech: 'marines', about: 'Ataca una base espacial enemiga o defiende una propia.' },
  corsair: { name: 'Corsario espacial', domain: 'static', symbol: '☠', speed: 0, hp: 120, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 800, energy: 120, metals: 110 }, hours: 8, needs: 'spaceport', tech: 'probes', about: 'Aborda misiones del rival en pleno viaje o escolta las tuyas.' },
  colonyShip: { name: 'Nave colonial', domain: 'static', symbol: '✺', speed: 0, hp: 200, attack: NO_ATTACK, range: 0, vision: 0, fuel: 0, capacity: 0, cost: { money: 2200, energy: 300, metals: 240, rare: 110, helium3: 50 }, hours: 16, needs: 'spaceport', tech: 'terraforming', about: 'Coloniza planetas y lunas y, con curvatura, otras estrellas.' },
} as const satisfies Record<string, UnitType>;
export type UnitKind = keyof typeof UNITS;
export const unitType = (k: UnitKind): UnitType => UNITS[k];

export type BuildingType = { name: string; cost: Cost; hours: number; max: number; tech?: string; coastal?: boolean; about: string };
export type Building = 'factory' | 'university' | 'airbase' | 'port' | 'radar' | 'airDefense' | 'fort' | 'spaceport';
export const BUILDINGS: Record<Building, BuildingType> = {
  factory: { name: 'Fábrica', cost: { money: 400, metals: 80 }, hours: 8, max: 3, about: '+30 % de producción. Construye blindados y misiles.' },
  university: { name: 'Centro de investigación', cost: { money: 450, energy: 40, rare: 20 }, hours: 8, max: 3, about: '+6 de ciencia por hora.' },
  airbase: { name: 'Base aérea', cost: { money: 350, metals: 50 }, hours: 6, max: 1, about: 'Construye aviones.' },
  port: { name: 'Puerto militar', cost: { money: 380, metals: 70 }, hours: 6, max: 1, coastal: true, about: 'Construye barcos.' },
  radar: { name: 'Radar', cost: { money: 250, rare: 20 }, hours: 4, max: 3, about: 'Detecta a 900 km por nivel.' },
  airDefense: { name: 'Defensa antimisiles', cost: { money: 400, metals: 40, rare: 30 }, hours: 6, max: 3, about: '25 % de intercepción por nivel en 900 km.' },
  fort: { name: 'Fortificaciones', cost: { money: 250, metals: 90 }, hours: 6, max: 3, about: '+50 % de guarnición; tus tropas reciben menos daño.' },
  spaceport: { name: 'Puerto espacial', cost: { money: 900, energy: 100, metals: 120 }, hours: 14, max: 1, tech: 'orbital', about: 'Construye satélites y naves.' },
};

/** Piezas del laboratorio de diseño: hasta tres por modelo. */
export type Module = {
  name: string; tech: string; domains: Domain[]; about: string; cost: Cost;
  speed?: number; hp?: number; attack?: number; range?: number; vision?: number; fuel?: number; capacity?: number; stealth?: boolean;
};
export const MODULES: Record<string, Module> = {
  armorPlates: { name: 'Blindaje compuesto', tech: 'composite', domains: ['land', 'sea'], hp: 0.35, speed: -0.1, cost: { metals: 40 }, about: '+35 % resistencia, −10 % velocidad' },
  swarm: { name: 'Enjambre de drones', tech: 'drones', domains: ['land', 'sea', 'air'], attack: 0.25, vision: 0.2, cost: { money: 60, rare: 15 }, about: '+25 % ataque, +20 % detección' },
  guidance: { name: 'Munición guiada', tech: 'guided', domains: ['land', 'sea', 'air'], attack: 0.2, range: 0.3, cost: { money: 80, rare: 10 }, about: '+20 % ataque, +30 % alcance' },
  tanks: { name: 'Depósitos auxiliares', tech: 'refuel', domains: ['air'], fuel: 0.5, speed: -0.05, cost: { energy: 30 }, about: '+50 % autonomía' },
  coating: { name: 'Recubrimiento furtivo', tech: 'stealth', domains: ['air', 'sea', 'land'], stealth: true, cost: { money: 200, rare: 40 }, about: 'Solo se detecta de cerca' },
  radarSuite: { name: 'Radar de barrido', tech: 'aesa', domains: ['land', 'sea', 'air'], vision: 0.7, cost: { rare: 20 }, about: '+70 % detección' },
  reactor: { name: 'Reactor naval', tech: 'nuclearShips', domains: ['sea'], speed: 0.6, cost: { uranium: 25, money: 100 }, about: '+60 % velocidad' },
  autopilot: { name: 'Mando autónomo', tech: 'ai', domains: ['land', 'sea', 'air'], attack: 0.15, hp: 0.15, cost: { rare: 25, money: 100 }, about: '+15 % ataque y resistencia' },
  cargo: { name: 'Bodega ampliada', tech: 'logistics', domains: ['air', 'sea'], capacity: 0.5, cost: { metals: 30 }, about: '+50 % carga (solo transportes)' },
  exoFrame: { name: 'Servoarmaduras', tech: 'exoskeleton', domains: ['land'], attack: 0.3, hp: 0.2, cost: { metals: 30, rare: 20 }, about: '+30 % ataque, +20 % resistencia' },
};
export const MAX_MODULES = 3;

export type SiteModule = { name: string; cost: Cost; hours: number; max: number; about: string };
export const SITE_MODULES: Record<'habitat' | 'mine' | 'lab' | 'defense' | 'driver', SiteModule> = {
  habitat: { name: 'Hábitat', cost: { money: 500, metals: 60, energy: 40 }, hours: 8, max: 4, about: 'Permite un módulo más de cada tipo.' },
  mine: { name: 'Mina', cost: { money: 600, metals: 80, energy: 60 }, hours: 8, max: 4, about: 'Extrae el recurso del lugar.' },
  lab: { name: 'Laboratorio', cost: { money: 700, rare: 40, energy: 40 }, hours: 8, max: 4, about: '+10 de ciencia por hora.' },
  defense: { name: 'Baterías', cost: { money: 600, metals: 80, rare: 30 }, hours: 6, max: 4, about: '+120 de defensa.' },
  driver: { name: 'Impulsor de masas', cost: { money: 1200, metals: 250, rare: 60 }, hours: 10, max: 1, about: 'Lanza metal a la Tierra sin cohetes y puede bombardearla. Solo en la Luna.' },
};
export type SiteModuleKind = keyof typeof SITE_MODULES;

export const STRAITS: Record<string, { name: string; lat: number; lon: number }> = {
  suez: { name: 'Canal de Suez', lat: 30.5, lon: 32.4 },
  panama: { name: 'Canal de Panamá', lat: 9.1, lon: -79.7 },
  bosphorus: { name: 'Bósforo', lat: 41.0, lon: 29.1 },
  gibraltar: { name: 'Estrecho de Gibraltar', lat: 35.9, lon: -5.6 },
  dover: { name: 'Canal de la Mancha', lat: 50.9, lon: 1.5 },
  malacca: { name: 'Estrecho de Malaca', lat: 2.5, lon: 101.5 },
  hormuz: { name: 'Estrecho de Ormuz', lat: 26.5, lon: 56.4 },
  mandeb: { name: 'Bab el-Mandeb', lat: 12.8, lon: 43.2 },
  oresund: { name: 'Estrechos daneses', lat: 55.8, lon: 11.0 },
};

export const RULES = {
  startStock: { money: 2500, food: 300, energy: 300, metals: 400, rare: 120, uranium: 40, helium3: 0 } as Record<Resource, number>,
  capitalHoldHours: 24,
  productionShareToWin: 0.6,
  occupiedUnrest: 45,
  assimilationHours: 72,
  allyAttitude: 60,
  maxStack: 10,
  blockadeKm: 160,
  refuelKm: 350,
  speeds: [0, 1, 3, 10, 30],
  reconnectGraceSeconds: 60,
} as const;
