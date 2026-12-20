// One sound per thing that happens: a handler for each game event.
// Every sound first asks kit.sample(name): a file set with setSample() plays instead of the synth.
import { FIND_BY_ID } from '../core/config';
import type { GameEvents } from '../core/types';
import { Kit, clamp, midi, rand } from './kit';
import type { Loops } from './loops';
import type { Music } from './music';

export type Handlers = { [K in keyof GameEvents]?: (e: GameEvents[K]) => void };
export interface SfxState { finale: number }   // -1 before the finale, then its stage

const PENTA = [0, 2, 4, 7, 9];
/** A note of the major pentatonic scale, counted in steps from a MIDI root. */
const penta = (root: number, step: number) => midi(root + 12 * Math.floor(step / 5) + PENTA[((step % 5) + 5) % 5]);

export function createSfx(kit: Kit, music: Music, loops: Loops, state: SfxState): Handlers {
  let lastFlow = 0;
  const later = (ms: number, fn: () => void) => setTimeout(() => { try { fn(); } catch (err) { console.error('[audio]', err); } }, ms);

  // ---------- pieces used by several events ----------
  const coinTing = (amount: number, g = 0.07, t = 0) => {
    const f = 1050 * Math.pow(2, clamp(Math.log10(amount + 1) / 4.5, 0, 1));
    kit.bell(f, { t, dur: 0.5, g, pan: rand(-0.3, 0.3), send: 0.3, bright: 1.2 });
    kit.bell(f * 1.5, { t: t + 0.06, dur: 0.6, g: g * 0.7, pan: rand(-0.3, 0.3), send: 0.3, bright: 1.2 });
  };

  /** A run of coins: the bigger the sum, the longer and higher it climbs. */
  const cashIn = (total: number) => {
    const size = clamp(Math.log10(total + 1), 0.5, 6);
    const n = 4 + Math.min(8, Math.floor(size * 1.8));
    for (let i = 0; i < n; i++) {
      kit.bell(penta(76, i), { t: i * 0.055, dur: 0.55, g: 0.06, pan: (i % 2) * 0.5 - 0.25, send: 0.35, bright: 1.1, must: i === n - 1 });
    }
    // the till: a low thunk under it and a shimmer on top
    kit.tone({ type: 'triangle', f: 160, f1: 90, dur: 0.18, g: 0.12, send: 0.1 });
    kit.bell(penta(76, n + 2), { t: n * 0.055 + 0.05, dur: 1.6, g: 0.05 + size * 0.008, send: 0.7, must: true });
    if (size > 3) kit.noise({ t: n * 0.055, type: 'highpass', f: 6000, dur: 0.9, a: 0.05, g: 0.03, send: 0.6 });
  };

  /** The frozen lake's own voice: a "pew" that falls from high to low, far away. */
  const crack = (big: boolean, g = 1, t = 0, pan = rand(-0.9, 0.9)) => {
    if (kit.sample(big ? 'crackBig' : 'crack', g, rand(0.9, 1.1), pan, 0.6)) return;
    const top = rand(2600, 4600), len = rand(0.13, 0.3);
    const level = (big ? 0.2 : 0.085) * g;
    kit.tone({ t, f: top, f1: rand(150, 260), dur: len * 1.8, glide: len, a: 0.002, g: level, pan, send: 1, must: big });
    kit.tone({ t: t + 0.012, f: top * 0.72, f1: rand(90, 150), dur: len * 2.6, glide: len * 1.5, a: 0.003, g: level * 0.6, pan: -pan * 0.5, send: 1 });
    kit.noise({ t, type: 'highpass', f: 3000, dur: 0.035, g: level * 0.8, pan, send: 0.8 });
    if (big) {
      kit.tone({ t: t + 0.04, f: 72, f1: 30, dur: 1.9, a: 0.01, g: 0.4 * g, send: 0.35, must: true });
      kit.noise({ t: t + 0.03, buf: 'pink', type: 'lowpass', f: 320, f1: 60, dur: 1.6, a: 0.02, g: 0.3 * g, send: 0.5 });
      kit.tone({ t: t + 0.22, f: top * 0.5, f1: 110, dur: 0.7, glide: 0.35, g: level * 0.4, pan: -pan, send: 1 });
    }
  };

  const splash = (g = 1, t = 0, pan = 0) => {
    kit.noise({ t, type: 'lowpass', f: 1100, f1: 280, dur: 0.6, a: 0.01, g: 0.3 * g, pan, send: 0.3 });
    kit.noise({ t: t + 0.03, type: 'bandpass', f: 2800, q: 0.7, dur: 0.4, a: 0.03, g: 0.14 * g, pan, send: 0.4 });
    kit.tone({ t, f: 190, f1: 55, dur: 0.3, g: 0.2 * g, pan, send: 0.2 });
  };

  const deny = (name: string) => {
    if (!kit.gate('deny', 0.5) || kit.sample(name, 1)) return;
    kit.tone({ type: 'triangle', f: 233, dur: 0.14, g: 0.09, send: 0.1 });
    kit.tone({ type: 'triangle', t: 0.13, f: 196, dur: 0.2, g: 0.09, send: 0.1 });
  };

  const thunk = (t = 0, g = 1) => {
    kit.tone({ t, f: rand(170, 210), f1: 100, dur: 0.13, g: 0.16 * g, send: 0.1 });
    kit.noise({ t, type: 'lowpass', f: 800, dur: 0.07, g: 0.1 * g, send: 0.1 });
    kit.tone({ t, f: rand(1700, 2300), dur: 0.05, g: 0.025 * g, send: 0.3 });
  };

  return {
    // ---------- money ----------
    coins(e) {
      if (e.reason === 'sell' || e.reason === 'trick' || e.reason === 'star') return; // these have sounds of their own
      if (e.reason === 'crew') {
        if (!kit.gate('crew', 0.8) || kit.sample('coinsCrew', 0.6)) return;
        coinTing(e.amount, 0.03);
        return;
      }
      if (kit.sample('coins', 1)) return;
      cashIn(e.amount);
    },
    sell(e) {
      if (kit.sample('sell', 1)) return;
      cashIn(e.total);
    },
    orderDone(e) {
      // after the coins have run in: a stamp on the tag and a bright rising third
      if (kit.sample('orderDone', 1)) return;
      const root = 72 + Math.min(4, e.order.zone) * 2;
      kit.noise({ t: 0.5, type: 'lowpass', f: 900, f1: 200, dur: 0.09, a: 0.004, g: 0.12 });
      [0, 4, 9].forEach((n, i) => kit.bell(midi(root + n), { t: 0.56 + i * 0.09, dur: 1.1, g: 0.075, pan: i * 0.25 - 0.25, send: 0.5, must: true }));
    },
    star() {
      // it whistles down out of the sky, lands with a far-off thump and leaves a chime hanging
      if (kit.sample('star', 1)) return;
      kit.tone({ type: 'sine', f: 2900, f1: 520, dur: 1.5, a: 0.5, g: 0.05, send: 0.7, must: true });
      kit.noise({ type: 'bandpass', f: 5200, f1: 900, q: 2.5, dur: 1.5, a: 0.9, g: 0.035, send: 0.6 });
      kit.tone({ type: 'sine', f: 95, f1: 38, dur: 0.7, a: 0.005, t: 1.55, g: 0.2, must: true });
      kit.noise({ buf: 'pink', type: 'lowpass', f: 700, f1: 120, dur: 0.8, a: 0.005, t: 1.55, g: 0.1, send: 0.6 });
      [88, 95, 100].forEach((n, i) => kit.bell(midi(n), { t: 1.65 + i * 0.16, dur: 2.6, g: 0.05, pan: i * 0.3 - 0.3, send: 0.9, must: true }));
    },
    starCaught() {
      if (kit.sample('starCaught', 1)) return;
      [76, 81, 83, 88, 93, 100].forEach((n, i) => kit.bell(midi(n), { t: i * 0.055, dur: 1.6, g: 0.075, pan: (i % 2 ? 0.35 : -0.35), send: 0.7, must: true }));
      kit.noise({ type: 'bandpass', f: 1800, f1: 8000, q: 1.2, dur: 0.6, a: 0.03, g: 0.06, send: 0.6 });
      kit.bell(midi(64), { t: 0.05, dur: 2.4, g: 0.06, send: 0.8 });
    },
    starGone() {
      if (kit.sample('starGone', 1)) return;
      [88, 84].forEach((n, i) => kit.bell(midi(n), { t: i * 0.22, dur: 1.8, g: 0.035, send: 0.9 }));
    },
    bought(e) {
      if (kit.sample('bought', 1)) return;
      const root = 67 + Math.min(7, e.level);
      [0, 4, 7, 12].forEach((n, i) => kit.bell(midi(root + n), { t: i * 0.07, dur: 1.2, g: 0.07, pan: i * 0.2 - 0.3, send: 0.5, must: true }));
      kit.bell(midi(root + 19), { t: 0.34, dur: 1.8, g: 0.05, send: 0.8 });
      kit.noise({ type: 'bandpass', f: 1200, f1: 5200, q: 1.5, dur: 0.35, a: 0.05, g: 0.05, send: 0.4 });
    },

    // ---------- skating ----------
    trick(e) {
      if (kit.sample('trick', 1, 1 + Math.min(12, e.combo) * 0.04)) return;
      const step = Math.min(14, Math.max(0, e.combo));
      const g = 0.06 + clamp(Math.log10(e.coins + 1) * 0.012, 0, 0.04);
      kit.pluck(penta(69, step), { dur: 0.5, g, pan: -0.2, send: 0.35, bright: 1.3 });
      kit.pluck(penta(69, step + 2), { t: 0.07, dur: 0.6, g, pan: 0.2, send: 0.4, bright: 1.3 });
      if (e.combo >= 4) kit.bell(penta(81, step), { t: 0.14, dur: 0.9, g: 0.035, send: 0.6 });
    },
    flow(e) {
      const level = Math.floor(e.level);
      if (level > lastFlow && !kit.sample('flow', 1, 1 + level * 0.06)) {
        for (let i = 0; i < 4; i++) {
          kit.tone({ t: i * 0.05, f: penta(72 + level * 2, i * 2), dur: 0.5, a: 0.02, g: 0.03, pan: i * 0.3 - 0.45, send: 0.7 });
        }
        kit.noise({ type: 'bandpass', f: 2500, f1: 7000, q: 2, dur: 0.45, a: 0.15, g: 0.03, send: 0.5 });
      }
      lastFlow = level;
    },
    jump() {
      if (kit.sample('jump', 1)) return;
      kit.noise({ type: 'bandpass', f: 500, f1: 2000, q: 1.2, dur: 0.24, a: 0.04, g: 0.11, send: 0.2 });
      kit.noise({ type: 'highpass', f: 4000, dur: 0.04, g: 0.1, send: 0.2 });
    },
    land(e) {
      if (e.clean) {
        if (kit.sample('land', 1)) return;
        kit.noise({ type: 'highpass', f: 3600, dur: 0.05, g: 0.2, send: 0.2 });
        kit.tone({ f: 1900, f1: 800, dur: 0.06, g: 0.08, send: 0.25 });
        kit.tone({ f: 140, f1: 70, dur: 0.12, g: 0.14, send: 0.1 });
        const turns = Math.floor(Math.abs(e.spin) / Math.PI);
        for (let i = 0; i < Math.min(4, turns); i++) kit.bell(penta(84, i * 2), { t: 0.05 + i * 0.05, dur: 0.5, g: 0.035, send: 0.6 });
      } else {
        if (kit.sample('landBad', 1)) return;
        kit.noise({ type: 'lowpass', f: 900, f1: 300, dur: 0.3, g: 0.22, send: 0.15 });
        kit.noise({ type: 'bandpass', f: 2600, q: 0.8, dur: 0.22, a: 0.02, g: 0.12, send: 0.2 });
        kit.tone({ f: 120, f1: 55, dur: 0.22, g: 0.2, send: 0.1 });
      }
    },
    driftStart() {
      if (kit.sample('driftStart', 1)) return;
      kit.noise({ type: 'bandpass', f: 2300, f1: 4400, q: 0.9, dur: 0.22, a: 0.02, g: 0.1, send: 0.2 });
    },
    driftEnd(e) {
      if (e.metres < 6 || kit.sample('driftEnd', 1)) return;
      const steps = Math.min(4, 1 + Math.floor(e.metres / 15));
      for (let i = 0; i <= steps; i++) kit.pluck(penta(72, i * 2), { t: i * 0.05, dur: 0.4, g: 0.045, send: 0.4, bright: 1.2 });
    },
    splash() {
      if (kit.sample('splash', 1)) return;
      splash();
    },

    // ---------- cutting ----------
    cutStart() {
      if (!kit.gate('cutStart', 0.2)) return;
      kit.tone({ f: 900, f1: 500, dur: 0.05, g: 0.04, send: 0.1 });
    },
    cutDone(e) {
      // crews and machines work far off: quieter, and not every block
      const far = e.by === 'crew' || e.by === 'machine';
      if (far && !kit.gate('cutFar', 1.2)) return;
      if (!far && !kit.gate('cutDone', 0.08)) return;
      const g = far ? 0.25 : 1, pan = far ? rand(-0.8, 0.8) : rand(-0.2, 0.2);
      if (kit.sample('cutDone', g, 1 - e.zone * 0.05, pan)) return;
      const z = clamp(e.zone, 1, 5);
      kit.noise({ type: 'highpass', f: 2400, dur: 0.05, g: 0.22 * g, pan, send: 0.4 });
      kit.tone({ type: 'triangle', f: rand(1300, 1700), f1: 380, dur: 0.1, glide: 0.07, g: 0.12 * g, pan, send: 0.5 });
      kit.tone({ t: 0.03, f: 170 - z * 18, f1: 62 - z * 5, dur: 0.3 + z * 0.05, g: 0.24 * g, pan, send: 0.25 + z * 0.06 });
      // deep ice answers: the lake cracks somewhere
      if (!far && z >= 4 && Math.random() < 0.25) later(250, () => crack(false, 0.6));
    },
    blockLoaded() {
      if (!kit.gate('block', 0.07) || kit.sample('blockLoaded', 1)) return;
      thunk(0.12);
    },
    findFreed(e) {
      if (e.type === 'logpage') return; // "page" plays
      const depth = FIND_BY_ID[e.type]?.depth ?? 1;
      if (kit.sample('findFreed', 1, 1 + depth * 0.04)) return;
      const n = 2 + Math.round(depth * 1.4);
      for (let i = 0; i < n; i++) {
        kit.bell(penta(79 + depth, i + (i % 2) * 2), { t: 0.1 + i * 0.06, dur: 0.7 + depth * 0.15, g: 0.05, pan: rand(-0.5, 0.5), send: 0.6, bright: 1.2, must: i === 0 });
      }
      if (depth >= 4) {
        // something rare: a chord opens under the sparkle
        [0, 7, 12, 16].forEach((s, i) => kit.tone({ type: 'triangle', t: 0.1, f: midi(55 + s), dur: 2.6, a: 0.25, g: 0.04, pan: i * 0.3 - 0.45, send: 0.8 }));
      }
    },
    findSeen() {
      if (!kit.gate('seen', 0.3) || kit.sample('findSeen', 1)) return;
      const pan = rand(-0.4, 0.4);
      kit.tone({ f: 1330, f1: 1250, dur: 1, a: 0.01, g: 0.045, pan, send: 0.9 });
      kit.tone({ type: 'triangle', f: 440, f1: 523, dur: 0.6, a: 0.15, g: 0.03, pan, send: 0.7 });
    },
    page() {
      if (kit.sample('page', 1)) return;
      kit.noise({ type: 'bandpass', f: 3200, q: 0.9, dur: 0.16, a: 0.03, g: 0.1, send: 0.2 });
      kit.noise({ t: 0.2, type: 'bandpass', f: 2500, q: 0.9, dur: 0.22, a: 0.05, g: 0.08, send: 0.2 });
      [57, 60, 64, 71].forEach((n, i) => kit.tone({ t: 0.35 + i * 0.16, f: midi(n), dur: 4, a: 0.4, g: 0.04, pan: i * 0.4 - 0.6, send: 0.9, must: true }));
      kit.bell(midi(83), { t: 1.1, dur: 3, g: 0.03, send: 1 });
    },
    sledFull() { deny('sledFull'); },
    tooDeep() { deny('tooDeep'); },

    // ---------- the lake ----------
    stationPlaced() {
      if (kit.sample('stationPlaced', 1)) return;
      thunk(0, 1.2);
      kit.noise({ t: 0.1, type: 'bandpass', f: 1800, q: 3, dur: 0.06, g: 0.1, send: 0.2 });
      kit.pluck(midi(67), { t: 0.16, dur: 0.5, g: 0.05, send: 0.4 });
      kit.pluck(midi(74), { t: 0.26, dur: 0.7, g: 0.05, send: 0.4 });
    },
    pileCollected(e) {
      if (kit.sample('pileCollected', 1)) return;
      const n = clamp(e.items, 1, 6);
      for (let i = 0; i < n; i++) thunk(i * 0.06, 0.8);
      kit.bell(midi(88), { t: n * 0.06, dur: 0.8, g: 0.04, send: 0.5 });
    },
    hull(e) {
      const p = e.total > 0 ? clamp(e.freed / e.total, 0, 1) : 0;
      if (kit.sample('hull', 1, 1 + p * 0.2)) return;
      // a boom from under the ice
      kit.tone({ f: 82, f1: 34, dur: 2.4, a: 0.01, g: 0.4, send: 0.5, must: true });
      kit.noise({ buf: 'pink', type: 'lowpass', f: 260, f1: 70, dur: 1.6, a: 0.02, g: 0.22, send: 0.6 });
      // and voices, a little higher with every lock
      const root = 45 + PENTA[Math.floor(p * 4.99)] + (p >= 1 ? 12 : 0);
      [0, 7, 12, 16].forEach((n, i) => {
        kit.tone({ type: 'sawtooth', t: 0.25, f: midi(root + n), dur: 3.4 + p * 2, a: 0.9, g: 0.022 + p * 0.02, lp: 900 + p * 700, detune: rand(-8, 8), pan: i * 0.4 - 0.6, send: 0.9, must: i === 0 });
      });
      later(500, () => crack(false, 0.5 + p * 0.5));
    },
    enterShore() {
      if (!kit.gate('shore', 5) || kit.sample('enterShore', 1)) return;
      kit.bell(660, { dur: 1.8, g: 0.07, pan: 0.2, send: 0.6, bright: 1.3 });
      kit.bell(660, { t: 0.36, dur: 2.2, g: 0.05, pan: 0.2, send: 0.6, bright: 1.3 });
    },
    zone(e) {
      if (!kit.gate('zone', 2) || kit.sample('zone', 1, 1 - e.zone * 0.06)) return;
      const f = 130 * Math.pow(2, -(clamp(e.zone, 1, 5) - 1) / 4);
      kit.tone({ f, dur: 2, a: 0.4, g: 0.1, send: 0.6 });
      kit.tone({ f: f * 1.5, dur: 1.6, a: 0.5, g: 0.035, send: 0.8 });
    },
    dayPhase(e) {
      if (kit.sample('dayPhase', 1)) return;
      const notes = e.phase === 'dawn' ? [62, 69, 74] : e.phase === 'dusk' ? [74, 69, 64] : e.phase === 'night' ? [57, 64] : [66, 74];
      notes.forEach((n, i) => kit.tone({ t: i * 0.5, f: midi(n), dur: 3, a: 0.5, g: 0.025, pan: i * 0.4 - 0.4, send: 0.9 }));
    },
    crack(e) {
      if (!e.big && !kit.gate('crack', 0.15)) return;
      crack(e.big);
    },

    // ---------- High Tarn ----------
    gust(e) {
      if (e.phase === 'warn') {
        // a rising howl from the peaks, far off
        kit.noise({ buf: 'pink', type: 'bandpass', f: 380, f1: 900, q: 1.2, dur: 2.8, a: 2.2, g: 0.16, pan: rand(-0.5, 0.5), send: 0.7 });
      } else if (e.phase === 'blow') {
        // then it is here: a roar of wind and driven snow
        kit.noise({ buf: 'pink', type: 'lowpass', f: 900, f1: 420, dur: 2.6, a: 0.25, g: 0.34, send: 0.4, must: true });
        kit.noise({ type: 'highpass', f: 4200, dur: 2.2, a: 0.4, g: 0.06, pan: rand(-0.6, 0.6), send: 0.5 });
      }
    },
    thin(e) {
      if (e.phase === 'creak') {
        // thin ice talks: short dry ticks and a low groan under the skates
        for (let i = 0; i < 4; i++) kit.noise({ t: i * 0.09 + rand(0, 0.04), type: 'bandpass', f: rand(1800, 3200), q: 4, dur: 0.03, g: 0.1, pan: rand(-0.3, 0.3), send: 0.3 });
        kit.tone({ f: 120, f1: 70, dur: 0.7, a: 0.05, g: 0.12, send: 0.3 });
      } else crack(true, 0.7);
    },

    // ---------- the ending ----------
    finale(e) {
      state.finale = e.stage;
      if (e.stage === 0) {
        // everything holds its breath
        music.hush = true; music.intensity = 0;
        if (kit.sample('finale0', 1)) return;
        kit.noise({ buf: 'pink', type: 'lowpass', f: 60, f1: 130, dur: 7, a: 3.5, g: 0.5, send: 0.3, must: true });
        kit.tone({ f: 36, f1: 44, dur: 7, a: 3, g: 0.25, send: 0.2, must: true });
      } else if (e.stage === 1) {
        // cracks run out from the ship, faster and faster
        music.hush = false; music.intensity = 0.5;
        if (kit.sample('finale1', 1)) return;
        let t = 0;
        for (let i = 0; i < 12; i++) {
          const big = i % 4 === 3, at = t;
          later(at * 1000, () => crack(big, 0.7 + i * 0.04));
          t += Math.max(0.16, 0.75 - i * 0.055);
        }
      } else if (e.stage === 2) {
        // the lake breaks up
        music.intensity = 1;
        if (kit.sample('finale2', 1)) return;
        kit.noise({ buf: 'pink', type: 'lowpass', f: 90, f1: 240, dur: 8, a: 1.2, g: 0.7, send: 0.4, must: true });
        kit.tone({ f: 48, f1: 28, dur: 6, a: 0.05, g: 0.45, send: 0.3, must: true });
        crack(true, 1.2);
        for (let i = 0; i < 9; i++) {
          later(400 + i * 650 + rand(0, 300), () => {
            if (i % 3 === 0) crack(true, 0.9); else crack(false, 1);
            splash(rand(0.5, 1), rand(0, 0.3), rand(-0.9, 0.9));
          });
        }
      } else if (e.stage === 3) {
        // spring
        music.hush = false; music.intensity = 0;
        if (kit.sample('finale3', 1)) return;
        music.swell();
        for (let i = 0; i < 5; i++) later(1200 + i * 700 + rand(0, 400), () => loops.bird());
      } else if (e.stage === 4) {
        kit.bell(midi(84), { dur: 3, g: 0.04, send: 0.9 });
      } else if (e.stage === 5) {
        music.resolve();
      }
    },

    // ---------- the interface, and friends ----------
    ui(e) {
      if (kit.sample(e.sound, 1)) return;
      switch (e.sound) {
        case 'click':
          kit.tone({ f: 1700, f1: 1300, dur: 0.04, g: 0.07, send: 0.05, must: true });
          break;
        case 'open':
          kit.tone({ f: 620, dur: 0.09, g: 0.06, send: 0.2 });
          kit.tone({ t: 0.06, f: 930, dur: 0.14, g: 0.06, send: 0.3 });
          break;
        case 'close':
          kit.tone({ f: 830, dur: 0.09, g: 0.055, send: 0.2 });
          kit.tone({ t: 0.06, f: 550, dur: 0.14, g: 0.055, send: 0.3 });
          break;
        case 'deny':
          deny('deny');
          break;
        case 'buy': // the "bought" event brings the chime
          kit.tone({ f: 1250, f1: 1650, dur: 0.06, g: 0.06, send: 0.1 });
          break;
      }
    },
    peer(e) {
      if (kit.sample(e.joined ? 'peerJoin' : 'peerLeave', 1)) return;
      const notes = e.joined ? [72, 76, 79] : [76, 72];
      notes.forEach((n, i) => kit.pluck(midi(n), { t: i * 0.09, dur: 0.6, g: 0.06, send: 0.5 }));
    },
  };
}
