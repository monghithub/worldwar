#!/usr/bin/env bash
# A mano, para emergencias: lo normal es subir a main (docs/despliegue.md). Construye aquí, envía por SSH y pone en marcha. Uso: SERVIDOR=<alias ssh> deploy/desplegar.sh
# Volver a la versión anterior: SERVIDOR=<alias ssh> deploy/desplegar.sh <etiqueta>
set -euo pipefail
cd "$(dirname "$0")/.."
: "${SERVIDOR:?Define SERVIDOR con el alias de SSH}"
APP=/home/deploy/apps/worldwar
remoto() { ssh -o BatchMode=yes -o RemoteCommand=none -o RequestTTY=no "$SERVIDOR" "$@"; }
if [ $# -gt 0 ]; then TAG=$1; else
  TAG=$(git rev-parse --short HEAD)$([ -z "$(git status --porcelain)" ] || echo "-$(date +%Y%m%d%H%M%S)")
  [ -f packages/client/public/tiles/earth_day.webp ] && [ -f packages/client/public/ground/index.json ] || { echo "Faltan las texturas: npm run assets:fetch"; exit 1; }
  npm run -s build
  docker build -q -t "worldwar:$TAG" .
  docker save "worldwar:$TAG" | gzip -1 | remoto "gunzip | sudo -n -u deploy docker load"
fi
# Una imagen que no entienda la lista actual dejaría entrar a cualquier cuenta de Google
# shellcheck disable=SC2029
remoto "sudo -n -u deploy docker run --rm --network none --entrypoint grep worldwar:$TAG -q WORLDWAR_ADMINS packages/server/src/index.ts" || { echo "worldwar:$TAG no existe o no comprueba la lista de jugadores"; exit 1; }
remoto "sudo -n -u deploy tee $APP/compose.yaml >/dev/null" < deploy/compose.yaml
# shellcheck disable=SC2029
remoto "sudo -n -u deploy sh -c 'cd $APP && exec 9>.cd.lock && flock -w 200 9 && docker image inspect worldwar:$TAG >/dev/null && sed -i \"s|^IMAGEN=.*|IMAGEN=worldwar:$TAG|\" .env && docker compose up -d --wait --wait-timeout 90 && docker compose ps'"
echo "Desplegado worldwar:$TAG"
