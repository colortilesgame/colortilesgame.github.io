// Tells IndexNow (Bing, Yandex and others) about every URL in the live sitemap.
// Run after a deploy: node scripts/indexnow.mjs. The key is the name of the one 32-character .txt file in static/.
import { readdirSync, readFileSync } from 'node:fs';

const site = process.env.SITE_URL ?? 'https://colortilesgame.github.io/';
const file = readdirSync(new URL('../static/', import.meta.url)).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!file) { console.error('No IndexNow key file in static/'); process.exit(1); }
const key = file.replace('.txt', '');
if (readFileSync(new URL(`../static/${file}`, import.meta.url), 'utf8').trim() !== key) { console.error('Key file content does not match its name'); process.exit(1); }

const sitemap = await (await fetch(new URL('sitemap.xml', site))).text();
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urlList.length) { console.error('No URLs in the sitemap'); process.exit(1); }

const res = await fetch('https://api.indexnow.org/IndexNow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(site).host, key, keyLocation: new URL(file, site).href, urlList }),
});
console.log(`IndexNow: ${res.status} for ${urlList.length} URLs`);
// 200 and 202 are both success. 429 means "too many requests", which is not worth failing a deploy for.
process.exit(res.status === 200 || res.status === 202 || res.status === 429 ? 0 : 1);
