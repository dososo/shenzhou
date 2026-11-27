import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mliNormal, solarCells, panelBack, dotSprite, tileNormal, charMask } from './textures';

/**
 * Procedural Shenzhou spacecraft (schematic, not an engineering model).
 * Layout follows the public three-module arrangement: orbital module (front, +X),
 * reentry capsule (middle), service module with two solar wings (rear, -X). Units ≈ metres.
 */

type P = [number, number]; // [radius, x]
const TO_X = new THREE.Matrix4().makeRotationZ(-Math.PI / 2); // lathe +Y → world +X

function lathe(profile: P[], segments = 96): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, x]) => new THREE.Vector2(r, x)),
    segments,
  );
  g.applyMatrix4(TO_X);
  return g;
}

/** Smooth ribs between x0 and x1 on a cylinder of radius r (radiator band). */
function ribs(r: number, x0: number, x1: number, count: number, amp: number): P[] {
  const out: P[] = [];
  const steps = count * 6;
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const x = x0 + (x1 - x0) * s;
    out.push([r + amp * Math.pow(Math.sin(Math.PI * s * count), 2), x]);
  }
  return out;
}

function bellSide(): P[] {
  const out: P[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    out.push([0.47 + 0.79 * Math.pow(Math.cos((t * Math.PI) / 2), 0.85), -0.5 + t * 2.36]);
  }
  return out;
}

export interface Wing {
  root: THREE.Group;
  hinges: THREE.Group[]; // [panel1, panel2, panel3, panel4]
}

export interface ModuleSet {
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  /** always-transparent layers (decals) whose opacity follows the module */
  overlays: THREE.Material[];
  ghost: THREE.Points;
  ghostMat: THREE.PointsMaterial;
  scatter: THREE.ShaderMaterial | null;
}

export interface Shenzhou {
  root: THREE.Group;
  om: ModuleSet;
  rc: ModuleSet;
  sm: ModuleSet;
  wings: Wing[];
  plasma: THREE.Group;
  /** bow shock, wake and sparks: aligned with the airflow rather than the capsule axis (the capsule flies at a trim angle) */
  plasmaFlow: THREE.Group;
  plasmaMats: THREE.ShaderMaterial[];
  sparks: THREE.Points;
  anchors: Record<'om' | 'rc' | 'sm' | 'om_b' | 'rc_b' | 'sm_b' | 'dock' | 'wing', THREE.Object3D>;
  rcMats: { side: THREE.MeshPhysicalMaterial; shield: THREE.MeshStandardMaterial };
  setDeploy(t: number): void;
  /** t: 0 solid → 1 dotted ghost; vis multiplies the dots; dot: dot colour for the current background. */
  setGhost(set: ModuleSet, t: number, vis: number, dot: THREE.Color): void;
  setChar(t: number): void;
  setPlasma(t: number, time: number): void;
}

/**
 * Surface colours (albedo). Sampled tones are in docs/verification/sample/evidence/palette.log:
 * the white blankets photograph at about #dde3ef in sunlight, so the albedo sits a little lower;
 * the descent capsule's bare skin is bright silver metal (#d5ddea, Shenzhou-22 in the assembly
 * hall); after re-entry it is golden brown with black char (#c29a61 / #1d2228, landed capsules).
 */
const WHITE = 0xd9dde3;
const RC_SILVER = 0xd5ddea;
const RC_BURNT = 0x9c7a4c;
const CHAR = 0x121315;

function mliMaterial(normal: THREE.Texture, repeatU: number, repeatV: number) {
  const n = normal.clone();
  n.needsUpdate = true;
  n.repeat.set(repeatU, repeatV);
  return new THREE.MeshStandardMaterial({
    color: WHITE,
    roughness: 0.74,
    metalness: 0,
    normalMap: n,
    normalScale: new THREE.Vector2(0.42, 0.42),
  });
}

