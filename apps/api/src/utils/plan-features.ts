// The rule lives in core so the worker runtime (learning-path progress sync) applies it too.
export {
  orgHasCertificatesEnabled,
  orgHasPlanFeature,
  assertOrgPlanFeature
} from '@cio/core/services/organization/plan-features';
