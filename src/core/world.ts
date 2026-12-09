// The lake itself: what is frozen where, which cells are cut, where the snow still lies.
// Made from a seed, so every player of a co-op lake builds the same one; only the changes travel.
import { CELL, FINDS, GRID, LAKE_R, LOG_PAGE_ZONES, REFREEZE_S, SHIP, SHORE, SNOW_N, SNOW_SAVE_N, WORLD, ZONE_R } from './config';
import { fbm2, mulberry32 } from './rng';
import type { FrozenObject } from './types';

export const CUT_SOLID = 0, CUT_WATER = 1, CUT_YOUNG = 2, CUT_OPEN = 3; // OPEN: stays water (hull locks)

export interface HullLock { x: number; z: number; cell: number; done: boolean }

const HALF = WORLD / 2;

export class World {
  readonly seed: number;
  readonly objects: FrozenObject[] = [];
  /** Per ice cell: CUT_SOLID, CUT_WATER, CUT_YOUNG or CUT_OPEN. */
  readonly cut = new Uint8Array(GRID * GRID);
  /** Per ice cell: seconds until open water freezes over. */
  readonly cutT = new Float32Array(GRID * GRID);
  /** Snow depth per texel, 255 = deep, 0 = bare ice. Row 0 is z = -WORLD/2. */
  readonly snow = new Uint8Array(SNOW_N * SNOW_N);
  /** Set when the grid changed; the renderer uploads the texture and clears it. */
  snowDirty = true;
  cutDirty = true;
  readonly freed = new Set<number>();
  /** Finds whose snow has been swept off (they show on the map). Rebuilt from the snow after loading. */
  readonly seen = new Set<number>();
  readonly hull: HullLock[] = [];
  /** Sum of snow at the start and now, for "share swept". */
  snowStart = 1; snowNow = 1;

