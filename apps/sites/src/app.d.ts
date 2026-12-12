import type { SiteRequest } from '$lib/server/site-request';

declare global {
  namespace App {
    interface Locals {
      site?: Extract<SiteRequest, { kind: 'page' | 'post' }>;
    }
  }
}

export {};
