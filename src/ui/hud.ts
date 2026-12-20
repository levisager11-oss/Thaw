// The heads-up display while skating: coins, sled, tool, flow, compass, zone, hull, friends, build bar.
import { LAKE_R, SLEDS, STATIONS, TOOLS, TRICKS, ZONE_NAMES, type StationKind } from '../core/config';
import { onFirstTrip } from '../core/goals';
import { skyTime } from '../core/lakes';
import { orderName } from '../core/orders';
import type { Ctx } from './ctx';
import { button, coinToken, crystal, h, icon, retrigger, setText, toggle } from './dom';
import { bearing, fmt, relBearing, slotsUsed } from './format';
import { TOOL_ICONS, type IconName } from './icons';

const COMPASS_FOV = (100 * Math.PI) / 180; // shown to each side of straight ahead
const HEX = 'M40 3 77 24 77 68 40 89 3 68 3 24Z';
const DEP_CAP = 16;   // up to this many slots the sled is drawn as little ice blocks, above it as a bar
const STATION_KEYS: StationKind[] = ['crew', 'machine', 'lamp'];

interface Marker { el: HTMLElement; dist: HTMLElement | null; x: number; z: number; on: boolean; shownX: number; edge: boolean; wanted: boolean; wantedShown: boolean; under: boolean }

