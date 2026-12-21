// The contracts between the game's parts. Every module (sim, render, ui, audio, net) talks through these.
import type { Quality, StationKind, UpgradeKind } from './config';
import type { Goal } from './goals';
import type { LakeDef, LakeId } from './lakes';

/** What the player wants this frame. Filled by keyboard, mouse, gamepad and the touch controls. */
export interface InputState {
  steer: number;      // -1 (left) to 1 (right)
  throttle: number;   // 1 push, -1 brake, 0 glide
  drift: boolean;     // held
  action: boolean;    // held: use the tool
  jumpQueued: boolean; // set true on press; the sim clears it when it jumps
  /** When set (touch stick, or mouse steering), the skater turns towards this heading (radians, world). */
  targetHeading: number | null;
}

/** What the touch controls report. The UI writes it; core/input.ts merges it into InputState. */
export interface TouchInput {
  stickActive: boolean;
  stickX: number;     // -1 to 1: steer
  stickY: number;     // -1 to 1: up (1) pushes, down (-1) brakes
  drift: boolean; action: boolean;
  jumpQueued: boolean;
}

/** One thing on the sled or in a machine's pile. */
export interface CargoItem { kind: 'block' | 'find'; id: string; value: number; slots: number; zone: number }

/** Something the buyer has asked for (see orders.ts). For blocks `id` is 'ice' and `zone` says which ice. */
export interface Order { kind: 'find' | 'block'; id: string; zone: number; need: number; have: number; reward: number }

export interface Station {
  id: number; kind: StationKind; x: number; z: number;
  pile: CargoItem[];   // machines only
  timer: number;       // seconds since its last piece of work
  earned: number;      // crews: coins brought in so far
}

/** One thing frozen in the ice (made from the seed; `freed` lives in the save). */
export interface FrozenObject {
  id: number; type: string; x: number; z: number;
  depth: number;       // 1 to 5
  depthM: number;      // metres under the surface, for drawing
  rot: number; tilt: number; scale: number;
  page?: number;       // for log pages: 0 to 5
}

export interface Stats {
  blocks: number; finds: number; swept: number; // swept: 0 to 1, share of the lake's snow cleared
  tricks: number; bestCombo: number; distance: number; airtime: number; sold: number;
  orders: number;           // orders of the buyer filled
  stars: number;            // fallen stars caught
}

export interface Settings {
  quality: Quality | 'auto';
  master: number; sfx: number; music: number; // 0 to 1
  invertSteer: boolean;
  camShake: boolean;
  batterySaver: boolean;   // draw at most 30 a second at the lowest quality (drawing only)
  name: string;
}

/** Everything that is saved. Grids are saved packed (see state.ts). */
export interface PlayerSave {
  coins: number; totalEarned: number;
  tool: number; skates: number; sled: number; broom: number;
  cargo: CargoItem[];
  inventory: Record<StationKind, number>; // bought, not placed yet
  orders: Order[];          // what the buyer wants right now
  found: Record<string, number>; // how many of each kind of find the player has taken out of the ice
  stats: Stats;
  visited: LakeId[];        // the lakes the player has skated on
}
export interface LakeSave {
  kind: LakeId;             // which lake (lakes.ts); older saves have none: the great lake
  seed: number;
  freed: number[];          // ids of frozen objects taken out
  hull: number[];           // indices of hull locks cut
  stations: Station[];
  stationsBought: Record<StationKind, number>;
  pages: number[];          // log pages found
  time: number;             // time of day, 0 to 1 (0 = sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight)
  finished: boolean;        // the ship is free: the lake is in spring
  playS: number;            // seconds played on this lake
  finishS: number;          // playS when the ship came free (0 = not yet)
  leftT: number;            // when the player last skated off to another lake (ms since 1970), 0 while here
}

/** The live skater. */
export interface PlayerBody {
  x: number; z: number; y: number;      // y > 0 while in the air
  vx: number; vz: number; vy: number;
  heading: number;                      // radians; 0 looks along -z (north), positive turns right (east)
  speed: number;                        // length of (vx, vz)
  slip: number;                         // sideways speed, signed (for lean, spray and drift)
  lean: number;                         // -1 to 1, for the model
  airborne: boolean; spin: number;      // spin: radians turned in this jump
  drifting: boolean; driftM: number;
  cutting: boolean; cutProgress: number; // 0 to 1
  cutCell: number;                      // grid index being cut, or -1
  flow: number;                         // 0 to TRICKS.flowMax
  stride: number;                       // phase of the skating stride, radians
  inWaterT: number;                     // > 0 for a moment after a splash
}

