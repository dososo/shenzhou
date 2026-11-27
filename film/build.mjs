#!/usr/bin/env node
/**
 * Builds the promo film's HyperFrames project (film/hf/) from film/src/ (see film/SPEC.md).
 *
 * 1. facts   every line of type is checked against the verified facts in src/data/missions.json:
 *            a line cut from a fact must be a subsequence of it; a number must appear in its fact as
 *            printed; a date must be printed from its fact. The film's own words are listed.
 *            Writes film/out/facts.json and film/out/FACTS.md; any failure stops the build.
 * 2. type    the HyperFrames compositions: index.html (the 3D canvas, scene hosts, the score) and one
 *            scene per chapter in compositions/, every time taken from film/src/timeline.ts.
 * 3. assets  the 3D layer bundled from film/src/scene.ts (the site's own Stage and Twin), GSAP from
 *            node_modules, the Earth textures from public/tex, two font subsets from vendor/fonts.
 * 4. score   the sound engine's calls (src/scripts/audio.ts), as film/score/events.json, for
 *            scripts/verify-audio.mjs --events to render (with a pre-roll, trimmed by film/master.sh).
 *
 * Usage (repository root):  node film/build.mjs
 * Nothing is fetched from the network; every write is tmp-then-rename.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(ROOT);
const HFD = 'film/hf';
const OUT = 'film/out';
const BUILD = 'film/.build';
/** seconds of score rendered before the film starts, so the bed is already playing at frame 0 */
const PREROLL = 2;

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}
function copy(src, dst) {
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, `${dst}.tmp`);
  renameSync(`${dst}.tmp`, dst);
}
async function bundle(input, platform, format, name) {
  const b = await rolldown({ input, platform, logLevel: 'silent' });
  const { output } = await b.generate({ format, ...(name ? { name } : {}) });
  await b.close();
  return output[0].code;
}

