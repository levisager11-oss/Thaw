// Puts the parts together: the rules, the view, the interface, sound, co-op, saving and the ending.
import { createAudio } from './audio/audio';
import { QUALITY, TOOLS, stationCost as _sc, type Quality, type StationKind, type UpgradeKind } from './core/config';
import { createBus } from './core/events';
import { currentGoal } from './core/goals';
import { createInput } from './core/input';
import { Pacer, capFor, mayRaiseQuality, saverRatio, startQualityFor } from './core/pace';
import { LAKES, clockTime, type LakeId } from './core/lakes';
import { createSim, type Sim } from './core/sim';
import { applyLake, clearSave, lakeKind, loadGame, loadLake, loadSettings, newBody, newGame, readLake, saveGame, saveSettings } from './core/state';
import type { GameAPI, GameState, InputState, NetMsg, Settings, TouchInput } from './core/types';
import { World } from './core/world';
import { createNet } from './net/net';
import { Recorder } from './record/recorder';
import { cracksSize } from './render/stage';
import { startTextures } from './render/texwork';
import { CAM_MODES, GameView, SPRING, WINTER, type FinaleLook } from './render/view';
import { connectToki } from './toki';
import { createUI } from './ui/ui';
import * as THREE from 'three';

const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
const FIRST_TIME = 0.27; // a new game starts just after noon: light for the first trip, and the first sunset and aurora a few minutes away
const MORNING = 0.09;

function startQuality(s: Settings): Quality {
  const small = Math.min(window.innerWidth, window.innerHeight) < 520 || matchMedia('(pointer: coarse)').matches;
  return startQualityFor(s.quality, small, s.batterySaver);
}

/**
 * Builds the game. `built` is called once the interface is in place; the promise is kept when the loop runs
 * (the first picture waits for the ice's textures).
 */
