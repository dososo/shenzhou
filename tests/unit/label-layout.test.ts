import { describe, expect, it } from 'vitest';
import {
  GAP,
  HEAD_DISC_WEIGHT,
  LINE,
  STUB,
  area,
  candidates,
  discCover,
  geometry,
  inflate,
  onHardBlock,
  onSubject,
  overlap,
  placeLabels,
  orders,
  segBox,
  segInside,
  segSeg,
  type Box,
  type LabelSpec,
} from '../../src/scripts/label-layout';

const SAFE: Box = { x: 64, y: 80, w: 1312, h: 700 }; // a 1440×900 stage minus gutters, top bar and nav
const spec = (o: Partial<LabelSpec>): LabelSpec => ({ ax: 700, ay: 450, w: 150, h: 46, dx: 64, dy: -96, ...o });
const inside = (b: Box, s: Box) => b.x >= s.x - 1e-6 && b.y >= s.y - 1e-6 && b.x + b.w <= s.x + s.w + 1e-6 && b.y + b.h <= s.y + s.h + 1e-6;

describe('label geometry', () => {
  it('puts the box past the stub on the side the elbow points to', () => {
    const r = geometry(500, 400, 64, -96, 120, 40);
    expect(r.side).toBe(1);
    expect(r.elbow).toEqual({ x: 564, y: 304 });
    expect(r.stub).toEqual({ x: 564 + STUB, y: 304 });
    expect(r.box).toEqual({ x: 564 + STUB + GAP, y: 304 - LINE, w: 120, h: 40 });
  });

  it('right-aligns the box left of the stub for an elbow on the left', () => {
    const r = geometry(500, 400, -36, -150, 120, 40);
    expect(r.side).toBe(-1);
    expect(r.stub).toEqual({ x: 464 - STUB, y: 250 });
    expect(r.box.x + r.box.w).toBe(464 - STUB - GAP);
  });

  it('keeps a forced side even when the elbow crosses the anchor', () => {
    expect(geometry(500, 400, -20, -80, 100, 30, 1).side).toBe(1);
  });
});

describe('box and segment tests', () => {
  it('measures overlap area', () => {
    expect(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 })).toBe(25);
    expect(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 })).toBe(0);
    expect(area({ x: 3, y: 4, w: 5, h: 6 })).toBe(30);
  });

  it('finds a segment through a box, and misses one beside it', () => {
    const b = { x: 10, y: 10, w: 20, h: 20 };
    expect(segBox(0, 20, 40, 20, b)).toBe(true); // straight through
    expect(segBox(15, 15, 18, 18, b)).toBe(true); // wholly inside
    expect(segBox(0, 0, 40, 5, b)).toBe(false); // above
    expect(segBox(0, 40, 40, 0, b)).toBe(true); // diagonal through the middle
    expect(segBox(0, 0, 9, 9, b)).toBe(false); // stops short of the corner
  });

  it('measures how much of a segment lies inside a box', () => {
    const b = { x: 0, y: 0, w: 100, h: 50 };
    expect(segInside(-50, 25, 150, 25, b)).toBeCloseTo(100);
    expect(segInside(50, 25, 50, 200, b)).toBeCloseTo(25);
    expect(segInside(-50, 80, 150, 80, b)).toBe(0);
  });

  it('finds crossing segments, not parallel or separate ones', () => {
    expect(segSeg(0, 0, 10, 10, 0, 10, 10, 0)).toBe(true);
    expect(segSeg(0, 0, 10, 0, 0, 5, 10, 5)).toBe(false);
    expect(segSeg(0, 0, 4, 4, 6, 6, 10, 0)).toBe(false);
  });
});

describe('on a hard block', () => {
  // a callout whose spot runs onto one leaves at once instead of fading out over the line (twin-hud.ts, settle)
  it('counts a line of copy, not the light block of a column, nor a box that only meets an edge', () => {
    const b = { x: 10, y: 10, w: 40, h: 14 };
    expect(onHardBlock(b, [{ x: 30, y: 0, w: 100, h: 20 }])).toBe(true);
    expect(onHardBlock(b, [{ x: 30, y: 0, w: 100, h: 20, weight: 0.3 }])).toBe(false);
    expect(onHardBlock(b, [{ x: 50, y: 0, w: 100, h: 20 }])).toBe(false);
    expect(onHardBlock(b, [])).toBe(false);
    expect(onHardBlock(b, [{ x: 0, y: 0, w: 5, h: 5, weight: 0.3 }, { x: 45, y: 20, w: 10, h: 10, weight: 2 }])).toBe(true);
  });
});

