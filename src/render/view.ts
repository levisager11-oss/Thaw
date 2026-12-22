// The game as you see it: the stage plus everything that lives on the lake, the camera and the effects.
import * as THREE from 'three';
import { BROOMS, CELL, FIND_BY_ID, LAKE_R, STAR, TRICKS, type Quality } from '../core/config';
import { skyTime, type LakeId } from '../core/lakes';
import { cutTargetCells } from '../core/sim';
import type { Bus, GameState, RemotePlayer, Station } from '../core/types';
import type { World } from '../core/world';
import { CHIP, Flyers, Particles, POWDER, Snowfall, VAPOUR } from './fx';
import { StarFx } from './star';
import {
  createCabin, createForest, createMountains, createPressureRidge, createRope, createShip, createShoreTerrain, createSkater, createSled,
  createStationModel, findGeometry, findMaterial, iceBlockGeometry, iceBlockMaterial, setEnvLake,
  type EnvPart, type RopeModel, type ShipModel, type SkaterModel, type SledModel, type StationModel,
} from './models';
import { createPlane, createWhale, WHALE_BLOWHOLE } from './models/centre';
import { MAX_LEADS } from './ice';
import { Stage } from './stage';
import type { TexPixels } from './texwork';
import { FrozenFinds } from './under';

export type CamMode = 'chase' | 'low' | 'side' | 'top' | 'orbit' | 'vista';
export const CAM_MODES: CamMode[] = ['chase', 'low', 'side', 'top', 'orbit', 'vista'];

/** How far the ending has come; all 0 in winter, all 1 in spring. */
export interface FinaleLook { crackR: number; glow: number; gap: number; melt: number; spring: number; rise: number; frost: number; sails: number; shipGlow: number; fade: number }
export const WINTER: FinaleLook = { crackR: 0, glow: 0, gap: 0, melt: 0, spring: 0, rise: 0, frost: 1, sails: 0, shipGlow: 0, fade: 0 };
export const SPRING: FinaleLook = { crackR: 900, glow: 0, gap: 1.05, melt: 1, spring: 1, rise: 1, frost: 0, sails: 1, shipGlow: 1, fade: 0 };

/** Free the GPU side of a model that is thrown away. */
function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => { const m = c as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
}
const FLOW_COLORS = [new THREE.Color(0.3, 0.85, 1.0), new THREE.Color(0.35, 0.6, 1.0), new THREE.Color(0.65, 0.45, 1.0), new THREE.Color(1.0, 0.45, 0.8), new THREE.Color(1.0, 0.75, 0.3)];

interface Friend { model: SkaterModel; lx: number; lz: number; rx: number; rz: number; has: boolean }

