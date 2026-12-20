import { POLAR_PRODUCT_IDS, type PurchasablePlan } from './polar-products';
import { CLOUD_PRICING_PLANS, getPlanFeatureLines, type CloudPricingPlan } from './pricing';

const ENTERPRISE_SALES_LINK = 'https://cal.com/classroomio/enterprise';

type CloudPlanKey = PurchasablePlan | 'ENTERPRISE';

function toPriceLabel(amount: number | null, customPrice: string | undefined): string {
  if (amount === null) return customPrice ?? '';

  return amount.toLocaleString('en-US');
}

function toCloudPlanCard(plan: CloudPricingPlan) {
  const isQuoted = plan.monthlyPrice === null;
  const productIds = isQuoted ? null : POLAR_PRODUCT_IDS[plan.plan as PurchasablePlan];
  const featureLines = getPlanFeatureLines(plan);
  const features = featureLines.map((feature) => feature.text);
  const featureNotes: Record<string, string> = Object.fromEntries(
    featureLines.flatMap((feature) => (feature.note ? [[feature.text, feature.note]] : []))
  );

  return {
    NAME: plan.name,
    DESCRIPTION: plan.description,
    PRICE: {
      CURRENCY: isQuoted ? '' : '$',
      MONTHLY: toPriceLabel(plan.monthlyPrice, plan.customPrice),
      YEARLY: toPriceLabel(plan.yearlyPrice, plan.customPrice),
      IS_PREMIUM: isQuoted
    },
    FEATURES: features,
    FEATURE_NOTES: featureNotes,
    CTA: productIds
      ? {
          DASHBOARD_LABEL: 'Upgrade',
          IS_DISABLED: false,
          PRODUCT_ID: productIds.monthly,
          PRODUCT_ID_YEARLY: productIds.yearly
        }
      : {
          DASHBOARD_LABEL: 'Contact us',
          DASHBOARD_LINK: ENTERPRISE_SALES_LINK,
          IS_DISABLED: false
        }
  };
}

export type CloudPlanCard = ReturnType<typeof toCloudPlanCard>;

/** Plan cards for the dashboard upgrade dialog, in the order the website lists them. */
export const CLOUD_PLANS = Object.fromEntries(
  CLOUD_PRICING_PLANS.map((plan) => [plan.plan, toCloudPlanCard(plan)])
) as Record<CloudPlanKey, CloudPlanCard>;
