// A throwaway page to look at the interface without the game: a fake GameAPI and a painted background.
// Open /src/ui/dev/index.html?mode=play&panel=shop&bg=night&touch=1&demo=popups (every part is optional).
import { SHIP, SLEDS, STATIONS, TOOLS, stationCost, type StationKind, type UpgradeKind, BROOMS, SKATES } from '../../core/config';
import { createBus } from '../../core/events';
import { currentGoal } from '../../core/goals';
import { LAKES, type LakeId } from '../../core/lakes';
import type { CargoItem, GameAPI, GameState, NetAPI, Station } from '../../core/types';
import { createUI } from '../ui';

const q = new URLSearchParams(location.search);
const mode = (q.get('mode') ?? 'play') as GameState['mode'];
document.body.className = q.get('bg') === 'night' ? 'night' : 'day';

const bus = createBus();
const block = (zone: number): CargoItem => ({ kind: 'block', id: 'ice', value: 9, slots: 1, zone });
const stations: Station[] = [
  { id: 1, kind: 'crew', x: -80, z: 300, pile: [], timer: 0, earned: 500 },
  { id: 2, kind: 'machine', x: 120, z: 180, pile: [], timer: 0, earned: 0 },
  { id: 3, kind: 'lamp', x: 30, z: 40, pile: [], timer: 0, earned: 0 },
  { id: 4, kind: 'lamp', x: -30, z: -40, pile: [], timer: 0, earned: 0 },
];
const rich = q.get('rich') !== '0';
const state: GameState = {
  player: {
    coins: rich ? 48230 : 12, totalEarned: rich ? 310000 : 0, tool: rich ? 3 : 0, skates: rich ? 2 : 0, sled: rich ? 2 : 0, broom: rich ? 1 : 0,
    cargo: rich ? [block(2), block(2), block(3), block(3), block(3), { kind: 'find', id: 'bike', value: 110, slots: 2, zone: 2 }, block(3), block(3), block(3)] : [block(1), block(1)],
    inventory: { crew: rich ? 1 : 0, machine: 0, lamp: rich ? 2 : 0 },
    orders: rich
      ? [{ kind: 'find', id: 'chest', zone: 3, need: 2, have: 1, reward: 1300 }, { kind: 'block', id: 'ice', zone: 3, need: 24, have: 9, reward: 500 }, { kind: 'find', id: 'bike', zone: 2, need: 1, have: 0, reward: 140 }]
      : [{ kind: 'find', id: 'fish', zone: 1, need: 2, have: 0, reward: 35 }, { kind: 'block', id: 'ice', zone: 1, need: 6, have: 0, reward: 14 }, { kind: 'find', id: 'lantern', zone: 1, need: 1, have: 0, reward: 38 }],
    found: rich ? { fish: 41, boot: 12, bottle: 9, lantern: 7, bike: 5, oldsled: 3, anchor: 2, milkcan: 6, chest: 1, piano: 1 } : {},
    stats: { blocks: 4210, finds: 318, swept: 0.37, tricks: 902, bestCombo: 7, distance: rich ? 81000 : Number(q.get('dist') ?? 0), airtime: 400, sold: rich ? 300000 : 0, orders: rich ? 12 : 0, stars: 0 },
    visited: rich ? ['home', 'tarn'] : ['home'],
  },
  lake: { kind: (q.get('lake') ?? 'home') as LakeId, leftT: 0, seed: 7, freed: [], hull: [], stations: rich ? stations : [], stationsBought: { crew: 2, machine: 1, lamp: 4 }, pages: rich ? [0, 1, 3] : [], time: q.get('bg') === 'night' ? 0.7 : 0.18, finished: mode === 'spring', playS: rich ? 9240 : 0, finishS: 0 },
  body: { x: 60, z: 250, y: 0, vx: 0, vz: 0, vy: 0, heading: 2.4, speed: 14.2, slip: 0, lean: 0, airborne: false, spin: 0, drifting: false, driftM: 0, cutting: q.get('cut') === '1', cutProgress: 0.62, cutCell: -1, flow: rich ? 3.4 : 0, stride: 0, inWaterT: 0 },
  sled: { x: 60, z: 254, heading: 2.4 },
  remotes: new Map(),
  settings: { quality: 'auto', master: 0.8, sfx: 0.9, music: 0.6, invertSteer: false, camShake: true, batterySaver: false, name: 'Levi' },
  mode, paused: false, zone: 3, nearShore: q.get('shore') === '1', recording: false, guest: false, hullFreed: rich ? 12 : 0,
  star: q.get('star') === '1' ? { x: 150, z: 120, age: 12, life: 70 } : null,
  gust: null, creak: 0,
};
if (q.get('coop') === '1') {
  state.remotes.set('p2', { id: 'p2', name: 'Ada', color: 0xff8a7a, x: -120, z: 90, y: 0, heading: 0, speed: 0, lean: 0, cutting: false, drifting: false, cargo: 0, tool: 1, rx: 0, rz: 0, rh: 0 });
  state.remotes.set('p3', { id: 'p3', name: 'Grace Hopper', color: 0x9dff8a, x: 200, z: -150, y: 0, heading: 0, speed: 0, lean: 0, cutting: false, drifting: false, cargo: 0, tool: 1, rx: 0, rz: 0, rh: 0 });
}

