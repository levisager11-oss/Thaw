// Little pictures of everything the buyer sells and everything that lies in the ice, taken from the game's own models,
// and the title's letters. Not part of the game: `pictures.mjs` opens the game in a browser, loads this file next to it
// and saves what it draws to src/ui/pics/.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FINDS } from '../src/core/config';
import { createPlane, createWhale } from '../src/render/models/centre';
import { findGeometry, findMaterial, iceBlockGeometry, iceBlockMaterial, marigold } from '../src/render/models/finds';
import { Geo, stdMat, type V3 } from '../src/render/models/geo';
import { createShip } from '../src/render/models/ship';
import { TOOL_DEFS } from '../src/render/models/skater';
import { createSled } from '../src/render/models/sled';
import { createStationModel } from '../src/render/models/stations';
import { hook, world } from '../src/render/surface';

const S = Math.sin, C = Math.cos;

// ---------- skates ----------
interface Boot { boot: number; sole: number; trim: number; lace: number; blade: number; surf: 'leather' | 'rubber' | 'paint'; high: number; len: number; curl: number; tube: boolean; stripe?: number }
const BOOTS: Boot[] = [
  { boot: 0x6b4a2e, sole: 0x3b2c22, trim: 0xf3ecdc, lace: 0xd9c9a0, blade: 0x8e989f, surf: 'leather', high: 1, len: 0.36, curl: 1, tube: false },
  { boot: 0xa8342c, sole: 0x241f1c, trim: 0xf3ecdc, lace: 0xf3ecdc, blade: 0xaab4bb, surf: 'leather', high: 0.86, len: 0.42, curl: 0.35, tube: false, stripe: 0xf0e2c0 },
  { boot: 0x2a2f36, sole: 0x15181c, trim: 0x4a5058, lace: 0xe9dfc6, blade: 0xb9c2c9, surf: 'rubber', high: 0.62, len: 0.45, curl: 0, tube: true, stripe: 0xd98a1f },
  { boot: 0xe8ecef, sole: 0x2f7fd0, trim: 0x2f7fd0, lace: 0x232c38, blade: 0xcfd8de, surf: 'paint', high: 0.5, len: 0.5, curl: 0, tube: true, stripe: 0xc9523c },
  { boot: 0x2b2350, sole: 0x141230, trim: 0x6fe9c0, lace: 0x9ff5da, blade: 0xcfd8de, surf: 'paint', high: 0.56, len: 0.5, curl: 0, tube: true, stripe: 0x7dffb2 },
];
function skate(level: number): THREE.Object3D {
  const b = BOOTS[level], g = new Geo(), grp = new THREE.Group(), h = b.high;
  // a skin swept from the toe up through the ankle
  const line: [number, number, number, number, number, number][] = [ // y, z, half width, half height, tilt
    [0.055, -0.168, 0.012, 0.012, 0, 0], [0.056, -0.16, 0.03, 0.026, 0, 0], [0.058, -0.135, 0.043, 0.036, 0, 0], [0.062, -0.09, 0.05, 0.043, 0.08, 0], [0.068, -0.04, 0.047, 0.05, 0.3, 0],
    [0.082, 0.0, 0.044, 0.056, 0.62, 0], [0.108, 0.026, 0.043, 0.06, 1.0, 0], [0.14, 0.036, 0.043, 0.057, 1.35, 0], [0.175, 0.036, 0.044, 0.055, 1.52, 0], [0.175 + 0.05 * h, 0.034, 0.047, 0.056, 1.57, 0], [0.175 + 0.1 * h, 0.032, 0.051, 0.06, 1.57, 0]];
  const N = 28, rings = line.map(([y, z, w, hh, t]) => Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, u = C(a) * w, v = S(a) * hh;
    return new THREE.Vector3(u, y + v * C(t), z - v * S(t));
  }));
  g.loft(rings, b.boot, { closed: true, flip: true, surf: b.surf });
  g.loft(rings, b.boot, { closed: true, flip: false, surf: b.surf });
  g.sphere(0.044, [0, 0.066, 0.05], b.boot, { surf: b.surf, seg: 16, scale: [0.98, 1.05, 1.0] });
  const top = 0.175 + 0.1 * h;
  g.torus(0.052, 0.011, [0, top, 0.032], b.trim, { rot: [Math.PI / 2, 0, 0], seg: 20, tube: 8, surf: level < 2 ? 'fur' : 'cloth', scale: [1, 1.17, 1] });
  // sole and heel
  const sole: [number, number][] = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, f = S(a); sole.push([C(a) * (f < 0 ? 0.051 - 0.006 * f * f : 0.043), f * (f < 0 ? 0.172 : 0.108)]); }
  g.shape(sole, 0.016, [0, 0.018, 0], b.sole, { rot: [Math.PI / 2, 0, 0], bevel: 0.003, surf: level ? 'rubber' : 'leather' });
  if (level < 2) g.box([0.07, 0.022, 0.06], [0, 0.004, 0.066], b.sole, { surf: 'wood' });
  // laces up the instep and shaft
  const lace: [number, number][] = [[0.108, -0.066], [0.124, -0.044], [0.143, -0.024], [0.166, -0.017], [0.19, -0.02]];
  lace.slice(0, h > 0.8 ? 5 : 4).forEach(([y, z], i) => { for (const s of [-1, 1]) g.rod([s * 0.024, y - 0.004, z + 0.004], [-s * 0.024, y + 0.007, z + 0.006], 0.0032, b.lace, { surf: 'rope', seg: 5 }); if (i % 1 === 0) for (const s of [-1, 1]) g.torus(0.005, 0.0018, [s * 0.026, y, z + 0.006], 0xc9a24a, { rot: [-0.7, 0, 0], seg: 8, tube: 4 }); });
  if (b.stripe) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.box([0.002, 0.05, 0.008], [s * 0.0455, 0.075, -0.02 + i * 0.018], b.stripe, { rot: [0.5, 0, 0], surf: 'paint' });
  // the blade
  const L = b.len, z0 = -L * 0.56, z1 = L * 0.44, y = -0.062, bl: [number, number][] = [];
  bl.push([z1, y], [z1, y + 0.02]);
  if (!b.tube) { bl.push([z0 + 0.02, y + 0.02]); if (b.curl) { const R = 0.045 * b.curl; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 - (i / 10) * 3.6; bl.push([z0 + 0.02 + C(a) * R * 0.72, y + 0.02 + R * 0.72 + S(a) * R * 0.72]); } for (let i = 10; i >= 0; i--) { const a = -Math.PI / 2 - (i / 10) * 3.6; bl.push([z0 + 0.02 + C(a) * R * 1.1, y + R * 1.1 + S(a) * R * 1.1]); } } else bl.push([z0, y + 0.012], [z0 + 0.01, y]); }
  else bl.push([z0 + 0.004, y + 0.02], [z0, y + 0.006], [z0 + 0.008, y]);
  g.shape(bl, 0.006, [0, 0, 0], b.blade, { rot: [0, -Math.PI / 2, 0], bevel: 0.001, surf: 'metal' });
  if (b.tube) g.rod([0, y + 0.023, z0 + 0.012], [0, y + 0.023, z1 - 0.004], 0.008, level === 4 ? 0x6fe9c0 : level === 3 ? 0xc9523c : 0x4a5058, { surf: 'paint', seg: 10 });
  for (const [z, w] of [[-0.09, 0.05], [0.062, 0.045]] as [number, number][]) {
    if (b.tube) { g.cyl(0.02, 0.011, 0.052, [0, -0.018, z], b.blade, { surf: 'metal', seg: 10 }); g.box([w, 0.006, 0.05], [0, 0.008, z], b.blade, { surf: 'metal' }); }
    else for (const d of [-0.018, 0.018]) { g.rod([0, y + 0.018, z + d * 1.6], [d, 0.01, z + d], 0.0045, b.blade, { surf: 'metal', seg: 6 }); g.rod([0, y + 0.018, z + d * 1.6], [-d, 0.01, z + d], 0.0045, b.blade, { surf: 'metal', seg: 6 }); }
  }
  grp.add(new THREE.Mesh(g.build(), stdMat({ roughness: 0.6, metalness: 0.05 })));
  if (level === 4) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.006, L * 0.96), new THREE.MeshStandardMaterial({ color: 0, emissive: 0x7dffb2, emissiveIntensity: 3 })); e.position.set(0, y - 0.003, (z0 + z1) / 2); grp.add(e); }
  return grp;
}
/** The pair: one standing, one behind it, turned a little. */
function pair(level: number): THREE.Object3D {
  const g = new THREE.Group(), a = skate(level), b = skate(level);
  a.position.set(0.07, 0, 0.0); a.rotation.y = 0.1; b.position.set(-0.085, 0, -0.07); b.rotation.y = 0.28; g.add(a, b);
  g.rotation.y = Math.PI * 0.5; return g;
}

