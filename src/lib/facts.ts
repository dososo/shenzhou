export type FactStatus = 'verified' | 'pending' | 'conflict' | 'na';

export interface Fact {
  value: string;
  src: string[];
  status: FactStatus;
  note?: string;
  /** Full original text a shortened value (headline / story / return_note / duration) was cut from, deletions only. */
  quote?: string;
  /**
   * Display label for the value when the default card label would misdescribe it, e.g. 驻留 when a
   * duration counts the stay aboard the station rather than the flight. The note says why.
   */
  label?: string;
}

export interface Media {
  id: string;
  file: string;
  credit: string;
  title: string;
  source_url: string;
  sha256: string;
  basis: string;
  alt: string;
  width: number;
  height: number;
}

export interface Mission {
  id: string;
  number: number;
  name: string;
  crewed: boolean;
  facts: Record<string, Fact>;
  media?: Media[];
}

export interface Source {
  url: string;
  publisher: string;
  title: string;
  date?: string;
  accessed: string;
  /** How the research reached the page, as recorded there (e.g. 「已打开原文」「仅见搜索结果」). */
  access?: string;
}

export interface MissionsFile {
  schema_version: '1.0';
  missions: Mission[];
}

export interface SourcesFile {
  schema_version: '1.0';
  sources: Record<string, Source>;
}

export class FactError extends Error {}

/** Build-time fact access: anything not `verified` with a known source throws, failing the build. */
export function createFactStore(m: MissionsFile, s: SourcesFile) {
  const byId = new Map(m.missions.map((x) => [x.id, x] as const));

  const mission = (id: string): Mission => {
    const x = byId.get(id);
    if (!x) throw new FactError(`mission ${id} not found`);
    return x;
  };

  const fact = (id: string, key: string) => {
    const f = mission(id).facts[key];
    if (!f) throw new FactError(`${id}.${key} missing`);
    if (f.status !== 'verified') throw new FactError(`${id}.${key} is ${f.status}, not verified`);
    if (!f.src?.length) throw new FactError(`${id}.${key} has no source`);
    const sources = f.src.map((sid) => {
      const src = s.sources[sid];
      if (!src) throw new FactError(`${id}.${key} cites unknown source ${sid}`);
      return src;
    });
    return { value: f.value, sources };
  };

  const value = (id: string, key: string) => fact(id, key).value;

  const media = (id: string): Media[] => mission(id).media ?? [];

  const sourcesFor = (ids: string[]): Array<[string, Source]> => {
    const out = new Map<string, Source>();
    for (const id of ids) {
      for (const f of Object.values(mission(id).facts)) {
        if (f.status !== 'verified') continue;
        for (const sid of f.src) if (s.sources[sid]) out.set(sid, s.sources[sid]);
      }
    }
    return [...out.entries()];
  };

  return { mission, fact, value, media, sourcesFor };
}
