// The things frozen in the ice, and the ice blocks themselves. Silhouettes first: every find is
// built so that, seen from straight above, it is recognised at once.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FIND_BY_ID } from '../../core/config';
import { Geo, fitTo, stdMat, type V3 } from './geo';

const RX = (a: number) => new THREE.Matrix4().makeRotationX(a);
const RZ = (a: number) => new THREE.Matrix4().makeRotationZ(a);
const EUL = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
/** Lays a model built in the XY plane (a side view) flat on the ground. */
const FLAT = RX(-Math.PI / 2);

const IRON = 0x2f3439, RUST = 0x7a4630, WOOD = 0x8a5f36, WOOD_D = 0x5c3d22, WOOD_L = 0xb08850;
const BRASS = 0xc9a24a, STEEL = 0x9aa4ab, RED = 0xa8342c, CREAM = 0xf0e4c2, MARIGOLD = 0xf29a1f;

function fish(g: Geo) {
  g.frame = FLAT;
  // a pike: long, flat-snouted, its fins set far back
  g.blob([[-0.5, 0], [-0.44, 0.03], [-0.3, 0.055], [-0.05, 0.075], [0.18, 0.07], [0.34, 0.038], [0.41, 0.024], [0.41, -0.024], [0.34, -0.038], [0.18, -0.07], [-0.05, -0.085], [-0.3, -0.065], [-0.44, -0.035]], 0.1, [0, 0, 0], 0x5c6a3a, { bevel: 0.03, res: 40 });
  g.blob([[-0.46, -0.02], [-0.3, -0.03], [-0.05, -0.04], [0.2, -0.035], [0.34, -0.02], [0.3, -0.045], [0.1, -0.078], [-0.1, -0.09], [-0.32, -0.07], [-0.44, -0.04]], 0.108, [0, 0, 0], 0xc9c7a0, { bevel: 0.03, res: 30 });
  g.shape([[0.38, 0.022], [0.52, 0.13], [0.47, 0], [0.52, -0.13], [0.38, -0.022]], 0.02, [0, 0, 0], 0x8a4a2c);
  g.shape([[0.17, 0.06], [0.3, 0.14], [0.35, 0.035]], 0.02, [0, 0, 0], 0x8a4a2c);
  g.shape([[0.17, -0.06], [0.3, -0.135], [0.34, -0.03]], 0.02, [0, 0, 0], 0x8a4a2c);
  g.shape([[-0.08, -0.075], [0.02, -0.135], [0.05, -0.07]], 0.02, [0, 0, 0], 0x8a4a2c);
  g.shape([[-0.29, -0.06], [-0.2, -0.125], [-0.17, -0.06]], 0.02, [0, 0, 0], 0x8a4a2c);
  for (const s of [-1, 1]) {
    g.sphere(0.016, [-0.38, 0.022, s * 0.062], 0xf2e9b0, { seg: 6 });
    g.sphere(0.008, [-0.382, 0.022, s * 0.074], 0x101010, { seg: 5 });
  }
}

function boot(g: Geo) {
  g.frame = FLAT;
  g.blob([[-0.02, 0.02], [0.2, 0.02], [0.3, 0.03], [0.32, 0.07], [0.27, 0.11], [0.17, 0.13], [0.13, 0.2], [0.14, 0.36], [0.06, 0.4], [-0.03, 0.37], [-0.04, 0.2]], 0.11, [0, 0, 0], 0x6b4a2e, { bevel: 0.025, res: 36 });
  g.shape([[-0.045, -0.015], [0.33, -0.015], [0.335, 0.025], [-0.045, 0.025]], 0.125, [0, 0, 0], 0x241f1c, { bevel: 0.01 });
  g.box([0.09, 0.035, 0.125], [0.0, -0.03, 0], 0x241f1c);
  g.shape([[-0.035, 0.34], [0.145, 0.33], [0.15, 0.39], [0.06, 0.43], [-0.04, 0.4]], 0.13, [0, 0, 0], 0x4a3220, { bevel: 0.01 });
  for (let i = 0; i < 4; i++) g.box([0.012, 0.045, 0.13], [0.15 + i * 0.012 - i * 0.004, 0.16 + i * 0.05, 0], 0xd8cfb8, { rot: [0, 0, 0.5] });
}

function bottle(g: Geo) {
  g.frame = EUL(0, 0.3, Math.PI / 2);
  g.lathe([[0, 0], [0.046, 0], [0.052, 0.015], [0.052, 0.17], [0.042, 0.205], [0.017, 0.245], [0.017, 0.29], [0.022, 0.292], [0.022, 0.305], [0, 0.305]], [0, 0, 0], 0x3f7a5a, { seg: 10 });
  g.cyl(0.0535, 0.0535, 0.09, [0, 0.1, 0], CREAM, { seg: 10, open: true });
  g.cyl(0.016, 0.014, 0.03, [0, 0.318, 0], 0xb08850, { seg: 7 });
  g.torus(0.0545, 0.004, [0, 0.1, 0], RED, { rot: [Math.PI / 2, 0, 0], seg: 10, tube: 4 });
}

function lantern(g: Geo) {
  g.frame = EUL(0, 0.4, Math.PI / 2 - 0.12);
  g.cyl(0.075, 0.085, 0.025, [0, 0.012, 0], IRON, { seg: 10 });
  g.cyl(0.06, 0.075, 0.06, [0, 0.055, 0], RED, { seg: 10 });
  g.lathe([[0.034, 0], [0.056, 0.04], [0.058, 0.08], [0.04, 0.13]], [0, 0.09, 0], 0xe8d79a, { seg: 9 });
  g.cyl(0.05, 0.036, 0.03, [0, 0.235, 0], RED, { seg: 10 });
  g.cone(0.058, 0.035, [0, 0.265, 0], IRON, { seg: 10 });
  g.cyl(0.018, 0.022, 0.03, [0, 0.29, 0], IRON, { seg: 7 });
  for (const s of [-1, 1]) {
    g.rod([s * 0.075, 0.03, 0], [s * 0.078, 0.24, 0], 0.007, IRON, { seg: 4 });
    g.rod([s * 0.078, 0.24, 0], [s * 0.04, 0.27, 0], 0.007, IRON, { seg: 4 });
  }
  g.torus(0.085, 0.006, [0, 0.25, 0], IRON, { arc: Math.PI, seg: 10, tube: 4 });
}

function wheel(g: Geo, c: V3, R: number, tyre: number, spokes: number, rim: number, spokeCol: number, axis: 'z' | 'x' = 'z', hub = 0.05) {
  const rot: V3 = axis === 'z' ? [0, 0, 0] : [0, Math.PI / 2, 0];
  g.torus(R, tyre, c, rim, { rot, seg: 16, tube: 5 });
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, dx = Math.cos(a) * R, dy = Math.sin(a) * R;
    const end: V3 = axis === 'z' ? [c[0] + dx, c[1] + dy, c[2]] : [c[0], c[1] + dy, c[2] + dx];
    g.rod(c, end, tyre * 0.32, spokeCol, { seg: 3 });
  }
  g.cyl(hub, hub, tyre * 2.2, c, spokeCol, { rot: axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2], seg: 6 });
}

