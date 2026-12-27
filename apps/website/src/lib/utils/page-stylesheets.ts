const STYLES = '/home/styles.css';
const CHRISTMAS = '/home/christmas.css';
const SECTIONS = '/home/sections.css';
const INDUSTRY = '/home/industry.css';
const KIT = '/home/kit.css';
const ABOUT = '/home/about.css';
const AI_AGENTS = '/home/ai-agents.css';
const BRANDED_ACADEMIES = '/home/branded-academies.css';
const CUSTOMERS = '/home/customers.css';
const PRICING = '/home/pricing.css';
const RESOURCES = '/home/resources.css';
const KNOWLEDGE_BASE = '/home/knowledge-base.css';

/** Every page stylesheet in cascade order: a page that uses two of them gets them in this order. */
export const PAGE_STYLESHEETS = [
  STYLES,
  CHRISTMAS,
  SECTIONS,
  INDUSTRY,
  KIT,
  ABOUT,
  AI_AGENTS,
  BRANDED_ACADEMIES,
  CUSTOMERS,
  PRICING,
  RESOURCES,
  KNOWLEDGE_BASE
];

const KIT_PAGE = [STYLES, SECTIONS, KIT];
const CUSTOMER_PAGE = [STYLES, CUSTOMERS];
const RESOURCES_PAGE = [STYLES, SECTIONS, RESOURCES];
const KNOWLEDGE_BASE_PAGE = [STYLES, SECTIONS, KIT, KNOWLEDGE_BASE];

const STYLESHEETS_BY_ROUTE: Record<string, string[]> = {
  '/': [STYLES, CHRISTMAS],
  '/about': [STYLES, SECTIONS, ABOUT],
  '/ai-agents': [STYLES, SECTIONS, AI_AGENTS],
  '/analytics': KIT_PAGE,
  '/blog': RESOURCES_PAGE,
  '/branded-academies': [STYLES, SECTIONS, BRANDED_ACADEMIES],
  '/changelog': RESOURCES_PAGE,
  '/customers': CUSTOMER_PAGE,
  '/customers/arfeen-khan': CUSTOMER_PAGE,
  '/customers/dblocked': CUSTOMER_PAGE,
  '/customers/dr-ozzy': CUSTOMER_PAGE,
  '/customers/quickeasy': CUSTOMER_PAGE,
  '/customers/sensorhubb': CUSTOMER_PAGE,
  '/industries/[slug]': [STYLES, SECTIONS, INDUSTRY, KIT],
  '/integrations': KIT_PAGE,
  '/knowledge-base': KNOWLEDGE_BASE_PAGE,
  '/knowledge-base/b': KNOWLEDGE_BASE_PAGE,
  '/knowledge-base/c': KNOWLEDGE_BASE_PAGE,
  '/plugins': KIT_PAGE,
  '/pricing': [STYLES, SECTIONS, PRICING],
  '/(marketing)/alternatives/[slug]': KIT_PAGE,
  '/(marketing)/certification-programs': KIT_PAGE,
  '/(marketing)/cohort-training': KIT_PAGE,
  '/(marketing)/customer-education': KIT_PAGE,
  '/(marketing)/partner-training': KIT_PAGE
};

/** Returns the `/home/*.css` stylesheets a route renders with, or none for routes styled only by the app bundle. */
export function getPageStylesheets(routeId: string | null | undefined): string[] {
  if (!routeId) return [];

  return STYLESHEETS_BY_ROUTE[routeId] ?? [];
}
