#!/usr/bin/env bash
# Simula la CI: copia solo lo que iría al repositorio a una carpeta nueva, instala desde cero y pasa los mismos pasos.
set -euo pipefail
cd "$(dirname "$0")/../.."; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
git ls-files -co --exclude-standard -z | tar --null -T - -cf - | tar -xf - -C "$out"; cd "$out"
# Los pasos se leen de la propia CI para que no se separen
mapfile -t steps < <(sed -n 's/^ *- run: //p' .github/workflows/ci.yml)
for s in "${steps[@]}"; do t=$SECONDS; if eval "$s" > step.log 2>&1; then echo "OK $s ($((SECONDS - t)) s)"; else echo "FALLO $s"; tail -30 step.log; exit 1; fi; done
