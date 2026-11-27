/** Scroll keys, lighting moods and the scroll → key mapping of the 3D story (no DOM / WebGL, so tests can import it). */

/* ------------------------------------------------------------------ moods */

export interface Mood {
  skyTop: number;
  skyHor: number;
  env: number;
  key: number;
  keyColor: number;
  keyDir: [number, number, number];
  /** sun direction used to light the planet (the craft's key may be cheated toward the camera) */
  earthDir: [number, number, number];
  rim: number;
  hemi: number;
  hemiSky: number;
  hemiGround: number;
  bloom: number;
  vignette: number;
  grain: number;
  earth: number;
  stars: number;
  guides: number;
  /** dawn ground plane + horizon haze */
  ground: number;
  /** sun disc and glow painted into the sky dome */
  sun: number;
}

/**
 * Four lighting moods; every scroll key is a weighted mix of them. `env` scales the environment light
 * (orbit: black sky over the sunlit planet; landing: blue sky over the Gobi, see twin.ts), so the
 * planet's glow below, not a light box, fills the shadows.
 */
export const MOODS: Record<'space' | 'studio' | 'fire' | 'dawn', Mood> = {
  // hero: the craft is lit from the camera's upper left; the planet keeps a low sun so its limb glows
  space: {
    skyTop: 0x010204, skyHor: 0x02050b, env: 1, key: 3.4, keyColor: 0xfff1de, keyDir: [-0.19, 0.64, 0.74], earthDir: [-0.86, 0.46, 0.2],
    rim: 0, hemi: 0.3, hemiSky: 0x04070c, hemiGround: 0x2c5e9e, bloom: 0.42, vignette: 0.4, grain: 0.03,
    earth: 1, stars: 1, guides: 0, ground: 0, sun: 0,
  },
  // the engineering chapters stay in orbit: sun from the front-left, a cool rim from behind, earthshine below
  studio: {
    skyTop: 0x010203, skyHor: 0x03060b, env: 1, key: 2.8, keyColor: 0xfff4e6, keyDir: [-0.52, 0.6, 0.6], earthDir: [-0.52, 0.6, 0.6],
    rim: 0.8, hemi: 0.2, hemiSky: 0x0a0f17, hemiGround: 0x24466f, bloom: 0.24, vignette: 0.42, grain: 0.028,
    earth: 1, stars: 0.55, guides: 1, ground: 0, sun: 0,
  },
  // re-entry over the night side: the sun is behind the planet, the capsule lights itself (the plasma's
  // warm glow from above fills the afterbody, so the hull reads as a solid, not a dark shell: A-33)
  fire: {
    skyTop: 0x010101, skyHor: 0x040404, env: 0.18, key: 0.4, keyColor: 0xffa66a, keyDir: [0.18, 0.06, -0.98], earthDir: [0.18, 0.06, -0.98],
    rim: 0, hemi: 0.42, hemiSky: 0x7a3414, hemiGround: 0x080302, bloom: 0.9, vignette: 0.52, grain: 0.035,
    earth: 0.9, stars: 0.5, guides: 0, ground: 0, sun: 0,
  },
  // landing (named for the old dawn look): clear blue sky over the Gobi, the sun high behind the camera's left
  // shoulder so the canopy is lit from the front; sky and ground tones sampled from landing photos
  dawn: {
    skyTop: 0x2453ad, skyHor: 0x9cbcf0, env: 1, key: 3.2, keyColor: 0xfff4e4, keyDir: [-0.73, 0.59, -0.35], earthDir: [-0.73, 0.59, -0.35],
    rim: 0.25, hemi: 0.55, hemiSky: 0x8db0ee, hemiGround: 0x726b68, bloom: 0.18, vignette: 0.26, grain: 0.022,
    earth: 0, stars: 0, guides: 0, ground: 1, sun: 1,
  },
};
export type MoodName = keyof typeof MOODS;

