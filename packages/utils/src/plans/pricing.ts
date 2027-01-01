import { PLAN } from './constants';
import {
  GROWTH_API_REQUESTS_PER_MINUTE,
  PLAN_FEATURE,
  type PlanFeature,
  SCALE_API_REQUESTS_PER_MINUTE,
  getPlanEntitlements,
  hasPlanFeature
} from './entitlements';
import { formatStorageBytes } from './limits';
import { EXTRA_ORGANIZATION_ADDON, EXTRA_STORAGE_ADDON } from './polar-products';
import { TRANSCRIPTION_PACKS, formatTranscriptionMinutes } from './transcription';

export type PricingFeature = {
  text: string;
  /** Secondary line shown beneath the feature, such as what extra capacity costs. */
  note?: string;
  isPlus?: boolean;
};

export type CloudPricingPlan = {
  plan: string;
  name: string;
  description: string;
  /** Price billed every month, in US dollars. Null for plans priced by quote. */
  monthlyPrice: number | null;
  /** Price billed once a year, in US dollars. Null for plans priced by quote. */
  yearlyPrice: number | null;
  customPrice?: string;
  customBill?: string;
  learnersLabel: string;
  isPopular?: boolean;
  features: PricingFeature[];
};

export type SelfHostedPricingPlan = {
  name: string;
  description: string;
  price: string;
  priceSuffix: string;
  features: PricingFeature[];
};

export type PricingCompareValue = string | boolean;

export type PricingCompareSection = {
  title: string;
  rows: Array<{ feature: string; values: PricingCompareValue[] }>;
};

const FREE = getPlanEntitlements(PLAN.BASIC);
const STARTER = getPlanEntitlements(PLAN.STARTER);
const GROWTH = getPlanEntitlements(PLAN.GROWTH);
const SCALE = getPlanEntitlements(PLAN.SCALE);

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}

function formatCount(count: number): string {
  return Number.isFinite(count) ? count.toLocaleString('en-US') : 'Unlimited';
}

function formatRequestsPerMinute(requests: number): string {
  return `${formatCount(requests)} requests per minute`;
}

function formatTokens(tokens: number): string {
  return `${tokens / 1_000_000}M`;
}

/** Monthly equivalent of a plan's yearly price, or null for plans priced by quote. */
export function getYearlyPricePerMonth(plan: Pick<CloudPricingPlan, 'yearlyPrice'>): number | null {
  if (plan.yearlyPrice === null) return null;

  return plan.yearlyPrice / 12;
}

const EXTRA_ORGANIZATION_NOTE = `then ${formatUsd(EXTRA_ORGANIZATION_ADDON.MONTHLY_PRICE_USD)}/month per extra organization`;

const TRANSCRIPTION_HOUR_PRICE = `${formatUsd(TRANSCRIPTION_PACKS[0].priceUsdCents / 100 / (TRANSCRIPTION_PACKS[0].minutes / 60))}/hour`;

const TRANSCRIPTION_NOTE = `then from ${TRANSCRIPTION_HOUR_PRICE} for extra hours`;

const EXTRA_STORAGE_NOTE = `then ${formatUsd(EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD)}/month per extra ${formatStorageBytes(EXTRA_STORAGE_ADDON.AMOUNT)}`;

/** A plan's features, with its learner limit after the plan it builds on. */
export function getPlanFeatureLines(plan: CloudPricingPlan): PricingFeature[] {
  const learners = { text: plan.learnersLabel };
  const [first, ...rest] = plan.features;
  if (first?.isPlus) return [first, learners, ...rest];

  return [learners, ...plan.features];
}

