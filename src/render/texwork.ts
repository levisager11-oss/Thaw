// The textures' pixels are made by two workers as soon as the game starts, so the main thread can build the lake,
// the land and the models at the same time (on a phone that takes the textures' second or so off the start).
// Where workers are missing or fail, the main thread makes them itself: the pixels are the same either way.
import { texData, TEX_SIZE, type TexKind } from './texgen';
import TexWorker from './texgen.worker?worker&inline';

export type TexPixels = Record<TexKind, Uint8Array>;

/** How long to wait for the workers before making the rest on the main thread. */
const GIVE_UP_MS = 12000;

export interface TexJob {
  /** Kept once every worker runs (or there are none): from then on they work while this thread is busy. */
  running: Promise<void>;
  /** The pixels of all four textures. */
  ready: Promise<TexPixels>;
}

/** Start making the textures; `cracks` is the size of the crack texture the quality needs. */
export function startTextures(cracks: number): TexJob {
  const size: Record<TexKind, number> = { ...TEX_SIZE, cracks };
  const kinds = Object.keys(size) as TexKind[];
  const got: Partial<TexPixels> = {};
  // the cracks take about as long as the other three together: a worker each
  const jobs: TexKind[][] = [['cracks'], ['noise', 'bubbles', 'floes']];
  const workers: Worker[] = [];
  let up = 0, onRunning = () => {};
  const running = new Promise<void>((go) => { onRunning = go; });
  const ready = new Promise<TexPixels>((resolve) => {
    let done = false, timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (done) return;
      done = true;
      onRunning();
      if (timer !== null) clearTimeout(timer);
      for (const w of workers) w.terminate();
      // whatever no worker delivered is made here
      for (const k of kinds) got[k] ??= texData(k, size[k]);
      resolve(got as TexPixels);
    };
    try {
      for (const list of jobs) {
        const w = new TexWorker();
        workers.push(w);
        w.onmessage = (e: MessageEvent<{ kind: TexKind; data: Uint8Array; hello?: boolean }>) => {
          if (e.data.hello) { if (++up === jobs.length) onRunning(); return; }
          const { kind, data } = e.data;
          if (data instanceof Uint8Array && data.length === size[kind] * size[kind] * 4) got[kind] = data;
          if (kinds.every((k) => got[k])) finish();
        };
        w.onerror = (e) => { e.preventDefault(); finish(); };
        w.postMessage(list.map((kind) => ({ kind, n: size[kind] })));
      }
      timer = setTimeout(finish, GIVE_UP_MS);
    } catch {
      finish();
    }
  });
  return { running, ready };
}
