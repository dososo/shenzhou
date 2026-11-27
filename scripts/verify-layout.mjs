#!/usr/bin/env node
// Layout verification: no line of visible text ever sits on another, nothing on the stage is cut by
// its edge, and the settled copy meets WCAG contrast, at any moment of the tour.
//
// Usage:
//   node scripts/verify-layout.mjs [--base http://127.0.0.1:4321/] [--out docs/verification/layout]
//                                  [--viewports 1440x900,1280x720] [--passes stops,wheel,back]
//                                  [--no-shots] [--no-contrast]
//
// Needs the built site served at --base (npm run build && npm run preview).
//
// For each viewport it walks the story three ways and samples the page many times while the
// enter / exit transitions run:
//   stops  every snap point in order, sampled 60 ms … 3.4 s after arriving (catches cross-fades)
//   wheel  real mouse-wheel bursts through the whole page (Lenis smoothing and snapping included)
//   back   the snap points in reverse (the fleet cards enter from above when scrolling up)
// A sample collects one box per rendered line of every visible text node (opacity product over the
// ancestors, visibility, overflow clipping) shrunk to the glyph ink band, and reports every pair of
// lines from different elements whose ink boxes intersect. A clash is an overlap of ≥ 10 % of the
// smaller line while both lines are at least 25 % opaque; a fainter overlap is a ghost (a cross-fade
// remnant). Both must be zero.
//
// Marks on text: the time axis' marks (its ticks and its rule) reaching into a line's ink box, in the
// same samples. Text only meets text in the clash check, so a tick up into a caption (the screenshot
// audit's A-02) or the current flight's 2.2× tick through an end year (the phone axis, found on the
// storyboard) passed it unseen. A mark counts at its element opacity × its colour's alpha; when both the
// mark and the line are at least 25 % opaque it fails, a fainter meeting is only listed.
//
// Cut: a line of the story stage (position: sticky, one screen tall) whose ink band reaches past the
// stage's edge while the whole stage is on screen. A line is first clipped by its ancestors inside the
// stage (a window such as the odometer wheel hides its neighbours on purpose); what is left must be
// at least max(2 px, 0.15 em) tall to count as a line at all. Text of the page below the story
// scrolls off the screen normally and is not counted.
//
// Contrast (WCAG 2.2 SC 1.4.3, https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html):
// at every snap stop, once settled, the scene and the HUD are held on one frame (__sz.hold), every
// glyph is made transparent (text shadows, chips and scrims stay) and the screen is captured. For each stage line at least 12 % opaque (a fainter one is not
// meant to be read; a dimmed one still is) the background is the pixel at the 95th
// luminance percentile under its ink box (the bright end: the copy is light on dark); the text colour
// is composited over it with its alpha × opacity, and the ratio must reach 4.5:1, or 3:1 for large
// text (≥ 24 px, or ≥ 18.66 px at weight ≥ 700). Ratios are truncated, never rounded up.
//
// Labels on the craft: on the same held frame, every visible label box (the leader-line labels and the
// fleet's orbit-head callout) against the screen boxes of what the camera looks at (__sz.twin.
// subjectRects: each module's hull, the station's docking end, the canopy). A label covering 2 % or
// more of the smaller of the two boxes fails, unless the box is the station: that is drawn as a
// see-through wireframe, so a label over it hides nothing solid and is only listed. A box the scene
// reports without a kind counts as solid.
//
// Copy latency: at every stop, the time from arriving to that stop's chapter copy being on screen
// (hud.visible equal to the chapter of the stop), which the HUD holds back while the camera travels.
//
// Writes results.json (schema_version 2, bound to the SHA-256 of the built HTML / CSS / JS),
// evidence/layout.log and one screenshot per distinct finding; exit code 1 on any clash, ghost,
// cut, contrast failure, label on the craft or page error.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { snapFs, TWIN_KEYS } from '../src/three/twin-keys.ts';
import { buildFingerprint } from './lib/build-sha.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const BASE = arg('base', 'http://127.0.0.1:4321/');
const OUT = arg('out', 'docs/verification/layout');
// 390x844 is an iPhone 12–14 screen; 390x664 is the page Safari leaves of it (Playwright's device table)
const VIEWPORTS = arg('viewports', '1440x900,1920x1080,1280x720,2560x1440,1366x657,768x1024,390x844,390x664')
  .split(',')
  .map((s) => s.split('x').map(Number));
