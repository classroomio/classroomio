import { SITE_THEME_PRESETS, type TSiteLink, type TSitePageDocument, type TSiteTheme } from '../validation/site';
import type { TSiteThemePreset } from '../validation/site';
import {
  SITE_HEADLINE_MAX,
  SITE_LABEL_MAX,
  SITE_PARAGRAPH_MAX,
  clipSiteText,
  createSiteDocumentBuilder,
  type TSiteDocumentBuilder
} from './builders';

export const SITE_STARTER_KIT_IDS = [
  'career-academy',
  'compliance-training',
  'creator-school',
  'single-course'
] as const;
export type TSiteStarterKitId = (typeof SITE_STARTER_KIT_IDS)[number];

export type TSiteStarterKitPage = {
  slug: string;
  title: string;
  showInNav: boolean;
  access: 'public' | 'learners';
  document: TSitePageDocument;
};

export type TSiteStarterKit = {
  theme: TSiteTheme;
  home: TSitePageDocument;
  pages: TSiteStarterKitPage[];
};

type TKitCopy = {
  label: (key: string) => string;
  headline: (key: string) => string;
  paragraph: (key: string) => string;
};

type TKitContent = { home: TSitePageDocument; pages: TSiteStarterKitPage[] };

type TKitDefinition = {
  theme: TSiteThemePreset;
  build: (copy: TKitCopy) => TKitContent;
};

type TKitContext = { copy: TKitCopy; kit: string };

const pageLink = (value: string): TSiteLink => ({ kind: 'page', value });

const copyKey = (kit: string, path: string) => 'site.kits.' + kit + '.' + path;

function createCopy(translate: (key: string) => string): TKitCopy {
  return {
    label: (key) => clipSiteText(translate(key), SITE_LABEL_MAX),
    headline: (key) => clipSiteText(translate(key), SITE_HEADLINE_MAX),
    paragraph: (key) => clipSiteText(translate(key), SITE_PARAGRAPH_MAX)
  };
}

function itemsOf<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index + 1));
}

function faqBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, count: number) {
  return builder.block('faq', {
    title: copy.headline(copyKey(kit, 'faq.title')),
    items: itemsOf(count, (index) => ({
      id: builder.itemId('q'),
      question: copy.label(copyKey(kit, 'faq.q' + index)),
      answer: copy.paragraph(copyKey(kit, 'faq.a' + index))
    }))
  });
}

function stepsBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, count: number) {
  return builder.block(
    'steps',
    {
      title: copy.headline(copyKey(kit, 'steps.title')),
      items: itemsOf(count, (index) => ({
        id: builder.itemId('st'),
        title: copy.label(copyKey(kit, 'steps.s' + index + '_title')),
        text: copy.paragraph(copyKey(kit, 'steps.s' + index + '_text'))
      }))
    },
    { variant: 'horizontal' }
  );
}

function featureGridBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, name: string, icons: string[]) {
  return builder.block('feature-grid', {
    title: copy.headline(copyKey(kit, name + '.title')),
    columns: 3,
    items: icons.map((icon, index) => ({
      id: builder.itemId('f'),
      icon,
      title: copy.label(copyKey(kit, name + '.f' + (index + 1) + '_title')),
      text: copy.paragraph(copyKey(kit, name + '.f' + (index + 1) + '_text'))
    }))
  });
}

function testimonialsBlock(
  builder: TSiteDocumentBuilder,
  { copy, kit }: TKitContext,
  variant: 'cards' | 'wall',
  count: number
) {
  return builder.block(
    'testimonials',
    {
      title: copy.headline(copyKey(kit, 'testimonials.title')),
      source: 'manual',
      items: itemsOf(count, (index) => ({
        id: builder.itemId('t'),
        name: copy.label(copyKey(kit, 'testimonials.t' + index + '_name')),
        role: copy.label(copyKey(kit, 'testimonials.t' + index + '_role')),
        text: copy.paragraph(copyKey(kit, 'testimonials.t' + index + '_text'))
      }))
    },
    { variant }
  );
}

function ctaBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, target: string) {
  return builder.block('cta-band', {
    title: copy.headline(copyKey(kit, 'cta.title')),
    text: copy.paragraph(copyKey(kit, 'cta.text')),
    buttons: [builder.button(copy.label(copyKey(kit, 'cta.button')), pageLink(target))],
    tone: 'accent'
  });
}

function formBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, name: string, withMessage: boolean) {
  const fields = [
    { id: builder.itemId('fld'), type: 'text', label: copy.label('site.kits.form.name'), required: true },
    { id: builder.itemId('fld'), type: 'email', label: copy.label('site.kits.form.email'), required: true },
    ...(withMessage
      ? [{ id: builder.itemId('fld'), type: 'textarea', label: copy.label('site.kits.form.message'), required: true }]
      : [])
  ];

  return builder.block('form', {
    title: copy.label(copyKey(kit, name + '.form_title')),
    text: copy.paragraph(copyKey(kit, name + '.form_text')),
    fields,
    submitLabel: copy.label(copyKey(kit, name + '.form_submit')),
    successMessage: copy.paragraph(copyKey(kit, name + '.form_success')),
    notifyEmails: []
  });
}

function headingBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, name: string) {
  return builder.block('heading', {
    title: copy.headline(copyKey(kit, name + '.title')),
    subtitle: copy.paragraph(copyKey(kit, name + '.subtitle')),
    level: 1,
    size: '2xl'
  });
}

function courseGridBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext, limit: number) {
  return builder.block('course-grid', {
    title: copy.headline(copyKey(kit, 'courses.title')),
    query: { source: 'all', sort: 'featured', limit }
  });
}

function featuredCourseBlock(builder: TSiteDocumentBuilder, { copy, kit }: TKitContext) {
  return builder.block('featured-course', {
    label: copy.label(copyKey(kit, 'featured.label')),
    ctaLabel: copy.label(copyKey(kit, 'featured.cta'))
  });
}

function heroBlock(
  builder: TSiteDocumentBuilder,
  { copy, kit }: TKitContext,
  options: { variant: 'split' | 'centered'; stats: number; primaryTarget: string; secondaryTarget?: string }
) {
  const buttons = [
    builder.button(copy.label(copyKey(kit, 'hero.primary')), pageLink(options.primaryTarget)),
    ...(options.secondaryTarget
      ? [builder.button(copy.label(copyKey(kit, 'hero.secondary')), pageLink(options.secondaryTarget), 'secondary')]
      : [])
  ];

  return builder.block(
    'hero',
    {
      eyebrow: copy.label(copyKey(kit, 'hero.eyebrow')),
      title: copy.headline(copyKey(kit, 'hero.title')),
      text: copy.paragraph(copyKey(kit, 'hero.text')),
      buttons,
      stats: itemsOf(options.stats, (index) => ({
        id: builder.itemId('hs'),
        value: copy.label(copyKey(kit, 'hero.stat' + index + '_value')),
        label: copy.label(copyKey(kit, 'hero.stat' + index + '_label'))
      }))
    },
    { variant: options.variant }
  );
}

/**
 * A page of stacked sections, each a list of blocks in one column. Block ids are unique per page through `prefix`.
 */
function pageDocument(
  prefix: string,
  sections: Array<{
    blocks: (builder: TSiteDocumentBuilder) => ReturnType<TSiteDocumentBuilder['block']>[];
    options?: Parameters<TSiteDocumentBuilder['section']>[1];
  }>
): TSitePageDocument {
  const builder = createSiteDocumentBuilder(prefix);

  return builder.document(sections.map((entry) => builder.section([entry.blocks(builder)], entry.options)));
}

function kitPage(
  context: TKitContext,
  slug: string,
  titleKey: string,
  document: TSitePageDocument,
  options: { showInNav?: boolean; access?: 'public' | 'learners' } = {}
): TSiteStarterKitPage {
  return {
    slug,
    title: context.copy.label(copyKey(context.kit, titleKey)),
    showInNav: options.showInNav ?? true,
    access: options.access ?? 'public',
    document
  };
}

function aboutPage(context: TKitContext, prefix: string) {
  return kitPage(
    context,
    'about',
    'pages.about',
    pageDocument(prefix, [
      { blocks: (builder) => [headingBlock(builder, context, 'about')], options: { paddingY: 'md' } }
    ])
  );
}

function faqPage(context: TKitContext, prefix: string) {
  return kitPage(
    context,
    'faqs',
    'pages.faqs',
    pageDocument(prefix, [{ blocks: (builder) => [faqBlock(builder, context, 3)], options: { paddingY: 'md' } }])
  );
}