/* ------------------------------------------------------------------ data */
const dataFile = join(ROOT, BUILD, 'data.mjs');
write(dataFile, await bundle('film/src/data.ts', 'node', 'esm'));
const D = await import(`${pathToFileURL(dataFile).href}?v=${sha256(readFileSync(dataFile)).slice(0, 12)}`);
const { flights, steps, own, beats, T, DURATION, FPS, FLEET_END, MIX } = D;
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ----------------------------------------------------------------- facts */
const words = (s) => [...s].filter((c) => !D.ALLOWED.includes(c)).join('');
const plain = (s) => s.replace(/[|[\]]/g, '');
function subseq(line, fact) {
  const a = words(line);
  let i = 0;
  for (const c of words(fact)) if (c === a[i]) i++;
  return i === a.length;
}
const norm = (s) => s.replace(/\s/g, '').replace(/—/g, '至').replace('公里/秒', '公里每秒');
const fmtDate = (v) => {
  const [d, hm] = v.split(' ');
  const [, m, day] = d.split('-').map(Number);
  return `${m} 月 ${day} 日 ${hm}`;
};
const rows = [];
const fail = [];
function checkLine(where, line) {
  if (!line) return;
  const text = plain(line.text);
  if (line.from) {
    const f = D.factText(line.from);
    const ok = subseq(line.text, f);
    rows.push({ where, text, kind: 'cut', source: line.from.join('.'), fact: f, ok });
    if (!ok) fail.push(`${where}: 「${text}」 is not a subsequence of ${line.from.join('.')} 「${f}」`);
  } else if (line.date) {
    const f = D.factText(line.date);
    const ok = text.includes(fmtDate(f));
    rows.push({ where, text, kind: 'date', source: line.date.join('.'), fact: f, ok });
    if (!ok) fail.push(`${where}: 「${text}」 does not print ${line.date.join('.')} 「${f}」`);
  } else if (line.para) {
    rows.push({ where, text, kind: 'restated', source: line.para.join('.'), fact: D.factText(line.para), ok: true });
  } else if (line.own) {
    rows.push({ where, text, kind: 'own', source: '', fact: '', ok: true });
  } else fail.push(`${where}: 「${text}」 has no source and is not marked as the film's own`);
}
if (flights.length !== 24) fail.push(`${flights.length} flights, not 24`);
for (const f of flights) {
  if (f.year !== D.factText([f.id, 'launch_bjt']).slice(0, 4)) fail.push(`${f.id}: year ${f.year}`);
  checkLine(`${f.id} first`, f.first);
  checkLine(`${f.id} sub`, f.sub);
}
for (const s of steps) {
  const f = D.factText(s.numFrom);
  const shown = `${s.pre ?? ''}${s.n}${s.unit}${s.post ?? ''}`;
  const ok = f.includes(s.span) && norm(shown) === norm(s.span);
  rows.push({ where: `step ${s.id} number`, text: `${s.pre ?? ''} ${s.n} ${s.unit}${s.post ?? ''}`.trim(), kind: 'number', source: s.numFrom.join('.'), fact: f, ok });
  if (!ok) fail.push(`step ${s.id}: 「${shown}」 vs 「${s.span}」 in ${s.numFrom.join('.')} 「${f}」`);
  checkLine(`step ${s.id} label`, s.label);
  checkLine(`step ${s.id} note`, s.note);
}
const years = Number(own.span.slice(-4)) - Number(own.span.slice(0, 4));
for (const [where, text, basis] of [
  ['cover title', own.title, ''],
  ['cover span', own.span, `sz1.launch_bjt ${D.factText(['sz1', 'launch_bjt'])} · sz24.launch_bjt ${D.factText(['sz24', 'launch_bjt'])}`],
  ['cover promise', plain(own.promise), `${years} years from the launch years; 24 = the flights in missions.json`],
  ['cover note', own.coverNote, 'what the film is'],
  ['turn', plain(own.turn), 'the film\'s premise, not a claim about any flight'],
  ['payoff', own.payoff.join('，'), `${years} years; 24 flights`],
  ['end disclaimer', own.disclaimer, 'what the film is'],
  ['end domain (international cut)', own.domain, 'the site'],
]) rows.push({ where, text, kind: 'own', source: basis, fact: '', ok: true });
const flightIds = JSON.parse(readFileSync('src/data/missions.json', 'utf8')).missions.map((m) => m.id).filter((id) => /^sz\d+$/.test(id));
if (flightIds.length !== 24) fail.push(`missions.json has ${flightIds.length} flights, the film says 24`);
write(`${OUT}/facts.json`, JSON.stringify({ schema_version: 1, data: { path: 'src/data/missions.json', sha256: sha256(readFileSync('src/data/missions.json')) }, rows, failures: fail }, null, 2) + '\n');
const md = [
  '# 宣传片字幕出处表',
  '',
  `由 \`node film/build.mjs\` 生成，数据 \`src/data/missions.json\`（SHA-256 \`${sha256(readFileSync('src/data/missions.json')).slice(0, 16)}…\`）。`,
  '「截取」= 字幕是该条已核验事实的子序列（只删字，不增字、不换序）；「数字」= 数字按事实原文出现；「日期」= 由事实里的时间排出；「转述」= 片子自己的措辞，依据该条事实，人工核对；「自撰」= 片子自己的话。',
  '',
  '| 位置 | 字幕 | 类型 | 出处 | 事实原文 | 结果 |',
  '|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.where} | ${r.text} | ${{ cut: '截取', number: '数字', date: '日期', restated: '转述', own: '自撰' }[r.kind]} | ${r.source} | ${r.fact} | ${r.ok ? '通过' : '**不通过**'} |`),
  '',
];
write(`${OUT}/FACTS.md`, md.join('\n'));
if (fail.length) {
  console.error(`facts: ${fail.length} failures\n  ${fail.join('\n  ')}`);
  process.exit(1);
}
console.log(`facts: ${rows.length} lines, ${rows.filter((r) => r.kind === 'cut').length} cut from facts, ${rows.filter((r) => r.kind === 'number').length} numbers, ${rows.filter((r) => r.kind === 'own').length} own, ${rows.filter((r) => r.kind === 'restated').length} restated · all pass`);

/* ------------------------------------------------------------------ type */
const C = { paper: '#dde3ef', ink: '#01070d', red: '#ed403a', space: '#010204' };
const X0 = 192; // the column's left edge: the 80 % title-safe box starts at 192 px
const COL = 680;
const SLOT = {
  cover: [0, 3.6],
  fleet: [T.title[0], FLEET_END],
  turn: [T.turn[0], T.turn[1]],
  ret: [T.om[0], T.black[1]],
  payoff: [T.payoff[0], T.payoff[1]],
  endcard: [T.end[0], DURATION],
};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** `|` → line break, `[…]` → the accent */
const mark = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<em class="acc">$1</em>').replace(/\|/g, '<br>');
/** one span per character (for the per-character entrance), keeping breaks and the accent */
function chars(s) {
  let acc = false;
  let out = '';
  for (const c of s) {
    if (c === '[') acc = true;
    else if (c === ']') acc = false;
    else if (c === '|') out += '<br>';
    else out += `<span class="ch${acc ? ' acc' : ''}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`;
  }
  return out;
}
const fx = (n) => String(r3(n));

