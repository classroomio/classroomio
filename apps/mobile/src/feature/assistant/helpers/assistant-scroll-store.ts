import { useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useAnimatedReaction, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const DIRECTION_THRESHOLD = 8;
const TOP_ZONE = 24;

let hidden = false;
let anchorOffset = 0;
let dragging = false;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

/** Shows or hides the Ask AI button. */
export function setAssistantHidden(next: boolean) {
  if (hidden === next) return;

  hidden = next;
  listeners.forEach((listener) => listener());
}

/** Whether the Ask AI button is hidden because the user scrolled down. */
export function useAssistantHidden() {
  return useSyncExternalStore(subscribe, () => hidden);
}

function trackScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
  const offset = event.nativeEvent.contentOffset.y;
  if (offset <= TOP_ZONE) {
    anchorOffset = offset;
    setAssistantHidden(false);
    return;
  }

  if (!dragging) return;

  const delta = offset - anchorOffset;
  if (Math.abs(delta) < DIRECTION_THRESHOLD) return;

  anchorOffset = offset;
  setAssistantHidden(delta > 0);
}

/** Scroll view props that hide the Ask AI button while scrolling down and show it again on scrolling up. */
export const assistantScrollHandlers = {
  onScroll: trackScroll,
  onScrollBeginDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging = true;
    anchorOffset = event.nativeEvent.contentOffset.y;
  },
  onScrollEndDrag: () => {
    dragging = false;
  },
  scrollEventThrottle: 16
};

/** Hides the Ask AI button while `offset` grows and shows it when `offset` shrinks, for Reanimated scroll handlers. */
export function useAssistantScrollOffset(offset: SharedValue<number>) {
  const anchor = useSharedValue(0);

  useAnimatedReaction(
    () => offset.get(),
    (current) => {
      if (current <= TOP_ZONE) {
        anchor.set(current);
        scheduleOnRN(setAssistantHidden, false);
        return;
      }

      const delta = current - anchor.get();
      if (Math.abs(delta) < DIRECTION_THRESHOLD) return;

      anchor.set(current);
      scheduleOnRN(setAssistantHidden, delta > 0);
    }
  );
}
