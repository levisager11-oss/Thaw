// The lake itself: what is frozen where, which cells are cut, where the snow still lies.
// Made from a seed and the kind of lake (lakes.ts), so every player of a co-op lake builds the same one;
// only the changes travel.
import { CELL, GRID, SNOW_N, SNOW_SAVE_N, WORLD } from './config';
import { findsOf, lakeOf, type LakeDef, type LakeId } from './lakes';
import { fbm2, mulberry32 } from './rng';
import type { FrozenObject } from './types';

export const CUT_SOLID = 0, CUT_WATER = 1, CUT_YOUNG = 2, CUT_OPEN = 3; // OPEN: stays water (hull locks)

export interface HullLock { x: number; z: number; cell: number; done: boolean }
/** A warm spring under the mountain lake: the ice over it is thin and gives way under a skater who stops. */
export interface Spring { x: number; z: number; r: number }
/** A lead in the bay: a long crack of open water that drifts and opens and closes with the time of day. */
export interface Lead { x: number; z: number; ang: number; half: number; w: number; drift: number; ph: number; ph2: number }
/** Where a lead is at one moment: from (ax, az) to (bx, bz), w metres wide in the middle. */
export interface LeadNow { ax: number; az: number; bx: number; bz: number; w: number }

/** The three finds of the guided first trip, a short skate north of where a new game starts (the great lake only). */
const STARTER = [{ type: 'lantern', dx: -5, dz: -31 }, { type: 'bottle', dx: 4, dz: -27 }, { type: 'fish', dx: -1, dz: -22 }];

const HALF = WORLD / 2;

export class World {
  readonly seed: number;
  /** Which lake this is: its size, depths, finds and dangers. */
  readonly def: LakeDef;
  readonly objects: FrozenObject[] = [];
  /** Ids of the guided first trip's finds (empty on the other lakes). */
  readonly starter: number[] = [];
  readonly springs: Spring[] = [];
  readonly leads: Lead[] = [];
  /** The lake's clock (0 to 1, a day), which moves the leads. The sim keeps it up to date. */
  leadT = 0;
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

  constructor(seed: number, kind: LakeId = 'home') {
    this.seed = seed >>> 0;
    this.def = lakeOf(kind);
    if (this.def.danger === 'gusts') this.makeSprings();
    if (this.def.danger === 'leads') this.makeLeads();
    this.makeSnow();
    this.makeHull();
    this.makeObjects();
  }

  get kind(): LakeId { return this.def.id; }

  // ---------- places ----------
  inLake(x: number, z: number, margin = 0): boolean { const R = this.def.r - margin; return x * x + z * z < R * R; }

  /** 0 at the shore, 1 over the ship: how deep and old the ice is. Smooth, for drawing. */
  depth01(x: number, z: number): number {
    const R = this.def.r;
    const r = Math.hypot(x, z) + (fbm2(x * 0.012 + 40, z * 0.012 - 7, this.seed, 3) - 0.5) * 60 * (R / 420);
    // a deep lake is never milky, not even at its shore
    const shallow = (this.def.minZone - 1) * 0.22;
    return Math.min(1, Math.max(0, shallow + (1 - shallow) * (1 - r / R)));
  }

  /** Depth zone 1 (shore) to 5 (around the ship); 0 outside the lake. */
  zoneAt(x: number, z: number): number {
    const r0 = Math.hypot(x, z), R = this.def.r, zr = this.def.zoneR;
    if (r0 >= R) return 0;
    const r = r0 + (fbm2(x * 0.012 + 40, z * 0.012 - 7, this.seed, 3) - 0.5) * 60 * (R / 420);
    for (let zone = 5; zone >= 2; zone--) if (r < zr[zone]) return zone;
    return Math.max(1, this.def.minZone);
  }

  /** The spring under this point, or -1. */
  springAt(x: number, z: number, margin = 0): number {
    for (let k = 0; k < this.springs.length; k++) {
      const s = this.springs[k];
      if ((x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + margin) ** 2) return k;
    }
    return -1;
  }