const FONT_CSS = `
  @font-face { font-family: 'SZ Film Sans'; src: url('assets/fonts/sz-film-sans.ttf') format('truetype'); font-weight: 100 900; }
  @font-face { font-family: 'SZ Film Numerals'; src: url('assets/fonts/sz-film-numerals-100.ttf') format('truetype'); font-weight: 100; }
  @font-face { font-family: 'SZ Film Numerals'; src: url('assets/fonts/sz-film-numerals-300.ttf') format('truetype'); font-weight: 300; }`;
const BASE_CSS = `${FONT_CSS}
  #root { position: absolute; inset: 0; color: ${C.paper}; font-family: 'SZ Film Sans', sans-serif; font-kerning: normal;
    -webkit-font-smoothing: antialiased; text-rendering: geometricPrecision; }
  .abs { position: absolute; left: ${X0}px; }
  .ch { display: inline-block; }
  .acc { font-style: normal; color: ${C.red}; }
  .num { font-family: 'SZ Film Numerals', sans-serif; font-weight: 100; line-height: 1; letter-spacing: -0.01em; font-variant-numeric: lining-nums; }
  .small { font-size: 28px; font-weight: 400; letter-spacing: 0.08em; opacity: 0.6; line-height: 1.2; }`;

function scene(id, css, body, script) {
  return `<template>
  <style>${BASE_CSS}
${css}
  </style>
  <div id="root" data-composition-id="${id}" data-width="1920" data-height="1080">
${body}
  </div>
  <script>
    (() => {
      const tl = gsap.timeline({ paused: true });
${script}
      window.__timelines["${id}"] = tl;
    })();
  </script>
</template>
`;
}
const clip = (id, start, dur, inner, cls = '', extra = '') =>
  `    <div id="${id}" class="clip${cls ? ` ${cls}` : ''}" data-start="${fx(start)}" data-duration="${fx(dur)}"${extra}>${inner}</div>`;

/* the entrances: a title never comes in the same way three beats running (SPEC, MOTION) */
const ENTER = {
  chars: (sel, t) => `      tl.fromTo('${sel} .ch', { opacity: 0, filter: 'blur(6px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.45, ease: 'expo.out', stagger: 0.045 }, ${fx(t)});`,
  rise: (sel, t) => `      tl.fromTo('${sel}', { opacity: 0, y: 26 }, { opacity: 1, y: 0, duration: 0.55, ease: 'expo.out' }, ${fx(t)});`,
  wipe: (sel, t) => `      tl.fromTo('${sel}', { clipPath: 'inset(-10% 100% -10% 0%)' }, { clipPath: 'inset(-10% 0% -10% 0%)', duration: 0.5, ease: 'expo.out' }, ${fx(t)});`,
  fade: (sel, t) => `      tl.fromTo('${sel}', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.4, ease: 'expo.out' }, ${fx(t)});`,
  blur: (sel, t, d = 0.22) => `      tl.fromTo('${sel}', { opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)', duration: ${d}, ease: 'expo.out' }, ${fx(t)});`,
};
const exitTo = (sels, t, d = 0.16) => `      tl.to([${sels.map((s) => `'${s}'`).join(', ')}], { opacity: 0, y: -8, duration: ${d}, ease: 'power3.in' }, ${fx(t)});`;
const blurOut = (sels, t, d = 0.35) => `      tl.to([${sels.map((s) => `'${s}'`).join(', ')}], { opacity: 0, filter: 'blur(10px)', duration: ${d}, ease: 'power3.in', stagger: 0.06 }, ${fx(t)});`;

