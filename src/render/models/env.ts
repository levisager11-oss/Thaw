// The land around the lake: shore, mountains, forest and the buyer's cabin. Each part can turn from
// winter to spring with setSpring(0..1): the colours blend in the shader from `color` to `colorB`.
// The land is built for one lake at a time (setEnvLake): the great lake in its forest, High Tarn
// between steep slopes, Whalebone Bay on a low coast with the frozen sea to the north.
import * as THREE from 'three';
import { LAKES, type LakeDef, type LakeId } from '../../core/lakes';
import { fbm2, hash2 } from '../../core/rng';
import { Geo, blendMaterial, rng, stdMat, type V3 } from './geo';
import { iceBlockMaterial } from './finds';

export interface EnvPart {
  object: THREE.Object3D;
  setSpring(t: number): void;
  setNight?(n: number): void;
  update?(dt: number, t: number): void;
}

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixc = (out: THREE.Color, a: THREE.Color, b: THREE.Color, t: number) => out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));
const C = (h: number) => new THREE.Color(h);

// the lake the land is built around
let LAKE_R = LAKES.home.r, SHORE = LAKES.home.shore, KIND: LakeId = 'home';
/** Build the land for this lake from now on. */
export function setEnvLake(def: LakeDef): void { LAKE_R = def.r; SHORE = def.shore; KIND = def.id; }
/** Bay: 1 on the land to the south, 0 over the frozen sea to the north. */
const landOf = (x: number, z: number) => sstep(-0.25 * LAKE_R, 0.25 * LAKE_R, z + Math.sin(x * 0.006) * 60);

/** How far behind the buyer's spot (SHORE, the end of the pier on the ice) the cabin stands. */
const CABIN_BACK = 21;
/** Where to put the cabin: on the bank, facing the lake, so that its pier ends at SHORE. */
export function cabinSpot(seed: number): THREE.Vector3 {
  return new THREE.Vector3(SHORE.x, terrainHeight(SHORE.x, SHORE.z + CABIN_BACK, seed), SHORE.z + CABIN_BACK);
}

/** Height of the land at a point (the ice is y = 0). Used by the terrain and to stand the trees on it. */
export function terrainHeight(x: number, z: number, seed: number): number {
  const r = Math.hypot(x, z), d = r - LAKE_R;
  let h = -0.6 + 2.0 * sstep(-3, 9, d);
  if (d > 0) {
    const rise = Math.max(0, d - 6);
    if (KIND === 'tarn') {
      // steep slopes straight up from the shore, scree and crags
      h += rise * 0.15 + Math.pow(rise / 450, 1.35) * 170;
      h += (fbm2(x * 0.006 + 3, z * 0.006 - 8, seed + 21, 4) - 0.42) * Math.min(150, rise * 0.4);
      h += (fbm2(x * 0.04, z * 0.04, seed + 5, 3) - 0.5) * 4 * sstep(2, 30, d);
    } else if (KIND === 'bay') {
      // a low, bare coast to the south; to the north the sea, frozen flat to the horizon
      let land = rise * 0.02 + Math.pow(rise / 900, 1.6) * 45;
      land += (fbm2(x * 0.005 + 3, z * 0.005 - 8, seed + 21, 4) - 0.42) * Math.min(40, rise * 0.1);
      land += (fbm2(x * 0.03, z * 0.03, seed + 5, 3) - 0.5) * 2 * sstep(2, 40, d);
      const k = landOf(x, z);
      h = h * k + 0.04 * (1 - k) + land * k;
    } else {
      h += rise * 0.03 + Math.pow(rise / 800, 1.7) * 95;
      h += (fbm2(x * 0.0035 + 3, z * 0.0035 - 8, seed + 21, 4) - 0.42) * Math.min(95, rise * 0.14);
      h += (fbm2(x * 0.028, z * 0.028, seed + 5, 3) - 0.5) * 2.4 * sstep(2, 40, d);
    }
  }
  // level ground behind the cabin
  const dc = Math.hypot(x - SHORE.x, z - (SHORE.z + CABIN_BACK));
  if (dc < 40 && d > -3) h += (0.5 - h) * (1 - sstep(16, 40, dc)) * sstep(-3, 2, d);
  return h;
}

