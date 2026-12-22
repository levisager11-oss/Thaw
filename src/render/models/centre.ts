// What lies in the middle of the other two lakes: the Wren, a mail seaplane that came down on High Tarn,
// and the Old Grey, a whale the ice of Whalebone Bay caught long ago. Same shape of model as the ship
// (bow towards -z; y = 0 is where it floats), so the view and the ending treat all three alike.
// Every mesh carries `color` and `normal`, so the under-ice pass can draw it with its own material.
import * as THREE from 'three';
import { frostOver } from '../surface';
import { Geo, stdMat, type V3 } from './geo';
import type { ShipModel } from './ship';

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A vertex-coloured material that frost pales, most on surfaces that face up (as on the ship). */
function frostMaterial(uFrost: { value: number }, key: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = stdMat({ roughness: 0.6, ...o });
  frostOver(m, key, uFrost);
  return m;
}

// ---------------------------------------------------------------------------------------------
// The Wren: a high-wing mail plane on two floats. Nose to -z, the floats' keels a little under y = 0.
// ---------------------------------------------------------------------------------------------
const RED = 0xa9342b, CREAM = 0xf0e2c0, DARK = 0x262b31, STEEL = 0x9aa4ab, FLOAT = 0xd9d3c2, GLASS = 0x22343f, WOOD = 0x7a5232;

function buildPlane(g: Geo): void {
  const FY = 2.35;  // the fuselage's middle above the water
  // fuselage: a lathe along z, red with a cream band
  const prof: [number, number][] = [[0, 0], [0.55, 0.05], [0.78, 0.5], [0.86, 1.6], [0.84, 3.4], [0.7, 5.6], [0.46, 7.6], [0.2, 9.2], [0.05, 9.6], [0, 9.62]];
  g.lathe(prof, [0, FY, -3.2], RED, { rot: [Math.PI / 2, 0, 0], seg: 14, paint: (p, _n, out) => { if (Math.abs(p.y - FY - 0.05) < 0.16) out.setHex(CREAM); } });
  // engine: cowling and spinner, two blades
  g.cyl(0.62, 0.7, 0.9, [0, FY, -3.45], DARK, { rot: [Math.PI / 2, 0, 0], seg: 14 });
  g.cone(0.22, 0.5, [0, FY, -4.1], STEEL, { rot: [-Math.PI / 2, 0, 0], seg: 10 });
  // windows of the cabin
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.box([0.04, 0.42, 0.6], [s * 0.83, FY + 0.32, -1.6 + i * 0.75], GLASS);
  g.box([0.95, 0.4, 0.05], [0, FY + 0.45, -2.2], GLASS, { rot: [-0.5, 0, 0] });
  // the high wing on top, with struts down to the fuselage
  g.box([15, 0.24, 1.9], [0, FY + 1.0, -1.4], CREAM, { paint: (p, _n, out) => { if (Math.abs(p.x) > 6.6) out.setHex(RED); } });
  for (const s of [-1, 1]) {
    g.rod([s * 0.75, FY - 0.45, -1.6], [s * 3.6, FY + 0.9, -1.4], 0.055, STEEL, { seg: 5 });
    g.rod([s * 0.75, FY - 0.45, -0.7], [s * 3.6, FY + 0.9, -0.9], 0.055, STEEL, { seg: 5 });
  }
  // tail: tailplane and fin
  g.box([4.6, 0.12, 1.15], [0, FY + 0.2, 5.6], CREAM);
  g.shape([[0, 0], [1.6, 0], [1.35, 1.65], [0.65, 1.75]], 0.1, [0, FY + 0.2, 5.0], RED, { rot: [0, -Math.PI / 2, 0], bevel: 0.02 });
  // two floats on struts
  for (const s of [-1, 1]) {
    const x = s * 1.75;
    g.lathe([[0, 0], [0.22, 0.2], [0.4, 0.9], [0.44, 2.6], [0.4, 4.6], [0.25, 6.0], [0, 6.4]], [x, 0.18, -3.4], FLOAT, { rot: [Math.PI / 2, 0, 0], seg: 10, scale: [1, 1, 0.8] });
    g.rod([x, 0.5, -2.2], [s * 0.6, FY - 0.6, -2.2], 0.06, STEEL, { seg: 5 });
    g.rod([x, 0.5, -0.2], [s * 0.6, FY - 0.6, -0.4], 0.06, STEEL, { seg: 5 });
    g.rod([x, 0.5, -2.2], [-s * 0.4, FY - 0.7, -1.4], 0.04, STEEL, { seg: 4 });
  }
  g.rod([-1.75, 0.5, -1.2], [1.75, 0.5, -1.2], 0.05, STEEL, { seg: 5 });
  // the mail: a rack of sacks behind the cabin, a door
  g.box([0.04, 1.0, 0.8], [0.86, FY - 0.1, 0.5], WOOD);
}