/* ---- cover: complete at frame 0 (it is the thumbnail) */
const cover = (() => {
  const [s0] = SLOT.cover;
  const out = 2.95 - s0;
  return scene(
    'cover',
    `  #cv-title { top: 200px; font-size: 184px; font-weight: 200; letter-spacing: 0.16em; line-height: 1; }
  #cv-span { top: 424px; font-size: 132px; }
  #cv-promise { top: 614px; font-size: 52px; font-weight: 300; letter-spacing: 0.06em; line-height: 1.2; }
  #cv-note { top: 112px; }`,
    [
      clip('cv-title', 0, 3.6, own.title, 'abs'),
      clip('cv-span', 0, 3.6, own.span, 'abs num'),
      clip('cv-promise', 0, 3.6, mark(own.promise), 'abs'),
      clip('cv-note', 0, 3.6, own.coverNote, 'abs small'),
    ].join('\n'),
    blurOut(['#cv-note', '#cv-promise', '#cv-span', '#cv-title'], out),
  );
})();

/* ---- fleet: a year odometer and one beat per flight */
const fleet = (() => {
  const [s0] = SLOT.fleet;
  const L = (t) => t - s0;
  const yStart = L(beats[0].t0);
  const yEnd = L(FLEET_END);
  const css = [
    `  #fl-year { top: 186px; font-size: 236px; height: 236px; }`,
    `  .odo { display: inline-block; height: 1em; overflow: hidden; vertical-align: top; }`,
    `  .strip { display: block; }`,
    `  .strip span { display: block; height: 1em; }`,
    `  .beat { position: absolute; left: ${X0}px; top: 468px; width: ${COL}px; }`,
    `  .name-row { display: flex; align-items: baseline; gap: 22px; }`,
    `  .name { font-size: 76px; font-weight: 300; letter-spacing: 0.05em; line-height: 1.1; white-space: nowrap; }`,
    `  .tag { font-size: 30px; font-weight: 400; letter-spacing: 0.24em; color: ${C.red}; display: inline-block; }`,
    `  .first { margin-top: 22px; font-size: 48px; font-weight: 300; letter-spacing: 0.05em; line-height: 1.32; display: inline-block; }`,
    `  .sub { margin-top: 18px; font-size: 32px; font-weight: 400; letter-spacing: 0.06em; opacity: 0.72; line-height: 1.3; }`,
    `  .sub-in { display: inline-block; }`,
  ].join('\n');
  const digits = (y) => [...y].map(Number);
  const strip = Array.from({ length: 20 }, (_, i) => `<span>${i % 10}</span>`).join('');
  const body = [
    clip(
      'fl-year',
      yStart,
      yEnd - yStart,
      `<span id="fl-year-in" style="display:inline-block">${[0, 1, 2, 3].map((k) => `<span class="odo"><span class="strip" id="fl-y${k}">${strip}</span></span>`).join('')}</span>`,
      'abs num',
      ' data-layout-allow-overflow',
    ),
  ];
  const js = [];
  // the odometer starts on the first year; each change rolls forward (9 → 0 through the second decade).
  // The first year is a tl.set baseline at 0 and every roll is immediateRender: false, so a seek to any
  // time renders the strip from the baseline forward and no roll's from-values are applied at authoring.
  let prev = digits(flights[0].year);
  prev.forEach((d, k) => js.push(`      tl.set('#fl-y${k}', { yPercent: ${-d * 5} }, 0);`));
  js.push(ENTER.blur('#fl-year-in', yStart, 0.6));
  const styles = ['chars', 'rise', 'wipe'];
  for (const b of beats) {
    const f = flights[b.index];
    const t0 = L(b.t0);
    const t1 = L(b.t1);
    const id = `fl-b${String(b.index + 1).padStart(2, '0')}`;
    const y = digits(f.year);
    if (b.index > 0) {
      y.forEach((d, k) => {
        const a = prev[k];
        if (d === a) return;
        const to = d >= a ? d : d + 10;
        js.push(`      tl.fromTo('#fl-y${k}', { yPercent: ${-a * 5} }, { yPercent: ${-to * 5}, duration: 0.6, ease: 'expo.out', immediateRender: false }, ${fx(t0 + k * 0.04)});`);
      });
      prev = y;
    }
    const nameStyle = styles[b.index % 3];
    const firstStyle = styles[(b.index + 1) % 3];
    // pace: featured beats stagger in and fade out; quicker beats come in faster and cut on the next bell
    const hold = t1 - t0;
    const pace = hold >= 1.8 ? { name: 0.12, first: 0.28, sub: 0.5, k: 1 } : hold >= 1.25 ? { name: 0.08, first: 0.18, sub: 0.3, k: 0.85 } : { name: 0.04, first: 0.1, sub: 0.2, k: 0.65 };
    const sp = (line) => line.replace(/duration: ([\d.]+)/, (_, d) => `duration: ${fx(Number(d) * pace.k)}`).replace(/stagger: ([\d.]+)/, (_, d) => `stagger: ${fx(Number(d) * pace.k)}`);
    const inner = [
      `<div class="name-row"><span class="name" id="${id}-name">${nameStyle === 'chars' ? chars(f.name) : esc(f.name)}</span>${f.crewed ? `<span class="tag" id="${id}-tag">载人</span>` : ''}</div>`,
      `<div><span class="first" id="${id}-first">${firstStyle === 'chars' ? chars(f.first.text) : mark(f.first.text)}</span></div>`,
      f.sub ? `<div class="sub"><span class="sub-in" id="${id}-sub">${mark(f.sub.text)}</span></div>` : '',
    ].join('');
    body.push(clip(id, t0, t1 - t0, inner, 'beat'));
    js.push(sp(ENTER[nameStyle](`#${id}-name`, t0 + pace.name)));
    if (f.crewed) js.push(sp(ENTER.fade(`#${id}-tag`, t0 + pace.name + 0.12)));
    js.push(sp(ENTER[firstStyle](`#${id}-first`, t0 + pace.first)));
    if (f.sub) js.push(sp(ENTER.fade(`#${id}-sub`, t0 + pace.sub)));
    if (hold >= 1.8) {
      const sels = [`#${id}-name`, `#${id}-first`, ...(f.crewed ? [`#${id}-tag`] : []), ...(f.sub ? [`#${id}-sub`] : [])];
      js.push(exitTo(sels, t1 - 0.22));
    }
  }
  js.push(`      tl.to('#fl-year-in', { opacity: 0, filter: 'blur(8px)', duration: 0.2, ease: 'power3.in' }, ${fx(yEnd - 0.22)});`);
  return scene('fleet', css, body.join('\n'), js.join('\n'));
})();

