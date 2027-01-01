# ADR 0004 · Habilidad del jugador e información repartida

Fecha: 2027-01-01 · Estado: aceptado

## Contexto
Aterrizar, pasar junto a un planeta o descifrar un escudo dependen de la habilidad o de lo que sabe cada persona. Ambas cosas se pueden falsear desde un navegador.

## Decisión
- **Se envían los mandos, no el resultado.** El navegador graba los impulsos y el servidor repite la misma física (`pilot.ts`). El terreno sale de una semilla de la partida.
- **Lo secreto no sale del servidor.** El mapa del rover, el periodo del exoplaneta y la mitad ajena del código no viajan en `viewFor()`. Cada caso tiene una prueba que lo comprueba.
- **Nada obliga a tener pulso.** Sin pilotar, aterriza el piloto automático con resultado normal.

## Consecuencias
- Cambiar la física invalida las cintas a medio grabar, pero no las partidas guardadas: solo se guarda la nota.
- Un programa puede pilotar perfecto. Se acepta: entre dos personas que se conocen no compensa combatirlo.
