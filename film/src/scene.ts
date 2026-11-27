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
import { flights } from './copy';
import { DURATION, shotAt } from './timeline';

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
  ship: { om: { overlays: THREE.Material[] } };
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
twin.reduced = true;
twin.intro = 1;
twin.resize(W, H, PR, 16);

const tiltAxis = new THREE.Vector3();
const tiltQ = new THREE.Quaternion();

function renderAt(t: number) {
  const time = Math.min(Math.max(t, 0), DURATION);
  const s = shotAt(time);
  inner.sway = s.sway;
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
