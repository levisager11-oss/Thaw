// The sled towed behind the skater (six sizes), its load, and the rope.
import * as THREE from 'three';
import type { CargoItem } from '../../core/types';
import { FIND_BY_ID } from '../../core/config';
import { SURF } from '../surface';
import { Geo, stdMat, type V3 } from './geo';
import { findGeometry, findMaterial, iceBlockGeometry, iceBlockMaterial } from './finds';

export interface SledModel {
  group: THREE.Group;
  hitch: THREE.Object3D;
  setLevel(level: number): void;
  setCargo(items: CargoItem[]): void;
  update(dt: number, speed: number): void;
}
export interface RopeModel { mesh: THREE.Object3D; update(from: THREE.Vector3, to: THREE.Vector3, slack: number): void }

const WOOD = 0x9a6b3c, WOOD_D = 0x6a4526, WOOD_L = 0xbd9458, RED = 0xb3362c, STEEL = 0xaab4bb, IRON = 0x30353b, ROPE = 0xd9c9a0;

/** The loading bed of a sled: where the cargo is stacked. */
interface Bed { w: number; l: number; y: number; z: number }
interface Look { len: number; beds: Bed[]; build(g: Geo): void }

/** A sled on two runners with a slatted deck. */
function runnerSled(g: Geo, w: number, l: number, deckY: number, o: { z?: number; rails?: number; stakes?: boolean; runner?: number; curl?: number } = {}) {
  const z0 = o.z ?? 0, hw = w / 2, hl = l / 2, curl = o.curl ?? 0.22;
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.05);
    g.tube([[x, 0.02, z0 + hl], [x, 0.02, z0 - hl + 0.1], [x, 0.05 + curl * 0.2, z0 - hl - 0.12], [x, curl, z0 - hl - 0.26], [x, deckY, z0 - hl - 0.18]], 0.022, o.runner ?? RED, { seg: 5, res: 14 });
    const posts = Math.max(2, Math.round(l / 0.8));
    for (let i = 0; i < posts; i++) {
      const z = z0 - hl + 0.15 + (i / (posts - 1)) * (l - 0.3);
      g.box([0.04, deckY - 0.02, 0.05], [x, deckY / 2 + 0.01, z], WOOD_D);
    }
    g.box([0.05, 0.04, l], [x, deckY - 0.02, z0], WOOD_D);
  }
  const slats = Math.max(3, Math.round(w / 0.14));
  for (let i = 0; i < slats; i++) {
    const x = -hw + 0.06 + (i / (slats - 1)) * (w - 0.12);
    g.box([(w - 0.12) / slats * 0.86, 0.025, l], [x, deckY + 0.012, z0], i % 2 ? WOOD_L : WOOD);
  }
  g.rod([-hw + 0.05, deckY, z0 - hl - 0.18], [hw - 0.05, deckY, z0 - hl - 0.18], 0.02, WOOD_D, { seg: 5 });
  if (o.rails) {
    for (const s of [-1, 1]) {
      const x = s * (hw - 0.02);
      const n = Math.max(2, Math.round(l / 0.7));
      for (let i = 0; i < n; i++) g.box([0.035, o.rails, 0.035], [x, deckY + o.rails / 2, z0 - hl + 0.08 + (i / (n - 1)) * (l - 0.16)], WOOD_D);
      if (!o.stakes) g.box([0.03, 0.05, l], [x, deckY + o.rails - 0.03, z0], WOOD);
    }
    if (!o.stakes) g.box([w, 0.05, 0.03], [0, deckY + o.rails - 0.03, z0 + hl - 0.02], WOOD);
  }
}

