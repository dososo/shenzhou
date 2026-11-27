import { describe, it, expect } from 'vitest';
import { createFactStore, FactError, type MissionsFile, type SourcesFile } from '../../src/lib/facts';

const sources: SourcesFile = {
  schema_version: '1.0',
  sources: { S1: { url: 'https://www.cmse.gov.cn/x', publisher: '中国载人航天工程网', title: 't', accessed: '2026-11-25' } },
};
const missions: MissionsFile = {
  schema_version: '1.0',
  missions: [
    {
      id: 'sz5',
      number: 5,
      name: '神舟五号',
      crewed: true,
      facts: {
        launch_bjt: { value: '2003-10-15 09:00', src: ['S1'], status: 'verified' },
        orbits: { value: '14', src: ['S1'], status: 'pending' },
        ghost: { value: 'x', src: ['S9'], status: 'verified' },
        bare: { value: 'y', src: [], status: 'verified' },
      },
    },
  ],
};

describe('createFactStore', () => {
  const store = createFactStore(missions, sources);
  it('returns verified facts with their sources', () => {
    const f = store.fact('sz5', 'launch_bjt');
    expect(f.value).toBe('2003-10-15 09:00');
    expect(f.sources[0].publisher).toBe('中国载人航天工程网');
  });
  it('refuses anything not verified, unsourced, unknown or missing', () => {
    expect(() => store.fact('sz5', 'orbits')).toThrow(FactError);
    expect(() => store.fact('sz5', 'ghost')).toThrow(/unknown source S9/);
    expect(() => store.fact('sz5', 'bare')).toThrow(/no source/);
    expect(() => store.fact('sz5', 'nope')).toThrow(/missing/);
    expect(() => store.fact('sz9', 'launch_bjt')).toThrow(/not found/);
  });
  it('lists sources cited by the given missions', () => {
    expect(store.sourcesFor(['sz5']).map(([id]) => id)).toEqual(['S1']);
  });
});
