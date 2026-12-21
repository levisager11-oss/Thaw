// How often the picture is drawn on screens of different speeds (src/core/pace.ts).
import { describe, expect, it } from 'vitest';
import { Pacer } from '../src/core/pace';

/** Pictures drawn in 10 s of animation frames at `hz`, with a little jitter on the frame times. */
function drawn(hz: number, cap: number, jitter = 0.4, from = 0): number {
  const p = new Pacer();
  let n = 0;
  for (let k = 0; k < hz * 10; k++) {
    const t = from + (k * 1000) / hz + (k % 3 === 1 ? jitter : k % 3 === 2 ? -jitter : 0);
    if (p.draw(t, cap)) n++;
  }
  return n / 10;
}

describe('Pacer', () => {
  it('draws every frame without a cap', () => {
    expect(drawn(60, 0)).toBe(60);
    expect(drawn(120, 0)).toBe(120);
  });
  it('never drops a frame of a 60 Hz screen under a 60 cap', () => {
    expect(drawn(60, 60)).toBe(60);
    expect(drawn(60, 60, 1.5, 123456.7)).toBe(60);
  });
  it('holds faster screens to about 60', () => {
    for (const hz of [90, 120, 144]) {
      const fps = drawn(hz, 60);
      expect(fps).toBeGreaterThan(57);
      expect(fps).toBeLessThanOrEqual(61);
    }
  });
  it('draws 30 a second on calm screens', () => {
    for (const hz of [60, 90, 120]) {
      const fps = drawn(hz, 30);
      expect(fps).toBeGreaterThan(29);
      expect(fps).toBeLessThanOrEqual(31);
    }
  });
  it('a slow device draws as often as it can', () => {
    expect(drawn(20, 30)).toBe(20);
    expect(drawn(45, 60)).toBe(45);
  });
  it('after a long pause it draws at once and keeps the beat', () => {
    const p = new Pacer();
    expect(p.draw(0, 60)).toBe(true);
    expect(p.draw(5000, 60)).toBe(true);           // the tab was away
    expect(p.draw(5000 + 8.3, 60)).toBe(false);    // a 120 Hz frame later: too soon
    expect(p.draw(5000 + 16.7, 60)).toBe(true);
  });
});