export class GameView {
  readonly stage: Stage;
  camMode: CamMode = 'chase';
  look: FinaleLook = { ...WINTER };
  /** Where the camera sits in the intro and the ending (set by the game); null = follow the skater. */
  shot: { pos: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;
  private skater: SkaterModel; private sled: SledModel; private rope: RopeModel;
  private friends = new Map<string, Friend>();
  private finds: FrozenFinds;
  private ship!: ShipModel;     // whatever lies in the middle: the ship, the plane, the whale
  private env: EnvPart[] = [];
  private envKind: LakeId | '' = '';
  private cabin!: EnvPart & { lightPos: THREE.Vector3 };
  /** Where the first trip leads (set by the game), or null. */
  guide: { x: number; z: number } | null = null;
  private guideA = 0; private guideX = 0; private guideZ = 0;
  private spoutT = 4;
  private stations = new Map<number, { model: StationModel; s: Station }>();
  private particles = new Particles(); private snowfall: Snowfall; private flyers: Flyers;
  private star = new StarFx();
  private camYaw = 0; private camPos = new THREE.Vector3(); private camTarget = new THREE.Vector3(); private camInit = false;
  private shake = 0; private orbitA = 0;
  private blade = { lx: 0, lz: 0, rx: 0, rz: 0, has: false };
  private ping = { x: 0, z: 0, t: 9 };
  private t = 0;
  private offs: (() => void)[] = [];
  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private col = new THREE.Color();
  private lastTool = -1; private lastSled = -1; private cargoKey = '';
  private lastSpring = -1;
  braking = false;
  private breathT = 1; private breathing = 0; private smokeT = 0; private smoke: THREE.Object3D | null = null;
  private dip = 0; private dipV = 0;       // how far the camera sinks when the skater comes down (m)
  private sway = 0; private lastPush = 0;
  private rigging: THREE.Object3D | null = null;

  /** `pixels`: see Stage (null: the textures come later through stage.setTextures). */
  constructor(canvas: HTMLCanvasElement, private state: GameState, private world: World, private bus: Bus, quality: Quality, pixels?: TexPixels | null) {
    this.stage = new Stage(canvas, world, quality, pixels);
    const st = this.stage, scene = st.scene;

    this.buildLake(world);

    this.finds = new FrozenFinds(world, findGeometry, findMaterial());
    scene.add(this.finds.group);

    this.skater = createSkater(0xd9482b);
    this.sled = createSled();
    this.rope = createRope();
    scene.add(this.skater.group, this.sled.group, this.rope.mesh);
    st.reflect(this.skater.group); st.reflect(this.sled.group);
    st.cast(this.skater.group); st.cast(this.sled.group);

    this.snowfall = new Snowfall(quality === 'low' ? 500 : 1400);
    this.flyers = new Flyers(iceBlockGeometry(), iceBlockMaterial, findGeometry, findMaterial());
    scene.add(this.particles.points, this.snowfall.points, this.flyers.group, this.star.group);
    st.reflect(this.star.group);

    this.camYaw = state.body.heading;
    this.hook();
  }

  /** The land, the cabin and what lies in the middle, for the kind of lake this is. */
  private buildLake(world: World): void {
    const st = this.stage, scene = st.scene;
    for (const e of this.env) { scene.remove(e.object); disposeTree(e.object); }
    this.env = [];
    if (this.ship) { scene.remove(this.ship.group); disposeTree(this.ship.group); }
    const def = world.def, seed = world.seed;
    setEnvLake(def);
    const terrain = createShoreTerrain(seed), mountains = createMountains(seed), forest = createForest(seed);
    this.cabin = createCabin();
    this.cabin.object.position.set(def.shore.x, 0.5, def.shore.z + 9);   // on its level ground: the pier slopes from there down to the ice
    this.env.push(terrain, mountains, forest, this.cabin);
    this.smoke = this.cabin.object.getObjectByName('smoke') ?? null;
    if (def.id === 'bay') this.env.push(createPressureRidge(seed));
    st.clearFar();
    for (const e of this.env) {
      scene.add(e.object); st.reflect(e.object); e.setDetail?.(st.quality);
      if (e.caster) st.castFar(e.caster, true);
    }
    st.castFar(this.cabin.object); st.cast(this.cabin.object);

    const C = def.centre;
    this.ship = C.model === 'plane' ? createPlane() : C.model === 'whale' ? createWhale() : createShip();
    this.ship.group.rotation.y = -C.heading;
    this.rigging = this.ship.group.getObjectByName('ship-rigging') ?? null;
    this.ship.group.position.y = C.sunk;
    scene.add(this.ship.group);
    st.reflect(this.ship.group); st.submerge(this.ship.group); st.cast(this.ship.group); st.castFar(this.ship.group);
    this.envKind = def.id;
    this.lastSpring = -1;
  }

  setWorld(world: World): void {
    this.world = world;
    if (world.kind !== this.envKind) this.buildLake(world);
    this.stage.setWorld(world);
    this.finds.setWorld(world);
    for (const s of this.stations.values()) this.stage.scene.remove(s.model.group);
    this.stations.clear();
    this.camInit = false;
  }

  /** Before the first picture: start compiling every shader, with the sky's light as it will be. */
  prepare(): void { this.stage.prepare(skyTime(this.world.def, this.state.lake.time), this.look.spring); }

  setQuality(q: Quality): void { this.stage.setQuality(q); for (const e of this.env) e.setDetail?.(q); }
  resize(): void { this.stage.resize(); }
  addShake(a: number): void { if (this.state.settings.camShake) this.shake = Math.min(1.2, this.shake + a); }

  /** A phone in the hand feels it too (with "Shake and vibration" on). */
  private buzz(ms: number | number[]): void {
    if (this.state.settings.camShake && this.state.mode === 'play') try { navigator.vibrate?.(ms); } catch { /* not on this device */ }
  }

  // ---------- what happens on the lake ----------
  private hook(): void {
    const b = this.bus, p = this.particles, w = () => this.world;
    this.offs.push(
      b.on('cutDone', (e) => {
        const mine = e.by !== 'crew' && e.by !== 'machine' && !this.state.remotes.has(e.by);
        e.cells.forEach((cell, k) => {
          const x = w().cellX(cell), z = w().cellZ(cell);
          p.burst(mine ? 14 : 5, x, 0.1, z, 0, 1.4, 0, 3.2, 1.6, 0.16, 0.9, 0.85, 0.95, 1.0);
          p.burst(mine ? 6 : 2, x, 0.1, z, 0, 1.0, 0, 2.2, 1.2, 0.07, 1.4, 0.7, 0.95, 1.0, 0.6, 5);
          if (mine) this.flyers.block(x, z, e.zone, k * 0.07);
        });
        if (mine) { this.addShake(0.12 + 0.03 * e.cells.length); this.buzz(18); }
        this.finds.dirty = true;
      }),
      b.on('findFreed', (e) => {
        const o = w().objects[e.objectId];
        this.finds.dirty = true;
        if (!o) return;
        const def = FIND_BY_ID[e.type];
        const rare = (def?.depth ?? 1) >= 4;
        if (!this.state.remotes.has(e.by) && e.by !== 'crew' && e.by !== 'machine') this.buzz(rare ? [25, 40, 25, 40, 70] : [20, 30, 20]);
        p.burst(rare ? 40 : 18, o.x, 0.4, o.z, 0, 1.6, 0, 3.4, 1.8, 0.09, 1.6, 1.0, 0.85, 0.5, 1.2, 3);
        if (!this.state.remotes.has(e.by) && e.type !== 'logpage') this.flyers.find(e.type, o.x, o.z, def?.size ?? 1, 0.15);
      }),
      b.on('findSeen', (e) => { const o = w().objects[e.objectId]; if (o) { this.ping.x = o.x; this.ping.z = o.z; this.ping.t = 0; } this.finds.dirty = true; }),
      b.on('page', () => { const s = this.state.body; p.burst(30, s.x, 1.2, s.z, 0, 1, 0, 2.5, 2, 0.08, 1.8, 1.0, 0.9, 0.6, 1.5, 1); }),
      b.on('splash', () => {
        const s = this.state.body;
        p.burst(46, s.x, 0.1, s.z, 0, 1.8, 0, 4.2, 1.5, 0.12, 0.9, 0.75, 0.9, 1.0, 0.1, 12);
        this.addShake(0.5); this.buzz([60, 40, 90]);
      }),
      b.on('land', (e) => {
        const s = this.state.body;
        p.burst(e.clean ? 12 : 26, s.x, 0.05, s.z, 0, 0.6, 0, 3.0, 2.2, 0.13, 0.6, 0.95, 0.97, 1.0);
        this.addShake(e.clean ? 0.1 : 0.4);
        this.dipV -= e.clean ? 1.9 : 3.2; this.buzz(e.clean ? 12 : 45);
      }),
      b.on('trick', (e) => { const s = this.state.body; p.burst(Math.min(30, 6 + e.combo * 4), s.x, 1.0, s.z, 0, 1, 0, 2.6, 2.2, 0.06, 0.9, 0.5, 0.9, 1.0, 1.6, 2); }),
      b.on('sell', () => { const S = w().def.shore; p.burst(40, S.x, 2.5, S.z - 3, 0, 1.4, -0.4, 3.5, 1.6, 0.09, 1.5, 1.0, 0.8, 0.35, 1.4, 4); }),
      b.on('gust', (e) => { if (e.phase === 'blow') this.addShake(0.25); }),
      b.on('thin', (e) => { if (e.phase === 'creak') this.addShake(0.18); }),
      b.on('hull', (e) => {
        const lock = w().hull[e.lock];
        if (lock) { p.burst(50, lock.x, 0.2, lock.z, 0, 1.8, 0, 4.5, 1.6, 0.15, 1.4, 0.6, 0.92, 1.0, 0.9, 6); this.ping.x = lock.x; this.ping.z = lock.z; this.ping.t = 0; }
        this.addShake(0.6);
      }),
      b.on('crack', (e) => { this.addShake(e.big ? 0.35 : 0.06); }),
      b.on('starCaught', (e) => {
        p.burst(90, e.x, 1.4, e.z, 0, 1.6, 0, 7, 2.4, 0.16, 1.7, 1.0, 0.88, 0.5, 2.2, 3);
        p.burst(40, e.x, 1.4, e.z, 0, 2.4, 0, 3, 1.2, 0.3, 1.1, 1.0, 0.95, 0.8, 2.6, 1);
        this.ping.x = e.x; this.ping.z = e.z; this.ping.t = 0;
        this.addShake(0.35);
      }),
      b.on('stationPlaced', (e) => { p.burst(24, e.station.x, 0.3, e.station.z, 0, 1.2, 0, 3, 2, 0.14, 0.9, 0.95, 0.97, 1.0); }),
    );
  }

  /** Bursts of ice where the ship comes up (the ending). */
  eruption(strength: number): void {
    const C = this.world.def.centre;
    const cos = Math.cos(C.heading), sin = Math.sin(C.heading);
    for (let k = 0; k < 60 * strength; k++) {
      const lz = (Math.random() - 0.5) * C.length, lx = (Math.random() - 0.5) * C.beam * 1.4;
      const x = lx * cos - lz * sin, z = lx * sin + lz * cos;
      this.particles.spawn(x, 0.5, z, (Math.random() - 0.5) * 14, 8 + Math.random() * 16, (Math.random() - 0.5) * 14, 0.5 + Math.random() * 0.9, 2.2 + Math.random() * 1.5, 0.85, 0.95, 1.0, 0.25, 14, 0.4);
    }
    this.addShake(0.8 * strength);
  }

  // ---------- every frame ----------
  frame(dt: number, alive: boolean): void {
    const st = this.state, b = st.body, stage = this.stage, lk = this.look;
    this.t += dt;
    const spring = lk.spring;
    stage.setTime(skyTime(this.world.def, st.lake.time), spring);
    const day = stage.daylight;
    if (Math.abs(spring - this.lastSpring) > 0.002 || this.lastSpring < 0) {
      this.lastSpring = spring;
      for (const e of this.env) e.setSpring(spring);
    }
    for (const e of this.env) { e.setNight?.(day.night); e.update?.(dt, this.t); }
    stage.setFinale(lk.crackR, lk.glow, lk.gap, lk.melt);
    stage.setFade(lk.fade);

    // what lies in the middle: the ship, the plane or the whale
    const C = this.world.def.centre;
    const bob = lk.rise >= 1 ? Math.sin(this.t * 0.6) * 0.25 : 0;
    this.ship.group.position.y = THREE.MathUtils.lerp(C.sunk, C.afloat, lk.rise) + bob;
    this.ship.group.rotation.z = lk.rise >= 1 ? Math.sin(this.t * 0.45) * 0.025 : (1 - lk.rise) * 0.06;
    this.ship.update(dt, { t: this.t, frost: lk.frost, sails: lk.sails, glow: Math.max(lk.shipGlow, 0) });
    if (this.rigging) this.rigging.visible = lk.rise > 0.05;   // frozen in, only the bare masts stand out of the ice
    if (C.model === 'whale' && lk.rise >= 0.98 && alive && (this.spoutT -= dt) <= 0) {
      // the Old Grey breathes: a tall plume of spray from the blowhole
      this.spoutT = 6 + Math.random() * 5;
      const [bx, by, bz] = WHALE_BLOWHOLE, c = Math.cos(-C.heading), sn = Math.sin(-C.heading);
      const x = bx * c + bz * sn, z = -bx * sn + bz * c, y = this.ship.group.position.y + by;
      for (let k = 0; k < 70; k++) this.particles.spawn(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2.4, 7 + Math.random() * 5, (Math.random() - 0.5) * 2.4, 0.25 + Math.random() * 0.35, 1.6 + Math.random(), 0.92, 0.96, 1.0, 0.1, 1.2, 6);
    }

    // the world's own weather: gusts off the peaks, thin ice that creaks
    this.lakeEffects(dt, alive);
    if (alive) this.chimney(dt, spring);

    // the skater, the sled and the rope
    const playing = st.mode === 'play' || st.mode === 'intro' || st.mode === 'finale';
    const showSkater = playing && lk.gap < 0.3;
    this.skater.group.visible = this.sled.group.visible = this.rope.mesh.visible = showSkater;
    if (showSkater) {
      if (st.player.tool !== this.lastTool) { this.lastTool = st.player.tool; this.skater.setTool(st.player.tool); }
      if (st.player.sled !== this.lastSled) { this.lastSled = st.player.sled; this.sled.setLevel(st.player.sled); this.cargoKey = ''; }
      const key = st.player.cargo.length + ':' + (st.player.cargo[st.player.cargo.length - 1]?.id ?? '') + ':' + (st.player.cargo[0]?.id ?? '');
      if (key !== this.cargoKey) { this.cargoKey = key; this.sled.setCargo(st.player.cargo); }
      this.skater.group.position.set(b.x, b.y, b.z);
      this.skater.group.rotation.y = -b.heading;
      this.skater.update(dt, {
        t: this.t, speed: b.speed, lean: b.lean, stride: b.stride, airborne: b.airborne, y: b.y, spin: b.spin,
        cutting: b.cutting, cutProgress: b.cutProgress, drifting: b.drifting, braking: this.braking && b.speed > 1.5, tool: st.player.tool,
      });
      this.sled.group.position.set(st.sled.x, 0, st.sled.z);
      this.sled.group.rotation.y = -st.sled.heading;
      this.sled.update(dt, b.speed);
      this.sled.group.updateMatrixWorld();
      this.sled.hitch.getWorldPosition(this.v2);
      this.v1.set(b.x, b.y + 0.95, b.z);
      const dist = this.v1.distanceTo(this.v2);
      this.rope.update(this.v1, this.v2, Math.max(0, 3.6 - dist) * 0.35);
      stage.addShadow(b.x, b.z, 0.5, 1.75);
      stage.addShadow(st.sled.x, st.sled.z, 0.95, 0.7 + Math.min(1.2, st.player.cargo.length * 0.05));
      if (alive) { this.bladeMarks(dt); this.breathe(dt, spring); }
    } else this.blade.has = false;
    this.syncFriends(dt, alive);
    this.syncStations(dt, day.night);

    // where the tool will cut
    const tgt = stage.ice.uTarget.value;
    tgt.w = -1;
    if (st.mode === 'play' && !st.paused && (b.cutting || (b.speed < 5 && !st.recording)) && !b.airborne && !st.nearShore) {
      const cells = cutTargetCells(this.world, b, st.player.tool);
      if (cells.length) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const c of cells) { const x = this.world.cellX(c), z = this.world.cellZ(c); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        tgt.set((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) + CELL, b.cutting ? b.cutProgress : 0);
      }
    }
    // the first trip's glowing spot
    const gp = st.mode === 'play' && !st.recording ? this.guide : null;
    if (gp) { this.guideX = gp.x; this.guideZ = gp.z; }
    this.guideA += ((gp ? 1 : 0) - this.guideA) * Math.min(1, dt * 3);
    stage.ice.uGuide.value.set(this.guideX, this.guideZ, 6.5, this.guideA * (1 - day.day * 0.35));
    // the bay's leads, where they are now
    for (let k = 0; k < MAX_LEADS; k++) {
      const l = this.world.leads[k];
      if (!l || lk.gap > 0.2) { (stage.ice.uLeadW.value as any).setComponent(k, 0); continue; }
      const n = this.world.leadNow(l, this.world.leadT);
      stage.ice.uLeads.value[k].set(n.ax, n.az, n.bx, n.bz);
      stage.ice.uLeadW.value.setComponent(k, n.w);
    }
    // the ring that shows a find coming into view
    this.ping.t += dt;
    const pt = this.ping.t / 1.3;
    stage.ice.uPing.value.set(this.ping.x, this.ping.z, 1 + pt * 9, pt < 1 ? (1 - pt) * 0.9 : 0);
    // the colour of the trail follows the flow
    const fl = Math.min(FLOW_COLORS.length - 1.001, (b.flow / TRICKS.flowMax) * (FLOW_COLORS.length - 1));
    stage.ice.uFlowColor.value.copy(FLOW_COLORS[Math.floor(fl)]).lerp(FLOW_COLORS[Math.floor(fl) + 1], fl % 1);

    // warm light on the ice
    stage.addLamp(this.world.def.shore.x, this.world.def.shore.z - 5, 26, 0.35 + 1.5 * day.night);
    for (const s of this.stations.values()) {
      if (s.s.kind === 'lamp') stage.addLamp(s.s.x, s.s.z, 15, 0.9 + 1.2 * day.night);
      else if (s.s.kind === 'crew') stage.addLamp(s.s.x + 2, s.s.z, 9, 0.2 + 1.0 * day.night);
    }

    // a fallen star: it lights the ice around it
    const star = st.mode === 'play' ? st.star : null;
    if (this.star.update(alive ? dt : 0, star, this.t, this.particles, stage.camera.position)) {
      this.ping.x = star!.x; this.ping.z = star!.z; this.ping.t = 0;
      if (Math.hypot(star!.x - b.x, star!.z - b.z) < 140) this.addShake(0.3);
    }
    if (star && star.age >= STAR.fallS) stage.addLamp(star.x, star.z, 15, 1.1 * Math.min(1, (star.life - star.age) / 2.5));

    this.updateCamera(dt);
    const cam = stage.camera;
    for (const e of this.env) e.look?.(cam.position, day.keyDir, stage.time);
    this.finds.update(dt, cam.position.x, cam.position.z, stage.quality === 'low' ? 110 : 190);
    stage.update(alive ? dt : 0, b.x, b.z);

    // effects
    const pixelScale = stage.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    this.col.copy(day.keyColor).multiplyScalar(0.5).add(day.ambientSky).multiplyScalar(1.1);
    this.particles.setLight(this.col, pixelScale, day.keyDir, cam);
    if (alive) this.particles.update(dt);
    // powder blows over the ice: a little most of the time, a lot in a gust
    const gust = st.gust, wind = gust ? gust.dir : 2.1 + Math.sin(this.t * 0.013) * 0.7;
    const drift = stage.ice.uDrift.value as THREE.Vector3, amount = (gust ? (gust.phase === 'blow' ? 1 : 0.7) : 0.3 + 0.28 * Math.sin(this.t * 0.043 + 0.8)) * (1 - spring) * (1 - lk.melt);
    drift.set(Math.sin(wind), -Math.cos(wind), drift.z + (Math.max(0, amount) - drift.z) * Math.min(1, dt * 1.2));
    const weather = Math.max(0, Math.sin(this.t * 0.011 + 1.3) * 0.7 + Math.sin(this.t * 0.027) * 0.4) * (1 - spring);
    this.snowfall.update(this.t, cam.position, Math.min(1, weather + 0.12 * (1 - spring)), this.col, pixelScale);
    this.sled.group.getWorldPosition(this.v1);
    this.flyers.update(dt, this.v1.x, 0.9, this.v1.z);

    stage.render();
  }