/* ------------------------------------------------------------------- keys */

export interface TwinCam {
  /** dist (m), az/el (deg), tx/ty look-at (m), sx/sy screen shift in NDC (desktop only) */
  dist: number;
  az: number;
  el: number;
  tx: number;
  ty: number;
  sx: number;
  sy: number;
}

export interface TwinKey {
  id: string;
  /** copy chapter this key belongs to (several keys may share one chapter) */
  chapter: string;
  cam: TwinCam;
  /** portrait framing (phones): the subject sits in the band above the copy, never behind it */
  pcam: TwinCam;
  /** the same on a short phone (PHONE_SHORT tall, where the copy takes more of the screen); the
      camera blends pcam → scam with the screen height (see shortness) */
  scam: TwinCam;
  /** landscape framing where the copy and the ruler take more of the screen (a short or 16:10 window);
      the camera blends cam → ccam with compactness */
  ccam: TwinCam;
  /** portrait framing on a tablet (768 px wide): the same field of view spans more metres across a
      wider screen, so a phone framing leaves the subject small there; blended in with tabletness */
  tcam: TwinCam;
  mood: Partial<Record<MoodName, number>>;
  explode: number;
  labels: number;
  target: number; // docking target ghost: 0 hidden … 1 docked
  omSep: number;
  smSep: number;
  ghostOm: number;
  ghostSm: number;
  omVis: number;
  smVis: number;
  burn: number;
  plasma: number;
  char: number;
  chute: number;
  hang: number; // capsule rotated apex-up under the parachute
  spin: number;
  fleet: number; // 0 craft close-up … 1 whole planet with the 24 orbits
  earthY: number; // centre of the planet below the craft (m, schematic scale)
}

type KeyInput = Partial<Omit<TwinKey, 'pcam' | 'scam' | 'ccam' | 'tcam'>> &
  Pick<TwinKey, 'id' | 'chapter' | 'cam' | 'mood'> & { p?: Partial<TwinCam>; ps?: Partial<TwinCam>; pt?: Partial<TwinCam>; c?: Partial<TwinCam> };
const K = ({ p, ps, pt, c, ...k }: KeyInput): TwinKey => {
  const key = {
    explode: 0, labels: 0, target: 0, omSep: 0, smSep: 0, ghostOm: 0, ghostSm: 0, omVis: 1, smVis: 1,
    burn: 0, plasma: 0, char: 0, chute: 0, hang: 0, spin: 0, fleet: 0, earthY: -420, ...k,
  };
  // portrait default: pull back for the narrow view and lift the subject into the upper band
  const pcam = { ...key.cam, dist: key.cam.dist * 1.6, sx: 0, sy: 0.42, ...p };
  return { ...key, pcam, scam: { ...pcam, ...ps }, tcam: { ...pcam, ...pt }, ccam: { ...key.cam, ...c } };
};

/**
 * The phone heights the portrait framings were set at: 390 × 844 (the whole screen of an iPhone 12–14)
 * and 390 × 664 (the same phone's page area in Safari with its bars shown, as Playwright's device table
 * gives it). Phone copy is a fixed number of px tall, so on the short screen it takes 62 % of the height
 * instead of 49 %, and the subject has to sit higher, smaller or to the side.
 */
export const PHONE_TALL = 844;
export const PHONE_SHORT = 664;
/** 0 on a tall phone … 1 on a short one (clamped); 0 for anything wider than a phone */
export const shortness = (w: number, h: number) => (w <= 760 && w / h < 0.8 ? clamp01((PHONE_TALL - h) / (PHONE_TALL - PHONE_SHORT)) : 0);

