import type { Quality } from './config';

/**
 * When to draw: with a cap (pictures per second), an animation frame that comes too soon is passed over, so a 60, 90
 * or 120 Hz screen gets about `cap` pictures a second. The count keeps its own beat (a 90 Hz screen alternates
 * draw-draw-skip rather than drawing every other frame), and after a slow frame or a pause it starts again from now.
 */
export class Pacer {
  private due = 0;

  /** `now`: the animation frame's time in ms; `cap`: pictures per second, 0 for every frame. */
  draw(now: number, cap: number): boolean {
    if (cap <= 0) { this.due = now; return true; }
    const step = 1000 / cap;
    if (now < this.due - 3) return false;   // too soon: the last picture stays a little longer
    // keep the beat, but never draw again sooner than a step after this one (after a slow frame or a pause)
    this.due = Math.max(this.due + step, now + step - 3);
    return true;
  }
}

/**
 * Pictures a second to draw (0: follow the screen). Recording is never capped; the battery saver holds everything
 * to 30; otherwise calm screens draw 30, and play 60 on touch devices.
 */
export function capFor(o: { recording: boolean; calm: boolean; touch: boolean; saver: boolean }): number {
  if (o.recording) return 0;
  if (o.saver || o.calm) return 30;
  return o.touch ? 60 : 0;
}

/** The quality a game starts (or is set) at: the battery saver always takes the lowest. */
export function startQualityFor(setting: Quality | 'auto', small: boolean, saver: boolean): Quality {
  if (saver) return 'low';
  if (setting !== 'auto') return setting;
  return small ? 'low' : 'medium';
}

/** Whether the automatic quality may raise resolution or quality: never under the battery saver. */
export const mayRaiseQuality = (saver: boolean): boolean => !saver;

/** The pixel ratio limit of the drawing: 1.5 under the battery saver, none otherwise. */
export const saverRatio = (saver: boolean): number => (saver ? 1.5 : Infinity);

/** Whether the picture-quality choice is locked: under the battery saver the lowest quality is always used (the player's own choice is kept and comes back when the saver is off). */
export const qualityLocked = (saver: boolean): boolean => saver;
