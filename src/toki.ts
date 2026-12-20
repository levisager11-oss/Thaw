// Everything Thaw tells Toki (playtoki.app): achievements, high scores, moments for the stats,
// and the co-op room, so players can invite their Toki friends. Toki adds `window.toki` to games
// it hosts; everywhere else every call here does nothing.
import { BOARD_CATALOGUE, BOARD_COMBO, BOARD_TIME, BOARD_TIME_BAY, BOARD_TIME_TARN } from './core/achievements';
import { TOOLS } from './core/config';
import { LAKE_IDS, findsOf } from './core/lakes';
import type { Bus, GameState, NetAPI } from './core/types';

interface TokiApi {
  score?(points: number, board?: string): void;
  achievement?(id: string): void;
  event?(name: string): void;
  room?(code: string | null): void;
  onHost?(fn: () => void): void;
  onName?(fn: (name: string) => void): void;
  name?: string | null;
}
const toki = (): TokiApi | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { toki?: TokiApi }).toki);

export interface TokiHooks {
  hostRoom(): Promise<string>;
  joinRoom(code: string): void;
  setName(name: string): void;
}

/** The room code in the game's address (`?room=CODE`), as Toki opens it for an invited friend. */
export function roomFromAddress(search = typeof location === 'undefined' ? '' : location.search): string | null {
  const code = new URLSearchParams(search).get('room');
  return code && /^[A-Za-z0-9_-]{1,32}$/.test(code) ? code.toUpperCase() : null;
}

/** Calls `fn` at most once per `ms`; a call in between is made up for at the end of the wait. */
function throttled(ms: number, fn: () => void): () => void {
  let last = -Infinity, timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    const wait = last + ms - Date.now();
    if (wait <= 0) { last = Date.now(); fn(); return; }
    timer ??= setTimeout(() => { timer = null; last = Date.now(); fn(); }, wait);
  };
}

