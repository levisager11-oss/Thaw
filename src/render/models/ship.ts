// The Marigold: a three-masted wooden ship. Bow towards -z, waterline at y = 0 when afloat.
// Every mesh (lines too) carries `color` and `normal`, so the under-ice pass can draw it with its own material.
import * as THREE from 'three';
import { SHIP } from '../../core/config';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Geo, rng, stdMat, type V3 } from './geo';
import { figureheadParts } from './finds';

export interface ShipModel {
  group: THREE.Group;
  update(dt: number, s: { t: number; frost: number; sails: number; glow: number }): void;
}

const L = SHIP.length, HB = SHIP.beam / 2;
const TAR = 0x2c2520, HULL = 0x4a3324, WALE = 0xb5852f, STRIPE = 0xd98a1f, BOTTOM = 0x5b2b23, CAP = 0x2a211b;
const DECK_A = 0xa88659, DECK_B = 0x97774e, MAST = 0x7a5a38, SPAR = 0x5c4128, CANVAS = 0xf1e7cf, ROPE = 0x3a3026, GOLD = 0xcda646;

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const zOf = (t: number) => -L / 2 + t * L;

/** Half the beam at the widest point of a section. */
function halfBeam(t: number): number {
  if (t < 0.3) return HB * (1 - Math.pow(1 - t / 0.3, 2.2));
  if (t > 0.7) return HB * (1 - 0.3 * Math.pow((t - 0.7) / 0.3, 2));
  return HB;
}
function keelY(t: number): number {
  if (t < 0.1) return -5 + 6.5 * Math.pow(1 - t / 0.1, 2);
  if (t > 0.88) return -5 + 2.6 * Math.pow((t - 0.88) / 0.12, 2);
  return -5;
}
const FORE_T = 0.17, QUARTER_T = 0.71;
function deckY(t: number): number { return t < FORE_T ? 5.0 : t > QUARTER_T ? 6.3 : 4.0; }
function gunY(t: number): number {
  return 5.15 + 1.5 * Math.pow(Math.max(0, (0.24 - t) / 0.24), 1.4) + 1.1 * (1 - sstep(FORE_T - 0.02, FORE_T + 0.03, t)) * 0.9
    + 2.3 * sstep(QUARTER_T - 0.03, QUARTER_T + 0.02, t) + 0.9 * Math.pow(Math.max(0, (t - 0.8) / 0.2), 1.5);
}
/** Half-width of the hull at height y in the section at t. */
function hullX(t: number, y: number): number {
  const k = keelY(t), g = gunY(t);
  const s = Math.min(1, Math.max(0, (y - k) / Math.max(0.01, g - k)));
  const bow = Math.min(1, Math.max(0, (0.32 - t) / 0.32));
  const p = 0.6 + 1.0 * bow;
  const w = Math.pow(Math.sin(Math.min(1, s / 0.55) * Math.PI / 2), p) * (1 - 0.13 * sstep(0.62, 1, s));
  return halfBeam(t) * w;
}

function stations(): number[] {
  const ts: number[] = [];
  for (let i = 0; i <= 40; i++) ts.push(i / 40);
  ts.push(0.0125, 0.0375, 0.0625, FORE_T - 0.001, FORE_T + 0.001, QUARTER_T - 0.001, QUARTER_T + 0.001);
  return ts.sort((a, b) => a - b);
}

