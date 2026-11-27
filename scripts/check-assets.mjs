#!/usr/bin/env node
// Usage: node scripts/check-assets.mjs [--log <file>]
//
// Checks the static assets the page ships, against the records kept next to them:
// - public/tex: every texture is listed in SOURCES.md, and its SHA-256, byte header and pixel size
//   (read from the WebP header: lossy VP8, lossless VP8L or extended VP8X) match the row;
// - public/fonts: every font is a WOFF2 file and its family has an SIL OFL licence in LICENSES/;
// - size budgets, so a re-export cannot silently bloat the first load.
// Exit code 1 on any failure.
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { webpSize } from './lib/webp.mjs';

const TEX = 'public/tex';
const FONTS = 'public/fonts';
/** Font file prefix → licence file in public/fonts/LICENSES (sz-sans-sc is a subset of Noto Sans SC). */
const FONT_LICENCE = {
  'barlow-condensed-': 'BarlowCondensed-OFL.txt',
  'jetbrains-mono': 'JetBrainsMono-OFL.txt',
  'sz-sans-sc': 'NotoSansSC-OFL.txt',
};
/** Bytes: each texture, each font, and everything under public/ together. */
const BUDGET = { texture: 1_200_000, font: 400_000, total: 2_500_000 };

const errors = [];
const out = [];
const log = (s) => out.push(s);
const fail = (s) => {
  errors.push(s);
  out.push(`FAIL ${s}`);
};
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

// ---------------------------------------------------------------- textures
const sourcesMd = readFileSync(join(TEX, 'SOURCES.md'), 'utf8');
const rows = new Map();
for (const m of sourcesMd.matchAll(/^\|\s*`([^`]+\.webp)`\s*\|\s*(\d+)×(\d+)\s*\|\s*`([0-9a-f]{64})`/gm)) {
  rows.set(m[1], { w: +m[2], h: +m[3], sha256: m[4] });
}
const texFiles = readdirSync(TEX).filter((f) => f.endsWith('.webp'));
for (const f of texFiles) if (!rows.has(f)) fail(`${TEX}/${f}: not listed in SOURCES.md`);
for (const [f, row] of rows) {
  const p = join(TEX, f);
  if (!existsSync(p)) {
    fail(`${p}: listed in SOURCES.md but missing`);
    continue;
  }
  const buf = readFileSync(p);
  const sha = createHash('sha256').update(buf).digest('hex');
  const size = webpSize(buf);
  if (sha !== row.sha256) fail(`${p}: sha256 ${sha} ≠ SOURCES.md ${row.sha256}`);
  if (!size) fail(`${p}: not a readable WebP`);
  else if (size.w !== row.w || size.h !== row.h) fail(`${p}: ${size.w}×${size.h} ≠ SOURCES.md ${row.w}×${row.h}`);
  if (buf.length > BUDGET.texture) fail(`${p}: ${kb(buf.length)} over the ${kb(BUDGET.texture)} budget`);
  log(`tex   ${f}  ${size ? `${size.w}×${size.h}` : '?'}  ${kb(buf.length)}  sha256 ${sha}`);
}

// ------------------------------------------------------------------- fonts
const licences = existsSync(join(FONTS, 'LICENSES')) ? readdirSync(join(FONTS, 'LICENSES')) : [];
for (const f of readdirSync(FONTS).filter((n) => n.endsWith('.woff2'))) {
  const p = join(FONTS, f);
  const buf = readFileSync(p);
  if (buf.toString('ascii', 0, 4) !== 'wOF2') fail(`${p}: not a WOFF2 file`);
  if (buf.length > BUDGET.font) fail(`${p}: ${kb(buf.length)} over the ${kb(BUDGET.font)} budget`);
  const key = Object.keys(FONT_LICENCE).find((k) => f.startsWith(k));
  const lic = key && FONT_LICENCE[key];
  if (!lic) fail(`${p}: no licence mapping for this family`);
  else if (!licences.includes(lic)) fail(`${p}: licence ${lic} missing from ${FONTS}/LICENSES`);
  else if (!/SIL Open Font License/i.test(readFileSync(join(FONTS, 'LICENSES', lic), 'utf8'))) fail(`${FONTS}/LICENSES/${lic}: not an SIL OFL text`);
  log(`font  ${f}  ${kb(buf.length)}  licence ${lic ?? '-'}`);
}

// ------------------------------------------------------------------- total
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [statSync(join(d, n)).size]));
const total = walk('public').reduce((a, b) => a + b, 0);
if (total > BUDGET.total) fail(`public/: ${kb(total)} over the ${kb(BUDGET.total)} budget`);
log(`total public/ ${kb(total)} (budget ${kb(BUDGET.total)})`);

log(errors.length ? `check-assets: FAILED (${errors.length})` : 'check-assets: OK');
const text = out.join('\n') + '\n';
process.stdout.write(text);
const i = process.argv.indexOf('--log');
if (i > 0 && process.argv[i + 1]) {
  mkdirSync(dirname(process.argv[i + 1]), { recursive: true });
  writeFileSync(process.argv[i + 1], `# node scripts/check-assets.mjs · ${new Date().toISOString()}\n${text}`);
}
process.exit(errors.length ? 1 : 0);
