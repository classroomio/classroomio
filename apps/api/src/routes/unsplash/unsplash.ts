import { Hono } from '@api/utils/hono';
import { env } from '@cio/core/config/env';
import { handleError } from '@api/utils/errors';
import { z } from 'zod';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { extractClientIp } from '@api/utils/redis/key-generators';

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

const ZUnsplashRequest = z.object({
  searchQuery: z.string().optional()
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
  });