export async function startThaw(canvas: HTMLCanvasElement, uiRoot: HTMLElement, built?: () => void): Promise<void> {
  const qs = new URLSearchParams(location.search);
  const settings = loadSettings();
  const quality0 = startQuality(settings);
  // the ice's textures are made by workers while the lake, the land and the models are built here;
  // a worker only gets going once this thread lets go for a moment, so wait for them to start (not for long)
  const tex = startTextures(cracksSize(quality0));
  await Promise.race([tex.running, new Promise<void>((go) => setTimeout(go, 120))]);
  const bus = createBus();
  const audio = createAudio(bus);
  const net = createNet(bus);
  const loaded = loadGame(settings);
  const fresh = loaded ?? newGame(settings);
  const state: GameState = fresh.state;
  let world: World = fresh.world;
  if (!loaded) state.lake.time = FIRST_TIME;
  state.mode = 'intro';

  const touch: TouchInput = { stickActive: false, stickX: 0, stickY: 0, drift: false, action: false, jumpQueued: false };
  const input = createInput(canvas, touch);
  let sim: Sim = createSim(state, world, bus, net);
  const view = new GameView(canvas, state, world, bus, quality0, null);
  view.stage.maxRatio = saverRatio(settings.batterySaver);
  const recorder = new Recorder(canvas, bus);
  audio.setVolumes(settings.master, settings.sfx, settings.music);
  // recorded ambience of the two mountain/sea lakes; each is loaded after the first tap once the player is on its
  // lake, and the made wind stays if a file fails
  audio.setSample('amb_tarn', `${import.meta.env.BASE_URL}audio/tarn.mp3`);
  audio.setSample('amb_bay', `${import.meta.env.BASE_URL}audio/bay.mp3`);

  let offlineEarned = 0;
  if (loaded && loaded.awayS > 90 && !state.lake.finished) offlineEarned = sim.creditOffline(loaded.awayS);
  if (state.lake.finished) { view.look = { ...SPRING }; world.openAll(); }

  // ---------- what the interface may do ----------
  const api: GameAPI = {
    state, bus, input: input.state, touch, net, audio,
    nextCost: (k: UpgradeKind) => sim.nextCost(k),
    buy: (k: UpgradeKind) => { const ok = sim.buy(k); if (ok) save(); return ok; },
    stationCost: (k: StationKind) => sim.stationCost(k),
    buyStation: (k: StationKind) => { const ok = sim.buyStation(k); if (ok) save(); return ok; },
    placeStation: (k: StationKind) => { const ok = sim.placeStation(k); if (ok) save(); return ok; },
    setPaused: (p: boolean) => { state.paused = p; if (p) save(); },
    startGame: () => {
      if (state.mode !== 'intro') return;
      state.mode = state.lake.finished ? 'spring' : 'play';
      view.shot = null;
      audio.unlock();
    },
    skipFinale: () => endFinale(),
    resetSave: () => { resetting = true; net.leave(); clearSave(); location.reload(); },
    setSetting: (key, value) => {
      (settings as any)[key] = value;
      saveSettings(settings);
      if (key === 'master' || key === 'sfx' || key === 'music') audio.setVolumes(settings.master, settings.sfx, settings.music);
      if (key === 'quality' || key === 'batterySaver') {
        autoQ.locked = settings.quality !== 'auto';
        view.stage.maxRatio = saverRatio(settings.batterySaver);
        view.setQuality(startQuality(settings)); view.stage.resScale = 1; view.resize();
      }
      if (key === 'name' && net.status === 'open') net.send({ k: 'hi', name: settings.name || 'Skater', color: 0 });
    },
    setRecording: (on: boolean) => { state.recording = on; if (!on) { recorder.stop(); view.camMode = 'chase'; autopilot = false; } },
    mapInfo: () => {
      const finds: { x: number; z: number; depth: number; wanted: boolean }[] = [];
      const orders = state.player.orders;
      for (const id of world.seen) {
        if (world.freed.has(id)) continue;
        const o = world.objects[id];
        let wanted = false;
        for (const q of orders) if (q.kind === 'find' && q.id === o.type && q.have < q.need) { wanted = true; break; }
        finds.push({ x: o.x, z: o.z, depth: o.depth, wanted });
      }
      return { finds, stations: state.lake.stations };
    },
    sweptShare: () => world.sweptShare(),
    project: (x, y, z) => view.project(x, y, z),
    offlineEarned,
    mapExtra: () => ({ springs: world.springs, leads: world.leads.map((l) => world.leadNow(l, world.leadT)) }),
    lakeDef: () => world.def,
    lakeOpen: (id: LakeId) => lakeOpen(id),
    travelBlock: (id: LakeId) => travelBlock(id),
    travel: (id: LakeId) => travel(id),
    guidePoint: () => (state.mode === 'play' ? currentGoal(state, false, world)?.at ?? null : null),
    goal: (touch: boolean) => currentGoal(state, touch, world),
  };

  // ---------- the other lakes ----------
  function lakeOpen(id: LakeId): boolean {
    return state.player.tool >= LAKES[id].unlockTool || state.player.visited.includes(id);
  }
  function travelBlock(id: LakeId): string | null {
    if (world.kind === id) return 'You are here';
    if (!lakeOpen(id)) return `Opens with the ${TOOLS[LAKES[id].unlockTool].name.toLowerCase()}`;
    if (state.guest) return 'Your friend chooses the lake';
    if (state.mode === 'spring') return null;
    if (state.mode !== 'play') return 'Not now';
    if (!state.nearShore) return 'Set off from the cabin';
    return null;
  }
  function travel(id: LakeId): boolean {
    if (travelBlock(id) !== null) return false;
    if (finaleT >= 0) endFinale();
    state.lake.leftT = Date.now();
    save();
    const next = loadLake(id);
    next.lake.leftT = 0;
    state.lake = next.lake;
    Object.assign(state.body, next.body);
    state.sled.x = state.body.x; state.sled.z = state.body.z + 3.4; state.sled.heading = state.body.heading;
    const first = !state.player.visited.includes(id);
    if (first) state.player.visited.push(id);
    swapWorld(next.world);
    view.snapCamera();
    if (next.awayS > 90 && !state.lake.finished) {
      const n = sim.creditOffline(next.awayS);
      if (n > 0) bus.emit('toast', { text: `Your crews here earned ${n.toLocaleString('en-US')} coins while you were away.`, kind: 'good' });
    }
    if (net.status === 'open' && net.isHost) sendWorld();
    bus.emit('lake', { id, first });
    save();
    return true;
  }
  function sendWorld(to?: string): void {
    net.send({ k: 'world', lake: state.lake, cut: world.packCut(), snow: world.packSnow(), time: state.lake.time }, to);
  }

  // ---------- saving ----------
  let resetting = false, saveT = 0;
  function save(): void {
    if (resetting) return;
    try { saveGame(state, world); bus.emit('saved', {}); } catch (err) { console.warn('[thaw] save failed', err); }
    saveT = 0;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', () => save());

  // ---------- co-op ----------
  function swapWorld(next: World): void {
    world = next;
    sim = createSim(state, world, bus, net);
    view.setWorld(world);
    state.hullFreed = state.lake.hull.length;
    if (state.lake.finished) { view.look = { ...SPRING }; world.openAll(); if (state.mode !== 'intro') state.mode = 'spring'; }
    else { view.look = { ...WINTER }; if (state.mode !== 'intro') state.mode = 'play'; }
    finaleT = -1;
  }
  function placeAtSpawn(): void {
    const side = (Math.random() - 0.5) * 16;
    Object.assign(state.body, newBody(world.kind), { x: world.def.spawn.x + side });
    state.sled.x = state.body.x; state.sled.z = state.body.z + 3.4; state.sled.heading = 0;
    view.snapCamera();
  }
  function sayHi(to?: string): void { net.send({ k: 'hi', name: settings.name || 'Skater', color: 0 }, to); }

  net.onMessage((from: string, msg: NetMsg) => {
    if (msg.k === 'needWorld') {
      if (net.isHost) sendWorld(from);
      sayHi(from);
      return;
    }
    if (msg.k === 'world') {
      if (!state.guest || !msg.lake || !Number.isFinite(msg.lake.seed)) return;
      const w = new World(msg.lake.seed, lakeKind(msg.lake));
      const lake = readLake(msg.lake, w);
      applyLake(w, lake, msg.cut, msg.snow);
      lake.time = typeof msg.time === 'number' && Number.isFinite(msg.time) ? ((msg.time % 1) + 1) % 1 : lake.time;
      state.lake = lake;
      swapWorld(w);
      placeAtSpawn();
      const first = !state.player.visited.includes(w.kind);
      if (first) state.player.visited.push(w.kind);
      bus.emit('lake', { id: w.kind, first });
      bus.emit('toast', { text: w.kind === 'home' ? 'You are on your friend’s lake. Coins and upgrades you earn are yours to keep.' : `Your friend took everyone to ${w.def.name}. Coins and upgrades you earn are yours to keep.`, kind: 'good' });
      return;
    }
    sim.onNet(from, msg);
  });
  bus.on('peer', (e) => {
    if (!e.joined) sim.peerLeft(e.id);
    else sayHi(e.id);
    if (e.id !== net.id) bus.emit('toast', { text: e.joined ? `${e.name || 'A friend'} joined the lake` : `${e.name || 'A friend'} left`, kind: 'info' });
  });
  bus.on('net', (e) => {
    if (e.status === 'open' && !net.isHost && !state.guest) {
      save();                      // keep my own lake before stepping onto a friend's
      state.guest = true;
      net.send({ k: 'needWorld' });
      sayHi();
    } else if (e.status === 'open' && net.isHost) {
      sayHi();
    } else if ((e.status === 'closed' || e.status === 'off' || e.status === 'error') && state.guest) {
      save();                      // as a guest this stores only what I earned
      state.guest = false;
      state.remotes.clear();
      const mine = loadGame(settings) ?? newGame(settings);
      state.lake = mine.state.lake;
      Object.assign(state.body, mine.state.body);
      Object.assign(state.sled, mine.state.sled);
      swapWorld(mine.world);
      view.snapCamera();
      bus.emit('lake', { id: world.kind, first: false });
    } else if (e.status !== 'open' && e.status !== 'connecting') {
      state.remotes.clear();
    }
  });
  connectToki({ bus, state, net }, {
    hostRoom: () => net.host(settings.name || 'Skater'),
    joinRoom: (code) => { net.join(code, settings.name || 'Skater').catch(() => { /* the interface shows the reason */ }); },
    setName: (name) => { if (!settings.name) { settings.name = name.slice(0, 24); } },
  });

  // ---------- the ending ----------
  let finaleT = -1, finaleStage = 0, finaleA = 0, erupted = 0;
  const shot = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 50 };
  bus.on('finale', (e) => {
    if (e.stage === 0 && finaleT < 0) {
      finaleT = 0; finaleStage = 0; erupted = 0;
      finaleA = Math.atan2(state.body.x, state.body.z);
      state.lake.finishS = state.lake.finishS || state.lake.playS;
      save();
    }
  });
  function stageTo(n: number): void { if (finaleStage < n) { finaleStage = n; bus.emit('finale', { stage: n }); } }
  function towardsMorning(dt: number): void {
    let d = clockTime(world.def, MORNING) - state.lake.time;
    d -= Math.round(d); // the short way round the clock
    if (Math.abs(d) > 0.004) state.lake.time = (((state.lake.time + Math.sign(d) * Math.min(Math.abs(d), dt * 0.035)) % 1) + 1) % 1;
  }
  function runFinale(dt: number): void {
    const T = (finaleT += dt);
    const L: FinaleLook = view.look;
    finaleA += dt * 0.07;
    let radius = 78, height = 40, ty = 2, fov = 50;
    const K = finaleScale();
    if (T < 3) { L.glow = T / 3; }
    if (T >= 3) {
      stageTo(1);
      L.crackR = smooth((T - 3) / 9.5) * 560; L.glow = 1.1;
      radius = 95 + smooth((T - 3) / 9) * 60; height = 48 + smooth((T - 3) / 9) * 55;
    }
    if (T >= 12) {
      stageTo(2);
      L.gap = smooth((T - 12) / 10) * 0.5;
      L.rise = smooth((T - 13.5) / 7.5);
      L.frost = 1 - smooth((T - 13) / 12) * 0.75;
      L.fade = Math.max(0, 1 - Math.abs(T - 14.2) / 1.3) * 0.55;
      if (T > 13.5 && T < 19 && T - 13.5 > erupted * 0.5) { erupted++; view.eruption(1.2 - erupted * 0.08); }
      view.addShake(dt * (T < 20 ? 1.4 : 0));
      radius = 150 - smooth((T - 12) / 6) * 62; height = 100 - smooth((T - 12) / 6) * 76; ty = 2 + L.rise * 9;
    }
    if (T >= 22) {
      stageTo(3);
      L.spring = smooth((T - 22) / 10); L.melt = smooth((T - 22) / 9);
      L.gap = 0.5 + smooth((T - 23) / 10) * 0.56;
      L.frost = 0.25 * (1 - smooth((T - 22) / 5));
      L.sails = smooth((T - 25.5) / 6); L.shipGlow = L.spring; L.glow = 1.1 * (1 - L.melt);
      towardsMorning(dt);
      radius = 88 + smooth((T - 22) / 12) * 30; height = 24 - smooth((T - 22) / 12) * 9; ty = 11;
    }
    if (T >= 34) { stageTo(4); towardsMorning(dt); radius = 118; height = 15 + Math.sin(T * 0.1) * 4; ty = 11; fov = 46; }
    shot.pos.set(Math.sin(finaleA) * radius * K, Math.max(4, height * K), Math.cos(finaleA) * radius * K);
    shot.target.set(0, ty * K, 0); shot.fov = fov;
    view.shot = shot;
  }
  /** The ending's camera goes as close as what lies in the middle is small. */
  function finaleScale(): number {
    const C = world.def.centre;
    return Math.max(0.45, Math.min(1, Math.max(C.length, C.beam) / 62));
  }
  function endFinale(): void {
    if (state.mode !== 'finale' && state.mode !== 'spring') return;
    finaleT = -1;
    view.look = { ...SPRING };
    state.lake.time = clockTime(world.def, MORNING);
    state.lake.finished = true;
    state.mode = 'spring';
    world.openAll();
    stageTo(3); stageTo(4); stageTo(5);
    save();
  }
  let roamA = 0;
  function roam(dt: number): void {
    // spring: the camera drifts around the Marigold and out over the lake
    roamA += dt * 0.045;
    const K = finaleScale();
    const r = (105 + Math.sin(roamA * 0.6) * 55) * K, h = (13 + Math.sin(roamA * 0.43 + 1) * 7) * Math.max(0.6, K);
    shot.pos.set(Math.sin(roamA) * r, h, Math.cos(roamA) * r);
    shot.target.set(0, 10 * K, 0); shot.fov = 48;
    view.shot = shot;
  }
  /** The title: you on the ice by the lit cabin. On a wide screen they stand right of the letters, upright between them and the buttons. */
  function introShot(t: number): void {
    const S = world.def.shore, aspect = window.innerWidth / Math.max(1, window.innerHeight), wide = Math.min(1, Math.max(0, (aspect - 0.8) / 0.6));
    const px = S.x + 15.5 + Math.sin(t * 0.07) * 1.6, pz = S.z - 38.5 - (1 - wide) * 8, py = 2.5 + Math.sin(t * 0.05) * 0.4;
    const mx = S.x + 3 - px, mz = S.z - 14 - pz;
    shot.fov = 44;
    const turn = Math.atan(0.44 * wide * Math.tan((shot.fov * Math.PI) / 360) * aspect), c = Math.cos(turn), n = Math.sin(turn);
    shot.pos.set(px, py, pz);
    shot.target.set(px + mx * c + mz * n, 5.2 - (1 - wide) * 0.6, pz + mz * c - mx * n);
    view.shot = shot;
  }

  // ---------- promo recording ----------
  let autopilot = qs.get('demo') === '1';
  if (autopilot || qs.get('promo') === '1' || qs.get('record') === '1') state.recording = true;   // recording is never frame-capped
  window.addEventListener('keydown', (e) => {
    if (!state.recording || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === 'r') recorder.toggle();
    else if (k === 'p') view.camMode = CAM_MODES[(CAM_MODES.indexOf(view.camMode) + 1) % CAM_MODES.length];
    else if (k === 't') state.lake.time = (state.lake.time + 0.125) % 1;
    else if (k === 'o') autopilot = !autopilot;
  });
  const auto: InputState = { steer: 0, throttle: 1, drift: false, action: false, jumpQueued: false, targetHeading: null };
  let autoT = 0, autoJump = 4;
  function pilot(dt: number): InputState {
    autoT += dt;
    const b = state.body;
    let steer = Math.sin(autoT * 0.55) * 0.55 + Math.sin(autoT * 0.19 + 1) * 0.35;
    const r = Math.hypot(b.x, b.z);
    if (r > world.def.r - 70 || r < world.def.centre.length * 0.7 + 10) {
      // turn back towards the ring between the shore and the ship
      const want = Math.atan2(-b.x, b.z) + (r < 100 ? Math.PI : 0);
      let d = want - b.heading; d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      steer = Math.max(-1, Math.min(1, d * 1.5));
    }
    auto.steer = steer; auto.throttle = 1;
    auto.drift = Math.sin(autoT * 0.31) > 0.72;
    if ((autoJump -= dt) < 0) { autoJump = 5 + Math.random() * 5; auto.jumpQueued = true; }
    return auto;
  }
  let driver: (dt: number) => InputState = pilot;   // promo scripts can skate in their own way

  // ---------- how often to draw ----------
  // Calm screens (the title, a paused menu or card, the cabin's shop, the spring postcard) are drawn 30 times a
  // second; play on a phone or tablet at most 60 (a 90 or 120 Hz screen would otherwise draw twice as often for
  // nothing but heat). Elsewhere, and while recording, the picture follows the screen as before.
  const touchDevice = matchMedia('(pointer: coarse)').matches;
  function frameCap(): number {
    const panel = uiRoot.dataset.panel;
    const calm = state.mode === 'intro' || state.mode === 'spring'
      || (state.mode === 'play' && (panel === 'shop' || ((panel === 'menu' || panel === 'card') && state.paused)));
    return capFor({ recording: state.recording, calm, touch: touchDevice, saver: settings.batterySaver });
  }

  // ---------- quality that follows the frame rate ----------
  // Every 2 s: slow frames lower the resolution, then the quality; frames well inside the budget raise them again.
  // Under the 60 cap on a faster screen the time between pictures says nothing about spare time, so a fence after
  // each picture tells when the GPU was done: finished before the screen's next tick is what a fast frame used to be.
  const autoQ = { locked: settings.quality !== 'auto', acc: 0, n: 0, good: 0, downs: 0, cap: -1, fast: 0, timed: 0 };
  const gl = view.stage.renderer.getContext() as WebGL2RenderingContext;
  let fence: WebGLSync | null = null, fenceAt = 0;
  function startFence(now: number): void {
    if (fence || typeof gl.fenceSync !== 'function') return;
    try { fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); fenceAt = now; } catch { fence = null; }
  }
  function pollFence(now: number): void {
    if (!fence) return;
    const done = gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
    if (!done && now - fenceAt < 250) return;
    autoQ.timed++;
    if (done && now - fenceAt < 13.5) autoQ.fast++;
    gl.deleteSync(fence); fence = null;
  }
  function tuneQuality(realDt: number, cap: number): void {
    if (autoQ.locked || document.hidden) return;
    if (cap !== autoQ.cap) { autoQ.cap = cap; autoQ.acc = 0; autoQ.n = 0; autoQ.good = 0; autoQ.fast = 0; autoQ.timed = 0; return; }
    autoQ.acc += realDt; autoQ.n++;
    if (autoQ.acc < 2) return;
    const ms = (autoQ.acc / autoQ.n) * 1000;
    const fast = autoQ.timed > 20 && autoQ.fast >= autoQ.timed * 0.9;
    autoQ.acc = 0; autoQ.n = 0; autoQ.fast = 0; autoQ.timed = 0;
    const st = view.stage, tier = QUALITY.indexOf(st.quality);
    const slow = cap > 0 && cap < 60 ? 1450 / cap : 24;   // 30 a second: below about 20
    if (ms > slow) {
      autoQ.good = 0;
      if (st.resScale > 0.62) { st.resScale = Math.max(0.6, st.resScale - 0.14); view.resize(); }
      else if (tier > 0) { view.setQuality(QUALITY[tier - 1]); st.resScale = 0.85; view.resize(); autoQ.downs++; }
    } else if (mayRaiseQuality(settings.batterySaver) && (cap === 0 || cap >= 60) && (ms < 13.5 || (cap === 60 && fast))) {
      autoQ.good++;
      if (st.resScale < 1 && autoQ.good >= 2) { st.resScale = Math.min(1, st.resScale + 0.14); view.resize(); autoQ.good = 0; }
      else if (st.resScale >= 1 && autoQ.good >= 4 && tier < QUALITY.length - 1 && autoQ.downs === 0) { view.setQuality(QUALITY[tier + 1]); view.resize(); autoQ.good = 0; }
    } else autoQ.good = 0;
  }

  // ---------- the loop ----------
  const ui = createUI(api, uiRoot);
  let last = performance.now(), introT = 0, frames = 0, guideT = 0;
  const pacer = new Pacer();
  window.addEventListener('resize', () => view.resize());
  let manual = false;   // promo scripts and tests drive the frames themselves
  function frame(now: number): void {
    requestAnimationFrame(frame);
    pollFence(now);
    if (manual) { last = now; return; }
    const cap = frameCap();
    if (!pacer.draw(now, cap)) return;
    const realDt = Math.min(0.25, (now - last) / 1000);
    last = now;
    tick(Math.min(0.1, realDt), realDt);
    if (cap === 60) startFence(now);
    tuneQuality(realDt, cap);
  }
  function tick(dt: number, realDt: number): void {
    input.frame(dt);
    const frozen = state.paused && net.status !== 'open';
    const inp = autopilot && state.mode === 'play' ? driver(dt) : input.state;
    if (settings.invertSteer && inp === input.state) inp.steer = -inp.steer;
    view.braking = inp.throttle < -0.3;
    const steps = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let k = 0; k < steps; k++) sim.step(dt / steps, inp);
    if (!frozen) world.tick(dt);

    if (state.mode === 'intro') { introT += dt; introShot(introT); }
    else if (state.mode === 'finale') { if (finaleT < 0) { finaleT = 0; finaleA = Math.atan2(state.body.x, state.body.z); } runFinale(dt); }
    else if (state.mode === 'spring') roam(dt);
    else if (view.shot) { view.shot = null; }

    view.frame(dt, !frozen);
    const day = view.stage.daylight;
    audio.frame(dt, {
      speed: state.body.speed, slip: state.body.slip, airborne: state.body.airborne, cutting: state.body.cutting, tool: state.player.tool,
      night: day.night, zone: state.zone, paused: frozen || state.mode === 'intro', spring: state.mode === 'spring' || view.look.spring > 0.5, lake: world.kind,
    });
    if ((guideT -= realDt) <= 0) { guideT = 0.2; view.guide = api.guidePoint(); }
    ui.frame(dt);
    recorder.frame(state.recording);
    if ((saveT += realDt) > 15 && state.mode !== 'intro') save();
    (window as any).__frames = ++frames;
  }

  // for tests and promo scripts
  (window as any).__thaw = {
    state, api, view, bus, net, get world() { return world; }, get sim() { return sim; },
    /** Take over the clock: afterwards only step() moves the game. */
    hold(on: boolean) { manual = on; last = performance.now(); },
    step(dt: number, n = 1) { for (let k = 0; k < n; k++) tick(dt, dt); },
    pilot(on: boolean | ((dt: number) => InputState)) { autopilot = on !== false; driver = typeof on === 'function' ? on : pilot; },
  };
  void _sc;

  view.prepare();
  performance.mark?.('thaw-built');
  built?.();
  const pixels = await tex.ready;
  performance.mark?.('thaw-textures');
  view.stage.setTextures(pixels);
  requestAnimationFrame(frame);
}
