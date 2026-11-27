/**
 * Placement of the 3D-anchored leader-line labels (pure, no DOM).
 *
 * A label is drawn as: anchor dot → straight leader to the elbow → short horizontal stub → text box
 * just past the stub, its first line level with the stub. Each label has a designed elbow offset;
 * around it we try a fixed set of candidate offsets and keep the cheapest. The cost keeps every box
 * inside the safe area, off the HUD and the copy, off the other labels and their anchor dots, keeps
 * leaders from crossing, keeps off the craft itself (it would rather stand on the sunlit planet, which
 * the HUD then gives a plate) and keeps its leader off the craft too, stays near the designed offset, and resists switching away from last
 * frame's choice (hysteresis). Labels are placed greedily in the order given, so earlier labels have
 * priority.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Pt {
  x: number;
  y: number;
}
/** a zone of the HUD or the copy; a weight below 1 makes it lighter (see LayoutOptions.blocked) */
export interface Block extends Box {
  weight?: number;
}
export interface LabelSpec {
  /** anchor (CSS px) */
  ax: number;
  ay: number;
  /** the anchor's low point (the module's underside), if it has one: a label set below the anchor
   *  hangs from it, so its leader leaves the hull the short way instead of across it (A-31) */
  bx?: number;
  by?: number;
  /** text box size (CSS px) */
  w: number;
  h: number;
  /** designed elbow offset from the anchor */
  dx: number;
  dy: number;
  /** candidate chosen last frame, for hysteresis */
  prev?: number;
  /** how strongly it holds that choice (× the switch cost): more for a label that follows a moving
   *  point, whose costs change every frame */
  stick?: number;
}
export interface Geometry {
  side: 1 | -1;
  elbow: Pt;
  stub: Pt;
  box: Box;
}
export interface Placement extends Geometry {
  /** candidate index (stable across frames for the same designed offset) */
  cand: number;
  /** hangs from the low anchor (the offset and the geometry are from there) */
  low: boolean;
  dx: number;
  dy: number;
  cost: number;
}
export interface LayoutOptions {
  /** the box must stay inside */
  safe: Box;
  /** HUD and copy: never under a label. A block of weight below 1 is the empty part of a copy column
   *  whose lines are blocks of their own: better not, but far better than covering a line */
  blocked: Block[];
  /** the craft on screen (hull boxes): only under a label when nothing else is free */
  soft?: Box[];
  /** round subjects (the globe): better not under a label */
  discs?: Disc[];
  /** what covering the discs costs (a fully covered box), when not the default `W.soft`: the orbit
   *  head's callout weighs the planet and its orbit band above its own stickiness, so it leaves them
   *  for dark sky whenever dark sky is free (A-11), instead of holding a spot the head has carried
   *  onto the cloud tops */
  discWeight?: number;
}
export interface Disc {
  x: number;
  y: number;
  r: number;
}

/** stub length, gap between stub and text, and the first line's centre below the box top (px) */
export const STUB = 32;
export const GAP = 10;
export const LINE = 11;
const MIN_R = 40;

/** Cost weights. A hard conflict costs thousands; a pixel of deviation costs 1.6. */
const W = {
  cut: 4000,
  cutArea: 8000,
  leaderOut: 1500,
  block: 3000,
  blockArea: 6000,
  label: 3000,
  labelArea: 6000,
  anchor: 900,
  hull: 900,
  hullArea: 1500,
  soft: 500,
  leaderBox: 2500,
  leaderCross: 1500,
  leaderBlock: 400,
  leaderHull: 4,
  dev: 1.6,
  switch: 350,
};
/**
 * Disc weight for the orbit head's callout: above its stickiness (switch × 3 = 1050) plus a typical
 * detour, so a spot half on the planet already loses to free sky beside it, and a spot on the planet's
 * face (no free sky near) still beats hiding the callout.
 */
export const HEAD_DISC_WEIGHT = 2600;
/** placed labels keep this much air between them (px) */
const PAD = 8;

export const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);
export function overlap(a: Box, b: Box) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
export const inflate = (b: Box, n: number): Box => ({ x: b.x - n, y: b.y - n, w: b.w + 2 * n, h: b.h + 2 * n });
/**
 * Does the box touch a hard zone: a line of copy or the HUD (weight 1 or more), not just the empty part
 * of a copy column given as a light block? A callout whose spot has run onto one leaves at once rather
 * than fading out over the line (twin-hud.ts, settle).
 */
export const onHardBlock = (b: Box, blocked: Block[]) => blocked.some((z) => (z.weight ?? 1) >= 1 && overlap(b, z) > 0);
const contains = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
/** Share of a box inside a disc, sampled on a 4×3 grid. */
export function discCover(b: Box, d: Disc) {
  let n = 0;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const x = b.x + ((i + 0.5) / 4) * b.w;
      const y = b.y + ((j + 0.5) / 3) * b.h;
      if ((x - d.x) ** 2 + (y - d.y) ** 2 <= d.r * d.r) n++;
    }
  return n / 12;
}

