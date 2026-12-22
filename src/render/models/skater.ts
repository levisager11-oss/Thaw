// The skater: the player, and friends in co-op in another colour. Dressed for the cold: a quilted parka with its hood
// down, a knitted hat and scarf, mittens, wool trousers, socks rolled over leather boots, a canvas rucksack. One skin
// over a small set of bones, posed by targets (ankles and hands are placed, knees and elbows follow), so every pose
// blends into the next.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2 } from '../../core/rng';
import { SURF } from '../surface';
import { Geo, madeOf, stdMat, type PartOpts, type V3 } from './geo';

export interface SkaterPose {
  t: number; speed: number;
  lean: number;          // -1 to 1, positive leans to the right (+x)
  stride: number;        // phase of the skating stride, radians
  airborne: boolean; y: number; spin: number;
  cutting: boolean; cutProgress: number;
  drifting: boolean; braking: boolean;
  tool: number;
}
export interface SkaterModel {
  group: THREE.Group;
  toolTip: THREE.Object3D;
  /** Where the breath comes from. */
  mouth: THREE.Object3D;
  update(dt: number, p: SkaterPose): void;
  setTool(i: number): void;
  setColor(c: number): void;
}

const ANKLE = 0.1, THIGH = 0.43, SHIN = 0.43, UPPER = 0.28, FORE = 0.27;
const SHOULDER_X = 0.2, SHOULDER_Y = 0.47, NECK_Y = 0.55;
const DOWN = new THREE.Vector3(0, -1, 0);
const TAU = Math.PI * 2;

// jacket vertices are built in "magenta x shade" and recoloured by setColor
const JACKET = (shade: number) => new THREE.Color().setRGB(shade, 0, shade);
const TROUSERS = 0x232c38, SKIN = 0xe9c6a2, CREAM = 0xf3ecdc, MARIGOLD = 0xf29a1f, BOOT = 0x3b2c22, BLADE = 0xe4eff7;
const IRON = 0x30353b, STEEL = 0xaab4bb, WOOD = 0x9a6b3c, ORANGE = 0xe8642a;
const CANVAS = 0x6d6a48, STRAP = 0x5b3a22, FUR = 0xb59a78, HAIR = 0x5a3a22, SOCK = 0xcfc6b2, RUBBER = 0x1b1d20;
const MADE = madeOf({
  cloth: [TROUSERS, CANVAS], skin: [SKIN], knit: [CREAM, MARIGOLD, SOCK], leather: [BOOT, STRAP], metal: [BLADE, STEEL, 0xcfd8de],
  rust: [IRON], wood: [WOOD], paint: [ORANGE, 0xc23b2e, 0xd9483a, 0xb5482c, 0x2a2c30], rubber: [RUBBER], brass: [0xc9773a], fur: [FUR, HAIR],
});

let sharedMat: THREE.MeshStandardMaterial | null = null;
let sharedScarfMat: THREE.MeshStandardMaterial | null = null;
const bodyMat = () => (sharedMat ??= stdMat({ roughness: 0.8 }, 0.12));
const scarfMat = () => (sharedScarfMat ??= stdMat({ roughness: 0.9, side: THREE.DoubleSide }));

interface ToolDef {
  build(g: Geo): void;
  tip: V3;
  gripR: V3; gripL: V3 | null;
  stow: { pos: V3; rot: V3; scale: number };
}

export const TOOL_DEFS: ToolDef[] = [
  { // ice pick: a short-handled pick, swung with one hand. Origin at the grip, handle along +y.
    build(g) {
      g.cyl(0.018, 0.022, 0.5, [0, 0.2, 0], WOOD, { seg: 6 });
      g.cyl(0.026, 0.026, 0.07, [0, 0.43, 0], IRON, { seg: 6 });
      g.shape([[-0.04, 0.03], [0.05, 0.035], [0.27, -0.02], [0.05, -0.03], [-0.04, -0.03], [-0.1, -0.012], [-0.1, 0.012]], 0.035, [0, 0.43, 0], STEEL, { rot: [0, Math.PI / 2, 0], bevel: 0.006 });
    },
    tip: [0, 0.41, -0.27], gripR: [0, 0, 0], gripL: null,
    stow: { pos: [0.02, 0.2, 0.29], rot: [0, 0, 0.5], scale: 1 },
  },
  { // hand saw: a long ice saw worked up and down with both hands on a T-handle. Origin where it meets the ice.
    build(g) {
      const teeth: [number, number][] = [[0.05, 1.0], [0.05, -0.4], [-0.03, -0.4]];
      for (let i = 0; i < 11; i++) { teeth.push([-0.075, -0.36 + i * 0.12]); teeth.push([-0.035, -0.3 + i * 0.12]); }
      teeth.push([-0.035, 1.0]);
      g.shape(teeth, 0.008, [0, 0, 0], STEEL, { rot: [0, Math.PI / 2, 0] });
      g.cyl(0.018, 0.018, 0.14, [0, 1.06, 0], IRON, { seg: 5 });
      g.cyl(0.024, 0.024, 0.4, [0, 1.13, 0], WOOD, { rot: [0, 0, Math.PI / 2], seg: 6 });
    },
    tip: [0, 0.02, -0.06], gripR: [0.15, 1.13, 0], gripL: [-0.15, 1.13, 0],
    stow: { pos: [0.06, 0.0, 0.30], rot: [0, 0, -0.12], scale: 0.55 },
  },
  { // auger: a spiral bit cranked into the ice. Origin where it meets the ice.
    build(g) {
      g.cyl(0.016, 0.016, 1.12, [0, 0.58, 0], STEEL, { seg: 6 });
      for (let i = 0; i < 5; i++) g.torus(0.07, 0.018, [0, 0.03 + i * 0.085, 0], i % 2 ? 0xc23b2e : 0xd9483a, { rot: [Math.PI / 2 - 0.42, i * 1.3, 0], seg: 9, tube: 4, scale: [1, 1, 0.5] });
      g.cone(0.035, 0.08, [0, -0.03, 0], IRON, { rot: [Math.PI, 0, 0], seg: 6 });
      g.rod([0, 0.96, 0], [0.17, 0.96, 0], 0.014, STEEL, { seg: 5 });
      g.cyl(0.024, 0.024, 0.14, [0.17, 0.99, 0], WOOD, { seg: 6 });
      g.sphere(0.04, [0, 1.16, 0], WOOD, { seg: 7 });
    },
    tip: [0, 0.02, 0], gripR: [0.17, 1.02, 0], gripL: [0, 1.17, 0],
    stow: { pos: [0.02, 0.02, 0.31], rot: [0.05, 0, 0.3], scale: 0.6 },
  },
  { // chainsaw. Origin at the engine, bar pointing -z.
    build(g) {
      g.box([0.17, 0.2, 0.3], [0, 0, 0.02], ORANGE);
      g.box([0.18, 0.08, 0.2], [0, 0.12, 0.04], 0x2a2c30);
      g.shape([[-0.14, 0.045], [-0.62, 0.04], [-0.7, 0], [-0.62, -0.04], [-0.14, -0.045]], 0.016, [0, -0.03, 0], STEEL, { rot: [0, -Math.PI / 2, 0], bevel: 0.004 });
      g.shape([[-0.14, 0.058], [-0.63, 0.052], [-0.725, 0], [-0.63, -0.052], [-0.14, -0.058]], 0.008, [0, -0.03, 0], 0x1b1d20, { rot: [0, -Math.PI / 2, 0] });
      g.tube([[-0.11, -0.06, -0.08], [-0.12, 0.17, -0.1], [0, 0.22, -0.1], [0.12, 0.17, -0.1], [0.11, -0.06, -0.08]], 0.014, 0x1b1d20, { seg: 4, res: 10 });
      g.tube([[0, 0.1, 0.16], [0, 0.12, 0.3], [0, 0.0, 0.33], [0, -0.07, 0.18]], 0.018, 0x1b1d20, { seg: 4, res: 8 });
    },
    tip: [0, -0.03, -0.7], gripR: [0, 0.06, 0.31], gripL: [0, 0.22, -0.1],
    stow: { pos: [0, 0.22, 0.35], rot: [-Math.PI / 2 - 0.2, 0, 0.4], scale: 0.85 },
  },
  { // hot-water drill: a steaming lance fed from a tank on the back. Origin where it meets the ice.
    build(g) {
      g.cyl(0.02, 0.02, 1.0, [0, 0.6, 0], STEEL, { seg: 6 });
      g.cone(0.045, 0.14, [0, 0.07, 0], 0xc9773a, { rot: [Math.PI, 0, 0], seg: 7 });
      g.cyl(0.05, 0.05, 0.12, [0, 0.24, 0], 0xb5482c, { seg: 8 });
      for (const y of [0.34, 0.4, 0.46]) g.torus(0.04, 0.008, [0, y, 0], 0xc9773a, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 4 });
      g.cyl(0.02, 0.02, 0.36, [0, 0.98, 0], 0x1b1d20, { rot: [0, 0, Math.PI / 2], seg: 5 });
      g.sphere(0.035, [0, 1.11, 0], 0xb5482c, { seg: 6 });
      g.tube([[0, 1.1, 0], [0, 1.22, 0.18], [0, 1.12, 0.4], [0, 0.98, 0.5]], 0.016, 0x1b1d20, { seg: 4, res: 9 });
    },
    tip: [0, 0.02, 0], gripR: [0.15, 0.98, 0], gripL: [-0.15, 0.98, 0],
    stow: { pos: [0.16, 0.02, 0.27], rot: [0.1, 0, -0.1], scale: 0.6 },
  },
  { // cutting rig: a walk-behind frame of three circular blades. Origin on the ice under the blades.
    build(g) {
      for (const s of [-1, 1]) {
        g.tube([[s * 0.48, 0.03, -0.6], [s * 0.48, 0.02, -0.4], [s * 0.48, 0.02, 0.4], [s * 0.48, 0.07, 0.52]], 0.018, STEEL, { seg: 4, res: 8 });
        g.rod([s * 0.48, 0.04, 0.38], [s * 0.26, 0.96, 0.86], 0.016, IRON, { seg: 5 });
        g.cyl(0.024, 0.024, 0.16, [s * 0.27, 0.97, 0.9], 0x1b1d20, { rot: [Math.PI / 2 - 0.4, 0, 0], seg: 6 });
        g.box([0.04, 0.2, 0.04], [s * 0.48, 0.13, -0.38], IRON);
        g.box([0.04, 0.2, 0.04], [s * 0.48, 0.13, 0.36], IRON);
      }
      g.box([1.02, 0.05, 0.05], [0, 0.24, -0.38], ORANGE);
      g.box([1.02, 0.05, 0.05], [0, 0.24, 0.36], ORANGE);
      for (const s of [-1, 1]) g.box([0.05, 0.05, 0.78], [s * 0.49, 0.24, -0.01], ORANGE);
      for (const x of [-0.32, 0, 0.32]) {
        g.cyl(0.24, 0.24, 0.012, [x, 0.16, -0.05], 0xcfd8de, { rot: [0, 0, Math.PI / 2], seg: 14 });
        g.cyl(0.05, 0.05, 0.05, [x, 0.16, -0.05], IRON, { rot: [0, 0, Math.PI / 2], seg: 6 });
        g.add(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 8, 1, true, -Math.PI / 2, Math.PI), [x, 0.16, -0.05], ORANGE, { rot: [0, 0, Math.PI / 2] });
      }
      g.rod([-0.5, 0.16, -0.05], [0.5, 0.16, -0.05], 0.018, IRON, { seg: 5 });
      g.box([0.34, 0.2, 0.26], [0, 0.37, 0.2], 0x2a2c30);
      g.cyl(0.03, 0.03, 0.16, [0.1, 0.52, 0.25], IRON, { seg: 5 });
      g.rod([-0.26, 0.9, 0.84], [0.26, 0.9, 0.84], 0.012, IRON, { seg: 4 });
    },
    tip: [0, 0.02, -0.25], gripR: [0.27, 0.99, 0.94], gripL: [-0.27, 0.99, 0.94],
    stow: { pos: [0, 0.3, 0.39], rot: [Math.PI / 2 - 0.1, 0, 0], scale: 0.42 },
  },
];

