import { ICONS, type IconName } from './icons';

type Kid = Node | string | null | undefined | false;

/** Make an element: h('div', 'a b', child, 'text'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}

export function icon(name: IconName, cls = ''): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = 'ico ' + cls;
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name];
  return s;
}

export function button(cls: string, kids: Kid[], onClick: (e: MouseEvent) => void, label?: string): HTMLButtonElement {
  const b = h('button', cls, ...kids);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}

/** Set text only when it changed (the HUD calls this every frame). */
export function setText(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

export function toggle(e: HTMLElement, cls: string, on: boolean): void {
  if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on);
}

/** Play a one-shot CSS animation class again. */
export function retrigger(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

export function clear(e: HTMLElement): void { while (e.firstChild) e.removeChild(e.firstChild); }

/** The brass coin: a struck token with a snowflake on it. `sm` for small ones (prices, pop-ups). */
export function coinToken(size: '' | 'sm' = ''): HTMLSpanElement {
  const c = document.createElement('span');
  c.className = 'coin-tok' + (size ? ' ' + size : '');
  c.setAttribute('aria-hidden', 'true');
  c.append(icon('flake'));
  return c;
}

/** The ring round the tool that fills up while the ice is being cut. */
export function ringArt(): { el: HTMLElement; set(v: number): void } {
  const el = document.createElement('div');
  el.className = 'tool-ring';
  el.innerHTML = '<svg viewBox="0 0 92 92" aria-hidden="true"><path class="ring-fg" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" d="M46 4a42 42 0 1 1 0 84a42 42 0 1 1 0-84"/></svg>';
  const fg = el.querySelector('.ring-fg') as SVGPathElement;
  let shown = 0;
  return { el, set(v) { const q = Math.round(Math.max(0, Math.min(1, v)) * 100); if (q !== shown) { shown = q; fg.style.strokeDashoffset = String(100 - q); el.classList.toggle('busy', q > 0); } } };
}
