import type { PlanLimitResource } from '@cio/utils/plans';
import { writable } from 'svelte/store';

export type LimitReachedPromptState = {
  resource: PlanLimitResource | null;
  /** Replaces the resource's own title and text, for a limit that has more than one message. */
  message?: { title: string; body: string };
};

export const limitReachedPrompt = writable<LimitReachedPromptState | null>(null);

/** Opens the shared limit-reached prompt. A null resource means a plan gate that is not tied to one limit. */
export function openLimitReachedPrompt(
  resource: PlanLimitResource | null,
  message?: LimitReachedPromptState['message']
) {
  limitReachedPrompt.set({ resource, message });
}

export function closeLimitReachedPrompt() {
  limitReachedPrompt.set(null);
}
