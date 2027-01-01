#!/usr/bin/env bash
# Descarga los mosaicos del USGS (dominio público), los reduce a 2048×1024 y borra el original. Los cuerpos sin mosaico se generan.
set -uo pipefail
cd "$(dirname "$0")/../.."
OUT=packages/client/public/tiles; RAW=data/raw/moons; mkdir -p "$OUT" "$RAW"
U=https://planetarymaps.usgs.gov/mosaic
one() {
  [ -s "$OUT/$1.webp" ] && return
  curl -sfL --retry 2 -m 1500 -o "$RAW/$1.tif" "$U/$2" && python3 tools/tiles/build_moons.py mosaic "$1" "$RAW/$1.tif" && rm "$RAW/$1.tif" && echo "$1 listo"
}
export -f one; export OUT RAW U
xargs -P 3 -L 1 bash -c 'one "$0" "$1"' <<'L'
titan Titan_ISS_P19658_Mosaic_Global_4km.tif
io Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif
europa Europa_Voyager_GalileoSSI_global_mosaic_500m.tif
ganymede Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif
callisto Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif
enceladus Enceladus_Cassini_mosaic_global_110m.tif
charon Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif
phobos Phobos_Viking_Mosaic_40ppd_DLRcontrol.tif
triton Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif
pluto Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif
vesta Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif
L
python3 tools/tiles/build_moons.py generate
