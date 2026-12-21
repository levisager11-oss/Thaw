// The sounds that never stop: blades on ice, wind, the tool in use, and spring's water and birds.
// Their nodes are made once and only their parameters move.
import { Kit, clamp, rand } from './kit';

export interface FrameState {
  speed: number; slip: number; airborne: boolean; cutting: boolean; tool: number;
  night: number; zone: number; paused: boolean; spring: boolean;
  /** The lake the player is on ("home", "tarn", "bay"). */
  lake?: string;
}

/** Recorded ambience per lake: sample name (`setSample`) and how loud it sits. */
const AMBIENCE: Record<string, { sample: string; level: number }> = {
  tarn: { sample: 'amb_tarn', level: 0.5 },
  bay: { sample: 'amb_bay', level: 0.5 },
};

interface ToolLoop { tool: number; out: GainNode; level: number; stop(): void }

export class Loops {
  private kit: Kit;
  private skateBp: BiquadFilterNode; private skateGain: GainNode;
  private strideLfo: OscillatorNode; private strideDepth: GainNode;
  private carveGain: GainNode; private carveHp: BiquadFilterNode;
  private windLp: BiquadFilterNode; private windGain: GainNode;
  private water: { gain: GainNode } | null = null;
  private tool: ToolLoop | null = null;
  private amb = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; off: number }>();
  private pickT = 0;
  private birdT = 3;

  constructor(kit: Kit) {
    this.kit = kit;
    const ctx = kit.ctx;
    const send = ctx.createGain(); send.gain.value = 0.12;
    send.connect(kit.reverbIn);

    // blades: a narrow hiss that follows the speed, pulsing with the stride
    const white = kit.noiseLoop('white');
    this.skateBp = ctx.createBiquadFilter(); this.skateBp.type = 'bandpass'; this.skateBp.frequency.value = 1800; this.skateBp.Q.value = 1.1;
    const am = ctx.createGain(); am.gain.value = 0.65;
    this.strideLfo = ctx.createOscillator(); this.strideLfo.frequency.value = 1.6;
    this.strideDepth = ctx.createGain(); this.strideDepth.gain.value = 0.35;
    this.strideLfo.connect(this.strideDepth); this.strideDepth.connect(am.gain);
    this.strideLfo.start();
    this.skateGain = ctx.createGain(); this.skateGain.gain.value = 0;
    white.connect(this.skateBp); this.skateBp.connect(am); am.connect(this.skateGain);
    this.skateGain.connect(kit.loops); this.skateGain.connect(send);

    // carving and drifting: the wide harsh "shhhk" of an edge biting
    this.carveHp = ctx.createBiquadFilter(); this.carveHp.type = 'highpass'; this.carveHp.frequency.value = 2600; this.carveHp.Q.value = 0.5;
    this.carveGain = ctx.createGain(); this.carveGain.gain.value = 0;
    white.connect(this.carveHp); this.carveHp.connect(this.carveGain);
    this.carveGain.connect(kit.loops); this.carveGain.connect(send);

    // wind
    const pink = kit.noiseLoop('pink');
    this.windLp = ctx.createBiquadFilter(); this.windLp.type = 'lowpass'; this.windLp.frequency.value = 420; this.windLp.Q.value = 0.9;
    const gust = ctx.createOscillator(); gust.frequency.value = 0.11;
    const gustDepth = ctx.createGain(); gustDepth.gain.value = 140;
    gust.connect(gustDepth); gustDepth.connect(this.windLp.frequency); gust.start();
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    pink.connect(this.windLp); this.windLp.connect(this.windGain); this.windGain.connect(kit.loops);
  }

  frame(dt: number, s: FrameState): void {
    const kit = this.kit;
    kit.aim(kit.loops.gain, s.paused ? 0 : 1, 0.12);
    if (s.paused) return;

    const sp = clamp(s.speed / 27, 0, 1);
    const onIce = !s.airborne;
    const slip = Math.abs(s.slip);

    kit.aim(this.skateGain.gain, onIce && s.speed > 0.4 ? 0.03 + 0.15 * Math.pow(sp, 0.7) : 0, s.airborne ? 0.03 : 0.09);
    kit.aim(this.skateBp.frequency, 1500 + 3900 * sp, 0.15);
    kit.aim(this.strideLfo.frequency, 1.25 + 1.5 * sp, 0.3);
    kit.aim(this.strideDepth.gain, 0.42 - 0.24 * sp, 0.3);

    const carve = onIce ? clamp((slip - 1.1) / 7, 0, 1) : 0;
    kit.aim(this.carveGain.gain, carve * 0.26, 0.05);
    kit.aim(this.carveHp.frequency, 2200 + 2600 * carve, 0.1);

    const spring = s.spring ? 1 : 0;
    // the new lakes' recorded ambience takes over from the made wind once it has loaded
    const recorded = this.frameAmbience(dt, s);
    kit.aim(this.windGain.gain, (0.016 + 0.055 * sp + 0.028 * clamp(s.night, 0, 1)) * (1 - 0.5 * spring) * (recorded ? 0.3 : 1), 0.5);
    kit.aim(this.windLp.frequency, 380 + 950 * sp, 0.4);

    this.frameTool(dt, s);
    this.frameSpring(dt, s.spring);
  }

  // ---------- recorded ambience ----------
  /** Fades each lake's loop in on its own lake and out elsewhere (and stops it once silent). Returns whether one is playing here. */
  private frameAmbience(dt: number, s: FrameState): boolean {
    const kit = this.kit;
    let here = false;
    for (const [lake, def] of Object.entries(AMBIENCE)) {
      let a = this.amb.get(lake);
      const buf = kit.sampleBuffer(def.sample);
      const on = !!buf && s.lake === lake && !s.spring;
      if (!a) {
        if (!on || !buf) continue;
        const src = kit.ctx.createBufferSource();
        src.buffer = buf; src.loop = true;
        const gain = kit.ctx.createGain(); gain.gain.value = 0;
        src.connect(gain); gain.connect(kit.loops);
        src.start();
        a = { src, gain, off: 0 };
        this.amb.set(lake, a);
      }
      kit.aim(a.gain.gain, on ? def.level : 0, on ? 1.2 : 0.6);
      a.off = on ? 0 : a.off + dt;
      if (a.off > 5) {
        // faded out long ago: a silent loop still costs the sound card its mixing
        try { a.src.stop(); a.src.disconnect(); a.gain.disconnect(); } catch { /* gone */ }
        this.amb.delete(lake);
      }
      if (on) here = true;
    }
    return here;
  }

  // ---------- tools ----------
  private frameTool(dt: number, s: FrameState): void {
    const kit = this.kit;
    if (this.tool && (this.tool.tool !== s.tool || !s.cutting)) {
      // fade the old one; drop it when another tool takes over
      kit.aim(this.tool.out.gain, 0, 0.05);
      if (this.tool.tool !== s.tool) { this.tool.stop(); this.tool = null; }
    }
    if (!s.cutting) { this.pickT = 0; return; }
    if (s.tool <= 0) {
      // the ice pick is no loop: a chip, then another
      if ((this.pickT -= dt) <= 0) {
        this.pickT = rand(0.3, 0.4);
        const pan = rand(-0.2, 0.2);
        kit.noise({ type: 'highpass', f: 3200, dur: 0.045, g: 0.2, pan, send: 0.2 });
        kit.tone({ f: rand(2100, 2700), f1: 1500, dur: 0.07, g: 0.07, pan, send: 0.3 });
        kit.tone({ type: 'triangle', f: 210, f1: 120, dur: 0.07, g: 0.1, pan, send: 0.1 });
      }
      return;
    }
    if (!this.tool) this.tool = this.makeTool(s.tool);
    kit.aim(this.tool.out.gain, this.tool.level, 0.06);
  }

  private makeTool(tool: number): ToolLoop {
    const kit = this.kit, ctx = kit.ctx;
    const out = ctx.createGain(); out.gain.value = 0;
    out.connect(kit.loops);
    const send = ctx.createGain(); send.gain.value = 0.1;
    out.connect(send); send.connect(kit.reverbIn);
    const nodes: AudioNode[] = [out, send];
    const sources: AudioScheduledSourceNode[] = [];
    const osc = (type: OscillatorType, f: number) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start();
      nodes.push(o); sources.push(o); return o;
    };
    const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; nodes.push(g); return g; };
    const filter = (type: BiquadFilterType, f: number, q = 0.8) => {
      const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; nodes.push(b); return b;
    };
    const noise = (kind: 'white' | 'pink') => { const n = kit.noiseLoop(kind); nodes.push(n); sources.push(n); return n; };
    /** `lfo` moves `param` by ± depth. */
    const mod = (lfo: AudioNode, depth: number, param: AudioParam) => { const d = gain(depth); lfo.connect(d); d.connect(param); };
    let level = 0.2;

    if (tool === 1) {
      // hand saw: a rasp that pushes and pulls
      const n = noise('white'), bp = filter('bandpass', 1500, 2.2), am = gain(0.5);
      const stroke = osc('triangle', 2.9);
      mod(stroke, 0.5, am.gain); mod(stroke, 420, bp.frequency);
      const teeth = osc('sawtooth', 46), teethAm = gain(0);
      mod(teeth, 0.35, teethAm.gain);
      n.connect(bp); bp.connect(am); am.connect(teethAm); am.connect(out); teethAm.connect(out);
      level = 0.3;
    } else if (tool === 2) {
      // auger: a low grinding whirr
      const o = osc('sawtooth', 62), o2 = osc('sawtooth', 93.5), lp = filter('lowpass', 420, 1.5), mix = gain(0.5);
      o.connect(mix); o2.connect(mix); mix.connect(lp);
      const n = noise('pink'), bp = filter('bandpass', 520, 1.2), grind = gain(0.6);
      const turn = osc('sine', 9);
      mod(turn, 0.4, grind.gain); mod(turn, 4, o.frequency);
      n.connect(bp); bp.connect(grind); grind.connect(out); lp.connect(out);
      level = 0.3;
    } else if (tool === 3) {
      // chainsaw: a two-stroke buzz that wobbles under load
      const o = osc('sawtooth', 96), o2 = osc('square', 193), mix = gain(0.5), lp = filter('lowpass', 1900, 0.9), am = gain(0.55);
      const stroke = osc('square', 27), wobble = osc('sine', 0.7);
      mod(stroke, 0.45, am.gain); mod(wobble, 7, o.frequency); mod(wobble, 14, o2.frequency); mod(wobble, 2.5, stroke.frequency);
      const o2g = gain(0.35);
      o.connect(mix); o2.connect(o2g); o2g.connect(mix); mix.connect(lp); lp.connect(am); am.connect(out);
      const n = noise('white'), hp = filter('highpass', 3600), ng = gain(0.16);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      level = 0.17;
    } else if (tool === 4) {
      // hot-water drill: hiss and bubbles
      const n = noise('white'), hp = filter('highpass', 4200), hiss = gain(0.4);
      n.connect(hp); hp.connect(hiss); hiss.connect(out);
      const n2 = noise('pink'), bp = filter('bandpass', 650, 7), bub = gain(1.6);
      const l1 = osc('sine', 7.3), l2 = osc('triangle', 11.9);
      mod(l1, 260, bp.frequency); mod(l2, 180, bp.frequency); mod(l2, 0.6, bub.gain);
      n2.connect(bp); bp.connect(bub); bub.connect(out);
      const hum = osc('sine', 118), humG = gain(0.12);
      hum.connect(humG); humG.connect(out);
      level = 0.22;
    } else {
      // cutting rig: heavy, many blades
      const o = osc('sawtooth', 48), o2 = osc('sawtooth', 72.6), o3 = osc('square', 24), mix = gain(0.5), lp = filter('lowpass', 900, 1.1), am = gain(0.6);
      const beat = osc('square', 13.5);
      mod(beat, 0.35, am.gain);
      const o3g = gain(0.5);
      o.connect(mix); o2.connect(mix); o3.connect(o3g); o3g.connect(mix); mix.connect(lp); lp.connect(am); am.connect(out);
      const n = noise('white'), bp = filter('bandpass', 2300, 1.4), blades = gain(0.3);
      const whirl = osc('sawtooth', 21);
      mod(whirl, 0.3, blades.gain);
      n.connect(bp); bp.connect(blades); blades.connect(out);
      level = 0.2;
    }

    return {
      tool, out, level,
      stop: () => {
        const at = kit.now + 0.4;
        for (const src of sources) { try { src.stop(at); } catch { /* not started */ } }
        setTimeout(() => { for (const n of nodes) { try { n.disconnect(); } catch { /* gone */ } } }, 600);
      },
    };
  }

  // ---------- spring ----------
  private frameSpring(dt: number, spring: boolean): void {
    const kit = this.kit;
    if (!spring) { if (this.water) kit.aim(this.water.gain.gain, 0, 1); return; }
    if (!this.water) {
      // running meltwater: a bright trickle that never quite repeats
      const ctx = kit.ctx;
      const n = kit.noiseLoop('white');
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 2.5;
      const l1 = ctx.createOscillator(); l1.frequency.value = 5.3; l1.start();
      const l2 = ctx.createOscillator(); l2.type = 'triangle'; l2.frequency.value = 8.9; l2.start();
      const d1 = ctx.createGain(); d1.gain.value = 500; const d2 = ctx.createGain(); d2.gain.value = 380;
      l1.connect(d1); d1.connect(bp.frequency); l2.connect(d2); d2.connect(bp.frequency);
      const gain = ctx.createGain(); gain.gain.value = 0;
      n.connect(bp); bp.connect(gain); gain.connect(kit.loops);
      this.water = { gain };
    }
    kit.aim(this.water.gain.gain, 0.05, 2);
    if ((this.birdT -= dt) <= 0) { this.birdT = rand(1.8, 6.5); this.bird(); }
  }

  /** One bird: a few quick whistled notes. */
  bird(): void {
    const kit = this.kit;
    if (!kit.can()) return;
    const pan = rand(-0.9, 0.9), base = rand(2600, 4300), far = rand(0.35, 1);
    const kind = Math.floor(Math.random() * 3);
    const notes = kind === 0 ? 2 + Math.floor(Math.random() * 3) : kind === 1 ? 5 + Math.floor(Math.random() * 4) : 1;
    let t = 0;
    for (let i = 0; i < notes; i++) {
      const len = kind === 1 ? 0.045 : kind === 2 ? 0.28 : rand(0.07, 0.13);
      const f = base * (kind === 1 ? 1 + 0.05 * (i % 2) : rand(0.85, 1.2));
      const up = kind === 2 ? 1.35 : Math.random() < 0.5 ? 1.25 : 0.8;
      kit.tone({ t, f, f1: f * up, dur: len, a: 0.01, g: 0.035 * far, pan, send: 0.6 });
      t += len + (kind === 1 ? 0.02 : rand(0.03, 0.09));
    }
  }
}
