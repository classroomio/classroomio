const STORAGE_KEY = 'classroomio:requested-feature';
export const FEATURE_PARAM = 'feature';
const REQUESTABLE_FEATURES = ['video-maker'] as const;

export type RequestableFeature = (typeof REQUESTABLE_FEATURES)[number];

/**
 * Keeps the feature a visitor came for, as `?feature=` names it, until they are in the app. It is kept in the browser,
 * so it outlives a sign-in with another provider and an email verified in another tab. Unknown values are dropped.
 */
export function rememberRequestedFeature(searchParams: URLSearchParams) {
  const requested = REQUESTABLE_FEATURES.find((feature) => feature === searchParams.get(FEATURE_PARAM));
  if (!requested) return;

  try {
    localStorage.setItem(STORAGE_KEY, requested);
  } catch {
    return;
  }
}

/**
 * Says whether the visitor came for `feature`, and forgets it.
 * @returns true only for the first call after it was remembered
 */
export function takeRequestedFeature(feature: RequestableFeature): boolean {
  try {
    if (localStorage.getItem(STORAGE_KEY) !== feature) return false;

    localStorage.removeItem(STORAGE_KEY);

    return true;
  } catch {
    return false;
  }
}