/* ---- turn: the planet dims, one line in two rows. On one row (84 px from x 192) 「回家」 ran into the
   dimmed planet's left limb (about x 940 at 45.6 s); broken after the comma it ends near x 740, and the
   two rows sit on the frame's middle (430 + 2 × 84 × 1.32 / 2 ≈ 541). */
const turn = (() => {
  const d = SLOT.turn[1] - SLOT.turn[0];
  return scene(
    'turn',
    `  #tn-dim { position: absolute; inset: 0; background: ${C.ink}; }
  #tn-line { top: 430px; font-size: 84px; font-weight: 200; letter-spacing: 0.08em; line-height: 1.32; white-space: nowrap; }`,
    [clip('tn-dim', 0, d, '', '', ' data-layout-ignore'), clip('tn-line', 0, d, chars(own.turn.replace('，', '，|')), 'abs')].join('\n'),
    [
      `      tl.fromTo('#tn-dim', { opacity: 0 }, { opacity: 0.5, duration: 0.8, ease: 'power2.inOut' }, 0);`,
      ENTER.chars('#tn-line', 0.3).replace('stagger: 0.045', 'stagger: 0.06'),
      exitTo(['#tn-line'], d - 0.24, 0.2),
    ].join('\n'),
  );
})();

/* ---- return: one big number per step, then black */
const STEP_AT = {
  om: [T.om[0] + 0.25, T.om[1] - 0.2],
  sm: [T.sm[0] + 0.4, T.sm[1] - 0.2],
  // 约 7 公里/秒 waits for the propulsion module, cast off in the step before, to leave the frame: on its way
  // out it crosses the type column (its solar wing is still 6 px from "约" at 56.9 s, 54 px at 57.0 s)
  v: [T.reentry[0] + 1.75, T.reentry[0] + 4],
  bo: [T.reentry[0] + 4.05, T.reentry[1] - 0.2],
  chute: [T.home[0] + 1.7, T.home[0] + 3.9],
  area: [T.home[0] + 4.1, T.home[0] + 6.5],
  retro: [T.home[0] + 6.7, T.home[1] - 0.2],
};
const ret = (() => {
  const [s0, s1] = SLOT.ret;
  const L = (t) => t - s0;
  const css = [
    `  .step { position: absolute; left: ${X0}px; top: 292px; width: ${COL + 120}px; }`,
    `  .row { display: flex; align-items: baseline; gap: 18px; white-space: nowrap; }`,
    `  .pre, .post { font-size: 38px; font-weight: 300; letter-spacing: 0.04em; opacity: 0.85; display: inline-block; }`,
    `  .big { font-size: 220px; display: inline-block; }`,
    `  .unit { font-size: 46px; font-weight: 300; letter-spacing: 0.04em; display: inline-block; }`,
    `  .label { margin-top: 34px; font-size: 56px; font-weight: 300; letter-spacing: 0.06em; line-height: 1.25; display: inline-block; }`,
    `  .note { margin-top: 18px; font-size: 34px; font-weight: 400; letter-spacing: 0.05em; opacity: 0.75; line-height: 1.3; display: inline-block; }`,
    `  #rt-black { position: absolute; inset: 0; background: #000; }`,
    // 黑障区: in this shot the capsule sits on the horizon (its box x 817–1203, y 267–590 over the step; the
    // limb, the brightest line of the frame, at y 437–461), so at the column's usual top the unit ran into
    // the capsule and the label sat on the limb. The step moves up into the black above the limb, its
    // number ("80—40", the widest) drops to 180 px, and the label and the note share one line.
    `  .row2 { display: flex; align-items: baseline; gap: 28px; margin-top: 34px; white-space: nowrap; }`,
    `  .row2 .label, .row2 .note { margin-top: 0; }`,
    `  #rt-bo { top: 112px; }`,
    `  #rt-bo .big { font-size: 180px; }`,
  ].join('\n');
  const ONE_LINE = new Set(['bo']);
  const body = [];
  const js = [];
  const enterLabel = ['rise', 'wipe', 'rise', 'wipe', 'rise', 'wipe', 'rise'];
  steps.forEach((s, i) => {
    const [a, b] = STEP_AT[s.id].map(L);
    const id = `rt-${s.id}`;
    const row = [
      s.pre ? `<span class="pre" id="${id}-pre">${esc(s.pre)}</span>` : '',
      `<span class="big num" id="${id}-n">${esc(s.n)}</span>`,
      `<span class="unit" id="${id}-unit">${esc(s.unit)}${s.post ? esc(s.post) : ''}</span>`,
    ].join('');
    const label = `<span class="label" id="${id}-label">${mark(s.label.text)}</span>`;
    const note = s.note ? `<span class="note" id="${id}-note">${mark(s.note.text)}</span>` : '';
    const inner = ONE_LINE.has(s.id)
      ? [`<div class="row">${row}</div>`, `<div class="row2">${label}${note}</div>`].join('')
      : [`<div class="row">${row}</div>`, `<div>${label}</div>`, note ? `<div>${note}</div>` : ''].join('');
    body.push(clip(id, a, b - a, inner, 'step'));
    js.push(ENTER.blur(`#${id}-n`, a));
    if (s.pre) js.push(ENTER.fade(`#${id}-pre`, a + 0.06));
    js.push(ENTER.fade(`#${id}-unit`, a + 0.06));
    js.push(ENTER[enterLabel[i]](`#${id}-label`, a + 0.16));
    if (s.note) js.push(ENTER.fade(`#${id}-note`, a + 0.34));
    const sels = [`#${id}-n`, `#${id}-unit`, `#${id}-label`, ...(s.pre ? [`#${id}-pre`] : []), ...(s.note ? [`#${id}-note`] : [])];
    js.push(exitTo(sels, b - 0.18, 0.15));
  });
  body.push(clip('rt-black', L(T.black[0]), s1 - T.black[0], '', '', ' data-layout-ignore'));
  return scene('ret', css, body.join('\n'), js.join('\n'));
})();

