# Inteligencias

El juego sirve también como banco de pruebas para ver cómo decide una IA. Hay tres formas de usarlo: jugar contra una, mirar cómo juegan dos entre sí o lanzar torneos sin navegador.

## Cómo decide

1. **Mira.** Recibe la misma vista que una persona en su lugar, con la misma niebla de guerra (`viewFor`). No hace trampas.
2. **Enumera.** `packages/sim/src/mind/choices.ts` convierte esa vista en jugadas posibles. Cada una lleva los datos en los que se apoya, lo que aporta en ocho rasgos (expansión, agresión, seguridad, economía, ciencia, espacio, influencia e intriga), su riesgo y las órdenes que la ejecutan.
3. **Puntúa.** Cada inteligencia multiplica esos rasgos por sus propios pesos, corregidos por el objetivo del modo, y resta el riesgo según su prudencia.
4. **Actúa y anota.** Ejecuta la mejor y guarda las cinco primeras con su puntuación, el motivo y lo que veía.
5. **Revisa.** Seis horas de juego después apunta qué ha cambiado. No demuestra que la decisión sea la causa: en esas horas pasan más cosas.

Las IA externas eligen entre las mismas jugadas, así que sus decisiones se pueden comparar con las de las demás.

## Las del juego

| Nombre | Carácter |
|---|---|
| Recluta | Lenta y dubitativa, para aprender a jugar |
| Estratega | Equilibrada, riesgo medido |
| Conquistadora | Expansión y ataque |
| Científica | Ciencia y espacio |
| Diplomática | Aliados y economía |
| Sombra | Espionaje y sabotaje |
| Aprendiz | Cambia sus pesos según lo que le funciona |
| Al azar | Elige sin mirar; es la referencia para medir a las demás |

También puedes diseñar la tuya con los mandos de la sala o del panel Análisis. El mismo panel te dice qué haría cada una en tu lugar.

Están en `BRAINS`, en `packages/sim/src/mind/mind.ts`. Añadir una es añadir una entrada.

## Volver atrás y comparar

Si solo juega una persona, o ninguna, el panel Análisis permite volver a un momento anterior y probar otra decisión. El registro de `data/decisiones` conserva las dos ramas: una línea `{"rewind": instante}` marca el punto al que se volvió.

## Conectar una IA por consola

Crea una partida con «Contra una IA por consola» y ejecuta en otra terminal:

```bash
npm run ia -- CÓDIGO --orden "claude -p"
npm run ia -- CÓDIGO --orden "ollama run llama3.2"
npm run ia -- CÓDIGO --orden "node tools/ia/ejemplo.mjs"
```

El programa recibe por la entrada estándar la situación, su plan anterior, sus últimas decisiones y las jugadas numeradas. Contesta con:

```json
{"choices":[{"option":3,"reason":"por qué"}],"plan":"qué busca en las próximas horas"}
```

- `--cada 30` fija los segundos entre consultas, `--pais` el país, `--nombre` el nombre y `--ver` enseña el texto completo que recibe.
- Con un modelo de pago, cada consulta gasta de tu cuenta. El modo Ajedrez planetario hace una por turno.
- Los asaltos a ciudades los dirige la Estratega, porque duran segundos.
- La orden se ejecuta en tu equipo y solo sale de tu línea de comandos. El servidor nunca ejecuta programas, y nada de lo que llega de la partida pasa por el intérprete de órdenes.

## Torneos

```bash
npm run torneo -- estratega conquistadora cientifica --partidas 4 --modo conquest --horas 160 --guardar
```

Juega todos contra todos, cambiando de lado en cada vuelta, y saca una tabla. `--guardar` deja las decisiones en `data/torneos/`. `--clasificar` suma los resultados a la clasificación Elo de la portada, junto con las partidas que se juegan en el servidor. Una partida de 160 horas tarda entre uno y tres segundos. Con pocas partidas el resultado depende mucho del país de salida.

## Laboratorio

En la portada, «Laboratorio de IA» simula partidas en el propio equipo, sin servidor (`laboratory.ts`, `lab.worker.ts`).

- **Torneo**: todas contra todas, con el intervalo de confianza del 95 % de cada porcentaje (Wilson).
- **Criar una inteligencia**: ocho crías por generación; las tres mejores pasan y tienen descendencia. Cada generación juega partidas distintas y la campeona se examina con otras nuevas, porque la nota de la crianza siempre es optimista.

## Explicar una decisión

- **Opciones y puntuación**: qué valores suman y cuánto resta el riesgo.
- **Contraste**: el menor cambio de un solo valor que habría llevado a otra opción (`flip`). Solo compara las opciones guardadas.
- **Adivina qué eligió**: la misma información sin la respuesta.
- **Termómetro** (`winChance`): regresión logística ajustada con 207 partidas entre inteligencias en modo Conquista. Con 51 partidas apartadas acierta el 79 % y tiene un Brier de 0,143. No se ha comprobado con personas. Si cambian las reglas hay que repetirlo:

```bash
mkdir -p data/termometro
for k in 1 2 3 4 5 6 7 8 9; do npx tsx tools/ia/termometro.mts $k 24 > data/termometro/$k.jsonl & done; wait
python3 tools/ia/termometro_ajuste.py data/termometro/*.jsonl   # los pesos van a CHANCE, en match.ts
```

## Los datos

El panel Análisis tiene filtros y descarga. Cada línea del fichero JSONL es una decisión (`brain`, `topic`, `text`, `reason`, `options`, `facts`, `error`, `ms`) o el efecto de una anterior (`slot`, `n`, `effect`). Entre dos personas, el fichero no se puede descargar hasta que acaba la partida.

## Negociar

Las inteligencias contestan a trueques, tratados y apuestas, y también los proponen: un tratado si producen menos del 75 % que su rival, un trueque si les sobra un recurso y les falta otro. Esperan al menos 18 horas entre propuestas.

Una IA por consola usa las mismas órdenes que una persona: `propose` con `offer`, `accept`, `decline`, `withdraw` y `guard` con `country`. El estado está en `view.table`.
