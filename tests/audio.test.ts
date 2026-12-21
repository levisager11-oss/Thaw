// The sound engine must never throw: before unlock, without WebAudio, and with it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../src/audio/audio';
import { createBus } from '../src/core/events';
import { MAX_VOICES } from '../src/audio/kit';
import type { GameEvents } from '../src/core/types';

class FakeParam {
  value = 0;
  setValueAtTime(v: number) { check(v); this.value = v; return this; }
  linearRampToValueAtTime(v: number) { check(v); return this; }
  exponentialRampToValueAtTime(v: number) { if (!(v > 0)) throw new Error('exponential ramp to ' + v); return this; }
  setTargetAtTime(v: number) { check(v); return this; }
  cancelScheduledValues() { return this; }
}
const check = (v: number) => { if (!Number.isFinite(v)) throw new Error('not a finite value: ' + v); };

let made = 0;
class FakeNode {
  gain = new FakeParam(); frequency = new FakeParam(); detune = new FakeParam(); Q = new FakeParam();
  pan = new FakeParam(); playbackRate = new FakeParam();
  threshold = new FakeParam(); knee = new FakeParam(); ratio = new FakeParam(); attack = new FakeParam(); release = new FakeParam();
  type = ''; loop = false; buffer: unknown = null;
  constructor() { made++; }
  connect(to: unknown) { if (!to) throw new Error('connect to nothing'); return to; }
  disconnect() {}
  start() {} stop() {}
}
class FakeBuffer {
  duration: number; private data: Float32Array[];
  constructor(ch: number, public length: number, public sampleRate: number) {
    this.duration = length / sampleRate;
    this.data = Array.from({ length: ch }, () => new Float32Array(length));
  }
  getChannelData(c: number) { return this.data[c]; }
}
class FakeAudioContext {
  static count = 0;
  currentTime = 0; sampleRate = 8000; state = 'running'; destination = new FakeNode();
  constructor() { FakeAudioContext.count++; }
  createGain() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  createBufferSource() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); }
  createConvolver() { return new FakeNode(); }
  createDynamicsCompressor() { return new FakeNode(); }
  createStereoPanner() { return new FakeNode(); }
  createBuffer(ch: number, n: number, sr: number) { return new FakeBuffer(ch, n, sr); }
  decodeAudioData() { return Promise.resolve(new FakeBuffer(1, 8000, 8000)); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
}

const EVENTS: { [K in keyof GameEvents]: GameEvents[K][] } = {
  coins: [{ amount: 12, reason: 'sell' }, { amount: 5, reason: 'trick' }, { amount: 40, reason: 'crew', x: 1, z: 2 }, { amount: 90000, reason: 'offline' }, { amount: 3, reason: 'gift' }],
  trick: [{ name: 'Spin', coins: 12, combo: 0 }, { name: 'Gap', coins: 9000, combo: 30 }],
  flow: [{ level: 1 }, { level: 2.4 }, { level: 0 }, { level: 5 }],
  jump: [{}],
  land: [{ clean: true, spin: 7, air: 1 }, { clean: false, spin: 0, air: 0.3 }],
  driftStart: [{}], driftEnd: [{ metres: 2 }, { metres: 80 }],
  splash: [{}],
  cutStart: [{ tool: 0 }], cutStop: [{}],
  cutDone: [{ tool: 0, cells: [1], zone: 1, by: 'me' }, { tool: 5, cells: [1, 2], zone: 5, by: 'crew' }, { tool: 3, cells: [4], zone: 0, by: 'machine' }],
  blockLoaded: [{ zone: 3 }],
  findFreed: [{ objectId: 1, type: 'fish', by: 'me' }, { objectId: 2, type: 'figurehead', by: 'me' }, { objectId: 3, type: 'logpage', by: 'me' }, { objectId: 4, type: 'no-such-thing', by: 'x' }],
  findSeen: [{ objectId: 1, type: 'car' }],
  page: [{ page: 2 }],
  sledFull: [{}], tooDeep: [{ need: 4 }],
  sell: [{ total: 0, blocks: 0, finds: 0, bonus: 0 }, { total: 2500000, blocks: 60, finds: 9, bonus: 4000 }],
  orderDone: [{ order: { kind: 'find', id: 'fish', zone: 1, need: 2, have: 2, reward: 35 } }, { order: { kind: 'block', id: 'ice', zone: 5, need: 40, have: 40, reward: 7800 } }],
  orders: [{}],
  star: [{ x: 120, z: -40 }], starCaught: [{ coins: 80, x: 120, z: -40 }, { coins: 96000, x: 0, z: 300 }], starGone: [{}],
  bought: [{ kind: 'tool', level: 1 }, { kind: 'lamp', level: 30 }],
  stationPlaced: [{ station: { id: 1, kind: 'crew', x: 0, z: 0, pile: [], timer: 0, earned: 0 } }],
  pileCollected: [{ items: 0 }, { items: 40 }],
  hull: [{ freed: 1, total: 56, lock: 0 }, { freed: 56, total: 56, lock: 55 }, { freed: 0, total: 0, lock: 0 }],
  enterShore: [{}], leaveShore: [{}],
  zone: [{ zone: 1 }, { zone: 5 }, { zone: 0 }],
  dayPhase: [{ phase: 'dawn' }, { phase: 'day' }, { phase: 'dusk' }, { phase: 'night' }],
  crack: [{ x: 10, z: -4, big: false }, { x: 0, z: 0, big: true }],
  finale: [{ stage: 0 }, { stage: 1 }, { stage: 2 }, { stage: 3 }, { stage: 4 }, { stage: 5 }],
  toast: [{ text: 'hello' }],
  ui: [{ sound: 'click' }, { sound: 'open' }, { sound: 'close' }, { sound: 'deny' }, { sound: 'buy' }],
  net: [{ status: 'open', code: 'ABCDE', players: 2 }],
  peer: [{ id: 'a', name: 'Ada', joined: true }, { id: 'a', name: 'Ada', joined: false }],
  saved: [{}],
};

