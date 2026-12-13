import { ARFEEN_KHAN_CREDENTIALS, ARFEEN_KHAN_QUOTE, CUSTOMER_CARDS as CUSTOMER_GRID_CARDS } from './customers';
import {
  CLOUD_PRICING_PLANS,
  FREE_MIGRATION_PROMISE,
  FREE_PRICING_PLAN,
  PRICING_ADDONS,
  PLAN,
  PRICING_COMPARE_TABLE,
  SELF_HOSTED_PRICING_PLANS,
  formatUsd,
  getStudentLimit,
  getYearlyPricePerMonth,
  type CloudPricingPlan,
  type PricingCompareSection,
  type PricingCompareValue,
  type PricingFeature
} from '@cio/utils/plans';

function getPricedPlan(planName: string) {
  const plan = CLOUD_PRICING_PLANS.find((candidate) => candidate.plan === planName);
  const yearlyPricePerMonth = plan ? getYearlyPricePerMonth(plan) : null;
  if (!plan || plan.monthlyPrice === null || yearlyPricePerMonth === null) {
    throw new Error(`${planName} has no self-serve price`);
  }

  const learners = getStudentLimit(planName).toLocaleString('en-US');

  return { monthly: formatUsd(plan.monthlyPrice), yearlyPerMonth: formatUsd(yearlyPricePerMonth), learners };
}

function describePricing(): string {
  const starter = getPricedPlan(PLAN.STARTER);
  const growth = getPricedPlan(PLAN.GROWTH);
  const scale = getPricedPlan(PLAN.SCALE);

  return `There are four plans. Billed yearly, Starter is ${starter.yearlyPerMonth} a month for ${starter.learners} learners, Growth is ${growth.yearlyPerMonth} for ${growth.learners} with your own domain, the API and webhooks, and Scale is ${scale.yearlyPerMonth} for ${scale.learners}. Month to month they are ${starter.monthly}, ${growth.monthly} and ${scale.monthly}, so yearly billing is half price. Enterprise is priced by quote and includes SSO.`;
}

export const FAQ_ITEMS = [
  {
    question: 'What is ClassroomIO?',
    answer:
      'ClassroomIO is an AI-native customer education platform that helps SaaS companies use education to grow their business. You create courses, deliver them in a branded academy and track how learners progress.',
    open: true
  },
  {
    question: 'How does ClassroomIO pricing work?',
    answer: describePricing()
  },
  {
    question: 'Can I use my own domain and branding?',
    answer: 'Custom branding is on every plan. Your own domain with SSL comes with Growth and above.'
  },
  {
    question: 'Can ClassroomIO connect to the tools I already use?',
    answer:
      'Yes. Zapier, webhooks and the public API let you move learner data between ClassroomIO and your other tools, including HubSpot and Salesforce through Zapier. There are no native Salesforce or Gainsight connectors.'
  },
  {
    question: 'Can I move my courses from another platform?',
    answer:
      'Yes. Every paid plan imports SCORM 1.2 and 2004 packages, so you can bring courses from your previous LMS and keep tracking progress and scores. xAPI and cmi5 are not supported yet.'
  },
  {
    question: 'Can I run ClassroomIO on my own servers?',
    answer:
      'Yes. There is a self-hosting guide and the code is open source. Some Enterprise features, such as SSO, need a licence key when you self-host.'
  }
];

export interface StoryTab {
  type: 'image' | 'text';
  src?: string;
  alt?: string;
  mono?: boolean;
  text?: string;
}

export interface StoryVideo {
  src: string;
  poster: string;
  title: string;
  duration?: string;
}

export interface StorySlide {
  tab: StoryTab;
  photo: {
    src: string;
    alt: string;
    portrait?: boolean;
    position?: string;
    hasPlay?: boolean;
    storyLength?: string;
  };
  quote: string;
  person: string;
  logo?: {
    src: string;
    alt: string;
    mono?: boolean;
  };
  video?: StoryVideo;
  stats: Array<{ label: string; detail: string }>;
}