  private cellObjects = new Map<number, number[]>();
  private open: number[] = [];

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.makeSnow();
    this.makeHull();
    this.makeObjects();
  }

  // ---------- places ----------
  inLake(x: number, z: number, margin = 0): boolean { return x * x + z * z < (LAKE_R - margin) * (LAKE_R - margin); }

  /** 0 at the shore, 1 over the ship: how deep and old the ice is. Smooth, for drawing. */
  depth01(x: number, z: number): number {
    const r = Math.hypot(x, z) + (fbm2(x * 0.012 + 40, z * 0.012 - 7, this.seed, 3) - 0.5) * 60;
    return Math.min(1, Math.max(0, 1 - r / LAKE_R));
  }

  /** Depth zone 1 (shore) to 5 (around the ship); 0 outside the lake. */
  zoneAt(x: number, z: number): number {
    const r0 = Math.hypot(x, z);
    if (r0 >= LAKE_R) return 0;
    const r = r0 + (fbm2(x * 0.012 + 40, z * 0.012 - 7, this.seed, 3) - 0.5) * 60;
    for (let zone = 5; zone >= 2; zone--) if (r < ZONE_R[zone]) return zone;
    return 1;
  }

  cellAt(x: number, z: number): number {
    const cx = Math.floor((x + HALF) / CELL), cz = Math.floor((z + HALF) / CELL);
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return -1;
    return cz * GRID + cx;
  }
  cellX(i: number): number { return ((i % GRID) + 0.5) * CELL - HALF; }
  cellZ(i: number): number { return (Math.floor(i / GRID) + 0.5) * CELL - HALF; }

  /** Whether the skater would fall in here. */
  isWater(x: number, z: number): boolean {
    const i = this.cellAt(x, z);
    return i >= 0 && (this.cut[i] === CUT_WATER || this.cut[i] === CUT_OPEN);
  }

  objectsInCell(i: number): number[] { return this.cellObjects.get(i) ?? EMPTY; }

  /** The hull lock in this cell that is still frozen, or -1. */
  lockInCell(i: number): number {
    for (let k = 0; k < this.hull.length; k++) if (this.hull[k].cell === i && !this.hull[k].done) return k;
    return -1;
  }

  // ---------- snow ----------
  snowAt(x: number, z: number): number {
    const u = Math.floor(((x + HALF) / WORLD) * SNOW_N), v = Math.floor(((z + HALF) / WORLD) * SNOW_N);
    if (u < 0 || v < 0 || u >= SNOW_N || v >= SNOW_N) return 255;
    return this.snow[v * SNOW_N + u];
  }

  /**
   * Sweep the snow away around a point (soft edge). Returns the ids of finds that came into view.
   * `strength` 1 clears to bare ice in the middle; less leaves a dusting.
   */
  sweep(x: number, z: number, r: number, strength = 1): number[] {
    const s = SNOW_N / WORLD;
    const u0 = Math.max(0, Math.floor((x - r + HALF) * s)), u1 = Math.min(SNOW_N - 1, Math.ceil((x + r + HALF) * s));
    const v0 = Math.max(0, Math.floor((z - r + HALF) * s)), v1 = Math.min(SNOW_N - 1, Math.ceil((z + r + HALF) * s));
    let changed = false;
    for (let v = v0; v <= v1; v++) {
      const pz = (v + 0.5) / s - HALF;
      for (let u = u0; u <= u1; u++) {
        const px = (u + 0.5) / s - HALF;
        const d = Math.hypot(px - x, pz - z) / r;
        if (d >= 1) continue;
        // bare in the inner 60 %, rising to untouched at the rim
        const keep = d < 0.6 ? 0 : (d - 0.6) / 0.4;
        const target = Math.round(255 * Math.max(keep, 1 - strength));
        const i = v * SNOW_N + u;
        if (this.snow[i] > target) { this.snowNow -= this.snow[i] - target; this.snow[i] = target; changed = true; }
      }
    }
    if (!changed) return EMPTY;
    this.snowDirty = true;
    return this.lookForFinds(x, z, r);
  }

  private lookForFinds(x: number, z: number, r: number): number[] {
    let out: number[] | null = null;
    const c0x = Math.floor((x - r + HALF) / CELL), c1x = Math.floor((x + r + HALF) / CELL);
    const c0z = Math.floor((z - r + HALF) / CELL), c1z = Math.floor((z + r + HALF) / CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) continue;
      const list = this.cellObjects.get(cz * GRID + cx);
      if (!list) continue;
      for (const id of list) {
        if (this.seen.has(id) || this.freed.has(id)) continue;
        const o = this.objects[id];
        if (this.snowAt(o.x, o.z) < 90) { this.seen.add(id); (out ??= []).push(id); }
      }
    }
    return out ?? EMPTY;
  }

  /** Share of the lake's snow that is gone, 0 to 1. */
  sweptShare(): number { return 1 - this.snowNow / this.snowStart; }

  // ---------- cutting ----------
  /** Whether a block can be cut from this cell now. */
  canCut(i: number): boolean {
    if (i < 0 || this.cut[i] === CUT_WATER || this.cut[i] === CUT_OPEN) return false;
    return this.inLake(this.cellX(i), this.cellZ(i), 4);
  }

  /** Open a cell: it becomes water and freezes over later (or stays open). Clears its snow. */
  openCell(i: number, stayOpen = false): void {
    if (i < 0) return;
    this.cut[i] = stayOpen ? CUT_OPEN : CUT_WATER;
    this.cutT[i] = REFREEZE_S;
    if (!stayOpen) this.open.push(i);
    this.cutDirty = true;
    this.sweep(this.cellX(i), this.cellZ(i), CELL * 1.25);
  }

  /** Water freezes over with time. */
  tick(dt: number): void {
    for (let k = this.open.length - 1; k >= 0; k--) {
      const i = this.open[k];
      if (this.cut[i] !== CUT_WATER) { this.open[k] = this.open[this.open.length - 1]; this.open.pop(); continue; }
      if ((this.cutT[i] -= dt) <= 0) {
        this.cut[i] = CUT_YOUNG; this.cutDirty = true;
        this.open[k] = this.open[this.open.length - 1]; this.open.pop();
      }
    }
  }

  /** The whole lake breaks up (the ending): every cell that is left turns to open water. */
  openAll(): void { this.cut.fill(CUT_OPEN); this.open.length = 0; this.cutDirty = true; }

  // ---------- saving and sending ----------
  /** Cells that are not solid, run-length packed. */
  packCut(): string { return packRuns(this.cut, (v) => (v === CUT_WATER ? CUT_YOUNG : v)); }
  unpackCut(s: string): void {
    unpackRuns(s, this.cut);
    this.open.length = 0; this.cutDirty = true;
    for (const lock of this.hull) if (lock.done) this.cut[lock.cell] = CUT_OPEN;
  }

  /** The snow at half resolution, as "bare or not", run-length packed. */
  /** The snow at the saved resolution, in three levels: 0 swept, 1 thin, 2 full. */
  private snowLevels(): Uint8Array {
    const n = SNOW_SAVE_N, f = SNOW_N / n, small = new Uint8Array(n * n);
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      let sum = 0;
      for (let b = 0; b < f; b++) for (let a = 0; a < f; a++) sum += this.snow[(v * f + b) * SNOW_N + u * f + a];
      const avg = sum / (f * f);
      small[v * n + u] = avg < 64 ? 0 : avg < 160 ? 1 : 2;
    }
    return small;
  }
  packSnow(): string { return packRuns(this.snowLevels(), (v) => v); }
  unpackSnow(s: string): void {
    const n = SNOW_SAVE_N, f = SNOW_N / n, small = new Uint8Array(n * n);
    unpackRuns(s, small);
    const fresh = this.snowLevels();   // what untouched snow would have been saved as
    let now = 0;
    for (let v = 0; v < SNOW_N; v++) for (let u = 0; u < SNOW_N; u++) {
      // bilinear between the saved texels, so a loaded lake has soft snow edges again
      const fu = Math.min(n - 1.001, Math.max(0, (u + 0.5) / f - 0.5)), fv = Math.min(n - 1.001, Math.max(0, (v + 0.5) / f - 0.5));
      const iu = Math.floor(fu), iv = Math.floor(fv), tu = fu - iu, tv = fv - iv;
      const a = small[iv * n + iu], b = small[iv * n + iu + 1], c = small[(iv + 1) * n + iu], d = small[(iv + 1) * n + iu + 1];
      const val = ((a * (1 - tu) + b * tu) * (1 - tv) + (c * (1 - tu) + d * tu) * tv) * 127.5;
      const i = v * SNOW_N + u;
      const i0 = iv * n + iu;
      // where nothing was swept the snow stays exactly as the lake made it, so loading never counts as sweeping
      const untouched = a === fresh[i0] && b === fresh[i0 + 1] && c === fresh[i0 + n] && d === fresh[i0 + n + 1];
      if (!untouched) this.snow[i] = Math.min(this.snow[i], Math.round(val)); // never more snow than the lake started with
      now += this.snow[i];
    }
    this.snowNow = now; this.snowDirty = true;
    this.seen.clear();
    for (const o of this.objects) if (!this.freed.has(o.id) && this.snowAt(o.x, o.z) < 90) this.seen.add(o.id);
  }

  setFreed(ids: number[]): void { this.freed.clear(); for (const id of ids) this.freed.add(id); }
  setHull(done: number[]): void {
    for (const lock of this.hull) lock.done = false;
    for (const k of done) if (this.hull[k]) { this.hull[k].done = true; this.cut[this.hull[k].cell] = CUT_OPEN; }
    this.cutDirty = true;
  }

  // ---------- making the lake ----------
  private makeSnow(): void {
    const s = WORLD / SNOW_N;
    let sum = 0;
    for (let v = 0; v < SNOW_N; v++) for (let u = 0; u < SNOW_N; u++) {
      const x = (u + 0.5) * s - HALF, z = (v + 0.5) * s - HALF;
      // wind keeps streaks of ice bare: long patches along the wind, a few big ones
      const streak = fbm2(x * 0.006 + z * 0.002, z * 0.021 - x * 0.004, this.seed + 3, 4);
      const patch = fbm2(x * 0.004 + 11, z * 0.004 - 5, this.seed + 9, 3);
      let d = 255;
      const bare = Math.max((streak - 0.6) * 9, (patch - 0.66) * 12);
      if (bare > 0) d = Math.round(255 * Math.max(0, 1 - bare));
      // a swept yard in front of the cabin, and bare ice where the wind eddies over the ship
      const yard = Math.hypot(x - SHORE.x, z - (SHORE.z - 22));
      if (yard < 26) d = Math.min(d, Math.round(255 * Math.max(0, (yard - 16) / 10)));
      const ship = Math.hypot(x, z);
      if (ship < 30) d = Math.min(d, Math.round(255 * Math.max(0.15, (ship - 8) / 22)));
      if (x * x + z * z > (LAKE_R + 6) * (LAKE_R + 6)) d = 255;
      this.snow[v * SNOW_N + u] = d;
      sum += d;
    }
    this.snowStart = this.snowNow = Math.max(1, sum);
  }

  private makeHull(): void {
    const a = SHIP.length / 2 + 6, b = SHIP.beam / 2 + 6;
    const cos = Math.cos(SHIP.heading), sin = Math.sin(SHIP.heading);
    const used = new Set<number>();
    for (let k = 0; k < SHIP.locks * 3 && this.hull.length < SHIP.locks; k++) {
      const t = (k / SHIP.locks) * Math.PI * 2;
      const ring = k < SHIP.locks ? 1 : k < SHIP.locks * 2 ? 0.55 : 0.2; // outer ring first, then inwards
      const lx = Math.sin(t) * b * ring, lz = -Math.cos(t) * a * ring;
      const x = lx * cos - lz * sin, z = lx * sin + lz * cos;
      const cell = this.cellAt(x, z);
      if (cell < 0 || used.has(cell)) continue;
      used.add(cell);
      this.hull.push({ x: this.cellX(cell), z: this.cellZ(cell), cell, done: false });
    }
  }

  private makeObjects(): void {
    const rnd = mulberry32(this.seed ^ 0x9e3779b9);
    const taken = new Set<number>(this.hull.map((h) => h.cell));
    const place = (type: string, zone: number, size: number, page?: number) => {
      for (let tries = 0; tries < 400; tries++) {
        const ang = rnd() * Math.PI * 2;
        const rIn = zone === 5 ? 0 : ZONE_R[zone + 1] - 20, rOut = ZONE_R[zone] + 20;
        const r = Math.sqrt(rIn * rIn + rnd() * (rOut * rOut - rIn * rIn));
        const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
        if (this.zoneAt(x, z) !== zone || !this.inLake(x, z, 14)) continue;
        if (zone === 5 && this.overShip(x, z, 5)) continue;
        if (Math.hypot(x - SHORE.x, z - SHORE.z) < 26) continue;
        const cell = this.cellAt(x, z);
        if (cell < 0 || taken.has(cell)) continue;
        taken.add(cell);
        const id = this.objects.length;
        // keep it well inside its cell, so the cut that frees it is the one over it
        const ox = this.cellX(cell) + (rnd() - 0.5) * CELL * 0.3, oz = this.cellZ(cell) + (rnd() - 0.5) * CELL * 0.3;
        this.objects.push({
          id, type, x: ox, z: oz, depth: zone,
          depthM: 0.7 + zone * 0.75 + rnd() * 0.8 + size * 0.15,
          rot: rnd() * Math.PI * 2, tilt: (rnd() - 0.5) * 0.9, scale: 0.85 + rnd() * 0.3, page,
        });
        const list = this.cellObjects.get(cell);
        if (list) list.push(id); else this.cellObjects.set(cell, [id]);
        return;
      }
    };
    for (const f of FINDS) {
      if (f.id === 'logpage') continue;
      for (let n = 0; n < f.count; n++) place(f.id, f.depth, f.size);
    }
    LOG_PAGE_ZONES.forEach((zone, page) => place('logpage', zone, 0.7, page));
  }

  /** Whether a point lies over the ship's hull (plus a margin in metres). */
  overShip(x: number, z: number, margin = 0): boolean {
    const cos = Math.cos(-SHIP.heading), sin = Math.sin(-SHIP.heading);
    const lx = x * cos - z * sin, lz = x * sin + z * cos;
    const a = SHIP.length / 2 + margin, b = SHIP.beam / 2 + margin;
    return (lx * lx) / (b * b) + (lz * lz) / (a * a) < 1;
  }
}

const EMPTY: number[] = [];

// ---------- packing: runs of equal bytes as (value, length) varints, then base64 ----------
function packRuns(data: Uint8Array, map: (v: number) => number): string {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    const v = map(data[i]);
    let n = 1;
    while (i + n < data.length && map(data[i + n]) === v) n++;
    out.push(v);
    let len = n;
    while (len >= 0x80) { out.push((len & 0x7f) | 0x80); len >>>= 7; }
    out.push(len);
    i += n;
  }
  let bin = '';
  for (let k = 0; k < out.length; k += 0x8000) bin += String.fromCharCode(...out.slice(k, k + 0x8000));
  return btoa(bin);
}

function unpackRuns(s: string, into: Uint8Array): void {
  let bin: string;
  try { bin = atob(s); } catch { return; }
  let i = 0, p = 0;
  while (p < bin.length && i < into.length) {
    const v = bin.charCodeAt(p++);
    let len = 0, shift = 0, b: number;
    do { b = bin.charCodeAt(p++); len |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80 && p < bin.length);
    into.fill(v, i, Math.min(into.length, i + len));
    i += len;
  }
}
