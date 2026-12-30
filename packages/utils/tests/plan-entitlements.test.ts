import { describe, expect, it } from 'vitest';

import {
  CLOUD_PLANS,
  PLAN,
  PLAN_FEATURE,
  POLAR_PRODUCT_IDS,
  getLowestPlanWithFeature,
  getLowestPlanWithLimit,
  getNextUpgradePlan,
  getPlanEntitlements,
  formatStorageBytes,
  getPlanLimit,
  hasPlanFeature,
  PLAN_RANK,
  PURCHASABLE_PLAN_NAMES,
  OFFERED_PLAN_ORDER,
  isTopTierPlan,
  isResourceLimitReached,
  resourceLimitRemaining,
  usagePercent
} from '../src/plans';
import { canUsePublicApi, canUseBasicAuthSettings } from '../src/plans';
import { MCP_AUTOMATION_LIMITS_BY_PLAN, getMcpAutomationLimits } from '../src/plans/automation';
import { getLicenseFeaturesForPlan } from '../src/license/plan-features';
import { LICENSE_FEATURE } from '../src/license/constants';

describe('EARLY_ADOPTER snapshot', () => {
  it('keeps every limit and feature Early Adopters are promised', () => {
    const entitlements = getPlanEntitlements(PLAN.EARLY_ADOPTER);

    expect(entitlements.students).toBe(10_000);
    expect(entitlements.templates).toBe(25);
    expect(entitlements.academies).toBe(1);
    expect(entitlements.aiTokens).toBe(3_000_000);
    expect(entitlements.teamMembers).toBe(Number.POSITIVE_INFINITY);
    expect(entitlements.storageBytes).toBe(50 * 1024 ** 3);
    expect(entitlements.api).toEqual({
      enabled: true,
      maxActiveKeys: 5,
      rateLimits: {
        perKey: { readPerMinute: 60, writePerMinute: 20, publishPerMinute: 3 },
        perOrg: { readPerMinute: 120, writePerMinute: 40, publishPerMinute: 5 }
      }
    });
    expect(
      Object.entries(entitlements.features)
        .filter(([, enabled]) => enabled)
        .map(([feature]) => feature)
        .sort()
    ).toEqual(
      [
        PLAN_FEATURE.CUSTOM_DOMAIN,
        PLAN_FEATURE.REMOVE_BRANDING,
        PLAN_FEATURE.CUSTOM_BRANDING,
        PLAN_FEATURE.CERTIFICATES,
        PLAN_FEATURE.VIDEO_UPLOAD,
        PLAN_FEATURE.PUBLIC_API,
        PLAN_FEATURE.BASIC_AUTH_SETTINGS,
        PLAN_FEATURE.WIDGET_CUSTOMIZATION,
        PLAN_FEATURE.CUSTOM_STUDENT_EMAILS,
        PLAN_FEATURE.ADVANCED_ANALYTICS,
        PLAN_FEATURE.PREMIUM_QUESTION_TYPES,
        PLAN_FEATURE.CONTENT_DOWNLOAD,
        PLAN_FEATURE.PAID_LANDING_THEMES,
        PLAN_FEATURE.PAID_AI_MODELS,
        PLAN_FEATURE.AI_DOCUMENT_UPLOAD,
        PLAN_FEATURE.YOUTUBE_CAPTIONS,
        PLAN_FEATURE.LEARNING_PATHS,
        PLAN_FEATURE.VERIFIABLE_CERTIFICATES,
        PLAN_FEATURE.ORG_ENROLLMENT,
        PLAN_FEATURE.SCORM
      ].sort()
    );
  });

  it('keeps the public API, basic auth settings and YouTube captions open to Early Adopter', () => {
    expect(canUsePublicApi(PLAN.EARLY_ADOPTER, false)).toBe(true);
    expect(canUseBasicAuthSettings(PLAN.EARLY_ADOPTER, false)).toBe(true);
    expect(hasPlanFeature(PLAN.EARLY_ADOPTER, PLAN_FEATURE.YOUTUBE_CAPTIONS)).toBe(true);
  });

  it('keeps the MCP key limits and the license features Early Adopter had', () => {
    expect(getMcpAutomationLimits(PLAN.EARLY_ADOPTER).maxActiveKeys).toBe(5);
    expect(getLicenseFeaturesForPlan(PLAN.EARLY_ADOPTER)).toEqual([
      LICENSE_FEATURE.CUSTOM_DOMAIN,
      LICENSE_FEATURE.CUSTOM_BRANDING,
      LICENSE_FEATURE.SCORM
    ]);
  });
});

