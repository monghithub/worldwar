# Reglas en números

Generado con `npm run docs` desde `packages/sim/src`. No lo edites a mano: una prueba comprueba que está al día.

## Modos

| Modo | En qué consiste | Cómo se gana | Guerra |
|---|---|---|---|
| Conquista | La guerra completa, de las fronteras a la Luna. De una a tres horas. | Conserva la capital enemiga 24 horas o controla el 60 % de la producción mundial. | sí |
| Guerra relámpago | Todo va más deprisa y el reloj aprieta. Menos de una hora. | Conserva la capital enemiga 6 horas. A las 48 horas gana quien más produce. | sí |
| Las siete llaves | Siete territorios estratégicos repartidos por el planeta puntúan cada hora. | Llega a 150 puntos controlando las siete llaves: una por hora y llave. | sí |
| Guerra Fría | No podéis atacaros: competid por aliados, ciencia y espacio sin que estalle la guerra. | Reúne 1.000 de influencia. Si la tensión llega a 100, empieza la guerra abierta. | si la tensión llega a 100 |
| Carrera espacial | Del primer satélite a otros mundos. Atacar al rival también es una forma de llegar antes. | Suma 40 puntos en hitos espaciales. El primero en lograr cada hito se lleva todos sus puntos; el segundo, la mitad. | sí |
| Defensa de la Tierra | Los dos en el mismo bando contra diez oleadas llegadas del espacio. | Aguantad diez oleadas sin que la integridad de la Tierra llegue a cero. Ganáis o perdéis juntos. | no, sois aliados |
| Ajedrez planetario | El mundo espera quieto a que los dos deis vuestras órdenes. Luego pasan seis horas de golpe. | Conserva la capital enemiga 24 horas o controla el 45 % de la producción mundial. Dos minutos por turno. | sí |
| Imperio y Resistencia | Uno gobierna diez países que lo detestan; el otro, uno solo y la simpatía del mundo. | La Resistencia gana si libera seis de los diez países ocupados. El Imperio, si aguanta 120 horas. | sí |
| Guerra de sombras | Los ejércitos solo son decorado. Ganan los agentes. | Suma 100 puntos: 10 por operación cumplida, 15 por capturar a un agente y 20 por convertirlo. | sí |
| La capital oculta | Cada Gobierno se esconde en uno de sus países. Encuentra el de tu rival antes de que encuentre el tuyo. | Conquista el país donde se esconde el Gobierno enemigo. A las 160 horas gana quien más produce. | sí |
| El cerco | Una tormenta se cierra sobre un punto del planeta y arruina todo lo que queda fuera. | A las 84 horas gana quien más domine dentro del ojo. También vale conservar la capital enemiga 24 horas. | sí |
| La vuelta al mundo | Hay que plantar la bandera en los seis continentes habitados a la vez. | Mantén 12 horas seguidas al menos un país en cada continente. También vale conservar la capital enemiga 24 horas. | sí |
| Botín final | Salváis la Tierra entre los dos. Después, cada uno decide en secreto qué hacer con el botín. | Aguantad seis oleadas. Al final, repartir o quedárselo todo: si los dos sois codiciosos, perdéis los dos. | no, sois aliados |

### Modificadores

| Modificador | Efecto |
|---|---|
| Invierno eterno | Nieva a partir de los 30 grados de latitud, todo el año. |
| Mar de tormentas | El triple de borrascas a la vez. |
| Cielo cerrado | Nadie puede construir aviones. |
| Mercado loco | Los precios saltan sin aviso. |
| Mundo armado | Las guarniciones se duplican. |
| Sin secretos | Los dos lo veis todo. |
| Lluvia de asteroides | Las amenazas llegan tres veces más a menudo. |
| Guerra continental | Solo se combate en los continentes de las dos capitales. |
| Defensa sin fin | Solo en Defensa de la Tierra: las oleadas no acaban y son cada vez más duras. |
| Ciencia desatada | Los estudios avanzan al doble de velocidad. |

