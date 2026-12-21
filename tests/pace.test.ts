// How often the picture is drawn on screens of different speeds (src/core/pace.ts).
import { describe, expect, it } from 'vitest';
import { Pacer, capFor, mayRaiseQuality, qualityLocked, saverRatio, startQualityFor } from '../src/core/pace';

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

describe('battery saver', () => {
  const base = { recording: false, calm: false, touch: false, saver: false };
  it('holds everything to 30 a second, on phones and desktops', () => {
    for (const touch of [true, false]) for (const calm of [true, false]) expect(capFor({ ...base, touch, calm, saver: true })).toBe(30);
  });
  it('leaves recording alone', () => {
    expect(capFor({ ...base, recording: true, saver: true })).toBe(0);
  });
  it('without it nothing changes: desktops follow the screen, phones 60, calm screens 30', () => {
    expect(capFor(base)).toBe(0);
    expect(capFor({ ...base, touch: true })).toBe(60);
    expect(capFor({ ...base, calm: true })).toBe(30);
  });
  it('draws about 30 a second on fast screens', () => {
    for (const hz of [60, 120, 144]) {
      const fps = drawn(hz, capFor({ ...base, saver: true }));
      expect(fps).toBeGreaterThan(29);
      expect(fps).toBeLessThanOrEqual(31);
    }
  });
  it('takes the lowest quality whatever was chosen, and does not let it be raised', () => {
    for (const q of ['auto', 'low', 'medium', 'high'] as const) expect(startQualityFor(q, false, true)).toBe('low');
    expect(startQualityFor('auto', false, false)).toBe('medium');
    expect(startQualityFor('auto', true, false)).toBe('low');
    expect(startQualityFor('high', true, false)).toBe('high');
    expect(mayRaiseQuality(true)).toBe(false);
    expect(mayRaiseQuality(false)).toBe(true);
  });
  it('limits the pixel ratio to 1.5', () => {
    expect(Math.min(3, saverRatio(true))).toBe(1.5);
    expect(Math.min(3, saverRatio(false))).toBe(3);
  });
});

describe('battery saver and the quality choice', () => {
  it('locks the choice while on, and the player\'s own choice comes back when off', () => {
    expect(qualityLocked(true)).toBe(true);
    expect(qualityLocked(false)).toBe(false);
    for (const q of ['auto', 'low', 'medium', 'high'] as const) {
      expect(startQualityFor(q, false, true)).toBe('low');
      expect(startQualityFor(q, false, false)).toBe(q === 'auto' ? 'medium' : q);
    }
  });
});