/**
 * Landscape: how far the framing leans to the compact keys (ccam), 0 … 1. The copy, the ruler and the
 * nav are set in rem while the 3D subject scales with the window height (the field of view is fixed),
 * so in a window less than 67.5 rem tall (1080 px at 16 px) the type takes a larger share of the
 * height, and in a window narrower than 16:9 the ruler sits closer to the subject. The landscape keys
 * were framed at 1920 × 1080; the compact ones at 1280 × 720, and checked at 1366 × 657 and 1440 × 900
 * (both 1). 0 in portrait (the portrait keys cover it) and from 0.95 × 67.5 rem tall at 16:9 or wider.
 */
export const REF_H_REM = 67.5;
/** Portrait: 0 on a phone … 1 on a 768 px wide tablet, how far the framing leans to the tablet keys. */
export const tabletness = (w: number, h: number) => (w / h < 0.8 ? clamp01((w - 560) / (768 - 560)) : 0);
export const compactness = (w: number, h: number, rem = 16) => {
  if (w / h < 0.8) return 0;
  const q = h / (REF_H_REM * rem);
  return Math.max(clamp01((0.95 - q) / (0.95 - 2 / 3)), clamp01((16 / 9 - w / h) / (16 / 9 - 1.6)));
};

// a low look (el 20): the limb arcs about a third of the way down, so the black above it holds the
// latest-flight card and the upper wing reads against space
const HERO_CAM: TwinCam = { dist: 23, az: 36, el: 20, tx: 0.8, ty: -0.6, sx: 0.24, sy: 0.04 };
const HERO_P: Partial<TwinCam> = { dist: 34, sy: 0.53 };
// short phone: 0.9 × the size, scaled toward the top bar, and lifted 25 px, so the lower wing clears
// the kicker line (sy = 0.9 · 0.53 + 0.1 · y_top + 0.075 with the top bar's edge y_top = 0.83 in NDC)
const HERO_PS: Partial<TwinCam> = { dist: 38, sy: 0.635 };