describe('disc cover', () => {
  it('is 1 inside, 0 outside and partial across the rim', () => {
    expect(discCover({ x: 0, y: 0, w: 40, h: 20 }, { x: 20, y: 10, r: 200 })).toBe(1);
    expect(discCover({ x: 500, y: 0, w: 40, h: 20 }, { x: 20, y: 10, r: 200 })).toBe(0);
    const half = discCover({ x: 200, y: -10, w: 40, h: 40 }, { x: 0, y: 10, r: 220 });
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(1);
  });
});

describe('on the subject', () => {
  const disc = { x: 0, y: 0, r: 100 };
  it('sees a corner that dips into the disc, which the 4×3 sample can miss', () => {
    // only the top-left corner (95, 20) lies inside: no sample point of the grid does
    const b = { x: 95, y: 20, w: 200, h: 60 };
    expect(discCover(b, disc)).toBe(0);
    expect(onSubject(b, [], [disc])).toBe(true);
  });
  it('is false clear of the rim and of the soft boxes, true on a soft box', () => {
    const b = { x: 120, y: 0, w: 80, h: 30 };
    expect(onSubject(b, [], [disc])).toBe(false);
    expect(onSubject(b, [{ x: 0, y: 200, w: 50, h: 50 }], [disc])).toBe(false);
    expect(onSubject(b, [{ x: 150, y: 20, w: 50, h: 50 }], [])).toBe(true);
  });
});

describe('candidates', () => {
  it('start with the designed offset, then its mirror', () => {
    const c = candidates(64, -96);
    expect(c[0]).toEqual([64, -96]);
    expect(c[1]).toEqual([-64, -96]);
    expect(c.length).toBeGreaterThanOrEqual(24);
  });

  it('never put the elbow on the anchor', () => {
    for (const [dx, dy] of candidates(10, -10)) expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(40);
  });
});