function buildHull(g: Geo): void {
  const ts = stations();
  // bands of planking, bottom to top: [from, to, colour, steps]; heights relative to the keel or the gunwale
  type Band = { y0: (t: number) => number; y1: (t: number) => number; c: number; n: number };
  const wl = (t: number) => Math.max(keelY(t) + 0.02, 0.25);
  const bands: Band[] = [
    { y0: keelY, y1: wl, c: BOTTOM, n: 6 },
    { y0: wl, y1: (t) => Math.max(wl(t) + 0.02, 2.0), c: TAR, n: 2 },
    { y0: (t) => Math.max(wl(t) + 0.02, 2.0), y1: (t) => Math.max(wl(t) + 0.04, 2.6), c: WALE, n: 1 },
    { y0: (t) => Math.max(wl(t) + 0.04, 2.6), y1: (t) => gunY(t) - 0.8, c: HULL, n: 2 },
    { y0: (t) => gunY(t) - 0.8, y1: (t) => gunY(t) - 0.3, c: STRIPE, n: 1 },
    { y0: (t) => gunY(t) - 0.3, y1: gunY, c: CAP, n: 1 },
  ];
  for (const side of [-1, 1]) {
    for (const b of bands) {
      const rings = ts.map((t) => {
        const ring: THREE.Vector3[] = [];
        for (let i = 0; i <= b.n; i++) {
          const y = b.y0(t) + ((b.y1(t) - b.y0(t)) * i) / b.n;
          ring.push(new THREE.Vector3(side * hullX(t, y), y, zOf(t)));
        }
        return ring;
      });
      g.loft(rings, b.c, { flip: side < 0 });
    }
    // the inside of the bulwark, and a cap rail along the top
    const inner = ts.map((t) => [
      new THREE.Vector3(side * Math.max(0, hullX(t, deckY(t)) - 0.25), deckY(t), zOf(t)),
      new THREE.Vector3(side * Math.max(0, hullX(t, gunY(t)) - 0.22), gunY(t), zOf(t)),
    ]);
    g.loft(inner, 0x6a3a2a, { flip: side > 0 });
    const rail = ts.map((t) => [
      new THREE.Vector3(side * Math.max(0, hullX(t, gunY(t)) - 0.3), gunY(t) + 0.06, zOf(t)),
      new THREE.Vector3(side * (hullX(t, gunY(t)) + 0.08), gunY(t) + 0.06, zOf(t)),
    ]);
    g.loft(rail, CAP, { flip: side > 0 });
  }
  // deck planks: strips across the beam, two tans
  const STRIPS = 6;
  for (let k = 0; k < STRIPS; k++) {
    const rings = ts.map((t) => {
      const w = Math.max(0, hullX(t, deckY(t)) - 0.2);
      return [
        new THREE.Vector3(-w + (2 * w * k) / STRIPS, deckY(t), zOf(t)),
        new THREE.Vector3(-w + (2 * w * (k + 1)) / STRIPS, deckY(t), zOf(t)),
      ];
    });
    g.loft(rings, k % 2 ? DECK_A : DECK_B, { flat: true, flip: true });
  }
  // the transom: a flat stern, with a gilded frame for the cabin windows
  const tr: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) { const y = keelY(1) + ((gunY(1) - keelY(1)) * i) / 10; tr.push(new THREE.Vector3(hullX(1, y), y, L / 2)); }
  for (let i = 10; i >= 0; i--) { const y = keelY(1) + ((gunY(1) - keelY(1)) * i) / 10; tr.push(new THREE.Vector3(-hullX(1, y), y, L / 2)); }
  g.cap(tr, HULL, { flip: true });
  g.box([7.2, 0.25, 0.25], [0, 3.6, L / 2 + 0.08], GOLD);
  g.box([7.6, 0.25, 0.25], [0, 5.75, L / 2 + 0.08], GOLD);
  g.box([6.4, 0.2, 0.2], [0, 8.2, L / 2 + 0.06], GOLD);
  // keel, stem post and rudder
  g.box([0.4, 0.5, L * 0.78], [0, -5.2, -0.6], TAR);
  g.box([0.3, 4.9, 1.5], [0, -0.35, L / 2 + 0.6], TAR, { rot: [0.05, 0, 0] });
  // bulkheads where the decks step, with doors
  for (const [t, y0, y1] of [[FORE_T, 4.0, 5.0], [QUARTER_T, 4.0, 6.3]] as [number, number, number][]) {
    const w = hullX(t, y1) - 0.25;
    g.box([w * 2, y1 - y0, 0.2], [0, (y0 + y1) / 2, zOf(t)], 0x6a3a2a);
    g.box([w * 2 + 0.1, 0.14, 0.34], [0, y1 + 0.02, zOf(t)], CAP);
    if (y1 - y0 > 2) for (const s of [-1, 1]) {
      g.box([1.0, 1.8, 0.08], [s * 2.6, y0 + 0.9, zOf(t) - 0.12], 0x3a2419);
      // stairs up to the quarterdeck
      for (let i = 0; i < 6; i++) g.box([1.4, 0.1, 0.4], [s * 5.0, y0 + 0.36 + i * 0.36, zOf(t) - 2.3 + i * 0.4], DECK_B);
    }
  }
  // quarterdeck rail and forecastle rail (turned posts)
  for (const [t, y] of [[QUARTER_T, 6.3], [FORE_T, 5.0]] as [number, number][]) {
    const w = hullX(t, y) - 0.4;
    for (let i = -4; i <= 4; i++) if (Math.abs(i) > 0 || t === FORE_T) g.cyl(0.07, 0.09, 0.9, [(i / 4) * w, y + 0.45, zOf(t) + (t === FORE_T ? -0.15 : 0.15)], GOLD, { seg: 5 });
    g.box([w * 2 + 0.2, 0.1, 0.16], [0, y + 0.92, zOf(t) + (t === FORE_T ? -0.15 : 0.15)], CAP);
  }
}

