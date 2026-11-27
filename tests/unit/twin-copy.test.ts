import { describe, expect, it } from 'vitest';
import { chapters, returnSteps, factText, fleet } from '../../src/data/twin-copy';
import { CHAPTERS, FLEET } from '../../src/three/twin-keys';

describe('twin copy', () => {
  it('has one copy block per 3D chapter, in the same order', () => {
    expect(chapters.map((c) => c.id)).toEqual(CHAPTERS);
  });

  it('every big number is backed by its fact text or a stated derivation', () => {
    for (const c of chapters) {
      for (const b of c.big) {
        if (b.fact) {
          expect(factText(b.fact), `${c.id} ${b.n}`).toContain(b.match ?? b.n);
        } else {
          expect(b.derived, `${c.id} ${b.n} needs fact or derived`).toBeTruthy();
        }
      }
    }
  });

  it('every return step altitude appears in its fact text', () => {
    for (const r of returnSteps) {
      expect(factText(r.fact), r.label).toContain(r.match ?? r.at);
    }
  });

  it('return steps follow the chapter order and descend', () => {
    let lastChapter = 0;
    let lastKm = Infinity;
    for (const r of returnSteps) {
      const i = CHAPTERS.indexOf(r.chapter);
      expect(i, r.label).toBeGreaterThanOrEqual(lastChapter);
      expect(r.km, r.label).toBeLessThanOrEqual(lastKm);
      lastChapter = i;
      lastKm = r.km;
    }
  });

  it('the fleet has one card per flight, in launch order', () => {
    expect(fleet).toHaveLength(FLEET.count);
    fleet.forEach((m, i) => {
      expect(m.number).toBe(i + 1);
      expect(m.headline.length, m.id).toBeGreaterThan(0);
      if (m.crewed) expect(m.crew, m.id).toBeTruthy();
      expect(m.t).toBeGreaterThan(0);
      expect(m.t).toBeLessThan(1);
      if (i > 0) expect(m.launch > fleet[i - 1].launch, m.id).toBe(true);
    });
  });

  it('card labels say what each number counts', () => {
    const by = Object.fromEntries(fleet.map((m) => [m.id, m]));
    // 90 days is the stay aboard the station (S7); the flight itself was 92 days
    expect(by.sz12.durationLabel).toBe('驻留');
    // crew swaps: the landing and the days belong to the crew, who came home in another spacecraft
    for (const id of ['sz20', 'sz21']) {
      expect(by[id].durationLabel, id).toBe('乘组在轨');
      expect(by[id].landingLabel, id).toBe('乘组返回');
      expect(by[id].returnNote, id).toBeTruthy();
    }
    for (const m of fleet) {
      if (['sz12', 'sz20', 'sz21'].includes(m.id)) continue;
      expect(m.durationLabel, m.id).toBe('飞行');
      expect(m.landingLabel, m.id).toBe('返回');
    }
  });

  it('the docking chapter counts the 3.5 hours from orbit insertion, as the official text does', () => {
    const dock = chapters.find((c) => c.id === 'dock')!;
    expect(dock.lead).toContain('入轨后');
    expect(dock.lead).not.toContain('发射后');
    expect(dock.big[0].label).toBe('入轨到对接');
  });

  it('a commander, when given, is one of the crew', () => {
    for (const m of fleet) if (m.commander) expect(m.crew?.split('、'), m.id).toContain(m.commander);
  });
});