export const STORY_SLIDES: StorySlide[] = [
  {
    tab: { type: 'image', src: '/home/images/sensorhubb-logo.png', alt: 'SensorHubb', mono: true },
    photo: {
      src: '/home/images/sensorhubb-poster.webp',
      alt: 'Andrew Bedell of SensorHubb',
      hasPlay: true,
      storyLength: 'Customer story · 1:39'
    },
    quote:
      '“I think my favorite part of using ClassroomIO, however, has been the extremely professional and prompt response from their team.”',
    person: 'Andrew Bedell · Strategy and Operations Intern',
    logo: { src: '/home/images/sensorhubb-logo.png', alt: 'SensorHubb', mono: true },
    video: {
      src: 'https://assets.cdn.clsrio.com/www/home/andrew-bedell-sensorhubb-website.mp4',
      poster: '/home/images/sensorhubb-poster.webp',
      title: 'Andrew Bedell on building SensorHubb customer training with ClassroomIO',
      duration: '1:39'
    },
    stats: [
      { label: '5 stars', detail: 'What Andrew would give ClassroomIO' },
      { label: 'Recommended', detail: 'For any SaaS platform that trains its customers' },
      { label: 'Self-paced', detail: 'Customer training that teaches SensorHubb customers the product' }
    ]
  },
  {
    tab: {
      type: 'image',
      src: '/home/images/arfeen-hkan.png',
      alt: 'Arfeen Khan'
    },
    photo: {
      src: '/home/images/arfeen-khan-poster.webp',
      alt: 'Arfeen Khan',
      position: 'center 80%',
      hasPlay: true,
      storyLength: 'Customer story · 2:52'
    },
    quote: `“${ARFEEN_KHAN_QUOTE}”`,
    person: 'Arfeen Khan · Founder, Incredible You',
    logo: {
      src: '/home/images/arfeen-hkan.png',
      alt: 'Arfeen Khan'
    },
    video: {
      src: 'https://assets.cdn.clsrio.com/www/home/arfeen-khan-testimonial.mp4',
      poster: '/home/images/arfeen-khan-poster.webp',
      title: 'Arfeen Khan on teaching with ClassroomIO',
      duration: '2:52'
    },
    stats: [
      { label: 'Paid and free', detail: 'Training classes set up for their clients' },
      { label: 'Staff progress', detail: 'Clients follow how their own teams are doing' },
      { label: 'Customised', detail: 'ClassroomIO tailored to their needs with our team' }
    ]
  },
  {
    tab: {
      type: 'image',
      src: 'https://quickeasy.business/wp-content/uploads/elementor/thumbs/QEBS-Logo-scaled-rpo4xlet0k5vfquff4ut3hpo08ojhrufsyof1wjofc.png',
      alt: 'QuickEasy Business Systems'
    },
    photo: { src: '/home/images/jody.webp', alt: 'Jody Segers', portrait: true },
    quote:
      '“We love it because it helps us get training material out to clients, while clients can also monitor progress of their staff.”',
    person: 'Jody Segers · MD, QuickEasy Business Systems',
    logo: {
      src: 'https://quickeasy.business/wp-content/uploads/elementor/thumbs/QEBS-Logo-scaled-rpo4xlet0k5vfquff4ut3hpo08ojhrufsyof1wjofc.png',
      alt: 'QuickEasy Business Systems'
    },
    stats: [
      { label: 'Paid and free', detail: 'Training classes set up for their clients' },
      { label: 'Staff progress', detail: 'Clients follow how their own teams are doing' },
      { label: 'Customised', detail: 'ClassroomIO tailored to their needs with our team' }
    ]
  }
];

export interface CustomerCard {
  href: string;
  image: { src: string; alt: string };
  logo: { type: 'image' | 'text'; src?: string; alt?: string; mono?: boolean; text?: string };
  title: string;
  excerpt: string;
  linkText: string;
}

