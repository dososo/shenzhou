/**
 * The film's clock: one schedule drives the 3D shot (scene.ts), the type (build.mjs writes the
 * HyperFrames compositions from it) and the score (score events). Everything is a function of the
 * film time t in seconds, so any frame renders on its own.
 *
 * Shots reuse the site's own key frames (src/three/twin-keys.ts): `f` is the same key position the
 * page's scroll drives, so every framing in the film is one the site's layout gate has checked.
 */
import { FLEET, FLEET_SEG, FLEET_UNITS, clamp01, eraOfMission, sampleKeys } from '../../src/three/twin-keys';
import { flights } from './copy';

export const FPS = 30;
export const DURATION = 86;

/* ------------------------------------------------------------------ beats */

/** Seconds each flight holds the screen. Featured flights hold longer; the station era speeds up. */
const HOLD = [2.4, 1.4, 1.3, 1.3, 2.6, 1.5, 1.9, 1.4, 1.4, 1.9, 1.3, 2.2, 1.2, 1.2, 1.15, 1.15, 1.1, 1.1, 1.05, 1.05, 1.0, 1.0, 1.05, 3.8];
/** The first flight's beat starts here (after the cover, the pull-out and the 24 faint rings). */
export const FLEET_START = 6.8;
/** One beat of silence before the last flight. */
export const PAUSE = 0.8;

/** Flights whose beat cuts away from the planet to the craft (a punch-in on the beat). */
const INSERT: Record<number, 'hero' | 'dock'> = { 4: 'hero', 11: 'dock' };

export interface Beat {
  index: number;
  t0: number;
  t1: number;
  view: 'planet' | 'hero' | 'dock';
  era: number;
}

export const beats: Beat[] = (() => {
  const out: Beat[] = [];
  let t = FLEET_START;
  HOLD.forEach((d, index) => {
    if (index === 23) t += PAUSE;
    out.push({ index, t0: r3(t), t1: r3(t + d), view: INSERT[index] ?? 'planet', era: eraOfMission(index) });
    t += d;
  });
  return out;
})();
function r3(v: number) {
  return Math.round(v * 1000) / 1000;
}

export const PAUSE_AT = beats[22].t1;
export const FLEET_END = beats[23].t1;

/** The return and the ending, in film seconds (see SPEC.md, shots 27–34). */
export const T = {
  cover: [0, 3.2],
  pull: [3.2, 5.6],
  title: [5.6, FLEET_START],
  turn: [FLEET_END, FLEET_END + 2.2],
  om: [FLEET_END + 2.2, FLEET_END + 6.7],
  sm: [FLEET_END + 6.7, FLEET_END + 11.2],
  reentry: [FLEET_END + 11.2, FLEET_END + 19.2],
  home: [FLEET_END + 19.2, FLEET_END + 29.0],
  black: [FLEET_END + 29.0, FLEET_END + 29.8],
  payoff: [FLEET_END + 29.8, FLEET_END + 36.8],
  end: [FLEET_END + 36.8, DURATION],
} as const;
/** within a return shot: the camera move between two keys, then the hold on the second */
const MOVE = { sm: 2.2, reentry: 2.5, home: 3.0 };

/* ------------------------------------------------------------------- shot */

export interface Shot {
  /** key position for Twin.update */
  f: number;
  /** camera distance factor from the look-at point (a dolly inside the shot) */
  dolly: number;
  /** the hero turntable's clock (Twin's sway), seconds */
  sway: number;
  /** 0 … 1 darkening drawn over the picture by the type layer (not here) */
  black: boolean;
  /** degrees the camera sinks about the look-at point and looks up by (the craft keeps its place on
   *  screen, the planet drops in frame); 0 when absent */
  tilt?: number;
  /** px the whole picture rises on screen (the site's own off-centre shift, extended); 0 when absent */
  lift?: number;
  /** px the whole picture moves right on screen (same projection shift, sideways); 0 when absent */
  shift?: number;
}

/** The cover's framing: the site's hero frame puts the limb behind the left column, so the cover sinks
 *  the camera until every line of type sits on black sky (tilt), and lifts the picture so the craft's
 *  boxes clear the subtitle line (lift); the pull-out eases both back to the site's frame (SPEC shot 1). */