/* ---- payoff: every ring lit */
const payoff = (() => {
  const d = SLOT.payoff[1] - SLOT.payoff[0];
  return scene(
    'payoff',
    `  #po-1 { top: 372px; font-size: 104px; font-weight: 200; letter-spacing: 0.1em; line-height: 1.1; }
  #po-2 { top: 506px; font-size: 104px; font-weight: 200; letter-spacing: 0.1em; line-height: 1.1; }`,
    [clip('po-1', 0, d, chars(own.payoff[0]), 'abs'), clip('po-2', 0, d, chars(own.payoff[1]), 'abs')].join('\n'),
    [
      ENTER.chars('#po-1', 0.55).replace('stagger: 0.045', 'stagger: 0.08'),
      ENTER.chars('#po-2', 1.05).replace('stagger: 0.045', 'stagger: 0.08'),
      blurOut(['#po-2', '#po-1'], d - 0.45),
    ].join('\n'),
  );
})();

/* ---- end card (the domain line is the root's, so one variable switches it per cut) */
const endcard = (() => {
  const d = SLOT.endcard[1] - SLOT.endcard[0];
  return scene(
    'endcard',
    `  #ec-dim { position: absolute; inset: 0; background: ${C.ink}; }
  #ec-title { top: 262px; font-size: 184px; font-weight: 200; letter-spacing: 0.16em; line-height: 1; }
  #ec-span { top: 486px; font-size: 120px; }
  #ec-note { top: 956px; }`,
    [
      clip('ec-dim', 0, d, '', '', ' data-layout-ignore'),
      clip('ec-title', 0, d, chars(own.title), 'abs'),
      clip('ec-span', 0, d, `<span id="ec-span-in" style="display:inline-block">${esc(own.span)}</span>`, 'abs num'),
      clip('ec-note', 0, d, `<span id="ec-note-in" style="display:inline-block">${esc(own.disclaimer)}</span>`, 'abs small'),
    ].join('\n'),
    [
      `      tl.fromTo('#ec-dim', { opacity: 0 }, { opacity: 0.55, duration: 1.0, ease: 'power2.inOut' }, 0);`,
      ENTER.chars('#ec-title', 0.3).replace('stagger: 0.045', 'stagger: 0.12'),
      ENTER.blur('#ec-span-in', 0.6, 0.5),
      ENTER.fade('#ec-note-in', 1.0),
    ].join('\n'),
  );
})();

