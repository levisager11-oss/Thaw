// What the game tells Toki: the stats moments of the first trip and of the new lakes, achievements,
// high scores and the room. A fake `window.toki` records every call.
import { afterEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, BOARD_TIME, BOARD_TIME_TARN } from '../src/core/achievements';
import { createBus } from '../src/core/events';
import { defaultSettings, newGame } from '../src/core/state';
import type { Bus, GameState, NetAPI } from '../src/core/types';
import { connectToki } from '../src/toki';

interface Calls { events: string[]; achievements: string[]; scores: [number, string | undefined][]; rooms: (string | null)[]; host: (() => void) | null; name: ((n: string) => void) | null }

function fakeToki(): Calls {
  const c: Calls = { events: [], achievements: [], scores: [], rooms: [], host: null, name: null };
  (globalThis as any).window = {
    toki: {
      event: (n: string) => c.events.push(n),
      achievement: (id: string) => c.achievements.push(id),
      score: (p: number, b?: string) => c.scores.push([p, b]),
      room: (code: string | null) => c.rooms.push(code),
      onHost: (fn: () => void) => { c.host = fn; },
      onName: (fn: (n: string) => void) => { c.name = fn; },
    },
  };
  return c;
}

const offNet = () => ({ status: 'off', code: null, id: null, isHost: false, peers: [], host: async () => 'ROOM1', join: async () => {}, leave() {}, send() {}, onMessage() {} }) as unknown as NetAPI;

let stop: (() => void) | null = null;
afterEach(() => { stop?.(); stop = null; delete (globalThis as any).window; });

function setup(state: GameState, net = offNet()): { bus: Bus; calls: Calls; hosted: number; named: string[] } {
  const calls = fakeToki();
  const bus = createBus();
  const out = { bus, calls, hosted: 0, named: [] as string[] };
  const t = connectToki({ bus, state, net }, {
    hostRoom: async () => { out.hosted++; return 'ROOM1'; },
    joinRoom: () => {},
    setName: (n) => out.named.push(n),
  });
  stop = () => t.dispose();
  return out;
}

describe('Toki', () => {
  it('follows a new player through the first trip, one moment per step', () => {
    const { state } = newGame(defaultSettings(), 3);
    state.mode = 'play';
    const { bus, calls } = setup(state);
    expect(calls.events).toEqual(['game-start']);
    state.player.stats.distance = 30; bus.emit('saved', {});
    bus.emit('findSeen', { objectId: 1, type: 'lantern' });
    state.player.stats.finds = 1;
    bus.emit('findFreed', { objectId: 1, type: 'lantern', by: 'me' });
    state.player.stats.blocks = 1;
    bus.emit('blockLoaded', { zone: 1 });
    state.player.stats.sold = 75; state.player.totalEarned = 155;
    bus.emit('sell', { total: 75, blocks: 3, finds: 3, bonus: 80 });
    expect(calls.events).toEqual(['game-start', 'trip-skate', 'trip-seen', 'trip-find', 'first-block', 'first-sale']);
    expect(calls.achievements).toEqual(expect.arrayContaining(['first-block', 'first-find', 'first-sale']));
    // a player who has sold before is not on the first trip any more
    bus.emit('findSeen', { objectId: 2, type: 'fish' });
    expect(calls.events.filter((e) => e === 'trip-seen').length).toBe(1);
  });

  it('marks the new lakes: arriving, jumping a lead, freeing what lies in the middle', () => {
    const { state } = newGame(defaultSettings(), 4, 'tarn');
    state.mode = 'play';
    const { bus, calls } = setup(state);
    expect(calls.achievements).toContain('tarn-open');
    expect(calls.events).toContain('tarn-reached');
    bus.emit('land', { clean: true, spin: 0, air: 0.7, lead: true });
    expect(calls.achievements).toContain('bay-lead');
    state.lake.pages = [0, 1, 2, 3, 4, 5]; bus.emit('page', { page: 5 });
    expect(calls.achievements).toContain('tarn-pages');
    expect(calls.achievements).not.toContain('all-pages');
    state.lake.finishS = 3000; state.player.totalEarned = 900000;
    for (let s = 0; s <= 5; s++) bus.emit('finale', { stage: s });
    expect(calls.achievements).toContain('tarn-free');
    expect(calls.achievements).not.toContain('ship-free');
    expect(calls.events).toContain('tarn-free');
    expect(calls.scores).toContainEqual([3000 * 1000, BOARD_TIME_TARN]);
    expect(calls.scores.some(([, b]) => b === BOARD_TIME)).toBe(false);
    // every id sent is one Toki knows
    const known = new Set(ACHIEVEMENTS.map((a) => a.id));
    for (const id of calls.achievements) expect(known.has(id)).toBe(true);
  });

  it('keeps the moment names few and in the right shape', () => {
    const { state } = newGame(defaultSettings(), 5);
    state.mode = 'play';
    const { calls } = setup(state);
    for (const n of calls.events) expect(n).toMatch(/^[a-z0-9-]+$/);
  });

  it('opens a room when Toki asks, takes Toki\'s name, and tells Toki the room', () => {
    const { state } = newGame(defaultSettings(), 6);
    const net = offNet();
    const { bus, calls, named } = setup(state, net);
    calls.name?.('Mara');
    expect(named).toEqual(['Mara']);
    calls.host?.();
    Object.assign(net, { status: 'open', code: 'ROOM1', isHost: true });
    bus.emit('net', { status: 'open', code: 'ROOM1', players: 2 });
    expect(calls.rooms).toEqual(['ROOM1']);
    expect(calls.achievements).toContain('co-op');
    expect(calls.events).toContain('coop-joined');
    Object.assign(net, { status: 'closed', code: null });
    bus.emit('net', { status: 'closed' });
    expect(calls.rooms).toEqual(['ROOM1', null]);
  });
});
