#!/usr/bin/env node
// Live check: the site served at --base is byte for byte the build in --dist, and the domain's
// redirects and headers are what vercel.json asks for.
//
// Usage: node scripts/check-live.mjs --base https://shenzhou.win/ [--dist dist] [--out docs/verification/deploy]
//        [--www https://www.shenzhou.win/] [--http http://shenzhou.win/]
//
// For every file under --dist it fetches the same path from --base and compares SHA-256 (the body
// as the browser gets it, after content decoding). The build fingerprint (scripts/lib/build-sha.mjs:
// every .html/.css/.js, "<path> <sha256>" lines) is recomputed from the served bytes under the local
// paths, so it equals the local one exactly when every page, style and script matches. It also
// records the status, content type and cache header of each file, and follows neither redirect:
// --www and --http must answer 301/308 with Location on --base.
// Writes <out>/results.json and <out>/evidence/live.log. Exit 1 on any mismatch or failed check.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildFingerprint } from './lib/build-sha.mjs';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const BASE = arg('base', 'https://shenzhou.win/');
const DIST = arg('dist', 'dist');
const OUT = arg('out', 'docs/verification/deploy');
const WWW = arg('www', null);
const HTTP = arg('http', null);

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const lines = [];
const log = (s) => {
  lines.push(s);
  console.log(s);
};
const fails = [];
const fail = (s) => {
  fails.push(s);
  log(`FAIL ${s}`);
};

const local = buildFingerprint(DIST);
const files = walk(DIST)
  .filter((p) => !p.split('/').some((seg) => seg.startsWith('.')))
  .sort();
log(`# live check ${new Date().toISOString()}`);
log(`base ${BASE}  dist ${DIST}  ${files.length} files  local build ${local.sha256}`);

const served = [];
for (const p of files) {
  const rel = relative(DIST, p).split('/').map(encodeURIComponent).join('/');
  const url = new URL(rel === 'index.html' ? '' : rel, BASE).href;
  const want = sha(readFileSync(p));
  let row;
  try {
    const res = await fetch(url, { redirect: 'manual', headers: { 'cache-control': 'no-cache' } });
    const body = Buffer.from(await res.arrayBuffer());
    const got = sha(body);
    row = {
      path: relative('.', p),
      url,
      status: res.status,
      type: res.headers.get('content-type'),
      cache: res.headers.get('cache-control'),
      sha256: got,
      same: res.status === 200 && got === want,
    };
  } catch (e) {
    row = { path: relative('.', p), url, status: 0, error: String(e), same: false };
  }
  served.push(row);
  log(`${row.same ? 'same' : 'DIFF'}  ${row.status}  ${row.path}  ${row.type ?? '-'}  cache=${row.cache ?? '-'}`);
  if (!row.same) fail(`${row.path}: served ${row.status} ${row.sha256 ?? row.error ?? ''} vs local ${want}`);
}

// the fingerprint of what is served, under the local paths
const builtServed = served
  .filter((r) => /\.(html|css|js)$/.test(r.path))
  .sort((a, b) => (a.path < b.path ? -1 : 1))
  .map((r) => `${r.path} ${r.sha256}`);
const liveFp = sha(builtServed.join('\n'));
log(`served build ${liveFp} (${liveFp === local.sha256 ? 'equals' : 'DIFFERS FROM'} the local build)`);
if (liveFp !== local.sha256) fail('served build fingerprint differs from the local build');

const redirects = [];
for (const from of [WWW, HTTP].filter(Boolean)) {
  try {
    const res = await fetch(from, { redirect: 'manual' });
    const to = res.headers.get('location');
    const ok = [301, 308].includes(res.status) && !!to && new URL(to, from).href === new URL(BASE).href;
    redirects.push({ from, status: res.status, location: to, ok });
    log(`${ok ? 'ok  ' : 'FAIL'}  redirect ${from} → ${res.status} ${to ?? '-'}`);
    if (!ok) fails.push(`redirect ${from}: ${res.status} ${to}`);
  } catch (e) {
    redirects.push({ from, status: 0, error: String(e), ok: false });
    fail(`redirect ${from}: ${e}`);
  }
}

const results = {
  schema_version: 1,
  checked_at: new Date().toISOString(),
  base: BASE,
  build: { sha256: local.sha256, served_sha256: liveFp, same: liveFp === local.sha256 },
  files: served,
  redirects,
  pass: fails.length === 0,
  fails,
};
mkdirSync(join(OUT, 'evidence'), { recursive: true });
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');
writeFileSync(join(OUT, 'evidence', 'live.log'), lines.join('\n') + '\n');
log(results.pass ? 'PASS' : `FAIL (${fails.length})`);
process.exit(results.pass ? 0 : 1);
