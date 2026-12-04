import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export const decode = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function attrs(tag) {
  const out = {};
  const body = tag.replace(/^<[^\s>]+/, '').replace(/\/?>$/, '');
  for (const m of body.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

export const tags = (html, name) =>
  [...html.matchAll(new RegExp(`<${name}(?=[\\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>`, 'gi'))].map((m) => attrs(m[0]));

export const blocks = (html, name) =>
  [...html.matchAll(new RegExp(`(<${name}(?=[\\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)([\\s\\S]*?)</${name}>`, 'gi'))]
    .map((m) => ({ attrs: attrs(m[1]), body: m[2] }));

export function pages(root) {
  return walk(root).filter((f) => f.endsWith('.html')).map((file) => ({
    file,
    path: '/' + relative(root, file).split(sep).join('/').replace(/index\.html$/, ''),
    html: readFileSync(file, 'utf8'),
  }));
}
