// All numbers of the game in one place: the lake, tools, upgrades, finds, automation.
// Units are metres and seconds; the ice surface is y = 0 and the ship lies at the origin.

export const LAKE_R = 420;            // radius of the lake
export const WORLD = 864;             // side of the square the grids cover (a little more than 2 * LAKE_R)
export const CELL = 3;                // side of one ice cell (a block is cut per cell)
export const GRID = WORLD / CELL;     // 288 cells per side
export const SNOW_N = 512;            // snow mask texels per side
export const SNOW_SAVE_N = 256;       // snow mask resolution kept in the save
export const REFREEZE_S = 75;         // open water freezes over again after this long
export const MAX_PLAYERS = 4;
export const DAY_LENGTH_S = 540;      // one day and night
export const SAVE_KEY = 'thaw-save-v1';
export const SETTINGS_KEY = 'thaw-settings-v1';

/** The buyer's cabin on the south shore, and where a new game starts. */
export const SHORE = { x: 0, z: LAKE_R - 6, sellR: 20 };
export const SPAWN = { x: 6, z: LAKE_R - 34 };

/** Outer radius of each depth zone, from the ship outwards: zone 5 is the deepest ice. */
export const ZONE_R = [0, LAKE_R, 335, 250, 165, 82] as const; // index = zone, value = outer radius
export const ZONE_NAMES = ['', 'Shore ice', 'Grey ice', 'Blue ice', 'Black ice', 'Ancient ice'] as const;
/** What one block of ice is worth, by zone (index 1 to 5). */
export const BLOCK_VALUE = [0, 3, 9, 28, 85, 260] as const;

export interface ToolDef {
  id: string; name: string; blurb: string; cost: number;
  reach: number;      // deepest zone/object depth it can cut
  time: number;       // seconds per cut
  size: number;       // cells per side cut at once (1, 2 or 3)
  moving: boolean;    // can cut while skating
}
export const TOOLS: ToolDef[] = [
  { id: 'pick', name: 'Ice pick', blurb: 'Chips out one block at a time. Shore ice only.', cost: 0, reach: 1, time: 1.7, size: 1, moving: false },
  { id: 'saw', name: 'Hand saw', blurb: 'Clean cuts, down into grey ice.', cost: 140, reach: 2, time: 1.25, size: 1, moving: false },
  { id: 'auger', name: 'Ice auger', blurb: 'Drills deep into blue ice, fast.', cost: 1800, reach: 3, time: 0.9, size: 1, moving: false },
  { id: 'chainsaw', name: 'Chainsaw', blurb: 'Cuts 2×2 blocks while you skate. Reaches black ice.', cost: 16000, reach: 4, time: 0.8, size: 2, moving: true },
  { id: 'drill', name: 'Hot-water drill', blurb: 'Melts through ancient ice. The only way to the ship.', cost: 150000, reach: 5, time: 0.7, size: 2, moving: true },
  { id: 'rig', name: 'Cutting rig', blurb: 'A 3×3 frame of blades. Nothing stays frozen.', cost: 480000, reach: 5, time: 0.55, size: 3, moving: true },
];

export interface LevelDef { name: string; cost: number; value: number; blurb: string }
/** Skates: value = top speed in m/s. */
export const SKATES: LevelDef[] = [
  { name: 'Pond skates', cost: 0, value: 13, blurb: 'They do the job.' },
  { name: 'Racing blades', cost: 220, value: 16, blurb: 'Faster, and tricks pay more.' },
  { name: 'Carbon blades', cost: 2400, value: 19.5, blurb: 'Hold a carve at speed.' },
  { name: 'Speed skates', cost: 19000, value: 23, blurb: 'Cross the lake in half a minute.' },
  { name: 'Aurora blades', cost: 150000, value: 27, blurb: 'Leave the night sky behind you.' },
];
/** Sled: value = slots. A block takes one slot, finds take 1 to 4. */
export const SLEDS: LevelDef[] = [
  { name: 'Toboggan', cost: 0, value: 6, blurb: 'Room for six blocks.' },
  { name: 'Wooden sled', cost: 90, value: 10, blurb: 'Ten slots.' },
  { name: 'Freight sled', cost: 1100, value: 16, blurb: 'Sixteen slots.' },
  { name: 'Double runner', cost: 8500, value: 26, blurb: 'Twenty-six slots.' },
  { name: 'Ice train', cost: 70000, value: 40, blurb: 'Forty slots.' },
  { name: 'Lake barge', cost: 380000, value: 64, blurb: 'Sixty-four slots.' },
];
/** Broom: value = radius swept clear around the skater, in metres. */
export const BROOMS: LevelDef[] = [
  { name: 'Straw broom', cost: 0, value: 2.6, blurb: 'Sweeps a narrow path.' },
  { name: 'Push broom', cost: 110, value: 3.8, blurb: 'A wider path.' },
  { name: 'Snow plough', cost: 1300, value: 5.4, blurb: 'Clears a lane.' },
  { name: 'Leaf blower', cost: 10000, value: 7.6, blurb: 'Snow just leaves.' },
  { name: 'Jet sweeper', cost: 85000, value: 10.5, blurb: 'A road of clear ice behind you.' },
];