function formPage(context: TKitContext, slug: string, prefix: string, name: string, withMessage: boolean) {
  return kitPage(
    context,
    slug,
    'pages.' + name,
    pageDocument(prefix, [
      {
        blocks: (builder) => [headingBlock(builder, context, name), formBlock(builder, context, name, withMessage)],
        options: { paddingY: 'md' }
      }
    ])
  );
}

function listingPage(
  context: TKitContext,
  slug: string,
  prefix: string,
  name: string,
  limit: number,
  access?: 'learners'
) {
  return kitPage(
    context,
    slug,
    'pages.' + name,
    pageDocument(prefix, [
      {
        blocks: (builder) => [headingBlock(builder, context, name), courseGridBlock(builder, context, limit)],
        options: { paddingY: 'md' }
      }
    ]),
    { access }
  );
}

const careerAcademy: TKitDefinition = {
  theme: 'saas',
  build: (copy) => {
    const context = { copy, kit: 'career' };

    return {
      home: pageDocument('career-home', [
        {
          blocks: (builder) => [
            heroBlock(builder, context, {
              variant: 'split',
              stats: 3,
              primaryTarget: 'courses',
              secondaryTarget: 'contact'
            })
          ],
          options: { paddingY: 'xl' }
        },
        { blocks: (builder) => [courseGridBlock(builder, context, 6)], options: { anchor: 'programmes' } },
        { blocks: (builder) => [stepsBlock(builder, context, 3)], options: { background: 'surface' } },
        { blocks: (builder) => [testimonialsBlock(builder, context, 'wall', 3)] },
        { blocks: (builder) => [faqBlock(builder, context, 3)], options: { background: 'surface' } },
        { blocks: (builder) => [ctaBlock(builder, context, 'contact')], options: { width: 'wide' } }
      ]),
      pages: [
        listingPage(context, 'programmes', 'career-programmes', 'programmes', 12),
        kitPage(
          context,
          'stories',
          'pages.stories',
          pageDocument('career-stories', [
            {
              blocks: (builder) => [
                headingBlock(builder, context, 'stories'),
                testimonialsBlock(builder, context, 'wall', 3)
              ],
              options: { paddingY: 'md' }
            }
          ])
        ),
        kitPage(
          context,
          'hire-talent',
          'pages.hire',
          pageDocument('career-hire', [
            { blocks: (builder) => [headingBlock(builder, context, 'hire')], options: { paddingY: 'md' } },
            {
              blocks: (builder) => [featureGridBlock(builder, context, 'hire_values', ['users', 'award', 'briefcase'])],
              options: { background: 'surface' }
            },
            { blocks: (builder) => [formBlock(builder, context, 'hire', true)] }
          ])
        ),
        aboutPage(context, 'career-about'),
        faqPage(context, 'career-faqs'),
        formPage(context, 'contact', 'career-contact', 'contact', true)
      ]
    };
  }
};

const complianceTraining: TKitDefinition = {
  theme: 'corporate',
  build: (copy) => {
    const context = { copy, kit: 'compliance' };

    return {
      home: pageDocument('compliance-home', [
        {
          blocks: (builder) => [
            heroBlock(builder, context, { variant: 'split', stats: 3, primaryTarget: 'my-training' })
          ],
          options: { paddingY: 'xl' }
        },
        { blocks: (builder) => [courseGridBlock(builder, context, 6)], options: { anchor: 'training' } },
        { blocks: (builder) => [stepsBlock(builder, context, 3)], options: { background: 'surface' } },
        { blocks: (builder) => [faqBlock(builder, context, 3)] },
        { blocks: (builder) => [ctaBlock(builder, context, 'contact')], options: { width: 'wide' } }
      ]),
      pages: [
        listingPage(context, 'my-training', 'compliance-training', 'training', 12, 'learners'),
        kitPage(
          context,
          'policies',
          'pages.policies',
          pageDocument('compliance-policies', [
            { blocks: (builder) => [headingBlock(builder, context, 'policies')], options: { paddingY: 'md' } },
            {
              blocks: (builder) => [
                featureGridBlock(builder, context, 'policy_list', ['shield-check', 'file-text', 'user-check'])
              ]
            }
          ])
        ),
        kitPage(
          context,
          'renewals',
          'pages.renewals',
          pageDocument('compliance-renewals', [
            { blocks: (builder) => [headingBlock(builder, context, 'renewals')], options: { paddingY: 'md' } },
            { blocks: (builder) => [stepsBlock(builder, context, 3)] }
          ])
        ),
        faqPage(context, 'compliance-faqs'),
        formPage(context, 'contact', 'compliance-contact', 'contact', true)
      ]
    };
  }
};

