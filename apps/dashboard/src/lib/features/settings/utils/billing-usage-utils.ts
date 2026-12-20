import {
  CLOUD_PRICING_PLANS,
  PLAN,
  formatStorageBytes,
  formatUsd,
  type BillingInterval,
  type OrgUsageLimits,
  type ResourceUsage
} from '@cio/utils/plans';

export const BILLING_USAGE_RESOURCES = ['students', 'teamMembers', 'academies', 'storageBytes'] as const;

export type BillingUsageResource = (typeof BILLING_USAGE_RESOURCES)[number];

export type BillingUsageMeter = {
  resource: BillingUsageResource;
  used: number;
  limit: number | null;
  usedLabel: string;
  limitLabel: string | null;
  percent: number;
};

function toUsagePercent(usage: ResourceUsage): number {
  if (usage.limit === null) return 0;
  if (usage.limit <= 0) return 100;

  return Math.min(100, Math.round((usage.used / usage.limit) * 100));
}

function formatUsageValue(resource: BillingUsageResource, value: number): string {
  if (resource === 'storageBytes') return formatStorageBytes(value);

  return value.toLocaleString('en-US');
}

/** Usage meters for the billing page, in display order, skipping resources the account payload left out. */
export function getBillingUsageMeters(limits: OrgUsageLimits | null | undefined): BillingUsageMeter[] {
  return BILLING_USAGE_RESOURCES.flatMap((resource) => {
    const usage = limits?.[resource];
    if (!usage) return [];
    if (resource === 'storageBytes' && usage.limit === 0 && usage.used === 0) return [];

    const usedLabel = formatUsageValue(resource, usage.used);
    const limitLabel = usage.limit === null ? null : formatUsageValue(resource, usage.limit);
    const percent = toUsagePercent(usage);

    return [{ resource, used: usage.used, limit: usage.limit, usedLabel, limitLabel, percent }];
  });
}

export type PlanBannerThemeName = 'gray' | 'sky' | 'blue' | 'navy' | 'sand' | 'ink';

export type PlanBannerTheme = {
  name: PlanBannerThemeName;
  background: string;
  foreground: string;
  label: string;
  muted: string;
  track: string;
  fill: string;
  rule: string;
  button: 'default' | 'secondary';
};

const PLAN_BANNER_THEMES: Record<PlanBannerThemeName, PlanBannerTheme> = {
  gray: {
    name: 'gray',
    background: '#F4F4F5',
    foreground: '#17140F',
    label: '#0233BD',
    muted: '#52525B',
    track: '#E4E4E7',
    fill: '#0233BD',
    rule: '#E4E4E7',
    button: 'default'
  },
  sky: {
    name: 'sky',
    background: '#EEF2FF',
    foreground: '#0B1A4A',
    label: '#0233BD',
    muted: '#3B4A7A',
    track: '#D6DEFF',
    fill: '#0233BD',
    rule: '#D6DEFF',
    button: 'default'
  },
  blue: {
    name: 'blue',
    background: '#0233BD',
    foreground: '#FFFFFF',
    label: '#ADC3FF',
    muted: '#D6DEFF',
    track: 'rgba(255, 255, 255, 0.18)',
    fill: '#ADC3FF',
    rule: 'rgba(255, 255, 255, 0.18)',
    button: 'secondary'
  },
  navy: {
    name: 'navy',
    background: '#0B1A4A',
    foreground: '#FFFFFF',
    label: '#ADC3FF',
    muted: '#C3CDF0',
    track: 'rgba(255, 255, 255, 0.16)',
    fill: '#ADC3FF',
    rule: 'rgba(255, 255, 255, 0.16)',
    button: 'secondary'
  },
  sand: {
    name: 'sand',
    background: '#F1EEE7',
    foreground: '#17140F',
    label: '#0233BD',
    muted: '#6B6152',
    track: '#E3DACA',
    fill: '#0233BD',
    rule: '#E3DACA',
    button: 'default'
  },
  ink: {
    name: 'ink',
    background: '#17140F',
    foreground: '#FDFBF7',
    label: '#ADC3FF',
    muted: '#E3DACA',
    track: 'rgba(253, 251, 247, 0.14)',
    fill: '#ADC3FF',
    rule: 'rgba(253, 251, 247, 0.14)',
    button: 'secondary'
  }
};

