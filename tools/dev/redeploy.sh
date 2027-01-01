#!/usr/bin/env bash
# Compila el cliente y reinicia el servidor local del puerto 2567. Las partidas en curso están en SQLite y se recuperan solas.
set -euo pipefail
cd "$(dirname "$0")/../.."
npm run -s build >/dev/null
fuser -k -TERM 2567/tcp >/dev/null 2>&1 || true
for _ in $(seq 40); do fuser 2567/tcp >/dev/null 2>&1 || break; sleep 0.1; done
setsid nohup node --disable-warning=ExperimentalWarning --import tsx packages/server/src/index.ts > data/server.log 2>&1 < /dev/null &
for _ in $(seq 50); do curl -s -o /dev/null http://localhost:2567/ && break; sleep 0.1; done
curl -s -o /dev/null -w 'servidor %{http_code}\n' http://localhost:2567/