describe('BASIC and ENTERPRISE keep their current behaviour', () => {
  it('BASIC stays free: 20 students, one template, only the owner on the team, no paid features', () => {
    expect(getPlanLimit('students', PLAN.BASIC)).toBe(20);
    expect(getPlanLimit('templates', PLAN.BASIC)).toBe(1);
    expect(getPlanLimit('teamMembers', PLAN.BASIC)).toBe(1);
    expect(getPlanLimit('academies', PLAN.BASIC)).toBe(1);
    expect(getPlanLimit('aiTokens', PLAN.BASIC)).toBe(500_000);
    expect(Object.values(getPlanEntitlements(PLAN.BASIC).features).some(Boolean)).toBe(false);
    expect(canUsePublicApi(PLAN.BASIC, false)).toBe(false);
  });

  it('ENTERPRISE is unlimited everywhere it was unlimited, with AI tokens unchanged', () => {
    expect(getPlanLimit('students', PLAN.ENTERPRISE)).toBe(Number.POSITIVE_INFINITY);
    expect(getPlanLimit('templates', PLAN.ENTERPRISE)).toBe(Number.POSITIVE_INFINITY);
    expect(getPlanLimit('teamMembers', PLAN.ENTERPRISE)).toBe(Number.POSITIVE_INFINITY);
    expect(getPlanLimit('aiTokens', PLAN.ENTERPRISE)).toBe(15_000_000);
    expect(Object.values(getPlanEntitlements(PLAN.ENTERPRISE).features).every(Boolean)).toBe(true);
  });

  it('a missing plan resolves to BASIC', () => {
    expect(getPlanEntitlements(null)).toBe(getPlanEntitlements(PLAN.BASIC));
    expect(getPlanEntitlements('UNKNOWN')).toBe(getPlanEntitlements(PLAN.BASIC));
  });
});

