import type { Bus, GameEvents } from './types';

export function createBus(): Bus {
  const subs = new Map<string, Set<(e: any) => void>>();
  return {
    on(type, fn) {
      let set = subs.get(type);
      if (!set) subs.set(type, (set = new Set()));
      set.add(fn as any);
      return () => set!.delete(fn as any);
    },
    emit<K extends keyof GameEvents>(type: K, e: GameEvents[K]) {
      const set = subs.get(type);
      if (!set) return;
      for (const fn of set) {
        try { fn(e); } catch (err) { console.error('[bus]', type, err); }
      }
    },
  };
}
