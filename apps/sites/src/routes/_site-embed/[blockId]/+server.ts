import { error } from '@sveltejs/kit';
import type { TSiteHtmlBlockProps, TSitePageDocument } from '@cio/utils/validation/site';

import { fetchPreviewPage } from '$lib/server/api';
import { resolveSiteRequest } from '$lib/server/site-request';
import { listDocumentBlocks } from '$lib/site/document';

import type { RequestHandler } from './$types';

const EMBED_CONTENT_SECURITY_POLICY = 'sandbox allow-scripts allow-forms allow-popups';

function wrapEmbedHtml(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"></head><body style="margin:0">${html}</body></html>`;
}

/**
 * Serves one HTML block as its own document. The response is a sandbox without `allow-same-origin`, so the author's
 * markup and scripts run in an opaque origin and cannot read cookies or call this site's endpoints as the viewer.
 * A published page is found by `path` and the host; a draft by `pageId` and its preview `token`.
 */
export const GET: RequestHandler = async ({ params, url, request, cookies }) => {
  const pageId = url.searchParams.get('pageId');
  const token = url.searchParams.get('token');
  let document: TSitePageDocument | null | undefined;

  if (pageId && token) {
    const preview = await fetchPreviewPage(pageId, token);

    if (!preview.ok) error(404, 'Not found');

    document = preview.data.page?.document;
  } else {
    const pageUrl = new URL('/' + (url.searchParams.get('path') ?? ''), url);
    const site = await resolveSiteRequest(request, pageUrl, cookies);

    if (site.kind !== 'page') error(404, 'Not found');

    document = site.payload.page.document;
  }

  const block = document
    ? listDocumentBlocks(document).find((candidate) => candidate.id === params.blockId)
    : undefined;

  if (!block || block.type !== 'html') error(404, 'Not found');

  const { html } = block.props as TSiteHtmlBlockProps;

  return new Response(wrapEmbedHtml(html), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': EMBED_CONTENT_SECURITY_POLICY,
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
      'referrer-policy': 'no-referrer'
    }
  });
};
