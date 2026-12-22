// The whole interface of Thaw, as plain DOM over the game's canvas.
// createUI builds it into #ui; frame() is called every animation frame and only touches what changed.
//
// Keys handled here: Esc (menu, back, close), E / Enter at the cabin (trade), M (map), J (journal),
// 1 / 2 / 3 (place a crew, machine, lamp), and H / Esc in promo recording mode (bring the interface back).
// While a panel is open, #ui has data-panel="shop|menu|map|card" (otherwise "none"), and key presses
// do not travel on to the game (except with the map, which leaves the skater free).
import '@fontsource/josefin-sans/latin-600.css';
import '@fontsource/josefin-sans/latin-700.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-500.css';
import '@fontsource/jost/latin-600.css';
import '@fontsource/jost/latin-700.css';
import '@fontsource/caveat/latin-600.css';
import './styles.css';
import type { StationKind } from '../core/config';
import type { GameAPI, GameState } from '../core/types';
import type { Ctx, MenuView, Panel } from './ctx';
import { h } from './dom';
import { fmt, tapGuard } from './format';
import { createHud } from './hud';
import { createPanels } from './panels';
import { createPopups } from './popups';
import { createFinale, createIntro } from './screens';
import { createTouch } from './touch';

const STATION_KEYS: StationKind[] = ['crew', 'machine', 'lamp'];
const NOT_ME = new Set(['crew', 'machine', 'lamp']);

