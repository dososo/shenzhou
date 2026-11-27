import type Lenis from 'lenis';
import Snap from 'lenis/snap';
import { ScrollTrigger } from './motion';
import type { Twin } from '../three/twin';
import { eraOf, type Sound } from './audio';
import { HEAD_DISC_WEIGHT, geometry, inflate, onHardBlock, onSubject, placeLabels, type Block, type Box, type Disc, type LabelSpec, type Placement } from './label-layout';
import {
  TWIN_KEYS,
  CHAPTERS,
  FLEET,
  FLEET_SEG,
  REST_KM,
  altY,
  navX,
  progressToF,
  fToProgress,
  chapterF,
  snapFs,
  fleetIndex,
  clamp01,
} from '../three/twin-keys';

const SVGNS = 'http://www.w3.org/2000/svg';
const FLEET_END = FLEET_SEG + 1;
/** Copy hand-off (ms): the outgoing block fades first, the incoming one starts after this (see the CSS). */
const ENTER_DELAY = 280;
/** Autoplay dwell per stop (ms). */
const DWELL = { fleet: 3200, other: 6200 };

/** A leader-line label anchored to a point of the 3D scene (or the fleet's orbit head). */
interface Label {
  el: HTMLElement;
  anchor: string;
  /** the anchor's low point (the module's underside): a label set below hangs from it */
  anchorB: string | null;
  /** hangs from anchorB now */
  low: boolean;
  chapters: string[];
  /** designed elbow offset */
  dx: number;
  dy: number;
  line: SVGPathElement;
  dot: SVGCircleElement | null;
  /** the leader starts this far from the anchor (px): clear of the orbit head's ring */
  inset: number;
  /** measured box */
  w: number;
  h: number;
  /** 0…1 in / out with the chapter */
  shown: number;
  /** 0…1: dips to 0 and back when the label moves to another candidate */
  fade: number;
  /** candidate on screen (−1: none yet) and its offset */
  cand: number;
  px: number;
  py: number;
  side: 1 | -1;
}

/**
 * Story HUD: scroll → key position → 3D state; chapter copy (shown only once the camera has arrived),
 * the fleet deck (odometer, cards, time axis, orbit-head callout), the altitude ruler, the leader-line
 * labels (placed by label-layout), sound cues, snapping, autoplay, drag-to-orbit and click feedback.
 */