### Defensa en equipo

| Jefe | Carácter |
|---|---|
| Colmena | Suelta un cosechador cada 6 horas. Derríbala pronto. |
| Espejo | Aprende de quien más daño le hace y resiste sus golpes. Repartíos el fuego. |
| Marea | Se repara si pasa una hora sin recibir daño. No le deis tregua. |

| Mejora | Efecto | Se repite |
|---|---|---|
| Piezas de regalo | Seis piezas para el escudo Centinela. | sí |
| Gran reconstrucción | La Tierra recupera 12 puntos de integridad. | sí |
| Arsenal | Dos impactadores para cada uno. | sí |
| Fondo mundial | 1.500 de dinero y 200 de metales para cada uno. | sí |
| Puntería | Todo vuestro daño contra amenazas sube un 20 %. | no |
| Refrigeración | El cañón orbital se recarga en la mitad de tiempo. | no |
| Lente | Los códigos de los escudos tienen tres signos en vez de cuatro. | no |
| Aviso temprano | La próxima oleada tarda 10 horas más en llegar. | sí |

## Unidades

Velocidad en km por hora de juego y distancias en km. Ataque a tierra, aire y mar.

| Unidad | Velocidad | Resistencia | Ataque | Alcance | Detección | Coste | Horas | Requiere |
|---|---|---|---|---|---|---|---|---|
| Infantería | 90 | 100 | 13 / 2 / 0 | 60 | 200 | 120 dinero, 30 alimentos, 10 metales | 3 | — |
| Blindados | 110 | 190 | 30 / 0 / 0 | 70 | 200 | 260 dinero, 30 energía, 60 metales | 5 | Fábrica |
| Antiaéreos | 90 | 110 | 3 / 38 / 0 | 180 | 350 | 220 dinero, 30 metales, 15 tierras raras | 4 | Fábrica |
| Caza | 1800 | 100 | 8 / 42 / 10 | 200 | 500 | 320 dinero, 40 energía, 30 metales, 20 tierras raras | 5 | Base aérea |
| Bombardero | 950 | 130 | 50 / 0 / 38 | 120 | 300 | 480 dinero, 70 energía, 50 metales, 25 tierras raras | 7 | Base aérea, Motores turbofán |
| Transporte aéreo | 800 | 110 | 0 / 0 / 0 | 0 | 200 | 300 dinero, 50 energía, 40 metales | 5 | Base aérea |
| Destructor | 65 | 240 | 14 / 24 / 28 | 220 | 450 | 420 dinero, 50 energía, 90 metales | 8 | Puerto militar |
| Submarino | 60 | 150 | 0 / 0 / 55 | 120 | 300 | 460 dinero, 60 energía, 70 metales, 10 uranio | 8 | Puerto militar, Astilleros modernos |
| Transporte naval | 65 | 170 | 0 / 0 / 0 | 0 | 250 | 260 dinero, 30 energía, 60 metales | 5 | Puerto militar |
| Portaaviones | 60 | 520 | 10 / 30 / 15 | 250 | 700 | 1200 dinero, 150 energía, 220 metales, 40 uranio | 16 | Puerto militar, Grupos de portaaviones |
| Misil balístico | 18000 | 20 | 170 / 0 / 90 | 4500 | 0 | 300 dinero, 40 energía, 30 metales, 10 tierras raras | 4 | Fábrica, Cohetería |
| Misil estratégico | 22000 | 20 | 400 / 0 / 400 | 14000 | 0 | 1600 dinero, 150 energía, 80 tierras raras, 120 uranio | 14 | Fábrica, Cabezas estratégicas |
| Misil hipersónico | 24000 | 20 | 240 / 0 / 200 | 9000 | 0 | 650 dinero, 60 energía, 40 metales, 50 tierras raras | 6 | Fábrica, Planeadores hipersónicos |
| Satélite | 0 | 20 | 0 / 0 / 0 | 0 | 0 | 500 dinero, 40 energía, 40 tierras raras | 6 | Puerto espacial, Lanzadores orbitales |
| Señuelo inflable | 45 | 6 | 0 / 0 / 0 | 0 | 0 | 70 dinero, 5 metales | 1 | — |
| Impactador cinético | 0 | 20 | 0 / 0 / 0 | 0 | 0 | 450 dinero, 60 energía, 70 metales | 5 | Puerto espacial, Defensa planetaria |
| Sonda interplanetaria | 0 | 10 | 0 / 0 / 0 | 0 | 0 | 400 dinero, 40 energía, 30 tierras raras | 5 | Puerto espacial, Sondas interplanetarias |
| Cápsula tripulada | 0 | 20 | 0 / 0 / 0 | 0 | 0 | 600 dinero, 80 energía, 60 alimentos, 40 metales | 6 | Puerto espacial, Vuelo tripulado |
| Módulo de estación | 0 | 60 | 0 / 0 / 0 | 0 | 0 | 1100 dinero, 120 energía, 140 metales, 40 tierras raras | 10 | Puerto espacial, Estaciones orbitales |
| Nave minera | 0 | 40 | 0 / 0 / 0 | 0 | 0 | 700 dinero, 120 energía, 80 metales | 8 | Puerto espacial, Minería de asteroides |
| Módulo lunar | 0 | 60 | 0 / 0 / 0 | 0 | 0 | 1200 dinero, 150 energía, 120 metales, 60 tierras raras | 12 | Puerto espacial, Hábitats lunares |
| Asalto espacial | 0 | 160 | 0 / 0 / 0 | 0 | 0 | 1500 dinero, 180 energía, 120 metales, 80 tierras raras | 12 | Puerto espacial, Infantería espacial |
| Corsario espacial | 0 | 120 | 0 / 0 / 0 | 0 | 0 | 800 dinero, 120 energía, 110 metales | 8 | Puerto espacial, Sondas interplanetarias |
| Nave colonial | 0 | 200 | 0 / 0 / 0 | 0 | 0 | 2200 dinero, 300 energía, 240 metales, 110 tierras raras, 50 helio-3 | 16 | Puerto espacial, Hábitats planetarios |