export const TWIN_KEYS: TwinKey[] = [
  K({ id: 'orbit', chapter: 'orbit', cam: HERO_CAM, p: HERO_P, ps: HERO_PS, mood: { space: 1 }, spin: 1 }),
  // the fleet hold: both keys are identical, the long scroll between them drives the 24 orbits
  K({ id: 'fleet', chapter: 'fleet', cam: HERO_CAM, p: HERO_P, ps: HERO_PS, mood: { space: 1 }, spin: 1, fleet: 1 }),
  K({ id: 'fleet-end', chapter: 'fleet', cam: HERO_CAM, p: HERO_P, ps: HERO_PS, mood: { space: 1 }, spin: 1, fleet: 1 }),
  // compact: lifted and moved right, so the lower solar wing keeps ≥ 32 px off the lead and the eyebrow (A-05).
  // Tablet (here, om-sep and sm-sep): closer, so the craft spans 65–75 % of the width (A-18); the two
  // separation chapters stop short of the ruler
  K({ id: 'modules', chapter: 'modules', cam: { dist: 29, az: 26, el: 14, tx: 0.4, ty: -0.2, sx: 0.16, sy: 0.04 }, p: { dist: 44, sy: 0.4 }, pt: { dist: 33.3, sx: 0.093 }, c: { sx: 0.22, sy: 0.13 }, mood: { studio: 1 }, explode: 1, labels: 1 }),
  // compact: 0.8 × the size and lifted, so the long solar wing passes ≥ 32 px above the eyebrow (A-22)
  // while the craft stays clear of the top bar. Portrait: pulled back and centred between the two
  // craft, so the docking reads as two parties, not as a station and the front of a cut-off ship (A-19)
  K({ id: 'dock', chapter: 'dock', cam: { dist: 19, az: 30, el: 9, tx: 5.4, ty: 0, sx: 0.18, sy: 0.36 }, p: { dist: 34, tx: 3.0, sy: 0.43 }, ps: { sy: 0.49 }, pt: { dist: 26 }, c: { dist: 23.75, sy: 0.5 }, mood: { studio: 1 }, target: 1 }),
  // separated modules stay solid and drift away (the orbital module leaves the frame before the next step)
  // portrait: pulled back (dist 50) so on a phone the orbital module clears the altitude ruler (measured: hull right
  // edge 375 px at dist 42, ruler at 370 px) and the trailing solar wing stays inside the left margin
  // compact: 0.92 × the size, lifted, so the wing tip clears the end of the eyebrow and the orbital module the ruler
  K({ id: 'om-sep', chapter: 'om-sep', cam: { dist: 32, az: 28, el: 10, tx: 3.0, ty: 0.3, sx: 0.14, sy: 0.42 }, p: { dist: 50, tx: 2.2, sy: 0.4 }, pt: { dist: 40.2, sx: -0.138 }, c: { dist: 34.8, sx: 0.15, sy: 0.47 }, mood: { studio: 1 }, explode: 0.3, omSep: 0.6 }),
  // portrait: pulled back and nudged right (dist 58, sx 0.03) so on a phone the service module is whole inside the
  // left margin (hull at -26 px at dist 44) and the descent module keeps ~15 px from the 145 km readout
  // compact: 0.82 × the size and moved left, so the descent module keeps 80 px from the ruler (A-12)
  // while the hull keeps 32 px from the copy (1280 × 720 has the least room on both sides)
  K({ id: 'sm-sep', chapter: 'sm-sep', cam: { dist: 28.5, az: -26, el: 10, tx: -2.2, ty: -0.5, sx: 0.36, sy: 0.13 }, p: { dist: 58, sx: 0.03, tx: -2.0, sy: 0.4 }, pt: { dist: 33.9, sx: 0.055 }, c: { dist: 34.9, sx: 0.283 }, mood: { studio: 1 }, explode: 0.3, omSep: 2.6, omVis: 0, smSep: 1 }),
  // front three-quarter view: the glowing heat shield toward the camera, the wake streaming away behind
  K({ id: 'reentry', chapter: 'reentry', cam: { dist: 18, az: -16, el: 6, tx: 1.0, ty: -0.3, sx: 0.14, sy: 0.16 }, p: { dist: 22, tx: 0.4, sy: 0.42 }, mood: { fire: 1 }, explode: 0.3, omSep: 3, omVis: 0, smSep: 1.6, ghostSm: 1, smVis: 1, burn: 1, plasma: 1, char: 0.7, earthY: -407 }),
  // compact: lifted (and 0.94 × the size, so the canopy keeps clear of the top bar) until the capsule
  // hangs ≥ 48 px above the nav (A-06). The canopy has to stay whole, so the capsule cannot grow here
  K({ id: 'home', chapter: 'home', cam: { dist: 120, az: -66, el: -4, tx: 0, ty: 24, sx: 0.2, sy: 0.02 }, p: { dist: 136, ty: 23, sy: 0.43 }, ps: { sx: 0.32 }, c: { dist: 127.7, sy: 0.1 }, mood: { dawn: 1 }, explode: 0.3, omSep: 3, omVis: 0, smSep: 2, smVis: 0, burn: 1, char: 1, chute: 1, hang: 1 }),
];

/** Copy chapters in order (one per distinct `chapter`). */
export const CHAPTERS: string[] = TWIN_KEYS.map((k) => k.chapter).filter((c, i, all) => all.indexOf(c) === i);

const NUM = ['explode', 'labels', 'target', 'omSep', 'smSep', 'ghostOm', 'ghostSm', 'omVis', 'smVis', 'burn', 'plasma', 'char', 'chute', 'hang', 'spin', 'fleet', 'earthY'] as const;
type NumKey = (typeof NUM)[number];
export const MOOD_NAMES = Object.keys(MOODS) as MoodName[];

export const smooth = (t: number) => t * t * (3 - 2 * t);
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* -------------------------------------------------------- fleet chapter */

