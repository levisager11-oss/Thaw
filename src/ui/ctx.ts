// What the parts of the interface share.
import type { GameAPI } from '../core/types';

export type Panel = 'none' | 'shop' | 'menu' | 'map' | 'card';
export type MenuView = 'main' | 'settings' | 'journal' | 'coop' | 'howto' | 'reset' | 'lakes';

export interface Ctx {
  game: GameAPI;
  root: HTMLElement;
  /** Which panel is open (one at a time). */
  panel: Panel;
  /** Whether a finger has touched the screen (then the touch controls show). */
  touchSeen: boolean;
  open(panel: Panel, view?: MenuView): void;
  close(): void;
  toast(text: string, kind?: 'info' | 'good' | 'warn'): void;
  /** A small interface sound, through the bus. */
  sound(s: 'click' | 'open' | 'close' | 'deny' | 'buy'): void;
  /** Whether the local player did it (events carry `by`). */
  isMe(by: string): boolean;
  playerName(): string;
}
