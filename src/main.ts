import { startThaw } from './game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;
const boot = document.getElementById('boot');

function fail(err: unknown): void {
  console.error(err);
  if (boot) { if (!boot.isConnected) document.body.append(boot); boot.style.letterSpacing = '0'; boot.style.padding = '24px'; boot.style.textAlign = 'center'; boot.textContent = 'Thaw could not start. It needs a browser with WebGL 2.'; }
}

startThaw(canvas, ui, () => boot?.remove()).catch(fail);
