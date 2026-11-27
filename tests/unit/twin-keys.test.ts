import { describe, expect, it } from 'vitest';
import {
  TWIN_KEYS,
  CHAPTERS,
  CHAPTER_FS,
  FLEET,
  FLEET_SEG,
  SEG_VH,
  SEG_TOTAL,
  ALT_MAX,
  REST_KM,
  altY,
  navX,
  progressToF,
  fToProgress,
  chapterF,
  missionF,
  fleetM,
  fleetIndex,
  snapFs,
  sampleKeys,
  atKey,
  eraOfMission,
  shortness,
  compactness,
  tabletness,
  PHONE_TALL,
  PHONE_SHORT,
} from '../../src/three/twin-keys';
import { eraOf } from '../../src/scripts/audio';
import { fleetEra } from '../../src/data/twin-copy';

describe('scroll → key position', () => {
  it('maps the whole scroll onto every key', () => {
    expect(SEG_VH).toHaveLength(TWIN_KEYS.length - 1);
    expect(SEG_VH.reduce((a, b) => a + b, 0)).toBe(SEG_TOTAL);
    expect(progressToF(0)).toBe(0);
    expect(progressToF(1)).toBe(TWIN_KEYS.length - 1);
  });

  it('progressToF and fToProgress are inverse', () => {
    for (let k = 0; k <= 200; k++) {
      const p = k / 200;
      expect(fToProgress(progressToF(p))).toBeCloseTo(p, 9);
    }
  });

  it('is monotonic', () => {
    let last = -1;
    for (let k = 0; k <= 400; k++) {
      const f = progressToF(k / 400);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
  });
});

describe('fleet chapter', () => {
  it('rests each mission inside its own unit', () => {
    for (let i = 0; i < FLEET.count; i++) expect(fleetIndex(fleetM(missionF(i)))).toBe(i);
  });

  it('opens on a title beat and closes on a closing beat', () => {
    expect(fleetIndex(fleetM(FLEET_SEG))).toBe(-1);
    expect(fleetIndex(fleetM(FLEET_SEG + 1))).toBe(FLEET.count);
    expect(sampleKeys(missionF(0)).chapter).toBe('fleet');
    expect(sampleKeys(missionF(FLEET.count - 1)).chapter).toBe('fleet');
  });
});

describe('snap points', () => {
  const pts = snapFs();
  it('are sorted, unique and inside the story', () => {
    pts.forEach((p, i) => {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(TWIN_KEYS.length - 1);
      if (i) expect(p).toBeGreaterThan(pts[i - 1]);
    });
  });
  it('include every chapter rest and every mission', () => {
    for (const c of CHAPTERS) if (c !== 'fleet') expect(pts).toContain(chapterF(c));
    for (let i = 0; i < FLEET.count; i++) expect(pts).toContain(missionF(i));
  });
  it('land on the chapter they belong to', () => {
    for (const c of CHAPTERS) if (c !== 'fleet') expect(sampleKeys(chapterF(c)).chapter).toBe(c);
  });
});

describe('navigation and altitude ruler', () => {
  it('spaces chapters evenly along the navigation', () => {
    CHAPTER_FS.forEach((f, i) => expect(navX(f)).toBeCloseTo(i / (CHAPTERS.length - 1), 9));
    let last = -1;
    for (let k = 0; k <= 400; k++) {
      const x = navX((k / 400) * (TWIN_KEYS.length - 1));
      expect(x).toBeGreaterThanOrEqual(last);
      last = x;
    }
  });

  it('puts the ruler top at the highest step and the ground at the bottom', () => {
    expect(altY(ALT_MAX)).toBe(0);
    expect(altY(0)).toBe(1);
    expect(altY(145)).toBeLessThan(altY(100));
    for (const c of Object.keys(REST_KM)) expect(CHAPTERS).toContain(c);
  });
});

describe('copy rests with the 3D state (atKey)', () => {
  it('is true on every snap point', () => {
    for (const f of snapFs()) expect(atKey(f), `f=${f}`).toBe(true);
  });

  it('is false while the state moves between two chapters', () => {
    for (let i = 0; i < TWIN_KEYS.length - 1; i++) {
      if (TWIN_KEYS[i].chapter === TWIN_KEYS[i + 1].chapter) continue;
      for (const t of [0.3, 0.5, 0.7]) expect(atKey(i + t), `${TWIN_KEYS[i].id}→${TWIN_KEYS[i + 1].id} at ${t}`).toBe(false);
    }
  });

  it('stays true through the whole fleet hold', () => {
    for (let t = 0; t <= 1; t += 0.01) expect(atKey(FLEET_SEG + t)).toBe(true);
  });

  it('agrees with the nearest key, so the copy shown is the chapter the state rests on', () => {
    for (let f = 0; f <= TWIN_KEYS.length - 1; f += 0.005) {
      if (!atKey(f)) continue;
      const s = sampleKeys(f);
      const rest = s.local <= 0 ? TWIN_KEYS[Math.floor(f)] : TWIN_KEYS[Math.min(TWIN_KEYS.length - 1, Math.floor(f) + 1)];
      expect(s.chapter, `f=${f.toFixed(3)}`).toBe(rest.chapter);
    }
  });
});

describe('fleet eras', () => {
  it('agree between the camera, the bells and the copy', () => {
    for (let i = 0; i < FLEET.count; i++) {
      expect(eraOfMission(i)).toBe(eraOf(i));
      expect(eraOfMission(i)).toBe(fleetEra(i));
    }
  });
});

describe('short-phone framing', () => {
  it('leans from the tall-phone framing to the short one with the screen height, phones only', () => {
    expect(shortness(390, PHONE_TALL)).toBe(0);
    expect(shortness(390, PHONE_SHORT)).toBe(1);
    expect(shortness(390, (PHONE_TALL + PHONE_SHORT) / 2)).toBeCloseTo(0.5, 6);
    expect(shortness(390, 568)).toBe(1); // shorter still: clamped, never extrapolated
    expect(shortness(390, 1000)).toBe(0);
    expect(shortness(768, 1024)).toBe(0); // a portrait tablet keeps its own framing
    expect(shortness(700, 600)).toBe(0); // landscape
  });
  it('is the portrait framing wherever no short-phone override is given', () => {
    for (const k of TWIN_KEYS) {
      for (const c of Object.keys(k.pcam) as (keyof typeof k.pcam)[]) {
        if (k.scam[c] !== k.pcam[c]) expect(['orbit', 'fleet', 'fleet-end', 'dock', 'home']).toContain(k.id);
      }
    }
    const s = sampleKeys(TWIN_KEYS.findIndex((k) => k.id === 'modules'));
    expect(s.scam).toEqual(s.pcam);
  });
});

describe('compact landscape framing', () => {
  it('leans to the compact keys in a short or narrow window, not at the reference size or in portrait', () => {
    expect(compactness(1920, 1080)).toBe(0);
    expect(compactness(2560, 1440, 22)).toBe(0); // the type grows with the window there (root 22 px)
    expect(compactness(1280, 720)).toBe(1);
    expect(compactness(1366, 657)).toBe(1);
    expect(compactness(1440, 900)).toBe(1); // 16:10: the ruler sits closer to the subject
    const mid = compactness(1536, 864);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(compactness(1920, 1080, 20)).toBeGreaterThan(0); // a larger default font size: larger type
    expect(compactness(768, 1024)).toBe(0);
    expect(compactness(390, 844)).toBe(0);
  });
  it('is the landscape framing wherever no compact override is given', () => {
    for (const k of TWIN_KEYS) {
      for (const c of Object.keys(k.cam) as (keyof typeof k.cam)[]) {
        if (k.ccam[c] !== k.cam[c]) expect(['modules', 'dock', 'om-sep', 'sm-sep', 'home']).toContain(k.id);
      }
    }
    const s = sampleKeys(TWIN_KEYS.findIndex((k) => k.id === 'reentry'));
    expect(s.ccam).toEqual(s.cam);
  });
});

describe('tablet portrait framing', () => {
  it('leans to the tablet keys on a 768 px wide portrait screen only', () => {
    expect(tabletness(768, 1024)).toBe(1);
    expect(tabletness(390, 844)).toBe(0);
    expect(tabletness(390, 664)).toBe(0);
    expect(tabletness(1280, 720)).toBe(0);
    expect(tabletness(664, 1000)).toBeCloseTo(0.5, 6);
  });
  it('is the portrait framing wherever no tablet override is given', () => {
    for (const k of TWIN_KEYS)
      for (const c of Object.keys(k.pcam) as (keyof typeof k.pcam)[])
        if (k.tcam[c] !== k.pcam[c]) expect(['modules', 'dock', 'om-sep', 'sm-sep']).toContain(k.id);
  });
});
