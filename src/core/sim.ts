// The rules of the game: skating, sweeping, cutting, the sled, selling, upgrades, stations and co-op.
// No drawing and no DOM here; everything the rest needs to know goes out through the bus.
import {
  AUTO, BLOCK_VALUE, BROOMS, CELL, DAY_LENGTH_S, FIND_BY_ID, GRID, SKATE, SKATES, SLEDS,
  STAR, STATIONS, TOOLS, TRICKS, stationCost as stationPrice,
} from './config';
import { skyTime } from './lakes';
import type { LevelDef, StationKind, ToolDef, UpgradeKind } from './config';
import { ORDER_SLOTS, deliver, makeOrder, nicePrice } from './orders';
import type { Bus, CargoItem, GameState, InputState, NetAPI, NetMsg, PlayerBody, RemotePlayer, Station } from './types';
import { CUT_OPEN, CUT_WATER, World } from './world';

export interface Sim {
  step(dt: number, input: InputState): void;
  nextCost(kind: UpgradeKind): number | null;
  buy(kind: UpgradeKind): boolean;
  stationCost(kind: StationKind): number | null;
  buyStation(kind: StationKind): boolean;
  placeStation(kind: StationKind): boolean;
  onNet(from: string, msg: NetMsg): void;
  peerLeft(id: string): void;
  creditOffline(awayS: number): number;
  topSpeed(): number;
}

// ---------- feel, beyond the numbers in config.ts ----------
const ROPE = 3.4;                 // metres of rope to the sled
const AIR_SPIN = 2.6;             // steering spins this much faster in the air
const TUCK_SPIN = 1.6;            // and this much more with drift held (a tuck): how a 360 fits into one jump
const CLEAN = 0.6;                // radians off the direction of travel that still land clean
const SPIN_SLACK = 0.3;           // radians short of a half turn that still count
const AUTO_HOP = true;            // at speed, the skater hops holes that one jump clears by itself
const BUMP_SPEED = 2.5;           // slower than this, a hole's edge only stops the skater (no splash)
const STALE = 0.65;               // the same kind of trick again within STALE_S pays this share each time
const STALE_S = 10;
const COMBO_S = 4;                // tricks this close together chain
const AHEAD = 1.7;                // a standing tool cuts this far in front of the skater
const AIR_TIME = (2 * SKATE.jumpV) / SKATE.gravity;
const PALETTE = [0xff7a59, 0x59c3ff, 0xffd166, 0x9b8cff, 0x6ee7a8, 0xff8fd0];
/** The buyer's welcome: paid on top of the very first load a player sells. */
export const WELCOME_BONUS = 80;
// High Tarn's dangers
const GUST = { everyS: 26, spreadS: 16, warnS: 2.6, blowS: 2.4, push: 8.5 };
const THIN = { creakS: 0.7, breakS: 1.7, stillSpeed: 1.6 };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const fin = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
/** The shortest way from angle b to angle a, -π to π. */
function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const LEVELS: Record<UpgradeKind, readonly (LevelDef | ToolDef)[]> = { tool: TOOLS, skates: SKATES, sled: SLEDS, broom: BROOMS };

export function slotsUsed(cargo: CargoItem[]): number {
  let n = 0;
  for (const c of cargo) n += c.slots;
  return n;
}

/**
 * The cells the tool would cut now. A standing tool (pick, saw, auger) cuts the cell in front of the
 * skater. A moving tool (chainsaw and up) cuts the block right behind the skater's own cell, so the
 * skater mows what they skate over and never opens the ice under their own feet.
 */
export function cutTargetCells(world: World, b: PlayerBody, toolIndex: number): number[] {
  const T = TOOLS[clamp(toolIndex | 0, 0, TOOLS.length - 1)];
  const own = world.cellAt(b.x, b.z);
  if (own < 0) return [];
  const ox = own % GRID, oz = Math.floor(own / GRID);
  let ang = b.heading;
  if (T.moving && b.speed > 1) ang = Math.atan2(b.vx, -b.vz);
  const dx = Math.sin(ang), dz = -Math.cos(ang);
  const out: number[] = [];
  const add = (cx: number, cz: number) => { if (cx >= 0 && cz >= 0 && cx < GRID && cz < GRID) out.push(cz * GRID + cx); };

  if (!T.moving) {
    let c = world.cellAt(b.x + dx * AHEAD, b.z + dz * AHEAD);
    if (c === own) c = world.cellAt(b.x + dx * (AHEAD + CELL * 0.8), b.z + dz * (AHEAD + CELL * 0.8));
    if (c < 0 || c === own) return [];
    if (T.size <= 1) return [c];
    // a bigger standing tool: the block grows away from the skater
    const cx = c % GRID, cz = Math.floor(c / GRID);
    const ax = Math.abs(dx) > Math.abs(dz), s = ax ? Math.sign(dx) : Math.sign(dz);
    for (let k = 0; k < T.size; k++) for (let l = 0; l < T.size; l++) {
      const lat = l - Math.floor((T.size - 1) / 2);
      if (ax) add(cx + k * s, cz + lat); else add(cx + lat, cz + k * s);
    }
    return out;
  }

  const alongX = Math.abs(dx) > Math.abs(dz);
  const s = alongX ? Math.sign(dx) || 1 : Math.sign(dz) || 1;
  // sideways: an odd block is centred on the path; an even one leans to the half of the cell the skater is in
  const fracX = (b.x + (GRID * CELL) / 2) / CELL - ox, fracZ = (b.z + (GRID * CELL) / 2) / CELL - oz;
  const side = (alongX ? fracZ : fracX) >= 0.5 ? 1 : -1;
  for (let k = 1; k <= T.size; k++) for (let l = 0; l < T.size; l++) {
    const lat = T.size % 2 === 1 ? l - (T.size - 1) / 2 : (l - (T.size / 2 - 1)) * 1 + (side > 0 ? 0 : -1);
    if (alongX) add(ox - k * s, oz + lat); else add(ox + lat, oz - k * s);
  }
  return out;
}

interface StationAux {
  pay: number;        // crews: coins earned and not shown yet
  payT: number;
  sweepT: number;     // lamps
  thawT: number;
  finds: number[] | null; // machines: ids of the finds within reach of its arm
}

