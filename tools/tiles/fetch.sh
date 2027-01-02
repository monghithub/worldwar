#!/usr/bin/env bash
# Baja las texturas ya generadas de las releases del repositorio. Tras regenerarlas (build.sh y build_moons.sh, o build_ground.sh):
# publica otra release y cambia aquí su número y su huella.
set -euo pipefail
cd "$(dirname "$0")/../.."
P=packages/client/public; mkdir -p "$P" # no está en git
T=$(mktemp); trap 'rm -f "$T"' EXIT
baja() { # <carpeta> <release> <fichero> <huella>
  [ "$(cat "$P/$1/.version" 2>/dev/null)" != "$2" ] || return 0
  curl -fsSL --retry 3 -o "$T" "https://github.com/monghithub/worldwar/releases/download/$2/$3"
  echo "$4  $T" | sha256sum -c --quiet
  tar -C "$P" -xf "$T"
  echo "$2" > "$P/$1/.version"
}
baja tiles texturas-1 texturas.tar bc4c234a1600ac2edd43c6dce9e992c19419af5fce2e6046c2cfa33aeb1d54a5
baja ground texturas-2 suelo.tar 173ec96a4162532dc058223c38c591315908bc4f30fb7c0e0024dd53b54afc08
node tools/tiles/copy_flags.mjs
