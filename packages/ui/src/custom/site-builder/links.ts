import type { TSiteLink } from '@cio/utils/validation/site';

/**
 * Default href for a stored link. Internal kinds store slugs, so they resolve against the public routes of the org site.
 */
export function resolveSiteLinkHref(link: TSiteLink | undefined): string | undefined {
  if (!link) return undefined;

  switch (link.kind) {
    case 'page':
      return link.value ? '/' + link.value : '/';
    case 'course':
      return '/course/' + link.value;
    case 'post':
      return '/blog/' + link.value;
    case 'url':
      return link.value;
    case 'anchor':
      return '#' + link.value;
    case 'email':
      return 'mailto:' + link.value;
    case 'tel':
      return 'tel:' + link.value.replace(/\s/g, '');
    default:
      return undefined;
  }
}