export const CUSTOMER_CARDS: CustomerCard[] = [
  {
    href: '/customers/sensorhubb',
    image: { src: '/home/images/sensorhubb-poster.webp', alt: 'Andrew Bedell of SensorHubb' },
    logo: { type: 'image', src: '/home/images/sensorhubb-logo.png', alt: 'SensorHubb', mono: true },
    title: 'SensorHubb built its customer training on ClassroomIO',
    excerpt: '“My favorite part has been the extremely professional and prompt response from their team.”',
    linkText: 'Read the story →'
  },
  {
    href: '/customers/dblocked',
    image: {
      src: 'https://assets.cdn.clsrio.com/blog/pranav-web3-bootcamp-hit-100students.png',
      alt: "Pranav Singhal's Web3 boot camp"
    },
    logo: { type: 'text', text: 'dBlocked' },
    title: 'How dBlocked bootstrapped its Web3 program on ClassroomIO',
    excerpt: '“ClassroomIO really helped me bootstrap my program. The dashboard is extremely intuitive.”',
    linkText: 'Read the story →'
  },
  {
    href: '/customers/quickeasy',
    image: { src: '/home/images/jody.webp', alt: 'Jody Segers of QuickEasy Business Systems' },
    logo: {
      type: 'image',
      src: 'https://quickeasy.business/wp-content/uploads/elementor/thumbs/QEBS-Logo-scaled-rpo4xlet0k5vfquff4ut3hpo08ojhrufsyof1wjofc.png',
      alt: 'QuickEasy Business Systems'
    },
    title: 'How QuickEasy Business Systems trains its clients with ClassroomIO',
    excerpt: '“We love it because it helps us get training material out to clients.”',
    linkText: 'Read the story →'
  },
  {
    href: '/customers/dr-ozzy',
    image: { src: '/home/images/drozzy.webp', alt: 'Dr Ozzy' },
    logo: { type: 'text', text: 'Dr Ozzy' },
    title: 'How Dr Ozzy keeps the focus on learning with ClassroomIO',
    excerpt:
      '“ClassroomIO helps me focus on the learning experience rather than getting caught up in a complicated platform.”',
    linkText: 'Read the story →'
  },
  {
    href: '/customers/sensorhubb',
    image: { src: '/home/images/sensorhubb-poster.webp', alt: 'SensorHubb customer story video' },
    logo: { type: 'image', src: '/home/images/sensorhubb-logo.png', alt: 'SensorHubb', mono: true },
    title: 'Watch: Andrew Bedell of SensorHubb',
    excerpt: '“I would give ClassroomIO five stars and recommend it for any SaaS platform.”',
    linkText: 'Watch the story →'
  }
];

type CtaStyle = 'blue' | 'line';

export interface PricingPlan {
  name: string;
  description: string;
  monthlyPrice?: string;
  yearlyPrice?: string;
  customPrice?: string;
  monthlyBill?: string;
  yearlyBill?: string;
  customBill?: string;
  chip: string;
  cta: { text: string; href: string; style: CtaStyle };
  features: PricingFeature[];
  isMain?: boolean;
  isEnterprise?: boolean;
  delay: string;
  tag?: string;
}

const ENTERPRISE_SALES_LINK = 'https://cal.com/classroomio/enterprise';

const PLAN_CARD_DELAYS = ['0s', '.08s', '.16s', '.24s'];