function bike(g: Geo) {
  g.frame = FLAT;
  const F = 0x9c3329, rear: V3 = [-0.53, 0.34, 0], front: V3 = [0.55, 0.34, 0];
  const bb: V3 = [-0.1, 0.29, 0], seat: V3 = [-0.22, 0.8, 0], headT: V3 = [0.36, 0.82, 0], headB: V3 = [0.4, 0.66, 0];
  wheel(g, rear, 0.33, 0.024, 8, 0x23262b, 0x9aa4ab, 'z', 0.03);
  wheel(g, front, 0.33, 0.024, 8, 0x23262b, 0x9aa4ab, 'z', 0.03);
  for (const [a, b] of [[bb, seat], [seat, headT], [bb, headB], [headT, headB]] as [V3, V3][]) g.rod(a, b, 0.02, F, { seg: 5 });
  for (const s of [-1, 1]) {
    g.rod([bb[0], bb[1], s * 0.03], [rear[0], rear[1], s * 0.045], 0.012, F, { seg: 4 });
    g.rod([seat[0] + 0.02, seat[1] - 0.06, s * 0.02], [rear[0], rear[1], s * 0.045], 0.011, F, { seg: 4 });
    g.rod([headB[0], headB[1], s * 0.03], [front[0], front[1], s * 0.045], 0.014, F, { seg: 4 });
  }
  g.rod(headT, [0.33, 0.95, 0], 0.014, STEEL, { seg: 4 });
  g.tube([[0.4, 0.9, -0.25], [0.31, 0.95, -0.17], [0.33, 0.95, 0], [0.31, 0.95, 0.17], [0.4, 0.9, 0.25]], 0.014, STEEL, { seg: 4, res: 10 });
  for (const s of [-1, 1]) g.cyl(0.02, 0.02, 0.09, [0.4, 0.9, s * 0.27], 0x2a2420, { rot: [Math.PI / 2, 0, 0], seg: 5 });
  g.rod(seat, [-0.24, 0.88, 0], 0.012, STEEL, { seg: 4 });
  g.blob([[-0.38, 0], [-0.3, 0.06], [-0.1, 0.035], [-0.06, 0], [-0.1, -0.035], [-0.3, -0.06]], 0.04, [0, 0.9, 0], 0x3a2a1c, { rot: [Math.PI / 2, 0, 0], bevel: 0.012 });
  g.cyl(0.095, 0.095, 0.012, [bb[0], bb[1], 0.045], STEEL, { rot: [Math.PI / 2, 0, 0], seg: 12 });
  g.rod([bb[0], bb[1], 0.06], [bb[0] + 0.15, bb[1] - 0.08, 0.06], 0.01, STEEL, { seg: 4 });
  g.rod([bb[0], bb[1], -0.06], [bb[0] - 0.15, bb[1] + 0.08, -0.06], 0.01, STEEL, { seg: 4 });
  g.box([0.09, 0.02, 0.07], [bb[0] + 0.15, bb[1] - 0.08, 0.11], 0x23262b);
  g.box([0.09, 0.02, 0.07], [bb[0] - 0.15, bb[1] + 0.08, -0.11], 0x23262b);
  // mudguards and a rack: an old utility bike
  g.torus(0.375, 0.012, rear, F, { arc: Math.PI * 0.75, rot: [0, 0, Math.PI * 0.2], seg: 10, tube: 4, scale: [1, 1, 2.6] });
  g.torus(0.375, 0.012, front, F, { arc: Math.PI * 0.6, rot: [0, 0, Math.PI * 0.25], seg: 10, tube: 4, scale: [1, 1, 2.6] });
  g.box([0.34, 0.015, 0.13], [-0.56, 0.74, 0], STEEL);
}

function oldsled(g: Geo) {
  for (const s of [-1, 1]) {
    g.tube([[-0.6, 0.02, s * 0.19], [0.25, 0.02, s * 0.19], [0.48, 0.07, s * 0.19], [0.6, 0.22, s * 0.19], [0.5, 0.3, s * 0.19]], 0.018, RED, { seg: 5, res: 14 });
    for (const x of [-0.42, -0.05, 0.3]) g.rod([x, 0.02, s * 0.19], [x, 0.23, s * 0.17], 0.014, WOOD_D, { seg: 4 });
    g.box([1.0, 0.03, 0.035], [-0.08, 0.235, s * 0.17], WOOD_D);
  }
  for (let i = 0; i < 5; i++) g.box([1.02, 0.02, 0.06], [-0.08 + (i % 2) * 0.015, 0.255, -0.15 + i * 0.075], i % 2 ? WOOD_L : WOOD);
  g.rod([0.5, 0.3, -0.19], [0.5, 0.3, 0.19], 0.016, WOOD_D, { seg: 5 });
  g.rod([0.43, 0.255, -0.16], [0.5, 0.3, -0.19], 0.014, WOOD_D, { seg: 4 });
  g.rod([0.43, 0.255, 0.16], [0.5, 0.3, 0.19], 0.014, WOOD_D, { seg: 4 });
  g.tube([[0.5, 0.3, -0.12], [0.75, 0.12, -0.06], [0.9, 0.03, 0.05]], 0.008, CREAM, { seg: 3, res: 8 });
}

function anchor(g: Geo) {
  g.frame = EUL(-Math.PI / 2, 0, 0);
  g.box([0.085, 1.05, 0.075], [0, 0.08, 0], IRON);
  g.torus(0.085, 0.022, [0, 0.69, 0], IRON, { seg: 12, tube: 5 });
  g.box([0.62, 0.075, 0.085], [0, 0.5, 0], WOOD_D);
  for (const s of [-1, 1]) g.sphere(0.055, [s * 0.31, 0.5, 0], RUST, { seg: 6 });
  // the arms: a broad curve with flukes pointing up
  g.torus(0.42, 0.045, [0, -0.07, 0], IRON, { arc: Math.PI * 0.86, rot: [0, 0, Math.PI * 1.07], seg: 14, tube: 5, scale: [1, 1, 1.5] });
  for (const s of [-1, 1]) {
    const m = new THREE.Matrix4().makeScale(s, 1, 1);
    g.shape([[0.3, -0.13], [0.56, -0.02], [0.47, 0.16], [0.38, 0.02]], 0.06, [0, 0, 0], RUST, { matrix: m, bevel: 0.012 });
  }
  g.shape([[-0.07, -0.46], [0.07, -0.46], [0, -0.58]], 0.08, [0, 0, 0], IRON, { bevel: 0.01 });
}

function milkcan(g: Geo) {
  g.frame = EUL(0, 0.5, Math.PI / 2 - 0.08);
  g.lathe([[0, 0], [0.165, 0], [0.175, 0.02], [0.175, 0.36], [0.155, 0.43], [0.1, 0.5], [0.1, 0.56], [0.128, 0.575], [0.128, 0.6], [0, 0.6]], [0, 0, 0], 0x8e989f, { seg: 12 });
  for (const y of [0.03, 0.2, 0.36]) g.torus(0.177, 0.008, [0, y, 0], 0x646d73, { rot: [Math.PI / 2, 0, 0], seg: 12, tube: 4 });
  g.cyl(0.05, 0.06, 0.035, [0, 0.615, 0], 0x646d73, { seg: 8 });
  for (const s of [-1, 1]) g.torus(0.05, 0.011, [s * 0.15, 0.45, 0], 0x646d73, { arc: Math.PI, rot: [0, 0, -s * Math.PI / 2], seg: 8, tube: 4 });
}

