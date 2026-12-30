import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { env } from '$env/dynamic/public';
import { FEATURE_PARAM } from './requested-feature';

const CREATE_PARAM = 'create';
const CREATE_VIDEO = 'video';

/** The page's CSP lets the player load only when its origin is set, so without one there is no Video Maker. */
export function hasVideoMaker(): boolean {
  return Boolean(env.PUBLIC_LESSON_VIDEO_PLAYER_ORIGIN);
}

/** Goes to the organization's Media page and asks it for the form that makes a video from the teacher's own text. */
export function goToVideoForm(orgPath: string) {
  return goto(resolve(`${orgPath}/media?${CREATE_PARAM}=${CREATE_VIDEO}`, {}));
}

export function isVideoFormRequested(url: URL): boolean {
  return hasVideoMaker() && url.searchParams.get(CREATE_PARAM) === CREATE_VIDEO;
}

/** Takes the request for the form out of the address, so a reload does not open the form again. */
export function clearVideoFormRequest(currentUrl: URL) {
  return dropSearchParam(currentUrl, CREATE_PARAM);
}

/** Takes the feature the visitor came for out of the address, so a reload does not ask for it again. */
export function clearFeatureRequest(currentUrl: URL) {
  return dropSearchParam(currentUrl, FEATURE_PARAM);
}

async function dropSearchParam(currentUrl: URL, name: string) {
  if (!currentUrl.searchParams.has(name)) return;

  const url = new URL(currentUrl);
  url.searchParams.delete(name);
  await goto(resolve(`${url.pathname}${url.search}`, {}), { replaceState: true, keepFocus: true, noScroll: true });
}
