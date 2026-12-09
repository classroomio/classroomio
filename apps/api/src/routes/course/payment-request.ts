import { Hono } from '@api/utils/hono';
import { createPaymentRequest } from '@api/services/course/payment-request';
import { handleError } from '@api/utils/errors';
import { z } from 'zod';
import { invalidCourseIdHook } from '@api/utils/id-validation';
import { zValidator } from '@hono/zod-validator';
import { createRateLimiter } from '@api/middlewares/rate-limiter';
import { extractClientIp } from '@api/utils/redis/key-generators';
import { ZUuid } from '@cio/utils/validation';

const paymentRequestIpRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 5,
  message: 'Too many payment requests. Please try again later.',
  failClosed: true,
  keyGenerator: (c) => `payment-request:ip:${extractClientIp(c)}:${c.req.param('courseId')?.toLowerCase()}`
});

const paymentRequestCourseRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxRequests: 30,
  message: 'Too many payment requests for this course. Please try again later.',
  failClosed: true,
  keyGenerator: (c) => `payment-request:course:${c.req.param('courseId')?.toLowerCase()}`
});

const ZPaymentRequestParam = z.object({ courseId: ZUuid });

const ZPaymentRequest = z.object({
  studentEmail: z.string().email(),
  studentFullname: z.string().min(1)
});

export const paymentRequestRouter = new Hono()
  /**
   * POST /course/:courseId/payment-request
   * Creates a payment request and sends emails to teacher and student
   * No authentication required - public route for course landing pages
   */
  .post(
    '/',
    paymentRequestIpRateLimit,
    paymentRequestCourseRateLimit,
    zValidator('param', ZPaymentRequestParam, invalidCourseIdHook),
    zValidator('json', ZPaymentRequest),
    async (c) => {
      try {
        const { courseId } = c.req.valid('param');
        const data = c.req.valid('json');

        const result = await createPaymentRequest({
          courseId,
          studentEmail: data.studentEmail,
          studentFullname: data.studentFullname
        });

        return c.json(
          {
            success: true,
            data: result
          },
          200
        );
      } catch (error) {
        return handleError(c, error, 'Failed to create payment request');
      }
    }
  );