function chest(g: Geo) {
  g.frame = EUL(0.12, 0.5, 0.2);
  g.box([0.9, 0.42, 0.52], [0, 0.21, 0], WOOD);
  g.add(new THREE.CylinderGeometry(0.26, 0.26, 0.9, 10, 1, false, 0, Math.PI), [0, 0.42, 0], WOOD_L, { rot: [0, 0, Math.PI / 2], scale: [0.72, 1, 1] });
  for (const x of [-0.4, 0, 0.4]) {
    g.box([0.07, 0.43, 0.54], [x, 0.215, 0], IRON);
    g.torus(0.262, 0.015, [x, 0.42, 0], IRON, { arc: Math.PI, rot: [0, Math.PI / 2, 0], seg: 10, tube: 4, scale: [1, 0.72, 2.2] });
  }
  g.box([0.14, 0.16, 0.03], [0, 0.38, -0.27], BRASS);
  g.cyl(0.025, 0.025, 0.04, [0, 0.36, -0.285], IRON, { rot: [Math.PI / 2, 0, 0], seg: 6 });
  for (const s of [-1, 1]) g.torus(0.07, 0.014, [s * 0.46, 0.27, 0], BRASS, { arc: Math.PI, rot: [0, Math.PI / 2, Math.PI], seg: 8, tube: 4 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box([0.08, 0.08, 0.08], [sx * 0.42, 0.04, sz * 0.23], BRASS);
}

/** A boat hull section: points from one gunwale round the keel to the other. */
function boatRing(x: number, half: number, depth: number, sheer: number, inset = 0): THREE.Vector3[] {
  const prof: [number, number][] = [[1, 1], [0.93, 0.62], [0.72, 0.26], [0.38, 0.06], [0, 0]];
  const pts: THREE.Vector3[] = [];
  const b = Math.max(0.001, half - inset), d = depth - inset;
  for (let i = 0; i < prof.length; i++) pts.push(new THREE.Vector3(x, sheer - d + prof[i][1] * d, -prof[i][0] * b));
  for (let i = prof.length - 2; i >= 0; i--) pts.push(new THREE.Vector3(x, sheer - d + prof[i][1] * d, prof[i][0] * b));
  return pts;
}

function boat(g: Geo) {
  g.frame = EUL(0.1, 0, 0.06);
  const L = 4, B = 0.68, D = 0.52, N = 12;
  const outer: THREE.Vector3[][] = [], inner: THREE.Vector3[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = (t - 0.5) * L;
    // a pointed bow at +x, a square transom at -x
    const w = t < 0.12 ? 0.82 + t * 1.5 : t > 0.6 ? Math.pow(Math.max(0, (1 - t) / 0.4), 0.62) : 1;
    const sheer = D + 0.16 * Math.pow(Math.abs(t - 0.45) * 2, 2);
    outer.push(boatRing(x, B * w, D * (t > 0.85 ? 1 - (t - 0.85) * 3 : 1), sheer));
    inner.push(boatRing(x, B * w, D * (t > 0.85 ? 1 - (t - 0.85) * 3 : 1), sheer, 0.045));
  }
  g.loft(outer, 0xd4dcd8, { paint: (p, _n, c) => { if (p.y < 0.22) c.set(0x8c3329); } });
  g.loft(inner, WOOD_L, { flip: true });
  g.cap(outer[0], 0xd4dcd8, { flip: true });
  for (const s of [-1, 1]) g.tube(outer.map((r) => [r[s < 0 ? 0 : r.length - 1].x, r[0].y + 0.01, r[s < 0 ? 0 : r.length - 1].z] as V3), 0.03, WOOD_D, { seg: 4, res: 14 });
  for (const x of [-1.2, -0.2, 0.85]) g.box([0.22, 0.035, 1.24 * (x > 0.5 ? 0.78 : 1)], [x, 0.34, 0], WOOD);
  g.box([0.3, 0.03, 0.9], [-1.83, 0.36, 0], WOOD);
  for (const s of [-1, 1]) {
    g.rod([-1.3, 0.42, s * 0.3], [1.1, 0.48, s * 0.42], 0.022, WOOD_L, { seg: 4 });
    g.box([0.5, 0.02, 0.13], [1.33, 0.485, s * 0.43], WOOD_L, { rot: [0, s * -0.05, 0.02] });
  }
}

function piano(g: Geo) {
  g.frame = EUL(1.15, 0.25, 0.08);
  const D = 0x3a2317, L = 0x5a3320;
  g.box([1.5, 1.22, 0.38], [0, 0.63, 0.16], D);
  g.box([1.56, 0.05, 0.44], [0, 1.26, 0.16], L);
  g.box([1.5, 0.12, 0.34], [0, 0.66, -0.2], L);
  g.box([1.34, 0.03, 0.15], [0, 0.735, -0.27], 0xf2ecdc);
  for (let i = 0; i < 26; i++) {
    if (i % 7 === 2 || i % 7 === 6) continue;
    g.box([0.028, 0.03, 0.09], [-0.64 + i * 0.0505, 0.755, -0.24], 0x121212);
  }
  g.box([1.5, 0.05, 0.06], [0, 0.78, -0.05], D);
  g.box([0.7, 0.3, 0.03], [0, 1.0, -0.045], L, { rot: [-0.15, 0, 0] });
  for (const s of [-1, 1]) {
    g.cyl(0.045, 0.035, 0.6, [s * 0.68, 0.3, -0.3], L, { seg: 6 });
    g.box([0.1, 0.72, 0.36], [s * 0.72, 0.36, -0.19], D);
    g.box([0.3, 0.36, 0.025], [s * 0.42, 1.0, -0.035], L);
  }
  g.box([1.5, 0.08, 0.1], [0, 0.04, -0.06], D);
  for (const x of [-0.09, 0.09]) g.box([0.05, 0.02, 0.1], [x, 0.09, -0.14], BRASS);
}

function statue(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.08, 0, 0.5);
  const S = 0x9d9d96, M = 0x7b8a72, S2 = 0x8b8b85;
  g.box([0.56, 0.16, 0.56], [0, 0.08, 0], S2);
  g.box([0.46, 0.1, 0.46], [0, 0.21, 0], S);
  g.lathe([[0.2, 0], [0.19, 0.3], [0.15, 0.62], [0.13, 0.8], [0.17, 0.98], [0.21, 1.12], [0.1, 1.2], [0.07, 1.27]], [0, 0.26, 0], S, { seg: 9, scale: [1, 1, 0.72] });
  g.sphere(0.115, [0, 1.63, 0], S, { seg: 8, scale: [0.9, 1.08, 0.95] });
  g.sphere(0.12, [0, 1.66, 0.03], S2, { seg: 7, scale: [0.95, 0.9, 0.95] });
  // one arm across the chest, the other raised and broken off at the elbow
  g.rod([-0.2, 1.36, 0], [-0.25, 1.05, -0.06], 0.055, S, { seg: 6 });
  g.rod([-0.25, 1.05, -0.06], [-0.02, 1.02, -0.16], 0.048, S, { seg: 6 });
  g.rod([0.2, 1.36, 0], [0.42, 1.58, -0.04], 0.055, S2, { seg: 6 });
  g.sphere(0.06, [0.2, 1.36, 0], S, { seg: 6 });
  g.sphere(0.06, [-0.2, 1.36, 0], S, { seg: 6 });
  // moss, and a fold of robe
  g.sphere(0.12, [0.1, 0.5, -0.1], M, { seg: 6, scale: [1, 1.6, 0.6] });
  g.sphere(0.1, [-0.12, 1.2, -0.08], M, { seg: 6, scale: [1, 1.2, 0.5] });
  g.rod([0.08, 1.1, -0.13], [0.16, 0.3, -0.15], 0.03, S2, { seg: 4 });
}

function car(g: Geo) {
  // it went through the ice and settled on its side: from above, the whole profile shows
  g.frame = EUL(1.22, 0, 0);
  const BODY = 0x23272c, TRIM = 0x7a1f1f, TYRE = 0x2a2b2d, SPOKE = 0xb08850;
  // chassis and running boards
  g.box([3.3, 0.1, 0.9], [0, 0.46, 0], IRON);
  for (const s of [-1, 1]) g.box([1.5, 0.05, 0.28], [-0.05, 0.42, s * 0.72], BODY);
  for (const x of [-1.2, 1.25]) for (const s of [-1, 1]) {
    wheel(g, [x, 0.38, s * 0.74], 0.31, 0.075, 8, TYRE, SPOKE, 'z', 0.07);
    // a mudguard curving over each wheel
    const pts: [number, number][] = [];
    const a0 = x > 0 ? -0.15 : 0.35, a1 = x > 0 ? Math.PI - 0.35 : Math.PI + 0.15;
    for (let i = 0; i <= 8; i++) { const a = a0 + ((a1 - a0) * i) / 8; pts.push([Math.cos(a) * 0.47, Math.sin(a) * 0.47]); }
    for (let i = 8; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / 8; pts.push([Math.cos(a) * 0.43, Math.sin(a) * 0.43]); }
    g.shape(pts, 0.3, [x, 0.38, s * 0.74], BODY);
  }
  // bonnet, radiator and lamps
  g.shape([[0.45, 0.52], [1.55, 0.52], [1.55, 0.98], [1.5, 1.04], [0.45, 1.1]], 0.7, [0, 0, 0], TRIM, { bevel: 0.03 });
  g.box([0.1, 0.66, 0.74], [1.6, 0.86, 0], BRASS);
  g.box([0.03, 0.5, 0.6], [1.655, 0.84, 0], 0x15171a);
  g.cyl(0.03, 0.03, 0.05, [1.6, 1.22, 0], BRASS, { seg: 6 });
  for (const s of [-1, 1]) {
    g.cyl(0.11, 0.08, 0.16, [1.62, 0.92, s * 0.52], BRASS, { rot: [0, 0, -Math.PI / 2], seg: 9 });
    g.cyl(0.095, 0.095, 0.02, [1.705, 0.92, s * 0.52], 0xf4ecc8, { rot: [0, 0, -Math.PI / 2], seg: 9 });
  }
  // the tub, seats, windscreen and canopy
  g.shape([[-1.55, 0.52], [0.45, 0.52], [0.45, 1.12], [-0.1, 1.16], [-1.45, 1.16], [-1.6, 1.0]], 1.24, [0, 0, 0], BODY, { bevel: 0.04 });
  g.box([0.5, 0.3, 1.0], [-0.35, 1.25, 0], 0x5a3320);
  g.box([0.5, 0.34, 1.0], [-1.2, 1.25, 0], 0x5a3320);
  for (const s of [-1, 1]) g.rod([0.42, 1.12, s * 0.58], [0.34, 1.78, s * 0.58], 0.022, BRASS, { seg: 4 });
  g.box([0.03, 0.05, 1.2], [0.34, 1.78, 0], BRASS);
  g.box([0.03, 0.05, 1.2], [0.4, 1.3, 0], BRASS);
  for (const s of [-1, 1]) g.rod([-1.5, 1.16, s * 0.58], [-1.5, 1.82, s * 0.58], 0.02, IRON, { seg: 4 });
  g.shape([[-1.62, 1.8], [0.42, 1.84], [0.5, 1.8], [0.42, 1.9], [-1.5, 1.9], [-1.66, 1.84]], 1.34, [0, 0, 0], 0x3a342c, { bevel: 0.02 });
  g.torus(0.16, 0.018, [0.12, 1.28, 0.3], 0x15171a, { rot: [0, Math.PI / 2, 0.5], seg: 10, tube: 4 });
  g.torus(0.3, 0.075, [-1.78, 0.95, 0], TYRE, { rot: [0, Math.PI / 2, 0], seg: 12, tube: 5 });
}

function bell(g: Geo) {
  g.frame = EUL(0.2, 0.3, Math.PI / 2 - 0.25);
  const BR = 0x8d6d38, VER = 0x5f9580;
  g.lathe([[0.5, 0], [0.47, 0.03], [0.39, 0.16], [0.31, 0.4], [0.27, 0.68], [0.22, 0.82], [0.12, 0.9], [0, 0.92]], [0, 0, 0], BR, { seg: 14, paint: (_p, n, c) => { if (Math.abs(n.x) + Math.abs(n.z) < 0.6) c.set(VER); } });
  g.torus(0.49, 0.03, [0, 0.03, 0], VER, { rot: [Math.PI / 2, 0, 0], seg: 14, tube: 4 });
  g.torus(0.3, 0.018, [0, 0.5, 0], VER, { rot: [Math.PI / 2, 0, 0], seg: 14, tube: 4 });
  g.cyl(0.44, 0.46, 0.02, [0, 0.06, 0], 0x4a3a20, { seg: 14 });
  g.box([1.0, 0.17, 0.2], [0, 1.04, 0], WOOD_D);
  for (const s of [-1, 1]) {
    g.box([0.05, 0.2, 0.22], [s * 0.32, 1.04, 0], IRON);
    g.torus(0.06, 0.018, [s * 0.08, 0.94, 0], BR, { arc: Math.PI, seg: 6, tube: 4 });
    g.cyl(0.035, 0.035, 0.14, [s * 0.56, 1.04, 0], IRON, { rot: [0, 0, Math.PI / 2], seg: 6 });
  }
  g.rod([0, 0.8, 0], [0.1, -0.02, 0.05], 0.022, IRON, { seg: 4 });
  g.sphere(0.07, [0.1, -0.04, 0.05], IRON, { seg: 6 });
}

function cannon(g: Geo) {
  const barrel = new THREE.Matrix4().makeRotationZ(-Math.PI / 2 + 0.09).setPosition(-0.72, 0.52, 0);
  g.lathe([[0, -0.03], [0.05, 0], [0.055, 0.05], [0.03, 0.075], [0.13, 0.1], [0.145, 0.14], [0.125, 0.165], [0.12, 0.6], [0.135, 0.62], [0.135, 0.66], [0.108, 0.68], [0.09, 1.5], [0.112, 1.53], [0.125, 1.6], [0.105, 1.63], [0.06, 1.63], [0.055, 1.5]], [0, 0, 0], 0x2a2d32, { seg: 10, matrix: barrel });
  g.cyl(0.05, 0.05, 0.5, [-0.08, 0.57, 0], 0x2a2d32, { rot: [Math.PI / 2, 0, 0], seg: 6 });
  for (const s of [-1, 1]) {
    g.shape([[-0.75, 0.16], [0.45, 0.16], [0.45, 0.62], [0.1, 0.62], [0.1, 0.5], [-0.25, 0.5], [-0.25, 0.38], [-0.75, 0.38]], 0.09, [0, 0, s * 0.21], WOOD, { bevel: 0.01 });
    for (const x of [-0.5, 0.25]) {
      g.cyl(0.17 - (x < 0 ? 0.03 : 0), 0.17 - (x < 0 ? 0.03 : 0), 0.1, [x, 0.17 - (x < 0 ? 0.03 : 0), s * 0.34], WOOD_D, { rot: [Math.PI / 2, 0, 0], seg: 10 });
      g.cyl(0.05, 0.05, 0.12, [x, 0.17 - (x < 0 ? 0.03 : 0), s * 0.34], IRON, { rot: [Math.PI / 2, 0, 0], seg: 6 });
    }
  }
  g.box([1.1, 0.07, 0.36], [-0.15, 0.2, 0], WOOD_D);
  for (const x of [-0.5, 0.25]) g.cyl(0.04, 0.04, 0.8, [x, x < 0 ? 0.14 : 0.17, 0], IRON, { rot: [Math.PI / 2, 0, 0], seg: 5 });
  g.shape([[-0.6, 0.38], [-0.3, 0.38], [-0.3, 0.46]], 0.2, [0, 0, 0], WOOD_L);
}

/** A marigold: a ruffled orange bloom, facing +y. */
export function marigold(g: Geo, c: V3, r: number, o: { rot?: V3 } = {}) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))).setPosition(c[0], c[1], c[2]);
  const prev = g.frame;
  g.frame = prev ? prev.clone().multiply(m) : m;
  g.cyl(r * 0.62, r * 0.45, r * 0.28, [0, 0, 0], 0xd9741a, { seg: 8 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.sphere(r * 0.34, [Math.cos(a) * r * 0.72, 0, Math.sin(a) * r * 0.72], MARIGOLD, { seg: 5, scale: [1, 0.5, 1] });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    g.sphere(r * 0.28, [Math.cos(a) * r * 0.36, r * 0.14, Math.sin(a) * r * 0.36], 0xffb62e, { seg: 5, scale: [1, 0.6, 1] });
  }
  g.sphere(r * 0.22, [0, r * 0.22, 0], 0xb8560f, { seg: 5, scale: [1, 0.6, 1] });
  g.frame = prev;
}

