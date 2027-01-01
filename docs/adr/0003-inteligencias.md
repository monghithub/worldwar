# ADR 0003 · Inteligencias que juegan y se explican

Fecha: 2027-01-01 · Estado: aceptado

## Contexto
El juego individual pide varios rivales y, sobre todo, poder estudiar por qué decide cada uno.

## Decisión
- **Inteligencia por utilidad** (`packages/sim/src/mind`): `choices.ts` enumera opciones legales, cada una con rasgos entre 0 y 1; `BRAINS`, en `mind.ts`, les da pesos. Cambiar de inteligencia es cambiar pesos.
- **Misma entrada que una persona**: deciden sobre `viewFor()` y actúan con `command()`. No ven lo que oculta la niebla ni tienen órdenes propias.
- **La explicación es el propio cálculo**: se guardan las mejores opciones, su puntuación y qué rasgo pesó más. No se redacta después.
- **IA externa por consola** con el mismo protocolo. Su razonamiento se muestra como declarado por ella, sin comprobar.
- **Torneos y crianza en el navegador**, en *workers*, con el mismo motor que el servidor.

## Alternativas
- Aprendizaje por refuerzo: mejor techo de juego, pero no explica sus decisiones y pide horas de cálculo.
- Solo modelos de lenguaje: coste por partida, latencia y resultados no repetibles.

## Consecuencias
- Una regla nueva no la usa nadie hasta que se añade su opción en `choices.ts`.
- El termómetro de victoria se ajustó con partidas entre inteligencias. No está validado con personas.
