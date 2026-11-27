const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Scroll progress 0..1 → 0-based frame index. */
export function frameForProgress(progress: number, frameCount: number): number {
  if (frameCount <= 0) return 0;
  return Math.round(clamp01(progress) * (frameCount - 1));
}

/** First, last, every `stride`-th frame, then bisect down to every frame. */
export function loadOrder(frameCount: number, stride = 8): number[] {
  const seen = new Set<number>();
  const order: number[] = [];
  const push = (i: number) => {
    if (i >= 0 && i < frameCount && !seen.has(i)) {
      seen.add(i);
      order.push(i);
    }
  };
  push(0);
  push(frameCount - 1);
  for (let i = 0; i < frameCount; i += stride) push(i);
  for (let s = stride >> 1; s >= 1; s >>= 1) for (let i = s; i < frameCount; i += s) push(i);
  return order;
}

/** Closest loaded frame to `index` (earlier one wins ties), or -1. */
export function nearestLoaded(index: number, loaded: ArrayLike<boolean | number>): number {
  const n = loaded.length;
  if (n === 0) return -1;
  const i0 = Math.min(n - 1, Math.max(0, index));
  if (loaded[i0]) return i0;
  for (let d = 1; d < n; d++) {
    if (i0 - d >= 0 && loaded[i0 - d]) return i0 - d;
    if (i0 + d < n && loaded[i0 + d]) return i0 + d;
  }
  return -1;
}

/** Destination rect that covers dstW×dstH with a srcW×srcH image. */
export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number, focusX = 0.5) {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { x: (dstW - w) * focusX, y: (dstH - h) / 2, w, h };
}

export function frameUrl(base: string, index: number, digits = 4, ext = 'webp'): string {
  return `${base}/${String(index + 1).padStart(digits, '0')}.${ext}`;
}
