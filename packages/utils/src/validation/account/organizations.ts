import * as z from 'zod';

import { blockedSubdomain } from '@cio/utils/constants';

export const ZCreateAccountOrganization = z.object({
  name: z
    .string()
    .min(5)
    .refine((val) => !/^[-]|[-]$/.test(val), {
      message: 'Organization name cannot start or end with a hyphen'
    }),
  siteName: z
    .string()
    .min(5)
    .refine((val) => !/^[-]|[-]$/.test(val), {
      message: 'Site name cannot start or end with a hyphen'
    })
    .refine((val) => !blockedSubdomain.includes(val), {
      message: 'Sitename already exists.'
    })
});

export type TCreateAccountOrganization = z.infer<typeof ZCreateAccountOrganization>;

export const ZOrganizationIdParam = z.object({
  organizationId: z.uuid()
});

export type TOrganizationIdParam = z.infer<typeof ZOrganizationIdParam>;
