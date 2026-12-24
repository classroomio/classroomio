import { BaseApiWithErrors, classroomio, hasErrorCode } from '$lib/utils/services/api';
import { ErrorCodes } from '@cio/utils/constants';
import { ZAddLearningPathEnrollmentRule } from '@cio/utils/validation/learning-path';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import type {
  AddPathEnrollmentRuleInput,
  AddPathEnrollmentRuleRequest,
  ListPathEnrollmentRulesRequest,
  PathEnrollmentRule,
  RemovePathEnrollmentRuleRequest
} from '../utils/types';

/** Groups (a cohort, or every learner) enrolled in a path. Membership changes are applied in the background. */
class PathGroupsApi extends BaseApiWithErrors {
  rules = $state<PathEnrollmentRule[] | null>(null);
  isLoadingRules = $state(false);
  private requestedPathId: string | null = null;

  async listRules(pathId: string): Promise<void> {
    if (this.requestedPathId !== pathId) {
      this.rules = null;
    }
    this.requestedPathId = pathId;
    this.isLoadingRules = true;

    try {
      await this.execute<ListPathEnrollmentRulesRequest>({
        requestFn: () => classroomio['learning-path'][':pathId']['enrollment-rules'].$get({ param: { pathId } }),
        logContext: 'listing learning path groups',
        onSuccess: (result) => {
          if (this.requestedPathId === pathId) {
            this.rules = result.data;
          }
        }
      });
    } finally {
      this.isLoadingRules = false;
    }
  }

  async addRule(pathId: string, input: AddPathEnrollmentRuleInput): Promise<boolean> {
    this.errors = {};

    const validation = ZAddLearningPathEnrollmentRule.safeParse(input);
    if (!validation.success) {
      this.errors = mapZodErrorsToTranslations(validation.error);
      return false;
    }

    const res = await this.execute<AddPathEnrollmentRuleRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['enrollment-rules'].$post({
          param: { pathId },
          json: validation.data
        }),
      logContext: 'enrolling a group in a learning path',
      onSuccess: async () => {
        snackbar.success('learningPath.snackbar.group_added');
        await this.listRules(pathId);
      },
      onError: (error) => {
        if (error.field) {
          this.errors[error.field] = error.message;
          return;
        }

        if (hasErrorCode(error, ErrorCodes.LEARNING_PATH_ENROLLMENT_RULE_EXISTS)) {
          snackbar.error('learningPath.people.groups.add.exists');
          return;
        }

        snackbar.error('learningPath.people.groups.add.failed');
      }
    });

    return Boolean(res?.success);
  }

  async removeRule(pathId: string, ruleId: string): Promise<boolean> {
    const res = await this.execute<RemovePathEnrollmentRuleRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['enrollment-rules'][':ruleId'].$delete({
          param: { pathId, ruleId }
        }),
      logContext: 'removing a group from a learning path',
      onSuccess: () => {
        this.rules = (this.rules ?? []).filter((rule) => rule.id !== ruleId);
        snackbar.success('learningPath.snackbar.group_removed');
      },
      onError: () => snackbar.error('learningPath.people.groups.remove.failed')
    });

    return Boolean(res?.success);
  }
}

export const pathGroupsApi = new PathGroupsApi();
