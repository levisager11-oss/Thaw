import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTO, BLOCK_VALUE, BROOMS, CELL, FIND_BY_ID, LAKE_R, SAVE_KEY, SHIP, SHORE, SKATE, SKATES, SLEDS, STATIONS, TOOLS, ZONE_R, stationCost,
} from '../src/core/config';
import { createBus } from '../src/core/events';
import { WELCOME_BONUS, createSim, cutTargetCells, slotsUsed } from '../src/core/sim';
import type { Sim } from '../src/core/sim';
import { LAKES, type LakeId } from '../src/core/lakes';
import { defaultSettings, lakeKind, loadGame, loadLake, loadSettings, newGame, readLake, saveGame, saveSettings } from '../src/core/state';
import type { Bus, GameEvents, GameState, InputState, NetAPI, NetMsg } from '../src/core/types';
import { CUT_OPEN, CUT_WATER, World } from '../src/core/world';

// ---------- a browser's localStorage, in memory ----------
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};

interface FakeNet extends NetAPI { sent: NetMsg[]; deliver: ((msg: NetMsg) => void) | null; open(id: string, host: boolean): void }
function fakeNet(): FakeNet {
  const n: any = {
    status: 'off', code: null, id: null, isHost: false, peers: [], sent: [] as NetMsg[], deliver: null,
    host: async () => 'ROOM1', join: async () => {}, leave() { n.status = 'off'; },
    send(msg: NetMsg) { n.sent.push(msg); n.deliver?.(JSON.parse(JSON.stringify(msg))); },
    onMessage() {},
    open(id: string, host: boolean) { n.status = 'open'; n.id = id; n.isHost = host; n.code = 'ROOM1'; },
  };
  return n;
}

const idle = (): InputState => ({ steer: 0, throttle: 0, drift: false, action: false, jumpQueued: false, targetHeading: null });
const DT = 1 / 60;

interface Rig { state: GameState; world: World; bus: Bus; net: FakeNet; sim: Sim; input: InputState; log: { type: string; e: any }[] }
function rig(seed = 4242, kind: LakeId = 'home'): Rig {
  const { state, world } = newGame(defaultSettings(), seed, kind);
  state.mode = 'play';
  const bus = createBus(), net = fakeNet(), log: { type: string; e: any }[] = [];
  const types: (keyof GameEvents)[] = ['coins', 'trick', 'jump', 'land', 'splash', 'cutStart', 'cutStop', 'cutDone', 'blockLoaded', 'findFreed',
    'findSeen', 'page', 'sledFull', 'tooDeep', 'sell', 'bought', 'stationPlaced', 'pileCollected', 'hull', 'enterShore', 'leaveShore', 'finale', 'toast', 'driftEnd',
    'gust', 'thin'];
  for (const t of types) bus.on(t, (e) => log.push({ type: t, e }));
  return { state, world, bus, net, sim: createSim(state, world, bus, net), input: idle(), log };
}
function run(r: Rig, seconds: number, each?: (t: number) => void): void {
  for (let t = 0; t < seconds; t += DT) { each?.(t); r.sim.step(DT, r.input); }
}
const count = (r: Rig, type: string) => r.log.filter((l) => l.type === type).length;
function put(r: Rig, x: number, z: number, heading = 0): void {
  const b = r.state.body;
  b.x = x; b.z = z; b.heading = heading; b.vx = 0; b.vz = 0; b.vy = 0; b.y = 0; b.airborne = false; b.inWaterT = 0;
  r.state.sled.x = x - Math.sin(heading) * 3.4; r.state.sled.z = z + Math.cos(heading) * 3.4;
}

beforeEach(() => mem.clear());

