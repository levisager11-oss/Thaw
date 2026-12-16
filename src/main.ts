import { startThaw } from './game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const boot = document.getElementById('boot');

function fail(err: unknown): void {
  console.error(err);
  if (boot) { boot.style.letterSpacing = '0'; boot.style.padding = '24px'; boot.style.textAlign = 'center'; boot.textContent = 'Thaw could not start. It needs a browser with WebGL 2.'; }
}

function start(): void {
  try {
    startThaw(canvas, ui);
    boot?.remove();
  } catch (err) { fail(err); }
}

// Recording mode for promo videos (?record=1, see record/promo.ts); players never load it.
if (new URLSearchParams(location.search).get('record') === '1') void import('./record/promo').then((m) => m.startPromo(start));
else start();
