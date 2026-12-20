import { router } from 'expo-router';

/** Closes the notifications sheet, or replaces it with Home when a link opened it as the first screen. */
export function closeNotificationsSheet() {
  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace('/home');
}
