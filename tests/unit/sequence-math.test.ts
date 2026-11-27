import { describe, it, expect } from 'vitest';
import { frameForProgress, loadOrder, nearestLoaded, coverRect, frameUrl } from '../../src/scripts/lib/sequence-math';

describe('frameForProgress', () => {
  it('maps 0..1 to 0..n-1 and clamps', () => {
    expect(frameForProgress(0, 200)).toBe(0);
    expect(frameForProgress(1, 200)).toBe(199);
    expect(frameForProgress(0.5, 201)).toBe(100);
    expect(frameForProgress(-3, 200)).toBe(0);
    expect(frameForProgress(Number.NaN, 200)).toBe(0);
    expect(frameForProgress(0.5, 0)).toBe(0);
  });
});

describe('loadOrder', () => {
  it('starts with first, last, then stride keyframes, and covers every frame once', () => {
    const o = loadOrder(20, 8);
    expect(o.slice(0, 4)).toEqual([0, 19, 8, 16]);
    expect([...o].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });
});

describe('nearestLoaded', () => {
  it('finds the closest loaded frame, preferring the earlier one on ties', () => {
    const loaded = [true, false, false, false, true];
    expect(nearestLoaded(2, loaded)).toBe(0);
    expect(nearestLoaded(3, loaded)).toBe(4);
    expect(nearestLoaded(9, loaded)).toBe(4);
    expect(nearestLoaded(1, [false, false])).toBe(-1);
  });
});

describe('coverRect', () => {
  it('covers a portrait viewport with a 16:9 frame centred', () => {
    const r = coverRect(1920, 1080, 375, 812);
    expect(r.h).toBeCloseTo(812);
    expect(r.w).toBeCloseTo(1443.56, 1);
    expect(r.x).toBeCloseTo((375 - r.w) / 2);
    expect(r.y).toBeCloseTo(0);
  });
});

describe('frameUrl', () => {
  it('builds 1-based zero-padded urls', () => {
    expect(frameUrl('/seq/ignition/1920', 0)).toBe('/seq/ignition/1920/0001.webp');
    expect(frameUrl('/seq/ignition/960', 199)).toBe('/seq/ignition/960/0200.webp');
  });
});
