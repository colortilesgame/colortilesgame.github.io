// Size budgets from plan section 6.4b, measured gzipped (what GitHub Pages is expected to serve).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { blocks, pages, tags, walk } from './lib.mjs';

const root = process.argv[2] ?? 'public';
const KB = 1024;
const limits = (path) => {
  if (path === '/') return { html: 35, css: 12, js: 34 };
  if (/^\/games\/[^/]+\/$/.test(path)) return { html: 30, css: 12, js: 32 };
  if (/^\/(games|guides|daily|levels)\/$/.test(path)) return { html: 20, css: 12, js: 2 };
  return { html: 30, css: 12, js: 2 };
};
const gz = (data) => (data.length ? gzipSync(data, { level: 9 }).length : 0);
let failed = false;

const list = pages(root);
if (!list.length) { console.error(`No HTML in ${root}`); process.exit(1); }

for (const { path, html } of list) {
  const css = blocks(html, 'style').map((b) => b.body).join('');
  const markup = html.replace(/<style[\s\S]*?<\/style>/gi, '');
  let js = 0;
  for (const { src } of tags(html, 'script')) {
    if (!src) continue;
    const file = join(root, new URL(src, 'https://x.invalid').pathname);
    if (!existsSync(file)) { console.error(`${path}: missing script ${src}`); failed = true; continue; }
    js += gz(readFileSync(file));
  }
  const size = { html: gz(markup), css: gz(css), js };
  const max = limits(path);
  const over = Object.keys(max).filter((k) => size[k] > max[k] * KB);
  const show = Object.keys(max).map((k) => `${k} ${(size[k] / KB).toFixed(1)}/${max[k]} KB`).join('  ');
  console.log(`${over.length ? 'FAIL' : 'ok  '} ${path.padEnd(28)} ${show}  (br html ${(brotliCompressSync(markup).length / KB).toFixed(1)} KB)`);
  if (over.length) failed = true;
}

// Whole homepage transfer without ads: HTML + scripts + SVG icon.
const home = list.find((p) => p.path === '/');
if (home) {
  const scripts = tags(home.html, 'script').filter((s) => s.src).map((s) => join(root, new URL(s.src, 'https://x.invalid').pathname));
  const files = [...scripts, ...walk(root).filter((f) => f.endsWith('favicon.svg'))].filter(existsSync);
  const total = gz(home.html) + files.reduce((n, f) => n + gz(readFileSync(f)), 0);
  console.log(`homepage total ${(total / KB).toFixed(1)}/100 KB`);
  if (total > 100 * KB) failed = true;
}
process.exit(failed ? 1 : 0);
