// The buyer's orders: three things the buyer wants at a time. Delivering them pays a bonus on top of the
// normal price. Orders belong to the player (not the lake), so a guest fills their own on a friend's lake.
import { BLOCK_VALUE, FINDS, FIND_BY_ID, ZONE_NAMES } from './config';
import type { CargoItem, Order } from './types';

export const ORDER_SLOTS = 3;
const FIND_BONUS = 1.25;   // a find on order pays this much of its value again
const BLOCK_BONUS = 0.75;  // and a block this much

/** A price a person would write on a tag: two leading digits, the rest zeros. */
export function nicePrice(v: number): number {
  if (!(v > 0)) return 0;
  if (v < 20) return Math.round(v);
  const p = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / p) * p;
}

export function orderName(o: Order): string {
  if (o.kind === 'block') return o.zone >= 5 ? 'Ancient ice' : ZONE_NAMES[o.zone] ?? 'Ice';
  return FIND_BY_ID[o.id]?.name ?? 'A find';
}

/** Whether a thing on the sled is what the order asks for. */
export function orderWants(o: Order, c: CargoItem): boolean {
  return o.kind === 'block' ? c.kind === 'block' && c.zone === o.zone : c.kind === 'find' && c.id === o.id;
}

export interface OrderWorld {
  /** The deepest zone the player's tool cuts. */
  reach: number;
  /** The shallowest ice this lake has (1 unless it is a deep lake). */
  minZone?: number;
  /** Slots on the player's sled. */
  sled: number;
  /** How many finds of this kind the player can still get hold of (in the ice, on the sled, in piles). */
  left(findId: string): number;
}

/** A new order that fits what the player can reach and is not already asked for, or null if there is none. */
export function makeOrder(w: OrderWorld, taken: readonly Order[], rnd: () => number = Math.random): Order | null {
  const reach = Math.max(1, Math.min(5, w.reach | 0));
  const hasBlocks = taken.some((o) => o.kind === 'block');
  const pick = (near: boolean) => FINDS.filter((f) => f.id !== 'logpage' && f.depth <= reach && (!near || f.depth >= reach - 1)
    && !taken.some((o) => o.kind === 'find' && o.id === f.id) && w.left(f.id) >= 1);
  let finds = pick(true);
  if (!finds.length) finds = pick(false);

  if (!finds.length || (!hasBlocks && rnd() < 0.34)) {
    if (hasBlocks) return null;
    const zone = Math.max(w.minZone ?? 1, reach > 1 && rnd() < 0.3 ? reach - 1 : reach);
    if (zone > reach) return null;
    const loads = 1 + Math.floor(rnd() * 3) * 0.5;                    // one, one and a half or two sled loads
    const need = Math.max(6, Math.round((w.sled * loads) / 2) * 2);
    return { kind: 'block', id: 'ice', zone, need, have: 0, reward: nicePrice(need * BLOCK_VALUE[zone] * BLOCK_BONUS) };
  }

  // the deepest finds the tool reaches are asked for twice as often
  let total = 0;
  for (const f of finds) total += f.depth === reach ? 2 : 1;
  let r = rnd() * total, def = finds[finds.length - 1];
  for (const f of finds) { r -= f.depth === reach ? 2 : 1; if (r < 0) { def = f; break; } }
  const most = def.depth === 1 ? 3 : def.depth === 5 ? 1 : 2;
  const need = Math.max(1, Math.min(most, w.left(def.id), 1 + Math.floor(rnd() * most)));
  return { kind: 'find', id: def.id, zone: def.depth, need, have: 0, reward: nicePrice(need * def.value * FIND_BONUS) };
}

/**
 * Count a sold sled load towards the orders. Returns the orders that are now complete
 * (they stay in the list with have = need until the caller replaces them).
 */
export function deliver(orders: Order[], cargo: readonly CargoItem[]): Order[] {
  const done: Order[] = [];
  for (const c of cargo) {
    for (const o of orders) {
      if (o.have >= o.need || !orderWants(o, c)) continue;
      o.have++;
      if (o.have >= o.need) done.push(o);
      break;
    }
  }
  return done;
}
