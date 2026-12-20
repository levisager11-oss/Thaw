// What lies in the middle of the other two lakes: the Wren, a mail seaplane that came down on High Tarn,
// and the Old Grey, a whale the ice of Whalebone Bay caught long ago. Same shape of model as the ship
// (bow towards -z; y = 0 is where it floats), so the view and the ending treat all three alike.
// Every mesh carries `color` and `normal`, so the under-ice pass can draw it with its own material.
import * as THREE from 'three';
import { Geo, stdMat, type V3 } from './geo';
import type { ShipModel } from './ship';

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** A vertex-coloured material that frost pales, most on surfaces that face up (as on the ship). */
function frostMaterial(uFrost: { value: number }, key: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = stdMat({ roughness: 0.6, ...o });
  m.onBeforeCompile = (sh) => {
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
          float f = uFrost * clamp(mix(0.45, 1.0, up) + (grain - 0.5) * 0.35, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.92, 0.97), f);
        }`);
  };
  m.customProgramCacheKey = () => key;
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
  g.sphere(0.14, [-7.5, 3.35, -1.4], 0xff3b30, { seg: 6 });
  g.sphere(0.14, [7.5, 3.35, -1.4], 0x34c759, { seg: 6 });
  g.sphere(0.12, [0, 3.6, 6.7], 0xffffff, { seg: 6 });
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
  const lightMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4, vertexColors: true });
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

/** The whale's body: rings along its length, round at the head, thin at the tail. */
function whaleRadius(t: number): [number, number] {
  // t: 0 at the snout, 1 at the base of the flukes. Width and height.
  const w = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.04)), 0.62) * 2.7 * (1 - 0.72 * sstep(0.45, 1, t));
  const h = w * (0.84 + 0.12 * sstep(0.1, 0.5, t));
  return [Math.max(0.18, w), Math.max(0.16, h)];
}

function buildWhale(g: Geo): void {
  const rings: THREE.Vector3[][] = [];
  const N = 26, A = 18;
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = -LEN / 2 + t * LEN * 0.86;
    const [w, hgt] = whaleRadius(t);
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < A; k++) {
      const a = (k / A) * Math.PI * 2;
      // a little flatter on the belly, a ridge along the back towards the tail
      const y = Math.sin(a) > 0 ? Math.sin(a) * hgt : Math.sin(a) * hgt * 0.82;
      const ridge = Math.sin(a) > 0.92 ? sstep(0.5, 0.9, t) * 0.25 : 0;
      ring.push(new THREE.Vector3(Math.cos(a) * w, y + ridge - 1.4 - (t > 0.75 ? (t - 0.75) * 1.4 : 0), z));
    }
    rings.push(ring);
  }
  const paint = (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => {
    const k = sstep(-0.35, 0.25, n.y);
    out.setHex(BELLY).lerp(new THREE.Color(BACK), k);
    // grooves of the throat, scars and barnacles in pale streaks
    if (n.y < -0.3 && p.z < -4 && Math.sin(p.x * 9) > 0.6) out.multiplyScalar(0.86);
    if (Math.sin(p.z * 1.7 + p.x * 2.3) > 0.985) out.setHex(SCAR);
  };
  g.loft(rings, BACK, { closed: true, paint });
  g.cap(rings[0], BACK, { flip: true });
  g.cap(rings[rings.length - 1], BACK);
  // flippers, long and pale-edged
  for (const s of [-1, 1]) {
    g.blob([[0, 0], [0.5, 0.3], [2.6, 0.5], [4.6, 0.25], [5.2, 0], [4.4, -0.25], [2.2, -0.45], [0.4, -0.35]], 0.22, [s * 2.2, -2.6, -4.2], BACK,
      { rot: [Math.PI / 2, s > 0 ? -0.5 : Math.PI + 0.5, s * 0.35], bevel: 0.08, res: 20, paint: (_p, n, out) => out.setHex(n.y > 0 ? BACK : BELLY) });
  }
  // the mouth line and an eye on each side
  for (const s of [-1, 1]) {
    g.tube([[s * 1.05, -1.95, -12.6], [s * 1.75, -1.85, -10.6], [s * 2.05, -1.75, -8.4]], 0.05, 0x23292f, { seg: 4, res: 8 });
    g.sphere(0.13, [s * 2.0, -1.35, -8.0], 0x101418, { seg: 6 });
  }
  // a small dorsal knob and the blowholes
  g.cone(0.5, 0.7, [0, 0.95, 4.2], BACK, { seg: 8, scale: [0.6, 1, 1.6] });
  for (const s of [-1, 1]) g.box([0.12, 0.06, 0.5], [s * 0.2, 1.08, -6.0], 0x1b2025, { rot: [0, s * 0.2, 0] });
  // barnacles on the head
  for (let i = 0; i < 26; i++) {
    const a = (i * 2.399) % (Math.PI * 2), z = -12.2 + (i % 7) * 0.9;
    const [w] = whaleRadius(Math.max(0, (z + LEN / 2) / (LEN * 0.86)));
    g.sphere(0.09 + (i % 3) * 0.03, [Math.cos(a * 0.4 + 0.2) * w * 0.7, -1.4 + Math.abs(Math.sin(a)) * w * 0.8, z], SCAR, { seg: 5 });
  }
}

function buildFlukes(g: Geo): void {
  // drawn around their own hinge (the end of the body), spread out flat
  g.blob([[0, 0.25], [1.2, 0.5], [3.2, 1.6], [4.6, 2.0], [4.2, 0.9], [2.4, 0.1], [0.3, -0.05], [-0.3, -0.05], [-2.4, 0.1], [-4.2, 0.9], [-4.6, 2.0], [-3.2, 1.6], [-1.2, 0.5], [0, 0.25]],
    0.22, [0, 0, 0], BACK, { rot: [Math.PI / 2, 0, 0], bevel: 0.08, res: 30, paint: (_p, n, out) => out.setHex(n.y > 0 ? BACK : BELLY) });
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
  hinge.position.set(0, -2.7, -LEN / 2 + LEN * 0.86);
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