/** Black stencilled mission code as on the orbital module's front cone ("SZ-22", "SZ-24" in the live docking feeds). */
function codeDecal(text: string) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = '#141518';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 150px "Helvetica Neue", Helvetica, Arial, sans-serif';
  g.fillText(text, c.width / 2, c.height / 2 + 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function sampleGhost(meshes: THREE.Mesh[], count: number, dot: THREE.Texture, color: number) {
  const positions: number[] = [];
  const tmp = new THREE.Vector3();
  const total = meshes.reduce((a, m) => a + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count), 0);
  for (const m of meshes) {
    const share = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / total;
    const sampler = new MeshSurfaceSampler(m).build();
    m.updateMatrix();
    for (let i = 0; i < Math.round(count * share); i++) {
      sampler.sample(tmp);
      tmp.applyMatrix4(m.matrix);
      positions.push(tmp.x, tmp.y, tmp.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const rand = new Float32Array(positions.length);
  for (let i = 0; i < rand.length; i++) rand[i] = Math.random() * 2 - 1;
  g.setAttribute('aRand', new THREE.Float32BufferAttribute(rand, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.05,
    map: dot,
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
    alphaTest: 0.02,
  });
  const pts = new THREE.Points(g, mat);
  pts.renderOrder = 2;
  return { pts, mat };
}

/** Points that drift apart and fade (burn-up). */
function scatterMaterial(dot: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uMap: { value: dot },
      uT: { value: 0 },
      uSize: { value: 0.06 },
      uScale: { value: 400 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRand;
      uniform float uT; uniform float uSize; uniform float uScale;
      varying float vA;
      void main() {
        vec3 p = position + aRand * uT * (1.5 + 2.5 * abs(aRand.x)) + vec3(uT * 3.0 * (0.6 + 0.4 * aRand.y), 0.0, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uScale / -mv.z * (1.0 + uT * 1.5);
        vA = smoothstep(0.0, 0.08, uT) * (1.0 - smoothstep(0.35, 1.0, uT));
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uT;
      varying float vA;
      void main() {
        float a = texture2D(uMap, gl_PointCoord).a * vA;
        vec3 hot = mix(vec3(1.0, 0.86, 0.6), vec3(1.0, 0.36, 0.1), smoothstep(0.1, 0.7, uT));
        gl_FragColor = vec4(hot * a, a);
      }`,
  });
}

/**
 * Re-entry glow. kind 0 = sheath hugging the heat shield, 1 = bow shock ahead of it,
 * 2 = wake streaming behind. Travel direction is −X (heat shield first). HDR output feeds bloom.
 */
function plasmaMaterial(kind: 0 | 1 | 2): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uTime: { value: 0 }, uKind: { value: kind } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uT; uniform float uTime; uniform float uKind;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      float noise(vec3 p){
        vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      // 0 crimson … 1 white-hot. The cool end is crimson rather than dull orange: dim orange on black reads as brown.
      vec3 heat(float k) {
        vec3 c = mix(vec3(0.72, 0.04, 0.1), vec3(1.0, 0.3, 0.05), smoothstep(0.0, 0.42, k));
        c = mix(c, vec3(1.0, 0.74, 0.36), smoothstep(0.42, 0.78, k));
        return mix(c, vec3(1.0, 0.96, 0.88), smoothstep(0.78, 1.0, k));
      }
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float edge = 1.0 - facing;
        float r = length(vP.yz);
        // streaks flow backwards (+X) and swirl slowly
        vec3 q = vec3(vP.x * 0.9 - uTime * 8.0, atan(vP.z, vP.y) * 2.2, r * 1.5);
        float n = noise(q * vec3(1.0, 1.6, 1.0)) * 0.65 + noise(q * vec3(2.3, 4.0, 2.3) + 7.0) * 0.35;
        float flick = 0.88 + 0.12 * sin(uTime * 37.0 + vP.x * 3.0);
        float a; float k; float hdr;
        if (uKind < 0.5) {            // sheath on the heat shield: white-hot at the stagnation point, orange at the shoulder
          float nose = smoothstep(1.3, 0.0, r);
          float shoulder = smoothstep(0.85, 1.28, r);
          k = 0.6 + 0.4 * nose;
          a = (0.35 + 0.9 * nose + 0.5 * shoulder) * (0.75 + 0.4 * n) * (0.4 + 0.6 * pow(edge, 0.7));
          hdr = 2.8;
        } else if (uKind < 1.5) {     // bow shock: thin luminous shell standing off the shield, limb-bright
          float back = clamp((vP.x + 1.3) / 4.0, 0.0, 1.0);
          k = 0.86 - back * 0.62;
          a = (pow(edge, 2.2) * 1.05 + pow(1.0 - back, 6.0) * 0.32) * pow(1.0 - back, 1.6) * (0.6 + 0.6 * n);
          hdr = 2.6;
        } else {                      // wake: glowing gas column, thickest down the middle, cooling as it trails
          float along = clamp((vP.x - 0.2) / 16.0, 0.0, 1.0);
          float vol = pow(facing, 1.3);
          float streak = smoothstep(0.32, 0.95, n);
          k = 0.92 * pow(1.0 - along, 2.0) + 0.06;
          a = pow(1.0 - along, 1.5) * (0.2 + 1.0 * streak) * (0.15 + 0.85 * vol) * 1.5;
          hdr = 1.4 + 1.6 * pow(1.0 - along, 3.0);
        }
        vec3 c = heat(k) * hdr * flick;
        float alpha = a * uT;
        gl_FragColor = vec4(c * alpha, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function buildShenzhou(opts: { variant?: 'modern' | 'early'; ghostColor?: number } = {}): Shenzhou {
  const variant = opts.variant ?? 'modern';
  const normal = mliNormal(512, 4, 7);
  const dot = dotSprite();
  const cells = solarCells();
  const back = panelBack();

  const root = new THREE.Group();
  root.name = 'Shenzhou';

  const metal = new THREE.MeshStandardMaterial({ color: 0xb8bbbf, metalness: 0.75, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.6, roughness: 0.45 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 1, roughness: 0.32 });
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x34373c, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide });

  // ---------- Service module (rear) ----------
  const smGroup = new THREE.Group();
  smGroup.name = 'ServiceModule';
  const smProfile: P[] = [
    [0.0, -3.4],
    [0.9, -3.42],
    [1.3, -3.47],
    [1.4, -3.5],
    [1.405, -3.4],
    [1.4, -3.3],
    [1.25, -2.92],
    ...ribs(1.25, -2.82, -1.72, 9, 0.035),
    [1.25, -0.72],
    [1.18, -0.645],
    [0.0, -0.6],
  ];
  const smMat = mliMaterial(normal, 4, 2.2);
  const smHull = new THREE.Mesh(lathe(smProfile, 112), smMat);
  smGroup.add(smHull);
  const smMetal = metal.clone();
  const smDark = dark.clone();
  const smGold = gold.clone();
  const smNozzle = nozzleMat.clone();
  // main engines (2×2 cluster)
  const bell = lathe([[0.26, -0.5], [0.22, -0.36], [0.17, -0.2], [0.125, -0.07], [0.1, 0], [0.13, 0.04]], 48);
  for (const [y, z] of [[0.48, 0.48], [-0.48, 0.48], [0.48, -0.48], [-0.48, -0.48]]) {
    const n = new THREE.Mesh(bell, smNozzle);
    n.position.set(-3.41, y, z);
    smGroup.add(n);
  }
  // attitude thruster pods on the skirt
  const pod = new THREE.BoxGeometry(0.22, 0.14, 0.16);
  const podNozzle = new THREE.ConeGeometry(0.04, 0.1, 12, 1, true);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    const p = new THREE.Mesh(pod, smGold);
    p.position.set(-3.15, Math.cos(a) * 1.47, Math.sin(a) * 1.47);
    p.lookAt(new THREE.Vector3(-3.15, Math.cos(a) * 3, Math.sin(a) * 3));
    smGroup.add(p);
    const nz = new THREE.Mesh(podNozzle, smDark);
    nz.position.set(-3.15, Math.cos(a) * 1.58, Math.sin(a) * 1.58);
    nz.lookAt(new THREE.Vector3(-3.15, Math.cos(a) * 3, Math.sin(a) * 3));
    nz.rotateX(Math.PI / 2);
    smGroup.add(nz);
  }
  root.add(smGroup);

  // ---------- Solar wings on the service module ----------
  const wings: Wing[] = [];
  const PANEL_X = 1.9;
  const PANEL_W = 1.6;
  const GAP = 0.05;
  const T = 0.035;
  const panelGeo = new THREE.BoxGeometry(PANEL_X, T, PANEL_W);
  panelGeo.translate(0, 0, PANEL_W / 2);
  const cellMat = new THREE.MeshPhysicalMaterial({ map: cells, metalness: 0.2, roughness: 0.4, clearcoat: 0.55, clearcoatRoughness: 0.2 });
  const backMat = new THREE.MeshStandardMaterial({ map: back, roughness: 0.8 });
  const edgeMat = smMetal;
  const panelMats = [edgeMat, edgeMat, cellMat, backMat, edgeMat, edgeMat];
  for (const side of [1, -1]) {
    const w = new THREE.Group();
    w.name = side > 0 ? 'SolarArray_SM_L' : 'SolarArray_SM_R';
    w.position.set(-1.2, 0, 1.24 * side);
    if (side < 0) w.rotation.y = Math.PI;
    // yoke: two struts
    const strut = new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8);
    strut.rotateX(Math.PI / 2);
    strut.translate(0, 0, 0.21);
    for (const dx of [-0.55, 0.55]) {
      const s = new THREE.Mesh(strut, smMetal);
      s.position.x = dx;
      w.add(s);
    }
    const hinges: THREE.Group[] = [];
    let parent: THREE.Object3D = w;
    for (let k = 0; k < 4; k++) {
      const h = new THREE.Group();
      h.position.z = k === 0 ? 0.42 : PANEL_W + GAP;
      h.position.y = k === 0 ? 0 : (k % 2 === 1 ? 1 : -1) * T * 1.05;
      const panel = new THREE.Mesh(panelGeo, panelMats);
      h.add(panel);
      parent.add(h);
      hinges.push(h);
      parent = h;
    }
    smGroup.add(w);
    wings.push({ root: w, hinges });
  }

  // ---------- Reentry capsule (middle) ----------
  const rcGroup = new THREE.Group();
  rcGroup.name = 'ReentryCapsule';
  const tiles = tileNormal(512, 16, 5);
  tiles.repeat.set(36, 14);
  const rcSideMat = new THREE.MeshPhysicalMaterial({
    color: RC_SILVER,
    metalness: 0.75,
    roughness: 0.38,
    normalMap: tiles,
    normalScale: new THREE.Vector2(0.32, 0.32),
  });
  const rcGeo = lathe([...bellSide(), [0.42, 1.9], [0.0, 1.92]], 112);
  const rcSide = new THREE.Mesh(rcGeo, rcSideMat);
  const scorch = charMask(512, 9);
  scorch.repeat.set(2, 1);
  const charMat = new THREE.MeshStandardMaterial({
    color: CHAR,
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    opacity: 0,
    alphaMap: scorch,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const charLayer = new THREE.Mesh(rcGeo, charMat);
  charLayer.visible = false;
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x5d5a55, metalness: 0.2, roughness: 0.7, emissive: 0xff6a2a, emissiveIntensity: 0 });
  const shield = new THREE.Mesh(lathe([[0.0, -0.745], [0.55, -0.725], [0.95, -0.685], [1.16, -0.625], [1.245, -0.565], [1.262, -0.5]], 112), shieldMat);
  rcGroup.add(rcSide, shield, charLayer);
  // two small windows
  const winGeo = new THREE.CircleGeometry(0.1, 24);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c0f14, metalness: 0.2, roughness: 0.08, clearcoat: 1 });
  for (const a of [0.9, -0.9]) {
    const wmesh = new THREE.Mesh(winGeo, glass);
    const x = 0.55;
    const r = 0.47 + 0.79 * Math.pow(Math.cos((((x + 0.5) / 2.36) * Math.PI) / 2), 0.85) + 0.004;
    wmesh.position.set(x, Math.cos(a) * r, Math.sin(a) * r);
    wmesh.lookAt(new THREE.Vector3(x - 0.35, Math.cos(a) * (r + 1), Math.sin(a) * (r + 1)));
    rcGroup.add(wmesh);
  }
  root.add(rcGroup);

  // ---------- Orbital module (front) ----------
  const omGroup = new THREE.Group();
  omGroup.name = 'OrbitalModule';
  const omMat = mliMaterial(normal, 4, 1.8);
  // a cylinder with a cone at each end (2.25 m across); the front cone carries the docking mechanism
  const omHull = new THREE.Mesh(
    lathe([
      [0.0, 1.94],
      [0.44, 1.94],
      [0.52, 1.98],
      [0.86, 2.14],
      [1.08, 2.3],
      [1.125, 2.4],
      [1.125, 3.98],
      [1.115, 4.1],
      [1.08, 4.22],
      [1.02, 4.33],
      [0.94, 4.43],
      [0.85, 4.5],
      [0.76, 4.55],
      [0.0, 4.56],
    ], 112),
    omMat,
  );
  omGroup.add(omHull);
  const omMetal = metal.clone();
  const omDark = dark.clone();
  const omGold = gold.clone();
  // round side hatch (the extravehicular hatch is a circular opening of about 0.85 m)
  {
    const R = 1.131;
    const phi0 = Math.PI / 2 - 0.15;
    const ring = (rad: number, lift: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const ang = phi0 + (Math.cos(a) * rad) / R;
        pts.push(new THREE.Vector3(3.3 + Math.sin(a) * rad, (R + lift) * Math.cos(ang), (R + lift) * Math.sin(ang)));
      }
      return new THREE.CatmullRomCurve3(pts, true);
    };
    omGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ring(0.47, 0.012), 144, 0.022, 8, true), omMetal));
    omGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ring(0.425, 0.004), 144, 0.009, 6, true), omDark));
    for (const dy of [-0.62, 0.62]) {
      const rail: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const ang = phi0 + (dy * 1.0) / R;
        const lift = 0.06 * Math.sin(t * Math.PI) + 0.02;
        rail.push(new THREE.Vector3(2.95 + t * 0.7, (R + lift) * Math.cos(ang), (R + lift) * Math.sin(ang)));
      }
      omGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rail), 24, 0.014, 6), omGold));
    }
  }
  // gold thruster clusters on the adapter cone
  const nub = new THREE.CylinderGeometry(0.035, 0.05, 0.12, 10);
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2 + Math.PI / 4;
    for (const dx of [-0.05, 0.05]) {
      const n = new THREE.Mesh(nub, omGold);
      n.position.set(2.17 + dx, Math.cos(a) * 0.95, Math.sin(a) * 0.95);
      n.lookAt(new THREE.Vector3(2.17 + dx, Math.cos(a) * 3, Math.sin(a) * 3));
      n.rotateX(Math.PI / 2);
      omGroup.add(n);
    }
  }
  // antennas
  const rod = new THREE.CylinderGeometry(0.012, 0.012, 0.55, 6);
  for (const [x, a] of [[3.9, 2.6], [2.9, -2.2]] as const) {
    const r = new THREE.Mesh(rod, omMetal);
    r.position.set(x, Math.cos(a) * 1.4, Math.sin(a) * 1.4);
    r.lookAt(new THREE.Vector3(x, Math.cos(a) * 5, Math.sin(a) * 5));
    r.rotateX(Math.PI / 2);
    omGroup.add(r);
  }

  const dock = new THREE.Group();
  dock.name = 'DockingMechanism';
  if (variant === 'modern') {
    // active docking mechanism: base ring on the cone, an extended guide ring on six actuators,
    // three guide petals leaning in, the closed hatch at the bottom of the tunnel
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 0.12, 64), omMetal);
    collar.rotation.z = -Math.PI / 2;
    collar.position.x = 4.6;
    const base = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.042, 16, 96), omMetal);
    base.rotation.y = Math.PI / 2;
    base.position.x = 4.67;
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.3, 64, 1, true), omDark);
    tunnel.rotation.z = -Math.PI / 2;
    tunnel.position.x = 4.78;
    const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.43, 48), omDark);
    hatch.rotation.y = Math.PI / 2;
    hatch.position.x = 4.665;
    const guide = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.036, 12, 96), omMetal);
    guide.rotation.y = Math.PI / 2;
    guide.position.x = 4.95;
    dock.add(collar, base, tunnel, hatch, guide);
    const rodGeo = new THREE.CylinderGeometry(0.013, 0.013, 1, 8);
    const a0 = new THREE.Vector3();
    const a1 = new THREE.Vector3();
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      const b = a + (k % 2 ? -0.22 : 0.22); // actuators cross in pairs
      a0.set(4.69, Math.cos(a) * 0.66, Math.sin(a) * 0.66);
      a1.set(4.93, Math.cos(b) * 0.6, Math.sin(b) * 0.6);
      const rod = new THREE.Mesh(rodGeo, omMetal);
      rod.position.copy(a0).add(a1).multiplyScalar(0.5);
      rod.scale.y = a0.distanceTo(a1);
      rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a1.clone().sub(a0).normalize());
      dock.add(rod);
    }
    const petal = new THREE.Shape();
    petal.moveTo(-0.23, 0);
    petal.lineTo(0.23, 0);
    petal.lineTo(0.06, 0.36);
    petal.lineTo(-0.06, 0.36);
    petal.closePath();
    const petalGeo = new THREE.ExtrudeGeometry(petal, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1 });
    petalGeo.translate(0, 0, -0.009);
    // shape +X → ring tangent (Z), shape +Y → forward (X), extrusion → radial (Y); then lean the tip inward
    const qBasis = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)),
    );
    const qLean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.62);
    for (let k = 0; k < 3; k++) {
      const holder = new THREE.Group();
      holder.position.x = 4.95;
      holder.rotation.x = (k * 2 * Math.PI) / 3 + Math.PI / 6;
      const m = new THREE.Mesh(petalGeo, omMetal);
      m.quaternion.copy(qLean).multiply(qBasis);
      m.position.set(0, 0.58, 0);
      holder.add(m);
      dock.add(holder);
    }
    // rendezvous sensors on the top of the front cone (boxes and a lidar barrel, as in the live feeds)
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.24), omMat);
    box.position.set(4.36, 1.08, 0.16);
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.11), omDark);
    cam.position.set(4.4, 0.95, 0.36);
    const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.26, 32), omMetal);
    lidar.rotation.z = -Math.PI / 2;
    lidar.position.set(4.46, 1.05, -0.17);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, 32), omDark);
    lens.rotation.y = Math.PI / 2;
    lens.position.set(4.592, 1.05, -0.17);
    dock.add(box, cam, lidar, lens);
  } else {
    const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 12, 64), omMetal);
    hatchRing.rotation.y = Math.PI / 2;
    hatchRing.position.x = 4.61;
    dock.add(hatchRing);
  }
  omGroup.add(dock);

  // mission code on the front cone, outside the docking ring at about ten o'clock seen from ahead,
  // reading clockwise with the letter tops toward the rim
  const omOverlays: THREE.Material[] = [];
  if (variant === 'modern') {
    const a = THREE.MathUtils.degToRad(60); // from +Y toward +Z; +Z is the left side seen from ahead
    const radial = new THREE.Vector3(0, Math.cos(a), Math.sin(a));
    const nrm = new THREE.Vector3(0.79, 0, 0).addScaledVector(radial, 0.61).normalize();
    const along = new THREE.Vector3(0, Math.sin(a), -Math.cos(a));
    const up = new THREE.Vector3().crossVectors(nrm, along);
    const at = new THREE.Vector3(4.465, 0, 0).addScaledVector(radial, 0.9);
    const orient = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, nrm));
    const decalMat = new THREE.MeshStandardMaterial({
      map: codeDecal('SZ-24'),
      transparent: true,
      roughness: 0.8,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    omGroup.add(new THREE.Mesh(new DecalGeometry(omHull, at, orient, new THREE.Vector3(0.5, 0.15, 0.3)), decalMat));
    omOverlays.push(decalMat);
  }

  // early variant: the orbital module's own pair of solar wings (it stayed in orbit after the landing; Shenzhou-7
  // dropped them). Sized to the official numbers for the crewed configuration (Shenzhou-4, whose technical state
  // matched the crewed craft; docs/verification/film/CRAFT.md, item 2): 12.24 m² for the two wings, about 10.4 m
  // tip to tip. Two panels of 1.6 × 1.9 m per wing give 12.16 m² and 10.42 m, as the film's Shenzhou-5 insert
  // draws them (film/src/scene.ts). Two panels per wing is schematic: no source says how a wing is divided.
  if (variant === 'early') {
    const CHORD = 1.6; // along the craft
    const SPAN = 1.9; // outward, per panel
    const small = new THREE.BoxGeometry(CHORD, T, SPAN);
    small.translate(0, 0, SPAN / 2);
    for (const side of [1, -1]) {
      const g = new THREE.Group();
      g.name = side > 0 ? 'SolarArray_OM_L' : 'SolarArray_OM_R';
      g.position.set(3.4, 0, 1.12 * side);
      if (side < 0) g.rotation.y = Math.PI;
      for (let k = 0; k < 2; k++) {
        const m = new THREE.Mesh(small, panelMats);
        m.position.z = 0.25 + k * (SPAN + 0.04); // tip at 1.12 + 0.25 + 2 × 1.9 + 0.04 = 5.21 m from the axis
        g.add(m);
      }
      omGroup.add(g);
    }
  }
  root.add(omGroup);

  // ---------- Ghost point clouds ----------
  const ghostColor = opts.ghostColor ?? 0x1f242a;
  const omG = sampleGhost([omHull], 2600, dot, ghostColor);
  omGroup.add(omG.pts);
  const smG = sampleGhost([smHull], 3000, dot, ghostColor);
  smGroup.add(smG.pts);
  const rcG = sampleGhost([rcSide, shield], 1800, dot, ghostColor);
  rcGroup.add(rcG.pts);
  // burn-up sparks for the service module
  const smScatter = scatterMaterial(dot);
  const smBurn = new THREE.Points(smG.pts.geometry, smScatter);
  smBurn.renderOrder = 3;
  smGroup.add(smBurn);

  // ---------- Re-entry plasma (attached to the capsule) ----------
  const plasma = new THREE.Group();
  plasma.name = 'Plasma';
  const shellMat = plasmaMaterial(0);
  const bowMat = plasmaMaterial(1);
  const wakeMat = plasmaMaterial(2);
  const shell = new THREE.Mesh(lathe([[0.0, -0.81], [0.6, -0.79], [1.0, -0.735], [1.24, -0.655], [1.33, -0.53], [1.3, -0.3], [1.18, 0.1]], 96), shellMat);
  const bowProfile: P[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    bowProfile.push([0.05 + 1.95 * Math.pow(t, 0.62), -1.28 + 4.2 * t * t]);
  }
  const bow = new THREE.Mesh(lathe(bowProfile, 96), bowMat);
  // wake: the shear layer leaves the shoulder, swells, necks down behind the capsule, then trails thin
  const wakeProfile: P[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const r = 0.18 + 1.07 * Math.pow(1 - t, 2.2) + 0.4 * Math.sin(Math.PI * Math.min(1, t * 4)) * (1 - t);
    wakeProfile.push([r, 0.2 + 16 * t]);
  }
  // far wall only: the near wall would veil the capsule's afterbody; the far wall glows around and behind it
  wakeMat.side = THREE.BackSide;
  const wake = new THREE.Mesh(lathe(wakeProfile, 96), wakeMat);
  const flow = new THREE.Group();
  flow.name = 'PlasmaFlow';
  flow.add(bow, wake);
  plasma.add(shell, flow);
  // trailing sparks (ablation debris shed at the shoulder)
  const sparkCount = 1400;
  const sp = new Float32Array(sparkCount * 3);
  const sr = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    sp[i * 3] = -0.15;
    sp[i * 3 + 1] = Math.cos(a) * 1.35;
    sp[i * 3 + 2] = Math.sin(a) * 1.35;
    sr[i * 3] = Math.random();
    sr[i * 3 + 1] = Math.random();
    sr[i * 3 + 2] = a;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sparkGeo.setAttribute('aRand', new THREE.Float32BufferAttribute(sr, 3));
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uMap: { value: dot }, uT: { value: 0 }, uTime: { value: 0 }, uScale: { value: 400 } },
    vertexShader: /* glsl */ `
      attribute vec3 aRand; uniform float uTime; uniform float uScale;
      varying float vLife;
      void main() {
        float life = fract(aRand.x + uTime * (0.45 + aRand.y * 0.6));
        // pulled in toward the wake axis as they trail, like the neck of the wake
        float r = 1.35 + life * (0.5 + aRand.y * 0.9) - life * life * (1.0 + 0.6 * aRand.y);
        // shed behind the shoulder in the flow frame (never ahead of the capsule)
        vec3 p = vec3(-0.15 + life * (5.0 + aRand.y * 9.0), cos(aRand.z) * r, sin(aRand.z) * r);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (0.05 + 0.08 * (1.0 - life)) * uScale / -mv.z;
        vLife = life;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uT; varying float vLife;
      void main() {
        // they come in once past the afterbody: alongside it, the near ones read as dots on the hull
        float a = texture2D(uMap, gl_PointCoord).a * (1.0 - vLife) * smoothstep(0.1, 0.3, vLife) * uT;
        vec3 c = mix(vec3(1.0, 0.92, 0.74), vec3(1.0, 0.3, 0.06), smoothstep(0.0, 0.7, vLife)) * 2.2;
        gl_FragColor = vec4(c * a, a);
      }`,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.renderOrder = 4;
  flow.add(sparks);
  plasma.visible = false;
  rcGroup.add(plasma);

  // ---------- Anchors for HUD labels ----------
  const anchor = (parent: THREE.Object3D, x: number, y: number, z: number, name: string) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const anchors = {
    om: anchor(omGroup, 3.4, 1.15, 0, 'a_om'),
    rc: anchor(rcGroup, 0.5, 1.12, 0, 'a_rc'),
    sm: anchor(smGroup, -2.2, 1.3, 0, 'a_sm'),
    // the same points on each module's underside: a label set below its module hangs from there, so its
    // leader does not cross the hull (A-31)
    om_b: anchor(omGroup, 3.4, -1.15, 0, 'a_om_b'),
    rc_b: anchor(rcGroup, 0.5, -1.12, 0, 'a_rc_b'),
    sm_b: anchor(smGroup, -2.2, -1.3, 0, 'a_sm_b'),
    dock: anchor(omGroup, 5.05, 0.5, 0, 'a_dock'),
    wing: anchor(wings[0].hinges[2], 0, 0, PANEL_W / 2, 'a_wing'),
  };

  const omMats = [omMat, omMetal, omDark, omGold];
  const smMats = [smMat, smMetal, smDark, smGold, smNozzle, cellMat, backMat];
  const rcMatsList = [rcSideMat as THREE.MeshStandardMaterial, shieldMat, glass as THREE.MeshStandardMaterial];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const burnt = new THREE.Color(RC_BURNT);
  const charred = new THREE.Color(CHAR);

  const api: Shenzhou = {
    root,
    om: { group: omGroup, mats: omMats, overlays: omOverlays, ghost: omG.pts, ghostMat: omG.mat, scatter: null },
    rc: { group: rcGroup, mats: rcMatsList, overlays: [], ghost: rcG.pts, ghostMat: rcG.mat, scatter: null },
    sm: { group: smGroup, mats: smMats, overlays: [], ghost: smG.pts, ghostMat: smG.mat, scatter: smScatter },
    wings,
    plasma,
    plasmaFlow: flow,
    plasmaMats: [shellMat, bowMat, wakeMat, sparkMat],
    sparks,
    anchors,
    rcMats: { side: rcSideMat, shield: shieldMat },
    setDeploy(t: number) {
      const a = ease(Math.min(1, Math.max(0, t / 0.4)));
      const b = ease(Math.min(1, Math.max(0, (t - 0.3) / 0.7)));
      for (const w of wings) {
        w.hinges[0].rotation.x = (-Math.PI / 2) * (1 - a);
        for (let k = 1; k < 4; k++) w.hinges[k].rotation.x = (k % 2 === 1 ? 1 : -1) * Math.PI * (1 - b);
      }
    },
    setGhost(set: ModuleSet, t: number, vis: number, dotColor: THREE.Color) {
      const solid = (1 - t) * vis;
      for (const m of set.mats) {
        const transparent = solid < 0.999;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.needsUpdate = true;
        }
        m.opacity = solid < 0.999 ? (0.1 * vis) + 0.9 * solid : 1;
        m.depthWrite = solid > 0.5;
      }
      for (const m of set.overlays) m.opacity = solid;
      set.group.visible = vis > 0.002;
      set.ghostMat.opacity = Math.min(1, t * 1.4) * 0.9 * vis;
      set.ghostMat.color.copy(dotColor);
      set.ghost.visible = t * vis > 0.001;
    },
    setChar(t: number) {
      // silver skin → golden brown with black char streaks (landed capsules)
      rcSideMat.color.set(RC_SILVER).lerp(burnt, t);
      rcSideMat.metalness = 0.75 * (1 - t) + 0.45 * t;
      rcSideMat.roughness = 0.38 * (1 - t) + 0.62 * t;
      charMat.opacity = Math.min(0.9, t * 1.1);
      charLayer.visible = t > 0.002;
      shieldMat.color.set(0x5d5a55).lerp(charred, t);
    },
    setPlasma(t: number, time: number) {
      plasma.visible = t > 0.001;
      shieldMat.emissiveIntensity = 3.2 * t;
      for (const m of api.plasmaMats) {
        m.uniforms.uT.value = t;
        if (m.uniforms.uTime) m.uniforms.uTime.value = time;
      }
    },
  };
  api.setDeploy(1);
  return api;
}