/** Fleet hold, in "mission units": a title beat, the 24 missions, a closing beat. */
export const FLEET = { intro: 1.5, count: 24, outro: 2 } as const;
export const FLEET_UNITS = FLEET.intro + FLEET.count + FLEET.outro;
/** Index of the fleet hold segment (between keys `fleet` and `fleet-end`). */
export const FLEET_SEG = TWIN_KEYS.findIndex((k) => k.id === 'fleet');

/** Mission-space position for a key position f: < 0 title beat, 0…24 missions, ≥ 24 closing beat. */
export function fleetM(f: number) {
  const u = clamp01(f - FLEET_SEG);
  return u * FLEET_UNITS - FLEET.intro;
}
/** Fleet era of a mission (0-based): SZ1–4 uncrewed tests, SZ5–7 first crews, SZ8–11 docking with Tiangong, SZ12–24 the station. */
export const eraOfMission = (i: number) => (i < 4 ? 0 : i < 7 ? 1 : i < 11 ? 2 : 3);
/** Current mission index for a mission-space position (−1 before the first, `count` after the last). */
export function fleetIndex(m: number) {
  if (m < 0) return -1;
  if (m >= FLEET.count) return FLEET.count;
  return Math.floor(m);
}

/* --------------------------------------------------- scroll → key position */

const FLEET_VH_PER_UNIT = 62;
/** Scroll length (vh) of each gap between consecutive keys. */
export const SEG_VH: number[] = TWIN_KEYS.slice(1).map((k, i) => {
  if (i === FLEET_SEG) return Math.round(FLEET_UNITS * FLEET_VH_PER_UNIT);
  if (k.id === 'fleet' || k.id === 'modules' || k.id === 'home') return 130;
  if (k.id === 'sm-sep') return 100;
  return 110;
});
export const SEG_TOTAL = SEG_VH.reduce((a, b) => a + b, 0);
const CUM = SEG_VH.reduce<number[]>((acc, v) => (acc.push(acc[acc.length - 1] + v), acc), [0]);

/** Scroll progress (0…1 over the whole story) → key position f (0 … keys − 1). */
export function progressToF(p: number) {
  const d = clamp01(p) * SEG_TOTAL;
  for (let i = 0; i < SEG_VH.length; i++) {
    if (d <= CUM[i + 1] || i === SEG_VH.length - 1) return i + clamp01((d - CUM[i]) / SEG_VH[i]);
  }
  return SEG_VH.length;
}
/** Key position f → scroll progress. */
export function fToProgress(f: number) {
  const i = Math.min(SEG_VH.length - 1, Math.max(0, Math.floor(f)));
  return (CUM[i] + clamp01(f - i) * SEG_VH[i]) / SEG_TOTAL;
}
/** Key position of a chapter's resting point (the fleet chapter rests on its title beat). */
export function chapterF(chapter: string) {
  const k = TWIN_KEYS.findIndex((x) => x.chapter === chapter);
  return k < 0 ? 0 : k;
}
/** Key position of mission i (0-based) at rest, centred in its unit. */
export function missionF(i: number) {
  return FLEET_SEG + (FLEET.intro + i + 0.5) / FLEET_UNITS;
}
/** Snap targets (key positions): every chapter rest, the fleet title, each mission and the closing beat. */
export function snapFs(): number[] {
  const out = new Set<number>();
  TWIN_KEYS.forEach((k, i) => k.id !== 'fleet-end' && out.add(i));
  out.add(FLEET_SEG + (FLEET.intro * 0.5) / FLEET_UNITS);
  for (let i = 0; i < FLEET.count; i++) out.add(missionF(i));
  out.add(FLEET_SEG + (FLEET.intro + FLEET.count + FLEET.outro * 0.5) / FLEET_UNITS);
  return [...out].sort((a, b) => a - b);
}

