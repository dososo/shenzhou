#!/usr/bin/env node
/**
 * Audio verification for the procedural score and sound effects (src/scripts/audio.ts).
 *
 * 1. record  open the built site in Chrome, choose 「点火 · 开启声音」, wait on the hero, press
 *            autoplay, and log every sound.update() / sound.cue() call the page makes until the
 *            tour ends.
 * 2. render  replay that timeline through the same audio module into an OfflineAudioContext,
 *            three times from one seeded random stream: the full mix, the mix without the
 *            mission bells, the mix without the effects. The differences isolate the bells and
 *            the effects; the partial mixes are the bed each one has to be heard over.
 * 3. measure EBU R 128 loudness, loudness range and true peak (ffmpeg ebur128), sample peak,
 *            clipping and DC offset; each bell's pitch against the note the score asks for, its
 *            signal-to-bed ratio inside its own third-octave band (masking) and its K-weighted
 *            momentary loudness over the bed; the same loudness margin for every effect.
 *            Writes results.json, evidence/*.log, a loudness timeline, a spectrogram and an AAC
 *            copy of the render to listen to.
 *
 * Usage (with `npm run preview` running in another shell):
 *   node scripts/verify-audio.mjs [--base http://127.0.0.1:4321/] [--out docs/verification/audio]
 *                                 [--events <events.json>]   re-render a recorded timeline
 * Needs Google Chrome (Playwright channel "chrome") and ffmpeg on PATH.
 * Exit code 0 when every check passes, 1 otherwise.
 */
import { chromium } from '@playwright/test';
import { rolldown } from 'rolldown';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const BASE = opt('--base', 'http://127.0.0.1:4321/');
const OUT = opt('--out', 'docs/verification/audio');
const EVENTS_IN = opt('--events', '');
const AUDIO_SRC = 'src/scripts/audio.ts';
const HERO_HOLD_S = 6; // the visitor takes in the hero before pressing play
const TAIL_S = 10; // after the tour: let the last chord and the reverb ring out
const SR = 48000;
const SEED = 20031015; // any fixed seed: every render draws the same random stream
const CHUNK = 6 << 20;

// Acceptance lines (project targets for an opt-in ambient score with effects).
const T = {
  truePeakMax: -1.0, // dBTP
  integrated: [-24, -16], // LUFS
  shortTermMax: -12, // LUFS: no 3-second stretch louder than this
  bedFloor: -45, // LUFS momentary, from the end of the fade-in to the end: the music never drops out
  dcMax: 0.001,
  bellCents: 20,
  bellBandSmrMin: 3, // dB: inside its third-octave band each bell stands clear of the bed (masking)
  bellOverBed: [-3, 8], // LU, K-weighted momentary: present as a lead, never piercing
  cueOverBed: [-3, 8], // LU, K-weighted momentary: an effect is heard and does not startle
  methodResidualMax: 1 / 32768, // below one 16-bit step: the renders differ only by what was left out
};
const SFX = ['ignite', 'whoosh', 'dock', 'sep', 'chute', 'tick'];
const EXPECT_CUES = { ignite: 1, whoosh: 7, bell: 24, dock: 1, sep: 2, chute: 1 };

