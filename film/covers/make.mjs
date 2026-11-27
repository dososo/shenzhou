#!/usr/bin/env node
// Covers: 16:9, 4:3 and 3:4 stills from the film's own 3D layer (film/hf/assets/scene.js: the site's Stage
// and Twin, NaN guard included), framed per aspect ratio with the cover type set over it.
//
//   node film/covers/make.mjs look 60.5,68.4      plain 16:9 frames (no type) + subject boxes, to pick shots
//   node film/covers/make.mjs covers [--only 3x4]  the covers: out/*.png, out/*.jpg (quality 92), out/results.json
//
// Checks written to results.json for every cover: each line of type against the subject boxes (the craft,
// the capsule, the chute) with the gap in px, each line's contrast (WCAG 2.2 SC 1.4.3, the background
// pixel at the 95th luminance percentile under the line, scrim included), every character found in the
// font that sets it, and no page error. A cover that fails any of them makes the run exit 1.
// Run `node film/build.mjs` first: the 3D layer is film/hf/assets/scene.js.
import { createServer } from 'node:http';
import { readFileSync, realpathSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, sep, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(REPO, 'film/covers/out');
const ROOTS = ['film/hf', 'film/covers', 'vendor/fonts'].map((d) => realpathSync(join(REPO, d)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.ttf': 'font/ttf', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };
const FONTS = { sans: 'vendor/fonts/noto/NotoSansSC[wght].ttf', num: 'vendor/fonts/barlow/BarlowCondensed-Thin.ttf' };
const PAPER = [0xdd, 0xe3, 0xef];
const GAP_MIN = 22;

/* ------------------------------------------------------------------------------------------- the covers */
// Positions in px of the cover. Type: 「神舟」 sans 200, the years in Barlow Condensed 100 (the site's
// display numerals), the promise sans 300, the note sans 400 at 0.6; at most one red word per cover.
const NOTE = '三维示意动画，非实拍';
const COVERS = [
  {
    name: '16x9',
    w: 1920,
    h: 1080,
    t: 0,
    k: 1,
    tx: 0,
    ty: 0,
    scrim: '',
    texts: [
      { id: 'title', text: '神舟', x: 192, y: 200, size: 184, weight: 200, ls: 0.16 },
      { id: 'years', text: '1999—2026', x: 192, y: 424, size: 132, weight: 100, font: 'num' },
      { id: 'promise', text: '二十七年，[二十四艘]神舟，一次看完', x: 192, y: 614, size: 52, weight: 300, ls: 0.06 },
      { id: 'note', text: NOTE, x: 192, y: 112, size: 28, weight: 400, ls: 0.08, opacity: 0.6 },
    ],
  },
  // 4:3: the same frame, 1440 wide (the craft keeps its right-hand place), the type at 0.85; the promise
  // sits between the craft (box bottom y 584, 22 px gap) and the airglow (at y 628 the glow held the red under 3:1)
  {
    name: '4x3',
    w: 1440,
    h: 1080,
    t: 0,
    k: 1,
    tx: -150,
    ty: 0,
    scrim: '',
    texts: [
      { id: 'title', text: '神舟', x: 144, y: 176, size: 156, weight: 200, ls: 0.16 },
      { id: 'years', text: '1999—2026', x: 144, y: 368, size: 112, weight: 100, font: 'num' },
      { id: 'promise', text: '二十七年，[二十四艘]神舟，一次看完', x: 144, y: 608, size: 46, weight: 300, ls: 0.06 },
      { id: 'note', text: NOTE, x: 144, y: 100, size: 24, weight: 400, ls: 0.08, opacity: 0.6 },
    ],
  },
  // 3:4: the return through the fire (film 61 s, 黑障区), the capsule in the upper half, the type on the
  // planet below under an ink scrim from 58 % down (the lit surface held the red 「回家」 under 3:1); the
  // note in the black sky top right, clear of the plasma trail
  {
    name: '3x4',
    w: 1080,
    h: 1440,
    t: 61,
    k: 1440 / 1080,
    tx: -933,
    ty: 0,
    scrim: 'linear-gradient(180deg, rgba(1, 7, 13, 0) 58%, rgba(1, 7, 13, 0.5) 76%, rgba(1, 7, 13, 0.62) 100%)',
    texts: [
      { id: 'title', text: '神舟', x: 96, y: 948, size: 184, weight: 200, ls: 0.16 },
      { id: 'years', text: '1999—2026', x: 600, y: 1012, size: 104, weight: 100, font: 'num' },
      { id: 'promise', text: '每一次出发，都要[回家]', x: 96, y: 1214, size: 60, weight: 300, ls: 0.08 },
      { id: 'note', text: NOTE, x: 760, y: 56, size: 24, weight: 400, ls: 0.08, opacity: 0.6 },
    ],
  },
];

/* --------------------------------------------------------------------------------------------- serving */
function serve() {
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = realpathSync(join(REPO, decodeURIComponent(url.pathname)));
      if (!ROOTS.some((r) => p === r || p.startsWith(r + sep)) || !statSync(p).isFile()) throw new Error('not served');
      res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
      res.end(readFileSync(p));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** codepoints each font maps (fontTools reads TTF without brotli) */
function cmaps() {
  const code = 'import json,sys\nfrom fontTools.ttLib import TTFont\nprint(json.dumps({k: sorted(TTFont(p).getBestCmap().keys()) for k, p in zip(sys.argv[1::2], sys.argv[2::2])}))';
  const args = Object.entries(FONTS).flatMap(([k, p]) => [k, join(REPO, p)]);
  const out = JSON.parse(execFileSync('python3', ['-I', '-c', code, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 }));
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, new Set(v)]));
}

async function main() {
  const [mode = 'covers', arg] = process.argv.slice(2);
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  mkdirSync(OUT, { recursive: true });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const open = async (w, h) => {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${base}/film/covers/index.html`, { waitUntil: 'load' });
    await page.evaluate(() => window.__film.ready);
    return { page, errors };
  };
  let failed = false;
  try {
    if (mode === 'look') {
      for (const t of String(arg).split(',').map(Number)) {
        const { page } = await open(1920, 1080);
        const info = await page.evaluate((t) => {
          const s = window.__film.renderAt(t);
          const r = (b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v) : v]));
          return { f: s.f, rects: window.__film.twin.subjectRects(1920, 1080).map(r), globe: window.__film.twin.projectGlobe(1920, 1080) };
        }, t);
        await page.screenshot({ path: join(OUT, `look-${t}.png`) });
        console.log(`look ${t} s: ${JSON.stringify(info)}`);
        await page.close();
      }
      return;
    }
    const maps = cmaps();
    const results = { schema_version: 1, scene_js_sha256: sha(readFileSync(join(REPO, 'film/hf/assets/scene.js'))), gap_min_px: GAP_MIN, covers: [] };
    for (const c of COVERS.filter((c) => !only || c.name === only)) {
      const { page, errors } = await open(c.w, c.h);
      const subjects = await page.evaluate((c) => {
        window.__film.renderAt(c.t);
        document.getElementById('gl').style.transform = `translate(${c.tx}px, ${c.ty}px) scale(${c.k})`;
        document.getElementById('scrim').style.background = c.scrim || 'none';
        const ov = document.getElementById('ov');
        ov.innerHTML = '';
        for (const it of c.texts) {
          const d = document.createElement('div');
          d.className = `t${it.font === 'num' ? ' num' : ''}`;
          d.id = it.id;
          // paper by default; the blue-sky covers set their type in the site's ink
          Object.assign(d.style, { left: `${it.x}px`, top: `${it.y}px`, fontSize: `${it.size}px`, fontWeight: String(it.weight), letterSpacing: `${it.ls ?? 0}em`, opacity: String(it.opacity ?? 1), ...(it.color ? { color: it.color } : {}) });
          if (it.center) d.style.transform = 'translateX(-50%)';
          if (it.acc) d.style.setProperty('--acc', it.acc);
          d.innerHTML = it.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\[([^\]]+)\]/g, '<span class="acc">$1</span>');
          ov.appendChild(d);
        }
        return window.__film.twin.subjectRects(1920, 1080).map((b) => ({ kind: b.kind, x: b.x * c.k + c.tx, y: b.y * c.k + c.ty, w: b.w * c.k, h: b.h * c.k }));
      }, c);
      await page.evaluate(() => document.fonts.ready);
      // each line, and each red word inside it, as a box in cover px
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll('#ov .t')].flatMap((el) => {
          const r = el.getBoundingClientRect();
          const op = Number(getComputedStyle(el).opacity);
          const own = { id: el.id, text: el.textContent, x: r.left, y: r.top, w: r.width, h: r.height, size: parseFloat(getComputedStyle(el).fontSize), opacity: op, color: getComputedStyle(el).color };
          const acc = [...el.querySelectorAll('.acc')].map((a) => {
            const q = a.getBoundingClientRect();
            return { id: `${el.id}.acc`, text: a.textContent, x: q.left, y: q.top, w: q.width, h: q.height, size: own.size, opacity: op, color: getComputedStyle(a).color };
          });
          return [own, ...acc];
        }),
      );
      // the background: the same frame with the type hidden
      await page.evaluate(() => (document.getElementById('ov').style.visibility = 'hidden'));
      const bg = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      await page.evaluate(() => (document.getElementById('ov').style.visibility = 'visible'));
      const png = await page.screenshot();
      const rgb = (s) => s.match(/\d+/g).slice(0, 3).map(Number);
      const texts = boxes.map((b) => {
        const x0 = Math.max(0, Math.floor(b.x));
        const y0 = Math.max(0, Math.floor(b.y));
        const x1 = Math.min(c.w, Math.ceil(b.x + b.w));
        const y1 = Math.min(c.h, Math.ceil(b.y + b.h));
        const px = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y * bg.info.width + x) * 3;
          px.push([bg.data[i], bg.data[i + 1], bg.data[i + 2]]);
        }
        px.sort((a, b) => lum(a) - lum(b));
        const back = px[Math.min(px.length - 1, Math.floor(px.length * 0.95))] ?? [0, 0, 0];
        const fg = rgb(b.color).map((v, i) => v * b.opacity + back[i] * (1 - b.opacity));
        const [hi, lo] = [lum(fg), lum(back)].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        const need = b.size >= 40 ? 3 : 4.5;
        // the gap to the nearest subject box along the axis that separates them; negative when they overlap
        let gap = Infinity;
        for (const s of subjects) {
          const dx = Math.max(s.x - (b.x + b.w), b.x - (s.x + s.w));
          const dy = Math.max(s.y - (b.y + b.h), b.y - (s.y + s.h));
          gap = Math.min(gap, Math.max(dx, dy));
        }
        const inside = b.x >= 0 && b.y >= 0 && b.x + b.w <= c.w && b.y + b.h <= c.h;
        return { ...b, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h), background_p95: back, contrast: Math.round(ratio * 100) / 100, need, gap_px: gap === Infinity ? null : Math.round(gap), inside };
      });
      const items = c.texts.map((t) => ({ font: t.font === 'num' ? 'num' : 'sans', chars: [...t.text.replace(/[[\]]/g, '')] }));
      const missing = items.flatMap(({ font, chars }) => chars.filter((ch) => ch !== ' ' && !maps[font].has(ch.codePointAt(0)) && !maps.sans.has(ch.codePointAt(0))).map((ch) => `${font}:${ch}`));
      const fallback = items.flatMap(({ font, chars }) => (font === 'num' ? chars.filter((ch) => !maps.num.has(ch.codePointAt(0))) : []));
      const pass = errors.length === 0 && missing.length === 0 && texts.every((t) => t.contrast >= t.need && t.inside && (t.gap_px === null || t.gap_px >= GAP_MIN));
      failed ||= !pass;
      const file = `shenzhou_cover_${c.name}`;
      writeFileSync(join(OUT, `${file}.png`), png);
      const jpg = await sharp(png).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
      writeFileSync(join(OUT, `${file}.jpg`), jpg);
      results.covers.push({ name: c.name, size: [c.w, c.h], film_t: c.t, framing: { k: c.k, tx: c.tx, ty: c.ty, scrim: c.scrim || null }, pass, page_errors: errors, glyphs_missing: missing, num_fallback_to_sans: fallback, subjects: subjects.map((s) => ({ ...s, x: Math.round(s.x), y: Math.round(s.y), w: Math.round(s.w), h: Math.round(s.h) })), texts, files: { png: `${file}.png`, png_sha256: sha(png), jpg: `${file}.jpg`, jpg_sha256: sha(jpg), jpg_bytes: jpg.length } });
      const worst = texts.reduce((a, t) => (t.contrast / t.need < a.contrast / a.need ? t : a), texts[0]);
      const tight = Math.min(...texts.map((t) => t.gap_px ?? Infinity));
      console.log(`${c.name}: ${pass ? 'PASS' : 'FAIL'} · lowest contrast ${worst.contrast}:1 (${worst.id}, needs ${worst.need}) · closest to the subject ${tight === Infinity ? 'n/a' : `${tight} px`} · missing glyphs ${missing.length} · page errors ${errors.length}`);
      await page.close();
    }
    writeFileSync(join(OUT, only ? `results-${only}.json` : 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
