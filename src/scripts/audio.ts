/**
 * Procedural score and sound effects (Web Audio, generated in the browser — no audio files, so
 * nothing to license). Off until the visitor turns it on with a click (autoplay policy).
 *
 * Music: a slow pad that glides between chords per chapter (D minor → D major for the station
 * era and the homecoming), a root drone and a high shimmer for space. Each mission in the fleet
 * chapter rings a bell that climbs over the 24 flights; each bell is snapped to the pentatonic
 * (宫商角徵羽) mode that sits inside its era's chord, so no bell rubs against the pad.
 * Effects: chapter whoosh, ignition, docking latch, pyro separation, re-entry roar, parachute
 * snap, UI tick. (The story ends under the main parachute, before touchdown, so there is no
 * landing sound.)
 *
 * Mix: the pad and the shimmer step back under each bell (sidechain-style); everything passes a
 * 25 Hz infrasonic high-pass, a compressor and a 4× oversampled soft ceiling. Levels are checked
 * by scripts/verify-audio.mjs (loudness, true peak, each bell and effect over the bed).
 */

export type Cue = 'ignite' | 'whoosh' | 'bell' | 'dock' | 'sep' | 'chute' | 'tick';

export interface SceneSound {
  chapter: string;
  /** fleet era 0…3 (only meaningful in the fleet chapter) */
  era: number;
  mood: Record<string, number>;
  plasma: number;
  chute: number;
}

export interface Sound {
  readonly on: boolean;
  enable(): Promise<void>;
  disable(): void;
  update(s: SceneSound): void;
  cue(name: Cue, opts?: { index?: number; crewed?: boolean }): void;
  onChange(fn: (on: boolean) => void): void;
}

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** root + four pad voices (MIDI), voiced in one register so the glides stay short. */
export const CHORDS: Record<string, { root: number; pad: [number, number, number, number] }> = {
  dm9: { root: 38, pad: [45, 53, 60, 64] },
  bbmaj9: { root: 34, pad: [50, 53, 57, 60] },
  fmaj9: { root: 41, pad: [52, 55, 57, 60] },
  dadd9: { root: 38, pad: [57, 62, 64, 66] },
  gm9: { root: 43, pad: [46, 53, 57, 62] },
  tense: { root: 38, pad: [45, 51, 60, 62] },
  dmaj9: { root: 38, pad: [54, 57, 61, 64] },
};
export const ERA_CHORD = ['dm9', 'bbmaj9', 'fmaj9', 'dadd9'];
const CHAPTER_CHORD: Record<string, string> = {
  orbit: 'dm9',
  modules: 'dm9',
  dock: 'fmaj9',
  'om-sep': 'gm9',
  'sm-sep': 'gm9',
  reentry: 'tense',
  home: 'dmaj9',
};
/** Melodic contour for the 24 mission bells: D major pentatonic, two octaves from D4. */
const PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86];
/**
 * Pitch-class sets the bells snap to, one 宫商角徵羽 mode per fleet era, each lying inside its
 * era's pad chord: C 宫 (C D E G A) under Dm9, F 宫 (F G A C D) under Bbmaj9, C 宫 under Fmaj9,
 * D 宫 (D E F# A B) under Dadd9. The 24 bells then climb D D E E | F F A | A A C C | D … D.
 */