function buildPlaneLights(g: Geo): void {
  g.sphere(0.09, [-7.5, 3.35, -1.4], 0xff3b30, { seg: 6 });
  g.sphere(0.09, [7.5, 3.35, -1.4], 0x34c759, { seg: 6 });
  g.sphere(0.08, [0, 3.6, 6.62], 0xffffff, { seg: 6 });
}

export function createPlane(): ShipModel {
  const group = new THREE.Group();
  group.name = 'plane';
  const uFrost = { value: 1 };
  const g = new Geo(); buildPlane(g);
  const body = new THREE.Mesh(g.build(), frostMaterial(uFrost, 'plane-body', { roughness: 0.55 }));
  body.name = 'plane-body';
  group.add(body);
  // the propeller turns about its own axis
  const pg = new Geo();
  pg.box([0.22, 2.7, 0.08], [0, 0, 0], WOOD, { rot: [0, 0.25, 0] });
  const prop = new THREE.Mesh(pg.build(), frostMaterial(uFrost, 'plane-prop', { roughness: 0.7 }));
  prop.position.set(0, 2.35, -3.95);
  group.add(prop);
  const lg = new Geo(); buildPlaneLights(lg);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, vertexColors: true });
  const lights = new THREE.Mesh(lg.build(), lightMat);
  group.add(lights);
  let spin = 0;
  const update = (dt: number, s: { t: number; frost: number; sails: number; glow: number }) => {
    uFrost.value = Math.min(1, Math.max(0, s.frost));
    // in spring the wind off the water turns the propeller now and then
    spin += dt * s.sails * (1.2 + Math.sin(s.t * 0.3) * 1.1);
    prop.rotation.z = spin;
    lightMat.emissiveIntensity = Math.max(0, s.glow) * (0.8 + 0.6 * (Math.sin(s.t * 3) > 0.6 ? 1 : 0)) * 2.4;
  };
  update(0, { t: 0, frost: 1, sails: 0, glow: 0 });
  return { group, update };
}

// ---------------------------------------------------------------------------------------------
// The Old Grey: a great whale, head to -z, its back a hand under y = 0 when it floats.
// ---------------------------------------------------------------------------------------------
const BACK = 0x3f4a55, BELLY = 0xc9cdd0, SCAR = 0xe6e2d8;
const LEN = 26;