const EVID = join(OUT, 'evidence');
const WORK = join(tmpdir(), 'sz-verify-audio');
mkdirSync(EVID, { recursive: true });
mkdirSync(WORK, { recursive: true });
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const logs = {};
const log = (file, line) => {
  (logs[file] ??= []).push(line);
  console.log(`[${file}] ${line}`);
};
/** write via a temp file and rename, so a crashed run never leaves a half-written artifact */
const writeAtomic = (path, data) => {
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
};
const flushLogs = () => {
  for (const [f, lines] of Object.entries(logs)) writeAtomic(join(EVID, f), lines.join('\n') + '\n');
};
const ffmpeg = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.error) throw new Error(`ffmpeg not runnable: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')} failed:\n${r.stderr.slice(-2000)}`);
  return r.stderr;
};
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ------------------------------------------------------------ page side (runs in Chrome) */
function pageSide() {
  const mulberry = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const nativeRandom = Math.random;
  const quantum = (t, sr) => Math.max(1, Math.round((t * sr) / 128));

  async function render(events, duration, sr, seed, skip) {
    Math.random = mulberry(seed);
    const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(duration * sr), sampleRate: sr });
    const sound = window.SZAudio.createSound({ offline: ctx });
    await sound.enable();
    // one suspension per render quantum: apply that quantum's calls in recorded order, then resume
    const groups = new Map();
    for (const e of events) {
      if (e.k !== 'update' && e.k !== 'cue') continue;
      if (e.k === 'cue' && skip.includes(e.name)) continue;
      const q = quantum(e.t, sr);
      if ((q * 128) / sr >= duration - 0.05) continue;
      if (!groups.has(q)) groups.set(q, []);
      groups.get(q).push(e);
    }
    for (const [q, list] of groups) {
      ctx.suspend((q * 128) / sr).then(() => {
        for (const e of list) {
          if (e.k === 'cue') sound.cue(e.name, e.o);
          else sound.update(e.s);
        }
        return ctx.resume();
      });
    }
    const t0 = performance.now();
    const buf = await ctx.startRendering();
    Math.random = nativeRandom;
    return { buf, ms: Math.round(performance.now() - t0), suspends: groups.size };
  }

  function stats(buf) {
    const chans = [buf.getChannelData(0), buf.getChannelData(1)];
    let peak = 0;
    let sum = 0;
    let dc = 0;
    let jump = 0;
    let overs = 0;
    for (const ch of chans) {
      let prev = 0;
      for (let i = 0; i < ch.length; i++) {
        const v = ch[i];
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        if (a >= 1) overs++;
        sum += v * v;
        dc += v;
        const d = v > prev ? v - prev : prev - v;
        if (d > jump) jump = d;
        prev = v;
      }
    }
    const n = chans[0].length * 2;
    return { peak, peakDb: 20 * Math.log10(peak), rmsDb: 10 * Math.log10(sum / n), dc: dc / n, maxJump: jump, overs };
  }

  /** |DFT|² of a windowed segment at frequency f (rotation recurrence, no trig per sample). */
  function power(x, win, sr, f) {
    const w = (2 * Math.PI * f) / sr;
    const dc = Math.cos(w);
    const ds = Math.sin(w);
    let c = 1;
    let si = 0;
    let re = 0;
    let im = 0;
    for (let k = 0; k < x.length; k++) {
      const v = x[k] * win[k];
      re += v * c;
      im -= v * si;
      const nc = c * dc - si * ds;
      si = si * dc + c * ds;
      c = nc;
    }
    return re * re + im * im;
  }
  /** Strongest frequency in [fLo, fHi] on a log grid of `cents` steps. */
  function peakFreq(x, win, sr, fLo, fHi, cents) {
    let best = fLo;
    let bestP = -1;
    const steps = Math.ceil((1200 * Math.log2(fHi / fLo)) / cents);
    for (let s = 0; s <= steps; s++) {
      const f = fLo * Math.pow(2, (s * cents) / 1200);
      const p = power(x, win, sr, f);
      if (p > bestP) {
        bestP = p;
        best = f;
      }
    }
    return best;
  }
  /** Energy of a windowed segment between fLo and fHi: the DFT bins of that band, summed. */
  function bandEnergy(x, win, sr, fLo, fHi) {
    const df = sr / x.length;
    let e = 0;
    for (let k = Math.ceil(fLo / df); k * df <= fHi; k++) e += power(x, win, sr, k * df);
    return e;
  }

  const mid = (buf) => {
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);
    const m = new Float32Array(L.length);
    for (let i = 0; i < L.length; i++) m[i] = 0.5 * (L[i] + R[i]);
    return m;
  };
  const minus = (a, b) => {
    const d = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) d[i] = a[i] - b[i];
    return d;
  };

  function bells(mA, mB, events, sr) {
    const W = Math.round(0.6 * sr);
    const skip = Math.round(0.05 * sr);
    const win = new Float32Array(W);
    for (let k = 0; k < W; k++) win[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (W - 1));
    const d = new Float32Array(W);
    const b = new Float32Array(W);
    const rows = [];
    let firstOnset = Infinity;
    for (const e of events) {
      if (e.k !== 'cue' || e.name !== 'bell') continue;
      const onset = (quantum(e.t, sr) * 128) / sr + 0.01; // cue() schedules 10 ms ahead
      firstOnset = Math.min(firstOnset, onset);
      const i0 = Math.round(onset * sr) + skip;
      if (i0 + W > mA.length) continue;
      let eD = 0;
      let eB = 0;
      for (let k = 0; k < W; k++) {
        b[k] = mB[i0 + k];
        d[k] = mA[i0 + k] - b[k];
        eD += d[k] * d[k];
        eB += b[k] * b[k];
      }
      const midi = window.SZAudio.bellMidi(e.o.index);
      const fExp = 440 * Math.pow(2, (midi - 69) / 12);
      const f = peakFreq(d, win, sr, fExp * Math.pow(2, -6 / 12), fExp * Math.pow(2, 6 / 12), 2);
      const lo = fExp * Math.pow(2, -1 / 6);
      const hi = fExp * Math.pow(2, 1 / 6);
      const smr = 10 * Math.log10(bandEnergy(d, win, sr, lo, hi) / Math.max(1e-30, bandEnergy(b, win, sr, lo, hi)));
      rows.push({ index: e.o.index, crewed: !!e.o.crewed, onset: Math.round(onset * 1000) / 1000, midi, expectedHz: Math.round(fExp * 100) / 100, measuredHz: Math.round(f * 100) / 100, cents: Math.round(12000 * Math.log2(f / fExp)) / 10, bandSmrDb: Math.round(smr * 10) / 10, broadbandRatioDb: Math.round(100 * Math.log10(eD / Math.max(1e-20, eB))) / 10 });
    }
    return { rows, firstOnset };
  }

  /** method check: largest |a − b| before time `until` (s), where the two renders should agree */
  function residual(a, b, sr, until) {
    let r = 0;
    const end = Math.min(a.length, Math.floor(until * sr));
    for (let i = 0; i < end; i++) {
      const v = Math.abs(a[i] - b[i]);
      if (v > r) r = v;
    }
    return r;
  }

  const wavs = {};
  function encodeWav(key, chans, sr, seed) {
    const rnd = mulberry(seed ^ 0x9e3779b9);
    const nc = chans.length;
    const n = chans[0].length;
    const bytes = new Uint8Array(44 + n * 2 * nc);
    const v = new DataView(bytes.buffer);
    const str = (o, s) => {
      for (let i = 0; i < s.length; i++) bytes[o + i] = s.charCodeAt(i);
    };
    str(0, 'RIFF');
    v.setUint32(4, 36 + n * 2 * nc, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, nc, true);
    v.setUint32(24, sr, true);
    v.setUint32(28, sr * 2 * nc, true);
    v.setUint16(32, 2 * nc, true);
    v.setUint16(34, 16, true);
    str(36, 'data');
    v.setUint32(40, n * 2 * nc, true);
    let clipped = 0;
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < nc; c++, o += 2) {
        let s = Math.round(chans[c][i] * 32767 + (rnd() - rnd())); // TPDF dither, ±1 LSB
        if (s > 32767) {
          s = 32767;
          clipped++;
        } else if (s < -32768) {
          s = -32768;
          clipped++;
        }
        v.setInt16(o, s, true);
      }
    }
    wavs[key] = bytes;
    return { bytes: bytes.length, clipped };
  }
  function wavChunk(key, off, len) {
    const w = wavs[key];
    const sub = w.subarray(off, Math.min(w.length, off + len));
    let s = '';
    for (let i = 0; i < sub.length; i += 0x8000) s += String.fromCharCode.apply(null, sub.subarray(i, i + 0x8000));
    return btoa(s);
  }

  async function run(events, duration, sr, seed, sfxNames) {
    const A = await render(events, duration, sr, seed, []);
    const B = await render(events, duration, sr, seed, ['bell']);
    const C = await render(events, duration, sr, seed, sfxNames);
    const mA = mid(A.buf);
    const mB = mid(B.buf);
    const mC = mid(C.buf);
    const b = bells(mA, mB, events, sr);
    const residualMax = Math.max(residual(A.buf.getChannelData(0), B.buf.getChannelData(0), sr, b.firstOnset - 0.005), residual(A.buf.getChannelData(1), B.buf.getChannelData(1), sr, b.firstOnset - 0.005));
    const out = { renderMs: [A.ms, B.ms, C.ms], suspends: A.suspends, stats: stats(A.buf), bells: b.rows, firstBellOnset: b.firstOnset, residualMax, frames: A.buf.length, wav: {} };
    out.wav.tour = encodeWav('tour', [A.buf.getChannelData(0), A.buf.getChannelData(1)], sr, seed);
    out.wav.bells = encodeWav('bells', [minus(mA, mB)], sr, seed + 1);
    out.wav.bed_bells = encodeWav('bed_bells', [mB], sr, seed + 2);
    out.wav.sfx = encodeWav('sfx', [minus(mA, mC)], sr, seed + 3);
    out.wav.bed_sfx = encodeWav('bed_sfx', [mC], sr, seed + 4);
    return out;
  }
  window.__szVerify = { run, wavChunk };
}