const net = {
  status: q.get('coop') === '1' ? 'open' : 'off', code: q.get('coop') === '1' ? 'K7QXM' : null, id: 'me1', isHost: true,
  peers: q.get('coop') === '1' ? [{ id: 'p2', name: 'Ada' }, { id: 'p3', name: 'Grace Hopper' }] : [],
  host: () => new Promise<string>((ok) => setTimeout(() => { Object.assign(net, { status: 'open', code: 'K7QXM' }); bus.emit('net', { status: 'open', code: 'K7QXM' }); ok('K7QXM'); }, 700)),
  join: () => new Promise<void>((_, no) => setTimeout(() => no(Object.assign(new Error('x'), { code: 'no_room' })), 700)),
  leave: () => { Object.assign(net, { status: 'off', code: null, peers: [] }); bus.emit('net', { status: 'off' }); },
  send: () => {}, onMessage: () => {},
} as unknown as NetAPI;

const levels = { tool: TOOLS, skates: SKATES, sled: SLEDS, broom: BROOMS };
const finds: { x: number; z: number; depth: number; wanted: boolean }[] = [];
for (let i = 0; i < 90; i++) { const a = i * 2.399, r = 60 + ((i * 53) % 340); finds.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, depth: r > 335 ? 1 : r > 250 ? 2 : r > 165 ? 3 : r > 82 ? 4 : 5, wanted: i % 11 === 3 }); }

