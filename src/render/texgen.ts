// The pixels of the textures made at start-up (no files): noise, cracks, bubbles and the floes the lake breaks into.
// Plain data, no three.js, so a worker can make them while the game builds the lake (texwork.ts).
// Every picture is the same on every device and every start: only the speed of making them may change, never a pixel
// (tests/texgen.test.ts holds a fingerprint of each).
import { hash2, mulberry32 } from '../core/rng';

/** What the game asks for: a texture's kind and its size in pixels. */
export type TexKind = 'noise' | 'cracks' | 'bubbles' | 'floes';
export const TEX_SIZE: Record<TexKind, number> = { noise: 256, cracks: 1024, bubbles: 512, floes: 512 };

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Tileable value noise, 0 to 1, with `cells` lattice points per side. */
function tileNoise(n: number, cells: number, seed: number): Float32Array {
  const out = new Float32Array(n * n);
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = hash2(i % cells, Math.floor(i / cells), seed);
  // the lattice column and the blend along x are the same for every row
  const X0 = new Int32Array(n), X1 = new Int32Array(n), TX = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    const fx = (x / n) * cells, x0 = Math.floor(fx);
    X0[x] = x0; X1[x] = (x0 + 1) % cells; TX[x] = smooth(fx - x0);
  }
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cells, y0 = Math.floor(fy), ty = smooth(fy - y0), y1 = (y0 + 1) % cells;
    const r0 = y0 * cells, r1 = y1 * cells, row = y * n;
    for (let x = 0; x < n; x++) {
      const x0 = X0[x], x1 = X1[x], tx = TX[x];
      const a = lat[r0 + x0], b = lat[r0 + x1], c = lat[r1 + x0], d = lat[r1 + x1];
      out[row + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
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
export function noiseData(n = TEX_SIZE.noise): Uint8Array {
  const r = tileFbm(n, 4, 1, 5), g = tileFbm(n, 8, 2, 4), b = tileFbm(n, 3, 3, 6);
  const rnd = mulberry32(77);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255; data[i * 4 + 2] = b[i] * 255; data[i * 4 + 3] = rnd() * 255;
  }
  return data;
}

/**
 * For every pixel of a tileable Voronoi diagram: distance to the nearest edge (in cells) and the two nearest sites.
 * Each pixel looks at the sites of the 5 x 5 cells round its own, as it always did. Sites that cannot be one of the
 * two nearest for any pixel of a cell are left out for that cell, which changes no result, only the time it takes.
 */
function voronoi(n: number, cells: number, seed: number, jitter = 0.9) {
  const SX = new Float64Array(cells * cells), SY = new Float64Array(cells * cells);
  for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    SX[cy * cells + cx] = cx + 0.5 + (hash2(cx, cy, seed) - 0.5) * jitter;
    SY[cy * cells + cx] = cy + 0.5 + (hash2(cx, cy, seed + 1) - 0.5) * jitter;
  }
  const edge = new Float32Array(n * n), id1 = new Uint16Array(n * n), id2 = new Uint16Array(n * n), f1a = new Float32Array(n * n);
  // the sites round the current cell, already moved to sit next to it (the picture repeats)
  const KX = new Float64Array(25), KY = new Float64Array(25), KI = new Int32Array(25), LO = new Float64Array(25), HI = new Float64Array(25);
  const sx25 = new Float64Array(25), sy25 = new Float64Array(25), id25 = new Int32Array(25);
  let m = 0, lastGX = -1, lastGY = -1;
  for (let y = 0; y < n; y++) {
    const py = ((y + 0.5) / n) * cells, gy = Math.floor(py);
    for (let x = 0; x < n; x++) {
      const px = ((x + 0.5) / n) * cells, gx = Math.floor(px);
      if (gx !== lastGX || gy !== lastGY) {
        lastGX = gx; lastGY = gy;
        // nearest and farthest each site can be from this cell's square: a site nearer than the second-nearest
        // "farthest" is all that can win anywhere in the cell
        let k = 0, u1 = Infinity, u2 = Infinity;
        for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) {
          const cx = (gx + ox + cells) % cells, cy = (gy + oy + cells) % cells;
          const s = cy * cells + cx, sx = SX[s] + (gx + ox - cx), sy = SY[s] + (gy + oy - cy);
          KX[k] = sx; KY[k] = sy; KI[k] = s;
          const nx = sx < gx ? gx - sx : sx > gx + 1 ? sx - gx - 1 : 0, ny = sy < gy ? gy - sy : sy > gy + 1 ? sy - gy - 1 : 0;
          const fx = Math.max(Math.abs(sx - gx), Math.abs(sx - gx - 1)), fy = Math.max(Math.abs(sy - gy), Math.abs(sy - gy - 1));
          LO[k] = nx * nx + ny * ny; HI[k] = fx * fx + fy * fy;
          if (HI[k] < u1) { u2 = u1; u1 = HI[k]; } else if (HI[k] < u2) u2 = HI[k];
          k++;
        }
        const lim = u2 * 1.000001 + 1e-9;
        m = 0;
        for (let j = 0; j < 25; j++) if (LO[j] <= lim) { sx25[m] = KX[j]; sy25[m] = KY[j]; id25[m] = KI[j]; m++; }
      }
      let d1 = 1e9, d2 = 1e9, a = 0, b = 0, ax = 0, ay = 0, bx = 0, by = 0;
      for (let k = 0; k < m; k++) {
        const sx = sx25[k], sy = sy25[k];
        const d = (sx - px) * (sx - px) + (sy - py) * (sy - py);
        if (d < d1) { d2 = d1; b = a; bx = ax; by = ay; d1 = d; a = id25[k]; ax = sx; ay = sy; }
        else if (d < d2) { d2 = d; b = id25[k]; bx = sx; by = sy; }
      }
      // true distance to the edge between the two nearest sites
      const mx = (ax + bx) / 2 - px, my = (ay + by) / 2 - py;
      const ex = bx - ax, ey = by - ay, el = Math.hypot(ex, ey) || 1;
      const i = y * n + x;
      edge[i] = Math.abs(mx * ex + my * ey) / el;
      id1[i] = a; id2[i] = b; f1a[i] = Math.sqrt(d1);
    }
  }
  return { edge, id1, id2, f1: f1a };
}

