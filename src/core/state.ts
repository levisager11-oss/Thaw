// Starting, saving and loading a game. The save is one small JSON string in localStorage
// (Toki copies localStorage to the player's account by itself).
import { BROOMS, FIND_BY_ID, SAVE_KEY, SETTINGS_KEY, SHIP, SKATES, SLEDS, SPAWN, TOOLS } from './config';
import type { StationKind } from './config';
import type { CargoItem, GameState, LakeSave, Order, PlayerBody, PlayerSave, Settings, Station, Stats } from './types';
import { World } from './world';

const KINDS: StationKind[] = ['crew', 'machine', 'lamp'];

/** localStorage, or nothing where it is not allowed (private mode, tests without one). */
function store(): Storage | null {
  try { return (globalThis as any).localStorage ?? null; } catch { return null; }
}

// ---------- settings ----------
export function defaultSettings(): Settings {
  return { quality: 'auto', master: 0.8, sfx: 0.9, music: 0.6, invertSteer: false, camShake: true, name: '' };
}

export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = store()?.getItem(SETTINGS_KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return d;
    return {
      quality: s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' ? s.quality : 'auto',
      master: num(s.master, d.master, 0, 1), sfx: num(s.sfx, d.sfx, 0, 1), music: num(s.music, d.music, 0, 1),
      invertSteer: s.invertSteer === true,
      camShake: s.camShake !== false,
      name: typeof s.name === 'string' ? s.name.slice(0, 24) : '',
    };
  } catch { return d; }
}

export function saveSettings(s: Settings): void {
  try { store()?.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage full or off: play on */ }
}

// ---------- a fresh game ----------
export function newBody(): PlayerBody {
  return {
    x: SPAWN.x, z: SPAWN.z, y: 0, vx: 0, vz: 0, vy: 0,
    heading: 0, speed: 0, slip: 0, lean: 0,
    airborne: false, spin: 0, drifting: false, driftM: 0,
    cutting: false, cutProgress: 0, cutCell: -1,
    flow: 0, stride: 0, inWaterT: 0,
  };
}

const newStats = (): Stats => ({ blocks: 0, finds: 0, swept: 0, tricks: 0, bestCombo: 0, distance: 0, airtime: 0, sold: 0, orders: 0, stars: 0 });

function newPlayer(): PlayerSave {
  return {
    coins: 0, totalEarned: 0, tool: 0, skates: 0, sled: 0, broom: 0, cargo: [],
    inventory: { crew: 0, machine: 0, lamp: 0 }, orders: [], found: {}, stats: newStats(),
  };
}

function newLake(seed: number): LakeSave {
  return {
    seed, freed: [], hull: [], stations: [], stationsBought: { crew: 0, machine: 0, lamp: 0 },
    pages: [], time: 0.08, finished: false, playS: 0, finishS: 0,
  };
}

function makeState(player: PlayerSave, lake: LakeSave, settings: Settings, body: PlayerBody): GameState {
  return {
    player, lake, body,
    sled: sledBehind(body),
    remotes: new Map(),
    settings,
    mode: 'intro', paused: false,
    zone: 1, nearShore: false, recording: false, guest: false,
    hullFreed: lake.hull.length,
    star: null,
  };
}

/** Where the sled rests behind a standing skater. */
function sledBehind(b: PlayerBody): { x: number; z: number; heading: number } {
  return { x: b.x - Math.sin(b.heading) * 3.4, z: b.z + Math.cos(b.heading) * 3.4, heading: b.heading };
}