function buildDeck(g: Geo): void {
  // hatches with gratings, a capstan, the wheel, the ship's bell, water casks
  for (const z of [-8, 8.5]) {
    g.box([3.6, 0.45, 4.2], [0, 4.22, z], 0x5a3a28);
    for (let i = 0; i < 6; i++) g.box([3.3, 0.06, 0.3], [0, 4.48, z - 1.7 + i * 0.68], 0x7d5a3a);
    for (let i = 0; i < 5; i++) g.box([0.28, 0.07, 3.9], [-1.4 + i * 0.7, 4.5, z], 0x6b4a30);
  }
  g.cyl(0.55, 0.7, 1.1, [0, 4.55, -3.2], 0x6b4a30, { seg: 10 });
  g.cyl(0.8, 0.8, 0.22, [0, 5.2, -3.2], SPAR, { seg: 10 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.rod([Math.cos(a) * 0.6, 5.2, -3.2 + Math.sin(a) * 0.6], [Math.cos(a) * 2.0, 5.25, -3.2 + Math.sin(a) * 2.0], 0.06, MAST, { seg: 4 }); }
  // the wheel, on the quarterdeck
  const wz = 21.5, wy = 7.55;
  g.box([0.5, 1.0, 0.7], [0, 6.8, wz + 0.1], 0x5a3a28);
  g.torus(0.78, 0.07, [0, wy, wz - 0.32], SPAR, { seg: 16, tube: 5 });
  g.torus(0.3, 0.05, [0, wy, wz - 0.32], SPAR, { seg: 10, tube: 4 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.rod([0, wy, wz - 0.32], [Math.cos(a) * 1.02, wy + Math.sin(a) * 1.02, wz - 0.32], 0.035, MAST, { seg: 4 }); }
  g.cyl(0.07, 0.07, 0.5, [0, wy, wz - 0.1], GOLD, { rot: [Math.PI / 2, 0, 0], seg: 6 });
  // bell
  for (const s of [-1, 1]) g.box([0.14, 1.3, 0.14], [s * 0.5, 5.65, -19.3], SPAR);
  g.box([1.3, 0.14, 0.18], [0, 6.3, -19.3], SPAR);
  g.lathe([[0.3, 0], [0.22, 0.2], [0.17, 0.42], [0, 0.48]], [0, 5.72, -19.3], GOLD, { seg: 8 });
  // casks and crates by the rails
  const r = rng(11);
  for (let i = 0; i < 7; i++) {
    const z = -12 + r() * 26, s = r() < 0.5 ? -1 : 1, x = s * (hullX(0.5, 4) - 1.2 - r() * 0.6);
    if (r() < 0.5) g.cyl(0.42, 0.42, 1.0, [x, 4.5, z], 0x7a5534, { seg: 8, scale: [1, 1, 1] });
    else g.box([1.0, 0.8, 1.0], [x, 4.4, z], 0xa98650, { rot: [0, r(), 0] });
  }
  // the stern cabin's roof lights and a skylight
  g.box([2.4, 0.5, 3.0], [0, 6.55, 26.2], 0x5a3a28);
  // anchors catted at the bow
  for (const s of [-1, 1]) {
    g.box([0.16, 2.2, 0.16], [s * 3.9, 5.1, -24.5], 0x2f3439, { rot: [0.2, 0, s * 0.25] });
    g.torus(0.6, 0.09, [s * 4.15, 4.1, -24.7], 0x2f3439, { arc: Math.PI, rot: [0, Math.PI / 2, Math.PI], seg: 8, tube: 4 });
    g.box([1.5, 0.14, 0.14], [s * 3.7, 6.1, -24.3], 0x4a3324, { rot: [0, 0.3, 0] });
  }
}

interface MastDef { z: number; top: number; platform: number; yards: { y: number; w: number }[]; r: number }
const MASTS: MastDef[] = [
  { z: -16.5, top: 27.5, platform: 18.5, r: 0.46, yards: [{ y: 12.5, w: 15.5 }, { y: 20.2, w: 11.5 }, { y: 25.2, w: 7.6 }] },
  { z: 1.5, top: 31.5, platform: 23.0, r: 0.52, yards: [{ y: 13.5, w: 17.5 }, { y: 21.0, w: 13 }, { y: 28.6, w: 8.2 }] },
  { z: 18.5, top: 24.0, platform: 16.5, r: 0.4, yards: [{ y: 14.6, w: 11 }, { y: 20.6, w: 7.4 }] },
];
const BOWSPRIT_A: V3 = [0, 6.2, -27.5], BOWSPRIT_B: V3 = [0, 11.2, -43.5];

function buildSpars(g: Geo): void {
  MASTS.forEach((m, mi) => {
    const base = deckY((m.z + L / 2) / L);
    // lower mast, the doubling, and the topmast above the platform
    g.rod([0, base, m.z], [0, m.platform + 1.2, m.z], m.r, MAST, { r2: m.r * 0.72, seg: 8 });
    g.rod([0, m.platform - 0.8, m.z - m.r * 0.9], [0, m.top, m.z - m.r * 0.9 + 0.25], m.r * 0.6, MAST, { r2: m.r * 0.3, seg: 7 });
    for (const y of [m.platform - 0.6, m.platform + 1.0]) g.box([m.r * 2.2, 0.22, m.r * 3.2], [0, y, m.z - m.r * 0.4], 0x2f3439);
    g.cyl(m.r * 1.5, m.r * 1.3, 0.5, [0, base + 0.25, m.z], SPAR, { seg: 8 });
    g.sphere(0.2, [0, m.top + 0.12, m.z - m.r * 0.9 + 0.25], GOLD, { seg: 6 });
    if (mi === 1) {
      // the crow's nest: a railed basket round the main top
      g.cyl(1.75, 1.45, 0.22, [0, m.platform, m.z - 0.2], SPAR, { seg: 12 });
      g.lathe([[1.5, 0], [1.72, 0.25], [1.78, 1.15], [1.7, 1.25]], [0, m.platform + 0.1, m.z - 0.2], 0x6b4a30, { seg: 12 });
      g.torus(1.76, 0.08, [0, m.platform + 1.32, m.z - 0.2], CAP, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 4 });
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.box([0.1, 1.2, 0.06], [Math.cos(a) * 1.79, m.platform + 0.72, m.z - 0.2 + Math.sin(a) * 1.79], i % 2 ? WALE : 0x4a3324, { rot: [0, -a + Math.PI / 2, 0] }); }
    } else {
      g.box([3.0, 0.2, 2.4], [0, m.platform, m.z - 0.2], SPAR);
      g.box([3.2, 0.1, 0.1], [0, m.platform + 0.75, m.z - 1.35], CAP);
      for (const s of [-1, 1]) g.box([0.1, 0.75, 0.1], [s * 1.5, m.platform + 0.38, m.z - 1.35], CAP);
    }
    for (const yd of m.yards) {
      const z = m.z - m.r - 0.35;
      for (const s of [-1, 1]) g.rod([0, yd.y, z], [s * yd.w / 2, yd.y, z], 0.24, SPAR, { r2: 0.1, seg: 6 });
      g.box([0.5, 0.5, 0.6], [0, yd.y, z + 0.3], 0x2f3439);
    }
  });
  // spanker gaff and boom on the mizzen
  const mz = MASTS[2];
  g.rod([0, 17.5, mz.z + 0.4], [0, 21.5, mz.z + 9], 0.2, SPAR, { r2: 0.1, seg: 6 });
  g.rod([0, 9.0, mz.z + 0.4], [0, 9.6, mz.z + 11.5], 0.22, SPAR, { r2: 0.12, seg: 6 });
  // bowsprit and jib-boom, with a dolphin striker
  g.rod(BOWSPRIT_A, [0, 9.2, -37], 0.42, MAST, { r2: 0.3, seg: 8 });
  g.rod([0, 9.0, -36], BOWSPRIT_B, 0.26, MAST, { r2: 0.12, seg: 7 });
  g.box([0.7, 0.3, 0.7], [0, 9.15, -36.6], 0x2f3439);
  g.rod([0, 9.0, -36.6], [0, 6.2, -36.9], 0.09, SPAR, { seg: 5 });
  // the figurehead under the bowsprit: the woman with the marigold
  const m = new THREE.Matrix4().makeRotationX(-0.95).setPosition(0, 4.3, -31.2);
  m.multiply(new THREE.Matrix4().makeScale(1.75, 1.75, 1.75));
  g.frame = m; figureheadParts(g); g.frame = null;
  for (const s of [-1, 1]) g.torus(0.9, 0.16, [s * 0.5, 5.6, -30.2], GOLD, { rot: [0, Math.PI / 2 + s * 0.5, 0.6], seg: 10, tube: 5, arc: Math.PI * 1.4 });
  // stern lantern posts
  for (const x of [-2.6, 0, 2.6]) g.rod([x, gunY(1), L / 2 - 0.2], [x, gunY(1) + (x === 0 ? 2.0 : 1.4), L / 2 + 0.4], 0.07, 0x2f3439, { seg: 4 });
}

