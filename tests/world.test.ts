import { describe, expect, it } from 'vitest';
import { CELL, FINDS, GRID, LOG_PAGE_ZONES, SHIP, SNOW_N } from '../src/core/config';
import { CUT_OPEN, CUT_SOLID, CUT_WATER, CUT_YOUNG, World } from '../src/core/world';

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
    const wanted = FINDS.reduce((n, f) => n + f.count, 0);
    expect(w.objects.length).toBeGreaterThan(wanted * 0.97);
    const cells = new Set<number>();
    for (const o of w.objects) {
      const def = FINDS.find((f) => f.id === o.type)!;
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