/** The carved woman with the marigold. Built standing, facing -z, feet at y = 0, about 2 m tall. */
export function figureheadParts(g: Geo) {
  const DRESS = 0x3f6f80, SKIN = 0xdcc4a2, GOLD = 0xcda646, HAIR = 0xb8862e;
  // a scrolled base sweeping into the skirt
  g.lathe([[0.1, 0], [0.16, 0.25], [0.24, 0.62], [0.25, 0.85], [0.17, 1.06], [0.15, 1.16], [0.19, 1.34], [0.2, 1.46], [0.09, 1.54], [0.065, 1.62]], [0, 0, 0], DRESS, { seg: 10, scale: [1, 1, 0.8] });
  g.torus(0.2, 0.05, [0, 0.12, 0.1], GOLD, { rot: [0, Math.PI / 2, 0], seg: 12, tube: 5, arc: Math.PI * 1.5 });
  g.torus(0.1, 0.035, [0, 0.14, 0.1], GOLD, { rot: [0, Math.PI / 2, 0.8], seg: 10, tube: 4, arc: Math.PI * 1.4 });
  g.torus(0.168, 0.028, [0, 1.07, 0], GOLD, { rot: [Math.PI / 2, 0, 0], seg: 10, tube: 4, scale: [1, 0.8, 1] });
  g.sphere(0.125, [0, 1.74, 0], SKIN, { seg: 9, scale: [0.9, 1.08, 0.95] });
  // hair blown back
  g.sphere(0.14, [0, 1.79, 0.05], HAIR, { seg: 8, scale: [1, 0.9, 1.05] });
  g.tube([[0, 1.85, 0.08], [0.02, 1.7, 0.24], [-0.03, 1.45, 0.3], [0.04, 1.2, 0.26]], 0.07, HAIR, { seg: 5, res: 9 });
  g.tube([[0.08, 1.8, 0.08], [0.14, 1.6, 0.2], [0.1, 1.38, 0.24]], 0.05, HAIR, { seg: 4, res: 7 });
  g.tube([[-0.08, 1.8, 0.08], [-0.15, 1.6, 0.2], [-0.12, 1.36, 0.22]], 0.05, HAIR, { seg: 4, res: 7 });
  // both arms reaching forward, holding the flower out over the water
  for (const s of [-1, 1]) {
    g.sphere(0.07, [s * 0.2, 1.44, 0], DRESS, { seg: 6 });
    g.rod([s * 0.2, 1.44, 0], [s * 0.2, 1.24, -0.2], 0.052, DRESS, { seg: 6 });
    g.rod([s * 0.2, 1.24, -0.2], [s * 0.07, 1.36, -0.42], 0.042, SKIN, { seg: 6 });
    g.sphere(0.05, [s * 0.07, 1.36, -0.42], SKIN, { seg: 5 });
  }
  marigold(g, [0, 1.38, -0.48], 0.17, { rot: [-Math.PI / 2 + 0.25, 0, 0] });
}