/* ------------------------------------------------------------------ node side */
const flags = ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])];

async function record(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
  await page.waitForFunction(() => !!window.__sz?.sound, null, { timeout: 30000 });
  await page.evaluate(() => {
    const s = window.__sz.sound;
    const out = (window.__soundLog = []);
    const now = () => performance.now() / 1000;
    const update = s.update;
    const cue = s.cue;
    s.update = (x) => {
      out.push({ t: now(), k: 'update', s: { chapter: x.chapter, era: x.era, mood: { ...x.mood }, plasma: x.plasma, chute: x.chute } });
      update(x);
    };
    s.cue = (name, o) => {
      out.push({ t: now(), k: 'cue', name, o: { ...(o ?? {}) } });
      cue(name, o);
    };
    const mark = (sel, k) => document.querySelector(sel)?.addEventListener('click', () => out.push({ t: now(), k }), { capture: true });
    mark('[data-choose="sound"]', 'choose');
    mark('[data-play]', 'play');
  });
  const t0 = Date.now();
  await page.click('[data-choose="sound"]');
  await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 30000 });
  await page.waitForTimeout(HERO_HOLD_S * 1000);
  await page.click('[data-play]');
  await page.waitForFunction(() => document.querySelector('[data-play]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('[data-play]')?.getAttribute('aria-pressed') === 'false', null, { timeout: 600000, polling: 250 });
  await page.waitForTimeout(TAIL_S * 1000);
  const { raw, liveOn } = await page.evaluate(() => ({ raw: window.__soundLog, liveOn: window.__sz.sound.on }));
  await page.close();
  log('record.log', `recorded ${raw.length} calls in ${((Date.now() - t0) / 1000).toFixed(1)} s wall time from ${BASE} (live sound on: ${liveOn})`);
  if (errors.length) for (const e of errors) log('record.log', `page error: ${e}`);
  else log('record.log', 'page errors: none');
  return { raw, errors };
}

/** Times relative to the 「点火 · 开启声音」 click; updates thinned to ≥ 40 ms (the module applies them every 80 ms). */
function normalize(raw) {
  const t0 = raw.find((e) => e.k === 'choose')?.t;
  if (t0 === undefined) throw new Error('no 「点火 · 开启声音」 click in the recording');
  const events = [];
  let lastU = -1;
  let lastChapter = '';
  for (const e of raw) {
    const t = Math.round((e.t - t0) * 10000) / 10000;
    if (t < 0 || e.k === 'choose') continue;
    if (e.k === 'update') {
      if (t - lastU < 0.04 && e.s.chapter === lastChapter) continue;
      lastU = t;
      lastChapter = e.s.chapter;
    }
    events.push({ ...e, t });
  }
  return events;
}

function chapterSpans(events, duration) {
  const spans = [];
  for (const e of events) {
    if (e.k !== 'update') continue;
    const last = spans[spans.length - 1];
    if (!last || last.chapter !== e.s.chapter) {
      if (last) last.end = e.t;
      spans.push({ chapter: e.s.chapter, start: e.t, end: duration });
    }
  }
  return spans;
}

function parseEbur(stderr) {
  const frames = [];
  for (const m of stderr.matchAll(/t:\s*([\d.]+)\s+TARGET:\S+\s+LUFS\s+M:\s*(-?[\d.]+|-inf)\s+S:\s*(-?[\d.]+|-inf)/g)) {
    const num = (s) => (s === '-inf' ? -Infinity : Number(s));
    frames.push({ t: Number(m[1]), M: num(m[2]), S: num(m[3]) });
  }
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const grab = (re) => {
    const m = summary.match(re);
    return m ? Number(m[1]) : NaN;
  };
  return { frames, summary: summary.trim(), I: grab(/I:\s*(-?[\d.]+) LUFS/), LRA: grab(/LRA:\s*([\d.]+) LU/), TP: grab(/True peak:\s*\n\s*Peak:\s*(-?[\d.]+) dBFS/) };
}
const ebur = (path) => parseEbur(ffmpeg(['-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-']));

const energyMean = (vals) => {
  const f = vals.filter(Number.isFinite);
  return f.length ? 10 * Math.log10(f.reduce((a, v) => a + Math.pow(10, v / 10), 0) / f.length) : -Infinity;
};
const median = (vals) => {
  const f = vals.filter(Number.isFinite).sort((a, b) => a - b);
  return f.length ? f[Math.floor(f.length / 2)] : -Infinity;
};
const inWin = (frames, a, b) => frames.filter((f) => f.t >= a && f.t < b);
/** K-weighted margin of a component over its bed: loudest momentary value of the component in the window vs the bed's median there */
const overBed = (comp, bed, a, b) => r1(Math.max(...inWin(comp, a, b).map((f) => f.M)) - median(inWin(bed, a, b).map((f) => f.M)));

function chartSvg({ frames, spans, cues, I, duration }) {
  const W = 1800;
  const H = 560;
  const L = 72;
  const R = 24;
  const top = 60;
  const bot = 92;
  const lo = -60;
  const hi = 0;
  const x = (t) => L + (t / duration) * (W - L - R);
  const y = (db) => top + (1 - (Math.max(lo, Math.min(hi, db)) - lo) / (hi - lo)) * (H - top - bot);
  const ink = '#1f2328';
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Menlo, monospace" font-size="13">`, `<rect width="${W}" height="${H}" fill="#f7f5f1"/>`];
  spans.forEach((s, i) => {
    out.push(`<rect x="${x(s.start)}" y="${top}" width="${Math.max(0, x(s.end) - x(s.start))}" height="${H - top - bot}" fill="${i % 2 ? '#ece8e1' : '#f7f5f1'}"/>`);
    out.push(`<text x="${x(s.start) + 6}" y="${top - 12}" fill="${ink}">${s.chapter}</text>`);
  });
  for (let db = -50; db <= -10; db += 10) {
    out.push(`<line x1="${L}" x2="${W - R}" y1="${y(db)}" y2="${y(db)}" stroke="#c9c3b8" stroke-width="1"/>`);
    out.push(`<text x="${L - 10}" y="${y(db) + 4}" text-anchor="end" fill="#6b665e">${db}</text>`);
  }
  out.push(`<text x="${L - 10}" y="${top - 12}" text-anchor="end" fill="#6b665e">LUFS</text>`);
  for (let t = 0; t <= duration; t += 10) out.push(`<text x="${x(t)}" y="${H - bot + 20}" text-anchor="middle" fill="#6b665e">${t}s</text>`);
  const path = (key) => frames.filter((f) => Number.isFinite(f[key])).map((f, i) => `${i ? 'L' : 'M'}${x(f.t).toFixed(1)},${y(f[key]).toFixed(1)}`).join('');
  out.push(`<path d="${path('M')}" fill="none" stroke="#a39d92" stroke-width="1"/>`);
  out.push(`<path d="${path('S')}" fill="none" stroke="${ink}" stroke-width="2.2"/>`);
  out.push(`<line x1="${L}" x2="${W - R}" y1="${y(I)}" y2="${y(I)}" stroke="#9e4b3b" stroke-width="1.4" stroke-dasharray="6 5"/>`);
  out.push(`<text x="${W - R - 4}" y="${y(I) - 6}" text-anchor="end" fill="#9e4b3b">integrated ${I} LUFS</text>`);
  const base = H - bot + 40;
  let lastLabel = -Infinity;
  for (const c of cues) {
    if (c.name === 'bell') out.push(`<circle cx="${x(c.t)}" cy="${base}" r="3" fill="${c.crewed ? ink : '#a39d92'}"/>`);
    else if (c.name !== 'tick') {
      out.push(`<line x1="${x(c.t)}" x2="${x(c.t)}" y1="${top}" y2="${H - bot}" stroke="#9e4b3b" stroke-width="0.8" stroke-opacity="0.5"/>`);
      const lx = Math.max(x(c.t) + 3, lastLabel + 4);
      out.push(`<text x="${lx}" y="${base + 22}" fill="#9e4b3b">${c.name}</text>`);
      lastLabel = lx + c.name.length * 8;
    }
  }
  out.push(`<text x="${L}" y="${H - 8}" fill="#6b665e">short-term (3 s, dark) and momentary (0.4 s, light) loudness · dots: mission bells (dark = crewed) · red: effects</text>`);
  out.push('</svg>');
  return out.join('\n');
}

/* ------------------------------------------------------------------------ main */
const bundle = await rolldown({ input: AUDIO_SRC, platform: 'browser', logLevel: 'silent' });
const { output } = await bundle.generate({ format: 'iife', name: 'SZAudio' });
await bundle.close();
const audioCode = output[0].code;
const audioSha = sha256(readFileSync(AUDIO_SRC));

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: flags });
let events;
let recorded = false;
let recordErrors = [];
if (EVENTS_IN) {
  events = JSON.parse(readFileSync(EVENTS_IN, 'utf8')).events;
  log('record.log', `re-rendering ${events.length} recorded calls from ${EVENTS_IN} (no new recording)`);
} else {
  const r = await record(browser);
  recordErrors = r.errors;
  events = normalize(r.raw);
  recorded = true;
}
const lastT = events.reduce((m, e) => Math.max(m, e.t), 0);
const duration = Math.ceil(lastT + 1);
const eventsJson = JSON.stringify({ schema_version: 1, recorded_from: BASE, hero_hold_s: HERO_HOLD_S, tail_s: TAIL_S, events }) + '\n';
const eventsPath = join(OUT, 'events.json');
if (recorded) writeAtomic(eventsPath, eventsJson);
const cues = events.filter((e) => e.k === 'cue').map((e) => ({ t: e.t, name: e.name, ...(e.name === 'bell' ? { index: e.o.index, crewed: !!e.o.crewed } : {}) }));
const spans = chapterSpans(events, duration);
log('record.log', `timeline ${duration} s · ${events.filter((e) => e.k === 'update').length} updates · ${cues.length} cues`);
log('record.log', `chapters: ${spans.map((s) => `${s.chapter} ${s.start.toFixed(1)}–${s.end.toFixed(1)} s`).join(' | ')}`);