const LOOKS: Look[] = [
  { // toboggan: a curled board
    len: 1.7, beds: [{ w: 0.5, l: 1.25, y: 0.07, z: 0.12 }],
    build(g) {
      for (let i = 0; i < 4; i++) {
        const x = -0.2 + i * 0.133;
        g.shape([[0.8, 0.02], [-0.45, 0.02], [-0.68, 0.07], [-0.82, 0.2], [-0.84, 0.34], [-0.76, 0.4], [-0.8, 0.33], [-0.78, 0.2], [-0.66, 0.1], [-0.45, 0.055], [0.8, 0.055]], 0.125, [x, 0, 0], i % 2 ? WOOD_L : WOOD, { rot: [0, -Math.PI / 2, 0] });
      }
      for (const z of [-0.35, 0.15, 0.65]) g.box([0.54, 0.03, 0.05], [0, 0.07, z], WOOD_D);
      for (const s of [-1, 1]) g.tube([[s * 0.24, 0.36, -0.78], [s * 0.27, 0.2, -0.3], [s * 0.27, 0.1, 0.6]], 0.012, ROPE, { seg: 4, res: 8 });
    },
  },
  { len: 1.9, beds: [{ w: 0.62, l: 1.5, y: 0.25, z: 0.05 }], build(g) { runnerSled(g, 0.72, 1.6, 0.22, { z: 0.05 }); } },
  { len: 2.5, beds: [{ w: 0.9, l: 2.1, y: 0.29, z: 0.05 }], build(g) { runnerSled(g, 1.0, 2.2, 0.26, { z: 0.05, rails: 0.22 }); } },
  { len: 3.1, beds: [{ w: 1.15, l: 2.7, y: 0.33, z: 0.05 }], build(g) { runnerSled(g, 1.25, 2.8, 0.3, { z: 0.05, rails: 0.55, stakes: true, runner: STEEL, curl: 0.3 }); } },
  { // ice train: two coupled sleds
    len: 5.3, beds: [{ w: 1.15, l: 2.2, y: 0.33, z: -1.3 }, { w: 1.15, l: 2.2, y: 0.33, z: 1.5 }],
    build(g) {
      runnerSled(g, 1.25, 2.3, 0.3, { z: -1.3, rails: 0.45, stakes: true, runner: STEEL, curl: 0.3 });
      runnerSled(g, 1.25, 2.3, 0.3, { z: 1.5, rails: 0.45, stakes: true, runner: STEEL, curl: 0.2 });
      g.rod([0, 0.26, -0.15], [0, 0.26, 0.22], 0.03, IRON, { seg: 5 });
      g.torus(0.06, 0.018, [0, 0.26, 0.04], IRON, { rot: [Math.PI / 2, 0, 0], seg: 8, tube: 4 });
    },
  },
  { // lake barge: a wide flatbed on four runners, with a lantern at the stern
    len: 5.4, beds: [{ w: 1.85, l: 4.4, y: 0.43, z: 0.1 }],
    build(g) {
      for (const x of [-0.85, -0.3, 0.3, 0.85]) {
        g.tube([[x, 0.025, 2.4], [x, 0.025, -2.0], [x, 0.1, -2.35], [x, 0.3, -2.55], [x, 0.4, -2.42]], 0.03, STEEL, { seg: 5, res: 14 });
        for (let i = 0; i < 6; i++) g.box([0.05, 0.36, 0.07], [x, 0.21, -1.9 + i * 0.82], WOOD_D);
      }
      g.box([2.0, 0.06, 4.7], [0, 0.39, 0.1], WOOD_D);
      for (let i = 0; i < 12; i++) g.box([0.158, 0.03, 4.7], [-0.92 + i * 0.167, 0.425, 0.1], i % 2 ? WOOD_L : WOOD);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 7; i++) g.box([0.05, 0.5, 0.05], [s * 0.98, 0.67, -2.15 + i * 0.75], WOOD_D);
        g.box([0.04, 0.06, 4.6], [s * 0.98, 0.9, 0.1], WOOD);
        g.box([0.03, 0.05, 4.6], [s * 0.98, 0.66, 0.1], WOOD);
      }
      g.box([2.0, 0.06, 0.04], [0, 0.9, 2.4], WOOD);
      g.box([2.0, 0.1, 0.06], [0, 0.4, -2.42], RED);
      g.rod([0.98, 0.9, 2.4], [0.98, 1.55, 2.4], 0.025, IRON, { seg: 5 });
      g.rod([0.98, 1.55, 2.4], [0.78, 1.6, 2.4], 0.02, IRON, { seg: 4 });
      g.cyl(0.07, 0.05, 0.05, [0.78, 1.52, 2.4], IRON, { seg: 6 });
      g.cyl(0.05, 0.06, 0.03, [0.78, 1.36, 2.4], IRON, { seg: 6 });
    },
  },
];

const MAX_DRAWN = 40, MAX_FINDS = 8;

