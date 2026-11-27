#!/usr/bin/env node
// Layout probe: settles on chapter frames and measures what the screenshot audit measured by eye, so
// each fix in docs/verification/layout/audit/response.md has a number behind it. It is a measuring
// tool, not a gate (verify-layout.mjs is the gate): it prints, it does not pass or fail.
//
// Usage:
//   node scripts/probe-layout.mjs --vp 1280x720,1366x657 --frames modules,dock,home [--base http://127.0.0.1:4321/]
//                                 [--shots DIR] [--log FILE]
//
// Frames: orbit, fleet, fleet-01, fleet-05, fleet-21, fleet-24, modules, dock, om-sep, sm-sep, reentry, home.
// Per frame it prints:
//   dCopy   px from the craft (hull boxes and solar wings) to the nearest line of the chapter's copy
//   dRuler  px from the craft to the altitude ruler's left edge, where they share a height
//   rcNav   px from the descent module's bottom to the nav track
//   share   the craft's width as a share of the screen width
//   globe   the planet's disc (centre, radius) where the chapter shows it
//   labels  the callouts on screen (text@x,y; P = on a plate)
// and on fleet frames:
//   fit     the card stack's scale (--fc-fit; 1 = full size) and its smallest rendered type in px
//   axis    px from the legend's ink down to the tallest tick, and from the shown years to the nearest tick
//   orbit   px from the visible orbit arcs (projected vertex by vertex, hidden ones skipped) to the
//           ship's name (its glyph ink) and to the big number (its two digit windows), the number's
//           distance to the planet's disc, and the arcs' outer radius from the planet's centre
// Needs the built site served at --base (npm run build && npm run preview).
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { buildFingerprint } from './lib/build-sha.mjs';

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = arg('base', 'http://127.0.0.1:4321/');
const VPS = arg('vp', '1440x900')
  .split(',')
  .map((s) => s.split('x').map(Number));
const F = { orbit: 0, fleet: 1.027, 'fleet-01': 1.073, 'fleet-05': 1.218, 'fleet-21': 1.8, 'fleet-24': 1.909, modules: 3, dock: 4, 'om-sep': 5, 'sm-sep': 6, reentry: 7, home: 8 };
const FRAMES = arg('frames', 'modules').split(',');
for (const f of FRAMES) if (!(f in F)) throw new Error(`unknown frame ${f}`);
const SHOTS = arg('shots', '');
const LOG = arg('log', '');
const SETTLE = Number(arg('settle', '2600'));
const CH = (n) => (n.startsWith('fleet') ? 'fleet' : n);