describe('placeLabels', () => {
  it('keeps the designed placement when nothing is in the way', () => {
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [] });
    expect(p.cand).toBe(0);
    expect(p.cost).toBe(0);
    expect(p.dx).toBe(64);
    expect(p.dy).toBe(-96);
  });

  it('stays fully inside the safe area when the designed box would be cut', () => {
    // near the top edge: the designed elbow (96 px up) leaves the box above the safe area
    const [top] = placeLabels([spec({ ay: 120 })], { safe: SAFE, blocked: [] });
    expect(inside(top.box, SAFE)).toBe(true);
    // near the left edge with a long left-pointing offset (the sm-sep case)
    const [left] = placeLabels([spec({ ax: 120, dx: -150, dy: -118 })], { safe: SAFE, blocked: [] });
    expect(inside(left.box, SAFE)).toBe(true);
  });

  it('moves out of a blocked zone', () => {
    const g = geometry(700, 450, 64, -96, 150, 46);
    const block = { x: g.box.x - 20, y: g.box.y - 20, w: 260, h: 90 };
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [block] });
    expect(overlap(p.box, block)).toBe(0);
  });

  it('keeps two labels apart, with uncrossed leaders', () => {
    // two anchors close together whose designed offsets put both boxes in the same place
    const specs = [spec({ ax: 700, ay: 450, dx: 64, dy: -96 }), spec({ ax: 690, ay: 470, dx: 74, dy: -116 })];
    const [a, b] = placeLabels(specs, { safe: SAFE, blocked: [] });
    expect(overlap(a.box, b.box)).toBe(0);
    const legs = (s: LabelSpec, p: typeof a) => [
      [s.ax, s.ay, p.elbow.x, p.elbow.y],
      [p.elbow.x, p.elbow.y, p.stub.x, p.stub.y],
    ];
    for (const [x1, y1, x2, y2] of legs(specs[0], a))
      for (const [x3, y3, x4, y4] of legs(specs[1], b)) expect(segSeg(x1, y1, x2, y2, x3, y3, x4, y4)).toBe(false);
  });

  it('does not cover another label’s anchor dot', () => {
    // the second anchor sits exactly where the first label's designed box would be
    const g = geometry(700, 450, 64, -96, 150, 46);
    const specs = [spec({}), spec({ ax: g.box.x + 40, ay: g.box.y + 20, dx: 64, dy: 96 })];
    const [a] = placeLabels(specs, { safe: SAFE, blocked: [] });
    const p = specs[1];
    expect(p.ax >= a.box.x && p.ax <= a.box.x + a.box.w && p.ay >= a.box.y && p.ay <= a.box.y + a.box.h).toBe(false);
  });

  it('prefers to stay off the subject', () => {
    const g = geometry(700, 450, 64, -96, 150, 46);
    const subject = { x: g.box.x - 10, y: g.box.y - 10, w: 200, h: 80 };
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [], soft: [subject] });
    expect(overlap(p.box, subject)).toBe(0);
  });

  it('keeps off the craft even where only a corner of a big label would touch it', () => {
    // a three-line label (224 × 83) whose designed box dips 74 × 36 px into a module's hull box: by
    // share of its own area that is little, on screen it hides part of the craft
    const hull = { x: 760, y: 390, w: 120, h: 100 };
    const g = geometry(700, 450, 64, -96, 224, 83);
    expect(overlap(g.box, hull)).toBeGreaterThan(2000);
    const [p] = placeLabels([spec({ w: 224, h: 83 })], { safe: SAFE, blocked: [], soft: [hull] });
    expect(overlap(p.box, hull)).toBe(0);
  });

  it('keeps its leader off the craft when a spot about as good leaves it on the sky (A-31)', () => {
    // a module between the anchor and the designed elbow: the designed box is clear of it, but its
    // leader would run 75 px across the hull; the mirror's runs on the sky
    const hull = { x: 705, y: 380, w: 50, h: 65 };
    expect(overlap(geometry(700, 450, 64, -96, 150, 46).box, hull)).toBe(0);
    expect(segInside(700, 450, 764, 354, hull)).toBeGreaterThan(70);
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [], soft: [hull] });
    expect(segInside(700, 450, 700 + p.dx, 450 + p.dy, hull)).toBe(0);
  });

  it('tries the labels in every order and keeps the cheapest (A-31: no leader down through a hull)', () => {
    expect(orders(3)).toHaveLength(6);
    expect(orders(3)[0]).toEqual([0, 1, 2]);
    expect(new Set(orders(4).map((x) => x.join())).size).toBe(24);
    // two anchors side by side under one free strip of sky; below them lies a hull. The first label's
    // designed spot is above the second anchor, so in the given order the second one is pushed below,
    // its leader through the hull. Placed the other way round both stay above, on the sky
    const hull = { x: 560, y: 470, w: 400, h: 60 };
    const specs = [spec({ ax: 600, ay: 460, dx: 160, dy: -60 }), spec({ ax: 760, ay: 460, dx: 40, dy: -60 })];
    const o = { safe: SAFE, blocked: [], soft: [hull] };
    const out = placeLabels(specs, o);
    out.forEach((p, i) => expect(segInside(specs[i].ax, specs[i].ay, p.elbow.x, p.elbow.y, hull)).toBe(0));
    expect(overlap(out[0].box, out[1].box)).toBe(0);
  });

  it('hangs a label set below its module from the module’s underside (A-31)', () => {
    // the anchor is on top of a module; the sky above is taken, so the label goes below. From the top
    // anchor its leader would cross the whole hull; from the low point it leaves the hull at once
    const hull = { x: 600, y: 380, w: 200, h: 80 };
    const above = { x: 0, y: 0, w: 1440, h: 378 };
    const o = { safe: SAFE, blocked: [above], soft: [hull] };
    const [p] = placeLabels([spec({ ax: 700, ay: 384, bx: 700, by: 456, dx: 64, dy: -96 })], o);
    expect(p.low).toBe(true);
    expect(p.dy).toBeGreaterThan(0);
    // (it starts 4 px inside the hull box and leaves it on a slant)
    expect(segInside(700, 456, p.elbow.x, p.elbow.y, hull)).toBeLessThan(20);
    // without a low point the same label is drawn down through the hull
    const [q] = placeLabels([spec({ ax: 700, ay: 384, dx: 64, dy: -96 })], o);
    expect(q.low).toBe(false);
    expect(segInside(700, 384, q.elbow.x, q.elbow.y, hull)).toBeGreaterThan(60);
    // an elbow above the anchor keeps the top anchor
    const [r] = placeLabels([spec({ ax: 700, ay: 384, bx: 700, by: 456 })], { safe: SAFE, blocked: [] });
    expect(r.low).toBe(false);
  });

  it('holds its spot harder when told to stick (a callout on a moving point)', () => {
    // last frame it stood at the mirror, which has since come onto the globe: a plain label goes back
    // to the free designed spot, a sticky one stays (and gets a plate) rather than fade out and in
    const disc = { x: 519, y: 366, r: 120 };
    const o = { safe: SAFE, blocked: [], discs: [disc] };
    expect(discCover(geometry(700, 450, -64, -96, 150, 46).box, disc)).toBe(1);
    expect(placeLabels([spec({ prev: 1 })], o)[0].cand).toBe(0);
    expect(placeLabels([spec({ prev: 1, stick: 3 })], o)[0].cand).toBe(1);
  });

  it('leaves the planet for free sky when the disc outweighs the stickiness (the orbit head, A-11)', () => {
    // the sticky callout stood at the mirror, which the head has since carried onto the planet: with
    // the head's disc weight it moves to the free designed spot; on the planet's face it stays put
    const disc = { x: 519, y: 366, r: 120 };
    const o = { safe: SAFE, blocked: [], discs: [disc], discWeight: HEAD_DISC_WEIGHT };
    const [p] = placeLabels([spec({ prev: 1, stick: 3 })], o);
    expect(p.cand).not.toBe(1);
    expect(discCover(p.box, disc)).toBe(0);
    // half covered is already enough to move (the stickiness is 3 × 350)
    expect(HEAD_DISC_WEIGHT * 0.5).toBeGreaterThan(3 * 350);
    // a disc over the whole neighbourhood: nothing is free, so it keeps its spot rather than hop
    const face = { x: 700, y: 450, r: 600 };
    expect(placeLabels([spec({ prev: 1, stick: 3 })], { ...o, discs: [face] })[0].cand).toBe(1);
  });

  it('keeps off a line inside a copy column given as a light block (the portrait fleet deck)', () => {
    // the designed spot is on the big number; the whole neighbourhood is inside the column's box.
    // As one full-weight block every spot costs the same and the label stays on the number; as a
    // light box with the number as a block of its own, it moves off the number
    const number = inflate(geometry(700, 450, 64, -96, 150, 46).box, 12);
    const column = { x: 300, y: 150, w: 900, h: 600 };
    const [whole] = placeLabels([spec({})], { safe: SAFE, blocked: [column] });
    expect(overlap(whole.box, number)).toBeGreaterThan(0);
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [{ ...column, weight: 0.3 }, number] });
    expect(overlap(p.box, number)).toBe(0);
    // and it stays near its designed spot (it does not run far out of the column to dodge it)
    expect(Math.hypot(p.dx - 64, p.dy + 96)).toBeLessThan(160);
  });

  it('still leaves a light block when there is room outside it', () => {
    const quiet = { ...inflate(geometry(700, 450, 64, -96, 150, 46).box, 12), weight: 0.3 };
    const [p] = placeLabels([spec({})], { safe: SAFE, blocked: [quiet] });
    expect(overlap(p.box, quiet)).toBe(0);
  });

  it('prefers dark sky to the globe', () => {
    // a globe filling the designed spot and everything to its right
    const disc = { x: 1000, y: 420, r: 300 };
    const [p] = placeLabels([spec({ ax: 760, ay: 420, dx: 64, dy: -40 })], { safe: SAFE, blocked: [], discs: [disc] });
    expect(discCover(p.box, disc)).toBeLessThan(0.5);
  });

  it('holds last frame’s choice unless it became clearly worse (hysteresis)', () => {
    // the mirror costs only its deviation from the designed offset: it is kept
    const [kept] = placeLabels([spec({ prev: 1 })], { safe: SAFE, blocked: [] });
    expect(kept.cand).toBe(1);
    // a blocked zone over the mirror makes it clearly worse: switch
    const m = geometry(700, 450, -64, -96, 150, 46);
    const [moved] = placeLabels([spec({ prev: 1 })], { safe: SAFE, blocked: [{ x: m.box.x, y: m.box.y, w: m.box.w, h: m.box.h }] });
    expect(moved.cand).not.toBe(1);
  });

  it('is deterministic', () => {
    const specs = [spec({ ax: 300, ay: 200 }), spec({ ax: 310, ay: 230, dx: -40, dy: -136 }), spec({ ax: 900, ay: 600, dx: -150, dy: -118 })];
    const o = { safe: SAFE, blocked: [{ x: 64, y: 600, w: 500, h: 180 }] };
    expect(placeLabels(specs, o)).toEqual(placeLabels(specs, o));
  });
});
