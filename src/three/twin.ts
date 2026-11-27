import * as THREE from 'three';
import { buildShenzhou, type Shenzhou } from './shenzhou';
import { buildEarth, buildStars, type Earth } from './earth';
import { buildChute } from './chute';
import { buildFleet, type Fleet, type FleetMission } from './fleet';
import { dotSprite } from './textures';
import type { Frame } from './stage';

import { MOODS, MOOD_NAMES, TWIN_KEYS, FLEET, sampleKeys, atKey, eraOfMission, smooth, clamp01, lerp, fleetM, shortness, compactness, tabletness, type Mood, type TwinCam } from './twin-keys';
export { TWIN_KEYS, sampleKeys } from './twin-keys';

/* ------------------------------------------------------------- helpers */

function mixHex(weights: Record<string, number>, pick: (m: Mood) => number, out: THREE.Color) {
  // mix in sRGB so transitions read evenly
  let r = 0;
  let g = 0;
  let b = 0;
  for (const name of MOOD_NAMES) {
    const w = weights[name];
    if (!w) continue;
    const hex = pick(MOODS[name]);
    r += (((hex >> 16) & 255) / 255) * w;
    g += (((hex >> 8) & 255) / 255) * w;
    b += ((hex & 255) / 255) * w;
  }
  return out.setRGB(r, g, b, THREE.SRGBColorSpace);
}
function mixNum(weights: Record<string, number>, pick: (m: Mood) => number) {
  let v = 0;
  for (const name of MOOD_NAMES) v += (weights[name] ?? 0) * pick(MOODS[name]);
  return v;
}

