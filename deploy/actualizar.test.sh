#!/usr/bin/env bash
# Prueba actualizar.sh con un docker fingido: despliega, espera, respeta compose.yaml y vuelve atrás.
set -uo pipefail
cd "$(dirname "$0")" || exit 1; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir "$T/bin" "$T/app"; bad=0
cat > "$T/bin/docker" <<'D'
#!/usr/bin/env bash
echo "$*" >> "$T/ordenes"; img=$(sed -n 's/^IMAGEN=//p' "$T/app/.env")
case "$*" in
  pull*) [ -z "${SIN_RED:-}" ];;
  *RepoDigests*) echo "ghcr.io/monghithub/worldwar@sha256:$VERSION";;
  *image.revision*) echo "$VERSION";;
  *worldwar.compose*) echo "${COMPOSE:-$(sha256sum "$T/app/compose.yaml" | cut -d' ' -f1)}";;
  run*) [ -z "${SIN_LISTA:-}" ];;
  *netstat*) echo "tcp 0 0 172.18.0.5:2567 172.18.0.2:41000 ${CONECTADOS:-TIME_WAIT}";;
  compose*) [[ "$img" != *"${ROTA:-ninguna}"* ]];;
  exec*) [[ "$img" != *"${ABIERTA:-ninguna}"* ]];;
esac
D
chmod +x "$T/bin/docker"; export T PATH="$T/bin:$PATH" WORLDWAR_APP="$T/app" WORLDWAR_LOG="$T/log"
echo 'services: {}' > "$T/app/compose.yaml"; printf 'IMAGEN=worldwar:vieja\nCLAVE=x\n' > "$T/app/.env"
caso() { # nombre, imagen que debe quedar, principio del último apunte, variables…
  local n=$1 img=$2 msg=$3; shift 3; env "$@" ./actualizar.sh; local i l; i=$(sed -n 's/^IMAGEN=//p' "$T/app/.env"); l=$(tail -n1 "$T/log" | cut -d' ' -f3-)
  if [ "$i" = "$img" ] && [[ "$l" == "$msg"* ]]; then echo "OK $n"; else echo "FALLO $n: $i · $l"; bad=1; fi
}
caso 'sin red' worldwar:vieja 'ERROR no se puede descargar' VERSION=aaaaaaaa SIN_RED=1
caso 'con gente jugando' worldwar:vieja 'PENDIENTE aaaaaaa espera' VERSION=aaaaaaaa CONECTADOS=ESTABLISHED
caso 'compose distinto' worldwar:vieja 'PENDIENTE aaaaaaa cambia compose' VERSION=aaaaaaaa COMPOSE=otro
caso 'despliega al quedar libre' worldwar:aaaaaaa 'OK desplegado aaaaaaa' VERSION=aaaaaaaa
lineas=$(wc -l < "$T/log"); : > "$T/ordenes"; caso 'sin cambios' worldwar:aaaaaaa 'OK desplegado aaaaaaa' VERSION=aaaaaaaa
if [ "$lineas" != "$(wc -l < "$T/log")" ] || grep -q '^compose' "$T/ordenes"; then echo 'FALLO repite trabajo o apuntes'; bad=1; fi
caso 'rota: vuelve atrás' worldwar:aaaaaaa 'ERROR bbbbbbb no arranca bien y se ha vuelto a worldwar:aaaaaaa' VERSION=bbbbbbbb ROTA=bbbbbbb
: > "$T/ordenes"; caso 'no reintenta la rota' worldwar:aaaaaaa 'ERROR bbbbbbb' VERSION=bbbbbbbb; ! grep -q '^compose' "$T/ordenes" || { echo 'FALLO reintenta'; bad=1; }
caso 'sin lista de jugadores' worldwar:aaaaaaa 'ERROR ccccccc no comprueba' VERSION=cccccccc SIN_LISTA=1
caso 'deja pasar sin clave' worldwar:aaaaaaa 'ERROR ddddddd no arranca bien y se ha vuelto' VERSION=dddddddd ABIERTA=ddddddd
caso 'siguiente buena' worldwar:eeeeeee 'OK desplegado eeeeeee' VERSION=eeeeeeee
sed -i 's/^IMAGEN=.*/IMAGEN=worldwar:aaaaaaa/' "$T/app/.env"; caso 'respeta la vuelta atrás a mano' worldwar:aaaaaaa 'OK desplegado eeeeeee' VERSION=eeeeeeee
grep -q '^CLAVE=x$' "$T/app/.env" || { echo 'FALLO toca el resto del .env'; bad=1; }
exit $bad