  /** Breath in the cold air: a small cloud that drifts off as the skater leaves it behind. */
  private breathe(dt: number, spring: number): void {
    if (spring > 0.45) return;
    const b = this.state.body, hard = Math.min(1, b.speed / 14);
    if ((this.breathT -= dt) <= 0) { this.breathT = 3.3 - hard * 1.5; this.breathing = 0.55; }
    if (this.breathing <= 0) return;
    this.breathing -= dt;
    if (Math.random() > dt * 34) return;
    this.skater.mouth.getWorldPosition(this.v1);
    const fx = Math.sin(b.heading), fz = -Math.cos(b.heading), out = 0.55 + Math.random() * 0.35;
    this.particles.spawn(this.v1.x, this.v1.y, this.v1.z, b.vx * 0.72 + fx * out, 0.06 + Math.random() * 0.1, b.vz * 0.72 + fz * out,
      0.13 + Math.random() * 0.07, 1.1 + Math.random() * 0.7, 0.86, 0.91, 0.97, 0, -0.12, 1.7, VAPOUR);
  }

  /** Smoke from the cabin's chimney. */
  private chimney(dt: number, spring: number): void {
    if (!this.smoke || this.look.gap > 0.3 || (this.smokeT -= dt) > 0) return;
    this.smokeT = 0.3 + Math.random() * 0.14;
    this.smoke.getWorldPosition(this.v1);
    if (this.v1.distanceTo(this.stage.camera.position) > 420) return;
    const g = 0.62 + Math.random() * 0.16, k = 1 - spring * 0.5;
    this.particles.spawn(this.v1.x + (Math.random() - 0.5) * 0.25, this.v1.y, this.v1.z + (Math.random() - 0.5) * 0.25, 0.35 + Math.random() * 0.3, 1.25 + Math.random() * 0.3, 0.2, (0.75 + Math.random() * 0.4) * k, 8 + Math.random() * 3, g, g * 1.02, g * 1.07, 0, -0.06, 0.16, VAPOUR);
  }

