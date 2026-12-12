import * as z from 'zod';

export const ZCertificateRequestCourseParam = z.object({
  courseId: z.string().uuid()
});

export const ZListCertificateRequestsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});

export type TListCertificateRequestsQuery = z.infer<typeof ZListCertificateRequestsQuery>;