/** The cabin windows, the lanterns: one mesh that lights up with `glow`. */
function buildLights(g: Geo): void {
  const GLASS = 0xffffff;
  for (let i = -3; i <= 3; i++) {
    g.box([0.8, 1.5, 0.1], [i * 1.0, 4.7, L / 2 + 0.06], GLASS);
    if (Math.abs(i) < 3) g.box([0.75, 1.3, 0.1], [i * 1.0, 7.0, L / 2 + 0.05], GLASS);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const t = 0.82 + i * 0.05;
    g.box([0.1, 0.9, 0.8], [s * (hullX(t, 5.2) + 0.02), 5.2, zOf(t)], GLASS, { rot: [0, s * -0.12, 0] });
  }
  for (const x of [-2.6, 0, 2.6]) {
    const y = gunY(1) + (x === 0 ? 2.0 : 1.4);
    g.cyl(0.28, 0.2, 0.6, [x, y + 0.3, L / 2 + 0.45], GLASS, { seg: 6 });
  }
  for (const m of MASTS) g.cyl(0.2, 0.16, 0.4, [0.75, deckY((m.z + L / 2) / L) + 2.2, m.z + 0.3], GLASS, { seg: 6 });
  g.cyl(0.2, 0.16, 0.4, [0, 7.1, 26.2], GLASS, { seg: 6 });
}

