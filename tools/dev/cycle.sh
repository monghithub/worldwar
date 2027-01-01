#!/usr/bin/env bash
# Cierre de un ciclo: comprueba, guarda copia, despliega en local y cierra los issues. Uso: cycle.sh <nombre> <issue…>
set -euo pipefail
cd "$(dirname "$0")/../.."; n=$1; shift
tools/dev/check.sh; tools/dev/snapshot.sh "$n"; tools/dev/redeploy.sh
tools/dev/close.sh "Implementado en el ciclo $n; detalles en docs/journal.md. El código se publicará con el primer commit." "$@"
