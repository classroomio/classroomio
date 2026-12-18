import * as z from 'zod';

import { CERTIFICATE_EVENT_ACTIONS } from '../../certificate/certificate-events';
import { ZPublicApiCertificateDesign } from './course-certificate';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text, not strict ISO.
export const ZPublicApiCertificateSettingsResponse = z.object({
  isDownloadable: z
    .boolean()
    .default(false)
    .describe('Controls learner downloads only; the download endpoint works either way.'),
  theme: z.string().describe('Falls back to design.templateId when nothing is stored.'),
  design: ZPublicApiCertificateDesign.describe('The default design when nothing is stored.'),
  deadline: z.iso.datetime({ offset: true }).nullable().describe('null when nothing is stored.'),
  emailMessage: z.string().nullable().describe('null when nothing is stored.'),
  expiresAfterMonths: z
    .number()
    .int()
    .nullable()
    .describe('Months after issuance before the certificate expires. null when unset.')
});

export const ZPublicApiIssuedCertificateListItemResponse = z.object({
  memberId: z.string(),
  profileId: z.string().nullable(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  certificateEarnedAt: z.string(),
  certificationEmailSentAt: z.string().nullable(),
  certificateId: z.string().nullable().describe('The certificate issue id, null if not yet issued.'),
  verifyCode: z.string().nullable().describe('The verification code, null if not yet assigned.'),
  verifyUrl: z.string().nullable().describe('The public verification page URL, null if no code.'),
  status: z
    .enum(['valid', 'expired', 'revoked'])
    .nullable()
    .describe('Derived at read time from revokedAt/expiresAt. null if not yet issued.'),
  expiresAt: z.string().nullable().describe('When the certificate expires, null if it does not expire.'),
  revokedAt: z.string().nullable().describe('When the certificate was revoked, null if not revoked.')
});

export const ZPublicApiCertificateRequestListItemResponse = z.object({
  id: z.string(),
  profileId: z.string(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  reason: z
    .enum(['PLAN', 'DISABLED'])
    .describe(
      'Why it was unavailable: PLAN when the organization was on the Free plan, DISABLED when the course had certificates off.'
    ),
  requestedAt: z.string()
});

export const ZPublicApiVerifyResultResponse = z.object({
  type: z
    .enum(['course', 'learning_path'])
    .describe('Whether the certificate was issued for a course or a learning path.'),
  status: z.enum(['valid', 'expired', 'revoked']),
  recipientName: z.string(),
  title: z.string().describe('The course or learning path title.'),
  courseTitle: z.string().describe('Deprecated alias of title, kept for existing clients.'),
  orgName: z.string(),
  orgLogoUrl: z.string().optional(),
  accentColor: z.string(),
  issuedAt: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  certificateCode: z.string(),
  metadata: z.record(z.string(), z.string()).nullable().describe('Custom key-value metadata, null if none set.')
});

export const ZPublicApiCertificateDetailResponse = z.object({
  certificateId: z.string(),
  courseId: z.string(),
  profileId: z.string(),
  fullname: z.string().nullable(),
  email: z.string().nullable(),
  verifyCode: z.string().nullable(),
  verifyUrl: z.string().nullable(),
  status: z.enum(['valid', 'expired', 'revoked']),
  issuedAt: z.string(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  metadata: z.record(z.string(), z.string()).nullable(),
  events: z
    .array(
      z.object({
        action: z.enum(CERTIFICATE_EVENT_ACTIONS),
        actorId: z.string().nullable().describe('Who revoked or reinstated it, null if that profile was deleted.'),
        actorName: z.string().nullable(),
        reason: z.string().nullable().describe('The revocation reason; null for reinstatements.'),
        createdAt: z.string()
      })
    )
    .describe('Revoke and reinstate history, newest first.')
});

export const ZPublicApiCertificateActionResponse = z.object({
  certificateId: z.string(),
  status: z.enum(['valid', 'expired', 'revoked']),
  revokedAt: z.string().nullable(),
  metadata: z.record(z.string(), z.string()).nullable()
});
