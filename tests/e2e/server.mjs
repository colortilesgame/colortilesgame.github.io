// Tiny static server for the e2e tests. Serves the built site (SITE_DIR, default "public"),
// the game source at /src/ and an empty page at /blank for the engine determinism test.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../../assets/games/color-tiles/js/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };

export const siteDir = () => process.env.SITE_DIR ?? fileURLToPath(new URL('../../public/', import.meta.url));

export function startServer(dir = siteDir()) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file;
    if (url.pathname === '/blank') {
      res.writeHead(200, { 'content-type': TYPES['.html'] });
      res.end('<!doctype html><title>blank</title>');
      return;
    }
    if (url.pathname.startsWith('/src/')) file = join(SRC, normalize(url.pathname.slice(5)));
    else file = join(dir, normalize(decodeURIComponent(url.pathname)));
    if (!file.startsWith(dir) && !file.startsWith(SRC)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file)) { res.writeHead(404, { 'content-type': TYPES['.html'] }).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) }));
  });
}

/** Browsers to run. BROWSERS=chromium,firefox,webkit (default: all three). */
export const browserNames = () => (process.env.BROWSERS ?? 'chromium,firefox,webkit').split(',').map((s) => s.trim()).filter(Boolean);
