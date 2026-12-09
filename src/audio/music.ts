// Music that writes itself: a slow pad that drifts from chord to chord, and sparse notes over it.
// Four moods (day, night, finale, spring) that fade into each other. A mood can be replaced by a
// looping file with setTrack().
import { Kit, clamp, midi, rand } from './kit';

export type Mood = 'day' | 'night' | 'finale' | 'spring';

interface MoodDef {
  root: number;            // MIDI note of the key
  chords: number[][];      // four pad notes each, semitones from the root
  scale: number[];         // melody notes, semitones from the root
  pad: number;             // pad level
  cutoff: number;          // pad brightness, Hz
  chordS: [number, number];
  rest: [number, number];  // seconds of silence between phrases
  phrase: [number, number];
  step: number;            // seconds per melody step
  octave: number;          // melody octaves above the root
}

const MOODS: Record<Mood, MoodDef> = {
  // D lydian, open and bright: bells with a lot of air between them
  day: {
    root: 50, chords: [[0, 7, 14, 16], [-3, 4, 11, 14], [-7, 0, 4, 11], [-5, 2, 7, 9], [0, 6, 9, 16]],
    scale: [0, 2, 4, 7, 9, 12, 14, 16, 18, 19, 21], pad: 0.045, cutoff: 950,
    chordS: [18, 32], rest: [7, 17], phrase: [2, 5], step: 0.62, octave: 2,
  },
  // A minor, low and slow: drones, and glass that shimmers like the aurora
  night: {
    root: 45, chords: [[0, 7, 12, 15], [-4, 3, 8, 12], [-2, 5, 10, 14], [0, 7, 10, 17], [-7, 0, 7, 15]],
    scale: [0, 3, 5, 7, 10, 12, 15, 17, 19], pad: 0.06, cutoff: 520,
    chordS: [24, 42], rest: [10, 24], phrase: [1, 4], step: 0.95, octave: 2,
  },
  // D minor climbing towards major: it builds with the break-up
  finale: {
    root: 50, chords: [[0, 7, 12, 15], [-2, 5, 10, 14], [-4, 3, 8, 12], [-5, 2, 7, 11], [0, 7, 12, 16]],
    scale: [0, 2, 3, 7, 10, 12, 14, 15, 19], pad: 0.05, cutoff: 600,
    chordS: [7, 10], rest: [1.5, 4], phrase: [3, 6], step: 0.45, octave: 2,
  },
  // C major, warm, with a gentle pulse
  spring: {
    root: 48, chords: [[0, 7, 12, 16], [-7, 0, 5, 9], [-3, 4, 9, 12], [-5, 2, 7, 11], [0, 4, 7, 14]],
    scale: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21], pad: 0.05, cutoff: 1400,
    chordS: [8, 12], rest: [3, 8], phrase: [3, 7], step: 0.5, octave: 2,
  },
};

interface Track { buffer: AudioBuffer | null; url: string | null }
interface Playing { mood: Mood; src: AudioBufferSourceNode; gain: GainNode }

export class Music {
  private kit: Kit;
  private synth: GainNode;                 // everything generated (muted while a file plays)
  private duck: GainNode;                  // pause, and the hush before the finale
  private padGain: GainNode; private padLp: BiquadFilterNode;
  private padOscs: OscillatorNode[][] = [];
  private mood: Mood = 'day';
  private chord: number[] = MOODS.day.chords[0];
  private chordI = 0;
  private nextChord = 0; private nextNote = 0; private nextPulse = 0; private nextShimmer = 0;
  private phraseLeft = 0; private degree = 4;
  private pulseI = 0;
  private activity = 0;                    // follows the skater's speed, slowly
  private t = 0;
  private tracks: Record<Mood, Track> = {
    day: { buffer: null, url: null }, night: { buffer: null, url: null },
    finale: { buffer: null, url: null }, spring: { buffer: null, url: null },
  };
  private playing: Playing | null = null;
  /** 0 to 1: how far the finale has built up. */
  intensity = 0;
  /** Set for the quiet moment when the finale starts. */
  hush = false;