/** Adds a `pivot` attribute: where each vertex goes when its sail is rolled away. */
function withPivot(geo: THREE.BufferGeometry, pivot: (p: THREE.Vector3, out: THREE.Vector3) => void): THREE.BufferGeometry {
  const pos = geo.getAttribute('position'), arr = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); pivot(p, o); arr.set([o.x, o.y, o.z], i * 3); }
  geo.setAttribute('pivot', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function furlMaterial(unfurl: boolean, uSails: { value: number }, uTime: { value: number }, uFrost: { value: number }): THREE.MeshStandardMaterial {
  const mat = stdMat({ roughness: 0.92, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSails = uSails; sh.uniforms.uTime = uTime; sh.uniforms.uFrost = uFrost;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 pivot;\nuniform float uSails;\nuniform float uTime;')
      .replace('#include <begin_vertex>', unfurl
        ? '#include <begin_vertex>\ntransformed = mix(pivot, transformed, uSails);\ntransformed.z -= sin(uTime * 1.3 + position.y * 0.35 + position.x * 0.2) * 0.22 * uSails * clamp(pivot.y - position.y, 0.0, 1.0);'
        : '#include <begin_vertex>\ntransformed = mix(transformed, pivot, uSails);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFrost;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.95, 0.98), uFrost * 0.6);');
  };
  mat.customProgramCacheKey = () => (unfurl ? 'ship-sail' : 'ship-furl');
  return mat;
}

function buildSails(): { furled: THREE.BufferGeometry; set: THREE.BufferGeometry } {
  const furled = new Geo(), set = new Geo();
  const r = rng(5);
  const pivots: { y: number; z: number; x0: number; x1: number; y0: number }[] = [];
  MASTS.forEach((m) => {
    m.yards.forEach((yd, yi) => {
      const z = m.z - m.r - 0.35;
      // furled: lumps of canvas lashed along the top of the yard
      const n = Math.max(5, Math.round(yd.w / 1.3));
      for (let i = 0; i < n; i++) {
        const x = -yd.w * 0.44 + (i / (n - 1)) * yd.w * 0.88;
        furled.sphere(0.36 + r() * 0.06, [x, yd.y + 0.3, z], CANVAS, { seg: 6, scale: [2.3, 0.85 + r() * 0.15, 0.95] });
      }
      for (let i = 0; i < n + 1; i++) furled.torus(0.37, 0.035, [-yd.w * 0.46 + (i / n) * yd.w * 0.92, yd.y + 0.24, z], ROPE, { rot: [0, Math.PI / 2, 0], seg: 6, tube: 3 });
      // set: a bellied sail hanging from the yard down to the one below
      const below = yi === 0 ? { y: Math.max(deckY((m.z + L / 2) / L) + 3.2, yd.y - 8.2), w: yd.w * 0.96 } : m.yards[yi - 1];
      const bottom = yi === 0 ? below.y : below.y + 0.7;
      const U = 8, V = 6, rings: THREE.Vector3[][] = [];
      for (let v = 0; v <= V; v++) {
        const ring: THREE.Vector3[] = [], fv = v / V;
        for (let u = 0; u <= U; u++) {
          const fu = u / U, w = (yd.w * 0.94) * (1 - fv) + (below.w * 0.94) * fv;
          const belly = Math.sin(fu * Math.PI) * Math.sin(Math.min(1, fv * 1.25) * Math.PI * 0.8) * (1.4 + w * 0.09);
          const foot = fv === 1 ? Math.sin(fu * Math.PI) * 0.6 : 0;
          ring.push(new THREE.Vector3((fu - 0.5) * w, yd.y - 0.2 - fv * (yd.y - 0.2 - bottom) + foot, z - 0.3 - belly));
        }
        rings.push(ring);
      }
      const before = pivots.length;
      set.loft(rings, CANVAS, { paint: (p, _n, c) => { if (Math.abs(Math.round(p.x / 1.9) * 1.9 - p.x) < 0.12) c.multiplyScalar(0.9); } });
      pivots.push({ y: yd.y, z, x0: -yd.w, x1: yd.w, y0: bottom - 1 });
      void before;
    });
  });
  // the spanker on the mizzen, and two jibs to the bowsprit
  const mz = MASTS[2];
  const foreAft: THREE.BufferGeometry[] = [];
  const tri = (a: V3, b: V3, c: V3, d: V3 | null, belly: number, bx: number) => {
    const rings: THREE.Vector3[][] = [];
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), C = new THREE.Vector3(...c), D = d ? new THREE.Vector3(...d) : C.clone();
    for (let v = 0; v <= 5; v++) {
      const ring: THREE.Vector3[] = [], fv = v / 5;
      const l = A.clone().lerp(D, fv), rr = B.clone().lerp(C, fv);
      for (let u = 0; u <= 5; u++) {
        const fu = u / 5, p = l.clone().lerp(rr, fu);
        p.x += Math.sin(fu * Math.PI) * Math.sin(fv * Math.PI * (d ? 1 : 0.8) + (d ? 0 : 0.3)) * belly * bx;
        ring.push(p);
      }
      rings.push(ring);
    }
    const one = new Geo();
    one.loft(rings, CANVAS);
    // a fore-and-aft sail rolls up onto its luff: the mast for the spanker, the stay for a jib
    const ld = D.clone().sub(A), ll = ld.lengthSq();
    foreAft.push(withPivot(one.build(), (p, o) => {
      const f = Math.min(1, Math.max(0, (p.y - A.y) * ld.y / ll + (p.z - A.z) * ld.z / ll));
      o.copy(A).addScaledVector(ld, f);
    }));
  };
  tri([0, 17.6, mz.z + 0.6], [0, 21.3, mz.z + 8.8], [0, 9.9, mz.z + 11.2], [0, 9.4, mz.z + 0.7], 1.2, 1);
  tri([0, 25.3, MASTS[0].z - 0.9], [0, 25.3, MASTS[0].z - 0.9], [0, 9.0, -23.5], [0, 10.9, -42.6], 1.3, -1);
  tri([0, 19.3, MASTS[0].z - 0.9], [0, 19.3, MASTS[0].z - 0.9], [0, 8.0, -21.5], [0, 9.7, -37.2], 1.0, -1);

  const fg = withPivot(furled.build(), (p, o) => {
    // each lump shrinks onto its own yard
    let best = pivots[0], bd = 1e9;
    for (const pv of pivots) { const d = Math.abs(p.y - 0.36 - pv.y) + Math.abs(p.z - pv.z) * 0.2; if (d < bd) { bd = d; best = pv; } }
    o.set(p.x, best.y, best.z);
  });
  const sg = withPivot(set.build(), (p, o) => {
    let best = pivots[0], bd = 1e9;
    for (const pv of pivots) { if (p.y > pv.y + 0.1 || p.y < pv.y0) continue; const d = Math.abs(p.z + 1 - pv.z) + (pv.y - p.y) * 0.02; if (d < bd) { bd = d; best = pv; } }
    o.set(p.x, best.y, best.z);
  });
  return { furled: fg, set: mergeGeometries([sg, ...foreAft], false)! };
}

function buildRigging(): THREE.BufferGeometry {
  const pts: number[] = [];
  const line = (a: V3, b: V3) => pts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  MASTS.forEach((m, mi) => {
    const t = (m.z + L / 2) / L;
    // shrouds down to the rails, with ratlines between them
    for (const s of [-1, 1]) {
      const feet: V3[] = [];
      for (let i = 0; i < 4; i++) {
        const z = m.z - 0.6 + i * 1.3, tt = (z + L / 2) / L;
        const foot: V3 = [s * (hullX(tt, gunY(tt)) + 0.05), gunY(tt), z];
        feet.push(foot);
        line(foot, [s * 0.6, m.platform, m.z - 0.2 + (i - 1.5) * 0.25]);
      }
      for (let k = 1; k < 14; k++) {
        const f = k / 14;
        for (let i = 0; i < 3; i++) {
          const a = feet[i], b = feet[i + 1];
          const ta: V3 = [s * 0.6, m.platform, m.z - 0.2 + (i - 1.5) * 0.25], tb: V3 = [s * 0.6, m.platform, m.z - 0.2 + (i - 0.5) * 0.25];
          line([a[0] + (ta[0] - a[0]) * f, a[1] + (ta[1] - a[1]) * f, a[2] + (ta[2] - a[2]) * f], [b[0] + (tb[0] - b[0]) * f, b[1] + (tb[1] - b[1]) * f, b[2] + (tb[2] - b[2]) * f]);
        }
      }
      // topmast shrouds from the platform edge
      for (let i = 0; i < 2; i++) line([s * 1.6, m.platform + 0.2, m.z - 0.6 + i * 0.9], [s * 0.15, m.top - 2.5, m.z - 0.3]);
      // back stays
      line([s * (hullX(t + 0.06, gunY(t + 0.06))), gunY(t + 0.06), m.z + 4], [0, m.top - 1, m.z - 0.2]);
      // braces and lifts from the yard-arms
      for (const yd of m.yards) {
        const z = m.z - m.r - 0.35;
        line([s * yd.w / 2, yd.y, z], [0, Math.min(m.top - 0.3, yd.y + 4.5), m.z - 0.3]);
        line([s * yd.w / 2, yd.y, z], [s * (hullX(Math.min(0.98, t + 0.14), 6) + 0.1), gunY(Math.min(0.98, t + 0.14)), m.z + 8.5]);
      }
    }
    // stays running forward
    const fwd: V3 = mi === 0 ? [0, 9.4, -38] : [0, MASTS[mi - 1].platform, MASTS[mi - 1].z];
    line([0, m.platform, m.z - 0.4], fwd);
    const fwd2: V3 = mi === 0 ? BOWSPRIT_B : [0, MASTS[mi - 1].top - 3, MASTS[mi - 1].z];
    line([0, m.top - 0.6, m.z - 0.2], fwd2);
  });
  line([0, 25.5, MASTS[0].z - 0.8], [0, 10.8, -42.5]);
  line(BOWSPRIT_B, [0, 6.2, -36.9]); line([0, 6.2, -36.9], [0, 3.2, -30.8]);
  line([0, 21.5, MASTS[2].z + 9], [0, MASTS[2].top - 1, MASTS[2].z]);
  line([0, 9.6, MASTS[2].z + 11.5], [0, gunY(1), L / 2 - 0.3]);
  const g = new THREE.BufferGeometry();
  const n = pts.length / 3, col = new Float32Array(n * 3).fill(1), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) nor[i * 3 + 1] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** Where icicles hang: along every yard, the platforms, the rails and the bowsprit. */
function icicleSpots(): { p: V3; len: number }[] {
  const out: { p: V3; len: number }[] = [];
  const r = rng(23);
  for (const m of MASTS) {
    for (const yd of m.yards) {
      const z = m.z - m.r - 0.35, n = Math.round(yd.w / 0.55);
      for (let i = 0; i < n; i++) out.push({ p: [-yd.w / 2 + ((i + r() * 0.8) / n) * yd.w, yd.y - 0.12, z + (r() - 0.5) * 0.2], len: 0.5 + r() * r() * 2.4 });
    }
    for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2; out.push({ p: [Math.cos(a) * 1.6, m.platform - 0.1, m.z - 0.2 + Math.sin(a) * 1.5], len: 0.4 + r() * 1.6 }); }
  }
  for (let i = 0; i < 70; i++) {
    const t = 0.03 + r() * 0.95, s = r() < 0.5 ? -1 : 1;
    out.push({ p: [s * (hullX(t, gunY(t)) + 0.1), gunY(t) - 0.05, zOf(t)], len: 0.4 + r() * 1.3 });
  }
  for (let i = 0; i < 16; i++) { const f = r(); out.push({ p: [(r() - 0.5) * 0.3, 6.0 + f * 5.0, -27.5 - f * 16], len: 0.4 + r() * 1.5 }); }
  return out;
}

