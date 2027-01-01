#!/usr/bin/env bash
# Solo las vistas indicadas. Borra antes sus capturas para no confundir una vieja con la nueva. Uso: some.sh amenazas,europa
for v in ${1//,/ }; do rm -f "data/shots/${MODE:-webgpu}_$v.png"; done
ONLY="$1" npm run -s e2e:shots
