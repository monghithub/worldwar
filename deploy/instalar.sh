#!/usr/bin/env bash
# Prepara el servidor: compose.yaml, despliegue continuo (actualizar.sh), copia diaria (copia.sh) y su cron. Repetir si cambia alguno.
# Uso: SERVIDOR=<alias ssh> deploy/instalar.sh
set -euo pipefail
cd "$(dirname "$0")"
: "${SERVIDOR:?Define SERVIDOR con el alias de SSH}"
como_deploy() { ssh -o BatchMode=yes -o RemoteCommand=none -o RequestTTY=no "$SERVIDOR" "sudo -n -H -u deploy sh -c '$1'"; }
# Se escribe aparte y se cambia de golpe: el cron puede estar leyéndolos
como_deploy "cd ~/apps/worldwar && cat > compose.yaml.nuevo && mv compose.yaml.nuevo compose.yaml" < compose.yaml
como_deploy "mkdir -p ~/bin ~/log && cat > ~/bin/worldwar-cd.nuevo && chmod 755 ~/bin/worldwar-cd.nuevo && mv ~/bin/worldwar-cd.nuevo ~/bin/worldwar-cd" < actualizar.sh
como_deploy "cat > ~/bin/worldwar-copia.nuevo && chmod 755 ~/bin/worldwar-copia.nuevo && mv ~/bin/worldwar-copia.nuevo ~/bin/worldwar-copia" < copia.sh
# shellcheck disable=SC2016
como_deploy 'crontab -l 2>/dev/null | grep -q worldwar-copia || { crontab -l 2>/dev/null; echo "20 4 * * * \$HOME/bin/worldwar-copia >> \$HOME/log/worldwar-copia.log 2>&1 # copia diaria de WorldWar"; } | crontab -'
# shellcheck disable=SC2016
como_deploy 'crontab -l 2>/dev/null | grep -q worldwar-cd || { crontab -l 2>/dev/null; echo "*/5 * * * * \$HOME/bin/worldwar-cd >> \$HOME/log/worldwar-cd.log 2>&1 # despliegue continuo de WorldWar"; } | crontab -; crontab -l | grep worldwar-cd'
