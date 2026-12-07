import { PLAN } from './constants';
import { PLAN_FEATURE, getPlanEntitlements, hasPlanFeature } from './entitlements';
import { formatStorageBytes } from './limits';

export type PricingFeature = { text: string; isPlus?: boolean };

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

function formatTokens(tokens: number): string {
  return `${tokens / 1_000_000}M`;
}

/** Monthly equivalent of a plan's yearly price, or null for plans priced by quote. */
export function getYearlyPricePerMonth(plan: Pick<CloudPricingPlan, 'yearlyPrice'>): number | null {
  if (plan.yearlyPrice === null) return null;

  return plan.yearlyPrice / 12;
}

/** A plan's features as plain lines, with its learner limit after the plan it builds on. */
export function getPlanFeatureLines(plan: CloudPricingPlan): string[] {
  const [first, ...rest] = plan.features;
  if (first?.isPlus) return [first.text, plan.learnersLabel, ...rest.map((feature) => feature.text)];

  return [plan.learnersLabel, ...plan.features.map((feature) => feature.text)];
}

export const CLOUD_PRICING_PLANS: CloudPricingPlan[] = [
  {
    plan: PLAN.STARTER,
    name: 'Starter',
    description: 'For teams launching their first academy.',
    monthlyPrice: 78,
    yearlyPrice: 468,
    learnersLabel: `${formatCount(STARTER.students)} monthly active learners`,
    features: [
      { text: `${formatCount(STARTER.teamMembers)} team members` },
      { text: 'Unlimited courses and video streaming' },
      { text: 'Custom branding and branded certificates' },
      { text: 'All quiz question types' },
      { text: 'Multi-language courses' },
      { text: 'Video transcription and AI assistant' },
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
    learnersLabel: `${formatCount(GROWTH.students)} monthly active learners`,
    isPopular: true,
    features: [
      { text: 'Everything in Starter, plus:', isPlus: true },
      { text: `${formatCount(GROWTH.teamMembers)} team members` },
      { text: 'Custom domain with SSL' },
      { text: 'Remove ClassroomIO branding' },
      { text: 'REST API, webhooks and Zapier' },
      { text: 'Multiple academies' },
      { text: 'Verifiable certificates with expiry and renewal' },
      { text: 'Learning paths with prerequisites' },
      { text: 'Organisation-level enrolment' },
      { text: 'Advanced analytics and priority email support' }
    ]
  },
  {
    plan: PLAN.SCALE,
    name: 'Scale',
    description: 'For larger programmes running several academies.',
    monthlyPrice: 380,
    yearlyPrice: 2280,
    learnersLabel: `${formatCount(SCALE.students)} monthly active learners`,
    features: [
      { text: 'Everything in Growth, plus:', isPlus: true },
      { text: `${formatCount(SCALE.teamMembers)} team members` },
      { text: `${formatTokens(SCALE.aiTokens)} AI tokens a month` },
      { text: 'Advanced certification programmes' },
      { text: 'Higher API rate limits and a webhook delivery log' },
      { text: 'Native CRM integration' },
      { text: 'Sandbox environment' },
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
      { text: 'SSO (OIDC) and SCIM' },
      { text: 'Audit logs and an SLA' },
      { text: 'Custom data residency' },
      { text: 'SCORM and xAPI' },
      { text: 'Security review support, DPA and custom contract' },
      { text: 'Free migration from any LMS and onboarding' }
    ]
  }
];

export const FREE_PRICING_PLAN = {
  name: 'Free',
  description: 'Build and test your first academy. No card needed.',
  learnersLabel: `${formatCount(FREE.students)} learners`,
  features: [
    { text: `${formatCount(FREE.teamMembers)} team member` },
    { text: `${formatCount(FREE.academies)} academy` },
    { text: 'Unlimited courses' },
    { text: 'Video embeds, no uploads' },
    { text: 'Student AI assistant' },
    { text: 'Academy, organization and course landing pages' },
    { text: `${formatTokens(FREE.aiTokens)} AI tokens a month` },
    { text: 'MCP server, so you can import as many courses as you want' }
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

const COMPARED_PLANS = [FREE, STARTER, GROWTH, SCALE];

function compareLimitRow(
  feature: string,
  format: (plan: (typeof COMPARED_PLANS)[number]) => string,
  enterprise: string
) {
  return { feature, values: [...COMPARED_PLANS.map(format), enterprise] };
}

export const PRICING_COMPARE_TABLE: PricingCompareSection[] = [
  {
    title: 'Usage',
    rows: [
      compareLimitRow('Maximum learners', (plan) => formatCount(plan.students), `Above ${formatCount(SCALE.students)}`),
      compareLimitRow('Team members', (plan) => formatCount(plan.teamMembers), 'Unlimited'),
      compareLimitRow('Number of academies', (plan) => formatCount(plan.academies), 'Unlimited'),
      { feature: 'Courses', values: ['Unlimited', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
      { feature: 'Video streaming', values: ['Embeds only', 'Unlimited', 'Unlimited', 'Unlimited', 'Unlimited'] },
      compareLimitRow(
        'Included storage',
        (plan) => (plan.storageBytes > 0 ? formatStorageBytes(plan.storageBytes) : 'None'),
        'Custom'
      ),
      compareLimitRow('AI tokens a month', (plan) => formatTokens(plan.aiTokens), 'Custom')
    ]
  },
  {
    title: 'Courses and certificates',
    rows: [
      {
        feature: 'All quiz question types',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.PREMIUM_QUESTION_TYPES), true, true, true, true]
      },
      {
        feature: 'Video transcription and AI assistant',
        values: ['AI assistant only', true, true, true, true]
      },
      { feature: 'Multi-language', values: [true, true, true, true, true] },
      { feature: 'MCP server', values: [true, true, true, true, true] },
      {
        feature: 'Branded certificates',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.CERTIFICATES), true, true, true, true]
      },
      {
        feature: 'Verifiable certificates',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.VERIFIABLE_CERTIFICATES), false, true, true, true]
      },
      {
        feature: 'Learning paths with prerequisites',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.LEARNING_PATHS), false, true, true, true]
      },
      {
        feature: 'Advanced certification programmes',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.ADVANCED_CERTIFICATION), false, false, true, true]
      }
    ]
  },
  {
    title: 'Brand and integrations',
    rows: [
      {
        feature: 'Custom branding',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.CUSTOM_BRANDING), true, true, true, true]
      },
      {
        feature: 'Custom domain with SSL',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.CUSTOM_DOMAIN), false, true, true, true]
      },
      {
        feature: 'Remove ClassroomIO branding',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.REMOVE_BRANDING), false, true, true, true]
      },
      {
        feature: 'REST API, webhooks and Zapier',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.PUBLIC_API), false, true, true, true]
      },
      {
        feature: 'Native CRM integration',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.CRM_INTEGRATION), false, false, true, true]
      }
    ]
  },
  {
    title: 'Security and support',
    rows: [
      {
        feature: 'SSO (OIDC) and SCIM',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.SSO), false, false, false, true]
      },
      {
        feature: 'Audit logs and SLA',
        values: [hasPlanFeature(PLAN.BASIC, PLAN_FEATURE.AUDIT_LOGS), false, false, false, true]
      },
      {
        feature: 'Support',
        values: ['Community', 'Email', 'Priority email', 'Named contact', 'Priority, named contact']
      }
    ]
  }
];