export function createSim(state: GameState, world: World, bus: Bus, net: NetAPI): Sim {
  const b = state.body;
  const L = world.def, SHORE = L.shore, LAKE_R = L.r;
  /** What a block of a zone is worth on this lake. */
  const blockValue = (zone: number) => Math.max(1, Math.round(BLOCK_VALUE[clamp(zone | 0, 1, 5)] * L.blockMul));
  const hullCells = new Set<number>(world.hull.map((h) => h.cell));
  const aux = new Map<number, StationAux>();
  const remoteT = new Map<string, number>(); // seconds since each remote's last position
  const names = new Map<string, { name?: string; color?: number }>(); // what `hi` said, for remotes not seen yet

  // what the sim remembers between steps (none of it is saved)
  let clock = 0;
  let lastSolidX = b.x, lastSolidZ = b.z;
  let sweepX = NaN, sweepZ = NaN;
  let strokes: number[] = [];
  let strokesT = 0, posT = 0;
  let jumpBuf = 0, airT = 0, overWater = false, overLead = false, hopped = false;
  let pivot = 0; // radians still to turn after landing backwards (a quick pivot back into the direction of travel)
  let turnDir = 0, turnAccum = 0, carveT = -99, carveChain = 0, carvePay = 0;
  let combo = 0, comboT = 0, lastTrickT = -99;
  let lastFlow = Math.floor(b.flow);
  const stale = new Map<string, { n: number; t: number }>();
  let wasDrifting = false;
  let sledFullT = -99, tooDeepT = -99, lampHintT = -1e9;
  let lockedCell = -1;
  let crackT = 12 + Math.random() * 20;
  let phase = phaseOf(state.lake.time);
  let svx = 0, svz = 0; // the sled's own speed
  let wasNearShore = false;
  let starT = STAR.firstS;
  let gustT = GUST.everyS * 0.6 + Math.random() * GUST.spreadS, gustDir = 0;
  let thinT = 0, thinSpring = -1, thinTold = 0;
  state.hullFreed = state.lake.hull.length;
  state.star = null; state.gust = null; state.creak = 0;
  world.leadT = state.lake.time;

  const coop = () => net.status === 'open';
  const authority = () => !coop() || net.isHost; // who opens cells for crews, machines and lamps
  const send = (m: NetMsg) => {
    if (!coop()) return;
    // changes to the lake say which lake they were made on
    if (m.k === 'cut' || m.k === 'sweep' || m.k === 'hull' || m.k === 'station' || m.k === 'finale') m.w = world.seed;
    try { net.send(m); } catch { /* the room went away */ }
  };
  const me = () => net.id ?? 'me';
  const toolDef = () => TOOLS[clamp(state.player.tool, 0, TOOLS.length - 1)];
  const capacity = () => SLEDS[clamp(state.player.sled, 0, SLEDS.length - 1)].value;

  function topSpeed(): number {
    const base = SKATES[clamp(state.player.skates, 0, SKATES.length - 1)].value;
    const load = Math.min(slotsUsed(state.player.cargo), capacity());
    return base * (1 - SKATE.sledDrag * load) * (1 + 0.03 * b.flow);
  }

  function phaseOf(t0: number): 'dawn' | 'day' | 'dusk' | 'night' {
    const t = skyTime(L, t0);
    return t >= 0.95 || t < 0.05 ? 'dawn' : t < 0.45 ? 'day' : t < 0.55 ? 'dusk' : 'night';
  }

  // ---------- coins and tricks ----------
  function earn(amount: number, reason: 'sell' | 'trick' | 'crew' | 'offline' | 'gift' | 'order' | 'star', x?: number, z?: number, quiet = false): void {
    if (!(amount > 0)) return;
    state.player.coins += amount;
    state.player.totalEarned += amount;
    if (!quiet) bus.emit('coins', { amount, reason, x, z });
  }

  function addFlow(n: number): void {
    b.flow = clamp(b.flow + n, 0, TRICKS.flowMax);
    lastTrickT = clock;
  }

  function trickCoins(base: number, kind: string): number {
    const zone = clamp(state.zone || 1, 1, 5);
    let c = base * (1 + b.flow) * (1 + state.player.skates) * Math.sqrt(BLOCK_VALUE[zone] / 3);
    const s = kind ? stale.get(kind) : undefined;
    if (!kind) { /* carves never go stale: the chain is the point */ }
    else if (s && clock - s.t < STALE_S) { c *= Math.pow(STALE, s.n); s.n++; s.t = clock; } else stale.set(kind, { n: 1, t: clock });
    return Math.max(1, Math.round(c));
  }

  function trick(name: string, base: number, kind: string, flow: number, tell = true): void {
    const coins = trickCoins(base, kind);
    combo = clock - comboT <= COMBO_S ? combo + 1 : 1;
    comboT = clock;
    const st = state.player.stats;
    st.tricks++;
    if (combo > st.bestCombo) st.bestCombo = combo;
    earn(coins, 'trick', b.x, b.z);
    addFlow(flow);
    bus.emit('trick', { name, coins, combo });
    if (tell) send({ k: 'trick', name, coins });
  }

  // ---------- the skater ----------
  function nearestSolid(x: number, z: number): [number, number] {
    const c = world.cellAt(x, z);
    if (c < 0) return [0, LAKE_R - 40];
    const cx = c % GRID, cz = Math.floor(c / GRID);
    for (let r = 1; r < 14; r++) {
      let best = -1, bestD = Infinity;
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x2 = cx + dx, z2 = cz + dz;
        if (x2 < 0 || z2 < 0 || x2 >= GRID || z2 >= GRID) continue;
        const i = z2 * GRID + x2;
        if (world.cut[i] === CUT_WATER || world.cut[i] === CUT_OPEN) continue;
        if (!world.inLake(world.cellX(i), world.cellZ(i), 6) || world.isWater(world.cellX(i), world.cellZ(i))) continue;
        const d = (world.cellX(i) - x) ** 2 + (world.cellZ(i) - z) ** 2;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0) return [world.cellX(best), world.cellZ(best)];
    }
    return [x, z];
  }

  /** Metres of open water straight ahead, from (x, z) along (dx, dz); Infinity if no far side is near. */
  function gapAhead(x: number, z: number, dx: number, dz: number): number {
    for (let d = 0.75; d <= 24; d += 0.75) if (!world.isWater(x + dx * d, z + dz * d)) return d;
    return Infinity;
  }

  function takeOff(auto: boolean): void {
    b.vy = SKATE.jumpV; b.airborne = true; b.y = 0.001; b.spin = 0; pivot = 0;
    airT = 0; overWater = false; overLead = false; hopped = auto; jumpBuf = 0;
    bus.emit('jump', {});
  }

  function land(): void {
    b.y = 0; b.vy = 0; b.airborne = false;
    const sp = Math.hypot(b.vx, b.vz);
    let clean = true;
    if (sp > 1.5) {
      const d = Math.abs(angleDiff(b.heading, Math.atan2(b.vx, -b.vz)));
      clean = d < CLEAN || Math.PI - d < CLEAN;
    }
    const spin = b.spin, air = airT;
    bus.emit('land', { clean, spin, air, lead: overLead });
    if (!clean) {
      b.vx *= 0.5; b.vz *= 0.5; b.flow = 0; combo = 0;
    } else if (state.mode === 'play') {
      const halves = Math.floor((Math.abs(spin) + SPIN_SLACK) / Math.PI);
      if (halves >= 1) trick(String(halves * 180), TRICKS.spin180 * halves, 'spin' + halves, 0.5 * halves);
      if (overWater && !hopped) trick('Gap', TRICKS.gap, 'gap', 0.6);
      const airN = Math.floor((air - 0.5) / 0.3);
      if (airN >= 1) trick('Air', TRICKS.air * airN, 'air', 0.2, false);
    }
    b.spin = 0;
    // landed backwards after a half turn: pivot on into the direction of travel, the way the spin was going
    pivot = 0;
    if (clean && sp > 1.5) {
      let d = angleDiff(Math.atan2(b.vx, -b.vz), b.heading);
      if (Math.abs(d) > Math.PI / 2) {
        if (spin !== 0 && Math.sign(d) !== Math.sign(spin)) d += Math.PI * 2 * Math.sign(spin);
        pivot = d;
      }
    }
  }

  function endDrift(): void {
    if (b.driftM >= 6) trick(`Drift ${Math.round(b.driftM)} m`, b.driftM * TRICKS.driftPerM, 'drift', Math.min(1.5, b.driftM / 25), b.driftM >= 20);
    bus.emit('driftEnd', { metres: b.driftM });
    b.driftM = 0;
  }

  function stepBody(dt: number, steer: number, throttle: number, drift: boolean, action: boolean, wantJump: boolean): void {
    const play = state.mode === 'play';
    const T = toolDef();
    if (b.inWaterT > 0) { b.inWaterT = Math.max(0, b.inWaterT - dt); if (b.inWaterT > 0.7) throttle = Math.min(throttle, 0); }
    if (wantJump) jumpBuf = 0.15; else jumpBuf = Math.max(0, jumpBuf - dt);

    const top = topSpeed();
    let fx = Math.sin(b.heading), fz = -Math.cos(b.heading);
    const speed0 = Math.hypot(b.vx, b.vz);
    let turned = 0;

    if (b.airborne) {
      // in the air the body spins freely and the flight goes where it went
      turned = steer * SKATE.turnRate * AIR_SPIN * (drift ? TUCK_SPIN : 1) * dt;
      b.heading += turned; b.spin += turned;
      b.vy -= SKATE.gravity * dt;
      b.y += b.vy * dt;
      airT += dt;
      state.player.stats.airtime += dt;
      b.x += b.vx * dt; b.z += b.vz * dt;
      if (world.isWater(b.x, b.z)) { overWater = true; if (world.leads.length && world.inLead(b.x, b.z)) overLead = true; } else { lastSolidX = b.x; lastSolidZ = b.z; }
      if (b.y <= 0 && b.vy < 0) land();
    } else {
      // --- steering ---
      const k = clamp(speed0 / Math.max(1, top), 0, 1);
      let rate = SKATE.turnRate + (SKATE.turnRateFast - SKATE.turnRate) * k;
      const drifting = drift && speed0 > 4 && play;
      if (drifting) rate *= 1.35;
      turned = steer * rate * dt;
      b.heading += turned;
      const pivoting = pivot !== 0;
      if (pivoting) {
        const stepA = Math.sign(pivot) * Math.min(Math.abs(pivot), 11 * dt);
        b.heading += stepA; pivot -= stepA;
        if (Math.abs(pivot) < 1e-3) pivot = 0;
        throttle = 0;
      }
      fx = Math.sin(b.heading); fz = -Math.cos(b.heading);
      const rx = Math.cos(b.heading), rz = Math.sin(b.heading);
      let vf = b.vx * fx + b.vz * fz, vs = b.vx * rx + b.vz * rz;

      // --- pushing, gliding, braking ---
      const standingTool = action && !T.moving && play && slotsUsed(state.player.cargo) < capacity();
      let cap = top;
      if (action && T.moving && play) cap = Math.min(cap, SKATE.cutSpeed);
      let braking = throttle < -0.05 || standingTool;
      if (standingTool) {
        vf -= Math.sign(vf) * Math.min(Math.abs(vf), SKATE.brake * dt);
      } else if (throttle > 0.05) {
        if (vf < cap) vf = Math.min(cap, vf + SKATE.accel * throttle * clamp(1.2 - vf / cap, 0.12, 1) * dt);
        b.stride += dt * (3.2 + Math.abs(vf) * 0.42);
      } else if (throttle < -0.05) {
        if (vf > 0.3) vf = Math.max(0, vf + SKATE.brake * throttle * dt);
        else vf = Math.max(-3.5, vf + SKATE.accel * 0.4 * throttle * dt); // a slow skate backwards
      }
      if (vf > cap) vf = Math.max(cap, vf - 7 * dt); // a heavier sled or a running saw slows the skater down
      vf *= Math.exp(-SKATE.glide * dt);
      if (Math.abs(throttle) <= 0.05) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 0.35 * dt); // comes to rest in the end

      // --- edges: the sideways slide dies, and a carve turns it into speed along the new heading ---
      const before = Math.hypot(vf, vs);
      if (!pivoting) vs *= Math.exp(-(drifting ? SKATE.driftGrip : braking ? SKATE.grip * 1.4 : SKATE.grip) * dt);
      if (!braking && !pivoting) {
        const after = Math.hypot(vf, vs);
        if (after > 1e-4) {
          const want = after + (before - after) * (drifting ? 0.55 : 0.9);
          vf *= want / after; vs *= want / after;
        }
      }
      b.vx = fx * vf + rx * vs; b.vz = fz * vf + rz * vs;

      // --- drift and carve ---
      if (drifting && !wasDrifting) { b.driftM = 0; bus.emit('driftStart', {}); }
      if (drifting && Math.abs(vs) > 2) b.driftM += Math.hypot(b.vx, b.vz) * dt;
      if (!drifting && wasDrifting) endDrift();
      b.drifting = drifting; wasDrifting = drifting;

      if (play && speed0 > 8 && Math.abs(steer) > 0.4) {
        const dir = Math.sign(steer);
        if (dir !== turnDir) {
          if (turnDir !== 0 && turnAccum >= 0.35) {
            carveChain = clock - carveT <= 1.8 ? carveChain + 1 : 0;
            carveT = clock;
            if (carveChain > 0) {
              const c = trickCoins(TRICKS.carve, '');
              earn(c, 'trick', b.x, b.z, true);
              carvePay += c;
              addFlow(0.25);
              if (carveChain % 3 === 0) {
                combo = clock - comboT <= COMBO_S ? combo + 1 : 1; comboT = clock;
                state.player.stats.tricks++;
                if (combo > state.player.stats.bestCombo) state.player.stats.bestCombo = combo;
                bus.emit('trick', { name: `Carve ×${carveChain}`, coins: carvePay, combo });
                bus.emit('coins', { amount: carvePay, reason: 'trick', x: b.x, z: b.z });
                carvePay = 0;
              }
            }
          }
          turnDir = dir; turnAccum = 0;
        }
        turnAccum += Math.abs(turned);
      }
      if (clock - carveT > 1.8 && (carveChain > 0 || carvePay > 0)) {
        if (carvePay > 0) bus.emit('coins', { amount: carvePay, reason: 'trick', x: b.x, z: b.z });
        carveChain = 0; carvePay = 0;
      }

      // --- move ---
      const px = b.x, pz = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt;

      // --- holes ---
      if (state.mode !== 'finale') {
        const sp = Math.hypot(b.vx, b.vz);
        if (world.isWater(b.x, b.z)) {
          const fast = sp >= BUMP_SPEED;
          if (world.isWater(lastSolidX, lastSolidZ)) [lastSolidX, lastSolidZ] = nearestSolid(b.x, b.z);
          b.x = lastSolidX; b.z = lastSolidZ;
          b.vx *= -0.3; b.vz *= -0.3;
          if (fast) { b.inWaterT = 1.2; b.flow = 0; combo = 0; bus.emit('splash', {}); }
        } else {
          lastSolidX = b.x; lastSolidZ = b.z;
          if (play && jumpBuf > 0 && b.inWaterT <= 0.5) takeOff(false);
          else if (AUTO_HOP && play && sp >= 3) {
            const dx = b.vx / sp, dz = b.vz / sp, look = Math.max(0.5, sp * 0.1);
            if (world.isWater(b.x + dx * look, b.z + dz * look)) {
              const gap = look + gapAhead(b.x + dx * look, b.z + dz * look, dx, dz);
              if (sp * AIR_TIME * 0.92 >= gap + 0.4) takeOff(true);
            }
          }
        }
      }
      void px; void pz;
    }

    // --- the lake's edge ---
    const r = Math.hypot(b.x, b.z);
    if (r > LAKE_R - 3) {
      const nx = b.x / r, nz = b.z / r, over = r - (LAKE_R - 3);
      const out = b.vx * nx + b.vz * nz;
      const push = over * 14 * dt + (out > 0 ? out * Math.min(1, 6 * dt) : 0);
      b.vx -= nx * push; b.vz -= nz * push;
      if (r > LAKE_R - 0.5) { b.x = nx * (LAKE_R - 0.5); b.z = nz * (LAKE_R - 0.5); }
    }

    // --- what the model and the sound read ---
    const sp = Math.hypot(b.vx, b.vz);
    b.speed = sp;
    b.slip = b.vx * Math.cos(b.heading) + b.vz * Math.sin(b.heading);
    const leanTo = b.airborne ? 0 : clamp(((turned / Math.max(dt, 1e-4)) * sp) / 26 + b.slip / 9, -1, 1);
    b.lean += (leanTo - b.lean) * Math.min(1, 8 * dt);
    state.player.stats.distance += sp * dt;
    if (b.heading > 1e4 || b.heading < -1e4) b.heading %= Math.PI * 2;
    guardBody();
  }

  function guardBody(): void {
    if (!Number.isFinite(b.x + b.z + b.y + b.vx + b.vz + b.vy + b.heading + b.lean + b.flow + b.spin)) {
      const [x, z] = Number.isFinite(lastSolidX + lastSolidZ) ? [lastSolidX, lastSolidZ] : [0, LAKE_R - 40];
      b.x = x; b.z = z; b.y = 0; b.vx = 0; b.vz = 0; b.vy = 0; b.lean = 0; b.spin = 0; b.airborne = false;
      if (!Number.isFinite(b.heading)) b.heading = 0;
      if (!Number.isFinite(b.flow)) b.flow = 0;
    }
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 60) { b.vx *= 60 / sp; b.vz *= 60 / sp; b.speed = 60; }
  }

  // ---------- the sled ----------
  function stepSled(dt: number): void {
    const s = state.sled;
    let dx = b.x - s.x, dz = b.z - s.z, dist = Math.hypot(dx, dz);
    if (!Number.isFinite(dist) || dist > 14) { // jumped far (a load, a friend's lake): put it behind the skater
      s.x = b.x - Math.sin(b.heading) * ROPE; s.z = b.z + Math.cos(b.heading) * ROPE; s.heading = b.heading; svx = svz = 0;
      return;
    }
    const ox = s.x, oz = s.z;
    s.x += svx * dt; s.z += svz * dt;
    dx = b.x - s.x; dz = b.z - s.z; dist = Math.hypot(dx, dz) || 1e-4;
    if (dist > ROPE) { s.x = b.x - (dx / dist) * ROPE; s.z = b.z - (dz / dist) * ROPE; }
    else if (dist < 1.7) { s.x = b.x - (dx / dist) * 1.7; s.z = b.z - (dz / dist) * 1.7; } // never under the skater's feet
    svx = (s.x - ox) / dt; svz = (s.z - oz) / dt;
    // runners: it slides easily forwards and not sideways, which is what makes it swing out and settle
    const fx = Math.sin(s.heading), fz = -Math.cos(s.heading), rx = -fz, rz = fx;
    let vf = svx * fx + svz * fz, vs = svx * rx + svz * rz;
    vf *= Math.exp(-0.5 * dt); vs *= Math.exp(-3.2 * dt);
    svx = fx * vf + rx * vs; svz = fz * vf + rz * vs;
    const sv = Math.hypot(svx, svz);
    if (sv > 0.6) s.heading += angleDiff(Math.atan2(svx, -svz), s.heading) * Math.min(1, 5 * dt);
    if (sv > 70) { svx *= 70 / sv; svz *= 70 / sv; }
    if (!Number.isFinite(s.x + s.z + s.heading + svx + svz)) { s.x = b.x; s.z = b.z + ROPE; s.heading = b.heading; svx = svz = 0; }
  }

  // ---------- sweeping ----------
  function stepSweep(): void {
    if (b.airborne) return;
    const r = BROOMS[clamp(state.player.broom, 0, BROOMS.length - 1)].value;
    const moved = Math.hypot(b.x - sweepX, b.z - sweepZ);
    if (moved < r / 3) return; // also false for NaN: the first step sweeps where the skater stands
    const steps = Number.isFinite(moved) ? Math.min(6, Math.ceil(moved / (r * 0.6))) : 1;
    for (let k = 1; k <= steps; k++) {
      const x = steps === 1 ? b.x : sweepX + ((b.x - sweepX) * k) / steps;
      const z = steps === 1 ? b.z : sweepZ + ((b.z - sweepZ) * k) / steps;
      sweepAt(x, z, r, true);
    }
    sweepX = b.x; sweepZ = b.z;
    state.player.stats.swept = world.sweptShare();
  }

  function sweepAt(x: number, z: number, r: number, tell: boolean): void {
    const seen = world.sweep(x, z, r);
    for (const id of seen) bus.emit('findSeen', { objectId: id, type: world.objects[id].type });
    if (tell && coop() && strokes.length < 180) strokes.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(r * 10) / 10);
  }

  // ---------- cutting ----------
  function needTool(depth: number): number {
    for (let i = 0; i < TOOLS.length; i++) if (TOOLS[i].reach >= depth) return i;
    return TOOLS.length - 1;
  }

  function freeFind(id: number, by: string): void {
    if (world.freed.has(id)) return;
    world.freed.add(id);
    world.seen.delete(id);
    state.lake.freed.push(id);
    const o = world.objects[id];
    if (o.type === 'logpage' && o.page !== undefined && !state.lake.pages.includes(o.page)) {
      state.lake.pages.push(o.page);
      bus.emit('page', { page: o.page });
    }
    bus.emit('findFreed', { objectId: id, type: o.type, by });
  }

  function findItem(id: number): CargoItem {
    const o = world.objects[id], def = FIND_BY_ID[o.type];
    return { kind: 'find', id: o.type, value: Math.round(def.value * o.scale), slots: def.slots, zone: o.depth };
  }

  function thawLock(k: number, tell: boolean): void {
    const lock = world.hull[k];
    if (!lock || lock.done) return;
    lock.done = true;
    if (!state.lake.hull.includes(k)) state.lake.hull.push(k);
    state.hullFreed = state.lake.hull.length;
    world.openCell(lock.cell, true);
    bus.emit('hull', { freed: state.hullFreed, total: world.hull.length, lock: k });
    if (tell) send({ k: 'hull', lock: k });
    if (world.hull.every((h) => h.done)) startFinale(tell);
  }

  function startFinale(tell: boolean): void {
    if (state.mode === 'finale' || state.mode === 'spring' || state.lake.finished) return;
    if (state.star) { state.star = null; bus.emit('starGone', {}); }
    if (b.cutting) { b.cutting = false; b.cutProgress = 0; b.cutCell = -1; bus.emit('cutStop', {}); }
    if (wasDrifting) { wasDrifting = false; b.drifting = false; endDrift(); }
    state.mode = 'finale';
    state.lake.finishS = state.lake.playS;
    bus.emit('finale', { stage: 0 });
    if (tell) send({ k: 'finale' });
  }

  function doCut(cells: number[]): void {
    const T = toolDef(), cargo = state.player.cargo, cap = capacity();
    const done: number[] = [], sent: number[] = [], freedIds: number[] = [];
    let zoneOut = 1, full = false;
    for (const i of cells) {
      if (!world.canCut(i)) continue;
      if (slotsUsed(cargo) >= cap) { full = true; break; }
      const lock = world.lockInCell(i);
      if (lock >= 0) {
        if (T.reach < 5) {
          if (clock - tooDeepT > 3) { tooDeepT = clock; bus.emit('tooDeep', { need: 4 }); }
          continue;
        }
        cargo.push({ kind: 'block', id: 'ancient', value: L.centre.lockValue, slots: 1, zone: 5 });
        state.player.stats.blocks++;
        bus.emit('blockLoaded', { zone: 5 });
        done.push(i); zoneOut = 5;
        thawLock(lock, true);
        continue;
      }
      const zone = world.zoneAt(world.cellX(i), world.cellZ(i)) || 1;
      const z = Math.min(T.reach, zone);
      // finds first: they are worth more than the block around them
      let deeper = 0;
      for (const id of world.objectsInCell(i)) {
        if (world.freed.has(id)) continue;
        const o = world.objects[id];
        if (o.depth > T.reach) { deeper = Math.max(deeper, o.depth); continue; }
        if (o.type === 'logpage') { freeFind(id, me()); freedIds.push(id); continue; }
        const item = findItem(id);
        if (slotsUsed(cargo) + item.slots > cap) { full = true; continue; }
        cargo.push(item);
        state.player.stats.finds++;
        found(item.id);
        freeFind(id, me()); freedIds.push(id);
      }
      if (slotsUsed(cargo) < cap) {
        cargo.push({ kind: 'block', id: 'ice', value: blockValue(z), slots: 1, zone: z });
        state.player.stats.blocks++;
        bus.emit('blockLoaded', { zone: z });
      }
      if (deeper && clock - tooDeepT > 3) { tooDeepT = clock; bus.emit('tooDeep', { need: needTool(deeper) }); }
      world.openCell(i);
      done.push(i); sent.push(i);
      zoneOut = Math.max(zoneOut, z);
    }
    if (done.length) bus.emit('cutDone', { tool: state.player.tool, cells: done, zone: zoneOut, by: me() });
    if (sent.length) send({ k: 'cut', cells: sent, reach: T.reach, freed: freedIds, by: me() });
    if (full && clock - sledFullT > 1.5) { sledFullT = clock; bus.emit('sledFull', {}); }
  }

  function stopCut(): void {
    if (b.cutting) bus.emit('cutStop', {});
    b.cutting = false; b.cutProgress = 0; b.cutCell = -1; lockedCell = -1;
  }

  function stepCut(dt: number, action: boolean): void {
    if (!action || state.mode !== 'play' || b.airborne || b.inWaterT > 0) { stopCut(); return; }
    const T = toolDef();
    if (slotsUsed(state.player.cargo) >= capacity()) {
      if (clock - sledFullT > 1.5) { sledFullT = clock; bus.emit('sledFull', {}); }
      stopCut(); return;
    }
    let cells: number[];
    if (T.moving) {
      // a running saw keeps running: it cuts the block behind the skater whenever it is ready and there is ice there
      cells = cutTargetCells(world, b, state.player.tool).filter((i) => world.canCut(i));
      if (!b.cutting) { b.cutting = true; bus.emit('cutStart', { tool: state.player.tool }); }
      b.cutCell = cells.length ? cells[0] : -1;
      if (b.speed <= SKATE.cutSpeed + 0.6) b.cutProgress = Math.min(1, b.cutProgress + dt / (T.time * L.cutMul));
      if (b.cutProgress >= 1 && cells.length) { b.cutProgress = 0; doCut(cells); }
      return;
    }
    // a standing tool stays on the cell it began on, while the skater comes to rest in front of it
    const held = lockedCell >= 0 && b.cutProgress > 0 && world.canCut(lockedCell) && world.cellAt(b.x, b.z) !== lockedCell
      && Math.hypot(world.cellX(lockedCell) - b.x, world.cellZ(lockedCell) - b.z) < CELL * 2.2;
    if (!held) {
      const target = cutTargetCells(world, b, state.player.tool).filter((i) => world.canCut(i));
      const next = target.length ? target[0] : -1;
      if (next !== lockedCell) b.cutProgress = 0;
      lockedCell = next;
      cells = target;
    } else cells = T.size > 1 ? cutTargetCells(world, b, state.player.tool).filter((i) => world.canCut(i)) : [lockedCell];
    if (!cells.length) { stopCut(); return; }
    if (!b.cutting) { b.cutting = true; bus.emit('cutStart', { tool: state.player.tool }); }
    b.cutCell = cells[0];
    if (b.speed < 2.5) b.cutProgress += dt / (T.time * L.cutMul);
    if (b.cutProgress >= 1) {
      b.cutProgress = 0; lockedCell = -1;
      doCut(cells);
    }
  }

  // ---------- the shore ----------
  function stepShore(): void {
    const near = Math.hypot(b.x - SHORE.x, b.z - SHORE.z) < SHORE.sellR;
    state.nearShore = near;
    if (near !== wasNearShore) { wasNearShore = near; bus.emit(near ? 'enterShore' : 'leaveShore', {}); }
    if (near && state.mode === 'play' && state.player.cargo.length) sellAll();
  }

  function sellAll(): void {
    const cargo = state.player.cargo;
    let total = 0, blocks = 0, finds = 0, bonus = 0;
    for (const c of cargo) { total += c.value; if (c.kind === 'block') blocks++; else finds++; }
    const filled = deliver(state.player.orders, cargo);
    for (const o of filled) bonus += o.reward;
    cargo.length = 0;
    // the very first load: the buyer adds a welcome, enough for the hand saw after the first trip
    const welcome = state.player.stats.sold <= 0 && total > 0 ? WELCOME_BONUS : 0;
    state.player.stats.sold += total;
    earn(total, 'sell', SHORE.x, SHORE.z, true);
    if (bonus > 0) { earn(bonus, 'order', SHORE.x, SHORE.z, true); state.player.stats.orders += filled.length; }
    if (welcome > 0) earn(welcome, 'gift', SHORE.x, SHORE.z, true);
    bus.emit('sell', welcome ? { total, blocks, finds, bonus: bonus + welcome, welcome } : { total, blocks, finds, bonus });
    bus.emit('coins', { amount: total + bonus + welcome, reason: 'sell', x: SHORE.x, z: SHORE.z });
    if (welcome > 0) bus.emit('toast', { text: `First load! The buyer adds a welcome of ${welcome} coins.`, kind: 'good' });
    for (const o of filled) bus.emit('orderDone', { order: o });
    refillOrders(false);
  }

  // ---------- the buyer's orders ----------
  function found(findId: string): void {
    const f = state.player.found;
    f[findId] = (f[findId] ?? 0) + 1;
  }

  /**
   * Keep three orders open: filled ones go, ones that can no longer be filled go, and with `fresh`
   * (a new tool) so do the ones nobody has started on, so the buyer asks for what the tool now reaches.
   */
  function refillOrders(fresh: boolean): void {
    const p = state.player;
    const left = new Map<string, number>();
    const count = (id: string) => left.set(id, (left.get(id) ?? 0) + 1);
    for (const o of world.objects) if (!world.freed.has(o.id)) count(o.type);
    for (const c of p.cargo) if (c.kind === 'find') count(c.id);
    for (const s of state.lake.stations) for (const c of s.pile) if (c.kind === 'find') count(c.id);
    const reach = toolDef().reach;
    const before = p.orders.length;
    let changed = false;
    p.orders = p.orders.filter((o) => {
      const keep = o.have < o.need && !(fresh && o.have === 0)
        && (o.kind === 'block' ? o.zone <= reach && o.zone >= L.minZone : o.need - o.have <= (left.get(o.id) ?? 0));
      if (!keep) changed = true;
      return keep;
    });
    const w = { reach, minZone: L.minZone, sled: capacity(), left: (id: string) => left.get(id) ?? 0 };
    for (let guard = 0; p.orders.length < ORDER_SLOTS && guard < 12; guard++) {
      const o = makeOrder(w, p.orders);
      if (o) p.orders.push(o);
    }
    if (changed || p.orders.length !== before) bus.emit('orders', {});
  }

  function nextCost(kind: UpgradeKind): number | null {
    const next = LEVELS[kind][state.player[kind] + 1];
    return next ? next.cost : null;
  }

  function buy(kind: UpgradeKind): boolean {
    const cost = nextCost(kind);
    if (cost === null || !state.nearShore || state.player.coins < cost) return false;
    state.player.coins -= cost;
    state.player[kind]++;
    if (kind === 'tool') refillOrders(true);
    bus.emit('bought', { kind, level: state.player[kind] });
    return true;
  }

  function stationCost(kind: StationKind): number | null {
    const bought = state.lake.stationsBought[kind] ?? 0;
    return bought >= STATIONS[kind].max ? null : stationPrice(kind, bought);
  }

  function buyStation(kind: StationKind): boolean {
    const cost = stationCost(kind);
    if (cost === null || !state.nearShore || state.player.tool < STATIONS[kind].minTool || state.player.coins < cost) return false;
    state.player.coins -= cost;
    state.lake.stationsBought[kind] = (state.lake.stationsBought[kind] ?? 0) + 1;
    state.player.inventory[kind] = (state.player.inventory[kind] ?? 0) + 1;
    bus.emit('bought', { kind, level: state.lake.stationsBought[kind] });
    return true;
  }

  function placeStation(kind: StationKind): boolean {
    const refuse = (text: string) => { bus.emit('toast', { text, kind: 'warn' }); return false; };
    if (!((state.player.inventory[kind] ?? 0) > 0) || state.mode !== 'play') return false;
    if (!world.inLake(b.x, b.z, 12)) return refuse('Too close to the shore. Take it further out.');
    if (Math.hypot(b.x - SHORE.x, b.z - SHORE.z) < 40) return refuse('Too close to the cabin.');
    if (world.isWater(b.x, b.z) || b.airborne) return refuse('It needs solid ice.');
    for (const s of state.lake.stations) if (Math.hypot(s.x - b.x, s.z - b.z) < 14) return refuse('Too close to another station.');
    const station: Station = {
      id: Math.floor(Math.random() * 0x7fffffff), kind,
      x: Math.round(b.x * 10) / 10, z: Math.round(b.z * 10) / 10, pile: [], timer: 0, earned: 0,
    };
    state.player.inventory[kind]--;
    state.lake.stations.push(station);
    bus.emit('stationPlaced', { station });
    send({ k: 'station', s: station });
    return true;
  }

  // ---------- stations ----------
  function auxOf(s: Station): StationAux {
    let a = aux.get(s.id);
    if (!a) aux.set(s.id, (a = { pay: 0, payT: Math.random() * 3, sweepT: Math.random(), thawT: 0, finds: null }));
    return a;
  }

  /** A solid cell near a station that nobody would miss: no lock, no find, not under the skater. */
  function freeCellNear(s: Station, radius: number): number {
    for (let tries = 0; tries < 14; tries++) {
      const a = Math.random() * Math.PI * 2, r = Math.max(3.2, Math.sqrt(Math.random()) * radius);
      const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      const i = world.cellAt(x, z);
      if (!world.canCut(i) || hullCells.has(i)) continue;
      if (Math.hypot(world.cellX(i) - b.x, world.cellZ(i) - b.z) < 5.5) continue;
      if (Math.hypot(world.cellX(i) - s.x, world.cellZ(i) - s.z) < 3.2) continue; // not under the station itself
      let clear = true;
      for (const id of world.objectsInCell(i)) if (!world.freed.has(id)) { clear = false; break; }
      if (clear) return i;
    }
    return -1;
  }

  function crewValue(x: number, z: number): number {
    return blockValue(Math.min(toolDef().reach, world.zoneAt(x, z) || 1)) * AUTO.crewHaulShare;
  }

  function stepStations(dt: number): void {
    const host = authority();
    const reach = toolDef().reach;
    for (const s of state.lake.stations) {
      const a = auxOf(s);
      if (s.kind === 'crew') {
        s.timer += dt;
        let guard = 0;
        while (s.timer >= AUTO.crewBlockS && guard++ < 4) {
          s.timer -= AUTO.crewBlockS;
          let value = 0;
          if (host) {
            const i = freeCellNear(s, STATIONS.crew.radius);
            if (i < 0) continue; // nothing solid in reach: they wait for the ice to grow back
            const zone = world.zoneAt(world.cellX(i), world.cellZ(i)) || 1;
            value = blockValue(Math.min(reach, zone)) * AUTO.crewHaulShare;
            world.openCell(i);
            bus.emit('cutDone', { tool: -1, cells: [i], zone, by: 'crew' });
            send({ k: 'cut', cells: [i], reach: 0, freed: [], by: 'crew' });
          } else value = crewValue(s.x, s.z);
          s.earned += value; a.pay += value;
        }
        if (s.timer > AUTO.crewBlockS) s.timer = AUTO.crewBlockS;
        a.payT += dt;
        if (a.payT >= 6) {
          a.payT = 0;
          const whole = Math.floor(a.pay);
          if (whole > 0) { a.pay -= whole; earn(whole, 'crew', s.x, s.z); }
        }
      } else if (s.kind === 'machine') {
        const piled = slotsUsed(s.pile);
        if (piled < AUTO.pileMax) s.timer += dt; else s.timer = 0;
        if (s.timer >= AUTO.machineCutS) {
          s.timer -= AUTO.machineCutS;
          if (host) machineCut(s, a, Math.min(5, reach + 1));
          else s.pile.push({ kind: 'block', id: 'ice', value: blockValue(Math.min(Math.min(5, reach + 1), world.zoneAt(s.x, s.z) || 1)), slots: 1, zone: world.zoneAt(s.x, s.z) || 1 });
        }
        if (s.pile.length && state.mode === 'play' && Math.hypot(s.x - b.x, s.z - b.z) < 7) {
          const cap = capacity(), cargo = state.player.cargo;
          let used = slotsUsed(cargo), moved = 0;
          for (let k = s.pile.length - 1; k >= 0; k--) {
            const item = s.pile[k];
            if (used + item.slots > cap) continue;
            cargo.push(item); used += item.slots; moved++;
            s.pile.splice(k, 1);
            if (item.kind === 'find') { state.player.stats.finds++; found(item.id); } else state.player.stats.blocks++;
          }
          if (moved) bus.emit('pileCollected', { items: moved });
        }
      } else {
        // heat lamp
        if (host) {
          a.sweepT += dt;
          if (a.sweepT >= 1) {
            a.sweepT = 0;
            const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (STATIONS.lamp.radius - 4);
            sweepAt(s.x + Math.cos(ang) * r, s.z + Math.sin(ang) * r, 5.5, true);
          }
          if (Math.hypot(s.x, s.z) < L.centre.length / 2 + 29 && state.mode === 'play') {
            if (state.player.tool >= 4) {
              a.thawT += dt;
              if (a.thawT >= L.centre.lampThawS) {
                a.thawT = 0;
                let best = -1, bestD = Infinity;
                for (let k = 0; k < world.hull.length; k++) {
                  const h = world.hull[k];
                  if (h.done) continue;
                  const d = (h.x - s.x) ** 2 + (h.z - s.z) ** 2;
                  if (d < bestD) { bestD = d; best = k; }
                }
                if (best >= 0) thawLock(best, true);
              }
            } else if (clock - lampHintT > 600) {
              lampHintT = clock;
              bus.emit('toast', { text: `A heat lamp next to ${L.centre.name} needs the hot-water drill to thaw the ancient ice.`, kind: 'info' });
            }
          }
        }
      }
    }
  }

  function machineCut(s: Station, a: StationAux, reach: number): void {
    const R = STATIONS.machine.radius;
    if (!a.finds) {
      a.finds = [];
      for (const o of world.objects) if (Math.hypot(o.x - s.x, o.z - s.z) <= R) a.finds.push(o.id);
      a.finds.sort((p, q) => Math.hypot(world.objects[p].x - s.x, world.objects[p].z - s.z) - Math.hypot(world.objects[q].x - s.x, world.objects[q].z - s.z));
    }
    let cell = -1;
    for (const id of a.finds) {
      if (world.freed.has(id)) continue;
      const o = world.objects[id];
      if (o.depth > reach) continue;
      const i = world.cellAt(o.x, o.z);
      if (!world.canCut(i) || hullCells.has(i)) continue;
      if (Math.hypot(world.cellX(i) - b.x, world.cellZ(i) - b.z) < 4.5) continue;
      cell = i; break;
    }
    if (cell < 0) cell = freeCellNear(s, R);
    if (cell < 0) return;
    const zone = world.zoneAt(world.cellX(cell), world.cellZ(cell)) || 1, z = Math.min(reach, zone);
    const freedIds: number[] = [];
    for (const id of world.objectsInCell(cell)) {
      if (world.freed.has(id)) continue;
      const o = world.objects[id];
      if (o.depth > reach) continue;
      if (o.type !== 'logpage') s.pile.push(findItem(id));
      freeFind(id, 'machine'); freedIds.push(id);
    }
    s.pile.push({ kind: 'block', id: 'ice', value: blockValue(z), slots: 1, zone: z });
    world.openCell(cell);
    bus.emit('cutDone', { tool: -1, cells: [cell], zone: z, by: 'machine' });
    send({ k: 'cut', cells: [cell], reach, freed: freedIds, by: 'machine' });
  }

  function creditOffline(awayS: number): number {
    if (!(awayS > 0) || state.guest) return 0;
    let rate = 0;
    for (const s of state.lake.stations) if (s.kind === 'crew') rate += crewValue(s.x, s.z) / AUTO.crewBlockS;
    const coins = Math.floor(Math.min(awayS, AUTO.offlineMaxS) * rate * AUTO.offlineShare);
    if (coins > 0) earn(coins, 'offline');
    return Math.max(0, coins);
  }

  // ---------- co-op ----------
  function remoteOf(id: string): RemotePlayer {
    let r = state.remotes.get(id);
    if (!r) {
      let h = 0;
      for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
      const hi = names.get(id);
      r = {
        id, name: hi?.name ?? 'Skater', color: hi?.color ?? PALETTE[Math.abs(h) % PALETTE.length],
        x: b.x, z: b.z, y: 0, heading: 0, speed: 0, lean: 0, cutting: false, drifting: false, cargo: 0, tool: 0,
        rx: b.x, rz: b.z, rh: 0,
      };
      state.remotes.set(id, r);
    }
    return r;
  }

  function onNet(from: string, msg: NetMsg): void {
    if (!msg || typeof msg !== 'object' || typeof from !== 'string') return;
    if ('w' in msg && typeof msg.w === 'number' && msg.w !== world.seed) return;   // made on another lake
    switch (msg.k) {
      case 'pos': {
        const fresh = !state.remotes.has(from);
        const r = remoteOf(from);
        if (fresh) remoteT.delete(from);
        r.x = clamp(fin(msg.x), -LAKE_R, LAKE_R); r.z = clamp(fin(msg.z), -LAKE_R, LAKE_R);
        r.y = clamp(fin(msg.y), 0, 6); r.heading = fin(msg.h); r.speed = clamp(fin(msg.s), 0, 60); r.lean = clamp(fin(msg.l), -1, 1);
        const f = fin(msg.f) | 0;
        r.cutting = (f & 1) !== 0; r.drifting = (f & 2) !== 0;
        r.cargo = clamp(fin(msg.c) | 0, 0, 99); r.tool = clamp(fin(msg.t) | 0, 0, TOOLS.length - 1);
        if (!remoteT.has(from)) { r.rx = r.x; r.rz = r.z; r.rh = r.heading; } // first sight: no slide in from elsewhere
        remoteT.set(from, 0);
        break;
      }
      case 'hi': {
        const hi = names.get(from) ?? {};
        if (typeof msg.name === 'string' && msg.name.trim()) hi.name = msg.name.trim().slice(0, 24);
        if (Number.isFinite(msg.color) && (msg.color as number) > 0) hi.color = (msg.color as number) & 0xffffff;
        names.set(from, hi);
        const r = state.remotes.get(from);
        if (r) { if (hi.name) r.name = hi.name; if (hi.color !== undefined) r.color = hi.color; }
        break;
      }
      case 'sweep': {
        if (!Array.isArray(msg.p)) break;
        const n = Math.min(msg.p.length - (msg.p.length % 3), 300);
        for (let k = 0; k < n; k += 3) {
          const x = fin(msg.p[k], NaN), z = fin(msg.p[k + 1], NaN), r = clamp(fin(msg.p[k + 2], 0), 0, 14);
          if (Number.isFinite(x + z) && r > 0) sweepAt(x, z, r, false);
        }
        state.player.stats.swept = world.sweptShare();
        break;
      }
      case 'cut': {
        const cells: number[] = [];
        if (Array.isArray(msg.cells)) for (const i of msg.cells.slice(0, 64)) {
          if (!Number.isInteger(i) || !world.canCut(i) || hullCells.has(i)) continue;
          world.openCell(i); cells.push(i);
        }
        const by = msg.by === 'crew' || msg.by === 'machine' ? msg.by : from;
        if (Array.isArray(msg.freed)) for (const id of msg.freed.slice(0, 64)) {
          if (Number.isInteger(id) && id >= 0 && id < world.objects.length) freeFind(id, by);
        }
        if (cells.length) {
          const zone = world.zoneAt(world.cellX(cells[0]), world.cellZ(cells[0])) || 1;
          bus.emit('cutDone', { tool: state.remotes.get(from)?.tool ?? 0, cells, zone: Math.min(zone, clamp(fin(msg.reach, 5) || 5, 1, 5)), by });
        }
        break;
      }
      case 'hull':
        if (Number.isInteger(msg.lock)) thawLock(msg.lock, false);
        break;
      case 'station': {
        const s = msg.s as Station | undefined;
        if (!s || !STATIONS[s.kind] || !Number.isInteger(s.id) || !Number.isFinite(s.x + s.z) || !world.inLake(s.x, s.z)) break;
        if (state.lake.stations.length >= 40 || state.lake.stations.some((o) => o.id === s.id)) break;
        const station: Station = { id: s.id, kind: s.kind, x: s.x, z: s.z, pile: [], timer: 0, earned: 0 };
        state.lake.stations.push(station);
        const placed = state.lake.stations.filter((o) => o.kind === s.kind).length;
        state.lake.stationsBought[s.kind] = Math.max(state.lake.stationsBought[s.kind] ?? 0, placed);
        bus.emit('stationPlaced', { station });
        break;
      }
      case 'trick': {
        const who = state.remotes.get(from)?.name ?? names.get(from)?.name ?? 'Skater';
        if (typeof msg.name === 'string') bus.emit('toast', { text: `${who}: ${msg.name.slice(0, 24)}`, kind: 'good' });
        break;
      }
      case 'finale':
        startFinale(false);
        break;
      default:
        break; // 'world' and 'needWorld' belong to the game
    }
  }

  function peerLeft(id: string): void { state.remotes.delete(id); remoteT.delete(id); names.delete(id); }

  function stepRemotes(dt: number): void {
    for (const r of state.remotes.values()) {
      const age = (remoteT.get(r.id) ?? 0) + dt;
      remoteT.set(r.id, age);
      if (age < 0.35) { r.x += Math.sin(r.heading) * r.speed * dt; r.z -= Math.cos(r.heading) * r.speed * dt; } // carry on between messages
      const d = Math.hypot(r.x - r.rx, r.z - r.rz);
      if (d > 30) { r.rx = r.x; r.rz = r.z; r.rh = r.heading; continue; }
      const k = Math.min(1, 12 * dt);
      r.rx += (r.x - r.rx) * k; r.rz += (r.z - r.rz) * k;
      r.rh += angleDiff(r.heading, r.rh) * k;
    }
  }

  function stepNet(dt: number): void {
    if (!coop()) { strokes.length = 0; return; }
    posT += dt; strokesT += dt;
    if (posT >= 0.1) {
      posT = 0;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      send({
        k: 'pos', x: r2(b.x), z: r2(b.z), y: r2(b.y), h: r2(b.heading), s: r2(b.speed), l: r2(b.lean),
        f: (b.cutting ? 1 : 0) | (b.drifting ? 2 : 0) | (b.airborne ? 4 : 0),
        c: slotsUsed(state.player.cargo), t: state.player.tool,
      });
    }
    if (strokesT >= 0.3 && strokes.length) { strokesT = 0; send({ k: 'sweep', p: strokes }); strokes = []; }
  }

  // ---------- dangers of the other lakes ----------
  /** High Tarn: now and then a gust comes down off the peaks and pushes the skater (and the sled) along. */
  function stepGust(dt: number): void {
    const g = state.gust;
    if (!g) {
      gustT -= dt;
      if (gustT > 0) return;
      // mostly down the valley from the north, now and then from a side
      gustDir = Math.PI + (Math.random() - 0.5) * 1.6;
      state.gust = { phase: 'warn', dir: gustDir, t: GUST.warnS };
      bus.emit('gust', { phase: 'warn', dir: gustDir });
      return;
    }
    g.t -= dt;
    if (g.phase === 'warn') {
      if (g.t <= 0) { g.phase = 'blow'; g.t = GUST.blowS; bus.emit('gust', { phase: 'blow', dir: g.dir }); }
      return;
    }
    // blowing: strongest in the middle of the gust, stronger on someone in the air
    const k = Math.sin(Math.PI * clamp(1 - g.t / GUST.blowS, 0, 1)) * GUST.push * (b.airborne ? 1.5 : 1) * (b.inWaterT > 0 ? 0 : 1);
    b.vx += Math.sin(g.dir) * k * dt; b.vz -= Math.cos(g.dir) * k * dt;
    if (g.t <= 0) {
      state.gust = null;
      gustT = GUST.everyS + Math.random() * GUST.spreadS;
      bus.emit('gust', { phase: 'calm', dir: g.dir });
    }
  }

  /** High Tarn: the ice over a spring is thin. Skating over it is fine; standing still on it is not. */
  function stepThin(dt: number): void {
    const k = b.airborne || b.inWaterT > 0 ? -1 : world.springAt(b.x, b.z);
    if (k < 0 || b.speed > THIN.stillSpeed) {
      thinT = Math.max(0, thinT - dt * 2);
      if (k < 0) { thinSpring = -1; thinTold = 0; }
      state.creak = clamp(thinT / THIN.breakS, 0, 1);
      return;
    }
    if (k !== thinSpring) { thinSpring = k; thinTold = 0; }
    thinT += dt;
    state.creak = clamp(thinT / THIN.breakS, 0, 1);
    if (thinT >= THIN.creakS && !thinTold) { thinTold = 1; bus.emit('thin', { phase: 'creak' }); }
    if (thinT < THIN.breakS) return;
    // it gives way: a cold swim, and out again at the edge of the spring
    const s = world.springs[k];
    thinT = 0; thinTold = 0; state.creak = 0;
    const a = Math.atan2(b.z - s.z, b.x - s.x) || 0.001;
    b.x = s.x + Math.cos(a) * (s.r + 2.5); b.z = s.z + Math.sin(a) * (s.r + 2.5);
    b.vx = Math.cos(a) * 2; b.vz = Math.sin(a) * 2;
    lastSolidX = b.x; lastSolidZ = b.z;
    b.inWaterT = 1.4; b.flow = 0; combo = 0;
    if (b.cutting) stopCut();
    bus.emit('splash', {});
    bus.emit('thin', { phase: 'break' });
  }

  function stepDangers(dt: number): void {
    if (L.danger === 'gusts') { stepGust(dt); stepThin(dt); }
  }

  // ---------- falling stars ----------
  /** What a caught star pays with the tool the player has. */
  function starPrize(): number { return nicePrice(STAR.blocks * blockValue(toolDef().reach)); }

  function stepStar(dt: number): void {
    const s = state.star;
    if (s) {
      s.age += dt;
      if (s.age >= STAR.fallS && !b.airborne && b.inWaterT <= 0 && Math.hypot(b.x - s.x, b.z - s.z) < STAR.reachM) {
        const coins = starPrize();
        state.star = null;
        state.player.stats.stars++;
        earn(coins, 'star', s.x, s.z);
        b.flow = TRICKS.flowMax; lastTrickT = clock;
        bus.emit('starCaught', { coins, x: s.x, z: s.z });
      } else if (s.age >= s.life) { state.star = null; bus.emit('starGone', {}); }
      return;
    }
    // only at night, and not before the first load is sold: the first minutes have enough going on
    const t = skyTime(L, state.lake.time);
    if (t < 0.56 || t > 0.93 || state.player.stats.sold <= 0) return;
    starT -= dt;
    if (starT > 0) return;
    for (let tries = 0; tries < 24; tries++) {
      const a = Math.random() * Math.PI * 2, d = STAR.nearM + Math.random() * (STAR.farM - STAR.nearM);
      const x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
      if (!world.inLake(x, z, 30) || Math.hypot(x, z) < L.centre.length / 2 + 49 || Math.hypot(x - SHORE.x, z - SHORE.z) < 50 || world.isWater(x, z)) continue;
      if (world.springAt(x, z, 4) >= 0) continue;
      // a little longer for a star that fell far away
      state.star = { x, z, age: 0, life: STAR.lifeS + d / 8 };
      starT = STAR.everyS + Math.random() * STAR.spreadS;
      bus.emit('star', { x, z });
      return;
    }
    starT = 5; // no room where it looked: try again soon
  }

  // ---------- one step ----------
  function step(dt: number, input: InputState): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    if (dt > 0.05) dt = 0.05;
    if (state.paused && !coop()) return;
    clock += dt;
    stepRemotes(dt);
    if (state.mode === 'spring') { stepNet(dt); return; }

    const lake = state.lake;
    lake.time = (lake.time + dt / DAY_LENGTH_S) % 1;
    if (!Number.isFinite(lake.time)) lake.time = 0.1;
    world.leadT = lake.time;
    const p = phaseOf(lake.time);
    if (p !== phase) { phase = p; bus.emit('dayPhase', { phase: p }); }

    const live = state.mode === 'play' && !state.paused;
    let steer = 0, throttle = 0, drift = false, action = false, jump = false;
    if (live) {
      steer = clamp(fin(input.steer), -1, 1) * (state.settings.invertSteer ? -1 : 1);
      if (input.targetHeading !== null && Number.isFinite(input.targetHeading)) steer = clamp(angleDiff(input.targetHeading, b.heading) * 2.2, -1, 1);
      throttle = clamp(fin(input.throttle), -1, 1);
      drift = input.drift === true; action = input.action === true;
      if (input.jumpQueued) { jump = true; input.jumpQueued = false; }
    } else if (input.jumpQueued) input.jumpQueued = false;

    if (state.mode === 'intro') { b.speed = 0; stepShoreQuiet(); stepNet(dt); return; }

    if (state.mode === 'play') stepDangers(dt);
    else if (state.gust) state.gust = null;
    stepBody(dt, steer, throttle, drift, action, jump);
    if (state.mode === 'finale' && !b.airborne) { const k = Math.exp(-1.3 * dt); b.vx *= k; b.vz *= k; }
    stepSled(dt);
    if (state.mode === 'play') {
      lake.playS += dt;
      stepSweep();
      stepCut(dt, action);
      stepShore();
      stepStations(dt);
      stepStar(dt);
      world.tick(dt);

      // flow fades when nothing happens
      if (clock - lastTrickT > 2 && b.flow > 0) b.flow = Math.max(0, b.flow - TRICKS.flowDecay * dt);
      const fl = Math.floor(b.flow + 1e-6);
      if (fl !== lastFlow) { lastFlow = fl; bus.emit('flow', { level: fl }); }

      const z = world.zoneAt(b.x, b.z);
      if (z && z !== state.zone) { state.zone = z; bus.emit('zone', { zone: z }); }

      // the lake talks: booms and long cracks, more of them over the deep ice
      crackT -= dt * (state.zone >= 4 ? 1.7 : 1) * (L.danger === 'leads' ? 1.6 : 1);
      if (crackT <= 0) {
        crackT = 18 + Math.random() * 27;
        const a = Math.random() * Math.PI * 2, r = 30 + Math.random() * 170;
        bus.emit('crack', { x: b.x + Math.cos(a) * r, z: b.z + Math.sin(a) * r, big: Math.random() < 0.2 });
      }
    } else if (b.cutting) stopCut();
    stepNet(dt);
  }

  /** Before the game starts the skater stands by the cabin: know it, but sell and say nothing. */
  function stepShoreQuiet(): void {
    state.nearShore = Math.hypot(b.x - SHORE.x, b.z - SHORE.z) < SHORE.sellR;
  }

  refillOrders(false); // the first orders, or new ones where this lake no longer has what the old ones asked for

  return { step, nextCost, buy, stationCost, buyStation, placeStation, onNet, peerLeft, creditOffline, topSpeed };
}