export const CLOUD_PRICING_PLANS: CloudPricingPlan[] = [
  {
    plan: PLAN.STARTER,
    name: 'Starter',
    description: 'For teams launching their first academy.',
    monthlyPrice: 78,
    yearlyPrice: 468,
    learnersLabel: `${formatCount(STARTER.students)} learners`,
    features: [
      { text: `${formatCount(STARTER.teamMembers)} team members` },
      { text: 'Unlimited courses' },
      {
        text: `${formatStorageBytes(STARTER.storageBytes)} video storage and unlimited video bandwidth`,
        note: EXTRA_STORAGE_NOTE
      },
      { text: 'Custom branding and branded certificates' },
      { text: 'Verifiable certificates with a public verification code' },
      { text: 'All quiz question types' },
      { text: 'Multi-language courses' },
      {
        text: `${formatTranscriptionMinutes(STARTER.transcriptionMinutes)} of video transcription a month`,
        note: TRANSCRIPTION_NOTE
      },
      { text: 'Student AI assistant' },
      { text: `MCP server with ${formatTokens(STARTER.aiTokens)} AI tokens a month` },
      { text: 'CSV bulk import' },
      { text: 'Basic analytics and email support' }
    ]
  },
  {
    plan: PLAN.GROWTH,
    name: 'Growth',
    description: 'The main plan, with your own domain and the API.',
    monthlyPrice: 158,
    yearlyPrice: 948,
    learnersLabel: `${formatCount(GROWTH.students)} learners`,
    isPopular: true,
    features: [
      { text: 'Everything in Starter, plus:', isPlus: true },
      { text: `${formatCount(GROWTH.teamMembers)} team members` },
      { text: 'Custom domain with SSL' },
      { text: 'Remove ClassroomIO branding' },
      { text: `${formatStorageBytes(GROWTH.storageBytes)} video storage`, note: EXTRA_STORAGE_NOTE },
      {
        text: `${formatTranscriptionMinutes(GROWTH.transcriptionMinutes)} of video transcription a month`,
        note: TRANSCRIPTION_NOTE
      },
      { text: `API at ${formatRequestsPerMinute(GROWTH_API_REQUESTS_PER_MINUTE)}` },
      { text: 'Webhooks with a delivery log' },
      { text: 'Zapier integration' },
      { text: `Up to ${formatCount(GROWTH.academies)} organizations`, note: EXTRA_ORGANIZATION_NOTE },
      { text: 'SCORM 1.2 and 2004 import' },
      { text: 'Video Maker for lessons', note: 'uses AI credits' },
      { text: 'Video thumbnail regeneration' },
      { text: 'Certificate expiry dates' },
      { text: 'Customisable student email templates' },
      { text: 'Learning paths with prerequisites and path certificates' },
      { text: 'Organisation-level enrolment' },
      { text: 'Advanced analytics and priority email support' }
    ]
  },
  {
    plan: PLAN.SCALE,
    name: 'Scale',
    description: 'For larger programmes running several organizations.',
    monthlyPrice: 380,
    yearlyPrice: 2280,
    learnersLabel: `${formatCount(SCALE.students)} learners`,
    features: [
      { text: 'Everything in Growth, plus:', isPlus: true },
      { text: `${formatCount(SCALE.teamMembers)} team members` },
      { text: `${formatTokens(SCALE.aiTokens)} AI tokens a month` },
      { text: 'Advanced certification programmes' },
      { text: `${formatStorageBytes(SCALE.storageBytes)} video storage`, note: EXTRA_STORAGE_NOTE },
      {
        text: `${formatTranscriptionMinutes(SCALE.transcriptionMinutes)} of video transcription a month`,
        note: TRANSCRIPTION_NOTE
      },
      { text: `API at ${formatRequestsPerMinute(SCALE_API_REQUESTS_PER_MINUTE)}` },
      { text: `Up to ${formatCount(SCALE.academies)} organizations`, note: EXTRA_ORGANIZATION_NOTE },
      { text: 'Sandbox environment (coming soon)' },
      { text: 'Named contact' }
    ]
  },
  {
    plan: PLAN.ENTERPRISE,
    name: 'Enterprise',
    description: `For more than ${formatCount(SCALE.students)} learners, with SSO and an SLA.`,
    monthlyPrice: null,
    yearlyPrice: null,
    customPrice: 'Custom',
    customBill: 'Annual contract, priced by learner band',
    learnersLabel: `Above ${formatCount(SCALE.students)} learners`,
    features: [
      { text: 'Everything in Scale, plus:', isPlus: true },
      { text: 'Unlimited team members' },
      { text: 'SSO (OIDC)' },
      { text: 'SCIM (coming soon)' },
      { text: 'Audit logs (coming soon)' },
      { text: 'An SLA' },
      { text: 'Custom data residency' },
      { text: 'Security review support, DPA and custom contract' },
      { text: 'Custom onboarding course built with you' }
    ]
  }
];

