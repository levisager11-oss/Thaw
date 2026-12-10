// What to do next, in one line. The first steps teach the game; after that it names the next tool,
// and at the end the ship. Read off the state, so it is right after loading a save too.
import { SHIP, SLEDS, TOOLS } from './config';
import type { GameState } from './types';

export interface Goal {
  key: string;             // changes when the goal does
  text: string;
  sub: string;             // a second, smaller line ('' for none)
  progress: number | null; // 0 to 1, or null for no bar
  ready: boolean;          // something is waiting for the player right now
  cabin: boolean;          // the cabin is where to go
}

const coins = (n: number) => Math.floor(n).toLocaleString('en-US');

export function currentGoal(state: GameState, touch = false): Goal | null {
  if (state.mode !== 'play' || state.lake.finished) return null;
  const p = state.player;
  let used = 0;
  for (const c of p.cargo) used += c.slots;
  const cap = SLEDS[Math.min(p.sled, SLEDS.length - 1)].value;
  const goal = (key: string, text: string, sub = '', progress: number | null = null, ready = false, cabin = false): Goal =>
    ({ key, text, sub, progress: progress === null ? null : Math.max(0, Math.min(1, progress)), ready, cabin });

  // ----- a fallen star goes before everything: it will not wait -----
  if (state.star) {
    const left = Math.max(0, state.star.life - state.star.age);
    return goal('star', 'A star fell on the lake!', `Catch it before it fades · ${Math.ceil(left)} s`, left / state.star.life, true, false);
  }

  // ----- the first minutes -----
  if (p.stats.sold <= 0 && p.totalEarned <= 0) {
    if (p.stats.blocks <= 0 && used === 0) {
      if (p.stats.distance < 22) return goal('skate', 'Skate out onto the lake', touch ? 'Steer with the stick on the left' : 'W pushes off, A and D steer');
      return goal('cut', 'Cut a block out of the ice', touch ? 'Stop, then hold the Tool button' : 'Stop, then hold E');
    }
    if (used < cap) return goal('fill', 'Fill your sled', 'Dark shapes under the ice are worth more than blocks', used / cap);
    return goal('haul', 'Haul your sled to the cabin', 'Follow the house on the compass', null, true, true);
  }

  if (used >= cap) return goal('full', 'Sled full: haul it to the cabin', '', null, true, true);

  // ----- the next tool, then the ship -----
  if (p.tool < 4) {
    const next = TOOLS[p.tool + 1];
    if (p.coins >= next.cost) return goal('buy' + p.tool, `The ${next.name.toLowerCase()} is waiting at the cabin`, 'You can afford it', null, true, true);
    return goal('save' + p.tool, `Save up for the ${next.name.toLowerCase()}`, `${coins(p.coins)} of ${coins(next.cost)}`, p.coins / next.cost);
  }
  if (state.hullFreed < SHIP.locks) {
    return goal('ship', 'Free the Marigold', state.hullFreed > 0 ? 'Cut away the ancient ice around her hull' : 'Skate to the ship and cut the ancient ice around her hull', state.hullFreed / SHIP.locks);
  }
  return null;
}