// ---------- brooms ----------
function broom(level: number): THREE.Object3D {
  const g = new Geo(), WOOD = 0xb08850, STEEL = 0xaab4bb;
  let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  if (level === 0) {
    g.cyl(0.016, 0.018, 1.25, [0, 0.95, 0], WOOD, { seg: 8 });
    for (let i = 0; i < 260; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()), l = 0.5 + rnd() * 0.08, k = 0.16 + 0.03 * rnd(); g.rod([C(a) * r * 0.03, 0.47, S(a) * r * 0.022], [C(a) * r * k, 0.47 - l, S(a) * r * k * 0.55], 0.0034, [0xc99a3c, 0xb3832e, 0xd9c9a0, 0xa98650][i % 4], { seg: 3, r2: 0.0018, surf: 'rope' }); }
    for (const [yy, r] of [[0.44, 0.034], [0.38, 0.05], [0.32, 0.066]]) g.torus(r, 0.007, [0, yy, 0], 0xa8342c, { rot: [Math.PI / 2, 0, 0], seg: 18, tube: 6, scale: [1, 0.62, 1], surf: 'rope' });
    g.torus(0.02, 0.004, [0, 1.6, 0], 0xa8342c, { seg: 14, rot: [0, 0.5, 0], surf: 'rope' });
  } else if (level === 1) {
    g.rod([0, 0.09, 0], [0, 1.25, 0.62], 0.016, WOOD, { seg: 8 });
    g.box([0.86, 0.06, 0.1], [0, 0.12, 0], 0x9c3329, { surf: 'wood' });
    for (let i = 0; i < 520; i++) { const x = -0.41 + 0.82 * rnd(), z = -0.036 + 0.072 * rnd(); g.rod([x, 0.1, z], [x + (rnd() - 0.5) * 0.03, -0.03, z * 1.5 + (rnd() - 0.5) * 0.02], 0.0042, i % 3 ? 0x2a2b2d : 0x3b2c22, { seg: 3, r2: 0.003, surf: 'rope' }); }
    for (const s of [-1, 1]) g.rod([s * 0.2, 0.15, 0.02], [0, 0.42, 0.18], 0.007, STEEL, { seg: 6 });
  } else if (level === 2) {
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= 14; i++) { const x = -0.55 + (1.1 * i) / 14; rings.push(Array.from({ length: 9 }, (_, k) => { const a = -0.5 + (k / 8) * 1.7; return new THREE.Vector3(x, 0.26 - C(a) * 0.26 + 0.02, 0.1 - S(a) * 0.3 + Math.abs(x) * 0.22 - 0.2); })); }
    g.loft(rings, 0xb3362c, {}); g.loft(rings, 0xb3362c, { flip: true });
    g.box([1.1, 0.03, 0.02], [0, 0.03, 0.02], STEEL);
    for (const s of [-1, 1]) { g.tube([[s * 0.28, 0.2, 0], [s * 0.26, 0.45, 0.35], [s * 0.22, 0.85, 0.72], [s * 0.2, 0.95, 0.92]], 0.015, 0x4a4f55, { seg: 8 }); g.rod([s * 0.2, 0.95, 0.92], [s * 0.2, 0.965, 1.06], 0.022, 0x1b1d20, { seg: 8 }); g.rod([s * 0.28, 0.12, 0.02], [s * 0.26, 0.42, 0.3], 0.01, 0x4a4f55, { seg: 6 }); }
    g.rod([-0.235, 0.72, 0.6], [0.235, 0.72, 0.6], 0.012, WOOD, { seg: 8 });
  } else if (level === 3) {
    g.capsule(0.15, 0.16, [0, 0.28, 0.22], 0xe8642a, { rot: [Math.PI / 2, 0, 0], seg: 14, scale: [1, 1, 1.1] });
    g.cyl(0.1, 0.1, 0.05, [0.13, 0.28, 0.22], 0x23272c, { rot: [0, 0, Math.PI / 2], seg: 16 });
    for (let i = 0; i < 6; i++) g.box([0.012, 0.17, 0.012], [0.16, 0.28, 0.16 + i * 0.024], 0x4a4f55);
    g.tube([[0, 0.45, 0.36], [0, 0.55, 0.28], [0, 0.55, 0.12], [0, 0.42, 0.02]], 0.02, 0x23272c, { seg: 10, surf: 'rubber' });
    g.lathe([[0.075, 0], [0.065, 0.1], [0.06, 0.5], [0.055, 0.75], [0.075, 0.86], [0.07, 0.86], [0.05, 0.75]], [0, 0.26, 0.05], 0x23272c, { rot: [-Math.PI / 2 - 0.12, 0, 0], seg: 16 });
    for (const zz of [-0.15, -0.4]) g.torus(0.064, 0.006, [0, 0.26 + zz * 0.12, zz], 0xe8642a, { seg: 18, tube: 6 });
    g.box([0.14, 0.04, 0.24], [0, 0.11, 0.24], 0x23272c, { surf: 'rubber' });
  } else {
    for (const s of [-1, 1]) {
      g.lathe([[0.02, 0.62], [0.09, 0.6], [0.135, 0.5], [0.14, 0.2], [0.11, 0.02], [0.095, 0], [0.085, 0.02], [0.1, 0.2]], [s * 0.2, 0.34, 0.25], 0xcfd8de, { rot: [-Math.PI / 2 - 0.16, 0, 0], seg: 20, surf: 'metal' });
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; g.box([0.02, 0.1, 0.004], [s * 0.2 + C(a) * 0.065, 0.3 + S(a) * 0.065, -0.33], 0x4a5058, { rot: [0, 0.4, a + Math.PI / 2] }); }
      g.torus(0.138, 0.012, [s * 0.2, 0.31, -0.12], 0xb3362c, { seg: 22, tube: 6, rot: [-0.16, 0, 0] });
      g.tube([[s * 0.34, 0.06, 0.42], [s * 0.34, 0.03, 0], [s * 0.34, 0.03, -0.42], [s * 0.34, 0.12, -0.54]], 0.016, 0x4a4f55, { seg: 8 });
      for (const zz of [-0.2, 0.2]) g.rod([s * 0.34, 0.035, zz], [s * 0.24, 0.24, zz], 0.012, 0x4a4f55, { seg: 6 });
      g.tube([[s * 0.2, 0.42, 0.24], [s * 0.2, 0.66, 0.42], [s * 0.2, 0.74, 0.6]], 0.013, 0x4a4f55, { seg: 8 }); g.rod([s * 0.2, 0.74, 0.6], [s * 0.2, 0.75, 0.72], 0.021, 0x1b1d20, { seg: 8 });
    }
    g.cyl(0.09, 0.09, 0.34, [0, 0.5, 0.18], 0xb3362c, { rot: [Math.PI / 2, 0, 0], seg: 18 }); g.box([0.12, 0.012, 0.18], [0, 0.592, 0.18], 0xf0e2c0);
    g.rod([-0.2, 0.7, 0.52], [0.2, 0.7, 0.52], 0.012, 0x4a4f55, { seg: 8 });
  }
  return new THREE.Mesh(g.build(), stdMat({ roughness: 0.6, metalness: 0.1 }));
}