export function initTwinHud(section: HTMLElement, twin: Twin, lenis: Lenis | null, sound: Sound | null) {
  const q = <T extends Element = HTMLElement>(sel: string) => section.querySelector(sel) as T;
  const qa = <T extends Element = HTMLElement>(sel: string) => [...section.querySelectorAll(sel)] as T[];
  const stage = q('[data-stage]');
  const top = q('.tw-top');
  const nav = q('.tw-nav');
  const stepEl = q('[data-step]');
  const chEls = qa('[data-ch]');
  const navTicks = qa<HTMLButtonElement>('[data-go]');
  const navFill = q('[data-nav-fill]');
  const deck = q('[data-deck]');
  const cardsEl = q('[data-cards]');
  const cards = qa('[data-mission]');
  const axisEl = q('.tw-axis');
  const axisTicks = qa('[data-axis-tick]');
  const segs = qa('[data-seg]');
  const phases = qa('[data-fleet-phase]');
  const headRing = q('[data-head-ring]');
  const head = q('[data-head]');
  const headName = q('[data-head-name]');
  const altEl = q('[data-alt]');
  const altMarker = q('[data-alt-marker]');
  const altVal = q('[data-alt-val]');
  // phones: the reading names the last event passed (the ticks carry no names there, A-20)
  const altEv = q('[data-alt-ev]');
  const altTicks = qa('[data-alt-km]');
  const altParts = qa('.tw-alt__h, .tw-alt__tick, .tw-alt__marker');
  const altRail = q('.tw-alt__rail');
  const altNames = altTicks.map((t) => t.querySelector('.tw-alt__l')?.textContent ?? '');
  // switched off, the ruler is still on screen for its fade (the CSS transition): when, and how long
  let altOffAt = -Infinity;
  let altFadeMs = 0;
  const foot = q('.tw-foot');
  const play = q<HTMLButtonElement>('[data-play]');
  const reticle = q('[data-reticle]');
  const svg = q<SVGSVGElement>('[data-lines]');
  const crewed = cards.map((c) => c.dataset.crewed === '1');
  const names = cards.map((c) => c.dataset.name ?? '');
  const reduced = document.documentElement.classList.contains('reduced-motion');

  const leader = (withDot: boolean) => {
    const line = document.createElementNS(SVGNS, 'path');
    line.setAttribute('fill', 'none');
    line.setAttribute('stroke', 'currentColor');
    line.setAttribute('stroke-width', '1');
    svg.append(line);
    let dot: SVGCircleElement | null = null;
    if (withDot) {
      dot = document.createElementNS(SVGNS, 'circle');
      dot.setAttribute('r', '2.5');
      dot.setAttribute('fill', 'currentColor');
      svg.append(dot);
    }
    return { line, dot };
  };
  const mkLabel = (el: HTMLElement, anchor: string, chapters: string[], dx: number, dy: number, withDot: boolean, inset = 0, anchorB: string | null = null): Label => ({
    el,
    anchor,
    anchorB,
    low: false,
    chapters,
    dx,
    dy,
    ...leader(withDot),
    inset,
    w: 0,
    h: 0,
    shown: 0,
    fade: 1,
    cand: -1,
    px: dx,
    py: dy,
    side: dx >= 0 ? 1 : -1,
  });
  const labels: Label[] = qa('[data-anchor]').map((el) =>
    mkLabel(el, el.dataset.anchor!, (el.dataset.chapters ?? '').split(','), Number(el.dataset.dx), Number(el.dataset.dy), true, 0, el.dataset.anchorB ?? null),
  );
  // the current orbit's head: a ring on the orbit and a short callout with the flight's name
  const headLabel = mkLabel(head, 'head', ['fleet'], 26, -30, false, 9);
  const measureLabel = (L: Label) => {
    L.w = L.el.offsetWidth;
    L.h = L.el.offsetHeight;
  };

  /* ---------------- scroll → key position */
  let progress = 0;
  const st = ScrollTrigger.create({
    trigger: section,
    start: 'top top',
    end: 'bottom bottom',
    onUpdate: (self) => {
      progress = self.progress;
    },
  });
  const yFor = (ff: number) => st.start + (st.end - st.start) * fToProgress(ff);
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const goF = (ff: number, duration = 1.8) => {
    const y = yFor(ff);
    if (lenis) lenis.scrollTo(y, { duration, easing: ease, force: true });
    else window.scrollTo({ top: y, behavior: 'auto' });
  };
  const go = (chapterIndex: number) => {
    const c = CHAPTERS[Math.max(0, Math.min(CHAPTERS.length - 1, chapterIndex))];
    // the fleet chapter opens on its title beat
    goF(c === 'fleet' ? snapFs().find((x) => x > FLEET_SEG)! : chapterF(c));
  };
  const pulse = (el: HTMLElement) => {
    el.classList.remove('is-pulse');
    void el.offsetWidth;
    el.classList.add('is-pulse');
  };
  navTicks.forEach((b) => {
    b.addEventListener('click', () => {
      stopPlay();
      sound?.cue('tick');
      pulse(b);
      go(Number(b.dataset.go));
    });
    b.addEventListener('animationend', () => b.classList.remove('is-pulse'));
  });

  /* ---------------- snapping (Lenis): every stop of the story, and the top of the sources below it */
  let snap: Snap | null = null;
  let removers: Array<() => void> = [];
  const buildSnaps = () => {
    if (!lenis) return;
    if (!snap) snap = new Snap(lenis, { type: 'proximity', distanceThreshold: '56%', debounce: 140, duration: 0.95, easing: (t) => 1 - Math.pow(1 - t, 3) });
    removers.forEach((r) => r());
    removers = snapFs().map((ff) => snap!.add(yFor(ff)));
    const after = section.nextElementSibling as HTMLElement | null;
    if (after) removers.push(snap.add(after.getBoundingClientRect().top + window.scrollY));
  };
  ScrollTrigger.addEventListener('refresh', buildSnaps);
  buildSnaps();

  /* ---------------- autoplay: walk the snap points; the ring on the button counts down each stop */
  let playing = false;
  let playTimer = 0;
  const points = snapFs();
  const runRing = (ms: number) => {
    play.style.setProperty('--dwell', `${ms}ms`);
    play.removeAttribute('data-run');
    void play.offsetWidth;
    play.setAttribute('data-run', '');
  };
  function stopPlay() {
    if (!playing) return;
    playing = false;
    play.setAttribute('aria-pressed', 'false');
    play.setAttribute('aria-label', '自动播放');
    play.removeAttribute('data-run');
    window.clearTimeout(playTimer);
  }
  const stepPlay = () => {
    if (!playing) return;
    const f = progressToF(progress);
    const next = points.find((p) => p > f + 0.004);
    if (next === undefined) return stopPlay();
    const inFleet = next > FLEET_SEG && next < FLEET_END;
    goF(next, inFleet ? 1.1 : 2.4);
    const ms = inFleet ? DWELL.fleet : DWELL.other;
    runRing(ms);
    playTimer = window.setTimeout(stepPlay, ms);
  };
  play.addEventListener('click', () => {
    sound?.cue('tick');
    pulse(play);
    if (playing) return stopPlay();
    playing = true;
    play.setAttribute('aria-pressed', 'true');
    play.setAttribute('aria-label', '暂停自动播放');
    if (progressToF(progress) >= TWIN_KEYS.length - 1.01) goF(0, 1.6);
    stepPlay();
  });
  play.addEventListener('animationend', (e) => {
    if (e.animationName.includes('pulse')) play.classList.remove('is-pulse');
  });
  window.addEventListener('wheel', stopPlay, { passive: true });
  window.addEventListener('touchstart', stopPlay, { passive: true });
  window.addEventListener('keydown', (e) => {
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Space', 'Home', 'End'].includes(e.code)) stopPlay();
  });

  /* ---------------- drag to orbit, with a reticle under the mouse */
  let dragging = false;
  let lx = 0;
  let ly = 0;
  const aim = (x: number, y: number) => (reticle.style.transform = `translate(${x}px, ${y}px)`);
  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    dragging = true;
    lx = e.clientX;
    ly = e.clientY;
    stage.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') {
      aim(e.clientX, e.clientY);
      reticle.setAttribute('data-on', '');
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    if (e.pointerType === 'mouse') aim(e.clientX, e.clientY);
    twin.drag(dx, e.pointerType === 'touch' ? 0 : dy);
  });
  const end = (e: PointerEvent) => {
    dragging = false;
    reticle.removeAttribute('data-on');
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  /* ---------------- numbers count up when their copy enters */
  let run = 0;
  const countUp = (root: Element | null) => {
    if (!root) return;
    root.querySelectorAll<HTMLElement>('[data-count-to]').forEach((el) => {
      const final = el.dataset.countTo!;
      const target = Number(final);
      if (reduced || !Number.isFinite(target)) {
        el.textContent = final;
        return;
      }
      const id = String(++run);
      el.dataset.run = id;
      const dec = (final.split('.')[1] ?? '').length;
      el.textContent = (0).toFixed(dec);
      const t0 = performance.now() + ENTER_DELAY;
      const tick = (now: number) => {
        if (el.dataset.run !== id) return;
        const t = clamp01((now - t0) / 1500);
        el.textContent = t >= 1 ? final : (target * (1 - Math.pow(2, -10 * t))).toFixed(dec);
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  };

  /* ---------------- chapter → DOM
     The logical chapter (nearest key) drives the navigation, the step counter and the sound; the copy
     follows the visible chapter, which is set only while the 3D state rests on a key with the camera
     arrived (twin.holding), and is empty while the camera travels. */
  let chapter = '';
  let visible: string | null = null;
  let ready = false;
  const setChapter = (id: string) => {
    const first = chapter === '';
    chapter = id;
    section.dataset.chapter = id;
    const ci = CHAPTERS.indexOf(id);
    stepEl.textContent = String(ci + 1).padStart(2, '0');
    navTicks.forEach((el, k) => {
      el.toggleAttribute('data-on', k <= ci);
      if (k === ci) el.setAttribute('aria-current', 'step');
      else el.removeAttribute('aria-current');
    });
    if (!first) sound?.cue('whoosh');
    setCopyTop();
  };
  const setVisible = (id: string) => {
    visible = id;
    section.dataset.vis = id;
    chEls.forEach((el) => el.toggleAttribute('data-on', el.dataset.ch === id));
    if (ready && id) countUp(chEls.find((el) => el.dataset.ch === id) ?? null);
    zonesAge = Infinity;
  };

  /* ---------------- fleet → DOM */
  const odo = qa('[data-odo]').map((el) => ({ strip: el.firstElementChild as HTMLElement, pos: 10 }));
  odo.forEach((w) => {
    w.strip.addEventListener('transitionend', () => {
      // keep the strip on its middle copy of 0–9 so it never runs out
      if (w.pos >= 10 && w.pos <= 19) return;
      w.pos = 10 + (((w.pos % 10) + 10) % 10);
      w.strip.style.transition = 'none';
      w.strip.style.transform = `translateY(${-w.pos}em)`;
      void w.strip.offsetHeight;
      w.strip.style.transition = '';
    });
  });
  odo.forEach((w) => (w.strip.style.transform = `translateY(${-w.pos}em)`));
  const setOdo = (n: number, dir: number) => {
    const digits = [Math.floor(n / 10) % 10, n % 10];
    odo.forEach((w, k) => {
      const cur = ((w.pos % 10) + 10) % 10;
      const d = digits[k];
      if (d === cur) return;
      w.pos += dir >= 0 ? (d - cur + 10) % 10 : -((cur - d + 10) % 10);
      w.strip.style.transform = `translateY(${-w.pos}em)`;
    });
  };
  let mission = -2;
  let phase = '';
  /** s until a new flight's name may come in: with the rest of its copy, once the last card is gone */
  let headWait = 0;
  const setMission = (idx: number) => {
    const prev = mission;
    mission = idx;
    const dir = idx >= prev ? 1 : -1;
    section.dataset.dir = dir > 0 ? 'down' : 'up';
    cards.forEach((c, k) => {
      c.toggleAttribute('data-on', k === idx);
      c.toggleAttribute('data-past', k < idx);
    });
    axisTicks.forEach((t, k) => {
      t.toggleAttribute('data-on', k === idx);
      t.toggleAttribute('data-past', k < idx || idx >= FLEET.count);
    });
    segs.forEach((s, k) => s.toggleAttribute('data-on', k <= idx || idx >= FLEET.count));
    if (idx >= 0 && idx < FLEET.count) {
      setOdo(idx + 1, dir);
      headName.textContent = names[idx];
      measureLabel(headLabel);
      zonesAge = Infinity; // the new card's lines
      // a new orbit head: the callout starts over at its own place, instead of fading out at the old
      // offset from the new head (which can carry it into the top bar)
      if (prev !== idx) {
        hideLabel(headLabel);
        headLabel.fade = 0;
        // and it waits for the last card's lines to fade (ENTER_DELAY, like the new card's): coming in at
        // once, it stood on them as they went (gate run 4, 768 × 1024: 「神舟十八号」 over 「任务」)
        headWait = ENTER_DELAY / 1000;
      }
      if (prev !== idx && chapter === 'fleet') sound?.cue('bell', { index: idx, crewed: crewed[idx] });
    }
  };
  const setPhase = (p: string) => {
    phase = p;
    phases.forEach((el) => el.toggleAttribute('data-on', el.dataset.fleetPhase === p));
    section.dataset.phase = p; // not data-fleet-phase: that attribute marks the hideable phase blocks
    if (ready && p) countUp(phases.find((el) => el.dataset.fleetPhase === p) ?? null);
    // the planet's circle and the scrim follow the copy of the phase (the camera eases to it)
    if (p) {
      applyFleetFit();
      setCopyTop();
    }
    zonesAge = Infinity;
  };

  /* ---------------- fleet cards fit the space above the time axis (short screens) */
  const fitDeck = () => {
    if (!deck || !cardsEl) return;
    cardsEl.style.setProperty('--fc-fit', '1');
    if (window.matchMedia('(max-width: 760px), (max-aspect-ratio: 4/5)').matches) return;
    const cardsTop = deck.getBoundingClientRect().top + cardsEl.offsetTop;
    // the axis box starts 16 px above its tallest tick (the current flight's, scaled 2.2×), so 12 px
    // here leaves the card's last line 28 px clear of any axis ink
    const avail = axisEl.getBoundingClientRect().top - 12 - cardsTop;
    const need = cardsEl.offsetHeight;
    if (need > 0) cardsEl.style.setProperty('--fc-fit', Math.max(0.7, Math.min(1, avail / need)).toFixed(4));
  };

  /* ---------------- zones the labels keep out of (measured every few frames, not every frame) */
  const copyBlocks = new Map<string, HTMLElement[]>();
  for (const el of chEls) {
    const id = el.dataset.ch!;
    const blocks = el.classList.contains('tw-fleet') ? [...el.querySelectorAll<HTMLElement>('.tw-fx, [data-deck], .tw-axis')] : [el];
    copyBlocks.set(id, [...(copyBlocks.get(id) ?? []), ...blocks]);
  }
  const rectOf = (el: Element, pad = 0): Box | null => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    return inflate({ x: r.left, y: r.top, w: r.width, h: r.height }, pad);
  };
  let zonesAge = Infinity;
  let safe: Box = { x: 0, y: 0, w: 0, h: 0 };
  let blocked: Block[] = [];
  const measureZones = (w: number, h: number) => {
    // in stage px, like the labels: once the story ends the stage scrolls away with the page, and the
    // bars, the copy and the labels move as one (the dry-run gate caught the zones left behind)
    const s = stage.getBoundingClientRect();
    const st = (b: Box): Box => ({ x: b.x - s.left, y: b.y - s.top, w: b.w, h: b.h });
    const tb = top.getBoundingClientRect();
    const nb = nav.getBoundingClientRect();
    const gut = parseFloat(getComputedStyle(top).paddingLeft) || 24;
    // labels keep to the page's margins, like every other line of text, and so does the plate a label
    // may stand on, which reaches past its text (Twin.astro, .tw-label::before: 0.5 / 0.6 / 0.55 rem)
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const y0 = tb.bottom - s.top + 16 + 0.5 * rem;
    safe = { x: gut + 0.6 * rem, y: y0, w: w - gut * 2 - 1.2 * rem, h: Math.min(h, nb.top - s.top) - 16 - 0.55 * rem - y0 };
    blocked = [];
    const add = (el: Element, pad: number) => {
      const r = rectOf(el, pad);
      if (r) blocked.push(st(r));
    };
    const landscape = w / h >= 0.8;
    for (const el of copyBlocks.get(visible ?? '') ?? []) {
      // a fleet phase block only while it is the current phase
      if (el.hasAttribute('data-fleet-phase') && !el.hasAttribute('data-on')) continue;
      // portrait: the planet comes down beside the flights' big number, inside the deck's box, so the
      // orbit head's callout keeps off each line of the current card and the number's windows, and
      // only leans away from the rest of the deck's box (as one block, every spot around the planet's
      // lower half cost the same and the callout landed on the number)
      if (el === deck && !landscape) {
        const odoP = el.querySelector('.tw-odo[data-on]');
        const card = el.querySelector('.fc[data-on]');
        for (const b of [...(odoP ? inkOf(odoP) : []), ...(card ? inkOf(card) : [])]) blocked.push(st(inflate(b, 12)));
        const r = rectOf(el, 14);
        if (r) blocked.push({ ...st(r), weight: 0.3 });
        continue;
      }
      add(el, 14);
      // a copy column is a column over the stage's whole height: a callout above or below it, within
      // 32 px of its lines' edge, reads as one more line of it (A-13: 「推进舱」 over the chapter's
      // eyebrow). The lines, not the block: the block runs on past the end of its longest line.
      const lines = landscape ? inkOf(el) : [];
      if (lines.length) {
        const x0 = Math.min(...lines.map((b) => b.x));
        const x1 = Math.max(...lines.map((b) => b.x + b.w));
        if (x1 - x0 < 0.45 * w) blocked.push({ x: x0 - s.left - 32, y: safe.y - 8, w: x1 - x0 + 64, h: safe.h + 16 });
      }
    }
    if (altEl.hasAttribute('data-on')) {
      // the altitude ruler is a column of its own: its header, ticks, reading and rail, and 48 px of
      // air left of its widest line, over its whole height, so a callout never reads on as one line
      // with a tick (A-03: 「轨道舱 ORBITAL MODULE 轨返分离 390 公里」) or stands between two (A-04)
      const parts = altParts.map((el) => rectOf(el)).filter((b): b is Box => b !== null);
      const rr = rectOf(altRail);
      if (rr) parts.push({ x: rr.x + rr.w - 10, y: rr.y, w: 20, h: rr.h });
      if (parts.length) {
        const x0 = Math.min(...parts.map((b) => b.x)) - 48;
        const x1 = Math.max(...parts.map((b) => b.x + b.w)) + 8;
        const yA = Math.min(...parts.map((b) => b.y)) - 8;
        const yB = Math.max(...parts.map((b) => b.y + b.h)) + 8;
        blocked.push(st({ x: x0, y: yA, w: x1 - x0, h: yB - yA }));
      }
    }
    if (getComputedStyle(foot).opacity !== '0') add(foot, 8);
    zonesAge = 0;
  };

  /* ---------------- measured framing (on resize, font load, chapter and fleet phase change)
     Portrait: the planet fills the largest circle that keeps off the top bar and off every line of the
     current fleet phase's copy. The flights' big number fills only the left of the column, so while the
     cards show, the planet comes down beside it. Phones: the copy scrim reaches as high as the current
     chapter's copy (--copy-top); in the fleet it starts below the planet. */
  // what the top bar actually shows (the brand line is a full-column block: measure its pieces)
  const topItems = qa('.tw-brand > *, .tw-count, .tw-snd');
  const fleetRoots: Record<string, HTMLElement[]> = {
    intro: qa('.tw-fleet [data-fleet-phase="intro"]'),
    mission: qa('.tw-fleet [data-deck]'),
    outro: qa('.tw-fleet [data-fleet-phase="outro"]'),
  };
  const mainCopy = (id: string) => (id === 'fleet' ? (fleetRoots[phase] ?? fleetRoots.intro) : qa(`.tw-hero[data-ch="${id}"], .tw-ch[data-ch="${id}"]`));
  /** top of a chapter's copy in stage px (the tallest of its blocks), or null when it is not laid out */
  const copyTop = (id: string) => {
    const s0 = stage.getBoundingClientRect().top;
    let t = Infinity;
    for (const el of mainCopy(id)) {
      const r = el.getBoundingClientRect();
      if (r.height > 0) t = Math.min(t, r.top - s0);
    }
    return Number.isFinite(t) ? t : null;
  };
  /** the portrait fleet circle of each phase, in stage px (fitFleet) */
  let fleetFits: Record<string, { cy: number; r: number; h: number } | null> = {};
  const setCopyTop = () => {
    let t = chapter ? copyTop(chapter) : null;
    // the fleet's scrim fades in from the planet's lower edge down (its fall is 2 rem there)
    const f = chapter === 'fleet' ? fleetFits[phase || 'intro'] : null;
    if (t !== null && f) t = Math.max(t, f.cy + f.r + 2 * parseFloat(getComputedStyle(document.documentElement).fontSize));
    if (t !== null) section.style.setProperty('--copy-top', `${Math.round(t)}px`);
  };
  const inkRange = document.createRange();
  /**
   * Where a block's lines are laid out, in viewport px: each line of text, each split title, the
   * odometer's windows and the short rules. The rise-in offsets (a line or card waiting below, or
   * leaving upward) are taken out, so every card of the deck counts where it will stand.
   */
  const inkOf = (root: Element): Box[] => {
    const lift = new Map<Element, number>();
    const offsetOf = (el: Element | null): number => {
      if (!el || el === root) return 0;
      let v = lift.get(el);
      if (v === undefined) {
        const t = getComputedStyle(el).transform;
        v = offsetOf(el.parentElement) + (t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0);
        lift.set(el, v);
      }
      return v;
    };
    const out: Box[] = [];
    const add = (r: DOMRect, el: Element) => {
      if (r.width >= 1 && r.height >= 1) out.push({ x: r.left, y: r.top - offsetOf(el), w: r.width, h: r.height });
    };
    // whole boxes: split titles (their letters rise inside them), the odometer windows (their digit
    // strips roll inside them), the short rules
    root.querySelectorAll('.tw-split, .tw-odo__w, i').forEach((el) => add(el.getBoundingClientRect(), el));
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.nodeValue?.trim() || el.closest('.tw-split, .tw-odo')) continue;
      inkRange.selectNodeContents(n);
      for (const r of inkRange.getClientRects()) add(r, el);
    }
    return out;
  };
  /**
   * The largest circle centred across the stage that keeps below the top bar and off the copy, and
   * stays above the first line that crosses the middle: { cy, r } in stage px. Several radii may fit
   * when the cap binds; the circle then sits midway in the lowest free stretch.
   */
  const fitCircle = (w: number, h: number, bar: Box[], copy: Box[]) => {
    if (!copy.length) return null;
    const cx = w / 2;
    // it keeps a clear band of 12 px under the top bar's line (the boxes are padded by 10): a planet
    // grazing the brand and the sound switch reads as crammed in, not as composed
    const ceil = bar.length ? Math.max(...bar.map((b) => b.y + b.h - 10)) + 12 : 16;
    const across = copy.filter((b) => b.x <= cx && b.x + b.w >= cx);
    const floor = Math.min(...(across.length ? across : copy).map((b) => b.y));
    // on a tablet a line beside the planet (a short title, the big number) keeps 10 px more: the orbits
    // pass it on a curve, and 14 px reads as touching (A-23: ≥ 24 px). A phone's column is the whole
    // width and its planet needs every pixel (A-08: ≥ 150 px across)
    const side = w >= 600 ? 10 : 0;
    const keep = [...bar, ...copy.map((b) => (across.includes(b) ? b : inflate(b, side)))];
    /** the free stretches of centre height for radius r, top down */
    const free = (r: number) => {
      let spans: Array<[number, number]> = [[ceil + r, floor - r]];
      for (const b of keep) {
        const dx = Math.max(b.x - cx, 0, cx - (b.x + b.w));
        if (dx >= r) continue;
        const k = Math.sqrt(r * r - dx * dx);
        const lo = b.y - k;
        const hi = b.y + b.h + k;
        spans = spans.flatMap(([a, z]): Array<[number, number]> =>
          hi <= a || lo >= z ? [[a, z]] : [...(lo > a ? [[a, lo] as [number, number]] : []), ...(hi < z ? [[hi, z] as [number, number]] : [])],
        );
      }
      return spans.filter(([a, z]) => z >= a);
    };
    // a circle that fits still fits at the same centre when smaller: bisect on r. However little room
    // the copy leaves, the planet keeps off it (below 24 px there is no planet to frame: default view)
    let lo = 0;
    let hi = Math.min(cx - 12, (floor - ceil) / 2, w * 0.42);
    if (hi < 24) return null;
    if (free(hi).length) lo = hi;
    else
      for (let i = 0; i < 22; i++) {
        const m = (lo + hi) / 2;
        if (free(m).length) lo = m;
        else hi = m;
      }
    if (lo < 24) return null;
    const spans = free(lo);
    const [a, z] = spans[spans.length - 1];
    return { cy: (a + z) / 2, r: lo, h };
  };
  const applyFleetFit = (snap = false) => twin.setFleetFit(fleetFits[phase || 'intro'] ?? null, snap);
  const fitFleet = (w: number, h: number) => {
    fleetFits = {};
    if (w > 0 && h > 0 && w / h < 0.8) {
      const s = stage.getBoundingClientRect();
      const local = (b: Box, pad: number): Box => inflate({ ...b, x: b.x - s.left, y: b.y - s.top }, pad);
      const bar = topItems
        .map((el) => rectOf(el))
        .filter((b): b is Box => b !== null)
        .map((b) => local(b, 10));
      for (const [p, roots] of Object.entries(fleetRoots)) {
        fleetFits[p] = fitCircle(
          w,
          h,
          bar,
          roots.flatMap(inkOf).map((b) => local(b, 14)),
        );
      }
    }
    applyFleetFit(true);
  };

  /* ---------------- threshold cues */
  const prevV = { target: 0, omSep: 0, smSep: 0, chute: 0 };
  const crossing = (key: keyof typeof prevV, v: number, at: number) => {
    const hit = prevV[key] < at && v >= at;
    prevV[key] = v;
    return hit;
  };

  /* ---------------- labels: place, then draw */
  const hideLabel = (L: Label) => {
    L.el.style.opacity = '0';
    L.line.setAttribute('d', '');
    L.dot?.setAttribute('opacity', '0');
    L.cand = -1;
  };
  const adopt = (L: Label, p: Placement) => {
    L.cand = p.cand;
    L.low = p.low;
    L.px = p.dx;
    L.py = p.dy;
    L.side = p.side;
  };
  // inspection only (finish, below): the frame runs every callout fade to its end, not a step of it
  let finishing = false;
  const settle = (L: Label, p: Placement, dt: number, onText: boolean) => {
    if (finishing) {
      // a move ends at the new spot, a fade-in ends fully in
      adopt(L, p);
      L.fade = 1;
    } else if (L.cand < 0) {
      // first placement: in at once with the chapter (fade is 1), or back in after a reset (fade is 0)
      adopt(L, p);
      L.fade = Math.min(1, L.fade + dt / 0.24);
    } else if (p.cand !== L.cand) {
      // moving to another spot: fade out where it is, then come back in at the new one. A spot that has
      // run onto a line of copy is left at once: fading out there, the callout was read over the line
      // (gate run 4, 768 × 1024: the orbit head carried 「神舟十七号」 into the flight's number, 「17」)
      L.fade = onText ? 0 : Math.max(0, L.fade - dt / 0.16);
      if (L.fade === 0) adopt(L, p);
    } else {
      adopt(L, p);
      L.fade = Math.min(1, L.fade + dt / 0.24);
    }
  };
  const drawLabel = (L: Label, ax: number, ay: number) => {
    const g = geometry(ax, ay, L.px, L.py, L.w, L.h, L.side);
    const t = clamp01(L.shown * 1.4);
    const len = Math.hypot(g.elbow.x - ax, g.elbow.y - ay) || 1;
    const sx = ax + ((g.elbow.x - ax) / len) * L.inset;
    const sy = ay + ((g.elbow.y - ay) / len) * L.inset;
    const mx = sx + (g.elbow.x - sx) * t;
    const my = sy + (g.elbow.y - sy) * t;
    L.line.setAttribute('d', t < 0.999 ? `M${sx},${sy}L${mx},${my}` : `M${sx},${sy}L${g.elbow.x},${g.elbow.y}L${g.stub.x},${g.stub.y}`);
    L.line.setAttribute('opacity', String(L.shown * 0.7 * L.fade));
    if (L.dot) {
      L.dot.setAttribute('cx', String(ax));
      L.dot.setAttribute('cy', String(ay));
      L.dot.setAttribute('opacity', String(L.shown));
    }
    L.el.style.transform = `translate(${g.box.x}px, ${g.box.y}px)`;
    L.el.style.opacity = String(clamp01((L.shown - 0.5) * 2) * L.fade);
    L.el.style.textAlign = L.side > 0 ? 'left' : 'right';
    return g.box;
  };
  const place = (group: Array<{ L: Label; x: number; y: number; b?: { x: number; y: number } | null }>, dt: number, soft: Box[], discs: Disc[], discWeight?: number) => {
    if (!group.length) return;
    // the orbit head moves all the time: its callout holds its spot until it is clearly wrong, rather
    // than hopping (fade out, fade in) every few seconds
    const specs: LabelSpec[] = group.map(({ L, x, y, b }) => ({
      ax: x,
      ay: y,
      ...(b ? { bx: b.x, by: b.y } : {}),
      w: L.w,
      h: L.h,
      dx: L.dx,
      dy: L.dy,
      prev: L.cand,
      stick: L === headLabel ? 3 : 1,
    }));
    const out = placeLabels(specs, { safe, blocked, soft, discs, discWeight });
    out.forEach((p, i) => {
      const { L, x, y, b } = group[i];
      // the spot it holds, from this frame's anchor (as drawn below until it moves)
      const a = L.low && b ? b : { x, y };
      const onText = L.cand >= 0 && p.cand !== L.cand && onHardBlock(geometry(a.x, a.y, L.px, L.py, L.w, L.h, L.side).box, blocked);
      settle(L, p, dt, onText);
      const box = L.low && b ? drawLabel(L, b.x, b.y) : drawLabel(L, x, y);
      // a label that has to stand on the craft or the sunlit planet gets a plate in the chapter's dark
      // (it keeps it until it is 12 px clear, so a label riding the rim does not flicker)
      const plated = L.el.hasAttribute('data-plate');
      const on = onSubject(plated ? inflate(box, 12) : box, soft, discs);
      if (on !== plated) L.el.toggleAttribute('data-plate', on);
    });
  };

  let last = performance.now();
  let ww = 0;
  let hh = 0;

  /** Called every rendered frame (after twin.update). */
  const frame = (w: number, h: number) => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (w !== ww || h !== hh) {
      ww = w;
      hh = h;
      labels.forEach(measureLabel);
      measureLabel(headLabel);
      fitDeck();
      fitFleet(w, h);
      setCopyTop();
      zonesAge = Infinity;
    }
    const s = twin.state;
    if (s.chapter !== chapter) setChapter(s.chapter);
    const vis = twin.holding ? s.chapter : '';
    if (vis !== visible) setVisible(vis);

    navFill.style.transform = `scaleX(${navX(s.f)})`;

    // fleet
    const idx = fleetIndex(twin.fleetPos);
    const inFleet = s.chapter === 'fleet';
    headWait = Math.max(0, headWait - dt);
    if (idx !== mission) setMission(idx);
    const ph = !inFleet ? '' : idx < 0 ? 'intro' : idx >= FLEET.count ? 'outro' : 'mission';
    if (ph !== phase) setPhase(ph);

    // altitude ruler
    const i = Math.min(TWIN_KEYS.length - 2, Math.floor(s.f));
    const a = REST_KM[TWIN_KEYS[i].chapter];
    const b = REST_KM[TWIN_KEYS[i + 1].chapter];
    const altOn = (a !== undefined && (b !== undefined || s.local < 0.8)) || (b !== undefined && s.local > 0.2);
    if (altOn !== altEl.hasAttribute('data-on')) {
      altEl.toggleAttribute('data-on', altOn);
      zonesAge = Infinity;
      if (!altOn) {
        altOffAt = now;
        altFadeMs = (parseFloat(getComputedStyle(altEl).transitionDuration) || 0) * 1000;
      }
    }
    // while it fades out, the chapter's callouts wait: its column is free for them only once it is
    // gone (back from the orbital module's separation, the docking port's callout faded in over the
    // ruler's last reading, 「390 公里」: gate, 768 × 1024, reverse pass)
    const altFading = !altOn && now - altOffAt < altFadeMs;
    if (altOn) {
      const la = Math.log10((a ?? b!) + 1);
      const lb = Math.log10((b ?? a!) + 1);
      const km = Math.pow(10, la + (lb - la) * s.local) - 1;
      altMarker.style.setProperty('--y', String(altY(km)));
      altVal.textContent = km >= 10 ? String(Math.round(km)) : km.toFixed(1);
      let ev = '';
      let evKm = Infinity;
      altTicks.forEach((t, j) => {
        const tk = Number(t.dataset.altKm);
        const passed = tk >= km - 0.01;
        t.toggleAttribute('data-passed', passed);
        if (passed && tk < evKm) {
          evKm = tk;
          ev = altNames[j];
        }
      });
      if (altEv.textContent !== ev) altEv.textContent = ev;
    }

    // cues
    if (crossing('target', s.target, 0.985)) sound?.cue('dock');
    if (crossing('omSep', s.omSep, 0.12)) sound?.cue('sep');
    if (crossing('smSep', s.smSep, 0.12)) sound?.cue('sep');
    if (crossing('chute', s.chute, 0.3)) sound?.cue('chute');
    const ci = Math.max(0, Math.min(FLEET.count - 1, idx));
    sound?.update({ chapter: s.chapter, era: eraOf(ci), mood: s.mood, plasma: s.plasma, chute: s.chute });

    // zones for the labels: on change, and every 20 frames while anything is labelled
    const anyLabel = headLabel.shown > 0.01 || labels.some((L) => L.shown > 0.01);
    if (zonesAge > 20 && (anyLabel || zonesAge === Infinity)) measureZones(w, h);
    zonesAge++;

    // the orbit head: ring and callout
    const k = finishing ? 1 : 1 - Math.exp(-dt * 9);
    const hp = visible === 'fleet' && phase === 'mission' ? twin.projectFleetHead(w, h) : null;
    headLabel.shown += ((hp ? 1 : 0) - headLabel.shown) * k;
    headRing.style.opacity = String(headLabel.shown);
    if (hp) headRing.style.transform = `translate(${hp.x}px, ${hp.y}px)`;
    if (finishing) headWait = 0;
    if (headLabel.shown <= 0.01 || headLabel.w === 0 || (hp && headWait > 0)) hideLabel(headLabel);
    else if (hp) {
      // the callout keeps off the planet and its orbit band (the shell, 425 / 405 of the disc): a
      // covered spot costs more than its stickiness, so it moves to free sky when there is any (A-11)
      const globe = twin.projectGlobe(w, h);
      const shell = globe && { x: globe.x, y: globe.y, r: (globe.r * 425) / 405 + 4 };
      place([{ L: headLabel, x: hp.x, y: hp.y }], dt, [], shell ? [shell] : [], HEAD_DISC_WEIGHT);
    } else {
      // leaving: fade where it was
      headLabel.el.style.opacity = String(clamp01((headLabel.shown - 0.5) * 2) * headLabel.fade);
      headLabel.line.setAttribute('opacity', String(headLabel.shown * 0.7 * headLabel.fade));
    }

    // 3D-anchored labels of the visible chapter
    const group: Array<{ L: Label; x: number; y: number; b: { x: number; y: number } | null }> = [];
    for (const L of labels) {
      const want = visible && L.chapters.includes(visible) && !altFading ? 1 : 0;
      L.shown += (want - L.shown) * k;
      const p = L.shown > 0.01 && L.w > 0 ? twin.project(L.anchor, w, h) : null;
      if (!p) {
        hideLabel(L);
        continue;
      }
      group.push({ L, x: p.x, y: p.y, b: L.anchorB ? twin.project(L.anchorB, w, h) : null });
    }
    // the sunlit planet is the brightest thing behind them: labels would rather sit on the dark sky
    if (group.length) {
      const earth = twin.projectGlobe(w, h);
      place(group, dt, twin.subjectRects(w, h), earth ? [earth] : []);
    }
  };

  void document.fonts.ready.then(() => {
    labels.forEach(measureLabel);
    measureLabel(headLabel);
    fitDeck();
    // before the first frame there is no size yet: that frame measures
    if (ww && hh) {
      fitFleet(ww, hh);
      setCopyTop();
    }
  });

  return {
    get progress() {
      return progress;
    },
    /** current key position */
    get f() {
      return progressToF(progress);
    },
    frame,
    /**
     * inspection only: one more frame with every callout fade run to its end. The fades step in the
     * render loop, which the layout gate's hold stops; the gate then waits for the CSS transitions and
     * measures, so without this a callout moving to a new spot was measured half-faded (gate run 2,
     * 1280 × 720: the orbit head's 「神舟十号」 at 0.36). Readers never call it.
     */
    finish(w: number, h: number) {
      finishing = true;
      try {
        frame(w, h);
      } finally {
        finishing = false;
      }
    },
    go,
    /** scroll position (px) of a key position — for tooling */
    yFor,
    /** chapter whose copy is on screen ('' while the camera travels) — for tooling */
    get visible() {
      return visible ?? '';
    },
    /** call once the page is revealed: starts the count-ups of what is on screen */
    ready() {
      ready = true;
      countUp(chEls.find((el) => el.dataset.ch === visible) ?? null);
    },
  };
}