export function createHud(ctx: Ctx) {
  const { game } = ctx;
  const st = game.state;

  // ----- top left: coins, sled, hull -----
  const coinTok = coinToken();
  const coinNum = h('span', 'coin-num', '0');
  const coins = h('div', 'coins', coinTok, h('span', 'coin-plate', coinNum));
  const sledNum = h('span', 'sled-num', '0/6');
  const cubes = h('div', 'sled-cubes');
  const sledFill = h('div', 'sled-fill');
  const sledBar = h('div', 'sled-bar', sledFill);
  const sled = h('div', 'sled', h('div', 'sled-head', icon('sled'), h('span', 'sled-label', 'Sled'), sledNum), cubes, sledBar);
  const hullFill = h('div', 'hull-fill');
  const hullNum = h('span', 'hull-num');
  const hullLabel = h('span', 'hull-label', 'Hull');
  const hull = h('div', 'hull hidden', h('div', 'hull-ship', hullFill), h('div', 'hull-text', hullLabel, hullNum));
  // the buyer's orders: three tags, shown once the first load is sold
  const orderRows = [0, 1, 2].map(() => {
    const gem = h('i', 'order-gem'), name = h('span', 'order-name'), n = h('span', 'order-n'), pay = h('span', 'order-pay');
    const el = h('div', 'order slab gone', gem, name, n, pay);
    return { el, name, n, pay, sig: '' };
  });
  const orders = h('div', 'orders hidden', h('div', 'orders-head', 'The buyer wants'), ...orderRows.map((r) => r.el));
  const left = h('div', 'hud-left', coins, sled, hull, orders);

  // ----- top right: time, map, menu, friends -----
  const sky = h('div', 'sky');
  sky.innerHTML = '<svg viewBox="0 0 60 36"><path class="sky-arc" d="M6 30A24 24 0 0 1 54 30" fill="none"/><path class="sky-line" d="M2 30h56"/><g class="sky-dot" transform="translate(6 30)"><g class="sun"><circle r="5.2"/><path d="M0-9v3M0 6v3M-9 0h3M6 0h3M-6.400-6.400l2.100 2.100M4.300 4.300l2.100 2.100M6.400-6.400l-2.100 2.100M-4.300 4.300l-2.100 2.100"/></g><path class="moon" d="M1.500-7a7 7 0 1 0 5.800 10.200A5.800 5.800 0 0 1 1.500-7z"/></g></svg>';
  const skyDot = sky.querySelector('.sky-dot') as SVGGElement;
  const mapBtn = button('icon-btn', [icon('map')], () => { ctx.sound('click'); ctx.open('map'); }, 'Map');
  const menuBtn = button('icon-btn', [icon('menu')], () => { ctx.sound('click'); ctx.open('menu', 'main'); }, 'Menu');
  const chips = h('div', 'chips');
  const right = h('div', 'hud-right', h('div', 'hud-right-row', sky, mapBtn, menuBtn), chips);

  // ----- top centre: compass and zone -----
  const ticks = h('div', 'compass-ticks');
  const markers = h('div', 'compass-markers');
  const compass = h('div', 'compass', h('div', 'compass-ribbon', ticks), markers, h('div', 'compass-needle'));
  const zoneName = h('div', 'zone-name');
  const zoneSub = h('div', 'zone-sub');
  const coreSegs = [1, 2, 3, 4, 5].map((n) => h('i', 'l' + n));
  const core = h('div', 'core', ...coreSegs);
  const zone = h('div', 'zone', core, h('div', 'zone-text', zoneName, zoneSub));
  // what to do next: shares its place with the zone name, which covers it for a moment
  const goalTag = h('span', 'goal-tag', 'Next');
  const goalText = h('span', 'goal-text');
  const goalSub = h('span', 'goal-sub');
  const goalFill = h('i', 'goal-fill');
  const goal = h('div', 'goal hidden', goalTag, h('div', 'goal-body', goalText, goalSub), h('div', 'goal-bar', goalFill));
  const under = h('div', 'under', zone, goal);
  const centre = h('div', 'hud-top', compass, under);

  const mk = (cls: string, kid: HTMLElement | string, withDist: boolean): Marker => {
    const dist = withDist ? h('span', 'mk-dist') : null;
    const body = typeof kid === 'string' ? h('span', 'mk-letter', kid) : kid;
    const el = h('div', 'mk ' + cls, cls === 'mk-cabin' || cls === 'mk-ship' ? h('span', 'mk-flag', body) : body, dist);
    el.style.opacity = '0';   // shown by placeMarker once it has a place
    markers.append(el);
    return { el, dist, x: 0, z: 0, on: false, shownX: NaN, edge: false, wanted: false, wantedShown: false, under: false };
  };
  const cardinals = [mk('mk-card', 'N', false), mk('mk-card', 'E', false), mk('mk-card', 'S', false), mk('mk-card', 'W', false)];
  const cabinMk = mk('mk-cabin', icon('cabin'), true);
  const shipMk = mk('mk-ship', icon('ship'), true);
  const starMk = mk('mk-star', h('span', 'mk-flag', icon('star')), true);
  const guideMk = mk('mk-star mk-guide', h('span', 'mk-flag', icon('map')), true);
  const stationMks = [0, 1, 2].map(() => mk('mk-station', h('span', 'mk-dot'), false));
  const findMks = [0, 1, 2].map(() => mk('mk-find', h('span', 'mk-gem'), false));
  cabinMk.on = true;
  shipMk.x = 0; shipMk.z = 0; shipMk.on = true;
  let lakeShown = '';

  // ----- bottom centre: tool, speed, flow -----
  const toolIco = h('div', 'tool-ico');
  const ring = h('div', 'tool-ring');
  ring.innerHTML = `<svg viewBox="0 0 80 92"><defs><linearGradient id="thaw-aur" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7dffb2"/><stop offset="1" stop-color="#b48cff"/></linearGradient></defs><path class="ring-bg" d="${HEX}"/><path class="ring-fg" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" d="${HEX}"/></svg>`;
  const ringFg = ring.querySelector('.ring-fg') as SVGPathElement;
  const toolName = h('div', 'tool-name');
  const flowFill = h('div', 'flow-fill');
  const flowBar = h('div', 'flow-bar', h('div', 'flow-glow'), h('div', 'flow-clip', flowFill, h('i', 'flow-sheen')));
  const flowLabel = h('div', 'flow-label', 'Flow');
  const flow = h('div', 'flow', flowLabel, flowBar);
  const speedNum = h('span', 'speed-num', '0');
  const speed = h('div', 'speed', speedNum, h('span', 'speed-unit', 'km/h'));
  const tool = h('div', 'tool', h('div', 'tool-disc', ring, crystal(toolIco)), h('div', 'tool-side', toolName, speed, flow));

  // ----- build bar and the shore prompt -----
  const build = h('div', 'build hidden');
  const buildBtns = {} as Record<StationKind, { el: HTMLButtonElement; n: HTMLElement; shown: number }>;
  STATION_KEYS.forEach((kind, i) => {
    const n = h('span', 'badge', '0');
    const el = button('build-btn hidden', [icon(kind as IconName), h('span', 'build-name', STATIONS[kind].name), n, h('kbd', 'key', String(i + 1))], () => place(kind), 'Place ' + STATIONS[kind].name);
    buildBtns[kind] = { el, n, shown: -1 };
    build.append(el);
  });
  const prompt = button('shore-prompt hidden', [icon('cabin'), h('span', 'prompt-text', 'Trade'), h('kbd', 'key', 'E')], () => { ctx.sound('open'); ctx.open('shop'); }, 'Trade at the cabin');
  const bottom = h('div', 'hud-bottom', prompt, build);

  const el = h('div', 'hud', left, centre, right, bottom, tool);

  function place(kind: StationKind): void {
    if (st.player.inventory[kind] <= 0) return;
    if (game.placeStation(kind)) ctx.sound('buy'); else ctx.sound('deny');
  }

  // ----- what is on show (so the DOM is only touched on a change) -----
  let coinShown = st.player.coins, coinTarget = coinShown, coinText = -1;
  let sledUsed = -1, sledCap = -1, sledSig = -1, sledCubes = 0, toolShown = -1, ringShown = -1, cutting = false;
  const cubeEls: HTMLElement[] = [], cubeCls: string[] = [];
  let flowShown = -1, multShown = 0, speedShown = -1, hullShown = -1, zoneShown = -1, zoneT = 0, skyShown = -1, night = false;
  let chipsKey = '', compassW = 0, pxPerRad = 1, headingShown = NaN, mapT = 0, distT = 0;
  let promptOn = false, buildOn = false;
  let leftN = 0, leftH = 0;
  let goalKey = '', goalT = 0, goalProg = -1, goalReady = false, cabinCall = false, zoning = false, ordersOn = false, tripOn: boolean | null = null;

  const measure = () => {
    compassW = compass.clientWidth || 320;
    pxPerRad = compassW / 2 / COMPASS_FOV;
    ticks.style.backgroundSize = `${((Math.PI / 12) * pxPerRad * 2).toFixed(2)}px 100%`; // a long tick every 30°, a short one between
    headingShown = NaN;
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
  ro?.observe(compass);
  window.addEventListener('resize', measure);

  const offs: (() => void)[] = [];
  let landT = 0;
  offs.push(game.bus.on('coins', (e) => {
    if (e.amount <= 0 || e.reason === 'offline') return;
    window.clearTimeout(landT);
    landT = window.setTimeout(() => retrigger(coins, 'pulse'), 760);   // when the flying number lands
  }));
  offs.push(game.bus.on('sledFull', () => retrigger(sled, 'flash')));
  offs.push(game.bus.on('zone', () => { zoneT = 3.2; }));
  offs.push(game.bus.on('hull', () => retrigger(hull, 'pulse')));
  offs.push(game.bus.on('blockLoaded', () => retrigger(sled, 'bump')));
  // the other lakes' dangers say so once in a while, never all the time
  let gustTold = 0, creakTold = 0;
  offs.push(game.bus.on('gust', (e) => {
    if (e.phase === 'warn' && performance.now() - gustTold > 60_000) { gustTold = performance.now(); ctx.toast('A gust is coming down off the peaks. Hold on!', 'warn'); }
  }));
  offs.push(game.bus.on('thin', (e) => {
    if (e.phase === 'creak' && performance.now() - creakTold > 20_000) { creakTold = performance.now(); ctx.toast('The thin ice creaks under you. Keep moving!', 'warn'); }
    if (e.phase === 'break') ctx.toast('The thin ice gave way. Do not stand still over a spring.', 'warn');
  }));


  function placeMarker(m: Marker, heading: number, px: number, pz: number, b?: number, leaves = b !== undefined): void {
    if (!m.on) { if (m.shownX === m.shownX) { m.el.style.opacity = '0'; m.shownX = NaN; } return; }
    const rel = relBearing(heading, b ?? bearing(px, pz, m.x, m.z));
    let x = rel * pxPerRad, edge = false;
    const lim = compassW / 2 - 26;
    if (x > lim) { x = lim; edge = true; } else if (x < -lim) { x = -lim; edge = true; }
    if (leaves && edge) { if (m.shownX === m.shownX) { m.el.style.opacity = '0'; m.shownX = NaN; } return; } // letters just leave
    x = Math.round(x * 2) / 2;
    if (x !== m.shownX) {
      if (m.shownX !== m.shownX) m.el.style.opacity = '';
      m.el.style.transform = `translate3d(${x}px,0,0)`; m.shownX = x;
    }
    if (edge !== m.edge) { m.edge = edge; m.el.classList.toggle('edge', edge); }
    if (m.wanted !== m.wantedShown) { m.wantedShown = m.wanted; m.el.classList.toggle('wanted', m.wanted); }
  }

  function frame(dt: number): void {
    const p = st.player, b = st.body;

    // coins count up
    coinTarget = p.coins;
    if (coinShown !== coinTarget) {
      const d = coinTarget - coinShown;
      coinShown = Math.abs(d) < 1 ? coinTarget : coinShown + d * Math.min(1, dt * 9);
    }
    const c = Math.round(coinShown);
    if (c !== coinText) { coinText = c; coinNum.textContent = fmt(c); }

    // sled: little ice blocks in slots, tinted by the zone they were cut in (finds in amber); a bar when it is huge
    const used = slotsUsed(p.cargo), cap = SLEDS[Math.min(p.sled, SLEDS.length - 1)].value;
    let sig = used * 7 + 3;
    for (let i = 0; i < p.cargo.length; i++) { const c = p.cargo[i]; sig = (sig * 31 + (c.kind === 'find' ? 9 : c.zone) * 5 + c.slots) | 0; }
    if (cap !== sledCap) {
      sledCap = cap;
      const asCubes = cap <= DEP_CAP;
      toggle(sled, 'bar', !asCubes);
      sledCubes = asCubes ? cap : 0;
      cubes.replaceChildren(); cubeEls.length = 0; cubeCls.length = 0;
      cubes.style.setProperty('--cols', String(cap <= 8 ? cap : cap <= 12 ? Math.ceil(cap / 2) : 8));
      for (let i = 0; i < sledCubes; i++) { const c = h('i', 'e'); cubeEls.push(c); cubeCls.push('e'); cubes.append(c); }
      sledSig = -1; sledUsed = -1;
    }
    if (used !== sledUsed || sig !== sledSig) {
      const grew = used > sledUsed && sledUsed >= 0;
      sledUsed = used; sledSig = sig;
      sledNum.textContent = `${used}/${cap}`;
      toggle(sled, 'full', used >= cap);
      if (sledCubes) {
        let k = 0;
        for (const c of p.cargo) {
          const cls = c.kind === 'find' ? 'f' : 'z' + Math.max(1, Math.min(5, c.zone | 0));
          for (let n = 0; n < c.slots && k < sledCubes; n++, k++) {
            if (cubeCls[k] !== cls) { cubeEls[k].className = cls + (grew && cubeCls[k] === 'e' ? ' new' : ''); cubeCls[k] = cls; }
          }
        }
        for (; k < sledCubes; k++) if (cubeCls[k] !== 'e') { cubeEls[k].className = 'e'; cubeCls[k] = 'e'; }
      } else {
        sledFill.style.transform = `scaleX(${Math.min(1, used / cap).toFixed(3)})`;
      }
    }

    // the lake: where its cabin is, what lies in the middle
    const L = game.lakeDef();
    if (L.id !== lakeShown) {
      lakeShown = L.id;
      cabinMk.x = L.shore.x; cabinMk.z = L.shore.z;
      hullLabel.textContent = L.centre.label;
      shipMk.el.querySelector('.mk-flag')?.replaceChildren(icon(L.centre.model === 'plane' ? 'plane' : L.centre.model === 'whale' ? 'whale' : 'ship'));
      hullShown = -1; headingShown = NaN;
    }
    // hull
    if (st.hullFreed !== hullShown) {
      hullShown = st.hullFreed;
      const locks = L.centre.locks;
      toggle(hull, 'hidden', hullShown <= 0);
      hullFill.style.transform = `scaleX(${Math.min(1, hullShown / locks).toFixed(3)})`;
      hullNum.textContent = `${hullShown}/${locks}`;
      hull.setAttribute('aria-label', `${L.centre.label} freed ${hullShown} of ${locks}`);
    }
    const trip = onFirstTrip(st);
    if (trip !== tripOn) { tripOn = trip; toggle(ctx.root, 'trip', trip); }

    // tool
    if (p.tool !== toolShown) {
      toolShown = p.tool;
      const def = TOOLS[Math.min(p.tool, TOOLS.length - 1)];
      toolIco.replaceChildren(icon(TOOL_ICONS[Math.min(p.tool, TOOL_ICONS.length - 1)]));
      toolName.textContent = def.name;
    }
    const prog = b.cutting ? Math.max(0, Math.min(1, b.cutProgress)) : 0;
    const pr = Math.round(prog * 100);
    if (pr !== ringShown) { ringShown = pr; ringFg.style.strokeDashoffset = (100 * (1 - prog)).toFixed(1); }
    if (b.cutting !== cutting) { cutting = b.cutting; toggle(tool, 'cutting', cutting); }

    // flow: an aurora ribbon that heats up
    const fl = Math.round(Math.max(0, Math.min(TRICKS.flowMax, b.flow)) * 20);
    if (fl !== flowShown) {
      flowShown = fl;
      const v = fl / 20;
      flowFill.style.transform = `scaleX(${(v / TRICKS.flowMax).toFixed(3)})`;
      toggle(tool, 'flow-on', v > 0.05);
      toggle(tool, 'flow-warm', v >= 2);
      toggle(tool, 'flow-hot', v >= 3);
      toggle(tool, 'flow-max', v >= TRICKS.flowMax - 0.25);
      const mult = v >= 1 ? Math.floor(v) + 1 : 0;
      setText(flowLabel, mult ? `Flow ×${mult}` : 'Flow');
      if (mult !== multShown) { if (mult > multShown) retrigger(flowLabel, 'bump'); multShown = mult; }
    }
    const sp = Math.round(b.speed * 3.6);
    if (sp !== speedShown) { speedShown = sp; speedNum.textContent = String(sp); }

    // zone name fades in when the ice under the skater changes
    if (st.zone !== zoneShown && st.zone > 0) {
      const first = zoneShown < 0;
      zoneShown = st.zone;
      zoneName.textContent = ZONE_NAMES[st.zone] ?? '';
      const tooDeep = TOOLS[Math.min(p.tool, TOOLS.length - 1)].reach < st.zone;
      zoneSub.textContent = `Depth ${st.zone} of 5` + (tooDeep ? ' · deeper than your tool reaches' : '');
      toggle(zone, 'deep', tooDeep);
      for (let i = 0; i < 5; i++) { coreSegs[i].className = 'l' + (i + 1) + (i + 1 === st.zone ? ' on' : i + 1 < st.zone ? ' past' : ''); }
      if (!first) zoneT = Math.max(zoneT, 3.2);
    }
    if (zoneT > 0) { zoneT -= dt; toggle(zone, 'show', zoneT > 0); }
    if (zoneT > 0 !== zoning) { zoning = zoneT > 0; toggle(under, 'zoning', zoning); }

    // the goal: a few times a second is plenty
    goalT -= dt;
    if (goalT <= 0) {
      goalT = 0.2;
      const g = game.goal(ctx.touchSeen);
      const at = g?.at ?? null;
      if (!!at !== guideMk.on || (at && (at.x !== guideMk.x || at.z !== guideMk.z))) {
        guideMk.on = !!at; if (at) { guideMk.x = at.x; guideMk.z = at.z; }
        headingShown = NaN;
      }
      const key = g ? g.key : '';
      if (key !== goalKey) {
        const first = goalKey === '';
        goalKey = key;
        toggle(goal, 'hidden', !g);
        if (g && !first) retrigger(goal, 'swap');
      }
      if (g) {
        setText(goalText, g.text);
        setText(goalSub, g.sub);
        const pr = g.progress === null ? -1 : Math.round(g.progress * 200);
        if (pr !== goalProg) {
          goalProg = pr;
          toggle(goal, 'bar', pr >= 0);
          if (pr >= 0) goalFill.style.transform = `scaleX(${(pr / 200).toFixed(3)})`;
        }
        if (g.ready !== goalReady) { goalReady = g.ready; toggle(goal, 'ready', goalReady); setText(goalTag, goalReady ? 'Go' : 'Next'); }
      }
      const call = !!g && g.cabin && !st.nearShore;
      if (call !== cabinCall) { cabinCall = call; toggle(cabinMk.el, 'call', call); }

      // toasts start below whatever the left column holds right now
      if (--leftN <= 0) {
        leftN = 5;
        const hgt = left.offsetHeight;
        if (hgt > 0 && hgt !== leftH) { leftH = hgt; ctx.root.style.setProperty('--left-h', hgt + 'px'); }
      }

      // orders
      const showOrders = p.orders.length > 0 && (p.stats.sold > 0 || p.totalEarned > 0);
      if (showOrders !== ordersOn) { ordersOn = showOrders; toggle(orders, 'hidden', !ordersOn); }
      if (ordersOn) {
        for (let i = 0; i < orderRows.length; i++) {
          const row = orderRows[i], o = p.orders[i];
          const sg = o ? `${o.kind}:${o.id}:${o.zone}:${o.need}:${o.have}:${o.reward}` : '';
          if (sg === row.sig) continue;
          const grew = !!o && row.sig.startsWith(`${o.kind}:${o.id}:${o.zone}:${o.need}:`);
          row.sig = sg;
          toggle(row.el, 'gone', !o);
          if (!o) continue;
          row.el.dataset.z = String(o.zone);
          toggle(row.el, 'blocks', o.kind === 'block');
          row.name.textContent = orderName(o);
          row.n.textContent = `${o.have}/${o.need}`;
          row.pay.textContent = '+' + fmt(o.reward);
          retrigger(row.el, grew ? 'tick' : 'new');
        }
      }
    }

    // time of day (as the sky shows it: the bay's nights are long)
    const t = skyTime(L, st.lake.time);
    const tq = Math.round(t * 400);
    if (tq !== skyShown) {
      skyShown = tq;
      const half = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
      const a = Math.PI * (1 - half);
      skyDot.setAttribute('transform', `translate(${(30 + Math.cos(a) * 24).toFixed(1)} ${(30 - Math.sin(a) * 24).toFixed(1)})`);
      const n = t >= 0.5;
      if (n !== night) { night = n; toggle(sky, 'night', n); }
    }

    // friends
    if (st.remotes.size > 0 || chipsKey) {
      let key = '';
      for (const r of st.remotes.values()) key += r.id + ':' + r.name + ':' + r.color + '|';
      if (key !== chipsKey) {
        chipsKey = key;
        ctx.root.style.setProperty('--chips', String(st.remotes.size)); // pop-ups on the right start below the names
        chips.replaceChildren();
        for (const r of st.remotes.values()) {
          const dot = h('i', 'chip-dot');
          dot.style.background = '#' + (r.color >>> 0).toString(16).padStart(6, '0').slice(-6);
          chips.append(h('div', 'chip', dot, h('span', null, r.name || 'Skater')));
        }
      }
    }

    // compass
    if (!compassW) measure();
    mapT -= dt;
    if (mapT <= 0) {
      mapT = 0.3;
      const info = game.mapInfo();
      nearest(info.stations, stationMks, b.x, b.z, 9999);
      nearest(info.finds, findMks, b.x, b.z, 260);
    }
    const star = st.mode === 'play' ? st.star : null;
    if (!!star !== starMk.on || (star && (star.x !== starMk.x || star.z !== starMk.z))) {
      starMk.on = !!star; if (star) { starMk.x = star.x; starMk.z = star.z; }
      headingShown = NaN;
    }
    const hd = b.heading;
    if (Math.abs(hd - headingShown) > 0.0015 || headingShown !== headingShown || mapT === 0.3) {
      headingShown = hd;
      ticks.style.backgroundPositionX = `${(compassW / 2 - hd * pxPerRad).toFixed(1)}px`;
      for (let i = 0; i < 4; i++) { cardinals[i].on = true; placeMarker(cardinals[i], hd, b.x, b.z, (i * Math.PI) / 2); }
      placeMarker(cabinMk, hd, b.x, b.z);
      placeMarker(shipMk, hd, b.x, b.z);
      placeMarker(starMk, hd, b.x, b.z);
      placeMarker(guideMk, hd, b.x, b.z);
      for (const m of [cabinMk, shipMk]) {
        const under = starMk.on && Math.abs(m.shownX - starMk.shownX) < 34;
        if (under !== m.under) { m.under = under; m.el.classList.toggle('under', under); }
      }
      for (const m of stationMks) placeMarker(m, hd, b.x, b.z, undefined, true);
      for (const m of findMks) placeMarker(m, hd, b.x, b.z, undefined, true);
    }
    distT -= dt;
    if (distT <= 0) {
      distT = 0.25;
      setText(cabinMk.dist!, metres(Math.hypot(cabinMk.x - b.x, cabinMk.z - b.z)));
      if (guideMk.on) setText(guideMk.dist!, metres(Math.hypot(guideMk.x - b.x, guideMk.z - b.z)));
      setText(shipMk.dist!, metres(Math.hypot(b.x, b.z)));
      if (st.star) setText(starMk.dist!, metres(Math.hypot(st.star.x - b.x, st.star.z - b.z)));
    }

    // the shore prompt and the build bar
    const wantPrompt = st.nearShore && ctx.panel === 'none';
    if (wantPrompt !== promptOn) { promptOn = wantPrompt; toggle(prompt, 'hidden', !promptOn); }
    let any = false;
    for (const kind of STATION_KEYS) {
      const n = p.inventory[kind] | 0, bb = buildBtns[kind];
      if (n !== bb.shown) { bb.shown = n; bb.n.textContent = String(n); toggle(bb.el, 'hidden', n <= 0); }
      if (n > 0) any = true;
    }
    if (any !== buildOn) { buildOn = any; toggle(build, 'hidden', !any); }
  }

  function nearest(list: { x: number; z: number; wanted?: boolean }[], into: Marker[], px: number, pz: number, maxD: number): void {
    // the few closest ones; lists are short (stations) or a few hundred (finds), and this runs 3 times a second
    const best: number[] = [], bestD: number[] = [];
    for (let i = 0; i < list.length; i++) {
      let d = Math.hypot(list[i].x - px, list[i].z - pz);
      if (d < 3) continue;
      if (list[i].wanted) d *= 0.4;   // what the buyer has asked for shows from further away, and first
      if (d > maxD) continue;
      let k = best.length;
      while (k > 0 && bestD[k - 1] > d) k--;
      if (k < into.length) { best.splice(k, 0, i); bestD.splice(k, 0, d); if (best.length > into.length) { best.pop(); bestD.pop(); } }
    }
    for (let k = 0; k < into.length; k++) {
      const m = into[k];
      if (k < best.length) { m.on = true; m.x = list[best[k]].x; m.z = list[best[k]].z; m.wanted = list[best[k]].wanted === true; } else m.on = false;
    }
  }

  return {
    el, frame, place,
    /** After a jump in coins that should not count up (a new game). */
    snapCoins() { coinShown = st.player.coins; },
    dispose() { window.clearTimeout(landT); ro?.disconnect(); window.removeEventListener('resize', measure); offs.forEach((f) => f()); },
  };
}

function metres(d: number): string {
  if (d > LAKE_R * 3) return '';
  return d < 1000 ? `${Math.round(d / 5) * 5} m` : `${(d / 1000).toFixed(1)} km`;
}
