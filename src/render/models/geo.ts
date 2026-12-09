// A small kit for building vertex-coloured models out of primitives, merged into one geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Col = number | string | THREE.Color;
export type V3 = [number, number, number];

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export function col(c: Col): THREE.Color { return c instanceof THREE.Color ? c : new THREE.Color(c as any); }

export interface PartOpts {
  rot?: V3;            // euler XYZ, radians
  scale?: V3;
  colorB?: Col;        // second colour (spring / thawed), for models that blend
  seg?: number;
  matrix?: THREE.Matrix4; // applied after pos/rot/scale
  /** Colour per vertex, from its position (after the part's own transform) and normal. */
  paint?: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color, outB: THREE.Color) => void;
}

/** Collects coloured parts and merges them into one non-indexed geometry (position, normal, color[, colorB]). */
export class Geo {
  private parts: THREE.BufferGeometry[] = [];
  /** A transform applied to everything added while it is set (for sub-assemblies). */
  frame: THREE.Matrix4 | null = null;
  constructor(private withB = false) {}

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
    if (b) out.setAttribute('colorB', new THREE.BufferAttribute(b, 3));
    this.parts.push(out);
    return this;
  }

  box(size: V3, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.BoxGeometry(size[0], size[1], size[2]), pos, color, o);
  }
  /** A cylinder along y, centred on pos. */
  cyl(rTop: number, rBot: number, h: number, pos: V3, color: Col, o: PartOpts & { open?: boolean } = {}): this {
    return this.add(new THREE.CylinderGeometry(rTop, rBot, h, o.seg ?? 8, 1, o.open ?? false), pos, color, o);
  }
  cone(r: number, h: number, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.ConeGeometry(r, h, o.seg ?? 8), pos, color, o);
  }
  sphere(r: number, pos: V3, color: Col, o: PartOpts = {}): this {
    const s = o.seg ?? 8;
    return this.add(new THREE.SphereGeometry(r, s, Math.max(4, Math.round(s * 0.7))), pos, color, o);
  }
  ico(r: number, pos: V3, color: Col, o: PartOpts & { detail?: number } = {}): this {
    return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 0), pos, color, o);
  }
  capsule(r: number, len: number, pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.CapsuleGeometry(r, len, 3, o.seg ?? 8), pos, color, o);
  }
  torus(R: number, r: number, pos: V3, color: Col, o: PartOpts & { tube?: number; arc?: number } = {}): this {
    return this.add(new THREE.TorusGeometry(R, r, o.tube ?? 5, o.seg ?? 14, o.arc ?? Math.PI * 2), pos, color, o);
  }
  /** A surface of revolution around y from [radius, y] points. */
  lathe(pts: [number, number][], pos: V3, color: Col, o: PartOpts = {}): this {
    return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), o.seg ?? 10), pos, color, o);
  }
  /** A straight rod between two points. */
  rod(a: V3, b: V3, r: number, color: Col, o: PartOpts & { r2?: number } = {}): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const d = B.clone().sub(A), len = d.length() || 1e-6;
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, len, o.seg ?? 5, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    return this.add(g, [0, 0, 0], color, { colorB: o.colorB, paint: o.paint });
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
    const g = new THREE.TubeGeometry(curve, o.res ?? pts.length * 3, r, o.seg ?? 5, o.closed ?? false);
    return this.add(g, [0, 0, 0], color, o);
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

function flipWinding(g: THREE.BufferGeometry): void {
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name) as THREE.BufferAttribute, arr = a.array as Float32Array;
    for (let i = 0; i < arr.length; i += 9) for (let k = 0; k < 3; k++) {
      const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t;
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
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBlendB = u;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 colorB;\nvarying vec3 vColorB;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColorB = colorB;\n#ifdef USE_INSTANCING_COLOR\nvColorB *= instanceColor.rgb;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBlendB;\nvarying vec3 vColorB;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vColorB, uBlendB);');
  };
  mat.customProgramCacheKey = () => key;
  return u;
}

export const stdMat = (o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o });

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