export const ERA_PENTA: number[][] = [
  [0, 2, 4, 7, 9],
  [5, 7, 9, 0, 2],
  [0, 2, 4, 7, 9],
  [2, 4, 6, 9, 11],
];
/** Fleet era of mission i (0-based): uncrewed tests, first crewed flights, docking, station. */
export const eraOf = (i: number) => (i < 4 ? 0 : i < 7 ? 1 : i < 11 ? 2 : 3);
/** Nearest MIDI note whose pitch class is in `set` (ties resolve downward). */
export function snapTo(midi: number, set: number[]) {
  const pc = (m: number) => ((m % 12) + 12) % 12;
  for (let d = 0; d < 12; d++) {
    if (set.includes(pc(midi - d))) return midi - d;
    if (set.includes(pc(midi + d))) return midi + d;
  }
  return midi;
}
/** The bell pitch (MIDI) for mission i. */
export function bellMidi(i: number) {
  const step = Math.round((i / 23) * (PENTA.length - 1));
  return snapTo(PENTA[Math.max(0, Math.min(PENTA.length - 1, step))], ERA_PENTA[eraOf(i)]);
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number, kind: 'white' | 'brown' | 'crackle') {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else if (Math.random() < 0.0005) {
        // crackle: sparse 0.5–3 ms grains of decaying noise (single-sample spikes click and overshoot)
        const n = 24 + Math.floor(Math.random() * 120);
        const amp = 0.25 + Math.random() * 0.45;
        for (let j = 0; j < n && i + j < len; j++) d[i + j] += amp * (Math.random() * 2 - 1) * Math.exp((-5 * j) / n);
      }
    }
  }
  return buf;
}

/** Stereo hall impulse: decaying noise, darker as it fades. */
function impulse(ctx: BaseAudioContext, seconds = 5.2) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0;
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      const x = (Math.random() * 2 - 1) * Math.exp(-t / 1.35) * (1 - Math.exp(-t / 0.006));
      const a = 0.9 - 0.78 * (i / len);
      y += a * (x - y);
      d[i] = y;
    }
  }
  return buf;
}

/**
 * Output ceiling: linear up to 0.63 (−4.0 dBFS), then a tanh knee that never passes 0.82
 * (−1.7 dBFS). Used 4× oversampled after the compressor, whose automatic make-up gain lets
 * transients through (measured −0.5 dBTP without it).
 */
function softCeiling(n = 4097) {
  const curve = new Float32Array(n);
  const knee = 0.63;
  const room = 0.19;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a <= knee ? a : knee + room * Math.tanh((a - knee) / room));
  }
  return curve;
}

function softSaw(ctx: BaseAudioContext) {
  const n = 18;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let k = 1; k < n; k++) imag[k] = 1 / Math.pow(k, 1.45);
  return ctx.createPeriodicWave(real, imag);
}

/**
 * `offline`: render into a given context instead of the speakers (tooling: an OfflineAudioContext
 * driven through suspend()/resume(), see docs/verification). Live use passes nothing.
 */