function model(id: string): { o: THREE.Object3D; az: number; el: number; roll?: number } {
  const [kind, arg] = id.split('-'), n = Number(arg);
  if (kind === 'tool') { const g = new Geo(false, undefined); TOOL_DEFS[n].build(g); const m = new THREE.Mesh(g.build(), stdMat({ roughness: 0.5, metalness: 0.2 })); return { o: m, az: n === 0 ? 1.35 : n === 1 ? 0.35 : 0.7, el: 0.3, roll: [0.75, 0.75, 0.6, 0, 0.6, 0][n] }; }
  if (kind === 'skates') return { o: pair(n), az: 0.45, el: 0.28 };
  if (kind === 'broom') return { o: broom(n), az: n === 3 ? 1.0 : n === 0 ? 0.5 : 0.75, el: n > 1 ? 0.42 : 0.2, roll: [-0.72, -0.3, 0, 0, 0][n] };
  if (kind === 'sled') { const s = createSled(); s.setLevel(n); s.group.position.set(0, 0, 0); return { o: s.group, az: 0.75, el: 0.42 }; }
  if (kind === 'block') { const o = new THREE.Mesh(iceBlockGeometry(), iceBlockMaterial(n)); return { o, az: 0.6, el: 0.45 }; }
  if (kind === 'crew' || kind === 'machine' || kind === 'lamp') { const s = createStationModel(kind); return { o: s.group, az: 0.6, el: 0.25 }; }
  if (kind === 'ship' || kind === 'plane' || kind === 'whale') { const s = kind === 'ship' ? createShip() : kind === 'plane' ? createPlane() : createWhale(); s.update(0, { t: 0, frost: 0.0, sails: kind === 'ship' ? 1 : 0, glow: 0.6 }); return { o: s.group, az: 0.9, el: 0.16 }; }
  return { o: new THREE.Mesh(findGeometry(arg), findMaterial()), az: 0.55, el: 0.5 };
}
export const IDS = [...[0, 1, 2, 3, 4, 5].flatMap((i) => [`tool-${i}`, `sled-${i}`]), ...[0, 1, 2, 3, 4].flatMap((i) => [`skates-${i}`, `broom-${i}`, `block-${i + 1}`]), 'crew', 'machine', 'lamp', 'ship', 'plane', 'whale', ...FINDS.map((f) => 'find-' + f.id)];

