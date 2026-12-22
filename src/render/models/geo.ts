// A small kit for building vertex-coloured models out of primitives, merged into one geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { dress, hook, SURF, type Surf } from '../surface';

export type Col = number | string | THREE.Color;
export type V3 = [number, number, number];

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function col(c: Col): THREE.Color { return c instanceof THREE.Color ? c : new THREE.Color(c as any); }

/** Say what colours are made of: madeOf({ wood: [WOOD, PLANK], metal: [STEEL] }). A model file can do so for its own colours. */
export function madeOf(o: Partial<Record<Surf, number[]>>): Map<number, number> {
  const m = new Map<number, number>();
  for (const [k, list] of Object.entries(o)) for (const c of list!) m.set(c, SURF[k as Surf]);
  return m;
}
/** What the colours used across the models are made of, unless a part says otherwise (surface.ts paints it). */
const MADE_OF = madeOf({
  wood: [0x9a6b3c, 0x6a4526, 0xbd9458, 0x8e6238, 0x6b4627, 0x7d5632, 0x8a5f36, 0x5c3d22, 0xb08850, 0x3a2419, 0x5a3320, 0x3a2317, 0xa98650, 0xa88659, 0x97774e, 0x7a5a38, 0x5c4128, 0x4a3324, 0xb48d58, 0x7a5232, 0x6e3d2e, 0x7d5a3a, 0x6b4a30, 0x7a5534],
  log: [0x7c5433, 0x6c472b], bark: [0x2a211b, 0x5a4028],
  metal: [0xaab4bb, 0x9aa4ab, 0xcfd8de, 0xb9c2c9, 0x8e989f, 0x646d73, 0x4a5058, 0x4a4f55],
  rust: [0x30353b, 0x2b2e33, 0x2f3439, 0x7a4630, 0x3a3f46, 0x8a4a2c, 0x5b2b23],
  brass: [0xc9a24a, 0xcda646, 0x8d6d38, 0xb8862e],
  paint: [0xb3362c, 0xe8642a, 0xa8342c, 0xa9342b, 0x9c3329, 0x2f5a4a, 0x2f6b5a, 0x1f4352, 0xd98a1f, 0xb5852f, 0x23272c, 0x7a1f1f, 0xb5482c, 0x3d6b54, 0xf0e2c0, 0xd9d3c2],
  cloth: [0xe9dfc6, 0xc9523c, 0x2f7fd0, 0x232c38, 0xf1e7cf, 0x7a5a2e, 0x6c4f27, 0x7c6b4a, 0x3f6f80],
  snow: [0xf4f8fb], stone: [0x7b8088, 0x646a72, 0x9d9d96, 0x8b8b85, 0x7b8a72], leather: [0x3b2c22, 0x6b4a2e, 0x4a3220, 0x241f1c, 0x3a2a18],
  rope: [0xd9c9a0, 0x3a3026, 0xc99a3c, 0xb3832e, 0x8a7a55], bone: [0xe8dfc8, 0xcbbf9e, 0xf2ead4, 0xf1e8d0],
  knit: [0xf3ecdc, 0xf29a1f], skin: [0xe9c6a2], rubber: [0x2a2b2d, 0x1b1d20], glass: [0x3f7a5a, 0x3f8f86, 0x5f8f9c, 0x22343f, 0xdff1fa], paper: [0xf0e4c2],
});
let partN = 0;

export interface PartOpts {
  tubeR?: [number, number]; // (tubes) length and radius: measure along the path
  surf?: Surf;         // what it is made of (default: by its colour, see madeOf)
  rot?: V3;            // euler XYZ, radians
  scale?: V3;
  colorB?: Col;        // second colour (spring / thawed), for models that blend
  seg?: number;
  matrix?: THREE.Matrix4; // applied after pos/rot/scale
  /** Colour per vertex, from its position (after the part's own transform) and normal. */
  paint?: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color, outB: THREE.Color) => void;
}

/** Round things get enough sides to look round. */
const sides = (n: number) => (n <= 4 ? n : Math.round(n * 1.6));