const game: GameAPI = {
  state, bus, net,
  input: { steer: 0, throttle: 0, drift: false, action: false, jumpQueued: false, targetHeading: null },
  touch: { stickActive: false, stickX: 0, stickY: 0, drift: false, action: false, jumpQueued: false },
  audio: { unlock() {}, setVolumes() {}, frame() {}, setTrack() {}, setSample() {} },
  nextCost: (k: UpgradeKind) => levels[k][state.player[k] + 1]?.cost ?? null,
  buy(k) { const c = this.nextCost(k); if (c === null || c > state.player.coins) return false; state.player.coins -= c; state.player[k]++; bus.emit('bought', { kind: k, level: state.player[k] }); return true; },
  stationCost: (k: StationKind) => (state.lake.stationsBought[k] >= STATIONS[k].max ? null : stationCost(k, state.lake.stationsBought[k])),
  buyStation(k) { const c = this.stationCost(k); if (c === null || c > state.player.coins) return false; state.player.coins -= c; state.lake.stationsBought[k]++; state.player.inventory[k]++; bus.emit('bought', { kind: k, level: 0 }); return true; },
  placeStation(k) { if (state.player.inventory[k] <= 0) return false; state.player.inventory[k]--; const s: Station = { id: Date.now(), kind: k, x: state.body.x, z: state.body.z, pile: [], timer: 0, earned: 0 }; state.lake.stations.push(s); bus.emit('stationPlaced', { station: s }); return true; },
  setPaused(p) { state.paused = p; },
  startGame() { state.mode = 'play'; },
  skipFinale() { state.mode = 'spring'; bus.emit('finale', { stage: 5 }); },
  resetSave() { state.mode = 'intro'; state.player.totalEarned = 0; state.lake.playS = 0; },
  setSetting(k, v) { state.settings[k] = v; },
  setRecording(on) { state.recording = on; },
  mapInfo: () => ({ finds, stations: state.lake.stations }),
  sweptShare: () => 0.127,
  project: (x, _y, z) => ({ x: innerWidth / 2 + x * 4, y: innerHeight * 0.6 + z * 4, visible: true }),
  offlineEarned: q.get('offline') === '1' ? 18420 : 0,
  mapExtra: () => ({ springs: [], leads: [] }),
  lakeDef: () => LAKES[state.lake.kind],
  lakeOpen: (id: LakeId) => state.player.tool >= LAKES[id].unlockTool,
  travelBlock: (id: LakeId) => (state.lake.kind === id ? 'You are here' : state.player.tool >= LAKES[id].unlockTool ? (state.nearShore ? null : 'Set off from the cabin') : 'Opens later'),
  travel: (id: LakeId) => { state.lake.kind = id; bus.emit('lake', { id, first: true }); return true; },
  guidePoint: () => null,
  goal: (touch: boolean) => currentGoal(state, touch),
};

const ui = createUI(game, document.getElementById('ui')!);
(window as unknown as { game: GameAPI }).game = game;

let last = performance.now();
const spin = q.get('still') !== '1';
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (spin && state.mode === 'play' && !state.paused) { state.body.heading += dt * 0.25; state.lake.time = (state.lake.time + dt * 0.01) % 1; }
  ui.frame(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ---- canned moments ----
const demo = q.get('demo') ?? '';
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
if (q.get('touch') === '1') later(50, () => window.dispatchEvent(new Event('touchstart')));
if (demo.includes('popups')) later(300, () => {
  bus.emit('trick', { name: 'Drift 34 m', coins: 48, combo: 3 });
  bus.emit('trick', { name: '360', coins: 120, combo: 4 });
  bus.emit('coins', { amount: 210, reason: 'crew', x: -40, z: -20 });
  bus.emit('findFreed', { objectId: 1, type: 'bike', by: 'me1' });
  bus.emit('findFreed', { objectId: 2, type: 'car', by: 'me1' });
  bus.emit('toast', { text: 'Harvest crew set up', kind: 'good' });
  bus.emit('tooDeep', { need: 4 });
  bus.emit('zone', { zone: 3 });
});
if (demo.includes('sell')) later(300, () => bus.emit('sell', { total: 3480, blocks: 14, finds: 3, bonus: 1300 }));
if (demo.includes('full')) later(300, () => bus.emit('sledFull', {}));
if (demo.includes('page')) later(300, () => bus.emit('page', { page: 3 }));
if (demo.includes('story')) later(200, () => { state.mode = 'finale'; bus.emit('finale', { stage: 0 }); bus.emit('finale', { stage: 4 }); });
if (demo.includes('stats')) later(200, () => { state.mode = 'finale'; bus.emit('finale', { stage: 4 }); later(100, () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))); });
if (demo.includes('rec')) later(200, () => { state.recording = true; document.getElementById('rec-dot')?.classList.add('on'); });
const panel = q.get('panel');
if (panel) later(250, () => {
  const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  if (panel === 'shop') { state.nearShore = true; later(60, () => key('e')); }
  else if (panel === 'map') key('m');
  else {
    key('Escape');
    const labels: Record<string, string> = { settings: 'Settings', journal: 'Journal', lakes: 'Lakes', coop: 'Play together', howto: 'How to play', reset: 'Start over' };
    if (labels[panel]) later(80, () => {
      for (const b of document.querySelectorAll<HTMLButtonElement>('.plank')) if (b.querySelector('.plank-label')?.textContent === labels[panel]) b.click();
    });
  }
});
void SHIP;
