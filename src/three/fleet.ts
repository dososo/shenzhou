import * as THREE from 'three';
import { FLEET, clamp01, smooth } from './twin-keys';

/**
 * The fleet chapter: one orbit ring per mission around the planet (schematic: 42° inclination,
 * ascending nodes spread evenly, ~395 km altitude). The current mission draws itself as a comet
 * trail behind a moving head; earlier missions stay as faint rings. On the title beat all 24 rings show
 * faintly (the legend under the title names them), and make way just before the first flight draws
 * itself. Lives in the planet's local
 * frame (Y = north pole, X = 0° longitude, −Z = 90°E) so it turns with the globe.
 */

const SEG = 512;
const INCL = THREE.MathUtils.degToRad(42);

const VERT = /* glsl */ `
  attribute float aT;
  varying float vT;
  void main() {
    vT = aT;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uDraw; uniform float uHead;
  uniform float uTail; uniform float uBase;
  varying float vT;
  void main() {
    float d = fract(uHead - vT + 1.0);       // distance behind the head along the ring
    if (d > uDraw) discard;
    float tail = exp(-d / max(uTail, 1e-3));
    float a = uAlpha * (uBase + (1.0 - uBase) * tail);
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export interface FleetMission {
  crewed: boolean;
}

export interface Fleet {
  group: THREE.Group;
  /** vis: layer opacity; m: mission-space position (FLEET); time: seconds */
  set(vis: number, m: number, time: number): void;
  /** world position of the current head (for HUD anchoring); false when hidden */
  head(out: THREE.Vector3): boolean;
}

/** Point on ring k at parameter t (0…1), prograde (eastward). */
function ringPoint(basis: THREE.Matrix4, r: number, t: number, out: THREE.Vector3) {
  const a = t * Math.PI * 2;
  return out.set(Math.cos(a) * r, 0, -Math.sin(a) * r).applyMatrix4(basis);
}

export function buildFleet(radius: number, missions: FleetMission[], dot: THREE.Texture): Fleet {
  const group = new THREE.Group();
  group.name = 'Fleet';
  const r = radius * 1.062;
  const red = new THREE.Color(0xe0412c);
  const white = new THREE.Color(0xf0ebe1);

  const rings = missions.map((m, k) => {
    // ascending nodes spread over 360° so the 24 rings weave an even band (schematic, not real RAAN)
    const node = THREE.MathUtils.degToRad(-30 + k * (360 / missions.length));
    const basis = new THREE.Matrix4().makeRotationY(node).multiply(new THREE.Matrix4().makeRotationX(INCL));
    const pos = new Float32Array((SEG + 1) * 3);
    const t = new Float32Array(SEG + 1);
    const v = new THREE.Vector3();
    for (let i = 0; i <= SEG; i++) {
      ringPoint(basis, r, i / SEG, v);
      pos.set([v.x, v.y, v.z], i * 3);
      t[i] = i / SEG;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(t, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: (m.crewed ? red : white).clone() },
        uAlpha: { value: 0 },
        uDraw: { value: 0 },
        uHead: { value: 0 },
        uTail: { value: 0.1 },
        uBase: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 2;
    group.add(line);
    return { basis, mat, line, crewed: m.crewed, phase: (k * 0.37) % 1 };
  });

  // heads: one point per ring, colour-scaled for intensity (additive)
  const headPos = new Float32Array(missions.length * 3);
  const headCol = new Float32Array(missions.length * 3);
  const headGeo = new THREE.BufferGeometry();
  headGeo.setAttribute('position', new THREE.BufferAttribute(headPos, 3));
  headGeo.setAttribute('color', new THREE.BufferAttribute(headCol, 3));
  const headMat = new THREE.PointsMaterial({
    size: 9,
    sizeAttenuation: false,
    map: dot,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const heads = new THREE.Points(headGeo, headMat);
  heads.frustumCulled = false;
  heads.renderOrder = 3;
  group.add(heads);

  // launch site marker (Jiuquan, ≈ 40.96°N 100.29°E) with a pulse ring on each launch
  const lat = THREE.MathUtils.degToRad(40.96);
  const lon = THREE.MathUtils.degToRad(100.29);
  const site = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon));
  const siteGeo = new THREE.BufferGeometry().setFromPoints([site.clone().multiplyScalar(radius * 1.003)]);
  const siteMat = new THREE.PointsMaterial({ size: 6, sizeAttenuation: false, map: dot, color: 0xff5a3c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sitePt = new THREE.Points(siteGeo, siteMat);
  sitePt.frustumCulled = false;
  group.add(sitePt);
  const pulsePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    pulsePts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
  }
  const pulseMat = new THREE.LineBasicMaterial({ color: 0xff6a4a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const pulse = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pulsePts), pulseMat);
  pulse.position.copy(site).multiplyScalar(radius * 1.004);
  pulse.lookAt(site.clone().multiplyScalar(radius * 2));
  pulse.frustumCulled = false;
  group.add(pulse);

  const tmp = new THREE.Vector3();
  let current = -1;
  let curHead = 0;
  let visible = false;

  return {
    group,
    set(vis: number, m: number, time: number) {
      visible = vis > 0.002;
      group.visible = visible;
      if (!visible) return;
      const idx = m < 0 ? -1 : Math.min(FLEET.count, Math.floor(m));
      const local = m - Math.floor(m);
      const outro = smooth(clamp01((m - FLEET.count) / 0.8));
      // title beat (m < 0): the whole set, gone by the time the first flight starts (m = 0)
      const preview = idx < 0 ? smooth(clamp01((-m - 0.05) / 0.4)) : 0;
      current = idx < FLEET.count ? idx : -1;
      rings.forEach((ring, k) => {
        const u = ring.mat.uniforms;
        const past = k < idx;
        const isCur = k === idx;
        let draw = 0;
        let alpha = 0;
        let head = ring.phase + time * 0.012;
        let tail = 1;
        let base = 1;
        if (past) {
          draw = 1;
          alpha = (ring.crewed ? 0.3 : 0.16) + outro * (ring.crewed ? 0.25 : 0.2);
          tail = 0.35;
          base = 0.55;
        } else if (isCur) {
          draw = smooth(clamp01(local / 0.42));
          alpha = 1;
          head = ring.phase + local * 0.9 + time * 0.02;
          tail = 0.09;
          base = 0.32;
          curHead = head;
        } else if (preview > 0) {
          draw = 1;
          alpha = (ring.crewed ? 0.22 : 0.12) * preview;
        }
        u.uDraw.value = draw;
        u.uAlpha.value = alpha * vis;
        u.uHead.value = head;
        u.uTail.value = tail;
        u.uBase.value = base;
        ring.line.visible = draw > 0.001 && alpha * vis > 0.002;
        // head point
        const glow = isCur ? 1 : past ? outro * 0.75 : 0;
        ringPoint(ring.basis, r, head, tmp);
        headPos.set([tmp.x, tmp.y, tmp.z], k * 3);
        const c = ring.crewed ? red : white;
        const g = glow * vis * (isCur ? 2.2 : 1);
        headCol.set([c.r * g, c.g * g, c.b * g], k * 3);
      });
      headGeo.attributes.position.needsUpdate = true;
      headGeo.attributes.color.needsUpdate = true;
      // launch pulse in the first part of each mission
      const p = idx >= 0 && idx < FLEET.count ? clamp01(local / 0.5) : 1;
      siteMat.opacity = vis * (idx >= 0 ? 1 : 0.6);
      pulseMat.opacity = vis * (1 - p) * 0.9;
      const s = radius * (0.01 + p * 0.07);
      pulse.scale.setScalar(s);
    },
    head(out: THREE.Vector3) {
      if (!visible || current < 0) return false;
      ringPoint(rings[current].basis, r, curHead, out);
      out.applyMatrix4(group.matrixWorld);
      return true;
    },
  };
}
