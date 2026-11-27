// First screen: the craft sways on a turntable (src/three/twin.ts, SWAY). Run the turntable clock through 0–60 s
// (at least two sways) in 0.5 s steps and, at each step, measure the closest approach of the craft (per mesh: convex
// hull of its projected bounding-box corners, so never closer than the pixels) to the chapter's copy (text-node client
// rects, opacity >= 0.3, as scripts/probe-layout.mjs takes them) and to any other text except the callouts.
// usage: node scripts/check-spin.mjs <shots dir> <WxH,...>   (repository root, npm run preview on 4321); not part of the gate
// prints per viewport: the yaw range seen, the closest approach and where, and exit 1 if the craft reaches any copy
import { chromium } from '@playwright/test';
const [OUT, VPS] = [process.argv[2], (process.argv[3] ?? '1440x900').split(',')];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
for (const vp of VPS) {
  const [W, H] = vp.split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: W < 768, isMobile: W < 768 });
  await page.goto('http://127.0.0.1:4321/', { waitUntil: 'load' });
  await page.waitForSelector('#countdown.is-loaded', { timeout: 60000 });
  await page.click('[data-choose="mute"]');
  await page.waitForFunction(() => document.getElementById('twin')?.classList.contains('is-ready'), null, { timeout: 60000 });
  await page.waitForTimeout(5600);
  await page.waitForFunction(() => window.__sz.hud.visible === 'orbit', null, { timeout: 8000 });
  const rows = [];
  for (let i = 0; i <= 120; i++) {
    await page.evaluate((t) => { window.__sz.twin.sway = t; }, i * 0.5);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const m = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight;
      const { twin } = window.__sz;
      const cam = twin.camera, V = cam.position.constructor;
      const op = (el) => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return 0; o *= Number(cs.opacity); } return o; };
      const text = [];
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const rg = document.createRange();
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.nodeValue.trim() || op(n.parentElement) < 0.3) continue;
        rg.selectNodeContents(n);
        const el = n.parentElement;
        // copy: the chapter's own text, as the layout probe takes it; other: everything else except the callouts, which sit by the craft on purpose
        const kind = el.closest('.tw-hero[data-ch="orbit"], .tw-ch[data-ch="orbit"]') ? 'copy' : el.closest('[data-head], [data-anchor]') ? null : 'other';
        if (!kind) continue;
        for (const r of rg.getClientRects()) if (r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H) text.push({ x: r.left, y: r.top, w: r.width, h: r.height, t: n.nodeValue.trim().slice(0, 14), kind });
      }
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const hull = (pts) => { pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const lo = [], up = []; for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); } for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); } up.pop(); lo.pop(); return lo.concat(up); };
      const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); };
      const inPoly = (p, P) => { let s = 0; for (let i = 0; i < P.length; i++) { const c = cross(P[i], P[(i + 1) % P.length], p); if (c) { if (!s) s = Math.sign(c); else if (Math.sign(c) !== s) return false; } } return true; };
      const segX = (a, b, c, d) => { const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d); return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)); };
      const polyRect = (P, r) => {
        const R = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
        const inR = (p) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
        if (P.some(inR) || R.some((p) => inPoly(p, P))) return -1;
        for (let i = 0; i < P.length; i++) for (let j = 0; j < 4; j++) if (segX(P[i], P[(i + 1) % P.length], R[j], R[(j + 1) % 4])) return -1;
        let d = Infinity;
        for (const v of P) for (let j = 0; j < 4; j++) d = Math.min(d, segD(v, R[j], R[(j + 1) % 4]));
        for (const v of R) for (let i = 0; i < P.length; i++) d = Math.min(d, segD(v, P[i], P[(i + 1) % P.length]));
        return d;
      };
      const polys = [];
      twin.ship.root.updateMatrixWorld(true);
      twin.ship.root.traverse((o) => {
        if (!o.isMesh) return;
        for (let p = o; p; p = p.parent) if (!p.visible) return;
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox;
        const pts = [];
        for (let i = 0; i < 8; i++) { const v = new V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld).project(cam); if (v.z > 1) return; pts.push([(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]); }
        polys.push({ P: hull(pts), name: o.name || o.parent?.name || 'mesh' });
      });
      const best = { copy: { d: Infinity }, other: { d: Infinity } };
      for (const { P, name } of polys) for (const r of text) { const d = polyRect(P, r); if (d < best[r.kind].d) best[r.kind] = { d, mesh: name, t: r.t }; }
      return { d: Math.round(best.copy.d), mesh: best.copy.mesh, t: best.copy.t, od: Math.round(best.other.d), omesh: best.other.mesh, ot: best.other.t, rot: twin.ship.root.rotation.y, n: polys.length, lines: text.filter((r) => r.kind === 'copy').length };
    });
    rows.push({ t: i * 0.5, deg: Math.round((m.rot * 1800) / Math.PI) / 10, ...m });
  }
  const o = [...rows].sort((a, b) => a.od - b.od)[0];
  const lo = Math.min(...rows.map((r) => r.deg)), hi = Math.max(...rows.map((r) => r.deg));
  rows.sort((a, b) => a.d - b.d);
  const w = rows[0];
  const over = rows.filter((r) => r.d < 0);
  if (over.length) bad += 1;
  console.log(`${vp.padEnd(10)} yaw ${lo}°–${hi}° · copy: closest ${w.d} px at ${w.deg}° (${w.mesh} ↔ 「${w.t}」) · ${over.length ? `REACHES THE COPY at ${over.length} of ${rows.length} steps` : `clear at all ${rows.length} steps`} · ${w.n} meshes, ${w.lines} copy rects`);
  console.log(`${''.padEnd(10)} other text: closest ${o.od} px at ${o.deg}° (${o.omesh} ↔ 「${o.ot}」)`);
  const bins = new Map();
  for (const r of rows) { const k = Math.round(r.deg / 2) * 2; bins.set(k, Math.min(bins.get(k) ?? Infinity, r.d)); }
  console.log(`${''.padEnd(10)} copy distance by yaw (2° bins): ${[...bins].sort((a, b) => a[0] - b[0]).map(([k, d]) => `${k}°:${d}`).join(' ')}`);
  await page.evaluate((t) => { window.__sz.twin.sway = t; }, w.t);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: `${OUT}/spin-${vp}-closest.png` });
  await page.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