export const COVER_TILT = 11.4;
export const COVER_LIFT = 48;

/** The docking insert (Shenzhou-12): the site's docking frame lays the pair across the left half, where
 *  the fleet's type column stands (x 192–687), so "2021" ran over the craft, and the propulsion module's
 *  left solar wing reaches past the frame's left edge (every vertex projected at 25.2–27.4 s). The film
 *  pulls the camera back (about 0.74 of the site's size) and moves the picture right: the wing's tip stays
 *  at x ≥ 640, the craft sits on the right third, and the station runs off the right edge as on the site. */
export const DOCK_DOLLY = [1.35, 1.3] as const;
export const DOCK_SHIFT = 510;

/** The return's first two steps (key 5 and the move to key 6): the propulsion module's left solar wing
 *  reaches across the type column (its silhouette sat behind "390" through 46.6–50.4 s and came within
 *  8 px of "145" at 51.2 s). The picture moves right by RET_SHIFT for both steps, from the cut at the
 *  first one, and eases back over the first RET_EASE s of the swing to the capsule, before "约 7 公里/秒". */
export const RET_SHIFT = 180;
const RET_EASE = 1;

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const inOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const out2 = (u: number) => 1 - (1 - u) * (1 - u);
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a));
const inside = (t: number, [a, b]: readonly [number, number]) => t >= a && t < b;

/** Key position of the fleet hold for a mission-space position m (see twin-keys fleetM). */
export const fleetF = (m: number) => FLEET_SEG + (FLEET.intro + m) / FLEET_UNITS;
const DOCK_F = 4;
const OM_F = 5;

/** Mission-space position m at film time t (−1.5 title beat … 24+ closing beat). */
export function missionAt(t: number): number {
  if (t < T.title[0]) return -FLEET.intro;
  if (t < 6.4) return lerp(-FLEET.intro, -0.45, span(t, [T.title[0], 6.4]));
  if (t < FLEET_START) return lerp(-0.45, 0, span(t, [6.4, FLEET_START]));
  for (const b of beats) if (t >= b.t0 && t < b.t1) return b.index + out2(span(t, [b.t0, b.t1])) * 0.995;
  if (t >= PAUSE_AT && t < beats[23].t0) return 22.995;
  if (t < T.payoff[0]) return 23.995;
  // closing beat: every ring brightens (fleet outro), then holds
  return lerp(24, 25.2, out2(span(t, [T.payoff[0], T.payoff[0] + 1.2])));
}

/** The 3D shot at film time t. */
export function shotAt(t: number): Shot {
  const hold = (f: number, d0: number, d1: number, range: readonly [number, number], sway = 0): Shot => ({
    f,
    dolly: lerp(d0, d1, inOut(span(t, range))),
    sway,
    black: false,
  });
  if (inside(t, T.cover)) return { ...hold(0, 1, 0.96, T.cover, 4 + t), tilt: COVER_TILT, lift: COVER_LIFT };
  if (inside(t, T.pull)) {
    const u = span(t, T.pull);
    const k = 1 - inOut(u);
    return { f: 0.22 + 0.56 * u, dolly: lerp(0.96, 1, u), sway: 4 + t, black: false, tilt: COVER_TILT * k, lift: COVER_LIFT * k };
  }
  if (t < FLEET_END) {
    const b = beats.find((x) => t >= x.t0 && t < x.t1);
    if (b?.view === 'hero') return hold(0, 0.93, 0.89, [b.t0, b.t1], 18 + (t - b.t0));
    if (b?.view === 'dock') return { ...hold(DOCK_F, DOCK_DOLLY[0], DOCK_DOLLY[1], [b.t0, b.t1]), shift: DOCK_SHIFT };
    return { f: fleetF(missionAt(t)), dolly: 1, sway: 0, black: false };
  }
  if (inside(t, T.turn)) return { f: fleetF(missionAt(t)), dolly: lerp(1, 1.02, span(t, T.turn)), sway: 0, black: false };
  if (inside(t, T.om)) return { ...hold(OM_F, 1, 0.96, T.om), shift: RET_SHIFT };
  if (inside(t, T.sm)) return { ...move(t, OM_F, T.sm, MOVE.sm), shift: RET_SHIFT };
  if (inside(t, T.reentry)) {
    const back = RET_SHIFT * (1 - inOut(span(t, [T.reentry[0], T.reentry[0] + RET_EASE])));
    return { ...move(t, OM_F + 1, T.reentry, MOVE.reentry), shift: back };
  }
  if (inside(t, T.home)) return move(t, OM_F + 2, T.home, MOVE.home);
  if (inside(t, T.black)) return { f: OM_F + 3, dolly: 0.97, sway: 0, black: true };
  return { f: fleetF(missionAt(t)), dolly: lerp(1, 1.06, inOut(span(t, [T.payoff[0], DURATION]))), sway: 0, black: false };
}