function figurehead(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.1, 0, 0.3);
  figureheadParts(g);
}

function compass(g: Geo) {
  g.frame = EUL(0.1, 0.4, 0.05);
  g.cyl(0.2, 0.19, 0.07, [0, 0.035, 0], BRASS, { seg: 14 });
  g.cyl(0.172, 0.172, 0.012, [0, 0.074, 0], 0xf0ead2, { seg: 14 });
  g.torus(0.19, 0.014, [0, 0.074, 0], BRASS, { rot: [Math.PI / 2, 0, 0], seg: 14, tube: 4 });
  const star: [number, number][] = [];
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 4 === 0 ? 0.155 : i % 2 === 0 ? 0.085 : 0.035; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
  g.shape(star, 0.006, [0, 0.083, 0], 0x2a3a4a, { rot: [-Math.PI / 2, 0, 0] });
  g.shape([[0, 0.022], [0.14, 0], [0, -0.022]], 0.008, [0, 0.092, 0], RED, { rot: [-Math.PI / 2, 0, 0.6] });
  g.shape([[0, 0.022], [-0.14, 0], [0, -0.022]], 0.008, [0, 0.092, 0], 0xe8e8e8, { rot: [-Math.PI / 2, 0, 0.6] });
  g.cyl(0.015, 0.015, 0.02, [0, 0.098, 0], BRASS, { seg: 6 });
  // the lid, hinged open
  g.cyl(0.2, 0.2, 0.025, [0, 0.19, 0.27], BRASS, { rot: [Math.PI / 2 - 0.5, 0, 0], seg: 14 });
  g.cyl(0.17, 0.17, 0.01, [0, 0.184, 0.262], 0x8a6a2c, { rot: [Math.PI / 2 - 0.5, 0, 0], seg: 14 });
  g.cyl(0.02, 0.02, 0.16, [0, 0.07, 0.2], BRASS, { rot: [0, 0, Math.PI / 2], seg: 6 });
  g.torus(0.045, 0.012, [0, 0.035, -0.24], BRASS, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 4 });
}