/** Place a two-part limb: `upper` hangs from its own position, `lower` is its child at the joint. */
const _d = new THREE.Vector3(), _perp = new THREE.Vector3(), _up = new THREE.Vector3(), _low = new THREE.Vector3(), _qi = new THREE.Quaternion();
function solveLimb(upper: THREE.Object3D, lower: THREE.Object3D, target: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3): void {
  _d.copy(target).sub(upper.position);
  const raw = _d.length() || 1e-5;
  const len = Math.min(l1 + l2 - 0.004, Math.max(Math.abs(l1 - l2) + 0.004, raw));
  _d.multiplyScalar(1 / raw);
  const a = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len))));
  _perp.copy(hint).addScaledVector(_d, -hint.dot(_d));
  if (_perp.lengthSq() < 1e-6) _perp.set(1, 0, 0).addScaledVector(_d, -_d.x);
  _perp.normalize();
  _up.copy(_d).multiplyScalar(Math.cos(a)).addScaledVector(_perp, Math.sin(a));
  _low.copy(_d).multiplyScalar(len).addScaledVector(_up, -l1).normalize();
  upper.quaternion.setFromUnitVectors(DOWN, _up);
  _qi.copy(upper.quaternion).invert();
  _low.applyQuaternion(_qi);
  lower.quaternion.setFromUnitVectors(DOWN, _low);
}