  /** Gusts blow streaks of snow past the skater; thin ice creaks and spits chips. */
  private lakeEffects(dt: number, alive: boolean): void {
    const st = this.state, b = st.body, g = st.gust;
    if (!alive) return;
    if (g && st.mode === 'play') {
      const dx = Math.sin(g.dir), dz = -Math.cos(g.dir);
      const n = g.phase === 'blow' ? 90 : 14;
      for (let k = 0, m = Math.floor(n * dt + Math.random()); k < m; k++) {
        // upwind of the skater, carried past them
        const side = (Math.random() - 0.5) * 50, back = 12 + Math.random() * 30;
        const x = b.x - dx * back - dz * side, z = b.z - dz * back + dx * side;
        const sp = g.phase === 'blow' ? 18 + Math.random() * 10 : 9;
        this.particles.spawn(x, 0.2 + Math.random() * 2.2, z, dx * sp, 0.4 + Math.random(), dz * sp, 0.12 + Math.random() * 0.12, 2.2, 0.95, 0.97, 1.0, 0, 0.2, 0.3);
      }
    }
    if (st.creak > 0.3 && Math.random() < dt * 25) {
      const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.6;
      this.particles.spawn(b.x + Math.cos(a) * r, 0.05, b.z + Math.sin(a) * r, Math.cos(a), 1 + Math.random() * 1.5, Math.sin(a), 0.06, 0.5, 0.85, 0.95, 1.0, 0, 6, 3);
      if (st.creak > 0.6) this.addShake(dt * 0.6);
    }
  }

