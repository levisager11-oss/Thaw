// Things that pop up and go by themselves: coin numbers, tricks, toasts, finds, the sell tally.
import { FIND_BY_ID, STATIONS, TOOLS } from '../core/config';
import type { Ctx } from './ctx';
import { h, icon } from './dom';
import { fmt } from './format';

export function createPopups(ctx: Ctx) {
  const { game } = ctx;
  const bus = game.bus;

  const floats = h('div', 'floats');
  const tricks = h('div', 'tricks');
  const toasts = h('div', 'toasts');
  const finds = h('div', 'finds');
  const sellTotal = h('span', 'sell-total', '0');
  const sellSub = h('div', 'sell-sub');
  const sell = h('div', 'sell hidden', h('div', 'sell-label', 'Sold'), h('div', 'sell-row', icon('coin'), sellTotal), sellSub);
  const el = h('div', 'popups', floats, tricks, h('div', 'notes', toasts, finds), sell);

  const after = (ms: number, fn: () => void) => window.setTimeout(fn, ms);
  const last: Record<string, number> = {};
  /** True when this kind of message was shown less than `ms` ago. */
  const tooSoon = (key: string, ms: number) => {
    const now = performance.now();
    if (now - (last[key] ?? -1e9) < ms) return true;
    last[key] = now;
    return false;
  };

  function toast(text: string, kind: 'info' | 'good' | 'warn' = 'info'): void {
    while (toasts.children.length >= 3) toasts.firstElementChild!.remove();
    const t = h('div', 'toast ' + kind, text);
    toasts.append(t);
    after(3200, () => t.classList.add('out'));
    after(3700, () => t.remove());
  }

  function float(text: string, x: number, y: number, cls = ''): void {
    if (floats.children.length >= 14) floats.firstElementChild!.remove();
    const f = h('div', 'float ' + cls, text);
    f.style.left = `${Math.round(x)}px`; f.style.top = `${Math.round(y)}px`;
    floats.append(f);
    after(1300, () => f.remove());
  }

  function trick(name: string, coins: number, combo: number): void {
    while (tricks.children.length >= 3) tricks.firstElementChild!.remove();
    const t = h('div', 'trick' + (combo >= 4 ? ' hot' : ''),
      h('span', 'trick-name', name),
      coins > 0 ? h('span', 'trick-coins', '+' + fmt(coins)) : null,
      combo > 1 ? h('span', 'trick-combo', '×' + combo) : null);
    tricks.append(t);
    after(1500, () => t.classList.add('out'));
    after(1850, () => t.remove());
  }

  function findCard(type: string, who: string | null): void {
    const def = FIND_BY_ID[type];
    if (!def) return;
    while (finds.children.length >= 3) finds.firstElementChild!.remove();
    const big = def.depth >= 4;
    const card = h('div', 'find-card' + (big ? ' big' : '') + ' d' + def.depth,
      h('div', 'find-gem', icon('find')),
      h('div', 'find-body',
        h('div', 'find-kicker', who ? `${who} freed` : big ? 'A rare find' : 'Freed from the ice'),
        h('div', 'find-name', def.name),
        h('div', 'find-value', icon('coin'), h('span', null, fmt(def.value)))));
    finds.append(card);
    after(big ? 4200 : 2600, () => card.classList.add('out'));
    after(big ? 4700 : 3100, () => card.remove());
  }

  // the sell tally counts up in frame()
  let sellTarget = 0, sellShown = 0, sellT = 0, sellText = -1;

  const offs: (() => void)[] = [];
  offs.push(bus.on('coins', (e) => {
    if (e.amount <= 0) return;
    if (e.reason === 'sell' || e.reason === 'trick') return; // they have their own pop-ups
    if (e.reason === 'offline') return;                       // the welcome-back card says it
    if (e.reason === 'gift') { toast(`+${fmt(e.amount)} coins`, 'good'); return; }
    if (e.x === undefined || e.z === undefined) return;
    const p = game.project(e.x, 2.2, e.z);
    if (p.visible) float('+' + fmt(e.amount), p.x, p.y, 'crew');
  }));
  offs.push(bus.on('trick', (e) => trick(e.name, e.coins, e.combo)));
  offs.push(bus.on('sledFull', () => { if (!tooSoon('full', 2600)) toast('Sled full. Haul it to the cabin.', 'warn'); }));
  offs.push(bus.on('tooDeep', (e) => {
    if (tooSoon('deep', 2600)) return;
    const t = TOOLS[Math.max(0, Math.min(TOOLS.length - 1, e.need))];
    toast(`Too deep: needs the ${t.name}`, 'warn');
  }));
  offs.push(bus.on('findFreed', (e) => {
    if (e.type === 'logpage') return; // the page card shows it
    if (e.by === 'crew' || e.by === 'machine') return;
    if (ctx.isMe(e.by)) findCard(e.type, null);
    else { const r = game.state.remotes.get(e.by); if (r && !tooSoon('peerfind', 1500)) findCard(e.type, r.name || 'A friend'); }
  }));
  offs.push(bus.on('findSeen', (e) => {
    const def = FIND_BY_ID[e.type];
    if (!def || tooSoon('seen', 7000)) return;
    toast(e.type === 'logpage' ? 'Something small and pale under the ice…' : `Spotted in the ice: ${def.name.toLowerCase()}`);
  }));
  offs.push(bus.on('sell', (e) => {
    sellTarget = e.total; sellShown = 0; sellT = 3.6; sellText = -1;
    const parts: string[] = [];
    if (e.blocks > 0) parts.push(`${fmt(e.blocks)} ${e.blocks === 1 ? 'block' : 'blocks'}`);
    if (e.finds > 0) parts.push(`${fmt(e.finds)} ${e.finds === 1 ? 'find' : 'finds'}`);
    sellSub.textContent = parts.join(' · ');
    sell.classList.remove('hidden', 'out');
    void sell.offsetWidth;
    sell.classList.add('in');
  }));
  offs.push(bus.on('toast', (e) => toast(e.text, e.kind)));
  offs.push(bus.on('stationPlaced', (e) => { if (!tooSoon('placed', 400)) toast(`${STATIONS[e.station.kind].name} set up`, 'good'); }));
  offs.push(bus.on('pileCollected', (e) => toast(`Collected ${e.items} from the pile`, 'good')));
  offs.push(bus.on('peer', (e) => toast(e.joined ? `${e.name || 'A friend'} joined the lake` : `${e.name || 'A friend'} left the lake`)));

  function frame(dt: number): void {
    if (sellT > 0) {
      sellT -= dt;
      if (sellShown < sellTarget) sellShown = Math.min(sellTarget, sellShown + Math.max(1, sellTarget) * dt * 1.4);
      const v = Math.round(sellShown);
      if (v !== sellText) { sellText = v; sellTotal.textContent = '+' + fmt(v); }
      if (sellT <= 0.4) sell.classList.add('out');
      if (sellT <= 0) { sell.classList.add('hidden'); sell.classList.remove('in', 'out'); }
    }
  }

  return { el, frame, toast, float, dispose() { offs.forEach((f) => f()); } };
}