const page = await browser.newPage();
page.on('pageerror', (e) => log('render.log', `page error: ${e.message}`));
await page.goto('about:blank');
await page.addScriptTag({ content: audioCode });
await page.addScriptTag({ content: `(${pageSide.toString()})();` });
const res = await page.evaluate(({ events, duration, SR, SEED, SFX }) => window.__szVerify.run(events, duration, SR, SEED, SFX), { events, duration, SR, SEED, SFX });
const wavPaths = {};
for (const [key, meta] of Object.entries(res.wav)) {
  const parts = [];
  for (let off = 0; off < meta.bytes; off += CHUNK) parts.push(Buffer.from(await page.evaluate(([k, o, n]) => window.__szVerify.wavChunk(k, o, n), [key, off, CHUNK]), 'base64'));
  wavPaths[key] = join(WORK, `${key}.wav`);
  writeAtomic(wavPaths[key], Buffer.concat(parts));
}
await page.close();
const wav = readFileSync(wavPaths.tour);
log('render.log', `audio module ${AUDIO_SRC} sha256 ${audioSha}`);
log('render.log', `OfflineAudioContext ${SR} Hz stereo, ${duration} s, ${res.suspends} suspension points; render ${res.renderMs.join(' / ')} ms (full / without bells / without effects)`);
log('render.log', `float render: sample peak ${res.stats.peakDb.toFixed(2)} dBFS, RMS ${res.stats.rmsDb.toFixed(2)} dBFS, DC ${res.stats.dc.toExponential(2)}, samples ≥ 1.0: ${res.stats.overs}, max sample step ${res.stats.maxJump.toFixed(3)}`);
log('render.log', `16-bit WAV (TPDF dither): ${wav.length} bytes, clipped samples ${res.wav.tour.clipped}, sha256 ${sha256(wav)} (kept at ${wavPaths.tour}, not in the repo)`);
log('render.log', `component WAVs (mono mid, for loudness margins): ${['bells', 'bed_bells', 'sfx', 'bed_sfx'].map((k) => wavPaths[k]).join(', ')}`);
log('render.log', `method check: max |full − without bells| before the first bell (${res.firstBellOnset.toFixed(2)} s) = ${res.residualMax.toExponential(2)} (one 16-bit step = ${(1 / 32768).toExponential(2)})`);