const ENV_VERT = /* glsl */ `
  varying vec3 vD;
  void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** A one-mesh scene for PMREM: a sky sphere painted by `frag` (linear radiance, world directions in vD). */
function envScene(frag: string, uniforms: Record<string, THREE.IUniform> = {}) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms, vertexShader: ENV_VERT, fragmentShader: frag });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 96, 48), mat));
  return scene;
}

/**
 * Light the craft receives in orbit: black sky above, the sunlit planet filling the sky below the
 * horizon (about 18° down at this altitude), and the thin bright limb along it. Reflected in the
 * silver capsule this gives the blue lower half and the bright line seen in the docking feeds.
 */
const SPACE_ENV = /* glsl */ `
  varying vec3 vD;
  void main() {
    vec3 d = normalize(vD);
    float h = d.y + 0.31;                       // < 0 below the horizon
    float below = smoothstep(0.012, -0.012, h);
    vec3 planet = mix(vec3(0.3, 0.42, 0.62), vec3(0.12, 0.2, 0.36), smoothstep(-0.05, -0.6, h));
    vec3 c = planet * below;
    c += vec3(0.42, 0.66, 1.0) * exp(-abs(h) * 48.0) * 0.9; // limb
    gl_FragColor = vec4(c, 1.0);
  }`;

/** Light on the landing day: clear blue sky (#2453ad overhead, pale toward the horizon) over the grey-brown Gobi. */
const LAND_ENV = /* glsl */ `
  uniform vec3 uSun;
  varying vec3 vD;
  void main() {
    vec3 d = normalize(vD);
    vec3 zen = vec3(0.018, 0.087, 0.42);
    vec3 hor = vec3(0.31, 0.5, 0.92);
    vec3 sky = mix(hor, zen, smoothstep(0.0, 0.6, d.y)) * 1.6;
    sky += vec3(1.0, 0.95, 0.85) * pow(max(dot(d, uSun), 0.0), 24.0) * 2.5; // bright sky around the sun
    vec3 ground = vec3(0.168, 0.147, 0.138) * 0.9;
    vec3 c = mix(ground, sky, smoothstep(-0.02, 0.02, d.y));
    gl_FragColor = vec4(c, 1.0);
  }`;

/** Gradient sky that follows the camera, with an optional low sun (disc + glow + horizon haze). */
function skyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color() },
      uHor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 0.1, -1) },
      uSunCol: { value: new THREE.Color(1, 0.78, 0.55) },
      uSun: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSun;
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        float y = d.y;
        vec3 c = mix(uHor, uTop, smoothstep(-0.04, 0.42, y));
        c = mix(c, uHor * 0.82, smoothstep(0.0, -0.6, y));
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        vec3 sun = uSunCol * (pow(s, 1800.0) * 26.0 + pow(s, 90.0) * 1.1 + pow(s, 10.0) * 0.32);
        // warm band along the horizon on the sun side
        float band = exp(-abs(y) * 16.0) * pow(s, 3.0) * 0.5;
        c += (sun + uSunCol * band) * uSun;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(2500, 64, 32), mat);
  m.frustumCulled = false;
  m.renderOrder = -2;
  return { mesh: m, mat };
}

/** The Gobi far below the descending capsule (grey-brown #726b68 sampled from landing-site photos), hazing into the horizon. */
function groundPlane() {
  const mat = new THREE.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    uniforms: { uHor: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() }, uVis: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHor; uniform vec3 uSunDir; uniform float uVis;
      varying vec3 vW;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 v = vW - cameraPosition;
        float d = length(v);
        float n = noise(vW.xz * 0.004) * 0.6 + noise(vW.xz * 0.019) * 0.4;
        vec3 gobi = vec3(0.168, 0.147, 0.138) * (0.72 + 0.5 * n);
        float sunSide = pow(max(dot(normalize(vec3(v.x, 0.0, v.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0), 4.0);
        vec3 haze = uHor * (0.85 + 0.2 * sunSide);
        float f = 1.0 - exp(-d / 3200.0);
        // the disc ends 4–5° under the horizon: its outer ring fades into the sky there, or the haze
        // (a little darker than the sky) stops on a hard line across the screen (A-15)
        float rim = 1.0 - smoothstep(4200.0, 8800.0, length(vW.xz));
        gl_FragColor = vec4(mix(gobi, haze, f), uVis * rim);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.CircleGeometry(9000, 96), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = -700;
  m.frustumCulled = false;
  m.renderOrder = -1;
  return { mesh: m, mat };
}

/** Thin technical guide ring around the craft (engineering chapters). */
function guideRings() {
  const group = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0xc9ced3, transparent: true, opacity: 0, depthWrite: false });
  const tickMat = mat.clone();
  const R = 11.5;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 256; i++) {
    const a = (i / 256) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R));
  }
  const big = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
  const ticks: number[] = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const l = i % 6 === 0 ? 0.55 : 0.22;
    ticks.push(Math.cos(a) * R, 0, Math.sin(a) * R, Math.cos(a) * (R - l), 0, Math.sin(a) * (R - l));
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
  const flat = new THREE.Group();
  flat.add(big, new THREE.LineSegments(tg, tickMat));
  flat.position.y = -2.6;
  group.add(flat);
  return {
    group,
    flat,
    set(t: number) {
      group.visible = t > 0.002;
      mat.opacity = 0.16 * t;
      tickMat.opacity = 0.28 * t;
    },
  };
}

/** Line buffer for the blueprint drawings: position, a facing normal, a draw-on order and a fade per vertex. */
class Lines {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly d: number[] = [];
  readonly f: number[] = [];
  seg(a: THREE.Vector3, b: THREE.Vector3, na: THREE.Vector3, nb: THREE.Vector3, da: number, db: number, fa = 1, fb = 1) {
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z);
    this.n.push(na.x, na.y, na.z, nb.x, nb.y, nb.z);
    this.d.push(da, db);
    this.f.push(fa, fb);
  }
  build(mat: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('aN', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aDraw', new THREE.Float32BufferAttribute(this.d, 1));
    g.setAttribute('aFade', new THREE.Float32BufferAttribute(this.f, 1));
    const seg = new THREE.LineSegments(g, mat);
    seg.renderOrder = 2;
    return seg;
  }
}

/**
 * Blueprint lines: the side facing the camera solid, the far side faint (so the sphere reads as a
 * volume, not a tangle), drawn on in the order of `aDraw` as `uDraw` rises.
 */
function blueprintMaterial(color: number, opacity: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uDraw: { value: 0 }, uMax: { value: opacity } },
    vertexShader: /* glsl */ `
      attribute vec3 aN; attribute float aDraw; attribute float aFade;
      varying float vFace; varying float vDraw; varying float vFade;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFace = dot(normalize(normalMatrix * aN), normalize(-mv.xyz));
        vDraw = aDraw;
        vFade = aFade;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uDraw; uniform float uMax;
      varying float vFace; varying float vDraw; varying float vFade;
      void main() {
        if (vDraw > uDraw) discard;
        float a = mix(0.2, 1.0, smoothstep(-0.1, 0.25, vFace)) * vFade * uOpacity * uMax;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Dashes along +X from 0 to 1 (scaled to the gap), drifting toward the station. */
function corridorMaterial(color: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uLen: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vT;
      void main() { vT = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uLen; uniform float uTime;
      varying float vT;
      void main() {
        float d = vT * uLen - uTime * 0.35;
        if (fract(d / 0.24) > 0.5) discard;
        float ends = smoothstep(0.0, 0.25, vT * uLen) * smoothstep(0.0, 0.25, (1.0 - vT) * uLen);
        gl_FragColor = vec4(uColor, uOpacity * ends);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * The station end the craft docks to (schematic): the passive half of the androgynous docking
 * mechanism as solid parts (guide ring, three petals turned 60° to interleave with the craft's,
 * collar and base ring), and the node module behind it drawn as a blueprint — the ≈2.9 m sphere in
 * parallels and meridians around the docking axis, the radial port below, the two lateral ports
 * with the laboratory modules continuing out of frame, and the core module continuing aft.
 * Local frame: +X away from the craft, the contact plane at x ≈ 0.
 */
function dockingTarget() {
  const R = 1.45;
  const C = new THREE.Vector3(1.96, 0, 0);
  const RC = 0.72; // port collar radius
  const capPort = Math.asin(RC / R) + 0.05; // angular radius kept clear around a port
  const AFT_R = 1.0;
  const capAft = Math.asin(AFT_R / R);
  const ports = [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
  const aft = new THREE.Vector3(1, 0, 0);
  const XMAX = 8;
  const order = (x: number) => clamp01((x - 0.2) / (XMAX - 0.2));
  const node = new Lines();
  const bright = new Lines();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const na = new THREE.Vector3();
  const nb = new THREE.Vector3();
  const clear = (dir: THREE.Vector3) => ports.every((p) => dir.angleTo(p) > capPort) && dir.angleTo(aft) > capAft;
  const onSphere = (theta: number, alpha: number, out: THREE.Vector3, n: THREE.Vector3) => {
    n.set(Math.cos(theta), Math.sin(theta) * Math.cos(alpha), Math.sin(theta) * Math.sin(alpha));
    return out.copy(C).addScaledVector(n, R);
  };
  // parallels around the docking axis (θ from +X)
  for (let deg = 50; deg <= 145; deg += 9.5) {
    const th = THREE.MathUtils.degToRad(deg);
    const n = 144;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      onSphere(th, a0, a, na);
      onSphere(th, a1, b, nb);
      if (!clear(na) || !clear(nb)) continue;
      node.seg(a, b, na, nb, order(a.x) + 0.12 * (i / n), order(b.x) + 0.12 * ((i + 1) / n));
    }
  }
  // meridians
  for (let k = 0; k < 12; k++) {
    const al = (k / 12) * Math.PI * 2;
    const n = 72;
    for (let i = 0; i < n; i++) {
      const t0 = capAft + (i / n) * (Math.PI - capAft - capPort);
      const t1 = capAft + ((i + 1) / n) * (Math.PI - capAft - capPort);
      onSphere(t0, al, a, na);
      onSphere(t1, al, b, nb);
      if (!clear(na) || !clear(nb)) continue;
      node.seg(a, b, na, nb, order(a.x), order(b.x));
    }
  }
  // a ring of radius r around axis u at distance s from the centre, with optional fade
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const basis = (u: THREE.Vector3) => {
    e1.set(u.y !== 0 ? 1 : 0, u.y !== 0 ? 0 : 1, 0);
    e2.crossVectors(u, e1).normalize();
    e1.crossVectors(e2, u).normalize();
  };
  const ring = (L: Lines, u: THREE.Vector3, s: number, r: number, fade = 1, n = 96) => {
    basis(u);
    for (let i = 0; i < n; i++) {
      const b0 = (i / n) * Math.PI * 2;
      const b1 = ((i + 1) / n) * Math.PI * 2;
      na.copy(e1).multiplyScalar(Math.cos(b0)).addScaledVector(e2, Math.sin(b0));
      nb.copy(e1).multiplyScalar(Math.cos(b1)).addScaledVector(e2, Math.sin(b1));
      a.copy(C).addScaledVector(u, s).addScaledVector(na, r);
      b.copy(C).addScaledVector(u, s).addScaledVector(nb, r);
      L.seg(a, b, na, nb, order(a.x) + 0.05, order(b.x) + 0.05, fade, fade);
    }
  };
  // straight lines parallel to axis u at radius r, from s0 to s1, fading from f0 to f1
  const rails = (L: Lines, u: THREE.Vector3, s0: number, s1: number, r: number, count: number, f0 = 1, f1 = 1) => {
    basis(u);
    for (let k = 0; k < count; k++) {
      const be = (k / count) * Math.PI * 2 + Math.PI / count;
      na.copy(e1).multiplyScalar(Math.cos(be)).addScaledVector(e2, Math.sin(be));
      a.copy(C).addScaledVector(u, s0).addScaledVector(na, r);
      b.copy(C).addScaledVector(u, s1).addScaledVector(na, r);
      L.seg(a, b, na, na, order(a.x) + 0.08, order(b.x) + 0.08, f0, f1);
    }
  };
  const sPort = Math.sqrt(R * R - RC * RC);
  // radial port (below, toward the Earth) and the two lateral ports with the laboratory modules attached
  for (const u of ports.slice(1)) {
    ring(bright, u, sPort, RC);
    ring(bright, u, sPort + 0.42, RC);
    rails(bright, u, sPort, sPort + 0.42, RC, 8);
  }
  for (const u of ports.slice(2)) {
    rails(node, u, sPort + 0.42, sPort + 3.2, RC, 8, 1, 0);
    ring(node, u, sPort + 1.1, RC, 0.55);
    ring(node, u, sPort + 1.9, RC, 0.25);
  }
  // aft: the neck into the core module, which continues out of the drawing
  const sAft = Math.sqrt(R * R - AFT_R * AFT_R);
  ring(bright, aft, sAft, AFT_R);
  rails(node, aft, sAft, sAft + 0.5, AFT_R, 12);
  ring(node, aft, sAft + 0.5, AFT_R);
  const CORE_R = 1.4;
  ring(node, aft, sAft + 0.5, CORE_R, 0.9);
  rails(node, aft, sAft + 0.5, sAft + 5.5, CORE_R, 16, 0.9, 0);
  for (let k = 1; k <= 4; k++) ring(node, aft, sAft + 0.5 + k * 1.1, CORE_R, 0.9 * (1 - k / 5));
  // front port: the collar rim where it meets the sphere
  ring(bright, ports[0], sPort, RC);

  const nodeMat = blueprintMaterial(0xc9d2de, 0.5);
  const brightMat = blueprintMaterial(0xdde3ef, 0.8);
  const group = new THREE.Group();
  group.add(node.build(nodeMat), bright.build(brightMat));

  // passive docking mechanism (solid): its guide ring stays retracted on the base ring; the craft's
  // extended ring meets it at the contact plane
  const metal = new THREE.MeshStandardMaterial({ color: 0xb4bcc6, metalness: 0.7, roughness: 0.4, transparent: true, opacity: 0 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.4, roughness: 0.7, transparent: true, opacity: 0 });
  const solid = new THREE.Group();
  const guide = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.036, 12, 96), metal);
  guide.rotation.y = Math.PI / 2;
  guide.position.x = 0.22;
  const base = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.042, 16, 96), metal);
  base.rotation.y = Math.PI / 2;
  base.position.x = 0.3;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.12, 64), metal);
  collar.rotation.z = Math.PI / 2;
  collar.position.x = 0.37;
  const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(RC, RC, C.x - sPort - 0.38, 64, 1, true), dark);
  tunnel.rotation.z = Math.PI / 2;
  tunnel.position.x = (0.38 + C.x - sPort) / 2;
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.43, 48), dark);
  hatch.rotation.y = -Math.PI / 2;
  hatch.position.x = 0.45;
  solid.add(guide, base, collar, tunnel, hatch);
  const petal = new THREE.Shape();
  petal.moveTo(-0.23, 0);
  petal.lineTo(0.23, 0);
  petal.lineTo(0.06, 0.36);
  petal.lineTo(-0.06, 0.36);
  petal.closePath();
  const petalGeo = new THREE.ExtrudeGeometry(petal, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 });
  petalGeo.translate(0, 0, -0.009);
  // shape +X → ring tangent (Z), shape +Y → toward the craft (−X), extrusion → inward; tip leans to the axis
  const qBasis = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0)),
  );
  const qLean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.62);
  for (let k = 0; k < 3; k++) {
    const holder = new THREE.Group();
    holder.position.x = 0.22;
    // the craft's petals sit at k·120° + 30°: these interleave, 60° round
    holder.rotation.x = (k * 2 * Math.PI) / 3 + Math.PI / 2;
    const m = new THREE.Mesh(petalGeo, metal);
    m.quaternion.copy(qLean).multiply(qBasis);
    m.position.set(0, 0.58, 0);
    holder.add(m);
    solid.add(holder);
  }
  group.add(solid);

  // approach corridor: dashes between the two guide rings while the station closes in (in the craft's frame)
  const corridorMat = corridorMaterial(0xdde3ef);
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
  const corridor = new THREE.Line(cg, corridorMat);
  corridor.renderOrder = 2;
  corridor.frustumCulled = false;

  return {
    group,
    corridor,
    /** screen-space subject box for the labels (local frame) */
    bounds: new THREE.Box3(new THREE.Vector3(-0.1, -1.75, -1.75), new THREE.Vector3(C.x + R + 0.5, R + 0.05, 1.75)),
    /** label anchor: the top of the passive guide ring */
    anchor: new THREE.Vector3(0.22, 0.68, 0),
    /** where the group sits on the craft's orbital module when docked: the two guide rings touch */
    docked: 4.8,
    set(t: number, time: number, gap: number) {
      const vis = smooth(clamp01(t * 1.3));
      nodeMat.uniforms.uOpacity.value = vis;
      brightMat.uniforms.uOpacity.value = vis;
      const draw = smooth(clamp01(t * 1.6)) * 1.3;
      nodeMat.uniforms.uDraw.value = draw;
      brightMat.uniforms.uDraw.value = draw;
      const so = smooth(clamp01((t - 0.1) * 2.2));
      metal.opacity = so;
      dark.opacity = so;
      solid.visible = so > 0.002;
      // the corridor shows during the approach and clears as the rings meet
      const c = smooth(clamp01(t * 4)) * (1 - smooth(clamp01((t - 0.82) / 0.15)));
      corridorMat.uniforms.uOpacity.value = 0.55 * c;
      corridorMat.uniforms.uLen.value = Math.max(0.001, gap);
      corridorMat.uniforms.uTime.value = time;
      corridor.scale.x = Math.max(0.001, gap);
      corridor.visible = c > 0.002 && gap > 0.05;
    },
  };
}

