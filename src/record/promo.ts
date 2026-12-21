// Recording mode for promo videos (?record=1&scene=<n>&seed=<number>).
// Only loaded with ?record=1 (see main.ts): normal players never run this. A pilot skates the lake
// with no interface on screen, and `window.__record` tells the recorder in toki-clips
// (github.com/levisager11-oss/toki-clips, RECORDING.md) what happens. The recorder drives time
// itself. (recorder.ts next to this file is something else: it saves a clip by hand.)
import type { Sim } from '../core/sim';
import type { Bus, GameAPI, GameState, InputState } from '../core/types';
import type { World } from '../core/world';
import type { GameView } from '../render/view';
import { BROOMS, FIND_BY_ID, LAKE_R, SHIP, SKATES, SLEDS, STAR } from '../core/config';
import * as THREE from 'three';

interface SceneInfo { id: number; name: string; about: string }
interface Moment { t: number; kind: string; text: string }

const SCENES: SceneInfo[] = [
  { id: 0, name: 'clear-the-lake', about: 'Seen from above at sunset: one skater sweeps the snow off the frozen lake in a growing spiral while night falls, until the northern lights mirror in the cleared ice.' },
  { id: 1, name: 'aurora', about: 'Night under the northern lights: the skater carves, drifts and jumps 360s over mirror-clear ice, leaving a glowing trail.' },
  { id: 2, name: 'treasure', about: 'Golden hour: the skater cuts through the ice with a cutting rig and pulls out what is frozen in it, such as cars, pianos and boats, with the blocks flying onto the sled.' },
  { id: 3, name: 'falling-star', about: 'Night: a star falls out of the sky onto the lake, and the skater races across the ice to catch it.' },
  { id: 4, name: 'ship', about: 'The ending: the ice cracks open across the whole lake, the sailing ship frozen in the middle breaks free and rises, and winter turns to spring.' },
];

/** What startThaw leaves on the window for tests and scripts (see game.ts). */
interface Handle {
  state: GameState; api: GameAPI; view: GameView; bus: Bus; readonly world: World; readonly sim: Sim;
  hold(on: boolean): void;
  step(dt: number, n?: number): void;
  pilot(on: boolean | ((dt: number) => InputState)): void;
}

/** A small seeded random number generator, so a seed always gives the same video. */
function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const smooth = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** Starts the game with everything random seeded, then films one scene. */
export async function startPromo(startGame: () => Promise<void>): Promise<void> {
  const q = new URLSearchParams(location.search);
  const seed = Math.floor(Number(q.get('seed') ?? 1)) || 1;
  Math.random = mulberry32(seed * 7919 + 13);   // before the lake is made: the seed makes the lake too
  await startGame();   // the game is built and its textures are in
  film((window as unknown as { __thaw: Handle }).__thaw, q, seed);
}