### Módulos de diseño

| Módulo | Efecto | Coste | Estudio |
|---|---|---|---|
| Blindaje compuesto | +35 % resistencia, −10 % velocidad | 40 metales | Blindaje compuesto |
| Enjambre de drones | +25 % ataque, +20 % detección | 60 dinero, 15 tierras raras | Drones tácticos |
| Munición guiada | +20 % ataque, +30 % alcance | 80 dinero, 10 tierras raras | Munición guiada |
| Depósitos auxiliares | +50 % autonomía | 30 energía | Repostaje en vuelo |
| Recubrimiento furtivo | Solo se detecta de cerca | 200 dinero, 40 tierras raras | Tecnología furtiva |
| Radar de barrido | +70 % detección | 20 tierras raras | Radar de barrido electrónico |
| Reactor naval | +60 % velocidad | 25 uranio, 100 dinero | Propulsión nuclear naval |
| Mando autónomo | +15 % ataque y resistencia | 25 tierras raras, 100 dinero | Inteligencia artificial |
| Bodega ampliada | +50 % carga (solo transportes) | 30 metales | Logística global |
| Servoarmaduras | +30 % ataque, +20 % resistencia | 30 metales, 20 tierras raras | Exoesqueletos |

## Edificios

| Edificio | Para qué sirve | Coste | Horas | Máximo |
|---|---|---|---|---|
| Fábrica | +30 % de producción. Construye blindados y misiles. | 400 dinero, 80 metales | 8 | 3 |
| Centro de investigación | +6 de ciencia por hora. | 450 dinero, 40 energía, 20 tierras raras | 8 | 3 |
| Base aérea | Construye aviones. | 350 dinero, 50 metales | 6 | 1 |
| Puerto militar | Construye barcos. | 380 dinero, 70 metales | 6 | 1 |
| Radar | Detecta a 900 km por nivel. | 250 dinero, 20 tierras raras | 4 | 3 |
| Defensa antimisiles | 25 % de intercepción por nivel en 900 km. | 400 dinero, 40 metales, 30 tierras raras | 6 | 3 |
| Fortificaciones | +50 % de guarnición; tus tropas reciben menos daño. | 250 dinero, 90 metales | 6 | 3 |
| Puerto espacial | Construye satélites y naves. | 900 dinero, 100 energía, 120 metales | 14 | 1 |