export function createSound(opts: { offline?: BaseAudioContext } = {}): Sound {
  let ctx: BaseAudioContext | null = null;
  let on = false;
  const listeners: Array<(on: boolean) => void> = [];
  let g: ReturnType<typeof build> | null = null;
  let chord = '';
  let lastUpdate = 0;

  const emit = () => listeners.forEach((fn) => fn(on));

  function build(c: BaseAudioContext) {
    const master = c.createGain();
    master.gain.value = 0;
    // nothing below 25 Hz is playable; it only eats headroom
    const infra = c.createBiquadFilter();
    infra.type = 'highpass';
    infra.frequency.value = 25;
    infra.Q.value = 0.7;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.3;
    const ceiling = c.createWaveShaper();
    ceiling.curve = softCeiling();
    ceiling.oversample = '4x';
    master.connect(infra).connect(limiter).connect(ceiling).connect(c.destination);

    const reverb = c.createConvolver();
    reverb.buffer = impulse(c);
    const wet = c.createGain();
    wet.gain.value = 0.55;
    reverb.connect(wet).connect(master);

    const music = c.createGain();
    music.gain.value = 0.34;
    music.connect(master);
    const sfx = c.createGain();
    sfx.gain.value = 0.7;
    sfx.connect(master);
    const send = (node: AudioNode, amt: number) => {
      const s = c.createGain();
      s.gain.value = amt;
      node.connect(s).connect(reverb);
    };

    // ---- pad
    const wave = softSaw(c);
    const padFilter = c.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 900;
    padFilter.Q.value = 0.5;
    const padBus = c.createGain();
    padBus.gain.value = 0.9;
    // a little out of the 250–500 Hz crowd, so bells and effects are not masked by the pad
    const mud = c.createBiquadFilter();
    mud.type = 'peaking';
    mud.frequency.value = 320;
    mud.Q.value = 0.9;
    mud.gain.value = -2.5;
    padFilter.connect(mud).connect(padBus);
    padBus.connect(music);
    send(padBus, 0.7);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.055;
    const lfoAmt = c.createGain();
    lfoAmt.gain.value = 260;
    lfo.connect(lfoAmt).connect(padFilter.frequency);
    lfo.start();
    const voices = [0, 1, 2, 3].map((v) => {
      const vg = c.createGain();
      vg.gain.value = 0.075;
      const trem = c.createOscillator();
      trem.frequency.value = 0.07 + v * 0.013;
      const tremAmt = c.createGain();
      tremAmt.gain.value = 0.02;
      trem.connect(tremAmt).connect(vg.gain);
      trem.start();
      const oscs = [-6, 6].map((cents) => {
        const o = c.createOscillator();
        o.setPeriodicWave(wave);
        o.detune.value = cents;
        o.frequency.value = 220;
        o.connect(vg);
        o.start();
        return o;
      });
      const air = c.createOscillator();
      air.type = 'sine';
      air.frequency.value = 440;
      const airG = c.createGain();
      airG.gain.value = 0.018;
      air.connect(airG).connect(padBus);
      air.start();
      vg.connect(padFilter);
      return { oscs, air };
    });

    // ---- drone + shimmer
    const drone = c.createOscillator();
    drone.type = 'sine';
    const sub = c.createOscillator();
    sub.type = 'sine';
    const droneG = c.createGain();
    droneG.gain.value = 0.12;
    drone.connect(droneG);
    const subG = c.createGain();
    subG.gain.value = 0.5;
    sub.connect(subG).connect(droneG);
    droneG.connect(music);
    drone.start();
    sub.start();
    const shimmer = c.createGain();
    shimmer.gain.value = 0;
    const sh = [0, 1].map((i) => {
      const o = c.createOscillator();
      o.type = 'sine';
      const t = c.createGain();
      t.gain.value = 0.5;
      const tl = c.createOscillator();
      tl.frequency.value = 0.11 + i * 0.07;
      const tla = c.createGain();
      tla.gain.value = 0.45;
      tl.connect(tla).connect(t.gain);
      tl.start();
      o.connect(t).connect(shimmer);
      o.start();
      return o;
    });
    const shimmerG = c.createGain();
    shimmerG.gain.value = 0.035;
    shimmer.connect(shimmerG);
    shimmerG.connect(music);
    send(shimmerG, 2.2);

    // ---- noise beds: re-entry roar, rumble, crackle; wind under the parachute
    const white = noiseBuffer(c, 2.5, 'white');
    const brown = noiseBuffer(c, 4, 'brown');
    const crackleBuf = noiseBuffer(c, 3, 'crackle');
    const loop = (buf: AudioBuffer) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start();
      return s;
    };
    const rumbleG = c.createGain();
    rumbleG.gain.value = 0;
    const rumbleF = c.createBiquadFilter();
    rumbleF.type = 'lowpass';
    rumbleF.frequency.value = 160;
    loop(brown).connect(rumbleF).connect(rumbleG).connect(sfx);
    const roarG = c.createGain();
    roarG.gain.value = 0;
    const roarF = c.createBiquadFilter();
    roarF.type = 'bandpass';
    roarF.frequency.value = 520;
    roarF.Q.value = 0.6;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 2.4);
    }
    shaper.curve = curve;
    // the saturation spreads hiss up to 20 kHz; a capsule's roar is low and heavy, so take the top off
    const roarTop = c.createBiquadFilter();
    roarTop.type = 'lowpass';
    roarTop.frequency.value = 4500;
    roarTop.Q.value = 0.5;
    loop(white).connect(roarF).connect(shaper).connect(roarTop).connect(roarG).connect(sfx);
    send(roarG, 0.25);
    const crackleG = c.createGain();
    crackleG.gain.value = 0;
    const crackleF = c.createBiquadFilter();
    crackleF.type = 'highpass';
    crackleF.frequency.value = 1800;
    const crackleTop = c.createBiquadFilter();
    crackleTop.type = 'lowpass';
    crackleTop.frequency.value = 6500;
    loop(crackleBuf).connect(crackleF).connect(crackleTop).connect(crackleG).connect(sfx);
    const windG = c.createGain();
    windG.gain.value = 0;
    const windF = c.createBiquadFilter();
    windF.type = 'bandpass';
    windF.frequency.value = 420;
    windF.Q.value = 0.55;
    const windL = c.createOscillator();
    windL.frequency.value = 0.09;
    const windLA = c.createGain();
    windLA.gain.value = 160;
    windL.connect(windLA).connect(windF.frequency);
    windL.start();
    loop(white).connect(windF).connect(windG).connect(sfx);
    send(windG, 0.4);

    return { master, music, sfx, reverb, send, padFilter, padBus, voices, drone, sub, droneG, shimmer, shimmerG, sh, rumbleG, rumbleF, roarG, roarF, crackleG, windG, white };
  }

  function setChord(name: string, now: number, tau = 1.1) {
    if (!g || name === chord || !CHORDS[name]) return;
    chord = name;
    const ch = CHORDS[name];
    ch.pad.forEach((m, i) => {
      const f = mtof(m);
      for (const o of g!.voices[i].oscs) o.frequency.setTargetAtTime(f, now, tau);
      g!.voices[i].air.frequency.setTargetAtTime(f * 2, now, tau);
    });
    g.drone.frequency.setTargetAtTime(mtof(ch.root), now, tau * 1.4);
    g.sub.frequency.setTargetAtTime(mtof(ch.root - 12), now, tau * 1.4);
    g.sh[0].frequency.setTargetAtTime(mtof(ch.root + 36), now, tau);
    g.sh[1].frequency.setTargetAtTime(mtof(ch.root + 43), now, tau);
  }

  /** One-shot helpers ------------------------------------------------------ */
  function burst(c: BaseAudioContext, t: number, dur: number, filter: BiquadFilterType, f0: number, f1: number, q: number, gain: number, pan = 0, verb = 0.2) {
    if (!g) return;
    const s = c.createBufferSource();
    s.buffer = g.white;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const a = c.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.03, dur * 0.2));
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    s.connect(f).connect(a).connect(p).connect(g.sfx);
    if (verb) g.send(p, verb);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }
  /** A noise swell that opens up and crosses the stereo field: rises for 55 % of `dur`, then falls. */
  function swoosh(c: BaseAudioContext, t: number, dur: number, type: BiquadFilterType, f0: number, fPeak: number, f1: number, gain: number, panFrom: number, panTo: number) {
    if (!g) return;
    const s = c.createBufferSource();
    s.buffer = g.white;
    s.loop = true;
    const peakAt = t + dur * 0.55;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = 0.9;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(fPeak, peakAt);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const a = c.createGain();
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(gain, peakAt);
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = c.createStereoPanner();
    p.pan.setValueAtTime(panFrom, t);
    p.pan.linearRampToValueAtTime(panTo, t + dur);
    s.connect(f).connect(a).connect(p).connect(g.sfx);
    g.send(p, 0.35);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.05);
  }
  function thump(c: BaseAudioContext, t: number, f0: number, f1: number, dur: number, gain: number) {
    if (!g) return;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const a = c.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(g.sfx);
    g.send(a, 0.15);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function bell(c: BaseAudioContext, t: number, midi: number, rich: boolean, pan: number) {
    if (!g) return;
    const f = mtof(midi);
    const out = c.createGain();
    out.gain.value = 1;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    out.connect(p).connect(g.sfx);
    g.send(p, 0.85);
    const partial = (ratio: number, amp: number, decay: number, mod: number) => {
      const car = c.createOscillator();
      car.type = 'sine';
      car.frequency.value = f * ratio;
      const m = c.createOscillator();
      m.type = 'sine';
      m.frequency.value = f * ratio * 3.5;
      const mg = c.createGain();
      mg.gain.setValueAtTime(f * mod, t);
      mg.gain.exponentialRampToValueAtTime(1, t + decay * 0.6);
      m.connect(mg).connect(car.frequency);
      const a = c.createGain();
      a.gain.setValueAtTime(0.0001, t);
      a.gain.exponentialRampToValueAtTime(amp, t + 0.006);
      a.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      car.connect(a).connect(out);
      car.start(t);
      m.start(t);
      car.stop(t + decay + 0.1);
      m.stop(t + decay + 0.1);
    };
    partial(1, 0.32, 3.2, 1.6);
    partial(2.01, 0.1, 1.4, 0.8);
    if (rich) {
      partial(0.5, 0.2, 3.8, 0.6);
      partial(3.0, 0.06, 0.9, 0.4);
    }
    // make room: the pad and the shimmer (which share the bells' pitches) dip under each bell
    const duck = (p: AudioParam, base: number, depth: number) => {
      p.cancelScheduledValues(t);
      p.setTargetAtTime(base * depth, t, 0.03);
      p.setTargetAtTime(base, t + 0.35, 0.9);
    };
    duck(g.padBus.gain, 0.9, 0.75);
    duck(g.shimmerG.gain, 0.035, 0.5);
  }

  const api: Sound = {
    get on() {
      return on;
    },
    async enable() {
      if (!ctx && opts.offline) {
        ctx = opts.offline;
        g = build(ctx);
        chord = '';
        setChord('dm9', ctx.currentTime, 0.01);
      }
      if (!ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        const live = new AC();
        ctx = live;
        g = build(live);
        chord = '';
        setChord('dm9', live.currentTime, 0.01);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) void live.suspend();
          else if (on) void live.resume();
        });
      }
      if (!opts.offline) await (ctx as AudioContext).resume();
      on = true;
      const t = ctx.currentTime;
      g!.master.gain.cancelScheduledValues(t);
      g!.master.gain.setTargetAtTime(0.8, t, 0.9);
      try {
        localStorage.setItem('sz-sound', '1');
      } catch {
        /* storage may be blocked */
      }
      emit();
    },
    disable() {
      if (!ctx || !g) return;
      on = false;
      const t = ctx.currentTime;
      g.master.gain.cancelScheduledValues(t);
      g.master.gain.setTargetAtTime(0, t, 0.25);
      const c = ctx;
      if (!opts.offline) window.setTimeout(() => !on && void (c as AudioContext).suspend(), 1400);
      try {
        localStorage.setItem('sz-sound', '0');
      } catch {
        /* storage may be blocked */
      }
      emit();
    },
    update(s: SceneSound) {
      if (!ctx || !g || !on) return;
      const now = ctx.currentTime;
      if (now - lastUpdate < 0.08) return;
      lastUpdate = now;
      const name = s.chapter === 'fleet' ? ERA_CHORD[Math.max(0, Math.min(3, s.era))] : CHAPTER_CHORD[s.chapter] ?? 'dm9';
      setChord(name, now);
      const m = s.mood;
      const cutoff = 650 * (m.space ?? 0) + 820 * (m.studio ?? 0) + 380 * (m.fire ?? 0) + 1500 * (m.dawn ?? 0) + (s.chapter === 'fleet' && s.era >= 3 ? 500 : 0);
      g.padFilter.frequency.setTargetAtTime(Math.max(260, cutoff), now, 0.6);
      g.shimmer.gain.setTargetAtTime(1 * (m.space ?? 0) + 0.55 * (m.studio ?? 0) + 0.7 * (m.dawn ?? 0), now, 0.8);
      g.droneG.gain.setTargetAtTime(0.1 + 0.12 * (m.fire ?? 0), now, 0.8);
      const p = s.plasma;
      g.rumbleG.gain.setTargetAtTime(0.9 * p, now, 0.25);
      g.rumbleF.frequency.setTargetAtTime(120 + 200 * p, now, 0.3);
      g.roarG.gain.setTargetAtTime(0.16 * p * p, now, 0.2);
      g.roarF.frequency.setTargetAtTime(380 + 420 * p + Math.random() * 120 * p, now, 0.15);
      g.crackleG.gain.setTargetAtTime(1.1 * p * p, now, 0.15);
      g.windG.gain.setTargetAtTime(0.14 * s.chute, now, 0.6);
    },
    cue(name: Cue, opts = {}) {
      if (!ctx || !g || !on) return;
      const c = ctx;
      const t = c.currentTime + 0.01;
      switch (name) {
        case 'ignite':
          thump(c, t, 72, 30, 2.6, 0.9);
          burst(c, t, 3.2, 'lowpass', 1400, 90, 0.7, 0.5, 0, 0.4);
          burst(c, t + 0.05, 1.2, 'bandpass', 2400, 400, 0.8, 0.12, 0, 0.6);
          break;
        case 'whoosh':
          // the page turns: a swell of air that opens up and crosses from left to right
          swoosh(c, t, 1.5, 'lowpass', 280, 4200, 700, 0.42, -0.7, 0.7);
          swoosh(c, t + 0.04, 1.4, 'highpass', 2600, 5200, 3000, 0.11, 0.6, -0.6);
          break;
        case 'bell': {
          const i = opts.index ?? 0;
          bell(c, t, bellMidi(i), !!opts.crewed, -0.35 + (i / 23) * 0.7);
          break;
        }
        case 'dock':
          // contact, the metal rings in two modes, then the hooks latch
          thump(c, t, 130, 62, 0.35, 0.6);
          burst(c, t, 0.55, 'bandpass', 1900, 1500, 14, 0.7, 0.1, 0.4);
          burst(c, t + 0.01, 0.4, 'bandpass', 2950, 2700, 18, 0.45, -0.1, 0.4);
          burst(c, t + 0.28, 0.05, 'highpass', 3200, 3000, 0.7, 0.22, -0.2, 0.2);
          burst(c, t + 0.44, 0.05, 'highpass', 3000, 2800, 0.7, 0.2, 0.2, 0.2);
          break;
        case 'sep':
          // pyrotechnic bolts: a sharp crack with a short body, then the push-off
          burst(c, t, 0.09, 'highpass', 1400, 1200, 0.7, 0.55, 0, 0.35);
          burst(c, t, 0.35, 'bandpass', 900, 400, 1.2, 0.3, 0, 0.3);
          thump(c, t, 110, 42, 0.6, 0.6);
          break;
        case 'chute':
          // the canopy fills with air: a soft low whump with a flap of cloth on top
          burst(c, t, 0.75, 'bandpass', 620, 240, 0.9, 0.7, 0, 0.35);
          burst(c, t + 0.03, 0.28, 'lowpass', 3200, 900, 0.8, 0.28, 0.15, 0.25);
          thump(c, t + 0.04, 115, 55, 0.55, 0.55);
          break;
        case 'tick':
          burst(c, t, 0.03, 'bandpass', 3200, 3000, 4, 0.05, 0, 0);
          break;
      }
    },
    onChange(fn) {
      listeners.push(fn);
    },
  };
  return api;
}