/** Does any part of the box lie on the subject: a soft box or a disc (exact, not sampled)? */
export function onSubject(b: Box, soft: Box[], discs: Disc[]) {
  if (soft.some((z) => overlap(b, z) > 0)) return true;
  return discs.some((d) => {
    const dx = Math.max(b.x - d.x, 0, d.x - (b.x + b.w));
    const dy = Math.max(b.y - d.y, 0, d.y - (b.y + b.h));
    return dx * dx + dy * dy < d.r * d.r;
  });
}

/** Does the segment (x1,y1)–(x2,y2) touch the box? (Liang–Barsky clipping) */
export function segBox(x1: number, y1: number, x2: number, y2: number, b: Box) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - b.x, b.x + b.w - x1, y1 - b.y, b.y + b.h - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

/** Length of the segment (x1,y1)–(x2,y2) inside the box (Liang–Barsky, as segBox). */
export function segInside(x1: number, y1: number, x2: number, y2: number, b: Box) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - b.x, b.x + b.w - x1, y1 - b.y, b.y + b.h - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return 0;
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}

/** Do two segments cross? (shared endpoints and collinear overlaps do not count) */
export function segSeg(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  const e = 1e-6;
  return t > e && t < 1 - e && u > e && u < 1 - e;
}

/** Leader and box for an elbow offset. The side follows the offset unless forced. */
export function geometry(ax: number, ay: number, dx: number, dy: number, w: number, h: number, force?: 1 | -1): Geometry {
  const side: 1 | -1 = force ?? (dx >= 0 ? 1 : -1);
  const ex = ax + dx;
  const ey = ay + dy;
  const tx = ex + side * STUB;
  const bx = side > 0 ? tx + GAP : tx - GAP - w;
  return { side, elbow: { x: ex, y: ey }, stub: { x: tx, y: ey }, box: { x: bx, y: ey - LINE, w, h } };
}

/**
 * Candidate elbow offsets for a designed offset: the design, its mirror, longer and shorter, flipped
 * below, then two rings of twelve directions. Indices are stable, which the hysteresis relies on.
 */
export function candidates(dx: number, dy: number): Array<[number, number]> {
  const out: Array<[number, number]> = [
    [dx, dy],
    [-dx, dy],
    [dx * 1.4, dy * 1.4],
    [dx * 0.7, dy * 0.7],
    [dx, -dy],
    [-dx, -dy],
  ];
  const r = Math.max(56, Math.hypot(dx, dy));
  for (const k of [1, 1.6])
    for (let i = 0; i < 12; i++) {
      const a = ((i * 30 + 15) * Math.PI) / 180;
      out.push([Math.round(Math.cos(a) * r * k), Math.round(-Math.sin(a) * r * k)]);
    }
  // keep the elbow clear of the anchor
  return out.map(([x, y]) => {
    const l = Math.hypot(x, y);
    if (l >= MIN_R) return [x, y] as [number, number];
    const s = l < 1e-6 ? 0 : MIN_R / l;
    return (l < 1e-6 ? [MIN_R, 0] : [x * s, y * s]) as [number, number];
  });
}

interface Placed {
  box: Box;
  legs: Array<[number, number, number, number]>;
}

const legsOf = (ax: number, ay: number, g: Geometry): Array<[number, number, number, number]> => [
  [ax, ay, g.elbow.x, g.elbow.y],
  [g.elbow.x, g.elbow.y, g.stub.x, g.stub.y],
];

/** Shift an offset so its box sits inside the safe area (same side), or null when it cannot. */
function nudge(dx: number, dy: number, g: Geometry, safe: Box): [number, number] | null {
  const b = g.box;
  if (b.w > safe.w || b.h > safe.h) return null;
  const sx = Math.max(safe.x - b.x, 0) + Math.min(safe.x + safe.w - (b.x + b.w), 0);
  const sy = Math.max(safe.y - b.y, 0) + Math.min(safe.y + safe.h - (b.y + b.h), 0);
  if (sx === 0 && sy === 0) return null;
  const nx = dx + sx;
  const ny = dy + sy;
  if (Math.hypot(nx, ny) < MIN_R) return null;
  return [nx, ny];
}

