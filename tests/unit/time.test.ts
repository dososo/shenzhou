import { describe, it, expect } from 'vitest';
import { countdownValue, formatMissionClock, clockAt, relativeDayLabel, elapsedParts } from '../../src/scripts/lib/time';

describe('countdownValue', () => {
  it('maps progress to T-10..0', () => {
    expect(countdownValue(0)).toBe(10);
    expect(countdownValue(0.05)).toBe(10);
    expect(countdownValue(0.1)).toBe(9);
    expect(countdownValue(0.99)).toBe(1);
    expect(countdownValue(1)).toBe(0);
  });
  it('clamps bad input', () => {
    expect(countdownValue(-1)).toBe(10);
    expect(countdownValue(2)).toBe(0);
    expect(countdownValue(Number.NaN)).toBe(10);
  });
});

describe('formatMissionClock', () => {
  it('formats with U+2212 before T0 and + after', () => {
    expect(formatMissionClock(-10_000)).toBe('T−00:00:10');
    expect(formatMissionClock(0)).toBe('T+00:00:00');
    expect(formatMissionClock(577_400)).toBe('T+00:09:37');
  });
});

describe('clockAt', () => {
  const anchors = [
    { frame: 1, t: -10 },
    { frame: 41, t: 0 },
    { frame: 161, t: 5 },
    { frame: 200, t: 577 },
  ];
  it('interpolates piecewise-linearly', () => {
    expect(clockAt(1, anchors)).toBe(-10);
    expect(clockAt(21, anchors)).toBe(-5);
    expect(clockAt(41, anchors)).toBe(0);
    expect(clockAt(200, anchors)).toBe(577);
  });
  it('clamps outside the range', () => {
    expect(clockAt(-5, anchors)).toBe(-10);
    expect(clockAt(999, anchors)).toBe(577);
  });
});

describe('relativeDayLabel', () => {
  const launch = new Date('2026-11-25T00:18:00Z'); // 08:18 BJT
  it('uses the visitor time zone', () => {
    expect(relativeDayLabel(launch, new Date('2026-11-25T10:00:00Z'), 'Asia/Shanghai')).toBe('今天');
    expect(relativeDayLabel(launch, new Date('2026-11-25T10:00:00Z'), 'America/Los_Angeles')).toBe('昨天');
    expect(relativeDayLabel(launch, new Date('2026-11-28T10:00:00Z'), 'Asia/Shanghai')).toBe('3 天前');
  });
});

describe('elapsedParts', () => {
  it('splits elapsed time and never goes negative', () => {
    const from = new Date('2026-11-25T00:18:00Z');
    expect(elapsedParts(from, new Date('2026-11-26T02:19:05Z'))).toEqual({ days: 1, hours: 2, minutes: 1, seconds: 5 });
    expect(elapsedParts(from, new Date('2026-11-24T00:00:00Z'))).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

import { formatBjtDate, formatBjtDateTime, chineseNumber } from '../../src/scripts/lib/time';

describe('Beijing-time display helpers', () => {
  it('formats stored "YYYY-MM-DD HH:MM" values for Chinese display', () => {
    expect(formatBjtDate('1999-11-20 06:30')).toBe('1999 年 11 月 20 日');
    expect(formatBjtDate('2003-10-05 09:00')).toBe('2003 年 10 月 5 日');
    expect(formatBjtDateTime('2003-10-15 09:00')).toBe('2003 年 10 月 15 日 09:00');
  });
  it('rejects malformed values instead of guessing', () => {
    expect(() => formatBjtDate('2003/10/15')).toThrow();
  });
});

describe('chineseNumber', () => {
  it('writes 1-99 in Chinese numerals', () => {
    expect(chineseNumber(5)).toBe('五');
    expect(chineseNumber(10)).toBe('十');
    expect(chineseNumber(14)).toBe('十四');
    expect(chineseNumber(24)).toBe('二十四');
    expect(chineseNumber(27)).toBe('二十七');
    expect(chineseNumber(30)).toBe('三十');
  });
});