/** Everything that defines a pose; poses are blended number by number. */
interface Pose {
  hipY: number; hipX: number; hipZ: number;
  bend: number; twist: number;                 // torso pitch (forward) and yaw
  roll: number; pitch: number; yaw: number;    // whole body, around the skates
  head: number;                                // head pitch, relative to the torso
  footL: THREE.Vector3; footR: THREE.Vector3; yawL: number; yawR: number;
  handL: THREE.Vector3; handR: THREE.Vector3;
}
const newPose = (): Pose => ({
  hipY: 0.9, hipX: 0, hipZ: 0, bend: 0.1, twist: 0, roll: 0, pitch: 0, yaw: 0, head: 0,
  footL: new THREE.Vector3(-0.11, ANKLE, 0), footR: new THREE.Vector3(0.11, ANKLE, 0), yawL: 0, yawR: 0,
  handL: new THREE.Vector3(-0.3, 0.9, 0), handR: new THREE.Vector3(0.3, 0.9, 0),
});
const NUM_KEYS = ['hipY', 'hipX', 'hipZ', 'bend', 'twist', 'roll', 'pitch', 'yaw', 'head', 'yawL', 'yawR'] as const;
const VEC_KEYS = ['footL', 'footR', 'handL', 'handR'] as const;
function mixPose(into: Pose, b: Pose, w: number): void {
  if (w <= 0) return;
  for (const k of NUM_KEYS) into[k] += (b[k] - into[k]) * w;
  for (const k of VEC_KEYS) into[k].lerp(b[k], w);
}
const ease = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// ---------- the body ----------
const sst = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A value from a list of [where, value...] rows, smoothly between them. */
function along(rows: number[][], x: number, k: number): number {
  if (x <= rows[0][0]) return rows[0][k];
  for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) return mix(rows[i - 1][k], rows[i][k], sst(rows[i - 1][0], rows[i][0], x));
  return rows[rows.length - 1][k];
}
const BONES = ['hips', 'torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'legUL', 'legLL', 'legUR', 'legLR', 'footL', 'footR'] as const;
type BoneName = (typeof BONES)[number];
type Skin = (p: THREE.Vector3) => [BoneName, BoneName, number];   // two bones, and how much of the second

/** The dressed body in its rest position (standing, arms down, the hip joint at the origin), with its bones' weights. */
let bodyGeo: THREE.BufferGeometry | null = null;
function bodyGeometry(): THREE.BufferGeometry {
  if (bodyGeo) return bodyGeo;
  const parts: THREE.BufferGeometry[] = [];
  const add = (skin: Skin, make: (g: Geo) => void) => {
    const g = new Geo(false, MADE); make(g);
    const geo = g.build(), pos = geo.getAttribute('position'), n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const [a, b, w] = skin(p.fromBufferAttribute(pos, i));
      si[i * 4] = BONES.indexOf(a); si[i * 4 + 1] = BONES.indexOf(b); sw[i * 4] = 1 - w; sw[i * 4 + 1] = w;
    }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    parts.push(geo);
  };
  const rigid = (b: BoneName): Skin => () => [b, b, 0];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** A ring that is not quite round: half its width, how far it reaches forward (-z) and back. */
  const oval = (y: number, w: number, f: number, b: number, n: number, e = 2.35, cx = 0, cz = 0) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), -1 / e);
    return V(cx + c * k * w, y, cz + s * k * (s < 0 ? f : b));
  });
  /** A down jacket's quilting: puffs between seams, softly creased. */
  const puff = (s: number, step: number) => Math.pow(Math.abs(Math.sin((Math.PI * s) / step)), 0.55);
  /** The stitched line between two puffs lies in shade. */
  const seam = (s: number, step: number) => 1 - 0.5 * Math.exp(-Math.pow((((s / step) % 1 + 1) % 1 - (((s / step) % 1 + 1) % 1 > 0.5 ? 1 : 0)) * step / 0.0085, 2));
  const cloth: PartOpts = { surf: 'cloth', closed: true } as PartOpts & { closed: boolean };

  // ----- the parka -----
  const T = [[-0.19, 0.212, 0.15, 0.16], [-0.1, 0.212, 0.148, 0.16], [0.02, 0.19, 0.128, 0.138], [0.1, 0.168, 0.11, 0.116], [0.22, 0.182, 0.12, 0.126], [0.34, 0.202, 0.13, 0.138], [0.42, 0.204, 0.12, 0.134], [0.475, 0.176, 0.1, 0.116], [0.52, 0.12, 0.084, 0.1], [0.57, 0.088, 0.08, 0.09]];
  const Q = 0.083;
  const coat: Skin = (p) => {
    if (p.y < 0) {      // the skirt of the coat goes along with the thighs
      const k = sst(0.0, -0.12, p.y) * 0.9 * sst(-0.01, 0.07, Math.abs(p.x));
      return ['hips', p.x < 0 ? 'legUL' : 'legUR', k];
    }
    return ['hips', 'torso', sst(-0.05, 0.2, p.y)];
  };
  add(coat, (g) => {
    const rings: THREE.Vector3[][] = [];
    for (let i = 0; i <= 92; i++) {
      const y = mix(-0.19, 0.57, i / 92), q = y < 0.5 ? puff(y + 0.19, Q) : 0.8;
      const w = along(T, y, 1), f = along(T, y, 2), b = along(T, y, 3);
      const ring = oval(y, w, f, b, 28);
      ring.forEach((p, k) => {
        const a = (k / 28) * TAU, crease = (fbm2(a * 2.2 + 3, y * 13, 5, 2) - 0.5) * 0.012;
        const m = 1 + (q * 0.014 - 0.006 + crease * (y < 0.5 ? 1 : 0.2)) / Math.hypot(p.x, p.z);
        p.x *= m; p.z *= m;
      });
      rings.push(ring);
    }
    // the shoulders and the lowest quilt are a darker cloth
    g.loft(rings, JACKET(0.9), { ...cloth, flip: true, paint: (p, _n, out) => { const s = (1 - 0.42 * sst(0.375, 0.385, p.y) - 0.35 * sst(-0.17, -0.18, p.y)) * (p.y < 0.5 ? seam(p.y + 0.19, Q) : 1); out.setRGB(out.r * s, 0, out.r * s); } });
    const inner = oval(-0.186, 0.185, 0.118, 0.13, 28); g.cap(inner, JACKET(0.18), { surf: 'cloth' });
  });
  add((p) => ['hips', 'torso', sst(-0.05, 0.2, p.y)], (g) => {
    // zip, storm flap, chest pockets with their flaps
    for (let i = 0; i < 9; i++) { const y = -0.12 + i * 0.075, z = -(along(T, y, 2) + 0.012); g.box([0.034, 0.078, 0.012], [0.004, y, z], JACKET(0.42), { surf: 'cloth' }); }
    for (const s of [-1, 1]) {
      g.box([0.088, 0.085, 0.022], [s * 0.095, 0.27, -0.128], JACKET(0.8), { surf: 'cloth', rot: [0.04, s * -0.26, 0] });
      g.box([0.094, 0.028, 0.028], [s * 0.095, 0.315, -0.132], JACKET(0.5), { surf: 'cloth', rot: [0.04, s * -0.26, 0] });
      g.sphere(0.007, [s * 0.098, 0.308, -0.149], BLADE, { seg: 5 });
    }
    // the hood lies on the shoulders, edged with fur
    g.add(new THREE.TorusGeometry(0.105, 0.05, 10, 22, Math.PI * 1.25), [0, 0.515, 0.055], JACKET(0.72), { surf: 'cloth', rot: [Math.PI / 2 - 0.35, 0, -Math.PI * 0.125], scale: [1.08, 0.92, 1.2] });
    g.add(new THREE.TorusGeometry(0.128, 0.026, 9, 34, Math.PI * 1.36), [0, 0.565, 0.045], FUR, { rot: [Math.PI / 2 - 0.42, 0, -Math.PI * 0.18], scale: [1.05, 0.95, 1.15] });
  });
  // ----- the scarf round the neck -----
  add((p) => ['torso', 'head', sst(0.55, 0.64, p.y) * 0.6], (g) => {
    g.torus(0.082, 0.036, [0, 0.572, -0.004], MARIGOLD, { rot: [Math.PI / 2 + 0.1, 0, 0], seg: 14, tube: 6, scale: [1.02, 1, 1.15] });
    g.torus(0.075, 0.032, [0.004, 0.612, -0.006], MARIGOLD, { rot: [Math.PI / 2 - 0.12, 0.1, 0], seg: 14, tube: 6, scale: [1, 1, 1.1] });
    g.sphere(0.046, [0.05, 0.572, 0.082], MARIGOLD, { seg: 8, scale: [1.1, 0.9, 0.8] });
  });
  // ----- arms: from inside the shoulder to the wrist, then the mitten -----
  for (const side of [-1, 1]) {
    const U: BoneName = side < 0 ? 'armUL' : 'armUR', L: BoneName = side < 0 ? 'armLL' : 'armLR';
    const sleeve: Skin = (p) => {
      const s = SHOULDER_Y - p.y;            // down the arm
      if (s < 0.14) return ['torso', U, Math.max(sst(-0.05, 0.075, s), sst(0.16, 0.235, Math.abs(p.x)) * 0.85)];
      return [U, L, sst(UPPER - 0.055, UPPER + 0.055, s)];
    };
    add(sleeve, (g) => {
      const R = [[-0.062, 0.004], [-0.052, 0.045], [-0.02, 0.078], [0.05, 0.084], [0.16, 0.073], [UPPER, 0.066], [0.4, 0.064], [0.49, 0.056], [0.52, 0.046]];
      const rings: THREE.Vector3[][] = [];
      for (let i = 0; i <= 64; i++) {
        const s = i === 0 ? -0.062 : mix(-0.052, 0.515, (i - 1) / 63), r = along(R, s, 1) + (s > 0 ? puff(s + 0.02, 0.071) * 0.012 - 0.005 : 0);
        const cx = side * (SHOULDER_X - 0.05 * sst(0.06, -0.06, s)), y = SHOULDER_Y - s;
        rings.push(Array.from({ length: 16 }, (_, k) => {
          const a = (k / 16) * TAU, c = 1 + (fbm2(a * 1.8 + side * 5, s * 16, 9, 2) - 0.5) * 0.16 * sst(0.02, 0.1, s);
          return V(cx + Math.cos(a) * r * c * 0.96, y, Math.sin(a) * r * c * 1.05);
        }));
      }
      g.loft(rings, JACKET(0.88), { ...cloth, paint: (p, _n, out) => { const d = SHOULDER_Y - p.y, s = (1 - 0.42 * sst(0.375, 0.385, p.y)) * (d > 0 ? seam(d + 0.02, 0.071) : 1); out.setRGB(out.r * s, 0, out.r * s); } });
      g.cyl(0.05, 0.054, 0.03, [side * SHOULDER_X, SHOULDER_Y - 0.505, 0], JACKET(0.4), { seg: 9, surf: 'cloth' });
    });
    add(rigid(L), (g) => {
      const x = side * SHOULDER_X, y = SHOULDER_Y - UPPER - FORE;
      // a long ribbed cuff with two stripes, the hand, the thumb
      g.cyl(0.043, 0.047, 0.075, [x, y - 0.004, 0], CREAM, { seg: 9 });
      g.cyl(0.0455, 0.0465, 0.012, [x, y + 0.008, 0], 0xb3362c, { seg: 9, surf: 'knit' }); g.cyl(0.0455, 0.0465, 0.012, [x, y - 0.014, 0], MARIGOLD, { seg: 9 });
      g.sphere(0.05, [x, y - 0.083, -0.004], CREAM, { seg: 9, scale: [0.72, 1.32, 1.02] });
      g.sphere(0.05, [x + side * -0.004, y - 0.118, -0.012], CREAM, { seg: 8, scale: [0.66, 0.85, 0.94] });
      g.capsule(0.019, 0.045, [x - side * 0.02, y - 0.07, -0.046], CREAM, { seg: 6, rot: [0.62, 0, side * -0.18] });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.box([0.012, 0.012, 0.006], [x + side * 0.035, y - 0.085 + Math.sin(a) * 0.022, Math.cos(a) * 0.022], 0xb3362c, { rot: [a, Math.PI / 2, 0], surf: 'knit' }); }
    });
    // ----- legs -----
    const UL: BoneName = side < 0 ? 'legUL' : 'legUR', LL: BoneName = side < 0 ? 'legLL' : 'legLR', F: BoneName = side < 0 ? 'footL' : 'footR';
    const X = side * 0.095;
    add((p) => (p.y > -0.2 ? ['hips', UL, sst(0.06, -0.08, p.y)] : [UL, LL, sst(-THIGH + 0.065, -THIGH - 0.065, p.y)]), (g) => {
      const R = [[-0.06, 0.05], [0.07, 0.072], [0.16, 0.086], [0.22, 0.09], [0.34, 0.08], [THIGH, 0.074], [0.52, 0.073], [0.62, 0.07], [0.72, 0.062], [0.76, 0.066]];
      const rings: THREE.Vector3[][] = [];
      for (let i = 0; i <= 44; i++) {
        const s = mix(-0.06, 0.765, i / 44), r = along(R, s, 1), knee = Math.exp(-Math.pow((s - THIGH) / 0.09, 2)), low = sst(0.6, 0.75, s);
        rings.push(Array.from({ length: 16 }, (_, k) => {
          const a = (k / 16) * TAU, back = Math.max(0, Math.sin(a));
          // wool bags at the knee and bunches above the sock
          const fold = Math.sin(s * 105 + Math.cos(a) * 1.5) * (0.0045 * knee * back + 0.0035 * low) + (fbm2(a * 1.6 + side * 3, s * 9, 21, 2) - 0.5) * 0.014;
          return V(X + Math.cos(a) * (r + fold), -s, Math.sin(a) * (r + fold) * 1.05 + 0.012 * sst(0.5, 0.65, s));
        }));
      }
      g.loft(rings, TROUSERS, { closed: true, paint: (p, _n, out) => { if (p.z < -0.03 && Math.abs(p.y + THIGH) < 0.085) out.multiplyScalar(0.62); } });
    });
    add(rigid(LL), (g) => {
      // the sock, rolled down over the boot
      g.torus(0.062, 0.022, [X, -0.765, 0.012], SOCK, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 6 });
      g.torus(0.06, 0.02, [X, -0.735, 0.012], SOCK, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 6 });
      g.torus(0.0655, 0.0105, [X, -0.75, 0.012], 0xb3362c, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 5, surf: 'knit' });
    });
    // (the top of the boot gives with the ankle)
    add((p) => [F, LL, sst(0.045, 0.15, p.y + THIGH + SHIN) * 0.8], (g) => {
      const Y = -THIGH - SHIN;       // the ankle
      const ring = (z: number, w: number, top: number, bot: number) => Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * TAU, c = Math.cos(a), s = Math.sin(a), e = Math.pow(Math.pow(Math.abs(c), 2.6) + Math.pow(Math.abs(s), 2.6), -1 / 2.6); return V(X + c * e * w, Y + (s > 0 ? mix((top + bot) / 2, top, s * e) : mix((top + bot) / 2, bot, -s * e)), z); });
      const toe: [number, number, number, number][] = [[0.093, 0.012, 0.0, -0.045], [0.083, 0.032, 0.05, -0.054], [0.055, 0.042, 0.09, -0.056], [0.01, 0.044, 0.095, -0.056], [-0.04, 0.043, 0.07, -0.056], [-0.09, 0.047, 0.035, -0.056], [-0.135, 0.046, 0.013, -0.055], [-0.17, 0.037, 0.0, -0.052], [-0.19, 0.022, -0.012, -0.047], [-0.198, 0.006, -0.026, -0.036]];
      g.loft(toe.map((t) => ring(...t)), BOOT, { closed: true });
      const shaft: THREE.Vector3[][] = [];
      for (const [y, r, z] of [[0.05, 0.05, 0.012], [0.08, 0.051, 0.013], [0.11, 0.054, 0.014], [0.135, 0.058, 0.014], [0.143, 0.05, 0.014]] as const) shaft.push(oval(Y + y, r * 0.95, r * 1.1, r, 14, 2.2, X, z));
      g.loft(shaft, BOOT, { closed: true, flip: true });
      g.torus(0.054, 0.012, [X, Y + 0.136, 0.012], FUR, { rot: [Math.PI / 2, 0, 0], seg: 11, tube: 5 });
      // the sole, the welt, laces criss-crossed up the front
      g.box([0.086, 0.013, 0.2], [X, Y - 0.056, -0.045], 0x1d1612, { surf: 'leather' });
      g.box([0.034, 0.008, 0.1], [X, Y + 0.052, -0.062], 0x2a1d15, { rot: [0.72, 0, 0], surf: 'leather' });
      for (let i = 0; i < 6; i++) { const u = i / 5, z = mix(-0.1, -0.036, u), y = mix(0.034, 0.125, u * u * 0.6 + u * 0.4); for (const q of [-1, 1]) g.rod([X - 0.019 * q, Y + y, z], [X + 0.019 * q, Y + y + 0.012, z + 0.009], 0.0032, CREAM, { seg: 4 }); }
      // the blade in its two holders, curling up at the toe
      for (const z of [-0.12, 0.035]) { g.cyl(0.017, 0.026, 0.026, [X, Y - 0.069, z], STEEL, { seg: 8, scale: [0.72, 1, 1.35] }); }
      g.shape([[-0.215, -0.063], [-0.232, -0.068], [-0.236, -0.079], [-0.222, -0.092], [-0.19, -0.1], [0.11, -0.1], [0.118, -0.094], [0.112, -0.08], [-0.17, -0.079], [-0.2, -0.074]], 0.0065, [X, Y, 0], BLADE, { rot: [0, -Math.PI / 2, 0], bevel: 0.0012 });
    });
  }
  // the seat of the trousers
  add(rigid('hips'), (g) => g.sphere(0.12, [0, -0.02, 0.004], TROUSERS, { seg: 9, scale: [1.2, 0.8, 0.82] }));

  // ----- the head -----
  add(rigid('head'), (g) => {
    const H = NECK_Y + 0.02;
    g.cyl(0.05, 0.056, 0.11, [0, H + 0.005, 0.008], SKIN, { seg: 8 });
    const face = new THREE.SphereGeometry(1, 30, 24), p = face.getAttribute('position');
    const bump = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-Math.pow((x - cx) / sx, 2) - Math.pow((y - cy) / sy, 2));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), front = Math.max(0, -z);
      const jaw = 1 - 0.3 * sst(0.0, -1.0, y);
      const X = x * 0.083 * jaw, Y = y * 0.112;
      let Z = z * 0.098 * (z > 0 ? 1.02 : 1 - 0.08 * sst(-0.2, -1, y));
      const nose = bump(x, y, 0, -0.1, 0.13, 0.17) * 0.021 + bump(x, y, 0, -0.2, 0.17, 0.075) * 0.011;
      const eyes = (bump(x, y, -0.36, 0.1, 0.2, 0.13) + bump(x, y, 0.36, 0.1, 0.2, 0.13)) * -0.0075;
      const brow = (bump(x, y, -0.34, 0.28, 0.26, 0.09) + bump(x, y, 0.34, 0.28, 0.26, 0.09)) * 0.0035;
      const cheek = (bump(x, y, -0.5, -0.2, 0.2, 0.2) + bump(x, y, 0.5, -0.2, 0.2, 0.2)) * 0.004;
      const mouth = bump(x, y, 0, -0.47, 0.24, 0.06) * 0.004 - bump(x, y, 0, -0.42, 0.24, 0.02) * 0.002, chin = bump(x, y, 0, -0.78, 0.26, 0.16) * 0.008;
      Z -= (nose + eyes + brow + cheek + mouth + chin) * sst(0.1, 0.5, front);
      p.setXYZ(i, X, Y, Z);
    }
    face.computeVertexNormals();
    const rosy = new THREE.Color(0xd98a72), lip = new THREE.Color(0xb8665a), F = H + 0.118;
    g.add(face, [0, F, 0], SKIN, { paint: (q, _n, out) => {
      if (q.z > -0.02) return;
      const y = (q.y - F) / 0.112, x = q.x / 0.083;
      out.lerp(rosy, 0.55 * Math.min(1, bump(x, y, -0.52, -0.22, 0.24, 0.2) + bump(x, y, 0.52, -0.22, 0.24, 0.2) + bump(x, y, 0, -0.18, 0.16, 0.1)));
      out.lerp(lip, 0.85 * Math.min(1, bump(x, y, 0, -0.45, 0.24, 0.05)));
    } });
    for (const s of [-1, 1]) {
      g.sphere(0.0135, [s * 0.031, F + 0.012, -0.0795], 0xf4f1ea, { seg: 7, surf: 'glass' });
      g.sphere(0.0075, [s * 0.0305, F + 0.0118, -0.0888], 0x3a5a6e, { seg: 6, surf: 'glass' });
      g.sphere(0.0042, [s * 0.0305, F + 0.0118, -0.0938], 0x0b0c0e, { seg: 5, surf: 'glass' });
      g.capsule(0.0036, 0.026, [s * 0.032, F + 0.0325, -0.0905], HAIR, { rot: [0, s * 0.35, Math.PI / 2 + s * 0.14], seg: 5 });
      g.capsule(0.0026, 0.02, [s * 0.031, F + 0.0225, -0.0895], 0x8a5f4c, { rot: [0, s * 0.3, Math.PI / 2 + s * 0.06], seg: 5, surf: 'skin' });
      g.sphere(0.02, [s * 0.081, F - 0.002, 0.004], SKIN, { seg: 6, scale: [0.4, 1.2, 0.8] });
    }
    // hair at the temples and the nape
    for (let i = 0; i < 15; i++) {
      const a = 0.28 + (i / 14) * (Math.PI - 0.56), len = 0.045 + 0.03 * Math.sin(a) + (i % 3) * 0.006;
      const x = Math.cos(a) * 0.084, z = Math.sin(a) * 0.094 + 0.004;
      g.capsule(0.0155, len, [x, F - 0.012 - len * 0.35, z], HAIR, { rot: [Math.sin(a) * -0.2, 0, Math.cos(a) * 0.2], seg: 5 });
    }
    // ----- the hat: ribbed wool, a turned-up brim with a pattern knitted in, a bobble
    const hat: THREE.Vector3[][] = [], N = 48;
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, y = Math.sin(u * Math.PI * 0.5) * 0.128, r = Math.cos(u * Math.PI * 0.5) * 0.1 + 0.004;
      hat.push(Array.from({ length: N }, (_, k) => { const a = (k / N) * TAU, m = r * (1 + 0.022 * Math.cos(a * 24) * (1 - u * 0.7)); return V(Math.cos(a) * m * 0.95, F + 0.035 + y - 0.012 * Math.cos(a - Math.PI / 2) * -1 * (1 - u), Math.sin(a) * m * 1.05 + 0.006 + u * 0.018); }));
    }
    const band = new THREE.Color(0xb3362c), gold = new THREE.Color(MARIGOLD);
    g.loft(hat, CREAM, { closed: true, flip: true, paint: (q, _n, out) => {
      // a row of little diamonds round the hat
      const a = Math.atan2(q.z, q.x) / TAU * 16, y = (q.y - F - 0.092) / 0.017, d = Math.abs(((a % 1) + 1) % 1 - 0.5) * 2 + Math.abs(y);
      if (d < 0.85) out.copy(band); else if (Math.abs(Math.abs(y) - 1.35) < 0.22) out.copy(gold);
    } });
    const brim: THREE.Vector3[][] = [];
    for (let i = 0; i <= 8; i++) {
      const b = (i / 8) * TAU * 0.5 - Math.PI / 2, bulge = Math.cos(b), y = Math.sin(b) * 0.027;
      brim.push(Array.from({ length: N }, (_, k) => { const a = (k / N) * TAU, m = 0.1 + 0.012 * bulge + 0.0028 * Math.cos(a * 24) * bulge; return V(Math.cos(a) * m * 0.955, F + 0.046 + y + 0.014 * Math.sin(a) * -1, Math.sin(a) * m * 1.05 + 0.006); }));
    }
    g.loft(brim, MARIGOLD, { closed: true, flip: true });
    const pom = new THREE.IcosahedronGeometry(0.042, 3), pp = pom.getAttribute('position');
    for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), m = 0.9 + 0.36 * fbm2(x * 130 + 7, y * 130 + z * 90, 3, 2); pp.setXYZ(i, x * m, y * m, z * m); }
    pom.computeVertexNormals();
    g.add(pom, [0, F + 0.182, 0.027], MARIGOLD, { surf: 'fur' });
  });
  bodyGeo = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  return bodyGeo;
}

