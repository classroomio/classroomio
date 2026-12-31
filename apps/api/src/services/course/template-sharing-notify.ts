import { getOrganizationAdminEmails, getOrganizationById } from '@cio/db/queries/organization';
import { getOrganizationFamilyRootId, listOrganizationsForAccount } from '@cio/db/queries/account';
import { getProfilesByIds } from '@cio/db/queries/auth';
import { getAppBaseUrl } from '@cio/core/config/dashboard-url';
import { enqueueWorkerTemplateEmail } from '@cio/core/services/learning-path/template-email';

export type TemplateSharedAction = 'shared' | 'unshared' | 'updated';

type TemplateSharedNotification = {
  templateId: string;
  templateTitle: string;
  templateUpdatedAt: string | null;
  sourceOrgId: string;
  actorUserId: string;
  actorName: string;
  action: TemplateSharedAction;
  recipientOrganizationIds?: string[];
};

/**
 * Emails each admin of the other organizations in the account once when a template
 * enters, leaves or changes in the shared library. The actor is never emailed, and
 * `recipientOrganizationIds` narrows the audience. Never throws: a failed email
 * must not undo a sharing change that already committed.
 */
export async function notifyTemplateShared({
  templateId,
  templateTitle,
  templateUpdatedAt,
  sourceOrgId,
  actorUserId,
  actorName,
  action,
  recipientOrganizationIds
}: TemplateSharedNotification): Promise<void> {
  try {
    const familyRootId = await getOrganizationFamilyRootId(sourceOrgId);
    const sourceOrg = await getOrganizationById(sourceOrgId);
    const organizations = await listOrganizationsForAccount(familyRootId);
    const [actorProfile] = await getProfilesByIds([actorUserId]);
    const actorEmail = actorProfile?.email?.toLowerCase();
    const audience = recipientOrganizationIds ? new Set(recipientOrganizationIds) : null;
    const recipientOrganizations = organizations.filter(
      (organization) => organization.id !== sourceOrgId && (!audience || audience.has(organization.id))
    );
    const notifiedEmails = new Set<string>(actorEmail ? [actorEmail] : []);
    const version = action === 'updated' ? (templateUpdatedAt ?? templateId) : 'state';

    for (const organization of recipientOrganizations) {
      const admins = await getOrganizationAdminEmails(organization.id);
      const libraryUrl = `${getAppBaseUrl()}/org/${organization.siteName}/courses/templates`;

      for (const admin of admins) {
        const normalizedEmail = admin.email.toLowerCase();
        if (notifiedEmails.has(normalizedEmail)) continue;

        notifiedEmails.add(normalizedEmail);
        const idempotencyKey = `template-${action}-${templateId}-${version}-${normalizedEmail}`;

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