const PASSES = arg('passes', 'stops,wheel,back').split(',');
const SHOTS = !process.argv.includes('--no-shots');
const CONTRAST = !process.argv.includes('--no-contrast');
const STOP_SAMPLES_MS = [60, 180, 320, 500, 800, 1300, 2200, 3400];
const BACK_SAMPLES_MS = [80, 240, 520, 1000];
const CLASH_RATIO = 0.1;
const CLASH_OPACITY = 0.25;
const GHOST_OPACITY = 0.12;
const CONTRAST_MIN = { normal: 4.5, large: 3 };
const CONTRAST_PCT = 0.95;
/** a line at least this opaque on a settled frame is meant to be read, so it is held to the contrast
 *  minimum (a dimmed time axis at 0.4 once slipped past a 0.5 cut-off: screenshot audit A-01) */
const CONTRAST_OPACITY = GHOST_OPACITY;
/** a label may not cover this share of the smaller of its box and a craft part's box */
const CRAFT_SHARE = 0.02;
/** drawn see-through (the station's wireframe): a label over it hides nothing solid and is only listed */
const CRAFT_SEE_THROUGH = new Set(['target']);
/** the marks that may not reach into text: the time axis' ticks and its rule */
const MARKS = '.tw-axis i, .tw-axis__line';

const writeAtomic = (path, data) => {
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
};

mkdirSync(join(OUT, 'evidence', 'shots'), { recursive: true });
const logLines = [];
const log = (s) => {
  logLines.push(s);
  console.log(s);
};

// the build the evidence is bound to
const { sha256: buildSha, built } = buildFingerprint('dist');
log(`build ${buildSha} (${built.length} html/css/js files under dist/)`);

/**
 * In-page: every visible text line (ink box, opacity, colour, size). Shared by the overlap sampler
 * and the contrast pass. `minOpacity` drops fainter lines.
 */