// loudness (EBU R 128 via ffmpeg)
const eb = ebur(wavPaths.tour);
log('loudness.log', `ffmpeg ebur128 on ${wavPaths.tour}`);
for (const line of eb.summary.split('\n')) log('loudness.log', line.replace(/^\s*\[[^\]]+\]\s*/, ''));
const astats = ffmpeg(['-i', wavPaths.tour, '-af', 'astats=measure_perchannel=none', '-f', 'null', '-']);
for (const line of astats.split('\n').filter((l) => /Parsed_astats/.test(l))) log('astats.log', line.replace(/^\s*\[[^\]]+\]\s*/, ''));
const ebBells = ebur(wavPaths.bells);
const ebBedBells = ebur(wavPaths.bed_bells);
const ebSfx = ebur(wavPaths.sfx);
const ebBedSfx = ebur(wavPaths.bed_sfx);

const fadeEnd = 3;
const minM = Math.min(...eb.frames.filter((f) => f.t >= fadeEnd).map((f) => f.M));
const maxS = Math.max(...eb.frames.map((f) => f.S).filter(Number.isFinite));
const pcm = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
const chapters = spans.map((s) => {
  const fr = inWin(eb.frames, s.start, s.end);
  let pk = 0;
  for (let i = Math.floor(s.start * SR) * 2; i < Math.min(pcm.length, Math.floor(s.end * SR) * 2); i++) pk = Math.max(pk, Math.abs(pcm[i]));
  return { chapter: s.chapter, start: r3(s.start), end: r3(s.end), mean_short_term_lufs: r1(energyMean(fr.map((f) => f.S))), max_short_term_lufs: r1(Math.max(...fr.map((f) => f.S))), max_momentary_lufs: r1(Math.max(...fr.map((f) => f.M))), sample_peak_dbfs: r1(20 * Math.log10(pk / 32768)) };
});
for (const c of chapters) log('loudness.log', `chapter ${c.chapter.padEnd(8)} ${c.start.toFixed(1).padStart(6)}–${c.end.toFixed(1).padStart(6)} s  mean S ${c.mean_short_term_lufs} LUFS  max S ${c.max_short_term_lufs}  max M ${c.max_momentary_lufs}  sample peak ${c.sample_peak_dbfs} dBFS`);

