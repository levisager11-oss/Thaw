// The ice's textures are made at start-up (src/render/texgen.ts), now by workers and by a faster method than in 2.0.
// They must come out exactly as they always did: these fingerprints were taken from the 2.0.1 code.
import { describe, expect, it } from 'vitest';
import { bubblesData, cracksData, floesData, noiseData, texData } from '../src/render/texgen';

const fnv = (a: Uint8Array) => { let h = 0x811c9dc5; for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };

describe('texture pixels', () => {
  it('noise', () => expect(fnv(noiseData(256))).toBe('6f0b75a7'));
  it('cracks, both sizes', () => {
    expect(fnv(cracksData(512))).toBe('41427fb4');
    expect(fnv(cracksData(1024))).toBe('d65565d0');
  });
  it('bubbles', () => expect(fnv(bubblesData(512))).toBe('c2cd01e8'));
  it('floes', () => expect(fnv(floesData(512))).toBe('ffd914dc'));
  it('texData picks the right one', () => {
    expect(texData('noise', 64)).toEqual(noiseData(64));
    expect(texData('floes', 64).length).toBe(64 * 64 * 4);
  });
});