export function createShip(): ShipModel {
  const group = new THREE.Group();
  group.name = 'ship';
  const uFrost = { value: 0 }, uSails = { value: 0 }, uTime = { value: 0 };

  // wood: hull, deck, spars. Frost pales it, most on surfaces that face up.
  const wood = stdMat({ roughness: 0.82 });
  wood.onBeforeCompile = (sh) => {
    sh.uniforms.uFrost = uFrost;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostN;\nvarying vec3 vFrostP;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvFrostN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrostP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFrost;\nvarying vec3 vFrostN;\nvarying vec3 vFrostP;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float up = clamp(vFrostN.y * 0.5 + 0.55, 0.0, 1.0);
          float grain = sin(vFrostP.x * 3.1 + vFrostP.y * 5.3) * sin(vFrostP.z * 2.7 - vFrostP.y * 4.1) * 0.5 + 0.5;
          float f = uFrost * clamp(mix(0.5, 1.0, up) + (grain - 0.5) * 0.35, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.92, 0.97), f);
        }`);
  };
  wood.customProgramCacheKey = () => 'ship-wood';

  const g = new Geo();
  buildHull(g); buildDeck(g); buildSpars(g);
  const hull = new THREE.Mesh(g.build(), wood);
  hull.name = 'ship-hull';
  group.add(hull);

  const lg = new Geo(); buildLights(lg);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x131a20, emissive: 0xffb65a, emissiveIntensity: 0, roughness: 0.4, vertexColors: false });
  const lights = new THREE.Mesh(lg.build(), lightMat);
  lights.name = 'ship-lights';
  group.add(lights);

  const sg = buildSails();
  const furled = new THREE.Mesh(sg.furled, furlMaterial(false, uSails, uTime, uFrost));
  const sails = new THREE.Mesh(sg.set, furlMaterial(true, uSails, uTime, uFrost));
  furled.name = 'ship-furled'; sails.name = 'ship-sails';
  sails.frustumCulled = false; sails.visible = false;
  group.add(furled, sails);

  const ropeMat = new THREE.LineBasicMaterial({ color: ROPE, vertexColors: true });
  const rigging = new THREE.LineSegments(buildRigging(), ropeMat);
  rigging.name = 'ship-rigging';
  group.add(rigging);

  // icicles: one instanced cone, hung tip down; they shrink away as the frost goes
  const spots = icicleSpots();
  const coneGeo = new THREE.ConeGeometry(0.11, 1, 5, 1, true);
  coneGeo.rotateX(Math.PI); coneGeo.translate(0, -0.5, 0);
  coneGeo.deleteAttribute('uv');
  coneGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(coneGeo.getAttribute('position').count * 3).fill(1), 3));
  const iceMat = new THREE.MeshStandardMaterial({ color: 0xe3f3fb, emissive: 0x6fb4d8, emissiveIntensity: 0.25, roughness: 0.15, transparent: true, opacity: 0.92 });
  iceMat.onBeforeCompile = (sh) => {
    sh.uniforms.uFrost = uFrost;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFrost;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= vec3(mix(0.4, 1.0, uFrost), uFrost, mix(0.4, 1.0, uFrost));');
  };
  iceMat.customProgramCacheKey = () => 'ship-icicle';
  const icicles = new THREE.InstancedMesh(coneGeo, iceMat, spots.length);
  icicles.name = 'ship-icicles';
  const m4 = new THREE.Matrix4();
  spots.forEach((s, i) => icicles.setMatrixAt(i, m4.makeScale(0.7 + s.len * 0.35, s.len, 0.7 + s.len * 0.35).setPosition(s.p[0], s.p[1], s.p[2])));
  icicles.frustumCulled = false;
  group.add(icicles);

  // the pennant at the main-mast head
  const PN = 14, PLEN = 8.5;
  const pPos = new Float32Array((PN + 1) * 2 * 3), pCol = new Float32Array((PN + 1) * 2 * 3), pIdx: number[] = [];
  const o1 = new THREE.Color(0xf29a1f), o2 = new THREE.Color(0xffc24a);
  for (let i = 0; i <= PN; i++) for (let k = 0; k < 2; k++) { const c = i % 4 < 2 ? o1 : o2; pCol.set([c.r, c.g, c.b], (i * 2 + k) * 3); }
  for (let i = 0; i < PN; i++) pIdx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pPos.length), 3));
  pGeo.setIndex(pIdx);
  const pMat = stdMat({ side: THREE.DoubleSide, roughness: 0.9, emissive: 0xdff2fb, emissiveIntensity: 0 });
  const pennant = new THREE.Mesh(pGeo, pMat);
  pennant.name = 'ship-pennant'; pennant.frustumCulled = false;
  group.add(pennant);
  const head = new THREE.Vector3(0, MASTS[1].top - 0.1, MASTS[1].z - MASTS[1].r * 0.9 + 0.25);

  const ropeBase = new THREE.Color(ROPE), frostCol = new THREE.Color(0xdcecf4);
  const update = (_dt: number, s: { t: number; frost: number; sails: number; glow: number }) => {
    const frost = Math.min(1, Math.max(0, s.frost)), set = Math.min(1, Math.max(0, s.sails)), glow = Math.min(1, Math.max(0, s.glow));
    uFrost.value = frost; uSails.value = set; uTime.value = s.t;
    sails.visible = set > 0.004;
    furled.visible = set < 0.996;
    icicles.visible = frost > 0.01;
    lightMat.emissiveIntensity = glow * 3.2;
    lightMat.color.setHex(0x131a20).lerp(frostCol, frost * 0.5);
    ropeMat.color.copy(ropeBase).lerp(frostCol, frost * 0.85);
    pMat.emissiveIntensity = frost * 0.45;
    // the pennant: stiff with ice in winter, streaming in spring
    const live = 1 - frost * 0.92, len = PLEN * (0.45 + 0.55 * Math.max(set, 1 - frost));
    for (let i = 0; i <= PN; i++) {
      const f = i / PN, x = f * len;
      const wave = Math.sin(s.t * 5.2 - f * 9) * 0.5 * f * live + Math.sin(s.t * 2.1 - f * 4) * 0.35 * f * live;
      const droop = f * f * (2.2 * frost + 0.5);
      const w = 0.55 * (1 - f * 0.85);
      const px = head.x + x * 0.86, pz = head.z + x * 0.5 + wave;
      const o = i * 6;
      pPos[o] = px; pPos[o + 1] = head.y - droop + w + wave * 0.25; pPos[o + 2] = pz;
      pPos[o + 3] = px; pPos[o + 4] = head.y - droop - w + wave * 0.25; pPos[o + 5] = pz;
    }
    pGeo.getAttribute('position').needsUpdate = true;
    pGeo.computeVertexNormals();
  };
  update(0, { t: 0, frost: 1, sails: 0, glow: 0 });
  return { group, update };
}