export function newGame(settings: Settings, seed?: number): { state: GameState; world: World } {
  const s = (seed ?? Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  const world = new World(s);
  const state = makeState(newPlayer(), newLake(world.seed), settings, newBody());
  state.zone = world.zoneAt(state.body.x, state.body.z) || 1;
  return { state, world };
}

// ---------- saving ----------
interface Stored {
  v: 1; t: number; player: PlayerSave; lake: LakeSave; cut: string; snow: string; pos: [number, number, number];
}

function round2(n: number): number { return Math.round(n * 100) / 100; }

export function saveGame(state: GameState, world: World): void {
  const ls = store();
  if (!ls) return;
  try {
    if (state.guest) {
      // On a friend's lake only what the player carries is theirs: coins, tools, stats. Their own lake stays as it was.
      const raw = ls.getItem(SAVE_KEY);
      const old = raw ? safeParse(raw) : null;
      if (old && typeof old === 'object' && old.lake) {
        // the cargo was cut on the friend's lake; it is kept, a block is a block
        old.player = state.player; old.t = Date.now();
        ls.setItem(SAVE_KEY, JSON.stringify(old));
      } else {
        // no lake of their own yet: start one, so nothing earned as a guest is lost
        const fresh = new World(Math.floor(Math.random() * 0x7fffffff));
        const b = newBody();
        const out: Stored = {
          v: 1, t: Date.now(), player: state.player, lake: newLake(fresh.seed),
          cut: fresh.packCut(), snow: fresh.packSnow(), pos: [b.x, b.z, b.heading],
        };
        ls.setItem(SAVE_KEY, JSON.stringify(out));
      }
      return;
    }
    const lake: LakeSave = {
      ...state.lake,
      freed: [...world.freed],
      time: round2(state.lake.time), playS: Math.round(state.lake.playS), finishS: Math.round(state.lake.finishS),
      stations: state.lake.stations.map((s) => ({ ...s, x: round2(s.x), z: round2(s.z), timer: round2(s.timer), earned: Math.round(s.earned) })),
    };
    const b = state.body;
    const out: Stored = {
      v: 1, t: Date.now(),
      player: { ...state.player, stats: { ...state.player.stats, distance: Math.round(state.player.stats.distance), airtime: round2(state.player.stats.airtime), swept: Math.round(state.player.stats.swept * 10000) / 10000 } },
      lake, cut: world.packCut(), snow: world.packSnow(),
      pos: [round2(b.x), round2(b.z), round2(b.heading)],
    };
    ls.setItem(SAVE_KEY, JSON.stringify(out));
  } catch (err) {
    console.warn('[save] could not save', err);
  }
}

export function clearSave(): void {
  try { store()?.removeItem(SAVE_KEY); } catch { /* nothing to clear */ }
}

// ---------- loading ----------
function safeParse(raw: string): any { try { return JSON.parse(raw); } catch { return null; } }

function num(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
const int = (v: unknown, fallback: number, min: number, max: number) => Math.round(num(v, fallback, min, max));

function readCargo(list: unknown, max: number): CargoItem[] {
  if (!Array.isArray(list)) return [];
  const out: CargoItem[] = [];
  for (const c of list.slice(0, max)) {
    if (!c || typeof c !== 'object') continue;
    const kind = c.kind === 'find' ? 'find' : 'block';
    const id = typeof c.id === 'string' ? c.id.slice(0, 24) : 'ice';
    if (kind === 'find' && !FIND_BY_ID[id]) continue;
    out.push({ kind, id, value: int(c.value, 0, 0, 1e7), slots: int(c.slots, 1, 0, 8), zone: int(c.zone, 1, 1, 5) });
  }
  return out;
}

function readCounts(v: any, max: number): Record<StationKind, number> {
  const out = { crew: 0, machine: 0, lamp: 0 } as Record<StationKind, number>;
  for (const k of KINDS) out[k] = int(v?.[k], 0, 0, max);
  return out;
}

function readIds(list: unknown, max: number): number[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<number>();
  for (const v of list) if (Number.isInteger(v) && v >= 0 && v < max) seen.add(v);
  return [...seen];
}

function readOrders(list: unknown): Order[] {
  if (!Array.isArray(list)) return [];
  const out: Order[] = [];
  for (const o of list.slice(0, 3)) {
    if (!o || typeof o !== 'object') continue;
    const kind = o.kind === 'block' ? 'block' : 'find';
    const id = kind === 'block' ? 'ice' : typeof o.id === 'string' ? o.id : '';
    if (kind === 'find' && (!FIND_BY_ID[id] || id === 'logpage')) continue;
    const need = int(o.need, 1, 1, 500);
    out.push({ kind, id, zone: int(o.zone, 1, 1, 5), need, have: int(o.have, 0, 0, need), reward: int(o.reward, 0, 0, 1e8) });
  }
  return out;
}

function readFound(v: any): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const id of Object.keys(FIND_BY_ID)) {
    const n = int(v[id], 0, 0, 1e6);
    if (n > 0 && id !== 'logpage') out[id] = n;
  }
  return out;
}

