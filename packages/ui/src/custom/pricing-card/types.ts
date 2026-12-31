export interface PlanData {
  NAME: string;
  DESCRIPTION?: string;
  PRICE: {
    CURRENCY: string;
    MONTHLY: string;
    YEARLY: string;
    IS_PREMIUM: boolean;
  };
  FEATURES: string[];
  /** Secondary line shown beneath a feature, keyed by the feature text. */
  FEATURE_NOTES?: Record<string, string>;
  CTA: {
    LABEL?: string;
    LINK?: string;
    DASHBOARD_LABEL: string;
    DASHBOARD_LINK?: string;
    IS_DISABLED: boolean;
    PRODUCT_ID?: string;
    PRODUCT_ID_YEARLY?: string;
  };
}