function seedcrate(g: Geo) {
  g.frame = EUL(0.1, 0.35, 0.16);
  const W = 1.0, H = 0.7, D = 0.72;
  g.box([W - 0.06, H - 0.06, D - 0.06], [0, H / 2, 0], 0xa98650);
  for (const sy of [0, 1]) for (const sz of [-1, 1]) g.box([W, 0.09, 0.07], [0, 0.045 + sy * (H - 0.09), sz * (D / 2 - 0.035)], WOOD);
  for (const sy of [0, 1]) for (const sx of [-1, 1]) g.box([0.07, 0.09, D], [sx * (W / 2 - 0.035), 0.045 + sy * (H - 0.09), 0], WOOD);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box([0.08, H, 0.08], [sx * (W / 2 - 0.04), H / 2, sz * (D / 2 - 0.04)], WOOD_D);
  for (const sz of [-1, 1]) g.box([1.1, 0.07, 0.03], [0, H / 2, sz * (D / 2 - 0.012)], WOOD, { rot: [0, 0, sz * 0.58] });
  for (let i = 0; i < 4; i++) g.box([W - 0.1, 0.02, 0.012], [0, H - 0.012, -0.24 + i * 0.16], WOOD_D);
  // sealed with wax, tied with ribbon, stamped with a marigold
  g.box([W + 0.02, 0.012, 0.07], [0, H + 0.006, 0], RED);
  g.box([0.07, 0.012, D + 0.02], [0, H + 0.006, 0], RED);
  g.box([0.012, H + 0.01, 0.07], [W / 2 + 0.006, H / 2, 0], RED);
  g.box([0.012, H + 0.01, 0.07], [-W / 2 - 0.006, H / 2, 0], RED);
  g.cyl(0.11, 0.12, 0.04, [0, H + 0.02, 0], 0xc02a22, { seg: 9 });
  g.cyl(0.06, 0.06, 0.02, [0, H + 0.045, 0], 0x8f1c18, { seg: 7 });
  marigold(g, [0.27, H * 0.52, -D / 2 - 0.012], 0.1, { rot: [-Math.PI / 2, 0, 0] });
  for (const s of [-1, 1]) g.torus(0.1, 0.014, [s * (W / 2 + 0.01), H * 0.62, 0.0], CREAM, { arc: Math.PI, rot: [0, Math.PI / 2, Math.PI], seg: 8, tube: 4 });
}

function logpage(g: Geo) {
  g.frame = EUL(0, 0.5, Math.PI / 2 - 0.05);
  const P = 0xfff3cf;
  g.cyl(0.06, 0.06, 0.52, [0, 0, 0], P, { seg: 10 });
  for (const s of [-1, 1]) {
    g.cyl(0.066, 0.066, 0.02, [0, s * 0.262, 0], 0xe6d39c, { seg: 10 });
    g.cyl(0.03, 0.03, 0.03, [0, s * 0.27, 0], 0xcdb67a, { seg: 6 });
  }
  // a loose corner of the page, a ribbon and its tails
  g.shape([[0.055, -0.22], [0.2, -0.2], [0.21, 0.16], [0.055, 0.2]], 0.008, [0, 0, 0.03], P, { rot: [0, -0.5, 0] });
  g.torus(0.064, 0.016, [0, 0, 0], 0xd22a22, { rot: [Math.PI / 2, 0, 0], seg: 10, tube: 4 });
  g.box([0.16, 0.035, 0.008], [0.11, -0.03, -0.055], 0xd22a22, { rot: [0, 0.5, -0.5] });
  g.box([0.14, 0.035, 0.008], [0.1, 0.035, -0.06], 0xd22a22, { rot: [0, 0.5, 0.35] });
  g.cyl(0.035, 0.035, 0.015, [0.0, 0, -0.066], 0xb8231c, { rot: [Math.PI / 2, 0, 0], seg: 7 });
}


// ---------- High Tarn: climbing gear and the mail plane ----------
function axe(g: Geo) {
  g.frame = FLAT;
  g.box([0.06, 0.82, 0.045], [0, 0.41, 0], WOOD, { paint: (p, _n, out) => { if (p.y < 0.12) out.setHex(STEEL); } });
  g.shape([[-0.36, 0.02], [-0.02, 0.05], [0.02, 0.05], [0.16, 0.03], [0.17, -0.03], [0.02, -0.04], [-0.02, -0.04], [-0.32, -0.04], [-0.4, -0.09]], 0.035, [0, 0.82, -0.018], STEEL);
  g.cone(0.025, 0.08, [0, -0.04, 0], STEEL, { rot: [Math.PI, 0, 0], seg: 5 });
  g.torus(0.04, 0.008, [0.04, 0.5, 0], RED, { rot: [0, Math.PI / 2, 0], seg: 8, tube: 3 });
}

function crampons(g: Geo) {
  g.frame = EUL(0, 0.4, 0);
  for (const s of [-1, 1]) {
    const x = s * 0.13;
    g.box([0.09, 0.018, 0.34], [x, 0.06, 0], STEEL);
    for (let i = 0; i < 5; i++) for (const e of [-1, 1]) g.cone(0.012, 0.06, [x + e * 0.04, 0.025, -0.13 + i * 0.065], STEEL, { rot: [Math.PI, 0, 0], seg: 4 });
    g.cone(0.014, 0.07, [x, 0.06, -0.2], STEEL, { rot: [-Math.PI / 2, 0, 0], seg: 4 });
    g.tube([[x - 0.05, 0.07, -0.08], [x, 0.14, -0.06], [x + 0.05, 0.07, -0.04]], 0.008, RED, { seg: 3, res: 6 });
    g.tube([[x - 0.05, 0.07, 0.1], [x, 0.13, 0.12], [x + 0.05, 0.07, 0.14]], 0.008, RED, { seg: 3, res: 6 });
  }
}

function thermos(g: Geo) {
  g.frame = EUL(0, 0.6, Math.PI / 2 - 0.1);
  g.lathe([[0, 0], [0.06, 0], [0.065, 0.02], [0.065, 0.28], [0.05, 0.31], [0, 0.31]], [0, 0, 0], 0x3d6b54, { seg: 10 });
  g.cyl(0.067, 0.067, 0.08, [0, 0.33, 0], STEEL, { seg: 10 });
  g.cyl(0.066, 0.066, 0.03, [0, 0.1, 0], STEEL, { seg: 10, open: true });
  g.box([0.012, 0.04, 0.03], [0.068, 0.16, 0], 0x2b4a3a, { rot: [0, 0, 0.2] });
}

function rope(g: Geo) {
  g.frame = EUL(0.15, 0.3, 0);
  for (let i = 0; i < 6; i++) g.torus(0.32 - i * 0.018, 0.028, [0, 0.03 + i * 0.012, 0], i % 2 ? 0xc99a3c : 0xb3832e, { rot: [Math.PI / 2, 0, i * 0.4], seg: 18, tube: 5 });
  g.tube([[0.3, 0.06, 0], [0.42, 0.04, 0.12], [0.5, 0.02, 0.05]], 0.026, 0xb3832e, { seg: 5, res: 8 });
  g.torus(0.06, 0.012, [0.52, 0.02, 0.02], STEEL, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 3, scale: [1, 1.6, 1] });
}

function rucksack(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.2, 0.4, 0);
  g.box([0.46, 0.62, 0.26], [0, 0.31, 0], 0x7a5a2e, { scale: [1, 1, 1] });
  g.sphere(0.24, [0, 0.62, 0], 0x6c4f27, { seg: 10, scale: [1, 0.4, 0.55] });
  g.box([0.3, 0.2, 0.08], [0, 0.22, 0.17], 0x5f4422);
  for (const s of [-1, 1]) g.tube([[s * 0.15, 0.6, -0.14], [s * 0.18, 0.35, -0.22], [s * 0.15, 0.06, -0.14]], 0.022, 0x3a2a18, { seg: 4, res: 8 });
  g.cyl(0.07, 0.07, 0.5, [0, 0.72, 0.05], 0x9c3329, { rot: [0, 0, Math.PI / 2], seg: 8 });
  g.box([0.05, 0.05, 0.05], [0, 0.4, 0.21], BRASS);
}