/** A box with its edges taken off, as every real edge catches a line of light. */
function chamferBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const min = Math.min(w, h, d);
  if (min < 0.025) return new THREE.BoxGeometry(w, h, d);
  const b = Math.min(0.022, min * 0.14), x = w / 2, y = h / 2, z = d / 2, X = x - b, Y = y - b, Z = z - b;
  const pos: number[] = [], nor: number[] = [];
  const P = (sx: number, sy: number, sz: number, ax: number): V3 => (ax === 0 ? [sx * x, sy * Y, sz * Z] : ax === 1 ? [sx * X, sy * y, sz * Z] : [sx * X, sy * Y, sz * z]);
  const N = (sx: number, sy: number, sz: number, ax: number): V3 => (ax === 0 ? [sx, 0, 0] : ax === 1 ? [0, sy, 0] : [0, 0, sz]);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), O = new THREE.Vector3();
  const tri = (v: [number, number, number, number][]) => {
    const p = v.map((k) => P(...k));
    A.set(...p[0]); B.set(...p[1]); C.set(...p[2]); O.copy(A).add(B).add(C);
    const out = B.sub(A).cross(C.sub(A)).dot(O) > 0;
    for (const k of out ? [0, 1, 2] : [0, 2, 1]) { pos.push(...p[k]); nor.push(...N(...v[k])); }
  };
  const quad = (a: [number, number, number, number], b2: [number, number, number, number], c: [number, number, number, number], e: [number, number, number, number]) => { tri([a, b2, c]); tri([a, c, e]); };
  for (const s of [-1, 1]) {
    quad([s, -1, -1, 0], [s, 1, -1, 0], [s, 1, 1, 0], [s, -1, 1, 0]);
    quad([-1, s, -1, 1], [1, s, -1, 1], [1, s, 1, 1], [-1, s, 1, 1]);
    quad([-1, -1, s, 2], [1, -1, s, 2], [1, 1, s, 2], [-1, 1, s, 2]);
    for (const t of [-1, 1]) {
      quad([s, t, -1, 0], [s, t, 1, 0], [s, t, 1, 1], [s, t, -1, 1]);
      quad([s, -1, t, 0], [s, 1, t, 0], [s, 1, t, 2], [s, -1, t, 2]);
      quad([-1, s, t, 1], [1, s, t, 1], [1, s, t, 2], [-1, s, t, 2]);
      for (const u of [-1, 1]) tri([[s, t, u, 0], [s, t, u, 1], [s, t, u, 2]]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Collects coloured parts and merges them into one non-indexed geometry (position, normal, color[, colorB]). */
export class Geo {
  private parts: THREE.BufferGeometry[] = [];
  /** A transform applied to everything added while it is set (for sub-assemblies). */
  frame: THREE.Matrix4 | null = null;
  /** What this model's colours are made of. */
  constructor(private withB = false, private made: Map<number, number> = MADE_OF) {}

  get empty(): boolean { return this.parts.length === 0; }

  /** Add any geometry. It is cloned as needed, transformed, coloured and stripped to the shared attributes. */
  add(src: THREE.BufferGeometry, pos: V3, color: Col, o: PartOpts = {}): this {
    let g = src.index ? src.toNonIndexed() : src.clone();
    if (src.index) src.dispose();
    _e.set(o.rot?.[0] ?? 0, o.rot?.[1] ?? 0, o.rot?.[2] ?? 0);
    _q.setFromEuler(_e);
    _p.set(pos[0], pos[1], pos[2]);
    _s.set(o.scale?.[0] ?? 1, o.scale?.[1] ?? 1, o.scale?.[2] ?? 1);
    _m.compose(_p, _q, _s);
    // the part's own measurements in metres, its longest side first, and what it is made of (+ a random number per part)
    const code = o.surf ? SURF[o.surf] : typeof color === 'number' ? this.made.get(color) ?? 1 : 1;
    g.setAttribute('aSurf', new THREE.BufferAttribute(measure(g, _s, code + ((partN++ * 0.6180339) % 0.98), o.tubeR), 4));
    if (o.matrix) _m.premultiply(o.matrix);
    if (this.frame) _m.premultiply(this.frame);
    g.applyMatrix4(_m);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (_m.determinant() < 0) flipWinding(g); // mirrored parts keep facing outwards
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    const b = this.withB ? new Float32Array(n * 3) : null;
    const c1 = col(color), c2 = col(o.colorB ?? color);
    if (o.paint) {
      const pa = g.getAttribute('position'), na = g.getAttribute('normal');
      const P = new THREE.Vector3(), N = new THREE.Vector3(), A = new THREE.Color(), B = new THREE.Color();
      for (let i = 0; i < n; i++) {
        P.fromBufferAttribute(pa, i); N.fromBufferAttribute(na, i);
        A.copy(c1); B.copy(c2);
        o.paint(P, N, A, B);
        a[i * 3] = A.r; a[i * 3 + 1] = A.g; a[i * 3 + 2] = A.b;
        if (b) { b[i * 3] = B.r; b[i * 3 + 1] = B.g; b[i * 3 + 2] = B.b; }
      }
    } else {
      for (let i = 0; i < n; i++) {
        a[i * 3] = c1.r; a[i * 3 + 1] = c1.g; a[i * 3 + 2] = c1.b;
        if (b) { b[i * 3] = c2.r; b[i * 3 + 1] = c2.g; b[i * 3 + 2] = c2.b; }
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.getAttribute('position'));
    out.setAttribute('normal', g.getAttribute('normal'));
    out.setAttribute('color', new THREE.BufferAttribute(a, 3));
    out.setAttribute('aSurf', g.getAttribute('aSurf'));
    if (b) out.setAttribute('colorB', new THREE.BufferAttribute(b, 3));
    this.parts.push(out);
    return this;
  }

  box(size: V3, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(chamferBox(size[0], size[1], size[2]), pos, color, o);
  }
  /** A cylinder along y, centred on pos. */
  cyl(rTop: number, rBot: number, h: number, pos: V3, color: Col, o: PartOpts & { open?: boolean } = {}): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, sides(o.seg ?? 8), 1, o.open ?? false), pos, color, o);
  }
  cone(r: number, h: number, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.ConeGeometry(r, h, sides(o.seg ?? 8)), pos, color, o);
  }
  sphere(r: number, pos: V3, color: Col, o: PartOpts = {}): this {
    const s = sides(o.seg ?? 8);
    return this.add(new THREE.SphereGeometry(r, s, Math.max(4, Math.round(s * 0.7))), pos, color, o);
  }
  ico(r: number, pos: V3, color: Col, o: PartOpts & { detail?: number } = {}): this {
    return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 0), pos, color, o);
  }
  capsule(r: number, len: number, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, sides(o.seg ?? 8)), pos, color, o);
  }
  torus(R: number, r: number, pos: V3, color: Col, o: PartOpts & { tube?: number; arc?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(R, r, sides(o.tube ?? 5), sides(o.seg ?? 14), o.arc ?? Math.PI * 2), pos, color, o);
  }
  /** A surface of revolution around y from [radius, y] points. */
  lathe(pts: [number, number][], pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), sides(o.seg ?? 10)), pos, color, o);
  }
  /** A straight rod between two points. */
  rod(a: V3, b: V3, r: number, color: Col, o: PartOpts & { r2?: number } = {}): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A), len = d.length() || 1e-6;
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, len, sides(o.seg ?? 5), 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    if (o.matrix) m.premultiply(o.matrix);
    return this.add(g, [0, 0, 0], color, { colorB: o.colorB, paint: o.paint, surf: o.surf, matrix: m });
  }
  /** A flat outline in the XY plane, extruded along +z by `depth` (centred on z). */
  shape(pts: [number, number][], depth: number, pos: V3, color: Col, o: PartOpts & { bevel?: number; holes?: [number, number][][]; curve?: number } = {}): this {
    const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
    for (const h of o.holes ?? []) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
    const bevel = o.bevel ?? 0;
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(1e-4, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: o.curve ?? 4,
    });
    g.translate(0, 0, -(depth - bevel * 2) / 2);
    g.deleteAttribute('uv');
    return this.add(g, pos, color, o);
  }
  /** A smooth closed outline through the points (Catmull-Rom), extruded like `shape`. */
  blob(pts: [number, number][], depth: number, pos: V3, color: Col, o: PartOpts & { bevel?: number; res?: number } = {}): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), true, 'catmullrom', 0.5);
    const out = curve.getPoints(o.res ?? pts.length * 3).map((p) => [p.x, p.y] as [number, number]);
    out.pop();
    return this.shape(out, depth, pos, color, o);
  }
  /** A tube along a smooth path. */
  tube(pts: V3[], r: number, color: Col, o: PartOpts & { res?: number; closed?: boolean } = {}): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), o.closed ?? false);
    const g = new THREE.TubeGeometry(curve, o.res ?? pts.length * 3, r, sides(o.seg ?? 5), o.closed ?? false);
    return this.add(g, [0, 0, 0], color, { ...o, tubeR: [curve.getLength(), r] });
  }
  /**
   * A skin over rings of points (each ring the same length). Rings are joined in order;
   * `closed` joins the last point of each ring to its first. Normals are smooth.
   */
  loft(rings: THREE.Vector3[][], color: Col, o: PartOpts & { closed?: boolean; flip?: boolean; flat?: boolean } = {}): this {
    const n = rings[0].length, pos: number[] = [], idx: number[] = [];
    for (const ring of rings) for (const p of ring) pos.push(p.x, p.y, p.z);
    const m = o.closed ? n : n - 1;
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = (i + 1) * n + j, d = (i + 1) * n + ((j + 1) % n);
      if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    if (o.flat) { const f = g.toNonIndexed(); g.dispose(); g = f; }
    g.computeVertexNormals();
    return this.add(g, [0, 0, 0], color, o);
  }
  /** A fan of triangles closing a ring (a cap). */
  cap(ring: THREE.Vector3[], color: Col, o: PartOpts & { flip?: boolean } = {}): this {
    const c = new THREE.Vector3();
    for (const p of ring) c.add(p);
    c.multiplyScalar(1 / ring.length);
    const pos: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (o.flip) pos.push(c.x, c.y, c.z, b.x, b.y, b.z, a.x, a.y, a.z);
      else pos.push(c.x, c.y, c.z, a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return this.add(g, [0, 0, 0], color, o);
  }

  /** Everything added so far, as one geometry. */
  build(): THREE.BufferGeometry {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.parts, false)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g;
  }
}