const creatorSchool: TKitDefinition = {
  theme: 'studio',
  build: (copy) => {
    const context = { copy, kit: 'creator' };

    return {
      home: pageDocument('creator-home', [
        {
          blocks: (builder) => [
            heroBlock(builder, context, {
              variant: 'centered',
              stats: 0,
              primaryTarget: 'courses',
              secondaryTarget: 'about'
            })
          ],
          options: { paddingY: 'xl' }
        },
        { blocks: (builder) => [featuredCourseBlock(builder, context)] },
        { blocks: (builder) => [testimonialsBlock(builder, context, 'cards', 3)], options: { background: 'surface' } },
        { blocks: (builder) => [formBlock(builder, context, 'newsletter', false)] }
      ]),
      pages: [
        aboutPage(context, 'creator-about'),
        formPage(context, 'newsletter', 'creator-newsletter', 'newsletter', false),
        formPage(context, 'contact', 'creator-contact', 'contact', true)
      ]
    };
  }
};

const singleCourse: TKitDefinition = {
  theme: 'classic',
  build: (copy) => {
    const context = { copy, kit: 'single' };

    return {
      home: pageDocument('single-home', [
        {
          blocks: (builder) => [
            heroBlock(builder, context, { variant: 'split', stats: 0, primaryTarget: 'thank-you' })
          ],
          options: { paddingY: 'xl' }
        },
        { blocks: (builder) => [featuredCourseBlock(builder, context)] },
        {
          blocks: (builder) => [featureGridBlock(builder, context, 'learn', ['target', 'layers', 'award'])],
          options: { background: 'surface' }
        },
        { blocks: (builder) => [testimonialsBlock(builder, context, 'cards', 3)] },
        { blocks: (builder) => [faqBlock(builder, context, 3)], options: { background: 'surface' } },
        { blocks: (builder) => [ctaBlock(builder, context, 'thank-you')], options: { width: 'wide' } }
      ]),
      pages: [
        kitPage(
          context,
          'thank-you',
          'pages.thanks',
          pageDocument('single-thanks', [
            {
              blocks: (builder) => [
                builder.block('heading', {
                  title: copy.headline(copyKey('single', 'thanks.title')),
                  subtitle: copy.paragraph(copyKey('single', 'thanks.subtitle')),
                  level: 1,
                  size: '2xl',
                  align: 'center'
                })
              ],
              options: { paddingY: 'xl' }
            }
          ]),
          { showInNav: false }
        )
      ]
    };
  }
};

const KIT_DEFINITIONS: Record<TSiteStarterKitId, TKitDefinition> = {
  'career-academy': careerAcademy,
  'compliance-training': complianceTraining,
  'creator-school': creatorSchool,
  'single-course': singleCourse
};

export function isSiteStarterKitId(value: string): value is TSiteStarterKitId {
  return (SITE_STARTER_KIT_IDS as readonly string[]).includes(value);
}

export function getSiteStarterKitTheme(kitId: TSiteStarterKitId): TSiteTheme {
  const preset = SITE_THEME_PRESETS.find((candidate) => candidate === KIT_DEFINITIONS[kitId].theme);

  return { preset: preset ?? 'minimal', overrides: {} };
}

/**
 * The translation keys a kit reads for its sample copy. The caller resolves each in the author's language and passes
 * the result to `buildSiteStarterKit`, so the copy lands in the site as the author's own text and never follows the
 * dashboard language afterwards.
 */
export function getSiteStarterKitCopyKeys(kitId: TSiteStarterKitId): string[] {
  const keys = new Set<string>();

  KIT_DEFINITIONS[kitId].build(
    createCopy((key) => {
      keys.add(key);

      return key;
    })
  );

  return [...keys];
}

/**
 * Builds a starter kit's theme, home page and extra pages from `copy` (translation key to resolved text).
 * Throws when `copy` lacks a key the kit reads.
 */
export function buildSiteStarterKit(kitId: TSiteStarterKitId, copy: Record<string, string>): TSiteStarterKit {
  const built = KIT_DEFINITIONS[kitId].build(
    createCopy((key) => {
      const text = copy[key];

      if (text === undefined || text.trim() === '') throw new Error('Missing starter kit copy: ' + key);

      return text;
    })
  );

  return { theme: getSiteStarterKitTheme(kitId), ...built };
}