function skis(g: Geo) {
  g.frame = FLAT;
  for (const s of [-1, 1]) {
    g.box([1.7, 0.03, 0.08], [0, 0.015, s * 0.07], WOOD_L);
    g.tube([[0.85, 0.015, s * 0.07], [0.95, 0.05, s * 0.07], [1.0, 0.12, s * 0.07]], 0.03, WOOD_L, { seg: 4, res: 6, scale: [1, 0.5, 1.4] });
    g.box([0.18, 0.05, 0.1], [-0.05, 0.05, s * 0.07], 0x2a2420);
  }
  for (const s of [-1, 1]) {
    g.rod([-0.6, 0.02, s * 0.28], [0.6, 0.02, s * 0.25], 0.012, 0x4a4f55, { seg: 4 });
    g.torus(0.05, 0.007, [-0.48, 0.02, s * 0.28], 0x2a2420, { rot: [0, Math.PI / 2, 0], seg: 8, tube: 3 });
  }
}

function propeller(g: Geo) {
  g.frame = FLAT;
  g.cyl(0.12, 0.14, 0.2, [0, 0, 0], STEEL, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  for (const s of [-1, 1]) g.blob([[0.1, -0.06], [0.5, -0.09], [0.95, -0.07], [1.08, 0], [0.95, 0.06], [0.5, 0.08], [0.1, 0.06]], 0.035, [0, 0, 0], WOOD, { rot: [0, 0, s > 0 ? 0 : Math.PI], bevel: 0.01, res: 16 });
  for (const s of [-1, 1]) g.box([0.1, 0.13, 0.04], [s * 1.0, 0, 0.0], 0xd9c56a, { rot: [0, 0, 0] });
}

function mailbag(g: Geo) {
  g.frame = EUL(Math.PI / 2 - 0.2, 0, 0.5);
  g.lathe([[0, 0], [0.22, 0.02], [0.3, 0.2], [0.3, 0.55], [0.2, 0.75], [0.08, 0.82], [0.05, 0.9], [0, 0.9]], [0, 0, 0], 0x7c6b4a, { seg: 10, scale: [1, 1, 0.75] });
  g.torus(0.07, 0.014, [0, 0.82, 0], 0x3a2a18, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 3 });
  g.box([0.2, 0.14, 0.01], [0, 0.42, 0.23], CREAM);
  g.box([0.06, 0.05, 0.012], [0.05, 0.45, 0.236], RED);
  for (let i = 0; i < 3; i++) g.box([0.03, 0.12, 0.01], [-0.06 + i * 0.03, 0.35, 0.235], 0x2a4a7a);
}

function altimeter(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.15, 0, 0.4);
  g.cyl(0.16, 0.16, 0.08, [0, 0, 0], BRASS, { rot: [Math.PI / 2, 0, 0], seg: 16 });
  g.cyl(0.135, 0.135, 0.01, [0, 0, 0.043], 0x16181b, { rot: [Math.PI / 2, 0, 0], seg: 16 });
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.box([0.008, 0.025, 0.004], [Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0.05], CREAM, { rot: [0, 0, a + Math.PI / 2] }); }
  g.box([0.1, 0.012, 0.004], [0.03, 0.02, 0.052], CREAM, { rot: [0, 0, 0.6] });
  g.box([0.07, 0.016, 0.004], [-0.02, 0.025, 0.053], MARIGOLD, { rot: [0, 0, 2.1] });
  g.torus(0.16, 0.014, [0, 0, 0.04], BRASS, { seg: 16, tube: 4 });
  g.cyl(0.02, 0.02, 0.05, [0.16, -0.08, 0], BRASS, { rot: [0, 0, 1.1], seg: 6 });
}

// ---------- Whalebone Bay: bones and the whalers' wrecks ----------
const BONE = 0xe8dfc8, BONE_D = 0xcbbf9e;

function netfloat(g: Geo) {
  g.sphere(0.2, [0, 0.2, 0], 0x3f8f86, { seg: 12 });
  for (let i = 0; i < 4; i++) g.torus(0.2, 0.01, [0, 0.2, 0], 0x8a7a55, { rot: [Math.PI / 2, i * 0.78, 0], seg: 14, tube: 3 });
  g.cyl(0.03, 0.03, 0.04, [0, 0.41, 0], 0x2d6b63, { seg: 6 });
}

function vertebra(g: Geo) {
  g.frame = EUL(0.2, 0.3, 0);
  g.cyl(0.2, 0.2, 0.16, [0, 0.08, 0], BONE, { seg: 12 });
  for (const s of [-1, 1]) g.blob([[0, -0.05], [0.25, -0.04], [0.42, 0.02], [0.4, 0.07], [0.2, 0.06], [0, 0.06]], 0.06, [s * 0.15, 0.08, 0], BONE_D, { rot: [Math.PI / 2, s > 0 ? 0 : Math.PI, 0], bevel: 0.02, res: 12 });
  g.blob([[-0.06, 0], [0.06, 0], [0.05, 0.3], [0, 0.34], [-0.05, 0.3]], 0.06, [0, 0.1, -0.2], BONE_D, { rot: [Math.PI / 2, 0, 0], bevel: 0.02, res: 12 });
  g.torus(0.06, 0.03, [0, 0.17, -0.12], BONE, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 4 });
}

function rib(g: Geo) {
  g.frame = EUL(0, 0.2, 0);
  g.tube([[-1.2, 0.05, 0], [-0.6, 0.06, 0.35], [0.1, 0.07, 0.46], [0.8, 0.06, 0.3], [1.25, 0.05, -0.05]], 0.07, BONE, { seg: 6, res: 18 });
  g.sphere(0.11, [-1.22, 0.05, 0], BONE_D, { seg: 7 });
}

function barrel(g: Geo) {
  g.frame = EUL(0, 0.4, Math.PI / 2);
  g.lathe([[0, 0], [0.26, 0], [0.31, 0.15], [0.33, 0.35], [0.31, 0.55], [0.26, 0.7], [0, 0.7]], [0, 0, 0], WOOD, { seg: 14, paint: (p, _n, out) => { if (Math.sin(Math.atan2(p.z, p.x) * 9) > 0.8) out.setHex(WOOD_D); } });
  for (const y of [0.06, 0.22, 0.48, 0.64]) g.torus(y === 0.06 || y === 0.64 ? 0.28 : 0.325, 0.012, [0, y, 0], IRON, { rot: [Math.PI / 2, 0, 0], seg: 14, tube: 4 });
}

function porthole(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.1, 0, 0.3);
  g.torus(0.2, 0.05, [0, 0, 0], BRASS, { seg: 16, tube: 6 });
  g.cyl(0.18, 0.18, 0.02, [0, 0, 0], 0x5f8f9c, { rot: [Math.PI / 2, 0, 0], seg: 16 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.cyl(0.02, 0.02, 0.04, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.04], BRASS, { rot: [Math.PI / 2, 0, 0], seg: 6 }); }
  g.box([0.08, 0.06, 0.05], [0.26, 0, 0], BRASS);
}

function harpoon(g: Geo) {
  g.frame = FLAT;
  g.cyl(0.03, 0.035, 1.6, [0, 0.4, 0], WOOD_D, { seg: 6 });
  g.cyl(0.04, 0.04, 0.6, [0, 1.45, 0], IRON, { seg: 6 });
  g.shape([[0, 0], [0.11, -0.04], [0.03, 0.06], [0.02, 0.24], [0, 0.32], [-0.02, 0.24], [-0.03, 0.06], [-0.11, -0.04]], 0.03, [0, 1.75, -0.015], IRON);
  g.tube([[0, -0.38, 0], [0.12, -0.5, 0.05], [0.2, -0.62, 0]], 0.015, CREAM, { seg: 4, res: 8 });
}