/* ----------------------------------------------------------------- Twin */

const FLEET_DIST = 2500;
/** re-entry attitude (rad): flight-path dip below the horizontal, and the capsule's trim angle to the flow */
const DESCENT = 0.22;
const TRIM = 0.3;
/** hero turntable (deg, s): the craft sways between mid ± amp over one period. A full turn swept the near solar wing
 * behind the headline and the lead on desktop for about half of every turn; inside this window it stays clear (scripts/check-spin.mjs). */
const SWAY = { mid: 50, amp: 12, period: 26 };
const FLEET_SHIFT = { sx: 0.32, sy: 0.12 };
/** the fleet's outer radius: orbit shell and limb glow (fleet.ts 400 × 1.062, earth.ts 400 × 1.06) */
const FLEET_SHELL = 425;
/**
 * Fleet camera per era (SZ1–4, 5–7, 8–11, 12–24): the camera closes in a little and swings east as
 * the programme grows, plus a slow drift per mission, so no two missions share a frame.
 * d scales the distance; az/el are degrees.
 */
const ERA_CAM = [
  { d: 1.06, az: -4, el: 1.5 },
  { d: 1.02, az: -1.5, el: 0.5 },
  { d: 0.99, az: 1.5, el: -0.5 },
  { d: 0.96, az: 4, el: -1 },
];
const ERA_DRIFT = 0.3;
const ERA_DMIN = Math.min(...ERA_CAM.map((e) => e.d));
/** Arrival tolerances: the camera counts as settled when every term is under its tolerance. */
const CALM = { dist: 0.07, az: 3.5, el: 2.5, t: 0.025, s: 0.025, fleet: 0.01 };
/** Subject boxes in each module's local frame (m): hulls only, without the solar wings. */
const SUBJECT = {
  om: new THREE.Box3(new THREE.Vector3(1.94, -1.15, -1.15), new THREE.Vector3(5.0, 1.25, 1.15)),
  rc: new THREE.Box3(new THREE.Vector3(-0.5, -1.27, -1.27), new THREE.Vector3(1.92, 1.27, 1.27)),
  sm: new THREE.Box3(new THREE.Vector3(-3.55, -1.45, -1.45), new THREE.Vector3(-0.6, 1.45, 1.45)),
};
export interface ScreenBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** what it is: om, rc, sm (the modules), target (the station, drawn as a see-through wireframe), chute */
  kind?: string;
}
/** Unit vector in the planet's local frame (Y = north pole, X = 0° longitude, −Z = 90°E). */
const latLon = (latDeg: number, lonDeg: number) => {
  const la = THREE.MathUtils.degToRad(latDeg);
  const lo = THREE.MathUtils.degToRad(lonDeg);
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo));
};
/** Exponential zoom: the camera's distance grows geometrically with t. */
const expo = (t: number, F = 110) => (t <= 0 ? 0 : t >= 1 ? 1 : (Math.pow(F, t) - 1) / (F - 1));

