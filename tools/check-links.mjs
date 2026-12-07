#!/usr/bin/env node
/*
 * Checks every source link in the content (topic `links` and content/links.js).
 * Follows redirects and reports anything that does not end in a 2xx response.
 *
 * Usage: node tools/check-links.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="(content\/[^"]+)"/g)].map((m) => m[1]);

const ctx = {};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of files) vm.runInContext(readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });

const DN = ctx.DN;
const byUrl = new Map();
for (const t of DN.tracks) {
  for (const p of t.topics) {
    for (const [, url] of p.links || DN.links?.[p.id] || []) {
      if (!byUrl.has(url)) byUrl.set(url, []);
      byUrl.get(url).push(p.id);
    }
  }
}

const PER_HOST = 2;            // parallel requests per host
const SPACING_MS = 250;        // pause between requests to the same host
const MAX_RETRIES = 5;         // retries on 429 / 5xx
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const urls = [...byUrl.keys()];
const results = [];

async function request(url, method) {
  return fetch(url, {
    method,
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-check)', Accept: 'text/html,*/*' }
  });
}

async function check(url) {
  let last = { url, status: 0, error: 'not tried' };
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      let res = await request(url, 'HEAD');
      if (!res.ok && res.status !== 429) res = await request(url, 'GET');   // some servers reject HEAD
      last = { url, status: res.status, final: res.url };
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        await sleep((Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2 ** attempt) * 1000);
        continue;
      }
      return last;
    } catch (e) {
      last = { url, status: 0, error: e.cause?.code || e.name || String(e) };
      await sleep(1000 * (attempt + 1));
    }
  }
  return last;
}

// One queue per host so no single site is hammered
const byHost = new Map();
for (const url of urls) {
  const host = new URL(url).host;
  if (!byHost.has(host)) byHost.set(host, []);
  byHost.get(host).push(url);
}

await Promise.all([...byHost.values()].map(async (queue) => {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(PER_HOST, queue.length) }, async () => {
    while (i < queue.length) {
      const url = queue[i++];
      results.push(await check(url));
      await sleep(SPACING_MS);
    }
  }));
}));

const bad = results.filter((r) => !(r.status >= 200 && r.status < 300));
console.log(`Checked ${urls.length} unique links: ${urls.length - bad.length} OK, ${bad.length} not OK`);
for (const r of bad.sort((a, b) => a.status - b.status)) {
  console.log(`  ${r.status || r.error}  ${r.url}  (${byUrl.get(r.url).join(', ')})`);
}
const redirected = results.filter((r) => r.status >= 200 && r.status < 300 && r.final && new URL(r.final).pathname.replace(/\/$/, '') !== new URL(r.url).pathname.replace(/\/$/, ''));
if (redirected.length) {
  console.log(`\nRedirected (${redirected.length}), consider updating:`);
  for (const r of redirected) console.log(`  ${r.url}\n    -> ${r.final}`);
}
process.exit(bad.length ? 1 : 0);