export const FREE_PRICING_PLAN = {
  name: 'Free',
  description: 'Build and test your first academy. No card needed.',
  learnersLabel: `${formatCount(FREE.students)} learners`,
  features: [
    { text: `${formatCount(FREE.teamMembers)} team member` },
    { text: `${formatCount(FREE.academies)} organization` },
    { text: `Up to ${formatCount(FREE.courses)} courses` },
    { text: 'Video embeds only, no uploads' },
    { text: 'Student AI assistant' },
    { text: 'Academy and course landing pages, with one free theme' },
    { text: `${formatTokens(FREE.aiTokens)} AI tokens a month` },
    { text: 'MCP server' },
    { text: 'Onboarding with ClassroomIO Academy courses' }
  ] satisfies PricingFeature[]
};

export const FREE_MIGRATION_PROMISE = {
  hours: 48,
  title: 'Free migration from any platform',
  description: 'We move your courses, learners and content for you at no cost, whichever plan you choose.',
  cta: 'Book your free migration',
  href: 'https://cal.com/classroomio/migration'
};

export const SELF_HOSTED_PRICING_PLANS: SelfHostedPricingPlan[] = [
  {
    name: 'Community',
    description: 'Run ClassroomIO on your own servers.',
    price: 'Free',
    priceSuffix: 'forever',
    features: [{ text: 'AGPL-3.0 licence' }, { text: 'Self-hosting guide' }, { text: 'Community support' }]
  },
  {
    name: 'Self-hosted License',
    description: 'A commercial licence for one organisation.',
    price: '$1,999',
    priceSuffix: '/year',
    features: [
      { text: 'Commercial licence, so your changes can stay private' },
      { text: 'Unlimited learners' },
      { text: 'Email support' },
      { text: 'Help with upgrades' }
    ]
  },
  {
    name: 'Enterprise',
    description: 'Cloud or self-hosted, with an SLA.',
    price: '$6,000',
    priceSuffix: '/year and up',
    features: [
      { text: 'Everything in Self-hosted License, plus:', isPlus: true },
      { text: 'SSO and an SLA' },
      { text: 'Priority support and a named contact' },
      { text: 'Free migration from any LMS' },
      { text: 'Onboarding' }
    ]
  }
];

const COMPARED_PLAN_NAMES = [PLAN.BASIC, PLAN.STARTER, PLAN.GROWTH, PLAN.SCALE, PLAN.ENTERPRISE];

const COMPARED_PLANS = COMPARED_PLAN_NAMES.slice(0, 4).map((planName) => getPlanEntitlements(planName));

function compareFeatureRow(feature: string, planFeature: PlanFeature) {
  return { feature, values: COMPARED_PLAN_NAMES.map((planName) => hasPlanFeature(planName, planFeature)) };
}

function compareLimitRow(
  feature: string,
  format: (plan: (typeof COMPARED_PLANS)[number]) => string,
  enterprise: string
) {
  const planValues = COMPARED_PLANS.map(format);

  return { feature, values: [...planValues, enterprise] };
}

