import { describe, expect, it } from 'vitest';
import { CELL, FINDS, GRID, LOG_PAGE_ZONES, SHIP, SNOW_N } from '../src/core/config';
import { LAKE_IDS, LAKES, findsOf } from '../src/core/lakes';
import { CUT_OPEN, CUT_SOLID, CUT_WATER, CUT_YOUNG, World, starterSpot } from '../src/core/world';

describe('world', () => {
  const w = new World(12345);

  it('is the same lake for the same seed', () => {
    const w2 = new World(12345);
    expect(w2.objects).toEqual(w.objects);
    expect(w2.hull).toEqual(w.hull);
    expect(Buffer.from(w2.snow).equals(Buffer.from(w.snow))).toBe(true);
    const other = new World(999);
    expect(other.objects[0]).not.toEqual(w.objects[0]);
  });

  it('puts every find in its zone, in its own cell, on the lake', () => {
    const wanted = findsOf('home').reduce((n, f) => n + f.count, 0) + 6;
    expect(w.objects.length).toBeGreaterThan(wanted * 0.97);
    const cells = new Set<number>();
    for (const o of w.objects) {
      const def = FINDS.find((f) => f.id === o.type)!;
      expect(def.lake ?? 'home').toBe('home');
      const zone = o.type === 'logpage' ? LOG_PAGE_ZONES[o.page!] : def.depth;
      expect(o.depth).toBe(zone);
      // it was placed by its zone at the drawn point, then moved to its cell: allow the neighbouring zone at a border
      expect(Math.abs(w.zoneAt(o.x, o.z) - zone)).toBeLessThanOrEqual(1);
      expect(w.inLake(o.x, o.z, 8)).toBe(true);
      const cell = w.cellAt(o.x, o.z);
      expect(cells.has(cell)).toBe(false);
      cells.add(cell);
      expect(w.objectsInCell(cell)).toContain(o.id);
      expect(w.lockInCell(cell)).toBe(-1);
    }
    expect(w.objects.filter((o) => o.type === 'logpage').map((o) => o.page).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('lays the first trip\'s three finds under snow, a short skate from the start, after all the others', () => {
    expect(w.starter.length).toBe(3);
    const at = starterSpot(), sp = LAKES.home.spawn;
    for (const id of w.starter) {
      const o = w.objects[id];
      expect(id).toBeGreaterThan(w.objects.length - 4);
      expect(o.depth).toBe(1);
      expect(Math.hypot(o.x - at.x, o.z - at.z)).toBeLessThan(14);
      expect(Math.hypot(o.x - sp.x, o.z - sp.z)).toBeLessThan(60);
      expect(w.snowAt(o.x, o.z)).toBeGreaterThan(200);
    }
    expect(new World(5, 'tarn').starter).toEqual([]);
  });

  it('makes each kind of lake with its own finds, depths and middle', () => {
    for (const id of LAKE_IDS) {
      const L = LAKES[id], lw = new World(321, id);
      expect(lw.kind).toBe(id);
      expect(lw.hull.length).toBe(L.centre.locks);
      const kinds = new Set(findsOf(id).map((f) => f.id));
      const wanted = findsOf(id).reduce((n, f) => n + f.count, 0);
      expect(lw.objects.filter((o) => o.type !== 'logpage' && !lw.starter.includes(o.id)).length).toBeGreaterThan(wanted * 0.97);
      for (const o of lw.objects) {
        if (o.type !== 'logpage') expect(kinds.has(o.type)).toBe(true);
        expect(lw.inLake(o.x, o.z, 8)).toBe(true);
        expect(lw.zoneAt(o.x, o.z)).toBeGreaterThanOrEqual(L.minZone);
        expect(lw.springAt(o.x, o.z)).toBe(-1);
      }
      expect(lw.objects.filter((o) => o.type === 'logpage').length).toBe(6);
      expect(lw.zoneAt(L.shore.x, L.shore.z - 10)).toBe(L.minZone);
      expect(lw.zoneAt(0, 0)).toBe(5);
      expect(lw.zoneAt(L.r + 1, 0)).toBe(0);
    }
  });

  it('gives the mountain lake springs of thin ice and the bay leads that drift', () => {
    const t = new World(8, 'tarn'), b = new World(8, 'bay');
    expect(t.springs.length).toBeGreaterThanOrEqual(6);
    expect(t.leads.length).toBe(0);
    for (const s of t.springs) expect(t.snowAt(s.x, s.z)).toBeLessThan(60);
    expect(b.leads.length).toBeGreaterThanOrEqual(3);
    const l = b.leads[0];
    b.leadT = 0.1;
    const n = b.leadNow(l, 0.1);
    const mx = (n.ax + n.bx) / 2, mz = (n.az + n.bz) / 2;
    expect(b.isWater(mx, mz)).toBe(true);
    expect(b.canCut(b.cellAt(mx, mz))).toBe(false);
    // it moves: half a day later the same spot is (almost always) somewhere else
    const later = b.leadNow(l, 0.6);
    expect(Math.hypot((later.ax + later.bx) / 2 - mx, (later.az + later.bz) / 2 - mz)).toBeGreaterThan(5);
    // never near the cabin
    for (let k = 0; k < 24; k++) { b.leadT = k / 24; expect(b.isWater(LAKES.bay.shore.x, LAKES.bay.shore.z - 30)).toBe(false); }
  });

  it('has all hull locks, each in its own cell around the ship', () => {
    expect(w.hull.length).toBe(SHIP.locks);
    expect(new Set(w.hull.map((h) => h.cell)).size).toBe(SHIP.locks);
    for (const h of w.hull) expect(Math.hypot(h.x, h.z)).toBeLessThan(SHIP.length / 2 + 12);
  });

  it('packs and unpacks the cut cells', () => {
    const a = new World(7);
    const cells = [a.cellAt(10, 300), a.cellAt(13, 300), a.cellAt(-200, 50), a.cellAt(0, 380)];
    for (const c of cells) a.openCell(c);
    a.cut[a.cellAt(50, 50)] = CUT_YOUNG;
    a.setHull([0, 5]);
    const packed = a.packCut();
    expect(packed.length).toBeLessThan(400);
    const b = new World(7);
    b.setHull([0, 5]);
    b.unpackCut(packed);
    // open water is saved as young ice: it has frozen over by the time the game is opened again
    for (const c of cells) expect(b.cut[c]).toBe(CUT_YOUNG);
    expect(b.cut[b.cellAt(50, 50)]).toBe(CUT_YOUNG);
    expect(b.cut[b.hull[0].cell]).toBe(CUT_OPEN);
    expect(b.cut[b.hull[5].cell]).toBe(CUT_OPEN);
    expect(b.cut[b.cellAt(100, 100)]).toBe(CUT_SOLID);
    let diff = 0;
    for (let i = 0; i < GRID * GRID; i++) if ((a.cut[i] === CUT_WATER ? CUT_YOUNG : a.cut[i]) !== b.cut[i]) diff++;
    expect(diff).toBe(0);
  });

  it('packs and unpacks the snow, within what half resolution loses', () => {
    const a = new World(7);
    for (let x = -150; x <= 150; x += 2) a.sweep(x, 200 + Math.sin(x / 20) * 30, 6);
    a.sweep(-100, -100, 30);
    const packed = a.packSnow();
    expect(packed.length).toBeLessThan(40000);
    const b = new World(7);
    b.unpackSnow(packed);
    let err = 0, big = 0;
    for (let i = 0; i < SNOW_N * SNOW_N; i++) { const d = Math.abs(a.snow[i] - b.snow[i]); err += d; if (d > 130) big++; }
    expect(err / (SNOW_N * SNOW_N)).toBeLessThan(12);      // mean error under 5 % of full snow
    expect(big / (SNOW_N * SNOW_N)).toBeLessThan(0.01);    // only edge texels are far off
    expect(Math.abs(a.sweptShare() - b.sweptShare())).toBeLessThan(0.02);
    expect(b.snowAt(-100, -100)).toBeLessThan(30);
    expect(b.snowAt(0, 200)).toBeLessThan(60);
  });

  it('shows finds when the snow above them is swept', () => {
    const a = new World(7);
    const o = a.objects.find((f) => a.snowAt(f.x, f.z) > 200)!;
    expect(a.seen.has(o.id)).toBe(false);
    const seen = a.sweep(o.x + 0.5, o.z, 4);
    expect(seen).toContain(o.id);
    expect(a.seen.has(o.id)).toBe(true);
    expect(a.sweep(o.x + 0.5, o.z, 4)).toEqual([]);
    expect(a.sweptShare()).toBeGreaterThan(0);
  });

  it('opens cells and lets them freeze over', () => {
    const a = new World(7);
    const c = a.cellAt(30, 300);
    expect(a.canCut(c)).toBe(true);
    a.openCell(c);
    expect(a.isWater(a.cellX(c), a.cellZ(c))).toBe(true);
    expect(a.canCut(c)).toBe(false);
    for (let t = 0; t < 80; t++) a.tick(1);
    expect(a.cut[c]).toBe(CUT_YOUNG);
    expect(a.canCut(c)).toBe(true);
    expect(a.cellAt(a.cellX(c) + CELL * 0.4, a.cellZ(c))).toBe(c);
  });
});

describe('the snow a lake starts with', () => {
  // made faster in 2.0.2 (nothing is worked out beyond the shore); these fingerprints were taken from the 2.0.1 code,
  // and every player of a co-op lake must build the same snow
  const fnv = (a: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
  it('is the same as before on every lake', () => {
    expect([fnv(new World(1234, 'home').snow), new World(1234, 'home').snowStart]).toEqual(['f2411f29', 60020694]);
    expect([fnv(new World(987654321, 'tarn').snow), new World(987654321, 'tarn').snowStart]).toEqual(['4da73f2b', 11864928]);
    expect([fnv(new World(1234, 'bay').snow), new World(1234, 'bay').snowStart]).toEqual(['5f4f2c42', 45442255]);
  });
});