function readPlayer(p: any): PlayerSave {
  const st = p?.stats ?? {};
  return {
    coins: int(p?.coins, 0, 0, 1e12), totalEarned: int(p?.totalEarned, 0, 0, 1e13),
    tool: int(p?.tool, 0, 0, TOOLS.length - 1), skates: int(p?.skates, 0, 0, SKATES.length - 1),
    sled: int(p?.sled, 0, 0, SLEDS.length - 1), broom: int(p?.broom, 0, 0, BROOMS.length - 1),
    cargo: readCargo(p?.cargo, 80),
    inventory: readCounts(p?.inventory, 20),
    orders: readOrders(p?.orders),
    found: readFound(p?.found),
    stats: {
      blocks: int(st.blocks, 0, 0, 1e9), finds: int(st.finds, 0, 0, 1e9), swept: num(st.swept, 0, 0, 1),
      tricks: int(st.tricks, 0, 0, 1e9), bestCombo: int(st.bestCombo, 0, 0, 1e6), distance: num(st.distance, 0, 0, 1e12),
      airtime: num(st.airtime, 0, 0, 1e9), sold: int(st.sold, 0, 0, 1e13), orders: int(st.orders, 0, 0, 1e9), stars: int(st.stars, 0, 0, 1e9),
    },
  };
}

function readStations(list: unknown): Station[] {
  if (!Array.isArray(list)) return [];
  const out: Station[] = [];
  const ids = new Set<number>();
  for (const s of list.slice(0, 40)) {
    if (!s || typeof s !== 'object' || !KINDS.includes(s.kind)) continue;
    const id = int(s.id, -1, 0, 0x7fffffff);
    if (id < 0 || ids.has(id) || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    ids.add(id);
    out.push({ id, kind: s.kind, x: s.x, z: s.z, pile: readCargo(s.pile, 80), timer: num(s.timer, 0, 0, 1e4), earned: num(s.earned, 0, 0, 1e13) });
  }
  return out;
}

/** A lake as it came from a save or from a friend: every number checked. */
export function readLake(l: any, world: World): LakeSave {
  return {
    seed: world.seed,
    freed: readIds(l?.freed, world.objects.length),
    hull: readIds(l?.hull, SHIP.locks),
    stations: readStations(l?.stations),
    stationsBought: readCounts(l?.stationsBought, 20),
    pages: readIds(l?.pages, 6),
    time: num(l?.time, 0.08, 0, 1) % 1,
    finished: l?.finished === true,
    playS: num(l?.playS, 0, 0, 1e9),
    finishS: num(l?.finishS, 0, 0, 1e9),
  };
}

/** Put a saved (or sent) lake into a world: freed finds, hull, cuts, snow, in that order. */
export function applyLake(world: World, lake: LakeSave, cut: unknown, snow: unknown): void {
  world.setFreed(lake.freed);
  world.setHull(lake.hull);
  if (typeof cut === 'string') world.unpackCut(cut);
  if (typeof snow === 'string') world.unpackSnow(snow);
  if (lake.finished) world.openAll();
}

export function loadGame(settings: Settings): { state: GameState; world: World; awayS: number } | null {
  const ls = store();
  let raw: string | null = null;
  try { raw = ls?.getItem(SAVE_KEY) ?? null; } catch { return null; }
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || s.v !== 1 || !s.lake || !Number.isFinite(s.lake.seed)) throw new Error('not a Thaw save');
    const world = new World(s.lake.seed);
    const lake = readLake(s.lake, world);
    applyLake(world, lake, s.cut, s.snow);
    const player = readPlayer(s.player);
    const body = newBody();
    if (Array.isArray(s.pos) && world.inLake(num(s.pos[0], NaN), num(s.pos[1], NaN), 2) && !world.isWater(s.pos[0], s.pos[1])) {
      body.x = s.pos[0]; body.z = s.pos[1]; body.heading = num(s.pos[2], 0, -1e3, 1e3);
    }
    const state = makeState(player, lake, settings, body);
    state.zone = world.zoneAt(body.x, body.z) || 1;
    state.player.stats.swept = world.sweptShare();
    if (lake.finished) state.mode = 'spring';
    const awayS = Math.max(0, (Date.now() - num(s.t, Date.now())) / 1000);
    return { state, world, awayS };
  } catch (err) {
    console.warn('[save] could not read the save; starting fresh', err);
    try { ls?.setItem(SAVE_KEY + '-broken', raw); } catch { /* no room for the copy */ }
    return null;
  }
}
