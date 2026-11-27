import { describe, expect, it } from 'vitest';
import missionsJson from '../../src/data/missions.json';
import type { MissionsFile } from '../../src/lib/facts';
import { elide, sentence, spaced, words } from '../../src/lib/typeset';

const NB = ' ';
const missions = (missionsJson as unknown as MissionsFile).missions;
const crew = missions.flatMap((m) => (m.facts.crew?.value ? m.facts.crew.value.split('、') : []));
const texts = missions.flatMap((m) =>
  (['headline', 'story', 'return_note'] as const).flatMap((k) => (m.facts[k] ? [sentence(elide(spaced(m.facts[k].value)))] : [])),
);

describe('typeset', () => {
  it('puts one no-break space between Han and Latin letters or digits, either way', () => {
    expect(spaced('持续了26秒')).toBe(`持续了${NB}26${NB}秒`);
    expect(spaced('Y27和Y35型')).toBe(`Y27${NB}和${NB}Y35${NB}型`);
    expect(spaced('1999 年 11 月')).toBe(`1999${NB}年${NB}11${NB}月`);
    expect(spaced('（零下26.8℃），导致')).toBe(`（零下${NB}26.8℃），导致`);
    expect(spaced('中国90后访客')).toBe(`中国${NB}90${NB}后访客`);
    expect(spaced('天和核心舱前向端口')).toBe('天和核心舱前向端口');
    expect(spaced('2026.01.19')).toBe('2026.01.19');
  });

  it('sets a lone ellipsis as two and leaves a double one alone', () => {
    expect(elide('故障后…拉开了')).toBe('故障后……拉开了');
    expect(elide('发射……提前')).toBe('发射……提前');
  });

  it('ends running text with 。 once', () => {
    expect(sentence('取出综合控制板')).toBe('取出综合控制板。');
    expect(sentence('载人航天工程正式启动。')).toBe('载人航天工程正式启动。');
    expect(sentence('多抢出了5个月的进度……')).toBe('多抢出了5个月的进度……');
  });

  it('splits into chunks that join back to the text', () => {
    for (const t of texts) expect(words(t, crew).join(''), t).toBe(t);
  });

  it('never breaks inside the words the screenshot audit caught (A-07)', () => {
    const at = (t: string) => words(spaced(t), crew);
    expect(at('故障后…拉开了飞船返回舱大底')).toContain('拉开了');
    expect(at('乘组协同训练、语言技能培训三方面准备')).toContain('语言');
    expect(at('神舟二十一号飞船本身已于2025.11.14载神舟二十号乘组返回')).toEqual(expect.arrayContaining(['神舟二十一号', '飞船', '神舟二十号']));
    expect(at('航天员翟志刚和刘伯明出舱时')).toEqual(expect.arrayContaining(['翟志刚', '刘伯明']));
    expect(at('王亚平成为首位太空教师')).toContain('王亚平');
    expect(at('交会对接')).toEqual(['交会对接']);
  });

  it('keeps a number with its unit, and no line starts with a particle or ends with an opening bracket (A-24)', () => {
    expect(words(spaced('持续了26秒'))).toEqual([`持续了${NB}`, `26${NB}秒`]);
    expect(words(spaced('风速一度达到16米/秒，'))).toContain(`16${NB}米/秒，`);
    for (const t of texts)
      for (const w of words(t, crew).slice(1)) {
        // 「的」 opens no word in this data (unlike 「地」 of 「地面」)
        expect(w.startsWith('的'), `${t}: 「${w}」`).toBe(false);
      }
    for (const t of texts) for (const w of words(t, crew)) expect(/[（《「『]$/u.test(w), `${t}: 「${w}」`).toBe(false);
  });
});
