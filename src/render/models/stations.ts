// What the player places on the lake: a harvest crew's camp, a cutting machine and a heat lamp.
import * as THREE from 'three';
import type { StationKind } from '../../core/config';
import { Geo, stdMat, type V3 } from './geo';
import { iceBlockGeometry, iceBlockMaterial } from './finds';

export interface StationModel {
  group: THREE.Group;
  update(dt: number, t: number, active: boolean): void;
  setNight(n: number): void;
}

const IRON = 0x2b2e33, STEEL = 0xaab4bb, WOOD = 0x8e6238, WOOD_D = 0x6b4627, CANVAS = 0xe9dfc6, RED = 0xb3362c, ORANGE = 0xe8642a, SNOW = 0xf4f8fb;
let shared: THREE.MeshStandardMaterial | null = null;
const mat = () => (shared ??= stdMat({ roughness: 0.8 }, 0.6));
const glowMaterial = (color: number, intensity: number) => new THREE.MeshStandardMaterial({ color: 0x1a0d05, emissive: color, emissiveIntensity: intensity, roughness: 0.5 });
const ease = (x: number) => x * x * (3 - 2 * x);

/** A little worker: body, two legs and a pair of arms holding a saw. About 1.25 m tall. */
function createWorker(jacket: number) {
  const group = new THREE.Group();
  const body = new Geo();
  // a padded jacket, belted, its hem turned up; a scarf, a knitted hat, a beard on one in two
  const coat: [number, number][] = [[0.0, 0.0], [0.165, 0.0]];
  for (let i = 0; i <= 24; i++) { const u = i / 24, y = u * 0.46; coat.push([(0.165 + 0.012 * Math.sin(u * 3) - 0.055 * u * u * u) * (1 - 0.07 * Math.exp(-(((y - 0.14) / 0.02) ** 2))) + Math.pow(Math.abs(Math.sin(u * Math.PI * 5)), 0.6) * 0.009, y]); }
  coat.push([0.06, 0.5]);
  body.lathe(coat, [0, 0.48, 0], jacket, { seg: 12, scale: [1, 1, 0.8], surf: 'cloth' });
  body.torus(0.158, 0.014, [0, 0.62, 0], 0x3b2c22, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 4, scale: [1, 0.8, 1] });
  body.sphere(0.12, [0, 1.1, 0], 0xe9c6a2, { seg: 10, scale: [0.92, 1.05, 0.98] });
  body.sphere(0.024, [0, 1.09, -0.118], 0xdc9a80, { seg: 6, surf: 'skin' });
  for (const s of [-1, 1]) body.sphere(0.013, [s * 0.042, 1.115, -0.107], 0x14171a, { seg: 5, surf: 'glass' });
  if (jacket === 0xc9523c) body.sphere(0.1, [0, 1.045, -0.035], 0x6b4126, { seg: 9, scale: [0.92, 0.72, 0.95], surf: 'fur' });
  body.add(new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), [0, 1.12, 0.01], 0xf3ecdc);
  body.torus(0.126, 0.02, [0, 1.13, 0.01], jacket, { rot: [Math.PI / 2 + 0.05, 0, 0], seg: 14, tube: 5, surf: 'knit' });
  body.sphere(0.045, [0, 1.27, 0.02], jacket, { seg: 7, surf: 'fur' });
  body.torus(0.085, 0.034, [0, 0.985, 0], 0xf29a1f, { rot: [Math.PI / 2, 0, 0], seg: 11, tube: 5 });
  const torso = new THREE.Mesh(body.build(), mat());
  group.add(torso);
  const legs = [-1, 1].map((s) => {
    const g = new Geo();
    g.capsule(0.068, 0.26, [0, -0.18, 0], 0x232c38, { seg: 8 });
    g.cyl(0.062, 0.056, 0.12, [0, -0.36, 0.005], 0x3b2c22, { seg: 7 }); g.torus(0.06, 0.013, [0, -0.3, 0.005], 0xb59a78, { rot: [Math.PI / 2, 0, 0], seg: 9, tube: 4, surf: 'fur' });
    g.capsule(0.05, 0.1, [0, -0.43, -0.045], 0x3b2c22, { rot: [Math.PI / 2, 0, 0], seg: 7, scale: [1, 1, 0.85] });
    g.box([0.1, 0.02, 0.21], [0, -0.475, -0.045], 0x1b1d20);
    const m = new THREE.Mesh(g.build(), mat());
    m.position.set(s * 0.08, 0.5, 0);
    group.add(m);
    return m;
  });
  const ag = new Geo();
  for (const s of [-1, 1]) {
    ag.rod([s * 0.17, 0, 0], [s * 0.07, -0.2, -0.26], 0.052, jacket, { seg: 7, surf: 'cloth' });
    ag.sphere(0.056, [s * 0.17, 0, 0], jacket, { seg: 7, surf: 'cloth' });
    ag.sphere(0.055, [s * 0.07, -0.2, -0.26], 0xf3ecdc, { seg: 7 });
  }
  const arms = new THREE.Mesh(ag.build(), mat());
  arms.position.set(0, 0.9, 0);
  group.add(arms);
  // the saw they work with, and the block they carry home
  const sg = new Geo();
  sg.box([0.012, 0.9, 0.09], [0, -0.55, -0.27], STEEL);
  sg.box([0.3, 0.04, 0.04], [0, -0.16, -0.27], WOOD);
  const saw = new THREE.Mesh(sg.build(), mat());
  arms.add(saw);
  const block = new THREE.Mesh(iceBlockGeometry(), iceBlockMaterial(2));
  block.scale.setScalar(0.34); block.position.set(0, -0.2, -0.36);
  arms.add(block);
  return { group, torso, legs, arms, saw, block };
}

