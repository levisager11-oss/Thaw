// The interface's pure helpers. (No DOM environment is installed, so the DOM itself is checked by hand
// with the harness in src/ui/dev.)
import { describe, expect, it } from 'vitest';
import { bearing, cleanCode, fmt, fmtTime, netErrorText, relBearing, slotsUsed, spinName, tapGuard, wrapAngle } from '../src/ui/format';

describe('fmt', () => {
  it('groups thousands', () => {
    expect(fmt(0)).toBe('0');
    expect(fmt(999)).toBe('999');
    expect(fmt(1234)).toBe('1,234');
    expect(fmt(99999)).toBe('99,999');
    expect(fmt(1234.9)).toBe('1,234');
  });
  it('shortens from 100k', () => {
    expect(fmt(100000)).toBe('100k');
    expect(fmt(123456)).toBe('123k');
    expect(fmt(999999)).toBe('999k');
  });
  it('shortens from a million', () => {
    expect(fmt(1000000)).toBe('1M');
    expect(fmt(1234567)).toBe('1.2M');
    expect(fmt(1990000)).toBe('1.9M');
    expect(fmt(25000000)).toBe('25M');
    expect(fmt(3400000000)).toBe('3.4B');
  });
  it('copes with odd numbers', () => {
    expect(fmt(-1500)).toBe('-1,500');
    expect(fmt(NaN)).toBe('0');
  });
});

describe('fmtTime', () => {
  it('reads like a clock in words', () => {
    expect(fmtTime(42)).toBe('42 s');
    expect(fmtTime(125)).toBe('2 min 05 s');
    expect(fmtTime(3725)).toBe('1 h 02 min');
  });
});

describe('compass', () => {
  const close = (a: number, b: number) => expect(Math.abs(wrapAngle(a - b))).toBeLessThan(1e-9);
  it('north is -z, east is +x', () => {
    close(bearing(0, 0, 0, -10), 0);
    close(bearing(0, 0, 10, 0), Math.PI / 2);
    close(bearing(0, 0, 0, 10), Math.PI);
    close(bearing(0, 0, -10, 0), -Math.PI / 2);
  });
  it('is relative to where the skater looks', () => {
    // looking east, the cabin in the south is to the right
    close(relBearing(Math.PI / 2, bearing(0, 0, 0, 10)), Math.PI / 2);
    // looking south, the ship in the north is behind
    expect(Math.abs(relBearing(Math.PI, bearing(0, 100, 0, 0)))).toBeCloseTo(Math.PI);
    // headings that have wound up many turns still work
    close(relBearing(Math.PI * 6 + 0.2, 0.5), 0.3);
  });
  it('wraps into -pi..pi', () => {
    expect(wrapAngle(Math.PI * 3 + 0.1)).toBeCloseTo(-Math.PI + 0.1);
    expect(wrapAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI / 2);
  });
});

describe('small things', () => {
  it('counts slots', () => {
    expect(slotsUsed([])).toBe(0);
    expect(slotsUsed([
      { kind: 'block', id: 'ice', value: 3, slots: 1, zone: 1 },
      { kind: 'find', id: 'car', value: 2600, slots: 4, zone: 4 },
    ])).toBe(5);
  });
  it('names spins', () => {
    expect(spinName(Math.PI)).toBe('180');
    expect(spinName(-Math.PI * 2.1)).toBe('360');
    expect(spinName(Math.PI * 3)).toBe('540');
  });
  it('cleans room codes', () => {
    expect(cleanCode(' ab-3 x!')).toBe('AB-3X');
    expect(cleanCode('a'.repeat(50))).toHaveLength(32);
  });
  it('says every co-op error in plain words', () => {
    for (const c of ['no_room', 'full', 'host_left', 'offline', 'taken', 'not_set_up', 'bad_code', 'whatever', undefined]) {
      expect(netErrorText(c).length).toBeGreaterThan(10);
    }
    expect(netErrorText('full')).toMatch(/full/);
  });
});

describe('tapGuard', () => {
  it('drops the click of a tap that already did its work on finger-down, once', () => {
    const g = tapGuard();
    g.down(); g.spend(7); g.up(7, 1000);
    expect(g.drop(1003)).toBe(true);    // the same tap's click, on the button that came up
    expect(g.drop(1010)).toBe(false);   // only that one
  });
  it('lets every other click through', () => {
    const g = tapGuard();
    expect(g.drop(5)).toBe(false);                       // a mouse click or a key, nothing spent
    g.down(); g.up(3, 100); expect(g.drop(102)).toBe(false);  // a plain tap on a button
    g.down(); g.spend(4); g.up(4, 200);
    g.down(); g.up(5, 260); expect(g.drop(262)).toBe(false);  // the next tap is a new press: it counts
    g.down(); g.spend(6); g.up(6, 300); expect(g.drop(900)).toBe(false); // too late to be that tap's click
  });
});
