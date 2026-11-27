// Probe for the three code fixes of this round. Paste into the page console of the dev server
// (npx astro dev → http://localhost:4322/): Vite serves the sources, so this runs the code in src/.
// Returns one JSON object; the before/after logs next to this file are its output.
const deps = performance.getEntriesByType('resource').map((e) => e.name);
const THREE = await import(deps.find((n) => /\/\.vite\/deps\/three\.js\?/.test(n)));
const { Stage } = await import('/src/three/stage.ts');
const { Twin } = await import('/src/three/twin.ts');
const { TWIN_KEYS } = await import('/src/three/twin-keys.ts');
const { buildShenzhou } = await import('/src/three/shenzhou.ts');
const out = { at: new Date().toISOString(), renderer: null };

/* 1. one bad texel in the HDR render, bloom at full strength: how many output pixels go black.
   The NaN is made from its bits: an earlier run made it as uZero / uZero, and on this machine (ANGLE on
   Metal) that texel came out finite, so it was not black even with the guard on (fast math presumably
   folds x / x to 1.0). Each case is drawn with the Stage as built, and again with its guard taken out
   (the chain the Stage had before this round). */
{
  const N = 256;
  const BAD = {
    nan: 'vec3(uintBitsToFloat(0x7fc00000u + uint(uZero)))',
    inf: 'vec3(1.0 / uZero)',
    none: 'vec3(0.3, 0.4, 0.5)',
  };
  const passName = (p) => p.constructor.name + (p.material && p.material.name && p.material.name !== 'unspecified' ? `(${p.material.name})` : '');
  out.sanitize = {};
  for (const [kind, expr] of Object.entries(BAD)) {
    for (const guard of [true, false]) {
      const stage = new Stage(document.createElement('canvas'), { high: true });
      stage.renderer.setPixelRatio(1);
      stage.resize(N, N);
      const gl = stage.renderer.getContext();
      if (!out.renderer) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        out.renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        out.passes = stage.composer.passes.map(passName);
      }
      if (!guard) {
        const g = stage.composer.passes.find((p) => p.material && p.material.name === 'Sanitize');
        if (!g) throw new Error('probe: this Stage has no guard to take out');
        stage.composer.removePass(g);
      }
      const scene = new THREE.Scene();
      const mat = new THREE.ShaderMaterial({
        uniforms: { uZero: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform float uZero; varying vec2 vUv;
          void main() {
            vec2 p = floor(vUv * ${N}.0);
            vec3 c = vec3(0.3, 0.4, 0.5);                              // below the bloom threshold
            if (p.x == 128.0 && p.y == 128.0) c = ${expr};             // the one bad texel
            gl_FragColor = vec4(c, 1.0);
          }`,
      });
      scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
      stage.render({ scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), bloom: 1, vignette: 0, grain: 0, exposure: 1 }, 0);
      const px = new Uint8Array(N * N * 4);
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let black = 0;
      let x0 = N, y0 = N, x1 = -1, y1 = -1;
      for (let i = 0; i < N * N; i++) {
        if (px[4 * i] < 8 && px[4 * i + 1] < 8 && px[4 * i + 2] < 8) {
          black++;
          const x = i % N, y = Math.floor(i / N);
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
      }
      const at = (x, y) => Array.from(px.slice(4 * (y * N + x), 4 * (y * N + x) + 4));
      out.sanitize[`${kind}_${guard ? 'guarded' : 'unguarded'}`] = {
        passes: stage.composer.passes.length,
        blackPixels: black,
        blackBox: black ? { x0, y0, x1, y1 } : null,
        texel: at(128, 128),
        background: at(10, 10),
      };
      stage.renderer.dispose();
      stage.renderer.forceContextLoss();
    }
  }
}

/* 1b. real frames, no bad texel: with and without the guard the output bytes should be the same.
   Math.random is seeded before each build (star field, ghost dots), as the film does, so the two
   builds are the same craft and sky. */
{
  const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const mulberry32 = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const W2 = 640, H2 = 360;
  const random = Math.random;
  const draw = async (keyId, guard) => {
    const stage = new Stage(document.createElement('canvas'), { high: true });
    stage.renderer.setPixelRatio(1);
    stage.resize(W2, H2);
    if (!guard) stage.composer.removePass(stage.composer.passes.find((p) => p.material && p.material.name === 'Sanitize'));
    Math.random = mulberry32(20261125);
    const twin = new Twin(stage.renderer, Array.from({ length: 24 }, () => ({ crewed: true })));
    Math.random = random;
    twin.resize(W2, H2, 1, 16);
    twin.intro = 1;
    twin.reduced = true;
    const frame = twin.update(TWIN_KEYS.findIndex((k) => k.id === keyId), 10, 0);
    stage.render(frame, 10);
    const gl = stage.renderer.getContext();
    const px = new Uint8Array(W2 * H2 * 4);
    gl.readPixels(0, 0, W2, H2, gl.RGBA, gl.UNSIGNED_BYTE, px);
    stage.renderer.dispose();
    stage.renderer.forceContextLoss();
    return px;
  };
  const diff = (a, b) => {
    let pixels = 0, max = 0;
    for (let i = 0; i < W2 * H2; i++) {
      let d = 0;
      for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a[4 * i + c] - b[4 * i + c]));
      if (d) pixels++;
      max = Math.max(max, d);
    }
    return { pixels, maxChannelDiff: max };
  };
  out.cleanFrames = {};
  for (const keyId of ['orbit', 'home']) {
    const a = await draw(keyId, true);
    const a2 = await draw(keyId, true);
    const b = await draw(keyId, false);
    let lit = 0;
    for (let i = 0; i < W2 * H2; i++) if (a[4 * i] + a[4 * i + 1] + a[4 * i + 2] > 30) lit++;
    out.cleanFrames[keyId] = {
      size: [W2, H2],
      litPixels: lit,
      guarded_sha256: hex(await crypto.subtle.digest('SHA-256', a)),
      guarded_again_same: hex(await crypto.subtle.digest('SHA-256', a2)) === hex(await crypto.subtle.digest('SHA-256', a)),
      unguarded_sha256: hex(await crypto.subtle.digest('SHA-256', b)),
      guarded_vs_again: diff(a, a2),
      guarded_vs_unguarded: diff(a, b),
    };
  }
}

/* 2. the chute's back-lit glow: does it look from the camera of the same frame? */
{
  const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') });
  const twin = new Twin(renderer, Array.from({ length: 24 }, () => ({ crewed: true })));
  twin.resize(1440, 900, 1, 16);
  twin.intro = 1;
  const home = TWIN_KEYS.findIndex((k) => k.id === 'home');
  const reentry = TWIN_KEYS.findIndex((k) => k.id === 'reentry');
  const canopy = twin.chute.group.children[0];
  const centre = new THREE.Vector3();
  // the glow formula of chute.ts, from the camera where it stands after the update
  const fromCamera = () => {
    canopy.getWorldPosition(centre);
    centre.y += twin.chute.rimY + twin.chute.height * 0.5;
    const toCam = twin.camera.position.clone().sub(centre).normalize();
    const back = Math.max(0, -toCam.dot(twin.key.position.clone().normalize()));
    return { glow: 0.12 + 0.75 * back * back, back };
  };
  // (a) the site: damped camera at 60 Hz, scrolled from re-entry to the landing (and dragged, so the sun is behind the canopy)
  for (let i = 0; i < 900; i++) twin.update(reentry, i / 60, 1 / 60);
  let maxErr = 0, maxBack = 0, frames = 0;
  for (let i = 0; i < 240; i++) {
    if (i < 60) twin.drag(-6, 0);
    twin.update(home, 15 + i / 60, 1 / 60);
    if (!twin.chute.group.visible) continue;
    const e = fromCamera();
    frames++;
    maxBack = Math.max(maxBack, e.back);
    maxErr = Math.max(maxErr, Math.abs(canopy.material.emissiveIntensity - e.glow));
  }
  out.chuteSite = { frames, maxBack: +maxBack.toFixed(4), maxGlowError: maxErr };
  // (b) the film: reduced (every damped value jumps to its key) — one update after a far-off frame vs. two
  const film = new Twin(renderer, Array.from({ length: 24 }, () => ({ crewed: true })));
  film.resize(1920, 1080, 2, 16);
  film.intro = 1;
  film.reduced = true;
  film.drag(-300, 0); // turn the view so the sun is behind the canopy
  film.velAz = 0; // and hold it there: with dt = 0 the drag's inertia never decays
  film.update(reentry, 60, 0);
  film.update(home, 70, 0);
  const once = film.chute.group.children[0].material.emissiveIntensity;
  const camOnce = film.camera.position.clone();
  film.update(home, 70, 0);
  const twice = film.chute.group.children[0].material.emissiveIntensity;
  out.chuteFilm = { once, twice, diff: Math.abs(once - twice), cameraMoved: camOnce.distanceTo(film.camera.position) };
  renderer.dispose();
  renderer.forceContextLoss();
}

/* 3. the early craft's orbital-module wings: panel count, area, tip to tip */
{
  const measure = (variant, group) => {
    const s = buildShenzhou({ variant });
    s.root.updateMatrixWorld(true);
    const g = s[group].group;
    const panels = [];
    g.traverse((o) => {
      if (o.isMesh && o.geometry.type === 'BoxGeometry' && Math.abs(o.geometry.parameters.height - 0.035) < 1e-9) panels.push(o);
    });
    let area = 0;
    const box = new THREE.Box3();
    const b = new THREE.Box3();
    for (const m of panels) {
      const p = m.geometry.parameters;
      area += p.width * p.depth;
      box.union(b.setFromObject(m));
    }
    const p0 = panels[0] && panels[0].geometry.parameters;
    return {
      panels: panels.length,
      panel_m: p0 ? [p0.width, p0.depth] : null,
      area_m2: +area.toFixed(4),
      tip_to_tip_m: panels.length ? +(box.max.z - box.min.z).toFixed(4) : 0,
    };
  };
  out.wings = {
    early_om: measure('early', 'om'),
    modern_om: measure('modern', 'om'),
    sm_for_scale: measure('modern', 'sm'),
  };
}
JSON.stringify(out);