  private bladeMarks(dt: number): void {
    const b = this.state.body, tr = this.stage.trails, bl = this.blade;
    const fx = Math.sin(b.heading), fz = -Math.cos(b.heading), rx = Math.cos(b.heading), rz = Math.sin(b.heading);
    const pushing = Math.min(1, b.speed / 4);
    const pl = 0.13 + Math.max(0, Math.sin(b.stride)) * 0.2 * pushing, pr = 0.13 + Math.max(0, Math.sin(b.stride + Math.PI)) * 0.2 * pushing;
    const lx = b.x - rx * pl, lz = b.z - rz * pl, rxx = b.x + rx * pr, rzz = b.z + rz * pr;
    const slip = Math.abs(b.slip);
    if (bl.has && !b.airborne && b.speed > 0.4 && b.inWaterT <= 0) {
      const w = 0.05 + Math.min(0.32, slip * 0.035);
      const scratch = 0.3 + Math.min(0.6, slip * 0.12);
      const glow = b.speed > 5 ? Math.min(1, 0.1 + b.flow * 0.16 + (b.drifting ? 0.5 : 0) + slip * 0.04) : 0;
      tr.mark(bl.lx, bl.lz, lx, lz, w, scratch, glow);
      tr.mark(bl.rx, bl.rz, rxx, rzz, w, scratch, glow);
      // spray off the edges: powder that hangs in the air, and splinters shaved off the ice
      const rate = (slip - 2.2) * 5 + (this.braking && b.speed > 3 ? 14 : 0);
      if (rate > 0) {
        const n = Math.min(12, Math.floor(rate * dt * 9 + Math.random()));
        const side = Math.sign(b.slip) || 1;
        const snowy = this.world.snowAt(b.x, b.z) > 90 ? 1 : 0.55, hard = Math.min(1, slip / 9 + (this.braking ? 0.4 : 0));
        for (let k = 0; k < n; k++) {
          const sp = 2 + Math.random() * 3.5, chip = Math.random() > 0.35 + snowy * 0.35;
          this.particles.spawn(b.x + (Math.random() - 0.5) * 0.6, 0.05, b.z + (Math.random() - 0.5) * 0.6,
            (rx * side * 0.9 + fx * 0.5) * sp + b.vx * 0.3, (0.7 + Math.random() * 2.2 * (0.6 + 0.7 * hard)) * (chip ? 1.4 : 1), (rz * side * 0.9 + fz * 0.5) * sp + b.vz * 0.3,
            chip ? 0.035 + Math.random() * 0.045 : (0.2 + Math.random() * 0.26) * (0.6 + 0.4 * snowy), 0.55 + Math.random() * 0.6, 0.95, 0.97, 1.0, chip ? 0.12 : 0, chip ? 9 : 4.5, chip ? 1.2 : 2.6, chip ? CHIP : POWDER);
        }
      }
      // every push shaves a little off the ice too, and the sled's runners trail a haze of powder
      const push = Math.floor(b.stride / Math.PI);
      if (push !== this.lastPush) {
        this.lastPush = push;
        if (b.speed > 3 && b.speed < 24) for (let k = 0; k < 5; k++) {
          const s = push % 2 ? 1 : -1;
          this.particles.spawn(b.x + rx * s * 0.35, 0.04, b.z + rz * s * 0.35, rx * s * (0.8 + Math.random()) + b.vx * 0.45, 0.5 + Math.random() * 0.8, rz * s * (0.8 + Math.random()) + b.vz * 0.45, k < 2 ? 0.17 : 0.035, 0.45 + Math.random() * 0.3, 0.95, 0.97, 1.0, 0, 4, 2.4, k < 2 ? POWDER : CHIP);
        }
      }
      if (b.speed > 7 && Math.random() < dt * (b.speed - 5) * 2.2) {
        const sl = this.state.sled, s = Math.random() < 0.5 ? -1 : 1;
        this.particles.spawn(sl.x + rx * s * 0.4, 0.06, sl.z + rz * s * 0.4, b.vx * 0.35 + rx * s * 0.6, 0.35 + Math.random() * 0.5, b.vz * 0.35 + rz * s * 0.6, 0.2 + Math.random() * 0.16, 0.8, 0.95, 0.97, 1.0, 0, 1.2, 2, POWDER);
      }
      // snow thrown up by the broom when ploughing through deep snow at speed
      if (b.speed > 6 && this.world.snowAt(b.x + fx * 2, b.z + fz * 2) > 150 && Math.random() < dt * 30) {
        const r = BROOMS[this.state.player.broom].value, side = Math.random() < 0.5 ? -1 : 1;
        this.particles.spawn(b.x + rx * side * r * 0.8 + fx, 0.05, b.z + rz * side * r * 0.8 + fz, rx * side * 2 + b.vx * 0.4, 0.8 + Math.random() * 1.2, rz * side * 2 + b.vz * 0.4, 0.2 + Math.random() * 0.2, 0.7, 0.96, 0.98, 1.0, 0, 5, 2.5);
      }
    }
    bl.lx = lx; bl.lz = lz; bl.rx = rxx; bl.rz = rzz; bl.has = !b.airborne;
    // chips while the tool works
    if (b.cutting && Math.random() < dt * 40) {
      this.skater.toolTip.getWorldPosition(this.v1);
      this.particles.spawn(this.v1.x, Math.max(0.05, this.v1.y), this.v1.z, (Math.random() - 0.5) * 4, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 4, 0.06 + Math.random() * 0.07, 0.6, 0.85, 0.95, 1.0, this.state.player.tool >= 4 ? 0.3 : 0, 9, 1.5);
    }
  }