/** The rucksack: waxed canvas and leather, a blanket roll on top, a tin mug swinging from it. */
function packGeometry(): THREE.BufferGeometry {
  const g = new Geo(false, MADE);
  const sack: THREE.Vector3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, y = mix(0.02, 0.4, u), r = Math.pow(Math.sin(Math.min(1, u * 5 + 0.25) * Math.PI / 2), 0.7) * Math.pow(Math.sin(Math.min(1, (1 - u) * 4 + 0.3) * Math.PI / 2), 0.7);
    sack.push(Array.from({ length: 22 }, (_, k) => { const a = (k / 22) * TAU, c = Math.cos(a), s = Math.sin(a), e = Math.pow(Math.pow(Math.abs(c), 3.6) + Math.pow(Math.abs(s), 3.6), -1 / 3.6), f = 1 + (fbm2(a * 1.7, u * 6, 31, 2) - 0.5) * 0.13; return new THREE.Vector3(c * e * 0.135 * r * f, y, 0.2 + s * e * 0.072 * r * (s > 0 ? f * 1.12 : 1)); }));
  }
  g.loft(sack, CANVAS, { closed: true, flip: true });
  g.cap(sack[12], CANVAS, { flip: false }); g.cap(sack[0], CANVAS, { flip: true });
  // flap with two buckled straps, side pockets
  g.sphere(0.14, [0, 0.36, 0.205], 0x5d5a3c, { seg: 10, scale: [1.0, 0.46, 0.62], surf: 'cloth' });
  for (const s of [-1, 1]) {
    g.box([0.02, 0.19, 0.008], [s * 0.062, 0.275, 0.292], STRAP, { rot: [-0.04, 0, 0] });
    g.box([0.03, 0.024, 0.01], [s * 0.062, 0.215, 0.297], 0xc9a24a, { surf: 'brass' });
    g.sphere(0.052, [s * 0.142, 0.13, 0.2], 0x5d5a3c, { seg: 8, scale: [0.62, 1.4, 0.95], surf: 'cloth' });
    // shoulder straps
    g.tube([[s * 0.085, 0.4, 0.13], [s * 0.1, 0.505, 0.06], [s * 0.112, 0.485, -0.07], [s * 0.118, 0.36, -0.139], [s * 0.135, 0.2, -0.121], [s * 0.176, 0.08, -0.03], [s * 0.15, 0.06, 0.13]], 0.0125, STRAP, { seg: 5, res: 26, scale: [1, 1, 1] });
  }
  g.cyl(0.05, 0.05, 0.32, [0, 0.447, 0.2], 0x8d3b32, { rot: [0, 0, Math.PI / 2], seg: 11, surf: 'cloth' });
  for (const s of [-1, 1]) { g.torus(0.034, 0.007, [s * 0.161, 0.447, 0.2], 0xc9beA6, { rot: [0, Math.PI / 2, 0], seg: 10, tube: 4, surf: 'cloth' }); g.torus(0.0515, 0.0055, [s * 0.085, 0.447, 0.2], STRAP, { rot: [0, Math.PI / 2, 0], seg: 12, tube: 4 }); }
  g.cyl(0.03, 0.027, 0.05, [0.17, 0.05, 0.255], 0x9fb0b8, { seg: 9, open: true, surf: 'metal' });
  g.torus(0.017, 0.0035, [0.2, 0.05, 0.255], 0x9fb0b8, { seg: 8, tube: 4, surf: 'metal' });
  return g.build();
}

