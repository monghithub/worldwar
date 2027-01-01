#!/usr/bin/env bash
# Copia local del código sin dependencias ni texturas, en data/snapshots. Uso: snapshot.sh <nombre>
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p data/snapshots
tar czf "data/snapshots/$(date +%H%M)-$1.tgz" --exclude=node_modules --exclude=dist --exclude=packages/client/public/tiles --exclude=packages/client/public/flags .github .gitignore README.md docs package.json package-lock.json packages tools tsconfig.base.json
ls -lh data/snapshots | tail -1
