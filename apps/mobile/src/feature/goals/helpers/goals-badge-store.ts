import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

const BADGE_KEY = 'goals-tab:streak-badge';

let badge: string | null = Storage.getItemSync(BADGE_KEY) || null;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function setBadge(next: string | null) {
  if (badge === next) return;

  badge = next;
  Storage.setItemSync(BADGE_KEY, next ?? '');
  listeners.forEach((listener) => listener());
}

/** Shows the streak count on the Goals tab until the learner next opens it. */
export function showGoalsBadge(label: string) {
  setBadge(label);
}

export function clearGoalsBadge() {
  setBadge(null);
}

/** The Goals tab badge text, or null when there is none. */
export function useGoalsBadge() {
  return useSyncExternalStore(subscribe, () => badge);
}
