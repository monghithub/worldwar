# WorldWar

Juego de estrategia global 1 contra 1 en el navegador, sobre una Tierra y una Luna a escala real.
Economía, estudios, ejércitos, conquista, diplomacia, espacio y asaltos a capitales, en trece modos. Se juega contra otra persona, con ella o contra una inteligencia.
Resumen ilustrado de todo lo hecho: [`docs/resumen.html`](docs/resumen.html) (ábrelo en el navegador; GitHub solo enseña el código).
Casos de uso: [`docs/casos-de-uso.md`](docs/casos-de-uso.md). Números: [`docs/reglas.md`](docs/reglas.md), generado desde el código con `npm run docs`.

## Arrancar

```bash
npm install
npm run assets:fetch   # texturas ya generadas (200 MB); para rehacerlas desde NASA y Natural Earth: npm run assets y tools/tiles/build_ground.sh
npm run build
npm start        # http://localhost:2567
```

El primer jugador crea la partida y pasa el enlace al segundo. Cada jugador abre esa dirección; desde otro equipo, `http://<ip-del-servidor>:2567`.
WebGPU solo funciona en `localhost` o con HTTPS: por IP y HTTP el juego usa WebGL2.

Desarrollo: `npm run dev:server` y `npm run dev:client` (http://localhost:5173).

## Jugar solo y estudiar a las IA

En la portada se elige entre jugar contra otra persona, contra una inteligencia del juego, ver IA contra IA o conectar una IA por consola (`npm run ia`). El panel Análisis explica cada decisión. Los torneos sin navegador se lanzan con `npm run torneo`. Todo está en [docs/inteligencias.md](docs/inteligencias.md).

## Probar con personas

Las partidas con personas apuntan datos de uso sin nombres; los administradores los ven en «Informe», en la portada. Qué se guarda: [docs/despliegue.md](docs/despliegue.md#datos-de-uso). Guion para una prueba entre dos: [docs/prueba.md](docs/prueba.md).

## Estructura

| Ruta | Contenido |
|---|---|
| `packages/sim` | Motor de reglas puro, catálogo, rutas, efemérides y datos de países |
| `packages/server` | Servidor autoritativo (Colyseus) y partidas guardadas (SQLite) |
| `packages/client` | Mapa y ciudad en Babylon.js, paneles con lit-html, banderas con simulación de tela |
| `deploy`, `Dockerfile` | Producción: [docs/despliegue.md](docs/despliegue.md) |
| `tools/tiles` | Generación de texturas, fronteras, datos de países y banderas |
| `tools/e2e` | Pruebas con clientes y navegadores reales |
| `tools/ia` | IA por consola, torneos y ajuste del termómetro |
| `tools/dev` | Comprobación completa, documentación generada y copias |

## Pruebas

En GitHub corren los tipos, las pruebas, `npm run e2e:room`, `e2e:home`, `e2e:players`, `e2e:usage` y una prueba de la imagen. Lo que llega a `main` en verde se despliega solo ([docs/despliegue.md](docs/despliegue.md)). `npm run check:clean` repite esos pasos en una copia nueva, solo con lo que va al repositorio.
`npm run check` pasa todo, también los navegadores (unos 5 minutos).
`npm run e2e:duel` (dos navegadores, de la sala a la rendición), `npm run e2e:shots` (vistas y FPS) y `npm run e2e:assault` (misiles y asalto) necesitan Chrome, GPU, las texturas y `npm run build`.
Con `MODE=webgl` delante, las dos últimas prueban WebGL2. Las capturas quedan en `data/shots`.

## Convenios

- Metros y doble precisión en CPU. Ejes: X = 0°/0°, Y = polo norte, Z = 90° E.
- El mundo es fijo a la Tierra: giran el Sol, la Luna y las estrellas.
- El servidor envía a cada jugador solo lo que puede ver, y rutas en lugar de posiciones; el cliente las evalúa con el reloj común.

## Fuentes y licencias

Proyecto personal, no comercial.

- NASA: Blue Marble (global y a 500 m), Black Marble, GIBS/VIIRS (nubes del 15-7-2023), SVS CGI Moon Kit y Deep Star Maps 2020.
- Natural Earth: fronteras, países y ciudades (dominio público).
- Planetas: texturas de [Solar System Scope](https://www.solarsystemscope.com/textures/), CC BY 4.0, reescaladas.
- Banderas: [flag-icons](https://github.com/lipis/flag-icons), MIT.

Decisiones: [`docs/adr`](docs/adr).
