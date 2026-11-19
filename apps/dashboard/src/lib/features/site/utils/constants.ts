import type { SiteDevice } from './types';

export const SITE_DEVICE_WIDTHS: Record<SiteDevice, number> = { desktop: 1440, tablet: 834, mobile: 390 };

export const SITE_ZOOM_STEPS = [50, 75, 100] as const;

export const SITE_DOCUMENT_MIME = {
  block: 'application/x-site-block',
  layout: 'application/x-site-layout',
  node: 'application/x-site-node'
} as const;