function measure(g: THREE.BufferGeometry, scale: THREE.Vector3, code: number, tube?: [number, number]): Float32Array {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  if (tube && uv) {
    const out = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const a = uv.getY(i) * Math.PI * 2;
      out[i * 4] = uv.getX(i) * tube[0]; out[i * 4 + 1] = Math.cos(a) * tube[1]; out[i * 4 + 2] = Math.sin(a) * tube[1]; out[i * 4 + 3] = code;
    }
    return out;
  }
  g.computeBoundingBox();
  const bb = g.boundingBox!, d = [(bb.max.x - bb.min.x) * Math.abs(scale.x), (bb.max.y - bb.min.y) * Math.abs(scale.y), (bb.max.z - bb.min.z) * Math.abs(scale.z)];
  const l = d[0] >= d[1] && d[0] >= d[2] ? 0 : d[1] >= d[2] ? 1 : 2;
  const s = [scale.x, scale.y, scale.z], out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i) * s[0], p.getY(i) * s[1], p.getZ(i) * s[2]];
    out[i * 4] = v[l]; out[i * 4 + 1] = v[(l + 1) % 3]; out[i * 4 + 2] = v[(l + 2) % 3]; out[i * 4 + 3] = code;
  }
  return out;
}

function flipWinding(g: THREE.BufferGeometry): void {
  for (const name of ['position', 'normal', 'aSurf']) {
    const a = g.getAttribute(name) as THREE.BufferAttribute, arr = a.array as Float32Array, w = a.itemSize;
    for (let i = 0; i < arr.length; i += w * 3) for (let k = 0; k < w; k++) {
      const t = arr[i + w + k]; arr[i + w + k] = arr[i + w * 2 + k]; arr[i + w * 2 + k] = t;
    }
  }
}