const FRAME = { speed: 12, slip: 3, airborne: false, cutting: false, tool: 0, night: 0, zone: 1, paused: false, spring: false };

function exercise(audio: ReturnType<typeof createAudio>, bus: ReturnType<typeof createBus>, ctx?: () => FakeAudioContext | undefined) {
  const tick = (s: Partial<typeof FRAME>, frames = 8) => {
    for (let i = 0; i < frames; i++) {
      const c = ctx?.(); if (c) c.currentTime += 0.05;
      audio.frame(0.05, { ...FRAME, ...s });
    }
  };
  audio.setVolumes(0.5, 1, 0.3);
  tick({});
  for (const type of Object.keys(EVENTS) as (keyof GameEvents)[]) {
    for (const e of EVENTS[type]) bus.emit(type, e as never);
    tick({}, 2);
  }
  for (let tool = 0; tool < 6; tool++) tick({ cutting: true, tool, speed: 2 });
  tick({ cutting: false });
  tick({ airborne: true, speed: 30, slip: -12 });
  tick({ night: 1 }, 600);                      // long enough for chords, phrases and shimmer
  tick({ spring: true, night: 0 }, 400);        // birds, water, the spring pulse
  tick({ paused: true }, 500);                  // pause, then sleep
  bus.emit('ui', { sound: 'click' });           // a click wakes it
  tick({ paused: false });
  audio.setTrack('day', 'day.ogg'); audio.setTrack('day', null);
  audio.setSample('crack', 'crack.ogg'); audio.setSample('crack', null);
}

describe('audio', () => {
  const errors: unknown[][] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    errors.length = 0;
    made = 0; FakeAudioContext.count = 0;
    vi.spyOn(console, 'error').mockImplementation((...a) => { errors.push(a); });
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('is silent and safe before unlock()', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const bus = createBus();
    const audio = createAudio(bus);
    expect(() => exercise(audio, bus)).not.toThrow();
    expect(FakeAudioContext.count).toBe(0);
    expect(made).toBe(0);
    expect(errors).toEqual([]);
  });

  it('does nothing where WebAudio is missing', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const bus = createBus();
    const audio = createAudio(bus);
    expect(() => { audio.unlock(); audio.unlock(); exercise(audio, bus); }).not.toThrow();
    expect(errors).toEqual([]);
  });

  it('plays every event and layer without errors once unlocked', async () => {
    let ctx: FakeAudioContext | undefined;
    class Tracked extends FakeAudioContext { constructor() { super(); ctx = this; } }
    vi.stubGlobal('AudioContext', Tracked);
    const bus = createBus();
    const audio = createAudio(bus);
    audio.setTrack('night', 'night.ogg');        // asked for before unlock: loaded at unlock
    audio.setSample('splash', 'splash.ogg');
    audio.unlock(); audio.unlock();
    expect(FakeAudioContext.count).toBe(1);
    expect(() => exercise(audio, bus, () => ctx)).not.toThrow();
    await vi.runAllTimersAsync();                // delayed sounds, and every voice frees itself
    expect(() => exercise(audio, bus, () => ctx)).not.toThrow();
    await vi.runAllTimersAsync();
    expect(errors).toEqual([]);                  // handlers report through console.error
    expect(made).toBeGreaterThan(100);
  });

  it('keeps to the voice cap, apart from the few sounds that must play', () => {
    let ctx: FakeAudioContext | undefined;
    class Tracked extends FakeAudioContext { constructor() { super(); ctx = this; } }
    vi.stubGlobal('AudioContext', Tracked);
    const bus = createBus();
    const audio = createAudio(bus);
    audio.unlock();
    const before = made;
    for (let i = 0; i < 200; i++) bus.emit('jump', {});
    const perJump = 2 * 6; // two noise voices of about six nodes each
    expect(made - before).toBeLessThanOrEqual(MAX_VOICES * perJump);
    expect(ctx).toBeDefined();
    expect(errors).toEqual([]);
  });
});

describe('recorded ambience', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('is fetched only on its own lake, after the first tap', async () => {
    const fetched: string[] = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', (url: string) => { fetched.push(url); return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
    const audio = createAudio(createBus());
    audio.setSample('amb_tarn', 'tarn.mp3');
    audio.setSample('amb_bay', 'bay.mp3');
    const s = { speed: 0, slip: 0, airborne: false, cutting: false, tool: 0, night: 0, zone: 1, paused: false, spring: false, lake: 'home' as const };
    audio.frame(0.1, s);
    audio.unlock();
    for (let i = 0; i < 5; i++) audio.frame(0.1, s);
    expect(fetched).toEqual([]);
    for (let i = 0; i < 5; i++) audio.frame(0.1, { ...s, lake: 'tarn' });
    expect(fetched).toEqual(['tarn.mp3']);
    for (let i = 0; i < 5; i++) audio.frame(0.1, { ...s, lake: 'bay' });
    expect(fetched).toEqual(['tarn.mp3', 'bay.mp3']);
  });
});