describe('new plans follow the PRD table', () => {
  it('Starter: 200 students, 2 team members, 1 academy, 3M AI tokens, no API, no custom domain', () => {
    expect(getPlanLimit('students', PLAN.STARTER)).toBe(200);
    expect(getPlanLimit('teamMembers', PLAN.STARTER)).toBe(2);
    expect(getPlanLimit('academies', PLAN.STARTER)).toBe(1);
    expect(getPlanLimit('aiTokens', PLAN.STARTER)).toBe(3_000_000);
    expect(canUsePublicApi(PLAN.STARTER, false)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.CUSTOM_DOMAIN)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.REMOVE_BRANDING)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.VERIFIABLE_CERTIFICATES)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.ADVANCED_ANALYTICS)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.LEARNING_PATHS)).toBe(false);
    expect(hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.LEARNING_PATHS)).toBe(false);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.CUSTOM_BRANDING)).toBe(true);
  });

  it('Starter, Growth and Scale have unlimited templates; Free keeps 1 and Early Adopter keeps 25', () => {
    expect(getPlanLimit('templates', PLAN.BASIC)).toBe(1);
    expect(getPlanLimit('templates', PLAN.EARLY_ADOPTER)).toBe(25);
    expect(getPlanLimit('templates', PLAN.STARTER)).toBe(Number.POSITIVE_INFINITY);
    expect(getPlanLimit('templates', PLAN.GROWTH)).toBe(Number.POSITIVE_INFINITY);
    expect(getPlanLimit('templates', PLAN.SCALE)).toBe(Number.POSITIVE_INFINITY);
  });

  it('Growth: 1,000 students, 5 team members, 3 academies, API and custom domain on', () => {
    expect(getPlanLimit('students', PLAN.GROWTH)).toBe(1_000);
    expect(getPlanLimit('teamMembers', PLAN.GROWTH)).toBe(5);
    expect(getPlanLimit('academies', PLAN.GROWTH)).toBe(3);
    expect(getPlanLimit('aiTokens', PLAN.GROWTH)).toBe(5_000_000);
    expect(canUsePublicApi(PLAN.GROWTH, false)).toBe(true);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.CUSTOM_DOMAIN)).toBe(true);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.ADVANCED_ANALYTICS)).toBe(true);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.LEARNING_PATHS)).toBe(true);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.ADVANCED_CERTIFICATION)).toBe(false);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.SSO)).toBe(false);
  });

  it('Scale: 5,000 students, 15 team members, 5 academies, 10M AI tokens, higher API limits', () => {
    expect(getPlanLimit('students', PLAN.SCALE)).toBe(5_000);
    expect(getPlanLimit('teamMembers', PLAN.SCALE)).toBe(15);
    expect(getPlanLimit('academies', PLAN.SCALE)).toBe(5);
    expect(getPlanLimit('aiTokens', PLAN.SCALE)).toBe(10_000_000);
    expect(hasPlanFeature(PLAN.SCALE, PLAN_FEATURE.HIGHER_API_LIMITS)).toBe(true);
    expect(hasPlanFeature(PLAN.SCALE, PLAN_FEATURE.SCORM)).toBe(true);
    expect(hasPlanFeature(PLAN.GROWTH, PLAN_FEATURE.SCORM)).toBe(true);
    expect(hasPlanFeature(PLAN.STARTER, PLAN_FEATURE.SCORM)).toBe(false);
  });

  it('offers video thumbnail regeneration on Growth, Scale and Enterprise only', () => {
    for (const planName of [PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE]) {
      expect(hasPlanFeature(planName, PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION)).toBe(true);
    }

    for (const planName of [PLAN.BASIC, PLAN.STARTER, PLAN.EARLY_ADOPTER]) {
      expect(hasPlanFeature(planName, PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION)).toBe(false);
    }

    expect(getLowestPlanWithFeature(PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION)).toBe(PLAN.GROWTH);
  });

  it('API rate limits are 100 requests a minute on Growth and 1,000 on Scale, per key and per organization', () => {
    const flat = (requestsPerMinute: number) => ({
      readPerMinute: requestsPerMinute,
      writePerMinute: requestsPerMinute,
      publishPerMinute: requestsPerMinute
    });

    expect(MCP_AUTOMATION_LIMITS_BY_PLAN[PLAN.GROWTH].rateLimits.perKey).toEqual(flat(100));
    expect(MCP_AUTOMATION_LIMITS_BY_PLAN[PLAN.GROWTH].rateLimits.perOrg).toEqual(flat(100));
    expect(MCP_AUTOMATION_LIMITS_BY_PLAN[PLAN.SCALE].maxActiveKeys).toBe(25);
    expect(MCP_AUTOMATION_LIMITS_BY_PLAN[PLAN.SCALE].rateLimits.perKey).toEqual(flat(1000));
    expect(MCP_AUTOMATION_LIMITS_BY_PLAN[PLAN.SCALE].rateLimits.perOrg).toEqual(flat(1000));
  });
});

