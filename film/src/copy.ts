/**
 * Every line of type in the film, with the verified fact it comes from.
 *
 * A line marked `from` may only delete characters from that fact's text, never add or reorder
 * them (checked by build.mjs: the line must be a subsequence of the fact, ignoring spaces and the
 * punctuation in ALLOWED). So a shortened headline can lose words, but it cannot say anything
 * the source does not. Lines without `from` are the film's own words (the turn, the payoff, the
 * end card) and carry `own: true`.
 */
import { store } from '../../src/lib/store';

export interface Line {
  /** as set: `|` is a line break, `[…]` the one accent word; neither is part of the words */
  text: string;
  /** [mission id, fact key]: the line is a subsequence of this verified fact */
  from?: [string, string];
  /** the film's own words */
  own?: true;
  /** own words that restate this fact (listed in the fact table, checked by reading) */
  para?: [string, string];
  /** a date and time printed from this fact ("YYYY-MM-DD HH:MM", Beijing time) */
  date?: [string, string];
}

export interface FlightCopy {
  /** mission id, sz1 … sz24 */
  id: string;
  /** 0-based */
  index: number;
  name: string;
  year: string;
  crewed: boolean;
  /** the one line a viewer reads: the first that flight made */
  first: Line;
  /** a second line on the featured beats (crew, date) */
  sub?: Line;
}

/** Characters a shortened line may add between kept ones (none carry meaning). */
export const ALLOWED = ' ，、·—|[]';

const fact = (id: string, key: string) => store.value(id, key);
const name = (id: string) => store.mission(id).name;

/** The shortened "first" of each flight: [mission, line]. Each must be a subsequence of its headline. */
const FIRSTS: Array<[string, string]> = [
  ['sz1', '中国载人航天工程的首次飞行'],
  ['sz2', '首次在飞船上进行科学实验'],
  ['sz3', '飞船状态与载人完全一致'],
  ['sz4', '突破我国低温发射纪录'],
  ['sz5', '我国首次载人航天飞行'],
  ['sz6', '第一艘执行多人多天任务'],
  ['sz7', '翟志刚完成我国首次空间出舱'],
  ['sz8', '首次无人空间交会对接'],
  ['sz9', '首次手控交会对接'],
  ['sz10', '首次太空授课'],
  ['sz11', '首次中期在轨驻留'],
  ['sz12', '中国人首次进入|自己的空间站'],
  ['sz13', '连续在轨最长纪录'],
  ['sz14', '首次进入问天、梦天'],
  ['sz15', '乘组首次在轨轮换'],
  ['sz16', '载荷专家首次飞行'],
  ['sz17', '首次舱外设施维修'],
  ['sz18', '首次在轨水生生态研究'],
  ['sz19', '首次迎来90后访客'],
  ['sz20', '首次换乘飞船平安归来'],
  ['sz21', '交会对接最快纪录'],
  ['sz22', '首次应急发射'],
  ['sz23', '首次一年期在轨驻留'],
  ['sz24', '中国空间站|首次迎来外籍航天员到访'],
];

/** "1999-11-20 06:30" → "1999 年 11 月 20 日 06:30" */
const dateTime = (s: string) => {
  const [d, hm] = s.split(' ');
  const [y, m, day] = d.split('-').map(Number);
  return `${y} 年 ${m} 月 ${day} 日 ${hm}`;
};

export const flights: FlightCopy[] = FIRSTS.map(([id, text], index) => {
  const m = store.mission(id);
  const launch = fact(id, 'launch_bjt');
  const out: FlightCopy = {
    id,
    index,
    name: name(id),
    year: launch.slice(0, 4),
    crewed: m.crewed,
    first: { text, from: [id, 'headline'] },
  };
  // featured beats carry a second line: the first and the latest launch time (the year is already
  // on screen), the first crew, the first teacher
  if (id === 'sz1' || id === 'sz24') out.sub = { text: `北京时间 ${dateTime(launch).replace(/^\d{4} 年 /, '')} 发射`, date: [id, 'launch_bjt'] };
  if (id === 'sz5') out.sub = { text: `航天员 ${fact(id, 'crew')}`, para: [id, 'crew'] };
  if (id === 'sz10') out.sub = { text: '王亚平成为首位太空教师', from: [id, 'headline'] };
  return out;
});

/**
 * The return, step by step: a big number with its qualifier and unit, a label and a note.
 * `span` is the number exactly as the fact prints it; the build checks that the fact contains it and
 * that pre + n + unit + post says the same (「—」 for 「至」, 「公里/秒」 for 「公里每秒」).
 */
export interface Step {
  id: string;
  pre?: string;
  n: string;
  unit: string;
  post?: string;
  label: Line;
  note?: Line;
  /** [mission id, fact key] and the number as printed there */
  numFrom: [string, string];
  span: string;
}

const P = (key: string): [string, string] => ['program', key];
export const steps: Step[] = [
  { id: 'om', pre: '约', n: '390', unit: '公里', label: { text: '轨返分离', from: P('om_sep_sequence') }, numFrom: P('om_sep_sequence'), span: '约 390 公里' },
  { id: 'sm', pre: '约', n: '145', unit: '公里', label: { text: '推返分离', own: true }, note: { text: '推进舱穿越大气层时烧毁', para: P('sm_fate') }, numFrom: P('sm_fate'), span: '约 145 公里' },
  { id: 'v', pre: '约', n: '7', unit: '公里/秒', label: { text: '返回舱冲进大气层', from: P('reentry_speed') }, numFrom: P('reentry_speed'), span: '约 7 公里每秒' },
  { id: 'bo', pre: '约', n: '80—40', unit: '公里', label: { text: '黑障区', from: P('blackout') }, note: { text: '与地面的无线电通信中断', from: P('blackout') }, numFrom: P('blackout'), span: '约 80 至 40 公里' },
  { id: 'chute', pre: '约', n: '10', unit: '公里', label: { text: '开伞', from: P('parachute') }, note: { text: '引导伞、减速伞，最后是主伞', from: P('parachute') }, numFrom: P('parachute'), span: '约 10 公里' },
  { id: 'area', n: '1200', unit: '平方米', label: { text: '主伞', from: P('main_chute') }, note: { text: '下降速度降到每秒 7 到 8 米', from: P('main_chute') }, numFrom: P('main_chute'), span: '1200 平方米' },
  { id: 'retro', pre: '距地面', n: '1', unit: '米', post: '左右', label: { text: '4 个着陆反推发动机同时点火', from: P('landing') }, note: { text: '以每秒 2 米左右的速度安全着陆', from: P('landing') }, numFrom: P('landing'), span: '距地面 1 米左右' },
];

const first = store.value('sz1', 'launch_bjt').slice(0, 4);
const last = store.value('sz24', 'launch_bjt').slice(0, 4);
const years = Number(last) - Number(first);
const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const cn = (n: number) => (n < 10 ? CN[n] : `${n >= 20 ? CN[Math.floor(n / 10)] : ''}十${n % 10 ? CN[n % 10] : ''}`);

/** The film's own words, derived from the data where they carry a number. */
export const own = {
  span: `${first}—${last}`,
  title: '神舟',
  promise: `${cn(years)}年，[二十四艘]神舟，一次看完`,
  turn: '每一次出发，都要[回家]',
  payoff: [`${cn(years)}年`, '二十四次出发'],
  coverNote: '三维示意动画，非实拍',
  disclaimer: '三维示意动画，非实拍 · 非官方科普作品',
  domain: 'shenzhou.win',
  years,
};

/** For the check in build.mjs: the fact text a line was cut from. */
export const factText = (f: [string, string]) => store.value(f[0], f[1]);