function film(T: Handle, q: URLSearchParams, seed: number): void {
  const { state, api, view, bus } = T;
  const rnd = mulberry32(seed * 104729 + 7);
  const scene = SCENES[clamp(Number(q.get('scene') ?? 0) || 0, 0, SCENES.length - 1)];
  const moments: Moment[] = [];
  const rec = {
    ready: false, canvas: view.stage.canvas as HTMLCanvasElement | null,
    scene, scenes: SCENES, seed, moments, stats: {} as Record<string, number>,
  };
  (window as unknown as { __record: typeof rec }).__record = rec;

  let t0 = -1;
  const ready = () => { if (t0 < 0) { t0 = performance.now(); rec.ready = true; } };
  const say = (kind: string, text: string) => { if (t0 >= 0) moments.push({ t: +((performance.now() - t0) / 1000).toFixed(2), kind, text }); };

  // Nothing but the picture.
  const style = document.createElement('style');
  style.textContent = '#ui,#boot{display:none!important}';
  document.head.append(style);
  state.recording = true;

  // A steady picture: a fixed quality, and no multisampling (it costs a third of the time in software).
  const level = q.get('q');
  api.setSetting('batterySaver', false);   // a saved saver would cap the pictures and the quality
  api.setSetting('quality', 'low');
  const want = level === 'low' || level === 'high' ? level : 'medium';
  api.setSetting('quality', want);
  if (want === 'medium') { view.stage.tier.msaa = 0; view.setQuality('low'); view.setQuality('medium'); view.resize(); }

  // A skater who has played for a while: fast blades, a wide broom, a big sled.
  const P = state.player, b = state.body, lake = state.lake;
  P.skates = SKATES.length - 1; P.broom = BROOMS.length - 1; P.sled = SLEDS.length - 2; P.tool = 5;
  api.startGame();

  bus.on('trick', (e) => { if (!e.name.startsWith('Carve')) say('trick', `${e.name}${/^\d+$/.test(e.name) ? '° spin' : ''}, combo x${e.combo}`); });
  bus.on('findFreed', (e) => { if (e.by !== 'crew' && e.by !== 'machine') say('find', `pulls out of the ice: ${FIND_BY_ID[e.type]?.name ?? e.type}`); });

  const inp: InputState = { steer: 0, throttle: 1, drift: false, action: false, jumpQueued: false, targetHeading: null };
  /** Steer towards a point. */
  const towards = (x: number, z: number, gain = 2.4) => { inp.steer = clamp(wrap(Math.atan2(x - b.x, -(z - b.z)) - b.heading) * gain, -1, 1); };
  /** Stand at a point looking along a heading, already at speed. */
  const place = (x: number, z: number, heading: number, speed: number) => {
    b.x = x; b.z = z; b.heading = heading;
    b.vx = Math.sin(heading) * speed; b.vz = -Math.cos(heading) * speed; b.speed = speed;
    state.sled.x = x - Math.sin(heading) * 3.4; state.sled.z = z + Math.cos(heading) * 3.4; state.sled.heading = heading;
    view.snapCamera();
  };
  // The camera of the promo shots: `aim` places it every frame; without it the game's own camera films.
  const shot = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 50 };
  let aim: ((dt: number) => void) | null = null;
  const draw = view.frame.bind(view);
  view.frame = (dt: number, alive: boolean) => {
    if (aim && state.mode === 'play') {
      aim(dt);
      const cam = view.stage.camera;
      view.shot = shot; view.snapCamera();
      if (cam.fov !== shot.fov) { cam.fov = shot.fov; cam.updateProjectionMatrix(); }
    }
    draw(dt, alive);
  };
  // A soft light beside the camera, so the skater reads against the night on a phone screen.
  const fill = new THREE.PointLight(0xffe2c4, 0, 22, 1.6);
  fill.layers.enableAll();
  view.stage.scene.add(fill);
  /** Follow the skater close by, a little to one side so the sled does not stand in the way. */
  let yaw = 0;
  const follow = (dt: number, side: number, dist: number, height: number, up: number, fov: number, light: number) => {
    const go = b.speed > 2.5 ? Math.atan2(b.vx, -b.vz) : b.heading;
    yaw += wrap(go - yaw) * Math.min(1, dt * 2.6);
    const a = yaw + side;
    shot.pos.set(b.x - Math.sin(a) * dist, Math.max(0.5, height + b.y * 0.25), b.z + Math.cos(a) * dist);
    shot.target.set(b.x + Math.sin(a) * 2 + Math.sin(yaw) * 0.5, up + b.y * 0.45, b.z - Math.cos(a) * 2 - Math.cos(yaw) * 0.5);
    shot.fov = fov;
    fill.position.set(shot.pos.x, shot.pos.y + 2.2, shot.pos.z); fill.intensity = light;
  };
  /** A lane across the lake beside the ship, towards the north, where the aurora stands. */
  const lane = { x: (rnd() < 0.5 ? -1 : 1) * (115 + rnd() * 50), z: 345 };
  const alongLane = (weave: number, t: number): [number, number] =>
    b.z > -330 ? [lane.x + Math.sin(t * 0.8) * weave, b.z - 26] : ring(335, Math.sign(lane.x), 0, t);
  /** Clear patches of ice, so the lake mirrors the sky where the skater goes. */
  const clearing = (x: number, z: number, spread: number, n: number, r0 = 14, r1 = 30) => {
    for (let k = 0; k < n; k++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * spread;
      T.world.sweep(x + Math.cos(a) * d, z + Math.sin(a) * d, r0 + rnd() * (r1 - r0));
    }
  };
  /** Skate round the ship at a distance, weaving; returns the point to steer for. */
  const ring = (radius: number, dir: number, weave: number, t: number, ahead = 26): [number, number] => {
    const a = Math.atan2(b.z, b.x) + (dir * ahead) / radius;
    const r = radius + Math.sin(t * 0.9) * weave;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };

  let time = 0;
  /** Set by each scene: what the skater does, and where the camera is (null: the game's own). */
  let drive: (dt: number) => void = () => {};

  if (scene.id === 0) {
    // ---- a spiral that grows turn by turn, seen from above; at nightfall the camera looks up at the sky ----
    const cx = (rnd() - 0.5) * 120, cz = 200 + rnd() * 15, face = (rnd() - 0.5) * 0.3;
    const fx = Math.sin(face), fz = -Math.cos(face), rx = -fz, rz = fx;
    const LONG = 1.2, GAP = 10.4, dir = rnd() < 0.5 ? -1 : 1, from = rnd() * TAU;
    let th = 0;
    const size = (a: number) => 3.5 + (GAP * a) / TAU;
    const pt = (a: number): [number, number] => {
      const s = size(a), u = Math.cos(a + from) * s * dir, v = Math.sin(a + from) * s * LONG;
      return [cx + rx * u + fx * v, cz + rz * u + fz * v];
    };
    lake.time = 0.485 + rnd() * 0.015;
    const p0 = pt(0), p1 = pt(0.2);
    place(p0[0], p0[1], Math.atan2(p1[0] - p0[0], -(p1[1] - p0[1])), 6);
    let out = 0, loop = rnd() * TAU;
    aim = () => {};
    drive = (dt) => {
      const s = size(th);
      if (time < 56) {
        for (let g = 0; g < 400; g++) { const p = pt(th); if (Math.hypot(p[0] - b.x, p[1] - b.z) > 3 + b.speed * 0.28) break; th += 0.02; }
        const p = pt(th); towards(p[0], p[1], 3);
        const most = Math.max(6, s * 1.35);   // slower where the curve is tight
        inp.throttle = b.speed > most * 1.15 ? -0.6 : b.speed > most ? 0 : 1;
      } else {
        // the last laps: figures of eight on the mirror in front of the camera, drawn in light
        loop += dt * 0.8;
        P.sled = 0;
        const u = Math.sin(loop) * 4.6, v = 15 + Math.sin(loop * 2) * 4.5;
        towards(cx - fx * (48 - v) + rx * u, cz - fz * (48 - v) + rz * u, 3);
        b.flow = Math.max(b.flow, 2.5 + Math.sin(time * 0.35) * 2);
        const gap = Math.hypot(cx - fx * (48 - v) + rx * u - b.x, cz - fz * (48 - v) + rz * u - b.z);
        inp.throttle = gap > 14 ? 1 : b.speed > 8 ? -0.4 : b.speed > 6.5 ? 0 : 1;
      }
      out += (s - out) * Math.min(1, dt * 0.8);
      const down = smooth((time - 33) / 27), mix = (u: number, v: number) => u + (v - u) * down;
      const D = mix(24 + out * 2.7, 48), tilt = mix(0.96, 0.06), pitch = mix(0.96, -0.1);
      const ang = face + Math.sin(time * 0.05) * 0.12 * (1 - down), H = Math.cos(tilt) * D, hx = Math.sin(ang), hz = -Math.cos(ang);
      shot.pos.set(cx - hx * H, Math.sin(tilt) * D, cz - hz * H);
      shot.target.set(shot.pos.x + hx * Math.cos(pitch) * 50, shot.pos.y - Math.sin(pitch) * 50, shot.pos.z + hz * Math.cos(pitch) * 50); shot.fov = mix(54, 60);
      fill.position.set(shot.pos.x, shot.pos.y + 3, shot.pos.z); fill.intensity = 40 * down;
      rec.stats = { sweptSquareMetres: Math.round(Math.PI * s * s * LONG), skatedMetres: Math.round(P.stats.distance) };
    };
  } else if (scene.id === 1) {
    // ---- tricks under the aurora ----
    lake.time = 0.7 + rnd() * 0.12;
    P.sled = 0; P.skates = 3;
    for (let z = lane.z + 40; z > -380; z -= 24) clearing(lane.x, z, 34, 4, 16, 32);
    place(lane.x, lane.z, 0, 20);
    b.flow = 3; yaw = 0;
    const s0 = rnd() < 0.5 ? -1 : 1, turn = rnd() * TAU;
    // It swings slowly from behind the skater to the side and back.
    aim = (dt) => follow(dt, s0 * (0.62 + 0.34 * Math.sin(time * 0.33 + turn)), 6.1, 1.5, 2.3, 60, 26);
    let next = 1.0, what = 0, left = 0, spin = 1;
    drive = (dt) => {
      const [x, z] = alongLane(13, time); towards(x, z, 1.8);
      inp.drift = false; inp.jumpQueued = false;
      if (b.airborne) {
        // spin a whole turn (or two), then line the blades up for a clean landing
        const left360 = Math.abs(b.spin) < TAU * 0.9;
        inp.steer = left360 ? spin : clamp(wrap(Math.atan2(b.vx, -b.vz) - b.heading) * 3, -1, 1); inp.drift = left360;
      } else if (left > 0) {
        left -= dt; inp.drift = true; inp.steer = spin;
      } else if ((next -= dt) <= 0) {
        what++;
        spin = wrap(Math.atan2(x - b.x, -(z - b.z)) - b.heading) >= 0 ? 1 : -1;
        if (what % 2) { inp.jumpQueued = true; spin = rnd() < 0.5 ? -1 : 1; next = 2.1 + rnd() * 0.8; } else { left = 0.85 + rnd() * 0.4; next = 1.6 + rnd() * 0.7; }
      }
      rec.stats = { speedKmh: Math.round(b.speed * 3.6), bestCombo: P.stats.bestCombo, tricks: P.stats.tricks };
    };
  } else if (scene.id === 2) {
    // ---- one find after another, cut out with the rig ----
    lake.time = 0.41 + rnd() * 0.04;
    const good = ['car', 'piano', 'boat', 'bell', 'chest', 'statue', 'cannon', 'bike', 'anchor'];
    const rank = (type: string) => { const k = good.indexOf(type); return k < 0 ? 0 : good.length - k; };
    const list = T.world.objects.filter((o) => rank(o.type) > 0 && Math.hypot(o.x, o.z) > SHIP.length && Math.hypot(o.x, o.z) < LAKE_R - 60);
    // The route: start at the car or piano with the best company, then always the best one close by.
    const worth = (o: (typeof list)[number]) => list.reduce((s, p) => { const d = Math.hypot(p.x - o.x, p.z - o.z); return p !== o && d < 75 ? s + rank(p.type) / (20 + d) : s; }, 0);
    const starts = list.filter((o) => rank(o.type) >= good.length - 1).sort((m, n) => worth(n) - worth(m));
    const route = [starts[Math.floor(rnd() * Math.min(4, starts.length))]];
    const used = new Set(route);
    while (route.length < 40) {
      const from = route[route.length - 1], before = route[route.length - 2];
      let best: (typeof list)[number] | null = null, bestV = -1;
      for (const o of list) {
        if (used.has(o)) continue;
        const d = Math.hypot(o.x - from.x, o.z - from.z);
        if (d < 9 || d > 120) continue;
        // a sharp turn back costs time, and the ice behind is full of holes
        const turn = before ? Math.abs(wrap(Math.atan2(o.x - from.x, -(o.z - from.z)) - Math.atan2(from.x - before.x, -(from.z - before.z)))) : 0;
        const v = (4 + rank(o.type)) / (14 + d) / (1 + Math.max(0, turn - 0.6) * 2);
        if (v > bestV) { bestV = v; best = o; }
      }
      if (!best) break;
      route.push(best); used.add(best);
    }
    const first = route[0], second = route[1] ?? { x: 0, z: 0 };
    const h0 = Math.atan2(second.x - first.x, -(second.z - first.z));
    for (const o of route) T.world.sweep(o.x, o.z, 12 + rnd() * 6);
    route.forEach((o, k) => { const n = route[k + 1]; if (n) for (let u = 0.2; u < 1; u += 0.2) T.world.sweep(o.x + (n.x - o.x) * u, o.z + (n.z - o.z) * u, 9 + rnd() * 5); });
    place(first.x - Math.sin(h0) * 9, first.z + Math.cos(h0) * 9, h0, 6.5);
    let k = 0, past = 0;
    drive = () => {
      const o = route[Math.min(k, route.length - 1)];
      const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz);
      const gone = T.world.freed.has(o.id);
      // Keep going straight over it: the rig cuts right behind the skater.
      if (d < 4 || past > 0) past += 1; else towards(o.x, o.z, 2.6);
      if (past) inp.steer *= 0.5;
      if (gone || past > 70) { k = Math.min(k + 1, route.length - 1); past = 0; }
      inp.action = !gone && d < 13;
      inp.throttle = inp.action && b.speed > 8.5 ? -0.5 : 1;
      // The sled is unloaded on the way (off camera), so the rig never stops.
      let slots = 0; for (const c of P.cargo) slots += c.slots;
      while (slots > 26) { const i = P.cargo.findIndex((c) => c.kind === 'block'); if (i < 0) { slots -= P.cargo.shift()!.slots; continue; } slots -= P.cargo.splice(i, 1)[0].slots; }
      rec.stats = { blocks: P.stats.blocks, finds: P.stats.finds };
    };
  } else if (scene.id === 3) {
    // ---- falling stars ----
    lake.time = 0.66 + rnd() * 0.16;
    P.sled = 0; P.skates = 3;
    for (let z = lane.z + 40; z > -380; z -= 24) clearing(lane.x, z, 38, 4, 14, 30);
    place(lane.x, lane.z, 0, 20);
    b.flow = 2;
    const s0 = rnd() < 0.5 ? -1 : 1;
    aim = (dt) => follow(dt, s0 * (0.42 + 0.1 * Math.sin(time * 0.5)), 7.2, 1.9, 3.1, 64, 26);
    let wait = 0.9, n = 0;
    bus.on('starCaught', () => { wait = 2.6; say('star', 'catches the fallen star in a burst of light'); });
    drive = (dt) => {
      const star = state.star;
      if (star) {
        const d = Math.hypot(star.x - b.x, star.z - b.z);
        const side = d > 40 ? Math.sin(time * 1.6) * 12 : 0, h = Math.atan2(star.x - b.x, -(star.z - b.z));
        towards(star.x + Math.cos(h) * side, star.z + Math.sin(h) * side, 2.2);
      } else {
        const [x, z] = alongLane(9, time); towards(x, z, 1.8);
        if ((wait -= dt) <= 0 && !b.airborne) {
          // It comes down ahead, in the middle of the picture.
          const h = Math.atan2(b.vx, -b.vz) + (rnd() - 0.5) * 0.24, far = n++ ? 92 + rnd() * 25 : 100;
          let x2 = b.x + Math.sin(h) * far, z2 = b.z - Math.cos(h) * far;
          const r2 = Math.hypot(x2, z2), keep = clamp(r2, SHIP.length + 20, LAKE_R - 45); x2 *= keep / r2; z2 *= keep / r2;
          state.star = { x: x2, z: z2, age: 0, life: STAR.lifeS };
          bus.emit('star', { x: x2, z: z2 }); say('star', 'a star falls onto the lake');
          wait = 99;
        }
      }
      rec.stats = { stars: P.stats.stars, speedKmh: Math.round(b.speed * 3.6) };
    };
  } else {
    // ---- the last lock of ancient ice, and the ending ----
    lake.time = 0.72 + rnd() * 0.08;
    const hull = T.world.hull, lastOne = Math.floor(rnd() * hull.length);
    hull.forEach((h, k) => { if (k !== lastOne) { h.done = true; lake.hull.push(k); T.world.openCell(h.cell, true); } });
    state.hullFreed = lake.hull.length;
    const L = hull[lastOne], away = Math.atan2(L.x, -L.z);
    for (let k = 0; k < 60; k++) { const a = rnd() * TAU, d = 25 + rnd() * 150; T.world.sweep(Math.cos(a) * d, Math.sin(a) * d, 14 + rnd() * 16); }
    place(L.x + Math.sin(away) * 16, L.z - Math.cos(away) * 16, away + Math.PI, 5);
    bus.on('finale', (e) => {
      if (e.stage === 1) say('crack', 'glowing cracks race out across the whole lake');
      else if (e.stage === 2) say('ship', 'the ice breaks up and the sailing ship rises out of it');
      else if (e.stage === 3) say('spring', 'winter turns to spring, the sails drop and the snow melts');
    });
    // The skater thaws the last lock before the camera rolls; the cracks start right away.
    T.sim.onNet('promo', { k: 'hull', lock: lastOne });
    drive = () => { inp.throttle = 0; inp.steer = 0; };
  }

  T.pilot((dt) => { drive(dt); return inp; });
  // The game's own loop holds back long frames; fast-forward films 4 times the time per frame.
  T.hold(true);
  const tick = (dt: number) => { time += dt; T.step(dt); };
  // Run up to the first moment worth filming without drawing it.
  const stage = view.stage, render = stage.render;
  stage.render = () => {};
  for (let k = 0, n = Math.round((scene.id === 4 ? 6 : 0.5) * 30); k < n; k++) tick(1 / 30);
  stage.render = render;
  let last = performance.now(), drawn = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000)); last = now;
    if (dt <= 0) return;
    tick(dt);
    if (++drawn === 2) ready();
  };
  requestAnimationFrame(frame);
}