export function createSled(): SledModel {
  const group = new THREE.Group();
  group.name = 'sled';
  const body = new THREE.Group();     // rattles a little with speed
  group.add(body);
  const hitch = new THREE.Object3D();
  group.add(hitch);
  const frameMat = stdMat({ roughness: 0.75 }, 0.5);
  const frame = new THREE.Mesh(new THREE.BufferGeometry(), frameMat);
  body.add(frame);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), new THREE.MeshStandardMaterial({ color: 0x1a0d04, emissive: 0xffb04a, emissiveIntensity: 3 }));
  lamp.position.set(0.78, 1.44, 2.4); lamp.visible = false;
  body.add(lamp);
  const cargo = new THREE.Group();
  body.add(cargo);
  const geos: (THREE.BufferGeometry | null)[] = LOOKS.map(() => null);
  let level = -1, cargoKey = '', items: CargoItem[] = [];
  const blocks = new Map<number, THREE.InstancedMesh>();
  const findMeshes: THREE.Mesh[] = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3();

  const rebuild = () => {
    const look = LOOKS[level];
    for (const im of blocks.values()) im.count = 0;
    for (const m of findMeshes) m.visible = false;
    const blockItems = items.filter((i) => i.kind === 'block');
    const findItems = items.filter((i) => i.kind === 'find');
    // blocks shrink a little on the bigger sleds so a full load still fits on the bed
    const area = look.beds.reduce((a, b) => a + b.w * b.l, 0);
    const want = Math.min(MAX_DRAWN, blockItems.length);
    let size = 0.44;
    while (size > 0.3 && want > 0) {
      const per = look.beds.reduce((a, b) => a + Math.max(1, Math.floor(b.w / size)) * Math.max(1, Math.floor(b.l / size)), 0);
      if (per * 3 >= want) break;
      size -= 0.02;
    }
    void area;
    // slots: fill each bed layer by layer, from the back forwards
    const tops = look.beds.map((b) => b.y);
    let n = 0;
    const perZone = new Map<number, number>();
    for (let layer = 0; n < want && layer < 6; layer++) {
      for (let bi = 0; bi < look.beds.length && n < want; bi++) {
        const b = look.beds[bi];
        const cols = Math.max(1, Math.floor(b.w / size)), rows = Math.max(1, Math.floor(b.l / size));
        // upper layers are a little smaller: a stepped stack
        const c0 = Math.min(layer, Math.floor((cols - 1) / 2) * 0), r0 = Math.min(Math.floor(layer / 2), Math.floor((rows - 1) / 2));
        for (let r = rows - 1 - r0; r >= r0 && n < want; r--) for (let c = c0; c < cols - c0 && n < want; c++) {
          const it = blockItems[n];
          const zone = Math.max(1, Math.min(5, it.zone || 1));
          let im = blocks.get(zone);
          if (!im) {
            im = new THREE.InstancedMesh(iceBlockGeometry(), iceBlockMaterial(zone), MAX_DRAWN);
            im.frustumCulled = false; im.count = 0;
            blocks.set(zone, im); cargo.add(im);
          }
          const k = perZone.get(zone) ?? 0;
          const j = ((n * 7919) % 13) / 13 - 0.5, j2 = ((n * 104729) % 17) / 17 - 0.5;
          v.set((c - (cols - 1) / 2) * size + j * 0.02, b.y + size * 0.5 + layer * size * 0.98, b.z + (r - (rows - 1) / 2) * size + j2 * 0.02);
          e.set(0, j * 0.16, 0); q.setFromEuler(e); s3.setScalar(size * 0.96);
          im.setMatrixAt(k, m4.compose(v, q, s3));
          perZone.set(zone, k + 1);
          tops[bi] = Math.max(tops[bi], v.y + size * 0.5);
          n++;
        }
      }
    }
    for (const [zone, im] of blocks) { im.count = perZone.get(zone) ?? 0; im.instanceMatrix.needsUpdate = true; }
    // finds ride on top, biggest at the back
    const shown = findItems.slice().sort((a, b) => (FIND_BY_ID[b.id]?.size ?? 1) - (FIND_BY_ID[a.id]?.size ?? 1)).slice(0, MAX_FINDS);
    shown.forEach((it, i) => {
      let m = findMeshes[i];
      if (!m) { m = new THREE.Mesh(findGeometry(it.id), findMaterial()); findMeshes[i] = m; cargo.add(m); }
      m.geometry = findGeometry(it.id);
      m.visible = true;
      const bi = i % look.beds.length, b = look.beds[bi];
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!;
      const fit = Math.min(1, (b.w * 1.05) / Math.max(0.01, bb.max.x - bb.min.x), (b.l * 0.75) / Math.max(0.01, bb.max.z - bb.min.z), 1.1 / Math.max(0.01, bb.max.y - bb.min.y));
      const along = look.beds.length > 1 ? Math.floor(i / look.beds.length) : i;
      const slots = Math.max(1, Math.ceil(shown.length / look.beds.length));
      const z = b.z + b.l / 2 - ((along + 0.5) / slots) * b.l;
      m.scale.setScalar(fit);
      m.position.set(((i * 37) % 7 - 3) * 0.015, tops[bi] - bb.min.y * fit * 0.7, z);   // finds lie askew: let them settle a little instead of standing on a corner
      m.rotation.set(0, ((i * 53) % 11) * 0.5, 0);
    });
  };

  const setLevel = (lv: number) => {
    const next = Math.max(0, Math.min(LOOKS.length - 1, Math.round(lv) || 0));
    if (next === level) return;
    level = next;
    if (!geos[level]) { const g = new Geo(); LOOKS[level].build(g); geos[level] = g.build(); }
    frame.geometry = geos[level]!;
    lamp.visible = level === 5;
    const look = LOOKS[level];
    hitch.position.set(0, level === 0 ? 0.3 : 0.24, -look.len / 2 + (level === 0 ? 0.05 : 0));
    rebuild();
  };
  const setCargo = (list: CargoItem[]) => {
    let key = '';
    for (const it of list) key += it.kind[0] + it.id + it.zone + ',';
    if (key === cargoKey) return;
    cargoKey = key; items = list.slice();
    if (level >= 0) rebuild();
  };
  let phase = 0;
  const update = (dt: number, speed: number) => {
    phase += dt * (6 + speed * 1.6);
    const a = Math.min(1, speed / 18);
    body.rotation.z = Math.sin(phase) * 0.012 * a;
    body.rotation.x = Math.sin(phase * 1.31) * 0.008 * a;
    body.position.y = Math.abs(Math.sin(phase * 0.73)) * 0.012 * a;
  };
  setLevel(0);
  return { group, hitch, setLevel, setCargo, update };
}

