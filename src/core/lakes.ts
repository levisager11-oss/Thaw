// The lakes: the great lake with the Marigold, and two more that open as the player's tools get better.
// Every lake is made from a seed like the first one; what differs is written down here: its size,
// how deep its ice is, what is frozen in it, what lies in the middle, what makes it dangerous.
import { FINDS, LAKE_R, LOG_PAGE_ZONES, REFREEZE_S, SHIP, SHORE, SPAWN, ZONE_R, type FindDef } from './config';

export type LakeId = 'home' | 'tarn' | 'bay';
export const LAKE_IDS: LakeId[] = ['home', 'tarn', 'bay'];

/** The big thing frozen in the middle of a lake, held by locks of ancient ice. */
export interface CentreDef {
  model: 'ship' | 'plane' | 'whale';
  name: string;          // in sentences: 'the Marigold'
  label: string;         // on the HUD: 'Hull'
  around: string;        // 'around her hull'
  length: number; beam: number; heading: number;
  locks: number; lockValue: number;
  sunk: number;          // where the model sits in winter (y, under the ice)
  afloat: number;        // and where it ends up in spring
  lampThawS: number;     // seconds a heat lamp next to it needs per lock
}

export interface LakeDef {
  id: LakeId;
  name: string;
  where: string;          // the cabin's kicker
  blurb: string;          // one line in the cabin's list of lakes
  arrive: string;         // the card on arrival: what is different here
  r: number;              // radius of the ice
  zoneR: readonly number[]; // outer radius of each depth zone (index 1 to 5)
  minZone: number;        // the shallowest ice there is
  shore: { x: number; z: number; sellR: number };
  spawn: { x: number; z: number };
  centre: CentreDef;
  pageZones: number[];    // the zone each of the six pages lies in
  pagesName: string;      // 'the ship’s log'
  unlockTool: number;     // the tool that opens the lake (index into TOOLS)
  blockMul: number;       // a block here is worth this share of the usual price
  cutMul: number;         // tools cut this much faster (< 1) or slower
  refreezeS: number;      // open water freezes over after this long
  bare: number;           // how much of the ice the wind keeps bare: 1 as on the great lake
  polar: boolean;         // long nights
  danger: 'none' | 'gusts' | 'leads';
}

export const LAKES: Record<LakeId, LakeDef> = {
  home: {
    id: 'home', name: 'The great lake', where: 'South shore',
    blurb: 'Where it all began. The Marigold waits in the middle.',
    arrive: 'Home again. The Marigold is still waiting in the middle.',
    r: LAKE_R, zoneR: ZONE_R, minZone: 1, shore: SHORE, spawn: SPAWN,
    centre: { model: 'ship', name: 'the Marigold', label: 'Hull', around: 'around her hull', length: SHIP.length, beam: SHIP.beam, heading: SHIP.heading, locks: SHIP.locks, lockValue: SHIP.lockValue, sunk: -15.5, afloat: 0, lampThawS: SHIP.lampThawS },
    pageZones: LOG_PAGE_ZONES, pagesName: 'the ship’s log',
    unlockTool: 0, blockMul: 1, cutMul: 1, refreezeS: REFREEZE_S, bare: 1, polar: false, danger: 'none',
  },
  tarn: {
    id: 'tarn', name: 'High Tarn', where: 'Below the pass',
    blurb: 'A small, deep mountain lake of clear blue ice. A mail plane came down on it.',
    arrive: 'Small and deep: the shore ice here is already grey ice. Watch for gusts off the peaks, and keep moving on the dark thin ice over the springs.',
    r: 236, zoneR: [0, 236, 236, 182, 124, 64], minZone: 2,
    shore: { x: 0, z: 230, sellR: 20 }, spawn: { x: 6, z: 202 },
    centre: { model: 'plane', name: 'the Wren', label: 'Plane', around: 'around her wings and floats', length: 15, beam: 19, heading: 2.2, locks: 32, lockValue: 1500, sunk: -4.6, afloat: 0, lampThawS: 30 },
    pageZones: [2, 3, 3, 4, 4, 5], pagesName: 'the pilot’s notebook',
    unlockTool: 1, blockMul: 1, cutMul: 1, refreezeS: REFREEZE_S, bare: 1.7, polar: false, danger: 'gusts',
  },
  bay: {
    id: 'bay', name: 'Whalebone Bay', where: 'The old whaling station',
    blurb: 'A bay of the northern sea: salty ice, long nights, whale bones and wrecks.',
    arrive: 'Salty ice is soft: it cuts fast, but blocks fetch less. Leads of open water drift across the bay. Jump them or skate round. The nights are long up here.',
    r: LAKE_R, zoneR: [0, LAKE_R, 330, 238, 156, 78], minZone: 1,
    shore: SHORE, spawn: SPAWN,
    centre: { model: 'whale', name: 'the Old Grey', label: 'Whale', around: 'around the old whale', length: 30, beam: 9, heading: -0.45, locks: 44, lockValue: 2100, sunk: -5.2, afloat: -0.3, lampThawS: 32 },
    pageZones: [1, 2, 3, 3, 4, 5], pagesName: 'the harbour master’s book',
    unlockTool: 2, blockMul: 0.8, cutMul: 0.75, refreezeS: 120, bare: 0.8, polar: true, danger: 'leads',
  },
};

export const lakeOf = (id: unknown): LakeDef => LAKES[(typeof id === 'string' && id in LAKES ? id : 'home') as LakeId];
export const isLakeId = (v: unknown): v is LakeId => typeof v === 'string' && (LAKE_IDS as string[]).includes(v);

/** The finds frozen in a lake (not the pages). */
export function findsOf(id: LakeId): FindDef[] {
  return FINDS.filter((f) => f.id !== 'logpage' && (f.lake ?? 'home') === id);
}

/** The lake a kind of find comes from. */
export const findLake = (f: FindDef): LakeId => f.lake ?? 'home';

/**
 * The time of day the sky shows. On a polar lake the sun is up for less than a third of the day:
 * the clock runs on, but the day part of the sky goes by faster and the night slower.
 */
const POLAR_DAY = 0.3;
export function skyTime(def: LakeDef, t: number): number {
  const x = ((t % 1) + 1) % 1;
  if (!def.polar) return x;
  return x < POLAR_DAY ? (x / POLAR_DAY) * 0.5 : 0.5 + ((x - POLAR_DAY) / (1 - POLAR_DAY)) * 0.5;
}
/** The other way round: the clock for a time of the sky. */
export function clockTime(def: LakeDef, sky: number): number {
  const x = ((sky % 1) + 1) % 1;
  if (!def.polar) return x;
  return x < 0.5 ? (x / 0.5) * POLAR_DAY : POLAR_DAY + ((x - 0.5) / 0.5) * (1 - POLAR_DAY);
}
