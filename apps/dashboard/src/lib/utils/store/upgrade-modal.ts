import { goto, replaceState } from '$app/navigation';

import { page } from '$app/state';
import { resolve } from '$app/paths';
import { writable } from 'svelte/store';

/** Params used by entry points outside the app: billing emails and the post-checkout return URL. */
export const UPGRADE_PARAM = 'upgrade';
export const UPGRADE_CONFIRMATION_PARAM = 'confirmation';
export const UPGRADE_PLAN_PARAM = 'upgrade_plan';

/**
 * The modal lives in app state rather than in the URL. Opening it must never navigate:
 * pages that guard unsaved work (exercise editor, course settings, certificates) treat any
 * navigation as leaving and ask the user to discard their changes before the modal can show.
 */
export const isUpgradeModalOpen = writable(false);

type UpgradeCheckoutHandoff = () => void;

const checkoutHandoffs = new Set<UpgradeCheckoutHandoff>();

/**
 * Checkout is an external redirect that unloads the page, so an editor holding unsaved work
 * registers here to stash it before the browser leaves. Returns an unregister function.
 */
export function onUpgradeCheckoutHandoff(handoff: UpgradeCheckoutHandoff) {
  checkoutHandoffs.add(handoff);

  return () => {
    checkoutHandoffs.delete(handoff);
  };
}

export function runUpgradeCheckoutHandoffs() {
  for (const handoff of checkoutHandoffs) {
    handoff();
  }
}

/** Opens the in-app upgrade modal. Safe to use directly as an event handler. */
export function openUpgradeModal() {
  isUpgradeModalOpen.set(true);
}

/**
 * Opens the upgrade modal and closes another query-param driven modal (e.g. `['add']` for the
 * invite modal) so the two don't stack. The modal opens first so it shows either way.
 */
export function openUpgradeModalOver(paramsToRemove: string[]) {
  openUpgradeModal();

  const url = new URL(page.url);
  const presentParams = paramsToRemove.filter((param) => url.searchParams.has(param));

  if (presentParams.length === 0) return;

  for (const param of presentParams) {
    url.searchParams.delete(param);
  }

  goto(resolve(`${url.pathname}${url.search}`, {}), { replaceState: true, keepFocus: true, noScroll: true });
}

export function closeUpgradeModal() {
  isUpgradeModalOpen.set(false);
}

export type UpgradeEntry = { isConfirming: boolean; requestedPlan: string | null };

/**
 * What an `?upgrade=true` URL asks for: a confirmation view for the plan the customer just bought, or a plain open.
 * Read before the params are stripped, because the modal only sees the URL once.
 */
export function readUpgradeEntry(searchParams: URLSearchParams): UpgradeEntry {
  return {
    isConfirming: searchParams.get(UPGRADE_CONFIRMATION_PARAM) === 'true',
    requestedPlan: searchParams.get(UPGRADE_PLAN_PARAM) || null
  };
}

/**
 * Strips the upgrade params from the address bar with shallow routing, so a refresh doesn't
 * reopen the modal. It runs during a cold load too, where SvelteKit's router is not ready yet, so the URL is rewritten
 * with `history.replaceState` and SvelteKit's own `replaceState` is used only once the router exists.
 */
export function clearUpgradeSearchParams() {
  const url = new URL(page.url);
  const hasUpgradeParams = url.searchParams.has(UPGRADE_PARAM) || url.searchParams.has(UPGRADE_CONFIRMATION_PARAM);

  if (!hasUpgradeParams) return;

  url.searchParams.delete(UPGRADE_PARAM);
  url.searchParams.delete(UPGRADE_CONFIRMATION_PARAM);
  url.searchParams.delete(UPGRADE_PLAN_PARAM);

  if (typeof window === 'undefined') return;

  const nextPath = `${url.pathname}${url.search}`;

  try {
    replaceState(resolve(nextPath, {}), page.state);

    return;
  } catch {
    window.history.replaceState(window.history.state, '', nextPath);
  }
}