### Megaproyectos

| Proyecto | Efecto | Estudio | Coste por fase |
|---|---|---|---|
| Ascensor espacial | +50 % velocidad espacial, +30 % producción espacial, +10 % velocidad de construcción | Lanzadores orbitales | 900 dinero, 200 metales, 60 tierras raras |
| Red solar del Sáhara | +70 % energía | Superconductores | 700 dinero, 220 metales, 30 tierras raras |
| Banco mundial de semillas | +60 % alimentos, +30 % diplomacia, +30 % orden público | Biotecnología | 600 dinero, 200 alimentos, 80 energía |
| Gran colisionador | +35 % ciencia | Superconductores | 800 dinero, 220 energía, 50 tierras raras |
| Telescopio gigante | +15 % ciencia, +25 % detección, +15 % intercepción | Semiconductores avanzados | 650 dinero, 120 metales, 70 tierras raras |
| Túnel intercontinental | +30 % dinero, +20 % velocidad terrestre | Automatización industrial | 850 dinero, 280 metales |

## Estudios

### Ejército de tierra

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Infantería mecanizada | 120 | — | +20 % velocidad terrestre, +5 % ataque terrestre | Tropas a bordo de vehículos blindados. |
| Blindaje compuesto | 260 | Infantería mecanizada | +20 % blindaje terrestre | Cerámica y acero en capas. Desbloquea el módulo de blindaje. |
| Drones tácticos | 420 | Infantería mecanizada, Semiconductores avanzados | +20 % ataque terrestre, +5 % detección | Reconocimiento y ataque no tripulados. Desbloquea el módulo de enjambre. |
| Exoesqueletos | 800 | Blindaje compuesto, Biotecnología | +20 % ataque terrestre, +15 % blindaje terrestre, +10 % velocidad terrestre | Fuerza y resistencia aumentadas. |

### Armada

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Astilleros modernos | 140 | — | +10 % velocidad naval, +5 % velocidad de construcción | Desbloquea el submarino. |
| Grupos de portaaviones | 380 | Astilleros modernos, Motores turbofán | +15 % blindaje naval | Desbloquea el portaaviones, una base aérea flotante. |
| Propulsión nuclear naval | 560 | Astilleros modernos, Reactores de fisión | +30 % velocidad naval | Desbloquea el reactor naval como módulo. |
| Cañón electromagnético | 900 | Grupos de portaaviones, Superconductores | +35 % ataque naval | Proyectiles sin explosivo a siete veces la velocidad del sonido. |

### Aeronáutica

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Motores turbofán | 140 | — | +10 % velocidad aérea, +10 % alcance aéreo | Desbloquea el bombardero. |
| Repostaje en vuelo | 280 | Motores turbofán | +35 % alcance aéreo | Desbloquea los depósitos auxiliares. |
| Tecnología furtiva | 620 | Repostaje en vuelo, Semiconductores avanzados | +15 % resistencia aérea | Desbloquea el módulo de sigilo. |
| Cazas de sexta generación | 1000 | Tecnología furtiva, Inteligencia artificial | +35 % ataque aéreo, +15 % velocidad aérea | Avión principal acompañado de drones autónomos. |