/** Chapter rest positions (key positions), one per chapter, in order. */
export const CHAPTER_FS: number[] = CHAPTERS.map((c) => chapterF(c));
/** Key position → 0…1 along the chapter navigation, with chapters evenly spaced. */
export function navX(f: number) {
  const n = CHAPTER_FS.length - 1;
  if (f <= CHAPTER_FS[0]) return 0;
  for (let i = 0; i < n; i++) {
    const a = CHAPTER_FS[i];
    const b = CHAPTER_FS[i + 1];
    if (f <= b) return (i + (f - a) / (b - a)) / n;
  }
  return 1;
}

/* ------------------------------------------------------- altitude ruler */

/** Top of the altitude ruler (km): the orbital module separation height. */
export const ALT_MAX = 390;
/** Altitude (km) → 0 (top) … 1 (ground) on the ruler; square-root scale keeps the low steps apart. */
export const altY = (km: number) => 1 - Math.sqrt(clamp01(km / ALT_MAX));
/**
 * Where the ruler marker rests in each return chapter (km). Schematic: 390 and 145 are the
 * separation heights; 60 sits inside the 80—40 km blackout band; 8 lies between main-chute
 * deployment (≈10 km) and heat-shield jettison (≈6 km), matching the picture (canopy open,
 * shield still on).
 */
export const REST_KM: Record<string, number> = { 'om-sep': 390, 'sm-sep': 145, reentry: 60, home: 8 };

/* ---------------------------------------------------------------- sampling */

export interface TwinState extends Record<NumKey, number> {
  cam: TwinCam;
  pcam: TwinCam;
  scam: TwinCam;
  ccam: TwinCam;
  tcam: TwinCam;
  mood: Record<MoodName, number>;
  /** nearest key */
  index: number;
  chapter: string;
  local: number;
  f: number;
}

/**
 * True while the 3D state rests on a key (outside the transition band of its gap), or anywhere in a
 * gap that joins two keys of the same chapter (the fleet hold). Chapter copy is shown only then, so
 * text never rides over a camera move between chapters.
 */
export function atKey(f: number) {
  const n = TWIN_KEYS.length - 1;
  const ff = Math.min(n, Math.max(0, f));
  const i = Math.min(n - 1, Math.floor(ff));
  const t = (ff - i - 0.22) / 0.56;
  return t <= 0 || t >= 1 || TWIN_KEYS[i].chapter === TWIN_KEYS[i + 1].chapter;
}

/** Hold on each key, transition through the middle 56 % of each gap. `f` is a key position. */
export function sampleKeys(f: number): TwinState {
  const n = TWIN_KEYS.length - 1;
  const ff = Math.min(n, Math.max(0, f));
  const i = Math.min(n - 1, Math.floor(ff));
  const local = smooth(clamp01((ff - i - 0.22) / 0.56));
  const a = TWIN_KEYS[i];
  const b = TWIN_KEYS[i + 1];
  const out = {} as Record<NumKey, number>;
  for (const k of NUM) out[k] = lerp(a[k], b[k], local);
  const cam = {} as TwinCam;
  const pcam = {} as TwinCam;
  const scam = {} as TwinCam;
  const ccam = {} as TwinCam;
  const tcam = {} as TwinCam;
  for (const k of Object.keys(a.cam) as (keyof TwinCam)[]) {
    cam[k] = lerp(a.cam[k], b.cam[k], local);
    pcam[k] = lerp(a.pcam[k], b.pcam[k], local);
    scam[k] = lerp(a.scam[k], b.scam[k], local);
    ccam[k] = lerp(a.ccam[k], b.ccam[k], local);
    tcam[k] = lerp(a.tcam[k], b.tcam[k], local);
  }
  const mood = {} as Record<MoodName, number>;
  for (const m of MOOD_NAMES) mood[m] = lerp(a.mood[m] ?? 0, b.mood[m] ?? 0, local);
  const index = Math.round(ff);
  return { ...out, cam, pcam, scam, ccam, tcam, mood, index, chapter: TWIN_KEYS[index].chapter, local, f: ff };
}