  /** Where a lead is at the lake's clock t. */
  leadNow(l: Lead, t: number, out: LeadNow = { ax: 0, az: 0, bx: 0, bz: 0, w: 0 }): LeadNow {
    const A = Math.PI * 2;
    const ang = l.ang + 0.12 * Math.sin(A * t + l.ph2);
    const off = Math.sin(A * t + l.ph) * l.drift;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const cx = l.x - dz * off, cz = l.z + dx * off;
    out.ax = cx - dx * l.half; out.az = cz - dz * l.half;
    out.bx = cx + dx * l.half; out.bz = cz + dz * l.half;
    out.w = l.w * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(A * 2 * t + l.ph2)));
    return out;
  }

  private leadTmp: LeadNow = { ax: 0, az: 0, bx: 0, bz: 0, w: 0 };
  /** Whether a point is in the open water of a lead right now. */
  inLead(x: number, z: number): boolean {
    for (const l of this.leads) {
      if (Math.abs(x - l.x) > l.half + l.drift + 8 || Math.abs(z - l.z) > l.half + l.drift + 8) continue;
      const n = this.leadNow(l, this.leadT, this.leadTmp);
      const bx = n.bx - n.ax, bz = n.bz - n.az, len2 = bx * bx + bz * bz;
      const h = ((x - n.ax) * bx + (z - n.az) * bz) / len2;
      if (h < 0 || h > 1) continue;
      const px = n.ax + bx * h - x, pz = n.az + bz * h - z;
      const e = 2 * h - 1;
      const half = (n.w / 2) * (1 - e * e * e * e);   // pointed at both ends
      if (px * px + pz * pz < half * half) return true;
    }
    return false;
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
    if (i >= 0 && (this.cut[i] === CUT_WATER || this.cut[i] === CUT_OPEN)) return true;
    return this.leads.length > 0 && this.inLead(x, z);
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
        if (this.snow[i] > target) { if (this.counts(px, pz)) this.snowNow -= this.snow[i] - target; this.snow[i] = target; changed = true; }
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
  sweptShare(): number { return Math.min(1, Math.max(0, 1 - this.snowNow / this.snowStart)); }

  /** Whether a snow texel counts for "share swept": on the great lake all of them (as always), elsewhere only the lake's. */
  private counts(x: number, z: number): boolean {
    if (this.def.id === 'home') return true;
    const R = this.def.r + 6;
    return x * x + z * z <= R * R;
  }

  // ---------- cutting ----------
  /** Whether a block can be cut from this cell now. */
  canCut(i: number): boolean {
    if (i < 0 || this.cut[i] === CUT_WATER || this.cut[i] === CUT_OPEN) return false;
    const x = this.cellX(i), z = this.cellZ(i);
    return this.inLake(x, z, 4) && !(this.leads.length > 0 && this.inLead(x, z));
  }

  /** Open a cell: it becomes water and freezes over later (or stays open). Clears its snow. */
  openCell(i: number, stayOpen = false): void {
    if (i < 0) return;
    this.cut[i] = stayOpen ? CUT_OPEN : CUT_WATER;
    this.cutT[i] = this.def.refreezeS;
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
    const tex = WORLD / SNOW_N;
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
      if (this.counts((u + 0.5) * tex - HALF, (v + 0.5) * tex - HALF)) now += this.snow[i];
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
    const s = WORLD / SNOW_N, D = this.def, R = D.r, shore = D.shore;
    const shift = (D.bare - 1) * 0.075;   // a windier lake keeps more of its ice bare
    const ctrR = D.centre.model === 'ship' ? Math.max(16, D.centre.length / 2) : Math.max(D.centre.length, D.centre.beam) / 2 + 13;
    const st = this.def.id === 'home' ? starterSpot() : null;
    let sum = 0;
    for (let v = 0; v < SNOW_N; v++) for (let u = 0; u < SNOW_N; u++) {
      const x = (u + 0.5) * s - HALF, z = (v + 0.5) * s - HALF;
      // beyond the lake the snow is deep whatever the wind does: no need to work it out
      if (x * x + z * z > (R + 6) * (R + 6)) {
        this.snow[v * SNOW_N + u] = 255;
        if (this.counts(x, z)) sum += 255;
        continue;
      }
      // wind keeps streaks of ice bare: long patches along the wind, a few big ones
      const streak = fbm2(x * 0.006 + z * 0.002, z * 0.021 - x * 0.004, this.seed + 3, 4);
      const patch = fbm2(x * 0.004 + 11, z * 0.004 - 5, this.seed + 9, 3);
      let d = 255;
      const bare = Math.max((streak - 0.6 + shift) * 9, (patch - 0.66 + shift) * 12);
      if (bare > 0) d = Math.round(255 * Math.max(0, 1 - bare));
      // the first trip's finds lie under a good drift of snow, so sweeping it away shows them
      if (st) { const ds = Math.hypot(x - st.x, z - st.z); if (ds < 13) d = Math.max(d, Math.round(255 * Math.min(1, (13 - ds) / 5))); }
      // a swept yard in front of the cabin, and bare ice where the wind eddies over the ship
      const yard = Math.hypot(x - shore.x, z - (shore.z - 22));
      if (yard < 26) d = Math.min(d, Math.round(255 * Math.max(0, (yard - 16) / 10)));
      const ship = Math.hypot(x, z);
      if (ship < ctrR) d = Math.min(d, Math.round(255 * Math.max(D.centre.model === 'ship' ? 0.15 : 0.04, (ship - ctrR * 0.27) / (ctrR * 0.73))));
      // warm springs keep the snow off the thin ice over them
      for (const sp of this.springs) {
        const ds = Math.hypot(x - sp.x, z - sp.z);
        if (ds < sp.r + 3) d = Math.min(d, Math.round(255 * Math.max(0, (ds - sp.r + 1) / 4)));
      }
      this.snow[v * SNOW_N + u] = d;
      if (this.counts(x, z)) sum += d;
    }
    this.snowStart = this.snowNow = Math.max(1, sum);
  }

  private makeSprings(): void {
    const rnd = mulberry32(this.seed ^ 0x51a7e5), D = this.def;
    for (let tries = 0; tries < 400 && this.springs.length < 9; tries++) {
      const a = rnd() * Math.PI * 2, r = 62 + rnd() * (D.r - 105);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, rad = 5 + rnd() * 3.5;
      if (Math.hypot(x - D.shore.x, z - D.shore.z) < 60) continue;
      if (this.springs.some((o) => Math.hypot(o.x - x, o.z - z) < 34)) continue;
      this.springs.push({ x, z, r: rad });
    }
  }

  private makeLeads(): void {
    const rnd = mulberry32(this.seed ^ 0x1ead5), D = this.def;
    const tmp: LeadNow = { ax: 0, az: 0, bx: 0, bz: 0, w: 0 };
    for (let tries = 0; tries < 300 && this.leads.length < 4; tries++) {
      const a = rnd() * Math.PI * 2, r = 150 + rnd() * 150;
      const l: Lead = {
        x: Math.cos(a) * r, z: Math.sin(a) * r, ang: rnd() * Math.PI, half: 45 + rnd() * 40,
        w: 2.6 + rnd() * 1.8, drift: 14 + rnd() * 10, ph: rnd() * 6.28, ph2: rnd() * 6.28,
      };
      // never near the cabin, the middle, the shore or another lead, at any time of day
      let ok = true;
      for (let k = 0; k < 12 && ok; k++) {
        const n = this.leadNow(l, k / 12, tmp);
        for (const [x, z] of [[n.ax, n.az], [n.bx, n.bz], [(n.ax + n.bx) / 2, (n.az + n.bz) / 2]]) {
          if (Math.hypot(x, z) > D.r - 30 || Math.hypot(x - D.shore.x, z - D.shore.z) < 110 || Math.hypot(x, z) < D.centre.length / 2 + 40) ok = false;
        }
      }
      if (ok && this.leads.some((o) => Math.hypot(o.x - l.x, o.z - l.z) < o.half + l.half + 30)) ok = false;
      if (ok) this.leads.push(l);
    }
  }

  private makeHull(): void {
    const C = this.def.centre;
    const a = C.length / 2 + 6, b = C.beam / 2 + 6;
    const cos = Math.cos(C.heading), sin = Math.sin(C.heading);
    const used = new Set<number>();
    for (let k = 0; k < C.locks * 3 && this.hull.length < C.locks; k++) {
      const t = (k / C.locks) * Math.PI * 2;
      const ring = k < C.locks ? 1 : k < C.locks * 2 ? 0.55 : 0.2; // outer ring first, then inwards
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
    const D = this.def, ZR = D.zoneR;
    const place = (type: string, zone: number, size: number, page?: number) => {
      zone = Math.max(zone, D.minZone);
      for (let tries = 0; tries < 400; tries++) {
        const ang = rnd() * Math.PI * 2;
        const rIn = zone === 5 ? 0 : ZR[zone + 1] - 20, rOut = ZR[zone] + 20;
        const r = Math.sqrt(rIn * rIn + rnd() * (rOut * rOut - rIn * rIn));
        const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
        if (this.zoneAt(x, z) !== zone || !this.inLake(x, z, 14)) continue;
        if (zone === 5 && this.overShip(x, z, 5)) continue;
        if (Math.hypot(x - D.shore.x, z - D.shore.z) < 26) continue;
        if (this.springs.length && this.springAt(x, z, 4) >= 0) continue;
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
    for (const f of findsOf(D.id)) {
      for (let n = 0; n < f.count; n++) place(f.id, f.depth, f.size);
    }
    D.pageZones.forEach((zone, page) => place('logpage', zone, 0.7, page));
    if (D.id === 'home') this.placeStarter(taken);
  }

  /**
   * The first trip's three finds: shallow, close together, a short skate from where a new game starts.
   * They come after everything else, so the ids of all other finds stay what they were in older saves.
   */
  private placeStarter(taken: Set<number>): void {
    const sp = this.def.spawn;
    STARTER.forEach((s, k) => {
      for (let ring = 0; ring < 9; ring++) {
        for (let step = 0; step < Math.max(1, ring * 6); step++) {
          const a = (step / Math.max(1, ring * 6)) * Math.PI * 2;
          const x = sp.x + s.dx + Math.cos(a) * ring * CELL, z = sp.z + s.dz + Math.sin(a) * ring * CELL;
          const cell = this.cellAt(x, z);
          if (cell < 0 || taken.has(cell) || this.zoneAt(x, z) !== 1) continue;
          taken.add(cell);
          const id = this.objects.length;
          this.objects.push({ id, type: s.type, x: this.cellX(cell), z: this.cellZ(cell), depth: 1, depthM: 1.15 + k * 0.1, rot: 0.6 + k * 2.1, tilt: 0.1, scale: 1 });
          this.cellObjects.set(cell, [...(this.cellObjects.get(cell) ?? []), id]);
          this.starter.push(id);
          return;
        }
      }
    });
  }

  /** Whether a point lies over the ship's hull (or whatever lies in the middle), plus a margin in metres. */
  overShip(x: number, z: number, margin = 0): boolean {
    const C = this.def.centre;
    const cos = Math.cos(-C.heading), sin = Math.sin(-C.heading);
    const lx = x * cos - z * sin, lz = x * sin + z * cos;
    const a = C.length / 2 + margin, b = C.beam / 2 + margin;
    return (lx * lx) / (b * b) + (lz * lz) / (a * a) < 1;
  }
}

const EMPTY: number[] = [];

/** Where the first trip's finds lie (their middle), on the great lake. */
export function starterSpot(): { x: number; z: number } {
  const sp = lakeOf('home').spawn;
  let x = 0, z = 0;
  for (const s of STARTER) { x += s.dx; z += s.dz; }
  return { x: sp.x + x / STARTER.length, z: sp.z + z / STARTER.length };
}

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
