#!/usr/bin/env bash
# Despliegue continuo, desde el cron del servidor: pone en marcha la última imagen que ha pasado la CI en main.
# No corta partidas, vuelve atrás si la versión nueva falla y nunca cambia compose.yaml. Lo instala deploy/instalar.sh.
set -uo pipefail
APP=${WORLDWAR_APP:-$HOME/apps/worldwar} REPO=ghcr.io/monghithub/worldwar LOG=${WORLDWAR_LOG:-$HOME/log/worldwar-cd.log}
cd "$APP" || exit 1
exec 9>.cd.lock; flock -n 9 || exit 0

# Solo se apunta lo que cambia: la última línea es siempre el estado actual
di() { [ "$(tail -n1 "$LOG" 2>/dev/null | cut -d' ' -f3-)" = "$*" ] || echo "$(date '+%F %T') $*" >> "$LOG"; }
fin() { printf '%s\n%s\n' "$nueva" "$1" > .cd.visto; di "$1"; exit "${2:-0}"; }
etiqueta() { docker image inspect "$nueva" --format "{{index .Config.Labels \"$1\"}}"; }
levanta() { # pone la imagen $1 y comprueba que está sana y que sin la clave del proxy no deja pasar
  sed -i "s|^IMAGEN=.*|IMAGEN=$1|" .env && docker compose up -d --wait --wait-timeout 90 >/dev/null 2>&1 &&
    docker exec worldwar node -e "fetch('http://127.0.0.1:2567/').then(r=>process.exit(r.status===403?0:1),()=>process.exit(1))"
}

docker pull -q "$REPO:main" >/dev/null 2>&1 || { di "ERROR no se puede descargar la imagen del registro"; exit 1; }
nueva=$(docker image inspect "$REPO:main" --format '{{index .RepoDigests 0}}')
# Cada versión se intenta una vez: así se respetan también las vueltas atrás hechas a mano
[ "$(sed -n 1p .cd.visto 2>/dev/null)" = "$nueva" ] && { di "$(sed -n 2p .cd.visto)"; exit 0; }

commit=$(etiqueta org.opencontainers.image.revision); commit=${commit:0:7}
[[ $commit =~ ^[0-9a-f]{7}$ ]] || fin "ERROR la imagen no dice de qué commit sale" 1
# Una imagen que no entienda la lista de jugadores dejaría entrar a cualquier cuenta de Google
docker run --rm --network none --entrypoint grep "$nueva" -q WORLDWAR_ADMINS packages/server/src/index.ts || fin "ERROR $commit no comprueba la lista de jugadores" 1
[ "$(etiqueta worldwar.compose)" = "$(sha256sum compose.yaml | cut -d' ' -f1)" ] || { di "PENDIENTE $commit cambia compose.yaml: ejecuta deploy/instalar.sh"; exit 0; }
conexiones=$(docker exec worldwar netstat -tn 2>/dev/null)
if [[ $conexiones =~ :2567\ [^$'\n']*ESTABLISHED ]]; then di "PENDIENTE $commit espera a que no haya nadie conectado"; exit 0; fi

anterior=$(sed -n 's/^IMAGEN=//p' .env)
docker tag "$nueva" "worldwar:$commit"
if levanta "worldwar:$commit"; then
  # Se guardan las 4 últimas para poder volver atrás; docker no borra la que está en uso
  docker images worldwar --format '{{.Repository}}:{{.Tag}}' | tail -n +5 | xargs -r docker rmi >/dev/null 2>&1
  docker image prune -f --filter label=org.opencontainers.image.source=https://github.com/monghithub/worldwar >/dev/null 2>&1
  fin "OK desplegado $commit"
fi
docker logs --tail 20 worldwar > .cd.fallo 2>&1
levanta "$anterior" && fin "ERROR $commit no arranca bien y se ha vuelto a $anterior; motivo en .cd.fallo" 1
fin "ERROR $commit no arranca bien y tampoco $anterior: el juego está parado" 1
