import * as THREE from 'three';

/**
 * Main parachute (schematic): red/white banded canopy with gore seams, suspension lines
 * converging on a riser above the capsule apex. Canopy colours follow the recovered
 * Shenzhou parachute on display at the National Museum of China (CC0 photo, see sources).
 * Size: the official figure is 1200 m² of canopy; a round canopy of that cloth area has a
 * nominal diameter of ≈ 39 m and inflates to roughly 0.7 of it, so the inflated radius here
 * is ≈ 14 m. Line length is schematic. Units ≈ metres.
 */
export function buildChute() {
  const group = new THREE.Group();
  group.name = 'MainChute';
  const R = 14;
  const H = 10.5;
  const apexY = 46;
  const rimY = apexY - H;
  // canopy profile from the rim (bottom) to the vent (top), lathe around +Y
  const prof: THREE.Vector2[] = [];
  const N = 44;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = t * Math.PI * 0.5;
    const r = R * Math.cos(a) * (1 - 0.05 * Math.sin(t * Math.PI)) + 0.7 * t;
    const y = rimY + H * Math.sin(a);
    prof.push(new THREE.Vector2(Math.max(0.7, r), y));
  }
  const geo = new THREE.LatheGeometry(prof, 144);

  // texture: bands along the profile (v) and seams around (u)
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!;
  // narrow alternating bands as in the landing photos: white at the vent (canvas top), red at the skirt
  const bands = Array.from({ length: 22 }, (_, b) => (b % 2 ? '#c4241b' : '#f2eee6'));
  for (let b = 0; b < bands.length; b++) {
    g.fillStyle = bands[b];
    g.fillRect(0, (b * c.height) / bands.length, c.width, c.height / bands.length + 1);
  }
  const gores = 48;
  g.strokeStyle = 'rgba(60,40,36,0.32)';
  g.lineWidth = 3;
  for (let k = 0; k < gores; k++) {
    const x = (k * c.width) / gores;
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, c.height);
    g.stroke();
  }
  g.strokeStyle = 'rgba(40,30,28,0.16)';
  g.lineWidth = 1.5;
  for (let b = 1; b < bands.length; b++) {
    const y = (b * c.height) / bands.length;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(c.width, y);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(1, 0.72, 0.5),
    emissiveIntensity: 0,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 1,
  });
  // billow: push each gore outward between seams
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const ang = Math.atan2(v.z, v.x);
    const bulge = 1 + 0.028 * Math.abs(Math.sin((ang * gores) / 2));
    pos.setXYZ(i, v.x * bulge, v.y, v.z * bulge);
  }
  geo.computeVertexNormals();
  const canopy = new THREE.Mesh(geo, mat);
  group.add(canopy);

  // suspension lines → confluence → riser to the capsule apex (at origin + 1.95 on +Y)
  const conf = new THREE.Vector3(0, 12, 0);
  const pts: number[] = [];
  for (let k = 0; k < gores; k++) {
    const a = (k / gores) * Math.PI * 2;
    pts.push(Math.cos(a) * R, rimY, Math.sin(a) * R, conf.x, conf.y, conf.z);
  }
  pts.push(conf.x, conf.y, conf.z, 0, 1.95, 0);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0xe6e0d4, transparent: true, opacity: 0.5 });
  const lines = new THREE.LineSegments(lg, lineMat);
  group.add(lines);

  const toCam = new THREE.Vector3();
  const centre = new THREE.Vector3();
  return {
    group,
    rimY,
    apexY,
    /** inflated canopy radius and height (m) */
    radius: R,
    height: H,
    /** t: deployment 0…1; sun: direction toward the sun; cam: camera position (for back-lit glow) */
    set(t: number, sun: THREE.Vector3, cam: THREE.Vector3) {
      group.visible = t > 0.002;
      if (!group.visible) return;
      mat.opacity = t;
      lineMat.opacity = 0.5 * t;
      // canopy inflates from a narrow streamer to full
      const k = 0.25 + 0.75 * t;
      canopy.scale.set(k, 0.6 + 0.4 * t, k);
      // sunlight through the nylon when the sun is behind the canopy
      canopy.getWorldPosition(centre);
      centre.y += rimY + H * 0.5;
      toCam.copy(cam).sub(centre).normalize();
      const back = Math.max(0, -toCam.dot(sun));
      mat.emissiveIntensity = 0.12 + 0.75 * back * back;
    },
  };
}
