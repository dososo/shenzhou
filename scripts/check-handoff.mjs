#!/usr/bin/env node
// Handoff check (not part of the gate): the fleet chapter's copy hand-offs, sampled densely.
//
// The gate samples each stop 8 times between 60 ms and 3.4 s and each wheel burst 8 times, 110 ms
// apart. A transition of a fraction of a second can fall between two samples: gate run 4 caught the
// orbit head's callout over the outgoing card (181 ms after a stop) and over the flight's number
// (440 ms into a wheel burst) once each, in 938 samples of one viewport, and runs 1–3 had sampled
// the same moments without landing on them.
//
// This is the gate itself (scripts/verify-layout.mjs, read at run time, so the sampling code, the
// clash and ghost criteria and the thresholds are exactly the gate's) with the EDITS below: it walks
// the fleet chapter only, samples every 20 ms for 0.7 s after each stop (in order and in reverse) and
// every 30 ms within each wheel burst, and takes the build fingerprint from --dist (the build being
// served, which need not be the one in dist/). Each edit must match the gate exactly once, or the
// check refuses to run. The edited copy is written next to the gate for the run and removed after.
//
// Usage (repository root; the build served at --base):
//   node scripts/check-handoff.mjs --out <dir> [--base http://127.0.0.1:4321/] [--dist dist]
//        [--viewports 768x1024,390x844] [--passes stops,wheel,back] --no-contrast
// Writes <dir>/results.json and <dir>/evidence/layout.log as the gate does; exit 1 on any finding.
//   node scripts/check-handoff.mjs --print   prints the edited gate instead (diff it against the gate)
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const FLEET = "TWIN_KEYS[Math.floor(f)]?.chapter === 'fleet'";
const EDITS = [
  // 1. the fingerprint of the build being served
  ["buildFingerprint('dist');", "buildFingerprint(arg('dist', 'dist'));"],
  // 2. every 20 ms for 0.7 s after a stop, both ways
  ['const STOP_SAMPLES_MS = [60, 180, 320, 500, 800, 1300, 2200, 3400];', 'const STOP_SAMPLES_MS = Array.from({ length: 35 }, (_, i) => 20 * (i + 1));'],
  ['const BACK_SAMPLES_MS = [80, 240, 520, 1000];', 'const BACK_SAMPLES_MS = STOP_SAMPLES_MS;'],
  // 3. stops in order: the fleet chapter only, and not the page end
  [
    '    for (const [k, f] of fs.entries()) {\n      await scrollToF(f);',
    `    for (const [k, f] of fs.entries()) {\n      if (!(${FLEET})) continue;\n      await scrollToF(f);`,
  ],
  [
    "    await page.evaluate(() => window.__sz.lenis?.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true }));\n    await timed('stops', 'page end', [200, 900]);\n",
    '',
  ],
  // 4. stops in reverse: the fleet chapter only
  [
    '    for (let k = fs.length - 1; k >= 0; k--) {\n      await scrollToF(fs[k]);',
    `    for (let k = fs.length - 1; k >= 0; k--) {\n      if (!(${FLEET.replace('(f)', '(fs[k])')})) continue;\n      await scrollToF(fs[k]);`,
  ],
  // 5. wheel: from the fleet's first stop to its last
  [
    '    await scrollToF(0);\n    await page.waitForTimeout(1500);\n    await page.mouse.move(W / 2, H / 2);\n    const maxY = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);',
    `    const fleetFs = fs.filter((f) => ${FLEET});\n    await scrollToF(fleetFs[0]);\n    await page.waitForTimeout(1500);\n    await page.mouse.move(W / 2, H / 2);\n    const maxY = await page.evaluate((f) => window.__sz.hud.yFor(f), fleetFs[fleetFs.length - 1]);`,
  ],
  // 6. wheel: 30 samples 30 ms apart after each burst
  [
    "      for (let s = 0; s < 8; s++) {\n        await page.waitForTimeout(110);\n        await record('wheel', `burst ${burst}`, s * 110);",
    "      for (let s = 0; s < 30; s++) {\n        await page.waitForTimeout(30);\n        await record('wheel', `burst ${burst}`, s * 30);",
  ],
];

let src = readFileSync(join(here, 'verify-layout.mjs'), 'utf8');
for (const [a, b] of EDITS) {
  const n = src.split(a).length - 1;
  if (n !== 1) {
    console.error(`check-handoff: an edit matches the gate ${n} times, not once (the gate changed?):\n${a}`);
    process.exit(2);
  }
  src = src.replace(a, () => b);
}
// --print: the edited gate on stdout, to diff against scripts/verify-layout.mjs; nothing runs
if (process.argv.includes('--print')) {
  process.stdout.write(src);
  process.exit(0);
}
const tmp = join(here, `.check-handoff-${process.pid}.mjs`);
writeFileSync(tmp, src);
let status = 2;
try {
  status = spawnSync(process.execPath, [tmp, ...process.argv.slice(2)], { stdio: 'inherit' }).status ?? 2;
} finally {
  rmSync(tmp, { force: true });
}
process.exit(status);