/** The whale's body along its length (0 at the snout, 1 where the flukes begin): half its width, half its height, its middle. */
const WHALE: [number, number, number, number][] = [
  [0, 0.12, 0.1, -1.95], [0.015, 0.55, 0.42, -1.85], [0.05, 1.05, 0.82, -1.68], [0.12, 1.65, 1.42, -1.4], [0.22, 2.2, 1.92, -1.12], [0.34, 2.5, 2.14, -1.0], [0.46, 2.42, 2.06, -0.98],
  [0.58, 2.02, 1.8, -0.98], [0.7, 1.4, 1.4, -0.95], [0.82, 0.82, 0.98, -0.9], [0.92, 0.46, 0.62, -0.88], [1, 0.3, 0.3, -0.86],
];
function whaleAt(t: number): [number, number, number] {
  let i = 1;
  while (i < WHALE.length - 1 && WHALE[i][0] < t) i++;
  const a = WHALE[Math.max(0, i - 2)], b = WHALE[i - 1], c = WHALE[i], d = WHALE[Math.min(WHALE.length - 1, i + 1)];
  const u = Math.min(1, Math.max(0, (t - b[0]) / (c[0] - b[0]))), u2 = u * u, u3 = u2 * u;
  // a smooth line through the table (each value with its own slope)
  const f = (k: 1 | 2 | 3) => {
    const w = c[0] - b[0], m0 = ((c[k] - a[k]) / Math.max(1e-4, c[0] - a[0])) * w, m1 = ((d[k] - b[k]) / Math.max(1e-4, d[0] - b[0])) * w;
    return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1;
  };
  return [Math.max(0.05, f(1)), Math.max(0.05, f(2)), f(3)];
}
/** A point on its skin: `a` goes round the body, 0 = its left side, a quarter turn = its back. */
function whaleSkin(t: number, a: number, out = 0): V3 {
  const [w, hh, y] = whaleAt(t), c = Math.cos(a), sn = Math.sin(a);
  // the back runs to a ridge towards the tail, with a row of knuckles
  const ridge = sn > 0.75 ? ((sn - 0.75) / 0.25) * sstep(0.55, 0.8, t) * (0.12 + 0.13 * Math.max(0, Math.sin(t * 75))) * (1 - sstep(0.93, 1, t)) : 0;
  return [c * (w + out), y + sn * (hh + out) * (sn > 0 ? 1 : 0.94) + ridge, -LEN / 2 + t * LEN * 0.86];
}

function buildWhale(g: Geo): void {
  const N = 72, A = 36, rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= N; i++) rings.push(Array.from({ length: A }, (_, k) => new THREE.Vector3(...whaleSkin(i / N, (k / A) * Math.PI * 2))));
  const back = new THREE.Color(BACK), belly = new THREE.Color(BELLY), scar = new THREE.Color(SCAR), dark = new THREE.Color(0x2b333c);
  const spots = Array.from({ length: 46 }, (_, i) => { const p = whaleSkin(((i * 0.6180339) % 1) * 0.9 + 0.03, ((i * 2.399) % Math.PI)); return new THREE.Vector4(p[0], p[1], p[2], 0.14 + ((i * 0.377) % 1) * 0.34); });
  const paint = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => {
    out.copy(belly).lerp(back, sstep(-0.62, -0.05, n.y + Math.sin(p.z * 0.9) * 0.07));
    out.lerp(dark, sstep(0.55, 1, n.y) * 0.55);
    // the pleats of its throat, and the pale marks old barnacles left
    if (n.y < 0.05 && p.z < -3.5) out.multiplyScalar(1 - 0.32 * Math.pow(Math.abs(Math.sin(Math.atan2(p.y + 1.2, p.x) * 15)), 6));
    for (const q of spots) { const d = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) / q.w; if (d < 1) out.lerp(scar, 0.55 * (1 - d * d)); }
  };
  g.loft(rings, BACK, { closed: true, paint });
  g.cap(rings[0], BACK, { flip: true });
  g.cap(rings[N], BACK);
  // flippers: broad paddles held out from the chest
  for (const s of [-1, 1]) {
    const f: THREE.Vector3[][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, wide = 0.78 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 3.2))) * (0.62 + 0.55 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.62)), thick = 0.17 * (1 - t * 0.8);
      const x = 1.75 + t * 3.1, y = -2.05 - t * 1.0 - t * t * 0.35, z = -4.3 + t * 1.5 + t * t * 0.8;
      f.push(Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return new THREE.Vector3(s * x, y + Math.sin(a) * thick, z + Math.cos(a) * wide); }));
    }
    g.loft(f, BACK, { closed: true, flip: s < 0, paint: (p, n, out) => out.copy(belly).lerp(back, sstep(-0.3, 0.25, n.y)) });
  }
  // the mouth line and an eye on each side
  for (const s of [0, 1]) {
    const on = (t: number, a: number, o: number): V3 => whaleSkin(t, s ? Math.PI - a : a, o);
    g.tube([on(0.012, 0.12, 0.01), on(0.05, 0.02, 0.01), on(0.1, -0.05, 0.01), on(0.15, -0.16, 0.01), on(0.185, -0.36, 0.01)], 0.045, 0x1d2328, { seg: 6, res: 22 });
    g.sphere(0.13, on(0.205, -0.2, -0.03), 0x101418, { seg: 10 });
    g.torus(0.16, 0.035, on(0.205, -0.2, -0.01), 0x2b333c, { rot: [0, Math.PI / 2, 0], seg: 14, tube: 6 });
  }
  // the blowholes, and barnacles on the head
  for (const s of [-1, 1]) g.box([0.12, 0.05, 0.5], [s * 0.2, 1.1, -6.0], 0x1b2025, { rot: [0, s * 0.2, 0] });
  for (let i = 0; i < 90; i++) {
    const t = 0.03 + ((i * 0.6180339) % 1) * 0.2 + (i % 3) * 0.03, a = 0.5 + ((i * 0.347) % 1) * 2.1;
    g.cone(0.05 + (i % 4) * 0.02, 0.09, whaleSkin(t, a, 0.02), SCAR, { seg: 5 });
  }
}

