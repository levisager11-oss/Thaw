// The little pictures: everything the buyer sells and everything in the ice, drawn from the game's own models
// (promo/pictures.mjs makes them again), and a view of each lake.
import { h } from './dom';

const files = import.meta.glob('./pics/*.webp', { eager: true, query: '?no-inline', import: 'default' }) as Record<string, string>;

export const picUrl = (id: string): string => files[`./pics/${id}.webp`] ?? '';

/** A picture by its name: tool-0 … rig, skates-, sled-, broom-, block-1 … 5, crew, machine, lamp, ship, find-<id>, lake-<id>. */
export function pic(id: string, cls = ''): HTMLImageElement {
  const i = h('img', 'pic' + (cls ? ' ' + cls : ''));
  i.alt = ''; i.draggable = false; i.decoding = 'async';
  const src = picUrl(id);
  if (src) i.src = src; else i.style.visibility = 'hidden';
  return i;
}
