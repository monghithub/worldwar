#!/usr/bin/env bash
# Copia diaria de las partidas y la lista de jugadores, en caliente y comprobada. Guarda las 14 últimas. La instala deploy/instalar.sh.
# Restaurar: docker compose stop, poner worldwar.db (sin -wal ni -shm) y jugadores.json en el volumen de datos, docker compose start.
set -euo pipefail
umask 077
D=${WORLDWAR_COPIAS:-$HOME/copias/worldwar} N=worldwar-$(date +%Y%m%d-%H%M%S)
mkdir -p "$D"; T=$(mktemp -d -p "$D" .tmp-XXXXXX)
trap 'rm -rf "$T"; docker exec worldwar rm -f /data/copia.db' EXIT
docker exec worldwar node --disable-warning=ExperimentalWarning -e "
  const { DatabaseSync } = require('node:sqlite'), { rmSync } = require('node:fs'); rmSync('/data/copia.db', { force: true });
  new DatabaseSync('/data/worldwar.db').exec(\"VACUUM INTO '/data/copia.db'\");
  const r = new DatabaseSync('/data/copia.db', { readOnly: true }).prepare('PRAGMA integrity_check').get().integrity_check; if (r !== 'ok') throw new Error(r)"
docker cp -q worldwar:/data/copia.db "$T/worldwar.db"
docker cp -q worldwar:/data/jugadores.json "$T/jugadores.json"
tar -C "$T" -czf "$T/copia.tar.gz" worldwar.db jugadores.json
mv "$T/copia.tar.gz" "$D/$N.tar.gz"
find "$D" -maxdepth 1 -name 'worldwar-*.tar.gz' | sort -r | tail -n +15 | xargs -r rm -f --
echo "$(date '+%F %T') OK $N.tar.gz"
