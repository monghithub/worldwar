#!/usr/bin/env bash
# Arranca una imagen como en producción (sin privilegios y de solo lectura) y comprueba quién entra. Uso: probar-imagen.sh <imagen>
set -euo pipefail
T=$(mktemp -d); N=worldwar-prueba-$$; CLAVE=$(openssl rand -hex 32)
trap 'docker rm -f "$N" >/dev/null 2>&1; rm -rf "$T"' EXIT
echo ana@ejemplo.com > "$T/admins.txt"; chmod 755 "$T"
docker run -d --name "$N" --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v /data -v "$T:/acceso:ro" \
  -e WORLDWAR_ADMINS=/acceso/admins.txt -e WORLDWAR_CLAVE="$CLAVE" -p 127.0.0.1::2567 "$1" >/dev/null
U=http://$(docker port "$N" 2567/tcp)
pide() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
for _ in $(seq 40); do [ "$(pide "$U/")" = 403 ] && break; sleep 0.5; done
es() { if [ "$2" = "$3" ]; then echo "OK $1"; else echo "FALLO $1: $3, se esperaba $2"; docker logs --tail 20 "$N"; exit 1; fi; }
K=(-H "X-WorldWar-Clave: $CLAVE" -H "X-Auth-Request-Email: ana@ejemplo.com")
es 'sin identificar' 403 "$(pide "$U/")"
es 'cuenta desconocida' 403 "$(pide "${K[0]}" "${K[1]}" -H 'X-Auth-Request-Email: nadie@ejemplo.com' "$U/")"
es 'administradora' 200 "$(pide "${K[@]}" "$U/")"
es 'texturas' 200 "$(pide "${K[@]}" "$U/tiles/earth_day.webp")"
es 'países comprimidos' br "$(curl -s -o /dev/null -w '%header{content-encoding}' "${K[@]}" -H 'Accept-Encoding: br' "$U/tiles/countries.json")"