const PLAN_BANNER_THEME_BY_PLAN: Record<string, PlanBannerThemeName> = {
  [PLAN.BASIC]: 'gray',
  [PLAN.STARTER]: 'sky',
  [PLAN.GROWTH]: 'blue',
  [PLAN.SCALE]: 'navy',
  [PLAN.EARLY_ADOPTER]: 'sand',
  [PLAN.ENTERPRISE]: 'ink'
};

/** Colours of the billing page plan banner for `planName`; unknown and missing plans get the Free theme. */
export function getPlanBannerTheme(planName: string | null | undefined): PlanBannerTheme {
  const themeName = PLAN_BANNER_THEME_BY_PLAN[planName || PLAN.BASIC] ?? 'gray';

  return PLAN_BANNER_THEMES[themeName];
}

export type PlanPriceLine = {
  key: string;
  price?: string;
};

/** Translation key, and price where one applies, describing what `planName` costs on `interval`. */
export function getPlanPriceLine(
  planName: string | null | undefined,
  interval: BillingInterval | null | undefined
): PlanPriceLine {
  if (!planName || planName === PLAN.BASIC) return { key: 'settings.billing.banner.price.free' };
  if (planName === PLAN.ENTERPRISE) return { key: 'settings.billing.banner.price.custom' };
  if (planName === PLAN.EARLY_ADOPTER) {
    return {
      key: interval ? `settings.billing.banner.price.legacy_${interval}` : 'settings.billing.banner.price.legacy'
    };
  }

  const pricing = CLOUD_PRICING_PLANS.find((entry) => entry.plan === planName);
  if (!pricing?.monthlyPrice || !pricing.yearlyPrice) return { key: 'settings.billing.banner.price.custom' };

  if (interval === 'yearly') {
    return { key: 'settings.billing.banner.price.yearly', price: formatUsd(pricing.yearlyPrice) };
  }

  const price = formatUsd(pricing.monthlyPrice);

  return {
    key: interval === 'monthly' ? 'settings.billing.banner.price.monthly' : 'settings.billing.banner.price.per_month',
    price
  };
}

export type PlanBannerAction = 'upgrade' | 'manage' | 'change' | 'portal' | 'contact' | 'none';

export type PlanBannerActionContext = {
  planName: string | null | undefined;
  provider: string | null | undefined;
  subscriptionId: string | null | undefined;
  canPurchase: boolean;
};

const BILLING_PORTAL_PROVIDERS = ['polar', 'lmz'];

/**
 * What the plan banner offers: `upgrade` scrolls to the plan cards, `manage` pairs a change-plan link with the billing
 * portal, `change` is the change-plan link alone, `portal` is the billing portal alone, `contact` links to sales and
 * `none` offers nothing. Enterprise is set up by hand, so it reaches the portal only through a Polar subscription.
 */
export function getPlanBannerAction({
  planName,
  provider,
  subscriptionId,
  canPurchase
}: PlanBannerActionContext): PlanBannerAction {
  if (!canPurchase) return 'none';
  if (!planName || planName === PLAN.BASIC || planName === PLAN.EARLY_ADOPTER) return 'upgrade';

  if (planName === PLAN.ENTERPRISE) {
    const hasPolarSubscription = provider === 'polar' && Boolean(subscriptionId);

    return hasPolarSubscription ? 'portal' : 'contact';
  }

  const hasBillingPortal = BILLING_PORTAL_PROVIDERS.includes(provider ?? '');

  return hasBillingPortal ? 'manage' : 'change';
}