export type UpgradeKind = 'tool' | 'skates' | 'sled' | 'broom';
export type StationKind = 'crew' | 'machine' | 'lamp';

export interface StationDef {
  id: StationKind; name: string; blurb: string;
  baseCost: number; costMul: number; max: number;
  radius: number;      // metres it works in
  minTool: number;     // tool index needed before the buyer sells it
}
export const STATIONS: Record<StationKind, StationDef> = {
  crew: { id: 'crew', name: 'Harvest crew', blurb: 'Cuts blocks around its camp and hauls them to the buyer for you.', baseCost: 600, costMul: 2.4, max: 8, radius: 22, minTool: 1 },
  machine: { id: 'machine', name: 'Cutting machine', blurb: 'Cuts deep and frees finds into a pile. Skate past to collect it.', baseCost: 6000, costMul: 2.3, max: 6, radius: 18, minTool: 2 },
  lamp: { id: 'lamp', name: 'Heat lamp', blurb: 'Melts snow around it. Next to the ship, it thaws the hull.', baseCost: 2500, costMul: 1.7, max: 10, radius: 26, minTool: 2 },
};
export const stationCost = (kind: StationKind, owned: number) =>
  Math.round(STATIONS[kind].baseCost * Math.pow(STATIONS[kind].costMul, owned) / 10) * 10;

/**
 * Things frozen in the ice. depth = which zone they lie in, and the tool reach needed to free them.
 * lake: which lake they are frozen in (none = the great lake); see lakes.ts.
 */
export interface FindDef { id: string; name: string; depth: number; value: number; slots: number; size: number; count: number; lake?: 'tarn' | 'bay' }
export const FINDS: FindDef[] = [
  { id: 'fish', name: 'Frozen pike', depth: 1, value: 14, slots: 1, size: 1.1, count: 90 },
  { id: 'boot', name: 'Lost boot', depth: 1, value: 9, slots: 1, size: 0.6, count: 50 },
  { id: 'bottle', name: 'Message in a bottle', depth: 1, value: 22, slots: 1, size: 0.6, count: 40 },
  { id: 'lantern', name: 'Storm lantern', depth: 1, value: 30, slots: 1, size: 0.8, count: 34 },
  { id: 'bike', name: 'Bicycle', depth: 2, value: 110, slots: 2, size: 1.9, count: 52 },
  { id: 'oldsled', name: 'Racing sled', depth: 2, value: 85, slots: 2, size: 1.7, count: 40 },
  { id: 'anchor', name: 'Anchor', depth: 2, value: 150, slots: 2, size: 1.6, count: 34 },
  { id: 'milkcan', name: 'Milk churn', depth: 2, value: 70, slots: 1, size: 1.0, count: 40 },
  { id: 'chest', name: 'Sea chest', depth: 3, value: 520, slots: 2, size: 1.4, count: 46 },
  { id: 'boat', name: 'Rowing boat', depth: 3, value: 380, slots: 4, size: 4.2, count: 30 },
  { id: 'piano', name: 'Upright piano', depth: 3, value: 640, slots: 3, size: 2.0, count: 20 },
  { id: 'statue', name: 'Stone statue', depth: 3, value: 760, slots: 3, size: 2.4, count: 18 },
  { id: 'car', name: 'Motor car', depth: 4, value: 2600, slots: 4, size: 4.4, count: 26 },
  { id: 'bell', name: 'Church bell', depth: 4, value: 3400, slots: 3, size: 2.0, count: 16 },
  { id: 'cannon', name: 'Ship’s cannon', depth: 4, value: 2100, slots: 3, size: 2.6, count: 22 },
  { id: 'figurehead', name: 'Figurehead', depth: 5, value: 14000, slots: 3, size: 2.6, count: 6 },
  { id: 'compass', name: 'Brass compass', depth: 5, value: 8000, slots: 1, size: 0.9, count: 12 },
  { id: 'seedcrate', name: 'Sealed crate', depth: 5, value: 10500, slots: 2, size: 1.5, count: 14 },
  // The six pages of the ship's log, one per step of the story (see story.ts). Not sold; picked up at once.
  // Every lake has six pages of its own story; they are all this kind of find.
  { id: 'logpage', name: 'Page of a ship’s log', depth: 0, value: 0, slots: 0, size: 0.7, count: 6 },
  // High Tarn, the mountain lake: climbing gear and the mail plane that came down on it.
  { id: 'axe', name: 'Old ice axe', depth: 2, value: 60, slots: 1, size: 0.9, count: 30, lake: 'tarn' },
  { id: 'crampons', name: 'Crampons', depth: 2, value: 45, slots: 1, size: 0.55, count: 34, lake: 'tarn' },
  { id: 'thermos', name: 'Dented flask', depth: 2, value: 38, slots: 1, size: 0.5, count: 30, lake: 'tarn' },
  { id: 'rope', name: 'Coil of rope', depth: 3, value: 330, slots: 1, size: 0.8, count: 24, lake: 'tarn' },
  { id: 'rucksack', name: 'Frozen rucksack', depth: 3, value: 480, slots: 2, size: 0.9, count: 20, lake: 'tarn' },
  { id: 'skis', name: 'Wooden skis', depth: 3, value: 560, slots: 2, size: 2.0, count: 16, lake: 'tarn' },
  { id: 'propeller', name: 'Propeller', depth: 4, value: 2900, slots: 3, size: 2.3, count: 10, lake: 'tarn' },
  { id: 'mailbag', name: 'Sack of airmail', depth: 4, value: 2300, slots: 2, size: 1.1, count: 14, lake: 'tarn' },
  { id: 'altimeter', name: 'Brass altimeter', depth: 5, value: 9500, slots: 1, size: 0.6, count: 8, lake: 'tarn' },
  // Whalebone Bay, the northern sea bay: the bones of old whales and what is left of the whalers' ships.
  { id: 'netfloat', name: 'Glass net float', depth: 1, value: 18, slots: 1, size: 0.5, count: 60, lake: 'bay' },
  { id: 'vertebra', name: 'Whale vertebra', depth: 1, value: 26, slots: 1, size: 0.8, count: 50, lake: 'bay' },
  { id: 'barrel', name: 'Oil barrel', depth: 2, value: 80, slots: 2, size: 1.1, count: 40, lake: 'bay' },
  { id: 'porthole', name: 'Brass porthole', depth: 2, value: 130, slots: 1, size: 0.8, count: 34, lake: 'bay' },
  { id: 'rib', name: 'Whale rib', depth: 2, value: 105, slots: 2, size: 2.6, count: 30, lake: 'bay' },
  { id: 'harpoon', name: 'Old harpoon', depth: 3, value: 460, slots: 2, size: 2.2, count: 26, lake: 'bay' },
  { id: 'helm', name: 'Ship’s wheel', depth: 3, value: 640, slots: 2, size: 1.6, count: 20, lake: 'bay' },
  { id: 'skull', name: 'Whale skull', depth: 4, value: 3200, slots: 4, size: 3.6, count: 12, lake: 'bay' },
  { id: 'scrimshaw', name: 'Carved whale tooth', depth: 4, value: 2200, slots: 1, size: 0.5, count: 16, lake: 'bay' },
  { id: 'tusk', name: 'Narwhal tusk', depth: 5, value: 11000, slots: 2, size: 2.4, count: 10, lake: 'bay' },
];
export const FIND_BY_ID: Record<string, FindDef> = Object.fromEntries(FINDS.map((f) => [f.id, f]));
/** The zone each of the six log pages lies in. */
export const LOG_PAGE_ZONES = [1, 2, 3, 3, 4, 5];