export function triCount(o: THREE.Object3D | THREE.BufferGeometry): number {
  const of = (g: THREE.BufferGeometry, inst = 1) => {
    if (!g.getAttribute('position')) return 0;
    return ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * inst;
  };
  if (o instanceof THREE.BufferGeometry) return of(o);
  let n = 0;
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    n += of(m.geometry, (m as any).isInstancedMesh ? (m as unknown as THREE.InstancedMesh).count : 1);
  });
  return Math.round(n);
}

/** Scale and centre a geometry so its largest side is `size`. */
export function fitTo(g: THREE.BufferGeometry, size: number): THREE.BufferGeometry {
  g.computeBoundingBox();
  const bb = g.boundingBox!, s = new THREE.Vector3(), c = new THREE.Vector3();
  bb.getSize(s); bb.getCenter(c);
  const k = size / Math.max(s.x, s.y, s.z, 1e-6);
  g.translate(-c.x, -c.y, -c.z);
  g.scale(k, k, k);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export interface Blend { value: number }
/**
 * Make a standard material blend its vertex colour towards the `colorB` attribute by a uniform.
 * Returns the uniform; set `.value` (0 = color, 1 = colorB).
 */
export function blendMaterial(mat: THREE.MeshStandardMaterial, key = 'blendB'): Blend {
  const u = { value: 0 };
  hook(mat, key, (shader) => {
    shader.uniforms.uBlendB = u;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 colorB;\nvarying vec3 vColorB;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColorB = colorB;\n#ifdef USE_INSTANCING_COLOR\nvColorB *= instanceColor.rgb;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBlendB;\nvarying vec3 vColorB;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vColorB, uBlendB);');
  });
  return u;
}

/** The material of every model. `dust`: how much snow has settled on it (0 to 1). */
export const stdMat = (o: THREE.MeshStandardMaterialParameters = {}, dust = 0) =>
  dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o }), dust);

export function glowMat(color: Col, intensity = 2): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x110804, emissive: col(color), emissiveIntensity: intensity, roughness: 0.6 });
}

/** Seeded random numbers for the models (the same tree in the same place every time). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
