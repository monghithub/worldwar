import type { Cost, Effects, Resource, SiteModuleKind } from './catalog.ts';

/** Mundos del juego: datos físicos reales (radios y órbitas) y lo que aporta cada uno. */
export type BodyKind = 'moon' | 'planet' | 'satellite' | 'dwarf' | 'asteroid' | 'star' | 'orbit';
export type Expedition = {
  /** Objetivo singular: módulos en la base o cargamentos traídos. */
  goal: string; need: Partial<Record<SiteModuleKind, number>> | { cargo: number };
  /** Lo que se descubre al completarla y su efecto permanente. */
  find: string; discovery: string; effects: Effects;
};
export type BodyInfo = {
  name: string; kind: BodyKind; group: string; yields: Resource; output: number; tech: string; about: string;
  /** Radio en km. */
  radius?: number; parent?: string;
  /** Órbita circular alrededor del planeta: radio en km y periodo en días (negativo = retrógrada). */
  orbit?: [number, number];
  /** Órbita alrededor del Sol: a (UA), e, i, nodo, perihelio, anomalía media (grados), época (día juliano). */
  kepler?: [number, number, number, number, number, number, number];
  /** Periodo de rotación en horas de los cuerpos sin efeméride propia. */
  spin?: number;
  /** Cargamento que trae una nave minera. */
  cargo?: Cost;
  noBase?: true; lightYears?: number; expedition?: Expedition;
};
export const GROUPS = { orbit: 'Órbita terrestre', moon: 'Luna', mercury: 'Mercurio', venus: 'Venus', mars: 'Marte y sus lunas', near: 'Asteroides cercanos', belt: 'Cinturón de asteroides', jupiter: 'Júpiter y sus lunas', saturn: 'Saturno y sus lunas', uranus: 'Urano y sus lunas', neptune: 'Neptuno y Tritón', far: 'Más allá de Neptuno', stars: 'Otras estrellas' } as const;

const exp = (goal: string, need: Expedition['need'], discovery: string, find: string, effects: Effects): Expedition => ({ goal, need, discovery, find, effects });
const world = (kind: BodyKind, group: keyof typeof GROUPS, name: string, yields: Resource, output: number, about: string, extra: Partial<BodyInfo>): BodyInfo => ({ kind, group, name, yields, output, about, tech: 'terraforming', ...extra });
const moon = (group: keyof typeof GROUPS, name: string, radius: number, orbit: [number, number], yields: Resource, output: number, about: string, expedition: Expedition) => world('satellite', group, name, yields, output, about, { radius, orbit, parent: group, expedition });
const rock = (group: 'near' | 'belt' | 'far', kind: 'asteroid' | 'dwarf', name: string, radius: number, kepler: BodyInfo['kepler'], spin: number, yields: Resource, output: number, cargo: Cost, about: string, expedition: Expedition) =>
  world(kind, group, name, yields, output, about, { radius, spin, cargo, expedition, ...(kepler ? { kepler } : {}), ...(kind === 'asteroid' ? { noBase: true as const, tech: 'asteroidMining' } : {}) });
const star = (name: string, yields: Resource, output: number, lightYears: number, about: string): BodyInfo => ({ name, kind: 'star', group: 'stars', yields, output, lightYears, tech: 'warp', about });
const JPL = 2461200.5;

