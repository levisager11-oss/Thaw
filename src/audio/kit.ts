// The sound engine's toolbox: the mixer (master, sfx, music, reverb), shared noise, and small
// one-shot voices (tone, noise burst, bell, pluck) that free themselves when they are over.

export const MAX_VOICES = 24;

type Ctx = AudioContext;

export interface VoiceOut {
  t?: number;        // seconds from now
  g: number;         // peak gain
  pan?: number;      // -1 to 1
  send?: number;     // share sent to the reverb, 0 to 1
  bus?: AudioNode;   // where the dry sound goes (default: sfx)
  must?: boolean;    // play even when the voice cap is reached
}
export interface ToneOpts extends VoiceOut {
  type?: OscillatorType;
  f: number; f1?: number; glide?: number; // pitch from f to f1 within `glide` seconds (default: dur)
  dur: number; a?: number;                // length and attack, seconds
  lp?: number;                            // optional low-pass
  detune?: number;
}
export interface NoiseOpts extends VoiceOut {
  buf?: 'white' | 'pink';
  type: BiquadFilterType; f: number; f1?: number; q?: number;
  dur: number; a?: number;
}
export interface BellOpts extends VoiceOut { dur: number; bright?: number }

const TINY = 0.0001;
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export class Kit {
  readonly ctx: Ctx;
  readonly master: GainNode;
  readonly sfx: GainNode;
  readonly music: GainNode;
  /** The continuous layers (skates, wind, tools); silenced while the game is paused. */
  readonly loops: GainNode;
  readonly reverbIn: GainNode;
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
  voices = 0;

  private samples = new Map<string, AudioBuffer>();
  private gates = new Map<string, number>();
  private aimed = new WeakMap<AudioParam, number>();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4;
    comp.attack.value = 0.006; comp.release.value = 0.22;
    this.master = ctx.createGain();
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.loops = ctx.createGain(); this.loops.connect(this.sfx);

    this.white = makeNoise(ctx, 2, false);
    this.pink = makeNoise(ctx, 3, true);

    // one reverb for everything: a wide, cold, open lake
    this.reverbIn = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx, 2.9);
    const ret = ctx.createGain(); ret.gain.value = 0.55;
    this.reverbIn.connect(conv); conv.connect(ret); ret.connect(this.master);
  }

  get now(): number { return this.ctx.currentTime; }
  can(): boolean { return this.voices < MAX_VOICES; }

  /** True at most once per `s` seconds for a name: keeps repeated events from piling up. */
  gate(name: string, s: number): boolean {
    const t = this.now, last = this.gates.get(name);
    if (last !== undefined && t - last < s && t >= last) return false;
    this.gates.set(name, t);
    return true;
  }

  /** Move a parameter towards a value smoothly; skipped when it is already aimed there. */
  aim(p: AudioParam, v: number, tc = 0.08): void {
    const last = this.aimed.get(p);
    if (last !== undefined && Math.abs(last - v) <= Math.abs(v) * 0.01 + 1e-5) return;
    this.aimed.set(p, v);
    p.setTargetAtTime(v, this.now, tc);
  }

  // ---------- files in place of built-in sounds ----------
  setSampleBuffer(name: string, buf: AudioBuffer | null): void {
    if (buf) this.samples.set(name, buf); else this.samples.delete(name);
  }
  /** The decoded file set for a sound, if it has loaded. */
  sampleBuffer(name: string): AudioBuffer | null { return this.samples.get(name) ?? null; }
  /** Plays the file set for this sound, if any. Returns whether it did. */
  sample(name: string, g = 1, rate = 1, pan = 0, send = 0.15): boolean {
    const buf = this.samples.get(name);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.playbackRate.value = rate;
    const out = this.out({ g: 1, pan, send, must: true }, this.now, buf.duration / Math.max(0.1, rate), [src]);
    if (!out) return true;
    const gain = this.ctx.createGain(); gain.gain.value = g;
    src.connect(gain); gain.connect(out);
    src.start();
    return true;
  }
  async load(url: string): Promise<AudioBuffer> {
    const res = await fetch(url);
    const data = await res.arrayBuffer();
    return await this.ctx.decodeAudioData(data);
  }

  // ---------- voices ----------
  /** The end of a voice's chain: (pan) → dry bus and reverb. Disconnects everything when the voice is over. */
  private out(o: VoiceOut, t0: number, life: number, nodes: AudioNode[]): AudioNode | null {
    if (!o.must && this.voices >= MAX_VOICES) return null;
    const ctx = this.ctx;
    const head = ctx.createGain();
    let tail: AudioNode = head;
    nodes.push(head);
    if (o.pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1);
      head.connect(p); tail = p; nodes.push(p);
    }
    tail.connect(o.bus ?? this.sfx);
    const send = o.send ?? 0.15;
    if (send > 0) {
      const s = ctx.createGain(); s.gain.value = send;
      tail.connect(s); s.connect(this.reverbIn); nodes.push(s);
    }
    this.voices++;
    const ms = Math.max(0, t0 + life - this.now) * 1000 + 200;
    setTimeout(() => {
      this.voices--;
      for (const n of nodes) { try { n.disconnect(); } catch { /* already gone */ } }
    }, ms);
    return head;
  }

  private env(p: AudioParam, t0: number, a: number, peak: number, dur: number): void {
    p.setValueAtTime(TINY, t0);
    p.linearRampToValueAtTime(Math.max(TINY, peak), t0 + Math.min(a, dur * 0.5));
    p.exponentialRampToValueAtTime(TINY, t0 + dur);
  }

  tone(o: ToneOpts): void {
    const ctx = this.ctx, t0 = this.now + (o.t ?? 0), nodes: AudioNode[] = [];
    const out = this.out(o, t0, o.dur, nodes);
    if (!out) return;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(1, o.f), t0);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + (o.glide ?? o.dur));
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    this.env(g.gain, t0, o.a ?? 0.005, o.g, o.dur);
    nodes.push(osc, g);
    if (o.lp) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp;
      osc.connect(lp); lp.connect(g); nodes.push(lp);
    } else osc.connect(g);
    g.connect(out);
    osc.start(t0); osc.stop(t0 + o.dur + 0.05);
  }

  noise(o: NoiseOpts): void {
    const ctx = this.ctx, t0 = this.now + (o.t ?? 0), nodes: AudioNode[] = [];
    const out = this.out(o, t0, o.dur, nodes);
    if (!out) return;
    const buf = o.buf === 'pink' ? this.pink : this.white;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type; f.Q.value = o.q ?? 0.8;
    f.frequency.setValueAtTime(Math.max(10, o.f), t0);
    if (o.f1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t0 + o.dur);
    const g = ctx.createGain();
    this.env(g.gain, t0, o.a ?? 0.004, o.g, o.dur);
    src.connect(f); f.connect(g); g.connect(out);
    nodes.push(src, f, g);
    src.start(t0, Math.random() * Math.max(0.01, buf.duration - 0.1)); src.stop(t0 + o.dur + 0.05);
  }

  /** A struck bell or glass: a few inharmonic partials dying at different speeds. */
  bell(f: number, o: BellOpts): void {
    const ctx = this.ctx, t0 = this.now + (o.t ?? 0), nodes: AudioNode[] = [];
    const out = this.out(o, t0, o.dur, nodes);
    if (!out) return;
    const bright = o.bright ?? 1;
    const parts: [number, number, number][] = [[1, 1, 1], [2.76, 0.32 * bright, 0.55], [5.4, 0.13 * bright, 0.3]];
    for (const [ratio, level, life] of parts) {
      if (f * ratio > 14000 || level <= 0.001) continue;
      const osc = ctx.createOscillator(); osc.frequency.value = f * ratio;
      const g = ctx.createGain();
      this.env(g.gain, t0, 0.003, o.g * level, o.dur * life);
      osc.connect(g); g.connect(out); nodes.push(osc, g);
      osc.start(t0); osc.stop(t0 + o.dur * life + 0.05);
    }
  }

  /** A soft plucked string: bright at the start, closing quickly. */
  pluck(f: number, o: BellOpts): void {
    const ctx = this.ctx, t0 = this.now + (o.t ?? 0), nodes: AudioNode[] = [];
    const out = this.out(o, t0, o.dur, nodes);
    if (!out) return;
    const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = f;
    const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth'; osc2.frequency.value = f; osc2.detune.value = 6;
    const mix = ctx.createGain(); mix.gain.value = 0.25;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(Math.min(9000, f * 6 * (o.bright ?? 1)), t0);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, f * 1.2), t0 + o.dur * 0.6);
    const g = ctx.createGain();
    this.env(g.gain, t0, 0.004, o.g, o.dur);
    osc.connect(lp); osc2.connect(mix); mix.connect(lp); lp.connect(g); g.connect(out);
    nodes.push(osc, osc2, mix, lp, g);
    osc.start(t0); osc.stop(t0 + o.dur + 0.05);
    osc2.start(t0); osc2.stop(t0 + o.dur + 0.05);
  }

  /** A looping noise source that runs for good (for the continuous layers). */
  noiseLoop(kind: 'white' | 'pink'): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = kind === 'pink' ? this.pink : this.white;
    src.loop = true;
    src.start(0, Math.random());
    return src;
  }
}

function makeNoise(ctx: Ctx, seconds: number, pink: boolean): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (pink) {
      // Paul Kellet's cheap pink filter
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
    } else d[i] = w;
  }
  return buf;
}

/** Reverb of an open frozen lake: a long dark tail, and faint echoes off the far shores. */
function makeImpulse(ctx: Ctx, seconds: number): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, n, sr);
  const pre = Math.floor(sr * 0.018);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    const echoes = ch === 0 ? [0.31, 0.83] : [0.37, 0.74];
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const decay = Math.pow(1 - t / seconds, 2.2) * Math.exp(-t * 1.5);
      const k = Math.min(0.92, 0.25 + t * 0.35);     // the tail gets darker
      lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
      let v = lp * decay * 1.6;
      for (const e of echoes) {
        const dt = t - e;
        if (dt > 0 && dt < 0.05) v += (Math.random() * 2 - 1) * 0.18 * (1 - dt / 0.05) * Math.exp(-e * 1.2);
      }
      d[i] = v;
    }
  }
  return buf;
}