const LINES = (minOpacity) => {
  const vw = innerWidth;
  const vh = innerHeight;
  const cs = new Map();
  const style = (el) => {
    let s = cs.get(el);
    if (!s) cs.set(el, (s = getComputedStyle(el)));
    return s;
  };
  const opacity = (el) => {
    let o = 1;
    for (let q = el; q && q.nodeType === 1; q = q.parentElement) {
      const s = style(q);
      if (s.display === 'none' || s.visibility === 'hidden') return 0;
      o *= Number(s.opacity);
      if (o < 0.02) return 0;
    }
    return o;
  };
  // clipping rectangle of the text's own element and its ancestors below `stop` (all of them when null),
  // within the viewport or not. The element's own overflow counts: a label kept for screen readers only
  // (1 × 1 px, overflow hidden, as the phone nav's chapter numbers are) paints nothing, and was once
  // taken for a line over the chapter name next to it
  const clip = (el, stop, screen) => {
    let r = screen ? { l: 0, t: 0, r: vw, b: vh } : { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
    for (let q = el; q && q !== document.documentElement && q !== stop; q = q.parentElement) {
      const s = style(q);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.contain.includes('paint')) {
        const b = q.getBoundingClientRect();
        r = { l: Math.max(r.l, b.left), t: Math.max(r.t, b.top), r: Math.min(r.r, b.right), b: Math.min(r.b, b.bottom) };
      }
    }
    return r;
  };
  const label = (el) => {
    const c = typeof el.className === 'string' ? el.className.split(/\s+/).find((x) => x && !x.startsWith('astro-')) : '';
    const host = el.closest('[class]');
    const hc = host && typeof host.className === 'string' ? host.className.split(/\s+/)[0] : '';
    return `${el.tagName.toLowerCase()}${c ? '.' + c : hc ? ' in .' + hc : ''}`;
  };
  const rgba = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return [255, 255, 255, 1];
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const out = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = tw.nextNode(); t; t = tw.nextNode()) {
    const txt = t.textContent.replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    const el = t.parentElement;
    if (!el || el.closest('script,style,noscript,template,svg defs')) continue;
    // a closed <details> lays its content out but never paints it (content-visibility: hidden)
    const shut = el.closest('details:not([open])');
    if (shut && !el.closest('summary')) continue;
    if (el.checkVisibility && !el.checkVisibility({ contentVisibilityAuto: true })) continue;
    const o = opacity(el);
    if (o < minOpacity) continue;
    const stage = el.closest('[data-stage]');
    const c = clip(el, null, true);
    const a = clip(el, stage, false);
    const s = style(el);
    const fs = parseFloat(s.fontSize) || 16;
    const fw = Number(s.fontWeight) || 400;
    const col = rgba(s.color);
    const band = Math.max(2, 0.15 * fs);
    const rg = document.createRange();
    rg.selectNodeContents(t);
    for (const b of rg.getClientRects()) {
      // ink band: drop the ascent / descent padding of the content area (about 0.18 em each side)
      const pad = Math.min(0.18 * fs, (b.height - 2) / 2);
      // what the ancestors inside the stage leave of it: the line as an endless screen would show it
      const v = { l: Math.max(b.left, a.l), r: Math.min(b.right, a.r), t: Math.max(b.top + pad, a.t), b: Math.min(b.bottom - pad, a.b) };
      if (v.r - v.l < 2 || v.b - v.t < band) continue;
      // what the screen shows of it
      const l = Math.max(v.l, c.l);
      const r = Math.min(v.r, c.r);
      const tp = Math.max(v.t, c.t);
      const bt = Math.min(v.b, c.b);
      if (r - l <= 0.5 || bt - tp <= 0.5) continue;
      out.push({
        el,
        name: label(el),
        stage: !!stage,
        txt: txt.slice(0, 40),
        o: Math.round(o * 100) / 100,
        // a readable piece on screen (overlaps and contrast); a thinner one still counts as cut
        on: r - l >= 2 && bt - tp >= band,
        l,
        r,
        t: tp,
        b: bt,
        vis: v,
        rgb: col.slice(0, 3),
        alpha: col[3] * o,
        large: fs >= 24 || (fs >= 18.66 && fw >= 700),
        fs,
      });
    }
  }
  return out;
};

/** In-page sampler: overlaps between lines of different elements, marks reaching into lines, and stage
 *  lines cut by its edge. */
