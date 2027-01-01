import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { brotliCompressSync } from 'node:zlib';
import { defineConfig } from 'vite';

/** Deja junto a cada texto su copia comprimida: así el servidor no gasta procesador en comprimir (packages/server/src/statics.ts). */
const brotli = {
  name: 'brotli', apply: 'build' as const,
  closeBundle() {
    for (const f of readdirSync(new URL('dist', import.meta.url), { recursive: true, encoding: 'utf8' })) {
      if (!/\.(js|css|html|json|svg)$/.test(f)) continue;
      const file = new URL(`dist/${f}`, import.meta.url), raw = readFileSync(file);
      if (raw.length > 1024) writeFileSync(`${file.pathname}.br`, brotliCompressSync(raw));
    }
  },
};
export default defineConfig({
  plugins: [brotli],
  server: { host: true, port: 5173 },
  build: { target: 'es2023', chunkSizeWarningLimit: 3000 },
});
