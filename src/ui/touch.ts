// Touch controls: a stick that appears under the left thumb, and Tool / Drift / Jump on the right.
import type { Ctx } from './ctx';
import { h, icon, ringArt } from './dom';
import { pic } from './pics';

const STICK_R = 58;      // px the knob travels
const DEAD = 0.12;

export function createTouch(ctx: Ctx) {
  const touch = ctx.game.touch;

  const knob = h('div', 'stick-knob');
  const base = h('div', 'stick-base', h('i', 'sb-n'), h('i', 'sb-e'), h('i', 'sb-s'), h('i', 'sb-w'), knob);
  const zone = h('div', 'stick-zone', base);
  const toolIco = h('span', 'tb-ico');
  const ring = ringArt();
  const toolBtn = h('div', 'tbtn tbtn-tool felt', toolIco, h('span', 'tb-label', 'Tool'), ring.el);
  const driftBtn = h('div', 'tbtn tbtn-drift felt', icon('drift'), h('span', 'tb-label', 'Drift'));
  const jumpBtn = h('div', 'tbtn tbtn-jump felt', icon('jump'), h('span', 'tb-label', 'Jump'));
  const buttons = h('div', 'tbtns', driftBtn, jumpBtn, toolBtn);
  const el = h('div', 'touch', zone, buttons);
  for (const b of [toolBtn, driftBtn, jumpBtn]) { b.setAttribute('role', 'button'); }
  toolBtn.setAttribute('aria-label', 'Use tool'); driftBtn.setAttribute('aria-label', 'Drift'); jumpBtn.setAttribute('aria-label', 'Jump');

  let stickId = -1, ox = 0, oy = 0;
  let toolShown = -1;

  const releaseStick = () => {
    stickId = -1;
    touch.stickActive = false; touch.stickX = 0; touch.stickY = 0;
    base.classList.remove('on');
  };

  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== -1 || e.pointerType === 'mouse') return;
    e.preventDefault();
    stickId = e.pointerId;
    try { zone.setPointerCapture(e.pointerId); } catch { /* the pointer is gone already */ }
    const r = zone.getBoundingClientRect();
    ox = e.clientX; oy = e.clientY;
    // keep the whole base on screen
    const bx = Math.max(STICK_R + 8, Math.min(r.width - STICK_R - 8, ox - r.left));
    const by = Math.max(STICK_R + 8, Math.min(r.height - STICK_R - 8, oy - r.top));
    ox = bx + r.left; oy = by + r.top;
    base.style.transform = `translate3d(${bx}px,${by}px,0)`;
    knob.style.transform = 'translate3d(0,0,0)';
    base.classList.add('on');
    touch.stickActive = true; touch.stickX = 0; touch.stickY = 0;
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    e.preventDefault();
    let dx = (e.clientX - ox) / STICK_R, dy = (e.clientY - oy) / STICK_R;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    knob.style.transform = `translate3d(${(dx * STICK_R).toFixed(1)}px,${(dy * STICK_R).toFixed(1)}px,0)`;
    // a small dead zone, then the full range
    const live = (v: number) => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * (Math.abs(v) - DEAD)) / (1 - DEAD));
    touch.stickX = live(dx);
    touch.stickY = live(-dy);
  });
  const stickEnd = (e: PointerEvent) => { if (e.pointerId === stickId) releaseStick(); };
  zone.addEventListener('pointerup', stickEnd);
  zone.addEventListener('pointercancel', stickEnd);
  zone.addEventListener('lostpointercapture', stickEnd);

  function hold(btn: HTMLElement, set: (on: boolean) => void): () => void {
    let id = -1;
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; btn.classList.remove('down'); set(false); };
    btn.addEventListener('pointerdown', (e) => {
      if (id !== -1) return;
      e.preventDefault();
      id = e.pointerId;
      try { btn.setPointerCapture(e.pointerId); } catch { /* gone */ }
      btn.classList.add('down');
      set(true);
    });
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    return () => { id = -1; btn.classList.remove('down'); set(false); };
  }
  const relTool = hold(toolBtn, (on) => { touch.action = on; });
  const relDrift = hold(driftBtn, (on) => { touch.drift = on; });
  const relJump = hold(jumpBtn, (on) => { if (on) touch.jumpQueued = true; });

  // no long-press menus, no selection, no double-tap zoom on the controls
  for (const e of ['contextmenu', 'selectstart', 'dblclick', 'gesturestart'] as const) el.addEventListener(e, (ev) => ev.preventDefault());
  el.addEventListener('touchstart', (ev) => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });
  el.addEventListener('touchmove', (ev) => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });

  let live = false;

  return {
    el,
    /** Let go of everything (a panel opened, or the controls are hidden). */
    release() { releaseStick(); relTool(); relDrift(); relJump(); touch.jumpQueued = false; },
    frame(active: boolean) {
      if (active !== live) {
        live = active;
        el.classList.toggle('on', active);
        if (!active) this.release();
      }
      const t = ctx.game.state.player.tool;
      if (t !== toolShown) { toolShown = t; toolIco.replaceChildren(pic('tool-' + t)); }
      const b = ctx.game.state.body;
      ring.set(b.cutting ? b.cutProgress : 0);
    },
  };
}