function toPricingPlan(plan: CloudPricingPlan, index: number): PricingPlan {
  const delay = PLAN_CARD_DELAYS[index] ?? '0s';
  const yearlyPricePerMonth = getYearlyPricePerMonth(plan);

  if (plan.monthlyPrice === null || plan.yearlyPrice === null || yearlyPricePerMonth === null) {
    return {
      name: plan.name,
      description: plan.description,
      customPrice: plan.customPrice,
      customBill: plan.customBill,
      chip: plan.learnersLabel,
      cta: { text: 'Talk to sales', href: ENTERPRISE_SALES_LINK, style: 'line' },
      features: plan.features,
      isEnterprise: true,
      delay
    };
  }

  return {
    name: plan.name,
    tag: plan.isPopular ? 'Most popular' : undefined,
    description: plan.description,
    monthlyPrice: String(plan.monthlyPrice),
    yearlyPrice: String(yearlyPricePerMonth),
    monthlyBill: 'Billed monthly',
    yearlyBill: `Billed ${formatUsd(plan.yearlyPrice)} a year`,
    chip: plan.learnersLabel,
    cta: { text: 'Get started', href: '/signup', style: plan.isPopular ? 'blue' : 'line' },
    isMain: plan.isPopular,
    delay,
    features: plan.features
  };
}

export const CLOUD_PLANS: PricingPlan[] = CLOUD_PRICING_PLANS.map(toPricingPlan);

const SELF_HOSTED_CTAS: Array<{ text: string; href: string; style: CtaStyle }> = [
  { text: 'View on GitHub', href: 'https://github.com/classroomio/classroomio', style: 'line' },
  { text: 'Get a license', href: 'https://cal.com/classroomio/self-hosted-license', style: 'blue' },
  { text: 'Talk to sales', href: ENTERPRISE_SALES_LINK, style: 'line' }
];

export const SELF_HOSTED_PLANS = SELF_HOSTED_PRICING_PLANS.map((plan, index) => ({
  ...plan,
  cta: SELF_HOSTED_CTAS[index],
  isMain: SELF_HOSTED_CTAS[index].style === 'blue',
  delay: PLAN_CARD_DELAYS[index] ?? '0s'
}));

export type CompareValue = PricingCompareValue;

export type CompareSection = PricingCompareSection;

type ComparePlanHeader = {
  key: string;
  label: string;
  sub: string;
  isFeature?: boolean;
  isMain?: boolean;
  monthly?: string;
  yearly?: string;
  displayYearly?: string;
  custom?: string;
};

function toComparePlanHeader(plan: CloudPricingPlan): ComparePlanHeader {
  const yearlyPricePerMonth = getYearlyPricePerMonth(plan);

  if (plan.monthlyPrice === null || yearlyPricePerMonth === null) {
    return { key: plan.plan.toLowerCase(), label: plan.name, custom: plan.customPrice, sub: 'annual' };
  }

  return {
    key: plan.plan.toLowerCase(),
    label: plan.name,
    monthly: String(plan.monthlyPrice),
    yearly: String(yearlyPricePerMonth),
    displayYearly: formatUsd(yearlyPricePerMonth),
    sub: 'a month',
    isMain: plan.isPopular
  };
}

export const COMPARE_PLAN_HEADERS: ComparePlanHeader[] = [
  { key: 'feature', label: 'Features', sub: 'What each plan includes', isFeature: true },
  { key: 'free', label: FREE_PRICING_PLAN.name, custom: '$0', sub: 'forever' },
  ...CLOUD_PRICING_PLANS.map(toComparePlanHeader)
];

export const COMPARE_TABLE: CompareSection[] = PRICING_COMPARE_TABLE;

export { FREE_MIGRATION_PROMISE, FREE_PRICING_PLAN, PRICING_ADDONS };

const ARFEEN_KHAN_CARD = CUSTOMER_GRID_CARDS.find((card) => card.person === 'Arfeen Khan');

export const PRICING_TESTIMONIAL = ARFEEN_KHAN_CARD
  ? {
      quote: ARFEEN_KHAN_QUOTE,
      person: ARFEEN_KHAN_CARD.person,
      role: ARFEEN_KHAN_CARD.role,
      company: ARFEEN_KHAN_CARD.company,
      credentials: ARFEEN_KHAN_CREDENTIALS,
      photo: ARFEEN_KHAN_CARD.image
    }
  : null;

export function findStoryVideo(personName: string): StoryVideo | null {
  const slide = STORY_SLIDES.find((candidate) => candidate.person.startsWith(personName));

  return slide?.video ?? null;
}