/* ---- the root */
const ROOT_VARS = [{ id: 'domain', type: 'number', label: '片尾网址：1 显示（国际版、X 版），0 隐藏（国内版）', default: 1, min: 0, max: 1, step: 1 }];
const host = (id, [a, b], track) =>
  `    <div id="${id}" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${fx(a)}" data-duration="${fx(b - a)}" data-track-index="${track}" data-track-kind="graphics" data-width="1920" data-height="1080"></div>`;
const DOMAIN_AT = T.end[0] + 0.85;
const FADE_AT = DURATION - 1.0;
const index = `<!doctype html>
<html lang="zh-CN" data-composition-variables='${JSON.stringify(ROOT_VARS)}'>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>神舟 · 宣传片</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>${FONT_CSS}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; background: ${C.space}; }
      #gl { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; display: block; }
      #end-domain { position: absolute; left: ${X0}px; top: 668px; opacity: var(--domain, 1); z-index: 5;
        font-family: 'SZ Film Numerals', sans-serif; font-weight: 300; font-size: 64px; letter-spacing: 0.08em; color: ${C.paper}; }
      #end-domain-in { display: inline-block; }
      #fade { position: absolute; inset: 0; background: #000; z-index: 9; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${DURATION}" data-width="1920" data-height="1080">
    <canvas id="gl" width="3840" height="2160"></canvas>
${host('cover', SLOT.cover, 1)}
${host('fleet', SLOT.fleet, 2)}
${host('turn', SLOT.turn, 3)}
${host('ret', SLOT.ret, 4)}
${host('payoff', SLOT.payoff, 5)}
${host('endcard', SLOT.endcard, 6)}
    <div id="end-domain" class="clip" data-start="${fx(DOMAIN_AT)}" data-duration="${fx(DURATION - DOMAIN_AT)}" data-track-index="7"><span id="end-domain-in">${esc(own.domain)}</span></div>
    <div id="fade" class="clip" data-start="${fx(FADE_AT)}" data-duration="${fx(DURATION - FADE_AT)}" data-track-index="8" data-layout-ignore></div>
    <audio id="score" class="clip" src="assets/score.wav" data-start="0" data-duration="${DURATION}" data-track-index="9" data-volume="1"></audio>
    </div>
    <script src="assets/scene.js"></script>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.fromTo('#end-domain-in', { opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.5, ease: 'expo.out' }, ${fx(DOMAIN_AT)});
      tl.fromTo('#fade', { opacity: 0 }, { opacity: 1, duration: 0.98, ease: 'power1.in' }, ${fx(FADE_AT)});
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;

rmSync(`${HFD}/compositions`, { recursive: true, force: true });
write(`${HFD}/index.html`, index);
for (const [id, html] of Object.entries({ cover, fleet, turn, ret, payoff, endcard })) write(`${HFD}/compositions/${id}.html`, html);
write(`${HFD}/hyperframes.json`, JSON.stringify({ paths: { blocks: 'compositions', components: 'compositions/components', assets: 'assets' }, media: { autoProxy: false } }, null, 2) + '\n');
write(`${HFD}/meta.json`, JSON.stringify({ id: 'shenzhou-promo', name: '神舟 · 宣传片' }, null, 2) + '\n');

/* ---------------------------------------------------------------- assets */
write(`${HFD}/assets/scene.js`, await bundle('film/src/scene.ts', 'browser', 'iife', 'SZFilm'));
copy('node_modules/gsap/dist/gsap.min.js', `${HFD}/assets/vendor/gsap.min.js`);
for (const f of ['earth-day.webp', 'earth-clouds.webp', 'SOURCES.md']) copy(`public/tex/${f}`, `${HFD}/assets/tex/${f}`);
// font subsets: every character the type uses
const typeText = [index, cover, fleet, turn, ret, payoff, endcard]
  .join('\n')
  .replace(/<style>[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, '')
  .replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');
const cjk = [...new Set([...typeText].filter((c) => c > ' '))].sort().join('');
const latin = '0123456789—–-./:shenzou.wi';
write(`${BUILD}/sans.txt`, cjk);
write(`${BUILD}/numerals.txt`, latin);
for (const [src, dst, txt, fam, w] of [
  ['vendor/fonts/noto/NotoSansSC[wght].ttf', `${HFD}/assets/fonts/sz-film-sans.ttf`, `${BUILD}/sans.txt`, 'SZ Film Sans'],
  ['vendor/fonts/barlow/BarlowCondensed-Thin.ttf', `${HFD}/assets/fonts/sz-film-numerals-100.ttf`, `${BUILD}/numerals.txt`, 'SZ Film Numerals'],
  ['vendor/fonts/barlow/BarlowCondensed-Light.ttf', `${HFD}/assets/fonts/sz-film-numerals-300.ttf`, `${BUILD}/numerals.txt`, 'SZ Film Numerals'],
]) {
  mkdirSync(dirname(dst), { recursive: true });
  const r = spawnSync('python3', ['-I', 'film/subset.py', src, dst, txt, fam, ...(w ? [w] : [])], { encoding: 'utf8' });
  process.stdout.write(r.stdout);
  if (r.status !== 0) {
    console.error(r.stderr || `subset failed: ${dst}`);
    process.exit(1);
  }
}
for (const [f, label] of [['noto', 'NotoSansSC'], ['barlow', 'BarlowCondensed']]) copy(`vendor/fonts/${f}/OFL.txt`, `${HFD}/assets/fonts/LICENSES/${label}-OFL.txt`);

/* ----------------------------------------------------------------- score */
const events = D.scoreEvents().map((e) => ({ ...e, t: r3(e.t + PREROLL) }));
// the pre-roll: the bed starts on the cover's chord and settles before frame 0
const first = events.find((e) => e.k === 'update');
events.unshift({ ...first, t: 0 });
write('film/score/events.json', JSON.stringify({ schema_version: 1, film: { duration_s: DURATION, preroll_s: PREROLL, fps: FPS }, mix: MIX, events }, null, 1) + '\n');

/* --------------------------------------------------------------- summary */
const frames = (a, b) => `${Math.round(a * FPS)}–${Math.round(b * FPS) - 1}`;
const lines = [
  `film/hf built · ${DURATION} s = ${DURATION * FPS} frames · ${beats.length} beats`,
  `slots: ${Object.entries(SLOT).map(([k, [a, b]]) => `${k} ${r3(a)}–${r3(b)} s (frames ${frames(a, b)})`).join(' · ')}`,
  `beats: ${beats.map((b) => `${b.index + 1}@${b.t0}`).join(' ')}`,
  `steps: ${Object.entries(STEP_AT).map(([k, [a, b]]) => `${k} ${r3(a)}–${r3(b)}`).join(' · ')}`,
  `type glyphs: ${cjk.length} · score events: ${events.length} (pre-roll ${PREROLL} s)`,
];
write(`${OUT}/build.log`, lines.join('\n') + '\n');
console.log(lines.join('\n'));