/** The ship. Its hull is held by "locks" of ancient ice around it; cutting them all frees it. */
export const SHIP = { length: 62, beam: 14, heading: 0.55, locks: 56, lockValue: 900, lampThawS: 34 };

/** Skating feel. */
export const SKATE = {
  accel: 15, brake: 20, glide: 0.22,       // glide: speed lost per second by itself (fraction)
  turnRate: 2.5, turnRateFast: 1.45,       // rad/s when slow / at top speed
  grip: 7.5, driftGrip: 1.15,              // how fast sideways slip dies
  jumpV: 6.6, gravity: 19,
  cutSpeed: 6.5,                           // fastest a moving tool still cuts
  sledDrag: 0.004,                         // top speed lost per used slot (fraction)
};

/** Coins for tricks, before the flow multiplier. */
export const TRICKS = {
  driftPerM: 0.35, spin180: 4, air: 3, gap: 6, carve: 1.2,
  flowMax: 5, flowDecay: 0.22,
};

/**
 * Falling stars: at night one lands on the lake now and then and waits a while to be caught.
 * blocks: its prize, in blocks of the deepest ice the player's tool cuts.
 */
export const STAR = { firstS: 30, everyS: 95, spreadS: 50, fallS: 2.2, lifeS: 60, nearM: 85, farM: 170, reachM: 4.5, blocks: 30 };

/** Automation. */
export const AUTO = {
  crewBlockS: 9,          // one crew cuts a block every this many seconds
  crewHaulShare: 0.6,     // crews sell at this share of the buyer's price
  machineCutS: 3.2,       // a machine cuts a cell every this many seconds
  pileMax: 40,            // slots a machine's pile holds before it stops
  offlineMaxS: 2 * 3600,  // crews keep earning this long while the game is closed
  offlineShare: 0.5,
};

export const QUALITY = ['low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITY)[number];
