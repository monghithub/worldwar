# ADR 0002 · Reglas, red y guardado

Fecha: 2027-01-01 · Estado: aceptado

## Decisión
- **Motor de reglas único y puro** (`packages/sim`): estado en JSON, azar con semilla y una sola entrada de órdenes, `command()`, que valida todo lo que llega de la red.
- **Vistas por jugador en lugar de estado sincronizado**: el servidor calcula qué ve cada uno y envía solo las diferencias, cada 0,5 s (0,2 s en el asalto). Con el estado compartido de Colyseus, la niebla de guerra se podría saltar desde el navegador.
- **Del rival visible** se envían posición y rumbo inmediato, nunca destino, órdenes, recursos ni estudios.
- **Partidas guardadas** en SQLite (`node:sqlite`, `data/worldwar.db`) cada 15 s y al cerrar la sala.
- **Identidad** por token aleatorio en el navegador. No hay cuentas: quien pierda sus datos del navegador pierde su plaza.
- **Reloj propio en la sala**: `clock.deltaTime` de Colyseus 0.18 lo adelantan otros temporizadores y la partida iba 12 veces más lenta. `e2e:room` mide el ritmo.

## Consecuencias
- Las salas viven en un proceso; para escalar habría que repartir por código de partida.
- `node:sqlite` sigue marcado como experimental en Node 22.