// effects: K-weighted margin over the bed without effects; the old full-mix lift kept for comparison
const cueRows = cues.map((c) => {
  const before = inWin(eb.frames, c.t - 3.5, c.t - 0.5).map((f) => f.M);
  const lift = c.t < fadeEnd + 0.5 ? null : r1(Math.max(...inWin(eb.frames, c.t, c.t + 2).map((f) => f.M)) - median(before));
  const row = { ...c, t: r3(c.t), mix_lift_lu: lift };
  if (c.name !== 'bell') row.over_bed_lu = overBed(ebSfx.frames, ebBedSfx.frames, c.t + 0.1, c.t + 1.6);
  return row;
});
for (const c of cueRows) if (c.name !== 'bell') log('cues.log', `${c.t.toFixed(2).padStart(7)} s  ${c.name.padEnd(7)} over bed ${c.over_bed_lu} LU (K-weighted momentary)   full-mix lift ${c.mix_lift_lu === null ? 'n/a (fade-in)' : `${c.mix_lift_lu} LU`}`);
const counts = Object.fromEntries(Object.keys(EXPECT_CUES).map((k) => [k, cues.filter((c) => c.name === k).length]));
log('cues.log', `counts: ${JSON.stringify(counts)} (tick ×${cues.filter((c) => c.name === 'tick').length})`);
const igniteM = r1(Math.max(...inWin(eb.frames, 0, fadeEnd).map((f) => f.M)));
log('cues.log', `ignite (sound switching on): loudest momentary value in the first ${fadeEnd} s ${igniteM} LUFS vs the tour's max short-term ${r1(maxS)} LUFS`);

const NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const note = (m) => `${NAME[m % 12]}${Math.floor(m / 12) - 1}`;
const bellRows = res.bells.map((b) => ({ ...b, note: note(b.midi), overBedLu: overBed(ebBells.frames, ebBedBells.frames, b.onset + 0.1, b.onset + 1.0) }));
for (const b of bellRows) log('bells.log', `SZ${String(b.index + 1).padStart(2, '0')} ${b.crewed ? 'crewed  ' : 'uncrewed'} ${b.onset.toFixed(2).padStart(7)} s  ${b.note.padEnd(4)} expected ${b.expectedHz.toFixed(2).padStart(7)} Hz  measured ${b.measuredHz.toFixed(2).padStart(7)} Hz  ${b.cents >= 0 ? '+' : ''}${b.cents.toFixed(1)} cents  band SMR ${b.bandSmrDb} dB  over bed ${b.overBedLu} LU  (broadband ${b.broadbandRatioDb} dB)`);

// artifacts for people: AAC to listen to, spectrogram, loudness timeline
const m4aPath = join(OUT, 'tour.m4a');
ffmpeg(['-y', '-i', wavPaths.tour, '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', `${m4aPath}.tmp.m4a`]);
renameSync(`${m4aPath}.tmp.m4a`, m4aPath);
const specPath = join(OUT, 'spectrogram.png');
ffmpeg(['-y', '-i', wavPaths.tour, '-lavfi', 'showspectrumpic=s=1800x640:mode=combined:color=intensity:scale=log:fscale=log:legend=1', `${specPath}.tmp.png`]);
renameSync(`${specPath}.tmp.png`, specPath);
const chartPath = join(OUT, 'loudness.png');
const svg = chartSvg({ frames: eb.frames, spans, cues, I: eb.I, duration });
const cp = await browser.newPage({ viewport: { width: 1800, height: 560 }, deviceScaleFactor: 1 });
await cp.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
await cp.screenshot({ path: `${chartPath}.tmp.png` });
renameSync(`${chartPath}.tmp.png`, chartPath);
await cp.close();
await browser.close();