export const BODIES: Record<string, BodyInfo> = {
  orbit: { name: 'Estación orbital', kind: 'orbit', group: 'orbit', yields: 'energy', output: 8, tech: 'station', about: 'A 420 km de altura. Su laboratorio solo rinde con astronautas a bordo.' },
  moon: { name: 'Luna', kind: 'moon', group: 'moon', yields: 'helium3', output: 4, tech: 'lunarBase', about: 'Helio-3 en el regolito.', expedition: exp('Construye 2 laboratorios en una base', { lab: 2 }, 'Radiotelescopio de la cara oculta', 'Sin el ruido de radio de la Tierra, la Luna escucha el universo primitivo.', { science: 0.1, vision: 0.05 }) },

  mercury: world('planet', 'mercury', 'Mercurio', 'metals', 30, 'Núcleo metálico enorme.', { expedition: exp('Amplía una mina a nivel 3', { mine: 3 }, 'Fundición solar', 'A 430 °C, el propio Sol funde el metal.', { metals: 0.3 }) }),
  venus: world('planet', 'venus', 'Venus', 'energy', 30, 'Ciudades flotantes a 50 km de altura.', { expedition: exp('Construye 2 laboratorios', { lab: 2 }, 'Bioquímica de las nubes', 'Algo en las nubes ácidas consume luz ultravioleta. Podría estar vivo.', { food: 0.2, science: 0.08 }) }),
  mars: world('planet', 'mars', 'Marte', 'metals', 35, 'El segundo hogar.', { expedition: exp('Lleva el hábitat a nivel 3', { habitat: 3 }, 'Primera ciudad marciana', 'Nace la primera persona marciana. En la Tierra se sale a la calle a celebrarlo.', { order: 0.5, production: 0.06 }) }),
  phobos: moon('mars', 'Fobos', 11.3, [9376, 0.3189], 'metals', 10, 'Cae lentamente hacia Marte.', exp('Construye un laboratorio', { lab: 1 }, 'El hueco de Fobos', 'Su densidad es demasiado baja: está lleno de cavidades. Sirven de refugio contra la radiación.', { siteDefense: 0.25 })),
  deimos: moon('mars', 'Deimos', 6.2, [23463, 1.263], 'metals', 8, 'Una colina en el espacio.', exp('Instala baterías', { defense: 1 }, 'Puerto de Deimos', 'Despegar de aquí casi no cuesta: es la gasolinera de Marte.', { spaceSpeed: 0.1 })),

  eros: rock('near', 'asteroid', 'Eros', 8.4, [1.458, 0.223, 10.8, 304, 179, 62.5, JPL], 5.27, 'rare', 0, { rare: 220, metals: 200 }, 'El primer asteroide que orbitó una sonda.', exp('Trae 2 cargamentos', { cargo: 2 }, 'Platino de Eros', 'Más platino del que se ha extraído en toda la historia.', { rare: 0.25 })),
  bennu: rock('near', 'asteroid', 'Bennu', 0.245, [1.126, 0.204, 6.03, 2.06, 66.2, 102, 2455562.5], 4.296, 'rare', 0, { rare: 120, food: 250 }, 'Un montón de escombros con moléculas orgánicas.', exp('Trae 2 cargamentos', { cargo: 2 }, 'Los ladrillos de la vida', 'Aminoácidos más antiguos que el Sol. La vida pudo llegar de fuera.', { food: 0.15, science: 0.05 })),
  apophis: rock('near', 'asteroid', 'Apofis', 0.17, [0.922, 0.191, 3.34, 204, 127, 175, JPL], 30.56, 'metals', 0, { metals: 350, rare: 60 }, 'Pasará rozando la Tierra en abril de 2029.', exp('Trae un cargamento', { cargo: 1 }, 'Baliza de Apofis', 'Con un transpondedor encima, ya no puede sorprender a nadie.', { interception: 0.15 })),
  // Perihelio real: 10 de febrero de 2027 (elementos JPL de 2P/Encke, un periodo después del de 2023)
  encke: rock('near', 'asteroid', 'Cometa Encke', 2.4, [2.21821, 0.84709, 11.3429, 334.01355, 187.28054, 0, 2461446.777], 11.083, 'helium3', 0, { food: 300, energy: 250, helium3: 30 }, 'Un cometa de verdad, que en 2027 pasa junto al Sol. La primera sonda que llegue hace la foto del siglo.', exp('Trae un cargamento', { cargo: 1 }, 'Hielo primordial', 'Agua más antigua que el Sol.', { food: 0.15, energy: 0.1 })),
  vesta: rock('belt', 'dwarf', 'Vesta', 261, [2.361, 0.0902, 7.14, 104, 151, 81.2, JPL], 5.342, 'metals', 24, { metals: 600, rare: 60 }, 'Un protoplaneta que no llegó a serlo.', exp('Construye una mina de nivel 2', { mine: 2 }, 'Cráter Rheasilvia', 'El pico central mide 22 km: es la montaña más alta que se puede escalar en un traje.', { metals: 0.15, buildSpeed: 0.1 })),
  ceres: rock('belt', 'dwarf', 'Ceres', 470, [2.766, 0.0797, 10.6, 80.2, 73.3, 274, JPL], 9.074, 'food', 30, { energy: 450, food: 300 }, 'Agua salada bajo la corteza.', exp('Construye un laboratorio', { lab: 1 }, 'Salmuera de Occator', 'Las manchas brillantes son sal de un océano que aún rezuma. Hay agua para todo el cinturón.', { food: 0.25 })),
  psyche: rock('belt', 'asteroid', 'Psique', 111, [2.925, 0.135, 3.1, 150, 230, 79.8, JPL], 4.196, 'metals', 0, { metals: 1200, rare: 150 }, 'Quizá el núcleo desnudo de un planeta.', exp('Trae 2 cargamentos', { cargo: 2 }, 'Corazón de hierro', 'Un planeta que perdió la piel. Enseña cómo es el centro de la Tierra.', { metals: 0.35 })),

  jupiter: world('planet', 'jupiter', 'Júpiter', 'helium3', 14, 'Plataformas que cosechan la atmósfera.', { expedition: exp('Amplía la mina a nivel 3', { mine: 3 }, 'Cosecha de Júpiter', 'Aerostatos del tamaño de ciudades cuelgan de las nubes y nunca se vacían.', { helium3: 0.5, energy: 0.1 }) }),
  io: moon('jupiter', 'Ío', 1821.6, [421700, 1.769], 'energy', 45, 'El mundo más volcánico que existe.', exp('Amplía la mina a nivel 2', { mine: 2 }, 'Central de Loki', 'Una central sobre un lago de lava de 200 km. No se apagará en millones de años.', { energy: 0.3 })),
  europa: moon('jupiter', 'Europa', 1560.8, [671034, 3.551], 'energy', 30, 'Un océano bajo el hielo, mayor que todos los de la Tierra.', exp('Construye 3 laboratorios para perforar el hielo', { lab: 3 }, 'No estamos solos', 'A 20 km bajo el hielo, las cámaras captan algo que nada hacia la luz.', { science: 0.3, diplomacy: 0.3 })),
  ganymede: moon('jupiter', 'Ganimedes', 2634.1, [1070412, 7.155], 'metals', 32, 'La luna más grande, con campo magnético propio.', exp('Lleva el hábitat a nivel 2', { habitat: 2 }, 'Capital joviana', 'Protegida por su propio magnetismo, es la única luna de Júpiter donde se puede pasear.', { production: 0.06 })),
  callisto: moon('jupiter', 'Calisto', 2410.3, [1882709, 16.689], 'food', 28, 'Fuera de los cinturones de radiación.', exp('Instala 2 baterías', { defense: 2 }, 'Atalaya de Calisto', 'Desde aquí se vigila todo lo que entra en el sistema solar interior.', { vision: 0.15, siteDefense: 0.2 })),

  saturn: world('planet', 'saturn', 'Saturno', 'helium3', 16, 'Plataformas entre los anillos.', { expedition: exp('Construye 2 laboratorios', { lab: 2 }, 'Música de los anillos', 'Los anillos vibran con el interior del planeta: son un sismógrafo de 280.000 km.', { science: 0.12 }) }),
  mimas: moon('saturn', 'Mimas', 198.2, [185539, 0.942], 'metals', 12, 'Su cráter le da un aire inquietante.', exp('Instala 3 baterías', { defense: 3 }, 'Eso no es una luna', 'Con las baterías en el cráter Herschel, la silueta resulta muy convincente.', { missileDamage: 0.15, missileRange: 0.15 })),
  enceladus: moon('saturn', 'Encélado', 252.1, [237948, 1.37], 'food', 26, 'Géiseres de agua que alimentan un anillo.', exp('Construye 2 laboratorios', { lab: 2 }, 'El géiser templado', 'El penacho trae hidrógeno y calor: hay chimeneas hidrotermales en el fondo.', { food: 0.2, science: 0.1 })),
  tethys: moon('saturn', 'Tetis', 531, [294619, 1.888], 'food', 16, 'Casi toda de hielo de agua.', exp('Amplía la mina a nivel 2', { mine: 2 }, 'Cañón de Ithaca', 'Una grieta de 2.000 km que sirve de autopista presurizada.', { buildSpeed: 0.1 })),
  dione: moon('saturn', 'Dione', 561.4, [377396, 2.737], 'food', 16, 'Acantilados de hielo brillante.', exp('Lleva el hábitat a nivel 2', { habitat: 2 }, 'Acantilados de Dione', 'El destino turístico más caro del sistema solar.', { money: 0.15 })),
  rhea: moon('saturn', 'Rea', 763.8, [527108, 4.518], 'metals', 18, 'Una bola de nieve sucia.', exp('Construye un laboratorio', { lab: 1 }, 'Aire de Rea', 'Una atmósfera finísima de oxígeno puro.', { production: 0.03 })),
  titan: moon('saturn', 'Titán', 2574.7, [1221870, 15.945], 'energy', 60, 'Ríos y mares de metano bajo un cielo naranja.', exp('Construye 2 minas y 2 laboratorios', { mine: 2, lab: 2 }, 'Navegantes de Kraken Mare', 'Un submarino cruza el mayor mar de metano conocido. Combustible para siglos.', { energy: 0.35, seaSpeed: 0.1 })),
  iapetus: moon('saturn', 'Jápeto', 734.5, [3560820, 79.322], 'rare', 14, 'Una cara blanca y otra negra.', exp('Construye un laboratorio', { lab: 1 }, 'La cordillera del ecuador', 'Una cresta de 20 km rodea la luna como una costura. Nadie sabe por qué.', { rare: 0.15 })),

  uranus: world('planet', 'uranus', 'Urano', 'helium3', 18, 'Un gigante de hielo tumbado de lado.', { expedition: exp('Amplía la mina a nivel 2', { mine: 2 }, 'Lluvia de diamantes', 'En el interior el carbono cae convertido en diamantes.', { rare: 0.3 }) }),
  miranda: moon('uranus', 'Miranda', 235.8, [129390, 1.413], 'metals', 16, 'Parece rota y vuelta a montar.', exp('Construye un laboratorio', { lab: 1 }, 'Salto de Verona', 'El acantilado más alto conocido: una caída de 20 km que dura 12 minutos.', { airSpeed: 0.1, airRange: 0.1 })),
  ariel: moon('uranus', 'Ariel', 578.9, [191020, 2.52], 'food', 18, 'Valles de hielo reciente.', exp('Lleva el hábitat a nivel 2', { habitat: 2 }, 'Valles de Ariel', 'Hielo joven y limpio: el agua más pura del sistema solar.', { food: 0.15 })),
  umbriel: moon('uranus', 'Umbriel', 584.7, [266300, 4.144], 'uranium', 8, 'La más oscura de las lunas de Urano.', exp('Amplía la mina a nivel 2', { mine: 2 }, 'El anillo de Wunda', 'Un anillo brillante de origen desconocido en el mundo más oscuro.', { uranium: 0.3 })),
  titania: moon('uranus', 'Titania', 788.4, [435910, 8.706], 'helium3', 8, 'Puerta al helio-3 de Urano.', exp('Lleva el hábitat a nivel 2', { habitat: 2 }, 'Corte de Titania', 'Un puerto franco donde atracan naves de los dos bloques.', { diplomacy: 0.2, money: 0.1 })),
  oberon: moon('uranus', 'Oberón', 761.4, [583520, 13.463], 'metals', 18, 'La última gran luna de Urano.', exp('Instala 2 baterías', { defense: 2 }, 'Guardia de Oberón', 'Un puesto de vigilancia al borde de lo conocido.', { siteDefense: 0.25 })),

  neptune: world('planet', 'neptune', 'Neptuno', 'helium3', 22, 'Vientos de 2.000 km/h.', { expedition: exp('Construye 2 laboratorios', { lab: 2 }, 'El viento supersónico', 'Comprender sus tormentas mejora la predicción del tiempo en la Tierra.', { food: 0.1, airArmor: 0.15 }) }),
  triton: moon('neptune', 'Tritón', 1353.4, [354759, -5.877], 'helium3', 14, 'Gira al revés: fue capturada.', exp('Construye 2 laboratorios', { lab: 2 }, 'Los géiseres de nitrógeno', 'A 235 °C bajo cero, el suelo entra en erupción.', { energy: 0.1, science: 0.12 })),

  pluto: rock('far', 'dwarf', 'Plutón', 1188.3, undefined, -153.3, 'rare', 30, { rare: 500, energy: 300 }, 'Tiene un corazón de hielo de nitrógeno.', exp('Construye un laboratorio', { lab: 1 }, 'El corazón que late', 'El hielo de Sputnik Planitia se mueve cada día y crea el viento de Plutón.', { science: 0.15 })),
  charon: world('satellite', 'far', 'Caronte', 'rare', 14, 'Plutón y Caronte giran mirándose siempre.', { radius: 606, orbit: [19591, 6.387], parent: 'pluto', expedition: exp('Construye un laboratorio', { lab: 1 }, 'La mancha Mordor', 'Su polo rojo está pintado con la atmósfera robada a Plutón.', { rare: 0.1, science: 0.05 }) }),
  eris: rock('far', 'dwarf', 'Eris', 1163, [67.9, 0.438, 43.9, 36, 151, 212, JPL], 25.9, 'helium3', 24, { helium3: 300, rare: 300 }, 'El mundo que destronó a Plutón.', exp('Funda una base y amplía la mina a nivel 2', { mine: 2 }, 'El faro de Eris', 'El punto habitado más lejano. Su luz tarda 13 horas en llegar.', { spaceSpeed: 0.3, order: 0.3 })),

  proxima: star('Próxima Centauri b', 'rare', 60, 4.24, 'El exoplaneta más cercano.'),
  barnard: star('Estrella de Barnard', 'uranium', 50, 5.96, 'Enana roja vecina.'),
  sirius: star('Sirio', 'energy', 120, 8.6, 'La más brillante del cielo.'),
  tauCeti: star('Tau Ceti', 'food', 90, 11.9, 'Parecida al Sol.'),
  trappist: star('TRAPPIST-1 e', 'rare', 150, 40.7, 'Siete planetas rocosos.'),
};
/** Cuerpos del sistema solar que se pueden visitar con la cámara, además de la Tierra. */
export const hasView = (id: string) => { const k = BODIES[id]?.kind; return k !== undefined && k !== 'star' && k !== 'orbit'; };
