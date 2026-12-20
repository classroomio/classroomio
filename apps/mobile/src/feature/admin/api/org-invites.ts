import { useMutation, useQueryClient } from '@tanstack/react-query';

import { request } from '@/feature/common/api/request';
import { useApi } from '@/feature/common/components/api-provider';
import { useTeachScope } from '@/feature/teach/api/teach-scope';

import { adminKeys } from './admin-keys';

function useInvalidateOrgPeople() {
  const queryClient = useQueryClient();
  const { userId, orgId } = useTeachScope();

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.peopleAll(userId, orgId) }),
      queryClient.invalidateQueries({ queryKey: adminKeys.capacity(userId, orgId) }),
      queryClient.invalidateQueries({ queryKey: adminKeys.health(userId, orgId) })
    ]);
}

/** Invites tutors or admins by email. Returns `requiresConfirmation` when some addresses belong to students. */
export function useInviteTeamMutation() {
  const api = useApi();
  const invalidate = useInvalidateOrgPeople();

  return useMutation({
    mutationFn: async (input: { emails: string[]; roleId: number; confirmedStudentEmails?: string[] }) =>
      (await request(api.organization.team.invite.$post({ json: input }))).data,
    onSuccess: () => invalidate()
  });
}

/** Adds students to the organization by email and sends each the org-branded invite, within the plan's student limit. */
export function useInviteStudentsMutation() {
  const api = useApi();
  const invalidate = useInvalidateOrgPeople();

  return useMutation({
    mutationFn: async (emails: string[]) => {
      const recipients = emails.map((email) => ({ email }));

      return (await request(api.organization.audience.import.$post({ json: { recipients, sendEmail: true } }))).data;
    },
    onSuccess: () => invalidate()
  });
}

/** Gets, or creates on first use, the organization's shareable invite link for a role. */
export function useOrgInviteLinkMutation() {
  const api = useApi();

  return useMutation({
    mutationFn: async (roleId: number) =>
      (await request(api.organization['link-invite'].$post({ json: { roleId } }))).data
  });
}
