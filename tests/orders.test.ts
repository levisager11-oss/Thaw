import { beforeEach, describe, expect, it } from 'vitest';
import { BLOCK_VALUE, FINDS, FIND_BY_ID, SHIP, SHORE, SLEDS, STAR, TOOLS } from '../src/core/config';
import { createBus } from '../src/core/events';
import { currentGoal } from '../src/core/goals';
import { ORDER_SLOTS, deliver, makeOrder, nicePrice, orderName, orderWants } from '../src/core/orders';
import { createSim } from '../src/core/sim';
import { defaultSettings, loadGame, newGame, saveGame } from '../src/core/state';
import type { CargoItem, GameEvents, InputState, NetAPI, Order } from '../src/core/types';

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
};
beforeEach(() => mem.clear());

const net = { status: 'off', code: null, id: null, isHost: false, peers: [], host: async () => 'X', join: async () => {}, leave() {}, send() {}, onMessage() {} } as unknown as NetAPI;
const idle = (): InputState => ({ steer: 0, throttle: 0, drift: false, action: false, jumpQueued: false, targetHeading: null });
const block = (zone: number): CargoItem => ({ kind: 'block', id: 'ice', value: BLOCK_VALUE[zone], slots: 1, zone });
const find = (id: string): CargoItem => ({ kind: 'find', id, value: FIND_BY_ID[id].value, slots: FIND_BY_ID[id].slots, zone: FIND_BY_ID[id].depth });
/** A random number source that is the same every run. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
}

function rig(seed = 77) {
  const { state, world } = newGame(defaultSettings(), seed);
  state.mode = 'play';
  const bus = createBus();
  const log: { type: keyof GameEvents; e: any }[] = [];
  for (const t of ['sell', 'orderDone', 'orders', 'coins'] as const) bus.on(t, (e) => log.push({ type: t, e }));
  const sim = createSim(state, world, bus, net);
  const atCabin = () => { state.body.x = SHORE.x; state.body.z = SHORE.z - 8; state.body.vx = state.body.vz = 0; sim.step(1 / 60, idle()); };
  return { state, world, bus, sim, log, atCabin };
}

describe('orders', () => {
  it('asks only for what the tool reaches and the lake still holds', () => {
    const rnd = seeded(5);
    for (let reach = 1; reach <= 5; reach++) {
      for (let n = 0; n < 300; n++) {
        const taken: Order[] = [];
        for (let k = 0; k < ORDER_SLOTS; k++) {
          const o = makeOrder({ reach, sled: 10, left: (id) => (id === 'fish' ? 1 : 5) }, taken, rnd);
          expect(o).not.toBeNull();
          taken.push(o!);
        }
        expect(taken.filter((o) => o.kind === 'block').length).toBeLessThanOrEqual(1);
        expect(new Set(taken.map((o) => o.kind + o.id)).size).toBe(ORDER_SLOTS);
        for (const o of taken) {
          expect(o.zone).toBeLessThanOrEqual(reach);
          expect(o.need).toBeGreaterThan(0);
          expect(o.have).toBe(0);
          expect(o.reward).toBeGreaterThan(0);
          expect(orderName(o).length).toBeGreaterThan(2);
          if (o.kind === 'find') {
            expect(FIND_BY_ID[o.id]).toBeTruthy();
            expect(o.id).not.toBe('logpage');
            expect(FIND_BY_ID[o.id].depth).toBeLessThanOrEqual(reach);
            if (o.id === 'fish') expect(o.need).toBe(1);
            expect(o.reward).toBeGreaterThanOrEqual(o.need * FIND_BY_ID[o.id].value);
          } else {
            expect(o.need % 2).toBe(0);
            expect(o.reward).toBeLessThan(o.need * BLOCK_VALUE[o.zone]);
          }
        }
      }
    }
  });

  it('falls back to blocks when no find is left, and gives up when blocks are asked for already', () => {
    const none = { reach: 2, sled: 6, left: () => 0 };
    const first = makeOrder(none, []);
    expect(first?.kind).toBe('block');
    expect(makeOrder(none, [first!])).toBeNull();
  });

  it('writes prices a person would write', () => {
    expect(nicePrice(13.4)).toBe(13);
    expect(nicePrice(137)).toBe(140);
    expect(nicePrice(1262)).toBe(1300);
    expect(nicePrice(17500)).toBe(18000);
    expect(nicePrice(0)).toBe(0);
  });

  it('counts a sled load towards the orders, each thing once', () => {
    const orders: Order[] = [
      { kind: 'find', id: 'fish', zone: 1, need: 2, have: 0, reward: 35 },
      { kind: 'block', id: 'ice', zone: 2, need: 3, have: 1, reward: 20 },
      { kind: 'find', id: 'bike', zone: 2, need: 1, have: 0, reward: 140 },
    ];
    expect(orderWants(orders[1], block(2))).toBe(true);
    expect(orderWants(orders[1], block(1))).toBe(false);
    expect(orderWants(orders[0], find('boot'))).toBe(false);
    const done = deliver(orders, [find('fish'), block(2), block(1), block(2), block(2), find('bike'), find('boot')]);
    expect(done.map((o) => o.id)).toEqual(['ice', 'bike']);
    expect(orders.map((o) => o.have)).toEqual([1, 3, 1]);
  });

  it('a new game starts with three orders the ice pick can fill', () => {
    const r = rig();
    expect(r.state.player.orders.length).toBe(ORDER_SLOTS);
    for (const o of r.state.player.orders) expect(o.zone).toBe(1);
  });

  it('selling what is on order pays the bonus, counts it and brings a new order', () => {
    const r = rig();
    const p = r.state.player;
    p.orders = [
      { kind: 'find', id: 'fish', zone: 1, need: 1, have: 0, reward: 40 },
      { kind: 'block', id: 'ice', zone: 1, need: 6, have: 0, reward: 14 },
      { kind: 'find', id: 'lantern', zone: 1, need: 2, have: 0, reward: 75 },
    ];
    p.cargo = [find('fish'), block(1), block(1), find('lantern')];
    p.stats.sold = 1;   // not the first load (that one has the welcome on top)
    r.atCabin();
    const sell = r.log.find((l) => l.type === 'sell')!.e;
    expect(sell).toMatchObject({ total: 14 + 3 + 3 + 30, blocks: 2, finds: 2, bonus: 40 });
    expect(p.coins).toBe(50 + 40);
    expect(p.totalEarned).toBe(90);
    expect(p.stats.orders).toBe(1);
    expect(r.log.filter((l) => l.type === 'orderDone').map((l) => l.e.order.id)).toEqual(['fish']);
    expect(p.orders.length).toBe(ORDER_SLOTS);
    expect(p.orders.find((o) => o.kind === 'block')).toMatchObject({ have: 2, need: 6 });
    expect(p.orders.find((o) => o.id === 'lantern')).toMatchObject({ have: 1, need: 2 });
    expect(p.orders.some((o) => o.have >= o.need)).toBe(false);
  });

  it('an order the lake can no longer fill is replaced', () => {
    const r = rig();
    for (const o of r.world.objects) if (o.type === 'lantern') r.world.freed.add(o.id); // every lantern is gone
    r.state.player.orders = [{ kind: 'find', id: 'lantern', zone: 1, need: 2, have: 1, reward: 75 }];
    r.state.player.cargo = [block(1)];
    r.atCabin();
    expect(r.state.player.orders.length).toBe(ORDER_SLOTS);
    expect(r.state.player.orders.some((o) => o.id === 'lantern')).toBe(false);
  });

  it('a new tool brings new orders, but keeps the ones already begun', () => {
    const r = rig();
    const p = r.state.player;
    p.orders = [
      { kind: 'find', id: 'fish', zone: 1, need: 2, have: 1, reward: 35 },
      { kind: 'find', id: 'boot', zone: 1, need: 2, have: 0, reward: 22 },
      { kind: 'block', id: 'ice', zone: 1, need: 6, have: 0, reward: 14 },
    ];
    const stale = [p.orders[1], p.orders[2]];
    p.coins = TOOLS[1].cost;
    r.atCabin();
    expect(r.sim.buy('tool')).toBe(true);
    expect(p.orders.length).toBe(ORDER_SLOTS);
    expect(p.orders[0]).toMatchObject({ id: 'fish', have: 1 });
    expect(p.orders.includes(stale[0]) || p.orders.includes(stale[1])).toBe(false);
    expect(p.orders.every((o) => o.zone <= 2)).toBe(true);
  });

  it('orders, the catalogue and the count survive saving', () => {
    const r = rig();
    const p = r.state.player;
    p.orders = [{ kind: 'find', id: 'bike', zone: 2, need: 2, have: 1, reward: 280 }, { kind: 'block', id: 'ice', zone: 1, need: 12, have: 5, reward: 27 }];
    p.found = { fish: 3, bike: 1 };
    p.stats.orders = 4;
    saveGame(r.state, r.world);
    const back = loadGame(defaultSettings())!;
    expect(back.state.player.orders).toEqual(p.orders);
    expect(back.state.player.found).toEqual({ fish: 3, bike: 1 });
    expect(back.state.player.stats.orders).toBe(4);
  });

  it('a save from before orders existed loads, and a broken one is cleaned up', () => {
    const r = rig();
    saveGame(r.state, r.world);
    const raw = JSON.parse(mem.get('thaw-save-v1')!);
    delete raw.player.orders; delete raw.player.found; delete raw.player.stats.orders;
    mem.set('thaw-save-v1', JSON.stringify(raw));
    const old = loadGame(defaultSettings())!;
    expect(old.state.player.orders).toEqual([]);
    expect(old.state.player.found).toEqual({});
    expect(old.state.player.stats.orders).toBe(0);
    raw.player.orders = [{ kind: 'find', id: 'logpage', need: 1 }, { kind: 'find', id: 'nope' }, { kind: 'block', zone: 99, need: -4, have: 9e9, reward: 'x' }, null, 7];
    raw.player.found = { fish: -2, bike: 2.6, logpage: 5, nope: 3 };
    mem.set('thaw-save-v1', JSON.stringify(raw));
    const fixed = loadGame(defaultSettings())!.state.player;
    expect(fixed.orders).toEqual([{ kind: 'block', id: 'ice', zone: 5, need: 1, have: 1, reward: 0 }]);
    expect(fixed.found).toEqual({ bike: 3 });
  });

  it('cutting a find out of the ice puts it in the catalogue', () => {
    const r = rig();
    const o = r.world.objects.find((q) => q.depth === 1 && q.type !== 'logpage' && r.world.inLake(q.x, q.z, 30))!;
    const b = r.state.body;
    b.x = o.x; b.z = o.z + 4.2; b.heading = 0;
    const input = idle(); input.action = true;
    for (let t = 0; t < 4 && !r.world.freed.has(o.id); t += 1 / 60) r.sim.step(1 / 60, input);
    expect(r.world.freed.has(o.id)).toBe(true);
    expect(r.state.player.found[o.type]).toBe(1);
    expect(FINDS.some((f) => f.id === o.type)).toBe(true);
  });
});

describe('the goal line', () => {
  it('walks a new player through the first trip: skate, sweep, look, cut, haul', () => {
    const r = rig();
    const s = r.state, p = s.player, w = r.world;
    let g = currentGoal(s, false, w)!;
    expect(g.key).toBe('skate');
    expect(g.at).not.toBeNull();   // it already points the way
    expect(currentGoal(s, true, w)?.sub).toMatch(/stick/);
    p.stats.distance = 40;
    g = currentGoal(s, false, w)!;
    expect(g.key).toBe('sweep');
    const spot = g.at!;
    // sweeping the spot shows the finds; the line then points at the nearest one
    r.world.sweep(spot.x, spot.z, 14);
    g = currentGoal(s, false, w)!;
    expect(g.key).toBe('dig');
    expect(currentGoal(s, true, w)?.sub).toMatch(/Tool button/);
    expect(w.starter.some((id) => w.objects[id].x === g.at!.x && w.objects[id].z === g.at!.z)).toBe(true);
    // cutting them out, one by one
    for (const id of w.starter) { w.freed.add(id); p.cargo.push(find(w.objects[id].type), block(1)); }
    expect(currentGoal(s, false, w)).toMatchObject({ key: 'haul', ready: true, cabin: true });
    // without the guided finds (somebody else took them): a block, a few more, then haul
    p.cargo = [];
    expect(currentGoal(s, false, w)?.key).toBe('cut');
    p.cargo = [block(1)];
    expect(currentGoal(s, false, w)).toMatchObject({ key: 'fill', ready: false });
    while (p.cargo.length < SLEDS[0].value) p.cargo.push(block(1));
    expect(currentGoal(s, false, w)).toMatchObject({ key: 'haul', ready: true, cabin: true });
  });

  it('pays a welcome on the first load: enough for the hand saw after the guided trip', () => {
    const r = rig();
    const p = r.state.player, w = r.world;
    p.orders = [];
    for (const id of w.starter) { w.freed.add(id); p.cargo.push({ ...find(w.objects[id].type), value: FIND_BY_ID[w.objects[id].type].value }, block(1)); }
    r.atCabin();
    expect(p.coins).toBeGreaterThanOrEqual(TOOLS[1].cost);
    expect(currentGoal(r.state, false, w)).toMatchObject({ key: 'buy0', ready: true, cabin: true });
    const before = p.coins;
    p.cargo = [block(1)];
    r.state.body.x = 0; r.state.body.z = 0; r.sim.step(1 / 60, idle());
    r.atCabin();
    expect(p.coins).toBe(before + BLOCK_VALUE[1]);   // only once
  });

  it('then names the next tool, says when it can be bought, and ends with the ship', () => {
    const r = rig();
    const s = r.state, p = s.player;
    p.stats.sold = 18; p.totalEarned = 18; p.coins = 35;
    let g = currentGoal(s)!;
    expect(g.key).toBe('save0');
    expect(g.text).toMatch(/hand saw/);
    expect(g.progress).toBeCloseTo(35 / TOOLS[1].cost);
    p.coins = TOOLS[1].cost;
    expect(currentGoal(s)).toMatchObject({ key: 'buy0', ready: true, cabin: true });
    p.cargo = Array.from({ length: SLEDS[0].value }, () => block(1));
    expect(currentGoal(s)?.key).toBe('full');
    p.cargo = [];
    p.tool = 3; p.coins = 10;
    expect(currentGoal(s)?.text).toMatch(/High Tarn/);    // a lake that has opened comes first
    p.visited = ['home', 'tarn', 'bay'];
    expect(currentGoal(s)?.text).toMatch(/hot-water drill/);
    p.tool = 4;
    g = currentGoal(s)!;
    expect(g.key).toBe('ship');
    expect(g.progress).toBe(0);
    s.hullFreed = SHIP.locks / 2;
    expect(currentGoal(s)?.progress).toBeCloseTo(0.5);
    p.tool = 5;
    expect(currentGoal(s)?.key).toBe('ship');
    s.lake.finished = true;
    expect(currentGoal(s)).toBeNull();
    s.lake.finished = false; s.mode = 'intro';
    expect(currentGoal(s)).toBeNull();
  });
});

describe('falling stars', () => {
  /** Runs the lake for `s` seconds with the clock held at `time`. */
  function run(r: ReturnType<typeof rig>, s: number, time: number): void {
    for (let i = 0; i < s * 30; i++) { r.state.lake.time = time; r.sim.step(1 / 30, idle()); }
  }
  function starRig() {
    const r = rig();
    const seen: string[] = [];
    for (const t of ['star', 'starCaught', 'starGone'] as const) r.bus.on(t, () => seen.push(t));
    r.state.body.x = 0; r.state.body.z = 260;   // out on the lake, away from the ship and the shore
    return { ...r, seen };
  }

  it('fall only at night, and not before the first load is sold', () => {
    const r = starRig();
    run(r, STAR.firstS + 20, 0.7);
    expect(r.state.star).toBeNull();            // nothing sold yet
    r.state.player.stats.sold = 50;
    run(r, STAR.firstS + 20, 0.25);
    expect(r.state.star).toBeNull();            // broad daylight
    run(r, STAR.firstS + 8, 0.7);              // the wait only runs at night
    expect(r.seen).toEqual(['star']);
    const s = r.state.star!;
    const d = Math.hypot(s.x - r.state.body.x, s.z - r.state.body.z);
    expect(d).toBeGreaterThanOrEqual(STAR.nearM - 1);
    expect(d).toBeLessThanOrEqual(STAR.farM + 1);
    expect(r.world.inLake(s.x, s.z, 30)).toBe(true);
    expect(Math.hypot(s.x, s.z)).toBeGreaterThanOrEqual(80);
    expect(s.life).toBeGreaterThan(STAR.lifeS);
  });

  it('pay out when the skater reaches one that has landed', () => {
    const r = starRig();
    r.state.star = { x: 40, z: 260, age: 0, life: 60 };
    r.state.body.x = 40; r.state.body.z = 260;
    r.sim.step(1 / 30, idle());
    expect(r.state.star).not.toBeNull();        // still on its way down
    run(r, STAR.fallS + 0.2, 0.7);
    expect(r.state.star).toBeNull();
    expect(r.seen).toEqual(['starCaught']);
    const prize = nicePrice(STAR.blocks * BLOCK_VALUE[1]);
    expect(r.state.player.coins).toBe(prize);
    expect(r.state.player.stats.stars).toBe(1);
    expect(r.log.find((l) => l.type === 'coins')?.e).toMatchObject({ amount: prize, reason: 'star' });
  });

  it('are worth more with a better tool', () => {
    const r = starRig();
    r.state.player.tool = 3;
    r.state.star = { x: 40, z: 260, age: STAR.fallS + 1, life: 60 };
    r.state.body.x = 41; r.state.body.z = 260;
    r.sim.step(1 / 30, idle());
    expect(r.state.player.coins).toBe(nicePrice(STAR.blocks * BLOCK_VALUE[TOOLS[3].reach]));
  });

  it('fade when nobody comes, and the goal line counts the seconds', () => {
    const r = starRig();
    r.state.star = { x: 150, z: 260, age: STAR.fallS + 1, life: 20 };
    const g = currentGoal(r.state)!;
    expect(g.key).toBe('star');
    expect(g.sub).toContain('s');
    run(r, 19, 0.7);
    expect(r.state.star).toBeNull();
    expect(r.seen).toEqual(['starGone']);
    expect(r.state.player.coins).toBe(0);
    expect(currentGoal(r.state)?.key).not.toBe('star');
  });
});
