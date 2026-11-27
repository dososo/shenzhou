import { describe, expect, it } from 'vitest';
import missionsJson from '../../src/data/missions.json';
import sourcesJson from '../../src/data/sources.json';
import type { Fact, MissionsFile, SourcesFile } from '../../src/lib/facts';
import { store } from '../../src/lib/store';

// JSON imports infer a union of literal shapes; the files are validated against these types by scripts/validate.mjs
const missions = missionsJson as unknown as MissionsFile;
const sources = sourcesJson as unknown as SourcesFile;
const ids = Array.from({ length: 24 }, (_, i) => `sz${i + 1}`);
const byId = new Map(missions.missions.map((m) => [m.id, m] as const));
const facts = (id: string) => byId.get(id)!.facts;

/** True when every character of `needle` appears in `hay` in the same order, i.e. `needle` is `hay` with characters deleted. */
function isSubsequence(needle: string, hay: string): boolean {
  const h = [...hay];
  let i = 0;
  for (const ch of needle) {
    while (i < h.length && h[i] !== ch) i++;
    if (i === h.length) return false;
    i++;
  }
  return true;
}
/** Quote as compared: 「」 and whitespace removed. */
const normQuote = (q: string) => q.replace(/[「」\s]/g, '');
/** Length in characters, punctuation and whitespace not counted. */
const len = (s: string) => [...s.replace(/[\p{P}\s]/gu, '')].length;
const BJT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

describe('missions24 helpers', () => {
  it('isSubsequence only allows deletions, in order', () => {
    expect(isSubsequence('首次飞行', '中国载人航天工程的首次飞行')).toBe(true);
    expect(isSubsequence('飞行首次', '中国载人航天工程的首次飞行')).toBe(false);
    expect(isSubsequence('首个飞行', '中国载人航天工程的首次飞行')).toBe(false);
    expect(isSubsequence('90后访客', normQuote('首次迎来中国「90后」访客'))).toBe(true);
  });
  it('len ignores punctuation and spaces', () => {
    expect(len('首次进入问天、梦天，开启')).toBe(10);
  });
});

describe('missions24 data', () => {
  it('has sz1…sz24, each number matching its id', () => {
    ids.forEach((id, i) => {
      const m = byId.get(id);
      expect(m, id).toBeDefined();
      expect(m!.number, id).toBe(i + 1);
    });
  });

  it('every launch_bjt is verified, YYYY-MM-DD HH:MM and strictly increasing', () => {
    let prev = '';
    for (const id of ids) {
      const f = facts(id).launch_bjt;
      expect(f?.status, id).toBe('verified');
      expect(f.value, id).toMatch(BJT);
      expect(f.value > prev, `${id} ${f.value} should be after ${prev}`).toBe(true);
      prev = f.value;
    }
  });

  it.each([
    ['headline', 22],
    ['story', 48],
  ] as const)('every %s is verified, at most %i characters, and cut from its quote by deletion only', (key, max) => {
    for (const id of ids) {
      const f = facts(id)[key];
      expect(f, `${id}.${key}`).toBeDefined();
      expect(f.status, `${id}.${key}`).toBe('verified');
      expect(f.value.length, `${id}.${key}`).toBeGreaterThan(0);
      expect(len(f.value), `${id}.${key}: ${f.value}`).toBeLessThanOrEqual(max);
      expect(f.quote, `${id}.${key} needs quote`).toBeTruthy();
      expect(isSubsequence(f.value, normQuote(f.quote!)), `${id}.${key}: 「${f.value}」 is not cut from 「${f.quote}」`).toBe(true);
      expect(() => store.value(id, key)).not.toThrow();
    }
  });

  it('a verified duration is a bare quantity, cut from its quote when it has one', () => {
    for (const id of ids) {
      const f = facts(id).duration;
      if (!f || f.status !== 'verified') continue;
      // the card label (飞行 / 驻留 / 乘组在轨) carries the verb, so the value must not repeat one
      expect(f.value, id).toMatch(/^约?(\d+天)?零?(\d+小时)?(\d+分钟?)?$/);
      if (f.quote) expect(isSubsequence(f.value, normQuote(f.quote)), id).toBe(true);
    }
  });

  it('a fact label is at most 4 characters and explained in its note', () => {
    for (const m of missions.missions) {
      for (const [k, f] of Object.entries(m.facts) as [string, Fact][]) {
        if (f.label === undefined) continue;
        expect([...f.label].length, `${m.id}.${k}`).toBeLessThanOrEqual(4);
        expect(f.note ?? '', `${m.id}.${k}`).toContain(`「${f.label}」`);
      }
    }
  });

  it('sz5 names no resonance frequency: 「8赫兹左右」 has no authoritative source (data audit F-12)', () => {
    expect(facts('sz5').story.value).not.toMatch(/赫兹/);
    expect(facts('sz5').resonance.value).not.toMatch(/赫兹/);
  });

  it('return_note (sz20–sz22) is verified and cut from its quote', () => {
    for (const id of ['sz20', 'sz21', 'sz22']) {
      const f = facts(id).return_note;
      expect(f?.status, id).toBe('verified');
      expect(isSubsequence(f.value, normQuote(f.quote ?? '')), id).toBe(true);
    }
  });

  it('shortened texts add no 「首个」「唯一」 that the quote lacks', () => {
    for (const id of ids) {
      for (const key of ['headline', 'story', 'return_note']) {
        const f = facts(id)[key];
        if (!f) continue;
        for (const w of ['首个', '唯一']) if (f.value.includes(w)) expect(f.quote, `${id}.${key}`).toContain(w);
      }
    }
  });

  it('every crewed mission has a verified crew', () => {
    for (const id of ids) {
      const m = byId.get(id)!;
      if (!m.crewed) continue;
      expect(m.facts.crew?.status, id).toBe('verified');
      expect(store.value(id, 'crew'), id).not.toBe('');
    }
  });

  it('landing_date, when present, is a verified YYYY-MM-DD', () => {
    for (const id of ids) {
      const f = facts(id).landing_date;
      if (!f) continue;
      expect(f.status, id).toBe('verified');
      expect(f.value, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('every src exists in sources.json and every verified fact has a source', () => {
    for (const m of missions.missions) {
      for (const [k, f] of Object.entries(m.facts) as Array<[string, Fact]>) {
        expect(typeof f.value, `${m.id}.${k}`).toBe('string');
        expect(['verified', 'pending', 'conflict', 'na'], `${m.id}.${k}`).toContain(f.status);
        for (const sid of f.src) expect(sources.sources[sid], `${m.id}.${k} → ${sid}`).toBeDefined();
        if (f.status === 'verified') expect(f.src.length, `${m.id}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('sources are https, with access recorded as text when present', () => {
    for (const [sid, s] of Object.entries(sources.sources)) {
      expect(s.url, sid).toMatch(/^https:\/\//);
      if (s.access !== undefined) expect(typeof s.access, sid).toBe('string');
    }
  });

  it('program carries the approval, code 921 and cumulative astronaut facts', () => {
    expect(store.value('program', 'approval')).toContain('1992年9月21日');
    expect(store.value('program', 'code_921')).toContain('921');
    expect(store.value('program', 'astronauts_total')).toBe('31名中国航天员、1名外籍航天员，共50人次');
  });
});
