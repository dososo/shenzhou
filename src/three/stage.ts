import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * Film finish after tone mapping: vignette + fine animated grain (display space). The grain hash takes
 * small inputs only (the pixel, and the frame count wrapped to 0–63): the old one multiplied the
 * running frame count by 17 and the pixel by ~440 before a fract, which in 32-bit float kept no
 * fraction to speak of after a minute on the page, so the grain froze into rows (A-32: scanlines over
 * the re-entry glow, whose grain is the strongest).
 */
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.2 },
    uGrain: { value: 0.025 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
      c.rgb *= 1.0 - uVignette * smoothstep(0.35, 1.25, length(d));
      float fr = mod(floor(uTime * 24.0), 64.0);
      float g = hash(floor(vUv * uRes) + vec2(fr * 97.0, fr * 57.0)) - 0.5;
      c.rgb += g * uGrain;
      gl_FragColor = c;
    }`,
};

/**
 * NaN / Inf guard between the scene render and the bloom. At some camera positions the HDR scene render
 * writes NaN or Inf texels (which mesh does it was not isolated); UnrealBloomPass then blurs them into a
 * black hole over the planet. The film met one at 6.9 s (docs/verification/deploy/VERIFICATION_REPORT.md);
 * the site draws the same scenes through this Stage. Zeroing those texels and clamping below the half-float
 * maximum (65504) keeps the bloom finite; one black texel does not show. The film's v1.0.1 inserted this very
 * shader at this place in its own copy of the chain; it now relies on this one.
 */
const SanitizeShader = {
  name: 'Sanitize',
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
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

export interface Frame {
  scene: THREE.Scene;
  camera: THREE.Camera;
  bloom: number;
  vignette: number;
  grain: number;
  exposure: number;
}

/**
 * One fixed full-screen WebGL canvas for the whole page. High quality renders through an
 * MSAA HDR composer (NaN guard → bloom → tone mapping → film finish); low quality renders directly.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly high: boolean;
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private finishPass: ShaderPass | null = null;
  private w = 1;
  private h = 1;

  constructor(readonly canvas: HTMLCanvasElement, opts: { high: boolean }) {
    this.high = opts.high;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !opts.high,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.high ? 1.75 : 1.5));
    if (opts.high) {
      const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
      // threshold above lit white blankets (≈0.7): only the sun, plasma, orbit heads and metal glints bloom
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.55, 1.2);
      this.finishPass = new ShaderPass(FinishShader);
      this.composer.addPass(this.renderPass);
      this.composer.addPass(new ShaderPass(SanitizeShader)); // before the bloom can spread a bad texel
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.composer.addPass(this.finishPass);
    }
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      const pr = this.renderer.getPixelRatio();
      this.finishPass!.uniforms.uRes.value.set(w * pr, h * pr);
    }
  }

  get size() {
    return { w: this.w, h: this.h };
  }

  render(f: Frame, time: number) {
    this.renderer.toneMappingExposure = f.exposure;
    if (!this.composer) {
      this.renderer.render(f.scene, f.camera);
      return;
    }
    this.renderPass!.scene = f.scene;
    this.renderPass!.camera = f.camera;
    this.bloomPass!.enabled = f.bloom > 0.01;
    this.bloomPass!.strength = f.bloom;
    const fin = this.finishPass!.uniforms;
    fin.uTime.value = time;
    fin.uVignette.value = f.vignette;
    fin.uGrain.value = f.grain;
    this.composer.render();
  }
}
