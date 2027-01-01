import { readdirSync } from 'node:fs';
import { extname, relative, sep } from 'node:path';
import express, { type Router } from 'express';

/** Solo código y datos propios; nadie puede meter el juego dentro de otra página. */
const CSP = "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** Cliente compilado: usa las copias .br que deja la compilación (vite.config.ts) y dice al navegador qué puede guardar. */
export function statics(dir: string): Router {
  const files = new Set(readdirSync(dir, { recursive: true, encoding: 'utf8' }).map(f => `/${f.split(sep).join('/')}`));
  const router = express.Router();
  router.use((req, res, next) => {
    const file = req.path === '/' ? '/index.html' : req.path;
    if (files.has(`${file}.br`)) {
      res.vary('Accept-Encoding');
      if (req.acceptsEncodings('br')) { res.type(extname(file)).set('Content-Encoding', 'br'); req.url = `${file}.br`; }
    }
    next();
  });
  router.use(express.static(dir, {
    setHeaders: (res, path) => {
      const file = relative(dir, path).split(sep).join('/');
      // «private»: en producción todo va detrás de la identificación. Los nombres de assets/ cambian con su contenido.
      if (/\.html(\.br)?$/.test(file)) res.setHeader('Content-Security-Policy', CSP);
      res.setHeader('Cache-Control', file.startsWith('assets/') ? 'private, max-age=31536000, immutable' : /\.(webp|svg)(\.br)?$/.test(file) ? 'private, max-age=86400' : 'private, no-cache');
    },
  }));
  return router;
}
