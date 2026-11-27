#!/usr/bin/env node
// Storyboard: one settled frame per chapter (and, on request, per fleet card) for each viewport, for
// reading the composition by eye and for an independent screenshot audit. It measures nothing:
// verify-layout.mjs is the gate.
//
// Usage:
//   node scripts/storyboard.mjs [--base http://127.0.0.1:4321/] [--out docs/verification/layout/storyboard]
//                               [--viewports 1440x900,390x844] [--cards 1,5,24] [--only om-sep,sm-sep]
//
// Writes <out>/<W>x<H>/<name>.png, where name is the chapter id (orbit, fleet, modules, dock, om-sep,
// sm-sep, reentry, home), fleet-NN for the card of Shenzhou NN, or end for the foot of the page (the
// last notes and the maintainer's sign-off), and <out>/storyboard.json with the
// build it was shot from. Needs the built site served at --base (npm run build && npm run preview).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { FLEET, FLEET_SEG, FLEET_UNITS, TWIN_KEYS, missionF } from '../src/three/twin-keys.ts';
import { buildFingerprint } from './lib/build-sha.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const BASE = arg('base', 'http://127.0.0.1:4321/');
const OUT = arg('out', 'docs/verification/layout/storyboard');
// 390x844 is an iPhone 12–14 screen; 390x664 is the page Safari leaves of it (Playwright's device table)
const VIEWPORTS = arg('viewports', '1440x900,1920x1080,1280x720,2560x1440,1366x657,768x1024,390x844,390x664')
  .split(',')
  .map((s) => s.split('x').map(Number));
const CARDS = arg('cards', '')
  .split(',')
  .filter(Boolean)
  .map(Number);
/** after the chapter copy is on screen: the copy fades in and the labels settle */
const SETTLE_MS = 2600;

// the frames, in story order (the camera travels forward from one to the next, as a reader's would)
const keyF = (id) => TWIN_KEYS.findIndex((k) => k.id === id);
const frames = [{ name: 'orbit', f: keyF('orbit'), chapter: 'orbit' }];
frames.push({ name: 'fleet', f: FLEET_SEG + (FLEET.intro * 0.5) / FLEET_UNITS, chapter: 'fleet' });
for (const n of CARDS) frames.push({ name: `fleet-${String(n).padStart(2, '0')}`, f: missionF(n - 1), chapter: 'fleet' });
for (const id of ['modules', 'dock', 'om-sep', 'sm-sep', 'reentry', 'home']) frames.push({ name: id, f: keyF(id), chapter: id });
// the end of the page: the last of the notes and the maintainer's sign-off (no chapter; f is null)
frames.push({ name: 'end', f: null, chapter: null });
// --only: shoot just these frames (still in story order, so the camera arrives as it would)
const ONLY = arg('only', '').split(',').filter(Boolean);
if (ONLY.length) frames.splice(0, frames.length, ...frames.filter((fr) => ONLY.includes(fr.name)));

// the build these frames show
// (the same fingerprint verify-layout.mjs records, so the two can be matched)
const { sha256: build } = buildFingerprint('dist');

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const log = [];
let failed = 0;
for (const [W, H] of VIEWPORTS) {
  const vp = `${W}x${H}`;
  const dir = join(OUT, vp);
  mkdirSync(dir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 768, isMobile: W < 768 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
  await page.click('[data-choose="mute"]');
  await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 60000 });
  await page.waitForTimeout(5600);
  for (const fr of frames) {
    await page.evaluate((f) => {
      const { hud, lenis } = window.__sz;
      const y = f === null ? document.documentElement.scrollHeight : hud.yFor(f);
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
    }, fr.f);
    const ok = await page
      .waitForFunction(
        (c) => (c === null ? document.getElementById('by-title')?.getBoundingClientRect().bottom <= innerHeight : window.__sz.hud.visible === c),
        fr.chapter,
        { timeout: 8000 },
      )
      .then(() => true)
      .catch(() => false);
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: join(dir, `${fr.name}.png`) });
    if (!ok) failed++;
    log.push(`${vp} ${fr.name.padEnd(9)} f ${fr.f === null ? 'end  ' : fr.f.toFixed(3)} ${ok ? 'settled' : 'COPY NOT SHOWN'}`);
  }
  if (errors.length) failed++;
  for (const e of errors) log.push(`${vp} page error: ${e}`);
  await page.close();
}
await browser.close();
writeFileSync(join(OUT, 'storyboard.json'), JSON.stringify({ schema_version: 1, base: BASE, build_sha256: build, settle_ms: SETTLE_MS, frames: frames.map((f) => f.name), viewports: VIEWPORTS.map(([w, h]) => `${w}x${h}`), log }, null, 2) + '\n');
console.log(log.join('\n'));
console.log(failed ? `storyboard: ${failed} problem(s)` : 'storyboard: OK');
process.exit(failed ? 1 : 0);
