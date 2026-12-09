// Textures made at start-up (no files): noise, cracks, bubbles and the floes the lake breaks into.
import * as THREE from 'three';
import { hash2, mulberry32 } from '../core/rng';

function tex(data: Uint8Array, n: number, aniso: number, mips = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Tileable value noise, 0 to 1, with `cells` lattice points per side. */
function tileNoise(n: number, cells: number, seed: number): Float32Array {
  const out = new Float32Array(n * n);
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = hash2(i % cells, Math.floor(i / cells), seed);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cells, y0 = Math.floor(fy), ty = smooth(fy - y0), y1 = (y0 + 1) % cells;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cells, x0 = Math.floor(fx), tx = smooth(fx - x0), x1 = (x0 + 1) % cells;
      const a = lat[y0 * cells + x0], b = lat[y0 * cells + x1], c = lat[y1 * cells + x0], d = lat[y1 * cells + x1];
      out[y * n + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return out;
}

function tileFbm(n: number, cells: number, seed: number, octaves: number): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 0.5, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const layer = tileNoise(n, cells << o, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += layer[i] * amp;
    norm += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

/** R: soft fbm, G: finer fbm, B: wispy fbm (clouds, drifts), A: white noise. */
export function makeNoise(aniso: number): THREE.DataTexture {
  const n = 256;
  const r = tileFbm(n, 4, 1, 5), g = tileFbm(n, 8, 2, 4), b = tileFbm(n, 3, 3, 6);
  const rnd = mulberry32(77);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255; data[i * 4 + 2] = b[i] * 255; data[i * 4 + 3] = rnd() * 255;
  }
  return tex(data, n, aniso);
}

interface Site { x: number; y: number; id: number }

/** For every pixel of a tileable Voronoi diagram: distance to the nearest edge (in cells) and the two nearest sites. */
function voronoi(n: number, cells: number, seed: number, jitter = 0.9) {
  const sites: Site[] = [];
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    sites.push({ x: cx + 0.5 + (hash2(cx, cy, seed) - 0.5) * jitter, y: cy + 0.5 + (hash2(cx, cy, seed + 1) - 0.5) * jitter, id: cy * cells + cx });
  }
  const edge = new Float32Array(n * n), id1 = new Uint16Array(n * n), id2 = new Uint16Array(n * n), f1a = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const py = ((y + 0.5) / n) * cells, gy = Math.floor(py);
    for (let x = 0; x < n; x++) {
      const px = ((x + 0.5) / n) * cells, gx = Math.floor(px);
      let d1 = 1e9, d2 = 1e9, a = 0, b = 0, ax = 0, ay = 0, bx = 0, by = 0;
      for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
        const cx = (gx + ox + cells) % cells, cy = (gy + oy + cells) % cells;
        const s = sites[cy * cells + cx];
        const sx = s.x + (gx + ox - cx), sy = s.y + (gy + oy - cy);
        const d = (sx - px) * (sx - px) + (sy - py) * (sy - py);
        if (d < d1) { d2 = d1; b = a; bx = ax; by = ay; d1 = d; a = s.id; ax = sx; ay = sy; }
        else if (d < d2) { d2 = d; b = s.id; bx = sx; by = sy; }
      }
      // true distance to the edge between the two nearest sites
      const mx = (ax + bx) / 2 - px, my = (ay + by) / 2 - py;
      const ex = bx - ax, ey = by - ay, el = Math.hypot(ex, ey) || 1;
      edge[y * n + x] = Math.abs(mx * ex + my * ey) / el;
      id1[y * n + x] = a; id2[y * n + x] = b; f1a[y * n + x] = Math.sqrt(d1);
    }
  }
  return { edge, id1, id2, f1: f1a };
}

/**
 * Cracks. R: main fracture lines (sharp), G: hairline cracks, B: soft halo around the main lines
 * (the milky sheet of a crack seen from the side), A: large pressure cracks for the far view.
 */
export function makeCracks(aniso: number, n = 1024): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  const big = voronoi(n, 7, 11), fine = voronoi(n, 19, 23), huge = voronoi(n, 3, 5, 1);
  const warp = tileFbm(n, 6, 40, 4), warp2 = tileFbm(n, 6, 41, 4);
  const px = (cellsPerSide: number) => cellsPerSide / n; // one pixel in cell units
  const at = (v: { edge: Float32Array; id1: Uint16Array; id2: Uint16Array }, x: number, y: number, k: number) => {
    // warp the lookup so the lines wander instead of running straight
    const wx = Math.round(x + (warp[y * n + x] - 0.5) * k + n) % n, wy = Math.round(y + (warp2[y * n + x] - 0.5) * k + n) % n;
    const i = wy * n + wx;
    return { e: v.edge[i], pair: Math.min(v.id1[i], v.id2[i]) * 977 + Math.max(v.id1[i], v.id2[i]) };
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const a = at(big, x, y, 26), b = at(fine, x, y, 14), c = at(huge, x, y, 50);
    // not every edge is cracked, and each crack has its own strength
    const sa = hash2(a.pair, 3, 1), sb = hash2(b.pair, 5, 2), sc = hash2(c.pair, 7, 3);
    const wa = px(7) * 1.3, wb = px(19) * 0.9, wc = px(3) * 0.9;
    const la = sa > 0.3 ? Math.max(0, 1 - a.e / wa) * (0.45 + 0.55 * sa) : 0;
    const lb = sb > 0.55 ? Math.max(0, 1 - b.e / wb) * (0.3 + 0.5 * sb) : 0;
    const halo = sa > 0.3 ? Math.exp(-a.e / (wa * 9)) * (0.3 + 0.7 * sa) : 0;
    const lc = sc > 0.2 ? Math.max(0, 1 - c.e / wc) : 0;
    data[i] = Math.min(255, la * la * 255);
    data[i + 1] = Math.min(255, lb * 255);
    data[i + 2] = Math.min(255, halo * 255);
    data[i + 3] = Math.min(255, lc * 255);
  }
  return tex(data, n, aniso);
}