  constructor(kit: Kit) {
    this.kit = kit;
    const ctx = kit.ctx;
    this.duck = ctx.createGain(); this.duck.connect(kit.music);
    this.synth = ctx.createGain(); this.synth.connect(this.duck);
    const send = ctx.createGain(); send.gain.value = 0.6;
    this.padLp = ctx.createBiquadFilter(); this.padLp.type = 'lowpass'; this.padLp.frequency.value = 900; this.padLp.Q.value = 0.6;
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0;
    this.padLp.connect(this.padGain); this.padGain.connect(this.synth);
    this.padGain.connect(send); send.connect(kit.reverbIn);
    for (let v = 0; v < 4; v++) {
      const f = midi(MOODS.day.root + this.chord[v]);
      const a = ctx.createOscillator(); a.type = 'triangle'; a.frequency.value = f; a.detune.value = -5 + v * 2;
      const b = ctx.createOscillator(); b.type = 'sine'; b.frequency.value = f; b.detune.value = 6 - v;
      const g = ctx.createGain(); g.gain.value = v === 0 ? 0.3 : 0.22;
      a.connect(g); b.connect(g); g.connect(this.padLp);
      a.start(); b.start();
      this.padOscs.push([a, b]);
    }
    const now = kit.now;
    this.nextChord = now + 12; this.nextNote = now + 4; this.nextPulse = now + 1; this.nextShimmer = now + 8;
  }

  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.chordI = 0;
    this.setChord(MOODS[mood].chords[0], 3.5);
    const now = this.kit.now;
    this.nextChord = now + rand(...MOODS[mood].chordS);
    this.nextNote = Math.min(this.nextNote, now + 3);
    this.phraseLeft = 0;
    this.applyTrack();
  }

  private setChord(chord: number[], glide: number): void {
    this.chord = chord;
    const root = MOODS[this.mood].root, now = this.kit.now;
    for (let v = 0; v < 4; v++) {
      const f = midi(root + chord[v]);
      for (const o of this.padOscs[v]) o.frequency.setTargetAtTime(f, now, glide);
    }
  }

  frame(dt: number, speed: number, paused: boolean): void {
    const kit = this.kit, m = MOODS[this.mood], now = kit.now;
    this.t += dt;
    this.activity += (clamp(speed / 22, 0, 1) - this.activity) * Math.min(1, dt * 0.15);
    kit.aim(this.duck.gain, paused ? 0.35 : this.hush ? 0.12 : 1, paused ? 0.2 : 1.2);
    if (paused) return;

    // the pad breathes
    const breathe = 0.78 + 0.22 * Math.sin(this.t * 0.31);
    const build = this.mood === 'finale' ? 0.5 + 1.6 * this.intensity : 1;
    kit.aim(this.padGain.gain, m.pad * breathe * build, 1.5);
    kit.aim(this.padLp.frequency, m.cutoff * (this.mood === 'finale' ? 0.7 + 2.6 * this.intensity : 0.9 + 0.3 * this.activity), 2);

    if (this.playing) return; // a file plays this mood: no generated notes

    if (now >= this.nextChord) {
      // mostly step to the next chord, sometimes jump
      this.chordI = (this.chordI + (Math.random() < 0.75 ? 1 : 2)) % m.chords.length;
      this.setChord(m.chords[this.chordI], this.mood === 'night' ? 4 : 2.5);
      this.nextChord = now + rand(...m.chordS);
    }
    if (now >= this.nextNote) this.note(m, now);
    if (now >= this.nextPulse) this.pulse(m, now);
    if (now >= this.nextShimmer) this.shimmer(m, now);
  }

  /** The melody: short phrases that wander up and down the scale, then a long rest. */
  private note(m: MoodDef, now: number): void {
    const kit = this.kit;
    if (this.phraseLeft <= 0) {
      this.phraseLeft = Math.round(rand(...m.phrase));
      // begin near the middle, on a note of the chord when possible
      this.degree = clamp(this.degree + Math.round(rand(-2, 2)), 2, m.scale.length - 3);
    }
    const stepBy = Math.random() < 0.7 ? (Math.random() < 0.5 ? -1 : 1) : Math.round(rand(-3, 3));
    this.degree = clamp(this.degree + stepBy, 0, m.scale.length - 1);
    const f = midi(m.root + 12 * m.octave + m.scale[this.degree]);
    const pan = rand(-0.5, 0.5);
    if (kit.can()) {
      if (this.mood === 'night') {
        // glass: slow to speak, long to fade
        kit.tone({ f, dur: rand(3.5, 5.5), a: 0.5, g: 0.035, pan, send: 0.9, bus: this.synth });
        if (Math.random() < 0.4) kit.tone({ f: f * 2, dur: 3, a: 0.8, g: 0.012, pan: -pan, send: 0.9, bus: this.synth });
      } else if (this.mood === 'spring') {
        kit.pluck(f, { dur: 1.6, g: 0.06, pan, send: 0.45, bus: this.synth, bright: 0.8 });
      } else if (this.mood === 'finale') {
        kit.bell(f, { dur: 2.6, g: 0.03 + 0.05 * this.intensity, pan, send: 0.7, bus: this.synth });
        if (this.intensity > 0.6) kit.tone({ type: 'triangle', f: f / 4, dur: 2.2, a: 0.05, g: 0.05, send: 0.4, bus: this.synth });
      } else {
        kit.bell(f, { dur: rand(2.4, 3.6), g: 0.045, pan, send: 0.75, bus: this.synth, bright: 0.7 });
        if (Math.random() < 0.18) kit.bell(f * 1.5, { t: 0.09, dur: 2.2, g: 0.02, pan: -pan, send: 0.8, bus: this.synth, bright: 0.5 });
      }
    }
    this.phraseLeft--;
    if (this.phraseLeft > 0) {
      const steps = [1, 1, 2, 2, 3, 4][Math.floor(Math.random() * 6)];
      this.nextNote = now + m.step * steps * rand(0.96, 1.04);
    } else {
      // skating fast brings the next phrase a little sooner
      const rest = rand(...m.rest) * (1 - 0.35 * this.activity);
      this.nextNote = now + rest * (Math.random() < 0.15 ? 2 : 1);
    }
  }

  /** Spring's soft arpeggio and the finale's low heartbeat. */
  private pulse(m: MoodDef, now: number): void {
    const kit = this.kit;
    if (this.mood === 'spring') {
      this.nextPulse = now + 0.5;
      this.pulseI++;
      if (Math.random() < 0.38 || !kit.can()) return; // dropouts keep it from being a machine
      const tone = this.chord[this.pulseI % 4] + (this.pulseI % 8 >= 4 ? 12 : 0);
      kit.pluck(midi(m.root + 12 + tone), { dur: 0.9, g: 0.028, pan: (this.pulseI % 2) * 0.5 - 0.25, send: 0.35, bus: this.synth, bright: 0.6 });
    } else if (this.mood === 'finale' && this.intensity > 0.05) {
      this.nextPulse = now + (1.05 - 0.6 * this.intensity);
      if (!kit.can()) return;
      kit.tone({ f: midi(m.root - 12 + this.chord[0]) * 1.5, f1: midi(m.root - 12 + this.chord[0]), dur: 0.5, a: 0.01, g: 0.07 + 0.1 * this.intensity, send: 0.25, bus: this.synth });
    } else {
      this.nextPulse = now + 1;
    }
  }

  /** Night only: a faint cluster of high glass, like light moving in the sky. */
  private shimmer(m: MoodDef, now: number): void {
    const kit = this.kit;
    this.nextShimmer = now + rand(9, 21);
    if (this.mood !== 'night' || kit.voices > 14) return;
    for (let i = 0; i < 3; i++) {
      const tone = this.chord[1 + i] + 24 + (Math.random() < 0.3 ? 12 : 0);
      kit.tone({ t: i * rand(0.3, 0.9), f: midi(m.root + tone), dur: rand(5, 7.5), a: 2, g: 0.011, pan: rand(-0.8, 0.8), detune: rand(-9, 9), send: 1, bus: this.synth });
    }
  }

  /** A warm chord swelling in: spring arrives. */
  swell(): void {
    const kit = this.kit, root = MOODS.spring.root;
    [0, 7, 12, 16, 19, 24].forEach((n, i) => {
      kit.tone({ type: 'triangle', t: i * 0.12, f: midi(root + n), dur: 6, a: 1.6, g: 0.035, pan: (i % 2) * 0.6 - 0.3, send: 0.7, bus: this.duck, must: true });
    });
  }

  /** The last notes. */
  resolve(): void {
    const kit = this.kit, root = MOODS.spring.root + 24;
    [0, 4, 7, 12, 16].forEach((n, i) => kit.bell(midi(root + n), { t: i * 0.22, dur: 3.5, g: 0.04, pan: (i % 2) * 0.5 - 0.25, send: 0.8, bus: this.duck, bright: 0.6, must: true }));
  }

  // ---------- files in place of a mood ----------
  setTrack(mood: Mood, url: string | null): void {
    const tr = this.tracks[mood];
    tr.url = url; tr.buffer = null;
    if (!url) { this.applyTrack(); return; }
    this.kit.load(url).then((buf) => {
      if (tr.url !== url) return; // replaced while loading
      tr.buffer = buf; this.applyTrack();
    }).catch((err) => console.warn('[audio] could not load track', mood, err));
  }

  /** Start, stop or keep the file of the current mood, crossfading with the generated music. */
  private applyTrack(): void {
    const kit = this.kit, ctx = kit.ctx, now = kit.now;
    const buf = this.tracks[this.mood].buffer;
    if (this.playing && (this.playing.mood !== this.mood || this.playing.src.buffer !== buf)) {
      const old = this.playing; this.playing = null;
      old.gain.gain.setTargetAtTime(0, now, 1);
      try { old.src.stop(now + 4); } catch { /* already stopped */ }
      setTimeout(() => { try { old.gain.disconnect(); old.src.disconnect(); } catch { /* gone */ } }, 4500);
    }
    if (buf && !this.playing) {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const gain = ctx.createGain(); gain.gain.value = 0;
      gain.gain.setTargetAtTime(1, now, 1);
      src.connect(gain); gain.connect(this.duck);
      src.start();
      this.playing = { mood: this.mood, src, gain };
    }
    this.synth.gain.setTargetAtTime(this.playing ? 0 : 1, now, 1);
  }
}