describe('skating', () => {
  it('reaches about top speed and glides to a stop', () => {
    const r = rig();
    r.input.throttle = 1;
    run(r, 5);
    const top = SKATES[0].value;
    expect(r.state.body.speed).toBeGreaterThan(top * 0.93);
    expect(r.state.body.speed).toBeLessThanOrEqual(top * 1.01);
    expect(r.state.body.z).toBeLessThan(380 - 30); // heading 0 is north: towards the ship
    r.input.throttle = 0;
    run(r, 1);
    expect(r.state.body.speed).toBeGreaterThan(top * 0.7); // it glides
    run(r, 30);
    expect(r.state.body.speed).toBeLessThan(0.05);
  });

  it('carves without losing much speed, and drifts sideways', () => {
    const r = rig();
    put(r, 0, 250);
    r.input.throttle = 1;
    run(r, 4);
    r.input.steer = 1;
    run(r, 1.5);
    expect(r.state.body.speed).toBeGreaterThan(SKATES[0].value * 0.8);
    expect(r.state.body.heading).toBeGreaterThan(1.5);
    expect(r.state.body.lean).toBeGreaterThan(0.2);
    const slipCarve = Math.abs(r.state.body.slip);
    r.input.drift = true;
    run(r, 0.8);
    expect(Math.abs(r.state.body.slip)).toBeGreaterThan(slipCarve + 1.5);
    expect(r.state.body.drifting).toBe(true);
    run(r, 1.2);
    r.input.drift = false; r.input.steer = 0;
    run(r, 0.1);
    expect(count(r, 'driftEnd')).toBe(1);
    expect(r.log.some((l) => l.type === 'trick' && /^Drift \d+ m$/.test(l.e.name))).toBe(true);
    expect(r.state.player.coins).toBeGreaterThan(0);
  });

  it('pays for a jump with a full spin', () => {
    const r = rig();
    put(r, 0, 250);
    r.input.throttle = 1;
    run(r, 3);
    r.input.jumpQueued = true; r.input.steer = 1; r.input.drift = true; // drift in the air is a tuck: it spins faster
    run(r, 1.2, () => { if (r.state.body.airborne && r.state.body.spin > Math.PI * 2 - 0.1) { r.input.steer = 0; r.input.drift = false; } });
    const land = r.log.find((l) => l.type === 'land')!;
    expect(land.e.clean).toBe(true);
    expect(land.e.air).toBeGreaterThan(0.6);
    const t = r.log.find((l) => l.type === 'trick')!;
    expect(t.e.name).toBe('360');
    expect(t.e.coins).toBeGreaterThanOrEqual(12);
    expect(r.state.player.coins).toBe(t.e.coins);
    expect(r.state.body.flow).toBeGreaterThan(0.5);
    expect(r.state.player.stats.tricks).toBe(1);
  });

  it('a sloppy landing pays nothing and costs speed', () => {
    const r = rig();
    put(r, 0, 250);
    r.input.throttle = 1;
    run(r, 3);
    const before = r.state.body.speed;
    r.input.jumpQueued = true; r.input.steer = 1;
    run(r, 1.0, () => { if (r.state.body.spin > Math.PI / 2) r.input.steer = 0; });
    expect(r.log.find((l) => l.type === 'land')!.e.clean).toBe(false);
    expect(count(r, 'trick')).toBe(0);
    expect(r.state.body.speed).toBeLessThan(before * 0.7);
  });

  it('stays on the lake and never goes NaN', () => {
    const r = rig();
    r.state.body.heading = Math.PI; // south, into the bank
    r.input.throttle = 1;
    run(r, 6);
    expect(Math.hypot(r.state.body.x, r.state.body.z)).toBeLessThanOrEqual(LAKE_R);
    r.sim.step(NaN, r.input); r.sim.step(-1, r.input); r.sim.step(5, r.input);
    r.input.steer = NaN as any;
    run(r, 0.2);
    for (const v of Object.values(r.state.body)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    expect(Number.isFinite(r.state.sled.x + r.state.sled.z + r.state.sled.heading)).toBe(true);
  });

  it('tows the sled behind, never under the skater', () => {
    const r = rig();
    put(r, 0, 250);
    r.input.throttle = 1;
    run(r, 3, (t) => { r.input.steer = Math.sin(t * 2); });
    const d = Math.hypot(r.state.sled.x - r.state.body.x, r.state.sled.z - r.state.body.z);
    expect(d).toBeGreaterThan(1.6);
    expect(d).toBeLessThanOrEqual(3.41);
    r.input.throttle = -1; r.input.steer = 0;
    run(r, 4);
    expect(Math.hypot(r.state.sled.x - r.state.body.x, r.state.sled.z - r.state.body.z)).toBeGreaterThan(1.6);
  });

  it('sweeps snow while skating', () => {
    const r = rig();
    put(r, 150, 150, 0);
    const before = r.world.sweptShare();
    r.input.throttle = 1;
    run(r, 5);
    expect(r.world.sweptShare()).toBeGreaterThan(before);
    expect(r.world.snowAt(150, 130)).toBeLessThan(40);
    expect(r.state.player.stats.swept).toBeCloseTo(r.world.sweptShare(), 6);
  });
});

describe('water', () => {
  it('splashes at speed into a wide hole and puts the skater back', () => {
    const r = rig();
    put(r, 0, 250);
    for (let k = 1; k <= 8; k++) for (let l = -2; l <= 2; l++) r.world.openCell(r.world.cellAt(l * CELL, 250 - 14 - k * CELL));
    r.input.throttle = 1;
    run(r, 2.5);
    expect(count(r, 'splash')).toBeGreaterThanOrEqual(1);
    expect(r.world.isWater(r.state.body.x, r.state.body.z)).toBe(false);
    expect(r.state.body.z).toBeGreaterThan(250 - 14 - CELL);
  });

  it('hops a single hole at speed by itself', () => {
    const r = rig();
    put(r, 0.2, 250);
    r.world.openCell(r.world.cellAt(0.2, 220));
    r.input.throttle = 1;
    run(r, 4);
    expect(count(r, 'splash')).toBe(0);
    expect(count(r, 'jump')).toBe(1);
    expect(r.state.body.z).toBeLessThan(215);
    expect(r.log.some((l) => l.type === 'trick' && l.e.name === 'Gap')).toBe(false); // only a jump of the player's own pays
  });

  it('pays a gap for a jump of the player\'s own over water', () => {
    const r = rig();
    put(r, 0.2, 250);
    r.world.openCell(r.world.cellAt(0.2, 220));
    r.input.throttle = 1;
    run(r, 6, () => { if (!r.state.body.airborne && r.state.body.z < 226 && r.state.body.z > 223) r.input.jumpQueued = true; });
    expect(r.log.some((l) => l.type === 'trick' && l.e.name === 'Gap')).toBe(true);
  });
});

describe('cutting', () => {
  it('cuts a block with the pick, loads it and opens the cell', () => {
    const r = rig();
    const target = cutTargetCells(r.world, r.state.body, 0);
    expect(target.length).toBe(1);
    expect(target[0]).not.toBe(r.world.cellAt(r.state.body.x, r.state.body.z));
    r.input.action = true;
    run(r, TOOLS[0].time + 0.3);
    expect(count(r, 'cutStart')).toBe(1);
    expect(count(r, 'cutDone')).toBe(1);
    expect(r.world.cut[target[0]]).toBe(CUT_WATER);
    const blocks = r.state.player.cargo.filter((c) => c.kind === 'block');
    expect(blocks.length).toBe(1);
    expect(blocks[0].value).toBe(BLOCK_VALUE[1]);
    expect(r.state.player.stats.blocks).toBe(1);
    // the hole is in front now: nothing left to cut there, the pick stops
    run(r, 0.2);
    expect(r.state.body.cutting).toBe(false);
  });

  it('brakes for a standing tool and frees the find under it', () => {
    const r = rig();
    const o = r.world.objects.find((f) => f.depth === 1 && f.type !== 'logpage' && FIND_BY_ID[f.type].slots === 1)!;
    put(r, o.x, o.z + 12, 0);
    r.input.throttle = 1;
    let pressed = false;
    run(r, 8, () => {
      const cell = r.world.cellAt(o.x, o.z), ahead = cutTargetCells(r.world, r.state.body, 0)[0];
      if (!pressed && ahead === cell && r.state.body.speed < 6) pressed = true;
      r.input.action = pressed && !r.world.freed.has(o.id);
      r.input.throttle = pressed ? 0 : r.state.body.speed < 4 ? 1 : 0;
    });
    expect(r.world.freed.has(o.id)).toBe(true);
    expect(r.state.lake.freed).toContain(o.id);
    const item = r.state.player.cargo.find((c) => c.kind === 'find')!;
    expect(item.id).toBe(o.type);
    expect(item.value).toBe(Math.round(FIND_BY_ID[o.type].value * o.scale));
    expect(count(r, 'findFreed')).toBe(1);
    expect(r.state.player.stats.finds).toBe(1);
  });

  it('refuses when the sled is full', () => {
    const r = rig();
    for (let k = 0; k < SLEDS[0].value; k++) r.state.player.cargo.push({ kind: 'block', id: 'ice', value: 3, slots: 1, zone: 1 });
    r.input.action = true;
    run(r, 4);
    expect(count(r, 'cutDone')).toBe(0);
    expect(count(r, 'sledFull')).toBeGreaterThanOrEqual(2);
    expect(count(r, 'sledFull')).toBeLessThanOrEqual(4); // not every frame
    expect(r.state.player.cargo.length).toBe(SLEDS[0].value);
  });

  it('leaves deeper finds and says which tool they need', () => {
    const r = rig();
    const o = r.world.objects.find((f) => f.depth === 3 && r.world.zoneAt(f.x, f.z) === 3)!;
    put(r, o.x, r.world.cellZ(r.world.cellAt(o.x, o.z)) + CELL, 0);
    r.input.action = true;
    run(r, 2.5);
    expect(count(r, 'cutDone')).toBe(1);
    expect(r.world.freed.has(o.id)).toBe(false);
    expect(r.log.find((l) => l.type === 'tooDeep')!.e.need).toBe(2); // the auger
    expect(r.state.player.cargo[0].value).toBe(BLOCK_VALUE[1]); // the pick only takes the top of the ice
  });

  it('cuts behind the skater with a moving tool, while skating', () => {
    const r = rig();
    r.state.player.tool = 3; r.state.player.sled = 5;
    put(r, 0.2, 200, 0);
    r.input.throttle = 1; r.input.action = true;
    run(r, 6);
    expect(r.state.body.speed).toBeLessThanOrEqual(SKATE.cutSpeed + 0.1);
    expect(count(r, 'splash')).toBe(0);
    expect(count(r, 'cutStart')).toBe(1); // the saw keeps running
    expect(r.state.player.cargo.filter((c) => c.kind === 'block').length).toBeGreaterThan(10);
    expect(r.world.isWater(r.state.body.x, r.state.body.z)).toBe(false);
    expect(r.world.isWater(0.2, 195)).toBe(true);
  });
});

describe('the shore', () => {
  it('sells everything on arriving', () => {
    const r = rig();
    r.state.player.orders = []; // no order, no bonus: tests/orders.test.ts has those
    r.state.player.cargo.push({ kind: 'block', id: 'ice', value: 3, slots: 1, zone: 1 }, { kind: 'find', id: 'fish', value: 15, slots: 1, zone: 1 });
    run(r, 0.1);
    expect(r.state.player.coins).toBe(0);
    put(r, SHORE.x, SHORE.z - 8);
    run(r, 0.1);
    expect(r.state.nearShore).toBe(true);
    expect(count(r, 'enterShore')).toBe(1);
    // the first load ever: the buyer adds a welcome
    expect(r.state.player.coins).toBe(18 + WELCOME_BONUS);
    expect(r.state.player.totalEarned).toBe(18 + WELCOME_BONUS);
    expect(r.state.player.cargo.length).toBe(0);
    expect(r.log.find((l) => l.type === 'sell')!.e).toEqual({ total: 18, blocks: 1, finds: 1, bonus: WELCOME_BONUS, welcome: WELCOME_BONUS });
    // and never again
    put(r, 0, 0); run(r, 0.1);
    r.state.player.cargo.push({ kind: 'block', id: 'ice', value: 3, slots: 1, zone: 1 });
    put(r, SHORE.x, SHORE.z - 8); run(r, 0.1);
    expect(r.state.player.coins).toBe(21 + WELCOME_BONUS);
  });

  it('sells upgrades and stations only at the shore', () => {
    const r = rig();
    r.state.player.coins = 5000;
    run(r, 0.1);
    expect(r.sim.nextCost('tool')).toBe(TOOLS[1].cost);
    expect(r.sim.buy('tool')).toBe(false);
    expect(r.sim.buyStation('crew')).toBe(false);
    put(r, SHORE.x, SHORE.z - 8);
    run(r, 0.1);
    expect(r.sim.buyStation('crew')).toBe(false); // needs the hand saw first
    expect(r.sim.buy('tool')).toBe(true);
    expect(r.state.player.tool).toBe(1);
    expect(r.state.player.coins).toBe(5000 - TOOLS[1].cost);
    expect(r.sim.buy('broom')).toBe(true);
    expect(r.sim.stationCost('crew')).toBe(stationCost('crew', 0));
    expect(r.sim.buyStation('crew')).toBe(true);
    expect(r.state.player.inventory.crew).toBe(1);
    expect(r.sim.stationCost('crew')).toBe(stationCost('crew', 1));
    r.state.player.coins = 0;
    expect(r.sim.buy('skates')).toBe(false);
    r.state.player.tool = TOOLS.length - 1;
    expect(r.sim.nextCost('tool')).toBe(null);
    expect(r.sim.placeStation('crew')).toBe(false); // too close to the cabin
    expect(r.state.player.inventory.crew).toBe(1);
  });

  it('runs crews, machines and lamps', () => {
    const r = rig();
    r.state.player.tool = 2; r.state.player.sled = 5;
    r.state.player.inventory = { crew: 1, machine: 1, lamp: 1 };
    put(r, 0, 300); run(r, 0.05);
    expect(r.sim.placeStation('crew')).toBe(true);
    expect(r.sim.placeStation('machine')).toBe(false); // too close to the crew
    put(r, 40, 300); run(r, 0.05);
    expect(r.sim.placeStation('machine')).toBe(true);
    put(r, -60, 300); run(r, 0.05);
    expect(r.sim.placeStation('lamp')).toBe(true);
    expect(count(r, 'stationPlaced')).toBe(3);
    put(r, 0, 200);
    const sweptBefore = r.world.sweptShare();
    run(r, 60);
    const crew = r.state.lake.stations.find((s) => s.kind === 'crew')!;
    const machine = r.state.lake.stations.find((s) => s.kind === 'machine')!;
    expect(crew.earned).toBeGreaterThan(50 / AUTO.crewBlockS * BLOCK_VALUE[1] * AUTO.crewHaulShare);
    expect(r.state.player.coins).toBeGreaterThan(0);
    expect(r.log.some((l) => l.type === 'coins' && l.e.reason === 'crew')).toBe(true);
    expect(machine.pile.length).toBeGreaterThan(10);
    expect(slotsUsed(machine.pile)).toBeLessThanOrEqual(AUTO.pileMax + 4);
    expect(r.world.sweptShare()).toBeGreaterThan(sweptBefore);
    expect(r.world.snowAt(-60, 300)).toBeLessThan(255);
    put(r, 41, 301); run(r, 0.1);   // right beside the machine, where it never cuts
    expect(count(r, 'pileCollected')).toBe(1);
    expect(r.state.player.cargo.length).toBeGreaterThan(10);
    const off = r.sim.creditOffline(3600);
    expect(off).toBe(Math.floor(3600 * (BLOCK_VALUE[2] * AUTO.crewHaulShare / AUTO.crewBlockS) * AUTO.offlineShare));
    expect(STATIONS.crew.radius).toBeGreaterThan(10);
  });
});

describe('saving', () => {
  it('round-trips the player, the finds, the hull and the stations', () => {
    const r = rig(777);
    const p = r.state.player;
    p.coins = 1234; p.totalEarned = 5000; p.tool = 3; p.skates = 2; p.sled = 1; p.broom = 4;
    p.cargo.push({ kind: 'find', id: 'bike', value: 120, slots: 2, zone: 2 });
    p.inventory.lamp = 2; p.stats.blocks = 9;
    r.state.lake.stations.push({ id: 99, kind: 'crew', x: 10.5, z: 200.25, pile: [], timer: 1.5, earned: 77 });
    r.state.lake.stationsBought.crew = 1;
    r.state.lake.pages.push(0, 3);
    r.state.lake.time = 0.6; r.state.lake.playS = 321;
    r.world.setFreed([1, 5, 9]); r.state.lake.freed = [1, 5, 9];
    r.world.setHull([2, 7]); r.state.lake.hull = [2, 7];
    r.world.openCell(r.world.cellAt(50, 300));
    for (let x = -100; x < 100; x += 3) r.world.sweep(x, 250, 5);
    put(r, 33, 260, 1.25);
    saveGame(r.state, r.world);
    const raw = mem.get(SAVE_KEY)!;
    expect(raw.length).toBeLessThan(40000);
    const got = loadGame(defaultSettings())!;
    expect(got).not.toBeNull();
    expect(got.awayS).toBeLessThan(5);
    // the share swept is read from the snow itself on loading
    expect({ ...got.state.player, stats: { ...got.state.player.stats, swept: 0 } }).toEqual({ ...r.state.player, stats: { ...r.state.player.stats, swept: 0 } });
    expect(got.state.player.stats.swept).toBeCloseTo(got.world.sweptShare(), 6);
    expect(got.state.lake.stations).toEqual(r.state.lake.stations);
    expect(got.state.lake.pages).toEqual([0, 3]);
    expect([...got.world.freed].sort()).toEqual([1, 5, 9]);
    expect(got.state.lake.hull.sort()).toEqual([2, 7]);
    expect(got.world.hull[2].done && got.world.hull[7].done && !got.world.hull[3].done).toBe(true);
    expect(got.world.cut[got.world.hull[2].cell]).toBe(CUT_OPEN);
    expect(got.state.hullFreed).toBe(2);
    expect(got.state.lake.time).toBeCloseTo(0.6); expect(got.state.lake.playS).toBe(321);
    expect(got.state.body.x).toBeCloseTo(33); expect(got.state.body.z).toBeCloseTo(260); expect(got.state.body.heading).toBeCloseTo(1.25);
    expect(got.world.seed).toBe(r.world.seed);
    expect(got.world.snowAt(0, 250)).toBeLessThan(60);
    expect(got.world.canCut(got.world.cellAt(50, 300))).toBe(true);
    expect(Math.abs(got.world.sweptShare() - r.world.sweptShare())).toBeLessThan(0.02);
  });

  it('survives a broken save and keeps a copy', () => {
    mem.set(SAVE_KEY, '{"v":1,"lake":');
    expect(loadGame(defaultSettings())).toBeNull();
    expect(mem.get(SAVE_KEY + '-broken')).toBe('{"v":1,"lake":');
    mem.set(SAVE_KEY, JSON.stringify({ v: 1, t: 0, lake: { seed: 5, freed: 'x', hull: [999, -1, 3], stations: [{ kind: 'nope' }], time: 'late' }, player: { coins: -5, tool: 99, cargo: [{ kind: 'find', id: 'dragon' }] } }));
    const got = loadGame(defaultSettings())!;
    expect(got.state.player.coins).toBe(0);
    expect(got.state.player.tool).toBe(TOOLS.length - 1);
    expect(got.state.player.cargo).toEqual([]);
    expect(got.state.lake.hull).toEqual([3]);
    expect(got.state.lake.stations).toEqual([]);
    expect(loadGame(defaultSettings())).not.toBeNull();
  });

  it('keeps a guest\'s own lake and takes their coins home', () => {
    const r = rig(31);
    r.state.player.coins = 10;
    r.world.setHull([4]); r.state.lake.hull = [4];
    saveGame(r.state, r.world);
    const friend = rig(32);
    friend.state.guest = true;
    friend.state.player = { ...r.state.player, coins: 999 };
    friend.world.setHull([1, 2, 3]); friend.state.lake.hull = [1, 2, 3];
    saveGame(friend.state, friend.world);
    const got = loadGame(defaultSettings())!;
    expect(got.world.seed).toBe(r.world.seed);
    expect(got.state.lake.hull).toEqual([4]);
    expect(got.state.player.coins).toBe(999);
  });

  it('keeps settings', () => {
    expect(loadSettings()).toEqual(defaultSettings());
    saveSettings({ ...defaultSettings(), quality: 'low', music: 0.25, name: 'Mara', invertSteer: true });
    expect(loadSettings()).toMatchObject({ quality: 'low', music: 0.25, name: 'Mara', invertSteer: true, master: defaultSettings().master });
    mem.set('thaw-settings-v1', '{"master": 7, "quality": "ultra"}');
    expect(loadSettings()).toMatchObject({ master: 1, quality: 'auto' });
  });

  it('keeps the battery saver, off for old saves', () => {
    expect(defaultSettings().batterySaver).toBe(false);
    mem.set('thaw-settings-v1', '{"master": 0.5, "quality": "low"}');
    expect(loadSettings().batterySaver).toBe(false);
    saveSettings({ ...defaultSettings(), batterySaver: true });
    expect(loadSettings().batterySaver).toBe(true);
    mem.set('thaw-settings-v1', '{"batterySaver": "yes"}');
    expect(loadSettings().batterySaver).toBe(false);
  });
});

describe('co-op', () => {
  function pair(): [Rig, Rig] {
    const a = rig(555), b = rig(555);
    a.net.open('a', true); b.net.open('b', false);
    a.net.deliver = (m) => b.sim.onNet('a', m);
    b.net.deliver = (m) => a.sim.onNet('b', m);
    b.state.guest = true;
    return [a, b];
  }

  it('drops changes made on a lake the room has left, and takes them from older games', () => {
    const [a, b] = pair();
    const i = a.world.cellAt(40, 300), j = a.world.cellAt(46, 300);
    b.sim.onNet('a', { k: 'cut', cells: [i], reach: 1, freed: [], by: 'a', w: a.world.seed + 1 });
    expect(b.world.canCut(i)).toBe(true);
    b.sim.onNet('a', { k: 'cut', cells: [j], reach: 1, freed: [], by: 'a' });
    expect(b.world.canCut(j)).toBe(false);
    a.input.action = true;
    put(a, 80, 300, 0);
    run(a, 2.5);
    expect(a.net.sent.some((m) => m.k === 'cut' && m.w === a.world.seed)).toBe(true);
  });

  it('keeps cuts, finds, snow, stations and positions in step', () => {
    const [a, b] = pair();
    b.sim.onNet('a', { k: 'hi', name: 'Mara', color: 0x112233 });
    const o = a.world.objects.find((f) => f.depth === 1 && f.type !== 'logpage' && FIND_BY_ID[f.type].slots === 1)!;
    put(a, o.x, a.world.cellZ(a.world.cellAt(o.x, o.z)) + CELL, 0);
    a.input.action = true;
    run(a, 2.2, () => b.sim.step(DT, b.input));
    const cell = a.world.cellAt(o.x, o.z);
    expect(a.world.cut[cell]).toBe(CUT_WATER);
    expect(b.world.cut[cell]).toBe(CUT_WATER);
    expect(b.world.freed.has(o.id)).toBe(true);
    expect(b.state.lake.freed).toContain(o.id);
    expect(b.state.player.cargo.length).toBe(0); // the cutter got it
    expect(b.log.some((l) => l.type === 'cutDone' && l.e.by === 'a')).toBe(true);
    // positions
    const ra = b.state.remotes.get('a')!;
    expect(ra.name).toBe('Mara'); expect(ra.color).toBe(0x112233);
    expect(Math.hypot(ra.rx - a.state.body.x, ra.rz - a.state.body.z)).toBeLessThan(1);
    expect(ra.cutting).toBe(false);
    expect(a.net.sent.filter((m) => m.k === 'pos').length).toBeGreaterThan(15);
    expect(a.net.sent.filter((m) => m.k === 'pos').length).toBeLessThan(30);
    // snow
    a.input.action = false; a.input.throttle = 1;
    put(a, -120, 120, 0);
    run(a, 3, () => b.sim.step(DT, b.input));
    expect(b.world.snowAt(-120, 105)).toBeLessThan(40);
    expect(Math.abs(a.world.sweptShare() - b.world.sweptShare())).toBeLessThan(0.002);
    // stations
    b.state.player.inventory.crew = 1;
    put(b, 30, 150); run(b, 0.05);
    expect(b.sim.placeStation('crew')).toBe(true);
    expect(a.state.lake.stations.length).toBe(1);
    expect(a.state.lake.stations[0].id).toBe(b.state.lake.stations[0].id);
    a.sim.onNet('b', { k: 'station', s: b.state.lake.stations[0] });
    expect(a.state.lake.stations.length).toBe(1);
    // the host's crew opens the cells for everyone; both are paid
    put(a, -200, 0); put(b, -210, 0);
    const coinsB = b.state.player.coins;
    run(a, 20, () => b.sim.step(DT, b.input));
    expect(a.log.filter((l) => l.type === 'cutDone' && l.e.by === 'crew').length).toBeGreaterThanOrEqual(2);
    expect(b.log.filter((l) => l.type === 'cutDone' && l.e.by === 'crew').length).toBe(a.log.filter((l) => l.type === 'cutDone' && l.e.by === 'crew').length);
    expect(b.state.player.coins).toBeGreaterThan(coinsB);
    let diff = 0;
    for (let i = 0; i < a.world.cut.length; i++) if (a.world.cut[i] !== b.world.cut[i]) diff++;
    expect(diff).toBe(0);
    a.sim.peerLeft('b');
    expect(a.state.remotes.size).toBe(0);
  });

  it('shares hull locks and the finale, and ignores nonsense', () => {
    const [a, b] = pair();
    a.sim.onNet('b', { k: 'cut', cells: [-1, 1e9, 2.5, 'x' as any], reach: NaN, freed: [-4, 1e9], by: 'b' });
    a.sim.onNet('b', { k: 'sweep', p: [NaN, 1, 2, 5] });
    a.sim.onNet('b', { k: 'hull', lock: 9999 });
    a.sim.onNet('b', { k: 'pos', x: NaN, z: Infinity, y: 0, h: 0, s: 1e9, l: 0, f: 0, c: 0, t: 99 } as any);
    a.sim.onNet('b', null as any);
    expect(Number.isFinite(a.state.remotes.get('b')!.rx)).toBe(true);
    expect(a.state.hullFreed).toBe(0);
    b.sim.onNet('a', { k: 'hull', lock: 3 });
    expect(b.world.hull[3].done).toBe(true);
    expect(b.state.hullFreed).toBe(1);
    expect(a.world.hull[3].done).toBe(false); // a message is applied, not echoed
    a.sim.onNet('b', { k: 'finale' });
    expect(a.state.mode).toBe('finale');
    expect(count(a, 'finale')).toBe(1);
    a.sim.onNet('b', { k: 'finale' });
    expect(count(a, 'finale')).toBe(1);
  });
});

describe('the ship', () => {
  it('needs the drill, and comes free when every lock is cut', () => {
    const r = rig(2024);
    r.state.player.tool = 3; r.state.player.sled = 5;
    const first = r.world.hull[0];
    put(r, first.x, first.z - CELL, 0); // the lock is the cell behind
    r.input.action = true;
    run(r, 2);
    expect(first.done).toBe(false);
    expect(r.log.some((l) => l.type === 'tooDeep' && l.e.need === 4)).toBe(true);

    r.state.player.tool = 5;
    const sides: [number, number, number][] = [[0, -CELL, 0], [0, CELL, Math.PI], [CELL, 0, Math.PI / 2], [-CELL, 0, -Math.PI / 2]];
    let guard = 0;
    while (r.world.hull.some((h) => !h.done) && guard++ < 400) {
      const lock = r.world.hull.find((h) => !h.done)!;
      r.state.player.cargo.length = 0;
      const side = sides.find(([dx, dz]) => !r.world.isWater(lock.x + dx, lock.z + dz));
      if (!side) { r.sim.onNet('x', { k: 'hull', lock: r.world.hull.indexOf(lock) }); continue; }
      put(r, lock.x + side[0], lock.z + side[1], side[2]);
      run(r, TOOLS[5].time + 0.2);
    }
    expect(r.world.hull.every((h) => h.done)).toBe(true);
    expect(r.state.hullFreed).toBe(SHIP.locks);
    expect(r.state.mode).toBe('finale');
    expect(r.log.filter((l) => l.type === 'finale').map((l) => l.e.stage)).toEqual([0]);
    expect(r.log.filter((l) => l.type === 'hull').length).toBe(SHIP.locks);
    expect(r.state.lake.finishS).toBeGreaterThan(0);
    // in the finale the skater coasts to a stop and input does nothing
    r.state.body.vz = -10; r.input.throttle = 1; r.input.action = true;
    run(r, 6);
    expect(r.state.body.speed).toBeLessThan(0.5);
    expect(r.state.body.cutting).toBe(false);
  });

  it('thaws under heat lamps once the player owns the drill', () => {
    const r = rig(2025);
    r.state.player.inventory.lamp = 1;
    put(r, 0, 44); run(r, 0.05);
    expect(r.sim.placeStation('lamp')).toBe(true);
    put(r, 0, 200);
    run(r, SHIP.lampThawS + 2);
    expect(r.state.hullFreed).toBe(0);
    r.state.player.tool = 4;
    run(r, SHIP.lampThawS * 2 + 2);
    expect(r.state.hullFreed).toBe(2);
    expect(r.state.player.cargo.length).toBe(0); // a thawed lock gives no block
  });
});

// ---------- how long does the game take? A bot that counts seconds instead of skating them ----------
describe('progression', () => {
  it('prints a rough timeline', () => {
    // THAW_TUNE=1 tries the suggested numbers without touching config.ts (put back at the end)
    const keep = { crewBlockS: AUTO.crewBlockS, crewHaulShare: AUTO.crewHaulShare, costs: TOOLS.map((t) => t.cost), mul: STATIONS.crew.costMul };
    if (process.env.THAW_TUNE) {
      AUTO.crewBlockS = 9; AUTO.crewHaulShare = 0.6; STATIONS.crew.costMul = 2.4;
      TOOLS[2].cost = 1800; TOOLS[3].cost = 16000; TOOLS[4].cost = 150000;
    }
    const world = new World(1);
    const RELAXED = 1.35;          // a person looks around, misses a turn, reads the shop
    const SEARCH = 1.5;            // finds are under snow: the way to the next one is not straight
    const SPEED_SHARE = 0.72;      // of top speed, on average
    let t = 0, coins = 0, earned = 0, tool = 0, skates = 0, sled = 0, broom = 0, crews = 0;
    let x = 0, z = SHORE.z - 20;
    const lines: string[] = [];
    const stamp = (what: string) => lines.push(`${(t / 60).toFixed(0).padStart(4)} min  ${what}  (earned ${Math.round(earned)})`);
    const crewRate = () => crews * BLOCK_VALUE[TOOLS[tool].reach] * AUTO.crewHaulShare / AUTO.crewBlockS;
    const pass = (s: number) => { s *= RELAXED; t += s; const c = crewRate() * s; coins += c; earned += c; };
    const speed = (load: number) => SKATES[skates].value * (1 - SKATE.sledDrag * load) * SPEED_SHARE;
    const go = (tx: number, tz: number, load: number, wander = 1) => { pass((Math.hypot(tx - x, tz - z) * wander) / speed(load)); x = tx; z = tz; };

    const shop = () => {
      for (;;) {
        const offers: { cost: number; buy: () => void; name: string }[] = [];
        if (TOOLS[tool + 1]) offers.push({ cost: TOOLS[tool + 1].cost, name: TOOLS[tool + 1].name, buy: () => { tool++; } });
        if (SLEDS[sled + 1]) offers.push({ cost: SLEDS[sled + 1].cost, name: '', buy: () => { sled++; } });
        if (SKATES[skates + 1]) offers.push({ cost: SKATES[skates + 1].cost, name: '', buy: () => { skates++; } });
        if (BROOMS[broom + 1]) offers.push({ cost: BROOMS[broom + 1].cost, name: '', buy: () => { broom++; } });
        if (tool >= STATIONS.crew.minTool && crews < STATIONS.crew.max) offers.push({ cost: stationCost('crew', crews), name: `crew ${crews + 1}`, buy: () => { crews++; } });
        offers.sort((p, q) => p.cost - q.cost);
        const pick = offers.find((o) => o.cost <= coins);
        if (!pick) return;
        coins -= pick.cost; pick.buy();
        if (pick.name) stamp(`buys ${pick.name}`);
      }
    };

    let trips = 0;
    while (t < 12 * 3600) {
      const T = TOOLS[tool], cap = SLEDS[sled].value;
      // out to the deepest ice the tool reaches
      const zone = T.reach, rWork = zone === 5 ? 70 : ZONE_R[zone] - 18;
      go(0, rWork, 0);
      let used = 0, value = 0;
      const cutS = T.moving ? T.time + 0.6 : T.time + 2.2; // getting into place included
      const blockS = T.moving ? T.time / 2.5 : T.time + 1.4;
      // the hull first, once the tool can
      if (T.reach >= 5) {
        while (used < cap && world.hull.some((h) => !h.done)) {
          const lock = world.hull.find((h) => !h.done)!;
          go(lock.x, lock.z, used, 1.1); pass(cutS / 1.5);
          lock.done = true; used++; value += SHIP.lockValue;
        }
        if (world.hull.every((h) => h.done)) { stamp('the ship is free'); break; }
      }
      while (used < cap) {
        // the best find within reach, by coins per second, against a plain block here
        const here = BLOCK_VALUE[Math.min(T.reach, world.zoneAt(x, z) || 1)] / blockS;
        let best = -1, bestRate = here, bestS = 0;
        for (const o of world.objects) {
          if (world.freed.has(o.id) || o.depth > T.reach || o.type === 'logpage') continue;
          const def = FIND_BY_ID[o.type];
          if (used + def.slots + 1 > cap) continue;
          const d = Math.hypot(o.x - x, o.z - z);
          if (d > 160) continue;
          const s = (d * SEARCH) / speed(used) + cutS;
          const rate = (def.value * o.scale + BLOCK_VALUE[Math.min(T.reach, o.depth)]) / s;
          if (rate > bestRate) { bestRate = rate; best = o.id; bestS = s; }
        }
        if (best >= 0) {
          const o = world.objects[best], def = FIND_BY_ID[o.type];
          pass(bestS); x = o.x; z = o.z;
          world.freed.add(best);
          used += def.slots + 1; value += def.value * o.scale + BLOCK_VALUE[Math.min(T.reach, o.depth)];
        } else { pass(blockS); used++; value += BLOCK_VALUE[Math.min(T.reach, world.zoneAt(x, z) || 1)]; }
      }
      go(SHORE.x, SHORE.z - 10, used);
      coins += value; earned += value; trips++;
      shop();
    }
    const left = world.objects.filter((o) => !world.freed.has(o.id)).length;
    lines.push(`       ${trips} trips, ${left} of ${world.objects.length} finds still frozen, tool ${TOOLS[tool].name}, ${crews} crews, sled ${SLEDS[sled].name}`);
    console.log('\n--- progression estimate (bot, relaxed ×' + RELAXED + ') ---\n' + lines.join('\n') + '\n');
    AUTO.crewBlockS = keep.crewBlockS; AUTO.crewHaulShare = keep.crewHaulShare; STATIONS.crew.costMul = keep.mul;
    keep.costs.forEach((c, i) => { TOOLS[i].cost = c; });
    expect(t).toBeGreaterThan(0);
  });
});

describe('the other lakes', () => {
  it('keeps every lake the player has skated on, and loads the one they were on', () => {
    // the great lake, with some work done
    const home = rig(101);
    home.state.player.coins = 500; home.state.player.tool = 2;
    home.world.setHull([3]); home.state.lake.hull = [3];
    home.state.lake.freed = [4]; home.world.setFreed([4]);
    saveGame(home.state, home.world);
    // off to High Tarn: a new lake, then work there
    const t = loadLake('tarn');
    expect(t.world.kind).toBe('tarn');
    expect(t.lake.kind).toBe('tarn');
    expect(t.body.z).toBeCloseTo(LAKES.tarn.spawn.z);
    const tarn = rig(202, 'tarn');
    tarn.state.player = home.state.player; tarn.state.player.visited.push('tarn');
    tarn.state.lake.pages = [2]; tarn.world.setFreed([7]); tarn.state.lake.freed = [7];
    tarn.state.lake.leftT = 0;
    saveGame(tarn.state, tarn.world);
    const raw = JSON.parse(mem.get(SAVE_KEY)!);
    expect(raw.here).toBe('tarn');
    expect(raw.lake.seed).toBe(home.world.seed);         // the great lake stays at the top, as older versions read it
    expect(raw.away.tarn.lake.seed).toBe(tarn.world.seed);
    expect(mem.get(SAVE_KEY)!.length).toBeLessThan(90000);
    const got = loadGame(defaultSettings())!;
    expect(got.world.kind).toBe('tarn');
    expect(got.world.seed).toBe(tarn.world.seed);
    expect(got.state.lake.pages).toEqual([2]);
    expect(got.state.player.visited).toEqual(['home', 'tarn']);
    expect(got.state.player.coins).toBe(500);
    // and back home: as it was left
    const back = loadLake('home');
    expect(back.world.seed).toBe(home.world.seed);
    expect(back.lake.hull).toEqual([3]);
    expect([...back.world.freed]).toEqual([4]);
    // the tarn again, as it was left, with the time since leaving
    tarn.state.lake.leftT = Date.now() - 600_000;
    saveGame(tarn.state, tarn.world);
    const again = loadLake('tarn');
    expect(again.world.seed).toBe(tarn.world.seed);
    expect(again.awayS).toBeGreaterThan(590);
  });

  it('reads a save from before there were other lakes as the great lake', () => {
    const r = rig(55);
    saveGame(r.state, r.world);
    const raw = JSON.parse(mem.get(SAVE_KEY)!);
    delete raw.here; delete raw.lake.kind; delete raw.lake.leftT; delete raw.player.visited;
    mem.set(SAVE_KEY, JSON.stringify(raw));
    const got = loadGame(defaultSettings())!;
    expect(got.world.kind).toBe('home');
    expect(got.state.lake.kind).toBe('home');
    expect(got.state.player.visited).toEqual(['home']);
    expect(lakeKind({})).toBe('home');
    expect(lakeKind({ kind: 'moon' })).toBe('home');
  });

  it('pays less for salty blocks in the bay, and its tools cut faster', () => {
    const r = rig(9, 'bay');
    r.state.player.orders = [];
    put(r, 30, 300, 0);
    r.input.action = true;
    let t = 0;
    while (!r.state.player.cargo.length && t < 3) { r.sim.step(DT, r.input); t += DT; }
    expect(r.state.player.cargo[0]?.value).toBe(Math.round(BLOCK_VALUE[r.state.player.cargo[0].zone] * LAKES.bay.blockMul));
    expect(t).toBeLessThan(TOOLS[0].time);
  });

  it('High Tarn: thin ice over a spring gives way under a skater who stands still', () => {
    const r = rig(12, 'tarn');
    const sp = r.world.springs[0];
    put(r, sp.x, sp.z);
    run(r, 1);
    expect(count(r, 'thin')).toBe(1);          // it creaks first
    expect(r.state.creak).toBeGreaterThan(0.3);
    run(r, 1.2);
    expect(count(r, 'splash')).toBe(1);
    expect(r.log.filter((l) => l.type === 'thin').map((l) => l.e.phase)).toEqual(['creak', 'break']);
    expect(r.world.springAt(r.state.body.x, r.state.body.z)).toBe(-1);
    // skating across is fine
    put(r, sp.x - sp.r - 1, sp.z, Math.PI / 2);
    r.state.body.vx = 10;
    r.input.throttle = 1;
    run(r, 0.4);
    expect(count(r, 'splash')).toBe(1);
  });

  it('High Tarn: gusts are announced, then push', () => {
    const r = rig(13, 'tarn');
    put(r, 0, 120);
    let pushed = 0;
    run(r, 60, () => { if (r.state.gust?.phase === 'blow') pushed = Math.max(pushed, r.state.body.speed); });
    const phases = r.log.filter((l) => l.type === 'gust').map((l) => l.e.phase);
    expect(phases.slice(0, 3)).toEqual(['warn', 'blow', 'calm']);
    expect(pushed).toBeGreaterThan(3);
  });

  it('Whalebone Bay: a lead is water, and flying over one is told', () => {
    const r = rig(14, 'bay');
    const w = r.world;
    w.leadT = r.state.lake.time;
    const n = w.leadNow(w.leads[0], r.state.lake.time);
    const mx = (n.ax + n.bx) / 2, mz = (n.az + n.bz) / 2;
    expect(w.isWater(mx, mz)).toBe(true);
    // skate straight across it, fast: the skater hops it
    const dx = -(n.bz - n.az), dz = n.bx - n.ax, len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    put(r, mx - ux * 14, mz - uz * 14, Math.atan2(ux, -uz));
    r.state.body.vx = ux * 13; r.state.body.vz = uz * 13;
    r.input.throttle = 1;
    run(r, 2.5);
    expect(r.log.some((l) => l.type === 'land' && l.e.lead)).toBe(true);
    expect(count(r, 'splash')).toBe(0);
  });

  it('sends the kind of lake to a friend, and a friend builds the same one', () => {
    const r = rig(15, 'tarn');
    r.world.setFreed([3]); r.state.lake.freed = [3];
    const sent = JSON.parse(JSON.stringify({ lake: r.state.lake }));
    const w2 = new World(sent.lake.seed, lakeKind(sent.lake));
    const lake = readLake(sent.lake, w2);
    expect(w2.kind).toBe('tarn');
    expect(lake.freed).toEqual([3]);
    expect(w2.objects).toEqual(r.world.objects);
    expect(w2.springs).toEqual(r.world.springs);
  });
});
