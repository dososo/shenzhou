import * as THREE from 'three';

/** Deterministic PRNG (mulberry32) so procedural textures look the same on every load. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('2d canvas unavailable');
  return { c, g };
}

/** Separable box blur on a float height field (wraps at the edges so the texture tiles). */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[y * w + ((k + w) % w)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / n;
      acc += src[y * w + ((x + r + 1) % w)] - src[y * w + ((x - r + w) % w)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[((k + h) % h) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / n;
      acc += tmp[((y + r + 1) % h) * w + x] - tmp[((y - r + h) % h) * w + x];
    }
  }
  return out;
}

function heightToNormal(hgt: Float32Array, w: number, h: number, strength: number): THREE.CanvasTexture {
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = hgt[y * w + ((x - 1 + w) % w)];
      const r = hgt[y * w + ((x + 1) % w)];
      const u = hgt[((y - 1 + h) % h) * w + x];
      const d = hgt[((y + 1) % h) * w + x];
      const nx = (l - r) * strength;
      const ny = (d - u) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * w + x) * 4;
      img.data[i] = (nx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * Multi-layer insulation blanket: quilting seams on a grid, soft pillowing between seams and
 * long thin creases, as seen on the white blankets of the real spacecraft in orbit.
 */
export function mliNormal(size = 512, cells = 4, seed = 7): THREE.CanvasTexture {
  const w = size;
  const h = size;
  const rand = rng(seed);
  const hgt = new Float32Array(w * h);
  const cell = w / cells;
  // pillows: each quilt cell bulges, seams sit low
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = (x % cell) / cell;
      const fy = (y % cell) / cell;
      hgt[y * w + x] = Math.pow(Math.sin(Math.PI * fx) * Math.sin(Math.PI * fy), 0.35) * 0.55;
    }
  }
  // creases: thin random strokes, then blurred
  const crease = new Float32Array(w * h);
  for (let k = 0; k < 70; k++) {
    let x = rand() * w;
    let y = rand() * h;
    const ang = rand() * Math.PI;
    const len = 20 + rand() * 90;
    const amp = (rand() < 0.5 ? -1 : 1) * (0.25 + rand() * 0.5);
    for (let s = 0; s < len; s++) {
      const xi = ((Math.round(x) % w) + w) % w;
      const yi = ((Math.round(y) % h) + h) % h;
      crease[yi * w + xi] += amp;
      x += Math.cos(ang) + (rand() - 0.5) * 0.6;
      y += Math.sin(ang) + (rand() - 0.5) * 0.6;
    }
  }
  const cb = blur(blur(crease, w, h, 2), w, h, 1);
  // fine fabric noise
  const noise = new Float32Array(w * h);
  for (let i = 0; i < noise.length; i++) noise[i] = rand();
  const nb = blur(noise, w, h, 1);
  for (let i = 0; i < hgt.length; i++) hgt[i] += cb[i] * 0.7 + (nb[i] - 0.5) * 0.06;
  return heightToNormal(blur(hgt, w, h, 1), w, h, 6);
}