  private syncFriends(dt: number, alive: boolean): void {
    const remotes = this.state.remotes;
    for (const [id, f] of this.friends) if (!remotes.has(id)) { this.stage.scene.remove(f.model.group); this.friends.delete(id); }
    for (const [id, r] of remotes) {
      let f = this.friends.get(id);
      if (!f) {
        f = { model: createSkater(r.color), lx: 0, lz: 0, rx: 0, rz: 0, has: false };
        this.friends.set(id, f); this.stage.scene.add(f.model.group); this.stage.reflect(f.model.group); this.stage.cast(f.model.group);
      }
      this.poseFriend(f, r, dt, alive);
    }
  }
  private poseFriend(f: Friend, r: RemotePlayer, dt: number, alive: boolean): void {
    f.model.group.position.set(r.rx, r.y, r.rz);
    f.model.group.rotation.y = -r.rh;
    f.model.setTool(r.tool);
    f.model.update(dt, { t: this.t, speed: r.speed, lean: r.lean, stride: this.t * (2 + r.speed * 0.5), airborne: r.y > 0.05, y: r.y, spin: 0, cutting: r.cutting, cutProgress: 0.5, drifting: r.drifting, braking: false, tool: r.tool });
    this.stage.addShadow(r.rx, r.rz, 0.5, 1.75);
    const rx = Math.cos(r.rh) * 0.14, rz = Math.sin(r.rh) * 0.14;
    if (alive && f.has && r.y < 0.05 && r.speed > 0.5) {
      const w = r.drifting ? 0.22 : 0.06;
      this.stage.trails.mark(f.lx, f.lz, r.rx - rx, r.rz - rz, w, 0.4, r.drifting ? 0.6 : 0.15);
      this.stage.trails.mark(f.rx, f.rz, r.rx + rx, r.rz + rz, w, 0.4, r.drifting ? 0.6 : 0.15);
    }
    f.lx = r.rx - rx; f.lz = r.rz - rz; f.rx = r.rx + rx; f.rz = r.rz + rz; f.has = r.y < 0.05;
  }

