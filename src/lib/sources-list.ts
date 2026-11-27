import type { Source } from './facts';

export interface SourceItem extends Source {
  /** Syndication detail, without its brackets: 「来源：中国载人航天工程网」, 「转载新华社」. */
  via: string;
}

export interface SourceGroup {
  publisher: string;
  items: SourceItem[];
}

/** The publisher before any syndication detail: 「国家航天局（来源：中国载人航天工程网）」 → 「国家航天局」. */
export const primaryOf = (p: string) => p.split(/[（(·]/)[0].trim();

export const viaOf = (p: string) =>
  p
    .slice(primaryOf(p).length)
    .trim()
    .replace(/^[·]/, '')
    .replace(/^（([^（）]*)）$/, '$1');

/** A title in 〔〕 is this site's description of the page (a column or list page), not the page's own title. */
export const isLabel = (title: string) => title.startsWith('〔') && title.endsWith('〕');

/**
 * The 出处 list. Several facts, and several missions, often cite the same article under different source
 * ids; the list shows each page once (the first record of it; sources.json keeps one title, publisher and
 * date per URL). Grouped by primary publisher, largest group first; in a group, dated items in date order,
 * then undated pages (section indexes, overviews).
 */
export function groupSources(sources: Source[]): { groups: SourceGroup[]; total: number } {
  const byUrl = new Map<string, Source>();
  for (const s of sources) if (!byUrl.has(s.url)) byUrl.set(s.url, s);
  const groups = new Map<string, SourceItem[]>();
  for (const s of byUrl.values()) {
    const key = primaryOf(s.publisher);
    groups.set(key, [...(groups.get(key) ?? []), { ...s, via: viaOf(s.publisher) }]);
  }
  const when = (d?: string) => d || '9999';
  const sorted = [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh'))
    .map(([publisher, items]) => ({ publisher, items: [...items].sort((a, b) => when(a.date).localeCompare(when(b.date))) }));
  return { groups: sorted, total: byUrl.size };
}
