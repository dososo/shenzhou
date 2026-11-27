import { store } from '../lib/store';
import { CHAPTERS, REST_KM } from '../three/twin-keys';

/**
 * Copy for the story section. Every sentence is a verified fact (src/data/missions.json)
 * or a template around one; big numbers are checked against their fact text by
 * tests/unit/twin-copy.test.ts so the page can never drift from the sources.
 */
const v = (id: string, key: string) => store.value(id, key);
/** Optional fact: the value when verified and sourced, otherwise null (never shows unverified text). */
const opt = (id: string, key: string): string | null => {
  const f = store.mission(id).facts[key];
  if (!f || f.status !== 'verified' || !f.src?.length) return null;
  return store.value(id, key);
};
/** A fact's own display label (see Fact.label), else the default. */
const labelOf = (id: string, key: string, fallback: string) => store.mission(id).facts[key]?.label ?? fallback;

export interface BigNumber {
  n: string;
  unit: string;
  label: string;
  /** fact whose text must contain `match` (defaults to n) … */
  fact?: [string, string];
  match?: string;
  /** … or a number computed from verified data (explained here) */
  derived?: string;
}

export interface ChapterCopy {
  id: string;
  short: string;
  title: string;
  en: string;
  lead: string;
  big: BigNumber[];
}

const sz24 = {
  number: store.mission('sz24').number,
  name: store.mission('sz24').name,
  launch: v('sz24', 'launch_bjt'),
  dock: v('sz24', 'docking_bjt'),
  port: v('sz24', 'docking_port'),
  gap: v('sz24', 'launch_to_dock'),
  crew: v('sz24', 'crew'),
};
const sz1Launch = v('sz1', 'launch_bjt');

const ymd = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return `${y} 年 ${m} 月 ${d} 日`;
};

/* ------------------------------------------------------------- fleet data */

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

export interface FleetCard {
  number: number;
  id: string;
  name: string;
  crewed: boolean;
  launch: string; // YYYY-MM-DD HH:MM (BJT)
  landing: string | null; // YYYY-MM-DD HH:MM or YYYY-MM-DD when only the date is settled
  /** 返回, or 乘组返回 when the crew came home in another spacecraft */
  landingLabel: string;
  duration: string | null;
  /** 飞行, or what the official number actually counts (驻留 aboard the station, 乘组在轨 after a crew swap) */
  durationLabel: string;
  crew: string | null;
  commander: string | null;
  headline: string;
  story: string | null;
  docking: string | null;
  eva: string | null;
  returnNote: string | null;
  /** position on the 1999—2026 time axis, 0…1, from the launch date */
  t: number;
}

const ids = Array.from({ length: 24 }, (_, i) => `sz${i + 1}`);
const toDays = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) / 86400000;
const axis = {
  from: Date.UTC(1999, 0, 1) / 86400000,
  to: Date.UTC(2027, 0, 1) / 86400000,
};

export const fleet: FleetCard[] = ids.map((id) => {
  const m = store.mission(id);
  const launch = v(id, 'launch_bjt');
  return {
    number: m.number,
    id,
    name: m.name,
    crewed: m.crewed,
    launch,
    landing: opt(id, 'landing_bjt') ?? opt(id, 'landing_date'),
    landingLabel: opt(id, 'landing_bjt') ? labelOf(id, 'landing_bjt', '返回') : labelOf(id, 'landing_date', '返回'),
    duration: opt(id, 'duration'),
    durationLabel: labelOf(id, 'duration', '飞行'),
    crew: m.crewed ? v(id, 'crew') : null,
    commander: opt(id, 'commander'),
    headline: v(id, 'headline'),
    story: opt(id, 'story'),
    docking: opt(id, 'docking'),
    eva: opt(id, 'eva'),
    returnNote: opt(id, 'return_note'),
    t: (toDays(launch) - axis.from) / (axis.to - axis.from),
  };
});

/** Fleet eras for the score (chord changes): uncrewed tests, first crews, docking & labs, the station. */
export const fleetEra = (i: number) => (i < 4 ? 0 : i < 7 ? 1 : i < 11 ? 2 : 3);

export const fleetAxis = {
  years: [1999, 2003, 2008, 2012, 2016, 2021, 2026],
  pos: (year: number) => (Date.UTC(year, 0, 1) / 86400000 - axis.from) / (axis.to - axis.from),
};

const crewedCount = fleet.filter((f) => f.crewed).length;

export const twinMeta = {
  firstYear: sz1Launch.slice(0, 4),
  lastYear: sz24.launch.slice(0, 4),
  years: Number(sz24.launch.slice(0, 4)) - Number(sz1Launch.slice(0, 4)),
  sz1Launch,
  sz24,
  modules: v('program', 'modules'),
  roles: {
    om: v('program', 'om_role'),
    rc: v('program', 'rc_role'),
    sm: v('program', 'sm_role'),
  },
  developer: v('program', 'developer'),
  returnDuration: v('program', 'return_duration'),
  crewedCount,
  cn: (n: number) => (n <= 10 ? CN[n] : n < 20 ? `十${n % 10 ? CN[n % 10] : ''}` : `${CN[Math.floor(n / 10)]}十${n % 10 ? CN[n % 10] : ''}`),
};

/* ------------------------------------------------------------- chapters */

const approval = opt('program', 'approval');
const people = opt('program', 'astronauts_total');

