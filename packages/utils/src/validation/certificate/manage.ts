import * as z from 'zod';

import {
  CERTIFICATE_METADATA_MAX_KEYS,
  CERTIFICATE_METADATA_MAX_KEY_LENGTH,
  CERTIFICATE_METADATA_MAX_VALUE_LENGTH
} from '../public-api/course-certificate';

export const ZCertificateRevoke = z.object({
  reason: z.string().trim().min(1).max(500),
  note: z.string().max(2000).optional()
});

export type TCertificateRevoke = z.infer<typeof ZCertificateRevoke>;

export const ZCertificateIdParam = z.object({
  courseId: z.string().min(1),
  certificateId: z.string().uuid()
});

export const ZCertificateMemberParam = z.object({
  courseId: z.string().min(1),
  memberId: z.string().uuid()
});

export const ZCertificateMetadata = z.object({
  metadata: z
    .record(z.string().max(CERTIFICATE_METADATA_MAX_KEY_LENGTH), z.string().max(CERTIFICATE_METADATA_MAX_VALUE_LENGTH))
    .refine((metadata) => Object.keys(metadata).length <= CERTIFICATE_METADATA_MAX_KEYS, {
      message: `At most ${CERTIFICATE_METADATA_MAX_KEYS} metadata keys are allowed`
    })
});

export type TCertificateMetadata = z.infer<typeof ZCertificateMetadata>;
