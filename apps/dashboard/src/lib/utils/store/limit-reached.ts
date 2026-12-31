import type { PlanLimitResource } from '@cio/utils/plans';
import { writable } from 'svelte/store';

export type LimitReachedPromptState = {
  resource: PlanLimitResource | null;
};

export const limitReachedPrompt = writable<LimitReachedPromptState | null>(null);

/** Opens the shared limit-reached prompt. A null resource means a plan gate that is not tied to one limit. */
export function openLimitReachedPrompt(resource: PlanLimitResource | null) {
  limitReachedPrompt.set({ resource });
}

export function closeLimitReachedPrompt() {
  limitReachedPrompt.set(null);
}
