// The panels: the buyer's shop, the map, the pause menu with its pages, and single cards (log pages, welcome back).
import {
  BROOMS, FIND_BY_ID, QUALITY, SKATES, SLEDS, STATIONS, TOOLS, ZONE_NAMES,
  type StationKind, type UpgradeKind,
} from '../core/config';
import { LAKES, LAKE_IDS, findsOf, type LakeId } from '../core/lakes';
import { orderName } from '../core/orders';
import { qualityLocked } from '../core/pace';
import { STORY, TIPS } from '../core/story';
import type { Settings } from '../core/types';
import type { Ctx, MenuView } from './ctx';
import { button, clear, coinToken, crystal, h, icon, toggle } from './dom';
import { cleanCode, fmt, netErrorText } from './format';
import { TOOL_ICONS, type IconName } from './icons';

export const DEPTH_COLORS = ['#bfe9ff', '#bfe9ff', '#7fd0f5', '#5aa9ff', '#b79bff', '#ffd27a'];

const UPGRADES: { kind: UpgradeKind; label: string; icon: IconName; levels: { name: string; blurb: string; cost: number }[] }[] = [
  { kind: 'tool', label: 'Tool', icon: 'pick', levels: TOOLS },
  { kind: 'skates', label: 'Skates', icon: 'skates', levels: SKATES },
  { kind: 'sled', label: 'Sled', icon: 'sled', levels: SLEDS },
  { kind: 'broom', label: 'Broom', icon: 'broom', levels: BROOMS },
];
const STATION_KINDS: StationKind[] = ['crew', 'machine', 'lamp'];

const RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
/** Every kind of find there is, lake by lake. */
const CATALOGUE = LAKE_IDS.flatMap((id) => findsOf(id));
const LAKE_ICON: Record<LakeId, IconName> = { home: 'lake', tarn: 'peak', bay: 'wave' };

export interface Card { kicker?: string; title: string; text?: string; body?: HTMLElement; parchment?: boolean; ok?: string; onClose?: () => void }