// checks
const bellsInOrder = bellRows.map((b) => b.index).join(',') === Array.from({ length: 24 }, (_, i) => i).join(',');
const fxRows = cueRows.filter((c) => c.name !== 'bell' && c.name !== 'tick' && c.name !== 'ignite');
const within = (v, [a, b]) => v >= a && v <= b;
const checks = [
  { id: 'A1', desc: 'true peak', threshold: `≤ ${T.truePeakMax} dBTP`, value: eb.TP, pass: eb.TP <= T.truePeakMax },
  { id: 'A2', desc: 'clipped samples in the 16-bit export', threshold: '= 0', value: res.wav.tour.clipped, pass: res.wav.tour.clipped === 0 },
  { id: 'A3', desc: 'integrated loudness', threshold: `${T.integrated[0]} … ${T.integrated[1]} LUFS`, value: eb.I, pass: within(eb.I, T.integrated) },
  { id: 'A4', desc: 'loudest 3-second stretch (max short-term loudness)', threshold: `≤ ${T.shortTermMax} LUFS`, value: r1(maxS), pass: maxS <= T.shortTermMax },
  { id: 'A5', desc: `music bed never drops out (min momentary loudness after ${fadeEnd} s)`, threshold: `≥ ${T.bedFloor} LUFS`, value: r1(minM), pass: minM >= T.bedFloor },
  { id: 'A6', desc: 'DC offset', threshold: `|dc| < ${T.dcMax}`, value: Number(res.stats.dc.toExponential(2)), pass: Math.abs(res.stats.dc) < T.dcMax },
  { id: 'A7', desc: 'effect inventory over the tour', threshold: JSON.stringify(EXPECT_CUES), value: JSON.stringify(counts), pass: Object.entries(EXPECT_CUES).every(([k, n]) => counts[k] === n) },
  { id: 'A8', desc: 'mission bells ring once each, SZ1 → SZ24 in order', threshold: '0…23', value: bellRows.map((b) => b.index).join(','), pass: bellsInOrder },
  { id: 'A9', desc: 'every bell sounds its score note', threshold: `|cents| ≤ ${T.bellCents}`, value: `worst ${Math.max(...bellRows.map((b) => Math.abs(b.cents)))} cents`, pass: bellRows.length === 24 && bellRows.every((b) => Math.abs(b.cents) <= T.bellCents) },
  { id: 'A10', desc: 'every bell stands clear of the bed inside its own third-octave band', threshold: `≥ ${T.bellBandSmrMin} dB`, value: `lowest ${Math.min(...bellRows.map((b) => b.bandSmrDb))} dB`, pass: bellRows.every((b) => b.bandSmrDb >= T.bellBandSmrMin) },
  { id: 'A11', desc: 'every bell is present but never piercing (K-weighted momentary loudness over the bed)', threshold: `${T.bellOverBed[0]} … ${T.bellOverBed[1]} LU`, value: `${Math.min(...bellRows.map((b) => b.overBedLu))} … ${Math.max(...bellRows.map((b) => b.overBedLu))} LU`, pass: bellRows.every((b) => within(b.overBedLu, T.bellOverBed)) },
  { id: 'A12', desc: 'effects are heard but do not startle (K-weighted momentary loudness over the bed)', threshold: `${T.cueOverBed[0]} … ${T.cueOverBed[1]} LU`, value: fxRows.map((c) => `${c.name}@${c.t.toFixed(1)}s ${c.over_bed_lu}`).join('; '), pass: fxRows.every((c) => within(c.over_bed_lu, T.cueOverBed)) },
  { id: 'A13', desc: 'method: full and without-bells renders agree before the first bell', threshold: `< ${(1 / 32768).toExponential(2)} (one 16-bit step)`, value: Number(res.residualMax.toExponential(2)), pass: res.residualMax < T.methodResidualMax },
  { id: 'A14', desc: 'no page errors while recording', threshold: '0', value: recordErrors.length, pass: recordErrors.length === 0 },
];
for (const c of checks) log('checks.log', `${c.pass ? 'PASS' : 'FAIL'}  ${c.id.padEnd(4)} ${c.desc}: ${c.value} (${c.threshold})`);
const status = checks.every((c) => c.pass) ? 'PASS' : 'FAIL';
log('checks.log', `status ${status}`);

const file = (p) => {
  const b = readFileSync(p);
  return { path: relative(process.cwd(), p), sha256: sha256(b), bytes: b.length };
};
const results = {
  schema_version: 1,
  suite: 'audio',
  generated_at: new Date().toISOString(),
  tool: 'scripts/verify-audio.mjs',
  inputs: { base: BASE, audio_module: { path: AUDIO_SRC, sha256: audioSha }, events: { path: relative(process.cwd(), EVENTS_IN || eventsPath), sha256: sha256(Buffer.from(EVENTS_IN ? readFileSync(EVENTS_IN) : eventsJson)), calls: events.length, recorded_now: recorded }, sample_rate: SR, seed: SEED, duration_s: duration, hero_hold_s: HERO_HOLD_S, tail_s: TAIL_S },
  artifacts: { listen: file(m4aPath), spectrogram: file(specPath), loudness_chart: file(chartPath), wav: { path: wavPaths.tour, sha256: sha256(wav), bytes: wav.length, kept_in_repo: false } },
  measurements: { integrated_lufs: eb.I, lra_lu: eb.LRA, true_peak_dbtp: eb.TP, sample_peak_dbfs: r1(res.stats.peakDb), rms_dbfs: r1(res.stats.rmsDb), dc_offset: Number(res.stats.dc.toExponential(2)), float_samples_at_or_over_full_scale: res.stats.overs, clipped_samples_16bit: res.wav.tour.clipped, max_short_term_lufs: r1(maxS), min_momentary_lufs_after_fade: r1(minM), ignite_max_momentary_lufs: igniteM, render_ms: res.renderMs, method_residual: Number(res.residualMax.toExponential(2)) },
  thresholds: T,
  chapters,
  cues: cueRows,
  bells: bellRows,
  checks: checks.map(({ pass, ...c }) => ({ ...c, status: pass ? 'PASS' : 'FAIL' })),
  status,
};
writeAtomic(join(OUT, 'results.json'), JSON.stringify(results, null, 2) + '\n');
flushLogs();
console.log(`\naudio verification ${status} → ${join(OUT, 'results.json')}`);
process.exit(status === 'PASS' ? 0 : 1);
