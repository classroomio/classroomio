import { zValidator } from '@hono/zod-validator';
import { bodyLimit } from 'hono/body-limit';
import { SITE_FORM_BODY_MAX_BYTES, ZPublicSiteFormParam, ZSubmitSiteForm } from '@cio/utils/validation/site';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { submitSiteFormService } from '@api/services/site/forms';
import { ErrorCodes, handleError } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';
import { extractClientIp } from '@api/utils/redis/key-generators';

const FORM_RATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * The dashboard server's key must not lift these limits: the browser calls this endpoint through the proxy, so the
 * server key would hide the visitor's IP and exempt every visitor. Both limiters refuse when Redis cannot decide.
 */
const perIpLimiter = createRateLimiter({
  windowMs: FORM_RATE_WINDOW_MS,
  maxRequests: 5,
  failClosed: true,
  message: 'Too many submissions. Please try again later.',
  keyGenerator: (c) => `site-form:ip:${extractClientIp(c)}:${c.req.param('pageId')}:${c.req.param('blockId')}`
});

const perFormLimiter = createRateLimiter({
  windowMs: FORM_RATE_WINDOW_MS,
  maxRequests: 100,
  failClosed: true,
  message: 'This form is receiving too many submissions. Please try again later.',
  keyGenerator: (c) => `site-form:form:${c.req.param('pageId')}:${c.req.param('blockId')}`
});

export const publicSiteFormRouter = new Hono().post(
  '/:pageId/:blockId',
  bodyLimit({
    maxSize: SITE_FORM_BODY_MAX_BYTES,
    onError: (c) =>
      c.json({ success: false as const, error: 'Submission is too large', code: ErrorCodes.VALIDATION_ERROR }, 413)
  }),
  perIpLimiter,
  perFormLimiter,
  zValidator('param', ZPublicSiteFormParam),
  zValidator('json', ZSubmitSiteForm),
  async (c) => {
    try {
      const { pageId, blockId } = c.req.valid('param');
      const body = c.req.valid('json');
      const result = await submitSiteFormService(pageId, blockId, body, { orgRoles: c.get('orgRoles') ?? {} });

      return c.json({ success: true as const, data: result });
    } catch (error) {
      return handleError(c, error, 'Failed to submit form');
    }
  }
);
