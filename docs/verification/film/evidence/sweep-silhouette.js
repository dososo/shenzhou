// Silhouette sweep (run in the film page after film-sweep-measure.js has set window.__qaText).
// subjectRects() boxes leave out the solar wings and are loose at the corners, so this draws the craft
// itself: every mesh, line and point under the ship (the docking target included) in flat white on black,
// at half size, and measures from each live text line box to the nearest lit pixel.
// Defines window.__silhouette(T0, T1) → per clip: the smallest gap in px (negative = a lit pixel inside the box).
(() => {
  const { twin, stage } = window.__film;
  const renderer = stage.renderer;
  const W = 1920, H = 1080, MW = 960, MH = 540, K = W / MW, R = 40; // R: search radius in mask px (80 px)
  const RT = stage.composer.renderTarget1.constructor;
  const rt = new RT(MW, MH);
  const Std = twin.ship.rc.mats[0].constructor;
  const white = new Std({ color: 0x000000, emissive: 0xffffff, side: 2 });
  const buf = new Uint8Array(MW * MH * 4);
  const keep = new Set();
  // what the frame shows: a material switched off, or faded below 5 % (a module gone to its ghost), stays dark
  const shown = (m) => (Array.isArray(m) ? m : [m]).some((x) => x && x.visible !== false && (!x.transparent || x.opacity >= 0.05));
  const cc = white.color.clone();
  function mask() {
    const hidden = [], swapped = [];
    // the ship and everything it carries (the docking target too), as it stands at this frame
    keep.clear();
    twin.ship.root.traverse((o) => keep.add(o));
    for (let p = twin.ship.root; p; p = p.parent) keep.add(p);
    twin.scene.traverse((o) => {
      if (!o.visible) return;
      if (!keep.has(o)) { o.visible = false; hidden.push(o); return; }
      if (!o.material) return;
      if (!shown(o.material)) { o.visible = false; hidden.push(o); return; }
      swapped.push([o, o.material]);
      o.material = white;
    });
    renderer.getClearColor(cc);
    const ca = renderer.getClearAlpha();
    const prevTarget = renderer.getRenderTarget();
    const tm = renderer.toneMapping;
    renderer.toneMapping = 0;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(twin.scene, twin.camera);
    renderer.readRenderTargetPixels(rt, 0, 0, MW, MH, buf);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(cc, ca);
    renderer.toneMapping = tm;
    for (const o of hidden) o.visible = true;
    for (const [o, m] of swapped) o.material = m;
  }
  const lit = (x, y) => {
    // readPixels rows start at the bottom
    const i = ((MH - 1 - y) * MW + x) * 4;
    return buf[i] > 10 || buf[i + 1] > 10 || buf[i + 2] > 10;
  };
  function gapTo(r) {
    // r in 1920 px; returns the gap in 1920 px to the nearest lit pixel within R mask px, or null
    const x0 = Math.floor(r.x / K), y0 = Math.floor(r.y / K), x1 = Math.ceil((r.x + r.w) / K), y1 = Math.ceil((r.y + r.h) / K);
    let best = null;
    for (let y = Math.max(0, y0 - R); y < Math.min(MH, y1 + R); y++) {
      for (let x = Math.max(0, x0 - R); x < Math.min(MW, x1 + R); x++) {
        if (!lit(x, y)) continue;
        const dx = x < x0 ? x0 - x : x >= x1 ? x - x1 + 1 : 0;
        const dy = y < y0 ? y0 - y : y >= y1 ? y - y1 + 1 : 0;
        const d = dx === 0 && dy === 0 ? -1 : Math.hypot(dx, dy) * K;
        if (best === null || d < best) best = d;
        if (best === -1) return -1;
      }
    }
    return best;
  }
  window.__silRes = window.__silRes ?? {};
  window.__silhouette = async (T0, T1) => {
    const q = window.__qaText, res = window.__silRes;
    let probes = 0;
    for (let k = Math.round(T0 * 10); k < Math.round(T1 * 10); k++) {
      const t = k / 10;
      const live = q.filter((c) => t >= c.t0 && t < c.t1);
      if (!live.length) continue;
      await window.__film.probe(t);
      mask();
      probes++;
      for (const c of live) {
        for (const r of c.rects) {
          const g = gapTo(r);
          if (g === null) continue;
          const cur = res[c.id];
          if (!cur || g < cur.gap) res[c.id] = { gap: Math.round(g), t, text: c.text, line: [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)] };
        }
      }
    }
    return { probes, under22: Object.entries(res).filter(([, v]) => v.gap < 22).map(([k, v]) => [k, v.gap, v.t, v.text.slice(0, 16), v.line]) };
  };
  return 'ok';
})();
