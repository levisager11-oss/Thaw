// Everything Thaw tells Toki (playtoki.app): achievements, high scores, moments for the stats,
// and the co-op room, so players can invite their Toki friends. Toki adds `window.toki` to games
// it hosts; everywhere else every call here does nothing.
import { BOARD_COMBO, BOARD_TIME } from './core/achievements';
import { FINDS, TOOLS } from './core/config';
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
    if (done.has('a:' + id)) return;
    done.add('a:' + id);
    toki()?.achievement?.(id);
  };
  const moment = (name: string) => {
    if (done.has('e:' + name)) return;
    done.add('e:' + name);
    toki()?.event?.(name);
  };

  /** What can be read off the state: also right after loading a save. */
  const check = () => {
    const p = state.player, lake = state.lake;
    if (p.stats.blocks > 0) { unlock('first-block'); moment('first-block'); }
    if (p.stats.finds > 0) unlock('first-find');
    if (p.stats.sold > 0) { unlock('first-sale'); moment('first-sale'); }
    for (let i = 1; i < TOOLS.length; i++) if (p.tool >= i) unlock('tool-' + TOOLS[i].id);
    if (p.stats.swept >= 0.1) unlock('swept-10');
    if (p.stats.swept >= 0.5) unlock('swept-50');
    if (p.stats.orders > 0) unlock('first-order');
    if (p.stats.stars > 0) unlock('star');
    if (FINDS.every((f) => f.id === 'logpage' || p.found[f.id] > 0)) unlock('all-finds');
    if (state.guest) return; // the rest is about the player's own lake
    if (lake.pages.length >= 6) unlock('all-pages');
    if (lake.stations.some((s) => s.kind === 'crew')) unlock('first-crew');
    if (lake.stations.length >= 5) unlock('five-stations');
    if (lake.hull.length > 0) unlock('first-lock');
    if (lake.finished) unlock('ship-free');
  };

  for (const type of ['blockLoaded', 'findFreed', 'findSeen', 'bought', 'page', 'pileCollected', 'saved', 'orderDone', 'starCaught'] as const) {
    off.push(bus.on(type, check));
  }
  off.push(bus.on('bought', (e) => {
    if (e.kind === 'tool' && e.level > 0 && TOOLS[e.level]) moment('tool-' + TOOLS[e.level].id);
  }));
  off.push(bus.on('stationPlaced', (e) => {
    if (e.station.kind === 'crew') { unlock('first-crew'); moment('first-crew'); }
    check();
  }));
  off.push(bus.on('hull', (e) => {
    if (e.freed > 0) { unlock('first-lock'); moment('hull-started'); }
  }));
  off.push(bus.on('splash', () => unlock('fell-in')));
  off.push(bus.on('flow', (e) => { if (e.level >= 5) unlock('flow-5'); }));
  off.push(bus.on('driftEnd', (e) => { if (e.metres >= 60) unlock('long-drift'); }));
  off.push(bus.on('land', (e) => { if (e.clean && Math.abs(e.spin) >= Math.PI * 2 - 0.35) unlock('spin-360'); }));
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
    if (e.stage >= 3) { unlock('ship-free'); moment('ship-free'); }
    if (e.stage < 5 || ended) return;
    ended = true;
    const total = Math.floor(state.player.totalEarned);
    if (total > 0) toki()?.score?.(total);
    // Only the lake's own player gets a time: a guest's lake was somebody else's work.
    if (!state.guest && state.lake.finishS > 0) toki()?.score?.(Math.round(state.lake.finishS * 1000), BOARD_TIME);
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
