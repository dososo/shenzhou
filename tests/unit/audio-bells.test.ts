import { describe, expect, it } from 'vitest';
import { bellMidi, CHORDS, ERA_CHORD, ERA_PENTA, eraOf, snapTo } from '../../src/scripts/audio';

const pc = (m: number) => ((m % 12) + 12) % 12;
const NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** interval class (0…6) between two pitch classes */
const ic = (a: number, b: number) => Math.min(pc(a - b), pc(b - a));
const chordTones = (era: number) => {
  const ch = CHORDS[ERA_CHORD[era]];
  return [ch.root, ...ch.pad].map(pc);
};
const bells = Array.from({ length: 24 }, (_, i) => bellMidi(i));

describe('mission bells', () => {
  it('group the 24 flights into the four fleet eras', () => {
    // SZ1–4 uncrewed tests, SZ5–7 first crews, SZ8–11 docking with Tiangong, SZ12–24 the station
    expect([0, 3, 4, 6, 7, 10, 11, 23].map(eraOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('use one anhemitonic pentatonic (宫商角徵羽) mode per era', () => {
    for (const set of ERA_PENTA) {
      const s = [...set].sort((a, b) => a - b);
      const steps = s.map((v, i) => pc((s[(i + 1) % s.length] ?? v) - v)).join('');
      // the five steps of a 宫 mode, read from any of its notes: 2 2 3 2 3
      expect('2232322323').toContain(steps);
    }
  });

  it('never put a mode note a semitone from a pad tone it is not part of', () => {
    ERA_PENTA.forEach((set, era) => {
      const tones = chordTones(era);
      for (const n of set) if (!tones.includes(n)) for (const t of tones) expect(ic(n, t), `${NAME[n]} vs ${NAME[t]} in ${ERA_CHORD[era]}`).toBeGreaterThan(1);
    });
  });

  it('climb from D4 to D6 without stepping down', () => {
    expect(bells[0]).toBe(62);
    expect(bells[23]).toBe(86);
    for (let i = 1; i < 24; i++) expect(bells[i]).toBeGreaterThanOrEqual(bells[i - 1]);
    expect(bells.map((m) => NAME[pc(m)]).join(' ')).toBe('D D E E F F A A A C C D D E E F# F# F# A A B B D D');
  });

  it('stay inside the mode of their era', () => {
    bells.forEach((m, i) => expect(ERA_PENTA[eraOf(i)]).toContain(pc(m)));
  });

  it('snap to the nearest mode note, resolving ties downward', () => {
    expect(snapTo(64, [5, 2])).toBe(65);
    expect(snapTo(66, [5, 7])).toBe(65);
    expect(snapTo(69, [9])).toBe(69);
  });
});
