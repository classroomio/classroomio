import { auth } from '@cio/db/auth';
import type { TLearningPath, TLearningPathMember, TOrganizationApiKey } from '@db/types';
import type { ActivityLaunchClaims } from '@cio/activity-packages';

export type AuthSession = {
  Variables: {
    actorId: string | null;
    /** Label for the automation change log, set by a route that performs more than one kind of change. */
    automationAction: string | undefined;
    automationKey: TOrganizationApiKey | null;
    /** AI client or integration behind an automation request, for attributing its edits. */
    clientName: string | null;
    oauthClientId: string | undefined;
    orgId: string | null;
    orgRoles: Record<string, number>;
    /** Asset an encoder job token authorizes, set by `encoderJobMiddleware`. */
    encoderAssetId: string | undefined;
    /** Check and run an integrity engine job token authorizes, set by `integrityJobMiddleware`. */
    integrityJob: { checkId: string; runId: string } | undefined;
    /** Launch a SCORM run-time token authorizes, set by `verifyRuntimeLaunchToken`. */
    runtimeClaims: ActivityLaunchClaims | undefined;
    session: typeof auth.$Infer.Session.session | null;
    user: typeof auth.$Infer.Session.user | null;
    userRole: number | null;
    learningPath: TLearningPath | null;
    learningPathMember: TLearningPathMember | null;
  };
};