function crew(): StationModel {
  const group = new THREE.Group();
  group.name = 'station-crew';
  const g = new Geo();
  // a ridge tent, striped, its flaps open towards the fire
  const TW = 1.5, TL = 2.9, TH = 1.9, TX = -1.6;
  for (let i = 0; i < 6; i++) {
    const z0 = -TL / 2 + (i * TL) / 6, z1 = z0 + TL / 6, c = i % 2 ? CANVAS : 0xc9523c;
    for (const s of [-1, 1]) {
      g.loft([[new THREE.Vector3(TX, TH, z0), new THREE.Vector3(TX + s * TW, 0, z0)], [new THREE.Vector3(TX, TH, z1), new THREE.Vector3(TX + s * TW, 0, z1)]], c, { flip: s < 0, flat: true });
    }
  }
  g.shape([[-TW, 0], [0, TH], [TW, 0]], 0.03, [TX, 0, TL / 2], CANVAS);
  g.shape([[-TW, 0], [0, TH], [-TW * 0.35, 0]], 0.03, [TX, 0, -TL / 2], CANVAS);
  g.shape([[TW, 0], [0, TH], [TW * 0.35, 0]], 0.03, [TX, 0, -TL / 2], CANVAS);
  g.rod([TX, 0, -TL / 2 - 0.02], [TX, TH + 0.25, -TL / 2 - 0.02], 0.04, WOOD_D, { seg: 4 });
  g.rod([TX, 0, TL / 2 + 0.02], [TX, TH + 0.25, TL / 2 + 0.02], 0.04, WOOD_D, { seg: 4 });
  g.shape([[0, 0.14], [0.55, 0], [0, -0.14]], 0.01, [TX, TH + 0.12, -TL / 2 - 0.02], 0xf29a1f);
  for (const s of [-1, 1]) for (const z of [-TL / 2, TL / 2]) g.rod([TX + s * TW, 0.02, z], [TX + s * (TW + 0.6), 0.02, z + Math.sign(z) * 0.4], 0.012, CANVAS, { seg: 3 });
  g.sphere(1, [TX, TH - 0.12, 0], SNOW, { seg: 6, scale: [0.42, 0.14, TL / 2 + 0.05] });
  // the fire barrel
  const FX = 1.0, FZ = -0.5;
  g.cyl(0.36, 0.32, 0.8, [FX, 0.45, FZ], 0x3a3f46, { seg: 9, open: true });
  for (const y of [0.25, 0.65]) g.torus(0.36, 0.025, [FX, y, FZ], IRON, { rot: [Math.PI / 2, 0, 0], seg: 9, tube: 4 });
  for (let i = 0; i < 3; i++) { const a = i * 2.1; g.rod([FX + Math.cos(a) * 0.28, 0, FZ + Math.sin(a) * 0.28], [FX + Math.cos(a) * 0.3, 0.08, FZ + Math.sin(a) * 0.3], 0.03, IRON, { seg: 3 }); }
  // a sled of tools, a crate, and their stack of cut blocks
  g.box([0.8, 0.5, 0.6], [1.9, 0.25, 1.3], 0xa98650, { rot: [0, 0.4, 0] });
  g.box([0.82, 0.05, 0.62], [1.9, 0.52, 1.3], WOOD_D, { rot: [0, 0.4, 0] });
  g.rod([2.4, 0, 0.7], [2.2, 1.3, 0.8], 0.025, WOOD, { seg: 4 });
  g.box([0.012, 0.5, 0.1], [2.17, 1.1, 0.82], STEEL, { rot: [0, 0, 0.15] });
  g.box([1.5, 0.08, 1.1], [0.2, 0.04, 1.9], WOOD_D);
  const base = new THREE.Mesh(g.build(), mat());
  group.add(base);

  const stack = new THREE.InstancedMesh(iceBlockGeometry(), iceBlockMaterial(2), 8);
  const m4 = new THREE.Matrix4();
  const spots: V3[] = [[-0.25, 0.3, 1.65], [0.3, 0.3, 1.65], [-0.25, 0.3, 2.2], [0.3, 0.3, 2.2], [0.82, 0.3, 1.9], [0.02, 0.82, 1.7], [0.02, 0.82, 2.22], [0.55, 0.82, 1.9]];
  spots.forEach((p, i) => stack.setMatrixAt(i, m4.makeScale(0.5, 0.5, 0.5).setPosition(p[0], p[1], p[2])));
  stack.frustumCulled = false;
  group.add(stack);

  // fire: embers in the barrel and a flickering flame
  const fireMat = glowMaterial(0xff8a2a, 3);
  const fg = new Geo();
  fg.cyl(0.3, 0.3, 0.06, [FX, 0.78, FZ], 0xffffff, { seg: 9 });
  const embers = new THREE.Mesh(fg.build(), fireMat);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 6), fireMat);
  flame.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flame.geometry.getAttribute('position').count * 3).fill(1), 3));
  flame.position.set(FX, 1.05, FZ);
  group.add(embers, flame);

  // two workers: walk out, saw, carry a block home
  const workers = [createWorker(0xc9523c), createWorker(0x2f7fd0)];
  const home = new THREE.Vector3(0.4, 0, 1.2);
  const sites = [new THREE.Vector3(3.6, 0, -3.4), new THREE.Vector3(-0.8, 0, -4.6)];
  workers.forEach((w) => { w.group.scale.setScalar(0.92); group.add(w.group); });
  const p = new THREE.Vector3();

  const update = (_dt: number, t: number, active: boolean) => {
    flame.scale.set(1 + Math.sin(t * 13) * 0.12, 1 + Math.sin(t * 17 + 1) * 0.22 + Math.sin(t * 7.3) * 0.1, 1 + Math.cos(t * 11) * 0.12);
    flame.rotation.y = t * 2;
    workers.forEach((w, i) => {
      const period = 10, u = active ? ((t / period + i * 0.47) % 1 + 1) % 1 : 0.5;
      const site = sites[i];
      let walk = 0, saw = 0, carry = false, dirOut = 1, f: number;
      if (u < 0.22) { f = ease(u / 0.22); walk = 1; }
      else if (u < 0.72) { f = 1; saw = active ? 1 : 0; }
      else { f = 1 - ease((u - 0.72) / 0.28); walk = 1; carry = true; dirOut = -1; }
      p.lerpVectors(home, site, f);
      w.group.position.set(p.x, 0, p.z);
      const face = Math.atan2(-(site.x - home.x) * dirOut, -(site.z - home.z) * dirOut);
      w.group.rotation.y = saw ? Math.atan2(-(site.x - home.x), -(site.z - home.z)) : face;
      const step = Math.sin(t * 9 + i) * walk;
      w.legs[0].rotation.x = step * 0.6; w.legs[1].rotation.x = -step * 0.6;
      const stroke = Math.sin(t * 7 + i * 2) * saw;
      const bend = -saw * (0.3 + stroke * 0.1);
      // bend at the hips, not at the feet
      w.torso.rotation.x = bend;
      w.torso.position.set(0, Math.abs(step) * 0.03 - saw * 0.06 + 0.5 * (1 - Math.cos(bend)), -0.5 * Math.sin(bend));
      w.legs[0].position.y = w.legs[1].position.y = 0.5 - saw * 0.06;
      w.arms.position.set(0, 0.9 - saw * (0.16 - stroke * 0.14), -saw * 0.12);
      w.arms.rotation.x = saw ? -0.2 : carry ? -0.5 : step * 0.25;
      w.saw.visible = !carry;
      w.saw.rotation.x = saw ? 0 : 1.2;
      w.saw.position.set(0, saw ? 0 : 0.1, saw ? 0 : 0.2);
      w.block.visible = carry;
    });
  };
  update(0, 0, true);
  return { group, update, setNight(n) { fireMat.emissiveIntensity = 3 + 2.5 * Math.min(1, Math.max(0, n)); } };
}

