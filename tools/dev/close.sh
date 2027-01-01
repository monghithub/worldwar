#!/usr/bin/env bash
# Cierra issues implementados. Uso: close.sh "<comentario>" <número…>
c="$1"; shift
for n in "$@"; do gh issue close "$n" --comment "$c" >/dev/null && echo "cerrado #$n"; done
