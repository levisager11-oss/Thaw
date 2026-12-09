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

/** A hexagonal crystal with an icon in it (tools, shop cards, finds). */
export function crystal(ico: HTMLElement | null, cls = ''): HTMLSpanElement {
  const c = document.createElement('span');
  c.className = 'crystal ' + cls;
  if (ico) c.append(ico);
  return c;
}
