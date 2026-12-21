// Thaw's sound: synthesised in the browser with WebAudio. The one exception is two recorded ambience
// loops (public/audio/tarn.mp3, bay.mp3) for the new lakes; the made wind stands in until they load.
//
//   createAudio(bus) → AudioAPI
//
// Nothing is made before unlock() (browsers only allow sound after a tap or key press), and every
// call is safe before that and where WebAudio is missing.
//
// Parts:   kit.ts    mixer (master → sfx / music, reverb), noise, one-shot voices
//          loops.ts  blades on ice, wind, the tool in use, spring water and birds
//          sfx.ts    one sound per game event
//          music.ts  generated music in four moods
//
// Hooks for real audio later:
//   setTrack('day' | 'night' | 'finale' | 'spring', url)   a looping file plays instead of that mood
//   setSample(name, url)                                   a file plays instead of a built-in sound
// Both take null to go back to the synth. Sample names (mostly the event's name):
//   coins (offline / gift), coinsCrew, sell, bought, trick, flow, jump, land, landBad, driftStart,
//   driftEnd, splash, cutDone, blockLoaded, findFreed, findSeen, page, sledFull, tooDeep, deny,
//   stationPlaced, pileCollected, hull, enterShore, zone, dayPhase, crack, crackBig,
//   amb_tarn, amb_bay (recorded ambience loops of High Tarn and Whalebone Bay, played by loops.ts),
//   finale0, finale1, finale2, finale3, click, open, close, buy, peerJoin, peerLeave
import type { AudioAPI, Bus, GameEvents } from '../core/types';
import { Kit, clamp } from './kit';
import { Loops } from './loops';
import { Music, type Mood } from './music';
import { createSfx, type Handlers, type SfxState } from './sfx';

interface Engine { kit: Kit; loops: Loops; music: Music; sfx: Handlers }

const EVENTS: (keyof GameEvents)[] = [
  'coins', 'trick', 'flow', 'jump', 'land', 'driftStart', 'driftEnd', 'splash', 'cutStart', 'cutStop',
  'cutDone', 'blockLoaded', 'findFreed', 'findSeen', 'page', 'sledFull', 'tooDeep', 'sell', 'bought',
  'stationPlaced', 'pileCollected', 'hull', 'enterShore', 'leaveShore', 'zone', 'dayPhase', 'crack',
  'finale', 'toast', 'ui', 'net', 'peer', 'saved', 'orderDone', 'star', 'starCaught', 'starGone', 'gust', 'thin',
];

/** Seconds of pause after which the sound engine goes to sleep altogether. */
const SLEEP_AFTER_S = 20;

