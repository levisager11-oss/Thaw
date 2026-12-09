// The skater: the player, and friends in co-op in another colour. A small rig of groups posed by
// targets (ankles and hands are placed, knees and elbows follow), so every pose blends into the next.
import * as THREE from 'three';
import { Geo, stdMat, type V3 } from './geo';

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

let sharedMat: THREE.MeshStandardMaterial | null = null;
let sharedScarfMat: THREE.MeshStandardMaterial | null = null;
const bodyMat = () => (sharedMat ??= stdMat({ roughness: 0.8 }));
const scarfMat = () => (sharedScarfMat ??= stdMat({ roughness: 0.9, side: THREE.DoubleSide }));

interface ToolDef {
  build(g: Geo): void;
  tip: V3;
  gripR: V3; gripL: V3 | null;
  stow: { pos: V3; rot: V3; scale: number };
}

const TOOL_DEFS: ToolDef[] = [
  { // ice pick: a short-handled pick, swung with one hand. Origin at the grip, handle along +y.
    build(g) {
      g.cyl(0.018, 0.022, 0.5, [0, 0.2, 0], WOOD, { seg: 6 });
      g.cyl(0.026, 0.026, 0.07, [0, 0.43, 0], IRON, { seg: 6 });
      g.shape([[-0.04, 0.03], [0.05, 0.035], [0.27, -0.02], [0.05, -0.03], [-0.04, -0.03], [-0.1, -0.012], [-0.1, 0.012]], 0.035, [0, 0.43, 0], STEEL, { rot: [0, Math.PI / 2, 0], bevel: 0.006 });
    },
    tip: [0, 0.41, -0.27], gripR: [0, 0, 0], gripL: null,
    stow: { pos: [0.02, 0.2, 0.14], rot: [0, 0, 0.5], scale: 1 },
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
    stow: { pos: [0.06, 0.0, 0.15], rot: [0, 0, -0.12], scale: 0.55 },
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
    stow: { pos: [0.02, 0.02, 0.16], rot: [0.05, 0, 0.3], scale: 0.6 },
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
    stow: { pos: [0, 0.22, 0.2], rot: [-Math.PI / 2 - 0.2, 0, 0.4], scale: 0.85 },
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
    stow: { pos: [0.16, 0.02, 0.12], rot: [0.1, 0, -0.1], scale: 0.6 },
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
    stow: { pos: [0, 0.3, 0.24], rot: [Math.PI / 2 - 0.1, 0, 0], scale: 0.42 },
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

export function createSkater(color: number): SkaterModel {
  const mat = bodyMat();
  const group = new THREE.Group();
  group.name = 'skater';
  const lean = new THREE.Group();   // rolls and pitches the body around the skates
  const yaw = new THREE.Group();    // turns the body on the spot (hockey stop)
  const hips = new THREE.Group();
  const torso = new THREE.Group();
  group.add(lean); lean.add(yaw); yaw.add(hips); hips.add(torso);

  const tinted: { attr: THREE.BufferAttribute; shade: Float32Array }[] = [];
  const mesh = (g: Geo, parent: THREE.Object3D, m: THREE.Material = mat): THREE.Mesh => {
    const geo = g.build();
    const c = geo.getAttribute('color') as THREE.BufferAttribute;
    const shade = new Float32Array(c.count);
    let any = false;
    for (let i = 0; i < c.count; i++) {
      const r = c.getX(i), gg = c.getY(i), b = c.getZ(i);
      if (gg === 0 && r === b && r > 0) { shade[i] = r; any = true; }
    }
    if (any) tinted.push({ attr: c, shade });
    const me = new THREE.Mesh(geo, m);
    parent.add(me);
    return me;
  };

  // ----- torso -----
  {
    const g = new Geo();
    g.lathe([[0.11, -0.06], [0.15, -0.02], [0.155, 0.12], [0.165, 0.3], [0.185, 0.43], [0.15, 0.5], [0.075, 0.545]], [0, 0, 0], JACKET(0.85), { seg: 10, scale: [1, 1, 0.7] });
    g.box([0.3, 0.035, 0.215], [0, 0.0, 0], JACKET(0.45));                 // hem
    g.box([0.022, 0.5, 0.012], [0, 0.24, -0.118], JACKET(0.45));          // zip
    g.box([0.18, 0.055, 0.012], [0, 0.34, -0.126], JACKET(1));            // chest stripe
    g.torus(0.085, 0.034, [0, 0.545, 0], MARIGOLD, { rot: [Math.PI / 2, 0, 0], seg: 9, tube: 5 }); // the scarf, wound round the neck
    g.sphere(0.045, [0.04, 0.53, 0.09], MARIGOLD, { seg: 5 });
    mesh(g, torso);
  }
  // ----- head -----
  const head = new THREE.Group();
  head.position.set(0, NECK_Y + 0.02, 0);
  head.scale.setScalar(1.22);
  torso.add(head);
  {
    const g = new Geo();
    g.cyl(0.045, 0.05, 0.07, [0, 0.0, 0], SKIN, { seg: 6 });
    g.sphere(0.112, [0, 0.12, 0], SKIN, { seg: 10, scale: [0.94, 1.05, 1] });
    g.add(new THREE.SphereGeometry(0.122, 10, 5, 0, TAU, 0, Math.PI * 0.52), [0, 0.135, 0.008], CREAM, { rot: [0.18, 0, 0] });
    g.torus(0.116, 0.026, [0, 0.14, 0.008], MARIGOLD, { rot: [Math.PI / 2 + 0.18, 0, 0], seg: 10, tube: 5 });
    g.sphere(0.045, [0, 0.265, 0.03], MARIGOLD, { seg: 6 });
    for (const s of [-1, 1]) g.sphere(0.014, [s * 0.04, 0.115, -0.104], 0x1c1a1a, { seg: 5 });
    g.sphere(0.016, [0, 0.085, -0.11], 0xdcae8c, { seg: 4 });
    mesh(g, head);
  }
  // ----- arms -----
  const makeArm = (side: number) => {
    const upper = new THREE.Group(), lower = new THREE.Group();
    upper.position.set(side * SHOULDER_X, SHOULDER_Y, 0);
    lower.position.set(0, -UPPER, 0);
    torso.add(upper); upper.add(lower);
    const gu = new Geo();
    gu.sphere(0.072, [0, 0, 0], JACKET(0.85), { seg: 7 });
    gu.capsule(0.056, UPPER - 0.08, [0, -UPPER / 2, 0], JACKET(0.85), { seg: 7 });
    mesh(gu, upper);
    const gl = new Geo();
    gl.capsule(0.05, FORE - 0.1, [0, -FORE / 2 + 0.01, 0], JACKET(0.78), { seg: 7 });
    gl.cyl(0.055, 0.055, 0.035, [0, -FORE + 0.045, 0], JACKET(0.45), { seg: 7 });
    gl.sphere(0.06, [0, -FORE - 0.03, 0], CREAM, { seg: 7, scale: [0.9, 1.15, 1] });
    gl.sphere(0.026, [side * -0.05, -FORE - 0.01, -0.02], CREAM, { seg: 5 });
    mesh(gl, lower);
    return { upper, lower };
  };
  const armL = makeArm(-1), armR = makeArm(1);
  // ----- legs -----
  const makeLeg = (side: number) => {
    const upper = new THREE.Group(), lower = new THREE.Group(), foot = new THREE.Group();
    upper.position.set(side * 0.095, 0, 0);
    lower.position.set(0, -THIGH, 0);
    foot.position.set(0, -SHIN, 0);
    hips.add(upper); upper.add(lower); lower.add(foot);
    const gu = new Geo();
    gu.capsule(0.092, THIGH - 0.12, [0, -THIGH / 2 + 0.01, 0], TROUSERS, { seg: 8 });
    mesh(gu, upper);
    const gl = new Geo();
    gl.sphere(0.082, [0, 0, 0], TROUSERS, { seg: 7 });
    gl.capsule(0.072, SHIN - 0.14, [0, -SHIN / 2 + 0.02, 0], TROUSERS, { seg: 8 });
    mesh(gl, lower);
    const gf = new Geo();
    gf.cyl(0.078, 0.07, 0.13, [0, 0.055, 0], BOOT, { seg: 7 });
    gf.box([0.125, 0.095, 0.22], [0, -0.012, -0.04], BOOT);
    gf.sphere(0.064, [0, -0.012, -0.15], BOOT, { seg: 6, scale: [1, 0.8, 1.1] });
    gf.box([0.07, 0.014, 0.012], [0, 0.03, -0.1], CREAM);
    gf.box([0.07, 0.014, 0.012], [0, 0.0, -0.125], CREAM);
    gf.box([0.03, 0.03, 0.05], [0, -0.065, -0.12], STEEL);
    gf.box([0.03, 0.03, 0.05], [0, -0.065, 0.03], STEEL);
    gf.shape([[-0.2, 0.012], [0.15, 0.012], [0.17, 0], [0.15, -0.018], [-0.2, -0.018], [-0.235, 0.0]], 0.01, [0, -0.082, -0.03], BLADE, { rot: [0, Math.PI / 2, 0] });
    mesh(gf, foot);
    return { upper, lower, foot };
  };
  const legL = makeLeg(-1), legR = makeLeg(1);
  {
    const g = new Geo();
    g.sphere(0.135, [0, 0.0, 0], TROUSERS, { seg: 8, scale: [1.18, 0.8, 0.82] });
    mesh(g, hips);
  }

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
    const g = new Geo(); def.build(g);
    const m = new THREE.Mesh(g.build(), toolMat);
    m.visible = false;
    toolHolder.add(m);
    return m;
  });
  // the hot-water tank, worn on the back with the drill
  const tank = (() => {
    const g = new Geo();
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
    tank.visible = tool === 4;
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
    gripW.set(0, NECK_Y, 0.09).applyQuaternion(torsoQ).add(hips.position);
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
  return { group, toolTip, update, setTool, setColor };
}
