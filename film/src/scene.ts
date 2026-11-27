/**
 * The film's 3D layer: the site's own Stage and Twin, drawn as a pure function of film time.
 *
 * HyperFrames seeks every frame on its own (frames render out of order, across several Chrome
 * workers), so nothing here may depend on the previous frame:
 * - Twin.reduced = true makes every damped value jump to its target (k = 1), and dt = 0 stops the
 *   hero turntable's own clock; the film sets that clock (sway) for each shot instead.
 * - The model's build draws from Math.random (ghost sampling, particle seeds): it is seeded before
 *   the build, so every worker builds the identical craft.
 * Loads nothing from the network: the Earth textures are files next to the page.
 */
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Stage } from '../../src/three/stage';
import { Twin } from '../../src/three/twin';
import type { Shenzhou } from '../../src/three/shenzhou';
import { flights } from './copy';
import { DURATION, beats, shotAt } from './timeline';

const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
Math.random = mulberry32(20261125);

const W = 1920;
const H = 1080;
/** supersampling: the canvas draws at 2× and the page scales it down to 1080p */
const PR = 2;

/** Twin's private fields the film drives or follows (read and written as plain JS properties). */
interface TwinInternals {
  sway: number;
  lookAt: THREE.Vector3;
  sky: { mesh: THREE.Object3D };
  stars: { points: THREE.Object3D };
  ship: Shenzhou;
}

declare global {
  interface Window {
    __hf?: { buildReady?: Record<string, Promise<unknown>> };
    __film?: unknown;
  }
}

/**
 * NaN / Inf guard between the scene render and the bloom. At some camera positions the HDR scene render
 * writes NaN or Inf texels (which mesh does it was not isolated); UnrealBloomPass then blurs them into a
 * black hole over the planet. Twin's camera differs by an ulp with render history, so seeking a frame
 * (a render worker starting its chunk) can land on such a position and lose the Earth: seen at 6.9 s
 * after a render of 7.0 s. Zeroing those texels and clamping below the half-float maximum keeps the
 * bloom finite; one black texel at 3840 × 2160 does not show. Film only: the site's Stage stays as
 * deployed, its fingerprint gated.
 */
