#!/usr/bin/env bash
# Baja las texturas ya generadas de la release del repositorio. Tras regenerarlas con build.sh y build_moons.sh: publica otra
# release (texturas-2…) y cambia aquí su número y su huella.
set -euo pipefail
cd "$(dirname "$0")/../.."
V=texturas-1 SHA=bc4c234a1600ac2edd43c6dce9e992c19419af5fce2e6046c2cfa33aeb1d54a5
if [ "$(cat packages/client/public/tiles/.version 2>/dev/null)" != "$V" ]; then
  T=$(mktemp); trap 'rm -f "$T"' EXIT
  curl -fsSL --retry 3 -o "$T" "https://github.com/monghithub/worldwar/releases/download/$V/texturas.tar"
  echo "$SHA  $T" | sha256sum -c --quiet
  mkdir -p packages/client/public # no está en git
  tar -C packages/client/public -xf "$T"
  echo "$V" > packages/client/public/tiles/.version
fi
node tools/tiles/copy_flags.mjs
