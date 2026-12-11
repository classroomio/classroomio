import * as z from 'zod';

import { ZHttpUrl } from '../shared/http-url';
import { ZPublicApiCourseParam } from './course';
import { ZPublicApiPaginationQuery } from './pagination';

export const ZPublicApiCertificateTemplateId = z.enum(['classique', 'brutalist', 'noir', 'poster', 'minimal']);

export const ZPublicApiCertificateSignatory = z.object({
  name: z.string().max(80).default(''),
  role: z.string().max(80).default(''),
  enabled: z.boolean().default(true),
  signatureUrl: ZHttpUrl.optional()
});

export const ZPublicApiVerifyAnchor = z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
export const ZPublicApiVerifyPlacement = z.object({ anchor: ZPublicApiVerifyAnchor });
export const ZPublicApiVerifyPlacements = z
  .object({
    classique: ZPublicApiVerifyPlacement.optional(),
    brutalist: ZPublicApiVerifyPlacement.optional(),
    noir: ZPublicApiVerifyPlacement.optional(),
    poster: ZPublicApiVerifyPlacement.optional(),
    minimal: ZPublicApiVerifyPlacement.optional()
  })
  .partial()
  .optional();

export const ZPublicApiCertificateDesign = z.object({
  templateId: ZPublicApiCertificateTemplateId,
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Accent must be a 6-digit hex color' }),
  subtitle: z.string().max(120).optional(),
  descriptionOverride: z.string().max(500).optional(),
  signatories: z.tuple([ZPublicApiCertificateSignatory, ZPublicApiCertificateSignatory]),
  idFormat: z.string().max(40).optional(),
  verifyPosition: ZPublicApiVerifyAnchor.optional().describe('QR code corner; the stored value is kept when omitted.'),
  verifyPlacements: ZPublicApiVerifyPlacements.optional().describe(
    'QR code corner per template; the stored value is kept when omitted.'
  )
});
export type TPublicApiCertificateDesign = z.infer<typeof ZPublicApiCertificateDesign>;

export const ZPublicApiCertificateDeadline = z.iso.datetime({
  offset: true,
  message: 'deadline must be an ISO 8601 datetime with a timezone, e.g. 2026-12-31T23:59:59Z'
});

export const ZPublicApiCertificateExpiresAfterMonths = z
  .number()
  .int()
  .min(1)
  .max(120)
  .nullable()
  .optional()
  .describe('Months after issuance before the certificate expires. Send null to clear it.');

const ZPublicApiCertificateSettingsFields = z.object({
  isDownloadable: z
    .boolean()
    .optional()
    .describe('Controls learner downloads only; the download endpoint works either way.'),
  theme: z.string().min(1).max(40).optional(),
  design: ZPublicApiCertificateDesign.optional().describe(
    'Replaces the whole stored design, so send the full object. Without theme, theme becomes design.templateId.'
  ),
  deadline: ZPublicApiCertificateDeadline.nullable()
    .optional()
    .describe('ISO 8601 datetime with a timezone, for example 2026-12-31T23:59:59Z. Send null to clear it.'),
  emailMessage: z.string().max(5000).nullable().optional().describe('Send null to clear it.'),
  expiresAfterMonths: ZPublicApiCertificateExpiresAfterMonths
});

export const PUBLIC_API_CERTIFICATE_FIELDS = Object.keys(ZPublicApiCertificateSettingsFields.shape) as Array<
  keyof typeof ZPublicApiCertificateSettingsFields.shape
>;

export const ZPublicApiUpdateCourseCertificate = ZPublicApiCertificateSettingsFields.refine(
  (data) => PUBLIC_API_CERTIFICATE_FIELDS.some((field) => data[field] !== undefined),
  { message: 'Provide at least one certificate field to update' }
);
export type TPublicApiUpdateCourseCertificate = z.infer<typeof ZPublicApiUpdateCourseCertificate>;

export const ZPublicApiListCourseCertificatesQuery = ZPublicApiPaginationQuery.extend({
  search: z.string().trim().max(200).optional().describe('Matches name or email.')
});
export type TPublicApiListCourseCertificatesQuery = z.infer<typeof ZPublicApiListCourseCertificatesQuery>;

export const ZPublicApiCourseCertificateMemberParam = ZPublicApiCourseParam.extend({
  memberId: z.string().uuid().describe('The memberId returned by the issued certificates list.')
});
export type TPublicApiCourseCertificateMemberParam = z.infer<typeof ZPublicApiCourseCertificateMemberParam>;

export const ZPublicApiCertificateFileFormat = z.enum(['pdf', 'png']);
export type TPublicApiCertificateFileFormat = z.infer<typeof ZPublicApiCertificateFileFormat>;

export const ZPublicApiDownloadCourseCertificateQuery = z.object({
  format: ZPublicApiCertificateFileFormat.default('pdf').describe('pdf or png. Default: pdf.')
});
export type TPublicApiDownloadCourseCertificateQuery = z.infer<typeof ZPublicApiDownloadCourseCertificateQuery>;

export const ZPublicApiVerifyCodeParam = z.object({
  code: z.string().min(1).max(20).describe('The verification code printed on the certificate, for example 7KQM-4XH2.')
});

export const ZPublicApiCertificateIdParam = ZPublicApiCourseParam.extend({
  certificateId: z.string().uuid().describe('The certificate issue id.')
});
export type TPublicApiCertificateIdParam = z.infer<typeof ZPublicApiCertificateIdParam>;

export const ZPublicApiRevokeCertificate = z.object({
  reason: z.string().trim().min(1).max(500).describe('Why the certificate is being revoked.'),
  note: z.string().max(2000).optional().describe('Optional internal note.')
});
export type TPublicApiRevokeCertificate = z.infer<typeof ZPublicApiRevokeCertificate>;

export const CERTIFICATE_METADATA_MAX_KEYS = 5;
export const CERTIFICATE_METADATA_MAX_KEY_LENGTH = 40;
export const CERTIFICATE_METADATA_MAX_VALUE_LENGTH = 500;

export const ZPublicApiCertificateMetadata = z.object({
  metadata: z
    .record(z.string().max(CERTIFICATE_METADATA_MAX_KEY_LENGTH), z.string().max(CERTIFICATE_METADATA_MAX_VALUE_LENGTH))
    .refine((rec) => Object.keys(rec).length <= CERTIFICATE_METADATA_MAX_KEYS, {
      message: `At most ${CERTIFICATE_METADATA_MAX_KEYS} metadata keys are allowed`
    })
    .describe(
      `Up to ${CERTIFICATE_METADATA_MAX_KEYS} key-value pairs; keys max ${CERTIFICATE_METADATA_MAX_KEY_LENGTH} chars, values max ${CERTIFICATE_METADATA_MAX_VALUE_LENGTH} chars.`
    )
});
export type TPublicApiCertificateMetadata = z.infer<typeof ZPublicApiCertificateMetadata>;