const SAMPLE = ({ LINES_SRC, ratioMin, ghostOpacity, marksSel }) => {
  const all = new Function(`return (${LINES_SRC})`)()(ghostOpacity);
  const lines = all.filter((L) => L.on);
  const vw = innerWidth;
  const vh = innerHeight;
  // marks: element opacity (ancestors included) × the alpha of the colour they are drawn in
  const marks = [];
  for (const m of document.querySelectorAll(marksSel)) {
    let o = 1;
    for (let q = m; q && q.nodeType === 1 && o > 0; q = q.parentElement) {
      const s = getComputedStyle(q);
      o = s.display === 'none' || s.visibility === 'hidden' ? 0 : o * Number(s.opacity);
    }
    const bg = getComputedStyle(m).backgroundColor.match(/rgba?\(([^)]+)\)/);
    const p = bg ? bg[1].split(/[\s,/]+/).filter(Boolean).map(Number) : [];
    o *= p.length > 3 ? p[3] : bg ? 1 : 0;
    if (o < ghostOpacity) continue;
    const r = m.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    for (const L of lines) {
      const ix = Math.min(L.r, r.right) - Math.max(L.l, r.left);
      const iy = Math.min(L.b, r.bottom) - Math.max(L.t, r.top);
      if (ix <= 0.5 || iy <= 0.5) continue;
      marks.push({
        mark: m.tagName === 'I' ? 'tick' : 'rule',
        o: Math.round(Math.min(o, L.o) * 100) / 100,
        txt: L.txt,
        el: L.name,
        box: [Math.round(L.l), Math.round(L.t), Math.round(L.r), Math.round(L.b)],
        at: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
      });
    }
  }
  const overlaps = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i];
      const b = lines[j];
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ix = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const iy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (ix <= 1 || iy <= 1) continue;
      const ratio = (ix * iy) / Math.min((a.r - a.l) * (a.b - a.t), (b.r - b.l) * (b.b - b.t));
      if (ratio < ratioMin) continue;
      overlaps.push({
        ratio: Math.round(ratio * 100) / 100,
        a: { txt: a.txt, el: a.name, o: a.o, box: [Math.round(a.l), Math.round(a.t), Math.round(a.r), Math.round(a.b)] },
        b: { txt: b.txt, el: b.name, o: b.o, box: [Math.round(b.l), Math.round(b.t), Math.round(b.r), Math.round(b.b)] },
      });
    }
  }
  // stage text cut by the stage edge, only while the whole stage is on screen
  const st = document.querySelector('[data-stage]')?.getBoundingClientRect();
  const stageIn = st && st.top >= -1 && st.bottom <= vh + 1 && st.left >= -1 && st.right <= vw + 1;
  const cut = !stageIn
    ? []
    : all
        .filter((L) => L.stage && L.o >= 0.25 && (L.vis.l < st.left - 1 || L.vis.r > st.right + 1 || L.vis.t < st.top - 1 || L.vis.b > st.bottom + 1))
        .map((L) => ({ txt: L.txt, el: L.name, o: L.o, box: [Math.round(L.vis.l), Math.round(L.vis.t), Math.round(L.vis.r), Math.round(L.vis.b)] }));
  const tw2 = document.getElementById('twin');
  return {
    y: Math.round(scrollY),
    chapter: tw2?.dataset.chapter ?? '',
    phase: tw2?.dataset.phase ?? '',
    visible: window.__sz?.hud?.visible ?? '',
    lines: lines.length,
    overlaps,
    marks,
    cut,
  };
};

/** In-page: the settled stage lines whose contrast is measured (opaque enough to be read as copy). */
const COLLECT = ({ LINES_SRC, minOpacity }) =>
  new Function(`return (${LINES_SRC})`)()(minOpacity)
    .filter((L) => L.stage && L.on)
    .map(({ el, vis, on, ...L }) => ({ ...L, box: [Math.floor(L.l), Math.floor(L.t), Math.ceil(L.r), Math.ceil(L.b)] }));

// every glyph transparent; shadows, chips, scrims and the 3D frame stay
// the labels over the craft on this frame (page context)
const CRAFT = () => {
  const subj = window.__sz.twin.subjectRects(innerWidth, innerHeight);
  const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const out = [];
  for (const el of document.querySelectorAll('.tw-label, [data-head]')) {
    let o = 1;
    for (let e = el; e && o > 0; e = e.parentElement) {
      const cs = getComputedStyle(e);
      o = cs.display === 'none' || cs.visibility === 'hidden' ? 0 : o * Number(cs.opacity);
    }
    const r = el.getBoundingClientRect();
    if (o < 0.25 || r.width < 1 || r.height < 1) continue;
    const b = { x: r.left, y: r.top, w: r.width, h: r.height };
    for (const z of subj) {
      const a = ov(b, z);
      if (a <= 0) continue;
      const txt = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 16);
      out.push({ txt, kind: z.kind ?? 'unknown', area: Math.round(a), share: Math.round((a / Math.min(b.w * b.h, z.w * z.h)) * 1000) / 1000, box: [b.x, b.y, b.w, b.h].map(Math.round), subject: [z.x, z.y, z.w, z.h].map(Math.round) });
    }
  }
  return out;
};
const HIDE_TEXT = `*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important; }`;