describe('getLowestPlanWithFeature', () => {
  it('names the cheapest offered plan that unlocks each feature', () => {
    expect(getLowestPlanWithFeature(PLAN_FEATURE.CUSTOM_BRANDING)).toBe(PLAN.STARTER);
    expect(getLowestPlanWithFeature(PLAN_FEATURE.CUSTOM_DOMAIN)).toBe(PLAN.GROWTH);
    expect(getLowestPlanWithFeature(PLAN_FEATURE.REMOVE_BRANDING)).toBe(PLAN.GROWTH);
    expect(getLowestPlanWithFeature(PLAN_FEATURE.PUBLIC_API)).toBe(PLAN.GROWTH);
    expect(getLowestPlanWithFeature(PLAN_FEATURE.HIGHER_API_LIMITS)).toBe(PLAN.SCALE);
    expect(getLowestPlanWithFeature(PLAN_FEATURE.SSO)).toBe(PLAN.ENTERPRISE);
  });

  it('never names a plan nobody can buy', () => {
    for (const feature of Object.values(PLAN_FEATURE)) {
      expect([PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE]).toContain(getLowestPlanWithFeature(feature));
    }
  });
});

describe('getNextUpgradePlan', () => {
  it('steps each self-serve plan up by one', () => {
    expect(getNextUpgradePlan(PLAN.BASIC)).toBe(PLAN.STARTER);
    expect(getNextUpgradePlan(PLAN.STARTER)).toBe(PLAN.GROWTH);
    expect(getNextUpgradePlan(PLAN.GROWTH)).toBe(PLAN.SCALE);
  });

  it('treats a missing plan as Free', () => {
    expect(getNextUpgradePlan(null)).toBe(PLAN.STARTER);
    expect(getNextUpgradePlan(undefined)).toBe(PLAN.STARTER);
  });

  it('offers nothing above Scale, Enterprise or Early Adopter', () => {
    expect(getNextUpgradePlan(PLAN.SCALE)).toBeNull();
    expect(getNextUpgradePlan(PLAN.ENTERPRISE)).toBeNull();
    expect(getNextUpgradePlan(PLAN.EARLY_ADOPTER)).toBeNull();
  });
});

describe('CLOUD_PLANS', () => {
  it('offers Starter, Growth, Scale and Enterprise in order, without Early Adopter or Basic', () => {
    expect(Object.keys(CLOUD_PLANS)).toEqual([PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE]);
  });

  it('takes checkout products from the Polar product map', () => {
    for (const planName of [PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE] as const) {
      expect(CLOUD_PLANS[planName].CTA.PRODUCT_ID).toBe(POLAR_PRODUCT_IDS[planName].monthly);
      expect(CLOUD_PLANS[planName].CTA.PRODUCT_ID_YEARLY).toBe(POLAR_PRODUCT_IDS[planName].yearly);
    }
  });
});

describe('storage limits', () => {
  const GIGABYTE = 1024 ** 3;

  it('gives each plan its included storage', () => {
    expect(getPlanLimit('storageBytes', PLAN.BASIC)).toBe(0);
    expect(getPlanLimit('storageBytes', PLAN.STARTER)).toBe(100 * GIGABYTE);
    expect(getPlanLimit('storageBytes', PLAN.GROWTH)).toBe(500 * GIGABYTE);
    expect(getPlanLimit('storageBytes', PLAN.SCALE)).toBe(2048 * GIGABYTE);
    expect(getPlanLimit('storageBytes', PLAN.EARLY_ADOPTER)).toBe(50 * GIGABYTE);
    expect(getPlanLimit('storageBytes', PLAN.ENTERPRISE)).toBe(Number.POSITIVE_INFINITY);
  });

  it('formats byte counts in 1024-based units', () => {
    expect(formatStorageBytes(0)).toBe('0 B');
    expect(formatStorageBytes(512)).toBe('512 B');
    expect(formatStorageBytes(340 * 1024 ** 2)).toBe('340 MB');
    expect(formatStorageBytes(1.5 * GIGABYTE)).toBe('1.5 GB');
    expect(formatStorageBytes(25 * GIGABYTE)).toBe('25 GB');
    expect(formatStorageBytes(1024 * GIGABYTE)).toBe('1 TB');
  });
});

