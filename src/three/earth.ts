import * as THREE from 'three';

/**
 * Earth seen from low orbit: NASA Blue Marble day map, a drifting cloud layer, ocean glint,
 * and a thin limb glow computed from the real ray–sphere geometry (so the blue line of the
 * atmosphere stays thin at any camera distance). `fade` blends everything into the page
 * background so the scene can turn into the light "lab" without transparency sorting.
 */
export interface Earth {
  group: THREE.Group;
  uniforms: {
    uSun: { value: THREE.Vector3 };
    uBg: { value: THREE.Color };
    uFade: { value: number };
    uTime: { value: number };
  };
  setTextures(day: THREE.Texture, clouds: THREE.Texture): void;
}

const surfaceVert = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  void main() {
    vUv = uv;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const surfaceFrag = /* glsl */ `
  uniform sampler2D uDay;
  uniform sampler2D uClouds;
  uniform float uHasTex;
  uniform vec3 uSun;
  uniform vec3 uBg;
  uniform float uFade;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  vec4 cubicW(float x) {
    vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - x;
    vec4 s = n * n * n;
    float a = s.x;
    float b = s.y - 4.0 * s.x;
    float c = s.z - 4.0 * s.y + 6.0 * s.x;
    return vec4(a, b, c, 6.0 - a - b - c) * (1.0 / 6.0);
  }
  // B-spline bicubic from four bilinear taps: magnified cloud texels read as soft puffs instead of squares.
  // Explicit gradients keep mip selection continuous across texel edges.
  vec4 bicubic(sampler2D t, vec2 uv) {
    vec2 size = vec2(textureSize(t, 0));
    vec2 gx = dFdx(uv);
    vec2 gy = dFdy(uv);
    vec2 st = uv * size - 0.5;
    vec2 f = fract(st);
    st -= f;
    vec4 xc = cubicW(f.x);
    vec4 yc = cubicW(f.y);
    vec4 c = st.xxyy + vec2(-0.5, 1.5).xyxy;
    vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
    vec4 o = (c + vec4(xc.yw, yc.yw) / s) / size.xxyy;
    vec4 s0 = textureGrad(t, o.xz, gx, gy);
    vec4 s1 = textureGrad(t, o.yz, gx, gy);
    vec4 s2 = textureGrad(t, o.xw, gx, gy);
    vec4 s3 = textureGrad(t, o.yw, gx, gy);
    float sx = s.x / (s.x + s.y);
    float sy = s.z / (s.z + s.w);
    return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vW);
    float ndl = dot(n, uSun);
    vec3 day = mix(vec3(0.02, 0.06, 0.14), texture2D(uDay, vUv).rgb, uHasTex);
    // the equirectangular cloud map pinches at the poles: thin the clouds out above ~75° latitude
    float polar = 1.0 - smoothstep(0.82, 0.95, abs(vUv.y * 2.0 - 1.0));
    float cl = bicubic(uClouds, vUv + vec2(uTime * 0.0008, 0.0)).r * uHasTex * polar;
    // ocean mask from the colour itself: blue-dominant, dark
    float ocean = smoothstep(0.015, 0.06, day.b - max(day.r, day.g)) * (1.0 - smoothstep(0.18, 0.35, day.g));
    float lit = smoothstep(-0.08, 0.35, ndl);
    vec3 col = day * 1.15;
    col = mix(col, vec3(0.92, 0.94, 0.97), smoothstep(0.08, 0.85, cl));
    col *= 0.015 + 1.25 * max(ndl, 0.0);
    vec3 h = normalize(uSun + v);
    float glint = pow(max(dot(n, h), 0.0), 90.0) * ocean * (1.0 - cl) * 2.2;
    col += glint * vec3(1.0, 0.92, 0.78) * lit;
    // in-front haze: the atmosphere thickens toward the limb
    float mu = max(dot(n, v), 0.0);
    float haze = pow(1.0 - mu, 2.6);
    col = mix(col, vec3(0.34, 0.56, 1.0) * (0.25 + 1.1 * lit), haze * 0.75 * (0.2 + 0.8 * lit));
    gl_FragColor = vec4(mix(col, uBg, uFade), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const limbVert = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const limbFrag = /* glsl */ `
  uniform vec3 uCenter;
  uniform float uR;
  uniform float uH;
  uniform vec3 uSun;
  uniform float uFade;
  varying vec3 vW;
  void main() {
    vec3 d = normalize(vW - cameraPosition);
    vec3 oc = uCenter - cameraPosition;
    float t = dot(oc, d);
    vec3 q = cameraPosition + d * max(t, 0.0);
    float h = length(q - uCenter) - uR;          // height of the ray's closest approach
    if (h < 0.0) discard;                         // ray hits the planet: surface shader handles haze
    float dens = exp(-h / uH);
    vec3 up = normalize(q - uCenter);
    float sun = smoothstep(-0.35, 0.45, dot(up, uSun));
    vec3 col = mix(vec3(0.08, 0.25, 0.95), vec3(0.55, 0.8, 1.0), exp(-h / (uH * 0.35)));
    float a = dens * (0.06 + 1.6 * sun) * (1.0 - uFade);
    gl_FragColor = vec4(col * a, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildEarth(radius: number): Earth {
  const group = new THREE.Group();
  group.name = 'Earth';
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const shared = {
    uSun: { value: new THREE.Vector3(0.4, 0.8, 0.45).normalize() },
    uBg: { value: new THREE.Color(0x000000) },
    uFade: { value: 0 },
    uTime: { value: 0 },
  };
  const surfaceMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uDay: { value: blank },
      uClouds: { value: blank },
      uHasTex: { value: 0 },
    },
    vertexShader: surfaceVert,
    fragmentShader: surfaceFrag,
  });
  const surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 192, 128), surfaceMat);
  group.add(surface);

  const limbMat = new THREE.ShaderMaterial({
    uniforms: {
      uSun: shared.uSun,
      uFade: shared.uFade,
      uCenter: { value: new THREE.Vector3() },
      uR: { value: radius },
      uH: { value: radius * 0.0075 },
    },
    vertexShader: limbVert,
    fragmentShader: limbFrag,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const limb = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.06, 160, 96), limbMat);
  limb.onBeforeRender = () => {
    limb.getWorldPosition(limbMat.uniforms.uCenter.value);
  };
  group.add(limb);

  return {
    group,
    uniforms: shared,
    setTextures(day, clouds) {
      day.colorSpace = THREE.SRGBColorSpace;
      day.anisotropy = 8;
      clouds.colorSpace = THREE.NoColorSpace;
      clouds.wrapS = THREE.RepeatWrapping;
      surfaceMat.uniforms.uDay.value = day;
      surfaceMat.uniforms.uClouds.value = clouds;
      surfaceMat.uniforms.uHasTex.value = 1;
    },
  };
}

/** A static starfield on a large sphere; brightness follows a steep magnitude distribution. */
export function buildStars(count = 4200, radius = 1600) {
  const pos = new Float32Array(count * 3);
  const mag = new Float32Array(count);
  const tint = new Float32Array(count);
  let s = 1234567;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos[i * 3] = r * Math.cos(a) * radius;
    pos[i * 3 + 1] = u * radius;
    pos[i * 3 + 2] = r * Math.sin(a) * radius;
    mag[i] = Math.pow(rand(), 7);
    tint[i] = rand();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aMag', new THREE.Float32BufferAttribute(mag, 1));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uFade: { value: 0 }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aMag; attribute float aTint;
      uniform float uPx;
      varying float vB; varying float vT;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.0 + aMag * 2.6) * uPx;
        vB = 0.18 + aMag * 2.4;
        vT = aTint;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vB; varying float vT;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.0, length(c));
        vec3 col = mix(vec3(0.75, 0.83, 1.0), vec3(1.0, 0.9, 0.78), vT);
        float k = a * vB * (1.0 - uFade);
        gl_FragColor = vec4(col * k, k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = -1;
  return { points: pts, material: mat };
}
