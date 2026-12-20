// What to do next, in one line. The first trip is guided step by step (sweep, look, cut, haul, sell);
// after that it names the next tool, a lake that has just opened, and at the end what lies in the middle.
// Read off the state, so it is right after loading a save too.
import { SLEDS, TOOLS } from './config';
import { LAKES, LAKE_IDS } from './lakes';
import type { GameState } from './types';
import type { World } from './world';

export interface Goal {
  key: string;             // changes when the goal does
  text: string;
  sub: string;             // a second, smaller line ('' for none)
  progress: number | null; // 0 to 1, or null for no bar
  ready: boolean;          // something is waiting for the player right now
  cabin: boolean;          // the cabin is where to go
  at: { x: number; z: number } | null; // a spot on the ice to skate to (marked on the ice and the compass)
}

const coins = (n: number) => Math.floor(n).toLocaleString('en-US');

/** Whether the player is still on the guided first trip (nothing sold yet). */
export const onFirstTrip = (state: GameState) => state.player.stats.sold <= 0 && !state.guest;

export function currentGoal(state: GameState, touch = false, world: World | null = null): Goal | null {
  if (state.mode !== 'play' || state.lake.finished) return null;
  const p = state.player;
  let used = 0;
  for (const c of p.cargo) used += c.slots;
  const cap = SLEDS[Math.min(p.sled, SLEDS.length - 1)].value;
  const goal = (key: string, text: string, sub = '', progress: number | null = null, ready = false, cabin = false, at: { x: number; z: number } | null = null): Goal =>
    ({ key, text, sub, progress: progress === null ? null : Math.max(0, Math.min(1, progress)), ready, cabin, at });

  // ----- a fallen star goes before everything: it will not wait -----
  if (state.star) {
    const left = Math.max(0, state.star.life - state.star.age);
    return goal('star', 'A star fell on the lake!', `Catch it before it fades · ${Math.ceil(left)} s`, left / state.star.life, true, false);
  }

  // ----- the first trip -----
  if (p.stats.sold <= 0) {
    const b = state.body;
    const trip = world && world.kind === 'home' ? world.starter.filter((id) => !world.freed.has(id)) : [];
    let spot: { x: number; z: number } | null = null;
    if (trip.length) {
      let x = 0, z = 0;
      for (const id of trip) { x += world!.objects[id].x; z += world!.objects[id].z; }
      spot = { x: x / trip.length, z: z / trip.length };
    }
    const hasFind = p.cargo.some((c) => c.kind === 'find');
    if (used === 0 && p.stats.distance < 22) {
      return goal('skate', 'Skate out onto the lake', touch ? 'Push the stick the way you want to go' : 'W pushes off, A and D steer', null, false, false, spot);
    }
    if (trip.length && used < cap) {
      const unseen = trip.filter((id) => !world!.seen.has(id));
      if (unseen.length === trip.length) {
        return goal('sweep', 'Sweep the snow off the glowing spot', 'Your broom sweeps the snow away as you skate over it', null, false, false, spot);
      }
      // the nearest one that is in view
      let best = trip[0], bestD = Infinity;
      for (const id of trip) {
        const o = world!.objects[id], d = Math.hypot(o.x - b.x, o.z - b.z) + (world!.seen.has(id) ? 0 : 1000);
        if (d < bestD) { bestD = d; best = id; }
      }
      const o = world!.objects[best];
      return goal('dig', 'Something is frozen in the ice: cut it out', touch ? 'Stop next to a dark shape, face it, hold the Tool button' : 'Stop next to a dark shape, face it, hold E',
        (world!.starter.length - trip.length) / Math.max(1, world!.starter.length), false, false, { x: o.x, z: o.z });
    }
    if (used === 0) return goal('cut', 'Cut a block out of the ice', touch ? 'Stop, then hold the Tool button' : 'Stop, then hold E');
    if (used < Math.min(3, cap) && !hasFind) return goal('fill', 'Cut a few more blocks', 'Dark shapes under the ice are worth more than blocks', used / Math.min(3, cap));
    return goal('haul', 'Haul your load to the cabin and sell it', 'Follow the house on the compass', null, true, true);
  }

  if (used >= cap) return goal('full', 'Sled full: haul it to the cabin', '', null, true, true);

  // ----- the next tool, a lake that has opened, then what lies in the middle -----
  if (p.tool < 4) {
    const next = TOOLS[p.tool + 1];
    if (p.coins >= next.cost) return goal('buy' + p.tool, `The ${next.name.toLowerCase()} is waiting at the cabin`, 'You can afford it', null, true, true);
  }
  if (!state.guest) {
    for (const id of LAKE_IDS) {
      const L = LAKES[id];
      if (id === 'home' || p.tool < L.unlockTool || p.visited.includes(id)) continue;
      return goal('lake-' + id, `A new lake is open: ${L.name}`, 'Travel there from the cabin', null, true, true);
    }
  }
  if (p.tool < 4) {
    const next = TOOLS[p.tool + 1];
    return goal('save' + p.tool, `Save up for the ${next.name.toLowerCase()}`, `${coins(p.coins)} of ${coins(next.cost)}`, p.coins / next.cost);
  }
  const C = (world?.def ?? LAKES.home).centre, total = world ? world.hull.length : C.locks;
  if (state.hullFreed < total) {
    return goal('ship', `Free ${C.name}`, state.hullFreed > 0 ? `Cut away the ancient ice ${C.around}` : `Skate to the middle and cut the ancient ice ${C.around}`, state.hullFreed / total, false, false, null);
  }
  return null;
}