export function createSkater(color: number): SkaterModel {
  const mat = bodyMat();
  const group = new THREE.Group();
  group.name = 'skater';
  const lean = new THREE.Group();   // rolls and pitches the body around the skates
  const yaw = new THREE.Group();    // turns the body on the spot (hockey stop)
  group.add(lean); lean.add(yaw);

  // ----- the bones -----
  const bone = Object.fromEntries(BONES.map((n) => { const b = new THREE.Bone(); b.name = n; return [n, b]; })) as Record<BoneName, THREE.Bone>;
  const { hips, torso, head } = bone;
  hips.add(torso); torso.add(head); head.position.set(0, NECK_Y + 0.02, 0);
  const limb = (up: BoneName, low: BoneName, from: THREE.Object3D, x: number, y: number, l: number, end?: BoneName, l2 = 0) => {
    const upper = bone[up], lower = bone[low];
    upper.position.set(x, y, 0); lower.position.set(0, -l, 0); from.add(upper); upper.add(lower);
    if (end) { bone[end].position.set(0, -l2, 0); lower.add(bone[end]); }
    return { upper, lower, foot: end ? bone[end] : lower };
  };
  const mouth = new THREE.Object3D(); mouth.position.set(0, 0.075, -0.115); head.add(mouth);
  const armL = limb('armUL', 'armLL', torso, -SHOULDER_X, SHOULDER_Y, UPPER), armR = limb('armUR', 'armLR', torso, SHOULDER_X, SHOULDER_Y, UPPER);
  const legL = limb('legUL', 'legLL', hips, -0.095, 0, THIGH, 'footL', SHIN), legR = limb('legUR', 'legLR', hips, 0.095, 0, THIGH, 'footR', SHIN);

  const tinted: { attr: THREE.BufferAttribute; shade: Float32Array }[] = [];
  const geo = bodyGeometry().clone();
  {
    const c = geo.getAttribute('color') as THREE.BufferAttribute, shade = new Float32Array(c.count);
    for (let i = 0; i < c.count; i++) { const r = c.getX(i); if (c.getY(i) === 0 && r === c.getZ(i) && r > 0) shade[i] = r; }
    tinted.push({ attr: c, shade });
  }
  const body = new THREE.SkinnedMesh(geo, mat);
  body.name = 'skater-body';
  body.frustumCulled = false;
  body.add(hips);
  yaw.add(body);
  body.updateMatrixWorld(true);
  body.bind(new THREE.Skeleton(BONES.map((n) => bone[n])), new THREE.Matrix4());
  const pack = new THREE.Mesh(packGeometry(), mat);
  torso.add(pack);

  // ----- scarf: a ribbon whose points are laid out behind the neck every frame -----
  const SCARF_N = 7;
  const scarfGeo = new THREE.BufferGeometry();
  const scarfPos = new Float32Array(SCARF_N * 2 * 3);
  {
    const cols = new Float32Array(SCARF_N * 2 * 3), idx: number[] = [];
    const a = new THREE.Color(MARIGOLD), b = new THREE.Color(0xffc24a);
    for (let i = 0; i < SCARF_N; i++) for (let k = 0; k < 2; k++) {
      const c = i >= SCARF_N - 1 ? new THREE.Color(CREAM) : i % 2 ? b : a;
      cols.set([c.r, c.g, c.b], (i * 2 + k) * 3);
    }
    for (let i = 0; i < SCARF_N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    scarfGeo.setAttribute('position', new THREE.BufferAttribute(scarfPos, 3));
    scarfGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    scarfGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(SCARF_N * 2 * 3), 3));
    const su = new Float32Array(SCARF_N * 2 * 4);
    for (let i = 0; i < SCARF_N; i++) for (let k = 0; k < 2; k++) su.set([k * 0.15, i * 0.135, 0, SURF.knit + 0.3], (i * 2 + k) * 4);
    scarfGeo.setAttribute('aSurf', new THREE.BufferAttribute(su, 4));
    scarfGeo.setIndex(idx);
  }
  const scarf = new THREE.Mesh(scarfGeo, scarfMat());
  scarf.frustumCulled = false;
  yaw.add(scarf);
  const scarfPts = Array.from({ length: SCARF_N }, (_, i) => new THREE.Vector3(0, 1.4 - i * 0.12, 0.1));

  // ----- tools -----
  const toolHolder = new THREE.Group();
  const toolTip = new THREE.Object3D();
  const toolMat = stdMat({ roughness: 0.5, metalness: 0.25 });
  const tools = TOOL_DEFS.map((def) => {
    const g = new Geo(false, MADE); def.build(g);
    const m = new THREE.Mesh(g.build(), toolMat);
    m.visible = false;
    toolHolder.add(m);
    return m;
  });
  // the hot-water tank, worn on the back with the drill
  const tank = (() => {
    const g = new Geo(false, MADE);
    g.cyl(0.11, 0.11, 0.36, [0, 0.26, 0.17], 0xb5482c, { seg: 9 });
    g.sphere(0.11, [0, 0.44, 0.17], 0xb5482c, { seg: 8, scale: [1, 0.5, 1] });
    g.cyl(0.03, 0.03, 0.06, [0, 0.52, 0.17], IRON, { seg: 6 });
    g.cyl(0.035, 0.035, 0.012, [0.09, 0.32, 0.24], CREAM, { rot: [Math.PI / 2, 0.6, 0], seg: 7 });
    for (const s of [-1, 1]) g.box([0.03, 0.4, 0.02], [s * 0.1, 0.28, -0.04], 0x1b1d20);
    const m = new THREE.Mesh(g.build(), toolMat);
    m.visible = false; torso.add(m);
    return m;
  })();
  let tool = 0, toolActive = false;
  const placeTool = (active: boolean) => {
    const def = TOOL_DEFS[tool];
    toolActive = active;
    if (active) {
      yaw.add(toolHolder);
      toolHolder.scale.setScalar(1);
    } else {
      torso.add(toolHolder);
      toolHolder.position.set(...def.stow.pos);
      toolHolder.rotation.set(...def.stow.rot);
      toolHolder.scale.setScalar(def.stow.scale);
    }
  };
  const setTool = (i: number) => {
    tool = Math.max(0, Math.min(TOOL_DEFS.length - 1, Math.round(i) || 0));
    tools.forEach((m, k) => (m.visible = k === tool));
    tank.visible = tool === 4; pack.visible = tool !== 4;
    tools[tool].add(toolTip);
    toolTip.position.set(...TOOL_DEFS[tool].tip);
    placeTool(toolActive);
  };
  setTool(0);

  const setColor = (c: number) => {
    const col = new THREE.Color(c);
    for (const { attr, shade } of tinted) {
      for (let i = 0; i < shade.length; i++) if (shade[i] > 0) attr.setXYZ(i, col.r * shade[i], col.g * shade[i], col.b * shade[i]);
      attr.needsUpdate = true;
    }
  };
  setColor(color);

  // ----- posing -----
  const pose = newPose(), tmp = newPose();
  const w = { drift: 0, brake: 0, air: 0, cut: 0, push: 0, side: 1 };
  let lastStride: number | null = null;
  const kneeHint = new THREE.Vector3(), elbowHint = new THREE.Vector3();
  const tgt = new THREE.Vector3(), gripW = new THREE.Vector3();
  const torsoQ = new THREE.Quaternion(), torsoQi = new THREE.Quaternion(), footQ = new THREE.Quaternion(), legQ = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const toolM = new THREE.Matrix4();

  const strideFoot = (out: THREE.Vector3, theta: number, side: number, amp: number, sf: number): number => {
    const th = ((theta % TAU) + TAU) % TAU;
    const hx = side * 0.11, hz = 0.02;
    const ex = side * (0.36 + 0.16 * sf), ez = 0.3 + 0.08 * sf;
    let x: number, y = ANKLE, z: number, turnOut: number;
    if (th < Math.PI) {              // the push: out to the side and back, blade on the ice
      const e = ease(th / Math.PI);
      x = hx + (ex - hx) * e; z = hz + (ez - hz) * e; turnOut = e;
    } else {                          // the recovery: lifted, swung in behind and set down under the body
      const u = (th - Math.PI) / Math.PI, r = ease(u);
      x = ex + (hx - ex) * r; z = ez + (hz - ez) * r + 0.2 * Math.sin(u * Math.PI);
      y = ANKLE + 0.2 * Math.sin(u * Math.PI); turnOut = 1 - r;
    }
    out.set(hx + (x - hx) * amp, ANKLE + (y - ANKLE) * amp, hz + (z - hz) * amp);
    return -side * 0.45 * turnOut * amp;
  };

  const update = (dt: number, p: SkaterPose) => {
    if (p.tool !== tool) setTool(p.tool);
    const k = (rate: number) => 1 - Math.exp(-rate * Math.max(0.0001, dt));
    const t = p.t;
    // how hard the skater is pushing, from how fast the stride phase runs
    const rate = lastStride === null || dt <= 0 ? 0 : Math.abs(p.stride - lastStride) / dt;
    lastStride = p.stride;
    w.push += (clamp01(rate / 2.2) - w.push) * k(5);
    w.drift += ((p.drifting ? 1 : 0) - w.drift) * k(9);
    w.brake += ((p.braking && !p.drifting ? 1 : 0) - w.brake) * k(9);
    w.air += ((p.airborne ? 1 : 0) - w.air) * k(14);
    w.cut += ((p.cutting ? 1 : 0) - w.cut) * k(10);
    if (Math.abs(p.lean) > 0.15) w.side = Math.sign(p.lean);
    if (p.cutting !== toolActive) placeTool(p.cutting);

    const sf = clamp01(p.speed / 16);
    const amp = w.push * clamp01(0.35 + p.speed / 6);
    const sw = Math.sin(p.stride);

    // --- the stride ---
    pose.hipY = 0.9 - 0.13 * sf - 0.04 * amp + (p.speed < 0.5 ? Math.sin(t * 1.7) * 0.006 : 0);
    pose.hipX = -0.075 * amp * sw;
    pose.hipZ = 0.03 * sf;
    pose.bend = 0.1 + 0.62 * sf + (p.speed < 0.5 ? Math.sin(t * 1.7) * 0.012 : 0);
    pose.twist = 0.16 * amp * sw;
    pose.roll = -p.lean * 0.42 - 0.05 * amp * sw;
    pose.pitch = 0; pose.yaw = 0;
    pose.head = -pose.bend * 0.8;
    pose.yawR = strideFoot(pose.footR, p.stride, 1, amp, sf);
    pose.yawL = strideFoot(pose.footL, p.stride + Math.PI, -1, amp, sf);
    // gliding feet sit a little staggered, knees soft
    pose.footL.z += 0.06 * (1 - amp) * sf; pose.footR.z -= 0.05 * (1 - amp) * sf;
    const sy = pose.hipY + SHOULDER_Y * Math.cos(pose.bend), sz = -SHOULDER_Y * Math.sin(pose.bend);
    for (const side of [-1, 1]) {
      const hand = side < 0 ? pose.handL : pose.handR;
      const a = side * sw;                       // > 0: this arm swings back
      hand.set(side * 0.27, sy - 0.5, sz + 0.02);                                   // hanging
      const swing = clamp01(Math.abs(a)) * amp;
      if (a > 0) tgt.set(side * 0.42, sy + 0.02 + 0.1 * sf, sz + 0.5); else tgt.set(side * 0.1, sy - 0.22, sz - 0.42);
      hand.lerp(tgt, swing);
      // gliding fast: hands folded on the small of the back, like a speed skater
      const fold = (1 - amp) * clamp01((p.speed - 5) / 4);
      tgt.set(side * 0.06, pose.hipY + 0.16, 0.2 + 0.1 * sf);
      hand.lerp(tgt, fold);
    }

    // --- drifting: low and wide, a hand trailing on the ice ---
    if (w.drift > 0.001) {
      const s = w.side;
      tmp.hipY = 0.6; tmp.hipX = s * 0.06; tmp.hipZ = 0.04; tmp.bend = 0.5; tmp.twist = -s * 0.25;
      tmp.roll = -p.lean * 0.62; tmp.pitch = 0; tmp.yaw = 0; tmp.head = -0.35;
      tmp.footL.set(-0.36, ANKLE, s < 0 ? 0.1 : -0.12); tmp.footR.set(0.36, ANKLE, s > 0 ? 0.1 : -0.12);
      tmp.yawL = -s * 0.25; tmp.yawR = -s * 0.25;
      const inner = s < 0 ? tmp.handL : tmp.handR, outer = s < 0 ? tmp.handR : tmp.handL;
      inner.set(s * 0.52, 0.2, 0.22); outer.set(-s * 0.5, 1.12, -0.18);
      mixPose(pose, tmp, w.drift);
    }
    // --- hockey stop: side on, leaning back against the ice ---
    if (w.brake > 0.001) {
      const s = w.side;
      tmp.hipY = 0.68; tmp.hipX = 0; tmp.hipZ = 0; tmp.bend = 0.32; tmp.twist = -s * 0.35;
      tmp.roll = 0; tmp.pitch = 0.3; tmp.yaw = s * 1.25; tmp.head = -0.1;
      tmp.footL.set(-0.2, ANKLE, 0); tmp.footR.set(0.2, ANKLE, 0); tmp.yawL = 0; tmp.yawR = 0;
      tmp.handL.set(-0.5, 1.02, -0.12); tmp.handR.set(0.5, 1.02, -0.12);
      mixPose(pose, tmp, w.brake);
    }
    // --- in the air: knees up, arms in for a spin, out for balance ---
    if (w.air > 0.001) {
      const spin = clamp01(Math.abs(p.spin) / 0.8);
      tmp.hipY = 0.86; tmp.hipX = 0; tmp.hipZ = 0; tmp.bend = 0.45; tmp.twist = 0;
      tmp.roll = -p.lean * 0.2; tmp.pitch = 0; tmp.yaw = 0; tmp.head = -0.3;
      tmp.footL.set(-0.12, ANKLE + 0.36, 0.12); tmp.footR.set(0.13, ANKLE + 0.28, -0.04); tmp.yawL = 0; tmp.yawR = 0;
      tmp.handL.set(-0.6 + 0.48 * spin, 1.2 - 0.12 * spin, -0.05 - 0.22 * spin);
      tmp.handR.set(0.6 - 0.48 * spin, 1.26 - 0.2 * spin, -0.05 - 0.22 * spin);
      mixPose(pose, tmp, w.air);
    }
    // --- working the ice ---
    let handsOnTool = 0;
    if (w.cut > 0.001 || toolActive) {
      const def = TOOL_DEFS[tool];
      tmp.hipX = 0; tmp.hipZ = 0.06; tmp.twist = 0; tmp.roll = 0; tmp.pitch = 0; tmp.yaw = 0;
      tmp.footL.set(-0.2, ANKLE, 0.1); tmp.footR.set(0.2, ANKLE, -0.04); tmp.yawL = 0.2; tmp.yawR = -0.2;
      const buzz = Math.sin(t * 61) * 0.004;
      let tp: V3 = [0, 0, -0.45], tr: V3 = [0, 0, 0];
      if (tool === 0) {          // chop: a slow lift, a fast strike
        const u = (t * 1.9) % 1, down = u < 0.68 ? 0 : ease((u - 0.68) / 0.2 > 1 ? 1 : (u - 0.68) / 0.2), up = u < 0.68 ? ease(u / 0.68) : 1;
        const s = u < 0.68 ? 1 - up : down;   // 1 = struck, 0 = raised
        tmp.hipY = 0.64 - 0.05 * s; tmp.bend = 0.42 + 0.3 * s; tmp.head = -0.25;
        tp = [0.24 - 0.06 * s, 1.18 - 0.74 * s, -0.22 - 0.24 * s]; tr = [-1.0 + 2.3 * s, 0, 0];
        tmp.handL.set(-0.2, 0.5, -0.24);
      } else if (tool === 1) {   // sawing, up and down
        const s = Math.sin(t * 8.5);
        tmp.hipY = 0.76 - 0.07 * s; tmp.bend = 0.48 - 0.12 * s; tmp.head = -0.3;
        tp = [0, -0.2 + 0.16 * s, -0.48]; tr = [-0.1, 0, 0];
      } else if (tool === 2) {   // cranking the auger round
        tmp.hipY = 0.82; tmp.bend = 0.4 + Math.sin(t * 9) * 0.03; tmp.head = -0.3; tmp.twist = Math.sin(t * 9) * 0.1;
        tp = [0, -0.02 - ((t * 0.12) % 0.1), -0.46]; tr = [0, -t * 9, 0];
      } else if (tool === 3) {   // chainsaw: braced, the bar down in the ice
        tmp.hipY = 0.72; tmp.bend = 0.5; tmp.head = -0.25; tmp.twist = 0.12;
        tp = [0.06 + buzz, 0.56 + buzz, -0.34]; tr = [-0.95 + buzz * 2, 0.1, 0];
      } else if (tool === 4) {   // the hot-water lance, leaned on
        tmp.hipY = 0.8; tmp.bend = 0.38; tmp.head = -0.3;
        tp = [buzz * 0.5, -0.06 + Math.sin(t * 3) * 0.02, -0.46]; tr = [-0.06, 0, 0];
      } else {                   // the rig, pushed ahead
        tmp.hipY = 0.82; tmp.bend = 0.34; tmp.head = -0.2;
        tp = [buzz, 0, -1.36 + buzz]; tr = [0, 0, buzz * 0.6];
        tmp.footL.set(-0.16, ANKLE, 0.16); tmp.footR.set(0.16, ANKLE, -0.08);
      }
      if (toolActive) {
        toolHolder.position.set(tp[0], tp[1], tp[2]);
        toolHolder.rotation.set(tr[0], tr[1], tr[2]);
        toolHolder.updateMatrix();
        toolM.copy(toolHolder.matrix);
        tmp.handR.set(...def.gripR).applyMatrix4(toolM);
        if (def.gripL) tmp.handL.set(...def.gripL).applyMatrix4(toolM);
        handsOnTool = 1;
      } else { tmp.handL.copy(pose.handL); tmp.handR.copy(pose.handR); }
      mixPose(pose, tmp, w.cut);
      if (handsOnTool) {         // hands stay exactly on the grips once the tool is out
        const snap = clamp01(w.cut * 1.6);
        pose.handR.lerp(tmp.handR, snap); if (def.gripL || tool === 0) pose.handL.lerp(tmp.handL, snap);
      }
    }

    // --- apply ---
    lean.rotation.set(pose.pitch, 0, pose.roll);
    yaw.rotation.y = pose.yaw;
    hips.position.set(pose.hipX, pose.hipY, pose.hipZ);
    eul.set(-pose.bend, pose.twist, 0, 'YXZ');
    torso.quaternion.setFromEuler(eul);
    head.rotation.set(-pose.head, -pose.twist * 0.6, 0);
    torsoQ.copy(torso.quaternion); torsoQi.copy(torsoQ).invert();

    for (const side of [-1, 1]) {
      const leg = side < 0 ? legL : legR, foot = side < 0 ? pose.footL : pose.footR;
      tgt.set(foot.x - pose.hipX, foot.y - pose.hipY, foot.z - pose.hipZ);
      kneeHint.set(side * 0.3, 0.1, -1);
      solveLimb(leg.upper, leg.lower, tgt, THIGH, SHIN, kneeHint);
      legQ.copy(leg.upper.quaternion).multiply(leg.lower.quaternion).invert();
      eul.set(0, side < 0 ? pose.yawL : pose.yawR, 0, 'YXZ');
      leg.foot.quaternion.copy(legQ).multiply(footQ.setFromEuler(eul));

      const arm = side < 0 ? armL : armR, hand = side < 0 ? pose.handL : pose.handR;
      // the wrist: the mitten reaches a little past it
      tgt.set(hand.x - pose.hipX, hand.y - pose.hipY, hand.z - pose.hipZ).applyQuaternion(torsoQi);
      elbowHint.set(side * 0.9, -0.5, 0.9);
      solveLimb(arm.upper, arm.lower, tgt, UPPER, FORE + 0.03, elbowHint);
    }

    // --- the scarf streams behind ---
    gripW.set(0.06, NECK_Y + 0.02, 0.1).applyQuaternion(torsoQ).add(hips.position);
    const fly = clamp01(p.speed / 9);
    const kk = k(16);
    scarfPts[0].copy(gripW);
    for (let i = 1; i < SCARF_N; i++) {
      const wave = fly * i * 0.022;
      tgt.set(
        -p.lean * 0.05 * i * fly + Math.sin(t * 7.3 - i * 0.8) * wave,
        -(1 - fly * 0.86) + Math.sin(t * 9.1 - i * 1.1) * wave * 0.5 + 0.05 * fly,
        0.12 + fly * 1.1,
      ).normalize().multiplyScalar(0.135).add(scarfPts[i - 1]);
      if (tgt.y < 0.06) tgt.y = 0.06;
      // hanging down it lies on the coat beside the rucksack, not inside them
      const still = 1 - fly;
      tgt.x += (0.17 - tgt.x) * still * 0.5; tgt.z = Math.max(tgt.z, gripW.z + (0.05 + 0.03 * i) * still);
      scarfPts[i].lerp(tgt, Math.min(1, kk * (1.2 - i * 0.08)));
    }
    for (let i = 0; i < SCARF_N; i++) {
      const pt = scarfPts[i], hw = 0.085 - (i === 0 ? 0.03 : 0);
      const tw = 0.5 + Math.sin(t * 5 - i) * 0.35 * fly;
      scarfPos[i * 6] = pt.x - hw * Math.cos(tw); scarfPos[i * 6 + 1] = pt.y - hw * Math.sin(tw); scarfPos[i * 6 + 2] = pt.z;
      scarfPos[i * 6 + 3] = pt.x + hw * Math.cos(tw); scarfPos[i * 6 + 4] = pt.y + hw * Math.sin(tw); scarfPos[i * 6 + 5] = pt.z;
    }
    scarfGeo.getAttribute('position').needsUpdate = true;
    scarfGeo.computeVertexNormals();
  };

  update(0, { t: 0, speed: 0, lean: 0, stride: 0, airborne: false, y: 0, spin: 0, cutting: false, cutProgress: 0, drifting: false, braking: false, tool: 0 });
  return { group, toolTip, mouth, update, setTool, setColor };
}