function machine(): StationModel {
  const group = new THREE.Group();
  group.name = 'station-machine';
  const g = new Geo();
  // skids and deck
  for (const s of [-1, 1]) {
    g.tube([[s * 1.1, 0.06, 2.0], [s * 1.1, 0.06, -1.6], [s * 1.1, 0.2, -2.05], [s * 1.1, 0.45, -2.2]], 0.07, STEEL, { seg: 5, res: 10 });
    g.box([0.1, 0.3, 0.1], [s * 1.1, 0.25, 1.5], IRON); g.box([0.1, 0.3, 0.1], [s * 1.1, 0.25, -1.2], IRON);
  }
  g.box([2.4, 0.1, 1.9], [0, 0.42, 1.0], 0x4a5058);
  g.box([2.4, 0.12, 0.14], [0, 0.42, -1.2], 0x4a5058);
  // the A-frame over the cut, hazard-striped
  const apex: V3 = [0, 3.5, -0.7];
  for (const s of [-1, 1]) {
    g.rod([s * 1.1, 0.4, -1.5], [s * 0.18, apex[1], apex[2]], 0.07, ORANGE, { seg: 5 });
    g.rod([s * 1.1, 0.4, 0.3], [s * 0.18, apex[1], apex[2]], 0.07, ORANGE, { seg: 5 });
    g.rod([s * 0.75, 1.5, -1.22], [s * 0.75, 1.5, -0.06], 0.04, IRON, { seg: 4 });
    for (let i = 0; i < 3; i++) g.box([0.16, 0.12, 0.16], [s * (0.95 - i * 0.24), 0.95 + i * 0.85, -1.33 + i * 0.17], IRON);
  }
  g.box([0.6, 0.22, 0.4], [0, apex[1], apex[2]], IRON);
  // guide rails for the blade
  for (const s of [-1, 1]) g.box([0.06, 2.9, 0.06], [s * 0.2, 1.95, -0.7], STEEL);
  // engine: block, tank, exhaust, belt guard
  g.box([1.2, 0.8, 0.9], [-0.35, 0.87, 1.15], 0x2f5a4a);
  g.box([1.24, 0.08, 0.94], [-0.35, 1.3, 1.15], IRON);
  g.cyl(0.24, 0.24, 0.8, [-0.35, 1.52, 1.15], RED, { rot: [0, 0, Math.PI / 2], seg: 9 });
  g.rod([-0.8, 1.3, 1.45], [-0.8, 2.3, 1.45], 0.05, IRON, { seg: 5 });
  g.cyl(0.08, 0.05, 0.14, [-0.8, 2.36, 1.45], IRON, { seg: 6 });
  g.box([0.14, 0.5, 1.5], [0.62, 1.2, 0.35], ORANGE, { rot: [0.5, 0, 0] });
  for (let i = 0; i < 5; i++) g.box([1.0, 0.03, 0.02], [-0.35, 0.62 + i * 0.13, 0.69], IRON);
  // a pallet beside it, where the pile grows
  g.box([1.9, 0.07, 1.9], [2.6, 0.12, 0.2], WOOD_D);
  for (let i = 0; i < 5; i++) g.box([0.3, 0.04, 1.9], [1.85 + i * 0.38, 0.17, 0.2], WOOD);
  for (const z of [-0.6, 1.0]) g.box([1.9, 0.1, 0.12], [2.6, 0.05, z], WOOD_D);
  // a chute from the cut to the pallet
  g.box([1.6, 0.05, 0.7], [1.35, 0.42, -0.7], STEEL, { rot: [0, 0, -0.18] });
  for (const z of [-1.05, -0.35]) g.box([1.6, 0.16, 0.04], [1.35, 0.47, z], IRON, { rot: [0, 0, -0.18] });
  group.add(new THREE.Mesh(g.build(), mat()));

  // the blade: a tall saw that pumps up and down through the ice
  const bg = new Geo();
  const teeth: [number, number][] = [[0.16, 0.9], [0.16, -1.5], [0.1, -1.62], [-0.08, -1.5]];
  for (let i = 0; i < 12; i++) { teeth.push([-0.2, -1.4 + i * 0.2]); teeth.push([-0.08, -1.3 + i * 0.2]); }
  teeth.push([-0.08, 0.9]);
  bg.shape(teeth, 0.03, [0, 0, 0], 0xcfd8de, { rot: [0, Math.PI / 2, 0] });
  bg.box([0.46, 0.24, 0.2], [0, 1.0, 0], IRON);
  const blade = new THREE.Mesh(bg.build(), mat());
  blade.position.set(0, 1.6, -0.7);
  group.add(blade);

  // flywheel and connecting rod
  const wheel = new THREE.Group();
  const wg = new Geo();
  wg.torus(0.62, 0.08, [0, 0, 0], IRON, { rot: [0, Math.PI / 2, 0], seg: 16, tube: 5 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; wg.rod([0, 0, 0], [0, Math.cos(a) * 0.6, Math.sin(a) * 0.6], 0.035, STEEL, { seg: 4 }); }
  wg.cyl(0.12, 0.12, 0.2, [0, 0, 0], RED, { rot: [0, 0, Math.PI / 2], seg: 8 });
  wg.cyl(0.06, 0.06, 0.2, [0.08, 0.42, 0], STEEL, { rot: [0, 0, Math.PI / 2], seg: 6 });
  wheel.add(new THREE.Mesh(wg.build(), mat()));
  wheel.position.set(0.62, 1.45, 0.75);
  group.add(wheel);
  const rodG = new Geo();
  rodG.box([0.06, 0.08, 1.0], [0, 0, -0.5], STEEL);
  const rod = new THREE.Mesh(rodG.build(), mat());
  group.add(rod);

  // a status lamp on the frame
  const lampMat = glowMaterial(0xffb04a, 2.2);
  const lg = new Geo(); lg.sphere(0.12, [0, apex[1] + 0.22, apex[2]], 0xffffff, { seg: 7 });
  group.add(new THREE.Mesh(lg.build(), lampMat));

  let angle = 0, spin = 0, night = 0;
  const pin = new THREE.Vector3(), top = new THREE.Vector3();
  const update = (dt: number, t: number, active: boolean) => {
    spin += ((active ? 7 : 0) - spin) * Math.min(1, dt * 2.5);
    angle += spin * dt;
    if (dt === 0 && active) { angle = t * 7; spin = 7; }
    wheel.rotation.x = angle;
    const stroke = Math.sin(angle);
    blade.position.y = 1.55 + stroke * 0.42;
    blade.position.x = active ? Math.sin(t * 53) * 0.004 : 0;
    // the rod from the crank pin to the head of the blade
    pin.set(0.72, 1.45 + Math.cos(angle) * 0.42, 0.75 + Math.sin(angle) * 0.42);
    top.set(0.3, blade.position.y + 1.0, -0.6);
    rod.position.copy(pin);
    rod.lookAt(top.x + (rod.parent ? 0 : 0), top.y, top.z);
    rod.rotateY(Math.PI);
    rod.scale.z = pin.distanceTo(top);
    lampMat.emissiveIntensity = (active ? 1.6 + Math.sin(t * 6) * 0.8 : 0.3) * (1 + night);
  };
  update(0, 0, true);
  return { group, update, setNight(n) { night = Math.min(1, Math.max(0, n)); } };
}

function lamp(): StationModel {
  const group = new THREE.Group();
  group.name = 'station-lamp';
  const g = new Geo();
  const hub: V3 = [0, 2.35, 0];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5, foot: V3 = [Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15];
    g.rod(foot, hub, 0.045, 0x4a5058, { seg: 5 });
    g.cyl(0.12, 0.14, 0.05, [foot[0], 0.025, foot[2]], IRON, { seg: 6 });
    g.rod([foot[0] * 0.55, 1.07, foot[2] * 0.55], [Math.cos(a + 2.094) * 1.15 * 0.55, 1.07, Math.sin(a + 2.094) * 1.15 * 0.55], 0.02, IRON, { seg: 3 });
  }
  g.cyl(0.12, 0.12, 0.3, [0, 2.4, 0], IRON, { seg: 7 });
  // the dish: a shallow reflector facing down
  g.lathe([[0.08, 0.42], [0.45, 0.3], [0.8, 0.08], [0.9, -0.06]], [0, 2.5, 0], 0xb9c2c9, { seg: 14 });
  g.lathe([[0.88, -0.05], [0.78, 0.07], [0.44, 0.28], [0.08, 0.4]], [0, 2.49, 0], 0xf2c27a, { seg: 14 });
  g.torus(0.9, 0.03, [0, 2.44, 0], IRON, { rot: [Math.PI / 2, 0, 0], seg: 14, tube: 4 });
  // the cage round the element
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.rod([Math.cos(a) * 0.26, 2.5, Math.sin(a) * 0.26], [Math.cos(a) * 0.2, 1.72, Math.sin(a) * 0.2], 0.012, IRON, { seg: 3 }); }
  g.torus(0.2, 0.014, [0, 1.72, 0], IRON, { rot: [Math.PI / 2, 0, 0], seg: 10, tube: 3 });
  g.torus(0.24, 0.012, [0, 2.15, 0], IRON, { rot: [Math.PI / 2, 0, 0], seg: 10, tube: 3 });
  // battery box and cable
  g.box([0.55, 0.4, 0.4], [0.75, 0.2, -0.9], 0x2f5a4a);
  g.box([0.6, 0.05, 0.44], [0.75, 0.42, -0.9], IRON);
  g.tube([[0.75, 0.42, -0.9], [0.5, 0.9, -0.6], [0.2, 1.8, -0.2], [0, 2.3, 0]], 0.02, IRON, { seg: 4, res: 10 });
  group.add(new THREE.Mesh(g.build(), mat()));

  const heatMat = glowMaterial(0xff5a1e, 3);
  const hg = new Geo();
  hg.cyl(0.07, 0.07, 0.62, [0, 2.08, 0], 0xffffff, { seg: 7 });
  for (let i = 0; i < 5; i++) hg.torus(0.13, 0.028, [0, 1.84 + i * 0.12, 0], 0xffffff, { rot: [Math.PI / 2 + 0.12, i, 0], seg: 10, tube: 4 });
  const element = new THREE.Mesh(hg.build(), heatMat);
  group.add(element);
  // the pool of warm light it throws on the ice
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24), new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  {
    // bright in the middle, fading to nothing at the rim
    const pp = pool.geometry.getAttribute('position'), cc = new Float32Array(pp.count * 3);
    for (let i = 0; i < pp.count; i++) { const f = Math.hypot(pp.getX(i), pp.getY(i)) < 0.01 ? 1 : 0; cc[i * 3] = cc[i * 3 + 1] = cc[i * 3 + 2] = f; }
    pool.geometry.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    (pool.material as THREE.MeshBasicMaterial).vertexColors = true;
  }
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.03; pool.name = 'lamp-pool';
  group.add(pool);

  let night = 0;
  const update = (_dt: number, t: number, active: boolean) => {
    const pulse = active ? 1 + Math.sin(t * 2.3) * 0.08 + Math.sin(t * 31) * 0.03 : 0.12;
    heatMat.emissiveIntensity = (2.6 + night * 2.4) * pulse;
    (pool.material as THREE.MeshBasicMaterial).opacity = (0.2 + night * 0.4) * pulse;
  };
  update(0, 0, true);
  return { group, update, setNight(n) { night = Math.min(1, Math.max(0, n)); } };
}

export function createStationModel(kind: StationKind): StationModel {
  return kind === 'crew' ? crew() : kind === 'machine' ? machine() : lamp();
}