function helm(g: Geo) {
  g.frame = EUL(-Math.PI / 2 + 0.15, 0, 0.2);
  g.torus(0.45, 0.04, [0, 0, 0], WOOD, { seg: 22, tube: 6 });
  g.cyl(0.1, 0.1, 0.12, [0, 0, 0], WOOD_D, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  g.cyl(0.04, 0.04, 0.16, [0, 0, 0], BRASS, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.rod([Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], [Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0], 0.022, WOOD, { seg: 5 });
    g.sphere(0.035, [Math.cos(a) * 0.64, Math.sin(a) * 0.64, 0], WOOD_L, { seg: 6, scale: [1, 1, 1] });
  }
}

function skull(g: Geo) {
  g.frame = EUL(0, 0.3, 0);
  // seen from above: a long, arched snout and two wide wings of bone at the back
  g.blob([[-1.7, 0], [-1.2, 0.28], [-0.2, 0.42], [0.5, 0.75], [0.95, 0.9], [1.05, 0.5], [0.95, 0], [1.05, -0.5], [0.95, -0.9], [0.5, -0.75], [-0.2, -0.42], [-1.2, -0.28]], 0.3, [0, 0.15, 0], BONE, { rot: [Math.PI / 2, 0, 0], bevel: 0.1, res: 30 });
  for (const s of [-1, 1]) g.sphere(0.16, [0.55, 0.2, s * 0.5], 0x5f5747, { seg: 8, scale: [1, 0.5, 1] });
  g.tube([[-1.6, 0.18, 0], [-0.4, 0.32, 0], [0.5, 0.36, 0]], 0.06, BONE_D, { seg: 5, res: 10 });
}

function scrimshaw(g: Geo) {
  g.frame = EUL(0, 0.6, Math.PI / 2 - 0.2);
  g.lathe([[0, 0], [0.09, 0.02], [0.11, 0.15], [0.095, 0.32], [0.06, 0.45], [0.02, 0.52], [0, 0.53]], [0, 0, 0], 0xf2ead4, { seg: 12, paint: (p, _n, out) => { if (Math.sin(p.y * 60) > 0.75 && p.x > 0) out.setHex(0x2b3540); } });
}

function tusk(g: Geo) {
  g.frame = FLAT;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) pts.push([0.08 * (1 - i / 10) + 0.006, i * 0.24]);
  g.lathe(pts, [0, 0, 0], 0xf1e8d0, { seg: 10, paint: (p, _n, out) => { if (Math.sin(Math.atan2(p.z, p.x) * 1 + p.y * 9) > 0.55) out.setHex(0xd8c9a3); } });
}

const BUILDERS: Record<string, (g: Geo) => void> = {
  fish, boot, bottle, lantern, bike, oldsled, anchor, milkcan, chest, boat, piano, statue, car, bell, cannon, figurehead, compass, seedcrate, logpage,
  axe, crampons, thermos, rope, rucksack, skis, propeller, mailbag, altimeter,
  netfloat, vertebra, rib, barrel, porthole, harpoon, helm, skull, scrimshaw, tusk,
};

const cache = new Map<string, THREE.BufferGeometry>();

/** The geometry of a find (cached): position, normal and colour; its largest side is the find's size in metres. */
export function findGeometry(type: string): THREE.BufferGeometry {
  let geo = cache.get(type);
  if (geo) return geo;
  const g = new Geo();
  const build: ((g: Geo) => void) | undefined = BUILDERS[type];
  if (build !== undefined) build(g); else g.box([0.5, 0.5, 0.5], [0, 0, 0], 0x7a8088);
  geo = fitTo(g.build(), build !== undefined ? FIND_BY_ID[type]?.size ?? 1 : 0.5);
  cache.set(type, geo);
  return geo;
}

let sharedFindMat: THREE.MeshStandardMaterial | null = null;
export function findMaterial(): THREE.MeshStandardMaterial {
  return (sharedFindMat ??= stdMat({ roughness: 0.7, metalness: 0.05 }));
}

let blockGeo: THREE.BufferGeometry | null = null;
/** A 1 m cube of ice with slightly bevelled edges. */
export function iceBlockGeometry(): THREE.BufferGeometry {
  if (!blockGeo) {
    blockGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.07);
    blockGeo.deleteAttribute('uv');
  }
  return blockGeo;
}

const BLOCK_LOOK: { color: number; opacity: number; rough: number }[] = [
  { color: 0xe6f3fa, opacity: 0.92, rough: 0.32 },
  { color: 0xe6f3fa, opacity: 0.92, rough: 0.32 }, // 1 shore ice: cloudy white-blue
  { color: 0xb9d8e6, opacity: 0.88, rough: 0.2 },  // 2 grey ice
  { color: 0x6fb4d8, opacity: 0.84, rough: 0.12 }, // 3 blue ice
  { color: 0x1f5d78, opacity: 0.86, rough: 0.07 }, // 4 black ice
  { color: 0x0d3440, opacity: 0.9, rough: 0.05 },  // 5 ancient ice: dark, clear teal-black
];
const blockMats = new Map<number, THREE.Material>();
/** Ice for a block from a depth zone: 1 cloudy white-blue … 5 dark, clear teal-black. */
export function iceBlockMaterial(zone: number): THREE.Material {
  const z = Math.max(1, Math.min(5, Math.round(zone) || 1));
  let m = blockMats.get(z);
  if (!m) {
    const look = BLOCK_LOOK[z];
    m = new THREE.MeshPhysicalMaterial({
      color: look.color, transparent: true, opacity: look.opacity, roughness: look.rough, metalness: 0,
      envMapIntensity: 1.6, clearcoat: 0.6, clearcoatRoughness: 0.08, ior: 1.31, reflectivity: 0.6,
      emissive: look.color, emissiveIntensity: z >= 4 ? 0.06 : 0.12,
    });
    // Frosted, bright edges, a clearer heart and a few pale fracture planes: what makes a cube read as ice.
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIceObj;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIceObj = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vIceObj;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 iceA = abs(vIceObj) * 2.0;
          float iceMx = max(iceA.x, max(iceA.y, iceA.z));
          float iceMn = min(iceA.x, min(iceA.y, iceA.z));
          float iceEdge = smoothstep(0.8, 0.97, iceA.x + iceA.y + iceA.z - iceMx - iceMn);
          float iceW = vIceObj.x * 4.1 + vIceObj.y * 2.3 - vIceObj.z * 3.4 + sin(vIceObj.z * 5.0 + vIceObj.y * 3.0) * 0.9;
          float iceCrack = smoothstep(0.07, 0.0, abs(sin(iceW))) * smoothstep(-0.2, 0.6, sin(vIceObj.x * 3.0 - vIceObj.y * 4.0 + 1.3));
          float iceFrost = clamp(iceEdge * 0.8 + iceCrack * 0.4, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.78 + 0.26 * (vIceObj.y + 0.5)), vec3(0.95, 0.985, 1.0), iceFrost);
          diffuseColor.a = mix(diffuseColor.a * 0.82, 1.0, iceFrost);`);
    };
    blockMats.set(z, m);
  }
  return m;
}