/**
 * Bubbles. R: flat round gas bubbles that freeze in stacks, G: sprays of tiny bubbles,
 * B: milky blotches of white ice, A: frost flowers and scratches on the surface.
 */
export function makeBubbles(aniso: number, n = 512): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  const f = new Float32Array(n * n * 4);
  const rnd = mulberry32(4242);
  const disc = (cx: number, cy: number, r: number, ch: number, amp: number, ring: boolean) => {
    const x0 = Math.floor(cx - r - 1), x1 = Math.ceil(cx + r + 1), y0 = Math.floor(cy - r - 1), y1 = Math.ceil(cy + r + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d >= 1) continue;
      // a bubble is brightest at its rim, with a soft fill
      const v = ring ? 0.35 + 0.65 * Math.pow(d, 3) : 1 - d * d;
      const edge = Math.min(1, (1 - d) * r * 0.9);
      const i = (((y % n) + n) % n * n + (((x % n) + n) % n)) * 4 + ch;
      f[i] = Math.max(f[i], v * edge * amp);
    }
  };
  // clusters of stacked bubbles
  for (let c = 0; c < 70; c++) {
    const cx = rnd() * n, cy = rnd() * n, count = 2 + Math.floor(rnd() * 9), spread = 10 + rnd() * 34;
    for (let k = 0; k < count; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * spread;
      disc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.6 + rnd() * rnd() * 6.5, 0, 0.45 + rnd() * 0.55, true);
    }
  }
  // tiny bubble sprays
  for (let c = 0; c < 90; c++) {
    const cx = rnd() * n, cy = rnd() * n, count = 6 + Math.floor(rnd() * 26), spread = 6 + rnd() * 26, dir = rnd() * Math.PI;
    for (let k = 0; k < count; k++) {
      const t = (rnd() - 0.5) * 2, s = (rnd() - 0.5) * 0.35;
      disc(cx + (Math.cos(dir) * t - Math.sin(dir) * s) * spread, cy + (Math.sin(dir) * t + Math.cos(dir) * s) * spread, 0.8 + rnd() * 1.5, 1, 0.5 + rnd() * 0.5, false);
    }
  }
  const milk = tileFbm(n, 5, 90, 5), frost = tileFbm(n, 24, 91, 3), scratch = tileNoise(n, 96, 92);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = Math.min(255, f[i * 4] * 255);
    data[i * 4 + 1] = Math.min(255, f[i * 4 + 1] * 255);
    data[i * 4 + 2] = Math.max(0, Math.min(255, (milk[i] - 0.52) * 5.5 * 255));
    data[i * 4 + 3] = Math.max(0, Math.min(255, ((frost[i] - 0.45) * 2.2 + (scratch[i] - 0.7) * 1.5) * 255));
  }
  return tex(data, n, aniso);
}

/** The floes of the break-up. R: distance to the floe's edge (0 at the edge, 1 deep inside), G and B: two random numbers per floe. */
export function makeFloes(aniso: number, n = 512): THREE.DataTexture {
  const data = new Uint8Array(n * n * 4);
  const v = voronoi(n, 6, 314, 0.95);
  const warp = tileFbm(n, 8, 60, 3), warp2 = tileFbm(n, 8, 61, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x + (warp[y * n + x] - 0.5) * 22 + n, fy = y + (warp2[y * n + x] - 0.5) * 22 + n;
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const xa = x0 % n, xb = (x0 + 1) % n, ya = y0 % n, yb = (y0 + 1) % n;
    // the distance to the floe's edge, read smoothly so the gaps open along clean lines
    const e = (v.edge[ya * n + xa] * (1 - tx) + v.edge[ya * n + xb] * tx) * (1 - ty) + (v.edge[yb * n + xa] * (1 - tx) + v.edge[yb * n + xb] * tx) * ty;
    const j = (ty < 0.5 ? ya : yb) * n + (tx < 0.5 ? xa : xb), i = (y * n + x) * 4;
    data[i] = Math.min(255, e * 2.6 * 255);
    data[i + 1] = hash2(v.id1[j], 1, 9) * 255;
    data[i + 2] = hash2(v.id1[j], 2, 9) * 255;
    data[i + 3] = 255;
  }
  return tex(data, n, aniso);
}
