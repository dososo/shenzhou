// One chunk of the sweep: every 0.1 s from T0 to T1, the subject boxes (twin.subjectRects at film time t) against
// every text line on screen at t. Keeps, per clip, the smallest gap (px, negative = overlap) and where it was.
(async (T0, T1) => {
  const q = window.__qaText;
  const res = window.__qaRes;
  let probes = 0;
  for (let k = Math.round(T0 * 10); k < Math.round(T1 * 10); k++) {
    const t = k / 10;
    const live = q.filter((c) => t >= c.t0 && t < c.t1);
    if (!live.length) continue;
    const s = await window.__film.probe(t);
    probes++;
    for (const c of live) {
      for (const r of c.rects) {
        for (const b of s.rects) {
          const dx = Math.max(b.x - (r.x + r.w), r.x - (b.x + b.w));
          const dy = Math.max(b.y - (r.y + r.h), r.y - (b.y + b.h));
          const gap = Math.max(dx, dy);
          const cur = res[c.id];
          if (!cur || cur.gap === null || gap < cur.gap) res[c.id] = { gap: Math.round(gap), t, kind: b.kind, text: c.text, line: [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)], subject: [Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)] };
        }
      }
      if (!res[c.id]) res[c.id] = { gap: null, t: null, text: c.text };
    }
  }
  return { probes, under22: Object.entries(res).filter(([, v]) => v.gap !== null && v.gap < 22).map(([k, v]) => [k, v.gap, v.t, v.kind]) };
})(__T0__, __T1__);