export function createPanels(ctx: Ctx) {
  const { game } = ctx;
  const st = game.state;

  // =====================================================================
  // shop
  // =====================================================================
  const shopCoins = h('span', 'coin-num');
  const shopList = h('div', 'panel-scroll');
  const shopWhere = h('span', 'kicker', 'South shore');
  const shop = h('section', 'panel shop',
    h('header', 'panel-head',
      h('div', 'panel-title', shopWhere, h('h2', null, 'The buyer’s cabin')),
      h('div', 'coins small', coinToken('sm'), h('span', 'coin-plate', shopCoins)),
      button('icon-btn', [icon('close')], () => ctx.close(), 'Close')),
    shopList);
  shop.tabIndex = -1;
  shop.setAttribute('role', 'dialog'); shop.setAttribute('aria-label', 'The buyer’s cabin');

  /** Price tags, so affordability can follow the coins without rebuilding the list. */
  let priced: { el: HTMLElement; need: HTMLElement; cost: number }[] = [];
  let shopCoinsShown = -1;
  let boughtKey = '';

  function priceButton(cost: number, onBuy: () => boolean, key: string): HTMLButtonElement {
    const need = h('small', 'need');
    const b = button('price', [coinToken('sm'), h('span', 'price-num', fmt(cost)), need], () => {
      if (onBuy()) { ctx.sound('buy'); boughtKey = key; renderShop(); }
      else { ctx.sound('deny'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }
    });
    priced.push({ el: b, need, cost });
    return b;
  }

  /** The tier ladder: steps you own, the one you buy next, the ones still locked. */
  function ladder(owned: number, total: number, hasNext: boolean, names?: string[]): HTMLElement {
    const l = h('div', 'ladder');
    l.setAttribute('role', 'img');
    l.setAttribute('aria-label', `${Math.min(owned, total)} of ${total}`);
    for (let i = 0; i < total; i++) {
      const step = h('i', i < owned ? 'on' : i === owned && hasNext ? 'next' : '');
      step.style.height = `${6 + Math.round((i / Math.max(1, total - 1)) * 10)}px`;
      if (names?.[i]) step.title = names[i];
      l.append(step);
    }
    return l;
  }

  /** The lakes, each with a way to travel there or the reason why not. */
  function lakeRows(): HTMLElement {
    const rows = h('div', 'rows');
    for (const id of LAKE_IDS) {
      const L = LAKES[id], open = game.lakeOpen(id), why = game.travelBlock(id), here = game.lakeDef().id === id;
      const btn = why === null
        ? button('btn primary go', ['Travel'], () => { ctx.sound('click'); ctx.close(); game.travel(id); }, 'Travel to ' + L.name)
        : here ? h('div', 'tag', 'Here')
          : h('div', 'tag lock', open ? null : icon('lock'), h('span', null, why));
      rows.append(h('div', 'row lake-row' + (here ? ' here' : '') + (open ? '' : ' locked'),
        crystal(icon(LAKE_ICON[id])),
        h('div', 'row-body',
          h('div', 'row-kicker', here ? 'You are here' : open ? (st.player.visited.includes(id) ? 'Been there' : 'Not yet visited') : 'Closed by deep ice'),
          h('div', 'row-title', h('span', 'to', L.name)),
          h('div', 'row-blurb', L.blurb)),
        btn));
    }
    return rows;
  }

  function renderShop(): void {
    priced = [];
    const p = st.player;
    shopWhere.textContent = game.lakeDef().where;
    const gear = h('div', 'rows');
    for (const u of UPGRADES) {
      const level = p[u.kind], cur = u.levels[Math.min(level, u.levels.length - 1)], next = u.levels[level + 1];
      const cost = game.nextCost(u.kind);
      const ico = u.kind === 'tool' ? TOOL_ICONS[Math.min(next ? level + 1 : level, TOOL_ICONS.length - 1)] : u.icon;
      const row = h('div', 'row' + (next ? '' : ' maxed') + (boughtKey === u.kind ? ' bought' : ''),
        crystal(icon(ico)),
        h('div', 'row-body',
          h('div', 'row-kicker', u.label, ladder(level + 1, u.levels.length, !!next, u.levels.map((l) => l.name))),
          next
            ? h('div', 'row-title', h('span', 'from', cur.name), h('span', 'arrow', '→'), h('span', 'to', next.name))
            : h('div', 'row-title', h('span', 'to', cur.name)),
          h('div', 'row-blurb', next ? next.blurb : cur.blurb)),
        next && cost !== null ? priceButton(cost, () => game.buy(u.kind), u.kind) : h('div', 'tag', 'Max'));
      gear.append(row);
    }
    const auto = h('div', 'rows');
    for (const kind of STATION_KINDS) {
      const def = STATIONS[kind];
      const locked = p.tool < def.minTool;
      const cost = game.stationCost(kind);
      const bought = st.lake.stationsBought[kind] | 0;
      const placed = st.lake.stations.reduce((n, s) => n + (s.kind === kind ? 1 : 0), 0);
      const pack = p.inventory[kind] | 0;
      const counts = [`${placed} placed`];
      if (pack > 0) counts.push(`${pack} to place`);
      const row = h('div', 'row' + (locked ? ' locked' : '') + (cost === null ? ' maxed' : '') + (boughtKey === kind ? ' bought' : ''),
        crystal(icon(kind as IconName)),
        h('div', 'row-body',
          h('div', 'row-kicker', counts.join(' · '), ladder(bought, def.max, cost !== null && !locked)),
          h('div', 'row-title', h('span', 'to', def.name)),
          h('div', 'row-blurb', def.blurb)),
        locked ? h('div', 'tag lock', icon('lock'), h('span', null, `Needs the ${TOOLS[def.minTool].name}`))
          : cost === null ? h('div', 'tag', 'All bought')
            : priceButton(cost, () => game.buyStation(kind), kind));
      auto.append(row);
    }
    boughtKey = '';
    const hint = st.guest ? h('p', 'note', 'You are on a friend’s lake. What you buy here is yours and comes home with you.') : null;
    const wants = h('div', 'wants');
    for (const o of p.orders) {
      const z = Math.max(1, Math.min(5, o.zone));
      const pips = h('div', 'want-pips');
      if (o.need <= 6) for (let i = 0; i < o.need; i++) pips.append(h('i', i < o.have ? 'on' : ''));
      else { const f = h('i', 'fill'); f.style.transform = `scaleX(${(o.have / o.need).toFixed(3)})`; pips.classList.add('bar'); pips.append(f); }
      wants.append(h('div', 'want d' + z + (o.kind === 'block' ? ' blocks' : ''),
        h('div', 'want-kicker', o.kind === 'block' ? 'Blocks' : RARITY[z]),
        h('div', 'want-name', orderName(o)),
        h('div', 'want-count', h('b', null, String(o.have)), ` of ${o.need}`),
        pips,
        h('div', 'want-pay', coinToken('sm'), h('span', null, '+' + fmt(o.reward)))));
    }
    const wantsNote = h('p', 'note wants-note', 'Bring the buyer what is on these tags and each one pays a bonus on top of the price.');
    const otherOpen = LAKE_IDS.some((id) => id !== 'home' && game.lakeOpen(id));
    shopList.replaceChildren(
      ...(p.orders.length ? [h('h3', 'section', 'The buyer wants'), wants, wantsNote] : []),
      h('h3', 'section', 'Gear'), gear, h('h3', 'section', 'Help on the ice'), auto,
      ...(otherOpen || p.tool >= 1 ? [h('h3', 'section', 'Lakes'), lakeRows(), h('p', 'note', 'Each lake keeps its own ice, crews and story. Your coins and gear go with you.')] : []),
      hint ?? '');
    shopCoinsShown = -1;
    shopFrame();
  }

  function shopFrame(): void {
    const c = Math.floor(st.player.coins);
    if (c === shopCoinsShown) return;
    shopCoinsShown = c;
    shopCoins.textContent = fmt(c);
    for (const b of priced) {
      const poor = b.cost > c;
      toggle(b.el, 'poor', poor);
      b.need.textContent = poor ? `${fmt(b.cost - c)} short` : '';
    }
  }

  // =====================================================================
  // map
  // =====================================================================
  const canvas = h('canvas', 'map-canvas');
  const mapTitle = h('h2', null, 'The lake');
  const swept = h('div', 'map-swept');
  const legend = h('div', 'map-legend', h('span', 'leg leg-title', 'Finds in'));
  for (let d = 1; d <= 5; d++) {
    const dot = h('i'); dot.style.background = DEPTH_COLORS[d];
    legend.append(h('span', 'leg', dot, ZONE_NAMES[d]));
  }
  legend.append(h('span', 'leg leg-wanted', h('i'), 'On order'));
  const map = h('section', 'panel map',
    h('header', 'panel-head',
      h('div', 'panel-title', h('span', 'kicker', 'Map'), mapTitle),
      swept,
      button('icon-btn', [icon('close')], () => ctx.close(), 'Close')),
    h('div', 'map-wrap', canvas), legend);
  map.tabIndex = -1;
  map.setAttribute('role', 'dialog'); map.setAttribute('aria-label', 'Map of the lake');
  let mapT = 0, sweptShown = -1;

  function drawMap(): void {
    const size = canvas.clientWidth;
    if (!size) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    const L = game.lakeDef(), C = L.centre;
    const title = L.id === 'home' ? 'The lake' : L.name;
    if (mapTitle.textContent !== title) mapTitle.textContent = title;
    const c = size / 2, s = (size / 2 - 6) / L.r;
    const X = (x: number) => c + x * s, Z = (z: number) => c + z * s;

    // the ice, darker and bluer towards the middle
    const fills = ['', '#3d5a6c', '#2c4a60', '#1e3a54', '#132a44', '#0a1a30'];
    for (let zone = L.minZone; zone <= 5; zone++) {
      g.beginPath(); g.arc(c, c, Math.min(L.r, L.zoneR[zone]) * s, 0, Math.PI * 2);
      g.fillStyle = fills[zone]; g.fill();
      if (zone > L.minZone) { g.strokeStyle = 'rgba(190,230,255,.10)'; g.lineWidth = 1; g.stroke(); }
    }
    g.beginPath(); g.arc(c, c, L.r * s, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(220,240,255,.55)'; g.lineWidth = 1.5; g.stroke();
    const extra = game.mapExtra();
    // thin ice over the springs, and the leads of open water as they are now
    for (const sp of extra.springs) {
      g.beginPath(); g.arc(X(sp.x), Z(sp.z), Math.max(3, sp.r * s), 0, Math.PI * 2);
      g.fillStyle = 'rgba(2,8,14,.85)'; g.fill(); g.strokeStyle = 'rgba(255,140,120,.8)'; g.lineWidth = 1.2; g.stroke();
    }
    g.lineCap = 'round';
    for (const l of extra.leads) {
      g.beginPath(); g.moveTo(X(l.ax), Z(l.az)); g.lineTo(X(l.bx), Z(l.bz));
      g.strokeStyle = 'rgba(2,8,14,.9)'; g.lineWidth = Math.max(2.5, l.w * s * 1.4); g.stroke();
    }
    g.lineCap = 'butt';

    // north
    g.fillStyle = '#ff5a4d'; g.font = 'italic 800 15px "Barlow Condensed", sans-serif'; g.textAlign = 'center';
    g.fillText('N', c, 17);

    // what lies in the middle
    g.save(); g.translate(c, c); g.rotate(C.heading);
    const SL = Math.max(16, C.length * s * 1.25), SB = Math.max(5, C.beam * s * 1.4);
    g.beginPath();
    if (C.model === 'plane') { g.rect(-1.5, -SL / 2, 3, SL); g.rect(-SB / 2, -SL / 4, SB, 3.2); g.rect(-SB / 5, SL / 2 - 3, SB / 2.5, 2.4); }
    else { g.moveTo(0, -SL / 2); g.quadraticCurveTo(SB / 2, -SL / 5, SB / 2.4, SL / 2.4); g.lineTo(-SB / 2.4, SL / 2.4); g.quadraticCurveTo(-SB / 2, -SL / 5, 0, -SL / 2); }
    g.fillStyle = st.lake.finished ? '#d9a55a' : '#03070d'; g.fill();
    g.strokeStyle = 'rgba(255,210,122,.75)'; g.lineWidth = 1; g.stroke();
    g.restore();

    const info = game.mapInfo();
    // finds that are in view under the ice
    for (const f of info.finds) {
      if (f.wanted) continue;
      g.beginPath(); g.arc(X(f.x), Z(f.z), 2.1, 0, Math.PI * 2);
      g.fillStyle = DEPTH_COLORS[Math.max(1, Math.min(5, f.depth))]; g.fill();
    }
    // the ones the buyer has asked for: a gold diamond with a ring
    for (const f of info.finds) {
      if (!f.wanted) continue;
      const x = X(f.x), z = Z(f.z);
      g.beginPath(); g.arc(x, z, 7, 0, Math.PI * 2); g.strokeStyle = 'rgba(255,210,122,.55)'; g.lineWidth = 1.2; g.stroke();
      g.beginPath(); g.moveTo(x, z - 4.5); g.lineTo(x + 4, z); g.lineTo(x, z + 4.5); g.lineTo(x - 4, z); g.closePath();
      g.fillStyle = '#ffc266'; g.fill(); g.strokeStyle = 'rgba(4,12,20,.85)'; g.lineWidth = 1; g.stroke();
    }
    // stations
    for (const sta of info.stations) {
      const x = X(sta.x), z = Z(sta.z);
      if (sta.kind === 'lamp') {
        g.beginPath(); g.arc(x, z, 5.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,190,90,.25)'; g.fill();
        g.beginPath(); g.arc(x, z, 2.4, 0, Math.PI * 2); g.fillStyle = '#ffc266'; g.fill();
      } else {
        g.fillStyle = sta.kind === 'crew' ? '#f4f9ff' : '#9fe0ff';
        g.strokeStyle = 'rgba(4,12,20,.8)'; g.lineWidth = 1;
        g.beginPath();
        if (sta.kind === 'crew') g.rect(x - 3, z - 3, 6, 6);
        else { g.moveTo(x, z - 4); g.lineTo(x + 4, z); g.lineTo(x, z + 4); g.lineTo(x - 4, z); g.closePath(); }
        g.fill(); g.stroke();
      }
    }
    // a fallen star: four points and a glow that breathes
    if (st.star) {
      const x = X(st.star.x), z = Z(st.star.z), k = 0.5 + 0.5 * Math.sin(performance.now() / 220);
      g.beginPath(); g.arc(x, z, 9 + k * 4, 0, Math.PI * 2); g.fillStyle = `rgba(255,220,130,${(0.22 - k * 0.1).toFixed(3)})`; g.fill();
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, r = i % 2 ? 2.4 : 7.5; g.lineTo(x + Math.sin(a) * r, z - Math.cos(a) * r); }
      g.closePath(); g.fillStyle = '#fff3c4'; g.fill(); g.strokeStyle = 'rgba(4,12,20,.85)'; g.lineWidth = 1; g.stroke();
    }
    // the cabin
    {
      const x = X(L.shore.x), z = Z(L.shore.z) - 2;
      g.fillStyle = '#ffc266'; g.strokeStyle = 'rgba(4,12,20,.85)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x - 6, z); g.lineTo(x, z - 6); g.lineTo(x + 6, z); g.lineTo(x + 4.5, z); g.lineTo(x + 4.5, z + 5); g.lineTo(x - 4.5, z + 5); g.lineTo(x - 4.5, z); g.closePath();
      g.fill(); g.stroke();
    }
    // friends
    for (const r of st.remotes.values()) {
      g.beginPath(); g.arc(X(r.x), Z(r.z), 4, 0, Math.PI * 2);
      g.fillStyle = '#' + (r.color >>> 0).toString(16).padStart(6, '0').slice(-6); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke();
    }
    // the skater
    g.save(); g.translate(X(st.body.x), Z(st.body.z)); g.rotate(st.body.heading);
    g.beginPath(); g.arc(0, 0, 9, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,.14)'; g.fill();
    g.beginPath(); g.moveTo(0, -7.5); g.lineTo(5, 5.5); g.lineTo(0, 3); g.lineTo(-5, 5.5); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = 'rgba(4,12,20,.9)'; g.lineWidth = 1; g.stroke();
    g.restore();

    const sw = Math.round(game.sweptShare() * 1000);
    if (sw !== sweptShown) { sweptShown = sw; swept.textContent = `Snow swept: ${sw < 100 ? (sw / 10).toFixed(1) : Math.round(sw / 10)} %`; }
  }

  // =====================================================================
  // pause menu
  // =====================================================================
  const menuTitle = h('h2');
  const menuKicker = h('span', 'kicker');
  const menuBack = button('icon-btn back', [icon('back')], () => { ctx.sound('click'); showMenu('main'); }, 'Back');
  const menuBody = h('div', 'panel-scroll');
  const menu = h('section', 'panel menu',
    h('header', 'panel-head', menuBack, h('div', 'panel-title', menuKicker, menuTitle),
      button('icon-btn', [icon('close')], () => ctx.close(), 'Close')),
    menuBody);
  menu.tabIndex = -1;
  menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Menu');
  let view: MenuView = 'main';
  let coopError = '', coopBusy = false;

  const item = (ico: IconName, label: string, sub: string | null, fn: () => void, cls = '') =>
    button('item ' + cls, [icon(ico), h('span', 'item-text', h('span', 'item-label', label), sub ? h('span', 'item-sub', sub) : null)], () => { ctx.sound('click'); fn(); });

  function showMenu(v: MenuView): void {
    view = v;
    toggle(menuBack, 'gone', v === 'main');
    clear(menuBody);
    const inPlay = st.mode === 'play';
    if (v === 'main') {
      menuKicker.textContent = st.mode === 'intro' ? 'Thaw' : st.mode === 'spring' ? 'Spring' : 'Paused';
      menuTitle.textContent = 'Menu';
      const found = st.lake.pages.length, Ld = game.lakeDef();
      const kinds = CATALOGUE.reduce((n, f) => n + (st.player.found[f.id] > 0 ? 1 : 0), 0);
      const lakesOpen = LAKE_IDS.filter((id) => game.lakeOpen(id)).length;
      menuBody.append(h('div', 'items',
        st.mode === 'intro' ? null : item('play', st.mode === 'spring' ? 'Back to the lake' : 'Resume', null, () => ctx.close(), 'primary'),
        item('gear', 'Settings', 'Picture, sound, steering, your name', () => showMenu('settings')),
        item('journal', 'Journal', `${found} of ${STORY[Ld.id].pages.length} pages of ${Ld.pagesName} · ${kinds} of ${CATALOGUE.length} finds`, () => showMenu('journal')),
        st.mode === 'intro' ? null : item('lake', 'Lakes', `You are on ${Ld.name} · ${lakesOpen} of ${LAKE_IDS.length} lakes open`, () => showMenu('lakes')),
        item('people', 'Play together', coopSub(), () => showMenu('coop')),
        inPlay ? item('map', 'Map', null, () => ctx.open('map')) : null,
        item('help', 'How to play', null, () => showMenu('howto')),
        st.mode === 'intro' ? null : item('camera', 'Promo recording mode', 'Hides the interface. Press R to record a clip, P for free camera, H to bring this menu back', () => {
          ctx.close(); game.setRecording(true);
        }),
        item('restart', st.mode === 'spring' ? 'Start a new winter' : 'Start over', null, () => showMenu('reset'), 'quiet')));
    } else if (v === 'settings') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Settings';
      menuBody.append(settingsView());
    } else if (v === 'lakes') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Lakes';
      menuBody.append(h('p', 'lead', 'New lakes open as your tools reach deeper ice. You set off from the cabin, or from any lake that is already in spring.'), lakeRows());
    } else if (v === 'journal') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Journal';
      const list = h('div', 'journal');
      const Ld = game.lakeDef(), pages = STORY[Ld.id].pages;
      pages.forEach((pg, i) => {
        const has = st.lake.pages.includes(i);
        list.append(h('article', 'jpage' + (has ? ' found' : ''),
          h('div', 'jpage-n', String(i + 1)),
          h('div', 'jpage-body',
            h('h4', null, has ? pg.title : '? ? ?'),
            h('p', null, has ? pg.text : 'Still frozen somewhere in the ice.'))));
      });
      const cats: HTMLElement[] = [];
      let kinds = 0;
      // this lake's finds first, then the others
      for (const id of [Ld.id, ...LAKE_IDS.filter((o) => o !== Ld.id)]) {
        const cat = h('div', 'catalogue');
        let here = 0;
        const list = findsOf(id);
        for (const f of list) {
          const n = st.player.found[f.id] ?? 0;
          if (n > 0) { kinds++; here++; }
          const z = Math.max(1, Math.min(5, f.depth));
          cat.append(h('div', 'cat d' + z + (n > 0 ? ' has' : ''),
            h('i', 'cat-gem'),
            h('div', 'cat-body',
              h('div', 'cat-name', n > 0 ? f.name : '? ? ?'),
              h('div', 'cat-sub', n > 0 ? `${RARITY[z]} · ${fmt(f.value)} coins` : `${RARITY[z]} · in ${ZONE_NAMES[z].toLowerCase()}`)),
            n > 0 ? h('div', 'cat-n', '×' + fmt(n)) : null));
        }
        cats.push(h('h4', 'cat-lake', `${LAKES[id].name} · ${here} of ${list.length}`), cat);
      }
      menuBody.append(
        h('h3', 'section', Ld.pagesName.replace(/^the /, 'The ')),
        h('p', 'note', `Six pages of ${Ld.pagesName} are frozen in ${Ld.id === 'home' ? 'the lake' : Ld.name}, each deeper than the last.`), list,
        h('h3', 'section', `Catalogue · ${kinds} of ${CATALOGUE.length}`),
        h('p', 'note', 'Everything you have taken out of the ice. Deeper ice holds rarer things.'), ...cats);
    } else if (v === 'coop') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Play together';
      menuBody.append(coopView());
    } else if (v === 'howto') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'How to play';
      menuBody.append(howtoView());
    } else if (v === 'reset') {
      const spring = st.mode === 'spring';
      menuKicker.textContent = 'Menu'; menuTitle.textContent = spring ? 'Start a new winter?' : 'Start over?';
      menuBody.append(
        h('p', 'lead', spring
          ? 'The lake freezes again and you start with an ice pick. Your coins, tools and this lake are gone for good.'
          : 'This melts your whole save: your coins, your tools and everything you did on the lake. It cannot be undone.'),
        h('div', 'btn-row',
          button('btn', ['Keep my lake'], () => { ctx.sound('click'); showMenu('main'); }),
          button('btn danger', [spring ? 'Start a new winter' : 'Start over'], () => { ctx.sound('click'); ctx.close(); game.resetSave(); })));
    }
    menuBody.scrollTop = 0;
  }

  function coopSub(): string {
    const n = game.net;
    if (n.status === 'open') return `Lake ${n.code ?? ''} · ${n.peers.length + 1} of 4 skaters`;
    if (n.status === 'connecting') return 'Connecting…';
    return 'Up to four skaters on one lake';
  }

  // ----- settings -----
  function settingsView(): HTMLElement {
    const s = st.settings;
    const set = <K extends keyof Settings>(k: K, v: Settings[K]) => game.setSetting(k, v);

    const seg = h('div', 'seg');
    const qualityHint = h('small', null, '');
    const opts: (Settings['quality'])[] = ['auto', ...QUALITY];
    const segBtns = opts.map((q) => button('seg-btn' + (s.quality === q ? ' on' : ''), [q[0].toUpperCase() + q.slice(1)], () => {
      if (qualityLocked(st.settings.batterySaver)) return;
      ctx.sound('click'); set('quality', q);
      segBtns.forEach((b, i) => b.classList.toggle('on', opts[i] === q));
    }));
    seg.append(...segBtns);
    /** Dim and lock the quality choice while the battery saver is on; the player's own choice stays marked. */
    const lockSeg = () => {
      const locked = qualityLocked(st.settings.batterySaver);
      seg.classList.toggle('locked', locked);
      seg.setAttribute('aria-disabled', String(locked));
      qualityHint.textContent = locked ? 'Locked while Battery saver is on' : 'Auto picks what runs smoothly on this device';
      segBtns.forEach((b) => { b.disabled = locked; });
    };
    lockSeg();

    const slider = (label: string, key: 'master' | 'sfx' | 'music') => {
      const input = h('input', 'range');
      input.type = 'range'; input.min = '0'; input.max = '100'; input.step = '1';
      input.value = String(Math.round(s[key] * 100));
      input.setAttribute('aria-label', label);
      const val = h('span', 'range-val', input.value);
      const paint = () => { input.style.setProperty('--v', input.value + '%'); val.textContent = input.value; };
      input.addEventListener('input', () => { paint(); set(key, Number(input.value) / 100); });
      paint();
      return h('label', 'field', h('span', 'field-label', label), input, val);
    };
    const sw = (label: string, sub: string, key: 'invertSteer' | 'camShake' | 'batterySaver') => {
      const b = button('switch' + (s[key] ? ' on' : ''), [h('i')], () => {
        const on = !st.settings[key];
        ctx.sound('click'); set(key, on); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on));
        if (key === 'batterySaver') lockSeg();
      }, label);
      b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(s[key]));
      return h('div', 'field', h('span', 'field-label', label, h('small', null, sub)), b);
    };
    return h('div', 'settings',
      h('div', 'field col', h('span', 'field-label', 'Picture quality', qualityHint), seg),
      slider('Volume', 'master'), slider('Sounds', 'sfx'), slider('Music', 'music'),
      sw('Invert steering', 'Swap left and right', 'invertSteer'),
      sw('Camera shake', 'On landings and when the ice cracks', 'camShake'),
      sw('Battery saver', 'Calmer 30 frames a second and less detail, for long games on a phone.', 'batterySaver'),
      h('div', 'field', h('span', 'field-label', 'Your name', h('small', null, 'Friends see it on the lake')), nameInput()));
  }

  function nameInput(): HTMLInputElement {
    const input = h('input', 'text');
    input.type = 'text'; input.maxLength = 16; input.placeholder = 'Skater'; input.value = st.settings.name;
    input.autocomplete = 'off'; input.spellcheck = false;
    input.setAttribute('aria-label', 'Your name');
    input.addEventListener('change', () => game.setSetting('name', input.value.trim().slice(0, 16)));
    input.addEventListener('blur', () => game.setSetting('name', input.value.trim().slice(0, 16)));
    return input;
  }

  // ----- co-op -----
  function coopView(): HTMLElement {
    const n = game.net;
    const box = h('div', 'coop');
    if (n.status === 'open' && n.code) {
      const code = n.code;
      const link = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}`;
      const copied = (b: HTMLButtonElement, text: string) => {
        const done = () => { const span = b.querySelector('span:last-child')!; const old = span.textContent; span.textContent = 'Copied'; window.setTimeout(() => { span.textContent = old; }, 1400); };
        copy(text).then(done, () => ctx.toast('Could not copy. The code is ' + code, 'warn'));
      };
      const copyCode = button('btn', [icon('copy'), h('span', null, 'Copy code')], () => { ctx.sound('click'); copied(copyCode, code); });
      const copyLink = button('btn', [icon('link'), h('span', null, 'Copy invite link')], () => { ctx.sound('click'); copied(copyLink, link); });
      const list = h('ul', 'players');
      list.append(h('li', null, h('i', 'chip-dot me'), h('span', null, `${ctx.playerName()} (you)`), n.isHost ? h('em', null, 'host') : null));
      for (const p of n.peers) {
        const r = st.remotes.get(p.id);
        const dot = h('i', 'chip-dot');
        if (r) dot.style.background = '#' + (r.color >>> 0).toString(16).padStart(6, '0').slice(-6);
        list.append(h('li', null, dot, h('span', null, p.name || 'Skater')));
      }
      box.append(
        h('p', 'note', n.isHost ? 'Your lake is open. Friends join with this code:' : 'You are skating on a friend’s lake.'),
        h('div', 'code', code),
        h('div', 'btn-row', copyCode, copyLink),
        h('h3', 'section', `Skaters · ${n.peers.length + 1} of 4`), list,
        h('p', 'note small', n.isHost
          ? 'Everyone keeps the coins and tools they earn. The lake itself stays yours.'
          : 'You keep the coins and tools you earn here. The lake belongs to the host.'),
        h('div', 'btn-row', button('btn danger', [n.isHost ? 'Close the lake' : 'Leave the lake'], () => { ctx.sound('click'); game.net.leave(); coopError = ''; showMenu('coop'); })));
      return box;
    }
    if (coopBusy || n.status === 'connecting') {
      box.append(h('div', 'busy', h('i', 'spin'), h('span', null, 'Connecting…')));
      return box;
    }
    const name = nameInput();
    const code = h('input', 'text code-in');
    code.type = 'text'; code.maxLength = 12; code.placeholder = 'CODE'; code.autocomplete = 'off'; code.spellcheck = false;
    code.setAttribute('aria-label', 'Room code'); code.setAttribute('autocapitalize', 'characters');
    code.addEventListener('input', () => { code.value = cleanCode(code.value); });
    const run = (p: Promise<unknown>) => {
      coopBusy = true; coopError = ''; showMenu('coop');
      p.then(() => { coopBusy = false; if (ctx.panel === 'menu' && view === 'coop') showMenu('coop'); },
        (err) => { coopBusy = false; coopError = netErrorText(errCode(err)); if (ctx.panel === 'menu' && view === 'coop') showMenu('coop'); });
    };
    const join = () => {
      const c = cleanCode(code.value);
      if (!c) { ctx.sound('deny'); code.focus(); return; }
      ctx.sound('click'); game.setSetting('name', name.value.trim().slice(0, 16));
      run(game.net.join(c, ctx.playerName()));
    };
    code.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    box.append(
      coopError ? h('p', 'error', coopError) : '',
      h('p', 'note', 'Skate one lake together, up to four of you. Sweep, cut and haul as a team; everyone keeps what they earn.'),
      h('div', 'field', h('span', 'field-label', 'Your name'), name),
      h('h3', 'section', 'Open your lake'),
      h('div', 'btn-row', button('btn primary', [icon('people'), h('span', null, 'Host a lake')], () => {
        ctx.sound('click'); game.setSetting('name', name.value.trim().slice(0, 16));
        run(game.net.host(ctx.playerName()));
      })),
      h('h3', 'section', 'Join a friend'),
      h('div', 'join-row', code, button('btn', ['Join'], join)));
    return box;
  }

  // ----- how to play -----
  function howtoView(): HTMLElement {
    const keys: [string[], string][] = [
      [['W', '↑'], 'Push off and build speed'],
      [['A', 'D'], 'Carve left and right'],
      [['S', '↓'], 'Brake'],
      [['Shift'], 'Drift: hold it through a turn'],
      [['Space'], 'Jump. Steer in the air to spin'],
      [['E'], 'Hold to use your tool. At the cabin: trade'],
      [['1', '2', '3'], 'Set up a crew, a machine or a lamp'],
      [['M'], 'Map'], [['J'], 'Journal'], [['Esc'], 'Menu'],
    ];
    const tbl = h('div', 'keys');
    for (const [ks, what] of keys) tbl.append(h('div', 'keys-k', ...ks.map((k) => h('kbd', 'key', k))), h('div', 'keys-w', what));
    const touch = h('div', 'keys');
    const rows: [string, string][] = [
      ['Left thumb', 'A stick appears where you touch: steer, push up to speed up, pull down to brake'],
      ['Tool', 'Hold to cut where you stand'], ['Drift', 'Hold through a turn'], ['Jump', 'Tap. Steer in the air to spin'],
    ];
    for (const [k, what] of rows) touch.append(h('div', 'keys-k', h('span', 'key wide', k)), h('div', 'keys-w', what));
    const tips = h('ol', 'tips');
    for (const t of TIPS) tips.append(h('li', null, t));
    return h('div', 'howto', h('h3', 'section', 'The idea'), tips, h('h3', 'section', 'Keyboard'), tbl, h('h3', 'section', 'Touch'), touch);
  }

  // =====================================================================
  // single cards: a log page, welcome back
  // =====================================================================
  const cardBox = h('section', 'card');
  cardBox.tabIndex = -1;
  cardBox.setAttribute('role', 'dialog');
  const queue: Card[] = [];
  let current: Card | null = null;

  function showCard(c: Card): void {
    if (current || ctx.panel !== 'none') { queue.push(c); return; }
    current = c;
    cardBox.className = 'card' + (c.parchment ? ' parchment' : '');
    cardBox.replaceChildren(
      c.kicker ? h('div', 'kicker', c.kicker) : '',
      h('h2', null, c.title),
      c.text ? h('p', 'card-text', c.text) : '',
      c.body ?? '',
      button('btn primary', [c.ok ?? 'Continue'], () => { ctx.sound('click'); ctx.close(); }));
    ctx.open('card');
  }
  /** Called by the UI when the card panel closed. */
  function cardClosed(): void {
    const c = current; current = null;
    c?.onClose?.();
  }
  /** The next waiting card, once nothing else is open. */
  function nextCard(): void {
    if (!current && ctx.panel === 'none' && queue.length) showCard(queue.shift()!);
  }

  const offs: (() => void)[] = [];
  offs.push(game.bus.on('page', (e) => {
    const pages = STORY[game.lakeDef().id].pages, pg = pages[e.page];
    if (!pg) return;
    showCard({ kicker: `You found page ${e.page + 1} of ${pages.length}`, title: pg.title, text: pg.text, parchment: true, ok: 'Keep it' });
  }));
  offs.push(game.bus.on('lake', (e) => {
    if (ctx.panel === 'shop' || ctx.panel === 'map') ctx.close();
    const L = LAKES[e.id];
    if (e.id === 'home' && !e.first && !st.guest) { ctx.toast(`Back on ${L.name}`, 'info'); return; }
    showCard({ kicker: e.first ? 'A new lake' : 'Back on', title: L.name, text: L.arrive, ok: e.first ? 'Off you go' : 'Continue' });
  }));
  offs.push(game.bus.on('bought', () => { if (ctx.panel === 'shop') renderShop(); }));
  offs.push(game.bus.on('orders', () => { if (ctx.panel === 'shop') renderShop(); }));
  offs.push(game.bus.on('net', (e) => {
    if (e.status === 'error' || e.status === 'closed') {
      if (e.reason) { coopError = netErrorText(e.reason); ctx.toast(coopError, 'warn'); }
    } else if (e.status === 'open') coopError = '';
    if (ctx.panel === 'menu' && (view === 'coop' || view === 'main') && !coopBusy) showMenu(view);
  }));
  offs.push(game.bus.on('peer', () => { if (ctx.panel === 'menu' && view === 'coop') showMenu('coop'); }));

  const layer = h('div', 'panels', h('div', 'scrim'), shop, map, menu, cardBox);

  return {
    el: layer, shop, map, menu, card: cardBox,
    get view() { return view; },
    showMenu, renderShop, showCard, cardClosed, nextCard,
    hasCard: () => current !== null,
    frame(dt: number) {
      if (ctx.panel === 'shop') shopFrame();
      else if (ctx.panel === 'map') { mapT -= dt; if (mapT <= 0) { mapT = 0.12; drawMap(); } }
      else if (ctx.panel === 'none' && queue.length) nextCard();
    },
    drawMap() { mapT = 0; sweptShown = -1; drawMap(); },
    dispose() { offs.forEach((f) => f()); },
  };
}

function errCode(err: unknown): string | undefined {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; reason?: unknown; message?: unknown };
    if (typeof e.code === 'string') return e.code;
    if (typeof e.reason === 'string') return e.reason;
    if (typeof e.message === 'string') return e.message;
  }
  return undefined;
}

function copy(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  return legacyCopy(text);
}
function legacyCopy(text: string): Promise<void> {
  return new Promise((ok, fail) => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let done = false;
    try { done = document.execCommand('copy'); } catch { /* not allowed */ }
    ta.remove();
    done ? ok() : fail(new Error('copy'));
  });
}

/** For the find reveal and the map: the name of a find. */
export const findName = (type: string) => FIND_BY_ID[type]?.name ?? 'Something';
