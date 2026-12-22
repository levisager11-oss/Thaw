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
import { button, clear, coinToken, h, icon, toggle } from './dom';
import { cleanCode, fmt, fmtTime, netErrorText } from './format';
import type { IconName } from './icons';
import { createChart } from './chart';
import { pic } from './pics';

const UPGRADES: { kind: UpgradeKind; label: string; levels: { name: string; blurb: string; cost: number }[] }[] = [
  { kind: 'tool', label: 'Tool', levels: TOOLS },
  { kind: 'skates', label: 'Skates', levels: SKATES },
  { kind: 'sled', label: 'Sled', levels: SLEDS },
  { kind: 'broom', label: 'Broom', levels: BROOMS },
];
const STATION_KINDS: StationKind[] = ['crew', 'machine', 'lamp'];

const RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
/** Every kind of find there is, lake by lake. */
const CATALOGUE = LAKE_IDS.flatMap((id) => findsOf(id));

export interface Card { pic?: string; photo?: string; kicker?: string; title: string; text?: string; body?: HTMLElement; parchment?: boolean; ok?: string; onClose?: () => void }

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
      h('div', 'panel-title sign', shopWhere, h('h2', null, 'The buyer’s cabin')),
      h('div', 'coins felt', coinToken(), shopCoins),
      button('icon-btn felt', [icon('close')], () => ctx.close(), 'Close')),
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
      if (names?.[i]) step.title = names[i];
      l.append(step);
    }
    return l;
  }

  /** The lakes as postcards, each with a way to travel there or the reason why not. */
  function lakeCards(): HTMLElement {
    const cards = h('div', 'lakes');
    for (const id of LAKE_IDS) {
      const L = LAKES[id], open = game.lakeOpen(id), why = game.travelBlock(id), here = game.lakeDef().id === id;
      const act = why === null
        ? button('btn primary go', ['Travel'], () => { ctx.sound('click'); ctx.close(); game.travel(id); }, 'Travel to ' + L.name)
        : here ? null : h('div', 'tag lock', open ? null : icon('lock'), h('span', null, why));
      cards.append(h('div', 'lake paper' + (here ? ' here' : '') + (open ? '' : ' locked'),
        h('div', 'lake-photo', pic('lake-' + id), here ? h('span', 'stamp', 'You are here') : null),
        h('div', 'lake-text',
          h('div', 'good-kicker', here ? 'Here' : open ? (st.player.visited.includes(id) ? 'Been there' : 'Not yet visited') : 'Closed by deep ice'),
          h('div', 'good-name', L.name),
          h('div', 'good-blurb', L.blurb)),
        act));
    }
    return cards;
  }

  /** One thing on the shelf: its picture, and a paper label with the price. */
  function good(art: string, cls: string, kicker: string, steps: HTMLElement, name: string, from: string | null, blurb: string, act: HTMLElement): HTMLElement {
    return h('div', 'ware' + cls,
      h('div', 'good-pic', pic(art)),
      h('div', 'good-label paper',
        h('div', 'good-kicker', kicker), steps,
        h('div', 'good-name', name),
        from ? h('div', 'good-from', 'You have the ' + from) : null,
        h('div', 'good-blurb', blurb)),
      h('div', 'good-act', act));
  }

  function renderShop(): void {
    priced = [];
    const p = st.player;
    shopWhere.textContent = game.lakeDef().where;
    const gear = h('div', 'goods four');
    for (const u of UPGRADES) {
      const level = p[u.kind], cur = u.levels[Math.min(level, u.levels.length - 1)], next = u.levels[level + 1];
      const cost = game.nextCost(u.kind);
      gear.append(good(`${u.kind}-${next ? level + 1 : Math.min(level, u.levels.length - 1)}`, (next ? '' : ' maxed') + (boughtKey === u.kind ? ' bought' : ''),
        u.label, ladder(level + 1, u.levels.length, !!next, u.levels.map((l) => l.name)), (next ?? cur).name, next ? cur.name.toLowerCase() : null, (next ?? cur).blurb,
        next && cost !== null ? priceButton(cost, () => game.buy(u.kind), u.kind) : h('div', 'tag', 'The best')));
    }
    const auto = h('div', 'goods three');
    for (const kind of STATION_KINDS) {
      const def = STATIONS[kind];
      const locked = p.tool < def.minTool;
      const cost = game.stationCost(kind);
      const bought = st.lake.stationsBought[kind] | 0;
      const placed = st.lake.stations.reduce((n, s) => n + (s.kind === kind ? 1 : 0), 0);
      const pack = p.inventory[kind] | 0;
      auto.append(good(kind, (locked ? ' locked' : '') + (cost === null ? ' maxed' : '') + (boughtKey === kind ? ' bought' : ''),
        `${placed} placed` + (pack > 0 ? ` · ${pack} to place` : ''), ladder(bought, def.max, cost !== null && !locked), def.name, null, def.blurb,
        locked ? h('div', 'tag lock', icon('lock'), h('span', null, `Needs the ${TOOLS[def.minTool].name}`))
          : cost === null ? h('div', 'tag', 'All bought')
            : priceButton(cost, () => game.buyStation(kind), kind)));
    }
    boughtKey = '';
    const wants = h('div', 'wants');
    for (const o of p.orders) {
      const z = Math.max(1, Math.min(5, o.zone));
      const pips = h('div', 'want-pips');
      if (o.need <= 6) for (let i = 0; i < o.need; i++) pips.append(h('i', i < o.have ? 'on' : ''));
      else { const f = h('i', 'fill'); f.style.transform = `scaleX(${(o.have / o.need).toFixed(3)})`; pips.classList.add('bar'); pips.append(f); }
      wants.append(h('div', 'want paper',
        h('div', 'want-pic', pic(o.kind === 'block' ? 'block-' + z : 'find-' + o.id)),
        h('div', 'want-body',
          h('div', 'good-kicker', o.kind === 'block' ? 'Blocks' : RARITY[z]),
          h('div', 'good-name', orderName(o)),
          h('div', 'want-count', h('b', null, String(o.have)), ` of ${o.need}`, pips)),
        h('div', 'want-pay', coinToken('sm'), h('span', null, '+' + fmt(o.reward)))));
    }
    const otherOpen = LAKE_IDS.some((id) => id !== 'home' && game.lakeOpen(id));
    const showLakes = otherOpen || p.tool >= 1;
    shopList.replaceChildren(h('div', 'counter',
      p.orders.length ? h('div', 'cn-wants', h('h3', 'section', 'The buyer wants'), wants, h('p', 'note', 'Each filled order pays a bonus on top of the price.')) : '',
      h('div', 'cn-goods', h('h3', 'section', 'Gear'), gear, h('h3', 'section', 'Help on the ice'), auto,
        st.guest ? h('p', 'note', 'You are on a friend’s lake. What you buy here is yours and comes home with you.') : ''),
      showLakes ? h('div', 'cn-lakes', h('h3', 'section', 'Lakes'), lakeCards(), h('p', 'note', 'Each lake keeps its own ice, crews and story. Your coins and gear go with you.')) : ''));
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
  const chart = createChart(game);
  const mapTitle = h('h2', null, 'The lake');
  const swept = h('div', 'map-swept');
  const legend = h('div', 'map-legend', h('span', 'leg leg-title', 'Finds in'));
  for (let d = 1; d <= 5; d++) {
    const dot = h('i'); dot.style.background = chart.depthColors[d];
    legend.append(h('span', 'leg', dot, ZONE_NAMES[d]));
  }
  legend.append(h('span', 'leg leg-wanted', h('i'), 'On order'));
  const map = h('section', 'panel map paper',
    h('header', 'panel-head',
      h('div', 'panel-title', h('span', 'kicker', 'Map'), mapTitle),
      button('icon-btn felt', [icon('close')], () => ctx.close(), 'Close')),
    h('div', 'map-wrap', chart.canvas), h('div', 'map-side', swept, legend));
  map.tabIndex = -1;
  map.setAttribute('role', 'dialog'); map.setAttribute('aria-label', 'Map of the lake');
  let mapT = 0, sweptShown = -1;

  function drawMap(): void {
    const L = game.lakeDef(), title = L.id === 'home' ? 'The lake' : L.name;
    if (mapTitle.textContent !== title) mapTitle.textContent = title;
    chart.draw();
    const sw = Math.round(game.sweptShare() * 1000);
    if (sw !== sweptShown) { sweptShown = sw; swept.replaceChildren(h('b', null, `${sw < 100 ? (sw / 10).toFixed(1) : Math.round(sw / 10)} %`), ' of the snow swept'); }
  }

  // =====================================================================
  // pause menu
  // =====================================================================
  const menuTitle = h('h2');
  const menuKicker = h('span', 'kicker');
  const menuBack = button('icon-btn felt back', [icon('back')], () => { ctx.sound('click'); showMenu('main'); }, 'Back');
  const menuBody = h('div', 'panel-scroll');
  const planks = h('div', 'planks');
  const postTitle = h('h2');
  // a signpost with a plank for every page, and the page beside it (on small screens: one or the other)
  const menu = h('section', 'panel menu',
    h('nav', 'post', h('div', 'post-head', postTitle, button('icon-btn felt post-close', [icon('close')], () => ctx.close(), 'Close')), planks),
    h('div', 'page paper',
      h('header', 'panel-head', menuBack, h('div', 'panel-title', menuKicker, menuTitle),
        button('icon-btn felt', [icon('close')], () => ctx.close(), 'Close')),
      menuBody));
  menu.tabIndex = -1;
  menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Menu');
  let view: MenuView = 'main';
  let coopError = '', coopBusy = false;

  const plank = (ico: IconName, label: string, sub: string | null, to: MenuView | null, fn: () => void, cls = '') => {
    const b = button('plank ' + cls + (to === view ? ' on' : ''), [icon(ico), h('span', 'plank-text', h('span', 'plank-label', label), sub ? h('span', 'plank-sub', sub) : null)], () => { ctx.sound('click'); fn(); });
    if (to === view) b.setAttribute('aria-current', 'page');
    return b;
  };

  /** What this winter has come to so far: beside the signpost, where there is room. */
  function overview(): HTMLElement {
    const L = game.lakeDef(), s = st.player.stats, locks = L.centre.locks;
    const cell = (label: string, value: string) => h('div', 'stat', h('div', 'stat-v', value), h('div', 'stat-l', label));
    const kinds = CATALOGUE.reduce((n, f) => n + (st.player.found[f.id] > 0 ? 1 : 0), 0);
    const free = pic(L.centre.model, 'freed'); free.style.clipPath = `inset(0 ${(100 - Math.min(1, st.hullFreed / locks) * 100).toFixed(1)}% 0 0)`;
    return h('div', 'overview',
      h('div', 'lake-photo big', pic('lake-' + L.id)),
      h('div', 'ov-hull', h('div', 'hull-pics', pic(L.centre.model, 'frozen'), free),
        h('div', null, h('b', null, `${st.hullFreed} of ${locks}`), ` pieces of the ${L.centre.label.toLowerCase()} are free of the ice`)),
      h('div', 'stat-grid', cell('Time on the ice', fmtTime(st.lake.playS)), cell('Coins earned', fmt(st.player.totalEarned)), cell('Snow swept', `${Math.round(game.sweptShare() * 100)} %`),
        cell('Blocks cut', fmt(s.blocks)), cell('Kinds of finds', `${kinds} of ${CATALOGUE.length}`), cell('Best combo', '×' + fmt(Math.max(1, s.bestCombo)))));
  }

  function showMenu(v: MenuView): void {
    view = v;
    menu.dataset.view = v;
    toggle(menuBack, 'gone', v === 'main');
    clear(menuBody);
    const inPlay = st.mode === 'play', intro = st.mode === 'intro', spring = st.mode === 'spring';
    const Ld = game.lakeDef();
    const kinds = CATALOGUE.reduce((n, f) => n + (st.player.found[f.id] > 0 ? 1 : 0), 0);
    postTitle.textContent = intro ? 'Thaw' : spring ? 'Spring' : 'Paused';
    planks.replaceChildren(...[
      intro ? null : plank('play', spring ? 'Back to the lake' : 'Resume', null, null, () => ctx.close(), 'primary'),
      plank('gear', 'Settings', 'Picture, sound, steering, name', 'settings', () => showMenu('settings')),
      plank('journal', 'Journal', `${st.lake.pages.length} of ${STORY[Ld.id].pages.length} pages · ${kinds} of ${CATALOGUE.length} finds`, 'journal', () => showMenu('journal')),
      intro ? null : plank('lake', 'Lakes', `${LAKE_IDS.filter((id) => game.lakeOpen(id)).length} of ${LAKE_IDS.length} are open`, 'lakes', () => showMenu('lakes')),
      plank('people', 'Play together', coopSub(), 'coop', () => showMenu('coop')),
      inPlay ? plank('map', 'Map', null, null, () => ctx.open('map')) : null,
      plank('help', 'How to play', null, 'howto', () => showMenu('howto')),
      intro ? null : plank('camera', 'Film a clip', null, null, () => { ctx.close(); game.setRecording(true); }, 'quiet'),
      plank('restart', spring ? 'Start a new winter' : 'Start over', null, 'reset', () => showMenu('reset'), 'quiet'),
    ].filter((x): x is HTMLButtonElement => x !== null));
    if (v === 'main') {
      menuKicker.textContent = Ld.name.replace(/^the /, 'The '); menuTitle.textContent = spring ? 'Spring at last' : 'Your winter so far';
      menuBody.append(overview());
    } else if (v === 'settings') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Settings';
      menuBody.append(settingsView());
    } else if (v === 'lakes') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Lakes';
      menuBody.append(h('p', 'lead', 'New lakes open as your tools reach deeper ice. You set off from the cabin, or from any lake that is already in spring.'), lakeCards());
    } else if (v === 'journal') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Journal';
      menuBody.append(journalView());
    } else if (v === 'coop') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'Play together';
      menuBody.append(coopView());
    } else if (v === 'howto') {
      menuKicker.textContent = 'Menu'; menuTitle.textContent = 'How to play';
      menuBody.append(howtoView());
    } else if (v === 'reset') {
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

  // ----- journal: the pages found on this lake, and everything taken out of the ice -----
  function journalView(): HTMLElement {
    const box = h('div'), Ld = game.lakeDef(), pages = STORY[Ld.id].pages;
    const list = h('div', 'journal');
    pages.forEach((pg, i) => {
      const has = st.lake.pages.includes(i);
      list.append(h('article', 'jpage' + (has ? ' found' : ''),
        h('h4', null, has ? pg.title.replace(/^.*· /, '') : `Page ${i + 1}`),
        h('p', null, has ? pg.text : 'Still frozen somewhere in the ice.')));
    });
    let kinds = 0;
    const cats: HTMLElement[] = [];
    // this lake's finds first, then the others
    for (const id of [Ld.id, ...LAKE_IDS.filter((o) => o !== Ld.id)]) {
      const cat = h('div', 'catalogue'), all = findsOf(id);
      let here = 0;
      for (const f of all) {
        const n = st.player.found[f.id] ?? 0;
        if (n > 0) { kinds++; here++; }
        const z = Math.max(1, Math.min(5, f.depth));
        const art = pic('find-' + f.id); art.loading = 'lazy';
        cat.append(h('div', 'cat' + (n > 0 ? ' has' : ''),
          h('div', 'cat-pic', art, n > 1 ? h('span', 'cat-n', '×' + fmt(n)) : null),
          h('div', 'cat-name', n > 0 ? f.name : '? ? ?'),
          h('div', 'cat-sub', n > 0 ? `${RARITY[z]} · ${fmt(f.value)}` : `In ${ZONE_NAMES[z].toLowerCase()}`)));
      }
      cats.push(h('h4', 'cat-lake', `${LAKES[id].name} · ${here} of ${all.length}`), cat);
    }
    box.append(
      h('h3', 'section', Ld.pagesName.replace(/^the /, 'The ')),
      h('p', 'note', `Six pages of ${Ld.pagesName} are frozen in ${Ld.id === 'home' ? 'the lake' : Ld.name}, each deeper than the last.`), list,
      h('h3', 'section', `Out of the ice · ${kinds} of ${CATALOGUE.length}`), ...cats);
    return box;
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
      sw('Shake and vibration', 'On landings and when the ice cracks', 'camShake'),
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
  const cardBox = h('section', 'card paper');
  cardBox.tabIndex = -1;
  cardBox.setAttribute('role', 'dialog');
  const queue: Card[] = [];
  let current: Card | null = null;

  function showCard(c: Card): void {
    if (current || ctx.panel !== 'none') { queue.push(c); return; }
    current = c;
    cardBox.className = 'card paper' + (c.parchment ? ' parchment' : '') + (c.photo ? ' with-photo' : '');
    cardBox.replaceChildren(
      c.photo ? h('div', 'lake-photo big', pic(c.photo)) : '',
      c.pic ? h('div', 'card-pic', pic(c.pic)) : '',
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
    showCard({ photo: 'lake-' + e.id, kicker: e.first ? 'A new lake' : 'Back on', title: L.name, text: L.arrive, ok: e.first ? 'Off you go' : 'Continue' });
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