function cost(spec: LabelSpec, cand: number, dx: number, dy: number, g: Geometry, o: LayoutOptions, placed: Placed[], anchors: Dot[], self: number) {
  const b = g.box;
  const A = Math.max(1, area(b));
  let c = 0;
  // inside the safe area
  const outside = 1 - overlap(b, o.safe) / A;
  if (outside > 1e-6) c += W.cut + W.cutArea * outside;
  if (!contains(o.safe, g.elbow.x, g.elbow.y)) c += W.leaderOut;
  if (!contains(o.safe, g.stub.x, g.stub.y)) c += W.leaderOut;
  const legs = legsOf(spec.ax, spec.ay, g);
  // the leader must not run through its own text
  if (segBox(...legs[0], inflate(b, -2))) c += W.leaderBox;
  // HUD and copy
  for (const z of o.blocked) {
    const k = z.weight ?? 1;
    const ov = overlap(b, z);
    if (ov > 0) c += k * (W.block + (W.blockArea * ov) / A);
    for (const l of legs) if (segBox(...l, z)) c += k * W.leaderBlock;
  }
  // the other labels
  for (const p of placed) {
    const ov = overlap(inflate(b, PAD), p.box);
    if (ov > 0) c += W.label + (W.labelArea * ov) / A;
    for (const l of legs) if (segBox(...l, p.box)) c += W.leaderBox;
    for (const l of p.legs) if (segBox(...l, b)) c += W.leaderBox;
    for (const l of legs) for (const m of p.legs) if (segSeg(...l, ...m)) c += W.leaderCross;
  }
  for (const a of anchors) if (a.i !== self && contains(inflate(b, 6), a.x, a.y)) c += W.anchor;
  // the craft: touching it at all costs more than standing wholly on the planet, and more the more of
  // the smaller of the two it covers (a big label on a small module is as bad as it looks)
  for (const z of o.soft ?? []) {
    const ov = overlap(b, z);
    if (ov > 0) c += W.hull + (W.hullArea * ov) / Math.max(1, Math.min(A, area(z)));
    // and the leader runs over the sky: each pixel of it across the craft costs, so it leaves the
    // hull the shortest way (A-31: a leader drawn down through the hull and the solar wing)
    for (const l of legs) c += W.leaderHull * segInside(...l, z);
  }
  for (const d of o.discs ?? []) c += (o.discWeight ?? W.soft) * discCover(b, d);
  c += W.dev * Math.hypot(dx - spec.dx, dy - spec.dy);
  if (spec.prev !== undefined && spec.prev >= 0 && spec.prev !== cand) c += W.switch * (spec.stick ?? 1);
  return c;
}

/** Every order of 0 … n − 1, the identity first. */
export function orders(n: number): number[][] {
  if (n <= 1) return [[...Array(n).keys()]];
  const out: number[][] = [];
  for (const rest of orders(n - 1)) for (let at = rest.length; at >= 0; at--) out.push([...rest.slice(0, at), n - 1, ...rest.slice(at)]);
  return out;
}

/**
 * Place the labels. Each is placed in turn (an earlier one wins a conflict), in every order of up to
 * MAX_ORDERED labels, and the order with the lowest total cost is kept, the given order on a tie. In
 * the given order alone, the first label may take the one spot a later label needed, leaving that
 * one a spot below its module with the leader drawn down through the hull (A-31).
 */
const MAX_ORDERED = 4;
export function placeLabels(specs: LabelSpec[], o: LayoutOptions): Placement[] {
  if (specs.length > MAX_ORDERED) return placeInOrder(specs, o, [...specs.keys()]);
  let best: Placement[] = [];
  let low = Infinity;
  for (const order of orders(specs.length)) {
    const out = placeInOrder(specs, o, order);
    const total = out.reduce((a, p) => a + p.cost, 0);
    if (total < low - 1e-6) {
      low = total;
      best = out;
    }
  }
  return best;
}

/** an anchor dot and the label it belongs to */
interface Dot extends Pt {
  i: number;
}

function placeInOrder(specs: LabelSpec[], o: LayoutOptions, order: number[]): Placement[] {
  const anchors: Dot[] = specs.flatMap((s, i) => [{ x: s.ax, y: s.ay, i }, ...(s.bx !== undefined && s.by !== undefined ? [{ x: s.bx, y: s.by, i }] : [])]);
  const placed: Placed[] = [];
  const result: Placement[] = new Array(specs.length);
  for (const self of order) {
    const main = specs[self];
    const under = main.bx !== undefined && main.by !== undefined ? { ...main, ax: main.bx, ay: main.by } : null;
    let best: Placement | null = null;
    candidates(main.dx, main.dy).forEach(([cx, cy], cand) => {
      // an elbow below the anchor: from the low point, where there is one
      const low = cy > 0 && under !== null;
      const s = low ? under : main;
      let dx = cx;
      let dy = cy;
      let g = geometry(s.ax, s.ay, dx, dy, s.w, s.h);
      // slide a box that would be cut back inside, keeping its side
      const n = nudge(dx, dy, g, o.safe);
      if (n) {
        const ng = geometry(s.ax, s.ay, n[0], n[1], s.w, s.h, g.side);
        dx = n[0];
        dy = n[1];
        g = ng;
      }
      const c = cost(s, cand, dx, dy, g, o, placed, anchors, self);
      if (!best || c < best.cost - 1e-9) best = { ...g, cand, low, dx, dy, cost: Math.round(c * 1000) / 1000 };
    });
    const b = best!;
    const from = b.low && under ? under : main;
    placed.push({ box: b.box, legs: legsOf(from.ax, from.ay, b) });
    result[self] = b;
  }
  return result;
}