const lin = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const trunc2 = (x) => Math.floor(x * 100) / 100;

/** Contrast of each collected line against the captured background (text hidden). */
const measureContrast = async (png, lines) => {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  return lines.map((L) => {
    const [x0, y0, x1, y1] = [Math.max(0, L.box[0]), Math.max(0, L.box[1]), Math.min(W, L.box[2]), Math.min(H, L.box[3])];
    const px = [];
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * C;
        px.push([lum(data[i], data[i + 1], data[i + 2]), i]);
      }
    if (!px.length) return null;
    px.sort((a, b) => a[0] - b[0]);
    const [bgL, i] = px[Math.min(px.length - 1, Math.floor(px.length * CONTRAST_PCT))];
    const bg = [data[i], data[i + 1], data[i + 2]];
    const fg = bg.map((v, k) => v + (L.rgb[k] - v) * L.alpha);
    const fgL = lum(...fg);
    const ratio = (Math.max(fgL, bgL) + 0.05) / (Math.min(fgL, bgL) + 0.05);
    const min = L.large ? CONTRAST_MIN.large : CONTRAST_MIN.normal;
    return { txt: L.txt, el: L.name, fs: L.fs, large: L.large, alpha: Math.round(L.alpha * 100) / 100, bg: bg.map(Math.round), ratio: trunc2(ratio), min, pass: ratio >= min, box: L.box };
  }).filter(Boolean);
};