export function createUI(game: GameAPI, root: HTMLElement): { frame(dt: number): void; dispose(): void } {
  const st = game.state;
  root.classList.add('thaw-ui');
  root.dataset.panel = 'none';

  const ctx: Ctx = {
    game, root, panel: 'none', touchSeen: false,
    open, close,
    toast: (text, kind) => popups.toast(text, kind),
    sound: (s) => game.bus.emit('ui', { sound: s }),
    isMe: (by) => !by || by === 'me' || by === 'local' || by === game.net.id || (!NOT_ME.has(by) && !st.remotes.has(by)),
    playerName: () => st.settings.name.trim().slice(0, 16) || 'Skater',
  };

  const hud = createHud(ctx);
  const popups = createPopups(ctx);
  const panels = createPanels(ctx);
  const touch = createTouch(ctx);
  const intro = createIntro(ctx);
  const finale = createFinale(ctx);
  const recDot = h('div', null, h('i'), h('span', null, 'REC'));
  recDot.id = 'rec-dot';
  root.append(hud.el, touch.el, popups.el, intro.el, finale.el, panels.el, recDot);

  // ---------- panels ----------
  const panelEl = (p: Panel) => (p === 'shop' ? panels.shop : p === 'menu' ? panels.menu : p === 'map' ? panels.map : p === 'card' ? panels.card : null);

  function open(panel: Panel, view?: MenuView): void {
    if (panel === 'none') { close(); return; }
    if (ctx.panel !== 'none' && ctx.panel !== panel) shut(false);
    const fresh = ctx.panel !== panel;
    ctx.panel = panel;
    root.dataset.panel = panel;
    touch.release();
    if (panel === 'shop') { panels.renderShop(); game.setPaused(false); }
    else if (panel === 'menu') { panels.showMenu(view ?? 'main'); if (st.mode === 'play') game.setPaused(true); }
    else if (panel === 'map') panels.drawMap();
    else if (panel === 'card') { if (st.mode === 'play') game.setPaused(true); }
    const el = panelEl(panel);
    if (fresh && el) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
    el?.focus({ preventScroll: true });
  }

  /** Close what is open, without the sound and the focus change when another panel follows. */
  function shut(last: boolean): void {
    const prev = ctx.panel;
    if (prev === 'none') return;
    ctx.panel = 'none';
    root.dataset.panel = 'none';
    if ((prev === 'menu' || prev === 'card') && st.mode === 'play') game.setPaused(false);
    if (prev === 'card') panels.cardClosed();
    if (last) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      (document.getElementById('game') as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }
  function close(): void {
    if (ctx.panel === 'none') return;
    ctx.sound('close');
    shut(true);
  }

  panels.el.querySelector('.scrim')!.addEventListener('click', () => close());
  // keys pressed inside a panel or a screen stay there (typing a name must not steer the skater)
  for (const el of [panels.shop, panels.menu, panels.card, intro.el, finale.el]) {
    el.addEventListener('keydown', (e) => e.stopPropagation());
  }

  // ---------- keys ----------
  const isTyping = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
  const eat = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); };

  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const inside = e.target instanceof Node && root.contains(e.target);

    if (isTyping(e.target)) {
      if (k === 'Escape') { (e.target as HTMLElement).blur(); eat(e); if (ctx.panel !== 'none') back(); }
      return; // the field's own listeners get the key; the panel stops it from travelling on
    }

    if (st.recording) {
      if (k === 'h' || k === 'Escape') { eat(e); game.setRecording(false); open('menu', 'main'); }
      return;
    }

    // a panel over everything
    if (ctx.panel !== 'none') {
      if (k === 'Escape') { eat(e); back(); return; }
      if (ctx.panel === 'card') { if (k === 'Enter' || k === ' ' || k === 'e') { eat(e); close(); } else if (!inside) e.stopPropagation(); return; }
      if (ctx.panel === 'shop' && k === 'e' && !e.repeat) { eat(e); close(); return; }
      if (ctx.panel === 'map') { if (k === 'm' && !e.repeat) { eat(e); close(); } return; } // the skater stays free
      if (ctx.panel === 'menu' && !e.repeat) {
        if (k === 'j' && st.mode !== 'intro') { eat(e); panels.view === 'journal' ? close() : panels.showMenu('journal'); return; }
      }
      if (!inside) e.stopPropagation();
      return;
    }

    if (st.mode === 'intro') {
      if (k === 'Tab' || k === 'Shift') return;
      const wasReady = intro.ready;
      intro.key(e);
      if (!wasReady || k === 'Enter' || k === ' ') { if (!inside || !wasReady) e.preventDefault(); }
      e.stopPropagation();
      return;
    }

    if (finale.open) {
      if (k === 'Tab' || k === 'Shift') return;
      if (inside && (k === 'Enter' || k === ' ')) return; // buttons of the last card
      eat(e); finale.key(e);
      return;
    }

    if (e.repeat) return;
    if (k === 'Escape') { eat(e); ctx.sound('open'); open('menu', 'main'); return; }
    if (st.mode !== 'play') return;
    if (k === 'm') { eat(e); ctx.sound('open'); open('map'); return; }
    if (k === 'j') { eat(e); ctx.sound('open'); open('menu', 'journal'); return; }
    if ((k === 'e' || k === 'Enter') && st.nearShore) { eat(e); ctx.sound('open'); open('shop'); return; }
    if (k === '1' || k === '2' || k === '3') {
      const kind = STATION_KEYS[Number(k) - 1];
      if (st.player.inventory[kind] > 0) { eat(e); hud.place(kind); }
    }
  }

  /** Esc: one step back in the menu, else close. */
  function back(): void {
    if (ctx.panel === 'menu' && panels.view !== 'main') { ctx.sound('click'); panels.showMenu('main'); panels.menu.focus({ preventScroll: true }); }
    else close();
  }

  window.addEventListener('keydown', onKey, true);

  // ---------- first touch, first sound ----------
  let unlocked = false;
  const unlock = () => { if (!unlocked) { unlocked = true; game.audio.unlock(); } };
  const sawTouch = () => { if (!ctx.touchSeen) { ctx.touchSeen = true; root.classList.add('touch'); } };
  const onPointer = (e: PointerEvent) => {
    unlock();
    if (e.pointerType === 'touch') sawTouch();
  };
  const onTouch = () => { unlock(); sawTouch(); };
  const onAnyKey = () => unlock();
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('touchstart', onTouch, { capture: true, passive: true });
  window.addEventListener('keydown', onAnyKey, true);

  // taps on the title skip its lines; taps on the ending turn the page. Both act as the finger goes down,
  // so the same tap's click (it comes after the lift) must not press the buttons that this brings up.
  const guard = tapGuard();
  const spend = (e: PointerEvent) => { if (e.pointerType !== 'mouse') guard.spend(e.pointerId); };
  const onDownFirst = () => guard.down();
  // the events' own times: on a busy frame the click is handled long after the lift, but stamped with it
  const onUp = (e: PointerEvent) => guard.up(e.pointerId, e.timeStamp);
  const onClick = (e: MouseEvent) => { if (guard.drop(e.timeStamp)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  window.addEventListener('pointerdown', onDownFirst, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('click', onClick, true);
  intro.el.addEventListener('pointerdown', (e) => {
    if (!intro.ready) { intro.skip(); e.preventDefault(); spend(e); }
  });
  finale.el.querySelector<HTMLElement>('.ending')!.addEventListener('pointerdown', (e) => {
    if (!(e.target instanceof Element && e.target.closest('button')) && finale.tap()) spend(e);
  });

  // ---------- events ----------
  const offs: (() => void)[] = [];
  offs.push(game.bus.on('leaveShore', () => { if (ctx.panel === 'shop') close(); }));

  // ---------- every frame ----------
  let mode: GameState['mode'] | '' = '';
  let rec: boolean | null = null, near: boolean | null = null, paused: boolean | null = null;
  let welcomed = false;

  function frame(dt: number): void {
    if (st.mode !== mode) {
      const prev = mode;
      mode = st.mode;
      root.classList.remove('m-intro', 'm-play', 'm-finale', 'm-spring');
      root.classList.add('m-' + mode);
      if (mode === 'intro') { intro.restart(); finale.reset(); welcomed = false; if (ctx.panel !== 'none') shut(true); }
      if (mode === 'play') hud.snapCoins();
      if (mode !== 'play' && (ctx.panel === 'shop' || ctx.panel === 'map')) shut(true);
      if (prev === 'intro' && mode !== 'intro' && ctx.panel === 'menu') shut(true);
    }
    if (st.recording !== rec) {
      rec = st.recording;
      root.classList.toggle('rec', rec);
      if (rec && ctx.panel !== 'none') shut(true);
      if (rec) touch.release();
    }
    if (st.nearShore !== near) { near = st.nearShore; root.classList.toggle('near-shore', near); }
    if (st.paused !== paused) { paused = st.paused; root.classList.toggle('paused', paused); }

    if (mode === 'intro') intro.frame(dt);
    if (mode === 'play') {
      hud.frame(dt);
      if (!welcomed) {
        welcomed = true;
        const n = Math.floor(game.offlineEarned);
        if (n > 0) {
          game.offlineEarned = 0;
          panels.showCard({ pic: 'crew', kicker: 'Welcome back', title: `+${fmt(n)} coins`, text: 'While you were away your crews kept cutting and hauling. This is what they earned.', ok: 'Thank them' });
        }
      }
    }
    touch.frame(mode === 'play' && ctx.touchSeen && ctx.panel === 'none' && !st.recording && !st.paused);
    popups.frame(dt);
    panels.frame(dt);
    finale.frame(dt);
  }

  frame(0);

  return {
    frame,
    dispose() {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('touchstart', onTouch, true);
      window.removeEventListener('keydown', onAnyKey, true);
      window.removeEventListener('pointerdown', onDownFirst, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('click', onClick, true);
      offs.forEach((f) => f());
      hud.dispose(); popups.dispose(); panels.dispose(); finale.dispose();
      root.replaceChildren();
      root.classList.remove('thaw-ui', 'm-intro', 'm-play', 'm-finale', 'm-spring', 'touch', 'rec', 'near-shore', 'paused');
      delete root.dataset.panel;
    },
  };
}
