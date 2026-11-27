// Check the inspection hold (__sz.hold) on the build the preview serves: once held, every callout
// (the orbit head's and the 3D-anchored ones) must be fully in (opacity 1) or out (0), never half-faded.
// Visits every snap stop the layout gate visits and holds at 0.2, 0.7, 1.3, 2.2 and 3.4 s after arriving
// (3.4 s is when the gate itself holds and measures contrast).
// usage: node scripts/check-hold.mjs <WxH>   (repository root, npm run preview on 4321) prints one line per half-faded callout and a summary; exit 1 if any
import { chromium } from '@playwright/test';
import { snapFs, TWIN_KEYS } from '../src/three/twin-keys.ts';

const [W, H] = (process.argv[2] ?? '1280x720').split('x').map(Number);
const BASE = 'http://127.0.0.1:4321/';
const DELAYS = [200, 700, 1300, 2200, 3400];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 768, isMobile: W < 768 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
await page.click('[data-choose="mute"]');
await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 60000 });
await page.waitForTimeout(5600);
const index = await page.evaluate(() => (document.querySelector('script[type="module"]')?.getAttribute('src') ?? '').split('/').pop());
console.log(`# hold-check ${W}x${H} · ${BASE} · entry script ${index} · holds at ${DELAYS.join(', ')} ms after each of ${snapFs().length} snap stops`);

const read = () =>
  page.evaluate(() =>
    [document.querySelector('[data-head]'), ...document.querySelectorAll('[data-anchor]')].map((el) => ({
      txt: el.textContent.replace(/\s+/g, ' ').trim().slice(0, 14),
      o: el.style.opacity === '' ? 1 : Number(el.style.opacity),
    })),
  );
let holds = 0;
let shown = 0;
const mid = [];
for (const [k, f] of snapFs().entries()) {
  await page.evaluate((f) => {
    const { hud, lenis } = window.__sz;
    const y = hud.yFor(f);
    if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo(0, y);
  }, f);
  const t0 = Date.now();
  for (const ms of DELAYS) {
    const wait = ms - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    await page.evaluate(() => window.__sz.hold(true));
    await page.waitForTimeout(80);
    const r = await read();
    await page.evaluate(() => window.__sz.hold(false));
    holds++;
    for (const x of r) {
      if (x.o > 0.001) shown++;
      if (x.o > 0.001 && x.o < 0.999) {
        mid.push({ k, chapter: TWIN_KEYS[Math.round(f)].chapter, ms, ...x });
        console.log(`half-faded  snap ${k} (${TWIN_KEYS[Math.round(f)].chapter}) +${ms} ms  「${x.txt}」 opacity ${x.o.toFixed(2)}`);
      }
    }
  }
}
await browser.close();
console.log(`${W}x${H}: ${holds} holds · ${shown} callouts on screen while held · ${mid.length} half-faded · ${errors.length} page errors`);
process.exit(mid.length || errors.length ? 1 : 0);