export const chapters: ChapterCopy[] = [
  {
    id: 'orbit',
    short: '在轨',
    title: '神舟',
    en: 'SHENZHOU',
    lead: `${ymd(sz1Launch)}，第一艘神舟升空；${ymd(sz24.launch)}，第二十四艘。`,
    big: [
      { n: String(store.mission('sz24').number), unit: '艘', label: '神舟飞船', derived: 'missions.json 中 sz24 的序号' },
      { n: String(Number(sz24.launch.slice(0, 4)) - Number(sz1Launch.slice(0, 4))), unit: '年', label: `${sz1Launch.slice(0, 4)}—${sz24.launch.slice(0, 4)}`, derived: '神舟一号与神舟二十四号发射年份之差' },
    ],
  },
  {
    id: 'fleet',
    short: '历程',
    title: '二十四艘',
    en: 'TWENTY-FOUR FLIGHTS',
    lead: approval ? `${approval}。` : `${ymd(sz1Launch)}，神舟一号升空。`,
    big: [
      { n: String(crewedCount), unit: '次', label: '载人飞行', derived: 'missions.json 中 crewed=true 的任务计数' },
      { n: String(24 - crewedCount), unit: '次', label: '无人飞行', derived: '24 减去载人任务数' },
    ],
  },
  {
    id: 'modules',
    short: '构造',
    title: '三舱',
    en: 'THREE MODULES',
    lead: `神舟由${v('program', 'modules')}三个舱段组成。`,
    big: [{ n: String(v('program', 'modules').split('、').length), unit: '舱', label: v('program', 'modules').split('、').join(' · '), derived: '已核验的舱段名称（program.modules）计数' }],
  },
  {
    id: 'dock',
    short: '对接',
    title: '对接',
    en: 'RENDEZVOUS & DOCKING',
    // Official wording counts the 3.5 hours from orbit insertion (入轨后), not from launch.
    lead: `${sz24.name}入轨后${sz24.gap}，对接${sz24.port}。`,
    big: [{ n: '3.5', unit: '小时', label: '入轨到对接', fact: ['sz24', 'launch_to_dock'] }],
  },
  {
    id: 'om-sep',
    short: '轨返',
    title: '轨返分离',
    en: 'ORBITAL MODULE SEPARATION',
    lead: `${v('program', 'om_sep_sequence')}。`,
    big: [{ n: '390', unit: '公里', label: '分离高度', fact: ['program', 'om_sep_sequence'] }],
  },
  {
    id: 'sm-sep',
    short: '推返',
    title: '推返分离',
    en: 'SERVICE MODULE SEPARATION',
    lead: `推进舱${v('program', 'sm_fate')}；返回舱${v('program', 'rc_fate')}。`,
    big: [{ n: '145', unit: '公里', label: '分离高度', fact: ['program', 'sm_fate'] }],
  },
  {
    id: 'reentry',
    short: '再入',
    title: '再入',
    en: 'REENTRY · BLACKOUT',
    lead: `${v('program', 'blackout')}。`,
    big: [{ n: '7', unit: '公里/秒', label: '冲进大气层', fact: ['program', 'reentry_speed'], match: '7 公里每秒' }],
  },
  {
    id: 'home',
    short: '回家',
    title: '回家',
    en: 'HOMECOMING',
    lead: `${v('program', 'landing')}。`,
    big: [
      { n: '1200', unit: '平方米', label: '主伞', fact: ['program', 'main_chute'] },
      { n: '2', unit: '米/秒', label: '着陆速度', fact: ['program', 'landing'], match: '每秒 2 米' },
    ],
  },
];

export const fleetOutro = {
  people,
  crewedCount,
};

/** Return sequence: label, altitude as printed, altitude in km for the ruler, source fact, chapter. */
export const returnSteps: Array<{ label: string; at: string; km: number; fact: [string, string]; match?: string; chapter: string; band?: [number, number] }> = [
  { label: '轨返分离', at: '390 公里', km: 390, fact: ['program', 'om_sep_sequence'], chapter: 'om-sep' },
  { label: '推返分离', at: '145 公里', km: 145, fact: ['program', 'sm_fate'], chapter: 'sm-sep' },
  { label: '配平攻角', at: '120 公里', km: 120, fact: ['program', 'reentry_attitude'], chapter: 'reentry' },
  { label: '冲进大气层', at: '100 公里', km: 100, fact: ['program', 'reentry_speed'], chapter: 'reentry' },
  { label: '黑障区', at: '80—40 公里', km: 60, fact: ['program', 'blackout'], match: '80 至 40 公里', chapter: 'reentry', band: [80, 40] },
  { label: '三级开伞', at: '10 公里', km: 10, fact: ['program', 'parachute'], chapter: 'home' },
  { label: '抛防热大底', at: '6 公里', km: 6, fact: ['program', 'shield_jettison'], chapter: 'home' },
  { label: '反推着陆', at: '1 米', km: 0.001, fact: ['program', 'landing'], chapter: 'home' },
];
/** Where the altitude marker rests in each return chapter (km). */
export const restKm = REST_KM;

export const factText = (f: [string, string]) => store.value(f[0], f[1]);

/** Canopy area as printed in the main-chute fact (the big number of the homecoming chapter). */
export const chuteArea = chapters.find((c) => c.id === 'home')!.big[0].n;

/** sanity: copy chapters follow the 3D chapters */
export const chapterIds = CHAPTERS;