export function connectToki(
  game: { bus: Bus; state: GameState; net: NetAPI },
  hooks: TokiHooks,
): { dispose(): void } {
  const { bus, state, net } = game;
  const off: (() => void)[] = [];

  // ---------- achievements and moments: each at most once per visit ----------
  const done = new Set<string>();
  const unlock = (id: string) => {
    if (!id || done.has('a:' + id)) return;
    done.add('a:' + id);
    toki()?.achievement?.(id);
  };
  const moment = (name: string) => {
    if (done.has('e:' + name)) return;
    done.add('e:' + name);
    toki()?.event?.(name);
  };

  const HOME_FINDS = findsOf('home');
  const ALL_FINDS = LAKE_IDS.flatMap((id) => findsOf(id));
  let kindsSent = 0;
  const sendKinds = throttled(60_000, () => {
    const n = ALL_FINDS.reduce((k, f) => k + (state.player.found[f.id] > 0 ? 1 : 0), 0);
    if (n > kindsSent) { kindsSent = n; toki()?.score?.(n, BOARD_CATALOGUE); }
  });

  /** What can be read off the state: also right after loading a save. */
  const check = () => {
    const p = state.player, lake = state.lake;
    if (state.mode === 'play') moment('game-start');
    // the first trip, step by step (only a player who has never sold anything is on it)
    if (p.stats.sold <= 0 && !state.guest && state.mode === 'play' && p.stats.distance >= 22) moment('trip-skate');
    if (p.stats.blocks > 0) { unlock('first-block'); moment('first-block'); }
    if (p.stats.finds > 0) unlock('first-find');
    if (p.stats.sold > 0) { unlock('first-sale'); moment('first-sale'); }
    for (let i = 1; i < TOOLS.length; i++) if (p.tool >= i) unlock('tool-' + TOOLS[i].id);
    if (p.stats.swept >= 0.1) unlock('swept-10');
    if (p.stats.swept >= 0.5) unlock('swept-50');
    if (p.stats.orders > 0) unlock('first-order');
    if (p.stats.stars > 0) unlock('star');
    if (HOME_FINDS.every((f) => p.found[f.id] > 0)) unlock('all-finds');
    // the other lakes: being there counts, on a friend's lake too
    if (state.mode === 'play' || state.mode === 'spring') {
      if (lake.kind === 'tarn') { unlock('tarn-open'); moment('tarn-reached'); }
      if (lake.kind === 'bay') { unlock('bay-open'); moment('bay-reached'); }
    }
    if (state.guest) return; // the rest is about the player's own lake
    if (lake.pages.length >= 6) unlock(lake.kind === 'tarn' ? 'tarn-pages' : lake.kind === 'home' ? 'all-pages' : '');
    if (lake.stations.some((s) => s.kind === 'crew')) unlock('first-crew');
    if (lake.stations.length >= 5) unlock('five-stations');
    if (lake.hull.length > 0 && lake.kind === 'home') unlock('first-lock');
    if (lake.finished) unlock(lake.kind === 'home' ? 'ship-free' : lake.kind === 'tarn' ? 'tarn-free' : 'bay-free');
  };

  for (const type of ['blockLoaded', 'findFreed', 'findSeen', 'bought', 'page', 'pileCollected', 'saved', 'orderDone', 'starCaught', 'lake'] as const) {
    off.push(bus.on(type, check));
  }
  off.push(bus.on('findSeen', () => { if (state.player.stats.sold <= 0 && !state.guest) moment('trip-seen'); }));
  off.push(bus.on('findFreed', (e) => {
    if (state.player.stats.sold <= 0 && !state.guest && e.type !== 'logpage' && (e.by === 'me' || e.by === net.id || net.status !== 'open')) moment('trip-find');
    sendKinds();
  }));
  off.push(bus.on('bought', (e) => {
    if (e.kind === 'tool' && e.level > 0 && TOOLS[e.level]) moment('tool-' + TOOLS[e.level].id);
  }));
  off.push(bus.on('stationPlaced', (e) => {
    if (e.station.kind === 'crew') { unlock('first-crew'); moment('first-crew'); }
    check();
  }));
  off.push(bus.on('hull', (e) => {
    if (e.freed > 0 && state.lake.kind === 'home') { unlock('first-lock'); moment('hull-started'); }
  }));
  off.push(bus.on('splash', () => unlock('fell-in')));
  off.push(bus.on('flow', (e) => { if (e.level >= 5) unlock('flow-5'); }));
  off.push(bus.on('driftEnd', (e) => { if (e.metres >= 60) unlock('long-drift'); }));
  off.push(bus.on('land', (e) => {
    if (e.clean && Math.abs(e.spin) >= Math.PI * 2 - 0.35) unlock('spin-360');
    if (e.lead) unlock('bay-lead');
  }));
  off.push(bus.on('trick', (e) => {
    if (/gap/i.test(e.name)) unlock('gap-jump');
    if (/360|540|720|900|1080/.test(e.name)) unlock('spin-360');
    sendCombo();
  }));

  // ---------- high scores ----------
  const sendEarned = throttled(60_000, () => {
    const total = Math.floor(state.player.totalEarned);
    if (total > 0) toki()?.score?.(total);
  });
  let comboSent = 0;
  const sendCombo = throttled(30_000, () => {
    const best = Math.floor(state.player.stats.bestCombo);
    if (best > comboSent) { comboSent = best; toki()?.score?.(best, BOARD_COMBO); }
  });
  off.push(bus.on('sell', () => { check(); sendEarned(); }));

  let ended = false;
  off.push(bus.on('finale', (e) => {
    const kind = state.lake.kind;
    if (e.stage === 0) ended = false;   // another lake can end later in the same visit
    if (e.stage >= 3) {
      if (kind === 'home') { unlock('ship-free'); moment('ship-free'); }
      else { unlock(kind + '-free'); moment(kind + '-free'); }
    }
    if (e.stage < 5 || ended) return;
    ended = true;
    const total = Math.floor(state.player.totalEarned);
    if (total > 0) toki()?.score?.(total);
    // Only the lake's own player gets a time: a guest's lake was somebody else's work.
    const board = kind === 'tarn' ? BOARD_TIME_TARN : kind === 'bay' ? BOARD_TIME_BAY : BOARD_TIME;
    if (!state.guest && state.lake.finishS > 0) toki()?.score?.(Math.round(state.lake.finishS * 1000), board);
    const best = Math.floor(state.player.stats.bestCombo);
    if (best > 0) toki()?.score?.(best, BOARD_COMBO);
  }));

  // ---------- co-op: Toki brings friends into the room ----------
  let roomTold: string | null = null;
  const tellRoom = (code: string | null) => {
    if (code === roomTold) return;
    roomTold = code;
    toki()?.room?.(code);
  };
  const withFriend = () => { unlock('co-op'); moment('coop-joined'); };
  off.push(bus.on('net', (e) => {
    if (e.status === 'open') {
      tellRoom(net.code ?? e.code ?? null);
      if ((e.players ?? 1) >= 2) withFriend();
    } else if (e.status !== 'connecting') tellRoom(null);
  }));
  off.push(bus.on('peer', (e) => { if (e.joined && net.status === 'open') withFriend(); }));

  toki()?.onName?.((name) => { if (name) hooks.setName(name); });
  toki()?.onHost?.(() => {
    if (net.status === 'open' || net.status === 'connecting') return;
    hooks.hostRoom().catch(() => { /* the game says why */ });
  });

  if (net.status === 'open') tellRoom(net.code);
  check();
  const timer = setInterval(check, 5000);

  // An invited friend's game opens with the room in its address.
  const invited = roomFromAddress();
  if (invited) hooks.joinRoom(invited);

  return {
    dispose() {
      clearInterval(timer);
      for (const fn of off) fn();
      tellRoom(null);
    },
  };
}
