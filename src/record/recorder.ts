// Promo clips: records the game's picture (and nothing of the interface) into a video file.
import type { Bus } from '../core/types';

export class Recorder {
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private dot: HTMLElement | null = null;
  constructor(private canvas: HTMLCanvasElement, private bus: Bus) {}

  get recording(): boolean { return this.rec !== null; }

  toggle(): void { if (this.rec) this.stop(); else this.start(); }

  start(): void {
    if (this.rec) return;
    if (typeof MediaRecorder === 'undefined' || !this.canvas.captureStream) {
      this.bus.emit('toast', { text: 'This browser cannot record the picture.', kind: 'warn' });
      return;
    }
    const types = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const type = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    try {
      const stream = this.canvas.captureStream(60);
      this.rec = new MediaRecorder(stream, { mimeType: type || undefined, videoBitsPerSecond: 16_000_000 });
    } catch { this.rec = null; this.bus.emit('toast', { text: 'Recording could not start.', kind: 'warn' }); return; }
    this.chunks = [];
    const rec = this.rec;
    rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(this.chunks, { type: rec.mimeType || 'video/webm' });
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      a.href = URL.createObjectURL(blob);
      a.download = `thaw-${stamp}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    };
    rec.start(1000);
  }

  stop(): void {
    if (!this.rec) return;
    try { this.rec.stop(); } catch { /* already stopped */ }
    this.rec = null;
  }

  /** Keep the red dot in step. */
  frame(mode: boolean): void {
    this.dot ??= document.getElementById('rec-dot');
    this.dot?.classList.toggle('on', mode && this.recording);
  }
}
