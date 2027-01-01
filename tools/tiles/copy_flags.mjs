// Copia las banderas (flag-icons, MIT) con tamaño explícito: sin él, algunos navegadores no las dibujan en canvas.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const from = new URL('../../node_modules/flag-icons/flags/4x3/', import.meta.url);
const to = new URL('../../packages/client/public/flags/', import.meta.url);
mkdirSync(to, { recursive: true });
const files = readdirSync(from).filter(f => /^[a-z]{2}\.svg$/.test(f));
for (const f of files) writeFileSync(new URL(f, to), readFileSync(new URL(f, from), 'utf8').replace('<svg ', '<svg width="640" height="480" '));
console.log(`${files.length} banderas`);