// ---------- the studio ----------
let R: THREE.WebGLRenderer | null = null, env: THREE.Texture;
function studio(w: number, h: number): THREE.WebGLRenderer {
  if (!R) {
    R = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.setClearColor(0, 0);
    const sky = new THREE.Scene();
    sky.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float u = n.y; vec3 c = mix(vec3(0.62,0.74,0.9), vec3(0.16,0.32,0.62), smoothstep(0.0,0.7,u)); c = mix(c, vec3(0.05,0.08,0.13), smoothstep(0.02,-0.12,u)); c = mix(c, vec3(0.55,0.6,0.66), smoothstep(-0.2,-0.6,u));
        float s = max(dot(n, normalize(vec3(-0.62,0.55,0.6))),0.0); c += vec3(1.0,0.86,0.66) * (pow(s,60.0)*14.0 + pow(s,8.0)*0.9); float r = max(dot(n, normalize(vec3(0.9,0.25,-0.3))),0.0); c += vec3(1.0,0.55,0.32) * pow(r,14.0) * 1.6; gl_FragColor = vec4(c,1.0); }` })));
    env = new THREE.PMREMGenerator(R).fromScene(sky, 0.015).texture;
  }
  R.setPixelRatio(1); R.setSize(w, h, false);
  return R;
}
function calm(): () => void {
  const keep = { land: world.uLandOn.value, near: world.uNearOn.value, dens: world.uAirDensity.value, mist: world.uAirMist.value, sun: world.uAirSun.value.clone(), key: world.uKeyLight.value.clone() };
  world.uLandOn.value = 0; world.uNearOn.value = 0; world.uAirDensity.value = 0; world.uAirMist.value = 0; world.uAirSun.value.set(-0.62, 0.62, 0.48).normalize(); world.uKeyLight.value.setRGB(1.6, 1.5, 1.35);
  return () => { world.uLandOn.value = keep.land; world.uNearOn.value = keep.near; world.uAirDensity.value = keep.dens; world.uAirMist.value = keep.mist; world.uAirSun.value.copy(keep.sun); world.uKeyLight.value.copy(keep.key); };
}
function lights(sc: THREE.Scene): void {
  sc.environment = env; sc.environmentIntensity = 0.75;
  const k = new THREE.DirectionalLight(0xfff0dc, 2.6); k.position.set(-4, 5.2, 4.4); sc.add(k);
  const r = new THREE.DirectionalLight(0xffb27a, 1.1); r.position.set(5, 2, -3); sc.add(r);
  sc.add(new THREE.HemisphereLight(0xbfd8f2, 0x8a7a68, 0.7));
}
function toImage(r: THREE.WebGLRenderer, w: number, h: number, q: number): string {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(r.domElement, 0, 0, w, h);
  return c.toDataURL('image/webp', q);
}
/** One picture, square, with nothing behind it. */
export function picture(id: string, size: number): string {
  const r = studio(size * 2, size * 2), back = calm(), sc = new THREE.Scene(); lights(sc);
  const { o, az, el, roll = 0 } = model(id);
  o.traverse((m) => { const q = (m as THREE.Mesh).material as THREE.Material | undefined; if (q && q.transparent && (q as THREE.MeshBasicMaterial).isMeshBasicMaterial || (q as THREE.ShaderMaterial)?.isShaderMaterial) m.visible = false; });
  sc.add(o); o.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(20, 1, 0.01, 1000), dir = new THREE.Vector3(S(az) * C(el), S(el), C(az) * C(el));
  // fit what can be seen, corner by corner
  const pts: THREE.Vector3[] = [], v = new THREE.Vector3();
  o.traverse((m) => { const g = (m as THREE.Mesh).geometry, inst = m as THREE.InstancedMesh; if (!g || !m.visible || inst.isInstancedMesh) return; let p: THREE.Object3D | null = m; while (p) { if (!p.visible) return; p = p.parent; } const a = g.getAttribute('position'); if (!a) return; const step = Math.max(1, Math.floor(a.count / 1500)); for (let i = 0; i < a.count; i += step) pts.push(v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).clone()); });
  const box = new THREE.Box3().setFromPoints(pts), c = box.getCenter(new THREE.Vector3()); let d = box.getSize(v).length() * 3;
  for (let k = 0; k < 6; k++) {
    cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.rotateZ(roll); cam.updateMatrixWorld(true);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of pts) { v.copy(p).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    const half = d * Math.tan((10 * Math.PI) / 180); c.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), ((x0 + x1) / 2) * half).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), ((y0 + y1) / 2) * half);
    d *= Math.max(x1 - x0, y1 - y0) / 1.88;
  }
  cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.rotateZ(roll); cam.near = d * 0.05; cam.far = d * 4; cam.updateProjectionMatrix();
  r.render(sc, cam); back();
  return toImage(r, size, size, 0.86);
}

// ---------- the title: four letters cut from the lake, from deep winter to spring ----------
type Pt = [number, number];
const W = 0.25;
const LETTERS: { pts: Pt[]; holes?: Pt[][]; w: number; tops: [number, number, number][]; under: [number, number, number][] }[] = [
  { w: 0.92, pts: [[0, 1], [0.92, 1], [0.92, 1 - W], [0.46 + W / 2, 1 - W], [0.46 + W / 2, 0], [0.46 - W / 2, 0], [0.46 - W / 2, 1 - W], [0, 1 - W]], tops: [[0, 0.92, 1]], under: [[0.02, 0.3, 1 - W], [0.62, 0.9, 1 - W]] },
  { w: 0.86, pts: [[0, 1], [W, 1], [W, 0.62], [0.86 - W, 0.62], [0.86 - W, 1], [0.86, 1], [0.86, 0], [0.86 - W, 0], [0.86 - W, 0.38], [W, 0.38], [W, 0], [0, 0]], tops: [[0, W, 1], [0.86 - W, 0.86, 1], [W, 0.86 - W, 0.62]], under: [[W + 0.02, 0.84 - W, 0.38]] },
  { w: 1.0, pts: [[0.35, 1], [0.65, 1], [1.0, 0], [0.73, 0], [0.665, 0.2], [0.335, 0.2], [0.27, 0], [0, 0]], holes: [[[0.405, 0.42], [0.595, 0.42], [0.5, 0.72]]], tops: [[0.35, 0.65, 1]], under: [[0.36, 0.64, 0.2]] },
  { w: 1.34, pts: [[0, 1], [0.27, 1], [0.4, 0.42], [0.56, 0.98], [0.78, 0.98], [0.94, 0.42], [1.07, 1], [1.34, 1], [1.08, 0], [0.82, 0], [0.67, 0.5], [0.52, 0], [0.26, 0]], tops: [[0, 0.27, 1], [0.56, 0.78, 0.98], [1.07, 1.34, 1]], under: [] },
];
export function title(w: number): string {
  const h = Math.round(w * 0.42), r = studio(w * 2, h * 2), back = calm(), sc = new THREE.Scene(); lights(sc);
  const DEPTH = 0.34, all = new THREE.Group(); sc.add(all);
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf5f8fc, roughness: 0.95 });
  hook(snowMat, 'title-snow', (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse += vec3(0.10,0.15,0.22);'); });
  let x = 0; const GAP = 0.1;
  LETTERS.forEach((L, li) => {
    const warm = li / 3, grp = new THREE.Group(); grp.position.x = x; grp.position.y = [0, 0.015, -0.01, 0][li]; grp.rotation.set(0, [0.05, 0.02, -0.02, -0.05][li], [0.012, -0.01, 0.008, -0.006][li]); all.add(grp);
    const sh = new THREE.Shape(L.pts.map((p) => new THREE.Vector2(...p))); for (const q of L.holes ?? []) sh.holes.push(new THREE.Path(q.map((p) => new THREE.Vector2(...p))));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: DEPTH - 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelOffset: -0.02, bevelSegments: 4 }); geo.translate(0, 0, -(DEPTH - 0.05) / 2);
    const ice = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.09, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.35, reflectivity: 0.75 });
    hook(ice, 'title-ice', (s) => {
      s.uniforms.uNoise = world.uNoise; s.uniforms.uWarm = { value: warm };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform sampler2D uNoise; uniform float uWarm;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 vd = normalize(vViewPosition);
          // look into the ice: layers behind the surface, each a little darker
          vec2 p = vO.xy + vO.z * 0.3; float deep = 0.0, veins = 0.0, bub = 0.0;
          for (int i = 0; i < 4; i++) { float k = float(i); vec2 q = p + vd.xy * 0.05 * k; vec4 n = texture2D(uNoise, q * (0.32 + 0.1 * k) + k * 0.37 + uWarm); vec4 m = texture2D(uNoise, q * 1.9 + k * 0.61);
            veins += smoothstep(0.022, 0.0, abs(n.r - 0.5 + (m.g - 0.5) * 0.12)) * (1.0 - 0.2 * k); deep += n.b; bub += smoothstep(0.74, 0.8, m.a) * smoothstep(0.5, 0.62, n.g); }
          deep = deep / 4.0;
          vec3 cold = mix(vec3(0.045,0.20,0.38), vec3(0.40,0.68,0.86), smoothstep(0.35,0.65,deep) * 0.7 + 0.25 * vO.y);
          vec3 melt = mix(vec3(0.015,0.17,0.20), vec3(0.16,0.55,0.55), smoothstep(0.35,0.65,deep) * 0.7 + 0.25 * vO.y);
          diffuseColor.rgb = mix(cold, melt, uWarm) * 0.74;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86,0.95,1.0), clamp(veins * 0.5 + bub * 0.35, 0.0, 0.85) * (1.0 - uWarm * 0.45));
          float fr = texture2D(uNoise, vO.xy * 1.1 + 0.2).r * 0.6 + texture2D(uNoise, vO.xy * 5.0).g * 0.4; float frost = smoothstep(0.42, 0.62, fr + (vO.y - 0.62) * 0.35 + 0.05 - uWarm * 0.32) * (1.0 - uWarm * 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88,0.94,0.99), frost * 0.6);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.62, frost * 0.8);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (texture2D(uNoise, vO.xy * 0.7 + vO.z).rgb - 0.5) * 0.22);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float f = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.4); totalEmissiveRadiance += mix(vec3(0.30,0.62,0.86), vec3(0.18,0.62,0.55), uWarm) * f * 0.75 + mix(vec3(0.02,0.08,0.13), vec3(0.0,0.08,0.07), uWarm); }');
    });
    grp.add(new THREE.Mesh(geo, ice));
    // snow lies on top: thick on the T, a last rest on the A, none on the W
    const amount = [1, 0.8, 0.42, 0][li];
    if (amount) for (const [x0, x1, y] of L.tops) {
      const NU = 30, NV = 14, inner = y < 0.9, over = inner ? 0.0 : 0.035, len = x1 - x0 + over * 2, rings: THREE.Vector3[][] = [], ph = rnd() * 9;
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, xx = x0 - over + u * len, end = Math.pow(Math.min(1, Math.min(u, 1 - u) * len / 0.07 + 0.001), 0.5), bump = 0.72 + 0.28 * S(xx * 9 + ph) * C(xx * 5.3 + ph * 2) + 0.12 * S(xx * 23 + ph);
        const hh = (inner ? 0.085 : 0.15) * amount * bump * end + 0.004, dd = (DEPTH / 2 + 0.045 * (0.6 + 0.4 * S(xx * 13 + ph * 3))) * (0.3 + 0.7 * end), drop = 0.055 * (0.5 + 0.5 * S(xx * 17 + ph)) * end;
        rings.push(Array.from({ length: NV + 1 }, (_, k) => { const a = Math.PI * (k / NV), cz = C(a), sz = S(a); return new THREE.Vector3(xx, y + Math.pow(sz, 0.62) * hh - drop * Math.pow(Math.abs(cz), 6), Math.sign(cz) * Math.pow(Math.abs(cz), 0.72) * dd); }));
      }
      const pos: number[] = [], idx: number[] = []; for (const q of rings) for (const p of q) pos.push(p.x, p.y, p.z); for (let i = 0; i < NU; i++) for (let k = 0; k < NV; k++) { const a = i * (NV + 1) + k, b = a + 1, c = a + NV + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals(); const m = new THREE.Mesh(sg, snowMat.clone()); (m.material as THREE.Material).side = THREE.DoubleSide; grp.add(m);
    }
    // icicles under every overhang, fewer towards spring
    const hang: THREE.BufferGeometry[] = [];
    for (const [x0, x1, y] of L.under) for (let i = 0, n = Math.round([13, 9, 5, 0][li] * (x1 - x0) / 0.3); i < n; i++) {
      const len = (0.05 + Math.pow(rnd(), 1.8) * 0.27) * [1, 0.75, 0.42, 0][li], rr = 0.012 + len * 0.055, pts: THREE.Vector2[] = []; for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(new THREE.Vector2(rr * Math.pow(1 - t, 0.8) * (1 + 0.16 * S(t * 19 + i)) + 0.001, -t * len)); }
      const c = new THREE.LatheGeometry(pts, 10); c.translate(x0 + (i + rnd()) / n * (x1 - x0), y + 0.012, (rnd() - 0.5) * DEPTH * 0.85 + 0.03); hang.push(c);
    }
    if (hang.length) grp.add(new THREE.Mesh(mergeGeometries(hang)!, new THREE.MeshPhysicalMaterial({ color: 0xbfe2f4, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.7, transparent: true, opacity: 0.86, emissive: 0x2a6f96, emissiveIntensity: 0.28 })));
    // the W has thawed: moss, leaves and the ship's marigolds
    if (li >= 2) {
      const g = new Geo(), leaf = (p: V3, a: number, s: number, up: number, c: number) => { const pts: Pt[] = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push([S(t * Math.PI) * 0.26 * (1 - t * 0.35), t]); } for (let k = 11; k > 0; k--) { const t = k / 12; pts.push([-S(t * Math.PI) * 0.26 * (1 - t * 0.35), t]); } g.shape(pts, 0.03, p, c, { rot: [up, a, 0], scale: [s, s, s], surf: 'cloth' }); };
      const greens = [0x4f8f3a, 0x6aa844, 0x3b7a35, 0x86bb52];
      const spots = li === 2 ? [[0.6, 0.66, 1]] : L.tops;
      for (const [x0, x1, y] of spots) {
        const n = li === 2 ? 5 : 26;
        for (let i = 0; i < n * 3; i++) g.ico(0.022 + rnd() * 0.022, [x0 + rnd() * (x1 - x0), y + 0.004, (rnd() - 0.5) * DEPTH * 0.98], greens[(rnd() * 4) | 0], { detail: 1, scale: [1.2, 0.8, 1.2], surf: 'cloth' });
        for (let i = 0; i < n; i++) leaf([x0 + rnd() * (x1 - x0), y + 0.01, (rnd() - 0.4) * DEPTH * 0.8], rnd() * 6.28, 0.09 + rnd() * 0.07, 0.35 + rnd() * 0.7, greens[(rnd() * 4) | 0]);
        if (li === 3) { const k = x1 - x0 > 0.24 ? 2 : 1; for (let i = 0; i < k; i++) { const p: V3 = [x0 + (x1 - x0) * (k === 1 ? 0.5 : 0.28 + 0.46 * i), y + 0.085 + rnd() * 0.05, 0.08 + rnd() * 0.05]; g.rod([p[0], y, 0.04], p, 0.008, 0x4f8f3a, { surf: 'cloth' }); marigold(g, p, 0.062 + rnd() * 0.012, { rot: [1.05, (rnd() - 0.5) * 0.7, 0] }); } }
      }
      if (li === 3) for (const [vx, vy0, vy1] of [[0.13, 0.98, 0.45], [1.22, 0.98, 0.3]] as [number, number, number][]) { const pts: V3[] = []; for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push([vx + (vx < 0.6 ? 0.16 : -0.14) * t + S(t * 9) * 0.028, vy0 + (vy1 - vy0) * t, DEPTH / 2 + 0.012 + S(t * 6) * 0.008]); } g.tube(pts, 0.007, 0x4f8f3a, { seg: 6, res: 40, surf: 'cloth' }); pts.forEach((p, k) => { if (k) { leaf(p, 1.2 + k, 0.08 + 0.03 * rnd(), 1.2, greens[k % 4]); leaf(p, -1.2 - k, 0.07 + 0.03 * rnd(), 1.0, greens[(k + 1) % 4]); } }); }
      grp.add(new THREE.Mesh(g.build(), stdMat({ roughness: 0.75, side: THREE.DoubleSide })));
      // drops that are about to fall
      const dm = new THREE.MeshPhysicalMaterial({ color: 0x9fdcea, roughness: 0.02, clearcoat: 1, envMapIntensity: 2 });
      for (const [dx, dy, s] of (li === 2 ? [[0.44, 0.185, 1], [0.13, 0.33, 0.7], [0.88, 0.3, 0.8]] : [[0.36, 0.25, 0.8], [0.98, 0.2, 0.9], [0.7, 0.42, 0.7]]) as [number, number, number][]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.02 * s, 16, 12), dm); m.scale.y = 1.6; m.position.set(dx, dy, DEPTH / 2 + 0.006); grp.add(m); }
    }
    x += L.w + GAP - (li === 2 ? 0.05 : li === 1 ? 0.03 : 0);
  });
  const width = x - GAP; all.position.x = -width / 2;
  const cam = new THREE.PerspectiveCamera(17, w / h, 0.1, 60); cam.position.set(0.0, 0.92, 14.8); cam.lookAt(0, 0.56, 0); cam.zoom = 1; cam.updateProjectionMatrix();
  // fit across
  cam.updateMatrixWorld(true); const e = new THREE.Vector3(width / 2 + 0.08, 0.5, DEPTH / 2).project(cam).x; cam.zoom = 0.97 / e; cam.updateProjectionMatrix();
  sc.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; const k = sc.children.find((q) => (q as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight; k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -3, right: 3, top: 2, bottom: -2, near: 0.5, far: 16 }); k.shadow.bias = -0.0006; k.shadow.normalBias = 0.01;
  r.render(sc, cam); r.shadowMap.enabled = false; back();
  return toImage(r, w, h, 0.9);
}