export function createAudio(bus: Bus): AudioAPI {
  let engine: Engine | null = null;
  let failed = false;
  let volumes = { master: 0.8, sfx: 0.9, music: 0.6 };
  const state: SfxState = { finale: -1 };
  const pendingTracks = new Map<Mood, string | null>();
  const pendingSamples = new Map<string, string | null>();
  // a lake's recorded ambience (amb_<lake>) is fetched only once the player is on that lake, after the first tap
  const lakeSamples = new Map<string, string>();
  let hidden = false, asleep = false, pausedFor = 0, since = 0;

  const applyVolumes = () => {
    if (!engine) return;
    const { kit } = engine;
    kit.master.gain.setTargetAtTime(clamp(volumes.master, 0, 1), kit.now, 0.05);
    kit.sfx.gain.setTargetAtTime(clamp(volumes.sfx, 0, 1), kit.now, 0.05);
    kit.music.gain.setTargetAtTime(clamp(volumes.music, 0, 1), kit.now, 0.05);
  };

  const sleep = () => {
    if (!engine || asleep) return;
    asleep = true;
    try { void Promise.resolve(engine.kit.ctx.suspend()).catch(() => {}); } catch { /* closed */ }
  };
  const wake = () => {
    if (!engine || hidden) return;
    if (!asleep && engine.kit.ctx.state === 'running') return;
    asleep = false;
    try { void Promise.resolve(engine.kit.ctx.resume()).catch(() => {}); } catch { /* closed */ }
  };

  const loadSample = (name: string, url: string | null) => {
    if (!engine) return;
    const { kit } = engine;
    if (!url) { kit.setSampleBuffer(name, null); return; }
    kit.load(url).then((buf) => kit.setSampleBuffer(name, buf))
      .catch((err) => console.warn('[audio] could not load sample', name, err));
  };

  // every game event goes to its sound, once there is an engine
  for (const type of EVENTS) {
    bus.on(type, (e: any) => {
      if (!engine || hidden) return;
      if (asleep) { if (type === 'ui') { pausedFor = 0; wake(); } else return; }
      try { (engine.sfx[type] as ((e: any) => void) | undefined)?.(e); } catch (err) { console.error('[audio]', type, err); }
    });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden) sleep(); else { pausedFor = 0; wake(); }
    });
  }

  return {
    unlock() {
      if (engine) { wake(); return; }
      if (failed) return;
      try {
        const g = globalThis as any;
        const Ctor: typeof AudioContext | undefined = g.AudioContext ?? g.webkitAudioContext;
        if (!Ctor) { failed = true; return; }
        const ctx = new Ctor({ latencyHint: 'interactive' });
        const kit = new Kit(ctx);
        const loops = new Loops(kit);
        const music = new Music(kit);
        engine = { kit, loops, music, sfx: createSfx(kit, music, loops, state) };
        kit.master.gain.value = clamp(volumes.master, 0, 1);
        kit.sfx.gain.value = clamp(volumes.sfx, 0, 1);
        kit.music.gain.value = clamp(volumes.music, 0, 1);
        for (const [mood, url] of pendingTracks) music.setTrack(mood, url);
        for (const [name, url] of pendingSamples) loadSample(name, url);
        pendingTracks.clear(); pendingSamples.clear();
        if (ctx.state !== 'running') void Promise.resolve(ctx.resume()).catch(() => {});
      } catch (err) {
        failed = true; engine = null;
        console.warn('[audio] no sound:', err);
      }
    },

    setVolumes(master, sfx, music) {
      volumes = { master, sfx, music };
      applyVolumes();
    },

    frame(dt, s) {
      if (!engine || hidden) return;
      const amb = lakeSamples.size ? lakeSamples.get('amb_' + s.lake) : undefined;
      if (amb) { lakeSamples.delete('amb_' + s.lake); loadSample('amb_' + s.lake, amb); }
      // a long pause puts the engine to sleep; anything else wakes it
      if (s.paused) { pausedFor += dt; if (pausedFor > SLEEP_AFTER_S) { sleep(); return; } }
      else if (pausedFor > 0 || asleep) { pausedFor = 0; wake(); }
      if (asleep) return;

      // parameters only need to move about 25 times a second
      since += dt;
      if (since < 0.04) return;
      const step = Math.min(since, 0.25);
      since = 0;
      try {
        const { loops, music } = engine;
        loops.frame(step, s);
        // once the game itself says "spring", the ending is over (a new winter may follow)
        if (state.finale >= 5 && s.spring) state.finale = -1;
        const mood: Mood = state.finale >= 0 && state.finale <= 2 ? 'finale'
          : s.spring || state.finale >= 3 ? 'spring'
          : s.night > 0.5 ? 'night' : 'day';
        music.setMood(mood);
        music.frame(step, s.speed, s.paused);
      } catch (err) {
        console.error('[audio] frame', err);
      }
    },

    setTrack(name, url) {
      if (!engine) { pendingTracks.set(name, url); return; }
      engine.music.setTrack(name, url);
    },

    setSample(name, url) {
      if (name.startsWith('amb_')) {
        lakeSamples.delete(name);
        if (url) { lakeSamples.set(name, url); return; }
      }
      if (!engine) { pendingSamples.set(name, url); return; }
      loadSample(name, url);
    },
  };
}