function buildFlukes(g: Geo): void {
  // drawn around their own hinge (the end of the body), spread out flat: thick at the root, thin at the edge
  for (const s of [-1, 1]) {
    const f: THREE.Vector3[][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, x = t * 3.7, front = -0.55 + 2.35 * Math.pow(t, 1.35), rear = 0.95 + 0.62 * Math.sin(Math.min(1, t * 1.7) * Math.PI * 0.5) + t * t * 0.55, mid = (front + rear) / 2, half = Math.max(0.03, (rear - front) / 2) * Math.sqrt(1 - Math.pow(t, 6) * 0.98), thick = 0.24 * Math.pow(1 - t, 0.8) + 0.03;
      f.push(Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2, c = Math.cos(a); return new THREE.Vector3(s * x, Math.sin(a) * thick * (c > 0 ? 1 - c * 0.7 : 1) + t * t * 0.18, mid + c * half); }));
    }
    g.loft(f, BACK, { closed: true, flip: s < 0, paint: (p, n, out) => { out.setHex(n.y > 0 ? BACK : BELLY); if (n.y < 0 && Math.sin(p.x * 5 + p.z * 3) > 0.5) out.multiplyScalar(0.8); } });
  }
}

export function createWhale(): ShipModel {
  const group = new THREE.Group();
  group.name = 'whale';
  const uFrost = { value: 1 };
  const g = new Geo(); buildWhale(g);
  const body = new THREE.Mesh(g.build(), frostMaterial(uFrost, 'whale-body', { roughness: 0.45 }));
  body.name = 'whale-body';
  group.add(body);
  const fg = new Geo(); buildFlukes(fg);
  const flukes = new THREE.Mesh(fg.build(), frostMaterial(uFrost, 'whale-flukes', { roughness: 0.45 }));
  const hinge = new THREE.Group();
  hinge.position.set(0, -0.86, -LEN / 2 + LEN * 0.86);
  hinge.add(flukes);
  group.add(hinge);
  const update = (_dt: number, s: { t: number; frost: number; sails: number; glow: number }) => {
    uFrost.value = Math.min(1, Math.max(0, s.frost));
    // in spring it breathes and beats its flukes slowly; frozen, it hangs still
    const live = Math.min(1, Math.max(0, s.sails));
    hinge.rotation.x = Math.sin(s.t * 0.7) * 0.32 * live;
    body.rotation.x = Math.sin(s.t * 0.7 + 1.2) * 0.02 * live;
  };
  update(0, { t: 0, frost: 1, sails: 0, glow: 0 });
  return { group, update };
}

/** Where the whale breathes from (local position), for the spout. */
export const WHALE_BLOWHOLE: V3 = [0, 1.1, -6.0];