export const PRICING_COMPARE_TABLE: PricingCompareSection[] = [
  {
    title: 'Usage',
    rows: [
      compareLimitRow('Maximum learners', (plan) => formatCount(plan.students), `Above ${formatCount(SCALE.students)}`),
      compareLimitRow('Team members', (plan) => formatCount(plan.teamMembers), 'Unlimited'),
      compareLimitRow('Number of organizations', (plan) => formatCount(plan.academies), 'Unlimited'),
      compareLimitRow('Courses', (plan) => formatCount(plan.courses), 'Unlimited'),
      { feature: 'Video bandwidth', values: ['Unlimited', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
      compareLimitRow(
        'Video storage',
        (plan) => (plan.storageBytes > 0 ? formatStorageBytes(plan.storageBytes) : 'Embeds only'),
        'Custom'
      ),
      compareLimitRow('AI tokens a month', (plan) => formatTokens(plan.aiTokens), 'Custom'),
      compareLimitRow(
        'Video transcription a month',
        (plan) =>
          plan.transcriptionMinutes > 0 ? formatTranscriptionMinutes(plan.transcriptionMinutes) : 'Not included',
        'Unlimited'
      )
    ]
  },
  {
    title: 'Courses and certificates',
    rows: [
      compareFeatureRow('All quiz question types', PLAN_FEATURE.PREMIUM_QUESTION_TYPES),
      {
        feature: 'Extra transcription hours',
        values: COMPARED_PLAN_NAMES.map((planName) => {
          if (planName === PLAN.ENTERPRISE) return hasPlanFeature(planName, PLAN_FEATURE.VIDEO_UPLOAD);

          return hasPlanFeature(planName, PLAN_FEATURE.VIDEO_UPLOAD) ? `From ${TRANSCRIPTION_HOUR_PRICE}` : false;
        })
      },
      { feature: 'Student AI assistant', values: [true, true, true, true, true] },
      { feature: 'Video Maker', values: ['2 trial videos', '2 trial videos', true, true, true] },
      { feature: 'Multi-language', values: [true, true, true, true, true] },
      { feature: 'MCP server', values: [true, true, true, true, true] },
      compareFeatureRow('SCORM 1.2 and 2004 import', PLAN_FEATURE.SCORM),
      compareFeatureRow('Video thumbnail regeneration', PLAN_FEATURE.VIDEO_THUMBNAIL_REGENERATION),
      compareFeatureRow('Branded certificates', PLAN_FEATURE.CERTIFICATES),
      compareFeatureRow('Learning path certificates', PLAN_FEATURE.LEARNING_PATHS),
      compareFeatureRow('Certificate verification codes', PLAN_FEATURE.CERTIFICATES),
      compareFeatureRow('Certificate expiry dates', PLAN_FEATURE.VERIFIABLE_CERTIFICATES),
      compareFeatureRow('Learning paths with prerequisites', PLAN_FEATURE.LEARNING_PATHS),
      compareFeatureRow('Advanced certification programmes', PLAN_FEATURE.ADVANCED_CERTIFICATION)
    ]
  },
  {
    title: 'Brand and integrations',
    rows: [
      compareFeatureRow('Custom branding', PLAN_FEATURE.CUSTOM_BRANDING),
      compareFeatureRow('Customisable student emails', PLAN_FEATURE.CUSTOM_STUDENT_EMAILS),
      compareFeatureRow('Custom domain with SSL', PLAN_FEATURE.CUSTOM_DOMAIN),
      compareFeatureRow('Remove ClassroomIO branding', PLAN_FEATURE.REMOVE_BRANDING),
      {
        feature: 'API',
        values: COMPARED_PLAN_NAMES.map((planName) => {
          const { api } = getPlanEntitlements(planName);

          return api.enabled ? formatRequestsPerMinute(api.rateLimits.perOrg.readPerMinute) : false;
        })
      },
      compareFeatureRow('Webhooks with a delivery log', PLAN_FEATURE.PUBLIC_API),
      compareFeatureRow('Zapier', PLAN_FEATURE.PUBLIC_API),
      { feature: 'Sandbox environment', values: [false, false, false, 'Coming soon', 'Coming soon'] }
    ]
  },
  {
    title: 'Security and support',
    rows: [
      compareFeatureRow('SSO (OIDC)', PLAN_FEATURE.SSO),
      { feature: 'SCIM', values: [false, false, false, false, 'Coming soon'] },
      { feature: 'Audit logs', values: [false, false, false, false, 'Coming soon'] },
      { feature: 'SLA', values: [false, false, false, false, true] },
      {
        feature: 'Support',
        values: ['Community', 'Email', 'Priority email', 'Named contact', 'Priority, named contact']
      }
    ]
  }
];
