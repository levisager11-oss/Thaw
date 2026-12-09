// Keyboard, mouse and gamepad, merged with the touch controls into one InputState.
import type { InputState, TouchInput } from './types';

const STEER_RAMP_S = 0.12;   // a key press reaches full steer in this time: no twitching, still quick
const DEAD = 0.14;           // dead zone of sticks

export function createInput(target: HTMLElement, touch: TouchInput): { state: InputState; frame(dt: number): void; dispose(): void } {
  const state: InputState = { steer: 0, throttle: 0, drift: false, action: false, jumpQueued: false, targetHeading: null };
  const keys = new Set<string>();
  let mouseAction = false;
  let keySteer = 0;            // the smoothed keyboard steer
  let padJump = false;         // last frame's jump button, to catch the press

  const typing = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (!t || !t.tagName) return false;
    return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable === true;
  };
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyF']);
  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!GAME_KEYS.has(e.code)) return;
    if (SCROLL_KEYS.has(e.code)) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) state.jumpQueued = true;
    keys.add(e.code);
  };
  const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code); };
  const onMouseDown = (e: MouseEvent) => { if (e.button === 0) mouseAction = true; };
  const onMouseUp = (e: MouseEvent) => { if (e.button === 0) mouseAction = false; };
  const clear = () => {
    keys.clear(); mouseAction = false; keySteer = 0; padJump = false;
    state.steer = 0; state.throttle = 0; state.drift = false; state.action = false; state.jumpQueued = false;
  };
  const onVisibility = () => { if (document.hidden) clear(); };
  const onContext = (e: Event) => e.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('visibilitychange', onVisibility);
  target.addEventListener('mousedown', onMouseDown);
  target.addEventListener('contextmenu', onContext);

  const dz = (v: number) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

  function readPad(): { steer: number; throttle: number; drift: boolean; action: boolean; jump: boolean } | null {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i: number) => p.buttons[i]?.pressed === true;
      const v = (i: number) => p.buttons[i]?.value ?? 0;
      const steer = dz(p.axes[0] ?? 0) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      let throttle = -dz(p.axes[1] ?? 0) + v(7) - v(6) + (b(12) ? 1 : 0) - (b(13) ? 1 : 0);
      throttle = Math.max(-1, Math.min(1, throttle));
      const out = { steer: Math.max(-1, Math.min(1, steer)), throttle, drift: b(1), action: b(2) || b(5), jump: b(0) };
      if (out.steer || out.throttle || out.drift || out.action || out.jump) return out;
    }
    return null;
  }

  function frame(dt: number): void {
    if (!(dt > 0)) dt = 1 / 60;
    // keyboard
    const kl = keys.has('KeyA') || keys.has('ArrowLeft'), kr = keys.has('KeyD') || keys.has('ArrowRight');
    const want = (kr ? 1 : 0) - (kl ? 1 : 0);
    const step = dt / STEER_RAMP_S;
    // letting go, or turning the other way, comes back twice as fast as leaning in
    const rate = want === 0 || Math.sign(want) !== Math.sign(keySteer) ? step * 2 : step;
    keySteer += Math.max(-rate, Math.min(rate, want - keySteer));
    let steer = keySteer;
    let throttle = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let drift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let action = keys.has('KeyE') || keys.has('KeyF') || mouseAction;

    // gamepad
    const pad = readPad();
    if (pad) {
      if (Math.abs(pad.steer) > Math.abs(steer)) steer = pad.steer;
      if (Math.abs(pad.throttle) > Math.abs(throttle)) throttle = pad.throttle;
      drift ||= pad.drift; action ||= pad.action;
      if (pad.jump && !padJump) state.jumpQueued = true;
    }
    padJump = pad?.jump === true;

    // touch
    if (touch.stickActive) {
      const sx = dz(touch.stickX), sy = touch.stickY;
      if (Math.abs(sx) > Math.abs(steer)) steer = sx;
      // a thumb resting on the stick skates: anything but a clear pull back is a full push
      const t = sy < -0.45 ? -1 : sy > -0.2 ? 1 : 0;
      if (Math.abs(t) > Math.abs(throttle)) throttle = t;
    }
    drift ||= touch.drift; action ||= touch.action;
    if (touch.jumpQueued) { state.jumpQueued = true; touch.jumpQueued = false; }

    state.steer = Math.max(-1, Math.min(1, steer));
    state.throttle = Math.max(-1, Math.min(1, throttle));
    state.drift = drift;
    state.action = action;
    state.targetHeading = null;
  }

  function dispose(): void {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clear);
    window.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('visibilitychange', onVisibility);
    target.removeEventListener('mousedown', onMouseDown);
    target.removeEventListener('contextmenu', onContext);
  }

  return { state, frame, dispose };
}
