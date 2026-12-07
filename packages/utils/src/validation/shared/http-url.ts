import * as z from 'zod';

/**
 * A URL a server or a viewer's browser will fetch as an image. Only http and https are allowed,
 * so `data:`, `file:` and `javascript:` values never reach a renderer.
 */
export const ZHttpUrl = z.url().refine((value) => /^https?:\/\//i.test(value), {
  message: 'URL must start with http:// or https://'
});