  private syncStations(dt: number, night: number): void {
    const list = this.state.lake.stations;
    if (list.length !== this.stations.size || list.some((s) => !this.stations.has(s.id))) {
      for (const [id, s] of this.stations) if (!list.some((l) => l.id === id)) { this.stage.scene.remove(s.model.group); this.stations.delete(id); }
      for (const s of list) {
        if (this.stations.has(s.id)) continue;
        const model = createStationModel(s.kind);
        model.group.position.set(s.x, 0, s.z);
        model.group.rotation.y = ((s.id % 628) / 100);
        this.stage.scene.add(model.group); this.stage.reflect(model.group); this.stage.cast(model.group);
        this.stations.set(s.id, { model, s });
      }
    }
    const sunk = this.look.gap > 0.25;
    for (const s of this.stations.values()) {
      s.model.group.visible = !sunk;
      if (sunk) continue;
      s.model.update(dt, this.t, this.state.mode === 'play');
      s.model.setNight(night);
      this.stage.addShadow(s.s.x, s.s.z, 1.6, 2.2);
    }
  }

  // ---------- the camera ----------
  private updateCamera(dt: number): void {
    const b = this.state.body, cam = this.stage.camera;
    let fov = 58;
    const pos = this.v1, target = this.v2;
    if (this.shot) {
      pos.copy(this.shot.pos); target.copy(this.shot.target); fov = this.shot.fov;
    } else {
      // look along the way the skater travels, so spins and drifts do not whip the view around
      const moving = b.speed > 2.5;
      const want = moving ? Math.atan2(b.vx, -b.vz) : b.heading;
      let d = want - this.camYaw;
      d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      // a little of the heading mixes in, so a drift shows the skater from the side
      let dh = b.heading - want;
      dh = ((dh + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      this.camYaw += (d + (moving && !b.airborne ? dh * 0.25 : 0)) * Math.min(1, dt * (b.airborne ? 1.5 : 3.2));
      const yaw = this.camYaw, sp = b.speed;
      const fx = Math.sin(yaw), fz = -Math.cos(yaw);
      const cut = b.cutting ? 1 : 0;
      this.orbitA += dt * 0.25;
      switch (this.camMode) {
        case 'low':
          pos.set(b.x - fx * (4.2 + sp * 0.08), 0.75 + b.y * 0.5, b.z - fz * (4.2 + sp * 0.08));
          target.set(b.x + fx * 6, 1.5 + b.y, b.z + fz * 6); fov = 74; break;
        case 'side': {
          const rx = Math.cos(yaw), rz = Math.sin(yaw);
          pos.set(b.x + rx * 9 + fx * 3, 1.6, b.z + rz * 9 + fz * 3);
          target.set(b.x + fx * 1.5, 1.0 + b.y, b.z + fz * 1.5); fov = 50; break;
        }
        case 'top':
          pos.set(b.x - fx * 0.5, 15 + sp * 0.25, b.z - fz * 0.5);
          target.set(b.x + fx * 1.5, 0, b.z + fz * 1.5); fov = 50; break;
        case 'orbit':
          pos.set(b.x + Math.sin(this.orbitA) * 13, 3.2 + Math.sin(this.orbitA * 0.7) * 1.4, b.z + Math.cos(this.orbitA) * 13);
          target.set(b.x, 1.1 + b.y, b.z); fov = 48; break;
        case 'vista':
          pos.set(b.x - fx * 30, 16, b.z - fz * 30);
          target.set(b.x + fx * 30, 0, b.z + fz * 30); fov = 52; break;
        default: {
          const dist = 8.2 + sp * 0.2 - cut * 1.6, height = 3.5 + sp * 0.06 + cut * 1.6;
          pos.set(b.x - fx * dist, height + b.y * 0.35, b.z - fz * dist);
          const ahead = 3.5 + sp * 0.28 - cut * 2.5;
          target.set(b.x + fx * ahead, 1.15 + b.y * 0.5 - cut * 0.9, b.z + fz * ahead);
          fov = 56 + Math.min(16, sp * 0.62) + b.flow * 0.8;
        }
      }
    }
    if (!this.camInit) { this.camPos.copy(pos); this.camTarget.copy(target); this.camInit = true; cam.fov = fov; }
    const k = this.shot ? Math.min(1, dt * 1.6) : Math.min(1, dt * (this.camMode === 'chase' ? 7 : 5));
    this.camPos.lerp(pos, k); this.camTarget.lerp(target, Math.min(1, k * 1.4));
    if (this.camPos.y < 0.35) this.camPos.y = 0.35;
    cam.position.copy(this.camPos);
    // coming down after a jump the camera sinks with the knees and comes back up; standing about it breathes a little
    if (this.state.settings.camShake && !this.shot) {
      this.dipV += (-this.dip * 95 - this.dipV * 13) * dt; this.dip += this.dipV * dt;
      this.sway += (Math.max(0, 1 - b.speed / 5) - this.sway) * Math.min(1, dt * 1.5);
      cam.position.y += this.dip + Math.sin(this.t * 0.9) * 0.022 * this.sway;
      cam.position.x += Math.sin(this.t * 0.53) * 0.03 * this.sway;
      if (cam.position.y < 0.35) cam.position.y = 0.35;
    } else this.dip = this.dipV = 0;
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 0.35;
      cam.position.x += (Math.sin(this.t * 83) + Math.sin(this.t * 47)) * s * 0.5;
      cam.position.y += Math.sin(this.t * 71) * s * 0.6;
      this.shake *= Math.exp(-dt * 5);
    }
    const roll = this.state.settings.camShake ? 0.062 : 0.03;
    cam.up.set(this.shot ? 0 : -Math.cos(this.camYaw) * b.lean * roll, 1, this.shot ? 0 : -Math.sin(this.camYaw) * b.lean * roll);
    cam.lookAt(this.camTarget);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  /** Jump the camera to where it should be (after a cut between shots). */
  snapCamera(): void { this.camInit = false; }

  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    const v = this.v1.set(x, y, z).project(this.stage.camera);
    const el = this.stage.canvas;
    return { x: (v.x * 0.5 + 0.5) * el.clientWidth, y: (-v.y * 0.5 + 0.5) * el.clientHeight, visible: v.z > -1 && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  dispose(): void { for (const off of this.offs) off(); this.stage.dispose(); }
}

export { LAKE_R };