describe('plan rank and purchasable plans', () => {
  it('orders plans from Free up to Enterprise with Early Adopter between Starter and Growth', () => {
    const ordered = Object.entries(PLAN_RANK)
      .sort((a, b) => a[1] - b[1])
      .map(([name]) => name);

    expect(ordered).toEqual([PLAN.BASIC, PLAN.STARTER, PLAN.EARLY_ADOPTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE]);
  });

  it('lists the self-serve plans, and offers them plus Enterprise', () => {
    expect(PURCHASABLE_PLAN_NAMES).toEqual([PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE]);
    expect(OFFERED_PLAN_ORDER).toEqual([...PURCHASABLE_PLAN_NAMES, PLAN.ENTERPRISE]);
  });

  it('treats Scale and Enterprise as top tier only', () => {
    expect(isTopTierPlan(PLAN.SCALE)).toBe(true);
    expect(isTopTierPlan(PLAN.ENTERPRISE)).toBe(true);
    for (const planName of [PLAN.BASIC, PLAN.STARTER, PLAN.EARLY_ADOPTER, PLAN.GROWTH, null, undefined]) {
      expect(isTopTierPlan(planName)).toBe(false);
    }
  });
});

describe('usage helpers', () => {
  it('computes a clamped, rounded percent', () => {
    expect(usagePercent(1, 3)).toBe(33);
    expect(usagePercent(12, 10)).toBe(100);
    expect(usagePercent(5, null)).toBe(0);
    expect(usagePercent(5, undefined)).toBe(0);
    expect(usagePercent(5, Infinity)).toBe(0);
    expect(usagePercent(0, 0)).toBe(100);
  });

  it('flags a limit as reached at or past it, never when unlimited or missing', () => {
    expect(isResourceLimitReached({ used: 5, limit: 5 })).toBe(true);
    expect(isResourceLimitReached({ used: 4, limit: 5 })).toBe(false);
    expect(isResourceLimitReached({ used: 40, limit: null })).toBe(false);
    expect(isResourceLimitReached(undefined)).toBe(false);
  });

  it('reports remaining allowance, never below zero, null when unlimited', () => {
    expect(resourceLimitRemaining({ used: 3, limit: 5 })).toBe(2);
    expect(resourceLimitRemaining({ used: 7, limit: 5 })).toBe(0);
    expect(resourceLimitRemaining({ used: 7, limit: null })).toBeNull();
  });
});

describe('new Video Maker videos a month', () => {
  it.each([
    [PLAN.BASIC, 0],
    [PLAN.EARLY_ADOPTER, 0],
    [PLAN.STARTER, 0],
    [PLAN.GROWTH, Infinity],
    [PLAN.SCALE, Infinity],
    [PLAN.ENTERPRISE, Infinity]
  ])('%s includes %d', (planName, videos) => {
    expect(getPlanLimit('lessonVideos', planName)).toBe(videos);
  });

  it('starts at Growth, the plan an upgrade message names', () => {
    expect(getLowestPlanWithLimit('lessonVideos')).toBe(PLAN.GROWTH);
  });
});

describe('Dig deeper answers and follow-up videos a month', () => {
  it.each([
    [PLAN.BASIC, 0, 0],
    [PLAN.EARLY_ADOPTER, 0, 0],
    [PLAN.STARTER, 0, 0],
    [PLAN.GROWTH, 1_000, 100],
    [PLAN.SCALE, 4_000, 500],
    [PLAN.ENTERPRISE, 4_000, 500]
  ])('%s includes %i answers and %i follow-up videos', (planName, answers, followUps) => {
    expect(getPlanLimit('lessonVideoAnswers', planName)).toBe(answers);
    expect(getPlanLimit('lessonVideoFollowUps', planName)).toBe(followUps);
  });
});