/** Another player in co-op, as drawn. */
export interface RemotePlayer {
  id: string; name: string; color: number;
  x: number; z: number; y: number; heading: number; speed: number; lean: number;
  cutting: boolean; drifting: boolean; cargo: number; tool: number;
  // where the renderer has it right now (smoothed)
  rx: number; rz: number; rh: number;
}

export interface GameState {
  player: PlayerSave;
  lake: LakeSave;
  body: PlayerBody;
  sled: { x: number; z: number; heading: number };   // the sled towed behind the skater
  remotes: Map<string, RemotePlayer>;
  settings: Settings;
  mode: 'intro' | 'play' | 'finale' | 'spring';
  paused: boolean;
  zone: number;             // depth zone under the skater, 1 to 5
  nearShore: boolean;
  recording: boolean;       // promo mode: no HUD
  guest: boolean;           // playing on a friend's lake
  hullFreed: number;        // count, same as lake.hull.length
  /** A fallen star waiting on the ice (not saved): where, seconds since it appeared, seconds it stays. */
  star: { x: number; z: number; age: number; life: number } | null;
  /** A gust off the mountains (High Tarn): coming (warn) or blowing, from where it blows (radians, like a heading). Not saved. */
  gust: { phase: 'warn' | 'blow'; dir: number; t: number } | null;
  /** 0 to 1: how close the thin ice under a standing skater is to giving way (High Tarn). Not saved. */
  creak: number;
}

/** Everything that happens, for sound, pop-ups and the network. */
export interface GameEvents {
  coins: { amount: number; reason: 'sell' | 'trick' | 'crew' | 'offline' | 'gift' | 'order' | 'star'; x?: number; z?: number };
  trick: { name: string; coins: number; combo: number };
  flow: { level: number };
  jump: {};
  land: { clean: boolean; spin: number; air: number; lead?: boolean };  // lead: flew over an open lead (the bay)
  driftStart: {}; driftEnd: { metres: number };
  splash: {};
  cutStart: { tool: number };
  cutStop: {};
  cutDone: { tool: number; cells: number[]; zone: number; by: string };
  blockLoaded: { zone: number };
  findFreed: { objectId: number; type: string; by: string };
  findSeen: { objectId: number; type: string };          // snow swept off above it for the first time
  page: { page: number };
  sledFull: {};
  tooDeep: { need: number };                              // tool index needed
  sell: { total: number; blocks: number; finds: number; bonus: number; welcome?: number };  // bonus: paid on top (orders, and the welcome)
  orderDone: { order: Order };
  star: { x: number; z: number };                         // one is falling
  starCaught: { coins: number; x: number; z: number };
  starGone: {};
  orders: {};                                             // the list of orders changed
  bought: { kind: UpgradeKind | StationKind; level: number };
  stationPlaced: { station: Station };
  pileCollected: { items: number };
  hull: { freed: number; total: number; lock: number };
  enterShore: {}; leaveShore: {};
  zone: { zone: number };
  dayPhase: { phase: 'dawn' | 'day' | 'dusk' | 'night' };
  crack: { x: number; z: number; big: boolean };          // the lake booms and cracks
  finale: { stage: number };                              // 0 start, 1 cracks, 2 break-up, 3 spring, 4 story, 5 done
  toast: { text: string; kind?: 'info' | 'good' | 'warn' };
  ui: { sound: 'click' | 'open' | 'close' | 'deny' | 'buy' };
  net: { status: 'off' | 'connecting' | 'open' | 'closed' | 'error'; code?: string; players?: number; reason?: string };
  peer: { id: string; name: string; joined: boolean };
  saved: {};
  /** The player arrived on a lake (travel, a friend's lake, or a load). */
  lake: { id: LakeId; first: boolean };
  gust: { phase: 'warn' | 'blow' | 'calm'; dir: number };
  /** Thin ice gave way, or is about to. */
  thin: { phase: 'creak' | 'break' };
}

export interface Bus {
  on<K extends keyof GameEvents>(type: K, fn: (e: GameEvents[K]) => void): () => void;
  emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]): void;
}

