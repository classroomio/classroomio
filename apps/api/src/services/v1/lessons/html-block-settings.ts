import type { THtmlBlockData, THtmlPage } from '@cio/utils/validation/block';
import type { TPublicApiHtmlPage } from '@cio/utils/validation/public-api';

type THtmlBlockSettings = Pick<THtmlBlockData, 'width' | 'height' | 'immediateInteraction'>;

/**
 * Builds a stored HTML block from a new page: each display setting comes from the request when it is set, else from
 * `current`, the block being replaced.
 */
export function toHtmlBlockData(
  page: THtmlPage,
  request: TPublicApiHtmlPage,
  current: THtmlBlockSettings = {}
): THtmlBlockData {
  const width = request.width ?? current.width;
  const height = request.height ?? current.height;
  const immediateInteraction = request.immediateInteraction ?? current.immediateInteraction;

  return {
    ...page,
    ...(width === undefined ? {} : { width }),
    ...(height === undefined ? {} : { height }),
    ...(immediateInteraction === undefined ? {} : { immediateInteraction })
  };
}
