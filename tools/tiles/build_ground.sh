#!/usr/bin/env bash
# Teselas del suelo a 500 m: descarga Blue Marble (410 MB) y genera la pirámide en packages/client/public/ground. Necesita 8 GB de memoria libre.
set -euo pipefail
cd "$(dirname "$0")/../.."
RAW=data/raw/bmng OUT=packages/client/public/ground
U=https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x21600
mkdir -p "$RAW"
for t in A1 B1 C1 D1 A2 B2 C2 D2; do [ -s "$RAW/$t.jpg" ] || { curl -fsSL -A Mozilla/5.0 --retry 3 -o "$RAW/$t.part" "$U.$t.jpg" && mv "$RAW/$t.part" "$RAW/$t.jpg"; }; done
python3 tools/tiles/build_ground.py "$RAW" "$OUT"