export class Twin {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 9000);
  readonly ship: Shenzhou;
  readonly earth: Earth;
  readonly fleet: Fleet;
  private readonly stars = buildStars(4200, 5200);
  private readonly sky = skyDome();
  private readonly ground = groundPlane();
  private readonly guides = guideRings();
  private readonly chute = buildChute();
  private readonly target: ReturnType<typeof dockingTarget>;
  private readonly key = new THREE.DirectionalLight(0xffffff, 2);
  private readonly rim = new THREE.DirectionalLight(0xdfe8ff, 1);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0xaeb6bf, 0.5);
  private readonly fireLight = new THREE.PointLight(0xff7a33, 0, 14, 1.6);
  private readonly lookAt = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  /** toward the key light (the sun) this frame: read again at the end of update, after tmpA is reused */
  private readonly sunDir = new THREE.Vector3();
  private readonly fleetDir = new THREE.Vector3(0.25, 0.62, 0.74).normalize();
  /** planet orientation under the craft (China below) and in the fleet view (China facing the camera, north up) */
  private readonly qHero = new THREE.Quaternion();
  private readonly qFleet = new THREE.Quaternion();
  /** sun direction for the fleet view: from the upper left, a little behind the camera, so the globe is gibbous */
  private readonly fleetSun = new THREE.Vector3();
  private readonly envSpace: THREE.Texture;
  private readonly envLand: THREE.Texture;
  private readonly ghostCol = new THREE.Color().setRGB(0.84, 0.87, 0.9, THREE.SRGBColorSpace);
  private cam = { ...TWIN_KEYS[0].cam };
  private fleetT = 0;
  private readonly era = { d: ERA_CAM[0].d, az: ERA_CAM[0].az, el: ERA_CAM[0].el };
  private readonly tmpC = new THREE.Vector3();
  /** scratch for projectGlobe (the planet's outline) */
  private readonly gN = new THREE.Vector3();
  private readonly gU = new THREE.Vector3();
  private readonly gV = new THREE.Vector3();
  private readonly gP = new THREE.Vector3();
  private readonly chuteBox: THREE.Box3;
  /** the hero turntable's clock (s): runs only while the hero shows */
  private sway = 0;
  private dragAz = 0;
  private dragEl = 0;
  private velAz = 0;
  private portrait = false;
  /** 0 on a tall phone … 1 on a short one: how far the portrait framing leans to the short-phone keys */
  private short = 0;
  /** landscape: 0 at 1920 × 1080 … 1 in a short or 16:10 window, how far the framing leans to the compact keys */
  private compact = 0;
  /** portrait: 0 on a phone … 1 on a 768 px wide tablet */
  private tablet = 0;
  private readonly camGoal = {} as TwinCam;
  /** portrait fleet framing measured by the HUD (see setFleetFit), or null for the default */
  private fleetFit: { rr: number; sy: number } | null = null;
  /** the framing the camera follows: it eases to fleetFit when the fleet phase changes the copy */
  private fleetFitNow: { rr: number; sy: number } | null = null;
  private readonly frame: Frame;
  private readonly anchors: Record<string, THREE.Object3D>;
  state = sampleKeys(0);
  /** how far the camera still is from its key (≤ 1: settled), and the settled flag with hysteresis */
  motion = 0;
  calm = true;
  /** the 3D state rests on a key and the camera has arrived: chapter copy and labels may show */
  holding = true;
  /** mission-space position of the fleet chapter (see FLEET) */
  fleetPos = -1;
  intro = 0; // 0 → 1 after loading: dolly in + wings unfold
  reduced = false;

  constructor(renderer: THREE.WebGLRenderer, missions: FleetMission[]) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const landSun = new THREE.Vector3(...MOODS.dawn.keyDir).normalize();
    this.envSpace = pmrem.fromScene(envScene(SPACE_ENV)).texture;
    this.envLand = pmrem.fromScene(envScene(LAND_ENV, { uSun: { value: landSun } })).texture;
    pmrem.dispose();
    this.scene.environment = this.envSpace;
    this.key.position.set(6, 10, 7);
    this.rim.position.set(-8, 3, -6);
    this.scene.add(this.key, this.rim, this.hemi);

    this.scene.add(this.sky.mesh, this.stars.points, this.ground.mesh);
    this.earth = buildEarth(400);
    this.earth.group.position.set(0, -420, 0);
    // turn the globe so China (≈108°E, 31°N) sits under the craft, in the camera's view
    const want = new THREE.Vector3(-0.07, 1, -0.1).normalize();
    this.qHero.setFromUnitVectors(latLon(31, 108), want);
    this.earth.group.quaternion.copy(this.qHero);
    // fleet view: China (centred a little south, so the orbit band crosses the middle) faces the camera with north up
    {
      const f = this.fleetDir;
      const u = new THREE.Vector3(0, 1, 0).addScaledVector(f, -f.y).normalize();
      const left = new THREE.Vector3().crossVectors(f, u); // the camera looks along −f
      const c = latLon(26, 106);
      const n = new THREE.Vector3(0, 1, 0).addScaledVector(c, -c.y).normalize();
      const local = new THREE.Matrix4().makeBasis(c, n, new THREE.Vector3().crossVectors(c, n));
      const world = new THREE.Matrix4().makeBasis(f, u, left);
      this.qFleet.setFromRotationMatrix(world.multiply(local.transpose()));
      this.fleetSun.copy(f).multiplyScalar(0.55).addScaledVector(left, 0.75).addScaledVector(u, 0.35).normalize();
    }
    this.scene.add(this.earth.group);
    const dot = dotSprite();
    this.fleet = buildFleet(400, missions, dot);
    this.earth.group.add(this.fleet.group);

    this.ship = buildShenzhou({ variant: 'modern', ghostColor: 0xd6dbe0 });
    this.scene.add(this.ship.root);
    this.ship.rc.group.add(this.fireLight);
    this.fireLight.position.set(-2.2, 0, 0);
    this.scene.add(this.guides.group);
    this.target = dockingTarget();
    this.ship.om.group.add(this.target.group, this.target.corridor);
    this.target.corridor.position.x = 4.95;
    const cr = this.chute.radius;
    this.chuteBox = new THREE.Box3(new THREE.Vector3(-cr, this.chute.rimY, -cr), new THREE.Vector3(cr, this.chute.rimY + this.chute.height, cr));
    this.ship.root.add(this.chute.group);
    const mk = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    this.anchors = {
      ...this.ship.anchors,
      target: mk(this.target.group, this.target.anchor.x, this.target.anchor.y, this.target.anchor.z),
      // on the craft root, not the slowly turning canopy: the canopy rim on the landing camera's right
      chute: mk(this.ship.root, 5.95, this.chute.rimY, 13.2),
    };

    this.frame = { scene: this.scene, camera: this.camera, bloom: 0, vignette: 0.2, grain: 0.02, exposure: 1 };
  }

  setEarthTextures(day: THREE.Texture, clouds: THREE.Texture) {
    this.earth.setTextures(day, clouds);
  }

  /** `rem`: the root font size in px (the copy, the ruler and the nav are set in it) */
  resize(w: number, h: number, pixelRatio: number, rem = 16) {
    this.portrait = w / h < 0.8;
    this.short = shortness(w, h);
    this.compact = compactness(w, h, rem);
    this.tablet = tabletness(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 46 : 30;
    this.stars.material.uniforms.uPx.value = pixelRatio;
  }

  /**
   * Portrait fleet framing: the circle (CSS px, centred across the width) the planet and its orbits
   * may fill, clear of the top bar and of the current fleet phase's copy, as measured by the HUD. The
   * camera distance and the vertical shift follow from it. A new phase eases the camera to its circle;
   * `snap` (a new screen size) moves it at once. null restores the default framing.
   */
  setFleetFit(fit: { cy: number; r: number; h: number } | null, snap = false) {
    this.fleetFit = fit && fit.r > 0 && fit.h > 0 ? { rr: fit.r / (fit.h / 2), sy: 1 - (2 * fit.cy) / fit.h } : null;
    if (snap || !this.fleetFit || !this.fleetFitNow) this.fleetFitNow = this.fleetFit && { ...this.fleetFit };
  }

  drag(dx: number, dy: number) {
    this.velAz = -dx * 0.0045;
    this.dragAz += this.velAz;
    this.dragEl = Math.max(-0.45, Math.min(0.55, this.dragEl + dy * 0.003));
  }

  /** `f` is the key position (see progressToF). */
  update(f: number, time: number, dt: number): Frame {
    const s = (this.state = sampleKeys(f));
    const ship = this.ship;
    const k = this.reduced ? 1 : 1 - Math.exp(-dt * 4.2);
    const w = s.mood;

    const intro = smooth(clamp01(this.intro));
    ship.setDeploy(clamp01((this.intro - 0.2) / 0.8));

    /* lighting & atmosphere from the mood mix */
    const skyU = this.sky.mat.uniforms;
    mixHex(w, (m) => m.skyTop, skyU.uTop.value);
    mixHex(w, (m) => m.skyHor, skyU.uHor.value);
    // orbit light until the landing mood takes over; the swap happens while the environment is dipped to zero
    const land = w.dawn ?? 0;
    const env = land >= 0.5 ? this.envLand : this.envSpace;
    if (this.scene.environment !== env) this.scene.environment = env;
    this.scene.environmentIntensity = mixNum(w, (m) => m.env) * clamp01(Math.abs(land - 0.5) * 4);
    this.key.intensity = mixNum(w, (m) => m.key);
    mixHex(w, (m) => m.keyColor, this.key.color);
    const kd = this.sunDir.set(mixNum(w, (m) => m.keyDir[0]), mixNum(w, (m) => m.keyDir[1]), mixNum(w, (m) => m.keyDir[2])).normalize();
    this.key.position.copy(kd).multiplyScalar(20);
    this.rim.intensity = mixNum(w, (m) => m.rim);
    this.hemi.intensity = mixNum(w, (m) => m.hemi);
    mixHex(w, (m) => m.hemiSky, this.hemi.color);
    mixHex(w, (m) => m.hemiGround, this.hemi.groundColor);
    const sunAmt = mixNum(w, (m) => m.sun);
    skyU.uSun.value = sunAmt;
    skyU.uSunDir.value.copy(kd);
    const groundVis = mixNum(w, (m) => m.ground);
    this.ground.mesh.visible = groundVis > 0.002;
    this.ground.mat.uniforms.uVis.value = groundVis;
    this.ground.mat.uniforms.uHor.value.copy(skyU.uHor.value);
    this.ground.mat.uniforms.uSunDir.value.copy(kd);

    /* fleet chapter: the planet with one orbit per mission */
    this.fleetT += (s.fleet - this.fleetT) * k;
    if (Math.abs(this.fleetT - s.fleet) < 1e-4) this.fleetT = s.fleet;
    // the globe turns China toward the camera while the camera pulls out
    const turn = smooth(clamp01((this.fleetT - 0.1) / 0.85));

    const earthVis = mixNum(w, (m) => m.earth);
    this.earth.group.position.y = s.earthY;
    this.earth.group.quaternion.slerpQuaternions(this.qHero, this.qFleet, turn);
    this.earth.uniforms.uFade.value = 1 - earthVis;
    this.earth.uniforms.uBg.value.copy(skyU.uHor.value);
    this.earth.uniforms.uSun.value
      .set(mixNum(w, (m) => m.earthDir[0]), mixNum(w, (m) => m.earthDir[1]), mixNum(w, (m) => m.earthDir[2]))
      .normalize()
      .lerp(this.fleetSun, turn)
      .normalize();
    this.earth.uniforms.uTime.value = time;
    this.earth.group.visible = earthVis > 0.002;
    this.stars.material.uniforms.uFade.value = 1 - mixNum(w, (m) => m.stars);
    this.guides.set(mixNum(w, (m) => m.guides) * (1 - s.fleet));
    this.guides.flat.rotation.y = time * 0.02;
    this.fleetPos = fleetM(s.f);
    this.fleet.set(smooth(clamp01((this.fleetT - 0.55) / 0.4)), this.fleetPos, time);
    const shipVis = this.fleetT < 0.92;
    ship.root.visible = shipVis;

    /* turntable on the hero: a slow sway, never a full turn (SWAY); its middle moves at the old spin's 0.05 rad/s */
    this.sway += dt * s.spin;
    ship.root.rotation.y = s.spin * THREE.MathUtils.degToRad(SWAY.mid + SWAY.amp * Math.sin((this.sway / SWAY.period) * Math.PI * 2));

    /* module transforms */
    ship.om.group.position.x = 2.2 * s.explode + 6.5 * s.omSep;
    ship.om.group.rotation.z = 0.22 * s.omSep;
    ship.om.group.rotation.x = 0.5 * s.omSep;
    // the service module falls away up and back, clear of the copy column
    ship.sm.group.position.x = -2.2 * s.explode - 6.5 * s.smSep;
    ship.sm.group.position.y = 1.5 * s.smSep;
    ship.sm.group.position.z = -2.5 * s.smSep;
    ship.sm.group.rotation.z = -0.2 * s.smSep;
    ship.sm.group.rotation.x = -0.3 * s.smSep;
    ship.setGhost(ship.om, s.ghostOm, s.omVis, this.ghostCol);
    ship.setGhost(ship.sm, s.ghostSm * (1 - s.burn), s.smVis * (1 - smooth(clamp01((s.burn - 0.55) / 0.45))), this.ghostCol);
    if (ship.sm.scatter) ship.sm.scatter.uniforms.uT.value = s.burn;
    ship.setChar(s.char);
    ship.setPlasma(s.plasma, time);
    this.fireLight.intensity = 40 * s.plasma;
    this.target.group.position.x = this.target.docked + (1 - s.target) * 7;
    this.target.group.visible = s.target > 0.002;
    // gap between the craft's guide ring (x 4.95) and the station's (0.22 into the target group)
    this.target.set(s.target, time, this.target.group.position.x + 0.22 - 4.95);

    /* capsule: descending with the heat shield first at a trim angle, then hanging apex-up under the chute.
       The flight path dips below the horizontal (screen-legible, steeper than the real entry angle); the
       shield is tilted further down than the flow, which is what gives a lifting entry its upward lift. */
    const rc = ship.rc.group;
    rc.rotation.z = (DESCENT + TRIM) * s.plasma * (1 - s.hang) + (Math.PI / 2) * s.hang;
    ship.plasmaFlow.rotation.z = -TRIM;
    rc.position.y = Math.sin(time * 31) * 0.012 * s.plasma;
    rc.position.z = Math.cos(time * 23) * 0.012 * s.plasma;
    this.chute.group.rotation.y = time * 0.03;
    this.chute.group.position.y = Math.sin(time * 0.6) * 0.15 * s.chute;

    /* camera: damped toward the sampled key + drag orbit with inertia */
    this.velAz *= Math.exp(-dt * 3);
    this.dragAz += this.velAz;
    this.dragAz *= Math.exp(-dt * 0.5);
    this.dragEl *= Math.exp(-dt * 0.5);
    const c = this.cam;
    let target = s.cam;
    if (this.portrait) {
      target = this.camGoal;
      for (const key of Object.keys(s.pcam) as (keyof TwinCam)[]) target[key] = lerp(lerp(s.pcam[key], s.scam[key], this.short), s.tcam[key], this.tablet);
    } else if (this.compact > 0) {
      target = this.camGoal;
      for (const key of Object.keys(s.cam) as (keyof TwinCam)[]) target[key] = lerp(s.cam[key], s.ccam[key], this.compact);
    }
    const introDist = lerp(3.2, 1, intro);
    // distance damps in log space so long dollies feel even
    c.dist = Math.exp(Math.log(c.dist) + (Math.log(target.dist * introDist) - Math.log(c.dist)) * k);
    c.az += (target.az - c.az) * k;
    c.el += (target.el - c.el) * k;
    c.tx += (target.tx - c.tx) * k;
    c.ty += (target.ty - c.ty) * k;
    c.sx += (target.sx - c.sx) * k;
    c.sy += (target.sy - c.sy) * k;
    const az = THREE.MathUtils.degToRad(c.az) + this.dragAz;
    const el = THREE.MathUtils.degToRad(c.el) + this.dragEl;
    this.lookAt.set(c.tx, c.ty, 0);
    this.camPos.set(
      this.lookAt.x + c.dist * Math.sin(az) * Math.cos(el),
      this.lookAt.y + c.dist * Math.sin(el),
      this.lookAt.z + c.dist * Math.cos(az) * Math.cos(el),
    );
    // portrait fleet framing: eases with the camera when the phase (intro, flights, outro) changes. Not
    // part of the settle test: the phase copy switches on its own, and every circle on the way keeps
    // off it (each phase's circle does, and the move between them is short)
    const ff = this.fleetFit;
    const fn = this.fleetFitNow;
    if (ff && fn) {
      fn.rr += (ff.rr - fn.rr) * k;
      fn.sy += (ff.sy - fn.sy) * k;
    }
    // settled? (the intro dolly is the page's opening move, not a chapter change: its distance is ignored)
    const tol = Math.max(5, target.dist);
    this.motion = Math.max(
      this.intro < 0.999 ? 0 : Math.abs(Math.log(c.dist) - Math.log(target.dist * introDist)) / CALM.dist,
      Math.abs(c.az - target.az) / CALM.az,
      Math.abs(c.el - target.el) / CALM.el,
      Math.abs(c.tx - target.tx) / (CALM.t * tol),
      Math.abs(c.ty - target.ty) / (CALM.t * tol),
      Math.abs(c.sx - target.sx) / CALM.s,
      Math.abs(c.sy - target.sy) / CALM.s,
      Math.abs(this.fleetT - s.fleet) / CALM.fleet,
    );
    this.calm = this.calm ? this.motion < 1.7 : this.motion < 1;
    this.holding = this.calm && atKey(f);

    let sx = c.sx;
    let sy = c.sy;
    const g = expo(this.fleetT);
    if (g > 0) {
      const C = this.earth.group.position;
      // era framing, eased over a couple of seconds; milder on phones
      const mi = this.fleetPos;
      const e = ERA_CAM[eraOfMission(Math.max(0, Math.min(FLEET.count - 1, Math.floor(mi))))];
      const ke = this.reduced ? 1 : 1 - Math.exp(-dt * 1.4);
      this.era.d += (e.d - this.era.d) * ke;
      this.era.az += (e.az - this.era.az) * ke;
      this.era.el += (e.el - this.era.el) * ke;
      const soft = this.portrait ? 0.5 : 1;
      const drift = (Math.max(0, Math.min(FLEET.count, mi)) - FLEET.count / 2) * ERA_DRIFT;
      const up = THREE.Object3D.DEFAULT_UP;
      const dir = this.tmpB.copy(this.fleetDir).applyAxisAngle(up, this.dragAz * 0.6 + THREE.MathUtils.degToRad((this.era.az + drift) * soft));
      dir.applyAxisAngle(this.tmpC.crossVectors(dir, up).normalize(), THREE.MathUtils.degToRad(this.era.el * soft));
      const dScale = 1 + (this.era.d - 1) * soft;
      // portrait: the distance at which the orbit shell fills the circle the HUD measured between the
      // top bar and the copy (the nearest era fills it exactly, the others sit a little farther back)
      const fit = this.portrait ? this.fleetFitNow : null;
      const base = fit
        ? FLEET_SHELL / Math.sin(Math.atan(fit.rr * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) / (1 + (ERA_DMIN - 1) * soft)
        : FLEET_DIST * (this.portrait ? 1.2 : 1);
      const fp = this.tmpA.copy(C).addScaledVector(dir, base * dScale);
      this.camPos.lerp(fp, g);
      this.lookAt.lerp(C, g);
      sx = lerp(sx, this.portrait ? 0 : FLEET_SHIFT.sx, g);
      sy = lerp(sy, this.portrait ? (fit ? fit.sy : 0.56) : FLEET_SHIFT.sy, g);
    }
    this.camera.position.copy(this.camPos);
    this.camera.near = 0.1 + g * 40;
    this.camera.lookAt(this.lookAt);
    this.camera.updateProjectionMatrix();
    // screen-space shift so the subject can sit off-centre without changing the view angle
    this.camera.projectionMatrix.elements[8] -= sx;
    this.camera.projectionMatrix.elements[9] -= sy;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.sky.mesh.position.copy(this.camera.position);
    this.stars.points.position.copy(this.camera.position);
    // the chute's back-lit glow looks from the camera of this frame, placed just above (it used to be
    // set before the camera moved, so it lit the canopy from last frame's camera: one frame late)
    this.chute.set(s.chute, kd, this.camera.position);

    const fr = this.frame;
    fr.bloom = mixNum(w, (m) => m.bloom);
    fr.vignette = mixNum(w, (m) => m.vignette);
    fr.grain = mixNum(w, (m) => m.grain);
    fr.exposure = 1;
    return fr;
  }

  private projectV(v: THREE.Vector3, w: number, h: number) {
    v.project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }

  /** Screen position (CSS px) of a label anchor, or null when hidden / behind the camera. */
  project(name: string, w: number, h: number) {
    const o = this.anchors[name];
    if (!o || !this.ship.root.visible) return null;
    for (let p: THREE.Object3D | null = o.parent; p; p = p.parent) if (!p.visible) return null;
    const v = new THREE.Vector3();
    o.getWorldPosition(v);
    return this.projectV(v, w, h);
  }

  /**
   * Screen boxes (CSS px) of what the camera is looking at: each visible module's hull, the station's
   * docking end and the parachute canopy. Labels prefer to stay off these.
   */
  subjectRects(w: number, h: number): ScreenBox[] {
    const out: ScreenBox[] = [];
    if (!this.ship.root.visible) return out;
    const v = this.tmpC;
    const add = (kind: string, o: THREE.Object3D, box: THREE.Box3) => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(o.matrixWorld).project(this.camera);
        if (v.z > 1 || v.z < -1) return;
        const x = (v.x * 0.5 + 0.5) * w;
        const y = (-v.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      out.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, kind });
    };
    add('om', this.ship.om.group, SUBJECT.om);
    add('rc', this.ship.rc.group, SUBJECT.rc);
    add('sm', this.ship.sm.group, SUBJECT.sm);
    if (this.state.target > 0.05) add('target', this.target.group, this.target.bounds);
    if (this.state.chute > 0.05) add('chute', this.chute.group, this.chuteBox);
    return out;
  }

  /**
   * The planet on screen (CSS px) as a disc, the bright band of the limb glow included, or null when it
   * is not in view. A sphere's outline is the projection of its tangent circle (the ring of points
   * whose sight lines graze it). Only when the planet sits near the middle of the view is that a circle
   * of its angular radius about the projected centre; up close (docking, the separations, re-entry)
   * the centre is far off screen and that circle misses the real horizon by hundreds of pixels. So the
   * disc is the circle fitted (least squares) to the projected tangent circle where it crosses the
   * screen. R 405: the glow's density falls by e every 3 units of height, and text on the band below
   * about 5 units would not reach 4.5:1.
   */
  projectGlobe(w: number, h: number) {
    if (!this.earth.group.visible) return null;
    const C = this.earth.group.position;
    const R = 405;
    const n = this.gN.copy(this.camera.position).sub(C);
    const D = n.length();
    if (D <= R * 1.0005) return null;
    n.divideScalar(D);
    // the tangent circle: centred on the line to the camera, R²/D from C, radius R·√(1 − R²/D²)
    const along = (R * R) / D;
    const rho = R * Math.sqrt(1 - (R / D) ** 2);
    const u = this.gU.set(0, 1, 0);
    if (Math.abs(n.y) > 0.9) u.set(1, 0, 0);
    u.cross(n).normalize();
    const v = this.gV.copy(n).cross(u);
    // its projection near the screen, centred on the screen for a well-conditioned fit
    const N = 120;
    const ox = w / 2;
    const oy = h / 2;
    let m = 0;
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = this.gP.copy(C).addScaledVector(n, along).addScaledVector(u, rho * Math.cos(a)).addScaledVector(v, rho * Math.sin(a));
      const q = this.projectV(p, w, h);
      if (!q || q.x < -w / 2 || q.x > w * 1.5 || q.y < -h / 2 || q.y > h * 1.5) continue;
      const x = q.x - ox;
      const y = q.y - oy;
      const z = x * x + y * y;
      m++;
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
    }
    if (m < 3) {
      // no outline near the screen: the planet fills the view or is out of it (is the centre ahead?)
      const ahead = this.gP.copy(C).sub(this.camera.position).normalize().dot(this.camera.getWorldDirection(this.gU));
      const p = ahead > 0 ? this.projectV(this.gP.copy(C), w, h) : null;
      return p && p.x > 0 && p.x < w && p.y > 0 && p.y < h ? { x: ox, y: oy, r: 10 * (w + h) } : null;
    }
    // Kåsa fit: x² + y² + Dx + Ey + F = 0 in least squares (normal equations, Cramer's rule)
    const a11 = sxx, a12 = sxy, a13 = sx;
    const a22 = syy, a23 = sy, a33 = m;
    const b1 = -sxz, b2 = -syz, b3 = -sz;
    const det = a11 * (a22 * a33 - a23 * a23) - a12 * (a12 * a33 - a23 * a13) + a13 * (a12 * a23 - a22 * a13);
    if (Math.abs(det) < 1e-9) return null;
    const dD = (b1 * (a22 * a33 - a23 * a23) - a12 * (b2 * a33 - a23 * b3) + a13 * (b2 * a23 - a22 * b3)) / det;
    const dE = (a11 * (b2 * a33 - b3 * a23) - b1 * (a12 * a33 - a23 * a13) + a13 * (a12 * b3 - b2 * a13)) / det;
    const dF = (a11 * (a22 * b3 - a23 * b2) - a12 * (a12 * b3 - b2 * a13) + b1 * (a12 * a23 - a22 * a13)) / det;
    const cx = -dD / 2;
    const cy = -dE / 2;
    const r2 = cx * cx + cy * cy - dF;
    if (!(r2 > 0)) return null;
    return { x: cx + ox, y: cy + oy, r: Math.sqrt(r2) };
  }

  /** Screen position of the current mission's orbit head (fleet chapter), or null. */
  projectFleetHead(w: number, h: number) {
    const v = new THREE.Vector3();
    if (!this.fleet.head(v)) return null;
    // hidden behind the planet?
    const C = this.earth.group.position;
    const toCam = this.tmpA.copy(this.camera.position).sub(v);
    const toC = this.tmpB.copy(C).sub(v);
    const along = toC.dot(toCam.normalize());
    if (along > 0 && toC.lengthSq() - along * along < 400 * 400) return null;
    return this.projectV(v, w, h);
  }

  /** Initial camera placement so the first frame is not a jump. */
  snap() {
    const s = sampleKeys(0);
    this.cam = { ...s.cam, dist: s.cam.dist * 3.2 };
  }
}