/**
 * Cracks. R: main fracture lines (sharp), G: hairline cracks, B: soft halo around the main lines
 * (the milky sheet of a crack seen from the side), A: large pressure cracks for the far view.
 */
export function cracksData(n = TEX_SIZE.cracks): Uint8Array {
  const data = new Uint8Array(n * n * 4);
  const big = voronoi(n, 7, 11), fine = voronoi(n, 19, 23), huge = voronoi(n, 3, 5, 1);
  const warp = tileFbm(n, 6, 40, 4), warp2 = tileFbm(n, 6, 41, 4);
  const px = (cellsPerSide: number) => cellsPerSide / n; // one pixel in cell units
  const wa = px(7) * 1.3, wb = px(19) * 0.9, wc = px(3) * 0.9;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, w1 = warp[y * n + x], w2 = warp2[y * n + x];
    // warp the lookup so the lines wander instead of running straight
    const ia = (Math.round(y + (w2 - 0.5) * 26 + n) % n) * n + (Math.round(x + (w1 - 0.5) * 26 + n) % n);
    const ib = (Math.round(y + (w2 - 0.5) * 14 + n) % n) * n + (Math.round(x + (w1 - 0.5) * 14 + n) % n);
    const ic = (Math.round(y + (w2 - 0.5) * 50 + n) % n) * n + (Math.round(x + (w1 - 0.5) * 50 + n) % n);
    const ea = big.edge[ia], eb = fine.edge[ib], ec = huge.edge[ic];
    const pa = Math.min(big.id1[ia], big.id2[ia]) * 977 + Math.max(big.id1[ia], big.id2[ia]);
    const pb = Math.min(fine.id1[ib], fine.id2[ib]) * 977 + Math.max(fine.id1[ib], fine.id2[ib]);
    const pc = Math.min(huge.id1[ic], huge.id2[ic]) * 977 + Math.max(huge.id1[ic], huge.id2[ic]);
    // not every edge is cracked, and each crack has its own strength
    const sa = hash2(pa, 3, 1), sb = hash2(pb, 5, 2), sc = hash2(pc, 7, 3);
    const la = sa > 0.3 ? Math.max(0, 1 - ea / wa) * (0.45 + 0.55 * sa) : 0;
    const lb = sb > 0.55 ? Math.max(0, 1 - eb / wb) * (0.3 + 0.5 * sb) : 0;
    const halo = sa > 0.3 ? Math.exp(-ea / (wa * 9)) * (0.3 + 0.7 * sa) : 0;
    const lc = sc > 0.2 ? Math.max(0, 1 - ec / wc) : 0;
    data[i] = Math.min(255, la * la * 255);
    data[i + 1] = Math.min(255, lb * 255);
    data[i + 2] = Math.min(255, halo * 255);
    data[i + 3] = Math.min(255, lc * 255);
  }
  return data;
}

/**
 * Bubbles. R: flat round gas bubbles that freeze in stacks, G: sprays of tiny bubbles,
 * B: milky blotches of white ice, A: frost flowers and scratches on the surface.
 */
export function bubblesData(n = TEX_SIZE.bubbles): Uint8Array {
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
  return data;
}

/** The floes of the break-up. R: distance to the floe's edge (0 at the edge, 1 deep inside), G and B: two random numbers per floe. */
export function floesData(n = TEX_SIZE.floes): Uint8Array {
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
  return data;
}

/** One texture's pixels. */
export function texData(kind: TexKind, n = TEX_SIZE[kind]): Uint8Array {
  return kind === 'noise' ? noiseData(n) : kind === 'cracks' ? cracksData(n) : kind === 'bubbles' ? bubblesData(n) : floesData(n);
}
