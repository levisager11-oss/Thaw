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