const out = (line) => {
  console.log(line);
  if (LOG) appendFileSync(LOG, `${line}\n`);
};
if (LOG) writeFileSync(LOG, '');
out(`# probe-layout · build ${buildFingerprint('dist').sha256} · ${new Date().toISOString()}`);
out(`# base ${BASE} · viewports ${VPS.map((v) => v.join('x')).join(',')} · frames ${FRAMES.join(',')}`);

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
for (const [W, H] of VPS) {
  const vp = `${W}x${H}`;
  if (SHOTS) mkdirSync(join(SHOTS, vp), { recursive: true });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 768, isMobile: W < 768 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
  await page.click('[data-choose="mute"]');
  await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 60000 });
  // past the opening reveal (main.ts marks the page settled 5.2 s after it is ready)
  await page.waitForTimeout(5600);
  for (const name of [...FRAMES].sort((a, b) => F[a] - F[b])) {
    await page.evaluate((f) => {
      const { hud, lenis } = window.__sz;
      const y = hud.yFor(f);
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
    }, F[name]);
    await page.waitForFunction((c) => window.__sz.hud.visible === c, CH(name), { timeout: 8000 }).catch(() => null);
    await page.waitForTimeout(SETTLE);
    const m = await page.evaluate((ch) => {
      const W = innerWidth;
      const H = innerHeight;
      const { twin } = window.__sz;
      const cam = twin.camera;
      const V = cam.position.constructor;
      const op = (el) => {
        let o = 1;
        for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
          o *= Number(cs.opacity);
        }
        return o;
      };
      // the copy's lines (text-node client rects of visible text)
      const ink = (root) => {
        const res = [];
        const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const rg = document.createRange();
        for (let n = tw.nextNode(); n; n = tw.nextNode()) {
          if (!n.nodeValue.trim() || op(n.parentElement) < 0.3) continue;
          rg.selectNodeContents(n);
          for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1) res.push({ x: r.left, y: r.top, w: r.width, h: r.height, t: n.nodeValue.trim().slice(0, 12), el: n.parentElement });
        }
        return res;
      };
      const roots = ch === 'fleet' ? [...document.querySelectorAll('.tw-fleet [data-fleet-phase][data-on], .tw-fleet [data-deck], .tw-axis')] : [...document.querySelectorAll(`.tw-hero[data-ch="${ch}"], .tw-ch[data-ch="${ch}"]`)];
      const copy = roots.flatMap(ink);
      const subj = twin.subjectRects(W, H);
      // the solar wings are not in subjectRects: the projected bounds of their meshes
      const wingBox = (root) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let p = root; p; p = p.parent) if (!p.visible) return null;
        root.traverse((o) => {
          if (!o.isMesh || !o.visible) return;
          const g = o.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          const b = g.boundingBox;
          for (let i = 0; i < 8; i++) {
            const v = new V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld).project(cam);
            const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
            x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
          }
        });
        return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0, kind: 'wing' } : null;
      };
      subj.push(...(twin.ship?.wings ?? []).map((wg) => wingBox(wg.root)).filter(Boolean));
      const body = subj.filter((s) => s.kind !== 'target');
      const dist = (a, b) => {
        const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0);
        const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
        if (dx === 0 && dy === 0) return -Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        return Math.hypot(dx, dy);
      };
      let dCopy = Infinity;
      let near = '';
      for (const s of body)
        for (const c of copy) {
          const d = dist(s, c);
          if (d < dCopy) {
            dCopy = d;
            near = `${s.kind}/${c.t}`;
          }
        }
      const altOn = document.querySelector('.tw-alt')?.hasAttribute('data-on');
      const rulerParts = altOn ? [...document.querySelectorAll('.tw-alt__h, .tw-alt__tick, .tw-alt__marker')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1) : [];
      const ruler = rulerParts.length ? { x: Math.min(...rulerParts.map((r) => r.left)), y: Math.min(...rulerParts.map((r) => r.top)), b: Math.max(...rulerParts.map((r) => r.bottom)) } : null;
      let dRuler = null;
      if (ruler) for (const s of body) if (s.y < ruler.b && s.y + s.h > ruler.y) dRuler = Math.min(dRuler ?? Infinity, ruler.x - (s.x + s.w));
      const navY = document.querySelector('.tw-nav__track').getBoundingClientRect().top;
      const ub = body.length ? { x: Math.min(...body.map((s) => s.x)), r: Math.max(...body.map((s) => s.x + s.w)) } : null;
      const rc = subj.find((s) => s.kind === 'rc');
      const globe = twin.projectGlobe(W, H);
      const labels = [...document.querySelectorAll('.tw-label, .tw-headtag')]
        .filter((e) => Number(getComputedStyle(e).opacity) > 0.5)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return `${e.textContent.trim().slice(0, 8)}@${Math.round(r.x)},${Math.round(r.y)}${e.hasAttribute('data-plate') ? 'P' : ''}`;
        });
      const res = {
        dCopy: Number.isFinite(dCopy) ? Math.round(dCopy) : null,
        near,
        dRuler: dRuler === null ? null : Math.round(dRuler),
        rcNav: rc ? Math.round(navY - (rc.y + rc.h)) : null,
        share: ub ? +((ub.r - ub.x) / W).toFixed(2) : null,
        globe: globe ? `${Math.round(globe.x)},${Math.round(globe.y)} r${Math.round(globe.r)} (⌀${Math.round(2 * globe.r)})` : null,
        labels,
      };
      if (ch === 'fleet') {
        // the card stack: its scale and its smallest rendered type
        const cards = document.querySelector('.tw-cards');
        const fit = parseFloat(cards?.style.getPropertyValue('--fc-fit') || '1');
        const card = [...document.querySelectorAll('.fc')].find((c) => Number(getComputedStyle(c).opacity) > 0.5);
        let minPx = null;
        let minT = '';
        if (card) {
          const tw = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let n = tw.nextNode(); n; n = tw.nextNode()) {
            if (!n.nodeValue.trim()) continue;
            const px = parseFloat(getComputedStyle(n.parentElement).fontSize) * fit;
            if (minPx === null || px < minPx) {
              minPx = px;
              minT = n.nodeValue.trim().slice(0, 6);
            }
          }
        }
        res.fit = `${fit} min ${minPx === null ? '-' : `${minPx.toFixed(1)}px (${minT})`}`;
        // the time axis: the legend's ink to the tallest tick above the rule (A-02), and the shown years
        // to the nearest tick (the current one stands 2.2× tall)
        const ticks = [...document.querySelectorAll('.tw-axis i')].map((t) => t.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
        const legend = document.querySelector('.tw-legend');
        const legendInk = legend && op(legend) > 0.3 ? ink(legend) : [];
        const years = [...document.querySelectorAll('.tw-axis__year')].filter((y) => op(y) > 0.3).flatMap(ink);
        const boxGap = (a, r) => Math.hypot(Math.max(r.left - (a.x + a.w), a.x - r.right, 0), Math.max(r.top - (a.y + a.h), a.y - r.bottom, 0));
        const legendGap = legendInk.length && ticks.length ? Math.round(Math.min(...ticks.map((r) => r.top)) - Math.max(...legendInk.map((b) => b.y + b.h))) : null;
        const yearGap = years.length && ticks.length ? Math.round(Math.min(...years.flatMap((b) => ticks.map((r) => boxGap(b, r))))) : null;
        res.axis = `legend↔ticks ${legendGap ?? '-'} · years↔ticks ${yearGap ?? '-'} (${years.map((b) => b.t).join(' ')})`;
        // the orbit arcs: visible vertices (drawn part, alpha ≥ 0.04, not behind the planet)
        const C = twin.earth.group.position;
        const fleet = twin.earth.group.children.find((o) => o.name === 'Fleet');
        const pts = [];
        const hidden = (p) => {
          const o = cam.position;
          const d = p.clone().sub(o);
          const L = d.length();
          d.divideScalar(L);
          const oc = o.clone().sub(C);
          const b = oc.dot(d);
          const disc = b * b - (oc.lengthSq() - 400 * 400);
          if (disc < 0) return false;
          const t = -b - Math.sqrt(disc);
          return t > 0 && t < L - 1;
        };
        const proj = (v) => {
          const p = v.clone().project(cam);
          return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H };
        };
        if (fleet?.visible)
          for (const o of fleet.children) {
            if (!o.isLine || !o.material.uniforms) continue;
            const u = o.material.uniforms;
            if (u.uAlpha.value < 0.01 || u.uDraw.value <= 0) continue;
            const pos = o.geometry.attributes.position;
            const at = o.geometry.attributes.aT;
            for (let i = 0; i < pos.count; i++) {
              const dd = (((u.uHead.value - at.getX(i) + 1) % 1) + 1) % 1;
              if (dd > u.uDraw.value) continue;
              const a = u.uAlpha.value * (u.uBase.value + (1 - u.uBase.value) * Math.exp(-dd / Math.max(u.uTail.value, 1e-3)));
              if (a < 0.04) continue;
              const wv = new V(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld);
              if (!hidden(wv)) pts.push(proj(wv));
            }
          }
        if (pts.length) {
          const c0 = proj(C.clone());
          const boxD = (p, b) => Math.hypot(Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), Math.max(b.y - p.y, 0, p.y - (b.y + b.h)));
          // what the reader sees, not the element boxes (in portrait the card and the number's row span
          // the full width, under the planet): the name's glyph ink, line by line, and the number's two
          // digit windows (1 em tall, one digit wide each)
          const nameEl = card?.querySelector('.fc__name');
          const nameInk = nameEl ? ink(nameEl) : [];
          const odo = document.querySelector('.tw-odo[data-on]');
          const odoInk = odo && op(odo) > 0.3 ? [...odo.querySelectorAll('.tw-odo__w')].map((w) => w.getBoundingClientRect()).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height })) : [];
          const minD = (rs) => (rs.length ? Math.round(Math.min(...rs.flatMap((b) => pts.map((p) => boxD(p, b))))) : null);
          const gEdge = (rs) => (rs.length && globe ? Math.round(Math.max(0, Math.min(...rs.map((b) => Math.hypot(Math.max(b.x - globe.x, 0, globe.x - (b.x + b.w)), Math.max(b.y - globe.y, 0, globe.y - (b.y + b.h))) - globe.r)))) : null);
          res.orbit = `arcR ${Math.round(Math.max(...pts.map((p) => Math.hypot(p.x - c0.x, p.y - c0.y))))} · name↔arc ${minD(nameInk) ?? '-'} · number↔arc ${minD(odoInk) ?? '-'} · number↔globe ${gEdge(odoInk) ?? '-'}`;
        }
      }
      return res;
    }, CH(name));
    if (SHOTS) await page.screenshot({ path: join(SHOTS, vp, `${name}.png`) });
    out(`${vp.padEnd(10)}${name.padEnd(9)} dCopy ${m.dCopy ?? '-'}${m.near ? ` (${m.near})` : ''} · dRuler ${m.dRuler ?? '-'} · rcNav ${m.rcNav ?? '-'} · share ${m.share ?? '-'} · globe ${m.globe ?? '-'}`);
    if (m.fit) out(`${''.padEnd(19)}cards fit ${m.fit}`);
    if (m.axis) out(`${''.padEnd(19)}axis ${m.axis}`);
    if (m.orbit) out(`${''.padEnd(19)}orbit ${m.orbit}`);
    if (m.labels.length) out(`${''.padEnd(19)}labels ${m.labels.join('  ')}`);
  }
  if (errors.length) out(`${vp} page errors: ${errors.join(' | ')}`);
  await page.close();
}
await browser.close();
