// Small pure helpers of the interface: numbers, times, compass bearings. No DOM in here (tests/ui.test.ts).
import type { CargoItem } from '../core/types';

/** 1234 → "1,234"; from 100 000 on "123k"; from a million on "1.2M". */
export function fmt(n: number): string {
  if (!isFinite(n)) return '0';
  const neg = n < 0 ? '-' : '';
  const v = Math.abs(n);
  if (v >= 1e9) return neg + trim1(v / 1e9) + 'B';
  if (v >= 1e6) return neg + trim1(v / 1e6) + 'M';
  if (v >= 1e5) return neg + Math.floor(v / 1e3) + 'k';
  return neg + group(Math.floor(v));
}
/** One decimal, cut (never rounded up past what the player has), without a trailing ".0". */
function trim1(v: number): string {
  const t = Math.floor(v * 10) / 10;
  return t >= 100 || t % 1 === 0 ? String(Math.floor(t)) : t.toFixed(1);
}
function group(v: number): string {
  const s = String(v);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ',';
    out += s[i];
  }
  return out;
}

/** 3725 → "1 h 02 min"; 125 → "2 min 05 s"; 42 → "42 s". */
export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(sec).padStart(2, '0')} s`;
  return `${sec} s`;
}

/** Into -π..π. */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Compass bearing from one point of the lake to another, in the game's heading convention:
 * 0 looks along -z (north), positive turns right (+x is east, π/2).
 */
export function bearing(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}

/** Where a bearing sits relative to where the skater looks: 0 ahead, positive to the right, -π..π. */
export function relBearing(heading: number, b: number): number {
  return wrapAngle(b - heading);
}

/** Slots in use on a sled or in a pile. */
export function slotsUsed(cargo: CargoItem[]): number {
  let n = 0;
  for (const c of cargo) n += c.slots;
  return n;
}

/** "360", "540" … for a spin in radians (to the nearest half turn). */
export function spinName(spin: number): string {
  return String(Math.round(Math.abs(spin) / Math.PI) * 180);
}

/** Room codes: letters, digits, "-" and "_", upper case, at most 32. */
export function cleanCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
}

/** What went wrong in co-op, in plain words. */
export function netErrorText(reason: string | undefined): string {
  switch (reason) {
    case 'no_room': return 'There is no lake with that code. Check it with your friend.';
    case 'full': return 'That lake is full: four skaters are already on it.';
    case 'host_left': return 'The host left, so their lake closed.';
    case 'offline': return 'You seem to be offline. Check your connection and try again.';
    case 'bad_code': return 'That code does not look right.';
    case 'taken': return 'That lake is already open. Try again in a moment.';
    case 'not_set_up': return 'Playing together is not set up for this copy of the game yet.';
    default: return 'Could not connect. Please try again in a moment.';
  }
}

/** Time of day in words, from lake.time (0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight). */
export function dayPart(t: number): 'day' | 'night' {
  const f = ((t % 1) + 1) % 1;
  return f < 0.5 ? 'day' : 'night';
}

/**
 * A phone sends its click for a tap only after the finger is lifted, at the same spot. When that tap already
 * did its work as the finger went down (it skipped the title's lines, or turned the ending's last page), the
 * button this brought up under the finger must not be pressed by the same tap. Fed from the window:
 * down() on every finger-down, spend(id) when a finger-down did something, up(id, t) on finger-up; drop(t)
 * is true for that tap's own click (once, within `ms` of the lift).
 */
export function tapGuard(ms = 500) {
  let spent = -1, upT = -Infinity;
  return {
    down(): void { spent = -1; upT = -Infinity; },
    spend(id: number): void { spent = id; },
    up(id: number, t: number): void { if (id === spent) { spent = -1; upT = t; } },
    drop(t: number): boolean {
      if (t - upT >= ms) return false;
      upT = -Infinity;
      return true;
    },
  };
}
