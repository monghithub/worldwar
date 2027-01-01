#!/usr/bin/env bash
# Arranca un servidor temporal, ejecuta la orden dada con URL en $URL y lo para. Uso: serve.sh <puerto> <orden…>
set -uo pipefail
cd "$(dirname "$0")/../.."
export URL="http://localhost:$1" PORT="$1"; shift
export WORLDWAR_DB="${WORLDWAR_DB:-$(mktemp -u --suffix=.db)}"
node --disable-warning=ExperimentalWarning --import tsx packages/server/src/index.ts & srv=$!
trap 'kill $srv 2>/dev/null; wait $srv 2>/dev/null; rm -rf "$WORLDWAR_DB.decisiones"; rm -f "$WORLDWAR_DB"*' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "$URL" && break; sleep 0.1; done
"$@"
