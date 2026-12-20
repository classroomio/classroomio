import { getOrganizationAdminEmails, getOrganizationById } from '@cio/db/queries/organization';
import { getOrganizationFamilyRootId, listOrganizationsForAccount } from '@cio/db/queries/account';
import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { enqueueWorkerTemplateEmail } from '@cio/core/services/learning-path/template-email';

export type TemplateSharedAction = 'shared' | 'unshared' | 'updated';

type TemplateSharedNotification = {
  templateId: string;
  templateTitle: string;
  templateUpdatedAt: string | null;
  sourceOrgId: string;
  actorName: string;
  action: TemplateSharedAction;
};

/**
 * Emails the admins of every other organization in the account when a template
 * enters, leaves or changes in the shared library. Never throws: a failed email
 * must not undo a sharing change that already committed.
 */
export async function notifyTemplateShared({
  templateId,
  templateTitle,
  templateUpdatedAt,
  sourceOrgId,
  actorName,
  action
}: TemplateSharedNotification): Promise<void> {
  try {
    const familyRootId = await getOrganizationFamilyRootId(sourceOrgId);
    const sourceOrg = await getOrganizationById(sourceOrgId);
    const organizations = await listOrganizationsForAccount(familyRootId);
    const recipientsByOrganization = organizations.filter((organization) => organization.id !== sourceOrgId);

    for (const organization of recipientsByOrganization) {
      const admins = await getOrganizationAdminEmails(organization.id);
      const libraryUrl = `${getAppBaseUrl()}/org/${organization.siteName}/courses/templates`;
      const version = templateUpdatedAt ?? templateId;

      for (const admin of admins) {
        const idempotencyKey = `template-${action}-${templateId}-${version}-${organization.id}-${admin.email}`;

        await enqueueWorkerTemplateEmail('templateShared', {
          to: admin.email,
          fields: {
            orgName: organization.name,
            templateTitle,
            sharedByName: actorName,
            sourceOrgName: sourceOrg?.name ?? 'Your account',
            libraryUrl,
            action
          },
          idempotencyKey,
          preference: { organizationId: organization.id }
        });
      }
    }
  } catch (error) {
    console.error('notifyTemplateShared error:', error);
  }
}