const results = {
  schema_version: 2,
  inputs: { base: BASE, build_sha256: buildSha, built },
  thresholds: { clash_ratio: CLASH_RATIO, clash_opacity: CLASH_OPACITY, ghost_opacity: GHOST_OPACITY, contrast_min: CONTRAST_MIN, contrast_background_percentile: CONTRAST_PCT, contrast_min_opacity: CONTRAST_OPACITY, craft_share: CRAFT_SHARE, craft_see_through: [...CRAFT_SEE_THROUGH], marks: MARKS, mark_opacity: CLASH_OPACITY },
  sources: { contrast: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html' },
  viewports: [],
};
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const LINES_SRC = LINES.toString();

for (const [W, H] of VIEWPORTS) {
  const vp = `${W}x${H}`;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 768, isMobile: W < 768 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
  await page.click('[data-choose="mute"]');
  await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 60000 });
  await page.waitForTimeout(5600);

  const V = { viewport: vp, samples: 0, clashes: [], ghosts: [], marks: [], cut: [], contrast: { lines: 0, worst: [], fails: [] }, on_craft: [], copy_ms: [], errors };
  const seen = new Set();
  const shot = async (name) => {
    if (!SHOTS) return undefined;
    const file = join(OUT, 'evidence', 'shots', `${vp}-${name}.png`);
    await page.screenshot({ path: file });
    return file;
  };
  const record = async (pass, where, t) => {
    const s = await page.evaluate(SAMPLE, { LINES_SRC, ratioMin: 0.02, ghostOpacity: GHOST_OPACITY, marksSel: MARKS });
    V.samples++;
    for (const m of s.marks) {
      const fail = m.o >= CLASH_OPACITY;
      const key = `${m.mark}|${m.el}|${m.txt}`;
      const dup = V.marks.find((x) => x.key === key);
      if (dup) {
        dup.count++;
        if (fail && !dup.fail) {
          Object.assign(dup, { fail, pass, where, t_ms: t, y: s.y, chapter: s.chapter, ...m });
          dup.shot = await shot(`mark-${String(V.marks.filter((x) => x.fail).length).padStart(2, '0')}`);
        }
        continue;
      }
      const rec = { key, count: 1, fail, pass, where, t_ms: t, y: s.y, chapter: s.chapter, ...m };
      if (fail) rec.shot = await shot(`mark-${String(V.marks.filter((x) => x.fail).length + 1).padStart(2, '0')}`);
      V.marks.push(rec);
    }
    for (const o of s.overlaps) {
      if (o.ratio < CLASH_RATIO) continue;
      const strong = Math.min(o.a.o, o.b.o) >= CLASH_OPACITY;
      const key = `${strong ? 'C' : 'G'}|${o.a.el}|${o.a.txt}|${o.b.el}|${o.b.txt}`;
      const list = strong ? V.clashes : V.ghosts;
      const dup = list.find((x) => x.key === key);
      if (dup) {
        dup.count++;
        dup.max_ratio = Math.max(dup.max_ratio, o.ratio);
        continue;
      }
      const rec = { key, count: 1, max_ratio: o.ratio, pass, where, t_ms: t, y: s.y, chapter: s.chapter, phase: s.phase, ...o };
      if (!seen.has(key)) {
        seen.add(key);
        rec.shot = await shot(`${strong ? 'clash' : 'ghost'}-${String(list.length + 1).padStart(2, '0')}`);
      }
      list.push(rec);
    }
    for (const c of s.cut) {
      const key = `${c.el}|${c.txt}`;
      if (V.cut.find((x) => x.key === key)) continue;
      const rec = { key, pass, where, t_ms: t, chapter: s.chapter, ...c };
      rec.shot = await shot(`cut-${String(V.cut.length + 1).padStart(2, '0')}`);
      V.cut.push(rec);
    }
    return s;
  };
  const scrollToF = (f) =>
    page.evaluate((f) => {
      const { hud, lenis } = window.__sz;
      const y = hud.yFor(f);
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo(0, y);
    }, f);
  const timed = async (pass, where, marks) => {
    const t0 = Date.now();
    for (const ms of marks) {
      const wait = ms - (Date.now() - t0);
      if (wait > 0) await page.waitForTimeout(wait);
      await record(pass, where, Date.now() - t0);
    }
  };
  // time until the chapter copy is on screen after a jump (the HUD waits for the camera)
  const copyLatency = (expect) =>
    page.evaluate(
      (expect) =>
        new Promise((res) => {
          const t0 = performance.now();
          const tick = () => {
            const v = window.__sz.hud.visible;
            if (v === expect) res({ ms: Math.round(performance.now() - t0), visible: v });
            else if (performance.now() - t0 > 6000) res({ ms: -1, visible: v });
            else requestAnimationFrame(tick);
          };
          tick();
        }),
      expect,
    );
  const contrastAt = async (where) => {
    // one still frame: the scene and the HUD stop, transitions in flight finish
    await page.evaluate(() => window.__sz.hold?.(true));
    await page.waitForTimeout(400);
    const lines = await page.evaluate(COLLECT, { LINES_SRC, minOpacity: CONTRAST_OPACITY });
    for (const c of await page.evaluate(CRAFT)) {
      const key = `${c.txt}|${c.kind}`;
      const was = V.on_craft.find((x) => x.key === key);
      if (!was) V.on_craft.push({ key, where, ...c });
      else if (c.share > was.share) Object.assign(was, { where, ...c });
    }
    // the frame as a reader sees it, kept as evidence if a line fails
    const read = SHOTS ? await page.screenshot({ type: 'png' }) : null;
    const style = await page.addStyleTag({ content: HIDE_TEXT });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const png = await page.screenshot({ type: 'png' });
    await style.evaluate((n) => n.remove());
    await page.evaluate(() => window.__sz.hold?.(false));
    const out = await measureContrast(png, lines);
    V.contrast.lines += out.length;
    let shotFile;
    for (const c of out) {
      const key = `${c.el}|${c.txt}`;
      const w = V.contrast.worst.find((x) => x.key === key);
      if (!w) V.contrast.worst.push({ key, where, ...c });
      else if (c.ratio < w.ratio) Object.assign(w, { where, ...c });
      if (!c.pass && !V.contrast.fails.find((x) => x.key === key)) {
        if (!shotFile && read) {
          const name = `${vp}-contrast-${String(V.contrast.fails.length + 1).padStart(2, '0')}`;
          shotFile = join(OUT, 'evidence', 'shots', `${name}.png`);
          writeFileSync(shotFile, read);
          writeFileSync(join(OUT, 'evidence', 'shots', `${name}-bg.png`), png);
        }
        V.contrast.fails.push({ key, where, shot: shotFile, ...c });
      }
    }
  };

  const fs = snapFs();
  if (PASSES.includes('stops')) {
    for (const [k, f] of fs.entries()) {
      await scrollToF(f);
      const lat = copyLatency(TWIN_KEYS[Math.round(f)].chapter);
      await timed('stops', `snap ${k} (f ${f.toFixed(3)})`, STOP_SAMPLES_MS);
      V.copy_ms.push({ stop: k, f: Math.round(f * 1000) / 1000, ...(await lat) });
      if (CONTRAST) await contrastAt(`snap ${k} (f ${f.toFixed(3)})`);
    }
    // the sources and credits after the story
    await page.evaluate(() => window.__sz.lenis?.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true }));
    await timed('stops', 'page end', [200, 900]);
  }
  if (PASSES.includes('back')) {
    for (let k = fs.length - 1; k >= 0; k--) {
      await scrollToF(fs[k]);
      await timed('back', `snap ${k} (f ${fs[k].toFixed(3)})`, BACK_SAMPLES_MS);
    }
  }
  if (PASSES.includes('wheel')) {
    await scrollToF(0);
    await page.waitForTimeout(1500);
    await page.mouse.move(W / 2, H / 2);
    const maxY = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    let lastY = -1;
    let still = 0;
    let notches = 4;
    for (let burst = 0; burst < 600; burst++) {
      // a visitor who meets resistance (snapping back) scrolls harder
      for (let n = 0; n < notches; n++) {
        await page.mouse.wheel(0, 100);
        await page.waitForTimeout(40);
      }
      for (let s = 0; s < 8; s++) {
        await page.waitForTimeout(110);
        await record('wheel', `burst ${burst}`, s * 110);
      }
      const y = await page.evaluate(() => scrollY);
      if (y >= maxY - 2) break;
      if (Math.abs(y - lastY) < 1) {
        still++;
        notches = Math.min(16, notches + 4);
        if (still === 1) V.stuck = (V.stuck ?? []).concat([{ y: Math.round(y), burst }]);
      } else {
        still = 0;
        notches = 4;
      }
      if (still > 4) break;
      lastY = y;
    }
  }
  await page.close();

  for (const c of V.on_craft) c.fail = !CRAFT_SEE_THROUGH.has(c.kind) && c.share >= CRAFT_SHARE;
  V.contrast.worst.sort((a, b) => a.ratio / a.min - b.ratio / b.min);
  V.contrast.worst = V.contrast.worst.slice(0, 12);
  results.viewports.push(V);
  const lat = V.copy_ms.filter((c) => c.ms > 0).map((c) => c.ms);
  if (V.stuck?.length) log(`  wheel pass met resistance at y ${V.stuck.map((s) => s.y).join(', ')}`);
  log(
    `\n== ${vp}: ${V.samples} samples · ${V.clashes.length} clashes · ${V.ghosts.length} ghosts · ${V.marks.filter((m) => m.fail).length} axis marks on text · ${V.cut.length} cut · contrast ${V.contrast.fails.length} fails / ${V.contrast.lines} lines · ${V.on_craft.filter((c) => c.fail).length} labels on the craft · ${errors.length} page errors` +
      (lat.length ? ` · copy after ${Math.min(...lat)}–${Math.max(...lat)} ms (median ${lat.sort((a, b) => a - b)[lat.length >> 1]})` : ''),
  );
  for (const c of V.clashes)
    log(`  CLASH ${String(Math.round(c.max_ratio * 100)).padStart(3)}% ×${c.count}  [${c.pass} ${c.where} +${c.t_ms}ms ${c.chapter}${c.phase ? '/' + c.phase : ''}]  「${c.a.txt}」 ${c.a.el} (${c.a.o})  ⟂  「${c.b.txt}」 ${c.b.el} (${c.b.o})${c.shot ? '  → ' + c.shot : ''}`);
  for (const c of V.ghosts)
    log(`  GHOST ${String(Math.round(c.max_ratio * 100)).padStart(3)}% ×${c.count}  [${c.pass} ${c.where} +${c.t_ms}ms ${c.chapter}]  「${c.a.txt}」 ${c.a.el} (${c.a.o})  ⟂  「${c.b.txt}」 ${c.b.el} (${c.b.o})${c.shot ? '  → ' + c.shot : ''}`);
  for (const m of V.marks) log(`  ${m.fail ? 'MARK ' : 'mark '} ${m.mark} ×${m.count}  [${m.pass} ${m.where} +${m.t_ms}ms ${m.chapter}]  「${m.txt}」 ${m.el} (${m.o}) box ${m.box.join(',')} · ${m.mark} ${m.at.join(',')}${m.shot ? '  → ' + m.shot : ''}`);
  for (const c of V.cut) log(`  CUT   [${c.pass} ${c.where} ${c.chapter}]  「${c.txt}」 ${c.el} box ${c.box.join(',')}${c.shot ? '  → ' + c.shot : ''}`);
  for (const c of V.contrast.fails) log(`  LOW   ${c.ratio.toFixed(2)} < ${c.min}  [${c.where}]  「${c.txt}」 ${c.el} ${c.fs}px α${c.alpha} on rgb(${c.bg.join(',')})${c.shot ? '  → ' + c.shot : ''}`);
  for (const c of V.on_craft) log(`  ${c.fail ? 'CRAFT' : 'craft'} ${(c.share * 100).toFixed(1)}% of ${c.kind} (${c.area} px²)  [${c.where}]  「${c.txt}」 box ${c.box.join(',')} on ${c.subject.join(',')}`);
  for (const c of V.contrast.worst.slice(0, 4)) log(`  lowest ${c.ratio.toFixed(2)} (min ${c.min})  「${c.txt}」 ${c.el} [${c.where}]`);
  for (const e of errors.slice(0, 5)) log(`  page error: ${e}`);
}
await browser.close();

const sum = (f) => results.viewports.reduce((n, v) => n + f(v), 0);
results.summary = {
  clashes: sum((v) => v.clashes.length),
  ghosts: sum((v) => v.ghosts.length),
  marks_on_text: sum((v) => v.marks.filter((m) => m.fail).length),
  cut: sum((v) => v.cut.length),
  contrast_fails: sum((v) => v.contrast.fails.length),
  contrast_lines: sum((v) => v.contrast.lines),
  labels_on_craft: sum((v) => v.on_craft.filter((c) => c.fail).length),
  page_errors: sum((v) => v.errors.length),
  samples: sum((v) => v.samples),
};
const S = results.summary;
results.status = S.clashes + S.ghosts + S.marks_on_text + S.cut + S.contrast_fails + S.labels_on_craft + S.page_errors === 0 ? 'PASS' : 'FAIL';
log(`\nlayout ${results.status}: ${JSON.stringify(S)}`);
writeAtomic(join(OUT, 'results.json'), JSON.stringify(results, null, 1) + '\n');
writeAtomic(join(OUT, 'evidence', 'layout.log'), logLines.join('\n') + '\n');
process.exit(results.status === 'PASS' ? 0 : 1);
