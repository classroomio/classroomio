import { Hono } from '@api/utils/hono';
import { env } from '@cio/core/config/env';
import { handleError } from '@api/utils/errors';
import { z } from 'zod';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { authMiddleware } from '@api/middlewares/auth';
import { toUnsplashDownloadUrl } from '@api/utils/unsplash';

const unsplashRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many photo searches. Please try again later.',
  failClosed: true,
  keyGenerator: (c) => `unsplash:ip:${extractClientIp(c)}`
});

const unsplashGlobalRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 500,
  message: 'Photo search is busy. Please try again later.',
  failClosed: true,
  keyGenerator: () => 'unsplash:global'
});

const unsplashDownloadRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 120,
  message: 'Too many photo downloads. Please try again later.',
  keyGenerator: (c) => `unsplash-download:ip:${extractClientIp(c)}`
});

const ZUnsplashRequest = z.object({
  searchQuery: z.string().optional()
});

const ZUnsplashDownloadRequest = z.object({
  downloadLocation: z.string().url().max(1000)
});

export const unsplashRouter = new Hono()
  /**
   * POST /unsplash
   * Fetches photos from Unsplash API
   * No authentication required - public route
   */
  .post('/', unsplashRateLimit, unsplashGlobalRateLimit, async (c) => {
    try {
      const body = await c.req.json();
      const validatedData = ZUnsplashRequest.parse(body);

      const query = validatedData.searchQuery || 'rocks';
      const UNSPLASH_API_URL = `https://api.unsplash.com/search/photos?page=2&per_page=15&auto=format&fit=crop&w=2970&q=80&client_id=${env.UNSPLASH_API_KEY}`;

      const response = await fetch(`${UNSPLASH_API_URL}&query=${encodeURIComponent(query)}`, {
        method: 'GET'
      });

      if (!response.ok) {
        throw new Error('Unable to fetch photos from Unsplash API');
      }

      const data = await response.json();

      return c.json({
        success: true,
        photos: data.results
      });
    } catch (error) {
      console.error('Error fetching photos from Unsplash', error);
      return handleError(c, error, 'Error fetching photos from Unsplash');
    }
  })
  /**
   * POST /unsplash/download
   * Tells Unsplash a photo was used, as its API guidelines require when a user picks a photo.
   * Only https://api.unsplash.com/photos/:id/download URLs are accepted.
   */
  .post('/download', authMiddleware, unsplashDownloadRateLimit, async (c) => {
    try {
      const body = await c.req.json();
      const { downloadLocation } = ZUnsplashDownloadRequest.parse(body);
      const downloadUrl = toUnsplashDownloadUrl(downloadLocation, env.UNSPLASH_API_KEY);
      if (!downloadUrl) {
        return c.json({ success: false, error: 'Invalid Unsplash download location' }, 400);
      }

      const response = await fetch(downloadUrl, { method: 'GET' });
      if (!response.ok) {
        throw new Error('Unable to track the Unsplash download');
      }

      return c.json({ success: true });
    } catch (error) {
      return handleError(c, error, 'Error tracking the Unsplash download');
    }
  });