/** What the UI may do. Implemented by the game (src/game.ts). */
export interface GameAPI {
  readonly state: GameState;
  readonly bus: Bus;
  readonly input: InputState;
  readonly touch: TouchInput;
  readonly net: NetAPI;
  readonly audio: AudioAPI;
  /** Cost of the next level, or null at the top. */
  nextCost(kind: UpgradeKind): number | null;
  buy(kind: UpgradeKind): boolean;                 // only at the shore
  stationCost(kind: StationKind): number | null;   // null: no more of them
  buyStation(kind: StationKind): boolean;          // only at the shore; goes into the inventory
  placeStation(kind: StationKind): boolean;        // puts one from the inventory where the skater stands
  setPaused(p: boolean): void;
  startGame(): void;                               // the intro is over
  skipFinale(): void;
  resetSave(): void;
  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void;
  setRecording(on: boolean): void;
  /** Where things are on the lake, for the compass and the map. */
  mapInfo(): { finds: { x: number; z: number; depth: number; wanted: boolean }[]; stations: Station[] };
  /** The lake's dangers, for the map: springs of thin ice, and leads where they are now. */
  mapExtra(): { springs: { x: number; z: number; r: number }[]; leads: { ax: number; az: number; bx: number; bz: number; w: number }[] };
  /** The lake the player is on. */
  lakeDef(): LakeDef;
  /** Whether the player's tools have opened a lake (or they have been there). */
  lakeOpen(id: LakeId): boolean;
  /** Why the player cannot travel to a lake right now, or null if they can. */
  travelBlock(id: LakeId): string | null;
  /** Skate off to another lake (from the cabin, or from a lake in spring). */
  travel(id: LakeId): boolean;
  /** Where the first trip wants the player to go next (a point on the ice), or null. */
  guidePoint(): { x: number; z: number } | null;
  /** What to do next (goals.ts), worded for touch or keys. */
  goal(touch: boolean): Goal | null;
  /** Share of the snow swept away, 0 to 1. */
  sweptShare(): number;
  /** Where a point of the world is on screen (CSS pixels), for pop-ups. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  /** Coins the crews earned while the game was closed (0 if none); the UI shows it once. */
  offlineEarned: number;
}

// ---------- sound ----------
export interface AudioAPI {
  /** Call on the first tap or key press: browsers only allow sound after one. */
  unlock(): void;
  setVolumes(master: number, sfx: number, music: number): void;
  /** Called every frame with what the skater does, for the skate and wind sounds. */
  frame(dt: number, s: { speed: number; slip: number; airborne: boolean; cutting: boolean; tool: number; night: number; zone: number; paused: boolean; spring: boolean; lake?: string }): void;
  /** Swap one of the built-in pieces of music for a file (hook for real tracks later). */
  setTrack(name: 'day' | 'night' | 'finale' | 'spring', url: string | null): void;
  /** Swap a built-in sound for a file. */
  setSample(name: string, url: string | null): void;
}

// ---------- co-op ----------
/** Messages the players send each other through the room relay. */
export type NetMsg =
  | { k: 'pos'; x: number; z: number; y: number; h: number; s: number; l: number; f: number; c: number; t: number }
  | { k: 'hi'; name: string; color: number }
  | { k: 'world'; lake: LakeSave; cut: string; snow: string; time: number }
  | { k: 'needWorld' }
  | { k: 'sweep'; p: number[]; w?: number }     // x, z, r triples
  | { k: 'cut'; cells: number[]; reach: number; freed: number[]; by: string; w?: number }
  | { k: 'hull'; lock: number; w?: number }
  | { k: 'station'; s: Station; w?: number }
  | { k: 'trick'; name: string; coins: number }
  | { k: 'finale'; w?: number };
// w: the seed of the lake the change was made on (since 2.0): a change made on the lake the room has just
// left is dropped. Older games send none, and theirs are always taken.

export interface NetAPI {
  readonly status: 'off' | 'connecting' | 'open' | 'closed' | 'error';
  readonly code: string | null;      // the room code
  readonly id: string | null;        // this player's id in the room
  readonly isHost: boolean;
  readonly peers: { id: string; name: string }[];
  host(name: string): Promise<string>;           // opens a room and gives its code
  join(code: string, name: string): Promise<void>;
  leave(): void;
  send(msg: NetMsg, to?: string): void;          // to everyone else, or to one player
  onMessage(fn: (from: string, msg: NetMsg) => void): void;
}
