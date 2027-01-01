#!/usr/bin/env bash
# Descarga las fuentes (solo si faltan) y genera las texturas web. Requiere curl, ffmpeg y python3 con Pillow y numpy.
set -euo pipefail
cd "$(dirname "$0")/../.."
RAW=data/raw OUT=packages/client/public/tiles
NASA=https://assets.science.nasa.gov/content/dam/science
MOON=$NASA/cds/svs/a000000/a004700/a004720
SSS=https://www.solarsystemscope.com/textures/download
GIBS='https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326&BBOX=-180,-90,180,90&WIDTH=4096&HEIGHT=2048&FORMAT=image/jpeg&STYLES=&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&TIME=2023-07-15'
mkdir -p "$RAW" "$OUT"

get() { [ -s "$RAW/$1" ] || { curl -fsSL -A Mozilla/5.0 --retry 3 -o "$RAW/$1.part" "$2" && mv "$RAW/$1.part" "$RAW/$1"; }; }
run_all() { local pids=() p; for c in "$@"; do eval "$c" & pids+=($!); done; for p in "${pids[@]}"; do wait "$p"; done; }

run_all \
  'get earth_day.jpg "$NASA/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x10800.jpg"' \
  'get earth_night.jpg "$NASA/esd/eo/images/imagerecords/79000/79765/dnb_land_ocean_ice.2012.13500x6750.jpg"' \
  'get moon_color.tif "$MOON/lroc_color_poles_8k.tif"' \
  'get moon_dem.tif "$MOON/ldem_16.tif"' \
  'get stars.exr "$NASA/cds/svs/a000000/a004800/a004851/starmap_2020_4k.exr"' \
  'get viirs.jpg "$GIBS"' \
  'get countries.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson' \
  'get places.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson' \
  'get mercury.jpg "$SSS/2k_mercury.jpg"' 'get venus.jpg "$SSS/2k_venus_atmosphere.jpg"' 'get mars.jpg "$SSS/2k_mars.jpg"' \
  'get jupiter.jpg "$SSS/2k_jupiter.jpg"' 'get saturn.jpg "$SSS/2k_saturn.jpg"' 'get uranus.jpg "$SSS/2k_uranus.jpg"' \
  'get neptune.jpg "$SSS/2k_neptune.jpg"' 'get saturn_ring.png "$SSS/2k_saturn_ring_alpha.png"'

[ -s "$RAW/stars.png" ] || ffmpeg -v error -apply_trc iec61966_2_1 -i "$RAW/stars.exr" "$RAW/stars.png"

jobs=()
for l in ${LAYERS:-earth_day earth_night earth_rough clouds moon_color moon_normal stars countries planets}; do
  jobs+=("python3 tools/tiles/build_textures.py $l $RAW $OUT")
done
run_all "${jobs[@]}"
python3 tools/tiles/build_world.py
node tools/tiles/copy_flags.mjs
