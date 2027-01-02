#!/usr/bin/env bash
# Tipos y pruebas, y después navegador; termina con error si algo falla. Registros en data/check/.
cd "$(dirname "$0")/../.."; mkdir -p data/check; npm run -s build > data/check/build.log 2>&1 || { tail -20 data/check/build.log; exit 1; }
declare -A job
run() { local n=$1; shift; timeout 170 "$@" > "data/check/$n.log" 2>&1 & job[$n]=$!; }
bad=0
settle() { for n in "${!job[@]}"; do wait "${job[$n]}" && echo "OK $n" || { bad=1; echo "FALLO $n"; grep -vE '^\s*$' "data/check/$n.log" | tail -25; }; done; job=(); }
# En dos tandas: las simulaciones y los navegadores juntos se quitan la CPU y dan falsos fallos por tiempo
run tipos npm run -s typecheck; run pruebas npx vitest run; settle; [ $bad = 0 ] || exit 1
run sala npm run -s e2e:room; run duelo npm run -s e2e:duel; run inicio npm run -s e2e:home; run turnos npm run -s e2e:turns; settle
run asalto npm run -s e2e:assault; settle # aparte: abre dos ciudades en 3D
run individual npm run -s e2e:solo; settle
run tierra npm run -s e2e:earth; settle # las vistas de la Tierra, en los dos motores: avisan si un sombreador no compila
run tierra-gl env MODE=webgl TAG=webgl npm run -s e2e:earth; settle
run suelo npm run -s e2e:ground; run suelo-gl env PUERTO=2581 MODE=webgl npm run -s e2e:ground; settle
run cielo npm run -s e2e:sky; run mandos npm run -s e2e:helm; run movil npm run -s e2e:mobile; run equipo npm run -s e2e:team; run tratos npm run -s e2e:deals; run jugadores npm run -s e2e:players; run uso npm run -s e2e:usage; settle
grep -E "Tests " data/check/pruebas.log; exit $bad
