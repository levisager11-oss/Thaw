// Things that pop up and go by themselves: coin numbers, tricks, toasts, finds, the sell tally.
import { FIND_BY_ID, STATIONS, TOOLS } from '../core/config';
import { orderName } from '../core/orders';
import type { Ctx } from './ctx';
import { coinToken, h, icon } from './dom';
import { fmt } from './format';
import type { IconName } from './icons';
import { pic } from './pics';

export function createPopups(ctx: Ctx) {
  const { game } = ctx;
  const bus = game.bus;

  const floats = h('div', 'floats');
  const tricks = h('div', 'tricks');
  const toasts = h('div', 'toasts');
  const finds = h('div', 'finds');
  const sellTotal = h('span', 'sell-total', '0');
  const sellSub = h('div', 'sell-sub');
  const sell = h('div', 'sell paper hidden', h('div', 'sell-label', 'Sold'), h('div', 'sell-row', coinToken(), sellTotal), sellSub);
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

  const TOAST_ICON = { info: 'flake', good: 'check', warn: 'alert' } as const;
  function toast(text: string, kind: 'info' | 'good' | 'warn' = 'info', ico?: IconName): void {
    while (toasts.children.length >= 3) toasts.firstElementChild!.remove();
    const t = h('div', 'toast paper ' + kind + (ico === 'star' ? ' starry' : ''), h('span', 'toast-ico', icon(ico ?? TOAST_ICON[kind] ?? 'flake')), h('span', 'toast-text', text));
    toasts.append(t);
    after(3200, () => t.classList.add('out'));
    after(3700, () => t.remove());
  }

  /** A "+28" that pops out where the coins came from and flies up into the coin counter. */
  const pops = h('div', 'coin-pops');
  floats.append(pops);
  function coinPop(amount: number, x: number, y: number, delay = 0): void {
    const target = ctx.root.querySelector('.hud .coin-tok') as HTMLElement | null;
    if (!target) return;
    const r = target.getBoundingClientRect();
    if (!r.width) return;
    const z = Number.parseFloat(getComputedStyle(pops).zoom) || 1;
    const sx = x / z, sy = y / z, dx = (r.left + r.width / 2) / z - sx, dy = (r.top + r.height / 2) / z - sy;
    while (pops.children.length >= 8) pops.firstElementChild!.remove();
    const f = h('div', 'coin-pop', coinToken('sm'), h('span', null, '+' + fmt(amount)));
    f.style.left = `${Math.round(sx)}px`; f.style.top = `${Math.round(sy)}px`;
    pops.append(f);
    const at = (px: number, py: number, s: number) => `translate(-50%,-50%) translate(${px.toFixed(1)}px,${py.toFixed(1)}px) scale(${s})`;
    const anim = f.animate([
      { transform: at(0, 14, 0.4), opacity: 0, offset: 0 },
      { transform: at(0, -6, 1.22), opacity: 1, offset: 0.16 },
      { transform: at(0, -26, 1), opacity: 1, offset: 0.34 },
      { transform: at(dx, dy, 0.5), opacity: 1, offset: 0.92 },
      { transform: at(dx, dy, 0.3), opacity: 0, offset: 1 },
    ], { duration: 1050, delay, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' });
    anim.onfinish = () => f.remove();
  }

  function trick(name: string, coins: number, combo: number): void {
    while (tricks.children.length >= 3) tricks.firstElementChild!.remove();
    const nm = h('span', 'trick-name', name);
    nm.dataset.t = name;
    const t = h('div', 'trick' + (combo >= 4 ? ' hot' : ''),
      h('span', 'trick-word', nm),
      coins > 0 ? h('span', 'trick-coins', coinToken('sm'), h('span', null, '+' + fmt(coins))) : null,
      combo > 1 ? h('span', 'trick-combo', '×' + combo) : null);
    t.style.setProperty('--k', Math.min(1.75, 1 + Math.max(0, combo - 1) * 0.13).toFixed(2));
    tricks.append(t);
    after(1500, () => t.classList.add('out'));
    after(1850, () => t.remove());
  }

  const RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
  function findCard(type: string, who: string | null, fresh = false, wanted = false): void {
    const def = FIND_BY_ID[type];
    if (!def) return;
    while (finds.children.length >= 3) finds.firstElementChild!.remove();
    const big = def.depth >= 4;
    const d = Math.max(1, Math.min(5, def.depth));
    const card = h('div', 'find-card paper' + (big ? ' big' : '') + ' d' + d,
      h('div', 'find-pic', pic('find-' + type)),
      h('div', 'find-body',
        h('div', 'find-kicker', who ? `${who} freed` : wanted ? 'On order' : big ? 'A rare find' : 'Freed from the ice', h('b', null, RARITY[d])),
        h('div', 'find-name', def.name, fresh ? h('i', 'find-new', 'New') : null)),
      h('div', 'find-tag', coinToken('sm'), h('span', null, fmt(def.value))));
    finds.append(card);
    after(big ? 4200 : 2600, () => card.classList.add('out'));
    after(big ? 4700 : 3100, () => card.remove());
  }

  // the sell tally counts up in frame()
  let sellTarget = 0, sellShown = 0, sellT = 0, sellText = -1;

  const offs: (() => void)[] = [];
  offs.push(bus.on('coins', (e) => {
    if (e.amount <= 0 || e.reason === 'offline') return;       // the welcome-back card says it
    if (e.x !== undefined && e.z !== undefined) {
      const q = game.project(e.x, 2.2, e.z);
      if (q.visible) { coinPop(e.amount, q.x, q.y); return; }
    }
    if (e.reason === 'sell') coinPop(e.amount, innerWidth / 2, innerHeight * 0.36, 450);
    else if (e.reason === 'trick') coinPop(e.amount, innerWidth / 2, innerHeight * 0.3, 250);
    else if (e.reason === 'gift') { coinPop(e.amount, innerWidth / 2, innerHeight * 0.45); toast(`+${fmt(e.amount)} coins`, 'good'); }
    else coinPop(e.amount, innerWidth / 2, innerHeight * 0.5);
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
    if (ctx.isMe(e.by)) {
      const p = game.state.player;
      findCard(e.type, null, p.found[e.type] === 1, p.orders.some((o) => o.kind === 'find' && o.id === e.type && o.have < o.need));
    }
    else { const r = game.state.remotes.get(e.by); if (r && !tooSoon('peerfind', 1500)) findCard(e.type, r.name || 'A friend'); }
  }));
  offs.push(bus.on('findSeen', (e) => {
    const def = FIND_BY_ID[e.type];
    if (!def || tooSoon('seen', 7000)) return;
    const wanted = game.state.player.orders.some((o) => o.kind === 'find' && o.id === e.type && o.have < o.need);
    if (e.type === 'logpage') toast('Something small and pale under the ice…');
    else if (wanted) toast(`Spotted: ${def.name.toLowerCase()}. The buyer wants one!`, 'good');
    else toast(`Spotted in the ice: ${def.name.toLowerCase()}`);
  }));
  offs.push(bus.on('sell', (e) => {
    sellTarget = e.total; sellShown = 0; sellT = 3.6; sellText = -1;
    const parts: string[] = [];
    if (e.blocks > 0) parts.push(`${fmt(e.blocks)} ${e.blocks === 1 ? 'block' : 'blocks'}`);
    if (e.finds > 0) parts.push(`${fmt(e.finds)} ${e.finds === 1 ? 'find' : 'finds'}`);
    sellTarget = e.total + e.bonus;
    const orders = e.bonus - (e.welcome ?? 0);
    sellSub.replaceChildren(parts.join(' · '),
      orders > 0 ? h('b', 'sell-bonus', `Order bonus +${fmt(orders)}`) : '',
      e.welcome ? h('b', 'sell-bonus', `Welcome +${fmt(e.welcome)}`) : '');
    sell.classList.remove('hidden', 'out');
    void sell.offsetWidth;
    sell.classList.add('in');
  }));
  offs.push(bus.on('orderDone', (e) => toast(`Order filled: ${orderName(e.order).toLowerCase()} · +${fmt(e.order.reward)}`, 'good')));
  offs.push(bus.on('star', () => toast('A star fell on the lake. Catch it before it fades!', 'good', 'star')));
  offs.push(bus.on('starCaught', (e) => toast(`Star caught · +${fmt(e.coins)}`, 'good', 'star')));
  offs.push(bus.on('starGone', () => toast('The star has faded. There will be another night.', 'info', 'star')));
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

  return { el, frame, toast, coinPop, dispose() { offs.forEach((f) => f()); } };
}
