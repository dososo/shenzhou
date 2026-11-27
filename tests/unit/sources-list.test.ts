import { describe, expect, it } from 'vitest';
import missionsJson from '../../src/data/missions.json';
import sourcesJson from '../../src/data/sources.json';
import type { MissionsFile, Source, SourcesFile } from '../../src/lib/facts';
import { groupSources, isLabel, primaryOf, viaOf } from '../../src/lib/sources-list';
import { store } from '../../src/lib/store';

const sources = (sourcesJson as unknown as SourcesFile).sources;
const missions = missionsJson as unknown as MissionsFile;
const PAGE_IDS = ['program', ...Array.from({ length: 24 }, (_, i) => `sz${i + 1}`)];
const src = (url: string, publisher = '新华网', date?: string, title = 't'): Source => ({ url, publisher, title, date, accessed: '2026-11-25' });

describe('出处 list', () => {
  it('lists each page once, however many facts cite it', () => {
    const { groups, total } = groupSources([src('https://a.cn/1'), src('https://a.cn/2'), src('https://a.cn/1')]);
    expect(total).toBe(2);
    expect(groups.flatMap((g) => g.items.map((i) => i.url))).toEqual(['https://a.cn/1', 'https://a.cn/2']);
  });

  it('groups by primary publisher, the largest group first; dated items in order, undated last', () => {
    const { groups } = groupSources([
      src('https://a.cn/1', '国家航天局（来源：中国载人航天工程网）'),
      src('https://a.cn/2', '新华网', '2020-01-02'),
      src('https://a.cn/3', '新华网'),
      src('https://a.cn/4', '新华网', '2019-05-01'),
    ]);
    expect(groups.map((g) => [g.publisher, g.items.length])).toEqual([['新华网', 3], ['国家航天局', 1]]);
    expect(groups[0].items.map((i) => i.url)).toEqual(['https://a.cn/4', 'https://a.cn/2', 'https://a.cn/3']);
    expect(groups[1].items[0].via).toBe('来源：中国载人航天工程网');
  });

  it('splits publisher and syndication detail', () => {
    expect(primaryOf('新华社（新华网）')).toBe('新华社');
    expect(viaOf('新华社（新华网）')).toBe('新华网');
    expect(primaryOf('光明网·文摘报（转载《武汉晚报》）')).toBe('光明网');
  });

  it('the page list has no repeated page, and its count is the number of pages', () => {
    const { groups, total } = groupSources(store.sourcesFor(PAGE_IDS).map(([, s]) => s));
    const urls = groups.flatMap((g) => g.items.map((i) => i.url));
    expect(new Set(urls).size).toBe(urls.length);
    expect(total).toBe(urls.length);
  });
});

describe('sources.json', () => {
  it('one URL, one record: the same title, publisher and date under every id', () => {
    const first = new Map<string, [string, Source]>();
    for (const [id, s] of Object.entries(sources)) {
      const seen = first.get(s.url);
      if (!seen) first.set(s.url, [id, s]);
      else expect([s.title, s.publisher, s.date], `${id} vs ${seen[0]}`).toEqual([seen[1].title, seen[1].publisher, seen[1].date]);
    }
  });

  it('titles carry no research notes', () => {
    for (const [id, s] of Object.entries(sources)) expect(s.title, id).not.toMatch(/未逐字|未记录|疑似|待确认|截断|未核/);
  });

  it('titles carry no site name appended by the page template', () => {
    const suffix = /(?:[-_—|｜]\s*)(?:新闻报道[-_]\s*)?(?:中国载人航天官方网站|新华网|中国航天科技集团|中国共产党新闻网|中新网|国家航天局|央视网)\s*$/;
    for (const [id, s] of Object.entries(sources)) expect(s.title, id).not.toMatch(suffix);
  });

  it('a label is bracketed whole, and the title has no stray spaces', () => {
    for (const [id, s] of Object.entries(sources)) {
      if (/[〔〕]/.test(s.title)) expect(isLabel(s.title), id).toBe(true);
      expect(s.title, id).toBe(s.title.trim());
      expect(s.title, id).not.toMatch(/\s{2,}/);
    }
  });

  it('every record is cited by some fact', () => {
    const cited = new Set(missions.missions.flatMap((m) => Object.values(m.facts).flatMap((f) => f.src)));
    for (const id of Object.keys(sources)) expect(cited.has(id), id).toBe(true);
  });
});