/** A thin sagging rope between two world points. */
export function createRope(): RopeModel {
  const SEG = 20, SIDES = 7, R = 0.017;
  const pos = new Float32Array((SEG + 1) * SIDES * 3);
  const col = new Float32Array((SEG + 1) * SIDES * 3);
  const idx: number[] = [];
  const c = new THREE.Color(ROPE), c2 = new THREE.Color(0xb7a57c);
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < SIDES; k++) {
    const cc = i % 2 ? c : c2;
    col.set([cc.r, cc.g, cc.b], (i * SIDES + k) * 3);
  }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDES; k++) {
    const a = i * SIDES + k, b = i * SIDES + ((k + 1) % SIDES), d = a + SIDES, f = b + SIDES;
    idx.push(a, d, b, b, d, f);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  // the twist of the rope is painted along it
  const su = new Float32Array((SEG + 1) * SIDES * 4);
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < SIDES; k++) { const a = (k / SIDES) * Math.PI * 2; su.set([i * 0.36, Math.cos(a) * R, Math.sin(a) * R, SURF.rope + 0.5], (i * SIDES + k) * 4); }
  geo.setAttribute('aSurf', new THREE.BufferAttribute(su, 4));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, stdMat({ roughness: 0.95 }));
  mesh.frustumCulled = false;
  mesh.name = 'rope';
  const p = new THREE.Vector3(), prev = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3();
  const UP: V3 = [0, 1, 0];
  const update = (from: THREE.Vector3, to: THREE.Vector3, slack: number) => {
    const sag = Math.max(0, slack);
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      p.lerpVectors(from, to, t);
      p.y -= 4 * t * (1 - t) * sag;
      if (p.y < 0.02) p.y = 0.02;
      if (i === 0) tan.subVectors(to, from); else tan.subVectors(p, prev);
      if (tan.lengthSq() < 1e-8) tan.set(0, 0, 1);
      tan.normalize();
      side.set(UP[0], UP[1], UP[2]).cross(tan);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      side.normalize(); up.crossVectors(tan, side);
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2, cx = Math.cos(a) * R, cy = Math.sin(a) * R;
        const o = (i * SIDES + k) * 3;
        pos[o] = p.x + side.x * cx + up.x * cy; pos[o + 1] = p.y + side.y * cx + up.y * cy; pos[o + 2] = p.z + side.z * cx + up.z * cy;
      }
      prev.copy(p);
    }
    geo.getAttribute('position').needsUpdate = true;
    geo.computeVertexNormals();
  };
  update(new THREE.Vector3(0, 1, -1), new THREE.Vector3(0, 0.3, 1), 0.2);
  return { mesh, update };
}
