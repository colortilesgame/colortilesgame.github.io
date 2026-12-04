// Checks the built site: SEO basics, CSP hashes, internal links and "ads are off".
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { blocks, decode, pages, tags, walk } from './lib.mjs';

const levelData = JSON.parse(readFileSync(new URL('../data/levels/color-tiles.json', import.meta.url), 'utf8')).levels;
const args = process.argv.slice(2);
const launch = args.includes('--launch'); // stricter checks for the go/no-go before launch
const root = args.find((a) => !a.startsWith('--')) ?? 'public';
const base = process.env.SITE_URL ?? 'https://colortilesgame.github.io/';
const errors = [];
const warnings = [];
const titles = new Map();
const descriptions = new Map();

const resolves = (pathname) => {
  const p = join(root, decodeURIComponent(pathname));
  if (!existsSync(p)) return false;
  return statSync(p).isDirectory() ? existsSync(join(p, 'index.html')) : true;
};

const text = (html) => decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const wordCount = (html) => (text(html).match(/[\p{L}\p{N}][\p{L}\p{N}'’×.,-]*/gu) ?? []).length;
const jsonld = (html) => blocks(html, 'script').filter((b) => b.attrs.type === 'application/ld+json').flatMap((b) => { try { return [JSON.parse(b.body)]; } catch { return []; } });

const list = pages(root);
const linked = new Map(); // target path -> set of pages that link to it
for (const { path, html } of list) {
  const err = (m) => errors.push(`${path}: ${m}`);
  // Hugo writes small redirect pages for pagination aliases.
  if (/http-equiv=["']?refresh/i.test(html)) continue;
  const is404 = path === '/404.html';
  const meta = tags(html, 'meta');
  const links = tags(html, 'link');

  if (tags(html, 'html')[0]?.lang !== 'en') err('<html lang="en"> missing');
  const h1 = tags(html, 'h1').length;
  if (h1 !== 1) err(`expected one h1, found ${h1}`);

  const title = decode(blocks(html, 'title')[0]?.body ?? '').trim();
  if (!title) err('title missing');
  if (title.length > 60) err(`title longer than 60 characters (${title.length})`);
  if (titles.has(title)) err(`title duplicates ${titles.get(title)}`);
  titles.set(title, path);

  const desc = meta.find((m) => m.name === 'description')?.content ?? '';
  if (!desc) err('meta description missing');
  else if (desc.length < 120 || desc.length > 155) warnings.push(`${path}: description is ${desc.length} characters (aim for 140-155)`);
  if (descriptions.has(desc)) err(`description duplicates ${descriptions.get(desc)}`);
  descriptions.set(desc, path);

  const canonical = links.find((l) => l.rel === 'canonical')?.href;
  const noindex = meta.some((m) => m.name === 'robots' && m.content.includes('noindex'));
  if (is404 && !noindex) err('404 must be noindex');
  if (!is404) {
    if (noindex) err('unexpected noindex');
    const expected = new URL(path.slice(1), base).href;
    if (canonical !== expected) err(`canonical is ${canonical}, expected ${expected}`);
  }

  const csp = meta.find((m) => m['http-equiv']?.toLowerCase() === 'content-security-policy')?.content ?? '';
  if (!csp) err('CSP meta missing');
  for (const { attrs: a, body } of blocks(html, 'script')) {
    if (a.type === 'application/ld+json') {
      try { if (typeof JSON.parse(body) !== 'object') err('JSON-LD is not an object'); }
      catch { err('JSON-LD does not parse'); }
    } else if (!a.src) {
      const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
      if (!csp.includes(hash)) err(`inline script is blocked by CSP (needs ${hash})`);
    }
  }

  const refs = [...tags(html, 'a'), ...links].map((t) => t.href).concat(tags(html, 'script').map((t) => t.src));
  for (const ref of refs.filter(Boolean)) {
    const url = new URL(ref, new URL(path.slice(1), base));
    if (url.origin === new URL(base).origin && !resolves(url.pathname)) err(`broken link ${ref}`);
    if (url.origin === new URL(base).origin) {
      const target = url.pathname.endsWith('/') || url.pathname.endsWith('.html') ? url.pathname : `${url.pathname}/`;
      if (target !== path) (linked.get(target) ?? linked.set(target, new Set()).get(target)).add(path);
    }
  }
  for (const a of tags(html, 'a')) {
    if (a.href && /^https?:\/\//i.test(a.href) && new URL(a.href).origin !== new URL(base).origin && !/noopener/.test(a.rel ?? '')) err(`external link without rel="noopener": ${a.href}`);
  }

  // Heading levels must not skip (h1 then h3 is an error).
  const levels = [...html.matchAll(/<h([1-6])[\s>]/gi)].map((m) => Number(m[1]));
  levels.forEach((n, i) => { if (i > 0 && n > levels[i - 1] + 1) err(`heading level jumps from h${levels[i - 1]} to h${n}`); });

  const data = jsonld(html);
  const types = data.map((d) => d['@type']);
  if (path === '/') {
    const body = html.match(/class="prose below-fold"[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '';
    const words = wordCount(body);
    if (words < 1000) err(`homepage content has ${words} words, plan 2A.4 needs at least 1,000`);
    for (const t of ['WebSite', 'Organization', 'WebApplication', 'FAQPage']) if (!types.includes(t)) err(`JSON-LD ${t} missing`);
    const faq = data.find((d) => d['@type'] === 'FAQPage')?.mainEntity ?? [];
    const visible = (body.match(/<h3[\s>]/gi) ?? []).length;
    if (faq.length < 6 || faq.length > 8) err(`FAQ has ${faq.length} questions, plan wants 6 to 8`);
    if (!/class="faq"/.test(body)) err('FAQ block missing from the homepage');
    if (faq.some((q) => !q.name || !q.acceptedAnswer?.text)) err('FAQPage has an empty question or answer');
    if (visible < faq.length) err('FAQ questions are not all visible on the page');
  }
  if (/^\/guides\/[^/]+\/$/.test(path)) {
    const words = wordCount(html.match(/<article[\s\S]*<\/article>/i)?.[0] ?? '');
    if (words < 500) err(`guide has only ${words} words`);
    if (!types.includes('Article')) err('Article JSON-LD missing');
    if (!types.includes('BreadcrumbList')) err('BreadcrumbList JSON-LD missing');
    const article = data.find((d) => d['@type'] === 'Article');
    if (article && (!article.datePublished || !article.dateModified || !article.author)) err('Article JSON-LD needs datePublished, dateModified and author');
    if (!/rel=["']?home|<nav[^>]*aria-label=["']?Breadcrumb/i.test(html)) err('breadcrumb navigation missing');
  }

  const level = path.match(/^\/levels\/level-(\d+)\/$/);
  if (level) {
    const data = levelData[Number(level[1]) - 1];
    const article = html.match(/<article[\s\S]*<\/article>/i)?.[0] ?? '';
    if (!data) err('no level data for this page');
    else {
      const solution = article.match(/<h2[^>]*>Solution<\/h2>[\s\S]*?<ol>([\s\S]*?)<\/ol>/i)?.[1] ?? '';
      const steps = (solution.match(/<li[\s>]/gi) ?? []).length;
      if (steps !== data.par) err(`solution lists ${steps} steps, the data says ${data.par}`);
      if (wordCount(article) < 150) err(`level page has only ${wordCount(article)} words`);
      if (!/<svg[^>]*role="img"/i.test(article)) err('board diagram missing');
      if (!article.includes(`/?mode=slide&amp;level=${data.id}`) && !article.includes(`/?mode=slide&level=${data.id}`)) err('link that opens this level in the game is missing');
    }
  }

  if (/adsbygoogle|googlesyndication|doubleclick|class=["']?ad-slot|data-ad-slot/i.test(html)) err('ad markup found while ads are off');
  if (path === '/contact/' && !html.includes('mailto:')) warnings.push('/contact/: no email yet. Set params.contactEmail before launch.');
}

for (const required of ['/', '/levels/', '/about/', '/contact/', '/privacy-policy/', '/terms/', '/cookie-policy/', '/editorial-policy/', '/press/', '/guides/', '/404.html']) {
  if (!list.some((p) => p.path === required)) errors.push(`required page missing: ${required}`);
}
const levelPages = list.filter((p) => /^\/levels\/level-\d+\/$/.test(p.path));
if (levelPages.length !== levelData.length) errors.push(`${levelPages.length} level pages built, the data has ${levelData.length}`);
const guides = list.filter((p) => /^\/guides\/[^/]+\/$/.test(p.path));
if (guides.length < 3) errors.push(`only ${guides.length} guides published, plan 2A.4 needs 3`);

// No orphan pages: every page except the 404 must be linked from another page.
for (const { path, html } of list) {
  if (path === '/404.html' || path === '/' || /http-equiv=[\"']?refresh/i.test(html)) continue;
  if (!linked.has(path)) errors.push(`${path}: orphan page, no other page links to it`);
}

// The sitemap must list every indexable page, and robots.txt must point to it.
if (existsSync(join(root, 'sitemap.xml'))) {
  const locs = new Set([...readFileSync(join(root, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
  for (const { path, html } of list) {
    if (path === '/404.html' || /http-equiv=[\"']?refresh/i.test(html)) continue;
    const url = new URL(path.slice(1), base).href;
    if (!locs.has(url)) errors.push(`${path}: missing from sitemap.xml`);
  }
  for (const loc of locs) if (!loc.startsWith(base)) errors.push(`sitemap.xml lists a URL outside ${base}: ${loc}`);
}
if (existsSync(join(root, 'robots.txt')) && !readFileSync(join(root, 'robots.txt'), 'utf8').includes(`Sitemap: ${new URL('sitemap.xml', base).href}`)) errors.push('robots.txt does not point to sitemap.xml');

// IndexNow key file: the file name and its content must be the same key.
const keyFile = walk(root).find((f) => /\/[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) errors.push('IndexNow key file (32 hex characters, .txt) is missing from the build');
else if (readFileSync(keyFile, 'utf8').trim() !== keyFile.match(/([0-9a-f]{32})\.txt$/)[1]) errors.push('IndexNow key file content does not match its name');

if (launch) {
  const home = list.find((p) => p.path === '/')?.html ?? '';
  const contact = list.find((p) => p.path === '/contact/')?.html ?? '';
  if (!contact.includes('mailto:')) errors.push('launch: params.contactEmail is empty, publish a real inbox');
  if (!home.includes('og:image')) errors.push('launch: home page has no Open Graph image');
}
// The game gets a trimmed level list: no solutions (they would spoil the puzzle and add weight).
const home = list.find((p) => p.path === '/')?.html ?? '';
const levelsUrl = home.match(/data-levels="([^"]+)"/)?.[1];
if (!levelsUrl) errors.push('home: data-levels attribute missing, Slide cannot load its levels');
else if (!resolves(levelsUrl.split('?')[0])) errors.push(`home: ${levelsUrl} does not exist in the build`);
else {
  const runtime = JSON.parse(readFileSync(join(root, levelsUrl.split('?')[0]), 'utf8'));
  if (!Array.isArray(runtime) || runtime.length !== levelData.length) errors.push('level list for the game has the wrong length');
  else if (runtime.some((l, i) => l.board.join() !== levelData[i].board.join() || l.limit !== levelData[i].limit || 'solution' in l || 'steps' in l)) errors.push('level list for the game differs from the data or leaks solutions');
}
if (existsSync(join(root, 'manifest.webmanifest'))) {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  if (manifest.display !== 'standalone') errors.push('manifest: display must be standalone for install');
  for (const icon of manifest.icons ?? []) if (!resolves(icon.src)) errors.push(`manifest: icon ${icon.src} is missing`);
}
if (existsSync(join(root, 'sw.js'))) {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  if (!/addEventListener\('fetch'/.test(sw)) errors.push('sw.js has no fetch handler');
}
for (const file of ['robots.txt', 'sitemap.xml', '.nojekyll', 'manifest.webmanifest', 'sw.js']) {
  if (!existsSync(join(root, file))) errors.push(`required file missing: ${file}`);
}
if (existsSync(join(root, 'sitemap.xml')) && readFileSync(join(root, 'sitemap.xml'), 'utf8').includes('404')) errors.push('sitemap lists the 404 page');

warnings.forEach((w) => console.log(`warn  ${w}`));
errors.forEach((e) => console.error(`error ${e}`));
console.log(`${list.length} pages, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