### Misiles y defensa

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Cohetería | 180 | — | +10 % alcance de misiles | Desbloquea el misil balístico. |
| Interceptores | 300 | Cohetería | +25 % intercepción | Misiles que derriban misiles. |
| Munición guiada | 340 | Cohetería, Semiconductores avanzados | +20 % daño de misiles, +5 % ataque terrestre, +5 % ataque aéreo, +5 % ataque naval | Desbloquea el módulo de munición guiada. |
| Cabezas estratégicas | 760 | Reactores de fisión, Munición guiada | +10 % uranio | Desbloquea el misil estratégico. Usarlo tiene un precio para todos. |
| Planeadores hipersónicos | 850 | Munición guiada, Superconductores | +20 % alcance de misiles | Desbloquea el misil hipersónico, muy difícil de interceptar. |

### Electrónica y espionaje

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Semiconductores avanzados | 160 | — | +10 % ciencia, +10 % tierras raras | La base de casi todo lo demás. |
| Radar de barrido electrónico | 300 | Semiconductores avanzados | +25 % detección | Desbloquea el módulo de radar. |
| Inteligencia artificial | 600 | Semiconductores avanzados, Superconductores | +25 % ciencia, +5 % toda la producción | Desbloquea el módulo de mando autónomo. |
| Computación cuántica | 1100 | Inteligencia artificial | +40 % ciencia, +15 % detección | Criptografía y simulación a otra escala. |

### Energía e industria

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Automatización industrial | 150 | — | +20 % metales, +15 % velocidad de construcción | Fábricas que casi no paran. |
| Reactores de fisión | 320 | Automatización industrial | +35 % energía, +20 % uranio | Energía firme a cambio de uranio. |
| Superconductores | 480 | Automatización industrial, Semiconductores avanzados | +15 % energía, +5 % toda la producción | Redes sin pérdidas e imanes potentes. |
| Fusión nuclear | 1300 | Reactores de fisión, Superconductores, Hábitats lunares | +60 % energía, +50 % velocidad espacial | Reactores de helio-3 lunar. Permite viajar a los planetas. |

### Sociedad y medicina

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Logística global | 130 | — | +15 % dinero, +10 % alimentos | Contenedores, puertos y aduanas digitales. |
| Administración de territorios | 260 | Logística global | +50 % orden público | Reduce las revueltas. |
| Biotecnología | 380 | Logística global, Semiconductores avanzados | +35 % alimentos, +5 % blindaje terrestre | Cultivos y medicina de campaña. |
| Poder blando | 420 | Administración de territorios | +50 % diplomacia, +10 % dinero | Las alianzas cuestan menos. |

### Espacio

| Estudio | Ciencia | Requiere | Efecto | Notas |
|---|---|---|---|---|
| Lanzadores orbitales | 260 | Cohetería | +5 % detección | Desbloquea el puerto espacial y los satélites. |
| Defensa planetaria | 280 | Lanzadores orbitales | +10 % intercepción | Desbloquea el impactador, que destruye o desvía asteroides. |
| Vuelo tripulado | 240 | Lanzadores orbitales | +5 % ciencia | Desbloquea la cápsula: la primera persona en órbita. |
| Estaciones orbitales | 420 | Vuelo tripulado | +5 % producción espacial | Desbloquea la estación orbital. |
| Sondas interplanetarias | 300 | Lanzadores orbitales, Semiconductores avanzados | +5 % detección | Desbloquea la sonda, que abre la expedición de cada mundo. |
| Minería de asteroides | 520 | Sondas interplanetarias, Automatización industrial | +10 % metales, +10 % tierras raras | Desbloquea la nave minera. |
| Hábitats lunares | 620 | Lanzadores orbitales, Automatización industrial | +10 % producción espacial | Desbloquea el módulo lunar y la base. |
| Infantería espacial | 780 | Hábitats lunares, Infantería mecanizada | +25 % defensa espacial | Desbloquea la fuerza de asalto lunar. |
| Hábitats planetarios | 1200 | Fusión nuclear, Biotecnología | +40 % producción espacial | Desbloquea la nave colonial. |
| Motor de curvatura | 2400 | Hábitats planetarios, Computación cuántica | +100 % velocidad espacial | Ficción científica: 1.000 veces la velocidad de la luz. Permite viajar a otras estrellas. |
