/**
 * Display typesetting for Chinese running text (build time, pure). The data in missions.json stays
 * verbatim; these only decide how a sentence is shown:
 *
 * - spacing: a no-break space wherever Han meets a Latin letter or a digit (「持续了26秒」 →
 *   「持续了 26 秒」), the site's one rule for 中英文间空格, so data text and template text look alike.
 *   No-break, so a line never parts 「26」 from 「秒」.
 * - words: where a line may break. Text set with `word-break: keep-all` breaks only at punctuation
 *   and spaces; the <wbr> placed between these chunks adds the word boundaries, so a line never ends
 *   inside a word (「拉 / 开」, 「语 / 言」, 「飞 / 船」) and never starts with a particle such as 「的」.
 * - sentence: running sentences end with 「。」 like the chapter leads; headlines do not.
 */

const HAN = '\\p{Script=Han}';
const LATIN = '0-9A-Za-z';
// Han then (spaces) Latin, or Latin (and the % or ℃ that close a number) then (spaces) Han
const BOUNDARY = new RegExp(`(?<=[${HAN}])[ \\u00a0]*(?=[${LATIN}])|(?<=[${LATIN}%℃])[ \\u00a0]*(?=[${HAN}])`, 'gu');

/** One no-break space at every Han ↔ Latin / digit boundary (an existing space there becomes it). */
export const spaced = (s: string) => s.replace(BOUNDARY, ' ');

/**
 * The research notes mark an omission inside a quotation with one 「…」; Chinese sets the ellipsis as
 * two (「……」, GB/T 15834-2011 4.11), and a lone one reads as text cut off by overflow.
 */
export const elide = (s: string) => s.replace(/(?<!…)…(?!…)/gu, '……');

/** Running text ends with 「。」 unless it already ends with closing punctuation. */
export const sentence = (s: string) => (/[。！？…；」』）》]$/u.test(s) ? s : `${s}。`);

/**
 * Words the dictionary splits or gets wrong but a reader takes as one: craft, crew work and places.
 * They are kept whole before the rest goes through the segmenter (「交|会对|接」 → 「交会对接」).
 */
const TERMS = [
  '交会对接',
  '巴丹吉林',
  '运载火箭',
  '核心舱',
  '返回舱',
  '轨道舱',
  '推进舱',
  '航天员',
  '航天器',
  '空间站',
  '指令长',
  '太阳翼',
  '着陆场',
  '着陆区',
  '发射场',
  '工程师',
  '设计师',
  '敏感器',
  '离心机',
  '神舟',
  '天宫',
  '天和',
  '问天',
  '梦天',
  '乘组',
  '舷窗',
  '载人',
  '载荷',
  '在轨',
  '驻留',
  '出舱',
  '舱门',
  '舱外',
  '大底',
  '控制板',
  '电子箱',
  '液浮',
  '专委',
  '首批',
  '主份',
  '地处',
  '巡检',
  '迎来',
  '归来',
  '到访',
  '对接',
  '径向',
  '轴向',
  '横向',
  '上升段',
  '低频',
  '场区',
  '总装',
  '穿舱',
  '批次性',
  '跑台',
  '备份场',
  '主场',
  '细微',
  '上行',
  '此前',
  '入队',
  '误报',
];

/** Ship names, and numbers with their unit: 「神舟二十一号」, 「26 秒」, 「Y27」, 「6G」, 「2025.11.14」. */
const SHIP = '神舟[一二三四五六七八九十]+号|天宫[一二]号';
const NUMBER = '[A-Z]?[0-9][0-9.:/\\-]*[A-Za-z℃%]*(?:\u00a0(?:小时|分钟|公里|厘米|米/秒|月份|吨级|[年月日时分秒天次名项个米吨后]))?';
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Particles that belong to the word before them, never at the start of a line. */
const GLUE = new Set(['的', '了', '地', '得', '着', '过', '们', '后', '中', '时']);

const PUNCT = /^[\p{P}\s\u00a0]+$/u;
const OPEN = /^[\p{Ps}\p{Pi}「『]+$/u;

let seg: Intl.Segmenter | null = null;
const pieces = (s: string): string[] => {
  seg ??= new Intl.Segmenter('zh-Hans', { granularity: 'word' });
  return [...seg.segment(s)].map((x) => x.segment);
};

/**
 * Chunks between which a line may break (render them with <wbr> between, under keep-all). Joining
 * the chunks gives the text back unchanged. `names` are kept whole too (the crew: 「王亚平」 is not
 * 「王|亚|平成|为」).
 */
export function words(s: string, names: readonly string[] = []): string[] {
  const keep = [...new Set([...names.filter(Boolean), ...TERMS])].sort((a, b) => b.length - a.length);
  const whole = new RegExp(`${SHIP}|${NUMBER}|${keep.map(escape).join('|')}`, 'gu');
  // 1. whole tokens first, the text between them through the segmenter
  const raw: string[] = [];
  let at = 0;
  for (const m of s.matchAll(whole)) {
    if (m.index! > at) raw.push(...pieces(s.slice(at, m.index)));
    raw.push(m[0]);
    at = m.index! + m[0].length;
  }
  if (at < s.length) raw.push(...pieces(s.slice(at)));
  // 2. particles and closing punctuation stay with the word before them, opening punctuation with the
  //    word after it
  const out: string[] = [];
  let open = '';
  for (const w of raw) {
    if (OPEN.test(w)) open += w;
    else if (out.length && !open && (GLUE.has(w) || PUNCT.test(w))) out[out.length - 1] += w;
    else {
      out.push(open + w);
      open = '';
    }
  }
  if (open) out.push(open);
  return out;
}