const SanitizeShader = {
  name: 'Sanitize',
  uniforms: { tDiffuse: { value: null } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = isnan(c.r) || isnan(c.g) || isnan(c.b) || isnan(c.a)
        || isinf(c.r) || isinf(c.g) || isinf(c.b) || isinf(c.a);
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : min(c, vec4(60000.0));
    }`,
};

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const stage = new Stage(canvas, { high: true });
stage.renderer.setPixelRatio(PR);
stage.resize(W, H);
{
  const composer = (stage as unknown as { composer: { insertPass(p: ShaderPass, i: number): void } | null }).composer;
  if (!composer) throw new Error('film: the Stage built no HDR composer, the film needs high quality');
  // after the RenderPass (index 0), before the bloom
  composer.insertPass(new ShaderPass(SanitizeShader), 1);
}
const twin = new Twin(stage.renderer, flights.map((f) => ({ crewed: f.crewed })));
const inner = twin as unknown as TwinInternals;
// The site's craft carries "SZ-24" on its orbital module (the site follows Shenzhou-24). The film shows
// that one craft for other flights (the Shenzhou-5 and Shenzhou-12 inserts) and for a return that has not
// happened, where the code would name the wrong mission, so the film hides it (Twin only sets its opacity).
for (const m of inner.ship.om.overlays) m.visible = false;

/* The Shenzhou-5 insert shows the craft as it flew in 2003 (sources in docs/verification/film/CRAFT.md):
   - its orbital module had a pair of solar wings of its own: after the landing it stayed in orbit for about
     half a year of experiments. Shenzhou-7's orbital module no longer stayed up, and its wings were dropped.
   - it had no docking mechanism: that came with Shenzhou-8.
   The site draws only today's craft, so for this beat the film fits it with the parts of `variant: 'early'`
   in src/three/shenzhou.ts (the same places, built here from the craft's own materials) and hides the
   docking mechanism. The wings are sized to the official numbers for the crewed configuration (Shenzhou-4,
   whose technical state matched the crewed craft): the orbital module's two wings are 12.24 m² in all and
   about 10.4 m tip to tip. Four panels of 1.6 × 1.9 m give 12.16 m² and 10.42 m. The model is in metres:
   its service-module wings, 24.3 m² and 16.4 m, match the 24.48 m² and about 17 m given for those. The
   early variant's own panels are smaller (8.3 m², 8.0 m); the site never draws them. Two panels per wing
   is schematic: no source in hand says how each wing is divided.
   Not drawn: the additional segment on the orbital module's nose, whose shape we found no source to check
   against. */
const EARLY_CRAFT_FLIGHT = 4; // 0-based mission index: Shenzhou-5, the one early flight the film shows up close
const dockFound = inner.ship.om.group.getObjectByName('DockingMechanism');
const collar = dockFound?.children[0];
if (!dockFound || !(collar instanceof THREE.Mesh)) throw new Error('film: the craft has no docking mechanism to swap');
const dockMech: THREE.Object3D = dockFound;
const earlyParts = new THREE.Group();
earlyParts.name = 'EarlyVariantParts';
{
  const panelMats = (inner.ship.wings[0].hinges[0].children[0] as THREE.Mesh).material; // the service module's panels
  const metal = collar.material; // the docking collar's metal, as the early hatch ring uses
  const CHORD = 1.6; // along the craft
  const SPAN = 1.9; // outward, per panel
  const GAP = 0.04;
  const panel = new THREE.BoxGeometry(CHORD, 0.035, SPAN);
  panel.translate(0, 0, SPAN / 2);
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(3.4, 0, 1.12 * side);
    if (side < 0) g.rotation.y = Math.PI;
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(panel, panelMats);
      m.position.z = 0.25 + k * (SPAN + GAP); // tip at 1.12 + 0.25 + 2 × 1.9 + 0.04 = 5.21 m from the axis
      g.add(m);
    }
    earlyParts.add(g);
  }
  const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 12, 64), metal);
  hatchRing.rotation.y = Math.PI / 2;
  hatchRing.position.x = 4.61;
  earlyParts.add(hatchRing);
}
earlyParts.visible = false;
inner.ship.om.group.add(earlyParts);
/** true while the Shenzhou-5 insert shows the craft */
const earlyCraftAt = (t: number) =>
  beats.some((b) => b.view !== 'planet' && b.index === EARLY_CRAFT_FLIGHT && t >= b.t0 && t < b.t1);

twin.reduced = true;
twin.intro = 1;
twin.resize(W, H, PR, 16);

const tiltAxis = new THREE.Vector3();
const tiltQ = new THREE.Quaternion();

function renderAt(t: number) {
  const time = Math.min(Math.max(t, 0), DURATION);
  const s = shotAt(time);
  inner.sway = s.sway;
  const early = earlyCraftAt(time);
  earlyParts.visible = early;
  dockMech.visible = !early;
  // Twin reads the camera position before it moves the camera (the chute's back-lit glow uses it), so
  // on the site that glow lags one frame. A seek has no previous frame: a render worker starting its
  // chunk inside 64.8–73.8 s drew a different chute than an in-order render. Settle the camera first,
  // so every frame is a function of t alone.
  twin.update(s.f, time, 0);
  const frame = twin.update(s.f, time, 0);
  if (s.dolly !== 1) {
    // a dolly inside the shot: slide the camera along its line of sight (the view angle and the
    // screen-space shift stay the site's)
    const cam = twin.camera;
    cam.position.sub(inner.lookAt).multiplyScalar(s.dolly).add(inner.lookAt);
    cam.updateMatrixWorld();
    inner.sky.mesh.position.copy(cam.position);
    inner.stars.points.position.copy(cam.position);
  }
  if (s.tilt) {
    // a tilt about the look-at point: the camera sinks below its line of sight and looks up by the same
    // angle, so the look-at point keeps its place on screen (projection shift included) and the planet,
    // far behind it, drops in frame
    const cam = twin.camera;
    const axis = tiltAxis.set(1, 0, 0).applyQuaternion(cam.quaternion);
    tiltQ.setFromAxisAngle(axis, THREE.MathUtils.degToRad(s.tilt));
    cam.position.sub(inner.lookAt).applyQuaternion(tiltQ).add(inner.lookAt);
    cam.quaternion.premultiply(tiltQ);
    cam.updateMatrixWorld();
    inner.sky.mesh.position.copy(cam.position);
    inner.stars.points.position.copy(cam.position);
  }
  if (s.lift || s.shift) {
    // the whole picture rises by s.lift px and moves right by s.shift px: Twin rebuilds the projection
    // every frame, so this never adds up
    const cam = twin.camera;
    const e = cam.projectionMatrix.elements;
    if (s.lift) e[9] -= (2 * s.lift) / H;
    if (s.shift) e[8] -= (2 * s.shift) / W;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  }
  stage.render(frame, time);
  return s;
}

const loader = new THREE.TextureLoader();
const load = (url: string) => new Promise<THREE.Texture>((res, rej) => loader.load(url, res, undefined, rej));

let built = false;
const ready = Promise.all([load('assets/tex/earth-day.webp'), load('assets/tex/earth-clouds.webp')]).then(([day, clouds]) => {
  twin.setEarthTextures(day, clouds);
  stage.renderer.initTexture(day);
  stage.renderer.initTexture(clouds);
  stage.renderer.compile(twin.scene, twin.camera);
  built = true;
  renderAt(0);
});
window.__hf = window.__hf ?? {};
window.__hf.buildReady = window.__hf.buildReady ?? {};
window.__hf.buildReady.scene = ready;

window.addEventListener('hf-seek', (e: Event) => {
  const d = (e as CustomEvent<{ time: number; waitUntil?: (p: Promise<unknown>) => void }>).detail;
  if (built) renderAt(d.time);
  else {
    const p = ready.then(() => void renderAt(d.time));
    d.waitUntil?.(p);
  }
});

/** QA handle: the subject's screen boxes and the planet's disc at film time t (CSS px at 1920 × 1080). */
window.__film = {
  ready,
  renderAt,
  /** QA only: the Twin and the Stage, to read their state when a frame looks wrong */
  twin,
  stage,
  probe: async (t: number) => {
    await ready;
    const s = renderAt(t);
    return { t, f: s.f, rects: twin.subjectRects(W, H), globe: twin.projectGlobe(W, H) };
  },
};