export function createShoreTerrain(seed: number): EnvPart {
  const A = 192;
  const radii = [-3, -1, 1, 3, 6, 10, 16, 24, 35, 50, 70, 95, 125, 160, 205, 260, 330, 420, 530, 660, 800, 980].map((d) => LAKE_R + d);
  if (KIND === 'bay') radii.push(LAKE_R + 1300, LAKE_R + 1800, LAKE_R + 2600);
  const n = radii.length * A;
  const pos = new Float32Array(n * 3), ca = new Float32Array(n * 3), cb = new Float32Array(n * 3);
  const snow = C(0xf3f7fb), snowShade = C(0xc4d8e8), farWood = C(0x6f8580), bank = C(0x9a917c);
  const g1 = C(0x6fa544), g2 = C(0x8dbb52), g3 = C(0x4d8038), wood = C(0x2f5a34);
  const scree = C(0x8a8f96), screeD = C(0x5f656e), tundra = C(0x8b8a5a), tundraD = C(0x6d6f48);
  const pack = C(0xe4eef5), packD = C(0xb9cbd8), sea = C(0x1d3a4c), seaD = C(0x12293a);
  const flowers = [C(0xf2c84b), C(0xf29a1f), C(0xffffff), C(0xe58fb8), C(0xb58be0)];
  const c = new THREE.Color(), c2 = new THREE.Color(), cbase = new THREE.Color();
  for (let i = 0; i < radii.length; i++) for (let j = 0; j < A; j++) {
    const a = (j / A) * Math.PI * 2, r = radii[i], x = Math.cos(a) * r, z = Math.sin(a) * r, k = i * A + j;
    const h = terrainHeight(x, z, seed), d = r - LAKE_R;
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    const hollow = fbm2(x * 0.02 + 9, z * 0.02 + 4, seed + 2, 3);
    const trees = KIND === 'home' ? sstep(0.5, 0.62, fbm2(x * 0.004 - 3, z * 0.004 + 6, seed + 31, 3)) * sstep(LAKE_R + 220, LAKE_R + 400, r) : 0;
    mixc(c, snow, snowShade, (hollow - 0.35) * 1.6);
    c.lerp(farWood, trees * 0.75);
    // the mountain lake: crags and scree wherever the slope is too steep for snow to stay
    const slope = KIND === 'tarn' ? (terrainHeight(x * (1 + 6 / r), z * (1 + 6 / r), seed) - h) / 6 : 0;
    const crag = KIND === 'tarn' ? sstep(0.3, 0.6, slope + (hollow - 0.5) * 0.6) * sstep(4, 20, d) : 0;
    if (KIND === 'tarn') c.lerp(mixc(c2, scree, screeD, hollow * 1.4 - 0.2), crag * 0.88);
    mixc(c2, g1, g2, fbm2(x * 0.012, z * 0.012, seed + 7, 3) * 1.6 - 0.3);
    c2.lerp(g3, sstep(60, 420, d) * 0.6);
    c2.lerp(wood, trees * 0.85);
    if (KIND === 'tarn') c2.lerp(mixc(cbase, scree, screeD, hollow), Math.max(crag, sstep(60, 260, h)) * 0.9);
    if (KIND === 'bay') c2.lerp(mixc(c, tundra, tundraD, hollow), 0.75);
    if (d < 3) c2.lerp(bank, 1 - sstep(-1, 3, d));
    else if (d < 90 && hash2(i * 31 + 5, j * 17 + 3, seed) < 0.3) c2.lerp(flowers[Math.floor(hash2(i, j, seed + 99) * flowers.length)], 0.38);
    if (KIND === 'bay') {
      // the frozen sea: pack ice with darker pressure ridges in winter, open water in spring
      const sea01 = 1 - landOf(x, z);
      const ridge = 1 - sstep(0, 0.035, Math.abs(fbm2(x * 0.01 + 4, z * 0.01, seed + 70, 3) - 0.5));
      c.lerp(mixc(c2, pack, packD, ridge + (hollow - 0.4)), sea01);
      c2.lerp(mixc(cbase, sea, seaD, hollow), sea01);
    }
    ca[k * 3] = c.r; ca[k * 3 + 1] = c.g; ca[k * 3 + 2] = c.b;
    cb[k * 3] = c2.r; cb[k * 3 + 1] = c2.g; cb[k * 3 + 2] = c2.b;
  }
  const idx: number[] = [];
  for (let i = 0; i < radii.length - 1; i++) for (let j = 0; j < A; j++) {
    const a = i * A + j, b = i * A + ((j + 1) % A), d = (i + 1) * A + j, e = (i + 1) * A + ((j + 1) % A);
    idx.push(a, b, d, b, e, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
  geo.setAttribute('colorB', new THREE.BufferAttribute(cb, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = stdMat({ roughness: 0.95 });
  const u = blendMaterial(mat, 'env-shore');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'shore';
  return { object: mesh, setSpring(t) { u.value = sstep(0, 1, t); mat.roughness = 0.95; } };
}

export function createMountains(seed: number): EnvPart {
  const A = 300, R0 = 1280, R1 = 2750, RINGS = 15;
  const rand = rng(seed * 7 + 3);
  // a ring of named peaks on top of the ridged range; one great horn to the north, behind the ship
  const peaks: { a: number; h: number; w: number; r: number }[] = [{ a: -Math.PI / 2, h: 520, w: 0.085, r: 1900 }, { a: -Math.PI / 2 + 0.33, h: 250, w: 0.1, r: 2050 }, { a: -Math.PI / 2 - 0.4, h: 300, w: 0.12, r: 1980 }];
  for (let i = 0; i < 22; i++) peaks.push({ a: rand() * Math.PI * 2, h: 120 + rand() * 330, w: 0.06 + rand() * 0.1, r: 1750 + rand() * 500 });
  const height = (a: number, r: number): number => {
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const f = (r - R0) / (R1 - R0);
    const env = Math.pow(Math.sin(Math.min(1, f * 1.25) * Math.PI * 0.8) / Math.sin(Math.PI * 0.8 * 0.625), 1) * (f < 0.5 ? 1 : 1 - (f - 0.5) * 0.9);
    const e = Math.max(0, Math.min(1.05, env));
    const ridged = 1 - Math.abs(2 * fbm2(x * 0.0011 + 2, z * 0.0011 - 4, seed + 40, 4) - 1);
    let h = 150 + 430 * Math.pow(ridged, 1.6) + (fbm2(x * 0.005, z * 0.005, seed + 41, 3) - 0.5) * 150;
    for (const p of peaks) {
      let da = Math.abs(a - p.a) % (Math.PI * 2); if (da > Math.PI) da = Math.PI * 2 - da;
      const dr = (r - p.r) / 420;
      h += p.h * Math.exp(-(da * da) / (p.w * p.w)) * Math.exp(-dr * dr);
    }
    // the bay: no hills to the north, where the frozen sea goes on to the horizon
    if (KIND === 'bay') h *= 0.1 + 0.9 * sstep(-0.3, 0.3, Math.sin(a));
    return h * e;
  };
  const P: THREE.Vector3[] = [];
  for (let i = 0; i <= RINGS; i++) for (let j = 0; j < A; j++) {
    const r = R0 + ((R1 - R0) * i) / RINGS, a = (j / A) * Math.PI * 2 + (i % 2) * (Math.PI / A);
    // jitter so the facets do not line up in rings
    const jr = r + (hash2(i, j, seed + 3) - 0.5) * 60 * (i > 0 && i < RINGS ? 1 : 0);
    P.push(new THREE.Vector3(Math.cos(a) * jr, height(a, jr), Math.sin(a) * jr));
  }
  const tris: THREE.Vector3[] = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < A; j++) {
    const a = P[i * A + j], b = P[i * A + ((j + 1) % A)], d = P[(i + 1) * A + j], e = P[(i + 1) * A + ((j + 1) % A)];
    if (i % 2 === 0) tris.push(a, d, b, b, d, e); else tris.push(a, e, b, a, d, e);
  }
  const n = tris.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ca = new Float32Array(n * 3), cb = new Float32Array(n * 3);
  const rock = C(0x4b5666), rock2 = C(0x626b78), snow = C(0xf2f6fa), snowBlue = C(0xcfdeeb), pine = C(0x3c5148), pineS = C(0x2f5a36), alp = C(0x6d9a4c), rockWarm = C(0x6b6a66);
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), nn = new THREE.Vector3(), cen = new THREE.Vector3(), c = new THREE.Color(), c2 = new THREE.Color();
  for (let t = 0; t < n; t += 3) {
    const a = tris[t], b = tris[t + 1], d = tris[t + 2];
    nn.crossVectors(ab.subVectors(b, a), ac.subVectors(d, a)).normalize();
    if (nn.y < 0) { tris[t + 1] = d; tris[t + 2] = b; nn.multiplyScalar(-1); }
    cen.copy(a).add(b).add(d).multiplyScalar(1 / 3);
    const noise = fbm2(cen.x * 0.004, cen.z * 0.004, seed + 50, 3), tint = hash2(t, 7, seed);
    // towards the sun side the snow is bright, away from it blue
    const lit = sstep(-0.3, 0.6, nn.x * -0.5 + nn.z * 0.35 + nn.y * 0.4);
    // winter: snow everywhere it can lie, rock on the steep faces, dark woods at the foot
    mixc(c, snowBlue, snow, lit);
    const steep = 1 - sstep(0.5, 0.72, nn.y + (noise - 0.5) * 0.3);
    c.lerp(mixc(c2, rock, rock2, tint), steep * 0.92);
    c.lerp(pine, (1 - sstep(70, 210, cen.y + noise * 80)) * 0.8);
    // spring: the snow line climbs, alps and woods below
    const line = 430 + noise * 170;
    const cap = sstep(line - 40, line + 60, cen.y) * (1 - steep * 0.75);
    const cs = new THREE.Color();
    mixc(cs, rockWarm, rock2, tint).lerp(rock, steep * 0.5);
    cs.lerp(alp, (1 - sstep(230, 400, cen.y + noise * 90)) * (1 - steep * 0.6));
    cs.lerp(pineS, (1 - sstep(90, 250, cen.y + noise * 90)) * 0.85);
    cs.lerp(mixc(c2, snowBlue, snow, lit), cap);
    for (let k = 0; k < 3; k++) {
      const p = tris[t + k], o = (t + k) * 3;
      pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z;
      nor[o] = nn.x; nor[o + 1] = nn.y; nor[o + 2] = nn.z;
      ca[o] = c.r; ca[o + 1] = c.g; ca[o + 2] = c.b;
      cb[o] = cs.r; cb[o + 1] = cs.g; cb[o + 2] = cs.b;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(ca, 3));
  geo.setAttribute('colorB', new THREE.BufferAttribute(cb, 3));
  const mat = stdMat({ roughness: 0.9 });
  const u = blendMaterial(mat, 'env-mountains');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mountains';
  mesh.frustumCulled = false;
  return { object: mesh, setSpring(t) { u.value = sstep(0.05, 0.95, t); } };
}

function pineGeometry(): THREE.BufferGeometry {
  const g = new Geo(true);
  g.cyl(0.035, 0.05, 0.3, [0, 0.15, 0], 0x4a3524, { seg: 5, open: true, colorB: 0x5a4028 });
  const tiers: [number, number, number][] = [[0.36, 0.42, 0.2], [0.29, 0.38, 0.42], [0.21, 0.32, 0.62], [0.13, 0.26, 0.8]];
  const snow = C(0xeef4f9), green = C(0x2f4d3d), g1 = C(0x2c6a34), g2 = C(0x3f8a44);
  tiers.forEach(([r, h, y], i) => {
    g.cone(r, h, [0, y + h / 2, 0], 0xffffff, {
      seg: 7, rot: [0, i * 0.7, 0],
      paint: (p, n, a, b) => {
        const top = sstep(y + h * 0.15, y + h * 0.75, p.y);
        if (n.y < -0.5) { a.set(0x22382d); b.set(0x1f4a28); return; }
        a.copy(green).lerp(snow, 0.25 + top * 0.75);
        b.copy(g1).lerp(g2, top);
      },
    });
  });
  return g.build();
}

function fruitTreeGeometry(): { wood: THREE.BufferGeometry; bloom: THREE.BufferGeometry } {
  const g = new Geo(true), r = rng(77);
  const bark = 0x2a211b, barkS = 0x5a4028;
  g.rod([0, 0, 0], [0.05, 1.5, 0.02], 0.13, bark, { r2: 0.09, seg: 5, colorB: barkS });
  const tips: V3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.5, len = 1.2 + r() * 0.7, lift = 0.9 + r() * 0.7;
    const mid: V3 = [Math.cos(a) * len * 0.55, 1.5 + lift * 0.6, Math.sin(a) * len * 0.55];
    const tip: V3 = [Math.cos(a) * len, 1.5 + lift + 0.5, Math.sin(a) * len];
    g.rod([0.05, 1.4, 0.02], mid, 0.06, bark, { r2: 0.045, seg: 4, colorB: barkS });
    g.rod(mid, tip, 0.04, bark, { r2: 0.015, seg: 3, colorB: barkS });
    const side: V3 = [mid[0] + Math.cos(a + 1.3) * 0.6, mid[1] + 0.7, mid[2] + Math.sin(a + 1.3) * 0.6];
    g.rod(mid, side, 0.03, bark, { r2: 0.012, seg: 3, colorB: barkS });
    tips.push(tip, side, mid);
  }
  const b = new Geo();
  const cols = [0xffffff, 0xffe3ec, 0xf9c3d6, 0xfff1f5, 0xf7b3cb];
  tips.forEach((t, i) => b.ico(0.5 + r() * 0.3, [t[0], t[1] - 1.9, t[2]], cols[i % cols.length], { scale: [1.2, 0.85, 1.2], rot: [r(), r(), r()] }));
  b.ico(0.9, [0, 1.2, 0], 0xffeef3, { scale: [1.3, 0.8, 1.3] });
  return { wood: g.build(), bloom: b.build() };
}

export function createForest(seed: number): EnvPart {
  const group = new THREE.Group();
  group.name = 'forest';
  const rand = rng(seed * 13 + 1);
  const nearCabin = (x: number, z: number, d: number) => Math.hypot(x - SHORE.x, z - (SHORE.z + CABIN_BACK)) < d || (Math.abs(x - SHORE.x) < 9 && z > SHORE.z - 34 && z < SHORE.z + 50);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();

  // pines
  // the bay's coast is bare; on the mountain lake the pines stop where the slopes get steep
  const PINES = KIND === 'bay' ? 0 : KIND === 'tarn' ? 260 : 1400;
  const pineMat = stdMat({ roughness: 0.9 });
  const uPine = blendMaterial(pineMat, 'env-pine');
  // the pines stand in slices round the lake, each its own mesh, so the slices behind the camera are not drawn
  const SLICES = 16;
  const pineGeo = pineGeometry();
  const slices: { m: THREE.Matrix4[]; c: THREE.Color[] }[] = Array.from({ length: SLICES }, () => ({ m: [], c: [] }));
  let n = 0;
  for (let tries = 0; n < PINES && tries < 60000; tries++) {
    const a = rand() * Math.PI * 2, r = LAKE_R + 8 + Math.pow(rand(), 1.5) * (KIND === 'tarn' ? 260 : 332);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (nearCabin(x, z, 40)) continue;
    if (KIND === 'tarn' && terrainHeight(x, z, seed) > 18 + rand() * 30) continue;
    const clump = fbm2(x * 0.011 + 5, z * 0.011 - 2, seed + 61, 3);
    if (clump < 0.36 + rand() * 0.22) continue;
    const h = (8 + rand() * 9) * (0.8 + clump * 0.5);
    p.set(x, terrainHeight(x, z, seed) - 0.3, z);
    e.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06); q.setFromEuler(e);
    s.set(h * (0.85 + rand() * 0.3), h, h * (0.85 + rand() * 0.3));
    const l = 0.82 + rand() * 0.3;
    const slice = slices[Math.min(SLICES - 1, Math.floor((a / (Math.PI * 2)) * SLICES))];
    slice.m.push(new THREE.Matrix4().compose(p, q, s));
    slice.c.push(new THREE.Color().setRGB(l, l, l * (0.96 + rand() * 0.08)));
    n++;
  }
  for (const slice of slices) {
    if (!slice.m.length) continue;
    const pines = new THREE.InstancedMesh(pineGeo, pineMat, slice.m.length);
    pines.name = 'pines';
    slice.m.forEach((m, k) => { pines.setMatrixAt(k, m); pines.setColorAt(k, slice.c[k]); });
    pines.instanceMatrix.needsUpdate = true;
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
    pines.computeBoundingSphere();
    group.add(pines);
  }

  // the orchard: bare twigs in winter, blossom in spring
  const FRUIT = KIND === 'home' ? 160 : 0;   // the Marigold's orchard grows round the great lake only
  const ft = fruitTreeGeometry();
  const woodMat = stdMat({ roughness: 0.95 });
  const uWood = blendMaterial(woodMat, 'env-fruit');
  const uBloom = { value: 0 };
  const bloomMat = stdMat({ roughness: 0.8, emissive: 0xffdce8, emissiveIntensity: 0.22 });
  bloomMat.onBeforeCompile = (sh) => {
    sh.uniforms.uBloom = uBloom;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBloom;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= uBloom;');
  };
  bloomMat.customProgramCacheKey = () => 'env-bloom';
  // in slices round the lake like the pines (most of the orchard is behind the camera when it looks out from the cabin)
  const orchard: { trunk: THREE.Matrix4[]; bloom: THREE.Matrix4[]; c: THREE.Color[] }[] = Array.from({ length: SLICES }, () => ({ trunk: [], bloom: [], c: [] }));
  let f = 0;
  for (let tries = 0; f < FRUIT && tries < 20000; tries++) {
    // most of the orchard stands in view of the cabin, the rest rings the lake
    const a = tries < 6000 && rand() < 0.5 ? Math.PI / 2 + (rand() - 0.5) * 1.5 : rand() * Math.PI * 2;
    const r = LAKE_R + 6 + rand() * 44;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (nearCabin(x, z, 17)) continue;
    const sc = 1.0 + rand() * 0.7, y = terrainHeight(x, z, seed) - 0.1;
    e.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(e);
    const slice = orchard[Math.min(SLICES - 1, Math.floor((a / (Math.PI * 2)) * SLICES))];
    slice.trunk.push(new THREE.Matrix4().compose(p.set(x, y, z), q, s.setScalar(sc)));
    slice.bloom.push(new THREE.Matrix4().compose(p.set(x, y + 1.9 * sc, z), q, s.setScalar(sc)));
    const pink = rand();
    slice.c.push(new THREE.Color().setRGB(1, 0.86 + pink * 0.14, 0.9 + pink * 0.1));
    f++;
  }
  const blooms: THREE.InstancedMesh[] = [];
  for (const slice of orchard) {
    if (!slice.trunk.length) continue;
    const trunks = new THREE.InstancedMesh(ft.wood, woodMat, slice.trunk.length);
    const bloom = new THREE.InstancedMesh(ft.bloom, bloomMat, slice.bloom.length);
    trunks.name = 'fruit-trees'; bloom.name = 'blossom';
    slice.trunk.forEach((m, k) => { trunks.setMatrixAt(k, m); bloom.setMatrixAt(k, slice.bloom[k]); bloom.setColorAt(k, slice.c[k]); });
    trunks.instanceMatrix.needsUpdate = bloom.instanceMatrix.needsUpdate = true;
    if (bloom.instanceColor) bloom.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere(); bloom.computeBoundingSphere();
    bloom.visible = false;
    blooms.push(bloom);
    group.add(trunks, bloom);
  }

  return {
    object: group,
    setSpring(t) {
      uPine.value = sstep(0, 0.7, t);
      uWood.value = sstep(0.3, 0.9, t);
      uBloom.value = sstep(0.5, 1, t);
      for (const b of blooms) b.visible = uBloom.value > 0.001;
    },
  };
}

/**
 * Whalebone Bay: where the lake meets the frozen sea, the floes have piled up into a ridge of broken ice.
 * It is what keeps the skater on the bay.
 */
export function createPressureRidge(seed: number): EnvPart {
  const rand = rng(seed * 5 + 11);
  const N = 520;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.deleteAttribute('uv');
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
  const mat = stdMat({ roughness: 0.35, color: 0xffffff });
  const u = blendMaterial(mat, 'env-ridge');
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.name = 'pressure-ridge';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  let n = 0;
  for (let tries = 0; n < N && tries < 6000; tries++) {
    const a = rand() * Math.PI * 2, r = LAKE_R + 1.5 + rand() * 9;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (landOf(x, z) > 0.55) continue;
    const big = 0.8 + Math.pow(rand(), 2) * 3.2;
    e.set((rand() - 0.5) * 1.4, rand() * Math.PI, (rand() - 0.5) * 1.4); q.setFromEuler(e);
    sc.set(big * (1 + rand()), big * (0.3 + rand() * 0.4), big * (0.8 + rand() * 0.8));
    mesh.setMatrixAt(n, m4.compose(p.set(x, big * 0.15, z), q, sc));
    const l = 0.75 + rand() * 0.25;
    mesh.setColorAt(n, col.setRGB(l * 0.86, l * 0.95, l));
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  // in spring the ridge melts away into the sea
  return { object: mesh, setSpring(t) { u.value = t; mesh.visible = t < 0.98; mesh.scale.y = 1 - t * 0.9; } };
}

export function createCabin(): EnvPart & { lightPos: THREE.Vector3 } {
  const group = new THREE.Group();
  group.name = 'cabin';
  const g = new Geo(true), glow = new Geo(), ice = new Geo();
  const LOG_A = 0x7c5433, LOG_B = 0x6c472b, END = 0xb48d58, STONE = 0x7b8088, STONE_D = 0x646a72, PLANK = 0x8e6238, PLANK_D = 0x6b4627;
  const SNOW = 0xf4f8fb, SHINGLE = 0x6e3d2e, DARK = 0x3a2419, IRON = 0x2b2e33, RED = 0xb3362c, GOLD = 0xcda646, ROPE = 0xd9c9a0;
  const W = 9, D = 7, FY = 0.25, LR = 0.17;
  const snowTo = (c: number) => ({ colorB: c });

  // foundation and the snow banked against it (flower beds in spring)
  g.box([W + 0.7, 0.9, D + 0.7], [0, FY - 0.45, 0], STONE);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; g.box([0.9, 0.3, 0.5], [Math.cos(a) * (W / 2 + 0.2) * 0.97, FY - 0.25, Math.sin(a) * (D / 2 + 0.2) * 0.97], STONE_D, { rot: [0, -a, 0] }); }
  const beds: [number, number, number, number][] = [[-3.2, -3.9, 1.5, 0.5], [3.3, -3.9, 1.3, 0.45], [-5.0, 0.5, 0.8, 1.9], [5.0, -1.5, 0.7, 1.4], [0, 3.9, 3.6, 0.7], [-4.6, 3.2, 1.0, 0.9]];
  beds.forEach(([x, z, sx, sz], i) => g.sphere(1, [x, FY - 0.2, z], SNOW, { seg: 8, scale: [sx, 0.42, sz], colorB: i < 2 ? 0xf29a1f : i % 2 ? 0x6fa544 : 0x86b350 }));

  // log walls, notched at the corners
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const y = FY + LR + i * LR * 2, c = i % 2 ? LOG_A : LOG_B;
    for (const s of [-1, 1]) {
      g.cyl(LR, LR, W + 0.7, [0, y, s * D / 2], c, { rot: [0, 0, Math.PI / 2], seg: 7, paint: (p, _n, a, b) => { if (Math.abs(p.x) > W / 2 + 0.33) { a.set(END); b.set(END); } } });
      g.cyl(LR, LR, D + 0.7, [s * W / 2, y + LR * 0.5, 0], i % 2 ? LOG_B : LOG_A, { rot: [Math.PI / 2, 0, 0], seg: 7, paint: (p, _n, a, b) => { if (Math.abs(p.z) > D / 2 + 0.33) { a.set(END); b.set(END); } } });
    }
  }
  const WT = FY + rows * LR * 2;   // top of the walls
  // gables (planked) with a round attic window each
  for (const s of [-1, 1]) {
    g.shape([[-D / 2 - 0.1, WT], [0, WT + 2.35], [D / 2 + 0.1, WT]], 0.18, [s * (W / 2 - 0.02), 0, 0], PLANK, { rot: [0, -Math.PI / 2, 0] });
    for (let i = -3; i <= 3; i++) g.box([0.04, 2.3 - Math.abs(i) * 0.62, 0.05], [s * (W / 2 + 0.08), WT + (2.3 - Math.abs(i) * 0.62) / 2, i * 0.85], PLANK_D);
    g.torus(0.42, 0.07, [s * (W / 2 + 0.1), WT + 0.95, 0], END, { rot: [0, Math.PI / 2, 0], seg: 10, tube: 4 });
    glow.cyl(0.38, 0.38, 0.06, [s * (W / 2 + 0.08), WT + 0.95, 0], 0xffffff, { rot: [0, 0, Math.PI / 2], seg: 10 });
  }
  // roof: shingles under a thick quilt of snow
  const EZ = D / 2 + 0.95, RY = WT + 2.55, RL = W + 1.5;
  g.shape([[-EZ, WT - 0.28], [0, RY], [EZ, WT - 0.28], [EZ, WT - 0.5], [0, RY - 0.24], [-EZ, WT - 0.5]], RL, [0, 0, 0], SHINGLE, { rot: [0, -Math.PI / 2, 0] });
  g.shape([[-EZ - 0.12, WT - 0.3], [-EZ - 0.05, WT + 0.0], [-EZ * 0.5, WT + 1.52], [0, RY + 0.34], [EZ * 0.5, WT + 1.52], [EZ + 0.05, WT + 0.0], [EZ + 0.12, WT - 0.3], [0, RY - 0.02]], RL + 0.25, [0, 0, 0], SNOW, { rot: [0, -Math.PI / 2, 0], bevel: 0.1, ...snowTo(0x7d4534) });
  for (const s of [-1, 1]) g.box([0.1, 0.12, 0.3], [s * (RL / 2), RY - 0.1, 0], PLANK_D);
  // icicles along the front eave (they are gone by spring: they shrink into the roof colour)
  for (let i = 0; i < 16; i++) g.cone(0.05, 0.25 + ((i * 7) % 5) * 0.09, [-RL / 2 + 0.4 + i * (RL - 0.8) / 15, WT - 0.52 - (0.25 + ((i * 7) % 5) * 0.09) / 2, -EZ - 0.05], 0xdff1fa, { rot: [Math.PI, 0, 0], seg: 4, colorB: 0x7d4534, scale: [1, 1, 1] });
  // chimney, with a hat of snow
  const CH: V3 = [2.6, 0, 1.3];
  g.box([1.0, 3.8, 1.0], [CH[0], WT + 2.35, CH[2]], STONE);
  for (let i = 0; i < 7; i++) g.box([1.06, 0.12, 1.06], [CH[0], WT + 0.7 + i * 0.55, CH[2]], STONE_D);
  g.box([1.25, 0.16, 1.25], [CH[0], WT + 4.3, CH[2]], STONE_D);
  g.sphere(0.6, [CH[0], WT + 4.4, CH[2]], SNOW, { seg: 7, scale: [1.05, 0.4, 1.05], ...snowTo(STONE_D) });
  const smoke = new THREE.Object3D();
  smoke.name = 'smoke'; smoke.position.set(CH[0], WT + 4.6, CH[2]);
  group.add(smoke);

  // door and windows (the panes are in the glowing mesh)
  const FZ = -D / 2 - LR;
  g.box([1.5, 2.4, 0.16], [0, FY + 1.2, FZ - 0.02], PLANK_D);
  g.box([1.15, 2.1, 0.1], [0, FY + 1.08, FZ - 0.09], DARK);
  for (const y of [0.5, 1.7]) g.box([1.1, 0.08, 0.04], [0, FY + y, FZ - 0.15], IRON);
  g.sphere(0.06, [0.4, FY + 1.05, FZ - 0.17], GOLD, { seg: 5 });
  glow.box([0.45, 0.45, 0.04], [0, FY + 1.65, FZ - 0.15], 0xffffff);
  const windowAt = (x: number, y: number, z: number, w: number, h: number, ry: number) => {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    g.box([w + 0.3, h + 0.3, 0.2], [0, 0, 0], PLANK_D, { matrix: m });
    glow.box([w, h, 0.06], [0, 0, -0.1], 0xffffff, { matrix: m });
    g.box([0.07, h, 0.06], [0, 0, -0.13], PLANK_D, { matrix: m });
    g.box([w, 0.07, 0.06], [0, 0, -0.13], PLANK_D, { matrix: m });
    g.box([w + 0.5, 0.1, 0.36], [0, -h / 2 - 0.2, -0.1], PLANK, { matrix: m });
    g.sphere(0.5, [0, -h / 2 - 0.12, -0.14], SNOW, { seg: 6, scale: [w * 1.0 + 0.2, 0.16, 0.34], matrix: m, colorB: 0xf29a1f });
    for (const s of [-1, 1]) g.box([0.42, h + 0.1, 0.06], [s * (w / 2 + 0.38), 0, -0.06], 0x2f6b5a, { matrix: m });
  };
  windowAt(-2.75, FY + 1.75, FZ, 1.3, 1.15, 0);
  windowAt(2.75, FY + 1.75, FZ, 1.3, 1.15, 0);
  windowAt(-W / 2 - LR, FY + 1.75, 0.4, 1.2, 1.1, Math.PI / 2);
  windowAt(W / 2 + LR, FY + 1.75, -0.8, 1.2, 1.1, -Math.PI / 2);

  // porch: deck, posts, a lean-to roof and steps
  g.box([5.6, 0.16, 2.6], [0, FY - 0.08, FZ - 1.3], PLANK);
  for (let i = 0; i < 9; i++) g.box([0.04, 0.17, 2.6], [-2.6 + i * 0.65, FY - 0.075, FZ - 1.3], PLANK_D);
  for (const s of [-1, 1]) {
    g.cyl(0.11, 0.13, 2.75, [s * 2.55, FY + 1.37, FZ - 2.35], LOG_A, { seg: 6 });
    g.rod([s * 2.55, FY + 2.2, FZ - 2.35], [s * 1.9, FY + 2.72, FZ - 2.35], 0.06, LOG_B, { seg: 4 });
    g.box([0.1, 0.1, 2.3], [s * 2.55, FY + 1.0, FZ - 1.2], PLANK_D);
    for (let i = 0; i < 4; i++) g.box([0.07, 0.95, 0.07], [s * 2.55, FY + 0.5, FZ - 0.3 - i * 0.55], PLANK_D);
  }
  g.box([6.0, 0.14, 3.1], [0, FY + 2.95, FZ - 1.35], SHINGLE, { rot: [-0.2, 0, 0] });
  g.box([6.15, 0.3, 3.2], [0, FY + 3.16, FZ - 1.38], SNOW, { rot: [-0.2, 0, 0], ...snowTo(0x7d4534) });
  for (let i = 0; i < 2; i++) g.box([2.2, 0.16, 0.45], [0, FY - 0.24 - i * 0.16, FZ - 2.8 - i * 0.45], PLANK);
  // the lantern hanging from the porch
  const LP: V3 = [1.5, FY + 2.25, FZ - 2.3];
  g.rod([LP[0], FY + 2.8, LP[2]], [LP[0], LP[1] + 0.3, LP[2]], 0.015, IRON, { seg: 3 });
  g.cone(0.2, 0.16, [LP[0], LP[1] + 0.24, LP[2]], IRON, { seg: 6 });
  g.cyl(0.14, 0.14, 0.04, [LP[0], LP[1] - 0.2, LP[2]], IRON, { seg: 6 });
  glow.cyl(0.11, 0.13, 0.34, [LP[0], LP[1], LP[2]], 0xffffff, { seg: 6 });

  // the sign: an ice block and a coin
  const SX = -4.3, SZ = FZ - 3.2;
  g.cyl(0.1, 0.12, 3.4, [SX, 1.7, SZ], LOG_B, { seg: 6 });
  g.box([1.9, 0.1, 0.1], [SX + 0.8, 3.2, SZ], LOG_B);
  g.rod([SX, 2.4, SZ], [SX + 0.7, 3.15, SZ], 0.04, LOG_B, { seg: 4 });
  for (const x of [0.35, 1.35]) g.rod([SX + x, 3.15, SZ], [SX + x, 2.95, SZ], 0.012, IRON, { seg: 3 });
  g.box([1.4, 1.1, 0.09], [SX + 0.85, 2.4, SZ], 0x1f4352);
  g.box([1.5, 0.07, 0.11], [SX + 0.85, 2.96, SZ], PLANK_D); g.box([1.5, 0.07, 0.11], [SX + 0.85, 1.84, SZ], PLANK_D);
  for (const s of [-1, 1]) {
    g.box([0.52, 0.52, 0.03], [SX + 0.66, 2.46, SZ + s * 0.05], 0xbfe6f5, { rot: [0, 0, 0.12] });
    g.box([0.18, 0.18, 0.035], [SX + 0.56, 2.56, SZ + s * 0.052], 0xffffff, { rot: [0, 0, 0.12] });
    g.cyl(0.19, 0.19, 0.03, [SX + 1.22, 2.22, SZ + s * 0.05], GOLD, { rot: [Math.PI / 2, 0, 0], seg: 10 });
  }
  g.sphere(0.5, [SX + 0.85, 3.26, SZ], SNOW, { seg: 6, scale: [1.9, 0.16, 0.22], ...snowTo(LOG_B) });

  // the pier: a plank ramp running 14 m out onto the ice, roped, with a lantern at the end
  const P0 = FZ - 3.6, PL = 14, PW = 2.5;
  // it slopes half a metre down from the bank to the ice
  const tilt = new THREE.Matrix4().makeTranslation(0, 0, P0).multiply(new THREE.Matrix4().makeRotationX(-Math.asin(0.5 / PL))).multiply(new THREE.Matrix4().makeTranslation(0, 0, -P0));
  g.frame = tilt; glow.frame = tilt;
  for (let i = 0; i < 20; i++) {
    const z = P0 - (i + 0.5) * (PL / 20), y = 0.2 - 0.12 * (i / 19);
    g.box([PW, 0.09, PL / 20 - 0.05], [0, y, z], i % 2 ? PLANK : 0x7d5632);
  }
  for (const s of [-1, 1]) {
    g.box([0.14, 0.14, PL], [s * (PW / 2 - 0.1), 0.07, P0 - PL / 2], PLANK_D);
    const posts: V3[] = [];
    for (let i = 0; i <= 4; i++) {
      const z = P0 - 0.3 - i * ((PL - 0.6) / 4);
      g.cyl(0.08, 0.09, 1.25, [s * (PW / 2 - 0.05), 0.6, z], LOG_B, { seg: 5 });
      g.sphere(0.13, [s * (PW / 2 - 0.05), 1.24, z], SNOW, { seg: 5, scale: [1, 0.6, 1], ...snowTo(LOG_A) });
      posts.push([s * (PW / 2 - 0.05), 1.05, z]);
    }
    for (let i = 0; i < 4; i++) {
      const a = posts[i], b = posts[i + 1];
      g.tube([a, [a[0], a[1] - 0.28, (a[2] + b[2]) / 2], b], 0.025, ROPE, { seg: 4, res: 6 });
    }
  }
  const EL: V3 = [PW / 2 - 0.05, 1.75, P0 - PL + 0.3];
  g.cyl(0.05, 0.06, 0.9, [EL[0], 1.5, EL[2]], IRON, { seg: 5 });
  g.cone(0.2, 0.15, [EL[0], EL[1] + 0.42, EL[2]], IRON, { seg: 6 });
  glow.cyl(0.11, 0.13, 0.32, [EL[0], EL[1] + 0.2, EL[2]], 0xffffff, { seg: 6 });
  g.frame = null; glow.frame = null;

  // a stack of bought ice, a sleigh, firewood and a barrel
  for (let l = 0; l < 3; l++) for (let ix = 0; ix < 4 - l; ix++) for (let iz = 0; iz < 2; iz++) {
    if (l === 2 && iz === 1) continue;
    ice.box([0.82, 0.82, 0.82], [5.5 + ix * 0.86 + l * 0.43, 0.41 + l * 0.83, FZ - 2.2 - iz * 0.86], 0xffffff, { rot: [0, ((ix * 3 + iz + l) % 5 - 2) * 0.02, 0] });
  }
  g.box([4.0, 0.12, 2.2], [6.8, 0.02, FZ - 2.6], PLANK_D);
  const sm = new THREE.Matrix4().makeRotationY(0.35).setPosition(-7.0, 0, -2.2);
  for (const s of [-1, 1]) g.tube([[s * 0.55, 0.05, 1.4], [s * 0.55, 0.05, -1.0], [s * 0.55, 0.25, -1.6], [s * 0.55, 0.7, -1.75], [s * 0.55, 0.95, -1.45]], 0.045, GOLD, { seg: 5, res: 12, matrix: sm });
  g.shape([[1.35, 0.35], [-0.9, 0.35], [-1.35, 0.6], [-1.55, 1.2], [-1.3, 1.25], [-1.1, 0.95], [-0.2, 0.85], [0.3, 0.85], [0.75, 1.5], [1.4, 1.55], [1.5, 1.0]], 1.2, [0, 0, 0], RED, { rot: [0, -Math.PI / 2, 0], bevel: 0.04, matrix: sm });
  g.box([1.0, 0.25, 0.6], [0, 0.95, 0.55], 0x3a2a44, { matrix: sm });
  g.sphere(0.6, [0, 1.55, 1.05], SNOW, { seg: 6, scale: [1.0, 0.22, 0.5], matrix: sm, ...snowTo(RED) });
  for (const z of [-0.6, 0.7]) for (const s of [-1, 1]) g.rod([s * 0.55, 0.05, z], [s * 0.5, 0.36, z], 0.03, GOLD, { seg: 4, matrix: sm });
  for (let l = 0; l < 4; l++) for (let i = 0; i < 7 - (l > 2 ? 2 : 0); i++) {
    g.cyl(0.14, 0.14, 0.9, [W / 2 + 0.75, FY + 0.0 + l * 0.27, 1.2 + i * 0.29 + (l % 2) * 0.14], l % 2 ? LOG_A : LOG_B, { rot: [0, 0, Math.PI / 2], seg: 6, paint: (p, _n, a, b) => { if (p.x > W / 2 + 1.19) { a.set(END); b.set(END); } } });
  }
  g.sphere(0.6, [W / 2 + 0.75, FY + 1.02, 2.1], SNOW, { seg: 6, scale: [0.85, 0.2, 1.9], ...snowTo(LOG_A) });
  g.cyl(0.4, 0.36, 1.0, [-W / 2 - 0.9, 0.5, -2.6], 0x7a5534, { seg: 9 });
  for (const y of [0.2, 0.8]) g.torus(0.41, 0.03, [-W / 2 - 0.9, y, -2.6], IRON, { rot: [Math.PI / 2, 0, 0], seg: 9, tube: 4 });
  g.sphere(0.4, [-W / 2 - 0.9, 1.02, -2.6], SNOW, { seg: 6, scale: [1, 0.3, 1], ...snowTo(0x3f6f80) });

  const mat = stdMat({ roughness: 0.85 });
  const u = blendMaterial(mat, 'env-cabin');
  const body = new THREE.Mesh(g.build(), mat);
  body.name = 'cabin-body';
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x3a2a12, emissive: 0xffb256, emissiveIntensity: 1.4, roughness: 0.5 });
  const panes = new THREE.Mesh(glow.build(), glowMat);
  panes.name = 'cabin-lights';
  const stack = new THREE.Mesh(ice.build(), iceBlockMaterial(3));
  stack.name = 'cabin-ice';
  group.add(body, panes, stack);

  return {
    object: group,
    lightPos: new THREE.Vector3(LP[0], LP[1], LP[2]),
    setSpring(t) { u.value = sstep(0.1, 0.9, t); },
    setNight(nn) { glowMat.emissiveIntensity = 1.4 + 2.4 * Math.min(1, Math.max(0, nn)); },
  };
}
