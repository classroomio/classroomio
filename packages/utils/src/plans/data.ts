import { POLAR_PRODUCT_IDS } from './polar-products';

export default {
  BASIC: {
    NAME: 'Basic',
    DESCRIPTION: 'Free tier plan for personal use, no credit card required.',
    PRICE: {
      CURRENCY: '$',
      MONTHLY: '0',
      YEARLY: '0',
      IS_PREMIUM: false
    },
    FEATURES: [
      'Unlimited Courses',
      'Unlimited Q/A',
      'Unlimited Programs',
      '20 Students',
      'Advanced Course Builder (no video upload)',
      '500K AI credits / month',
      'MCP access',
      'ClassroomIO branding'
    ],
    CTA: {
      LABEL: 'Signup Now',
      LINK: '/signup?plan=free',
      DASHBOARD_LABEL: 'Downgrade',
      DASHBOARD_LINK: '#disabled',
      IS_DISABLED: true
    }
  },
  EARLY_ADOPTER: {
    NAME: 'Early Adopters',
    DESCRIPTION: 'For fast growing teaching businesses that aim to scale.',
    PRICE: {
      CURRENCY: '$',
      MONTHLY: '35',
      YEARLY: '350',
      IS_PREMIUM: false
    },
    FEATURES: [
      'Everything in Basic',
      'Unlimited Collaborators',
      '10K Students',
      '100 GB storage',
      'Course Builder with Video Upload & Certificate',
      '3M AI credits / month',
      'MCP access',
      'Custom Branding',
      'Custom Domain',
      'API with limits',
      'Includes all upcoming features'
    ],
    CTA: {
      LABEL: 'I want in',
      LINK: '/signup?plan=early-adopter',
      DASHBOARD_LABEL: 'Upgrade now',
      DASHBOARD_LINK: '',
      IS_DISABLED: false,
      PRODUCT_ID: '1e11ad75-c422-41c1-a541-0e989281276c',
      PRODUCT_ID_YEARLY: 'a84d3a82-3259-4300-b2bf-dccb7bd7814c'
    }
  },
  ENTERPRISE: {
    NAME: 'Enterprise',
    DESCRIPTION: 'Best suited for larger businesses that need more control',
    PRICE: {
      CURRENCY: '',
      MONTHLY: 'Request Pricing',
      YEARLY: 'Request Pricing',
      IS_PREMIUM: true
    },
    FEATURES: [
      'Everything in Early Adopters plus:',
      'Unlimited students',
      '15M AI credits / month',
      'Unlimited API requests',
      'SSO',
      '24/7 Support',
      'Need on-prem deployment, SSO, or a commercial license? Contact us.'
    ],
    CTA: {
      LABEL: 'Contact Us',
      LINK: 'https://cal.com/classroomio/enterprise',
      DASHBOARD_LABEL: 'Contact Us',
      DASHBOARD_LINK: 'https://cal.com/classroomio/enterprise',
      IS_DISABLED: false
    }
  }
};

/** Plans offered on the cloud today. Early Adopter is not offered anymore and Basic stays off the cards. */
export const CLOUD_PLANS = {
  STARTER: {
    NAME: 'Starter',
    DESCRIPTION: 'For new academies getting their first courses in front of students.',
    PRICE: {
      CURRENCY: '$',
      MONTHLY: '78',
      YEARLY: '468',
      IS_PREMIUM: false
    },
    FEATURES: [
      '200 maximum students',
      '2 team members',
      '1 academy',
      '25 GB storage',
      'Unlimited courses and video streaming',
      '3M AI tokens / month',
      'Custom branding and branded certificates',
      'All quiz question types',
      'MCP access and AI assistant',
      'Basic analytics'
    ],
    CTA: {
      DASHBOARD_LABEL: 'Upgrade',
      IS_DISABLED: false,
      PRODUCT_ID: POLAR_PRODUCT_IDS.STARTER.monthly,
      PRODUCT_ID_YEARLY: POLAR_PRODUCT_IDS.STARTER.yearly
    }
  },
  GROWTH: {
    NAME: 'Growth',
    DESCRIPTION: 'For growing teaching businesses that need their own domain and integrations.',
    PRICE: {
      CURRENCY: '$',
      MONTHLY: '158',
      YEARLY: '948',
      IS_PREMIUM: false
    },
    FEATURES: [
      'Everything in Starter, plus:',
      '1,000 maximum students',
      '5 team members',
      '3 academies',
      '250 GB storage',
      '5M AI tokens / month',
      'Custom domain with SSL',
      'Remove ClassroomIO branding',
      'REST API, webhooks and Zapier',
      'Verifiable certificates and learning paths',
      'Advanced analytics',
      'Free migration from any platform'
    ],
    CTA: {
      DASHBOARD_LABEL: 'Upgrade',
      IS_DISABLED: false,
      PRODUCT_ID: POLAR_PRODUCT_IDS.GROWTH.monthly,
      PRODUCT_ID_YEARLY: POLAR_PRODUCT_IDS.GROWTH.yearly
    }
  },
  SCALE: {
    NAME: 'Scale',
    DESCRIPTION: 'For established academies running several programmes at once.',
    PRICE: {
      CURRENCY: '$',
      MONTHLY: '380',
      YEARLY: '2,280',
      IS_PREMIUM: false
    },
    FEATURES: [
      'Everything in Growth, plus:',
      '5,000 maximum students',
      '15 team members',
      '5 academies',
      '1 TB storage',
      '10M AI tokens / month',
      'Advanced certification programmes',
      'Higher API rate limits',
      'Native CRM integration and sandbox'
    ],
    CTA: {
      DASHBOARD_LABEL: 'Upgrade',
      IS_DISABLED: false,
      PRODUCT_ID: POLAR_PRODUCT_IDS.SCALE.monthly,
      PRODUCT_ID_YEARLY: POLAR_PRODUCT_IDS.SCALE.yearly
    }
  },
  ENTERPRISE: {
    NAME: 'Enterprise',
    DESCRIPTION: 'For large organisations that need more control.',
    PRICE: {
      CURRENCY: '',
      MONTHLY: 'Custom',
      YEARLY: 'Custom',
      IS_PREMIUM: true
    },
    FEATURES: [
      'Everything in Scale, plus:',
      'Unlimited students, team members and academies',
      'Custom storage',
      'SSO (OIDC) and SCIM',
      'Audit logs and SLA',
      'SCORM / xAPI',
      'Custom data residency'
    ],
    CTA: {
      DASHBOARD_LABEL: 'Contact us',
      DASHBOARD_LINK: 'https://cal.com/classroomio/enterprise',
      IS_DISABLED: false
    }
  }
};