/** Solar array face: dark blue cells with silver bus bars and a thin aluminium frame. */
export function solarCells(cols = 6, rows = 10, px = 1024): THREE.CanvasTexture {
  const w = px;
  const h = Math.round((px * rows) / cols);
  const { c, g } = makeCanvas(w, h);
  const rand = rng(11);
  g.fillStyle = '#9aa3ad';
  g.fillRect(0, 0, w, h);
  const m = w * 0.012;
  g.fillStyle = '#0b1424';
  g.fillRect(m, m, w - 2 * m, h - 2 * m);
  const cw = (w - 2 * m) / cols;
  const ch = (h - 2 * m) / rows;
  const gap = cw * 0.035;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = m + i * cw + gap;
      const y = m + j * ch + gap;
      const ww = cw - 2 * gap;
      const hh = ch - 2 * gap;
      const v = 0.85 + rand() * 0.25;
      const grad = g.createLinearGradient(x, y, x + ww, y + hh);
      grad.addColorStop(0, `rgb(${18 * v},${38 * v},${78 * v})`);
      grad.addColorStop(1, `rgb(${12 * v},${26 * v},${58 * v})`);
      g.fillStyle = grad;
      g.fillRect(x, y, ww, hh);
      g.strokeStyle = 'rgba(160,175,195,0.55)';
      g.lineWidth = Math.max(1, cw * 0.012);
      for (let b = 1; b < 4; b++) {
        g.beginPath();
        g.moveTo(x + (ww * b) / 4, y);
        g.lineTo(x + (ww * b) / 4, y + hh);
        g.stroke();
      }
      g.strokeStyle = 'rgba(120,135,160,0.25)';
      g.lineWidth = 1;
      for (let f = 1; f < 18; f++) {
        g.beginPath();
        g.moveTo(x, y + (hh * f) / 18);
        g.lineTo(x + ww, y + (hh * f) / 18);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Back side of a solar panel: pale composite with a structural cross pattern. */
export function panelBack(px = 512): THREE.CanvasTexture {
  const { c, g } = makeCanvas(px, px);
  g.fillStyle = '#cfd0cc';
  g.fillRect(0, 0, px, px);
  g.strokeStyle = 'rgba(80,84,90,0.35)';
  g.lineWidth = px * 0.01;
  for (let k = 1; k < 4; k++) {
    g.beginPath();
    g.moveTo((px * k) / 4, 0);
    g.lineTo((px * k) / 4, px);
    g.stroke();
    g.beginPath();
    g.moveTo(0, (px * k) / 4);
    g.lineTo(px, (px * k) / 4);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Round soft dot used by the "ghost" point clouds. */
export function dotSprite(px = 64): THREE.CanvasTexture {
  const { c, g } = makeCanvas(px, px);
  const r = px / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,1)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, px, px);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ablative tile field of the reentry capsule: small offset tiles with soft seams (normal map). */
export function tileNormal(size = 512, rows = 16, seed = 5): THREE.CanvasTexture {
  const w = size;
  const h = size;
  const rand = rng(seed);
  const hgt = new Float32Array(w * h);
  const cell = h / rows;
  const jitter: number[] = [];
  for (let i = 0; i < rows * rows * 2; i++) jitter.push((rand() - 0.5) * 0.25);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / cell);
    const fy = (y % cell) / cell;
    const off = row % 2 ? cell / 2 : 0;
    for (let x = 0; x < w; x++) {
      const xx = (x + off) % w;
      const col = Math.floor(xx / cell);
      const fx = (xx % cell) / cell;
      const e = Math.min(fx, 1 - fx, fy, 1 - fy);
      hgt[y * w + x] = Math.min(1, e / 0.12) * (0.8 + jitter[(row * rows + col) % jitter.length]);
    }
  }
  return heightToNormal(blur(hgt, w, h, 1), w, h, 3.2);
}

/** Blotchy scorch mask (white = charred first), tileable fBm, for the post-reentry look. */
export function charMask(size = 512, seed = 9): THREE.CanvasTexture {
  const w = size;
  const h = size;
  const rand = rng(seed);
  const acc = new Float32Array(w * h);
  let amp = 1;
  for (let oct = 0; oct < 5; oct++) {
    const n = new Float32Array(w * h);
    for (let i = 0; i < n.length; i++) n[i] = rand();
    const r = Math.max(1, Math.round(28 / Math.pow(2, oct)));
    const b = blur(blur(n, w, h, r), w, h, r);
    let lo = 1;
    let hi = 0;
    for (const v of b) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let i = 0; i < acc.length; i++) acc[i] += ((b[i] - lo) / (hi - lo || 1)) * amp;
    amp *= 0.5;
  }
  const { c, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  for (let i = 0; i < acc.length; i++) {
    const v = acc[i] / 1.94;
    const s = Math.min(1, Math.max(0, (v - 0.38) / 0.22)); // hard-ish patches
    const k = Math.round(s * 255);
    img.data[i * 4] = k;
    img.data[i * 4 + 1] = k;
    img.data[i * 4 + 2] = k;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