/** A return shot: the site's transition from key k to k + 1 (its middle 56 %), then a slow push on k + 1. */
function move(t: number, k: number, range: readonly [number, number], moveS: number): Shot {
  const m = [range[0], range[0] + moveS] as const;
  if (t < m[1]) return { f: k + 0.22 + 0.56 * span(t, m), dolly: 1, sway: 0, black: false };
  return { f: k + 1, dolly: lerp(1, 0.96, inOut(span(t, [m[1], range[1]]))), sway: 0, black: false };
}

/* ------------------------------------------------------------------ score */

export interface ScoreEvent {
  t: number;
  k: 'update' | 'cue';
  s?: { chapter: string; era: number; mood: Record<string, number>; plasma: number; chute: number };
  name?: string;
  o?: { index?: number; crewed?: boolean };
}

/** The story chapter the music follows (the inserts stay in the fleet's chords). */
function scoreChapter(t: number): { chapter: string; era: number } {
  if (t < T.pull[0]) return { chapter: 'orbit', era: 0 };
  if (t < T.turn[0] + 0.1) {
    const b = [...beats].reverse().find((x) => t >= x.t0);
    return { chapter: 'fleet', era: b ? b.era : 0 };
  }
  if (t < T.sm[0]) return { chapter: 'om-sep', era: 3 };
  if (t < T.reentry[0]) return { chapter: 'sm-sep', era: 3 };
  if (t < T.home[0]) return { chapter: 'reentry', era: 3 };
  if (t < T.payoff[0]) return { chapter: 'home', era: 3 };
  return { chapter: 'fleet', era: 3 };
}

const FRAME = 1 / FPS;

/** The calls the site's sound engine gets, in film seconds: updates every 0.1 s, cues on the picture. */
export function scoreEvents(): ScoreEvent[] {
  const ev: ScoreEvent[] = [];
  for (let i = 0; i * 0.1 < DURATION; i++) {
    const t = r3(i * 0.1);
    const s = sampleKeys(shotAt(t).f);
    const { chapter, era } = scoreChapter(t);
    // the inserts show other keys; the music keeps the fleet's light (space) there
    const mood = chapter === 'fleet' || chapter === 'orbit' ? { space: 1 } : s.mood;
    ev.push({ t, k: 'update', s: { chapter, era, mood, plasma: s.plasma, chute: s.chute } });
  }
  const cue = (t: number, name: string, o?: ScoreEvent['o']) => ev.push({ t: r3(t + FRAME), k: 'cue', name, ...(o ? { o } : {}) });
  cue(0.25, 'ignite');
  cue(T.pull[0] + 0.05, 'whoosh');
  for (const b of beats) cue(b.t0, 'bell', { index: b.index, crewed: flights[b.index].crewed });
  cue(T.om[0], 'sep');
  cue(T.sm[0] + 0.4, 'sep');
  cue(T.home[0] + 1.5, 'chute');
  cue(T.black[0] + 0.05, 'sep');
  cue(T.payoff[0], 'whoosh');
  return ev.sort((a, b) => a.t - b.t || (a.k === 'update' ? -1 : 1));
}

/** Post-mix moves on the rendered score: the silent beat before the last flight, and the end. */
export const MIX = {
  silence: { from: PAUSE_AT, to: beats[23].t0, gainDb: -26, fadeS: 0.18 },
  fadeOut: { at: DURATION - 1.5, s: 1.5 },
};
