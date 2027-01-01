# Casos de uso

Reglas en `packages/sim/src/engine.ts` y números en `catalog.ts`. «Reglas» = `packages/sim/test/rules.test.ts`; «sala», «duelo», «asalto» y «vistas» = pruebas de `tools/e2e`.

| Id | Caso | Dónde se juega | Prueba |
|---|---|---|---|
| P1 | Crear partida o entrar en una abierta | Bienvenida | sala, duelo |
| P2 | Recuperar tu bando al recargar | Automático | sala, duelo |
| P3 | Nombre, color, país y bandera (propia, de otro país o diseñada) | Sala | reglas, duelo |
| P4 | Ganar, perder, rendirse y ver el resumen | Partida | reglas, duelo |
| P5 | Guardar y seguir otro día | Automático, con el código | reglas, sala |
| P6 | Invitar por enlace | Sala | duelo (contenido del enlace) |
| P7 | Pausa y velocidad por acuerdo | Barra superior | sala, duelo |
| T1–T2 | Ficha de país y mapa por dueño | Países, mapa | duelo, vistas |
| T3–T4 | Recursos, edificios | Países | reglas, duelo |
| T5 | Descontento y revueltas | Países | reglas |
| E1–E3 | Mover, producir, agrupar, dividir y seleccionar varias | Ejército, mapa | reglas, duelo |
| E4–E5 | Transporte y repostaje | Ejército, mapa | reglas |
| C1–C5 | Atacar, invadir, retirarse, tomar la capital, bloquear | Clic derecho, Ejército, Países | reglas |
| C6 | Misiles e intercepción | Ejército | reglas, asalto |
| C7 | Asalto a la capital a ras de suelo | Escena propia | reglas, asalto |
| I1–I3 | Niebla de guerra, avisos, radares y satélites | Mapa, Partida, Espacio | reglas, sala, duelo |
| D1 | Ayudar, presionar y aliarse | Países | reglas |
| S1–S4 | Satélites, misiones y bases lunares, asaltos lunares | Espacio | reglas, vistas |
| X1 | Colonizar planetas y estrellas | Espacio | reglas, vistas |
| — | Estudios, proyectos conjuntos y diseño de unidades | Estudios, Diseño | reglas, duelo (estudios) |

## Más allá de la conquista

| Id | Caso | Dónde se juega | Prueba |
|---|---|---|---|
| M1 | Elegir entre trece modos, con tarjeta explicativa, modificadores y ventaja económica | Sala | modos, sala |
| M2 | Campaña de ocho misiones con estrellas | Portada | individual |
| M3 | Volver a un momento anterior en una partida individual | Análisis | individual |
| A1 | Torneos, crianza y diseño de inteligencias | Laboratorio | lab |
| A2 | Adivinar qué eligió una inteligencia y ver el termómetro de victoria | Análisis | individual |
| V1 | Aterrizar, hacer un sobrevuelo, conducir un rover y buscar exoplanetas | Espacio | pilot, mandos |
| V2 | Ver eclipses, auroras y otros sucesos reales del cielo | Observatorio | sky, cielo |
| G1 | Descifrar un escudo entre dos y disparar el cañón de dos llaves | Amenazas, modo cooperativo | team, equipo |
| G2 | Votar mejoras y jugar sin fin | Amenazas, modo cooperativo | team, equipo |
| N1 | Negociar con el rival: trueque, tratado con fianza, apuesta | Negocios, Teléfono rojo | deals, tratos |
| N2 | Anunciar que se protege a un país neutral | Países | deals, tratos |
| U2 | Dar de alta y de baja a los jugadores, y aceptar solicitudes | Portada, solo administradores en producción | access, jugadores |
| U1 | Jugar con el dedo en una pantalla estrecha | Todo | móvil (emulado) |

Los números de unidades, edificios y estudios están en [reglas.md](reglas.md), que se genera desde el código.

## Juego individual

- Jugar contra una de ocho inteligencias, con las mismas reglas y la misma niebla.
- Poner una inteligencia al frente del propio país y recuperar el mando cuando se quiera.
- Ver una partida entre dos inteligencias.
- Conectar por consola un modelo de lenguaje o un programa propio.
- Analizar cada decisión: opciones, puntuación, motivo y cambios posteriores. Detalles en [inteligencias.md](inteligencias.md).

## Reglas principales

- **Victoria**: retener la capital enemiga 24 h de juego, controlar el 60 % de la producción mundial, o rendición.
- **Tiempo**: a ×1, un minuto real es una hora de juego. Cambiar de velocidad exige que los dos elijan la misma. Una caída pausa la partida; pasado un minuto, quien queda puede continuar solo.
- **Países**: los 242 territorios tienen un recurso y una rama de estudios como especialidad. Producen según la raíz de su PIB real.
- **Conquista**: se vence a la guarnición y se ocupa durante 2–12 h según la superficie. Si las tropas se van, el progreso retrocede. En la capital del rival se pasa al asalto.
- **Estudios**: 8 ramas. Dos estudios terminados de ramas distintas se combinan en una tecnología nueva, hasta tres niveles.
- **Diseño**: un modelo base y hasta tres módulos.
- **Viajes**: Luna, 3 días. Planetas, aceleración constante de 4 g sobre la distancia real de ese día. Estrellas, curvatura ficticia a 1.000 veces la luz.
